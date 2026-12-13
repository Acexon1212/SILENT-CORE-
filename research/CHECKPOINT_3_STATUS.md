# Checkpoint 3 — Provider Infrastructure

Date: 2026-12-13

## Scope
Research free/open-source market-data sources, inspect provider terms and capabilities, select an initial market-by-market provider route, and prepare the common provider contract.

## Completed
- Foundation build and TypeScript checks passed in GitHub Actions.
- BiQuote terms/docs reviewed for FX, metals, indices and cross-market coverage.
- Kraken public REST and WebSocket docs reviewed for exchange-native crypto spot ticker/OHLC.
- CCXT MIT library and mouradski/price-aggregator-server MIT Go aggregator reviewed as open-source options.
- Market routing decision documented in MARKET_DATA_PROVIDER_REVIEW.md.
- PineTS/PyneTS feasibility and licence review documented separately in PINE_SCRIPT_RUNTIME_REVIEW.md.

## Selected initial routing
- BiQuote: FX, metals, index CFDs.
- Kraken: crypto spot.
- No silent provider substitution or cross-source candle mixing.
- Local candle persistence is required for history deeper than provider rolling windows.

## Not yet verified
- Live API calls from a device/browser.
- CORS and WebSocket behaviour on mobile networks in Nigeria.
- Per-symbol availability and exact provider symbol aliases.
- Reconnect, candle-gap repair, stale quote and source-change behaviour.
- Long-range candle storage/backfill and provider failover.
- Commercial redistribution/hosting interpretation of every provider's terms.

## Exit criteria
1. Provider adapters pass typecheck/build and unit tests.
2. API response parsing tests cover malformed/empty/error responses.
3. WebSocket tests cover subscribe, unsubscribe, reconnect and snapshot/update.
4. Per-market provider routing and source metadata are visible in the app.
5. Device smoke tests confirm real live data without displaying fabricated quotes.
6. Historical candles are persisted and repaired after disconnects.

A successful compile is not proof that a data feed is live. Do not mark this checkpoint production-complete until the exit criteria are met.
