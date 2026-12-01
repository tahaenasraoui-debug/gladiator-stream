/**
 * GLADIATOR STREAM - 60FPS HTML5 Canvas Renderer & Dual-Mode Engine
 */
const canvas = document.getElementById('arena-canvas');
const ctx = canvas.getContext('2d');
const overlayContainer = document.getElementById('overlay-container');

// HUD DOM References
const bossHudEl = document.getElementById('boss-hud');
const bossNameEl = document.getElementById('boss-name');
const bossTitleSubEl = document.getElementById('boss-title-sub');
const bossTierBadgeEl = document.getElementById('boss-tier-badge');
const bossHpFill = document.getElementById('boss-hp-fill');
const bossHpTrail = document.getElementById('boss-hp-damage-trail');
const bossHpText = document.getElementById('boss-hp-text');
const bossStatusBadge = document.getElementById('boss-status-badge');
const bossStatusTextEl = document.getElementById('boss-status-text');
const activeGladiatorsEl = document.getElementById('active-gladiators');
const connStatusEl = document.getElementById('conn-status');
const connStatusTextEl = document.getElementById('conn-status-text');
const emptyStateEl = document.getElementById('empty-state');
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
const victoryCountdownEl = document.getElementById('victory-countdown');
const debugPanelEl = document.getElementById('debug-panel');
const openControlsBtnEl = document.getElementById('open-controls-btn');
const bossSelectEl = document.getElementById('boss-select');
const autoRaidBtnEl = document.getElementById('btn-auto-raid');
const soundBtnEl = document.getElementById('btn-sound');
const soundBtnLabelEl = document.getElementById('btn-sound-label');
const bgModeBtnEl = document.getElementById('btn-bg-mode');

const audioEngine = (typeof window !== 'undefined' && window.GladiatorAudio)
  ? window.GladiatorAudio
  : null;

const prefersReducedMotion = (typeof window !== 'undefined' && typeof window.matchMedia === 'function')
  ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
  : false;

// --- CONSTANTS & STANDALONE STATE ---
const GROUND_Y = 960;
const ARENA_LEFT = 120;
const ARENA_RIGHT = 1800;
const ARENA_CENTER = 960;
const INK_COLOR = '#151311';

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

const ARENA_THEMES = {
  sandstone: {
    skyTop: '#1c1816',
    skyMid: '#2e241d',
    horizon: '#4a372a',
    farWall: '#251e19',
    arcade: '#382d25',
    arcadeShadow: '#201a15',
    sandLight: '#5a4635',
    sandDark: '#362a20',
    banner: '#8c3b2b',
    accent: '#de7b2f',
    flame: '#e28438'
  },
  slate: {
    skyTop: '#15181c',
    skyMid: '#222830',
    horizon: '#353e49',
    farWall: '#1b2026',
    arcade: '#2c333c',
    arcadeShadow: '#171b20',
    sandLight: '#3f454d',
    sandDark: '#262b30',
    banner: '#524b60',
    accent: '#91a7b8',
    flame: '#d98f4a'
  },
  moss: {
    skyTop: '#141b17',
    skyMid: '#202b24',
    horizon: '#324236',
    farWall: '#1a231d',
    arcade: '#2b382e',
    arcadeShadow: '#161e18',
    sandLight: '#3b4739',
    sandDark: '#232b22',
    banner: '#4e6347',
    accent: '#86a36b',
    flame: '#d99a48'
  },
  ash: {
    skyTop: '#191716',
    skyMid: '#292422',
    horizon: '#3f3632',
    farWall: '#211d1b',
    arcade: '#342e2b',
    arcadeShadow: '#1c1817',
    sandLight: '#49413b',
    sandDark: '#2c2723',
    banner: '#75382e',
    accent: '#c97b52',
    flame: '#de7b2f'
  },
  ember: {
    skyTop: '#1c1412',
    skyMid: '#30201b',
    horizon: '#4d3025',
    farWall: '#261915',
    arcade: '#3b2821',
    arcadeShadow: '#1f1512',
    sandLight: '#4f382e',
    sandDark: '#2f211b',
    banner: '#994228',
    accent: '#de7b2f',
    flame: '#ea8c38'
  },
  ochre: {
    skyTop: '#1e1914',
    skyMid: '#33291e',
    horizon: '#52412e',
    farWall: '#292219',
    arcade: '#403528',
    arcadeShadow: '#221c15',
    sandLight: '#61503b',
    sandDark: '#3b3024',
    banner: '#9e6c32',
    accent: '#d6a149',
    flame: '#e5943c'
  }
};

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

const localGame = {
  running: false,
  phase: 'COMBAT',
  victoryTimer: 0,
  bossIndex: 0,
  bossTier: 1,
  combo: { count: 0, expiresAt: 0 },
  players: new Map(),
  leaderboard: [],
  boss: {
    id: BOSS_ROSTER[0].id,
    name: BOSS_ROSTER[0].name,
    title: BOSS_ROSTER[0].title,
    theme: BOSS_ROSTER[0].theme,
    phase: 1,
    x: ARENA_CENTER,
    y: GROUND_Y,
    hp: BOSS_ROSTER[0].baseHp,
    maxHp: BOSS_ROSTER[0].baseHp,
    baseHp: BOSS_ROSTER[0].baseHp,
    state: 'IDLE',
    stateTimer: 75,
    target: null,
    facing: 1,
    attackRadius: 240,
    meteorTargets: [],
    chargeTargetX: ARENA_CENTER,
    tauntMitigated: false,
    nextAttackType: null
  }
};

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
  hp: BOSS_ROSTER[0].baseHp,
  maxHp: BOSS_ROSTER[0].baseHp,
  state: 'IDLE',
  facing: 1,
  attackRadius: 240,
  weaponAngle: 0.15,
  hitFlash: 0,
  recoilX: 0
};

// Detect OBS transparent mode, debug drawer, or static host
const searchParams = new URLSearchParams(window.location.search || '');
const isObsParam = searchParams.get('obs') === 'true' || searchParams.get('transparent') === 'true';
const isStaticHost = window.location.hostname.includes('github.io') || window.location.protocol === 'file:';
const isDebugParam = searchParams.get('debug') === 'true';
let standaloneMode = isStaticHost;

function fitOverlayToWindow() {
  if (!document.body.classList.contains('stage-mode')) return;
  const scale = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
  overlayContainer.style.transform = `scale(${scale})`;
}

function setControlsOpen(open) {
  if (!debugPanelEl || !openControlsBtnEl) return;
  if (open) {
    debugPanelEl.classList.remove('hidden');
    openControlsBtnEl.classList.add('hidden');
  } else {
    debugPanelEl.classList.add('hidden');
    openControlsBtnEl.classList.remove('hidden');
  }
}

function enableStageChrome(openDrawerByDefault) {
  if (isObsParam) return;
  if (document.documentElement && document.documentElement.classList) {
    document.documentElement.classList.add('stage-mode');
  }
  document.body.classList.add('stage-mode');
  fitOverlayToWindow();
  window.addEventListener('resize', fitOverlayToWindow);
  setControlsOpen(Boolean(openDrawerByDefault));
}

if (isObsParam) {
  document.body.classList.add('obs-mode');
} else {
  enableStageChrome(isDebugParam || isStaticHost);
}

function setConnectionStatus(mode, label) {
  if (!connStatusEl || !connStatusTextEl) return;
  connStatusEl.className = `conn-${mode}`;
  connStatusTextEl.textContent = label;
}

