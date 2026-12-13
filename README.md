# SILENT CORE — Foundation 0.2.2

Free-first, installable, read-only market analysis terminal foundation.

## Stack
- React + TypeScript + Vite
- OpenAlgo Charts 2.7.5 widget and indicator tier
- BiQuote public REST API for OHLC history and initial quote snapshots
- BiQuote SignalR stream for live quotes and provider-closed candles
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
- BiQuote OHLC history is loaded through the OpenAlgo DataFeed interface.
- OpenAlgo symbol and timeframe controls drive provider requests.
- Live bid/ask/mid updates use one shared SignalR connection.
- Provider-closed candles update the chart; reconnect resubscribes and requests history repair.
- Quote age/stale status is displayed; data source is attributed.
- Read-only: no broker connection, order ticket or execution path.

## Limitations
- The chart updates from provider-closed candle events; quote strip updates from sampled live bid/ask ticks. No provisional intrabar candles yet.
- BiQuote documents a rolling OHLC window; no full historical archive. Adapter requests at most 500 bars per load.
- FX/CFD volume is not exchange-traded volume; adapter omits it.
- Institutional Analysis is shown as planned; its algorithms are not implemented yet.
- Offline mode caches app shell only. Live data requires connectivity.
- PWA installation requires HTTPS except localhost. APK packaging is not included.
- Provider availability, quote accuracy, regional reach and uptime are not guaranteed.

See research/ for provider and reuse review. Provider terms: https://api.biquote.io/terms.html