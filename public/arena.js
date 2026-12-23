/**
 * GLADIATOR STREAM - 60FPS HTML5 Canvas Renderer & Dual-Mode Engine
 */
const canvas = document.getElementById('arena-canvas');
const ctx = canvas.getContext('2d');
const overlayContainer = document.getElementById('overlay-container');
const arenaViewportEl = document.getElementById('arena-viewport');

// HUD DOM References
const bossHudEl = document.getElementById('boss-hud');
const bossNameEl = document.getElementById('boss-name');
const bossTierBadgeEl = document.getElementById('boss-tier-badge');
const bossHpFill = document.getElementById('boss-hp-fill');
const bossHpTrail = document.getElementById('boss-hp-damage-trail');
const bossHpText = document.getElementById('boss-hp-text');
const bossStatusBadge = document.getElementById('boss-status-badge');
const bossStatusTextEl = document.getElementById('boss-status-text');
const activeGladiatorsEl = document.getElementById('active-gladiators');
const connStatusEl = document.getElementById('conn-status');
const connStatusTextEl = document.getElementById('conn-status-text');
const tickerEl = document.getElementById('ticker');
const raidComboBoxEl = document.getElementById('raid-combo-box');
const raidComboCountEl = document.getElementById('raid-combo-count');
const raidComboBonusEl = document.getElementById('raid-combo-bonus');
const phaseBannerEl = document.getElementById('phase-banner');
const phaseBannerTitleEl = document.getElementById('phase-banner-title');
const phaseBannerSubEl = document.getElementById('phase-banner-sub');
const actionFeedEl = document.getElementById('action-feed');
const victoryBannerEl = document.getElementById('victory-banner');
const victoryKillerEl = document.getElementById('victory-killer');
const leaderboardListEl = document.getElementById('leaderboard-list');
const awardsListEl = document.getElementById('awards-list');
const victoryCountdownEl = document.getElementById('victory-countdown');
const debugPanelEl = document.getElementById('debug-panel');
const openControlsBtnEl = document.getElementById('open-controls-btn');
const bossSelectEl = document.getElementById('boss-select');
const autoRaidBtnEl = document.getElementById('btn-auto-raid');
const soundBtnEl = document.getElementById('btn-sound');
const soundBtnLabelEl = document.getElementById('btn-sound-label');
const bgModeBtnEl = document.getElementById('btn-bg-mode');
const pauseBtnEl = document.getElementById('btn-pause');
const copyObsBtnEl = document.getElementById('btn-copy-obs');
const chatFormEl = document.getElementById('chat-form');
const chatInputEl = document.getElementById('chat-input');

const audioEngine = (typeof window !== 'undefined' && window.GladiatorAudio)
  ? window.GladiatorAudio
  : null;

const prefersReducedMotion = (typeof window !== 'undefined' && typeof window.matchMedia === 'function')
  ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
  : false;

// --- CONSTANTS ---
const { ARENA, CLASSES, BOSS_ROSTER, TICK_RATE, bossMaxHp, createEngine } = window.GladiatorEngine;
const art = window.GladiatorArt;
const GROUND_Y = ARENA.GROUND_Y;
const ARENA_CENTER = ARENA.CENTER_X;
const INK_COLOR = '#151311';

const BOSS_STATUS_LABELS = {
  IDLE: 'Idle',
  WINDUP: 'Windup',
  CLEAVE: 'Cleave',
  AOE_SLAM: 'Slam',
  METEOR_RAIN: 'Meteor rain',
  BULL_CHARGE: 'Charge',
  COOLDOWN: 'Recovering',
  STAGGERED: 'Staggered',
  DEFEATED: 'Defeated'
};

// What chat should do about each boss attack.
const ATTACK_CALLOUTS = {
  AOE_SLAM: 'Slam',
  CLEAVE: 'Cleave',
  METEOR_RAIN: 'Meteors',
  BULL_CHARGE: 'Charge'
};

const TICKER_HINTS = [
  'Type !join in chat to fight',
  '!attack hits the boss and charges your ultimate',
  '!dodge before the boss strikes for a guaranteed crit',
  'Pick a class: !spawn warrior, archer, mage or rogue',
  '!heal restores everyone near you',
  '!taunt pulls the boss onto you and halves the damage you take',
  '!ult when your name turns gold'
];
const TICKER_INTERVAL_MS = 6000;
const FEED_LIFETIME_MS = 7000;
const NAME_PRIORITY_MS = 4000; // how long a fighter's name stays on top after they act
const CROWD_SIZE = 20; // above this, idle healthy fighters drop their bars

// --- CLIENT INTERPOLATION, POOLS & VISUAL STATE ---
const clientPlayers = new Map();
const MAX_PARTICLES = 480;
const particlePool = Array.from({ length: MAX_PARTICLES }, () => ({
  active: false,
  x: 0,
  y: 0,
  vx: 0,
  vy: 0,
  radius: 3,
  maxRadius: 40,
  color: '#f2ede6',
  alpha: 0,
  decay: 1.8,
  gravity: 480,
  drag: 0.98,
  shape: 'circle',
  rotation: 0,
  vRot: 0
}));

const floatingTexts = [];
const projectiles = [];
const activeAuras = [];
const slashArcs = [];
const afterimages = [];
const groundDecals = [];
const skyBeams = [];
const ambientMotes = Array.from({ length: 24 }, () => ({
  x: 100 + Math.random() * 1720,
  y: 520 + Math.random() * 440,
  vy: -(12 + Math.random() * 20),
  vx: (Math.random() - 0.5) * 12,
  size: 1.5 + Math.random() * 2,
  alpha: 0.12 + Math.random() * 0.25,
  phase: Math.random() * Math.PI * 2
}));

let screenShake = 0;
let hitStopTimer = 0;
let telegraphZone = null;
let lastFrameTime = performance.now();
let phaseBannerTimeout = null;
let offlineTimeout = null;
let reconnectDelayMs = 500;
let raidPaused = false;
let autoRaidEnabled = false;
let autoRaidIntervalId = null;
let obsPreviewBackdrop = false;

let lastBossHpPct = 100;
let displayedTrailPct = 100;
let bossTrailHoldTimer = 0;

const clientBoss = {
  id: BOSS_ROSTER[0].id,
  name: BOSS_ROSTER[0].name,
  title: BOSS_ROSTER[0].title,
  theme: BOSS_ROSTER[0].theme,
  phase: 1,
  tier: 1,
  index: 0,
  totalBosses: BOSS_ROSTER.length,
  x: ARENA_CENTER,
  y: GROUND_Y,
  targetX: ARENA_CENTER,
  hp: bossMaxHp(BOSS_ROSTER[0].toughness, 0),
  maxHp: bossMaxHp(BOSS_ROSTER[0].toughness, 0),
  state: 'IDLE',
  facing: 1,
  attackRadius: 240,
  weaponAngle: 0.15,
  hitFlash: 0,
  recoilX: 0
};

// Detect OBS transparent mode, debug drawer, or the serverless demo
const searchParams = new URLSearchParams(window.location.search || '');
const isObsParam = searchParams.get('obs') === 'true' || searchParams.get('transparent') === 'true';
const isDebugParam = searchParams.get('debug') === 'true';
// Decided once, up front. A lost connection must never turn a live overlay into the demo.
const isDemo = window.location.hostname.endsWith('.github.io')
  || window.location.protocol === 'file:'
  || searchParams.get('demo') === 'true';
let demoEngine = null;

const DRAWER_WIDTH = 336;
const COMPACT_VIEW = { width: 700, top: 590, height: 430 }; // slice of the arena shown on small screens
const isCompact = () => document.body.classList.contains('compact');
let compactScale = 1;

function fitOverlayToWindow() {
  const compact = window.innerWidth < 900;
  document.body.classList.toggle('compact', compact);
  if (compact) {
    compactScale = window.innerWidth / COMPACT_VIEW.width;
    overlayContainer.style.transform = '';
    arenaViewportEl.style.height = `${Math.round(COMPACT_VIEW.height * compactScale)}px`;
    return;
  }
  canvas.style.transform = '';
  arenaViewportEl.style.height = '';
  const drawerOpen = !debugPanelEl.classList.contains('hidden');
  const width = window.innerWidth - (drawerOpen ? DRAWER_WIDTH : 0);
  const scale = Math.min(width / 1920, window.innerHeight / 1080);
  overlayContainer.style.transform = `translate(${(width - 1920 * scale) / 2}px, ${(window.innerHeight - 1080 * scale) / 2}px) scale(${scale})`;
}

/** On small screens, pan a zoomed-in slice of the arena to follow the boss. */
function followBossOnSmallScreens() {
  if (isObsParam || !isCompact()) return;
  const left = Math.max(0, Math.min(1920 - COMPACT_VIEW.width, clientBoss.x - COMPACT_VIEW.width / 2));
  canvas.style.transform = `translate(${-left * compactScale}px, ${-COMPACT_VIEW.top * compactScale}px) scale(${compactScale})`;
}

