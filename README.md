# SILENT CORE — Foundation 0.3.0

Free-first, installable, read-only market analysis terminal.

## Stack
- React + TypeScript + Vite
- OpenAlgo Charts 2.7.5
- BiQuote REST + SignalR for FX, metals and index CFD instruments
- Kraken public REST + WebSocket v2 for the currently supported crypto spot pairs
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
- FX, metals and index CFDs route to BiQuote.
- BTCUSD, ETHUSD and SOLUSD route to Kraken Spot; this initial list is deliberately explicit and limited.
- Kraken uses public REST OHLC/ticker snapshots and public WebSocket v2 ticker/OHLC channels.
- Candle history is stored in IndexedDB by provider, symbol and timeframe; each series is capped at 12,000 bars.
- Cached candles can be used when the selected provider's history request fails. As history is collected, the cache can extend beyond the provider's rolling REST window.
- Symbol search uses whichever provider search endpoint is available instead of failing when one provider is down.
- Quote age/stale status is displayed; the selected source is attributed.
- PWA vector icons are included; the service worker caches same-origin app bundles and can return cached app assets offline.
- Node's built-in test runner verifies the explicit initial market-provider routing.
- Read-only: no broker connection, order ticket or execution path.

## Data limitations
- BiQuote's source mix is broker/dealer/venue-derived. FX and CFD prices are indicative provider prices, not official exchange benchmarks; FX/CFD volume is not exchange-traded volume.
- BiQuote terms permit use/display/cache inside a product but prohibit raw-feed resale or redistribution through a competing data service. See https://api.biquote.io/terms.html.
- Kraken Spot is an exchange-specific crypto source, not consolidated global crypto volume.
- Kraken REST OHLC returns at most 720 recent entries and includes the active uncommitted candle. Local cache extends history only as bars are collected; it does not magically backfill a full historical archive.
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
GitHub research identified LuxAlgo/PineTS as the best runtime candidate for a future in-app Pine Lab. Separate GitHub projects demonstrate Pine editors and chart integration, but none is a drop-in fit for OpenAlgo Charts. No Pine runtime has been added to the app yet. See research/PINE_SCRIPT_RUNTIME_REVIEW.md for compatibility, licence, security and integration considerations.

## Research
- `research/MARKET_DATA_PROVIDER_REVIEW.md` — provider coverage, licence notes and routing decision.
- `research/PINE_SCRIPT_RUNTIME_REVIEW.md` — Pine runtime candidates and proposed Pine Lab.
- `research/CHECKPOINT_3_STATUS.md` — verification status and checkpoint exit criteria.
