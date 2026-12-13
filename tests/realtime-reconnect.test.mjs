import test from 'node:test';
import assert from 'node:assert/strict';
import { BiQuoteFeed } from '../src/feeds/biquote.ts';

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

