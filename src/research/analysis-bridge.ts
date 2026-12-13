import type { ResearchBacktestResult } from './backtest.js';

export type ResearchContextRecord = {
  symbol: string;
  interval: string;
  completedAt: number;
  result: ResearchBacktestResult;
};

export type ResearchAssessment = {
  matched: boolean;
  sampleState: 'NO_MATCH' | 'ZERO_TRADES' | 'LOW_SAMPLE' | 'OBSERVED';
  label: string;
  explanation: string;
  testTrades: number;
  testReturnPct: number | null;
  buyHoldReturnPct: number | null;
  maxDrawdownPct: number | null;
  completedAt: number | null;
};

/**
 * Bridges a completed historical research run into Live Analysis without
 * promoting backtest output into a live signal or mixing instruments/timeframes.
 */
export function assessResearchContext(
  record: ResearchContextRecord | null | undefined,
  activeSymbol: string,
  activeInterval: string,
): ResearchAssessment {
  if (!record || record.symbol !== activeSymbol || record.interval !== activeInterval) {
    return {
      matched: false, sampleState: 'NO_MATCH', label: 'NO MATCHING RESEARCH',
      explanation: 'Run Research Lab on this exact instrument and timeframe to attach historical research context. No research result is inferred or carried across markets.',
      testTrades: 0, testReturnPct: null, buyHoldReturnPct: null,
      maxDrawdownPct: null, completedAt: null,
    };
  }
  const test = record.result.splits.test;
  const testTrades = test.trades;
  const sampleState = testTrades === 0 ? 'ZERO_TRADES' : testTrades < 10 ? 'LOW_SAMPLE' : 'OBSERVED';
  return {
    matched: true,
    sampleState,
    label: sampleState === 'ZERO_TRADES' ? 'INCONCLUSIVE · ZERO TEST TRADES'
      : sampleState === 'LOW_SAMPLE' ? 'LOW TEST SAMPLE'
      : 'TEST TRADES OBSERVED · NOT VALIDATED',
    explanation: sampleState === 'ZERO_TRADES'
      ? 'The final holdout generated no completed trades. A 0% return can simply mean the simulation stayed in cash.'
      : sampleState === 'LOW_SAMPLE'
        ? 'Fewer than 10 final-holdout trades were recorded. This is descriptive context, not a statistically sufficient sample.'
        : 'Trades occurred in the final holdout, but this alone does not establish robustness or future performance.',
    testTrades,
    testReturnPct: test.netReturnPct,
    buyHoldReturnPct: test.buyHoldReturnPct,
    maxDrawdownPct: test.maxDrawdownPct,
    completedAt: record.completedAt,
  };
}
