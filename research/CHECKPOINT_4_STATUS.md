# Checkpoint 4 — Market-data engine

## Implemented and CI-verified

- Validates candle timestamps and OHLC envelopes; rejects invalid bars, sorts timestamps and removes duplicates.
- Detects missing intervals for 1m, 5m, 15m, 30m, 1h, 4h and 1d without fabricating candles.
- Calculates per-series quality reports: received, accepted, rejected, duplicates, gaps, latest candle age and GOOD/CHECK/POOR/EMPTY classification.
- Applies instrument-aware FX weekend closure handling. The fallback follows New York 17:00 and adjusts for daylight-saving time. Provider-reported market state takes precedence. Unknown sessions remain UNKNOWN rather than being assumed open.
- Treats supported crypto instruments as continuously traded for fallback session classification.
- Repairs live candle gaps from the same provider's historical endpoint, validates recovered candles and emits them in chronological order.
- Resynchronises history after both BiQuote SignalR reconnects and Kraken WebSocket reconnects.
- Added mocked provider reconnect tests verifying candle resubscription and history-resync callbacks for both providers.
- Recovered candles are cached; live provider metadata is preserved when forwarding candles to the chart.
- IndexedDB cache now has schema version 3, a per-series retention limit, explicit close lifecycle, and quota recovery. On a quota exception it removes the oldest 20% of cache records (ordered by cache time and candle time) and retries the write once. If the retry fails, the error is surfaced.
- Added cache tests for persistence, ordering, duplicate timestamp replacement, per-series trimming, unavailable storage and simulated quota recovery.
- The terminal displays per-symbol/timeframe candle quality, local-cache health, browser online/offline state and available browser storage.
- Closed markets are displayed separately from stale feeds.
- GitHub Actions run #120 passed TypeScript, all 27 unit tests, production build and production-bundle upload for commit `8fb72540b621d53b6dcccc613d028d770eaa8e9e`.

## Known limitations

- Recovery never invents candles. If the provider returns incomplete history or a request fails, the live candle is still forwarded and the missing range may remain unresolved.
- BiQuote and Kraken history limits constrain a single repair request (500 and 720 candles respectively).
- The FX fallback handles the weekly weekend boundary and US daylight-saving shifts, but not every market holiday or broker-specific session. Provider market state should be preferred.
- Metals and index CFD sessions are not inferred from a generic schedule; they remain UNKNOWN unless the provider reports a state.
- Quote freshness thresholds are conservative fallback heuristics, not an exchange SLA.
- Automated reconnect tests use mocked transports. They verify our resubscription and recovery logic, not the availability or behaviour of the live third-party services.
- Live provider observation from the deployed app and Android mobile-network testing remain outstanding. The repository is not yet deployed to an HTTPS origin for a real install-and-network-switch test.

## Completion status

**Automated implementation and CI verification: complete.**

**Checkpoint 4 overall: pending manual live-provider and Android validation.** Do not mark the checkpoint fully complete until the device checklist in `research/CHECKPOINT_4_DEVICE_VALIDATION.md` has been executed against the hosted app and its observations recorded.
