# Checkpoint 4 — Market-data engine

## Implemented in this slice
- Added OHLC candle validation: finite positive prices, valid high/low envelope and positive timestamps.
- Added deterministic timestamp sorting and duplicate timestamp removal.
- Added timeframe-aware missing-interval detection for 1m, 5m, 15m, 30m, 1h, 4h and 1d.
- Added per-series quality reports: received, accepted, rejected, duplicates, missing intervals, latest candle age and GOOD/CHECK/POOR/EMPTY classification.
- Integrated sanitisation into the multi-provider history path before bars are returned to the chart.
- Added automated tests for ordering, duplicates, invalid OHLC, gap detection and empty/unknown intervals.

## Important limitation
Gap detection identifies missing intervals; it does not fabricate candles or yet repair gaps by fetching targeted history ranges. Candle age must be interpreted against the instrument's market session; a closed FX/CFD market should not be classified as a failed live feed solely because no new candle has formed.

## Still required for Checkpoint 4
- Provider-specific targeted history repair.
- Quote heartbeat and stale thresholds calibrated by market session.
- Reconnect/resubscribe integration tests with mocked SignalR.
- Cache integrity and quota handling tests.
- Browser/mobile network validation and real provider observation.
- Surface per-series quality reports in the UI.

## Completion status
Partial implementation. Do not mark Checkpoint 4 complete until remaining items are implemented and tested.
