const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const {
  ARENA,
  CLASSES,
  INACTIVITY_LIMIT_MS,
  server,
  rateLimits,
  gameState,
  validateSimulatePayload,
  handleChatCommand,
  updateGameTick,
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
  assert.equal(gameState.boss.maxHp, gameState.boss.baseHp + 650);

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

  // Unspawned user cannot attack
  handleChatCommand('lurker', 'Lurker', '!attack', null);
  assert.equal(gameState.boss.hp, gameState.boss.maxHp);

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
  assert.equal(gameState.leaderboard.length, 2);
  assert.equal(gameState.leaderboard[0].displayName, 'MageUser');
  assert.ok(gameState.leaderboard[0].damage >= 10);
});

test('updateGameTick deletes expired rateLimits keys on despawn and clamps movement', () => {
  resetGameState();

  handleChatCommand('alice', 'Alice', '!spawn warrior', null);
  handleChatCommand('bob', 'Bob', '!spawn archer', null);
  // Unspawned chatter leaves a rateLimits entry
  handleChatCommand('lurker', 'Lurker', '!attack', null);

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
  assert.equal(gameState.boss.maxHp, gameState.boss.baseHp + 650);

  // Victory countdown expiration resets boss encounter
  gameState.phase = 'VICTORY';
  gameState.victoryTimer = Date.now() - 10;
  gameState.boss.hp = 0;
  updateGameTick();
  assert.equal(gameState.phase, 'COMBAT');
  assert.equal(gameState.boss.hp, gameState.boss.maxHp);
  assert.equal(bob.totalDamage, 0);
});
