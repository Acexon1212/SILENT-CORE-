const DIRECTIONAL = new Set(['bullish', 'bearish']);

export function rankMarketScanRows(rows) {
  return [...rows].map((row) => {
    const result = row.result;
    const aligned = result?.state === 'ALIGNED' && DIRECTIONAL.has(result.direction) && result.readyTimeframes === 4;
    const bullishPercent = result?.bullishPercent ?? 0;
    const bearishPercent = result?.bearishPercent ?? 0;
    // Preserve the strongest observed direction for research filters and display,
    // while keeping qualification state separate and conservative.
    const observedBias = bullishPercent > bearishPercent ? 'bullish'
      : bearishPercent > bullishPercent ? 'bearish' : 'neutral';
    return {
      ...row,
      state: aligned ? 'ALIGNED' : 'WAIT',
      direction: aligned ? result.direction : observedBias,
      evidencePercent: result ? Math.max(bullishPercent, bearishPercent) : null,
      evidenceLabel: result ? `BULL ${bullishPercent}% · BEAR ${bearishPercent}%` : 'No score',
      reason: result?.reason ?? row.error ?? 'No verified timeframe evidence returned.',
      timeframes: result?.rows ?? ['4h','1h','15m','5m'].map((timeframe) => ({
        timeframe, ready:false, direction:'neutral', evidence:[], conflicts:[],
        reason: row.error ?? 'Provider history unavailable.',
      })),
      provider: row.provider ?? 'BIQUOTE',
    };
  }).sort((a,b) => {
    if (a.state !== b.state) return a.state === 'ALIGNED' ? -1 : 1;
    if (a.state === 'ALIGNED' && b.state === 'ALIGNED' && a.evidencePercent !== b.evidencePercent) return b.evidencePercent - a.evidencePercent;
    return (b.evidencePercent ?? 0) - (a.evidencePercent ?? 0) || a.symbol.localeCompare(b.symbol);
  });
}