// --- WEBSOCKET CONNECTION WITH AUTOMATIC STANDALONE FALLBACK ---
function connectWebSocket() {
  if (standaloneMode) {
    setConnectionStatus('local', 'Local preview');
    startStandaloneEngine();
    return;
  }

  try {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}`);

    ws.onopen = () => {
      setConnectionStatus('live', 'Live server');
    };

    ws.onmessage = (event) => {
      const { type, payload } = JSON.parse(event.data);
      handleServerMessage(type, payload);
    };

    ws.onerror = () => {
      enableStandaloneFallback();
    };

    ws.onclose = () => {
      if (!standaloneMode) {
        enableStandaloneFallback();
      }
    };
  } catch (err) {
    enableStandaloneFallback();
  }
}

function enableStandaloneFallback() {
  if (standaloneMode) return;
  standaloneMode = true;
  setConnectionStatus('local', 'Local preview');
  if (!isObsParam) {
    enableStageChrome(true);
  }
  startStandaloneEngine();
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
      spawnFloatingText(payload.x, payload.y, payload.text, payload.color, payload.style);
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
      showVictoryBanner(payload.killer, payload.leaderboard);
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
        showPhaseBanner(payload.bossName, `Tier ${payload.tier || 1} arena encounter`);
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

  if (bossNameEl) bossNameEl.textContent = clientBoss.name;
  if (bossTitleSubEl) bossTitleSubEl.textContent = clientBoss.title;
  if (bossTierBadgeEl) {
    bossTierBadgeEl.textContent = `Boss ${clientBoss.index + 1} of ${clientBoss.totalBosses} · Tier ${clientBoss.tier} · Phase ${clientBoss.phase}`;
  }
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
  bossHpText.textContent = `${clientBoss.hp.toLocaleString()} / ${clientBoss.maxHp.toLocaleString()} HP`;

  const statusText = BOSS_STATUS_LABELS[clientBoss.state] || clientBoss.state;
  if (bossStatusTextEl) {
    bossStatusTextEl.textContent = statusText;
  } else {
    bossStatusBadge.textContent = statusText;
  }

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

  // Update Raid Combo HUD
  if (raidComboBoxEl && raidComboCountEl && raidComboBonusEl) {
    const comboCount = state.combo ? state.combo.count : 0;
    const comboMult = state.combo ? state.combo.multiplier : 1;
    if (comboCount >= 2) {
      raidComboBoxEl.classList.remove('hidden');
      raidComboCountEl.textContent = `${comboCount}x`;
      const bonusPct = Math.round((comboMult - 1) * 100);
      raidComboBonusEl.textContent = `+${bonusPct}% damage`;
    } else {
      raidComboBoxEl.classList.add('hidden');
    }
  }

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
        prevHp: srvPlayer.hp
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
      p.taunting = srvPlayer.taunting;
      p.ultCharge = srvPlayer.ultCharge || 0;
      p.dodging = Boolean(srvPlayer.dodging);
      p.empowered = Boolean(srvPlayer.empowered);
      p.facing = srvPlayer.facing;
      if (srvPlayer.animState === 'ATTACK' || srvPlayer.animState === 'ULTIMATE') {
        p.attackSwing = 1.0;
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

  activeGladiatorsEl.textContent = `${clientPlayers.size} ${clientPlayers.size === 1 ? 'fighter' : 'fighters'}`;
  if (emptyStateEl) {
    if (clientPlayers.size === 0) {
      emptyStateEl.classList.remove('hidden');
    } else {
      emptyStateEl.classList.add('hidden');
    }
  }

  if (state.phase === 'VICTORY') {
    victoryCountdownEl.textContent = `Next boss in ${state.victoryRemainingSec}s`;
  }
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
}

function showVictoryBanner(killer, leaderboard) {
  victoryKillerEl.textContent = `Final Blow Delivered By: ${killer}`;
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
    pt.radius = shape === 'smoke' ? (10 + Math.random() * 14) : (2.5 + Math.random() * 4);
    pt.maxRadius = pt.radius * 2;
    pt.color = color;
    pt.alpha = 1.0;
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

function spawnFloatingText(x, y, text, color, style) {
  const isUlt = style === 'ULT';
  const isCrit = style === 'CRIT';
  floatingTexts.push({
    x,
    y,
    text,
    color,
    style,
    vy: isUlt ? -125 : (isCrit ? -105 : -78),
    alpha: 1.0,
    scale: isUlt ? 1.4 : (isCrit ? 1.2 : 1.0),
    pop: 1.3
  });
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
  spawnParticleBurst(payload.fromX, payload.y - 22, '#9e9488', 10, 'smoke');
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
    drawArenaBackdrop(now);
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
  drawFloatingTexts(dt);

  ctx.restore();
  requestAnimationFrame(renderLoop);
}

// --- PAINTED COLOSSEUM BACKDROP & FLOOR ---
function drawArenaBackdrop(now) {
  const pal = ARENA_THEMES[clientBoss.theme] || ARENA_THEMES.sandstone;

  // 1. Atmospheric dusk sky
  const skyGrad = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
  skyGrad.addColorStop(0, pal.skyTop);
  skyGrad.addColorStop(0.62, pal.skyMid);
  skyGrad.addColorStop(1, pal.horizon);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, 1920, GROUND_Y);

  // 2. Far outer colosseum wall & distant watchtowers
  ctx.fillStyle = pal.farWall;
  ctx.beginPath();
  ctx.moveTo(0, 510);
  for (let x = 0; x <= 1920; x += 160) {
    const archDip = Math.sin((x / 1920) * Math.PI) * 75;
    ctx.lineTo(x, 470 - archDip);
    ctx.lineTo(x + 70, 470 - archDip);
    ctx.lineTo(x + 70, 445 - archDip);
    ctx.lineTo(x + 125, 445 - archDip);
    ctx.lineTo(x + 125, 470 - archDip);
  }
  ctx.lineTo(1920, GROUND_Y);
  ctx.lineTo(0, GROUND_Y);
  ctx.closePath();
  ctx.fill();

  // 3. Soft horizon mist band separating far wall & midground arcade
  const mistGrad = ctx.createLinearGradient(0, 460, 0, 740);
  mistGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
  mistGrad.addColorStop(0.55, 'rgba(216, 166, 117, 0.08)');
  mistGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = mistGrad;
  ctx.fillRect(0, 460, 1920, 280);

  // 4. Midground Colosseum Arcade (10 curved stone arches, columns, stepped tiers, banners & wall sconces)
  const archTopY = 585;
  const archBaseY = GROUND_Y;
  const colCount = 10;
  const spanW = 1920 / colCount;

  // Stepped rear seating silhouette behind arches
  ctx.fillStyle = pal.arcadeShadow;
  ctx.fillRect(0, archTopY + 30, 1920, archBaseY - (archTopY + 30));
  ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
  for (let row = 0; row < 5; row++) {
    ctx.fillRect(0, archTopY + 65 + row * 48, 1920, 12);
  }

  // Stone upper cornice beam
  ctx.fillStyle = pal.arcade;
  ctx.fillRect(0, archTopY - 26, 1920, 46);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.fillRect(0, archTopY + 14, 1920, 10);

  for (let i = 0; i <= colCount; i++) {
    const cx = i * spanW;

    // Arch spandrel between pillars
    if (i < colCount) {
      const midX = cx + spanW * 0.5;
      ctx.fillStyle = pal.arcade;
      ctx.beginPath();
      ctx.moveTo(cx, archTopY + 14);
      ctx.lineTo(cx + spanW, archTopY + 14);
      ctx.lineTo(cx + spanW, archTopY + 125);
      ctx.arc(midX, archTopY + 125, spanW * 0.38, 0, Math.PI, true);
      ctx.lineTo(cx, archTopY + 125);
      ctx.closePath();
      ctx.fill();

      // Subtle stone rim along arch curve
      ctx.strokeStyle = 'rgba(242, 237, 230, 0.08)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(midX, archTopY + 125, spanW * 0.38, Math.PI, 0);
      ctx.stroke();

      // Swaying tattered war banners on alternating bays
      if (i % 2 === 1) {
        const sway = Math.sin(now * 0.0018 + i) * 6;
        ctx.fillStyle = pal.banner;
        ctx.strokeStyle = INK_COLOR;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(midX - 18, archTopY + 16);
        ctx.lineTo(midX + 18, archTopY + 16);
        ctx.lineTo(midX + 16 + sway, archTopY + 132);
        ctx.lineTo(midX + sway * 0.6, archTopY + 114);
        ctx.lineTo(midX - 16 + sway, archTopY + 138);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    // Carved stone pier / column
    const pierW = 46;
    ctx.fillStyle = pal.arcade;
    ctx.fillRect(cx - pierW / 2, archTopY + 14, pierW, archBaseY - archTopY - 14);
    // Shaded column side
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.fillRect(cx + 2, archTopY + 14, pierW / 2 - 2, archBaseY - archTopY - 14);
    // Column capital & plinth
    ctx.fillStyle = pal.sandLight;
    ctx.fillRect(cx - pierW * 0.65, archTopY + 14, pierW * 1.3, 16);
    ctx.fillRect(cx - pierW * 0.65, archBaseY - 22, pierW * 1.3, 22);

    // Torch sconces on piers (skipping extreme outer edges where braziers sit)
    if (i > 0 && i < colCount && i % 2 === 0) {
      const torchY = archTopY + 160;
      const flicker = Math.sin(now * 0.014 + i * 2.1) * 3;
      const glow = ctx.createRadialGradient(cx, torchY - 10, 4, cx, torchY - 10, 74);
      glow.addColorStop(0, 'rgba(222, 123, 47, 0.22)');
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, torchY - 10, 74, 0, Math.PI * 2);
      ctx.fill();

      // Iron bracket
      ctx.fillStyle = '#1b1917';
      ctx.fillRect(cx - 4, torchY - 6, 8, 22);
      // Warm flame tongue
      ctx.fillStyle = pal.flame;
      ctx.beginPath();
      ctx.moveTo(cx - 7, torchY - 6);
      ctx.quadraticCurveTo(cx - 8, torchY - 22, cx + flicker * 0.4, torchY - 30 - Math.abs(flicker));
      ctx.quadraticCurveTo(cx + 8, torchY - 22, cx + 7, torchY - 6);
      ctx.closePath();
      ctx.fill();
    }
  }

  // 5. Subtle warm diagonal dust shafts
  ctx.save();
  ctx.fillStyle = 'rgba(242, 237, 230, 0.028)';
  for (let s = 0; s < 3; s++) {
    const sx = 280 + s * 520;
    ctx.beginPath();
    ctx.moveTo(sx, 220);
    ctx.lineTo(sx + 160, 220);
    ctx.lineTo(sx + 340, GROUND_Y);
    ctx.lineTo(sx + 130, GROUND_Y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawArenaFloor(now) {
  const pal = ARENA_THEMES[clientBoss.theme] || ARENA_THEMES.sandstone;

  // Packed arena sand & stone slab foreground
  const floorGrad = ctx.createLinearGradient(0, GROUND_Y - 8, 0, 1080);
  floorGrad.addColorStop(0, pal.sandLight);
  floorGrad.addColorStop(0.22, pal.sandDark);
  floorGrad.addColorStop(1, '#181512');
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, GROUND_Y - 6, 1920, 126);

  // Carved perimeter curb rim
  ctx.fillStyle = 'rgba(242, 237, 230, 0.12)';
  ctx.fillRect(0, GROUND_Y - 6, 1920, 4);
  ctx.strokeStyle = INK_COLOR;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, GROUND_Y - 6);
  ctx.lineTo(1920, GROUND_Y - 6);
  ctx.stroke();

  // Perspective flagstone slabs
  ctx.save();
  ctx.strokeStyle = 'rgba(21, 19, 17, 0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = -8; i <= 8; i++) {
    const topX = ARENA_CENTER + i * 110;
    const botX = ARENA_CENTER + i * 145;
    ctx.moveTo(topX, GROUND_Y);
    ctx.lineTo(botX, 1080);
  }
  ctx.moveTo(0, GROUND_Y + 36);
  ctx.lineTo(1920, GROUND_Y + 36);
  ctx.moveTo(0, GROUND_Y + 78);
  ctx.lineTo(1920, GROUND_Y + 78);
  ctx.stroke();
  ctx.restore();

  // Central iron pit drain grate (grounded realistic arena landmark)
  ctx.save();
  ctx.translate(ARENA_CENTER, GROUND_Y + 24);
  ctx.fillStyle = '#1b1917';
  ctx.strokeStyle = '#3d3833';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(0, 0, 130, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#2d2926';
  ctx.lineWidth = 2;
  for (let gx = -90; gx <= 90; gx += 30) {
    ctx.beginPath();
    ctx.moveTo(gx, -10);
    ctx.lineTo(gx, 10);
    ctx.stroke();
  }
  ctx.restore();

  // Left & Right Stone Braziers
  drawBrazier(92, GROUND_Y + 8, now, pal);
  drawBrazier(1828, GROUND_Y + 8, now + 1100, pal);
}

function drawBrazier(x, baseY, now, pal) {
  const flicker = Math.sin(now * 0.015) * 5 + Math.cos(now * 0.023) * 3;

  // Warm sand pool
  const glow = ctx.createRadialGradient(x, baseY - 6, 8, x, baseY - 6, 115);
  glow.addColorStop(0, 'rgba(222, 123, 47, 0.28)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.ellipse(x, baseY + 4, 115, 22, 0, 0, Math.PI * 2);
  ctx.fill();

  // Stone pedestal
  ctx.fillStyle = '#2f2b27';
  ctx.strokeStyle = INK_COLOR;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(x - 24, baseY);
  ctx.lineTo(x - 16, baseY - 76);
  ctx.lineTo(x + 16, baseY - 76);
  ctx.lineTo(x + 24, baseY);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Iron basin
  ctx.fillStyle = '#1b1917';
  ctx.beginPath();
  ctx.moveTo(x - 28, baseY - 76);
  ctx.lineTo(x + 28, baseY - 76);
  ctx.lineTo(x + 19, baseY - 62);
  ctx.lineTo(x - 19, baseY - 62);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Painterly flame tongues
  ctx.fillStyle = '#b84a39';
  ctx.beginPath();
  ctx.moveTo(x - 16, baseY - 76);
  ctx.quadraticCurveTo(x - 18, baseY - 110, x + flicker * 0.35, baseY - 134 - Math.abs(flicker));
  ctx.quadraticCurveTo(x + 18, baseY - 110, x + 16, baseY - 76);
  ctx.fill();

  ctx.fillStyle = pal.flame;
  ctx.beginPath();
  ctx.moveTo(x - 10, baseY - 76);
  ctx.quadraticCurveTo(x - 10, baseY - 102, x + flicker * 0.2, baseY - 118 - Math.abs(flicker) * 0.5);
  ctx.quadraticCurveTo(x + 10, baseY - 102, x + 10, baseY - 76);
  ctx.fill();

  ctx.fillStyle = '#f2d399';
  ctx.beginPath();
  ctx.ellipse(x, baseY - 88, 5, 10, 0, 0, Math.PI * 2);
  ctx.fill();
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
  } else if (type === 'AOE_SLAM') {
    const width = telegraphZone.radius * 2;
    ctx.fillRect(clientBoss.x - telegraphZone.radius, GROUND_Y - 18, width, 24);
    ctx.fillStyle = 'rgba(222, 123, 47, 0.25)';
    ctx.fillRect(clientBoss.x - telegraphZone.radius * progress, GROUND_Y - 18, width * progress, 24);
    ctx.strokeRect(clientBoss.x - telegraphZone.radius, GROUND_Y - 18, width, 24);
  } else {
    const startX = clientBoss.facing === 1 ? clientBoss.x : clientBoss.x - telegraphZone.radius;
    ctx.fillRect(startX, GROUND_Y - 18, telegraphZone.radius, 24);
    const fillStart = clientBoss.facing === 1 ? clientBoss.x : clientBoss.x - telegraphZone.radius * progress;
    ctx.fillStyle = 'rgba(222, 123, 47, 0.25)';
    ctx.fillRect(fillStart, GROUND_Y - 18, telegraphZone.radius * progress, 24);
    ctx.strokeRect(startX, GROUND_Y - 18, telegraphZone.radius, 24);
  }
  ctx.restore();
}

// --- 6 ILLUSTRATED BOSS RIGS (~245-270px TALL) ---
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

  const breath = Math.sin(now * 0.004) * 4.5;
  const isMoving = Math.abs(clientBoss.targetX - clientBoss.x) > 3;
  const stride = isMoving ? Math.sin(now * 0.015) * 14 : 0;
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

  const id = clientBoss.id;
  if (id === 'corvus') {
    drawCorvusRig(now, breath, stride, staggerDrop);
  } else if (id === 'oakhide') {
    drawOakhideRig(now, breath, stride, staggerDrop);
  } else if (id === 'veylen') {
    drawVeylenRig(now, breath, stride, staggerDrop);
  } else if (id === 'maren') {
    drawMarenRig(now, breath, stride, staggerDrop);
  } else if (id === 'voss') {
    drawVossRig(now, breath, stride, staggerDrop);
  } else {
    drawBrutusRig(now, breath, stride, staggerDrop);
  }

  if (clientBoss.hitFlash > 0.08) {
    ctx.globalAlpha = clientBoss.hitFlash * 0.35;
    ctx.fillStyle = '#f2ede6';
    ctx.beginPath();
    ctx.ellipse(0, -125 + staggerDrop, 72, 105, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  ctx.restore();

  // Stagger indicator (3 subtle brass stars circling above)
  if (clientBoss.state === 'STAGGERED') {
    ctx.save();
    ctx.translate(bx, by - 255 + staggerDrop);
    for (let i = 0; i < 3; i++) {
      const a = now * 0.007 + (i * Math.PI * 2) / 3;
      drawStarShape(Math.cos(a) * 38, Math.sin(a) * 9, 6.5, '#e59f47');
    }
    ctx.restore();
  }
}

function drawBossBoots(stride, legColor, bootColor, legW, legSpan) {
  ctx.lineWidth = 2.8;
  ctx.strokeStyle = INK_COLOR;
  [-legSpan, legSpan].forEach((lx, idx) => {
    const s = idx === 0 ? stride * 0.6 : -stride * 0.6;
    ctx.fillStyle = legColor;
    ctx.beginPath();
    ctx.roundRect(lx - legW / 2 + s, -72, legW, 44, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = bootColor;
    ctx.beginPath();
    ctx.roundRect(lx - legW * 0.55 + s, -32, legW * 1.35, 32, 6);
    ctx.fill();
    ctx.stroke();
  });
}

// 1. Brutus the Iron Butcher
function drawBrutusRig(now, breath, stride, staggerDrop) {
  const yOff = breath + staggerDrop;
  const kiltWave = Math.sin(now * 0.005) * 6;

  drawBossBoots(stride, '#2b2420', '#4a433d', 28, 34);

  // Tattered chained arena kilt
  ctx.fillStyle = '#6e3229';
  ctx.strokeStyle = INK_COLOR;
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.moveTo(-48, -78 + yOff * 0.5);
  ctx.lineTo(48, -78 + yOff * 0.5);
  ctx.lineTo(54 + kiltWave, -22);
  ctx.lineTo(14 + kiltWave * 0.5, -32);
  ctx.lineTo(-10 + kiltWave * 0.5, -20);
  ctx.lineTo(-54 + kiltWave, -26);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Hulking scarred torso
  ctx.fillStyle = '#735648';
  ctx.beginPath();
  ctx.moveTo(-52, -74 + yOff * 0.5);
  ctx.lineTo(-68, -166 + yOff);
  ctx.lineTo(0, -184 + yOff);
  ctx.lineTo(68, -166 + yOff);
  ctx.lineTo(52, -74 + yOff * 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Shaded pectoral side
  ctx.fillStyle = 'rgba(21, 19, 17, 0.25)';
  ctx.beginPath();
  ctx.moveTo(-68, -166 + yOff);
  ctx.lineTo(-6, -178 + yOff);
  ctx.lineTo(-6, -74 + yOff * 0.5);
  ctx.lineTo(-52, -74 + yOff * 0.5);
  ctx.closePath();
  ctx.fill();

  // Diagonal leather harness & studded belt
  ctx.fillStyle = '#36271e';
  ctx.beginPath();
  ctx.moveTo(-58, -166 + yOff);
  ctx.lineTo(-34, -174 + yOff);
  ctx.lineTo(46, -78 + yOff * 0.5);
  ctx.lineTo(22, -74 + yOff * 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillRect(-54, -84 + yOff * 0.5, 108, 16);
  ctx.strokeRect(-54, -84 + yOff * 0.5, 108, 16);

  // Heavy asymmetrical riveted iron pauldron (back shoulder)
  ctx.fillStyle = '#5c554e';
  ctx.beginPath();
  ctx.ellipse(-56, -158 + yOff, 32, 24, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Rivets
  ctx.fillStyle = '#b8afa5';
  [-68, -56, -42].forEach((rx) => {
    ctx.beginPath();
    ctx.arc(rx, -162 + yOff, 3, 0, Math.PI * 2);
    ctx.fill();
  });

  // Iron Executioner Hood-Helm
  ctx.fillStyle = '#47423e';
  ctx.beginPath();
  ctx.moveTo(-26, -172 + yOff);
  ctx.lineTo(-24, -220 + yOff);
  ctx.quadraticCurveTo(0, -242 + yOff, 26, -216 + yOff);
  ctx.lineTo(28, -172 + yOff);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Brow slits
  ctx.fillStyle = '#141312';
  ctx.fillRect(4, -202 + yOff, 16, 6);
  ctx.fillStyle = '#de7b2f';
  ctx.fillRect(8, -200 + yOff, 8, 3);

  // Articulated arm & Oversized Notched Butcher Cleaver
  ctx.save();
  ctx.translate(48, -144 + yOff);
  ctx.rotate(clientBoss.weaponAngle);
  // Gauntlet forearm
  ctx.fillStyle = '#5c554e';
  ctx.beginPath();
  ctx.roundRect(-12, -16, 24, 48, 6);
  ctx.fill();
  ctx.stroke();

  // Heavy iron handle
  ctx.fillStyle = '#3d2c20';
  ctx.fillRect(-6, -124, 12, 134);
  ctx.strokeRect(-6, -124, 12, 134);

  // Massive notched cleaver blade
  ctx.fillStyle = '#75706b';
  ctx.beginPath();
  ctx.moveTo(6, -126);
  ctx.lineTo(66, -138);
  ctx.lineTo(72, -88);
  ctx.lineTo(54, -84);
  ctx.lineTo(60, -72);
  ctx.lineTo(68, -62);
  ctx.lineTo(58, -32);
  ctx.lineTo(6, -42);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Honed blade edge
  ctx.strokeStyle = '#d8cfc4';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(62, -134);
  ctx.lineTo(68, -90);
  ctx.stroke();
  ctx.restore();
}

// 2. Lady Corvus of the Bell
function drawCorvusRig(now, breath, stride, staggerDrop) {
  const yOff = breath + staggerDrop;
  const coatWave = Math.sin(now * 0.006) * 10;

  drawBossBoots(stride, '#1c1b1d', '#2b292c', 18, 24);

  // Ornate Tarnished-Brass Bell Arch behind collar
  ctx.strokeStyle = '#9c7c48';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(0, -196 + yOff, 58, Math.PI * 1.05, Math.PI * 1.95);
  ctx.stroke();
  // Hanging small ritual bell
  ctx.fillStyle = '#b59255';
  ctx.strokeStyle = INK_COLOR;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-46, -214 + yOff);
  ctx.lineTo(-36, -214 + yOff);
  ctx.lineTo(-32, -198 + yOff);
  ctx.lineTo(-50, -198 + yOff);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Split dark wool inquisitor coat
  ctx.fillStyle = '#252629';
  ctx.strokeStyle = INK_COLOR;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-34, -184 + yOff);
  ctx.lineTo(34, -184 + yOff);
  ctx.lineTo(54 + coatWave, -14);
  ctx.lineTo(8 + coatWave * 0.4, -26);
  ctx.lineTo(-4 + coatWave * 0.4, -14);
  ctx.lineTo(-52 + coatWave, -22);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Layered Feathered Raven Mantle
  ctx.fillStyle = '#18181b';
  ctx.beginPath();
  ctx.moveTo(-58, -158 + yOff);
  ctx.lineTo(-44, -190 + yOff);
  ctx.lineTo(0, -196 + yOff);
  ctx.lineTo(44, -190 + yOff);
  ctx.lineTo(58, -158 + yOff);
  ctx.lineTo(34, -138 + yOff);
  ctx.lineTo(0, -148 + yOff);
  ctx.lineTo(-34, -138 + yOff);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Hood & Pale Bone Beaked Mask
  ctx.fillStyle = '#212226';
  ctx.beginPath();
  ctx.arc(-2, -214 + yOff, 28, Math.PI * 0.75, Math.PI * 2.15);
  ctx.lineTo(14, -188 + yOff);
  ctx.lineTo(-26, -188 + yOff);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Sculpted beak mask
  ctx.fillStyle = '#d6cfc4';
  ctx.beginPath();
  ctx.moveTo(4, -224 + yOff);
  ctx.lineTo(42, -206 + yOff);
  ctx.lineTo(8, -192 + yOff);
  ctx.lineTo(-4, -208 + yOff);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#141312';
  ctx.beginPath();
  ctx.arc(10, -213 + yOff, 3.5, 0, Math.PI * 2);
  ctx.fill();

  // Hooked Inquisitor Poleaxe
  ctx.save();
  ctx.translate(38, -154 + yOff);
  ctx.rotate(clientBoss.weaponAngle);
  ctx.fillStyle = '#3d2c20';
  ctx.fillRect(-4, -145, 8, 190);
  ctx.strokeRect(-4, -145, 8, 190);

  ctx.fillStyle = '#8b939c';
  ctx.beginPath();
  ctx.moveTo(4, -142);
  ctx.lineTo(48, -162);
  ctx.quadraticCurveTo(60, -120, 32, -92);
  ctx.lineTo(4, -104);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

// 3. Oakhide the Bog Stalker
function drawOakhideRig(now, breath, stride, staggerDrop) {
  const yOff = breath + staggerDrop;
  drawBossBoots(stride, '#2b241d', '#3a3228', 30, 38);

  // Gnarled broad hunched back & bark torso
  ctx.fillStyle = '#3e3328';
  ctx.strokeStyle = INK_COLOR;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-58, -68 + yOff * 0.5);
  ctx.quadraticCurveTo(-84, -164 + yOff, -24, -200 + yOff);
  ctx.quadraticCurveTo(42, -206 + yOff, 68, -138 + yOff);
  ctx.lineTo(46, -68 + yOff * 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Draped marsh moss patches
  ctx.fillStyle = '#4d6647';
  ctx.beginPath();
  ctx.ellipse(-28, -172 + yOff, 32, 16, -0.3, 0, Math.PI * 2);
  ctx.ellipse(26, -152 + yOff, 22, 14, 0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Forward-set beast skull/brow head
  ctx.fillStyle = '#4a3d30';
  ctx.beginPath();
  ctx.arc(24, -166 + yOff, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Wide Asymmetric Stag Antlers
  ctx.strokeStyle = '#8a7a63';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(10, -190 + yOff);
  ctx.lineTo(-18, -238 + yOff);
  ctx.lineTo(-42, -254 + yOff);
  ctx.moveTo(-18, -238 + yOff);
  ctx.lineTo(-8, -264 + yOff);
  ctx.moveTo(32, -190 + yOff);
  ctx.lineTo(54, -236 + yOff);
  ctx.lineTo(76, -246 + yOff);
  ctx.moveTo(54, -236 + yOff);
  ctx.lineTo(56, -262 + yOff);
  ctx.stroke();

  // Warm amber lantern eyes
  ctx.fillStyle = '#e59f47';
  ctx.beginPath();
  ctx.arc(36, -168 + yOff, 4.5, 0, Math.PI * 2);
  ctx.arc(20, -168 + yOff, 4, 0, Math.PI * 2);
  ctx.fill();

  // Ironwood-and-stone War Club
  ctx.save();
  ctx.translate(46, -124 + yOff);
  ctx.rotate(clientBoss.weaponAngle);
  ctx.fillStyle = '#4f3a29';
  ctx.strokeStyle = INK_COLOR;
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.moveTo(-7, 10);
  ctx.lineTo(-14, -118);
  ctx.lineTo(18, -122);
  ctx.lineTo(8, 10);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Bound stone head
  ctx.fillStyle = '#5c5a55';
  ctx.beginPath();
  ctx.roundRect(-24, -142, 52, 34, 8);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

// 4. Sir Veylen the Broken
function drawVeylenRig(now, breath, stride, staggerDrop) {
  const yOff = breath + staggerDrop;
  const cloakWave = Math.sin(now * 0.0055) * 9;

  drawBossBoots(stride, '#383432', '#524c48', 24, 30);

  // Tattered ochre-crimson cloak
  ctx.fillStyle = '#6b3228';
  ctx.strokeStyle = INK_COLOR;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-28, -182 + yOff);
  ctx.lineTo(-68 + cloakWave, -14);
  ctx.lineTo(-12, -24);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Snapped spear shaft jutting from rear pauldron
  ctx.fillStyle = '#543c29';
  ctx.save();
  ctx.translate(-34, -165 + yOff);
  ctx.rotate(-0.65);
  ctx.fillRect(-3, -52, 6, 70);
  ctx.strokeRect(-3, -52, 6, 70);
  ctx.restore();

  // Fluted Dented Steel Breastplate
  ctx.fillStyle = '#5c5854';
  ctx.beginPath();
  ctx.moveTo(-42, -74 + yOff * 0.5);
  ctx.lineTo(-56, -166 + yOff);
  ctx.lineTo(0, -184 + yOff);
  ctx.lineTo(56, -166 + yOff);
  ctx.lineTo(42, -74 + yOff * 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Surcoat trim & deep diagonal armor crack
  ctx.strokeStyle = '#141312';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-36, -142 + yOff);
  ctx.lineTo(-8, -118 + yOff);
  ctx.lineTo(22, -98 + yOff);
  ctx.stroke();

  // Pauldrons
  ctx.fillStyle = '#6e6862';
  ctx.strokeStyle = INK_COLOR;
  ctx.lineWidth = 2.6;
  [-50, 50].forEach((px) => {
    ctx.beginPath();
    ctx.ellipse(px, -162 + yOff, 24, 16, px < 0 ? -0.3 : 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  });

  // Pointed Sallet Visor Helm
  ctx.fillStyle = '#6e6862';
  ctx.beginPath();
  ctx.moveTo(-28, -186 + yOff);
  ctx.quadraticCurveTo(-8, -238 + yOff, 22, -214 + yOff);
  ctx.lineTo(36, -196 + yOff);
  ctx.lineTo(-18, -176 + yOff);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#141312';
  ctx.fillRect(4, -204 + yOff, 20, 4);

  // Enormous Zweihander Greatsword
  ctx.save();
  ctx.translate(44, -146 + yOff);
  ctx.rotate(clientBoss.weaponAngle);
  ctx.fillStyle = '#3d2c20';
  ctx.fillRect(-4, -20, 8, 42);
  ctx.fillStyle = '#9c7c48';
  ctx.fillRect(-26, -24, 52, 8);
  ctx.strokeRect(-26, -24, 52, 8);

  ctx.fillStyle = '#8b9094';
  ctx.beginPath();
  ctx.moveTo(-9, -24);
  ctx.lineTo(-7, -164);
  ctx.lineTo(0, -182);
  ctx.lineTo(7, -164);
  ctx.lineTo(9, -24);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

// 5. Kiln-Keeper Maren
function drawMarenRig(now, breath, stride, staggerDrop) {
  const yOff = breath + staggerDrop;
  drawBossBoots(stride, '#2e241f', '#4f4036', 28, 34);

  // Twin Iron Smokestack Vents on shoulders
  ctx.fillStyle = '#383330';
  ctx.strokeStyle = INK_COLOR;
  ctx.lineWidth = 2.5;
  [-44, 44].forEach((vx) => {
    ctx.fillRect(vx - 10, -218 + yOff, 20, 46);
    ctx.strokeRect(vx - 10, -218 + yOff, 20, 46);
    ctx.fillRect(vx - 13, -222 + yOff, 26, 7);
    ctx.strokeRect(vx - 13, -222 + yOff, 26, 7);
  });

  // Heavy Riveted Brass Furnace Cuirass
  ctx.fillStyle = '#7c5c38';
  ctx.beginPath();
  ctx.moveTo(-50, -72 + yOff * 0.5);
  ctx.lineTo(-64, -166 + yOff);
  ctx.lineTo(0, -182 + yOff);
  ctx.lineTo(64, -166 + yOff);
  ctx.lineTo(50, -72 + yOff * 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Recessed Coal Grate inside chest
  ctx.fillStyle = '#de7b2f';
  ctx.fillRect(-22, -142 + yOff, 44, 34);
  ctx.strokeStyle = '#25221f';
  ctx.lineWidth = 4;
  for (let gx = -12; gx <= 12; gx += 12) {
    ctx.beginPath();
    ctx.moveTo(gx, -142 + yOff);
    ctx.lineTo(gx, -108 + yOff);
    ctx.stroke();
  }
  ctx.strokeStyle = INK_COLOR;
  ctx.lineWidth = 2.6;
  ctx.strokeRect(-22, -142 + yOff, 44, 34);

  // Domed Riveted Forge Helmet
  ctx.fillStyle = '#8c693e';
  ctx.beginPath();
  ctx.arc(0, -198 + yOff, 29, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#141312';
  ctx.fillRect(-4, -202 + yOff, 24, 7);
  ctx.fillStyle = '#ea8c38';
  ctx.fillRect(2, -200 + yOff, 14, 3);

  // Heated Iron Crucible Maul
  ctx.save();
  ctx.translate(50, -140 + yOff);
  ctx.rotate(clientBoss.weaponAngle);
  ctx.fillStyle = '#3d2c20';
  ctx.fillRect(-6, -126, 12, 138);
  ctx.strokeRect(-6, -126, 12, 138);

  ctx.fillStyle = '#47423e';
  ctx.beginPath();
  ctx.roundRect(-42, -152, 84, 48, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#de7b2f';
  ctx.fillRect(-30, -134, 60, 12);
  ctx.restore();
}

// 6. Archon Voss of the Salt Flats
function drawVossRig(now, breath, stride, staggerDrop) {
  const yOff = breath + staggerDrop;
  const cloakWave = Math.sin(now * 0.005) * 10;

  drawBossBoots(stride, '#5e503f', '#826a48', 22, 28);

  // Sweeping Ochre Desert Cloak
  ctx.fillStyle = '#8c6838';
  ctx.strokeStyle = INK_COLOR;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(-26, -186 + yOff);
  ctx.lineTo(-76 + cloakWave, -12);
  ctx.lineTo(-14, -24);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Layered Tarnished-Bronze Lamellar Armor
  ctx.fillStyle = '#8f7245';
  ctx.beginPath();
  ctx.moveTo(-40, -72 + yOff * 0.5);
  ctx.lineTo(-52, -168 + yOff);
  ctx.lineTo(0, -184 + yOff);
  ctx.lineTo(52, -168 + yOff);
  ctx.lineTo(40, -72 + yOff * 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Bleached linen waist sash
  ctx.fillStyle = '#cfc5b4';
  ctx.fillRect(-42, -88 + yOff * 0.5, 84, 18);
  ctx.strokeRect(-42, -88 + yOff * 0.5, 84, 18);

  // Sculpted Jackal / Sun-Crest Bronze Mask
  ctx.fillStyle = '#a88754';
  ctx.beginPath();
  ctx.arc(0, -204 + yOff, 26, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Tall twin crest fins
  ctx.beginPath();
  ctx.moveTo(-14, -226 + yOff);
  ctx.lineTo(-22, -264 + yOff);
  ctx.lineTo(-2, -228 + yOff);
  ctx.moveTo(14, -226 + yOff);
  ctx.lineTo(22, -264 + yOff);
  ctx.lineTo(2, -228 + yOff);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#141312';
  ctx.fillRect(4, -208 + yOff, 14, 5);

  // Huge Curved Crescent War-Glaive
  ctx.save();
  ctx.translate(42, -146 + yOff);
  ctx.rotate(clientBoss.weaponAngle);
  ctx.fillStyle = '#4f3a29';
  ctx.fillRect(-5, -134, 10, 170);
  ctx.strokeRect(-5, -134, 10, 170);

  ctx.fillStyle = '#9aa1a6';
  ctx.beginPath();
  ctx.moveTo(0, -132);
  ctx.quadraticCurveTo(56, -158, 62, -74);
  ctx.quadraticCurveTo(32, -110, 0, -96);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

// --- 4 ILLUSTRATED GLADIATOR CLASSES (~98-108px TALL) ---
function drawGladiators(now, dt) {
  const lerpStep = 1 - Math.exp(-15 * dt);

  for (const p of clientPlayers.values()) {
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
    const stride = isMoving ? Math.sin(now * speedMult + p.walkPhase) * 9 : 0;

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
    if (p.empowered) {
      ctx.strokeStyle = '#de7b2f';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, bob + 2, 32, 9, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.save();
    const dodgeTilt = p.dodging ? 0.25 : 0;
    ctx.scale(p.facing * (p.scaleX || 1), p.scaleY || 1);
    ctx.rotate(dodgeTilt);

    drawGladiatorBody(p, now, stride);

    ctx.restore();

    // Clean Overhead Nameplate + HP + Ult Gauge
    const hpW = 54;
    const hpRatio = Math.max(0, Math.min(1, p.hp / Math.max(1, p.maxHp)));
    const ultRatio = Math.max(0, Math.min(1, (p.ultCharge || 0) / 100));

    ctx.fillStyle = '#141312';
    ctx.fillRect(-hpW / 2, -118, hpW, 7);
    ctx.fillStyle = hpRatio > 0.4 ? '#6f9e73' : '#b84a39';
    ctx.fillRect(-hpW / 2 + 1, -117, (hpW - 2) * hpRatio, 5);

    ctx.fillStyle = '#141312';
    ctx.fillRect(-hpW / 2, -110, hpW, 4);
    ctx.fillStyle = ultRatio >= 1 ? '#e59f47' : '#7da8c4';
    ctx.fillRect(-hpW / 2 + 1, -109, (hpW - 2) * ultRatio, 2.5);

    ctx.font = '600 13px Barlow, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#141312';
    ctx.strokeText(p.displayName, 0, -126);
    ctx.fillStyle = ultRatio >= 1 ? '#f2c17e' : '#f2ede6';
    ctx.fillText(p.displayName, 0, -126);

    if (ultRatio >= 1) {
      ctx.font = '500 11px Barlow, system-ui, sans-serif';
      ctx.strokeText('Ult ready', 0, -140);
      ctx.fillStyle = '#de7b2f';
      ctx.fillText('Ult ready', 0, -140);
    }

    ctx.restore();
  }
}

function drawGladiatorBody(p, now, stride) {
  const scarfWave = Math.sin(now * 0.009 + p.walkPhase) * 6;
  const flash = p.hurtFlash > 0.3;
  const swingOffset = Math.sin(p.attackSwing * Math.PI) * 1.1;

  ctx.strokeStyle = INK_COLOR;
  ctx.lineWidth = 2.2;

  // Flowing cloak / scarf behind torso
  ctx.fillStyle = p.role === 'warrior'
    ? '#7a2f25'
    : (p.role === 'archer' ? '#36543d' : (p.role === 'mage' ? '#274659' : '#3a343d'));
  ctx.beginPath();
  ctx.moveTo(-6, -68);
  ctx.quadraticCurveTo(-24, -44, -24 + scarfWave, -14);
  ctx.lineTo(-6, -24);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 2-segment Stride Legs & Boots
  ctx.fillStyle = '#2c2825';
  ctx.beginPath();
  ctx.roundRect(-11 + stride * 0.6, -34, 9, 20, 3);
  ctx.roundRect(2 - stride * 0.6, -34, 9, 20, 3);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#45382e';
  ctx.beginPath();
  ctx.roundRect(-12 + stride * 0.6, -16, 12, 16, 3);
  ctx.roundRect(1 - stride * 0.6, -16, 12, 16, 3);
  ctx.fill();
  ctx.stroke();

  // Class Torso & Belted Waist
  const torsoColor = flash ? '#f2ede6' : (p.color || CLASSES[p.role]?.color || '#b84a39');
  ctx.fillStyle = torsoColor;
  ctx.beginPath();
  ctx.roundRect(-14, -72, 28, 40, 6);
  ctx.fill();
  ctx.stroke();

  // Subtle torso shading & leather belt
  ctx.fillStyle = 'rgba(21, 19, 17, 0.22)';
  ctx.fillRect(-14, -72, 10, 40);
  ctx.fillStyle = '#3d2c20';
  ctx.fillRect(-15, -42, 30, 6);
  ctx.strokeRect(-15, -42, 30, 6);

  // Class-specific Head & Gear
  ctx.fillStyle = flash ? '#f2ede6' : (p.role === 'rogue' ? '#252229' : '#d9ba96');
  ctx.beginPath();
  ctx.arc(0, -84, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (p.role === 'warrior') {
    // Crested Iron Barbute Helmet
    ctx.fillStyle = '#75706b';
    ctx.beginPath();
    ctx.arc(0, -86, 13, Math.PI * 0.9, Math.PI * 0.1);
    ctx.lineTo(8, -76);
    ctx.lineTo(-10, -76);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#b84a39';
    ctx.beginPath();
    ctx.ellipse(-2, -101, 11, 4.5, -0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Raised Heater Shield in front (forward guard stance when taunting)
    const shieldX = p.taunting ? 17 : -14;
    const shieldY = p.taunting ? -56 : -50;
    ctx.fillStyle = p.taunting ? '#de7b2f' : '#524940';
    ctx.beginPath();
    ctx.moveTo(shieldX - 9, shieldY - 12);
    ctx.lineTo(shieldX + 9, shieldY - 12);
    ctx.lineTo(shieldX + 8, shieldY + 6);
    ctx.lineTo(shieldX, shieldY + 14);
    ctx.lineTo(shieldX - 8, shieldY + 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Broadsword Arm
    ctx.save();
    ctx.translate(12, -56);
    ctx.rotate(swingOffset);
    ctx.fillStyle = '#a8a29c';
    ctx.fillRect(0, -34, 7, 36);
    ctx.strokeRect(0, -34, 7, 36);
    ctx.fillStyle = '#9c7c48';
    ctx.fillRect(-5, -4, 17, 5);
    ctx.restore();
  } else if (p.role === 'archer') {
    // Ranger Hood & Back Quiver
    ctx.fillStyle = '#36543d';
    ctx.beginPath();
    ctx.arc(-2, -86, 13.5, Math.PI * 0.72, Math.PI * 0.12);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#5c412d';
    ctx.save();
    ctx.translate(-12, -58);
    ctx.rotate(-0.4);
    ctx.fillRect(-4, -18, 8, 28);
    ctx.strokeRect(-4, -18, 8, 28);
    ctx.restore();

    // Recurve Bow
    ctx.save();
    ctx.translate(12, -56);
    ctx.rotate(swingOffset * 0.4);
    ctx.strokeStyle = '#855a37';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(4, 0, 22, -Math.PI * 0.45, Math.PI * 0.45);
    ctx.stroke();
    ctx.strokeStyle = '#d6cfc4';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(7, -21);
    ctx.lineTo(2 - p.attackSwing * 7, 0);
    ctx.lineTo(7, 21);
    ctx.stroke();
    ctx.restore();
  } else if (p.role === 'mage') {
    // Wide-brimmed Conjuror Hat & Hip Grimoire
    ctx.fillStyle = '#274659';
    ctx.beginPath();
    ctx.moveTo(-18, -92);
    ctx.lineTo(18, -92);
    ctx.lineTo(-3, -118);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Ironwood Lantern Staff
    ctx.save();
    ctx.translate(13, -54);
    ctx.rotate(swingOffset * 0.6);
    ctx.fillStyle = '#4f3a29';
    ctx.fillRect(0, -42, 5, 56);
    ctx.strokeRect(0, -42, 5, 56);
    ctx.fillStyle = '#de7b2f';
    ctx.beginPath();
    ctx.arc(2.5, -46, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  } else {
    // Masked Hood & Twin Curved Daggers
    ctx.fillStyle = '#252229';
    ctx.beginPath();
    ctx.arc(0, -86, 13.5, Math.PI * 0.78, Math.PI * 0.15);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e59f47';
    ctx.fillRect(3, -86, 6, 3);

    ctx.save();
    ctx.translate(12, -52);
    ctx.rotate(swingOffset);
    ctx.fillStyle = '#b0aba4';
    ctx.beginPath();
    ctx.moveTo(2, 0);
    ctx.lineTo(20, -22);
    ctx.lineTo(8, -5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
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
    ctx.fillStyle = a.color;
    if (a.isBoss) {
      ctx.beginPath();
      ctx.roundRect(-58, -180, 116, 175, 18);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.roundRect(-14, -72, 28, 56, 8);
      ctx.arc(0, -84, 12, 0, Math.PI * 2);
      ctx.fill();
    }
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
    ft.y += ft.vy * dt;
    ft.alpha -= dt * (ft.style === 'ULT' ? 0.72 : 0.95);
    ft.pop = Math.max(1.0, (ft.pop || 1.0) - dt * 2.5);

    if (ft.alpha <= 0) {
      floatingTexts.splice(i, 1);
      continue;
    }

    ctx.save();
    ctx.globalAlpha = Math.max(0, ft.alpha);
    ctx.font = `600 ${Math.round(18 * ft.scale * ft.pop)}px Barlow, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#141312';
    ctx.strokeText(ft.text, ft.x, ft.y);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, ft.x, ft.y);
    ctx.restore();
  }
}

