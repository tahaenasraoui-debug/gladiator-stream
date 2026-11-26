/**
 * GLADIATOR STREAM - Authoritative Game Server & Twitch IRC Bridge
 */
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const tmi = require('tmi.js');
const packageInfo = require('./package.json');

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
const PORT = process.env.PORT || 3000;
const TWITCH_CHANNEL = process.env.TWITCH_CHANNEL || 'twitch';
const TICK_RATE = 30; // 30 Server ticks per second
const USER_COOLDOWN_MS = 2000; // 2 seconds anti-spam per chatter
const INACTIVITY_LIMIT_MS = 60000; // 60 seconds idle despawn
const VICTORY_RESET_MS = 30000; // 30 seconds post-boss defeat banner

const ARENA = {
    WIDTH: 1920,
    HEIGHT: 1080,
    GROUND_Y: 960,
    LEFT_BOUND: 120,
    RIGHT_BOUND: 1800,
    CENTER_X: 960
};

const CLASSES = {
    warrior: { hp: 160, atk: 24, range: 110, speed: 7, color: '#b84a39', label: 'Warrior' },
    archer:  { hp: 100, atk: 32, range: 480, speed: 9, color: '#4d7c59', label: 'Archer' },
    mage:    { hp: 90,  atk: 38, range: 380, speed: 6, color: '#3b6d8c', label: 'Mage' },
    rogue:   { hp: 105, atk: 30, range: 130, speed: 11, color: '#7c5d86', label: 'Rogue' }
};

const BOSS_ROSTER = [
    { id: 'brutus', name: 'Brutus the Iron Butcher', title: 'Pit champion of the sunken sands', baseHp: 2500, theme: 'sandstone' },
    { id: 'corvus', name: 'Lady Corvus of the Bell', title: 'Warden of the plague tower', baseHp: 2800, theme: 'slate' },
    { id: 'oakhide', name: 'Oakhide the Bog Stalker', title: 'Ancient marsh behemoth', baseHp: 3100, theme: 'moss' },
    { id: 'veylen', name: 'Sir Veylen the Broken', title: 'Oathbound siege knight', baseHp: 3400, theme: 'ash' },
    { id: 'maren', name: 'Kiln-Keeper Maren', title: 'Master of the brass foundry', baseHp: 3700, theme: 'ember' },
    { id: 'voss', name: 'Archon Voss of the Salt Flats', title: 'Executioner of the dry sea', baseHp: 4000, theme: 'ochre' }
];

// --- SERVER INITIALIZATION ---
const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());
app.use((err, req, res, next) => {
    if (err && err.type === 'entity.parse.failed') {
        return res.status(400).json({ error: 'Invalid JSON payload' });
    }
    return next(err);
});

// --- AUTHORITATIVE GAME STATE ---
const rateLimits = new Map(); // username -> lastCommandTimestamp

const gameState = {
    phase: 'COMBAT', // 'COMBAT' | 'VICTORY'
    victoryTimer: 0,
    bossIndex: 0,
    bossTier: 1,
    combo: { count: 0, expiresAt: 0 },
    players: new Map(), // username -> Gladiator Object
    actionFeed: [],     // Recent actions [{ id, text, timestamp }]
    leaderboard: [],    // Top damage dealers on boss kill
    boss: {
        id: BOSS_ROSTER[0].id,
        name: BOSS_ROSTER[0].name,
        title: BOSS_ROSTER[0].title,
        theme: BOSS_ROSTER[0].theme,
        phase: 1,
        x: ARENA.CENTER_X,
        y: ARENA.GROUND_Y,
        vx: 0,
        hp: BOSS_ROSTER[0].baseHp,
        maxHp: BOSS_ROSTER[0].baseHp,
        baseHp: BOSS_ROSTER[0].baseHp,
        state: 'IDLE', // 'IDLE' | 'WINDUP' | 'CLEAVE' | 'AOE_SLAM' | 'METEOR_RAIN' | 'BULL_CHARGE' | 'COOLDOWN' | 'STAGGERED' | 'DEFEATED'
        stateTimer: 90,
        target: null,
        facing: 1, // 1 = right, -1 = left
        attackRadius: 0,
        meteorTargets: [],
        chargeTargetX: ARENA.CENTER_X,
        tauntMitigated: false,
        nextAttackType: null
    }
};

// --- HELPER UTILITIES ---
function broadcastEvent(type, payload) {
    const message = JSON.stringify({ type, payload });
    for (const client of wss.clients) {
        if (client.readyState === WebSocket.OPEN) {
            client.send(message);
        }
    }
}

function logAction(text) {
    const entry = { id: Date.now() + Math.random(), text };
    gameState.actionFeed.unshift(entry);
    if (gameState.actionFeed.length > 6) gameState.actionFeed.pop();
    broadcastEvent('FEED', entry);
}

