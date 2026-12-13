# SILENT CORE — Foundation 0.3.0

Free-first, installable, read-only market analysis terminal.

## Stack
- React + TypeScript + Vite
- OpenAlgo Charts 2.7.5
- BiQuote REST + SignalR for FX, metals and index CFD instruments
- Kraken public REST + WebSocket v2 for the currently supported crypto spot pairs
- PWA manifest and offline application shell

## Run locally
Requires Node.js 20+ and npm.

```bash
npm install
npm run typecheck
npm run build
npm run dev
```

## Current behaviour
- Mobile-first terminal layout and responsive watchlist/timeframe controls.
- OpenAlgo chart widget with built-in indicator catalogue.
- A market router chooses a provider by instrument class; it does not silently mix provider candles.
- FX, metals and index CFDs route to BiQuote.
- BTCUSD, ETHUSD and SOLUSD route to Kraken Spot; this initial list is deliberately explicit and limited.
- Kraken uses public REST OHLC/ticker snapshots and public WebSocket v2 ticker/OHLC channels.
- Quote age/stale status is displayed; the selected source is attributed.
- Read-only: no broker connection, order ticket or execution path.

## Data limitations
- BiQuote's source mix is broker/dealer/venue-derived. FX and CFD prices are indicative provider prices, not official exchange benchmarks; FX/CFD volume is not exchange-traded volume.
- BiQuote terms permit use/display/cache inside a product but prohibit raw-feed resale or redistribution through a competing data service. See https://api.biquote.io/terms.html.
- Kraken Spot is an exchange-specific crypto source, not consolidated global crypto volume.
- Kraken REST OHLC returns at most 720 recent entries and includes the active uncommitted candle. SILENT CORE does not yet have persistent candle storage, so deeper history is not available yet.
- The chart currently receives provider candle events. Intrabar updates, gap repair and full historical persistence still need additional verification.
- Live API reachability and WebSocket connectivity have not yet been verified on an Android device or a Nigerian mobile network.
- Offline mode caches the app shell only. Live data requires connectivity.
- PWA installation requires HTTPS except localhost. APK packaging and Android install testing are not complete.
- Institutional Analysis is a planned category; its algorithms are not implemented yet.

## Pine Script research
GitHub research identified LuxAlgo/PineTS as the leading candidate for a future in-app Pine Lab. No Pine runtime has been added to the app yet. See research/PINE_SCRIPT_RUNTIME_REVIEW.md for compatibility, licence, security and integration considerations.

## Research
- `research/MARKET_DATA_PROVIDER_REVIEW.md` — provider coverage, licence notes and routing decision.
- `research/PINE_SCRIPT_RUNTIME_REVIEW.md` — Pine runtime candidates and proposed Pine Lab.
- `research/CHECKPOINT_3_STATUS.md` — verification status and checkpoint exit criteria.
