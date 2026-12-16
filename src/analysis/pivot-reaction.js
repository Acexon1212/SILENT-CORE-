const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function atr(bars, period = 14) {
  if (bars.length < period + 1) return null;
  const ranges = [];
  for (let i = bars.length - period; i < bars.length; i++) {
    const bar = bars[i], previous = bars[i - 1];
    ranges.push(Math.max(
      bar.high - bar.low, Math.abs(bar.high - previous.close),
      Math.abs(bar.low - previous.close),
    ));
  }
  const value = ranges.reduce((a, b) => a + b, 0) / ranges.length;
  return finite(value) && value > 0 ? value : null;
}

function validBars(bars) {
  if (!Array.isArray(bars)) return [];
  return bars.filter((bar) => bar && bar.isClosed === true &&
    [bar.time, bar.open, bar.high, bar.low, bar.close].every(finite) &&
    bar.high >= Math.max(bar.open, bar.close) &&
    bar.low <= Math.min(bar.open, bar.close) && bar.high >= bar.low)
    .slice().sort((a, b) => a.time - b.time);
}

function makeZones(levels, width) {
  const sorted = levels.filter((row) => row && finite(row.price))
    .slice().sort((a, b) => a.price - b.price);
  const zones = [];
  for (const level of sorted) {
    const last = zones.at(-1);
    if (last && Math.abs(level.price - last.midpoint) <= width) {
      last.levels.push(level);
      last.low = Math.min(last.low, level.price - width);
      last.high = Math.max(last.high, level.price + width);
      last.midpoint = last.levels.reduce((sum, row) => sum + row.price, 0) / last.levels.length;
    } else {
      zones.push({
        low: level.price - width, high: level.price + width,
        midpoint: level.price, levels: [level],
      });
    }
  }
  return zones;
}

function momentumAllows(direction, technical) {
  if (!technical || !finite(technical.rsi14) || !finite(technical.macdHistogram)) {
    return {
      allowed: true, available: false,
      reason: 'Momentum unavailable; not used as a gate.',
    };
  }
  const allowed = direction === 'bullish'
    ? technical.rsi14 >= 50 && technical.macdHistogram > 0
    : technical.rsi14 <= 50 && technical.macdHistogram < 0;
  return {
    allowed, available: true,
    reason: allowed ? 'RSI and MACD histogram agree with setup.' : 'RSI / MACD momentum conflicts with setup.',
  };
}

function volumeConfirmation(bars, reliable) {
  if (!reliable) return {
    available: false, confirmed: false, ratio: null,
    reason: 'Provider volume semantics are not independently verified; volume is excluded.',
  };
  if (bars.length < 21 || !finite(bars.at(-1).volume)) return {
    available: false, confirmed: false, ratio: null,
    reason: 'Reliable volume history is insufficient.',
  };
  const prior = bars.slice(-21, -1).map((bar) => bar.volume).filter(finite);
  if (prior.length < 15) return {
    available: false, confirmed: false, ratio: null,
    reason: 'Reliable volume baseline is insufficient.',
  };
  const average = prior.reduce((a, b) => a + b, 0) / prior.length;
  const ratio = average > 0 ? bars.at(-1).volume / average : null;
  const confirmed = finite(ratio) && ratio >= 1.25;
  return {
    available: true, confirmed, ratio,
    reason: confirmed ? 'Volume is at least 1.25x its 20-bar average.' : 'No qualifying volume expansion.',
  };
}