function setControlsOpen(open) {
  debugPanelEl.classList.toggle('hidden', !open);
  openControlsBtnEl.classList.toggle('hidden', open);
  fitOverlayToWindow();
}

if (isObsParam) {
  document.body.classList.add('obs-mode');
} else {
  document.documentElement.classList.add('stage-mode');
  document.body.classList.add('stage-mode');
  window.addEventListener('resize', fitOverlayToWindow);
  setControlsOpen(isDebugParam || isDemo);
}

function setText(el, text) {
  if (el && el.textContent !== text) el.textContent = text;
}

function setConnectionStatus(mode, label) {
  connStatusEl.className = `conn-${mode}`;
  setText(connStatusTextEl, label);
}

// --- LIVE CONNECTION ---
function connectWebSocket() {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${protocol}//${window.location.host}`);

  ws.onopen = () => {
    reconnectDelayMs = 500;
    clearTimeout(offlineTimeout);
    offlineTimeout = null;
    document.body.classList.remove('offline');
    setConnectionStatus('live', 'Live');
  };

  ws.onmessage = (event) => {
    const { type, payload } = JSON.parse(event.data);
    handleServerMessage(type, payload);
  };

  // The browser always fires close after an error, so this covers both.
  ws.onclose = () => {
    telegraphZone = null;
    setConnectionStatus('connecting', 'Reconnecting');
    // In OBS, showing nothing beats showing a frozen fight.
    if (!offlineTimeout) {
      offlineTimeout = setTimeout(() => document.body.classList.add('offline'), 3000);
    }
    setTimeout(connectWebSocket, reconnectDelayMs);
    reconnectDelayMs = Math.min(5000, reconnectDelayMs * 1.6);
  };
}

// --- SERVER PACKET HANDLER ---
function handleServerMessage(type, payload) {
  switch (type) {
    case 'STATE_TICK':
      syncWorldState(payload);
      break;
    case 'FEED':
      addFeedEntry(payload.text);
      break;
    case 'FLOATING_TEXT':
      if (payload.bossDamage) spawnBossDamageText(payload);
      // In a crowd, rings and bars already show buffs; the words would bury the names.
      else if (clientPlayers.size <= CROWD_SIZE || payload.style === 'ULT') spawnFloatingText(payload.x, payload.y, payload.text, payload.color, payload.style);
      break;
    case 'PARTICLE_BURST':
      spawnParticleBurst(payload.x, payload.y, payload.color, payload.count || 20, payload.shape || 'circle');
      if (audioEngine && payload.count >= 24) {
        audioEngine.playSpawn();
      }
      break;
    case 'ATTACK_VFX':
      spawnAttackVisual(payload);
      if (audioEngine) audioEngine.playAttack(payload.role, payload.isCrit);
      break;
    case 'HEAL_AURA':
      activeAuras.push({
        x: payload.x,
        y: payload.y,
        radius: payload.radius,
        color: '#6f9e73',
        alpha: 0.85
      });
      spawnParticleBurst(payload.x, payload.y - 30, '#7ab37e', 16, 'star');
      if (audioEngine) audioEngine.playHeal();
      break;
    case 'TAUNT_WAVE':
      activeAuras.push({
        x: payload.x,
        y: payload.y,
        radius: 145,
        color: '#de7b2f',
        alpha: 0.9
      });
      spawnRing(payload.x, payload.y, 160, '#de7b2f');
      if (audioEngine) audioEngine.playTaunt();
      break;
    case 'DODGE_VFX':
      spawnDodgeVisual(payload);
      if (audioEngine) audioEngine.playDodge(false);
      break;
    case 'PERFECT_DODGE':
      spawnRing(payload.x, payload.y, 125, '#e59f47');
      spawnParticleBurst(payload.x, payload.y, '#e59f47', 20, 'star');
      hitStopTimer = Math.max(hitStopTimer, 0.045);
      if (audioEngine) audioEngine.playDodge(true);
      break;
    case 'ULTIMATE_VFX':
      spawnUltimateVisual(payload);
      if (audioEngine) audioEngine.playUltimate(payload.role);
      break;
    case 'BOSS_STAGGER':
      telegraphZone = null;
      if (!prefersReducedMotion) screenShake = Math.max(screenShake, 18);
      hitStopTimer = Math.max(hitStopTimer, 0.06);
      spawnRing(payload.x, payload.y - 40, 240, '#de7b2f');
      spawnParticleBurst(payload.x, payload.y - 80, '#d8a675', 32, 'shard');
      showPhaseBanner('Boss staggered', 'Defenses broken, +25% incoming damage');
      if (audioEngine) audioEngine.playBossStagger();
      break;
    case 'BOSS_PHASE':
      if (!prefersReducedMotion) screenShake = Math.max(screenShake, 20);
      spawnRing(clientBoss.x, clientBoss.y - 60, 340, payload.phase === 3 ? '#b84a39' : '#de7b2f');
      spawnParticleBurst(clientBoss.x, clientBoss.y - 90, payload.phase === 3 ? '#b84a39' : '#e59f47', 38, 'spark');
      showPhaseBanner(payload.label || `Phase ${payload.phase}`, `${payload.bossName || clientBoss.name} shifts tactics`);
      if (audioEngine) audioEngine.playPhaseShift();
      break;
    case 'BOSS_TELEGRAPH':
      telegraphZone = {
        x: payload.x,
        y: payload.y,
        attackType: payload.attackType,
        facing: payload.facing,
        radius: payload.radius,
        targets: payload.targets || [],
        targetX: payload.targetX || payload.x,
        createdAt: performance.now(),
        duration: payload.durationMs
      };
      if (audioEngine) audioEngine.playBossWindup();
      break;
    case 'BOSS_IMPACT':
      telegraphZone = null;
      handleBossImpactVisuals(payload);
      if (audioEngine) audioEngine.playBossImpact(payload.attackType);
      break;
    case 'BOSS_DEFEATED':
      telegraphZone = null;
      if (!prefersReducedMotion) screenShake = 28;
      hitStopTimer = 0.07;
      for (let i = 0; i < 5; i++) {
        setTimeout(() => {
          spawnParticleBurst(
            payload.x + (Math.random() * 380 - 190),
            payload.y - (Math.random() * 200),
            ['#de7b2f', '#d8a675', '#b84a39', '#7ab37e'][i % 4],
            42,
            i % 2 === 0 ? 'star' : 'spark'
          );
        }, i * 190);
      }
      if (audioEngine) audioEngine.playVictory();
      showVictoryBanner(payload.killer, payload.leaderboard, payload.awards);
      break;
    case 'BOSS_RESET':
      victoryBannerEl.classList.add('hidden');
      groundDecals.length = 0;
      if (payload && payload.bossId && bossSelectEl) {
        bossSelectEl.value = payload.bossId;
      }
      spawnRing(ARENA_CENTER, GROUND_Y - 80, 280, '#de7b2f');
      spawnParticleBurst(ARENA_CENTER, GROUND_Y - 80, '#d8a675', 36, 'spark');
      if (payload && payload.bossName) {
        showPhaseBanner(payload.bossName, `Boss ${payload.index + 1} of ${payload.totalBosses}`);
      }
      break;
  }
}

function showPhaseBanner(title, subtitle) {
  if (!phaseBannerEl || !phaseBannerTitleEl || !phaseBannerSubEl) return;
  phaseBannerTitleEl.textContent = title;
  phaseBannerSubEl.textContent = subtitle;
  phaseBannerEl.classList.remove('hidden');
  if (phaseBannerTimeout && typeof clearTimeout === 'function') {
    clearTimeout(phaseBannerTimeout);
  }
  phaseBannerTimeout = setTimeout(() => {
    phaseBannerEl.classList.add('hidden');
  }, 2600);
}

