import type { Bar, BarSubscriptionOptions, BarsRequest, LiveBarMeta, UnsubscribeFn } from 'openalgo-charts';

export interface HistoryFallbackOptions {
  request: BarsRequest;
  getBars: (request: BarsRequest) => Promise<Bar[]>;
  subscribeBars: (
    request: BarsRequest,
    onBar: (bar: Bar, meta?: LiveBarMeta) => void,
    options?: BarSubscriptionOptions,
  ) => UnsubscribeFn;
  onBar: (bar: Bar, meta?: LiveBarMeta) => void;
  onError?: (error: Error) => void;
  options?: BarSubscriptionOptions;
  idleMs?: number;
  pollMs?: number;
}

export function subscribeWithHistoryFallback(options: HistoryFallbackOptions): UnsubscribeFn;
