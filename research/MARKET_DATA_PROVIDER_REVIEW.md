# Market Data Provider Review — Checkpoint 3

Date: 2026-12-13

## Decision

Use a provider-per-market design. Do not merge unlike instruments into one synthetic price stream.

| Market | Preferred provider | Data type | Key / signup | Status |
|---|---|---|---|---|
| FX pairs | BiQuote | Broker/dealer FX quotes and OHLC | No key documented | Selected for integration; runtime reachability still needs device testing |
| Metals and index CFDs | BiQuote | Indicative CFD quotes and OHLC | No key documented | Selected for integration; not exchange benchmarks |
| Crypto spot | BiQuote | Provider-listed quotes and OHLC where available | No key documented | Candidate instruments; verify each symbol and timeframe |
| Multi-exchange crypto aggregation | mouradski/price-aggregator-server | Normalised exchange tickers over WebSocket | Self-hosted | Research candidate only; not a candle/history provider |
| Multi-exchange REST adapter | CCXT | Unified public exchange APIs incl. OHLCV | No key for public endpoints | Library candidate; not a market-data service by itself |

## BiQuote

- Public REST and SignalR streaming; documentation says no API key or signup for read endpoints.
- Covers FX, metals, crypto, stocks and index CFDs; symbol universe and exact instrument type must be checked before enabling a symbol.
- Current terms page last updated 2026-09-30. It permits use and display inside the user's app, including caching quotes/OHLC and derived analytics, at no cost, subject to the terms.
- The same terms prohibit reselling, sublicensing, bulk redistribution, or exposing raw BiQuote data through a public API. Do not turn SILENT CORE into a raw-feed data vendor.
- Terms say SignalR is currently unmetered and the REST limit is currently 15,000 requests/minute/IP; limits may change. Use streaming, not polling.
- Underlying sources include third-party broker feeds, venues, and dealer rates. Label it as BiQuote data and do not call FX/CFD data an official exchange price or regulated benchmark.
- Do not infer exchange-traded volume for FX/CFDs. The current adapter intentionally omits it.

References:
- https://api.biquote.io/docs/
- https://api.biquote.io/terms.html
- https://biquote.io/swagger/index.html

## GitHub projects reviewed

### mouradski/price-aggregator-server
- MIT-licensed Go service.
- README describes WebSocket-first ticker aggregation from 80+ crypto exchanges, with REST seeding/fallback and a normalised ticker WebSocket.
- Requires a self-hosted service. README describes ticker outputs rather than historical OHLC candles. Useful future cross-exchange quote context; not a complete historical candle archive.
- Repository: https://github.com/mouradski/price-aggregator-server

### ccxt/ccxt
- MIT-licensed client library, not an exchange or hosted feed service.
- Its public APIs cover market metadata, tickers, order books, trades and OHLCV without exchange API keys where supported.
- The library documents exchange-specific rate limits; route requests through a rate limiter and avoid assuming that all venues expose identical data.
- Repository: https://github.com/ccxt/ccxt
- Manual: https://github.com/ccxt/ccxt/wiki/manual

### Dukascopy historical-data tooling
- Not selected. The previously reviewed dukascopy-node commercial-use terms need separate legal resolution before inclusion in a distributed product.

## Routing policy

1. All supported instruments route to BiQuote.
2. Crypto instruments are enabled only when BiQuote returns valid quotes and OHLC for the required intervals.
3. Unknown/unverified symbols are not assumed to be supported; failed histories remain DATA ERROR / WAIT.
4. Each quote/bar carries provider, market type, timestamp/age, and whether the candle is provisional or closed.
5. A provider outage produces stale/error status; it must never reuse a different provider's price without showing the source change.
6. Maintain a provider capability matrix: instruments, intervals, history depth, live stream, bid/ask, volume type, rate limits and licence terms.
7. Persist candles locally (IndexedDB first, exportable) to build history beyond provider rolling windows. Never claim archived data exists until it has actually been collected.

## Verification status

- Documentation and source/licence review: completed.
- Live endpoint calls from this build environment: not verified; outbound DNS is unavailable in the execution container.
- Browser/device connection tests: pending.
- Symbol-by-symbol coverage in Nigeria/mobile networks: pending.
- Historical backfill and reconnect/recovery tests: pending.

A provider is not marked production-verified until the app records successful REST, WebSocket, stale-data, reconnect, and source-attribution tests on real devices.


## Volume and candle-finality adapter update — 2026-12-15

The BiQuote adapter now preserves these fields separately when present in REST OHLC and SignalR candle payloads:

- `volume`: provider-reported candle volume; retained as the chart bar's optional `volume` field. Its economic meaning remains instrument/provider-specific and must not automatically be called exchange-traded volume.
- `tickVolume`: retained separately as `tickVolume`; it is a count of price updates, not traded quantity.
- `volumeType`: identifies whether the chart's `volume` field is provider-reported, unavailable, or represented by a tick-count-only payload. The original tick count remains separately available in all cases.
- `isClosed`: derived only when the provider supplies an explicit boolean `isOpen`. Missing finality remains unknown.

The closed-history method now requires `isOpen === false`; missing `isOpen` is not silently treated as closed. The IndexedDB cache stores arbitrary bar properties, and a regression test verifies that volume/tick-volume/finality metadata survives caching.

Automated mapping and cache tests are committed. They verify adapter behavior using controlled payloads, not a live BiQuote network response. Device-level provider verification remains pending. Do not enable volume confirmation for an instrument until the payload's field semantics and availability have been observed for that instrument.


## Closed-candle archive normalization contract — 2026-12-15

A review found that the shared `sanitizeBars` normalization step rebuilt OHLC bars from only time/open/high/low/close. That meant provider volume, tick count and explicit finality could be lost before reaching later consumers, even though the BiQuote mapper and IndexedDB cache retained them.

The normalizer now preserves validated optional `volume`, `tickVolume`, `volumeType` and `isClosed` fields without manufacturing missing values. Regression tests cover zero provider volume, separate tick count, unknown finality and invalid metadata.

Added `src/feeds/candle-archive.ts` as a pure normalization contract for the next bridge stage:
- It emits an archive event only when `isClosed === true`, which originates from BiQuote's explicit `isOpen === false` flag.
- It records open/close timestamps, observed-at time, provider/feed labels, OHLC, nullable provider volume and separate tick count.
- It creates a deterministic idempotency key from provider, symbol, timeframe and candle open time.
- It does not infer closed status from wall-clock time or turn tick count into traded volume.

The mapper and normalization tests use controlled fixtures. This is not yet a live Supabase bridge or proof that BiQuote's payload semantics are correct on every instrument. Authenticated persistence, private Realtime delivery and device-level provider verification remain pending.
