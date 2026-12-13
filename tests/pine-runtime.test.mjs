import test from 'node:test';
import assert from 'node:assert/strict';
import { PineTS } from 'pinets';

test('PineTS executes a native Pine v5 indicator over supplied OHLCV bars', async () => {
  const bars = Array.from({ length: 80 }, (_, index) => {
    const close = 100 + index * 0.25 + Math.sin(index / 5);
    return {
      openTime: 1_700_000_000_000 + index * 300_000,
      open: close - 0.2,
      high: close + 0.8,
      low: close - 0.9,
      close,
      volume: 100 + index,
    };
  });
  const engine = new PineTS(bars);
  const context = await engine.run(`//@version=5
indicator("SILENT CORE EMA test")
plot(ta.ema(close, 20), "EMA 20")
`);
  const output = context.plots?.['EMA 20']?.data;
  assert.ok(Array.isArray(output));
  assert.ok(output.length > 20);
  const last = output.at(-1);
  assert.equal(typeof last?.value, 'number');
  assert.ok(Number.isFinite(last.value));
});