function recalculateBossScaling() {
    const activeCount = gameState.players.size;
    const newMaxHp = gameState.boss.baseHp + (activeCount * 650);
    const hpRatio = gameState.boss.hp / gameState.boss.maxHp;
    gameState.boss.maxHp = newMaxHp;
    if (gameState.phase === 'COMBAT') {
        gameState.boss.hp = Math.max(1, Math.round(newMaxHp * hpRatio));
    }
}

function clampArenaX(x, pad = 0) {
    return Math.max(ARENA.LEFT_BOUND + pad, Math.min(ARENA.RIGHT_BOUND - pad, x));
}

function applyBossTemplate(template) {
    gameState.boss.id = template.id;
    gameState.boss.name = template.name;
    gameState.boss.title = template.title;
    gameState.boss.theme = template.theme;
    gameState.boss.phase = 1;
    gameState.boss.baseHp = template.baseHp;
    gameState.boss.x = ARENA.CENTER_X;
    gameState.boss.y = ARENA.GROUND_Y;
    gameState.boss.vx = 0;
    gameState.boss.state = 'IDLE';
    gameState.boss.stateTimer = 90;
    gameState.boss.target = null;
    gameState.boss.facing = 1;
    gameState.boss.attackRadius = 0;
    gameState.boss.meteorTargets = [];
    gameState.boss.chargeTargetX = ARENA.CENTER_X;
    gameState.boss.tauntMitigated = false;
    gameState.boss.nextAttackType = null;
}

/**
 * Increment the shared raid combo streak and return the active damage multiplier.
 * @param {number} [now=Date.now()]
 * @returns {number}
 */
function incrementRaidCombo(now = Date.now()) {
    if (now <= gameState.combo.expiresAt) {
        gameState.combo.count += 1;
    } else {
        gameState.combo.count = 1;
    }
    gameState.combo.expiresAt = now + 5500;
    return 1 + Math.min(0.30, Math.floor(gameState.combo.count / 3) * 0.05);
}

/**
 * Check boss HP thresholds and emit Phase 2 / Phase 3 transitions once per tier.
 */
function checkBossPhaseTransition() {
    const boss = gameState.boss;
    if (boss.hp <= 0) return;

    if (boss.phase < 3 && boss.hp <= boss.maxHp * 0.25) {
        boss.phase = 3;
        const label = 'Phase 3: Apocalypse';
        broadcastEvent('BOSS_PHASE', { phase: 3, label, bossName: boss.name, theme: boss.theme });
        logAction(`${boss.name} entered ${label}`);
    } else if (boss.phase === 1 && boss.hp <= boss.maxHp * 0.6) {
        boss.phase = 2;
        const label = 'Phase 2: Enraged';
        broadcastEvent('BOSS_PHASE', { phase: 2, label, bossName: boss.name, theme: boss.theme });
        logAction(`${boss.name} entered ${label}`);
    }
}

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
 * Switch the active boss encounter to a specific bossId or advance to the next boss.
 * @param {{ bossId?: string | null, next?: boolean }} [options]
 * @returns {object | null}
 */
function selectBoss({ bossId = null, next = false } = {}) {
    if (bossId) {
        const targetIndex = BOSS_ROSTER.findIndex((b) => b.id === bossId);
        if (targetIndex === -1) return null;
        gameState.bossIndex = targetIndex;
    } else if (next) {
        gameState.bossIndex = (gameState.bossIndex + 1) % BOSS_ROSTER.length;
    }

    gameState.phase = 'COMBAT';
    gameState.leaderboard = [];
    gameState.combo = { count: 0, expiresAt: 0 };
    const template = BOSS_ROSTER[gameState.bossIndex];
    applyBossTemplate(template);

    const activeCount = gameState.players.size;
    gameState.boss.maxHp = gameState.boss.baseHp + (activeCount * 650);
    gameState.boss.hp = gameState.boss.maxHp;

    // Reset player damage counters and heal everyone for the new round
    for (const player of gameState.players.values()) {
        player.totalDamage = 0;
        player.hp = player.maxHp;
        player.ultCharge = 0;
        player.dodgeUntil = 0;
        player.empoweredUntil = 0;
    }

    logAction(`${template.name} entered the arena`);
    broadcastEvent('BOSS_RESET', {
        bossName: template.name,
        bossId: template.id,
        theme: template.theme,
        tier: gameState.bossTier,
        index: gameState.bossIndex,
        totalBosses: BOSS_ROSTER.length
    });
    return gameState.boss;
}