// --- STATE SYNCHRONIZATION ---
function syncWorldState(state) {
  const b = state.boss || {};
  if (b.id) clientBoss.id = b.id;
  if (b.name) clientBoss.name = b.name;
  if (b.title) clientBoss.title = b.title;
  if (b.theme) clientBoss.theme = b.theme;
  if (b.phase) clientBoss.phase = b.phase;
  if (b.tier) clientBoss.tier = b.tier;
  if (typeof b.index === 'number') clientBoss.index = b.index;
  if (typeof b.totalBosses === 'number') clientBoss.totalBosses = b.totalBosses;

  clientBoss.targetX = b.x;
  clientBoss.hp = b.hp;
  clientBoss.maxHp = b.maxHp;
  clientBoss.state = b.state;
  clientBoss.facing = b.facing;
  // Follow the server's countdown, so pausing the raid also pauses the warning.
  if (telegraphZone && b.state === 'WINDUP') {
    telegraphZone.createdAt = performance.now() - (telegraphZone.duration - b.strikeInMs);
  }

  setText(bossNameEl, clientBoss.name);
  setText(bossTierBadgeEl, `Boss ${clientBoss.index + 1} of ${clientBoss.totalBosses} · Phase ${clientBoss.phase}`);
  if (bossSelectEl && clientBoss.id && bossSelectEl.value !== clientBoss.id) {
    bossSelectEl.value = clientBoss.id;
  }
  if (bossHudEl) {
    bossHudEl.className = `boss-phase-${clientBoss.phase}${clientBoss.state === 'STAGGERED' ? ' boss-staggered' : ''}`;
  }

  const hpRatio = Math.max(0, Math.min(1, clientBoss.hp / Math.max(1, clientBoss.maxHp)));
  const hpPercent = hpRatio * 100;
  if (hpPercent < lastBossHpPct) {
    bossTrailHoldTimer = 0.32;
  } else if (hpPercent > lastBossHpPct + 10) {
    displayedTrailPct = hpPercent;
  }
  lastBossHpPct = hpPercent;

  if (bossHpFill && bossHpFill.style) {
    bossHpFill.style.transform = `scaleX(${hpRatio.toFixed(4)})`;
  }
  setText(bossHpText, `${clientBoss.hp.toLocaleString()} / ${clientBoss.maxHp.toLocaleString()} HP`);

  setText(bossStatusTextEl, state.paused ? 'Paused' : (BOSS_STATUS_LABELS[clientBoss.state] || clientBoss.state));

  if (clientBoss.state === 'WINDUP') {
    bossStatusBadge.className = 'badge-windup';
  } else if (
    clientBoss.state === 'AOE_SLAM' ||
    clientBoss.state === 'CLEAVE' ||
    clientBoss.state === 'METEOR_RAIN' ||
    clientBoss.state === 'BULL_CHARGE'
  ) {
    bossStatusBadge.className = 'badge-attack';
  } else if (clientBoss.state === 'STAGGERED') {
    bossStatusBadge.className = 'badge-staggered';
  } else if (clientBoss.state === 'DEFEATED') {
    bossStatusBadge.className = 'badge-defeated';
  } else {
    bossStatusBadge.className = 'badge-idle';
  }

  const combo = state.combo || { count: 0, multiplier: 1 };
  raidComboBoxEl.classList.toggle('idle', combo.count < 2);
  setText(raidComboCountEl, combo.count >= 2 ? `${combo.count}x combo` : 'No combo');
  setText(raidComboBonusEl, combo.count >= 3 ? `+${Math.round((combo.multiplier - 1) * 100)}%` : '');

  raidPaused = Boolean(state.paused);
  setText(pauseBtnEl, raidPaused ? 'Resume raid' : 'Pause raid');

  const seenUsers = new Set();
  for (const srvPlayer of state.players) {
    seenUsers.add(srvPlayer.username);
    if (!clientPlayers.has(srvPlayer.username)) {
      clientPlayers.set(srvPlayer.username, {
        ...srvPlayer,
        renderX: srvPlayer.x,
        renderY: srvPlayer.y,
        walkPhase: Math.random() * Math.PI * 2,
        attackSwing: 0,
        hurtFlash: 0,
        scaleX: 1,
        scaleY: 1,
        prevHp: srvPlayer.hp,
        lastActedAt: performance.now()
      });
    } else {
      const p = clientPlayers.get(srvPlayer.username);
      if (srvPlayer.hp < p.prevHp) {
        p.hurtFlash = 1.0;
        p.scaleX = 1.16;
        p.scaleY = 0.84;
      }
      p.prevHp = srvPlayer.hp;
      p.x = srvPlayer.x;
      p.y = srvPlayer.y;
      p.hp = srvPlayer.hp;
      p.maxHp = srvPlayer.maxHp;
      p.role = srvPlayer.role;
      p.color = srvPlayer.color;
      const wasTaunting = p.taunting;
      p.taunting = srvPlayer.taunting;
      p.ultCharge = srvPlayer.ultCharge || 0;
      if ((srvPlayer.dodging && !p.dodging) || (srvPlayer.taunting && !wasTaunting)) p.lastActedAt = performance.now();
      p.dodging = Boolean(srvPlayer.dodging);
      p.empowered = Boolean(srvPlayer.empowered);
      p.facing = srvPlayer.facing;
      if (srvPlayer.animState === 'ATTACK' || srvPlayer.animState === 'ULTIMATE') {
        p.attackSwing = 1.0;
        p.lastActedAt = performance.now();
        p.scaleX = 1.12;
        p.scaleY = 0.9;
      }
    }
  }

  for (const username of clientPlayers.keys()) {
    if (!seenUsers.has(username)) {
      clientPlayers.delete(username);
    }
  }

  const fighters = `${clientPlayers.size} ${clientPlayers.size === 1 ? 'fighter' : 'fighters'}`;
  setText(activeGladiatorsEl, state.queued ? `${fighters}, ${state.queued} waiting` : fighters);

  if (state.phase === 'VICTORY') {
    setText(victoryCountdownEl, `Next boss in ${state.victoryRemainingSec}s`);
    // A page opened mid-celebration missed the BOSS_DEFEATED event.
    if (victoryBannerEl.classList.contains('hidden')) {
      showVictoryBanner(state.killer, state.leaderboard, state.awards);
    }
  } else {
    victoryBannerEl.classList.add('hidden');
  }
}

function updateTicker(now) {
  if (raidPaused) setText(tickerEl, 'The raid is paused');
  else if (clientPlayers.size === 0) setText(tickerEl, TICKER_HINTS[0]);
  else setText(tickerEl, TICKER_HINTS[Math.floor(now / TICKER_INTERVAL_MS) % TICKER_HINTS.length]);
}

function addFeedEntry(text) {
  const div = document.createElement('div');
  const lower = String(text || '').toLowerCase();
  let extraClass = '';
  if (lower.includes('phase')) {
    extraClass = ' feed-phase';
  } else if (lower.includes('defeated')) {
    extraClass = ' feed-victory';
  }
  div.className = `feed-item${extraClass}`;
  div.textContent = text;
  actionFeedEl.prepend(div);
  while (actionFeedEl.children.length > 4) {
    actionFeedEl.removeChild(actionFeedEl.lastChild);
  }
  setTimeout(() => {
    if (div.parentNode) div.parentNode.removeChild(div);
  }, FEED_LIFETIME_MS);
}

function showVictoryBanner(killer, leaderboard, awards) {
  victoryKillerEl.textContent = `Final blow by ${killer}`;
  while (leaderboardListEl.firstChild) {
    leaderboardListEl.removeChild(leaderboardListEl.firstChild);
  }
  const rows = leaderboard || [];

  rows.forEach((entry) => {
    const row = document.createElement('div');
    row.className = 'leader-row';
    const dmgNum = Number(entry.damage ?? 0);

    const playerSpan = document.createElement('span');
    playerSpan.appendChild(document.createTextNode(`#${entry.rank} ${entry.displayName} `));

    const roleEl = document.createElement('small');
    roleEl.textContent = `(${String(entry.role || '').toUpperCase()})`;
    playerSpan.appendChild(roleEl);

    const damageSpan = document.createElement('span');
    damageSpan.className = 'leader-dmg';
    damageSpan.textContent = `${dmgNum.toLocaleString()} DMG`;

    row.appendChild(playerSpan);
    row.appendChild(damageSpan);
    leaderboardListEl.appendChild(row);
  });

  while (awardsListEl.firstChild) awardsListEl.removeChild(awardsListEl.firstChild);
  (awards || []).forEach((award) => {
    const row = document.createElement('div');
    row.className = 'award-row';
    [['award-title', award.title], ['award-name', award.displayName], ['award-value', `${Number(award.value).toLocaleString()} ${award.unit}`]]
      .forEach(([className, text]) => {
        const span = document.createElement('span');
        span.className = className;
        span.textContent = text;
        row.appendChild(span);
      });
    awardsListEl.appendChild(row);
  });
  victoryBannerEl.classList.remove('hidden');
}

// --- POOLED VFX SPAWNERS ---
function allocParticle() {
  for (let i = 0; i < MAX_PARTICLES; i++) {
    if (!particlePool[i].active) return particlePool[i];
  }
  return particlePool[Math.floor(Math.random() * MAX_PARTICLES)];
}

function spawnParticleBurst(x, y, color, count, shape = 'circle') {
  const scaledCount = prefersReducedMotion ? Math.min(6, count) : count;
  for (let i = 0; i < scaledCount; i++) {
    const pt = allocParticle();
    const angle = Math.random() * Math.PI * 2;
    const speed = shape === 'spark' ? (150 + Math.random() * 400) : (80 + Math.random() * 280);
    pt.active = true;
    pt.x = x;
    pt.y = y;
    pt.vx = Math.cos(angle) * speed;
    pt.vy = Math.sin(angle) * speed - (shape === 'smoke' ? 110 : 140);
    pt.radius = shape === 'smoke' ? (6 + Math.random() * 8) : (2.5 + Math.random() * 4);
    pt.maxRadius = pt.radius * 2;
    pt.color = color;
    pt.alpha = shape === 'smoke' ? 0.45 : 1.0;
    pt.decay = shape === 'smoke' ? 0.9 : (1.2 + Math.random() * 1.1);
    pt.gravity = shape === 'smoke' ? -50 : 540;
    pt.drag = 0.97;
    pt.shape = shape;
    pt.rotation = Math.random() * Math.PI * 2;
    pt.vRot = (Math.random() - 0.5) * 12;
  }
}

