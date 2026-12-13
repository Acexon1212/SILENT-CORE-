import { sanitizeBars } from './data-quality.js';

const INTERVAL_SECONDS = {
  '1m': 60, '5m': 300, '15m': 900, '30m': 1800,
  '1h': 3600, '4h': 14400, '1d': 86400,
};

/**
 * Serialises live candle delivery and repairs timestamp gaps from the provider's
 * historical endpoint. It never manufactures candles: only validated provider
 * candles are emitted.
 */
export function createBarRecovery({ symbol, interval, fetchHistory, onBar, onError = () => {}, maxBackfillBars = 720 }) {
  const step = INTERVAL_SECONDS[interval] ?? null;
  let lastTime = null;
  let closed = false;
  let queue = Promise.resolve();

  const emit = (bar, meta, recovered = false) => {
    if (closed) return;
    onBar(bar, meta, recovered);
    if (lastTime === null || bar.time > lastTime) lastTime = bar.time;
  };

  const repair = async (from, to) => {
    if (closed || !step || !Number.isFinite(from) || !Number.isFinite(to) || to < from) return [];
    const countBack = Math.min(Math.max(Math.floor((to - from) / step) + 1, 1), maxBackfillBars);
    const raw = await fetchHistory({ from, to, countBack });
    const { bars } = sanitizeBars(raw, interval, Date.now(), { symbol });
    return bars.filter((bar) => bar.time >= from && bar.time <= to);
  };

  const enqueue = (task) => {
    queue = queue.then(task).catch((error) => {
      if (!closed) onError(error instanceof Error ? error : new Error(String(error)));
    });
    return queue;
  };

  return {
    seed(time) {
      if (lastTime === null && Number.isFinite(time)) lastTime = time;
    },
    push(bar, meta) {
      return enqueue(async () => {
        if (closed || !bar || !Number.isFinite(bar.time)) return;
        if (lastTime === null || !step) { emit(bar, meta, false); return; }
        if (bar.time < lastTime) return;
        if (bar.time === lastTime) { onBar(bar, meta, false); return; }
        const missing = Math.round((bar.time - lastTime) / step) - 1;
        if (missing > 0 && (bar.time - lastTime) > step * 1.5) {
          try {
            const repaired = await repair(lastTime + step, bar.time - step);
            for (const historical of repaired) {
              if (historical.time > lastTime && historical.time < bar.time) emit(historical, undefined, true);
            }
          } catch (error) {
            onError(error instanceof Error ? error : new Error(String(error)));
          }
        }
        if (!closed) emit(bar, meta, false);
      });
    },
    resync(toTime = Math.floor(Date.now() / 1000)) {
      return enqueue(async () => {
        if (closed || lastTime === null || !step || !Number.isFinite(toTime)) return;
        const from = lastTime + step;
        if (toTime < from) return;
        try {
          const repaired = await repair(from, toTime);
          for (const historical of repaired) {
            if (historical.time > lastTime) emit(historical);
          }
        } catch (error) {
          onError(error instanceof Error ? error : new Error(String(error)));
        }
      });
    },
    close() { closed = true; },
    getLastTime() { return lastTime; },
  };
}
