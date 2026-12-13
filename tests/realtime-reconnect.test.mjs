import test from 'node:test';
import assert from 'node:assert/strict';
import { BiQuoteFeed } from '../src/feeds/biquote.ts';
import { KrakenFeed } from '../src/feeds/kraken.ts';

const flush = () => new Promise((resolve) => setImmediate(resolve));

class FakeHubConnection {
  state = 'Disconnected';
  calls = [];
  handlers = new Map();
  reconnecting = [];
  reconnected = [];
  closed = [];
  on(name, callback) { this.handlers.set(name, callback); }
  onreconnecting(callback) { this.reconnecting.push(callback); }
  onreconnected(callback) { this.reconnected.push(callback); }
  onclose(callback) { this.closed.push(callback); }
  async start() { this.state = 'Connected'; }
  async stop() { this.state = 'Disconnected'; }
  async invoke(...args) { this.calls.push(args); }
  async triggerReconnecting() {
    this.state = 'Reconnecting';
    for (const callback of this.reconnecting) callback(new Error('test disconnect'));
  }
  async triggerReconnected() {
    this.state = 'Connected';
    for (const callback of this.reconnected) await callback('test connection id');
  }
}

class FakeSocket {
  readyState = 0;
  sent = [];
  onopen = null;
  onmessage = null;
  onerror = null;
  onclose = null;
  send(value) { this.sent.push(JSON.parse(value)); }
  open() { this.readyState = 1; this.onopen?.(); }
  disconnect() { this.readyState = 3; this.onclose?.(); }
  close(...args) { this.closeArgs = args; this.readyState = 3; this.onclose?.(); }
}

test('BiQuote SignalR reconnect restores candle subscriptions and requests history resync', async () => {
  const connection = new FakeHubConnection();
  const feed = new BiQuoteFeed(() => connection);
  let resyncs = 0;
  const unsubscribe = feed.subscribeBars(
    { symbol: 'EURUSD', interval: '5m' },
    () => undefined,
    { onResync: () => { resyncs += 1; } },
  );
  await flush();
  assert.equal(connection.calls.filter(([method]) => method === 'SubscribeCandles').length, 1);
  assert.equal(connection.reconnecting.length, 1);
  assert.equal(connection.reconnected.length, 1);
  await connection.triggerReconnecting();
  await connection.triggerReconnected();
  await flush();
  assert.equal(connection.calls.filter(([method]) => method === 'SubscribeCandles').length, 2, JSON.stringify({ calls: connection.calls, state: connection.state, resyncs }));
  assert.equal(resyncs, 1);
  unsubscribe();
  await feed.close();
});

test('Kraken WebSocket reconnects on missed application heartbeats and restores both candle streams', async () => {
  const sockets = [];
  const originalWindow = globalThis.window;
  const originalDateNow = Date.now;
  let now = 1_000;
  Date.now = () => now;
  let nextTimer = 0;
  const timers = new Map();
  const runNextTimer = () => {
    const entry = timers.entries().next().value;
    assert.ok(entry, 'expected one active timer');
    timers.delete(entry[0]);
    entry[1]();
  };
  globalThis.window = {
    setTimeout(callback) { const id = ++nextTimer; timers.set(id, callback); return id; },
    clearTimeout(id) { timers.delete(id); },
    setInterval: globalThis.setInterval.bind(globalThis),
    clearInterval: globalThis.clearInterval.bind(globalThis),
  };
  try {
    const feed = new KrakenFeed((url) => {
      const socket = new FakeSocket();
      sockets.push({ url, socket });
      return socket;
    });
    let resyncs = 0;
    const unsubscribe = feed.subscribeBars(
      { symbol: 'BTCUSD', interval: '5m' },
      () => undefined,
      { onResync: () => { resyncs += 1; } },
    );
    assert.equal(sockets.length, 1);
    sockets[0].socket.open();
    const firstChannels = sockets[0].socket.sent
      .filter((x) => x.method === 'subscribe')
      .map((x) => x.params.channel);
    assert.deepEqual(firstChannels.sort(), ['ohlc', 'trade']);
    assert.equal(resyncs, 1);
    assert.equal(timers.size, 1, 'one heartbeat watchdog should be active');

    // A normal disconnect should clear the watchdog and reconnect with backoff.
    sockets[0].socket.disconnect();
    assert.equal(timers.size, 1, 'only the reconnect timer should remain');
    runNextTimer();
    assert.equal(sockets.length, 2);
    sockets[1].socket.open();
    const restoredChannels = sockets[1].socket.sent
      .filter((x) => x.method === 'subscribe')
      .map((x) => x.params.channel);
    assert.deepEqual(restoredChannels.sort(), ['ohlc', 'trade']);
    assert.equal(resyncs, 2);

    // Simulate a socket that stays open but sends no application heartbeat.
    // The ten-second watchdog must close it and trigger the standard reconnect.
    now += 10_001;
    runNextTimer();
    assert.equal(sockets[1].socket.closeArgs?.[0], 4000);
    assert.match(sockets[1].socket.closeArgs?.[1] ?? '', /heartbeat timeout/i);
    assert.equal(timers.size, 1, 'heartbeat timeout should schedule reconnect');
    runNextTimer();
    assert.equal(sockets.length, 3);

    unsubscribe();
    await feed.close();
  } finally {
    Date.now = originalDateNow;
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
  }
});

