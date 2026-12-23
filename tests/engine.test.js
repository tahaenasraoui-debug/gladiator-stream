const test = require('node:test');
const assert = require('node:assert/strict');
const { createEngine, CLASSES, INACTIVITY_LIMIT_MS, TICK_RATE } = require('../public/engine.js');

/** Engine on a hand-cranked clock. `say` skips the viewer cooldown by moving time forward. */
function setup(options = {}) {
  const events = [];
  let time = 1_000_000;
  const engine = createEngine({
    now: () => time,
    random: () => 0.5,
    emit: (type, payload) => events.push({ type, payload }),
    ...options
  });
  return {
    engine,
    state: engine.state,
    of: (type) => events.filter((e) => e.type === type).map((e) => e.payload),
    advance: (ms) => { time += ms; },
    tick(count) {
      for (let i = 0; i < count; i++) {
        time += 1000 / TICK_RATE;
        engine.updateGameTick();
      }
    },
    say(user, text, opts) {
      time += 2001;
      engine.handleChatCommand(user, user, text, null, opts);
      return engine.state.players.get(user);
    }
  };
}

test('any combat command joins the raid and still takes effect', () => {
  const { state, say } = setup();
  const player = say('newbie', '!attack');
  assert.ok(player);
  assert.ok(player.totalDamage > 0);
  assert.ok(state.boss.hp < state.boss.maxHp);
});

test('!join without a class fills the role the raid has least of', () => {
  const { say } = setup();
  assert.deepEqual(['a', 'b', 'c', 'd'].map((u) => say(u, '!join').role).sort(), Object.keys(CLASSES).sort());
});

test('commands for other bots do not use up the raid cooldown', () => {
  const { engine } = setup();
  engine.handleChatCommand('amy', 'Amy', '!discord', null);
  engine.handleChatCommand('amy', 'Amy', '!toString', null);
  assert.equal(engine.state.players.size, 0);
  engine.handleChatCommand('amy', 'Amy', '!join', null);
  assert.equal(engine.state.players.size, 1);
});

test('re-typing or switching class is not a free heal', () => {
  const { say } = setup();
  const player = say('amy', '!spawn warrior');
  player.hp = 80; // half
  say('amy', '!spawn warrior');
  assert.equal(player.hp, 80);
  say('amy', '!spawn archer');
  assert.equal(player.hp, 50);
});

test('names are cut to the Twitch limit', () => {
  const { engine } = setup();
  engine.handleChatCommand('x', 'n'.repeat(500), '!join', null);
  assert.equal(engine.state.players.get('x').displayName.length, 25);
});

test('a full arena queues viewers and lets them in, in order, as slots open', () => {
  const { engine, state, say, tick } = setup({ maxFighters: 2 });
  ['a', 'b', 'c', 'd'].forEach((u) => say(u, '!join'));
  say('c', '!spawn mage'); // changing your mind keeps your place
  assert.deepEqual(state.queue.map((q) => q.username), ['c', 'd']);
  assert.equal(engine.snapshot().queued, 2);

  state.players.get('a').lastActive -= INACTIVITY_LIMIT_MS + 1;
  tick(1);
  assert.deepEqual([...state.players.keys()], ['b', 'c']);
  assert.equal(state.players.get('c').role, 'mage');
  assert.deepEqual(state.queue.map((q) => q.username), ['d']);
});

test('stream delay lengthens the warning and a dodge typed during it holds until the strike', () => {
  const { state, say, tick, of } = setup({ streamDelaySec: 4 });
  const player = say('amy', '!spawn warrior');
  while (state.boss.state !== 'WINDUP') tick(1);
  assert.equal(of('BOSS_TELEGRAPH')[0].durationMs, 5500);

  say('amy', '!dodge'); // about 3.5 s early
  player.x = state.boss.x;
  player.targetX = state.boss.x;
  while (state.boss.state === 'WINDUP') tick(1);
  assert.equal(player.hp, player.maxHp);
  assert.equal(player.perfectDodges, 1);
});

test('warriors cannot chain-stagger the boss', () => {
  const { state, say, tick, of } = setup();
  say('a', '!spawn warrior').ultCharge = 100;
  say('b', '!spawn warrior').ultCharge = 100;
  say('a', '!ult');
  assert.equal(state.boss.state, 'STAGGERED');
  tick(50);
  assert.equal(state.boss.state, 'IDLE');
  say('b', '!ult');
  assert.equal(state.boss.state, 'IDLE');
  assert.ok(state.players.get('b').totalDamage > 0, 'the ultimate still deals damage');
  assert.equal(of('BOSS_STAGGER').length, 1);
});

