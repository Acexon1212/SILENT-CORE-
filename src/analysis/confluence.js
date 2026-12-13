const DIRECTIONS = ['bullish', 'bearish'];
const isFiniteNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const directionOf = (value) => DIRECTIONS.includes(value) ? value : 'neutral';

function scoreTimeframe(snapshot, timeframe) {
  if (!snapshot?.ready || !isFiniteNumber(snapshot.close) || !snapshot.technical || !snapshot.institutional) {
    return { ready: false, direction: 'neutral', score: 0, maxScore: 7, evidence: [], conflicts: ['Insufficient verified candle history'] };
  }
  const t = snapshot.technical;
  const i = snapshot.institutional;
  const recentWindow = ({ '4h': 48, '1h': 12, '15m': 4, '5m': 1.5 }[timeframe] ?? 12) * 60 * 60;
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
  const weights = options.weights ?? { '4h': 3, '1h': 3, '15m': 2, '5m': 1 };
  const rows = timeframes.map((timeframe) => {
    const result = scoreTimeframe(snapshots?.[timeframe], timeframe);
    return { timeframe, weight: weights[timeframe] ?? 1, ...result };
  });
  const readyRows = rows.filter((row) => row.ready);
  const totalWeight = readyRows.reduce((sum, row) => sum + row.weight, 0);
  const weighted = (direction) => readyRows.reduce((sum, row) => sum + (row.direction === direction ? row.score / row.maxScore * row.weight : 0), 0);
  const bullish = weighted('bullish'); const bearish = weighted('bearish');
  const possible = totalWeight;
  const bullishPercent = possible ? Math.round(bullish / possible * 100) : 0;
  const bearishPercent = possible ? Math.round(bearish / possible * 100) : 0;
  const dominant = bullish > bearish ? 'bullish' : bearish > bullish ? 'bearish' : 'neutral';
  const higher = rows.filter((row) => row.timeframe === '4h' || row.timeframe === '1h');
  const lower = rows.filter((row) => row.timeframe === '15m' || row.timeframe === '5m');
  const higherDirections = higher.filter((row) => row.ready && row.direction !== 'neutral').map((row) => row.direction);
  const lowerDirections = lower.filter((row) => row.ready && row.direction !== 'neutral').map((row) => row.direction);
  const higherAligned = higherDirections.length >= 2 && higherDirections.every((x) => x === dominant);
  const lowerAligned = lowerDirections.length === 2 && lowerDirections.every((x) => x === dominant);
  const conflict = readyRows.some((row) => row.conflicts.length) ||
    (higherDirections.length > 0 && higherDirections.some((x) => x !== dominant)) ||
    (lowerDirections.length > 0 && lowerDirections.some((x) => x !== dominant));
  let state = 'WAIT';
  let reason = 'Not enough aligned timeframe evidence.';
  if (readyRows.length < timeframes.length) reason = 'Waiting for complete, verified history on all four timeframes.';
  else if (dominant === 'neutral') reason = 'Directional evidence is balanced or absent.';
  else if (conflict) reason = 'Conflicting evidence detected; no qualified setup.';
  else if (!higherAligned) reason = 'Higher timeframes are not aligned; lower-timeframe signals are not promoted.';
  else if (!lowerAligned) reason = 'Higher-timeframe bias exists, but 15M/5M confirmation is missing.';
  else if (Math.max(bullishPercent, bearishPercent) >= 65) {
    state = 'ALIGNED';
    reason = '4H/1H bias and 15M/5M confirmation agree. Human review is still required.';
  } else reason = 'Alignment exists, but confluence strength is below the qualification threshold.';
  return {
    state, direction: state === 'ALIGNED' ? dominant : 'neutral', reason,
    bullishPercent, bearishPercent, readyTimeframes: readyRows.length,
    totalTimeframes: timeframes.length, rows,
    disclaimer: 'Evidence score, not a probability of profit. This engine does not identify actual institutional orders or place trades.',
  };
}