function resetBossEncounter() {
    gameState.bossTier += 1;
    return selectBoss({ next: true });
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

/**
 * Reset in-memory game and rate-limit state to initial encounter defaults.
 */
function resetGameState() {
    rateLimits.clear();
    gameState.phase = 'COMBAT';
    gameState.victoryTimer = 0;
    gameState.bossIndex = 0;
    gameState.bossTier = 1;
    gameState.combo = { count: 0, expiresAt: 0 };
    gameState.players.clear();
    gameState.actionFeed = [];
    gameState.leaderboard = [];
    const defaultBoss = BOSS_ROSTER[0];
    applyBossTemplate(defaultBoss);
    gameState.boss.hp = defaultBoss.baseHp;
    gameState.boss.maxHp = defaultBoss.baseHp;
}

// --- COMMAND HANDLER ---
function handleChatCommand(username, displayName, rawMessage, userColor) {
    if (typeof username !== 'string' || typeof rawMessage !== 'string') return;

    const now = Date.now();
    const cleanMsg = rawMessage.trim().toLowerCase();
    if (!cleanMsg.startsWith('!')) return;

    // Rate Limiter check
    const lastCmd = rateLimits.get(username);
    if (lastCmd !== undefined && now - lastCmd < USER_COOLDOWN_MS) return;
    rateLimits.set(username, now);

    const safeDisplayName = typeof displayName === 'string' && displayName.trim() ? displayName : username;
    const parts = cleanMsg.split(/\s+/);
    const cmd = parts[0];
    const arg = parts[1];

    // 1. !SPAWN <warrior|archer|mage|rogue>
    if (cmd === '!spawn') {
        const chosenClass = Object.hasOwn(CLASSES, arg) ? arg : 'warrior';
        const template = CLASSES[chosenClass];
        const spawnSide = Math.random() > 0.5 ? 1 : -1;
        const spawnX = clampArenaX(ARENA.CENTER_X + (spawnSide * (280 + Math.random() * 450)));

        if (gameState.players.has(username)) {
            const existing = gameState.players.get(username);
            existing.role = chosenClass;
            existing.color = userColor || template.color;
            existing.maxHp = template.hp;
            existing.hp = template.hp;
            existing.atk = template.atk;
            existing.range = template.range;
            existing.speed = template.speed;
            existing.targetX = spawnX;
            existing.lastActive = now;
            existing.animState = 'MOVE';
            logAction(`${safeDisplayName} switched to ${template.label}`);
            broadcastEvent('FLOATING_TEXT', {
                x: existing.x, y: existing.y - 90,
                text: template.label, color: template.color, style: 'BUFF'
            });
        } else {
            const gladiator = {
                username,
                displayName: safeDisplayName,
                role: chosenClass,
                color: userColor || template.color,
                x: spawnX,
                y: ARENA.GROUND_Y,
                targetX: spawnX,
                hp: template.hp,
                maxHp: template.hp,
                atk: template.atk,
                range: template.range,
                speed: template.speed,
                tauntUntil: 0,
                ultCharge: 0,
                dodgeUntil: 0,
                empoweredUntil: 0,
                perfectDodges: 0,
                totalDamage: 0,
                lastActive: now,
                animState: 'IDLE',
                facing: spawnX < gameState.boss.x ? 1 : -1
            };
            gameState.players.set(username, gladiator);
            recalculateBossScaling();
            logAction(`${safeDisplayName} joined as ${template.label}`);
            broadcastEvent('PARTICLE_BURST', { x: spawnX, y: ARENA.GROUND_Y - 30, color: gladiator.color, count: 25 });
            broadcastEvent('FLOATING_TEXT', {
                x: spawnX, y: ARENA.GROUND_Y - 95,
                text: 'Spawned', color: '#de7b2f', style: 'CRIT'
            });
        }
        return;
    }

    // Require player to be spawned for combat commands
    const player = gameState.players.get(username);
    if (!player) return;
    player.lastActive = now;

    if (gameState.phase !== 'COMBAT') return;

    // 2. !ATTACK
    if (cmd === '!attack') {
        const boss = gameState.boss;
        const dist = Math.abs(player.x - boss.x);
        player.facing = player.x < boss.x ? 1 : -1;

        // Move into effective range if too far (rogues occasionally flank behind boss)
        if (dist > player.range) {
            const dir = player.x < boss.x ? 1 : -1;
            player.targetX = clampArenaX(boss.x - (dir * (player.range - 30)));
        } else if (player.role === 'rogue' && Math.random() < 0.45) {
            player.targetX = clampArenaX(boss.x - (boss.facing * 85));
        }

        const wasEmpowered = now < player.empoweredUntil;
        if (wasEmpowered) {
            player.empoweredUntil = 0;
        }

        const critChance = player.role === 'rogue' ? 0.38 : 0.22;
        const isCrit = wasEmpowered || Math.random() < critChance;
        const backstab = player.role === 'rogue' && (player.x - boss.x) * boss.facing < 0;
        const longRangeBonus = player.role === 'archer' && dist >= 280;
        const warriorTauntBonus = player.role === 'warrior' && now < player.tauntUntil;
        const staggeredBonus = boss.state === 'STAGGERED';

        let tacticalMult = 1;
        if (backstab) tacticalMult *= 1.2;
        if (longRangeBonus) tacticalMult *= 1.15;
        if (warriorTauntBonus) tacticalMult *= 1.15;
        if (staggeredBonus) tacticalMult *= 1.25;

        const comboMult = incrementRaidCombo(now);
        const variance = 0.85 + (Math.random() * 0.3);
        const dmg = Math.round(player.atk * variance * (isCrit ? 1.75 : 1) * tacticalMult * comboMult);

        boss.hp = Math.max(0, boss.hp - dmg);
        player.totalDamage += dmg;
        player.ultCharge = Math.min(100, (player.ultCharge || 0) + (isCrit ? 32 : 22));
        player.animState = 'ATTACK';

        broadcastEvent('ATTACK_VFX', {
            fromX: player.x,
            fromY: player.y - 45,
            toX: boss.x + (Math.random() * 60 - 30),
            toY: boss.y - 110,
            role: player.role,
            color: player.color,
            isCrit,
            damage: dmg,
            backstab,
            empowered: wasEmpowered,
            comboCount: gameState.combo.count
        });

        const label = backstab
            ? `Backstab -${dmg}`
            : (isCrit ? `Crit -${dmg}` : `-${dmg}`);
        broadcastEvent('FLOATING_TEXT', {
            x: boss.x + (Math.random() * 90 - 45),
            y: boss.y - 160 + (Math.random() * 40 - 20),
            text: label,
            color: backstab ? '#c9a4d8' : (isCrit ? '#e59f47' : '#f2ede6'),
            style: (isCrit || backstab) ? 'CRIT' : 'NORMAL'
        });

        checkBossPhaseTransition();
        if (boss.hp <= 0) {
            triggerBossVictory(player.displayName);
        }
        return;
    }

    // 3. !HEAL
    if (cmd === '!heal') {
        const healRadius = 260;
        const healAmount = player.role === 'mage' ? 55 : 35;
        let healedCount = 0;

        for (const ally of gameState.players.values()) {
            if (Math.abs(ally.x - player.x) <= healRadius) {
                ally.hp = Math.min(ally.maxHp, ally.hp + healAmount);
                healedCount++;
                broadcastEvent('FLOATING_TEXT', {
                    x: ally.x,
                    y: ally.y - 85,
                    text: `+${healAmount} HP`,
                    color: '#7ab37e',
                    style: 'HEAL'
                });
            }
        }

        player.ultCharge = Math.min(100, (player.ultCharge || 0) + 20);
        broadcastEvent('HEAL_AURA', { x: player.x, y: player.y, radius: healRadius, role: player.role });
        logAction(`${player.displayName} cast Radiance, healing ${healedCount} fighter(s)`);
        return;
    }

    // 4. !TAUNT
    if (cmd === '!taunt') {
        player.tauntUntil = now + 8000; // 8 seconds of high defense + boss aggro
        gameState.boss.target = player.username;
        // Step closer to the boss
        const dir = player.x < gameState.boss.x ? 1 : -1;
        player.targetX = clampArenaX(gameState.boss.x - (dir * 130));
        player.ultCharge = Math.min(100, (player.ultCharge || 0) + 25);

        broadcastEvent('FLOATING_TEXT', {
            x: player.x,
            y: player.y - 95,
            text: 'Taunt (+50% def)',
            color: '#de7b2f',
            style: 'CRIT'
        });
        broadcastEvent('TAUNT_WAVE', { x: player.x, y: player.y - 40 });

        if (gameState.boss.state === 'WINDUP') {
            gameState.boss.tauntMitigated = true;
            broadcastEvent('FLOATING_TEXT', {
                x: player.x,
                y: player.y - 138,
                text: 'Intercept (-25% dmg)',
                color: '#7da8c4',
                style: 'BUFF'
            });
            logAction(`${player.displayName} intercepted ${gameState.boss.name}`);
        } else {
            logAction(`${player.displayName} taunted ${gameState.boss.name}`);
        }
        return;
    }

    // 5. !DODGE / !ROLL
    if (cmd === '!dodge' || cmd === '!roll') {
        player.dodgeUntil = now + 1800;
        player.animState = 'DODGE';
        const awayDir = player.x >= gameState.boss.x ? 1 : -1;
        let dashTargetX = clampArenaX(player.x + awayDir * 220);
        if (Math.abs(dashTargetX - player.x) < 90) {
            dashTargetX = clampArenaX(player.x - awayDir * 220);
        }
        player.targetX = dashTargetX;
        player.facing = dashTargetX >= player.x ? 1 : -1;
        player.ultCharge = Math.min(100, (player.ultCharge || 0) + 10);

        broadcastEvent('DODGE_VFX', {
            fromX: player.x,
            toX: dashTargetX,
            y: player.y,
            color: player.color,
            role: player.role
        });
        broadcastEvent('FLOATING_TEXT', {
            x: player.x,
            y: player.y - 88,
            text: 'Dodge',
            color: '#7da8c4',
            style: 'BUFF'
        });
        return;
    }

    // 6. !ULT / !ULTIMATE
    if (cmd === '!ult' || cmd === '!ultimate') {
        if ((player.ultCharge || 0) < 100) {
            broadcastEvent('FLOATING_TEXT', {
                x: player.x,
                y: player.y - 88,
                text: `Ult ${player.ultCharge || 0}%`,
                color: '#b8afa5',
                style: 'NORMAL'
            });
            return;
        }

        const boss = gameState.boss;
        const origX = player.x;
        player.ultCharge = 0;
        player.animState = 'ULTIMATE';
        player.facing = player.x < boss.x ? 1 : -1;

        const comboMult = incrementRaidCombo(now);
        let dmg = 0;
        let ultName = 'Ultimate';

        if (player.role === 'warrior') {
            ultName = 'Earthshatter';
            dmg = Math.round(player.atk * 3.2 * comboMult);
            boss.state = 'STAGGERED';
            boss.stateTimer = 50;
            boss.meteorTargets = [];
            boss.tauntMitigated = false;
            boss.nextAttackType = null;
            broadcastEvent('BOSS_STAGGER', { x: boss.x, y: boss.y });
        } else if (player.role === 'archer') {
            ultName = 'Arrow storm';
            dmg = Math.round(player.atk * 3.0 * comboMult);
        } else if (player.role === 'mage') {
            ultName = 'Arcane meteor';
            dmg = Math.round(player.atk * 3.4 * comboMult);
            for (const ally of gameState.players.values()) {
                ally.hp = Math.min(ally.maxHp, ally.hp + 30);
                broadcastEvent('FLOATING_TEXT', {
                    x: ally.x,
                    y: ally.y - 85,
                    text: '+30 HP',
                    color: '#7ab37e',
                    style: 'HEAL'
                });
            }
            broadcastEvent('HEAL_AURA', { x: boss.x, y: boss.y, radius: 520, role: 'mage' });
        } else {
            ultName = 'Shadow blitz';
            dmg = Math.round(player.atk * 3.5 * comboMult);
            const oppSide = player.x < boss.x ? 1 : -1;
            const blitzX = clampArenaX(boss.x + oppSide * 115);
            player.x = blitzX;
            player.targetX = blitzX;
            player.facing = player.x < boss.x ? 1 : -1;
        }

        boss.hp = Math.max(0, boss.hp - dmg);
        player.totalDamage += dmg;

        broadcastEvent('ULTIMATE_VFX', {
            role: player.role,
            fromX: origX,
            fromY: player.y - 45,
            toX: boss.x,
            toY: boss.y - 110,
            color: player.color,
            damage: dmg,
            displayName: player.displayName
        });

        broadcastEvent('FLOATING_TEXT', {
            x: boss.x,
            y: boss.y - 190,
            text: `${ultName} -${dmg}`,
            color: '#e59f47',
            style: 'ULT'
        });

        logAction(`${player.displayName} cast ${ultName} for ${dmg} damage`);
        checkBossPhaseTransition();
        if (boss.hp <= 0) {
            triggerBossVictory(player.displayName);
        }
    }
}

// --- BOSS VICTORY SEQUENCE ---
function triggerBossVictory(killingBlowUser) {
    gameState.phase = 'VICTORY';
    gameState.victoryTimer = Date.now() + VICTORY_RESET_MS;
    gameState.boss.state = 'DEFEATED';
    gameState.boss.meteorTargets = [];

    // Compute Top 5 Damage Dealers
    const sorted = Array.from(gameState.players.values())
        .sort((a, b) => b.totalDamage - a.totalDamage)
        .slice(0, 5)
        .map((p, idx) => ({
            rank: idx + 1,
            displayName: p.displayName,
            role: p.role,
            damage: p.totalDamage
        }));

    gameState.leaderboard = sorted;

    logAction(`${killingBlowUser} defeated ${gameState.boss.name}`);
    broadcastEvent('BOSS_DEFEATED', {
        x: gameState.boss.x,
        y: gameState.boss.y - 90,
        killer: killingBlowUser,
        leaderboard: sorted
    });
}

// --- AUTHORITATIVE SERVER TICK LOOP (30 TPS) ---
function updateGameTick() {
    const now = Date.now();

    if (gameState.combo.count > 0 && now > gameState.combo.expiresAt) {
        gameState.combo.count = 0;
        gameState.combo.expiresAt = 0;
    }

    // 1. Prune Inactive Players (> 60s without commands)
    for (const [username, player] of gameState.players.entries()) {
        if (now - player.lastActive > INACTIVITY_LIMIT_MS) {
            gameState.players.delete(username);
            rateLimits.delete(username);
            if (gameState.boss.target === username) {
                gameState.boss.target = null;
            }
            recalculateBossScaling();
            logAction(`${player.displayName} left the arena due to inactivity`);
        }
    }

    // Prune stale rate-limit entries for chatters who never spawned
    for (const [username, lastCommandAt] of rateLimits.entries()) {
        if (now - lastCommandAt > INACTIVITY_LIMIT_MS && !gameState.players.has(username)) {
            rateLimits.delete(username);
        }
    }

    // 2. Update Player Movement & Physics
    for (const player of gameState.players.values()) {
        const isDodging = now < (player.dodgeUntil || 0);
        const moveSpeed = isDodging ? player.speed * 2.2 : player.speed;
        const dx = player.targetX - player.x;
        if (Math.abs(dx) > 4) {
            player.x += Math.sign(dx) * Math.min(Math.abs(dx), moveSpeed);
            player.facing = Math.sign(dx);
            player.animState = isDodging ? 'DODGE' : 'MOVE';
        } else if (player.animState === 'MOVE' || player.animState === 'DODGE') {
            player.animState = 'IDLE';
            player.facing = player.x < gameState.boss.x ? 1 : -1;
        }
        player.x = clampArenaX(player.x);
    }

    // 3. Handle Victory Phase Countdown
    if (gameState.phase === 'VICTORY') {
        if (now >= gameState.victoryTimer) {
            resetBossEncounter();
        }
        broadcastWorldState(now);
        return;
    }

    // 4. Boss AI State Machine
    const boss = gameState.boss;
    boss.stateTimer--;

    // Validate aggro target
    let targetPlayer = boss.target ? gameState.players.get(boss.target) : null;
    if (!targetPlayer && gameState.players.size > 0) {
        const playersArray = Array.from(gameState.players.values());
        targetPlayer = playersArray[Math.floor(Math.random() * playersArray.length)];
        boss.target = targetPlayer.username;
    }

    if (boss.state === 'IDLE') {
        // Slowly stalk toward current aggro target
        if (targetPlayer) {
            const distToTarget = targetPlayer.x - boss.x;
            boss.facing = distToTarget >= 0 ? 1 : -1;
            if (Math.abs(distToTarget) > 160) {
                const stalkSpeed = 2.5 + (boss.phase - 1) * 0.5;
                boss.x = clampArenaX(boss.x + Math.sign(distToTarget) * stalkSpeed, 80);
            }
        }

        if (boss.stateTimer <= 0 && gameState.players.size > 0) {
            const roll = Math.random();
            let windupTicks = 45;
            boss.meteorTargets = [];

            if (boss.phase === 1) {
                boss.nextAttackType = roll < 0.55 ? 'AOE_SLAM' : 'CLEAVE';
                windupTicks = 45;
            } else if (boss.phase === 2) {
                if (roll < 0.35) boss.nextAttackType = 'AOE_SLAM';
                else if (roll < 0.65) boss.nextAttackType = 'CLEAVE';
                else boss.nextAttackType = 'METEOR_RAIN';
                windupTicks = 40;
            } else {
                if (roll < 0.25) boss.nextAttackType = 'AOE_SLAM';
                else if (roll < 0.45) boss.nextAttackType = 'CLEAVE';
                else if (roll < 0.70) boss.nextAttackType = 'METEOR_RAIN';
                else boss.nextAttackType = 'BULL_CHARGE';
                windupTicks = 36;
            }

            if (boss.nextAttackType === 'METEOR_RAIN') {
                const shuffled = Array.from(gameState.players.values())
                    .sort(() => Math.random() - 0.5)
                    .slice(0, 3);
                boss.meteorTargets = shuffled.map((p) => Math.round(clampArenaX(p.x)));
                boss.attackRadius = 95;
            } else if (boss.nextAttackType === 'BULL_CHARGE') {
                boss.chargeTargetX = Math.round(clampArenaX(boss.x + boss.facing * 540, 120));
                boss.attackRadius = 110;
            } else {
                boss.attackRadius = boss.nextAttackType === 'AOE_SLAM' ? 320 : 240;
            }

            boss.state = 'WINDUP';
            boss.stateTimer = windupTicks;
            boss.tauntMitigated = false;

            broadcastEvent('BOSS_TELEGRAPH', {
                x: boss.x,
                y: boss.y,
                attackType: boss.nextAttackType,
                facing: boss.facing,
                radius: boss.attackRadius,
                durationMs: Math.round((windupTicks / TICK_RATE) * 1000),
                targets: boss.meteorTargets,
                targetX: boss.chargeTargetX
            });
        }
    } else if (boss.state === 'WINDUP') {
        if (boss.stateTimer <= 0) {
            boss.state = boss.nextAttackType;
            boss.stateTimer = 15; // 0.5s active strike frame
            executeBossStrike(now);
        }
    } else if (
        boss.state === 'AOE_SLAM' ||
        boss.state === 'CLEAVE' ||
        boss.state === 'METEOR_RAIN' ||
        boss.state === 'BULL_CHARGE'
    ) {
        if (boss.stateTimer <= 0) {
            boss.state = 'COOLDOWN';
            boss.stateTimer = boss.phase === 3 ? 40 : 50;
        }
    } else if (boss.state === 'COOLDOWN') {
        if (boss.stateTimer <= 0) {
            boss.state = 'IDLE';
            boss.stateTimer = boss.phase === 3 ? 55 : 75;
        }
    } else if (boss.state === 'STAGGERED') {
        if (boss.stateTimer <= 0) {
            boss.state = 'IDLE';
            boss.stateTimer = 50;
        }
    }

    broadcastWorldState(now);
}

function executeBossStrike(now) {
    const boss = gameState.boss;
    const attackType = boss.state;
    const startX = boss.x;

    if (attackType === 'BULL_CHARGE') {
        boss.x = boss.chargeTargetX;
    }

    broadcastEvent('BOSS_IMPACT', {
        x: boss.x,
        startX,
        y: boss.y,
        attackType,
        facing: boss.facing,
        radius: boss.attackRadius,
        targets: boss.meteorTargets
    });

    const minChargeX = Math.min(startX, boss.x) - 70;
    const maxChargeX = Math.max(startX, boss.x) + 70;

    for (const player of gameState.players.values()) {
        const dist = Math.abs(player.x - boss.x);
        const inFront = (player.x - boss.x) * boss.facing >= -30;

        let hit = false;
        let baseDmg = 38;
        if (attackType === 'AOE_SLAM') {
            hit = dist <= boss.attackRadius;
            baseDmg = 38;
        } else if (attackType === 'CLEAVE') {
            hit = dist <= boss.attackRadius && inFront;
            baseDmg = 48;
        } else if (attackType === 'METEOR_RAIN') {
            hit = boss.meteorTargets.some((tx) => Math.abs(player.x - tx) <= boss.attackRadius);
            baseDmg = 44;
        } else if (attackType === 'BULL_CHARGE') {
            hit = player.x >= minChargeX && player.x <= maxChargeX;
            baseDmg = 52;
        }

        if (hit) {
            if (now < (player.dodgeUntil || 0)) {
                player.ultCharge = Math.min(100, (player.ultCharge || 0) + 40);
                player.empoweredUntil = now + 8000;
                player.perfectDodges = (player.perfectDodges || 0) + 1;

                broadcastEvent('PERFECT_DODGE', {
                    x: player.x,
                    y: player.y - 50,
                    color: player.color
                });
                broadcastEvent('FLOATING_TEXT', {
                    x: player.x,
                    y: player.y - 95,
                    text: 'Perfect dodge',
                    color: '#e59f47',
                    style: 'CRIT'
                });
                continue;
            }

            const isTaunting = now < player.tauntUntil;
            const tauntMitFactor = boss.tauntMitigated ? 0.75 : 1;
            const defFactor = isTaunting ? 0.5 : 1;
            const finalDmg = Math.round(baseDmg * tauntMitFactor * defFactor);

            player.hp = Math.max(0, player.hp - finalDmg);

            // Knockback impulse
            const knockDir = player.x >= boss.x ? 1 : -1;
            player.targetX = clampArenaX(player.x + knockDir * 110);

            broadcastEvent('FLOATING_TEXT', {
                x: player.x,
                y: player.y - 80,
                text: isTaunting ? `Blocked -${finalDmg}` : `-${finalDmg}`,
                color: isTaunting ? '#7da8c4' : '#d65f52',
                style: 'DAMAGE'
            });

            // Respawn gladiator automatically if knocked out
            if (player.hp <= 0) {
                player.hp = player.maxHp;
                const respawnSide = Math.random() > 0.5 ? 1 : -1;
                player.x = ARENA.CENTER_X + respawnSide * 650;
                player.targetX = player.x;
                broadcastEvent('FLOATING_TEXT', {
                    x: player.x,
                    y: player.y - 95,
                    text: 'Respawned',
                    color: '#b8afa5',
                    style: 'NORMAL'
                });
            }
        }
    }

    boss.tauntMitigated = false;
    boss.meteorTargets = [];
}

function broadcastWorldState(now) {
    const serializedPlayers = [];
    for (const p of gameState.players.values()) {
        serializedPlayers.push({
            username: p.username,
            displayName: p.displayName,
            role: p.role,
            color: p.color,
            x: Math.round(p.x),
            y: Math.round(p.y),
            hp: p.hp,
            maxHp: p.maxHp,
            taunting: now < p.tauntUntil,
            ultCharge: p.ultCharge || 0,
            dodging: now < (p.dodgeUntil || 0),
            empowered: now < (p.empoweredUntil || 0),
            perfectDodges: p.perfectDodges || 0,
            facing: p.facing,
            animState: p.animState,
            totalDamage: p.totalDamage
        });
        // Reset single-frame attack/ultimate state after broadcast
        if (p.animState === 'ATTACK' || p.animState === 'ULTIMATE') {
            p.animState = 'IDLE';
        }
    }

    const comboActive = gameState.combo.count > 0 && now <= gameState.combo.expiresAt;
    const comboCount = comboActive ? gameState.combo.count : 0;
    const comboMult = 1 + Math.min(0.30, Math.floor(comboCount / 3) * 0.05);

    const statePacket = {
        phase: gameState.phase,
        victoryRemainingSec: gameState.phase === 'VICTORY'
            ? Math.max(0, Math.ceil((gameState.victoryTimer - now) / 1000))
            : 0,
        boss: {
            id: gameState.boss.id,
            name: gameState.boss.name,
            title: gameState.boss.title,
            theme: gameState.boss.theme,
            phase: gameState.boss.phase,
            tier: gameState.bossTier,
            index: gameState.bossIndex,
            totalBosses: BOSS_ROSTER.length,
            x: Math.round(gameState.boss.x),
            y: Math.round(gameState.boss.y),
            hp: gameState.boss.hp,
            maxHp: gameState.boss.maxHp,
            state: gameState.boss.state,
            facing: gameState.boss.facing,
            attackRadius: gameState.boss.attackRadius
        },
        combo: {
            count: comboCount,
            multiplier: Number(comboMult.toFixed(2)),
            remainingMs: comboActive ? Math.max(0, gameState.combo.expiresAt - now) : 0
        },
        players: serializedPlayers,
        leaderboard: gameState.leaderboard
    };

    broadcastEvent('STATE_TICK', statePacket);
}

// --- LOCAL REST SIMULATION ENDPOINT (For testing without live chat) ---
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
    const boss = selectBoss({ bossId: validation.bossId, next: validation.next });
    if (!boss) {
        return res.status(400).json({ error: 'Unknown bossId' });
    }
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

// --- SERVER LIFECYCLE & TWITCH IRC CLIENT SETUP ---
let tickInterval = null;
let twitchClient = null;

/**
 * Connect Twitch IRC, start the authoritative tick loop, and listen for HTTP/WS traffic.
 * @param {number|string} [port=PORT]
 * @returns {http.Server}
 */
function startServer(port = PORT) {
    if (!twitchClient) {
        twitchClient = new tmi.Client({
            options: { debug: false },
            connection: { reconnect: true, secure: true },
            channels: [TWITCH_CHANNEL]
        });

        twitchClient.connect().then(() => {
            console.log(`[TWITCH] Connected to IRC channel #${TWITCH_CHANNEL}`);
        }).catch((err) => {
            console.warn(`[TWITCH] Warning: Could not connect to #${TWITCH_CHANNEL} (${err.message}). Local simulation still active.`);
        });

        twitchClient.on('message', (channel, tags, message, self) => {
            if (self) return;
            const username = tags.username || 'chatter';
            const displayName = tags['display-name'] || username;
            const userColor = tags.color || null;
            handleChatCommand(username, displayName, message, userColor);
        });
    }

    if (!tickInterval) {
        tickInterval = setInterval(updateGameTick, 1000 / TICK_RATE);
    }

    if (!server.listening) {
        server.listen(port, () => {
            console.log('====================================================');
            console.log('Gladiator Stream Overlay Server Running');
            console.log(`Arena Stage URL:        http://localhost:${port}`);
            console.log(`OBS Browser Source URL: http://localhost:${port}/?obs=true`);
            console.log(`Simulator Open URL:     http://localhost:${port}/?debug=true`);
            console.log(`Listening to Twitch:    #${TWITCH_CHANNEL}`);
            console.log('====================================================');
        });
    }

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
        '  -h, --help      Show this help message and exit',
        '  -v, --version   Show version information and exit',
        '',
        'Environment Variables (.env):',
        '  PORT            HTTP/WebSocket server port (default: 3000)',
        '  TWITCH_CHANNEL  Twitch channel to listen to (default: twitch)'
    ].join('\n');
}

