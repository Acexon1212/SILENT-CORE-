import type { MultiTimeframeConfluence, ConfluenceDirection, TimeframeConfluence } from './confluence.js';
export type MarketScanRow = {
  symbol: string;
  market: 'FX' | 'METALS' | 'CRYPTO';
  result: MultiTimeframeConfluence | null;
  error: string | null;
  state?: 'ALIGNED' | 'WAIT';
  direction?: ConfluenceDirection;
  evidencePercent?: number | null;
  timeframes?: TimeframeConfluence[];
  provider?: string;
};
export function rankMarketScanRows(rows: MarketScanRow[]): Array<MarketScanRow & {
  state: 'ALIGNED' | 'WAIT';
  direction: ConfluenceDirection;
  evidencePercent: number | null;
  timeframes: TimeframeConfluence[];
  provider: string;
}>;
