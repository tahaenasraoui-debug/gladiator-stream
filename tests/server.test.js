const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const {
  ARENA,
  CLASSES,
  BOSS_ROSTER,
  bossMaxHp,
  INACTIVITY_LIMIT_MS,
  server,
  rateLimits,
  gameState,
  validateSimulatePayload,
  validateBossPayload,
  incrementRaidCombo,
  selectBoss,
  resetBossEncounter,
  handleChatCommand,
  updateGameTick,
  executeBossStrike,
  handleTwitchMessage,
  normalizeChannel,
  numberSetting,
  handleCliArgs,
  resetGameState
} = require('../server');

function sendHttpRequest(port, method, path, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path,
        method,
        headers
      },
      (res) => {
        let raw = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          raw += chunk;
        });
        res.on('end', () => {
          let parsed = null;
          try {
            parsed = raw ? JSON.parse(raw) : null;
          } catch {
            parsed = raw;
          }
          resolve({ status: res.statusCode, body: parsed });
        });
      }
    );
    req.on('error', reject);
    if (body !== undefined) {
      req.write(body);
    }
    req.end();
  });
}

test('importing server.js does not bind a listening port', () => {
  assert.equal(server.listening, false);
});

test('validateSimulatePayload rejects invalid bodies and accepts valid strings', () => {
  const invalidPayloads = [
    undefined,
    null,
    'string',
    42,
    true,
    [],
    ['user', '!spawn'],
    {},
    { username: 'Hero' },
    { message: '!spawn' },
    { username: 123, message: '!spawn' },
    { username: 'Hero', message: 456 },
    { username: null, message: '!spawn' },
    { username: 'Hero', message: null },
    { username: '', message: '!spawn' },
    { username: '   ', message: '!spawn' },
    { username: 'Hero', message: '' },
    { username: 'Hero', message: '   ' }
  ];

  for (const payload of invalidPayloads) {
    const res = validateSimulatePayload(payload);
    assert.equal(res.valid, false, `Expected payload to be invalid: ${JSON.stringify(payload)}`);
  }

  const valid = validateSimulatePayload({ username: '  StreamKnight  ', message: ' !spawn archer ' });
  assert.deepEqual(valid, {
    valid: true,
    username: 'StreamKnight',
    message: '!spawn archer'
  });
});

