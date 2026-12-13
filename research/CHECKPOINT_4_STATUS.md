# Checkpoint 4 — Market-data engine

## Implemented and CI-verified
- Added OHLC candle validation: finite positive prices, valid high/low envelope and positive timestamps.
- Added deterministic timestamp sorting and duplicate timestamp removal.
- Added timeframe-aware missing-interval detection for 1m, 5m, 15m, 30m, 1h, 4h and 1d.
- Added per-series quality reports: received, accepted, rejected, duplicates, missing intervals, latest candle age and GOOD/CHECK/POOR/EMPTY classification.
- Integrated sanitisation into the multi-provider history path before bars are returned to the chart.
- Added shared live candle recovery: detects timestamp gaps, requests targeted historical ranges from the same provider, validates/sorts returned bars and replays only real candles in chronological order.
- Added reconnect resynchronisation through the providers' existing resync callbacks.
- Recovered candles are written to the local cache; live candle metadata is preserved when forwarded to the chart.
- Added unit tests for ordering, duplicates, invalid OHLC, gap detection, empty/unknown intervals, live gap repair, reconnect resync, out-of-order events, incomplete history and history request failures.
- GitHub Actions run #66 passed TypeScript, unit tests, production build and bundle upload for commit `80a5545356b9e719ec8d3508b4b4e82c24beb5a0`.

## Important limitations
- Recovery never invents candles. If the provider returns incomplete history or a request fails, the live candle is still forwarded and the recovery failure is logged; the missing range can remain unresolved.
- BiQuote and Kraken history limits constrain how far a single repair can reach (500 and 720 candles respectively).
- Gap detection is interval-based and not yet market-session-aware. Weekend/holiday closures and illiquid instruments can resemble gaps; session-aware stale/gap interpretation remains required.
- Reconnect behaviour is wired through both providers' resync callbacks, but full mocked SignalR/WebSocket reconnect and resubscription integration tests have not yet been added.

## Still required for Checkpoint 4
- Quote heartbeat and stale thresholds calibrated by market session.
- Mocked SignalR/WebSocket reconnect and resubscription integration tests.
- Cache integrity, quota exhaustion and storage failure tests.
- Browser/mobile network validation and real provider observation.
- Surface per-series quality reports and unresolved recovery state in the UI.
- Validate recovery behaviour with live provider data, including FX market closures and crypto continuous trading.

## Completion status
Partial implementation. Automated code checks pass, but Checkpoint 4 is not complete until the remaining integration, storage, market-session and live-device checks are implemented and tested.
