import type { Bar, LiveBarMeta } from 'openalgo-charts';

export interface BarRecoveryRange {
  from: number;
  to: number;
  countBack: number;
}
export interface BarRecoveryOptions {
  symbol?: string;
  interval: string;
  fetchHistory: (range: BarRecoveryRange) => Promise<Bar[]>;
  onBar: (bar: Bar, meta?: LiveBarMeta, recovered?: boolean) => void;
  onError?: (error: Error) => void;
  maxBackfillBars?: number;
}
export interface BarRecoveryController {
  seed(time: number): void;
  push(bar: Bar, meta?: LiveBarMeta): Promise<void>;
  resync(toTime?: number): Promise<void>;
  close(): void;
  getLastTime(): number | null;
}
export function createBarRecovery(options: BarRecoveryOptions): BarRecoveryController;