/**
 * Inspect CLI arguments for help/version flags before starting the server.
 * @param {string[]} [argv]
 * @param {(line: string) => void} [write]
 * @returns {{ handled: boolean, exitCode: number }}
 */
function handleCliArgs(argv = process.argv.slice(2), write = console.log) {
    if (argv.includes('--help') || argv.includes('-h')) {
        write(getHelpText());
        return { handled: true, exitCode: 0 };
    }
    if (argv.includes('--version') || argv.includes('-v')) {
        write(getVersionText());
        return { handled: true, exitCode: 0 };
    }
    return { handled: false, exitCode: 0 };
}

if (require.main === module) {
    const cliResult = handleCliArgs(process.argv.slice(2));
    if (cliResult.handled) {
        wss.close();
        process.exitCode = cliResult.exitCode;
    } else {
        startServer();
    }
}

module.exports = {
    ARENA,
    CLASSES,
    BOSS_ROSTER,
    TICK_RATE,
    USER_COOLDOWN_MS,
    INACTIVITY_LIMIT_MS,
    VICTORY_RESET_MS,
    app,
    server,
    wss,
    rateLimits,
    gameState,
    validateSimulatePayload,
    validateBossPayload,
    recalculateBossScaling,
    incrementRaidCombo,
    checkBossPhaseTransition,
    selectBoss,
    resetBossEncounter,
    handleChatCommand,
    triggerBossVictory,
    updateGameTick,
    executeBossStrike,
    broadcastWorldState,
    broadcastEvent,
    logAction,
    resetGameState,
    startServer,
    loadEnvironment,
    getVersionText,
    getHelpText,
    handleCliArgs
};