// ============================================================================
// STANDALONE CLIENT-SIDE ENGINE (GitHub Pages / Static Browser Demo Mode)
// ============================================================================
function clampLocalX(x, pad = 0) {
  return Math.max(ARENA_LEFT + pad, Math.min(ARENA_RIGHT - pad, x));
}

function incrementLocalCombo(now) {
  if (now <= localGame.combo.expiresAt) {
    localGame.combo.count += 1;
  } else {
    localGame.combo.count = 1;
  }
  localGame.combo.expiresAt = now + 5500;
  return 1 + Math.min(0.30, Math.floor(localGame.combo.count / 3) * 0.05);
}

function checkLocalPhaseTransition() {
  const boss = localGame.boss;
  if (boss.hp <= 0) return;

  if (boss.phase < 3 && boss.hp <= boss.maxHp * 0.25) {
    boss.phase = 3;
    const label = 'Phase 3: Apocalypse';
    handleServerMessage('BOSS_PHASE', { phase: 3, label, bossName: boss.name, theme: boss.theme });
    handleServerMessage('FEED', { text: `${boss.name} entered ${label}` });
  } else if (boss.phase === 1 && boss.hp <= boss.maxHp * 0.6) {
    boss.phase = 2;
    const label = 'Phase 2: Enraged';
    handleServerMessage('BOSS_PHASE', { phase: 2, label, bossName: boss.name, theme: boss.theme });
    handleServerMessage('FEED', { text: `${boss.name} entered ${label}` });
  }
}