function scorePivotReaction(
  bars, zone, direction, volatility, levels = [], primaryPeriod = null,
) {
  const latest = bars.at(-1);
  const range = Math.max(latest.high - latest.low, 1e-12);
  const body = Math.abs(latest.close - latest.open);
  const bullish = direction === 'bullish';
  const rejectionWick = bullish
    ? Math.min(latest.open, latest.close) - latest.low
    : latest.high - Math.max(latest.open, latest.close);
  const closeLocation = bullish
    ? (latest.close - latest.low) / range
    : (latest.high - latest.close) / range;
  const prior = bars.slice(Math.max(0, bars.length - 21), -1);
  const priorExtreme = prior.length
    ? (bullish ? Math.min(...prior.map((bar) => bar.low)) : Math.max(...prior.map((bar) => bar.high)))
    : null;
  const excursionSize = priorExtreme === null ? 0
    : bullish ? Math.max(0, priorExtreme - latest.low)
      : Math.max(0, latest.high - priorExtreme);
  const excursion = clamp(excursionSize / Math.max(volatility * 0.75, 1e-12), 0, 1) * 100;
  const rejection = clamp(
    0.6 * rejectionWick / range + 0.4 * clamp(closeLocation, 0, 1), 0, 1,
  ) * 100;
  const directionalBody = bullish ? latest.close > latest.open : latest.close < latest.open;
  const reclaimed = bullish ? latest.close > zone.midpoint : latest.close < zone.midpoint;
  const failure = directionalBody && reclaimed ? 100 : directionalBody ? 50 : 0;
  const commitment = clamp(body / Math.max(volatility * 0.6, 1e-12), 0, 1) * 100;
  const efficiency = clamp(body / range, 0, 1) * 100;
  const components = {
    excursion: Math.round(excursion * 10) / 10,
    rejection: Math.round(rejection * 10) / 10,
    failed_extension_reclaim: failure,
    confirmation_commitment: Math.round(commitment * 10) / 10,
    candle_efficiency: Math.round(efficiency * 10) / 10,
  };
  const reactionScore = (
    excursion * 0.15 + rejection * 0.25 + failure * 0.20 +
    commitment * 0.25 + efficiency * 0.15
  );

  // Independent timeframe/family confluence is a separate, capped layer.
  // It can strengthen or leave unchanged the local reaction score, but it
  // cannot trigger a setup without the selected operative-period reaction.
  const metadataAvailable = Boolean(primaryPeriod) && levels.some((row) => row.period);
  const contextRadius = Math.max(volatility * 3, Math.abs(latest.close) * 0.001);
  const localFamilies = new Set(
    zone.levels.map((row) => row.family).filter((family) => typeof family === 'string'),
  );
  const otherIntradayPeriods = new Set();
  const macroPeriods = new Set();
  if (metadataAvailable) {
    for (const row of levels) {
      if (!finite(row.price) || Math.abs(row.price - latest.close) > contextRadius) continue;
      const supportsDirection = bullish ? row.price < latest.close : row.price > latest.close;
      if (!supportsDirection) continue;
      const period = String(row.period ?? '');
      if (period === primaryPeriod) continue;
      if (period.startsWith('INTRADAY_')) otherIntradayPeriods.add(period);
      else if (period === 'DAILY' || period === 'WEEKLY') macroPeriods.add(period);
    }
  }
  const familyAlignment = Math.min(1, localFamilies.size / 3) * 8;
  const intradayAlignment = Math.min(1, otherIntradayPeriods.size / 2) * 8;
  const macroAlignment = Math.min(1, macroPeriods.size / 2) * 4;
  const reactionWeight = metadataAvailable ? 0.8 : 1.0;
  const scoreBreakdown = {
    closed_candle_reaction: Math.round(reactionScore * reactionWeight * 10) / 10,
    operative_family_alignment: metadataAvailable ? Math.round(familyAlignment * 10) / 10 : 0,
    other_intraday_alignment: metadataAvailable ? Math.round(intradayAlignment * 10) / 10 : 0,
    daily_weekly_alignment: metadataAvailable ? Math.round(macroAlignment * 10) / 10 : 0,
  };
  const score = Math.round(
    Object.values(scoreBreakdown).reduce((sum, value) => sum + value, 0) * 10,
  ) / 10;
  return {
    score,
    state: score >= 80 ? 'STRONG' : score >= 65 ? 'QUALIFIED' : score >= 55 ? 'WATCH' : 'WEAK',
    components,
    confluence: {
      operative_families: [...localFamilies].sort(),
      other_intraday_periods: [...otherIntradayPeriods].sort(),
      macro_periods: [...macroPeriods].sort(),
      score_breakdown: scoreBreakdown,
    },
    methodology: (
      'Heuristic score: 80% closed-candle reaction (excursion, rejection, reclaim, ' +
      'commitment, efficiency) plus up to 20 points for distinct operative pivot families, ' +
      'other intraday periods and daily/weekly context when period metadata is available. ' +
      'Other periods cannot trigger an entry. Without period metadata, only the local ' +
      'reaction score is reported. Not a probability or backtested win rate.'
    ),
  };
}

function uniquePrices(values, tolerance) {
  const sorted = [...values].filter(finite).sort((a, b) => a - b);
  const unique = [];
  for (const value of sorted) {
    if (!unique.length || Math.abs(value - unique.at(-1)) > tolerance) unique.push(value);
  }
  return unique;
}

/**
 * Deterministic pivot reaction engine. Only provider-confirmed closed candles
 * are accepted. Operative style pivots trigger a setup; daily/weekly pivots
 * may add context and serve as distinct forward targets.
 */