test('the boss moves on to a new target once a taunt runs out', () => {
  let roll = 0;
  const { state, say, advance, tick } = setup({ random: () => roll });
  say('tank', '!spawn warrior');
  say('other', '!spawn mage');
  say('tank', '!taunt');
  state.boss.state = 'COOLDOWN';
  state.boss.stateTimer = 1;
  roll = 0.99;
  tick(1);
  assert.equal(state.boss.target, 'tank', 'an active taunt holds the boss');

  advance(8001);
  state.boss.state = 'COOLDOWN';
  state.boss.stateTimer = 1;
  tick(1);
  assert.equal(state.boss.target, 'other');
});

test('victory credits healing, blocking and dodging, and keeps credit for viewers who left', () => {
  const { state, say, tick, of } = setup();
  say('gone', '!spawn archer');
  say('gone', '!attack');
  const dealt = state.players.get('gone').totalDamage;
  state.players.get('gone').lastActive -= INACTIVITY_LIMIT_MS + 1;
  tick(1);
  assert.equal(state.players.has('gone'), false);

  const medic = say('medic', '!spawn mage');
  medic.hp = 60;
  say('medic', '!heal');
  state.boss.hp = 5;
  say('medic', '!attack');

  const [victory] = of('BOSS_DEFEATED');
  assert.equal(victory.killer, 'medic');
  assert.deepEqual(victory.leaderboard.map((e) => [e.displayName, e.damage]), [['gone', dealt], ['medic', 5]]);
  assert.deepEqual(victory.awards, [{ title: 'Top healer', displayName: 'medic', value: 30, unit: 'HP healed' }]);
});

test('pausing freezes the raid and gives back the lost time', () => {
  const { engine, state, say, advance, tick } = setup();
  say('amy', '!join');
  say('amy', '!taunt');
  engine.control('pause');
  const { stateTimer } = state.boss;
  const hp = state.boss.hp;
  advance(10 * 60_000);
  tick(30);
  say('amy', '!attack');
  assert.equal(state.boss.stateTimer, stateTimer);
  assert.equal(state.boss.hp, hp);
  assert.equal(engine.snapshot().paused, true);

  engine.control('resume');
  tick(1);
  assert.ok(state.players.has('amy'), 'nobody is dropped for being idle during a pause');
  assert.equal(engine.snapshot().players[0].taunting, true);
});

test('!raid works for moderators only', () => {
  const { state, say } = setup();
  say('viewer', '!raid boss voss');
  assert.equal(state.boss.id, 'brutus');
  say('mod', '!raid boss voss', { isMod: true });
  assert.equal(state.boss.id, 'voss');
  say('mod', '!raid boss nobody', { isMod: true });
  assert.equal(state.boss.id, 'voss');
  say('mod', '!raid next', { isMod: true });
  assert.equal(state.boss.id, 'brutus');
  assert.equal(state.players.size, 0);
});

test('a first-boss fight lasts between 1.5 and 4 minutes for one viewer or sixty', () => {
  for (const crowd of [1, 3, 10, 60]) {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let time = 0;
    const engine = createEngine({ now: () => time, random, streamDelaySec: 4 });
    const { state } = engine;
    const nextAt = Array.from({ length: crowd }, () => random() * 5000);
    for (let i = 0; i < crowd; i++) engine.handleChatCommand(`u${i}`, `u${i}`, '!join', null);
    while (state.phase === 'COMBAT' && time < 10 * 60_000) {
      time += 1000 / TICK_RATE;
      nextAt.forEach((at, i) => {
        if (time < at) return;
        nextAt[i] = time + 6000 + random() * 9000; // a viewer types every 6-15 s
        const player = state.players.get(`u${i}`);
        engine.handleChatCommand(`u${i}`, `u${i}`, player && player.ultCharge >= 100 ? '!ult' : '!attack', null);
      });
      engine.updateGameTick();
    }
    const minutes = time / 60_000;
    assert.ok(minutes > 1.5 && minutes < 4, `${crowd} viewers took ${minutes.toFixed(1)} minutes`);
  }
});