test('POST /api/simulate validates input and avoids crashes', async () => {
  resetGameState();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    // Missing body / non-JSON body
    const emptyBodyRes = await sendHttpRequest(port, 'POST', '/api/simulate');
    assert.equal(emptyBodyRes.status, 400);

    // Malformed JSON
    const badJsonRes = await sendHttpRequest(
      port,
      'POST',
      '/api/simulate',
      '{bad json',
      { 'Content-Type': 'application/json' }
    );
    assert.equal(badJsonRes.status, 400);

    // JSON array
    const arrayRes = await sendHttpRequest(
      port,
      'POST',
      '/api/simulate',
      JSON.stringify(['Hero', '!spawn']),
      { 'Content-Type': 'application/json' }
    );
    assert.equal(arrayRes.status, 400);

    // Non-string username
    const numUserRes = await sendHttpRequest(
      port,
      'POST',
      '/api/simulate',
      JSON.stringify({ username: 123, message: '!spawn warrior' }),
      { 'Content-Type': 'application/json' }
    );
    assert.equal(numUserRes.status, 400);

    // Non-string message
    const objMsgRes = await sendHttpRequest(
      port,
      'POST',
      '/api/simulate',
      JSON.stringify({ username: 'Hero', message: { cmd: '!spawn' } }),
      { 'Content-Type': 'application/json' }
    );
    assert.equal(objMsgRes.status, 400);

    // Empty / whitespace strings
    const blankRes = await sendHttpRequest(
      port,
      'POST',
      '/api/simulate',
      JSON.stringify({ username: '   ', message: '!spawn warrior' }),
      { 'Content-Type': 'application/json' }
    );
    assert.equal(blankRes.status, 400);

    // Valid simulation command
    const okRes = await sendHttpRequest(
      port,
      'POST',
      '/api/simulate',
      JSON.stringify({ username: 'StreamKnight', message: '!spawn archer' }),
      { 'Content-Type': 'application/json' }
    );
    assert.equal(okRes.status, 200);
    assert.deepEqual(okRes.body, { status: 'ok' });

    const player = gameState.players.get('streamknight');
    assert.ok(player);
    assert.equal(player.role, 'archer');
    assert.equal(player.speed, CLASSES.archer.speed);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('!spawn switches class stats including speed and ignores prototype keys', () => {
  resetGameState();

  handleChatCommand('alice', 'Alice', '!spawn warrior', null);
  const player = gameState.players.get('alice');
  assert.ok(player);
  assert.equal(player.role, 'warrior');
  assert.equal(player.speed, CLASSES.warrior.speed);
  assert.equal(player.maxHp, CLASSES.warrior.hp);
  assert.equal(gameState.boss.maxHp, bossMaxHp(1, 1));

  // Bypass cooldown to test class switch directly
  rateLimits.delete('alice');
  handleChatCommand('alice', 'Alice', '!spawn archer', null);
  assert.equal(player.role, 'archer');
  assert.equal(player.speed, CLASSES.archer.speed);
  assert.equal(player.hp, CLASSES.archer.hp);
  assert.equal(player.maxHp, CLASSES.archer.hp);
  assert.equal(player.atk, CLASSES.archer.atk);
  assert.equal(player.range, CLASSES.archer.range);

  rateLimits.delete('alice');
  handleChatCommand('alice', 'Alice', '!spawn mage', null);
  assert.equal(player.role, 'mage');
  assert.equal(player.speed, CLASSES.mage.speed);

  // Prototype property names should safely fall back to warrior
  handleChatCommand('bob', 'Bob', '!spawn constructor', null);
  const bob = gameState.players.get('bob');
  assert.ok(bob);
  assert.equal(bob.role, 'warrior');
  assert.equal(bob.speed, CLASSES.warrior.speed);
});

test('rate limiter enforces cooldown and ignores invalid commands', () => {
  resetGameState();

  handleChatCommand('alice', 'Alice', 'not a command', null);
  assert.equal(gameState.players.size, 0);

  handleChatCommand(null, 'Alice', '!spawn warrior', null);
  handleChatCommand('alice', 'Alice', 123, null);
  assert.equal(gameState.players.size, 0);

  handleChatCommand('alice', 'Alice', '!spawn warrior', null);
  assert.equal(gameState.players.get('alice').role, 'warrior');

  // Immediate second command within 2000ms cooldown should be ignored
  handleChatCommand('alice', 'Alice', '!spawn mage', null);
  assert.equal(gameState.players.get('alice').role, 'warrior');
});

test('!attack, !heal, !taunt, and boss victory sequence work properly', () => {
  resetGameState();

  handleChatCommand('mageuser', 'MageUser', '!spawn mage', null);
  handleChatCommand('tankuser', 'TankUser', '!spawn warrior', null);

  const mage = gameState.players.get('mageuser');
  const tank = gameState.players.get('tankuser');
  mage.x = 600;
  tank.x = 700;
  tank.hp = 50;

  // Heal within 260px should heal both mage (+55) and tank (+55)
  rateLimits.delete('mageuser');
  handleChatCommand('mageuser', 'MageUser', '!heal', null);
  assert.equal(tank.hp, 105);

  // Taunt sets boss aggro and tauntUntil
  rateLimits.delete('tankuser');
  handleChatCommand('tankuser', 'TankUser', '!taunt', null);
  assert.equal(gameState.boss.target, 'tankuser');
  assert.ok(tank.tauntUntil > Date.now());

  // Attack reduces boss HP and triggers victory at 0 HP
  gameState.boss.hp = 10;
  rateLimits.delete('mageuser');
  handleChatCommand('mageuser', 'MageUser', '!attack', null);
  assert.equal(gameState.boss.hp, 0);
  assert.equal(gameState.phase, 'VICTORY');
  assert.equal(gameState.boss.state, 'DEFEATED');
  assert.equal(gameState.leaderboard.length, 1, 'only fighters who dealt damage are listed');
  assert.equal(gameState.leaderboard[0].displayName, 'MageUser');
  assert.ok(gameState.leaderboard[0].damage >= 10);
});

test('updateGameTick deletes expired rateLimits keys on despawn and clamps movement', () => {
  resetGameState();

  handleChatCommand('alice', 'Alice', '!spawn warrior', null);
  handleChatCommand('bob', 'Bob', '!spawn archer', null);
  // A chatter without a fighter (still queued, say) leaves a rateLimits entry
  rateLimits.set('lurker', Date.now());

  assert.equal(rateLimits.has('alice'), true);
  assert.equal(rateLimits.has('bob'), true);
  assert.equal(rateLimits.has('lurker'), true);

  const alice = gameState.players.get('alice');
  const bob = gameState.players.get('bob');
  gameState.boss.target = 'alice';

  // Expire alice and lurker beyond INACTIVITY_LIMIT_MS
  alice.lastActive = Date.now() - INACTIVITY_LIMIT_MS - 1000;
  rateLimits.set('lurker', Date.now() - INACTIVITY_LIMIT_MS - 1000);

  // Test boundary clamping for bob
  bob.x = ARENA.RIGHT_BOUND;
  bob.targetX = ARENA.RIGHT_BOUND + 500;

  updateGameTick();

  assert.equal(gameState.players.has('alice'), false);
  assert.equal(rateLimits.has('alice'), false);
  assert.equal(rateLimits.has('lurker'), false);
  assert.equal(gameState.players.has('bob'), true);
  assert.equal(rateLimits.has('bob'), true);
  assert.notEqual(gameState.boss.target, 'alice');
  assert.equal(bob.x, ARENA.RIGHT_BOUND);
  assert.equal(gameState.boss.maxHp, bossMaxHp(1, 1));

  // Victory countdown expiration resets boss encounter
  gameState.phase = 'VICTORY';
  gameState.victoryTimer = Date.now() - 10;
  gameState.boss.hp = 0;
  updateGameTick();
  assert.equal(gameState.phase, 'COMBAT');
  assert.equal(gameState.boss.hp, gameState.boss.maxHp);
  assert.equal(bob.totalDamage, 0);
});

test('rogue class spawns with expected speed, range, and backstab damage bonus', () => {
  resetGameState();
  handleChatCommand('viper', 'ShadowViper', '!spawn rogue', null);
  const rogue = gameState.players.get('viper');
  assert.ok(rogue);
  assert.equal(rogue.role, 'rogue');
  assert.equal(rogue.hp, CLASSES.rogue.hp);
  assert.equal(rogue.atk, CLASSES.rogue.atk);
  assert.equal(rogue.range, CLASSES.rogue.range);
  assert.equal(rogue.speed, CLASSES.rogue.speed);
  assert.equal(rogue.ultCharge, 0);
});

test('!dodge evades away or crosses through near walls and grants Perfect Dodge rewards', () => {
  resetGameState();
  handleChatCommand('alice', 'Alice', '!spawn warrior', null);
  const alice = gameState.players.get('alice');

  // Near left wall with boss just to the right -> cross-up dash through boss
  alice.x = ARENA.LEFT_BOUND + 10;
  gameState.boss.x = ARENA.LEFT_BOUND + 150;
  rateLimits.delete('alice');
  handleChatCommand('alice', 'Alice', '!roll', null);
  assert.ok(alice.dodgeUntil > Date.now());
  assert.ok(alice.targetX > alice.x, 'Expected wall-pinned dodge to dash inward past boss');
  assert.equal(alice.ultCharge, 10);

  // Perfect dodge during boss strike deals 0 damage, grants +40 ult and empowered crit
  alice.hp = alice.maxHp;
  alice.x = gameState.boss.x;
  gameState.boss.state = 'AOE_SLAM';
  gameState.boss.attackRadius = 320;
  executeBossStrike(Date.now());

  assert.equal(alice.hp, alice.maxHp);
  assert.equal(alice.ultCharge, 50);
  assert.equal(alice.perfectDodges, 1);
  assert.ok(alice.empoweredUntil > Date.now());

  // Empowered attack consumes empowerment buff
  rateLimits.delete('alice');
  handleChatCommand('alice', 'Alice', '!attack', null);
  assert.equal(alice.empoweredUntil, 0);
  assert.equal(alice.ultCharge, 82);
});

test('!ult requires 100% charge and executes class-specific ultimates', () => {
  resetGameState();
  handleChatCommand('war', 'War', '!spawn warrior', null);
  handleChatCommand('arc', 'Arc', '!spawn archer', null);
  handleChatCommand('mag', 'Mag', '!spawn mage', null);
  handleChatCommand('rog', 'Rog', '!spawn rogue', null);

  const war = gameState.players.get('war');
  const arc = gameState.players.get('arc');
  const mag = gameState.players.get('mag');
  const rog = gameState.players.get('rog');

  // Blocked below 100%
  const hpBefore = gameState.boss.hp;
  war.ultCharge = 90;
  rateLimits.delete('war');
  handleChatCommand('war', 'War', '!ult', null);
  assert.equal(gameState.boss.hp, hpBefore);
  assert.equal(war.ultCharge, 90);

  // Warrior Earthshatter interrupts WINDUP and staggers boss
  gameState.boss.state = 'WINDUP';
  gameState.boss.meteorTargets = [500, 900];
  war.ultCharge = 100;
  rateLimits.delete('war');
  handleChatCommand('war', 'War', '!ult', null);
  assert.equal(war.ultCharge, 0);
  assert.equal(gameState.boss.state, 'STAGGERED');
  assert.equal(gameState.boss.meteorTargets.length, 0);
  assert.ok(war.totalDamage > 0);

  // Mage Arcane Meteor deals burst damage and heals all allies +30 HP
  war.hp = 80;
  mag.ultCharge = 100;
  rateLimits.delete('mag');
  handleChatCommand('mag', 'Mag', '!ultimate', null);
  assert.equal(war.hp, 110);
  assert.ok(mag.totalDamage > 0);

  // Archer Arrow Storm deals burst damage
  arc.ultCharge = 100;
  rateLimits.delete('arc');
  handleChatCommand('arc', 'Arc', '!ult', null);
  assert.ok(arc.totalDamage > 0);

  // Rogue Shadow Blitz teleports to opposite side of boss
  rog.x = gameState.boss.x - 100;
  rog.ultCharge = 100;
  rateLimits.delete('rog');
  handleChatCommand('rog', 'Rog', '!ult', null);
  assert.ok(rog.x > gameState.boss.x);
  assert.ok(rog.totalDamage > 0);
});

test('raid combo scales with cap and resets after expiry', () => {
  resetGameState();
  const t0 = Date.now();
  assert.equal(incrementRaidCombo(t0), 1);
  assert.equal(gameState.combo.count, 1);

  for (let i = 0; i < 20; i++) {
    incrementRaidCombo(t0 + 100);
  }
  const capped = incrementRaidCombo(t0 + 200);
  assert.equal(capped, 1.3);

  // Expire combo on tick
  gameState.combo.expiresAt = Date.now() - 50;
  updateGameTick();
  assert.equal(gameState.combo.count, 0);
});

test('boss phase transitions, taunt intercept mitigation, and boss roster cycling work', () => {
  resetGameState();
  handleChatCommand('tank', 'Tank', '!spawn warrior', null);
  const tank = gameState.players.get('tank');
  tank.x = gameState.boss.x;

  // Phase 1 -> Phase 2 at <= 60% HP
  gameState.boss.hp = Math.floor(gameState.boss.maxHp * 0.58);
  rateLimits.delete('tank');
  handleChatCommand('tank', 'Tank', '!attack', null);
  assert.equal(gameState.boss.phase, 2);

  // Phase 2 -> Phase 3 at <= 25% HP
  gameState.boss.hp = Math.floor(gameState.boss.maxHp * 0.24);
  rateLimits.delete('tank');
  handleChatCommand('tank', 'Tank', '!attack', null);
  assert.equal(gameState.boss.phase, 3);

  // Taunt during WINDUP sets tauntMitigated and reduces boss strike damage
  gameState.boss.state = 'WINDUP';
  rateLimits.delete('tank');
  handleChatCommand('tank', 'Tank', '!taunt', null);
  assert.equal(gameState.boss.tauntMitigated, true);

  tank.hp = tank.maxHp;
  tank.x = gameState.boss.x;
  gameState.boss.state = 'AOE_SLAM';
  gameState.boss.attackRadius = 320;
  executeBossStrike(Date.now());
  // 38 * 0.75 * 0.5 = 14.25 -> 14 damage
  assert.equal(tank.hp, tank.maxHp - 14);
  assert.equal(gameState.boss.tauntMitigated, false);

  // Boss roster cycling on encounter reset vs full resetGameState
  assert.equal(gameState.boss.id, BOSS_ROSTER[0].id);
  resetBossEncounter();
  assert.equal(gameState.boss.id, BOSS_ROSTER[1].id);
  assert.equal(gameState.bossTier, 2);
  resetBossEncounter();
  assert.equal(gameState.boss.id, BOSS_ROSTER[2].id);
  assert.equal(gameState.bossTier, 3);
  resetGameState();
  assert.equal(gameState.boss.id, BOSS_ROSTER[0].id);
  assert.equal(gameState.bossTier, 1);
});

test('executeBossStrike handles METEOR_RAIN targets and BULL_CHARGE dash hitbox', () => {
  resetGameState();
  handleChatCommand('p1', 'P1', '!spawn archer', null);
  handleChatCommand('p2', 'P2', '!spawn warrior', null);
  const p1 = gameState.players.get('p1');
  const p2 = gameState.players.get('p2');

  // METEOR_RAIN hits only players within meteorTargets radius
  p1.x = 520;
  p2.x = 900;
  p1.hp = p1.maxHp;
  p2.hp = p2.maxHp;
  gameState.boss.state = 'METEOR_RAIN';
  gameState.boss.meteorTargets = [500];
  gameState.boss.attackRadius = 95;
  executeBossStrike(Date.now());
  assert.equal(p1.hp, p1.maxHp - 44);
  assert.equal(p2.hp, p2.maxHp);

  // BULL_CHARGE dashes boss from x=400 to chargeTargetX=940 and hits players along the path
  p1.hp = p1.maxHp;
  p2.hp = p2.maxHp;
  p1.x = 700;
  p2.x = 1400;
  gameState.boss.x = 400;
  gameState.boss.chargeTargetX = 940;
  gameState.boss.state = 'BULL_CHARGE';
  executeBossStrike(Date.now());
  assert.equal(gameState.boss.x, 940);
  assert.equal(p1.hp, p1.maxHp - 52);
  assert.equal(p2.hp, p2.maxHp);
});

test('6-boss BOSS_ROSTER cycles completely and selectBoss switches cleanly', () => {
  resetGameState();
  assert.equal(BOSS_ROSTER.length, 6);
  const expectedIds = ['brutus', 'corvus', 'oakhide', 'veylen', 'maren', 'voss'];
  assert.deepEqual(BOSS_ROSTER.map((b) => b.id), expectedIds);

  // Full wrap-around cycling across all 6 bosses
  for (let i = 0; i < expectedIds.length; i++) {
    assert.equal(gameState.boss.id, expectedIds[i]);
    resetBossEncounter();
  }
  assert.equal(gameState.boss.id, expectedIds[0]);
  assert.equal(gameState.bossTier, 7);

  // Direct boss selection and next step
  selectBoss({ bossId: 'maren' });
  assert.equal(gameState.boss.id, 'maren');
  assert.equal(gameState.bossIndex, 4);
  selectBoss({ next: true });
  assert.equal(gameState.boss.id, 'voss');
  assert.equal(gameState.bossIndex, 5);
  assert.equal(selectBoss({ bossId: 'nonexistent' }), null);
});

test('POST /api/boss validates payloads and switches active boss', async () => {
  resetGameState();
  assert.equal(validateBossPayload(null).valid, false);
  assert.equal(validateBossPayload([]).valid, false);
  assert.equal(validateBossPayload({ bossId: 'unknown' }).valid, false);
  assert.deepEqual(validateBossPayload({ next: true }), { valid: true, next: true, bossId: null });
  assert.deepEqual(validateBossPayload({ bossId: 'corvus' }), { valid: true, next: false, bossId: 'corvus' });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    const badRes = await sendHttpRequest(
      port,
      'POST',
      '/api/boss',
      JSON.stringify({ bossId: 'invalid-id' }),
      { 'Content-Type': 'application/json' }
    );
    assert.equal(badRes.status, 400);

    const pickRes = await sendHttpRequest(
      port,
      'POST',
      '/api/boss',
      JSON.stringify({ bossId: 'oakhide' }),
      { 'Content-Type': 'application/json' }
    );
    assert.equal(pickRes.status, 200);
    assert.equal(pickRes.body.status, 'ok');
    assert.equal(pickRes.body.boss.id, 'oakhide');
    assert.equal(gameState.boss.id, 'oakhide');

    const nextRes = await sendHttpRequest(
      port,
      'POST',
      '/api/boss',
      JSON.stringify({ next: true }),
      { 'Content-Type': 'application/json' }
    );
    assert.equal(nextRes.status, 200);
    assert.equal(nextRes.body.boss.id, 'veylen');
    assert.equal(gameState.boss.id, 'veylen');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('POST /api/raid pauses and resumes, and rejects unknown actions', async () => {
  resetGameState();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const post = (action) => sendHttpRequest(port, 'POST', '/api/raid', JSON.stringify({ action }), { 'Content-Type': 'application/json' });
  try {
    assert.deepEqual((await post('pause')).body, { status: 'ok', paused: true });
    assert.deepEqual((await post('resume')).body, { status: 'ok', paused: false });
    assert.equal((await post('explode')).status, 400);
    const big = await sendHttpRequest(port, 'POST', '/api/simulate', JSON.stringify({ username: 'a', message: 'x'.repeat(5000) }), { 'Content-Type': 'application/json' });
    assert.equal(big.status, 413);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('WebSocket accepts the overlay itself and refuses other websites', async () => {
  const WebSocket = require('ws');
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const connects = (origin) => new Promise((resolve) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`, { origin });
    ws.on('open', () => { ws.terminate(); resolve(true); });
    ws.on('error', () => resolve(false));
  });
  try {
    assert.equal(await connects(`http://127.0.0.1:${port}`), true);
    assert.equal(await connects('https://evil.example'), false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('only moderator and broadcaster chat tags can steer the raid', () => {
  resetGameState();
  handleTwitchMessage('#c', { username: 'viewer', badges: { subscriber: '12' } }, '!raid next', false);
  assert.equal(gameState.boss.id, 'brutus');
  handleTwitchMessage('#c', { username: 'viewer', badges: null }, '!raid next', false);
  assert.equal(gameState.boss.id, 'brutus');
  handleTwitchMessage('#c', { username: 'owner', badges: { broadcaster: '1' } }, '!raid next', false);
  assert.equal(gameState.boss.id, 'corvus');
  handleTwitchMessage('#c', { username: 'helper', mod: true }, '!raid next', false);
  assert.equal(gameState.boss.id, 'oakhide');
});

test('configuration accepts friendly channel forms and survives bad numbers', () => {
  for (const input of ['MyName', '#myname', '@myname', 'https://www.twitch.tv/MyName?x=1', 'twitch.tv/myname/videos']) {
    assert.equal(normalizeChannel(input), 'myname');
  }
  for (const input of ['', '  ', undefined, 'not a name', 'https://example.com/x']) assert.equal(normalizeChannel(input), null);

  const warnings = [];
  const read = (value) => numberSetting('STREAM_DELAY', 4, 0, 30, { STREAM_DELAY: value }, (w) => warnings.push(w));
  assert.deepEqual([read('0'), read('7.5'), read(''), read(undefined)], [0, 7.5, 4, 4]);
  assert.equal(warnings.length, 0);
  assert.deepEqual([read('abc'), read('99')], [4, 4]);
  assert.equal(warnings.length, 2);
});

test('CLI parses channel and port and rejects mistakes', () => {
  const run = (...argv) => handleCliArgs(argv, () => {});
  assert.deepEqual(run('--channel', 'me', '--port=3001').options, { channel: 'me', port: '3001' });
  assert.deepEqual(run().handled, false);
  assert.equal(run('--help').exitCode, 0);
  for (const bad of [['--chanel', 'me'], ['--channel'], ['--port', 'abc'], ['--channel', 'no spaces']]) {
    assert.equal(run(...bad).exitCode, 1);
  }
});
