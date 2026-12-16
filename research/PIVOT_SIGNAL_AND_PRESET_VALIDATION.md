# Pivot reaction and multi-timeframe preset validation

## Implemented

- Classic intraday preset: 1H context, 15M structure and 5M execution.
- Fast/scalping preset: selectable 1H or 15M context and 5M or 1M execution.
- Slower intraday preset: selectable 1D or 4H context and 30M or 15M setup.
- Each selected frame requests provider-confirmed closed BiQuote candles independently with no-cache history requests and a 15-second timeout.
- Every selected frame requires a GOOD quality report, zero reported gaps/rejections/duplicates, explicit provider close evidence, at least 52 candles, and a timeframe-specific freshness limit.
- Missing, stale, malformed or timed-out frames remain WAIT with a frame-specific reason. Presets do not silently substitute another timeframe.
- The directional meter is now driven by the qualified pivot-reaction signal, not by MTF alignment alone.
- Daily and weekly classic pivot levels are derived from completed daily provider candles. Weekly source coverage must meet a minimum candle count (5 for FX/metals, 7 for BTC/ETH/SOL).
- The pivot reaction engine evaluates closed-candle pivot arrival, bounce rejection, breakout followed by retest, momentum agreement when available, volume only when semantics are verified, and a two-target trade plan with stop geometry and a minimum 1:1 TP1 reward/risk.
- A signal is emitted only after a complete plan is formed. Entry, TP1, TP2 and SL are shown together. Otherwise the engine returns WAIT and a named stage/reason.
- No broker execution, order submission, position sizing or strategy backtest is added by this workflow.

## Automated regression coverage

- Each of the three presets is tested for missing or stale selected-frame history.
- Pivot reaction tests cover missing history, stale history, unclosed bars, missing higher-timeframe bias, no pivot arrival, confirmed bounce with a complete plan, unverified volume exclusion, and breakout/retest qualification.
- Pivot-map tests cover prior completed UTC periods and rejection of incomplete weekly source candles.

## Live acceptance status

Automated fixtures prove the gating logic; they do not prove live provider availability. The app now runs the actual BiQuote requests for the selected preset and displays each timeframe's current readiness and rejection reason. Real-time acceptance still requires opening the deployed app and confirming that each of the three presets receives fresh history for the selected instrument. If BiQuote does not supply a required timeframe, that preset must remain WAIT.

## Pivot calculation convention

The current pivot map uses UTC calendar days and UTC Monday-to-Sunday weeks. This is explicit and deterministic, but it is not necessarily identical to a broker's New York FX rollover or an exchange-specific session. Session-calendar alignment remains a separate validation item before treating daily/weekly levels as authoritative for every market.

## Style-aware pivot and confluence update

The original daily/weekly-only pivot input is no longer permitted to act as the sole operative trigger for a fast setup.

- The live map now requests independent provider-confirmed closed bars for 1m, 5m, 15m, 30m, 1h and 4h. Each available interval produces Classic, Fibonacci, Camarilla, Woodie and DeMark levels.
- Current operative pivot source is 15m for Classic Intraday; 5m for Fast/Scalping when the execution bar is 1m, switching to 15m when the scalp execution bar is 5m; and 4h for Slower Intraday. The operative timeframe must independently pass history depth, candle-quality and freshness checks.
- Daily and weekly pivots remain separate context/target references. Other archived intraday periods contribute confluence but cannot substitute for the selected operative set.
- Pivot reactions require operative-period level arrival and closed-candle bounce or breakout-retest confirmation. The reaction score allocates 80 points to the five closed-candle components (excursion, rejection, failed-extension reclaim, commitment and candle efficiency); up to 20 additional points come from distinct operative pivot families, supporting other intraday periods, and daily/weekly context. The default qualification threshold is 55/100. This is a transparent heuristic, not a probability or measured win rate.
- Daily/weekly and all other periods can provide distinct forward targets, but duplicate prices are de-duplicated before target selection.
- UTC day/week boundaries are still explicit research conventions, not validated FX rollover or exchange calendars.

This update requires fresh provider acceptance on each selected market and preset. Optional missing periods are shown as unavailable and do not silently become operative substitutes.