function applyLocalBoss(index, bumpTier) {
  localGame.phase = 'COMBAT';
  localGame.combo = { count: 0, expiresAt: 0 };
  localGame.bossIndex = index;
  if (bumpTier) localGame.bossTier += 1;

  const tpl = BOSS_ROSTER[index];
  const boss = localGame.boss;
  boss.id = tpl.id;
  boss.name = tpl.name;
  boss.title = tpl.title;
  boss.theme = tpl.theme;
  boss.phase = 1;
  boss.baseHp = tpl.baseHp;
  boss.maxHp = tpl.baseHp + localGame.players.size * 650;
  boss.hp = boss.maxHp;
  boss.x = ARENA_CENTER;
  boss.state = 'IDLE';
  boss.stateTimer = 60;
  boss.meteorTargets = [];
  boss.tauntMitigated = false;
  for (const p of localGame.players.values()) {
    p.totalDamage = 0;
    p.hp = p.maxHp;
    p.ultCharge = 0;
    p.dodgeUntil = 0;
    p.empoweredUntil = 0;
  }
  handleServerMessage('FEED', { text: `${tpl.name} entered the arena` });
  handleServerMessage('BOSS_RESET', {
    bossName: tpl.name,
    bossId: tpl.id,
    theme: tpl.theme,
    tier: localGame.bossTier,
    index: localGame.bossIndex,
    totalBosses: BOSS_ROSTER.length
  });
}

