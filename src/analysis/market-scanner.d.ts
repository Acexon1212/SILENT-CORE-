import type { MultiTimeframeConfluence, ConfluenceDirection, TimeframeConfluence } from './confluence.js';
export type MarketScanInput = {
  symbol: string;
  market: 'FX' | 'METALS' | 'CRYPTO';
  result: MultiTimeframeConfluence | null;
  error: string | null;
};
export type MarketScanRow = MarketScanInput & {
  state: 'ALIGNED' | 'WAIT';
  direction: ConfluenceDirection;
  evidencePercent: number | null;
  timeframes: TimeframeConfluence[];
  provider: string;
};
export function rankMarketScanRows(rows: MarketScanInput[]): MarketScanRow[];
