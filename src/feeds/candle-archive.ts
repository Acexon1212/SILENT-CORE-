import type { Bar } from 'openalgo-charts';

const INTERVAL_SECONDS: Record<string, number> = {
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '30m': 1800,
  '1h': 3600,
  '4h': 14400,
  '1d': 86400,
};

type ArchiveBar = Bar & {
  volume?: number;
  tickVolume?: number;
  volumeType?: 'PROVIDER_REPORTED' | 'TICK_COUNT' | 'UNAVAILABLE';
  isClosed?: boolean;
};

export type ClosedCandleEvent = {
  idempotencyKey: string;
  provider: string;
  feed: string;
  symbol: string;
  timeframe: string;
  openedAt: string;
  closedAt: string;
  observedAt: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
  tickVolume: number | null;
  volumeSource: 'PROVIDER_REPORTED' | 'TICK_COUNT' | 'UNAVAILABLE';
  closeEvidence: 'PROVIDER_ISOPEN_FALSE';
};

/**
 * Convert one provider bar into an archive event only when the provider
 * explicitly marks it closed. No finality is inferred from wall-clock time.
 */
export function toClosedCandleEvent(
  bar: ArchiveBar,
  symbol: string,
  timeframe: string,
  provider: string,
  observedAt = new Date(),
): ClosedCandleEvent | null {
  const normalizedSymbol = symbol.trim().toUpperCase();
  const normalizedTimeframe = timeframe.trim().toLowerCase();
  const normalizedProvider = provider.trim();
  const duration = INTERVAL_SECONDS[normalizedTimeframe];

  if (bar.isClosed !== true || !normalizedSymbol || normalizedProvider.toLowerCase() !== 'biquote' || !duration) return null;
  if (!Number.isFinite(bar.time) || bar.time <= 0) return null;
  if (![bar.open, bar.high, bar.low, bar.close].every((value) =>
    Number.isFinite(value) && value > 0)) return null;
  if (bar.high < Math.max(bar.open, bar.close) || bar.low > Math.min(bar.open, bar.close) ||
      bar.high < bar.low) return null;
  if (!(observedAt instanceof Date) || !Number.isFinite(observedAt.getTime())) return null;

  const openedAtMs = Math.floor(bar.time) * 1000;
  const closedAtMs = openedAtMs + duration * 1000;
  const openedAt = new Date(openedAtMs).toISOString();
  const closedAt = new Date(closedAtMs).toISOString();
  const volume = typeof bar.volume === 'number' && Number.isFinite(bar.volume) && bar.volume >= 0
    ? bar.volume : null;
  const tickVolume = typeof bar.tickVolume === 'number' &&
    Number.isFinite(bar.tickVolume) && bar.tickVolume >= 0 ? bar.tickVolume : null;
  const volumeSource = bar.volumeType === 'PROVIDER_REPORTED' && volume !== null
    ? 'PROVIDER_REPORTED'
    : bar.volumeType === 'TICK_COUNT' && tickVolume !== null
      ? 'TICK_COUNT' : 'UNAVAILABLE';

  return {
    idempotencyKey: [normalizedProvider, normalizedSymbol, normalizedTimeframe, openedAt].join('|'),
    provider: normalizedProvider,
    feed: normalizedProvider,
    symbol: normalizedSymbol,
    timeframe: normalizedTimeframe,
    openedAt,
    closedAt,
    observedAt: observedAt.toISOString(),
    open: bar.open,
    high: bar.high,
    low: bar.low,
    close: bar.close,
    volume: volumeSource === 'PROVIDER_REPORTED' ? volume : null,
    tickVolume,
    volumeSource,
    closeEvidence: 'PROVIDER_ISOPEN_FALSE',
  };
}
