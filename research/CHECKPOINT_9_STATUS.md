# Checkpoint 9 — Pine Lab Runtime Integration

## Implemented in this revision
- Added the published `pinets@0.13.1` runtime dependency. The newer v0.14.0 GitHub release tag is not yet reflected as the current npm package version, so the application pins the registry-published release rather than assuming the tag is installable from npm.
- Added the upstream AGPL-3.0 license text under `licenses/PineTS-AGPL-3.0.txt` and visible upstream/source links in Pine Lab.
- Added a disposable Web Worker that receives candles fetched by SILENT CORE's active feed. It never calls PineTS's built-in Binance provider.
- Converts SILENT CORE UTC-second candle timestamps to PineTS millisecond timestamps.
- Preserves unavailable provider volume as `NaN`; it does not manufacture volume.
- Added a source policy: version directive required (v5/v6), indicator() only, no strategy(), no external imports, no request.* namespace, and a 20,000-character source limit.
- Added a 500-bar execution cap, a 30-valid-candle minimum, and a 10-second host timeout that terminates the worker.
- Pine Lab now runs an indicator and reports computed plot names/latest finite values, runtime warnings and locally captured alert counts. Alert events are not sent to external services.
- Added an OpenAlgo chart adapter: `overlay=true` plots attach to the primary price pane; default `overlay=false` plots attach to a dedicated indicator pane. Previous Pine output series are removed before replacement, and null/warmup values remain chart gaps.
- Chart attachment is guarded by the active chart cell, symbol and timeframe still matching the run request. Symbol/timeframe changes clear Pine output series.
- Added unit tests for source restrictions and a runtime test using deterministic OHLCV fixtures.

## Critical limitations
- The worker improves responsiveness and provides a termination boundary; it is **not a hardened security sandbox**. Users should only run Pine source they trust.
- Chart rendering currently maps Pine `plot()` outputs to simple line series. Histogram/columns, fills, shapes, labels, line/box drawings, script plot colours/widths and full TradingView plot-style parity are not implemented yet.
- No saved script library, rename/delete, inputs/properties editor, automatic live recalculation, fills/labels/line drawings, alert delivery or strategy simulation yet.
- `request.*` and external library imports are blocked; multi-timeframe scripts are not supported.
- Pine v6 support is not full TradingView parity. Compatibility must be verified feature by feature.
- PineTS is independent software, not official TradingView software or an endorsed integration.
- PineTS 0.13.1 is AGPL-3.0-only. The repository includes its license and exposes the source link. Any change in how SILENT CORE is distributed or hosted needs a fresh licence-obligation review.

## Verification still required
- TypeScript, all tests and production build passed for implementation commit `4f9c9cbeba2172a7c7b49acbe94a809944282552`.
- GitHub Pages deployment succeeded for that exact implementation commit (workflow run `49116514348`).
- Real browser test on Android: run the default EMA sample using a symbol/timeframe that returns enough valid BiQuote candles; verify a finite plot output and timeout/stop behavior.
- Verify the worker bundle loads correctly under the installed PWA service worker.
- Physical Android validation remains outstanding: run the default EMA sample on a BiQuote symbol/timeframe with sufficient history, confirm the line appears on the right pane, switch symbol/timeframe, stop a long run and reopen the installed PWA.
- Test Pine v6 feature compatibility beyond the basic sample; current runtime support is not full parity.

## Exit criteria
- CI typecheck, runtime/policy tests and production build pass.
- Exact commit deploys successfully.
- Android test confirms a real provider-backed script execution.
- Chart overlay adapter has separate tests for price-pane and oscillator-pane outputs, data alignment and cleanup.
