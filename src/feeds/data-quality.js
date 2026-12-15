import { isExpectedForexClosure } from './market-session.js';

const INTERVAL_SECONDS = {
  '1m':60,'5m':300,'15m':900,'30m':1800,'1h':3600,'4h':14400,'1d':86400,
};

export function sanitizeBars(input, interval, nowMs = Date.now(), options = {}) {
  const rows = Array.isArray(input) ? input : [];
  const step = INTERVAL_SECONDS[interval] ?? null;
  const unique = new Map();
  let rejected = 0;
  let duplicates = 0;

  for (const value of rows) {
    if (!value || typeof value !== 'object') { rejected++; continue; }
    const {time, open, high, low, close} = value;
    if (![time, open, high, low, close].every(v => typeof v === 'number' && Number.isFinite(v)) ||
        time <= 0 || open <= 0 || high <= 0 || low <= 0 || close <= 0 ||
        high < Math.max(open, close) || low > Math.min(open, close) || high < low) {
      rejected++;
      continue;
    }
    const volume = typeof value.volume === 'number' && Number.isFinite(value.volume) && value.volume >= 0
      ? { volume: value.volume } : {};
    const tickVolume = typeof value.tickVolume === 'number' &&
      Number.isFinite(value.tickVolume) && value.tickVolume >= 0
      ? { tickVolume: value.tickVolume } : {};
    const volumeType = ['PROVIDER_REPORTED', 'TICK_COUNT', 'UNAVAILABLE'].includes(value.volumeType)
      ? { volumeType: value.volumeType } : {};
    const finality = typeof value.isClosed === 'boolean' ? { isClosed: value.isClosed } : {};
    const bar = {time, open, high, low, close, ...volume, ...tickVolume, ...volumeType, ...finality};
    if (unique.has(time)) duplicates++;
    unique.set(time, bar);
  }

  const bars = [...unique.values()].sort((a, b) => a.time - b.time);
  let gaps = 0;
  if (step && bars.length > 1) {
    for (let i = 1; i < bars.length; i++) {
      const previous = bars[i - 1].time;
      const current = bars[i].time;
      const delta = current - previous;
      if (delta > step * 1.5) {
        const expected = Math.max(1, Math.round(delta / step) - 1);
        for (let j = 1; j <= expected; j++) {
          const missingTime = previous + step * j;
          if (missingTime < current && !isExpectedForexClosure(options.symbol, missingTime)) gaps++;
        }
      }
    }
  }

  const latestBarAgeSeconds = bars.length
    ? Math.max(0, Math.floor(nowMs / 1000 - bars[bars.length - 1].time))
    : null;
  const quality = !bars.length ? 'EMPTY'
    : rejected > 0 || duplicates > 0 || gaps > 0
      ? (rejected + duplicates + gaps > Math.max(3, bars.length * 0.1) ? 'POOR' : 'CHECK')
      : 'GOOD';

  return {
    bars,
    report: {
      received: rows.length,
      accepted: bars.length,
      rejected,
      duplicates,
      gaps,
      latestBarAgeSeconds,
      intervalSeconds: step,
      quality,
    },
  };
}
