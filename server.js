/**
 * GLADIATOR STREAM - Overlay server
 *
 * Connects Twitch chat, HTTP and WebSocket clients to the raid engine.
 * Game rules live in public/engine.js, not here.
 */
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const tmi = require('tmi.js');
const packageInfo = require('./package.json');
const {
    ARENA,
    CLASSES,
    BOSS_ROSTER,
    TICK_RATE,
    USER_COOLDOWN_MS,
    INACTIVITY_LIMIT_MS,
    VICTORY_RESET_MS,
    bossMaxHp,
    createEngine
} = require('./public/engine.js');

/**
 * Load environment variables from a .env file beside the packaged executable
 * when running under pkg, falling back cleanly to default dotenv.config().
 * @param {object} [options]
 * @returns {import('dotenv').DotenvConfigOutput}
 */
function loadEnvironment({
    isPkg = Boolean(process.pkg),
    execPath = process.execPath,
    existsSync = fs.existsSync,
    config = dotenv.config
} = {}) {
    if (isPkg) {
        const pkgEnvPath = path.join(path.dirname(execPath), '.env');
        if (existsSync(pkgEnvPath)) {
            const result = config({ path: pkgEnvPath });
            if (!result || !result.error) {
                return result;
            }
        }
    }
    return config();
}

loadEnvironment();

// --- CONFIGURATION ---
/**
 * Read a numeric setting, falling back (with a warning) when it is not a number in range.
 * @param {string} name
 * @param {number} fallback
 * @param {number} min
 * @param {number} max
 */
function numberSetting(name, fallback, min, max, env = process.env, warn = console.warn) {
    const raw = env[name];
    if (raw === undefined || raw.trim() === '') return fallback;
    const value = Number(raw);
    if (Number.isFinite(value) && value >= min && value <= max) return value;
    warn(`[CONFIG] ${name}=${raw} is not a number from ${min} to ${max}. Using ${fallback}.`);
    return fallback;
}

/**
 * Accept a channel as "name", "#name", "@name" or a twitch.tv link.
 * @param {unknown} input
 * @returns {string | null} the bare channel name, or null when empty or invalid
 */
function normalizeChannel(input) {
    if (typeof input !== 'string') return null;
    const name = input
        .trim()
        .toLowerCase()
        .replace(/^(https?:\/\/)?(www\.)?twitch\.tv\//, '')
        .replace(/^[#@]/, '')
        .replace(/[/?].*$/, '');
    return /^[a-z0-9_]{1,25}$/.test(name) ? name : null;
}

const PORT = process.env.PORT || 3000;
// Only this computer can reach the server unless the streamer opts in (for example HOST=0.0.0.0 for a two-PC setup).
const HOST = process.env.HOST || '127.0.0.1';
const STREAM_DELAY = numberSetting('STREAM_DELAY', 4, 0, 30);
const MAX_FIGHTERS = Math.round(numberSetting('MAX_FIGHTERS', 60, 1, 300));
const MAX_CLIENT_BACKLOG = 1024 * 1024; // bytes a slow client may fall behind before snapshots are skipped

// --- SERVER INITIALIZATION ---
const app = express();
const server = http.createServer(app);

/** Browsers send Origin with WebSocket requests; refuse pages served from anywhere else. */
function isSameOrigin(origin, host) {
    if (!origin) return true; // not a browser
    try {
        return new URL(origin).host === host;
    } catch {
        return false;
    }
}

const wss = new WebSocket.Server({
    server,
    maxPayload: 1024, // clients never need to send anything
    verifyClient: ({ origin, req }) => isSameOrigin(origin, req.headers.host)
});
// ws re-emits HTTP server errors; startServer reports them once.
wss.on('error', () => {});

app.disable('x-powered-by');
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json({ limit: '4kb' }));
app.use((err, req, res, next) => {
    if (err && err.type === 'entity.parse.failed') {
        return res.status(400).json({ error: 'Invalid JSON payload' });
    }
    if (err && err.type === 'entity.too.large') {
        return res.status(413).json({ error: 'Request body is too large' });
    }
    return next(err);
});

// --- RAID ENGINE ---
function broadcastEvent(type, payload) {
    const message = JSON.stringify({ type, payload });
    for (const client of wss.clients) {
        if (client.readyState !== WebSocket.OPEN) continue;
        // A stalled client only needs the newest snapshot, so let it skip some.
        if (type === 'STATE_TICK' && client.bufferedAmount > MAX_CLIENT_BACKLOG) continue;
        client.send(message);
    }
}

const engine = createEngine({
    emit: broadcastEvent,
    streamDelaySec: STREAM_DELAY,
    maxFighters: MAX_FIGHTERS
});
const { state: gameState, handleChatCommand } = engine;

// --- REQUEST VALIDATION ---
/**
 * Validate the body of POST /api/boss requests.
 * @param {unknown} body
 * @returns {{ valid: true, next: boolean, bossId: string | null } | { valid: false, error: string }}
 */
function validateBossPayload(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return { valid: false, error: 'Request body must be a JSON object' };
    }
    if (body.next === true) {
        return { valid: true, next: true, bossId: null };
    }
    if (typeof body.bossId === 'string') {
        const cleanId = body.bossId.trim().toLowerCase();
        if (BOSS_ROSTER.some((b) => b.id === cleanId)) {
            return { valid: true, next: false, bossId: cleanId };
        }
    }
    return { valid: false, error: 'Provide { next: true } or a valid bossId' };
}

/**
 * Validate the body of POST /api/simulate requests.
 * @param {unknown} body
 * @returns {{ valid: true, username: string, message: string } | { valid: false, error: string }}
 */
function validateSimulatePayload(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
        return { valid: false, error: 'Request body must be a JSON object' };
    }
    const { username, message } = body;
    if (typeof username !== 'string' || typeof message !== 'string') {
        return { valid: false, error: 'username and message must be strings' };
    }
    const cleanUsername = username.trim();
    const cleanMessage = message.trim();
    if (!cleanUsername || !cleanMessage) {
        return { valid: false, error: 'username and message must be non-empty strings' };
    }
    return { valid: true, username: cleanUsername, message: cleanMessage };
}

