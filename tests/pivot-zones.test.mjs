import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPivotMap } from '../src/analysis/pivot-zones.js';

const day = 86400;
function candle(time, high, low, close = (high + low) / 2) {
  return { time, open: close, high, low, close, isClosed: true };
}
function sampleDays() {
  const start = Date.UTC(2026, 0, 5) / 1000;
  return Array.from({ length: 21 }, (_, i) => candle(start + i * day, 110 + i, 90 + i, 100 + i));
}
function sampleIntraday(asOf, timeframe = '15m') {
  const seconds = timeframe === '4h' ? 14400 : timeframe === '1h' ? 3600 : 900;
  return Array.from({ length: 30 }, (_, i) => {
    const close = 120 + i * 0.01;
    return {
      time: asOf - (30 - i) * seconds,
      open: close - 0.02, high: close + 0.08, low: close - 0.09,
      close, isClosed: true,
    };
  });
}

test('daily and weekly pivots use only prior completed UTC periods', () => {
  const bars = sampleDays();
  const asOf = bars[14].time + day / 2;
  const result = buildPivotMap(bars, asOf, { currentPrice: 120 });
  assert.equal(result.ready, true);
  assert.equal(result.daily.sourcePeriod, '2026-01-18');
  assert.equal(result.weekly.sourcePeriod, '2026-01-12');
  assert.equal(result.bias, 'BULLISH_ABOVE_REFERENCE_P');
  assert.equal(result.daily.confirmed, true);
  assert.ok(result.levels.some((row) => row.period === 'DAILY' && row.family === 'CAMARILLA'));
  assert.ok(result.levels.some((row) => row.period === 'WEEKLY' && row.family === 'DEMARK'));
});

test('style-matched intraday pivots are available independently of optional macro history', () => {
  const asOf = Date.UTC(2026, 0, 20, 12) / 1000;
  const result = buildPivotMap([], asOf, {
    intradayBars: sampleIntraday(asOf, '15m'),
    intradayTimeframe: '15m',
    currentPrice: 120.2,
  });
  assert.equal(result.ready, true);
  assert.equal(result.primaryPeriod, 'INTRADAY_15M');
  assert.equal(result.intraday.timeframe, '15m');
  assert.ok(result.levels.some((row) => row.period === 'INTRADAY_15M' && row.family === 'CLASSIC'));
  assert.ok(result.levels.some((row) => row.period === 'INTRADAY_15M' && row.family === 'FIBONACCI'));
  assert.ok(result.levels.some((row) => row.period === 'INTRADAY_15M' && row.family === 'CAMARILLA'));
  assert.ok(result.levels.some((row) => row.period === 'INTRADAY_15M' && row.family === 'WOODIE'));
  assert.ok(result.levels.some((row) => row.period === 'INTRADAY_15M' && row.family === 'DEMARK'));
});


test('all available intraday timeframes are retained while one selected set remains operative', () => {
  const asOf = Date.UTC(2026, 0, 20, 12) / 1000;
  const intradayBarsByTimeframe = {
    '1m': sampleIntraday(asOf, '1m'),
    '5m': sampleIntraday(asOf, '5m'),
    '15m': sampleIntraday(asOf, '15m'),
    '30m': sampleIntraday(asOf, '30m'),
    '1h': sampleIntraday(asOf, '1h'),
    '4h': sampleIntraday(asOf, '4h'),
  };
  const result = buildPivotMap([], asOf, {
    intradayBarsByTimeframe,
    intradayTimeframe: '15m',
    currentPrice: 120.2,
  });
  assert.equal(result.ready, true);
  assert.equal(result.primaryPeriod, 'INTRADAY_15M');
  for (const timeframe of Object.keys(intradayBarsByTimeframe)) {
    assert.ok(result.levels.some((row) =>
      row.period === 'INTRADAY_' + timeframe.toUpperCase() && row.family === 'CLASSIC'
    ));
  }
  assert.ok(result.levels.some((row) => row.period === 'INTRADAY_4H'));
});

test('other periods cannot replace a missing selected operative pivot timeframe', () => {
  const asOf = Date.UTC(2026, 0, 20, 12) / 1000;
  const result = buildPivotMap([], asOf, {
    intradayBarsByTimeframe: { '5m': sampleIntraday(asOf, '5m'), '1h': sampleIntraday(asOf, '1h') },
    intradayTimeframe: '15m',
  });
  assert.equal(result.ready, false);
  assert.match(result.reason, /15m.*cannot replace/);
});

test('intraday pivots only use completed source bars at or before the cutoff', () => {
  const asOf = Date.UTC(2026, 0, 20, 12) / 1000;
  const bars = sampleIntraday(asOf, '15m');
  bars.push({ ...bars.at(-1), time: asOf + 900, close: 999, high: 1000 });
  const result = buildPivotMap([], asOf, {
    intradayBars: bars, intradayTimeframe: '15m',
  });
  assert.equal(result.intraday.sourceClose, bars.at(-2).close);
  assert.notEqual(result.intraday.sourceClose, 999);
});

test('missing closed-candle evidence is rejected rather than silently used', () => {
  const bars = sampleDays().map((bar) => ({ ...bar, isClosed: false }));
  const result = buildPivotMap(bars, Date.UTC(2026, 0, 20) / 1000);
  assert.equal(result.ready, false);
  assert.match(result.reason, /closed/);
});

test('requires a complete prior weekly period when no operative intraday set is supplied', () => {
  const bars = sampleDays().slice(0, 4);
  const result = buildPivotMap(bars, bars.at(-1).time + day);
  assert.equal(result.ready, false);
  assert.match(result.reason, /daily and weekly|weekly pivot period/);
});

test('overlap zones only pair different periods within explicit tolerance', () => {
  const bars = sampleDays();
  const result = buildPivotMap(bars, bars.at(-1).time + day, { overlapTolerancePct: 1 });
  assert.ok(result.zones.length > 0);
  assert.ok(result.zones.every((zone) => zone.levels[0].period !== zone.levels[1].period));
  assert.ok(result.zones.every((zone) => zone.low <= zone.midpoint && zone.midpoint <= zone.high));
});

test('invalid timestamp is rejected', () => {
  assert.throws(() => buildPivotMap(sampleDays(), Number.NaN), /asOf/);
});

test('rejects an incomplete prior weekly source period', () => {
  const bars = sampleDays();
  const priorWeek = bars.filter((bar) =>
    bar.time >= Date.UTC(2026, 0, 12) / 1000 && bar.time < Date.UTC(2026, 0, 19) / 1000
  );
  const incomplete = bars.filter((bar) =>
    !priorWeek.includes(bar) || bar.time < Date.UTC(2026, 0, 15) / 1000
  );
  const result = buildPivotMap(incomplete, Date.UTC(2026, 0, 20) / 1000, { minimumWeeklyCandles: 5 });
  assert.equal(result.ready, false);
  assert.match(result.reason, /3\/5/);
});
