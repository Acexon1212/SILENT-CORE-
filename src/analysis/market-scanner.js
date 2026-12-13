const DIRECTIONAL = new Set(['bullish', 'bearish']);

export function rankMarketScanRows(rows) {
  return [...rows].map((row) => {
    const result = row.result;
    const aligned = result?.state === 'ALIGNED' && DIRECTIONAL.has(result.direction) && result.readyTimeframes === 4;
    const evidencePercent = result ? Math.max(result.bullishPercent ?? 0, result.bearishPercent ?? 0) : null;
    return {
      ...row, state: aligned ? 'ALIGNED' : 'WAIT',
      direction: aligned ? result.direction : 'neutral',
      evidencePercent: aligned ? evidencePercent : null,
      timeframes: result?.rows ?? ['4h','1h','15m','5m'].map((timeframe) => ({ timeframe, ready:false, direction:'neutral' })),
      provider: row.provider ?? (row.market === 'CRYPTO' ? 'KRAKEN SPOT' : 'BIQUOTE'),
    };
  }).sort((a,b) => {
    if (a.state !== b.state) return a.state === 'ALIGNED' ? -1 : 1;
    if (a.state === 'ALIGNED' && b.state === 'ALIGNED' && a.evidencePercent !== b.evidencePercent) return b.evidencePercent - a.evidencePercent;
    return a.symbol.localeCompare(b.symbol);
  });
}