function spawnRing(x, y, maxRadius, color) {
  const pt = allocParticle();
  pt.active = true;
  pt.x = x;
  pt.y = y;
  pt.vx = 0;
  pt.vy = 0;
  pt.radius = 14;
  pt.maxRadius = maxRadius;
  pt.color = color;
  pt.alpha = 0.9;
  pt.decay = 2.4;
  pt.gravity = 0;
  pt.drag = 1;
  pt.shape = 'ring';
  pt.rotation = 0;
  pt.vRot = 0;
}

const MAX_FLOATING_TEXTS = 40;
const MAX_SEPARATE_HITS = 5;

/** Show boss hits one by one, or as a running total once a crowd is swinging. */
function spawnBossDamageText(hit) {
  const total = floatingTexts.find((ft) => ft.hits && ft.age < 0.7);
  if (total) {
    total.hits += 1;
    total.damage += hit.bossDamage;
    total.text = `-${total.damage.toLocaleString()} (${total.hits} hits)`;
    total.pop = 1.12;
    return;
  }
  const separate = floatingTexts.filter((ft) => ft.isBossHit && ft.alpha > 0.35).length;
  if (separate < MAX_SEPARATE_HITS) {
    spawnFloatingText(hit.x, hit.y, hit.text, hit.color, hit.style).isBossHit = true;
    return;
  }
  const text = spawnFloatingText(clientBoss.x, GROUND_Y - 215, hit.text, '#f2ede6', 'ULT');
  text.hits = 1;
  text.damage = hit.bossDamage;
}

function spawnFloatingText(x, y, text, color, style) {
  const isUlt = style === 'ULT';
  const isCrit = style === 'CRIT';
  if (floatingTexts.length >= MAX_FLOATING_TEXTS) floatingTexts.shift();
  const entry = {
    x,
    y,
    text,
    color,
    style,
    age: 0,
    vy: isUlt ? -125 : (isCrit ? -105 : -78),
    alpha: 1.0,
    scale: isUlt ? 1.4 : (isCrit ? 1.2 : 1.0),
    pop: 1.3
  };
  floatingTexts.push(entry);
  return entry;
}

function spawnAttackVisual(vfx) {
  const isCrit = Boolean(vfx.isCrit || vfx.backstab);
  if (vfx.role === 'warrior' || vfx.role === 'rogue') {
    const dir = vfx.toX >= vfx.fromX ? 1 : -1;
    slashArcs.push({
      x: vfx.toX - dir * 18,
      y: vfx.toY + 12,
      angle: dir === 1 ? -0.45 : Math.PI + 0.45,
      arcSpan: vfx.role === 'rogue' ? 1.85 : 2.2,
      radius: vfx.role === 'rogue' ? 76 : 92,
      color: vfx.backstab ? '#c9a4d8' : (isCrit ? '#e59f47' : '#d8cfc4'),
      alpha: 1.0,
      thickness: isCrit ? 12 : 8,
      flip: Math.random() > 0.5
    });
    spawnParticleBurst(vfx.toX, vfx.toY, isCrit ? '#e59f47' : vfx.color, isCrit ? 16 : 9, isCrit ? 'spark' : 'circle');
    clientBoss.hitFlash = Math.max(clientBoss.hitFlash, isCrit ? 0.85 : 0.4);
    clientBoss.recoilX = dir * (isCrit ? 12 : 6);
    if (isCrit && !prefersReducedMotion) {
      hitStopTimer = Math.max(hitStopTimer, 0.03);
      screenShake = Math.max(screenShake, 7);
    }
  } else {
    projectiles.push({
      x: vfx.fromX,
      y: vfx.fromY,
      startX: vfx.fromX,
      startY: vfx.fromY,
      toX: vfx.toX,
      toY: vfx.toY,
      role: vfx.role,
      color: vfx.color,
      isCrit,
      progress: 0,
      speed: vfx.role === 'archer' ? 3.5 : 3.0,
      trail: []
    });
  }
}

function spawnDodgeVisual(payload) {
  const steps = 4;
  for (let i = 0; i < steps; i++) {
    const t = i / steps;
    afterimages.push({
      x: payload.fromX + (payload.toX - payload.fromX) * t,
      y: payload.y,
      facing: payload.toX >= payload.fromX ? 1 : -1,
      role: payload.role,
      color: payload.color || '#b8afa5',
      alpha: 0.48 - i * 0.09,
      isBoss: false
    });
  }
  spawnParticleBurst(payload.fromX, payload.y - 14, '#9e9488', clientPlayers.size > CROWD_SIZE ? 3 : 8, 'smoke');
}

function spawnUltimateVisual(payload) {
  const role = payload.role;
  hitStopTimer = Math.max(hitStopTimer, 0.055);
  if (!prefersReducedMotion) screenShake = Math.max(screenShake, 20);
  clientBoss.hitFlash = 0.95;

  if (role === 'warrior') {
    spawnRing(payload.toX, GROUND_Y, 240, '#de7b2f');
    spawnRing(payload.toX, GROUND_Y, 165, '#b84a39');
    skyBeams.push({ x: payload.toX, toX: payload.toX, toY: GROUND_Y, width: 110, color: '#de7b2f', alpha: 0.9 });
    spawnParticleBurst(payload.toX, GROUND_Y - 25, '#d8a675', 38, 'shard');
    addGroundDecal(payload.toX, '#de7b2f', 210);
  } else if (role === 'archer') {
    for (let i = 0; i < 7; i++) {
      setTimeout(() => {
        const dropX = payload.toX + (Math.random() * 140 - 70);
        projectiles.push({
          x: dropX - 180,
          y: 260,
          startX: dropX - 180,
          startY: 260,
          toX: dropX,
          toY: payload.toY + (Math.random() * 50 - 25),
          role: 'archer',
          color: '#7ab37e',
          isCrit: true,
          progress: 0,
          speed: 4.5,
          trail: []
        });
      }, i * 55);
    }
    spawnRing(payload.toX, payload.toY, 160, '#7ab37e');
  } else if (role === 'mage') {
    skyBeams.push({ x: payload.toX - 240, toX: payload.toX, toY: GROUND_Y - 40, width: 140, color: '#7da8c4', alpha: 0.95 });
    spawnRing(payload.toX, GROUND_Y - 40, 290, '#7da8c4');
    spawnRing(payload.toX, GROUND_Y - 40, 190, '#de7b2f');
    spawnParticleBurst(payload.toX, GROUND_Y - 60, '#7da8c4', 44, 'star');
    addGroundDecal(payload.toX, '#7da8c4', 220);
  } else {
    for (let i = 0; i < 5; i++) {
      setTimeout(() => {
        slashArcs.push({
          x: payload.toX + (Math.random() * 80 - 40),
          y: payload.toY + (Math.random() * 80 - 40),
          angle: (i % 2 === 0 ? -0.7 : 2.4) + (Math.random() * 0.4 - 0.2),
          arcSpan: 2.5,
          radius: 115,
          color: i % 2 === 0 ? '#c9a4d8' : '#de7b2f',
          alpha: 1.0,
          thickness: 12,
          flip: i % 2 === 1
        });
        spawnParticleBurst(payload.toX, payload.toY, '#c9a4d8', 12, 'spark');
      }, i * 55);
    }
    spawnDodgeVisual({ fromX: payload.fromX, toX: payload.toX + 115, y: GROUND_Y, color: '#7c5d86', role: 'rogue' });
  }
}

function handleBossImpactVisuals(payload) {
  const type = payload.attackType || 'AOE_SLAM';
  if (!prefersReducedMotion) {
    screenShake = Math.max(screenShake, type === 'AOE_SLAM' || type === 'BULL_CHARGE' ? 22 : 16);
  }
  hitStopTimer = Math.max(hitStopTimer, 0.045);

  if (type === 'METEOR_RAIN' && Array.isArray(payload.targets)) {
    payload.targets.forEach((tx) => {
      skyBeams.push({ x: tx - 80, toX: tx, toY: GROUND_Y, width: 85, color: '#de7b2f', alpha: 0.9 });
      spawnRing(tx, GROUND_Y - 8, payload.radius || 95, '#b84a39');
      spawnParticleBurst(tx, GROUND_Y - 10, '#de7b2f', 26, 'shard');
      addGroundDecal(tx, '#b84a39', 140);
    });
  } else if (type === 'BULL_CHARGE') {
    const startX = payload.startX ?? payload.x;
    const steps = 6;
    for (let i = 0; i < steps; i++) {
      afterimages.push({
        x: startX + (payload.x - startX) * (i / steps),
        y: GROUND_Y,
        facing: payload.facing || 1,
        color: '#b84a39',
        alpha: 0.42,
        isBoss: true,
        theme: clientBoss.theme
      });
    }
    spawnRing(payload.x, GROUND_Y - 40, 210, '#b84a39');
    spawnParticleBurst(payload.x, GROUND_Y - 25, '#de7b2f', 40, 'spark');
    addGroundDecal(payload.x, '#b84a39', 200);
  } else {
    spawnRing(payload.x, GROUND_Y - 12, payload.radius || 250, '#b84a39');
    spawnParticleBurst(payload.x, GROUND_Y - 10, '#b84a39', 36, 'shard');
    spawnParticleBurst(payload.x, GROUND_Y - 20, '#d8a675', 20, 'spark');
    addGroundDecal(payload.x, '#de7b2f', type === 'AOE_SLAM' ? 240 : 170);
  }
}

