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

## Secondary candidate: hoox-sh/pyne-ts

Repository: https://github.com/hoox-sh/pyne-ts

- TypeScript port of the PYNE Pine language toolchain; supports parsing, unparsing, interpreting and JS compilation.
- Project states Python runtime is its source of truth and explicitly says it is not TradingView platform certification.
- Compatibility materials distinguish working, partial and residual features; a registered builtin name is not proof of identical TradingView semantics.
- AGPL-3.0-or-later. Browser builds are available, but the project is newer and has a much smaller public adoption signal than PineTS.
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
- https://github.com/hoox-sh/pyne-ts
- https://github.com/hoox-sh/pyne/blob/main/COMPATIBILITY.md
- https://www.tradingview.com/pine-script-docs/language/execution-model/
- https://marketcalls.github.io/openalgo-charts/docs/indicators/