// --- LOCAL CONTROL ENDPOINTS (simulator drawer, Stream Deck, scripts) ---
app.post('/api/simulate', (req, res) => {
    const validation = validateSimulatePayload(req.body);
    if (!validation.valid) {
        return res.status(400).json({ error: validation.error });
    }
    handleChatCommand(validation.username.toLowerCase(), validation.username, validation.message, null);
    return res.json({ status: 'ok' });
});

app.post('/api/boss', (req, res) => {
    const validation = validateBossPayload(req.body);
    if (!validation.valid) {
        return res.status(400).json({ error: validation.error });
    }
    engine.control(validation.next ? 'next' : 'boss', validation.bossId);
    const { boss } = gameState;
    return res.json({
        status: 'ok',
        boss: {
            id: boss.id,
            name: boss.name,
            title: boss.title,
            theme: boss.theme,
            tier: gameState.bossTier,
            index: gameState.bossIndex,
            totalBosses: BOSS_ROSTER.length
        }
    });
});

app.post('/api/raid', (req, res) => {
    const action = req.body && req.body.action;
    if (!['pause', 'resume', 'next', 'reset'].includes(action)) {
        return res.status(400).json({ error: 'action must be pause, resume, next or reset' });
    }
    engine.control(action);
    return res.json({ status: 'ok', paused: Boolean(gameState.pausedAt) });
});

// --- SERVER LIFECYCLE & TWITCH IRC CLIENT SETUP ---
let tickInterval = null;
let twitchClient = null;

/** Whether chat tags belong to the broadcaster or a moderator. */
function isModerator(tags) {
    const badges = tags.badges || {};
    return tags.mod === true || Boolean(badges.broadcaster || badges.moderator || badges.lead_moderator);
}

function handleTwitchMessage(channel, tags, message, self) {
    if (self) return;
    const username = tags.username || 'chatter';
    handleChatCommand(username, tags['display-name'] || username, message, tags.color || null, { isMod: isModerator(tags) });
}

function connectTwitch(channel) {
    twitchClient = new tmi.Client({
        options: { debug: false },
        connection: { reconnect: true, secure: true },
        channels: [channel]
    });
    twitchClient.on('message', handleTwitchMessage);
    twitchClient.on('disconnected', (reason) => console.warn(`[TWITCH] Disconnected (${reason || 'no reason given'}). Retrying.`));
    twitchClient.on('join', (joined, _user, self) => {
        if (self) console.log(`[TWITCH] Reading chat in ${joined}`);
    });
    twitchClient.connect().catch((err) => {
        console.warn(`[TWITCH] Could not connect to #${channel} (${err && err.message ? err.message : err}). The simulator still works.`);
    });
}

/**
 * Start the tick loop, listen for HTTP/WS traffic, and read Twitch chat if a channel is set.
 * @param {{ port?: number|string, host?: string, channel?: string | null }} [options]
 * @returns {http.Server}
 */
