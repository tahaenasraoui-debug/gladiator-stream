/**
 * GLADIATOR STREAM - Raid rules engine
 *
 * The only copy of the game rules. server.js runs it in Node for live streams;
 * arena.js runs it in the browser for the static demo. It does no I/O: every
 * visible effect goes out through the `emit(type, payload)` callback.
 */
(function initGladiatorEngine(root) {
  'use strict';

  const TICK_RATE = 30;
  const USER_COOLDOWN_MS = 2000;
  const INACTIVITY_LIMIT_MS = 60000;
  const VICTORY_RESET_MS = 30000;
  const COMBO_WINDOW_MS = 5500;
  const DODGE_MS = 1800;
  const TAUNT_MS = 8000;
  const EMPOWER_MS = 8000;
  const STAGGER_IMMUNITY_MS = 12000;
  const MAX_NAME_LENGTH = 25; // Twitch's own username limit
  const MAX_QUEUE = 200;
  const HP_PER_FIGHTER = 650;

  const ARENA = {
    WIDTH: 1920,
    HEIGHT: 1080,
    GROUND_Y: 960,
    LEFT_BOUND: 120,
    RIGHT_BOUND: 1800,
    CENTER_X: 960
  };

  const CLASSES = {
    warrior: { hp: 160, atk: 24, range: 110, speed: 7, color: '#d8413a', label: 'Warrior' },
    archer: { hp: 100, atk: 32, range: 480, speed: 9, color: '#3f9a55', label: 'Archer' },
    mage: { hp: 90, atk: 38, range: 380, speed: 6, color: '#2f7fc0', label: 'Mage' },
    rogue: { hp: 105, atk: 30, range: 130, speed: 11, color: '#9a56c4', label: 'Rogue' }
  };

  // toughness multiplies boss HP: the roster gets harder as the stream goes on.
  const BOSS_ROSTER = [
    { id: 'brutus', name: 'Brutus the Iron Butcher', title: 'Pit champion of the sunken sands', toughness: 1.0, theme: 'sandstone' },
    { id: 'corvus', name: 'Lady Corvus of the Bell', title: 'Warden of the plague tower', toughness: 1.1, theme: 'slate' },
    { id: 'oakhide', name: 'Oakhide the Bog Stalker', title: 'Ancient marsh behemoth', toughness: 1.2, theme: 'moss' },
    { id: 'veylen', name: 'Sir Veylen the Broken', title: 'Oathbound siege knight', toughness: 1.3, theme: 'ash' },
    { id: 'maren', name: 'Kiln-Keeper Maren', title: 'Master of the brass foundry', toughness: 1.45, theme: 'ember' },
    { id: 'voss', name: 'Archon Voss of the Salt Flats', title: 'Executioner of the dry sea', toughness: 1.6, theme: 'ochre' }
  ];

  const ATTACKS = {
    AOE_SLAM: { radius: 320, damage: 38 },
    CLEAVE: { radius: 240, damage: 48 },
    METEOR_RAIN: { radius: 95, damage: 44 },
    BULL_CHARGE: { radius: 110, damage: 52 }
  };

  // Cumulative odds per boss phase, plus how long the warning lasts before stream delay is added.
  const PHASES = {
    1: { warnTicks: 45, cooldown: 50, idle: 75, odds: [['AOE_SLAM', 0.55], ['CLEAVE', 1]] },
    2: { warnTicks: 40, cooldown: 50, idle: 75, odds: [['AOE_SLAM', 0.35], ['CLEAVE', 0.65], ['METEOR_RAIN', 1]] },
    3: { warnTicks: 36, cooldown: 40, idle: 55, odds: [['AOE_SLAM', 0.25], ['CLEAVE', 0.45], ['METEOR_RAIN', 0.7], ['BULL_CHARGE', 1]] }
  };

  const COMBAT_COMMANDS = {
    '!attack': 'attack',
    '!heal': 'heal',
    '!taunt': 'taunt',
    '!dodge': 'dodge',
    '!roll': 'dodge',
    '!ult': 'ult',
    '!ultimate': 'ult'
  };
  const JOIN_COMMANDS = new Set(['!spawn', '!join']);

  /**
   * Boss HP for a crowd. Proportional to the crowd so a fight lasts a few minutes
   * whether one viewer or sixty turn up.
   */
  function bossMaxHp(toughness, fighterCount) {
    return Math.round((HP_PER_FIGHTER * Math.max(1, fighterCount) - 150) * toughness);
  }

  /**
   * @param {object} [options]
   * @param {(type: string, payload: object) => void} [options.emit] receives every visual/state event
   * @param {() => number} [options.now] wall clock in ms
   * @param {() => number} [options.random]
   * @param {number} [options.streamDelaySec] seconds added to every boss warning so delayed viewers can react
   * @param {number} [options.maxFighters] arena capacity; later joiners queue
   * @param {number} [options.victoryMs] how long the victory summary stays up
   */
  function createEngine({
    emit = () => {},
    now: clock = () => Date.now(),
    random = Math.random,
    streamDelaySec = 0,
    maxFighters = 60,
    victoryMs = VICTORY_RESET_MS
  } = {}) {
    const rateLimits = new Map(); // username -> last raid command timestamp

    const state = {
      phase: 'COMBAT', // 'COMBAT' | 'VICTORY'
      pausedAt: 0, // 0 while running
      victoryTimer: 0,
      bossIndex: 0,
      bossTier: 1,
      combo: { count: 0, expiresAt: 0 },
      players: new Map(), // username -> fighter
      queue: [], // viewers waiting for a free slot
      contributions: new Map(), // username -> this fight's totals; survives despawn
      leaderboard: [],
      awards: [],
      killer: null,
      boss: {}
    };

    // --- helpers ---
    const clampX = (x, pad = 0) => Math.max(ARENA.LEFT_BOUND + pad, Math.min(ARENA.RIGHT_BOUND - pad, x));
    const sign = (value) => (value >= 0 ? 1 : -1);
    const addUlt = (player, amount) => {
      player.ultCharge = Math.min(100, (player.ultCharge || 0) + amount);
    };

    function log(text) {
      emit('FEED', { text });
    }

    function floatText(x, y, text, color, style, extra) {
      emit('FLOATING_TEXT', { x, y, text, color, style, ...extra });
    }

    function credit(player, field, amount) {
      if (amount <= 0) return;
      let entry = state.contributions.get(player.username);
      if (!entry) {
        entry = { displayName: player.displayName, role: player.role, damage: 0, healing: 0, blocked: 0, dodges: 0 };
        state.contributions.set(player.username, entry);
      }
      entry.role = player.role;
      entry[field] += amount;
    }

    function heal(player, amount) {
      const restored = Math.min(player.maxHp - player.hp, amount);
      if (restored <= 0) return 0;
      player.hp += restored;
      floatText(player.x, player.y - 85, `+${restored} HP`, '#7ab37e', 'HEAL');
      return restored;
    }

    // --- boss lifecycle ---
    function applyBossTemplate(template) {
      state.boss = Object.assign(state.boss, {
        id: template.id,
        name: template.name,
        title: template.title,
        theme: template.theme,
        toughness: template.toughness,
        phase: 1,
        x: ARENA.CENTER_X,
        y: ARENA.GROUND_Y,
        state: 'IDLE',
        stateTimer: 90,
        target: null,
        facing: 1,
        attackRadius: 0,
        meteorTargets: [],
        chargeTargetX: ARENA.CENTER_X,
        tauntMitigated: false,
        nextAttackType: null,
        staggerImmuneUntil: 0
      });
      state.boss.maxHp = bossMaxHp(template.toughness, state.players.size);
      state.boss.hp = state.boss.maxHp;
    }

    function recalculateBossScaling() {
      const boss = state.boss;
      const ratio = boss.hp / boss.maxHp;
      boss.maxHp = bossMaxHp(boss.toughness, state.players.size);
      if (state.phase === 'COMBAT') {
        boss.hp = Math.max(1, Math.round(boss.maxHp * ratio));
      }
    }

    function checkBossPhaseTransition() {
      const boss = state.boss;
      if (boss.hp <= 0) return;
      let next = boss.phase;
      if (boss.hp <= boss.maxHp * 0.25) next = 3;
      else if (boss.hp <= boss.maxHp * 0.6) next = Math.max(2, boss.phase);
      if (next === boss.phase) return;

      boss.phase = next;
      const label = next === 3 ? 'Phase 3: Apocalypse' : 'Phase 2: Enraged';
      emit('BOSS_PHASE', { phase: next, label, bossName: boss.name, theme: boss.theme });
      log(`${boss.name} entered ${label}`);
    }

    function selectBoss({ bossId = null, next = false } = {}) {
      if (bossId) {
        const index = BOSS_ROSTER.findIndex((b) => b.id === bossId);
        if (index === -1) return null;
        state.bossIndex = index;
      } else if (next) {
        state.bossIndex = (state.bossIndex + 1) % BOSS_ROSTER.length;
      }

      state.phase = 'COMBAT';
      state.leaderboard = [];
      state.awards = [];
      state.killer = null;
      state.contributions.clear();
      state.combo = { count: 0, expiresAt: 0 };
      const template = BOSS_ROSTER[state.bossIndex];
      applyBossTemplate(template);

      for (const player of state.players.values()) {
        player.totalDamage = 0;
        player.hp = player.maxHp;
        player.ultCharge = 0;
        player.dodgeUntil = 0;
        player.empoweredUntil = 0;
      }

      log(`${template.name} entered the arena`);
      emit('BOSS_RESET', {
        bossName: template.name,
        bossId: template.id,
        theme: template.theme,
        tier: state.bossTier,
        index: state.bossIndex,
        totalBosses: BOSS_ROSTER.length
      });
      return state.boss;
    }

    function resetBossEncounter() {
      state.bossTier += 1;
      return selectBoss({ next: true });
    }

    function damageBoss(player, rawDamage) {
      const boss = state.boss;
      const dealt = Math.min(boss.hp, rawDamage);
      boss.hp -= dealt;
      player.totalDamage += dealt;
      credit(player, 'damage', dealt);
      checkBossPhaseTransition();
      if (boss.hp <= 0) triggerBossVictory(player.displayName);
    }

    /** Best contributor in one category, or null when nobody did any of it. */
    function topAward(title, field, unit) {
      let best = null;
      for (const entry of state.contributions.values()) {
        if (entry[field] > 0 && (!best || entry[field] > best[field])) best = entry;
      }
      return best && { title, displayName: best.displayName, value: best[field], unit };
    }

    function triggerBossVictory(killer) {
      state.phase = 'VICTORY';
      state.victoryTimer = clock() + victoryMs;
      state.boss.state = 'DEFEATED';
      state.boss.meteorTargets = [];
      state.killer = killer;
      state.leaderboard = Array.from(state.contributions.values())
        .filter((entry) => entry.damage > 0)
        .sort((a, b) => b.damage - a.damage)
        .slice(0, 5)
        .map((entry, i) => ({ rank: i + 1, displayName: entry.displayName, role: entry.role, damage: entry.damage }));
      state.awards = [
        topAward('Top healer', 'healing', 'HP healed'),
        topAward('Best guard', 'blocked', 'damage blocked'),
        topAward('Best dodger', 'dodges', 'perfect dodges')
      ].filter(Boolean);

      log(`${killer} defeated ${state.boss.name}`);
      emit('BOSS_DEFEATED', {
        x: state.boss.x,
        y: state.boss.y - 90,
        killer,
        leaderboard: state.leaderboard,
        awards: state.awards
      });
    }

    // --- joining ---
    /** The class the raid has least of, so typing a bare !join helps the team. */
    function neededRole() {
      const counts = Object.fromEntries(Object.keys(CLASSES).map((role) => [role, 0]));
      for (const player of state.players.values()) counts[player.role] += 1;
      return Object.keys(counts).reduce((a, b) => (counts[b] < counts[a] ? b : a));
    }

    function setRole(player, role, color) {
      const template = CLASSES[role];
      player.role = role;
      player.color = color || template.color;
      player.maxHp = template.hp;
      player.atk = template.atk;
      player.range = template.range;
      player.speed = template.speed;
    }

    function addFighter({ username, displayName, role, color }) {
      const now = clock();
      const x = clampX(ARENA.CENTER_X + sign(random() - 0.5) * (280 + random() * 450));
      const player = {
        username,
        displayName,
        x,
        // Three shallow rows on the arena floor keep crowds readable.
        y: ARENA.GROUND_Y + Math.floor(random() * 3) * 9,
        targetX: x,
        tauntUntil: 0,
        ultCharge: 0,
        dodgeUntil: 0,
        empoweredUntil: 0,
        perfectDodges: 0,
        totalDamage: 0,
        lastActive: now,
        animState: 'IDLE',
        facing: x < state.boss.x ? 1 : -1
      };
      setRole(player, role, color);
      player.hp = player.maxHp;
      state.players.set(username, player);
      recalculateBossScaling();
      log(`${displayName} joined as ${CLASSES[role].label}`);
      emit('PARTICLE_BURST', { x, y: player.y - 30, color: player.color, count: 25 });
      floatText(x, player.y - 95, 'Joined', '#de7b2f', 'CRIT');
      return player;
    }

    /** Add a viewer to the arena, or to the queue when it is full. Returns the fighter if they got in. */
    function join(entry) {
      if (state.players.size < maxFighters) return addFighter(entry);
      const waiting = state.queue.find((q) => q.username === entry.username);
      if (waiting) {
        waiting.role = entry.role;
      } else if (state.queue.length < MAX_QUEUE) {
        state.queue.push(entry);
        log(`${entry.displayName} is #${state.queue.length} in the queue`);
      }
      return null;
    }

    function switchRole(player, role, color) {
      if (player.role === role) return;
      const hpRatio = player.hp / player.maxHp; // switching is not a free heal
      setRole(player, role, color);
      player.hp = Math.max(1, Math.round(player.maxHp * hpRatio));
      log(`${player.displayName} switched to ${CLASSES[role].label}`);
      floatText(player.x, player.y - 90, CLASSES[role].label, CLASSES[role].color, 'BUFF');
    }

    // --- combat commands ---
    function incrementRaidCombo(now = clock()) {
      state.combo.count = now <= state.combo.expiresAt ? state.combo.count + 1 : 1;
      state.combo.expiresAt = now + COMBO_WINDOW_MS;
      return comboMultiplier(state.combo.count);
    }

    function comboMultiplier(count) {
      return 1 + Math.min(0.3, Math.floor(count / 3) * 0.05);
    }

    const actions = {
      attack(player, now) {
        const boss = state.boss;
        const dist = Math.abs(player.x - boss.x);
        const dir = player.x < boss.x ? 1 : -1;
        player.facing = dir;

        if (dist > player.range) {
          // Spread arrivals out so a crowd does not stack on one pixel.
          player.targetX = clampX(boss.x - dir * (player.range - 30) * (0.7 + random() * 0.3));
        } else if (player.role === 'rogue' && random() < 0.45) {
          player.targetX = clampX(boss.x - boss.facing * (70 + random() * 40));
        }

        const empowered = now < player.empoweredUntil;
        if (empowered) player.empoweredUntil = 0;
        const isCrit = empowered || random() < (player.role === 'rogue' ? 0.38 : 0.22);
        const backstab = player.role === 'rogue' && (player.x - boss.x) * boss.facing < 0;

        let multiplier = incrementRaidCombo(now) * (0.85 + random() * 0.3);
        if (isCrit) multiplier *= 1.75;
        if (backstab) multiplier *= 1.2;
        if (player.role === 'archer' && dist >= 280) multiplier *= 1.15;
        if (player.role === 'warrior' && now < player.tauntUntil) multiplier *= 1.15;
        if (boss.state === 'STAGGERED') multiplier *= 1.25;
        const damage = Math.round(player.atk * multiplier);

        addUlt(player, isCrit ? 32 : 22);
        player.animState = 'ATTACK';

        emit('ATTACK_VFX', {
          fromX: player.x,
          fromY: player.y - 45,
          toX: boss.x + (random() * 60 - 30),
          toY: boss.y - 110,
          role: player.role,
          color: player.color,
          isCrit,
          damage,
          backstab,
          empowered,
          comboCount: state.combo.count
        });
        floatText(
          boss.x + (random() * 90 - 45),
          boss.y - 160 + (random() * 40 - 20),
          backstab ? `Backstab -${damage}` : (isCrit ? `Crit -${damage}` : `-${damage}`),
          backstab ? '#c9a4d8' : (isCrit ? '#e59f47' : '#f2ede6'),
          isCrit || backstab ? 'CRIT' : 'NORMAL',
          { bossDamage: damage }
        );
        damageBoss(player, damage);
      },

      heal(player) {
        const radius = 260;
        const amount = player.role === 'mage' ? 55 : 35;
        let count = 0;
        for (const ally of state.players.values()) {
          if (Math.abs(ally.x - player.x) > radius) continue;
          const restored = heal(ally, amount);
          if (restored > 0) count += 1;
          credit(player, 'healing', restored);
        }
        addUlt(player, 20);
        emit('HEAL_AURA', { x: player.x, y: player.y, radius, role: player.role });
        if (count > 0) log(`${player.displayName} healed ${count} ${count === 1 ? 'fighter' : 'fighters'}`);
      },

      taunt(player, now) {
        const boss = state.boss;
        player.tauntUntil = now + TAUNT_MS;
        boss.target = player.username;
        player.targetX = clampX(boss.x - (player.x < boss.x ? 1 : -1) * 130);
        addUlt(player, 25);
        floatText(player.x, player.y - 95, 'Taunt (+50% def)', '#de7b2f', 'CRIT');
        emit('TAUNT_WAVE', { x: player.x, y: player.y - 40 });

        if (boss.state === 'WINDUP') {
          boss.tauntMitigated = true;
          floatText(player.x, player.y - 138, 'Intercept (-25% dmg)', '#7da8c4', 'BUFF');
          log(`${player.displayName} intercepted ${boss.name}`);
        } else {
          log(`${player.displayName} taunted ${boss.name}`);
        }
      },

      dodge(player, now) {
        const boss = state.boss;
        // Viewers are seconds behind, so a dodge typed during a warning holds until that strike lands.
        const untilStrikeMs = boss.state === 'WINDUP' ? (Math.max(0, boss.stateTimer) / TICK_RATE) * 1000 + 800 : 0;
        player.dodgeUntil = now + Math.max(DODGE_MS, untilStrikeMs);
        player.animState = 'DODGE';
        const away = player.x >= boss.x ? 1 : -1;
        let dashX = clampX(player.x + away * 220);
        if (Math.abs(dashX - player.x) < 90) dashX = clampX(player.x - away * 220);
        player.targetX = dashX;
        player.facing = sign(dashX - player.x);
        addUlt(player, 10);
        emit('DODGE_VFX', { fromX: player.x, toX: dashX, y: player.y, color: player.color, role: player.role });
        floatText(player.x, player.y - 88, untilStrikeMs ? 'Dodge ready' : 'Dodge', '#7da8c4', 'BUFF');
      },

      ult(player, now) {
        if ((player.ultCharge || 0) < 100) {
          floatText(player.x, player.y - 88, `Ult ${player.ultCharge || 0}%`, '#b8afa5', 'NORMAL');
          return;
        }
        const boss = state.boss;
        const fromX = player.x;
        const toX = boss.x;
        player.ultCharge = 0;
        player.animState = 'ULTIMATE';
        player.facing = player.x < boss.x ? 1 : -1;
        const combo = incrementRaidCombo(now);
        const ult = {
          warrior: { name: 'Earthshatter', power: 3.2 },
          archer: { name: 'Arrow storm', power: 3.0 },
          mage: { name: 'Arcane meteor', power: 3.4 },
          rogue: { name: 'Shadow blitz', power: 3.5 }
        }[player.role];
        const damage = Math.round(player.atk * ult.power * combo);

        if (player.role === 'warrior' && now >= boss.staggerImmuneUntil) {
          boss.state = 'STAGGERED';
          boss.stateTimer = 50;
          boss.meteorTargets = [];
          boss.tauntMitigated = false;
          boss.nextAttackType = null;
          boss.staggerImmuneUntil = now + STAGGER_IMMUNITY_MS;
          emit('BOSS_STAGGER', { x: boss.x, y: boss.y });
        } else if (player.role === 'mage') {
          for (const ally of state.players.values()) credit(player, 'healing', heal(ally, 30));
          emit('HEAL_AURA', { x: boss.x, y: boss.y, radius: 520, role: 'mage' });
        } else if (player.role === 'rogue') {
          player.x = clampX(boss.x + (player.x < boss.x ? 1 : -1) * 115);
          player.targetX = player.x;
          player.facing = player.x < boss.x ? 1 : -1;
        }

        emit('ULTIMATE_VFX', {
          role: player.role,
          fromX,
          fromY: player.y - 45,
          toX,
          toY: boss.y - 110,
          color: player.color,
          damage,
          displayName: player.displayName
        });
        floatText(toX, boss.y - 190, `${ult.name} -${damage}`, '#e59f47', 'ULT');
        log(`${player.displayName} cast ${ult.name} for ${damage} damage`);
        damageBoss(player, damage);
      }
    };

    // --- raid control (broadcaster and moderators) ---
    function setPaused(paused) {
      const now = clock();
      if (paused && !state.pausedAt) {
        state.pausedAt = now;
        log('Raid paused');
      } else if (!paused && state.pausedAt) {
        // Push every deadline forward so nobody loses a buff or despawns because of the break.
        const gap = now - state.pausedAt;
        state.pausedAt = 0;
        state.victoryTimer += gap;
        state.combo.expiresAt += gap;
        state.boss.staggerImmuneUntil += gap;
        for (const player of state.players.values()) {
          player.lastActive += gap;
          player.tauntUntil += gap;
          player.dodgeUntil += gap;
          player.empoweredUntil += gap;
        }
        log('Raid resumed');
      }
    }

    /**
     * Steer the raid. Returns false when the action or boss is unknown.
     * @param {string} action pause | resume | next | reset | boss
     * @param {string} [bossId]
     */
    function control(action, bossId) {
      switch (action) {
        case 'pause': setPaused(true); return true;
        case 'resume': setPaused(false); return true;
        case 'next': setPaused(false); selectBoss({ next: true }); return true;
        case 'reset': setPaused(false); selectBoss(); return true;
        case 'boss': {
          if (!BOSS_ROSTER.some((b) => b.id === bossId)) return false;
          setPaused(false);
          selectBoss({ bossId });
          return true;
        }
        default: return false;
      }
    }

    // --- chat entry point ---
    /**
     * Apply one chat message. Anything that is not a raid command is ignored
     * and does not use up the viewer's cooldown.
     */
    function handleChatCommand(username, displayName, rawMessage, userColor, { isMod = false } = {}) {
      if (typeof username !== 'string' || typeof rawMessage !== 'string') return;
      const [cmd, arg, bossId] = rawMessage.trim().toLowerCase().split(/\s+/);

      if (cmd === '!raid') {
        if (isMod) control(arg, bossId);
        return;
      }

      const isJoin = JOIN_COMMANDS.has(cmd);
      const action = Object.hasOwn(COMBAT_COMMANDS, cmd) ? COMBAT_COMMANDS[cmd] : null;
      if (!isJoin && !action) return;

      const now = clock();
      const last = rateLimits.get(username);
      if (last !== undefined && now - last < USER_COOLDOWN_MS) return;
      rateLimits.set(username, now);

      const name = (typeof displayName === 'string' && displayName.trim() ? displayName.trim() : username).slice(0, MAX_NAME_LENGTH);
      const askedRole = isJoin && Object.hasOwn(CLASSES, arg) ? arg : null;
      let player = state.players.get(username);

      if (!player) {
        // Any raid command joins. A viewer who types !attack first should not be met with silence.
        player = join({ username, displayName: name, role: askedRole || neededRole(), color: userColor });
        if (!player) return;
      } else if (askedRole) {
        switchRole(player, askedRole, userColor);
      }

      player.lastActive = now;
      if (action && state.phase === 'COMBAT' && !state.pausedAt) actions[action](player, now);
    }

    // --- tick loop ---
    function pruneInactive(now) {
      for (const [username, player] of state.players) {
        if (now - player.lastActive <= INACTIVITY_LIMIT_MS) continue;
        state.players.delete(username);
        rateLimits.delete(username);
        if (state.boss.target === username) state.boss.target = null;
        recalculateBossScaling();
        log(`${player.displayName} left the arena due to inactivity`);
      }
      for (const [username, lastCommandAt] of rateLimits) {
        if (now - lastCommandAt > INACTIVITY_LIMIT_MS && !state.players.has(username)) rateLimits.delete(username);
      }
      while (state.queue.length > 0 && state.players.size < maxFighters) addFighter(state.queue.shift());
    }

    function movePlayers(now) {
      for (const player of state.players.values()) {
        const isDodging = now < player.dodgeUntil;
        const speed = isDodging ? player.speed * 2.2 : player.speed;
        const dx = player.targetX - player.x;
        if (Math.abs(dx) > 4) {
          player.x += Math.sign(dx) * Math.min(Math.abs(dx), speed);
          player.facing = Math.sign(dx);
          player.animState = isDodging ? 'DODGE' : 'MOVE';
        } else if (player.animState === 'MOVE' || player.animState === 'DODGE') {
          player.animState = 'IDLE';
          player.facing = player.x < state.boss.x ? 1 : -1;
        }
        player.x = clampX(player.x);
      }
    }

    /** Active taunters first; otherwise anyone, so the boss does not chase one viewer all fight. */
    function pickTarget(now) {
      const fighters = Array.from(state.players.values());
      const taunting = fighters.filter((p) => now < p.tauntUntil);
      const pool = taunting.length > 0 ? taunting : fighters;
      return pool.length > 0 ? pool[Math.floor(random() * pool.length)].username : null;
    }

    function pickRandomFighters(count) {
      const pool = Array.from(state.players.values());
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      return pool.slice(0, count);
    }

    function beginWindup() {
      const boss = state.boss;
      const phase = PHASES[boss.phase];
      const roll = random();
      boss.nextAttackType = phase.odds.find(([, limit]) => roll < limit)[0];
      boss.attackRadius = ATTACKS[boss.nextAttackType].radius;
      boss.meteorTargets = boss.nextAttackType === 'METEOR_RAIN'
        ? pickRandomFighters(3).map((p) => Math.round(clampX(p.x)))
        : [];
      boss.chargeTargetX = Math.round(clampX(boss.x + boss.facing * 540, 120));
      boss.state = 'WINDUP';
      boss.stateTimer = phase.warnTicks + Math.round(streamDelaySec * TICK_RATE);
      boss.tauntMitigated = false;

      emit('BOSS_TELEGRAPH', {
        x: boss.x,
        y: boss.y,
        attackType: boss.nextAttackType,
        facing: boss.facing,
        radius: boss.attackRadius,
        durationMs: Math.round((boss.stateTimer / TICK_RATE) * 1000),
        targets: boss.meteorTargets,
        targetX: boss.chargeTargetX
      });
    }

    function executeBossStrike(now) {
      const boss = state.boss;
      const attackType = boss.state;
      const startX = boss.x;
      if (attackType === 'BULL_CHARGE') boss.x = boss.chargeTargetX;

      emit('BOSS_IMPACT', {
        x: boss.x,
        startX,
        y: boss.y,
        attackType,
        facing: boss.facing,
        radius: boss.attackRadius,
        targets: boss.meteorTargets
      });

      const inZone = {
        AOE_SLAM: (p) => Math.abs(p.x - boss.x) <= boss.attackRadius,
        CLEAVE: (p) => Math.abs(p.x - boss.x) <= boss.attackRadius && (p.x - boss.x) * boss.facing >= -30,
        METEOR_RAIN: (p) => boss.meteorTargets.some((tx) => Math.abs(p.x - tx) <= boss.attackRadius),
        BULL_CHARGE: (p) => p.x >= Math.min(startX, boss.x) - 70 && p.x <= Math.max(startX, boss.x) + 70
      }[attackType];
      const baseDamage = ATTACKS[attackType].damage;

      for (const player of state.players.values()) {
        if (!inZone(player)) continue;

        if (now < player.dodgeUntil) {
          addUlt(player, 40);
          player.empoweredUntil = now + EMPOWER_MS;
          player.perfectDodges += 1;
          credit(player, 'dodges', 1);
          emit('PERFECT_DODGE', { x: player.x, y: player.y - 50, color: player.color });
          floatText(player.x, player.y - 95, 'Perfect dodge', '#e59f47', 'CRIT');
          continue;
        }

        const isTaunting = now < player.tauntUntil;
        const damage = Math.round(baseDamage * (boss.tauntMitigated ? 0.75 : 1) * (isTaunting ? 0.5 : 1));
        if (isTaunting) credit(player, 'blocked', baseDamage - damage);
        player.hp = Math.max(0, player.hp - damage);
        player.targetX = clampX(player.x + (player.x >= boss.x ? 1 : -1) * 110);
        floatText(
          player.x,
          player.y - 80,
          isTaunting ? `Blocked -${damage}` : `-${damage}`,
          isTaunting ? '#7da8c4' : '#d65f52',
          'DAMAGE'
        );

        if (player.hp <= 0) {
          player.hp = player.maxHp;
          player.x = ARENA.CENTER_X + sign(random() - 0.5) * 650;
          player.targetX = player.x;
          floatText(player.x, player.y - 95, 'Respawned', '#b8afa5', 'NORMAL');
        }
      }

      boss.tauntMitigated = false;
      boss.meteorTargets = [];
    }

    function updateBoss(now) {
      const boss = state.boss;
      const phase = PHASES[boss.phase];
      boss.stateTimer -= 1;
      if (!state.players.has(boss.target)) boss.target = pickTarget(now);

      if (boss.state === 'IDLE') {
        const target = state.players.get(boss.target);
        if (!target) return;
        const gap = target.x - boss.x;
        boss.facing = sign(gap);
        if (Math.abs(gap) > 160) boss.x = clampX(boss.x + boss.facing * (2 + boss.phase * 0.5), 80);
        if (boss.stateTimer <= 0) beginWindup();
        return;
      }

      if (boss.stateTimer > 0) return;
      if (boss.state === 'WINDUP') {
        boss.state = boss.nextAttackType;
        boss.stateTimer = 15;
        executeBossStrike(now);
      } else if (boss.state === 'COOLDOWN' || boss.state === 'STAGGERED') {
        boss.stateTimer = boss.state === 'STAGGERED' ? 50 : phase.idle;
        boss.state = 'IDLE';
        boss.target = pickTarget(now);
      } else {
        boss.state = 'COOLDOWN';
        boss.stateTimer = phase.cooldown;
      }
    }

    /** Advance the raid by one tick and emit a STATE_TICK snapshot. */
    function updateGameTick() {
      const now = clock();
      if (!state.pausedAt) {
        if (state.combo.count > 0 && now > state.combo.expiresAt) state.combo = { count: 0, expiresAt: 0 };
        pruneInactive(now);
        movePlayers(now);
        if (state.phase === 'COMBAT') updateBoss(now);
        else if (now >= state.victoryTimer) resetBossEncounter();
      }
      broadcastWorldState(now);
    }

    function snapshot(now = clock()) {
      // Paused time does not count against buffs or the victory countdown.
      const at = state.pausedAt || now;
      const boss = state.boss;
      const comboCount = at <= state.combo.expiresAt ? state.combo.count : 0;
      const winding = boss.state === 'WINDUP';
      return {
        phase: state.phase,
        paused: Boolean(state.pausedAt),
        queued: state.queue.length,
        victoryRemainingSec: state.phase === 'VICTORY' ? Math.max(0, Math.ceil((state.victoryTimer - at) / 1000)) : 0,
        boss: {
          id: boss.id,
          name: boss.name,
          title: boss.title,
          theme: boss.theme,
          phase: boss.phase,
          tier: state.bossTier,
          index: state.bossIndex,
          totalBosses: BOSS_ROSTER.length,
          x: Math.round(boss.x),
          y: Math.round(boss.y),
          hp: boss.hp,
          maxHp: boss.maxHp,
          state: boss.state,
          facing: boss.facing,
          attackRadius: boss.attackRadius,
          nextAttack: winding ? boss.nextAttackType : null,
          strikeInMs: winding ? Math.round((Math.max(0, boss.stateTimer) / TICK_RATE) * 1000) : 0
        },
        combo: {
          count: comboCount,
          multiplier: Number(comboMultiplier(comboCount).toFixed(2)),
          remainingMs: comboCount > 0 ? state.combo.expiresAt - at : 0
        },
        players: Array.from(state.players.values(), (p) => ({
          username: p.username,
          displayName: p.displayName,
          role: p.role,
          color: p.color,
          x: Math.round(p.x),
          y: p.y,
          hp: p.hp,
          maxHp: p.maxHp,
          taunting: at < p.tauntUntil,
          ultCharge: p.ultCharge,
          dodging: at < p.dodgeUntil,
          empowered: at < p.empoweredUntil,
          facing: p.facing,
          animState: p.animState
        })),
        killer: state.killer,
        leaderboard: state.leaderboard,
        awards: state.awards
      };
    }

    function broadcastWorldState(now = clock()) {
      emit('STATE_TICK', snapshot(now));
      // Attack poses last exactly one snapshot.
      for (const player of state.players.values()) {
        if (player.animState === 'ATTACK' || player.animState === 'ULTIMATE') player.animState = 'IDLE';
      }
    }

    function resetGameState() {
      rateLimits.clear();
      state.phase = 'COMBAT';
      state.pausedAt = 0;
      state.victoryTimer = 0;
      state.bossIndex = 0;
      state.bossTier = 1;
      state.combo = { count: 0, expiresAt: 0 };
      state.players.clear();
      state.queue.length = 0;
      state.contributions.clear();
      state.leaderboard = [];
      state.awards = [];
      state.killer = null;
      applyBossTemplate(BOSS_ROSTER[0]);
    }

    applyBossTemplate(BOSS_ROSTER[0]);

    return {
      state,
      rateLimits,
      handleChatCommand,
      control,
      updateGameTick,
      snapshot,
      selectBoss,
      resetBossEncounter,
      resetGameState,
      incrementRaidCombo,
      executeBossStrike
    };
  }

  const api = {
    ARENA,
    CLASSES,
    BOSS_ROSTER,
    TICK_RATE,
    USER_COOLDOWN_MS,
    INACTIVITY_LIMIT_MS,
    VICTORY_RESET_MS,
    bossMaxHp,
    createEngine
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.GladiatorEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
