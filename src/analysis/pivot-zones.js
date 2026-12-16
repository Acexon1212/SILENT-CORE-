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
  date.setUTCHours(0, 0, 0, 0);
  if (period === 'week') date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

function aggregatePeriods(bars, period) {
  const buckets = new Map();
  for (const bar of bars) {
    const key = periodKey(bar.time, period);
    const bucket = buckets.get(key) ?? {
      key, open: bar.open, high: -Infinity, low: Infinity, close: null,
      startTime: bar.time, endTime: bar.time, count: 0,
    };
    if (bar.time < bucket.startTime) bucket.open = bar.open;
    bucket.high = Math.max(bucket.high, bar.high);
    bucket.low = Math.min(bucket.low, bar.low);
    if (bar.time >= bucket.endTime) { bucket.close = bar.close; bucket.endTime = bar.time; }
    bucket.startTime = Math.min(bucket.startTime, bar.time);
    bucket.count += 1;
    buckets.set(key, bucket);
  }
  return [...buckets.values()].sort((a, b) => a.startTime - b.startTime);
}

function previousBucket(buckets, period, asOf) {
  return buckets.filter((bucket) => bucket.key < periodKey(asOf, period)).at(-1) ?? null;
}

function classicLevels(source, period, asOf) {
  const prior = previousBucket(source, period, asOf);
  if (!prior || !finite(prior.high) || !finite(prior.low) ||
      !finite(prior.close) || prior.high < prior.low) return null;
  const p = (prior.high + prior.low + prior.close) / 3;
  const range = prior.high - prior.low;
  return {
    period, sourcePeriod: prior.key, sourceHigh: prior.high, sourceLow: prior.low,
    sourceClose: prior.close, P: p, R1: 2 * p - prior.low, S1: 2 * p - prior.high,
    R2: p + range, S2: p - range, R3: prior.high + 2 * (p - prior.low),
    S3: prior.low - 2 * (prior.high - p), sourceCandleCount: prior.count, confirmed: true,
  };
}

function familyLevels(source, period, sourceTimeframe) {
  if (!source || ![source.open, source.high, source.low, source.close].every(finite) ||
      source.high < Math.max(source.open, source.close, source.low) ||
      source.low > Math.min(source.open, source.close, source.high)) return [];
  const { open, high, low, close } = source;
  const range = high - low;
  if (range <= 0) return [];
  const classic = (high + low + close) / 3;
  const woodie = (high + low + 2 * close) / 4;
  const demarkX = close < open ? high + 2 * low + close
    : close > open ? 2 * high + low + close : high + low + 2 * close;
  const methods = {
    CLASSIC: {
      P: classic, R1: 2 * classic - low, S1: 2 * classic - high,
      R2: classic + range, S2: classic - range,
      R3: high + 2 * (classic - low), S3: low - 2 * (high - classic),
    },
    FIBONACCI: {
      P: classic, R1: classic + 0.382 * range, S1: classic - 0.382 * range,
      R2: classic + 0.618 * range, S2: classic - 0.618 * range,
      R3: classic + range, S3: classic - range,
    },
    CAMARILLA: {
      P: classic,
      R1: close + range * (1.0833 / 12), S1: close - range * (1.0833 / 12),
      R2: close + range * (1.1666 / 12), S2: close - range * (1.1666 / 12),
      R3: close + range * (1.25 / 12), S3: close - range * (1.25 / 12),
      R4: close + range * (1.5 / 12), S4: close - range * (1.5 / 12),
    },
    WOODIE: {
      P: woodie, R1: 2 * woodie - low, S1: 2 * woodie - high,
      R2: woodie + range, S2: woodie - range,
      R3: high + 2 * (woodie - low), S3: low - 2 * (high - woodie),
    },
    DEMARK: { P: demarkX / 4, R1: demarkX / 2 - low, S1: demarkX / 2 - high },
  };
  const rows = [];
  for (const [family, levels] of Object.entries(methods)) {
    for (const [name, price] of Object.entries(levels)) {
      if (!finite(price) || price <= 0) continue;
      rows.push({
        period, family, name, price, sourceTimeframe,
        sourcePeriod: source?.sourcePeriod ?? null,
        sourceTime: source?.time ?? null,
      });
    }
  }
  return rows;
}

/**
 * Daily and weekly pivot periods use completed UTC calendar periods. Intraday
 * levels use the latest provider-confirmed closed bar of the selected setup
 * pivot timeframe. UTC daily/weekly boundaries are explicit, not FX session
 * rollovers or exchange calendars.
 */
