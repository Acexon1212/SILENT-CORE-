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
  close() { this.readyState = 3; this.onclose?.(); }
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

test('Kraken WebSocket reconnect resubscribes OHLC and invokes history resync', async () => {
  const sockets = [];
  const callbacks = [];
  const originalWindow = globalThis.window;
  const timers = [];
  globalThis.window = {
    setTimeout(callback) { timers.push(callback); return timers.length; },
    clearTimeout() {},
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
    assert.equal(sockets[0].socket.sent.filter((x) => x.method === 'subscribe' && x.params.channel === 'ohlc').length, 1);
    assert.equal(resyncs, 1);
    sockets[0].socket.disconnect();
    assert.equal(timers.length, 1);
    timers.shift()();
    assert.equal(sockets.length, 2);
    sockets[1].socket.open();
    assert.equal(sockets[1].socket.sent.filter((x) => x.method === 'subscribe' && x.params.channel === 'ohlc').length, 1);
    assert.equal(resyncs, 2);
    unsubscribe();
    await feed.close();
  } finally {
    if (originalWindow === undefined) delete globalThis.window;
    else globalThis.window = originalWindow;
  }
});
