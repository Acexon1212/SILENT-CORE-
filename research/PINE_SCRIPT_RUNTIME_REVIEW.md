# Pine Script Runtime Review — SILENT CORE

Review date: 2026-12-13

## Finding

Yes. SILENT CORE can provide an in-app Pine editor and run supported Pine Script source against the app's own chart data. This would be a separate Pine-compatible runtime, not TradingView's hosted runtime. It must not be advertised as official TradingView integration or perfect parity.

## Preferred candidate: LuxAlgo/PineTS

Repository: https://github.com/LuxAlgo/PineTS

Current release checked: **v0.14.0**, published 2026-11-13. Release author/maintainer: **alexgrover**.

What the project currently advertises:
- Browser and Node.js TypeScript runtime that transpiles native Pine Script v5/v6 source.
- Native Pine Script v6 is marked experimental; full v6 API/language compatibility remains a continuing target. Compatibility must be established per feature, not inferred from the version header.
- 60+ technical-analysis functions, series/history semantics, `var` persistence, live-streaming recalculation, multi-timeframe `request.security()`, libraries, and a strategy namespace.
- Accepts user-supplied OHLCV arrays, so SILENT CORE can provide its own provider-specific candles rather than use PineTS's default Binance data source.
- `run()` exposes plotted output arrays to the host application. Those arrays can be translated into SILENT CORE chart series.
- The release also publishes an isolation-worker module. Its isolation/security properties still require review and testing; the presence of a worker bundle is not proof that arbitrary scripts are securely sandboxed.
- The project has a Vela chart integration (`@luxalgo/vela-pinets`) with a worker-engine option. SILENT CORE uses OpenAlgo Charts, so this is not a drop-in integration; we need our own chart adapter.

PineTS explicitly says it is independently developed and is not affiliated with, sponsored by, or endorsed by TradingView. Use the phrase “Pine Script-compatible runtime” in our app and documentation.

### Licence

PineTS is dual-licensed:
- AGPL-3.0 for free/open-source use.
- A separate commercial licence for projects that cannot comply with AGPL copyleft obligations.

Because SILENT CORE is intentionally public source, AGPL may be workable, but we must publish the corresponding source for the exact version we distribute/serve and preserve notices. Do not treat this package as MIT or Apache licensed. Do not adopt it until its licence obligations are accepted for the full app distribution model.

## Verified GitHub integration examples

### LuxAlgo/Vela-pinets — closest technical integration example

Repository: https://github.com/LuxAlgo/Vela-pinets

- An actual PineTS addon for LuxAlgo's Vela charting engine.
- Its README documents native Pine `indicator()` and `strategy()` source, an in-process engine (`PineEngine`) and a Web Worker engine (`PineWorkerEngine`).
- It maps Pine plots and strategy fills into Vela chart indicators.
- Repository metadata checked: TypeScript; 63 stars and 41 forks at review time; last push 2026-12-02.
- Its source is AGPL-3.0 because PineTS is AGPL. The Vela chart engine is not OpenAlgo Charts.

**What this proves:** a Pine runtime can be integrated with a browser chart and run off the main thread. **What it does not provide:** a drop-in OpenAlgo Charts plugin. SILENT CORE would still need a chart adapter for its own chart API.

### WalrusQuant/pinets-studio — real editor application example

Repository: https://github.com/WalrusQuant/pinets-studio

- Desktop application project by the WalrusQuant maintainer.
- Combines Monaco editor, Pine v5/v6 syntax tooling, local PineTS execution, candlestick charting, indicator overlays, local `.pine` script library, versions and run history.
- README describes plots, histograms, markers, horizontal lines and dynamic fills.
- It is an early development project, not a ready-made mobile app. The README says PineTS compatibility is incomplete, signed installers are not available, and a separate Pine documentation corpus is required for a complete clean build.
- Uses Tauri v2, SvelteKit and Lightweight Charts; not SILENT CORE's React/OpenAlgo stack.
- Project and bundled PineTS are AGPL-3.0-only. Review the complete source and obligations before reuse.

**What this proves:** the proposed Pine Lab editor/library/chart workflow is realistic. **What it does not provide:** an install-ready Android solution or complete TradingView compatibility.

### marketcalls/openalgo-pinets — OpenAlgo example, but not a general Pine interpreter

Repository: https://github.com/marketcalls/openalgo-pinets

This project looks relevant by name, but the code needs careful interpretation:
- It displays a Williams VIX Fix example using OpenAlgo market data and Lightweight Charts.
- The indicator file contains a custom class named `MockPineTS` that manually implements a small set of functions such as highest, lowest, SMA, standard deviation and plot.
- That is a hand-built indicator execution context, not a general parser/transpiler/runtime for arbitrary native Pine Script source.
- The last commits visible during review were in August 2025. A root LICENSE file was not found through the repository contents endpoint.
- It requires an OpenAlgo server/API key in its documented setup.

