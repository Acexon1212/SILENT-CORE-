import test from 'node:test';
import assert from 'node:assert/strict';
import { subscribeWithHistoryFallback } from '../src/feeds/live-bar-fallback.js';

const flush = () => new Promise((resolve) => setImmediate(resolve));
const bar = (time, close) => ({ time, open: close, high: close + 1, low: close - 1, close, volume: 2 });

function installFakeWindow() {
  const originalWindow = globalThis.window;
  let callback;
  let delay;
  let cleared = false;
  globalThis.window = {
    setInterval(fn, ms) { callback = fn; delay = ms; return 41; },
    clearInterval(id) { cleared = id === 41; },
  };
  return {
    run() { callback?.(); },
    delay: () => delay,
    cleared: () => cleared,
    restore() {
      if (originalWindow === undefined) delete globalThis.window;
      else globalThis.window = originalWindow;
    },
  };
}

test('BiQuote receives authoritative OHLC updates through the shared fallback', async () => {
  for (const provider of ['BiQuote']) {
    const timers = installFakeWindow();
    try {
      const request = { symbol: 'BTCUSD', interval: '1m', from: 60, to: 120, countBack: 250 };
      const updates = [];
      let refreshRequest;
      let streamCallback;
      let streamStopped = false;
      const stop = subscribeWithHistoryFallback({
        request,
        idleMs: 7_000,
        pollMs: 5_000,
        getBars: async (nextRequest) => {
          refreshRequest = nextRequest;
          return [bar(120, 10), bar(180, 11)];
        },
        subscribeBars: (_request, callback) => {
          streamCallback = callback;
          return () => { streamStopped = true; };
        },
        onBar: (value) => updates.push(value),
      });

      assert.equal(typeof streamCallback, 'function');
      assert.equal(timers.delay(), 5_000);
      timers.run();
      await flush();
      await flush();

      assert.equal(refreshRequest.from, undefined);
      assert.equal(refreshRequest.to, undefined);
      assert.equal(refreshRequest.countBack, 2);
      assert.equal(refreshRequest.noCache, true);
      assert.deepEqual(updates.map((value) => value.time), [120, 180]);

      stop();
      assert.equal(timers.cleared(), true);
      assert.equal(streamStopped, true);
    } finally {
      timers.restore();
    }
  }
});

test('a working stream suppresses history polling until it goes quiet', async () => {
  const timers = installFakeWindow();
  const originalDateNow = Date.now;
  let now = 100_000;
  Date.now = () => now;
  try {
    let historyCalls = 0;
    const updates = [];
    const stop = subscribeWithHistoryFallback({
      request: { symbol: 'BTCUSD', interval: '1m' },
      idleMs: 7_000,
      pollMs: 5_000,
      getBars: async () => { historyCalls += 1; return [bar(120, 12)]; },
      subscribeBars: (_request, callback) => {
        callback(bar(120, 10));
        return () => {};
      },
      onBar: (value) => updates.push(value.close),
    });

    now += 6_000;
    timers.run();
    await flush();
    assert.equal(historyCalls, 0);

    now += 1_500;
    timers.run();
    await flush();
    await flush();
    assert.equal(historyCalls, 1);
    assert.deepEqual(updates, [10, 12]);
    stop();
  } finally {
    Date.now = originalDateNow;
    timers.restore();
  }
});

test('history fallback forwards a finality-only change for an unchanged candle', async () => {
  const timers = installFakeWindow();
  try {
    const updates = [];
    let closed = false;
    const stop = subscribeWithHistoryFallback({
      request: { symbol: 'EURUSD', interval: '1m' },
      idleMs: 7_000,
      pollMs: 5_000,
      getBars: async () => [{
        ...bar(120, 10),
        tickVolume: 25,
        volumeType: 'TICK_COUNT',
        isClosed: closed,
      }],
      subscribeBars: () => () => {},
      onBar: (value) => updates.push(value),
    });

    timers.run();
    await flush();
    await flush();
    assert.equal(updates.length, 1);
    assert.equal(updates[0].isClosed, false);

    closed = true;
    timers.run();
    await flush();
    await flush();
    assert.equal(updates.length, 2);
    assert.equal(updates[1].isClosed, true);
    stop();
  } finally {
    timers.restore();
  }
});
