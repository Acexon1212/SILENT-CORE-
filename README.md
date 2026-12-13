# SILENT CORE — Foundation 0.3.0

Free-first, installable, read-only market analysis terminal.

## Stack
- React + TypeScript + Vite
- OpenAlgo Charts 2.7.5
- BiQuote REST + SignalR as the sole configured market-data provider for supported instruments
- Provider-scoped IndexedDB candle cache
- PWA manifest, app icons and offline same-origin app-shell caching

## Run locally
Requires Node.js 20+ and npm.

```bash
npm install
npm run typecheck
npm run test
npm run build
npm run dev
```

## Current implementation
- Mobile-first terminal layout and responsive watchlist/timeframe controls.
- OpenAlgo chart widget with built-in indicator catalogue.
- A market router chooses a provider by instrument class; it does not silently mix provider candles.
- All symbols route through BiQuote. Crypto instruments are included only when they appear in the provider catalogue and return valid history; catalogue presence alone is not proof of feed availability.
- Candle history is stored in IndexedDB by provider, symbol and timeframe; each series is capped at 12,000 bars.
- Cached candles can be used when the selected provider's history request fails. As history is collected, the cache can extend beyond the provider's rolling REST window.
- Symbol search uses whichever provider search endpoint is available instead of failing when one provider is down.
- Quote age/stale status is displayed; the selected source is attributed.
- PWA vector icons are included; the service worker caches same-origin app bundles and can return cached app assets offline.
- Node's built-in test runner covers provider routing, OHLC validation, realtime reconnects, indicator calculations, scanner logic, Pine policy/runtime integration and research safeguards.
- Read-only: no broker connection, order ticket or execution path.

## Data limitations
- BiQuote's source mix is broker/dealer/venue-derived. FX and CFD prices are indicative provider prices, not official exchange benchmarks; FX/CFD volume is not exchange-traded volume.
- BiQuote terms permit use/display/cache inside a product but prohibit raw-feed resale or redistribution through a competing data service. See https://api.biquote.io/terms.html.
- The chart receives provider candle events. Intrabar semantics, missing-candle gap repair, and long offline replay still need dedicated tests.
- Live API reachability, CORS and WebSocket connectivity have not yet been verified on an Android device or a Nigerian mobile network.
- Offline mode serves cached app assets and cached candles where available; live quotes and new bars still require connectivity.
- PWA installation requires HTTPS except localhost. APK packaging and Android install testing are not complete.
- Institutional analysis engine now calculates confirmed BOS/CHoCH, internal/swing pivots, HH/HL/LH/LL labels, strong/weak levels, FVGs, inverse FVGs, balanced price ranges, order blocks, EQH/EQL, liquidity sweeps, displacement candles, OTE retracement zones, Premium/Discount ranges, UTC session highs/lows, and previous day/week/month levels.
- Native chart studies expose these calculations as candle markers, labels, lines and zones. The advanced studies are optional overlays and can be enabled from the chart indicator picker.
- Institutional signals are price-action interpretations of provider OHLC candles, not evidence of actual institutional orders. No order-book/footprint claims are made without a suitable data source.
- Session templates currently use UTC clock windows (Asia 00:00–08:00, London 07:00–16:00, New York 13:00–22:00); they are configurable and do not yet auto-adjust to daylight saving time.
- Previous day/week/month levels can only be calculated for periods represented in the loaded/cache history. Partial periods and limited provider history must be considered.
- Mitigation and inversion rules are explicit algorithmic definitions, not universal SMC standards; validate settings against the chart/instrument before relying on them.

## Pine Script research
- Pine Lab runs the pinned PineTS 0.13.1 runtime in a dedicated Web Worker using the active chart's provider OHLC candles (up to 500 bars); it does not fetch a separate exchange feed.
- Only versioned indicator() scripts are accepted. Strategy execution, external imports and request.* multi-timeframe/external data calls are disabled.
- Source length and history are bounded. A 10-second host timeout terminates the worker; a static policy rejects known browser, network, storage, dynamic-code and prototype-access identifiers.
- The worker is not a hardened security sandbox. Run only scripts you trust; the source policy is defence-in-depth, not a guarantee against every malicious or pathological script.
- PineTS 0.13.1 support is partial, not TradingView parity. Current chart adapter renders plot output as line series; advanced plot styles/fills/shapes and full Pine compatibility are not claimed.
- PineTS is AGPL-3.0-only; its licence and source attribution are included in the application/repository. Review licence obligations before redistribution or changing deployment architecture.
- See research/PINE_SCRIPT_RUNTIME_REVIEW.md for compatibility, licence, security and integration details.

## Research
- `research/MARKET_DATA_PROVIDER_REVIEW.md` — provider coverage, licence notes and routing decision.
- `research/PINE_SCRIPT_RUNTIME_REVIEW.md` — Pine runtime candidates and proposed Pine Lab.
- `research/CHECKPOINT_3_STATUS.md` — verification status and checkpoint exit criteria.


## Production validation
- Checkpoint 12 is in progress. Automated CI now runs a production dependency audit (npm audit --omit=dev --audit-level=high) in addition to typechecking, unit tests and the production build.
- Live quote mapping rejects missing/invalid provider timestamps and crossed or inconsistent bid/ask/mid values; it never substitutes local receive time for missing market time.
- Real Android installation, portrait/landscape interaction, Nigerian mobile-network reachability, provider quote freshness, offline/reconnect behaviour and multi-market candle history still require physical-device verification. Passing CI does not verify these conditions.