export function analyzePivotReaction(input) {
  const bars = validBars(input?.bars ?? []);
  const levels = (input?.levels ?? []).filter((row) => row && finite(row.price));
  const primaryPeriod = input?.primaryPeriod;
  const primaryLevels = primaryPeriod
    ? levels.filter((row) => row.period === primaryPeriod)
    : levels;
  const asOf = input?.asOf;
  const base = {
    state: 'WAIT', stage: 'UNASSESSED', direction: 'neutral',
    setup: null, plan: null, pivotScore: null,
  };
  if (!finite(asOf)) return { ...base, reason: 'A finite as-of timestamp is required.' };
  if (bars.length < 30) return {
    ...base, reason: `Only ${bars.length}/30 closed execution candles are available.`,
  };
  if (!bars.every((bar) => bar.time <= asOf)) return {
    ...base, reason: 'Execution history contains a candle after the analysis cutoff.',
  };
  const latest = bars.at(-1);
  const maxAge = (input.intervalSeconds ?? 300) * 3;
  if (asOf - latest.time > maxAge || latest.time - asOf > 60) return {
    ...base, stage: 'STALE', reason: 'Latest execution candle is stale or future-dated.',
  };
  if (!['bullish', 'bearish'].includes(input.contextDirection)) return {
    ...base, stage: 'BIAS', reason: 'Higher-timeframe context has no directional bias.',
  };
  if (primaryLevels.length < 3) return {
    ...base, stage: 'LEVELS',
    reason: primaryPeriod
      ? 'At least three verified levels from the selected operative ' + primaryPeriod + ' pivot set are required; macro pivots cannot replace them.'
      : 'At least three confirmed pivot levels are required.',
  };
  const volatility = atr(bars);
  if (!volatility) return {
    ...base, stage: 'VOLATILITY',
    reason: 'ATR could not be established from closed execution candles.',
  };
  const zoneWidth = Math.max(volatility * 0.12, Math.abs(latest.close) * 0.00005);
  const zones = makeZones(primaryLevels, zoneWidth);
  const direction = input.contextDirection;
  const supportZones = zones.filter((zone) => zone.midpoint < latest.close);
  const resistanceZones = zones.filter((zone) => zone.midpoint > latest.close);
  const candidates = direction === 'bullish' ? supportZones : resistanceZones;
  const recent = bars.slice(-10);
  const touched = candidates.filter((zone) =>
    recent.some((bar) => bar.low <= zone.high && bar.high >= zone.low)
  );
  if (!touched.length) return {
    ...base, direction, stage: 'WAITING_FOR_ARRIVAL',
    reason: 'Price has not entered a relevant operative pivot zone in the last 10 closed candles.',
  };
  const zone = touched.sort((a, b) =>
    Math.abs(a.midpoint - latest.close) - Math.abs(b.midpoint - latest.close)
  )[0];
  let setup = null;
  const body = Math.abs(latest.close - latest.open);
  const lowerWick = Math.min(latest.open, latest.close) - latest.low;
  const upperWick = latest.high - Math.max(latest.open, latest.close);
  // A pivot bounce must be confirmed by the latest closed candle interacting
  // with the operative zone. A touch several candles ago is context, not a new
  // bounce trigger; breakout/retest is evaluated separately below.
  const latestTouchesZone = latest.low <= zone.high && latest.high >= zone.low;
  if (latestTouchesZone && direction === 'bullish' && latest.close > latest.open &&
      latest.close > zone.midpoint && lowerWick >= Math.max(body * 1.1, volatility * 0.08)) {
    setup = { type: 'PIVOT_BOUNCE', triggerTime: latest.time, zone };
  } else if (latestTouchesZone && direction === 'bearish' && latest.close < latest.open &&
      latest.close < zone.midpoint && upperWick >= Math.max(body * 1.1, volatility * 0.08)) {
    setup = { type: 'PIVOT_BOUNCE', triggerTime: latest.time, zone };
  }
  if (!setup && bars.length >= 4) {
    for (let i = bars.length - 2; i >= Math.max(1, bars.length - 9); i--) {
      const breakout = bars[i], previous = bars[i - 1];
      const edge = direction === 'bullish' ? zone.high : zone.low;
      const broke = direction === 'bullish'
        ? previous.close <= edge && breakout.close > edge + volatility * 0.15 &&
          breakout.close > breakout.open
        : previous.close >= edge && breakout.close < edge - volatility * 0.15 &&
          breakout.close < breakout.open;
      if (!broke) continue;
      const retest = latest;
      const holds = direction === 'bullish'
        ? retest.low <= edge + volatility * 0.18 && retest.close > edge && retest.close > retest.open
        : retest.high >= edge - volatility * 0.18 && retest.close < edge && retest.close < retest.open;
      if (holds) {
        setup = {
          type: 'BREAKOUT_RETEST', triggerTime: retest.time, zone,
          breakoutTime: breakout.time,
        };
        break;
      }
    }
  }
  if (!setup) return {
    ...base, direction, stage: 'ZONE_ARRIVED',
    reason: 'Price reached an operative pivot zone, but no closed-candle bounce or breakout-retest trigger is confirmed.',
  };

  const pivotScore = scorePivotReaction(
    bars, zone, direction, volatility, levels, primaryPeriod,
  );
  const minimumPivotScore = finite(input.minimumPivotScore)
    ? clamp(input.minimumPivotScore, 0, 100) : 55;
  if (pivotScore.score < minimumPivotScore) return {
    ...base, direction, stage: 'PIVOT_SCORE', setup,
    pivotScore: { ...pivotScore, minimumRequired: minimumPivotScore },
    reason: 'The pivot reaction score is below the required ' + minimumPivotScore +
      '/100 threshold. Keep monitoring; no trade plan is issued.',
  };
  const momentum = momentumAllows(direction, input.technical);
  if (!momentum.allowed) return {
    ...base, direction, stage: 'MOMENTUM_CONFLICT', setup, pivotScore,
    reason: momentum.reason, momentum,
  };
  const volume = volumeConfirmation(bars, input.volumeReliable === true);
  const entry = latest.close;
  const targetPrices = uniquePrices(
    levels.map((row) => row.price)
      .filter((price) => direction === 'bullish' ? price > entry : price < entry),
    Math.max(volatility * 0.1, Math.abs(entry) * 1e-8),
  );
  const orderedTargets = direction === 'bullish' ? targetPrices : targetPrices.reverse();
  const recentBars = bars.slice(-4);
  const structuralStop = direction === 'bullish'
    ? Math.min(...recentBars.map((bar) => bar.low)) - volatility * 0.12
    : Math.max(...recentBars.map((bar) => bar.high)) + volatility * 0.12;
  const stop = direction === 'bullish'
    ? Math.min(structuralStop, zone.low - volatility * 0.1)
    : Math.max(structuralStop, zone.high + volatility * 0.1);
  const risk = Math.abs(entry - stop);
  if (!finite(risk) || risk <= 0) return {
    ...base, direction, stage: 'RISK', setup, pivotScore, momentum, volume,
    reason: 'Invalid stop geometry; no trade plan can be formed.',
  };
  const targets = orderedTargets.filter((price) =>
    Math.abs(price - entry) / risk >= 1.0
  ).slice(0, 2);
  if (targets.length < 2) return {
    ...base, direction, stage: 'TARGETS', setup, pivotScore, momentum, volume,
    reason: 'Two distinct forward operative or macro pivot targets are not available; trade plan withheld.',
  };
  const reward = Math.abs(targets[0] - entry);
  if (reward / risk < 1.0) return {
    ...base, direction, stage: 'RISK_REWARD', setup, pivotScore, momentum, volume,
    reason: 'First pivot target is less than 1:1 reward-to-risk; plan withheld.',
  };
  const families = [...new Set(zone.levels.map((row) => row.family).filter(Boolean))];
  return {
    state: 'SIGNAL', stage: 'QUALIFIED', direction,
    reason: `${setup.type === 'PIVOT_BOUNCE' ? 'Confirmed pivot bounce' : 'Confirmed breakout and retest'} with ${direction} higher-timeframe bias and an operative-period pivot score of ${pivotScore.score}/100.`,
    setup: {
      type: setup.type, triggerTime: setup.triggerTime,
      zoneLow: zone.low, zoneHigh: zone.high,
      levels: zone.levels, pivotFamilies: families,
      pivotPeriod: primaryPeriod ?? zone.levels[0]?.period ?? null,
    },
    plan: {
      entry, tp1: targets[0], tp2: targets[1], sl: stop,
      riskReward1: reward / risk, asOf,
      source: 'Closed provider candles + style-matched operative pivots + daily/weekly context',
    },
    momentum, volume, pivotScore: { ...pivotScore, minimumRequired: minimumPivotScore },
  };
}