function addGroundDecal(x, color, width) {
  groundDecals.push({
    x,
    y: GROUND_Y + 6,
    width,
    color,
    alpha: 0.8
  });
  if (groundDecals.length > 8) {
    groundDecals.shift();
  }
}

// --- MAIN 60FPS RENDER LOOP ---
function renderLoop(now) {
  const rawDt = Math.min(Math.max((now - lastFrameTime) / 1000, 0.001), 0.05);
  lastFrameTime = now;

  // Smooth Boss HP trail timer (transform-only)
  if (bossTrailHoldTimer > 0) {
    bossTrailHoldTimer = Math.max(0, bossTrailHoldTimer - rawDt);
  } else {
    displayedTrailPct += (lastBossHpPct - displayedTrailPct) * Math.min(1, rawDt * 5.5);
  }
  if (bossHpTrail && bossHpTrail.style) {
    bossHpTrail.style.transform = `scaleX(${Math.max(0, Math.min(1, displayedTrailPct / 100)).toFixed(4)})`;
  }

  let dt = rawDt;
  if (hitStopTimer > 0) {
    hitStopTimer = Math.max(0, hitStopTimer - rawDt);
    dt = 0;
  }

  updateTicker(now);
  followBossOnSmallScreens();

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  if (!prefersReducedMotion && screenShake > 0.4) {
    const dx = (Math.random() - 0.5) * screenShake;
    const dy = (Math.random() - 0.5) * screenShake;
    ctx.translate(dx, dy);
    screenShake *= Math.pow(0.06, rawDt);
  } else {
    screenShake = 0;
  }

  if (!isObsParam && !obsPreviewBackdrop) {
    drawArenaBackdrop(now, rawDt);
  }
  drawArenaFloor(now);
  drawGroundDecals(dt);
  drawTelegraphZone(now);
  drawAuras(dt);
  drawAfterimages(dt);

  if (clientBoss.hp > 0) {
    drawBoss(now, dt);
  }

  drawGladiators(now, dt);
  drawSkyBeams(dt);
  drawSlashArcs(dt);
  drawProjectiles(dt);
  drawParticles(dt);
  if (!prefersReducedMotion) {
    drawAmbientMotes(now, dt);
  }
  drawFighterNames(now);
  drawFloatingTexts(dt);
  drawAttackCallout(now);

  ctx.restore();
  requestAnimationFrame(renderLoop);
}

// --- ARENA ---
let crowdExcitement = 0; // rises on big moments, then settles

function drawArenaBackdrop(now, dt) {
  const cheering = clientBoss.state === 'DEFEATED' ? 1 : (clientBoss.state === 'STAGGERED' ? 0.7 : 0);
  crowdExcitement += (cheering - crowdExcitement) * Math.min(1, dt * 2.5);
  art.drawBackdrop(ctx, clientBoss.theme, prefersReducedMotion ? 0 : now, crowdExcitement);
}

function drawArenaFloor(now) {
  art.drawFloor(ctx, clientBoss.theme);
  art.drawBrazier(ctx, 70, GROUND_Y + 4, now);
  art.drawBrazier(ctx, 1850, GROUND_Y + 4, now + 1100);
}

function drawGroundDecals(dt) {
  for (let i = groundDecals.length - 1; i >= 0; i--) {
    const d = groundDecals[i];
    d.alpha -= dt * 0.16;
    if (d.alpha <= 0) {
      groundDecals.splice(i, 1);
      continue;
    }
    ctx.save();
    ctx.globalAlpha = d.alpha;
    ctx.strokeStyle = d.color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(d.x - d.width * 0.5, d.y + 4);
    ctx.lineTo(d.x - d.width * 0.22, d.y - 3);
    ctx.lineTo(d.x, d.y + 5);
    ctx.lineTo(d.x + d.width * 0.24, d.y - 4);
    ctx.lineTo(d.x + d.width * 0.5, d.y + 3);
    ctx.stroke();
    ctx.restore();
  }
}

