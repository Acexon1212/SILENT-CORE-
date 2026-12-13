# Market Data Provider Review — Checkpoint 3

Date: 2026-12-13

## Decision

Use a provider-per-market design. Do not merge unlike instruments into one synthetic price stream.

| Market | Preferred provider | Data type | Key / signup | Status |
|---|---|---|---|---|
| FX pairs | BiQuote | Broker/dealer FX quotes and OHLC | No key documented | Selected for integration; runtime reachability still needs device testing |
| Metals and index CFDs | BiQuote | Indicative CFD quotes and OHLC | No key documented | Selected for integration; not exchange benchmarks |
| Crypto spot | Kraken public API | Exchange-native spot ticker, trades and OHLC | No key for public market data | Selected for integration |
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

## Kraken

- Kraken documents public unauthenticated market-data REST and WebSocket endpoints.
- WebSocket v2 ticker delivers best bid/ask, last price, timestamp and 24-hour fields.
- WebSocket v2 OHLC provides snapshot and trade-event updates for intervals 1, 5, 15, 30, 60, 240, 1440, 10080 and 21600 minutes.
- REST OHLC supports 1, 5, 15, 30, 60, 240, 1440, 10080 and 21600-minute intervals. It returns up to 720 recent entries only; the last array entry is the current uncommitted candle.
- Exchange volume is available for Kraken spot candles. This must not be treated as global crypto volume.
- Keep source exchange and pair identity on every bar/quote. Never blend Kraken candles into BiQuote candles for the same instrument without an explicit source-change marker.

References:
- https://docs.kraken.com/api-reference/market-data/get-ohlc-data
- https://docs.kraken.com/exchange/api-reference/spot-websocket-v2/ohlc
- https://docs.kraken.com/exchange/api-reference/spot-websocket-v2/ticker
- https://support.kraken.com/articles/360022326871-kraken-websocket-api-frequently-asked-questions

## GitHub projects reviewed

### mouradski/price-aggregator-server
- MIT-licensed Go service.
- README describes WebSocket-first ticker aggregation from 80+ crypto exchanges, with REST seeding/fallback and a normalised ticker WebSocket.
- Requires a self-hosted service. README describes ticker outputs rather than historical OHLC candles. Useful future cross-exchange quote context; not a replacement for Kraken candle history.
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

1. FX, metals and index CFDs route to BiQuote.
2. Supported crypto spot pairs route to Kraken.
3. Unknown/unverified symbols do not silently fall through to another provider.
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