function startStandaloneEngine() {
  if (localGame.running) return;
  localGame.running = true;

  addFeedEntry('Local preview active. Open Controls or click Start auto-raid.');
  handleLocalCommand('mira_k', '!spawn warrior');
  handleLocalCommand('TobyPlays', '!spawn mage');
  handleLocalCommand('ashley_94', '!spawn archer');
  handleLocalCommand('brennan', '!spawn rogue');

  setInterval(updateLocalGameTick, 1000 / 30);
}

function handleLocalCommand(displayName, rawMessage) {
  const now = Date.now();
  const username = displayName.toLowerCase();
  const parts = rawMessage.trim().toLowerCase().split(/\s+/);
  const cmd = parts[0];
  const arg = parts[1];

  if (cmd === '!spawn') {
    const role = Object.hasOwn(CLASSES, arg) ? arg : 'warrior';
    const tpl = CLASSES[role];
    const side = Math.random() > 0.5 ? 1 : -1;
    const spawnX = clampLocalX(ARENA_CENTER + side * (260 + Math.random() * 440));

    if (localGame.players.has(username)) {
      const existing = localGame.players.get(username);
      existing.role = role;
      existing.color = tpl.color;
      existing.maxHp = tpl.hp;
      existing.hp = tpl.hp;
      existing.atk = tpl.atk;
      existing.range = tpl.range;
      existing.speed = tpl.speed;
      existing.targetX = spawnX;
      existing.animState = 'MOVE';
      handleServerMessage('FEED', { text: `${displayName} switched to ${tpl.label}` });
      handleServerMessage('FLOATING_TEXT', { x: existing.x, y: existing.y - 90, text: tpl.label, color: tpl.color, style: 'BUFF' });
    } else {
      const gladiator = {
        username,
        displayName,
        role,
        color: tpl.color,
        x: spawnX,
        y: GROUND_Y,
        targetX: spawnX,
        hp: tpl.hp,
        maxHp: tpl.hp,
        atk: tpl.atk,
        range: tpl.range,
        speed: tpl.speed,
        tauntUntil: 0,
        ultCharge: 0,
        dodgeUntil: 0,
        empoweredUntil: 0,
        perfectDodges: 0,
        totalDamage: 0,
        animState: 'IDLE',
        facing: spawnX < localGame.boss.x ? 1 : -1
      };
      localGame.players.set(username, gladiator);
      const newMax = localGame.boss.baseHp + localGame.players.size * 650;
      const ratio = localGame.boss.hp / localGame.boss.maxHp;
      localGame.boss.maxHp = newMax;
      localGame.boss.hp = Math.max(1, Math.round(newMax * ratio));

      handleServerMessage('FEED', { text: `${displayName} joined as ${tpl.label}` });
      handleServerMessage('PARTICLE_BURST', { x: spawnX, y: GROUND_Y - 30, color: tpl.color, count: 25 });
      handleServerMessage('FLOATING_TEXT', { x: spawnX, y: GROUND_Y - 95, text: 'Spawned', color: '#de7b2f', style: 'CRIT' });
    }
    return;
  }

  let player = localGame.players.get(username);
  if (!player && localGame.players.size > 0) {
    const arr = Array.from(localGame.players.values());
    player = arr[Math.floor(Math.random() * arr.length)];
  }
  if (!player || localGame.phase !== 'COMBAT') return;

  const boss = localGame.boss;

  if (cmd === '!attack') {
    const dist = Math.abs(player.x - boss.x);
    player.facing = player.x < boss.x ? 1 : -1;
    if (dist > player.range) {
      player.targetX = clampLocalX(boss.x - player.facing * (player.range - 25));
    } else if (player.role === 'rogue' && Math.random() < 0.45) {
      player.targetX = clampLocalX(boss.x - boss.facing * 85);
    }

    const wasEmpowered = now < player.empoweredUntil;
    if (wasEmpowered) player.empoweredUntil = 0;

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

    const comboMult = incrementLocalCombo(now);
    const dmg = Math.round(player.atk * (0.85 + Math.random() * 0.3) * (isCrit ? 1.75 : 1) * tacticalMult * comboMult);
    boss.hp = Math.max(0, boss.hp - dmg);
    player.totalDamage += dmg;
    player.ultCharge = Math.min(100, (player.ultCharge || 0) + (isCrit ? 32 : 22));
    player.animState = 'ATTACK';

    handleServerMessage('ATTACK_VFX', {
      fromX: player.x,
      fromY: player.y - 45,
      toX: boss.x + (Math.random() * 50 - 25),
      toY: boss.y - 110,
      role: player.role,
      color: player.color,
      isCrit,
      damage: dmg,
      backstab,
      empowered: wasEmpowered,
      comboCount: localGame.combo.count
    });
    const label = backstab ? `Backstab -${dmg}` : (isCrit ? `Crit -${dmg}` : `-${dmg}`);
    handleServerMessage('FLOATING_TEXT', {
      x: boss.x + (Math.random() * 80 - 40),
      y: boss.y - 160,
      text: label,
      color: backstab ? '#c9a4d8' : (isCrit ? '#e59f47' : '#f2ede6'),
      style: (isCrit || backstab) ? 'CRIT' : 'NORMAL'
    });

    checkLocalPhaseTransition();
    if (boss.hp <= 0) {
      triggerLocalBossVictory(player.displayName);
    }
  } else if (cmd === '!heal') {
    const healAmt = player.role === 'mage' ? 55 : 35;
    let count = 0;
    for (const ally of localGame.players.values()) {
      if (Math.abs(ally.x - player.x) <= 260) {
        ally.hp = Math.min(ally.maxHp, ally.hp + healAmt);
        count++;
        handleServerMessage('FLOATING_TEXT', { x: ally.x, y: ally.y - 85, text: `+${healAmt} HP`, color: '#7ab37e', style: 'HEAL' });
      }
    }
    player.ultCharge = Math.min(100, (player.ultCharge || 0) + 20);
    handleServerMessage('HEAL_AURA', { x: player.x, y: player.y, radius: 260, role: player.role });
    handleServerMessage('FEED', { text: `${player.displayName} cast Radiance, healing ${count} fighter(s)` });
  } else if (cmd === '!taunt') {
    player.tauntUntil = now + 8000;
    boss.target = player.username;
    const dir = player.x < boss.x ? 1 : -1;
    player.targetX = clampLocalX(boss.x - dir * 130);
    player.ultCharge = Math.min(100, (player.ultCharge || 0) + 25);
    handleServerMessage('TAUNT_WAVE', { x: player.x, y: player.y - 40 });
    handleServerMessage('FLOATING_TEXT', { x: player.x, y: player.y - 95, text: 'Taunt (+50% def)', color: '#de7b2f', style: 'CRIT' });
    if (boss.state === 'WINDUP') {
      boss.tauntMitigated = true;
      handleServerMessage('FLOATING_TEXT', { x: player.x, y: player.y - 138, text: 'Intercept (-25% dmg)', color: '#7da8c4', style: 'BUFF' });
      handleServerMessage('FEED', { text: `${player.displayName} intercepted ${boss.name}` });
    } else {
      handleServerMessage('FEED', { text: `${player.displayName} taunted ${boss.name}` });
    }
  } else if (cmd === '!dodge' || cmd === '!roll') {
    player.dodgeUntil = now + 1800;
    player.animState = 'DODGE';
    const awayDir = player.x >= boss.x ? 1 : -1;
    let dashTargetX = clampLocalX(player.x + awayDir * 220);
    if (Math.abs(dashTargetX - player.x) < 90) {
      dashTargetX = clampLocalX(player.x - awayDir * 220);
    }
    player.targetX = dashTargetX;
    player.facing = dashTargetX >= player.x ? 1 : -1;
    player.ultCharge = Math.min(100, (player.ultCharge || 0) + 10);

    handleServerMessage('DODGE_VFX', { fromX: player.x, toX: dashTargetX, y: player.y, color: player.color, role: player.role });
    handleServerMessage('FLOATING_TEXT', { x: player.x, y: player.y - 88, text: 'Dodge', color: '#7da8c4', style: 'BUFF' });
  } else if (cmd === '!ult' || cmd === '!ultimate') {
    if ((player.ultCharge || 0) < 100) {
      handleServerMessage('FLOATING_TEXT', { x: player.x, y: player.y - 88, text: `Ult ${player.ultCharge || 0}%`, color: '#b8afa5', style: 'NORMAL' });
      return;
    }

    const origX = player.x;
    player.ultCharge = 0;
    player.animState = 'ULTIMATE';
    player.facing = player.x < boss.x ? 1 : -1;
    const comboMult = incrementLocalCombo(now);

    let dmg = 0;
    let ultName = 'Ultimate';
    if (player.role === 'warrior') {
      ultName = 'Earthshatter';
      dmg = Math.round(player.atk * 3.2 * comboMult);
      boss.state = 'STAGGERED';
      boss.stateTimer = 50;
      boss.meteorTargets = [];
      boss.tauntMitigated = false;
      handleServerMessage('BOSS_STAGGER', { x: boss.x, y: boss.y });
    } else if (player.role === 'archer') {
      ultName = 'Arrow storm';
      dmg = Math.round(player.atk * 3.0 * comboMult);
    } else if (player.role === 'mage') {
      ultName = 'Arcane meteor';
      dmg = Math.round(player.atk * 3.4 * comboMult);
      for (const ally of localGame.players.values()) {
        ally.hp = Math.min(ally.maxHp, ally.hp + 30);
        handleServerMessage('FLOATING_TEXT', { x: ally.x, y: ally.y - 85, text: '+30 HP', color: '#7ab37e', style: 'HEAL' });
      }
      handleServerMessage('HEAL_AURA', { x: boss.x, y: boss.y, radius: 520, role: 'mage' });
    } else {
      ultName = 'Shadow blitz';
      dmg = Math.round(player.atk * 3.5 * comboMult);
      const oppSide = player.x < boss.x ? 1 : -1;
      const blitzX = clampLocalX(boss.x + oppSide * 115);
      player.x = blitzX;
      player.targetX = blitzX;
      player.facing = player.x < boss.x ? 1 : -1;
    }

    boss.hp = Math.max(0, boss.hp - dmg);
    player.totalDamage += dmg;

    handleServerMessage('ULTIMATE_VFX', {
      role: player.role,
      fromX: origX,
      fromY: player.y - 45,
      toX: boss.x,
      toY: boss.y - 110,
      color: player.color,
      damage: dmg,
      displayName: player.displayName
    });
    handleServerMessage('FLOATING_TEXT', { x: boss.x, y: boss.y - 190, text: `${ultName} -${dmg}`, color: '#e59f47', style: 'ULT' });
    handleServerMessage('FEED', { text: `${player.displayName} cast ${ultName} for ${dmg} damage` });

    checkLocalPhaseTransition();
    if (boss.hp <= 0) {
      triggerLocalBossVictory(player.displayName);
    }
  }
}