test('Kraken trade ticks continue a seeded candle without resetting its open or historical volume', async () => {
  const originalWindow = globalThis.window;
  const timers = new Map();
  let nextTimer = 0;
  globalThis.window = {
    setTimeout(callback) { const id = ++nextTimer; timers.set(id, callback); return id; },
    clearTimeout(id) { timers.delete(id); },
    setInterval: globalThis.setInterval.bind(globalThis),
    clearInterval: globalThis.clearInterval.bind(globalThis),
  };
  try {
    let socket;
    const feed = new KrakenFeed(() => {
      socket = new FakeSocket();
      return socket;
    });
    const seed = {
      time: 1_800_000_000,
      open: 100,
      high: 101,
      low: 99,
      close: 100.5,
      volume: 10,
    };
    const updates = [];
    const unsubscribe = feed.subscribeBars(
      { symbol: 'BTCUSD', interval: '5m' },
      (bar, meta) => updates.push({ bar, meta }),
      { seedFrom: seed },
    );
    socket.open();
    socket.onmessage?.({
      data: JSON.stringify({
        channel: 'trade',
        type: 'update',
        data: [{
          symbol: 'BTC/USD',
          timestamp: new Date((seed.time + 60) * 1000).toISOString(),
          price: 102,
          qty: 0.25,
        }],
      }),
    });
    assert.equal(updates.length, 1);
    assert.deepEqual(updates[0].bar, {
      time: seed.time,
      open: 100,
      high: 102,
      low: 99,
      close: 102,
      volume: 10,
    });
    assert.equal(updates[0].meta?.provisional, false);
    unsubscribe();
    await feed.close();
  } finally {
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
  }
});

test('Kraken falls back to authoritative REST OHLC when the WebSocket candle stream is idle', async () => {
  const originalWindow = globalThis.window;
  const originalFetch = globalThis.fetch;
  let pollCallback;
  let cleared = false;
  let socket;
  globalThis.window = {
    setTimeout: () => 1,
    clearTimeout: () => undefined,
    setInterval(callback) { pollCallback = callback; return 2; },
    clearInterval(id) { cleared = id === 2; },
  };
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({
      error: [],
      result: {
        XXBTZUSD: [
          [1_800_000_000, '100', '102', '99', '101', '101', '12.5'],
          [1_800_000_060, '101', '103', '100', '102', '102', '13.5'],
        ],
        last: 1_800_000_060,
      },
    }),
  });
  try {
    const feed = new KrakenFeed(() => {
      socket = new FakeSocket();
      return socket;
    });
    const updates = [];
    const unsubscribe = feed.subscribeBars(
      { symbol: 'BTCUSD', interval: '1m' },
      (bar) => updates.push(bar),
    );
    assert.equal(typeof pollCallback, 'function');
    pollCallback();
    await flush();
    await flush();
    assert.equal(updates.length, 1);
    assert.deepEqual(updates[0], {
      time: 1_800_000_060,
      open: 101,
      high: 103,
      low: 100,
      close: 102,
      volume: 13.5,
    });
    unsubscribe();
    assert.equal(cleared, true);
    await feed.close();
  } finally {
    globalThis.fetch = originalFetch;
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
  }
});
