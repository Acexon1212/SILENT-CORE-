const DIRECTIONS = ['bullish', 'bearish'];
const isFiniteNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const directionOf = (value) => DIRECTIONS.includes(value) ? value : 'neutral';

function scoreTimeframe(snapshot, timeframe) {
  if (!snapshot?.ready || !isFiniteNumber(snapshot.close) || !snapshot.technical || !snapshot.institutional) {
    return { ready: false, direction: 'neutral', score: 0, maxScore: 7, evidence: [], conflicts: ['Insufficient verified candle history'] };
  }
  const t = snapshot.technical;
  const i = snapshot.institutional;
  const recentWindow = ({ '1d': 288, '4h': 48, '1h': 12, '30m': 6, '15m': 4, '5m': 1.5, '1m': 0.3 }[timeframe] ?? 12) * 60 * 60;
  let bullish = 0; let bearish = 0;
  const evidence = []; const conflicts = [];
  const add = (name, direction, points, detail) => {
    if (direction === 'bullish') bullish += points;
    else if (direction === 'bearish') bearish += points;
    if (direction !== 'neutral') evidence.push({ name, direction, points, detail });
  };

  const trend = isFiniteNumber(t.ema20) && isFiniteNumber(t.ema50)
    ? (snapshot.close > t.ema20 && t.ema20 > t.ema50 ? 'bullish'
      : snapshot.close < t.ema20 && t.ema20 < t.ema50 ? 'bearish' : 'neutral') : 'neutral';
  add('EMA trend', trend, 2, trend === 'neutral' ? 'No clean EMA20/EMA50 alignment' : 'Price and EMA20 align relative to EMA50');

  const momentum = isFiniteNumber(t.rsi14) && isFiniteNumber(t.macdHistogram)
    ? (t.rsi14 > 50 && t.macdHistogram > 0 ? 'bullish'
      : t.rsi14 < 50 && t.macdHistogram < 0 ? 'bearish' : 'neutral') : 'neutral';
  add('Momentum', momentum, 1, 'RSI 14 and MACD histogram must agree');

  const structure = directionOf(i.structure?.bias);
  add('Market structure', structure, 2, i.structure?.latest ? i.structure.latest.type + ' confirmed' : 'Latest confirmed structure bias');

  const recentSweep = [...(i.liquiditySweeps ?? [])].reverse().find((x) => x.confirmed && snapshot.lastTime - x.time <= recentWindow);
  add('Liquidity sweep', directionOf(recentSweep?.direction), 1, recentSweep ? 'Recent confirmed sweep of a prior pivot' : 'No recent confirmed sweep');

  const recentDisplacement = [...(i.displacement ?? [])].reverse().find((x) => x.confirmed && snapshot.lastTime - x.time <= recentWindow);
  const activeZones = [
    ...(i.fairValueGaps ?? []).filter((x) => !x.mitigated),
    ...(i.inverseFairValueGaps ?? []).filter((x) => !x.mitigated),
    ...(i.orderBlocks ?? []).filter((x) => !x.mitigated),
  ];
  const zoneDirection = activeZones.some((x) => x.direction === 'bullish') && !activeZones.some((x) => x.direction === 'bearish')
    ? 'bullish' : activeZones.some((x) => x.direction === 'bearish') && !activeZones.some((x) => x.direction === 'bullish') ? 'bearish' : 'neutral';
  const displacementDirection = directionOf(recentDisplacement?.direction);
  if (displacementDirection !== 'neutral' && zoneDirection !== 'neutral' && displacementDirection !== zoneDirection) {
    conflicts.push('Recent displacement conflicts with active imbalance zones');
  }
  const imbalanceDirection = displacementDirection !== 'neutral' ? displacementDirection : zoneDirection;
  add('Imbalance / displacement', imbalanceDirection, 1, recentDisplacement ? 'Recent displacement candle' : activeZones.length ? 'Active unmitigated price zones' : 'No active imbalance evidence');

  const direction = bullish > bearish ? 'bullish' : bearish > bullish ? 'bearish' : 'neutral';
  if (bullish > 0 && bearish > 0) conflicts.push('Mixed directional evidence within this timeframe');
  return { ready: true, direction, bullish, bearish, score: Math.max(bullish, bearish), maxScore: 7, evidence, conflicts };
}