function triggerLocalBossVictory(killerName) {
  localGame.phase = 'VICTORY';
  localGame.victoryTimer = Date.now() + 15000;
  localGame.boss.state = 'DEFEATED';
  localGame.boss.meteorTargets = [];
  const sorted = Array.from(localGame.players.values())
    .sort((a, b) => b.totalDamage - a.totalDamage)
    .slice(0, 5)
    .map((p, i) => ({ rank: i + 1, displayName: p.displayName, role: p.role, damage: p.totalDamage }));
  localGame.leaderboard = sorted;
  handleServerMessage('FEED', { text: `${killerName} defeated ${localGame.boss.name}` });
  handleServerMessage('BOSS_DEFEATED', {
    x: localGame.boss.x,
    y: localGame.boss.y - 90,
    killer: killerName,
    leaderboard: sorted
  });
}

function updateLocalGameTick() {
  const now = Date.now();
  if (localGame.combo.count > 0 && now > localGame.combo.expiresAt) {
    localGame.combo.count = 0;
    localGame.combo.expiresAt = 0;
  }

  for (const p of localGame.players.values()) {
    const isDodging = now < (p.dodgeUntil || 0);
    const moveSpeed = isDodging ? p.speed * 2.2 : p.speed;
    const dx = p.targetX - p.x;
    if (Math.abs(dx) > 4) {
      p.x += Math.sign(dx) * Math.min(Math.abs(dx), moveSpeed);
      p.facing = Math.sign(dx);
      p.animState = isDodging ? 'DODGE' : 'MOVE';
    } else if (p.animState === 'MOVE' || p.animState === 'DODGE') {
      p.animState = 'IDLE';
      p.facing = p.x < localGame.boss.x ? 1 : -1;
    }
    p.x = clampLocalX(p.x);
  }

  const boss = localGame.boss;
  if (localGame.phase === 'VICTORY') {
    if (now >= localGame.victoryTimer) {
      applyLocalBoss((localGame.bossIndex + 1) % BOSS_ROSTER.length, true);
    }
  } else {
    boss.stateTimer--;
    let targetPlayer = boss.target ? localGame.players.get(boss.target) : null;
    if (!targetPlayer && localGame.players.size > 0) {
      const arr = Array.from(localGame.players.values());
      targetPlayer = arr[Math.floor(Math.random() * arr.length)];
      boss.target = targetPlayer.username;
    }

    if (boss.state === 'IDLE') {
      if (targetPlayer) {
        const distToTarget = targetPlayer.x - boss.x;
        boss.facing = distToTarget >= 0 ? 1 : -1;
        if (Math.abs(distToTarget) > 160) {
          boss.x = clampLocalX(boss.x + Math.sign(distToTarget) * (2.5 + (boss.phase - 1) * 0.5), 80);
        }
      }

      if (boss.stateTimer <= 0 && localGame.players.size > 0) {
        const roll = Math.random();
        let windupTicks = 45;
        boss.meteorTargets = [];
        if (boss.phase === 1) {
          boss.nextAttackType = roll < 0.55 ? 'AOE_SLAM' : 'CLEAVE';
          windupTicks = 45;
        } else if (boss.phase === 2) {
          boss.nextAttackType = roll < 0.35 ? 'AOE_SLAM' : (roll < 0.65 ? 'CLEAVE' : 'METEOR_RAIN');
          windupTicks = 40;
        } else {
          boss.nextAttackType = roll < 0.25 ? 'AOE_SLAM' : (roll < 0.45 ? 'CLEAVE' : (roll < 0.70 ? 'METEOR_RAIN' : 'BULL_CHARGE'));
          windupTicks = 36;
        }

        if (boss.nextAttackType === 'METEOR_RAIN') {
          boss.meteorTargets = Array.from(localGame.players.values())
            .sort(() => Math.random() - 0.5)
            .slice(0, 3)
            .map((p) => Math.round(clampLocalX(p.x)));
          boss.attackRadius = 95;
        } else if (boss.nextAttackType === 'BULL_CHARGE') {
          boss.chargeTargetX = Math.round(clampLocalX(boss.x + boss.facing * 540, 120));
          boss.attackRadius = 110;
        } else {
          boss.attackRadius = boss.nextAttackType === 'AOE_SLAM' ? 320 : 240;
        }

        boss.state = 'WINDUP';
        boss.stateTimer = windupTicks;
        boss.tauntMitigated = false;

        handleServerMessage('BOSS_TELEGRAPH', {
          x: boss.x,
          y: boss.y,
          attackType: boss.nextAttackType,
          facing: boss.facing,
          radius: boss.attackRadius,
          durationMs: Math.round((windupTicks / 30) * 1000),
          targets: boss.meteorTargets,
          targetX: boss.chargeTargetX
        });
      }
    } else if (boss.state === 'WINDUP' && boss.stateTimer <= 0) {
      boss.state = boss.nextAttackType;
      boss.stateTimer = 15;
      const startX = boss.x;
      if (boss.state === 'BULL_CHARGE') {
        boss.x = boss.chargeTargetX;
      }
      handleServerMessage('BOSS_IMPACT', {
        x: boss.x,
        startX,
        y: boss.y,
        attackType: boss.state,
        facing: boss.facing,
        radius: boss.attackRadius,
        targets: boss.meteorTargets
      });

      const minChargeX = Math.min(startX, boss.x) - 70;
      const maxChargeX = Math.max(startX, boss.x) + 70;

      for (const p of localGame.players.values()) {
        const dist = Math.abs(p.x - boss.x);
        const inFront = (p.x - boss.x) * boss.facing >= -30;
        let hit = false;
        let baseDmg = 38;
        if (boss.state === 'AOE_SLAM') {
          hit = dist <= boss.attackRadius;
          baseDmg = 38;
        } else if (boss.state === 'CLEAVE') {
          hit = dist <= boss.attackRadius && inFront;
          baseDmg = 48;
        } else if (boss.state === 'METEOR_RAIN') {
          hit = boss.meteorTargets.some((tx) => Math.abs(p.x - tx) <= boss.attackRadius);
          baseDmg = 44;
        } else if (boss.state === 'BULL_CHARGE') {
          hit = p.x >= minChargeX && p.x <= maxChargeX;
          baseDmg = 52;
        }

        if (hit) {
          if (now < (p.dodgeUntil || 0)) {
            p.ultCharge = Math.min(100, (p.ultCharge || 0) + 40);
            p.empoweredUntil = now + 8000;
            p.perfectDodges = (p.perfectDodges || 0) + 1;
            handleServerMessage('PERFECT_DODGE', { x: p.x, y: p.y - 50, color: p.color });
            handleServerMessage('FLOATING_TEXT', { x: p.x, y: p.y - 95, text: 'Perfect dodge', color: '#e59f47', style: 'CRIT' });
            continue;
          }

          const isTaunting = now < p.tauntUntil;
          const dmg = Math.round(baseDmg * (boss.tauntMitigated ? 0.75 : 1) * (isTaunting ? 0.5 : 1));
          p.hp = Math.max(0, p.hp - dmg);
          p.targetX = clampLocalX(p.x + (p.x >= boss.x ? 110 : -110));
          handleServerMessage('FLOATING_TEXT', {
            x: p.x,
            y: p.y - 80,
            text: isTaunting ? `Blocked -${dmg}` : `-${dmg}`,
            color: isTaunting ? '#7da8c4' : '#d65f52',
            style: 'DAMAGE'
          });
          if (p.hp <= 0) {
            p.hp = p.maxHp;
            const side = Math.random() > 0.5 ? 1 : -1;
            p.x = ARENA_CENTER + side * 650;
            p.targetX = p.x;
            handleServerMessage('FLOATING_TEXT', { x: p.x, y: p.y - 95, text: 'Respawned', color: '#b8afa5', style: 'NORMAL' });
          }
        }
      }
      boss.tauntMitigated = false;
      boss.meteorTargets = [];
    } else if (
      (boss.state === 'AOE_SLAM' || boss.state === 'CLEAVE' || boss.state === 'METEOR_RAIN' || boss.state === 'BULL_CHARGE') &&
      boss.stateTimer <= 0
    ) {
      boss.state = 'COOLDOWN';
      boss.stateTimer = boss.phase === 3 ? 40 : 48;
    } else if (boss.state === 'COOLDOWN' && boss.stateTimer <= 0) {
      boss.state = 'IDLE';
      boss.stateTimer = boss.phase === 3 ? 55 : 70;
    } else if (boss.state === 'STAGGERED' && boss.stateTimer <= 0) {
      boss.state = 'IDLE';
      boss.stateTimer = 50;
    }
  }

  const comboActive = localGame.combo.count > 0 && now <= localGame.combo.expiresAt;
  const comboCount = comboActive ? localGame.combo.count : 0;
  const comboMult = 1 + Math.min(0.30, Math.floor(comboCount / 3) * 0.05);

  const serializedPlayers = Array.from(localGame.players.values()).map((p) => {
    const copy = {
      ...p,
      taunting: now < p.tauntUntil,
      dodging: now < (p.dodgeUntil || 0),
      empowered: now < (p.empoweredUntil || 0)
    };
    if (p.animState === 'ATTACK' || p.animState === 'ULTIMATE') p.animState = 'IDLE';
    return copy;
  });

  handleServerMessage('STATE_TICK', {
    phase: localGame.phase,
    victoryRemainingSec: Math.max(0, Math.ceil((localGame.victoryTimer - now) / 1000)),
    boss: {
      id: boss.id,
      name: boss.name,
      title: boss.title,
      theme: boss.theme,
      phase: boss.phase,
      tier: localGame.bossTier,
      index: localGame.bossIndex,
      totalBosses: BOSS_ROSTER.length,
      x: Math.round(boss.x),
      y: Math.round(boss.y),
      hp: boss.hp,
      maxHp: boss.maxHp,
      state: boss.state,
      facing: boss.facing,
      attackRadius: boss.attackRadius
    },
    combo: {
      count: comboCount,
      multiplier: Number(comboMult.toFixed(2)),
      remainingMs: comboActive ? Math.max(0, localGame.combo.expiresAt - now) : 0
    },
    players: serializedPlayers,
    leaderboard: localGame.leaderboard
  });
}