function drawTelegraphZone(now) {
  if (!telegraphZone) return;
  const elapsed = now - telegraphZone.createdAt;
  const progress = Math.min(1, Math.max(0, elapsed / Math.max(1, telegraphZone.duration)));
  const type = telegraphZone.attackType;

  ctx.save();
  ctx.fillStyle = `rgba(184, 74, 57, ${0.20 + progress * 0.30})`;
  ctx.strokeStyle = '#d65f52';
  ctx.lineWidth = 2.5;

  if (type === 'METEOR_RAIN' && Array.isArray(telegraphZone.targets)) {
    const r = telegraphZone.radius || 95;
    telegraphZone.targets.forEach((tx) => {
      ctx.fillStyle = `rgba(222, 123, 47, ${0.10 + progress * 0.20})`;
      const beamW = Math.max(6, (1 - progress) * 38);
      ctx.fillRect(tx - beamW / 2, 260, beamW, GROUND_Y - 260);

      ctx.fillStyle = `rgba(184, 74, 57, ${0.22 + progress * 0.30})`;
      ctx.beginPath();
      ctx.ellipse(tx, GROUND_Y - 4, r, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = '#e59f47';
      ctx.beginPath();
      ctx.ellipse(tx, GROUND_Y - 4, Math.max(10, r * (1 - progress * 0.7)), Math.max(4, 16 * (1 - progress * 0.7)), 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#d65f52';
    });
  } else if (type === 'BULL_CHARGE') {
    const minX = Math.min(telegraphZone.x, telegraphZone.targetX);
    const width = Math.max(120, Math.abs(telegraphZone.targetX - telegraphZone.x));
    ctx.fillRect(minX, GROUND_Y - 20, width, 26);
    ctx.strokeRect(minX, GROUND_Y - 20, width, 26);

    const dir = telegraphZone.targetX >= telegraphZone.x ? 1 : -1;
    ctx.strokeStyle = '#e59f47';
    ctx.lineWidth = 2.5;
    for (let cx = minX + 40; cx < minX + width - 30; cx += 70) {
      ctx.beginPath();
      ctx.moveTo(cx - dir * 12, GROUND_Y - 14);
      ctx.lineTo(cx + dir * 10, GROUND_Y - 7);
      ctx.lineTo(cx - dir * 12, GROUND_Y);
      ctx.stroke();
    }
  } else {
    // A flat ring on the sand: all around for a slam, only in front for a cleave.
    const full = type === 'AOE_SLAM';
    const from = full ? 0 : (clientBoss.facing === 1 ? -Math.PI / 2 : Math.PI / 2);
    const to = from + (full ? Math.PI * 2 : Math.PI);
    const zone = (radius) => {
      ctx.beginPath();
      ctx.ellipse(clientBoss.x, GROUND_Y + 6, radius, 24 * (radius / telegraphZone.radius), 0, from, to);
      ctx.closePath();
    };
    zone(telegraphZone.radius);
    ctx.fill();
    ctx.stroke();
    zone(Math.max(1, telegraphZone.radius * progress));
    ctx.fillStyle = 'rgba(255, 150, 60, 0.4)';
    ctx.fill();
  }
  ctx.restore();
}

/** Tell chat what is coming, what to type, and how long they have. */
function drawAttackCallout(now) {
  if (!telegraphZone || clientBoss.hp <= 0) return;
  const total = Math.max(1, telegraphZone.duration);
  const left = Math.max(0, total - (now - telegraphZone.createdAt));
  const zoom = canvasTextZoom();
  const name = ATTACK_CALLOUTS[telegraphZone.attackType] || 'Attack';
  const text = `${name} in ${Math.ceil(left / 1000)}: type !dodge`;

  ctx.save();
  ctx.font = `700 ${Math.round(26 * zoom)}px Barlow, system-ui, sans-serif`;
  const width = ctx.measureText(text).width + 40 * zoom;
  const height = 48 * zoom;
  const halfView = isCompact() ? COMPACT_VIEW.width / 2 : 940;
  const viewCenter = isCompact()
    ? Math.max(halfView, Math.min(1920 - halfView, clientBoss.x))
    : ARENA_CENTER;
  const x = Math.max(viewCenter - halfView + width / 2 + 8, Math.min(viewCenter + halfView - width / 2 - 8, clientBoss.x));
  const top = GROUND_Y - (isCompact() ? 318 : 338) - height / 2; // clear of a raised weapon

  ctx.fillStyle = 'rgba(20, 19, 18, 0.94)';
  ctx.strokeStyle = '#d65f52';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.rect(x - width / 2, top, width, height);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#d65f52';
  ctx.fillRect(x - width / 2, top + height - 5 * zoom, width * (left / total), 5 * zoom);
  ctx.fillStyle = '#f2ede6';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, top + height / 2 - 1);
  ctx.restore();
}

// --- BOSS ---
function drawBoss(now, dt) {
  const lerpStep = 1 - Math.exp(-10 * dt);
  clientBoss.x += (clientBoss.targetX - clientBoss.x) * lerpStep;
  clientBoss.recoilX *= Math.pow(0.01, dt);
  clientBoss.hitFlash = Math.max(0, clientBoss.hitFlash - dt * 5.2);

  let targetWeaponAngle = 0.12 + Math.sin(now * 0.004) * 0.05;
  if (clientBoss.state === 'WINDUP') {
    targetWeaponAngle = -1.15;
  } else if (
    clientBoss.state === 'AOE_SLAM' ||
    clientBoss.state === 'CLEAVE' ||
    clientBoss.state === 'METEOR_RAIN' ||
    clientBoss.state === 'BULL_CHARGE'
  ) {
    targetWeaponAngle = 1.3;
  } else if (clientBoss.state === 'STAGGERED') {
    targetWeaponAngle = 0.72;
  }
  clientBoss.weaponAngle += (targetWeaponAngle - clientBoss.weaponAngle) * (1 - Math.exp(-14 * dt));

  const isMoving = Math.abs(clientBoss.targetX - clientBoss.x) > 3;
  const stride = isMoving ? Math.sin(now * 0.012) : 0;
  const staggerDrop = clientBoss.state === 'STAGGERED' ? 20 : 0;
  const bx = clientBoss.x + clientBoss.recoilX;
  const by = clientBoss.y;

  ctx.save();
  ctx.translate(bx, by);

  // Grounded contact shadow
  ctx.fillStyle = 'rgba(12, 10, 9, 0.62)';
  ctx.beginPath();
  ctx.ellipse(0, 4, 88, 17, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.scale(clientBoss.facing, 1);

  if (clientBoss.state === 'WINDUP') {
    ctx.strokeStyle = '#de7b2f';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(0, 4, 102 + Math.sin(now * 0.025) * 6, 20, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  art.drawBoss(ctx, {
    id: clientBoss.id,
    stride,
    weapon: clientBoss.weaponAngle,
    wave: now * 0.004,
    drop: staggerDrop,
    flash: clientBoss.hitFlash * 0.6
  });
  ctx.restore();

  // Stagger indicator (3 subtle brass stars circling above)
  if (clientBoss.state === 'STAGGERED') {
    ctx.save();
    ctx.translate(bx, by - 292 + staggerDrop);
    for (let i = 0; i < 3; i++) {
      const a = now * 0.007 + (i * Math.PI * 2) / 3;
      drawStarShape(Math.cos(a) * 48, Math.sin(a) * 11, 10, '#ffd25e');
    }
    ctx.restore();
  }
}

// --- FIGHTERS ---
function drawGladiators(now, dt) {
  const lerpStep = 1 - Math.exp(-15 * dt);
  const crowded = clientPlayers.size > CROWD_SIZE;
  // Back row first so nearer fighters overlap those behind.
  const byDepth = Array.from(clientPlayers.values()).sort((a, b) => a.y - b.y);

  for (const p of byDepth) {
    p.renderX += (p.x - p.renderX) * lerpStep;
    p.renderY += (p.y - p.renderY) * lerpStep;
    p.hurtFlash = Math.max(0, (p.hurtFlash || 0) - dt * 5);
    p.scaleX += (1 - (p.scaleX || 1)) * Math.min(1, dt * 14);
    p.scaleY += (1 - (p.scaleY || 1)) * Math.min(1, dt * 14);

    const isMoving = Math.abs(p.x - p.renderX) > 1.5;
    const speedMult = p.dodging ? 0.032 : 0.019;
    const bob = isMoving
      ? Math.abs(Math.sin(now * speedMult + p.walkPhase)) * 7
      : Math.sin(now * 0.005 + p.walkPhase) * 1.5;
    const stride = isMoving ? Math.sin(now * speedMult + p.walkPhase) : 0;

    if (p.attackSwing > 0) {
      p.attackSwing = Math.max(0, p.attackSwing - dt * 3.8);
    }

    const gx = p.renderX;
    const gy = p.renderY - bob;

    ctx.save();
    ctx.translate(gx, gy);

    // Grounded contact shadow
    ctx.fillStyle = 'rgba(12, 10, 9, 0.5)';
    ctx.beginPath();
    ctx.ellipse(0, bob + 2, 24, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Subtle ground indicator for empowered / taunting fighters
    if (p.empowered || p.dodging) {
      ctx.strokeStyle = p.empowered ? '#de7b2f' : '#7da8c4';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, bob + 2, 32, 9, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.save();
    const dodgeTilt = p.dodging && isMoving ? 0.25 : 0;
    ctx.scale(p.facing * (p.scaleX || 1), p.scaleY || 1);
    ctx.rotate(dodgeTilt);

    art.drawFighter(ctx, {
      role: p.role,
      color: p.color,
      stride,
      swing: Math.sin(p.attackSwing * Math.PI),
      wave: now * 0.005 + p.walkPhase,
      flash: p.hurtFlash
    });

    ctx.restore();

    const hpRatio = Math.max(0, Math.min(1, p.hp / Math.max(1, p.maxHp)));
    if (!crowded || hpRatio < 1 || now - p.lastActedAt < NAME_PRIORITY_MS) {
      drawFighterBars(hpRatio, Math.max(0, Math.min(1, (p.ultCharge || 0) / 100)));
    }

    ctx.restore();
  }
}

function drawFighterBars(hpRatio, ultRatio) {
  const width = 58;
  ctx.fillStyle = '#141312';
  ctx.fillRect(-width / 2, -130, width, 9);
  ctx.fillStyle = hpRatio > 0.4 ? '#6f9e73' : '#d65f52';
  ctx.fillRect(-width / 2 + 1, -129, (width - 2) * hpRatio, 7);
  ctx.fillStyle = '#141312';
  ctx.fillRect(-width / 2, -121, width, 5);
  ctx.fillStyle = ultRatio >= 1 ? '#e59f47' : '#7da8c4';
  ctx.fillRect(-width / 2 + 1, -121, (width - 2) * ultRatio, 4);
}

/** Canvas text is scaled down with the arena on phones, so draw it larger there. */
function canvasTextZoom() {
  return isCompact() ? Math.max(1, 0.62 / compactScale) * 1.1 : 1;
}

/**
 * Draw as many names as fit without touching each other. Whoever acted most
 * recently goes first, so viewers can find themselves right after typing.
 */
function drawFighterNames(now) {
  const size = Math.round(20 * canvasTextZoom());
  const placed = [];
  const priority = (p) => (now - p.lastActedAt < NAME_PRIORITY_MS ? 2e9 : (p.ultCharge >= 100 ? 1e9 : 0)) + p.lastActedAt;
  const byPriority = Array.from(clientPlayers.values()).sort((a, b) => priority(b) - priority(a));

  ctx.save();
  ctx.font = `600 ${size}px Barlow, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#141312';
  for (const p of byPriority) {
    if (p.nameWidth === undefined || p.nameSize !== size) {
      p.nameWidth = ctx.measureText(p.displayName).width;
      p.nameSize = size;
    }
    const half = p.nameWidth / 2 + 6;
    const x = Math.max(half, Math.min(1920 - half, p.renderX));
    // Try the usual height, then one line up, before giving up on this name.
    const baseY = GROUND_Y - 138;
    const y = [baseY, baseY - size - 4].find((line) => !placed.some((o) => o.y === line && Math.abs(o.x - x) < o.half + half));
    if (y === undefined) continue;
    placed.push({ x, y, half });
    ctx.strokeText(p.displayName, x, y);
    ctx.fillStyle = p.ultCharge >= 100 ? '#f2b45e' : '#f2ede6';
    ctx.fillText(p.displayName, x, y);
  }
  ctx.restore();
}

function drawSkyBeams(dt) {
  for (let i = skyBeams.length - 1; i >= 0; i--) {
    const b = skyBeams[i];
    b.alpha -= dt * 2.4;
    if (b.alpha <= 0) {
      skyBeams.splice(i, 1);
      continue;
    }
    ctx.save();
    ctx.globalAlpha = b.alpha;
    ctx.strokeStyle = b.color;
    ctx.lineWidth = b.width * b.alpha;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(b.x, 120);
    ctx.lineTo(b.toX, b.toY);
    ctx.stroke();
    ctx.strokeStyle = '#f2ede6';
    ctx.lineWidth = b.width * b.alpha * 0.3;
    ctx.stroke();
    ctx.restore();
  }
}

function drawAfterimages(dt) {
  for (let i = afterimages.length - 1; i >= 0; i--) {
    const a = afterimages[i];
    a.alpha -= dt * 2.2;
    if (a.alpha <= 0) {
      afterimages.splice(i, 1);
      continue;
    }
    ctx.save();
    ctx.globalAlpha = a.alpha;
    ctx.translate(a.x, a.y);
    ctx.scale(a.facing, 1);
    if (a.isBoss) art.drawBoss(ctx, { id: clientBoss.id, weapon: 1.3, flash: 0.4 });
    else art.drawFighter(ctx, { role: a.role, color: a.color, stride: 0.8, flash: 0.4 });
    ctx.restore();
  }
}

function drawSlashArcs(dt) {
  for (let i = slashArcs.length - 1; i >= 0; i--) {
    const s = slashArcs[i];
    s.alpha -= dt * 4.5;
    if (s.alpha <= 0) {
      slashArcs.splice(i, 1);
      continue;
    }
    ctx.save();
    ctx.globalAlpha = s.alpha;
    ctx.translate(s.x, s.y);
    ctx.rotate(s.angle);
    if (s.flip) ctx.scale(1, -1);
    ctx.strokeStyle = s.color;
    ctx.lineWidth = s.thickness * s.alpha;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, s.radius, -s.arcSpan * 0.5, s.arcSpan * 0.5);
    ctx.stroke();

    ctx.strokeStyle = '#f2ede6';
    ctx.lineWidth = Math.max(2, s.thickness * s.alpha * 0.35);
    ctx.stroke();
    ctx.restore();
  }
}

function drawProjectiles(dt) {
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const proj = projectiles[i];
    proj.progress += dt * (proj.speed || 3.0);

    if (proj.progress >= 1) {
      spawnParticleBurst(proj.toX, proj.toY, proj.isCrit ? '#e59f47' : proj.color, proj.isCrit ? 14 : 8, proj.isCrit ? 'star' : 'circle');
      clientBoss.hitFlash = Math.max(clientBoss.hitFlash, proj.isCrit ? 0.8 : 0.35);
      clientBoss.recoilX = (proj.toX >= proj.startX ? 1 : -1) * (proj.isCrit ? 10 : 5);
      if (proj.isCrit && !prefersReducedMotion) {
        hitStopTimer = Math.max(hitStopTimer, 0.028);
      }
      projectiles.splice(i, 1);
      continue;
    }

    const t = proj.progress;
    const prevT = Math.max(0, t - 0.05);
    const arcLift = Math.sin(t * Math.PI) * (proj.role === 'archer' ? 78 : 26);
    const prevLift = Math.sin(prevT * Math.PI) * (proj.role === 'archer' ? 78 : 26);

    const curX = proj.startX + (proj.toX - proj.startX) * t;
    const curY = proj.startY + (proj.toY - proj.startY) * t - arcLift;
    const prevX = proj.startX + (proj.toX - proj.startX) * prevT;
    const prevY = proj.startY + (proj.toY - proj.startY) * prevT - prevLift;

    proj.trail.push({ x: curX, y: curY });
    if (proj.trail.length > 6) proj.trail.shift();

    ctx.save();
    if (proj.trail.length >= 2) {
      ctx.strokeStyle = proj.isCrit ? '#e59f47' : proj.color;
      ctx.lineWidth = proj.role === 'mage' ? 5 : 3;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.moveTo(proj.trail[0].x, proj.trail[0].y);
      for (let k = 1; k < proj.trail.length; k++) {
        ctx.lineTo(proj.trail[k].x, proj.trail[k].y);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    if (proj.role === 'archer') {
      const angle = Math.atan2(curY - prevY, curX - prevX);
      ctx.translate(curX, curY);
      ctx.rotate(angle);
      ctx.fillStyle = '#d6cfc4';
      ctx.fillRect(-16, -1.5, 26, 3);
      ctx.fillStyle = proj.isCrit ? '#de7b2f' : '#8b939c';
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(4, -4.5);
      ctx.lineTo(4, 4.5);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillStyle = proj.color;
      ctx.beginPath();
      ctx.arc(curX, curY, proj.isCrit ? 11 : 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f2ede6';
      ctx.beginPath();
      ctx.arc(curX, curY, proj.isCrit ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawAuras(dt) {
  for (let i = activeAuras.length - 1; i >= 0; i--) {
    const aura = activeAuras[i];
    aura.alpha -= dt * 1.4;
    if (aura.alpha <= 0) {
      activeAuras.splice(i, 1);
      continue;
    }
    ctx.save();
    ctx.strokeStyle = aura.color;
    ctx.globalAlpha = aura.alpha;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(aura.x, aura.y - 25, aura.radius * (1.1 - aura.alpha * 0.3), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function drawParticles(dt) {
  for (let i = 0; i < MAX_PARTICLES; i++) {
    const pt = particlePool[i];
    if (!pt.active) continue;

    pt.alpha -= dt * pt.decay;
    if (pt.alpha <= 0) {
      pt.active = false;
      continue;
    }

    if (pt.shape === 'ring') {
      pt.radius += (pt.maxRadius - pt.radius) * Math.min(1, dt * 8);
      ctx.save();
      ctx.globalAlpha = pt.alpha;
      ctx.strokeStyle = pt.color;
      ctx.lineWidth = 4 * pt.alpha + 1;
      ctx.beginPath();
      ctx.ellipse(pt.x, pt.y, pt.radius, pt.radius * 0.25, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      continue;
    }

    pt.vx *= Math.pow(pt.drag, dt * 60);
    pt.vy += pt.gravity * dt;
    pt.x += pt.vx * dt;
    pt.y += pt.vy * dt;
    pt.rotation += pt.vRot * dt;

    if (pt.shape === 'shard' && pt.y > GROUND_Y) {
      pt.y = GROUND_Y;
      pt.vy *= -0.45;
      pt.vx *= 0.7;
    }

    ctx.save();
    ctx.globalAlpha = Math.max(0, pt.alpha);
    ctx.fillStyle = pt.color;
    ctx.strokeStyle = pt.color;

    if (pt.shape === 'spark') {
      ctx.lineWidth = Math.max(2, pt.radius * 0.65);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pt.x, pt.y);
      ctx.lineTo(pt.x - pt.vx * 0.045, pt.y - pt.vy * 0.045);
      ctx.stroke();
    } else if (pt.shape === 'shard') {
      ctx.translate(pt.x, pt.y);
      ctx.rotate(pt.rotation);
      ctx.fillRect(-pt.radius, -pt.radius * 0.6, pt.radius * 2, pt.radius * 1.2);
    } else if (pt.shape === 'star') {
      drawStarShape(pt.x, pt.y, pt.radius * 1.6, pt.color);
    } else {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawStarShape(x, y, r, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.lineTo(r * 0.28, -r * 0.28);
  ctx.lineTo(r, 0);
  ctx.lineTo(r * 0.28, r * 0.28);
  ctx.lineTo(0, r);
  ctx.lineTo(-r * 0.28, r * 0.28);
  ctx.lineTo(-r, 0);
  ctx.lineTo(-r * 0.28, -r * 0.28);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawAmbientMotes(now, dt) {
  ctx.save();
  ctx.fillStyle = '#d8a675';
  for (let i = 0; i < ambientMotes.length; i++) {
    const e = ambientMotes[i];
    e.y += e.vy * dt;
    e.x += (e.vx + Math.sin(now * 0.002 + e.phase) * 8) * dt;
    if (e.y < 520) {
      e.y = 965 + Math.random() * 40;
      e.x = 100 + Math.random() * 1720;
    }
    ctx.globalAlpha = e.alpha * (0.65 + Math.sin(now * 0.005 + e.phase) * 0.35);
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawFloatingTexts(dt) {
  for (let i = floatingTexts.length - 1; i >= 0; i--) {
    const ft = floatingTexts[i];
    ft.age += dt;
    if (ft.hits && ft.age < 0.7) ft.alpha = 1.0;
    ft.y += ft.vy * dt * (ft.hits ? 0.35 : 1);
    ft.alpha -= dt * (ft.style === 'ULT' ? 0.72 : 0.95);
    ft.pop = Math.max(1.0, (ft.pop || 1.0) - dt * 2.5);

    if (ft.alpha <= 0) {
      floatingTexts.splice(i, 1);
      continue;
    }

    ctx.save();
    ctx.globalAlpha = Math.max(0, ft.alpha);
    ctx.font = `600 ${Math.round(23 * ft.scale * ft.pop)}px Barlow, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#141312';
    ctx.strokeText(ft.text, ft.x, ft.y);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, ft.x, ft.y);
    ctx.restore();
  }
}

// --- SERVERLESS DEMO ---
/** Run the same raid engine the server uses, right here in the page. */
function startDemo() {
  setConnectionStatus('local', 'Demo');
  demoEngine = createEngine({ emit: handleServerMessage, victoryMs: 12000 });
  ['!spawn warrior', '!spawn mage', '!spawn archer', '!spawn rogue']
    .forEach((command, i) => dispatchUserCommand(demoNames[i], command));
  setInterval(demoEngine.updateGameTick, 1000 / TICK_RATE);
  window.toggleAutoRaid();
}

// --- CONTROLS ---
const CHAT_NAME = 'You';
const DEMO_PARTY_SIZE = 6;
const demoNames = ['mira_k', 'TobyPlays', 'ashley_94', 'brennan', 'kestrel_tv', 'dario_m', 'sable_run', 'nina_gg'];

function postJson(url, body) {
  // A failed request means the server is down, which the connection status already shows.
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  }).catch(() => {});
}

function dispatchUserCommand(username, command) {
  if (demoEngine) demoEngine.handleChatCommand(username.toLowerCase(), username, command, null);
  else postJson('/api/simulate', { username, message: command });
}

window.selectBossById = function(bossId) {
  if (audioEngine) audioEngine.prime();
  if (demoEngine) demoEngine.control('boss', bossId);
  else postJson('/api/boss', { bossId });
};

window.controlRaid = function(action) {
  if (audioEngine) audioEngine.prime();
  if (demoEngine) demoEngine.control(action);
  else postJson('/api/raid', { action });
};

window.nextBoss = () => window.controlRaid('next');
window.togglePause = () => window.controlRaid(raidPaused ? 'resume' : 'pause');

window.sendChat = function(event) {
  event.preventDefault();
  if (audioEngine) audioEngine.prime();
  const text = chatInputEl.value.trim();
  if (!text) return;
  dispatchUserCommand(CHAT_NAME, text.startsWith('!') ? text : `!${text}`);
  chatInputEl.value = '';
};

window.copyObsUrl = async function() {
  const url = `${window.location.origin}/?obs=true`;
  try {
    await navigator.clipboard.writeText(url);
    setText(copyObsBtnEl, 'Copied');
  } catch {
    setText(copyObsBtnEl, url);
  }
  setTimeout(() => setText(copyObsBtnEl, 'Copy OBS link'), 2500);
};

window.toggleDebugPanel = function() {
  const isClosed = debugPanelEl.classList.contains('hidden');
  setControlsOpen(isClosed);
};

window.simCmd = function(command) {
  if (audioEngine) audioEngine.prime();
  const activePool = Array.from(clientPlayers.values()).map((p) => p.displayName);
  const pool = !command.startsWith('!spawn') && activePool.length > 0 ? activePool : demoNames;
  const randomUser = pool[Math.floor(Math.random() * pool.length)];
  dispatchUserCommand(randomUser, command);
};

window.simCrowdAttack = function() {
  if (audioEngine) audioEngine.prime();
  const targets = clientPlayers.size > 0
    ? Array.from(clientPlayers.values()).map((p) => p.displayName)
    : demoNames;
  targets.forEach((name, idx) => {
    setTimeout(() => dispatchUserCommand(name, '!attack'), idx * 70);
  });
};

window.dispatchDemoAction = function(action) {
  if (audioEngine) audioEngine.prime();
  const players = Array.from(clientPlayers.values());

  switch (action) {
    case 'spawnWarrior': window.simCmd('!spawn warrior'); break;
    case 'spawnArcher': window.simCmd('!spawn archer'); break;
    case 'spawnMage': window.simCmd('!spawn mage'); break;
    case 'spawnRogue': window.simCmd('!spawn rogue'); break;
    case 'crowdAttack': window.simCrowdAttack(); break;
    case 'allUlt':
      players.forEach((p, idx) => {
        setTimeout(() => dispatchUserCommand(p.displayName, '!ult'), idx * 70);
      });
      break;
    case 'allDodge':
      players.forEach((p, idx) => {
        setTimeout(() => dispatchUserCommand(p.displayName, '!dodge'), idx * 55);
      });
      break;
    case 'heal': window.simCmd('!heal'); break;
    case 'taunt': window.simCmd('!taunt'); break;
    case 'toggleAutoRaid': window.toggleAutoRaid(); break;
    case 'toggleSound': window.toggleSound(); break;
    case 'toggleBgMode': window.toggleBgMode(); break;
    case 'togglePause': window.togglePause(); break;
  }
};

function runAutoRaidStep() {
  if (!autoRaidEnabled) return;
  const players = Array.from(clientPlayers.values()).filter((p) => p.displayName !== CHAT_NAME);
  if (players.length < DEMO_PARTY_SIZE) {
    const roles = ['warrior', 'archer', 'mage', 'rogue'];
    const role = roles[players.length % roles.length];
    const newcomer = demoNames.find((name) => !clientPlayers.has(name.toLowerCase()));
    if (newcomer) dispatchUserCommand(newcomer, `!spawn ${role}`);
    return;
  }

  if (clientBoss.state === 'DEFEATED' || raidPaused) return;

  const readyUlt = players.find((p) => (p.ultCharge || 0) >= 100);
  if (readyUlt) {
    dispatchUserCommand(readyUlt.displayName, '!ult');
    return;
  }

  const hurtAlly = players.find((p) => p.hp < p.maxHp * 0.55);
  if (hurtAlly && Math.random() < 0.45) {
    const inRangeHealer = players.find((p) => Math.abs(p.x - hurtAlly.x) <= 260 && p.role === 'mage')
      || players.find((p) => Math.abs(p.x - hurtAlly.x) <= 260)
      || hurtAlly;
    dispatchUserCommand(inRangeHealer.displayName, '!heal');
    return;
  }

  if (clientBoss.state === 'WINDUP') {
    if (Math.random() < 0.65) {
      const dodger = players[Math.floor(Math.random() * players.length)];
      dispatchUserCommand(dodger.displayName, '!dodge');
    } else {
      const tank = players.find((p) => p.role === 'warrior') || players[0];
      dispatchUserCommand(tank.displayName, '!taunt');
    }
    return;
  }

  const attacker = players[Math.floor(Math.random() * players.length)];
  dispatchUserCommand(attacker.displayName, '!attack');
}

window.toggleAutoRaid = function() {
  if (audioEngine) audioEngine.prime();
  autoRaidEnabled = !autoRaidEnabled;
  if (autoRaidBtnEl) {
    autoRaidBtnEl.textContent = autoRaidEnabled ? 'Stop auto-raid' : 'Start auto-raid';
  }
  if (autoRaidEnabled && !autoRaidIntervalId) {
    autoRaidIntervalId = setInterval(runAutoRaidStep, 750);
  }
};

window.toggleSound = function() {
  if (!audioEngine) return;
  const next = audioEngine.setEnabled(!audioEngine.isEnabled());
  if (soundBtnLabelEl) {
    soundBtnLabelEl.textContent = next ? 'Audio on' : 'Audio off';
  }
  if (soundBtnEl) {
    soundBtnEl.classList.toggle('active', next);
  }
};

window.toggleBgMode = function() {
  obsPreviewBackdrop = !obsPreviewBackdrop;
  document.body.classList.toggle('obs-preview', obsPreviewBackdrop);
  if (bgModeBtnEl) {
    bgModeBtnEl.textContent = obsPreviewBackdrop ? 'Show arena' : 'Preview OBS';
    bgModeBtnEl.classList.toggle('active', obsPreviewBackdrop);
  }
};

if (soundBtnEl && audioEngine && audioEngine.isEnabled()) {
  if (soundBtnLabelEl) soundBtnLabelEl.textContent = 'Audio on';
  soundBtnEl.classList.add('active');
}

if (typeof document.addEventListener === 'function') {
  document.addEventListener('keydown', (event) => {
    if (isObsParam || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    const tag = event.target && event.target.tagName ? event.target.tagName.toUpperCase() : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (event.key === ' ' && tag === 'BUTTON') return; // Space already presses the focused button

    const key = (event.key || '').toLowerCase();
    const keyMap = {
      '1': 'spawnWarrior',
      '2': 'spawnArcher',
      '3': 'spawnMage',
      '4': 'spawnRogue',
      ' ': 'crowdAttack',
      'u': 'allUlt',
      'd': 'allDodge',
      'h': 'heal',
      't': 'taunt',
      'a': 'toggleAutoRaid',
      'm': 'toggleSound',
      'b': 'toggleBgMode',
      'p': 'togglePause'
    };

    const action = keyMap[key];
    if (action) {
      if (key === ' ') event.preventDefault();
      window.dispatchDemoAction(action);
    }
  });
}

for (const [index, boss] of BOSS_ROSTER.entries()) {
  const option = document.createElement('option');
  option.value = boss.id;
  option.textContent = `${index + 1}. ${boss.name}`;
  bossSelectEl.appendChild(option);
}
if (isDemo) {
  copyObsBtnEl.classList.add('hidden'); // the demo has no server for OBS to connect to
  startDemo();
} else {
  connectWebSocket();
}
requestAnimationFrame(renderLoop);