**Decision:** do not copy its code as a Pine engine. It may be useful only as a historical example of wiring an OpenAlgo data source to a chart.

### LuxAlgo/pinets-cli — useful execution reference

Repository: https://github.com/LuxAlgo/pinets-cli

- Command-line wrapper around PineTS; reads Pine source and emits structured JSON plot output.
- Useful as a reference for script input/output and possible automated compatibility fixtures.
- It is not an editor or mobile chart integration.
- Its package declares AGPL-3.0-or-later and an older PineTS dependency than the currently reviewed runtime.

## Secondary candidate: hoox-sh/pyne-ts

Repository: https://github.com/hoox-sh/pyne-ts

- TypeScript port of the PYNE Pine language toolchain; supports parsing, unparsing, interpreting and JS compilation.
- Project states Python runtime is its source of truth and explicitly says it is not TradingView platform certification.
- Compatibility materials distinguish working, partial and residual features; a registered builtin name is not proof of identical TradingView semantics.
- AGPL-3.0-or-later. Browser builds are available, but the project has a much smaller public adoption signal than PineTS.
- Keep it as a comparison candidate, not the first integration target.

## Other GitHub projects found

Searches also surfaced DelphiMan68/PineEngine, hasnocool/pine-script-interpreter, tradesdontlie/pinescript-compiler, koleharv/pinescript-langium and related projects. Some are parsers or compilers, not complete chart runtimes. A parser alone does not execute Pine's bar-by-bar series model or provide chart plots. None is currently a better first candidate than PineTS.

## Proposed SILENT CORE design

Create a separate **Pine Lab** screen:
- Script editor with create, paste, rename, save and delete controls.
- Local script library, inputs/properties panel, run/stop controls, output and error log.
- Indicator scripts can render supported outputs on the active OpenAlgo chart.
- The Pine engine receives the selected provider's OHLCV bars from SILENT CORE. Never silently switch its source to PineTS's built-in Binance provider.
- Execute scripts off the main UI thread. Enforce execution deadlines and resource limits; do not run arbitrary JavaScript as Pine.
- Disable untrusted remote imports by default. Inspect library imports and external data requests before enabling them.
- Convert `plot()` output arrays to OpenAlgo chart series. Implement fills, labels, lines, alerts and strategy visualisation only after each API mapping has tests.
- Clearly report unsupported functions, history limits, request.security gaps, runtime errors and compatibility caveats. Never silently approximate unsupported behaviour.
- Start with `indicator()` scripts. Strategy scripts may run in historical replay / paper simulation only. No order routing, broker integration, webhook execution or live trades.

## Compatibility test gate

Before describing a script as supported, test it against known TradingView outputs:
1. EMA, SMA, RSI, MACD and Bollinger Bands.
2. Crossover/crossunder, `na`, `var`, series history and bar-state behaviour.
3. `request.security()` across multiple timeframes.
4. Arrays, loops, user-defined functions and script inputs.
5. Plot styles, fills, line/label drawings and alert conditions.
6. Strategy calculations separately, including assumptions around fills, fees and slippage.

Record test results by feature and Pine version. Do not use broad “fully compatible” wording without a complete verified test suite.

References:
- https://github.com/LuxAlgo/PineTS
- https://github.com/LuxAlgo/PineTS/releases/tag/v0.14.0
- https://docs.luxalgo.com/developers/pinets
- https://github.com/LuxAlgo/Vela-pinets
- https://github.com/WalrusQuant/pinets-studio
- https://github.com/marketcalls/openalgo-pinets
- https://github.com/LuxAlgo/pinets-cli
- https://github.com/hoox-sh/pyne-ts
- https://github.com/hoox-sh/pyne/blob/main/COMPATIBILITY.md
- https://www.tradingview.com/pine-script-docs/language/execution-model/
- https://marketcalls.github.io/openalgo-charts/docs/indicators/

## Integration addendum — 2026-12-13

The SILENT CORE implementation pins the npm-published `pinets@0.13.1` package and includes its AGPL-3.0-only licence text. Although a v0.14.0 GitHub release tag exists, the npm registry package metadata still identifies 0.13.1 as the published version; do not claim that v0.14.0 is installed from npm until registry metadata confirms it.

Checkpoint 9 currently executes indicator-only scripts in a disposable Web Worker using provider candles supplied by SILENT CORE. The worker is a responsiveness/termination boundary, not a hardened security sandbox. It does not yet draw Pine outputs on the chart. The app explicitly blocks external imports, `request.*`, and strategies in this first stage.