// --- DEMO TOOLBAR, BOSS SWITCHER, AUTO-RAID BOT & INPUT ABSTRACTION ---
const demoNames = ['mira_k', 'TobyPlays', 'ashley_94', 'brennan', 'kestrel_tv', 'dario_m', 'sable_run', 'nina_gg'];

function dispatchUserCommand(username, command) {
  if (standaloneMode) {
    handleLocalCommand(username, command);
    return;
  }
  fetch('/api/simulate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, message: command })
  }).catch(() => {
    enableStandaloneFallback();
    handleLocalCommand(username, command);
  });
}

window.selectBossById = function(bossId) {
  if (audioEngine) audioEngine.prime();
  if (standaloneMode) {
    const idx = BOSS_ROSTER.findIndex((b) => b.id === bossId);
    if (idx !== -1) applyLocalBoss(idx, false);
    return;
  }
  fetch('/api/boss', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bossId })
  }).catch(() => {
    enableStandaloneFallback();
    const idx = BOSS_ROSTER.findIndex((b) => b.id === bossId);
    if (idx !== -1) applyLocalBoss(idx, false);
  });
};

window.nextBoss = function() {
  if (audioEngine) audioEngine.prime();
  if (standaloneMode) {
    applyLocalBoss((localGame.bossIndex + 1) % BOSS_ROSTER.length, false);
    return;
  }
  fetch('/api/boss', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ next: true })
  }).catch(() => {
    enableStandaloneFallback();
    applyLocalBoss((localGame.bossIndex + 1) % BOSS_ROSTER.length, false);
  });
};

