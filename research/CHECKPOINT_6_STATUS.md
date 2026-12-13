# Checkpoint 6 — Indicator and institutional analysis system

## Implemented
- Core technical calculations: SMA, EMA, RSI, MACD, Bollinger Bands, ATR, VWAP, OBV, Stochastic, CCI, Williams %R, MFI, Donchian, Keltner and Ichimoku.
- Institutional calculations: confirmed BOS/CHoCH, internal/swing pivots, HH/HL/LH/LL, strong/weak swing levels, FVG, inverse FVG, BPR, order blocks, EQH/EQL, liquidity sweeps, displacement candles, OTE, Premium/Discount, UTC session highs/lows, and previous day/week/month levels.
- Chart-native studies register in the OpenAlgo indicator picker and draw markers, labels, lines and zones on the selected chart.
- The analysis readout refreshes against selected-provider OHLC history and displays event counts and selected technical values.
- Added tests for inverse FVG confirmation, displacement, OTE, session aggregation, previous-period levels, advanced snapshot fields, and BPR overlap/mitigation.

## Verification
- Latest verification run: GitHub Actions run 188, commit `bf599f056bbfe3c77aade107acb41e235c697443`.
- TypeScript, unit tests and production build: passed.
- Pages deployment for this exact commit: pending at the time this status file was written.
- Manual Android validation of the newly added advanced overlays: pending.

## Interpretation and data boundaries
- These are deterministic price-action calculations from provider OHLC candles; they do not prove the presence of institutional orders.
- VWAP/OBV/MFI depend on the volume field supplied by the selected provider. Volume quality varies by market and source.
- Session windows currently use configurable UTC hours and do not automatically apply regional daylight-saving changes.
- Previous-period levels require bars covering the relevant periods; limited provider history can make them incomplete.
- SMC terms have differing definitions across traders and scripts. The implementation's pivot, break, gap, mitigation and displacement rules are explicit code definitions, not universal standards.

## Exit criteria
Do not mark checkpoint 6 complete until the latest deployment succeeds and the user confirms that the advanced chart overlays render and respond correctly on the Android device. Then proceed to checkpoint 7 — unified multi-timeframe analysis and confluence engine.
