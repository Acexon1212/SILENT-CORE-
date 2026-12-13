# Checkpoint 3 — Provider Infrastructure

Date: 2026-12-13

## Scope
Research free/open-source market-data sources, inspect provider terms and capabilities, select an initial market-by-market provider route, build the first provider adapters, and establish provider-scoped local candle history.

## Implemented
- BiQuote remains the selected source for FX, metals and index CFD instruments.
- Kraken public REST and WebSocket v2 adapter added for BTCUSD, ETHUSD and SOLUSD spot pairs.
- A provider router chooses the correct source for the selected instrument. Candles are not silently mixed between sources.
- Quote snapshots, chart history, live quote subscriptions, live candle subscriptions and source labels route through the selected adapter.
- IndexedDB candle cache added. Cache keys include provider, symbol and timeframe; each series is capped at 12,000 bars.
- Cached bars are merged with recent source history, and cached bars can be returned when a source history request fails.
- Symbol search uses partial provider results if one provider's search endpoint is unavailable.
- PWA vector icons added; service worker pre-caches icons and same-origin app bundles for offline use.
- Pine Script interpreter research is documented separately.

## Documentation and licence review
- BiQuote terms/docs reviewed for FX, metals, indices and cross-market coverage. Terms must be respected: no raw-feed resale or redistribution.
- Kraken public REST and WebSocket documentation reviewed for exchange-native crypto spot ticker/OHLC.
- CCXT MIT library and mouradski/price-aggregator-server MIT Go aggregator reviewed as possible future options.
- PineTS/PyneTS feasibility and licence review recorded in PINE_SCRIPT_RUNTIME_REVIEW.md.

## Build verification
- Initial provider router and Kraken adapter passed GitHub Actions TypeScript and production build.
- IndexedDB cache's initial TypeScript errors were caught and fixed.
- Latest verified source checkpoint before the PWA icon/service-worker document updates: commit f44ae5e318e0bda643cc7126484454f603b7e0e0 passed TypeScript, production build and artifact upload.
- The PWA icon/service-worker updates are committed; their final workflow run is pending/being checked.

## Selected initial routing
- BiQuote: FX, metals, index CFDs.
- Kraken: crypto spot (initial explicit list BTCUSD, ETHUSD, SOLUSD).
- Unknown/unverified symbols do not silently fall through to Kraken.
- Local candle persistence supplements provider rolling history; it does not replace proper historical backfill.

## Not yet verified
- Live API calls from a browser/device.
- CORS and WebSocket behaviour on mobile networks in Nigeria.
- Per-symbol availability and exact provider symbol aliases.
- Real-time quote and candle event correctness, including timestamp semantics.
- Disconnect/reconnect, missing-candle gap repair, stale quote and source-change behaviour.
- Long-range history collection, cache quota behaviour and offline chart replay.
- Commercial redistribution/hosting interpretation of every provider's terms.
- Android PWA installation and standalone-mode behaviour.

## Exit criteria
1. Provider adapters pass typecheck/build and automated parsing/routing tests.
2. API response parsing tests cover malformed/empty/error responses.
3. WebSocket tests cover subscribe, unsubscribe, reconnect and snapshot/update.
4. Per-market provider routing and source metadata are visible in the app.
5. Device smoke tests confirm real live data without displaying fabricated quotes.
6. Historical candles persist separately by provider and timeframe; missing-bar repair is tested.

A successful compile is not proof that a data feed is live. Do not mark this checkpoint production-complete until the exit criteria are met.