window.toggleDebugPanel = function() {
  if (!debugPanelEl) return;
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
  }
};

function runAutoRaidStep() {
  if (!autoRaidEnabled) return;
  const players = Array.from(clientPlayers.values());
  if (players.length < 4) {
    const roles = ['warrior', 'archer', 'mage', 'rogue'];
    const role = roles[players.length % roles.length];
    dispatchUserCommand(demoNames[players.length % demoNames.length], `!spawn ${role}`);
    return;
  }

  if (clientBoss.state === 'DEFEATED') return;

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
    bgModeBtnEl.textContent = obsPreviewBackdrop ? 'OBS alpha' : 'Arena stage';
    bgModeBtnEl.classList.toggle('active', obsPreviewBackdrop);
  }
};

if (soundBtnEl && audioEngine && audioEngine.isEnabled()) {
  if (soundBtnLabelEl) soundBtnLabelEl.textContent = 'Audio on';
  soundBtnEl.classList.add('active');
}

if (typeof document.addEventListener === 'function') {
  document.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    const tag = event.target && event.target.tagName ? event.target.tagName.toUpperCase() : '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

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
      'b': 'toggleBgMode'
    };

    const action = keyMap[key];
    if (action) {
      if (key === ' ') event.preventDefault();
      window.dispatchDemoAction(action);
    }
  });
}

connectWebSocket();
requestAnimationFrame(renderLoop);