export function buildPivotMap(dailyBars, asOf, options = {}) {
  if (!finite(asOf)) throw new TypeError('asOf must be a finite Unix timestamp in seconds.');
  const bars = validClosedBars(dailyBars).filter((bar) => bar.time <= asOf);
  const dailyBuckets = aggregatePeriods(bars, 'day');
  const weeklyBuckets = aggregatePeriods(bars, 'week');
  const daily = classicLevels(dailyBuckets, 'day', asOf);
  const weekly = classicLevels(weeklyBuckets, 'week', asOf);
  const minimumWeeklyCandles = Number.isInteger(options.minimumWeeklyCandles)
    ? options.minimumWeeklyCandles : 5;
  const weeklyComplete = Boolean(weekly && weekly.sourceCandleCount >= minimumWeeklyCandles);
  const dailyLevels = daily ? familyLevels(previousBucket(dailyBuckets, 'day', asOf), 'DAILY', '1d') : [];
  const weeklyLevels = weeklyComplete
    ? familyLevels(previousBucket(weeklyBuckets, 'week', asOf), 'WEEKLY', '1w') : [];

  const intradayBarsByTimeframe = options.intradayBarsByTimeframe &&
    typeof options.intradayBarsByTimeframe === 'object'
    ? { ...options.intradayBarsByTimeframe } : {};
  if (options.intradayTimeframe && Array.isArray(options.intradayBars)) {
    intradayBarsByTimeframe[options.intradayTimeframe] = options.intradayBars;
  }
  const timeframeOrder = ['1m', '5m', '15m', '30m', '1h', '4h'];
  const intradaySources = {};
  const intradaySets = [];
  for (const timeframe of timeframeOrder) {
    const source = validClosedBars(intradayBarsByTimeframe[timeframe])
      .filter((bar) => bar.time <= asOf).at(-1) ?? null;
    if (!source) continue;
    const period = 'INTRADAY_' + timeframe.toUpperCase();
    intradaySources[timeframe] = {
      timeframe,
      sourceTime: source.time,
      sourceOpen: source.open,
      sourceHigh: source.high,
      sourceLow: source.low,
      sourceClose: source.close,
    };
    intradaySets.push(...familyLevels(source, period, timeframe));
  }
  const primaryTimeframe = typeof options.intradayTimeframe === 'string'
    ? options.intradayTimeframe.toLowerCase() : null;
  const primaryPeriod = primaryTimeframe ? 'INTRADAY_' + primaryTimeframe.toUpperCase() : null;
  const primaryLevels = primaryPeriod
    ? intradaySets.filter((level) => level.period === primaryPeriod) : intradaySets;
  const levels = [...intradaySets, ...dailyLevels, ...weeklyLevels];

  const legacyMacroReady = Boolean(daily && weeklyComplete);
  const ready = primaryTimeframe
    ? primaryLevels.length > 0
    : Boolean(intradaySets.length || legacyMacroReady);
  if (!ready) {
    let reason = 'No verified style-matched intraday pivot or complete daily/weekly pivot set is available.';
    if (primaryTimeframe) {
      reason = 'No provider-confirmed closed ' + primaryTimeframe +
        ' pivot source candle is available; other periods cannot replace the selected operative pivot set.';
    } else if (!bars.length && !intradaySets.length) {
      reason = 'No valid provider-confirmed closed pivot source candles are available.';
    } else if (daily && weekly && !weeklyComplete) {
      reason = 'Prior weekly pivot period has only ' + weekly.sourceCandleCount + '/' +
        minimumWeeklyCandles + ' daily candles; its high, low and close may be incomplete.';
    } else if (!daily || !weeklyComplete) {
      reason = 'Prior completed daily and weekly source periods are both required when no local intraday pivot set is supplied.';
    }
    return {
      ready: false, reason, asOf, daily, weekly,
      intraday: primaryTimeframe ? intradaySources[primaryTimeframe] ?? null : null,
      intradaySources, primaryPeriod, levels: [], zones: [],
    };
  }

  const currentPrice = options.currentPrice;
  const tolerance = options.overlapTolerancePct ?? 0.0005;
  const zones = [];
  for (let i = 0; i < levels.length; i++) for (let j = i + 1; j < levels.length; j++) {
    if (levels[i].period === levels[j].period) continue;
    const distancePct = Math.abs(levels[i].price - levels[j].price) /
      Math.max(Math.abs((levels[i].price + levels[j].price) / 2), 1e-12);
    if (distancePct <= tolerance) zones.push({
      low: Math.min(levels[i].price, levels[j].price),
      high: Math.max(levels[i].price, levels[j].price),
      midpoint: (levels[i].price + levels[j].price) / 2, distancePct,
      levels: [levels[i], levels[j]], type: 'MULTI_PERIOD_OVERLAP',
    });
  }
  const referencePivot = daily?.P ?? primaryLevels.find((level) => level.name === 'P')?.price;
  const bias = finite(currentPrice) && finite(referencePivot)
    ? currentPrice > referencePivot ? 'BULLISH_ABOVE_REFERENCE_P'
      : currentPrice < referencePivot ? 'BEARISH_BELOW_REFERENCE_P' : 'AT_REFERENCE_PIVOT'
    : 'UNASSESSED';
  const reasons = [];
  if (!daily) reasons.push('Daily context pivot unavailable.');
  if (!weeklyComplete) reasons.push('Weekly context pivot unavailable or incomplete.');
  const missingIntraday = timeframeOrder.filter((timeframe) => !intradaySources[timeframe]);
  if (missingIntraday.length) reasons.push('Unavailable optional pivot periods: ' + missingIntraday.join(', ') + '.');
  return {
    ready: true,
    reason: reasons.join(' '),
    asOf,
    convention: 'Operative pivots use the previous completed selected-timeframe candle. Other intraday pivots use their own latest closed candles; daily/weekly use completed UTC calendar periods. Verify provider/session alignment.',
    currentPrice: finite(currentPrice) ? currentPrice : null,
    bias,
    primaryPeriod,
    daily,
    weekly: weeklyComplete ? weekly : null,
    intraday: primaryTimeframe ? intradaySources[primaryTimeframe] ?? null : null,
    intradaySources,
    levels,
    zones,
  };
}