function startServer({ port = PORT, host = HOST, channel = process.env.TWITCH_CHANNEL } = {}) {
    if (server.listening) return server;
    const channelName = normalizeChannel(channel);

    server.once('error', (err) => {
        if (err.code === 'EADDRINUSE') {
            console.error(`Port ${port} is already in use. Close the other program, or start on another port: npm start -- --port 3001`);
        } else {
            console.error(`Could not start the server: ${err.message}`);
        }
        process.exit(1);
    });

    server.listen(port, host, () => {
        tickInterval = setInterval(engine.updateGameTick, 1000 / TICK_RATE);
        const base = `http://localhost:${server.address().port}`;
        console.log(`${getVersionText()} is running`);
        console.log(`  OBS browser source:  ${base}/?obs=true   (1920x1080)`);
        console.log(`  Arena and controls:  ${base}/?debug=true`);
        console.log(`  Stream delay:        ${STREAM_DELAY}s added to every boss warning`);
        if (channelName) {
            console.log(`  Twitch channel:      #${channelName}`);
            connectTwitch(channelName);
        } else if (channel && channel.trim()) {
            console.warn(`  Twitch channel:      "${channel}" is not a valid channel name. Simulator only.`);
        } else {
            console.log('  Twitch channel:      not set, simulator only. Connect with: npm start -- --channel your_name');
        }
    });
    server.once('close', () => clearInterval(tickInterval));
    return server;
}

/**
 * Return formatted CLI version string.
 * @returns {string}
 */
function getVersionText() {
    return `${packageInfo.name} v${packageInfo.version}`;
}

/**
 * Return formatted CLI usage text.
 * @returns {string}
 */
function getHelpText() {
    return [
        getVersionText(),
        packageInfo.description,
        '',
        'Usage:',
        '  gladiator-stream [options]',
        '',
        'Options:',
        '  -c, --channel <name>  Twitch channel to read (overrides TWITCH_CHANNEL)',
        '  -p, --port <number>   Port to listen on (overrides PORT)',
        '  -h, --help            Show this help message and exit',
        '  -v, --version         Show version information and exit',
        '',
        'Environment Variables (.env):',
        '  TWITCH_CHANNEL  Twitch channel to read (default: none, simulator only)',
        '  PORT            HTTP/WebSocket server port (default: 3000)',
        '  HOST            Address to listen on (default: 127.0.0.1, this computer only)',
        '  STREAM_DELAY    Seconds your viewers are behind, 0-30 (default: 4)',
        '  MAX_FIGHTERS    Arena size before viewers queue, 1-300 (default: 60)'
    ].join('\n');
}

/**
 * Parse CLI arguments. `handled` means the process should exit without starting the server.
 * @param {string[]} [argv]
 * @param {(line: string) => void} [write]
 * @returns {{ handled: boolean, exitCode: number, options: { channel?: string, port?: string } }}
 */
function handleCliArgs(argv = process.argv.slice(2), write = console.log) {
    const options = {};
    const done = (text, exitCode) => {
        write(text);
        return { handled: true, exitCode, options };
    };
    const valueFlags = { '-c': 'channel', '--channel': 'channel', '-p': 'port', '--port': 'port' };

    for (let i = 0; i < argv.length; i++) {
        const [flag, inline] = argv[i].split(/=(.*)/s);
        if (flag === '--help' || flag === '-h') return done(getHelpText(), 0);
        if (flag === '--version' || flag === '-v') return done(getVersionText(), 0);
        if (!Object.hasOwn(valueFlags, flag)) return done(`Unknown option: ${argv[i]}\n\n${getHelpText()}`, 1);
        const value = inline !== undefined ? inline : argv[++i];
        if (!value) return done(`${flag} needs a value`, 1);
        options[valueFlags[flag]] = value;
    }
    if (options.port && !(/^\d+$/.test(options.port) && Number(options.port) <= 65535)) {
        return done(`Not a valid port: ${options.port}`, 1);
    }
    if (options.channel && !normalizeChannel(options.channel)) {
        return done(`Not a valid Twitch channel: ${options.channel}`, 1);
    }
    return { handled: false, exitCode: 0, options };
}

if (require.main === module) {
    const cli = handleCliArgs();
    if (cli.handled) {
        wss.close();
        process.exitCode = cli.exitCode;
    } else {
        startServer(cli.options);
    }
}

module.exports = {
    ...engine,
    ARENA,
    CLASSES,
    BOSS_ROSTER,
    TICK_RATE,
    USER_COOLDOWN_MS,
    INACTIVITY_LIMIT_MS,
    VICTORY_RESET_MS,
    bossMaxHp,
    app,
    server,
    wss,
    gameState,
    validateSimulatePayload,
    validateBossPayload,
    numberSetting,
    normalizeChannel,
    isSameOrigin,
    isModerator,
    handleTwitchMessage,
    broadcastEvent,
    startServer,
    loadEnvironment,
    getVersionText,
    getHelpText,
    handleCliArgs
};
