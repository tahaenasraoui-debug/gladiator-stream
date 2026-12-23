const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function createMockElement(tagName) {
  const classes = new Set();
  const children = [];

  const el = {
    tagName: tagName.toUpperCase(),
    className: '',
    style: {},
    children,
    _textContent: '',
    get firstChild() {
      return children[0] || null;
    },
    get lastChild() {
      return children[children.length - 1] || null;
    },
    get textContent() {
      if (this.tagName === '#TEXT') return this._textContent;
      return children.map((c) => c.textContent).join('') || this._textContent;
    },
    set textContent(val) {
      this._textContent = String(val);
      children.length = 0;
    },
    set innerHTML(_val) {
      throw new Error('innerHTML must not be used');
    },
    appendChild(child) {
      children.push(child);
      return child;
    },
    prepend(child) {
      children.unshift(child);
      return child;
    },
    removeChild(child) {
      const idx = children.indexOf(child);
      if (idx !== -1) children.splice(idx, 1);
      return child;
    },
    getContext() {
      return {};
    },
    classList: {
      add(cls) { classes.add(cls); },
      remove(cls) { classes.delete(cls); },
      contains(cls) { return classes.has(cls); },
      toggle(cls, on = !classes.has(cls)) { classes[on ? 'add' : 'delete'](cls); return on; }
    }
  };
  return el;
}

function loadArenaInMockDom({ hostname = 'localhost', search = '' } = {}) {
  const sockets = [];
  const timers = [];
  const elements = new Map();
  const ids = [
    'arena-canvas',
    'overlay-container',
    'boss-hp-fill',
    'boss-hp-damage-trail',
    'boss-hp-text',
    'boss-status-badge',
    'active-gladiators',
    'action-feed',
    'victory-banner',
    'victory-killer',
    'leaderboard-list',
    'awards-list',
    'victory-countdown',
    'debug-panel'
  ];
  for (const id of ids) {
    elements.set(id, createMockElement(id === 'arena-canvas' ? 'canvas' : 'div'));
  }
  elements.get('victory-banner').classList.add('hidden');

  const document = {
    body: { classList: createMockElement('body').classList },
    documentElement: createMockElement('html'),
    getElementById(id) {
      return elements.get(id) || createMockElement('div');
    },
    createElement(tag) {
      return createMockElement(tag);
    },
    createTextNode(text) {
      const node = createMockElement('#text');
      node._textContent = String(text);
      return node;
    }
  };

  const windowObj = {
    innerWidth: 1920,
    innerHeight: 1080,
    location: { hostname, protocol: 'http:', search, host: 'localhost:3000' },
    addEventListener() {}
  };

  const context = vm.createContext({
    document,
    window: windowObj,
    URLSearchParams,
    performance: { now: () => 0 },
    requestAnimationFrame: () => 0,
    setInterval: () => 0,
    setTimeout: (fn) => timers.push(fn),
    clearTimeout() {},
    WebSocket: class MockWebSocket {
      constructor() { sockets.push(this); }
    },
    console,
    Math,
    Date,
    Map,
    Set,
    Array,
    Number,
    String,
    JSON
  });

  const engineCode = fs.readFileSync(path.join(__dirname, '..', 'public', 'engine.js'), 'utf8');
  vm.runInContext(engineCode, context, { filename: 'public/engine.js' });
  const artCode = fs.readFileSync(path.join(__dirname, '..', 'public', 'art.js'), 'utf8');
  vm.runInContext(artCode, context, { filename: 'public/art.js' });
  const arenaCode = fs.readFileSync(path.join(__dirname, '..', 'public', 'arena.js'), 'utf8');
  vm.runInContext(arenaCode, context, { filename: 'public/arena.js' });

  return { context, elements, sockets, timers };
}

test('showVictoryBanner builds safe DOM nodes without innerHTML and neutralizes XSS payloads', () => {
  const { context, elements } = loadArenaInMockDom();
  const xssKiller = '<img src=x onerror=alert(1)>';
  const xssName = '<script>window.__xss=true</script>';
  const xssRole = 'warrior"><svg onload=alert(1)>';

  // Seed stale child to ensure cleanup works without innerHTML
  const leaderboardList = elements.get('leaderboard-list');
  leaderboardList.appendChild(createMockElement('div'));

  context.showVictoryBanner(xssKiller, [
    { rank: 1, displayName: xssName, role: xssRole, damage: 1337 }
  ], [{ title: 'Top healer', displayName: xssName, value: 90, unit: 'HP healed' }]);

  assert.equal(elements.get('victory-banner').classList.contains('hidden'), false);
  assert.equal(
    elements.get('victory-killer').textContent,
    `Final blow by ${xssKiller}`
  );

  assert.equal(leaderboardList.children.length, 1);
  const row = leaderboardList.children[0];
  assert.equal(row.tagName, 'DIV');
  assert.equal(row.className, 'leader-row');
  assert.equal(row.children.length, 2);

  const playerSpan = row.children[0];
  assert.equal(playerSpan.tagName, 'SPAN');
  assert.equal(playerSpan.children.length, 2);
  assert.equal(playerSpan.children[0].tagName, '#TEXT');
  assert.equal(playerSpan.children[0].textContent, `#1 ${xssName} `);
  assert.equal(playerSpan.children[1].tagName, 'SMALL');
  assert.equal(playerSpan.children[1].textContent, `(${xssRole.toUpperCase()})`);

  const dmgSpan = row.children[1];
  assert.equal(dmgSpan.tagName, 'SPAN');
  assert.equal(dmgSpan.className, 'leader-dmg');
  assert.equal(dmgSpan.textContent, `${(1337).toLocaleString()} DMG`);

  const award = elements.get('awards-list').children[0];
  assert.deepEqual(award.children.map((c) => c.textContent), ['Top healer', xssName, '90 HP healed']);

  // Verify no raw innerHTML usage in showVictoryBanner source
  const arenaSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'arena.js'), 'utf8');
  assert.equal(arenaSource.includes('innerHTML'), false);
});

test('the live overlay reconnects after losing the server and never starts the demo', () => {
  const { context, sockets, timers } = loadArenaInMockDom({ search: '?obs=true' });
  assert.equal(sockets.length, 1);

  sockets[0].onclose();
  assert.equal(vm.runInContext('demoEngine', context), null);
  assert.equal(vm.runInContext('clientPlayers.size', context), 0);

  timers.forEach((fn) => fn());
  assert.equal(sockets.length, 2, 'expected a second connection attempt');
});

test('the serverless demo runs the shared engine without opening a socket', () => {
  const { context, sockets } = loadArenaInMockDom({ hostname: 'someone.github.io' });
  assert.equal(sockets.length, 0);
  assert.equal(vm.runInContext('demoEngine.state.players.size', context), 4);
});
