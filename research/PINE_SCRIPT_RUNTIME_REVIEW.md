# Pine Script Runtime Review — SILENT CORE

Date: 2026-12-13

## Finding

Yes. SILENT CORE can offer a built-in Pine-style editor and run supported Pine Script source against its own chart data. The runtime is separate from TradingView's hosted runtime; it must be described as Pine Script compatibility, not as an official TradingView integration or perfect parity.

## Preferred candidate: LuxAlgo/PineTS

Repository: https://github.com/LuxAlgo/PineTS

- Browser/Node.js TypeScript runtime that transpiles and executes native Pine Script v5/v6 source.
- README lists 60+ technical-analysis functions, time-series state, live streaming, multi-timeframe requests, libraries and a strategy namespace.
- README/roadmap still lists full Pine Script v6 compatibility as a target. Some features can differ from TradingView and must be tested against a script corpus.
- v0.13.0 release observed on 2026-10-22; a recent repository commit was observed on 2026-11-13.
- The project also publishes a Vela chart integration (@luxalgo/vela-pinets). SILENT CORE uses OpenAlgo Charts, so we would write our own adapter from PineTS plot outputs to OpenAlgo line/area/histogram series.
- License: AGPL-3.0-only with a commercial licence option. If distributed/served under AGPL, comply with the licence's source-disclosure requirements. This is compatible with an intentionally open-source SILENT CORE only if the whole distribution is handled correctly. Do not assume the package is permissively licensed.

## Secondary candidate: hoox-sh/pyne-ts

Repository: https://github.com/hoox-sh/pyne-ts

- TypeScript port of the PYNE Pine language toolchain; supports parsing, unparsing, interpretation and JS compilation.
- Project states Python runtime is its source of truth and that it is not TradingView platform certification.
- Compatibility materials explicitly distinguish working, partial and residual features; a registered builtin name is not proof of identical hosted TradingView semantics.
- AGPL-3.0-or-later. Browser builds are available, but the distribution process uses Bun; the project is newer and has a much smaller public adoption signal than PineTS.
- Worth keeping in the evaluation set, but not the first integration target.

## Other repository search results

Searches also surfaced PineEngine, hasnocool/pine-script-interpreter, tradesdontlie/pinescript-compiler, pine-script-langium and related projects. These are useful research leads, but a parser/compiler alone is not a complete chart runtime. They should not be treated as drop-in equivalents until execution semantics, feature coverage, test corpus, licence and browser support are checked.

## Proposed SILENT CORE design

- Add a dedicated Pine Lab screen: script editor, script library, run/stop, output log, inputs, and saved scripts.
- Initially support user-created/pasted `.pine` files and the documented PineTS v5/v6 subset.
- Feed the engine only SILENT CORE's selected instrument/timeframe OHLCV data. This avoids dependence on PineTS's built-in Binance provider and keeps data provenance consistent with the chart.
- Run user scripts in a Web Worker with strict execution time, loop and memory limits. Do not run arbitrary JavaScript as "Pine".
- Disable untrusted remote library imports by default; require explicit review before a script can fetch external resources.
- Map numeric plot outputs to OpenAlgo custom series; implement fills/drawings only after their API mapping is tested.
- Report unsupported functions, missing history, request.security limitations and runtime errors rather than silently approximating.
- Start with indicator() scripts. Strategy scripts can be simulated/replayed in read-only mode only. No order routing, broker connection, webhooks or execution.
- Compare test scripts against TradingView for EMA, RSI, MACD, Bollinger Bands, crossover alerts, var/series history, request.security, arrays and line/label drawing before claiming support.

References:
- https://github.com/LuxAlgo/PineTS
- https://github.com/LuxAlgo/PineTS/releases
- https://github.com/hoox-sh/pyne-ts
- https://github.com/hoox-sh/pyne/blob/main/COMPATIBILITY.md
- https://www.tradingview.com/pine-script-docs/language/execution-model/
- https://marketcalls.github.io/openalgo-charts/docs/indicators/