export function buildMultiTimeframeConfluence(snapshots, options = {}) {
  const timeframes = options.timeframes ?? ['4h', '1h', '15m', '5m'];
  const contextTimeframes = options.contextTimeframes ?? ['4h', '1h'];
  const confirmationTimeframes = options.confirmationTimeframes ?? ['15m', '5m'];
  const weights = options.weights ?? {};
  const rows = timeframes.map((timeframe) => {
    const result = scoreTimeframe(snapshots?.[timeframe], timeframe);
    return { timeframe, role: contextTimeframes.includes(timeframe) ? 'CONTEXT' : 'SETUP / EXECUTION', weight: weights[timeframe] ?? 1, ...result, providerCandleCount: snapshots?.[timeframe]?.providerCandleCount ?? snapshots?.[timeframe]?.bars ?? 0, providerQuality: snapshots?.[timeframe]?.providerQuality ?? 'UNASSESSED', latestAgeSeconds: snapshots?.[timeframe]?.latestAgeSeconds ?? null, ...(!result.ready ? { reason: snapshots?.[timeframe]?.reason ?? 'History incomplete or failed quality checks.' } : {}) };
  });
  const readyRows = rows.filter((row) => row.ready);
  const totalWeight = rows.reduce((sum, row) => sum + row.weight, 0);
  const weighted = (direction) => readyRows.reduce((sum, row) => sum + (row.direction === direction ? row.score / row.maxScore * row.weight : 0), 0);
  const bullish = weighted('bullish'); const bearish = weighted('bearish');
  const bullishPercent = totalWeight ? Math.round(bullish / totalWeight * 100) : 0;
  const bearishPercent = totalWeight ? Math.round(bearish / totalWeight * 100) : 0;
  const dominant = bullish > bearish ? 'bullish' : bearish > bullish ? 'bearish' : 'neutral';
  const contextRows = rows.filter((row) => contextTimeframes.includes(row.timeframe));
  const confirmationRows = rows.filter((row) => confirmationTimeframes.includes(row.timeframe));
  const allRequiredReady = rows.length === timeframes.length && readyRows.length === timeframes.length &&
    contextRows.length === contextTimeframes.length && confirmationRows.length === confirmationTimeframes.length;
  const contextDirections = contextRows.map((row) => row.direction);
  const confirmationDirections = confirmationRows.map((row) => row.direction);
  const contextAligned = contextDirections.length > 0 && contextDirections.every((direction) => direction === dominant && direction !== 'neutral');
  const confirmationAligned = confirmationDirections.length > 0 && confirmationDirections.every((direction) => direction === dominant && direction !== 'neutral');
  const conflict = readyRows.some((row) => row.conflicts.length) ||
    [...contextDirections, ...confirmationDirections].some((direction) => direction !== 'neutral' && direction !== dominant);
  let state = 'WAIT';
  let reason = 'Not enough aligned timeframe evidence.';
  if (!allRequiredReady) reason = 'Waiting for complete, verified history on every timeframe selected by this preset.';
  else if (dominant === 'neutral') reason = 'Directional evidence is balanced or absent.';
  else if (conflict) reason = 'Conflicting evidence detected; no qualified setup.';
  else if (!contextAligned) reason = 'The selected context timeframe has not established a directional bias.';
  else if (!confirmationAligned) reason = 'Context bias exists, but the selected setup / execution timeframe confirmation is missing.';
  else if (Math.max(bullishPercent, bearishPercent) >= 65) {
    state = 'ALIGNED';
    reason = 'Selected context and setup / execution timeframes agree. Human review is still required.';
  } else reason = 'Alignment exists, but confluence strength is below the qualification threshold.';
  return {
    state, direction: state === 'ALIGNED' ? dominant : 'neutral',
    reason, bullishPercent, bearishPercent, readyTimeframes: readyRows.length,
    totalTimeframes: timeframes.length, rows,
    disclaimer: 'Evidence score, not a probability of profit. This engine does not identify actual institutional orders or place trades.',
  };
}
