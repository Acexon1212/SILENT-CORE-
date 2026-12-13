import test from 'node:test';
import assert from 'node:assert/strict';
import { createBarRecovery } from '../src/feeds/bar-recovery.js';

const bar = (time, close = 10) => ({ time, open: close, high: close + 1, low: close - 1, close });

test('repairs missing live candles from provider history in timestamp order', async () => {
  const emitted = [];
  const requests = [];
  const recovery = createBarRecovery({
    interval: '1m',
    fetchHistory: async (range) => {
      requests.push(range);
      return [bar(120), bar(180)];
    },
    onBar: (value) => emitted.push(value.time),
  });
  recovery.seed(60);
  await recovery.push(bar(240));
  assert.deepEqual(emitted, [120, 180, 240]);
  assert.deepEqual(requests, [{ from: 120, to: 180, countBack: 2 }]);
  assert.equal(recovery.getLastTime(), 240);
});

test('does not invent candles when provider history is incomplete', async () => {
  const emitted = [];
  const recovery = createBarRecovery({
    interval: '1m',
    fetchHistory: async () => [bar(120)],
    onBar: (value) => emitted.push(value.time),
  });
  recovery.seed(60);
  await recovery.push(bar(300));
  assert.deepEqual(emitted, [120, 300]);
});

test('reconnect resync retrieves candles after the last known candle', async () => {
  const emitted = [];
  const requests = [];
  const recovery = createBarRecovery({
    interval: '5m',
    fetchHistory: async (range) => {
      requests.push(range);
      return [bar(600), bar(900)];
    },
    onBar: (value) => emitted.push(value.time),
  });
  recovery.seed(300);
  await recovery.resync(900);
  assert.deepEqual(emitted, [600, 900]);
  assert.deepEqual(requests, [{ from: 600, to: 900, countBack: 2 }]);
});

test('ignores out-of-order candles and updates the current candle without backfill', async () => {
  const emitted = [];
  let fetches = 0;
  const recovery = createBarRecovery({
    interval: '1m',
    fetchHistory: async () => { fetches += 1; return []; },
    onBar: (value) => emitted.push(value.time),
  });
  recovery.seed(120);
  await recovery.push(bar(60));
  await recovery.push(bar(120, 11));
  assert.deepEqual(emitted, [120]);
  assert.equal(fetches, 0);
});

test('reports history failures but still forwards the live candle', async () => {
  const emitted = [];
  const errors = [];
  const recovery = createBarRecovery({
    interval: '1m',
    fetchHistory: async () => { throw new Error('history unavailable'); },
    onBar: (value) => emitted.push(value.time),
    onError: (error) => errors.push(error.message),
  });
  recovery.seed(60);
  await recovery.push(bar(180));
  assert.deepEqual(emitted, [180]);
  assert.deepEqual(errors, ['history unavailable']);
});

test('forwards every update to the currently forming candle', async () => {
  const emitted = [];
  const recovery = createBarRecovery({
    interval: '1m',
    fetchHistory: async () => [],
    onBar: (value) => emitted.push({ time: value.time, close: value.close, high: value.high }),
  });
  recovery.seed(120);
  await recovery.push({ ...bar(120, 10), high: 11 });
  await recovery.push({ ...bar(120, 12), high: 13 });
  assert.deepEqual(emitted, [
    { time: 120, close: 10, high: 11 },
    { time: 120, close: 12, high: 13 },
  ]);
});
