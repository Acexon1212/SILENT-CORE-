const finite = (value) => typeof value === 'number' && Number.isFinite(value);

function validClosedBars(bars) {
  if (!Array.isArray(bars)) return [];
  return bars.filter((bar) => bar && bar.isClosed === true &&
    finite(bar.time) && finite(bar.open) && finite(bar.high) &&
    finite(bar.low) && finite(bar.close) &&
    bar.high >= Math.max(bar.open, bar.close) &&
    bar.low <= Math.min(bar.open, bar.close) && bar.high >= bar.low)
    .slice().sort((a, b) => a.time - b.time);
}

function periodKey(time, period) {
  const date = new Date(time * 1000);
  if (period === 'week') {
    date.setUTCHours(0, 0, 0, 0);
    date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  } else {
    date.setUTCHours(0, 0, 0, 0);
  }
  return date.toISOString().slice(0, 10);
}

function aggregatePeriods(bars, period) {
  const buckets = new Map();
  for (const bar of bars) {
    const key = periodKey(bar.time, period);
    const bucket = buckets.get(key) ?? { key, high: -Infinity, low: Infinity, close: null, startTime: bar.time, endTime: bar.time, count: 0 };
    bucket.high = Math.max(bucket.high, bar.high);
    bucket.low = Math.min(bucket.low, bar.low);
    if (bar.time >= bucket.endTime) { bucket.close = bar.close; bucket.endTime = bar.time; }
    bucket.startTime = Math.min(bucket.startTime, bar.time);
    bucket.count += 1;
    buckets.set(key, bucket);
  }
  return [...buckets.values()].sort((a, b) => a.startTime - b.startTime);
}

function classicLevels(source, period, asOf) {
  const prior = source.filter((bucket) => bucket.key < periodKey(asOf, period)).at(-1);
  if (!prior || !finite(prior.high) || !finite(prior.low) || !finite(prior.close) || prior.high < prior.low) return null;
  const p = (prior.high + prior.low + prior.close) / 3;
  const range = prior.high - prior.low;
  return {
    period, sourcePeriod: prior.key, sourceHigh: prior.high, sourceLow: prior.low, sourceClose: prior.close,
    P: p, R1: 2 * p - prior.low, S1: 2 * p - prior.high,
    R2: p + range, S2: p - range, R3: prior.high + 2 * (p - prior.low),
    S3: prior.low - 2 * (prior.high - p), sourceCandleCount: prior.count, confirmed: true,
  };
}

/**
 * Daily pivots use the prior completed UTC day. Weekly pivots aggregate
 * completed daily candles into the prior completed UTC week. This UTC
 * convention is explicit and is not an exchange/FX-session calendar.
 */
export function buildPivotMap(dailyBars, asOf, options = {}) {
  if (!finite(asOf)) throw new TypeError('asOf must be a finite Unix timestamp in seconds.');
  const bars = validClosedBars(dailyBars);
  if (!bars.length) return { ready: false, reason: 'No valid provider-confirmed closed daily candles.', daily: null, weekly: null, zones: [] };
  const daily = classicLevels(aggregatePeriods(bars, 'day'), 'day', asOf);
  const weekly = classicLevels(aggregatePeriods(bars, 'week'), 'week', asOf);
  const minimumWeeklyCandles = Number.isInteger(options.minimumWeeklyCandles) ? options.minimumWeeklyCandles : 5;
  if (!daily || !weekly) return { ready: false, reason: 'Prior completed daily and weekly source periods are both required.', daily, weekly, zones: [] };
  if (weekly.sourceCandleCount < minimumWeeklyCandles) return { ready: false, reason: `Prior weekly pivot period has only ${weekly.sourceCandleCount}/${minimumWeeklyCandles} daily candles; its high, low and close may be incomplete.`, daily, weekly, zones: [] };
  const currentPrice = options.currentPrice;
  const levels = [
    ...Object.entries(daily).filter(([key, value]) => ['P','R1','R2','R3','S1','S2','S3'].includes(key) && finite(value)).map(([name, price]) => ({ period: 'DAILY', name, price })),
    ...Object.entries(weekly).filter(([key, value]) => ['P','R1','R2','R3','S1','S2','S3'].includes(key) && finite(value)).map(([name, price]) => ({ period: 'WEEKLY', name, price })),
  ];
  const tolerance = options.overlapTolerancePct ?? 0.0005;
  const zones = [];
  for (let i = 0; i < levels.length; i++) for (let j = i + 1; j < levels.length; j++) {
    if (levels[i].period === levels[j].period) continue;
    const distancePct = Math.abs(levels[i].price - levels[j].price) / Math.max(Math.abs((levels[i].price + levels[j].price) / 2), 1e-12);
    if (distancePct <= tolerance) zones.push({
      low: Math.min(levels[i].price, levels[j].price), high: Math.max(levels[i].price, levels[j].price),
      midpoint: (levels[i].price + levels[j].price) / 2, distancePct,
      levels: [levels[i], levels[j]], type: 'DAILY_WEEKLY_OVERLAP',
    });
  }
  const bias = finite(currentPrice) ? currentPrice > daily.P ? 'BULLISH_ABOVE_DAILY_P' : currentPrice < daily.P ? 'BEARISH_BELOW_DAILY_P' : 'AT_DAILY_PIVOT' : 'UNASSESSED';
  return { ready: true, asOf, convention: 'UTC calendar periods; verify provider/session alignment before trading.',
    currentPrice: finite(currentPrice) ? currentPrice : null, bias, daily, weekly, levels, zones };
}
