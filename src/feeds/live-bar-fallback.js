const DEFAULT_IDLE_MS = 7_000;
const DEFAULT_POLL_MS = 5_000;

function barSignature(bar) {
  return JSON.stringify([
    bar.time, bar.open, bar.high, bar.low, bar.close, bar.volume, bar.tickVolume,\n    bar.volumeType, bar.isClosed, bar.oi,
  ]);
}

/**
 * Keeps the provider stream as the primary path and asks the same provider
 * for authoritative OHLC when no candle callback has arrived recently.
 * No prices or candles are synthesized from quotes or from the local clock.
 */
export function subscribeWithHistoryFallback({
  request,
  getBars,
  subscribeBars,
  onBar,
  onError = () => {},
  options,
  idleMs = DEFAULT_IDLE_MS,
  pollMs = DEFAULT_POLL_MS,
}) {
  if (!Number.isFinite(idleMs) || idleMs < 0) throw new RangeError('idleMs must be nonnegative');
  if (!Number.isFinite(pollMs) || pollMs <= 0) throw new RangeError('pollMs must be positive');

  let stopped = false;
  let pollInFlight = false;
  let lastStreamAt = Date.now() - idleMs;
  const observed = new Map();

  const remember = (bar) => {
    observed.set(bar.time, barSignature(bar));
    while (observed.size > 8) observed.delete(observed.keys().next().value);
  };
  if (options?.seedFrom) remember(options.seedFrom);

  const stopStream = subscribeBars(request, (bar, meta) => {
    if (stopped) return;
    lastStreamAt = Date.now();
    remember(bar);
    onBar(bar, meta);
  }, options);

  const timer = window.setInterval(() => {
    if (stopped || pollInFlight || Date.now() - lastStreamAt < idleMs) return;
    pollInFlight = true;

    // Remove the original history window: a fixed upper bound from the first
    // chart load would otherwise prevent the current bar from advancing.
    const refreshRequest = {
      ...request,
      from: undefined,
      to: undefined,
      countBack: 2,
      noCache: true,
    };

    void getBars(refreshRequest)
      .then((bars) => {
        if (stopped || !Array.isArray(bars)) return;
        for (const bar of bars) {
          const signature = barSignature(bar);
          if (observed.get(bar.time) === signature) continue;
          remember(bar);
          onBar(bar);
        }
      })
      .catch((error) => {
        if (!stopped) onError(error instanceof Error ? error : new Error(String(error)));
      })
      .finally(() => { pollInFlight = false; });
  }, pollMs);

  return () => {
    stopped = true;
    window.clearInterval(timer);
    stopStream();
  };
}
