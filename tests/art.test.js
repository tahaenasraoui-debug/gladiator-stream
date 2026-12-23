const test = require('node:test');
const assert = require('node:assert/strict');
const { CLASSES, BOSS_ROSTER } = require('../public/engine.js');
require('../public/art.js');

test('every class, boss and arena theme in the rules has its own art', () => {
  const art = globalThis.GladiatorArt;
  assert.deepEqual(art.roles.slice().sort(), Object.keys(CLASSES).sort());
  assert.deepEqual(art.bosses.slice().sort(), BOSS_ROSTER.map((boss) => boss.id).sort());
  for (const boss of BOSS_ROSTER) {
    assert.ok(art.themes.includes(boss.theme), `no arena art for theme "${boss.theme}"`);
  }
});
