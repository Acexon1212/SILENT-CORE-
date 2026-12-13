# Checkpoint 8 — Market Scanner

## Implemented
- Dedicated Market Scanner workspace.
- Scans exactly the seven configured symbols: EURUSD, GBPUSD, USDJPY, XAUUSD, BTCUSD, ETHUSD and SOLUSD.
- Existing provider router: BiQuote for FX/metals and Kraken Spot for the configured crypto pairs.
- Independent 4H, 1H, 15M and 5M OHLC histories per symbol, evaluated by the Checkpoint 7 confluence engine.
- Two instruments scanned concurrently to limit bursts of history requests.
- Automatic 60-second refresh; interactive market and state/direction filters.
- Only fully qualified ALIGNED directional rows are ranked by evidence agreement. Incomplete histories and errors remain WAIT.
- OPEN CHART switches the terminal to the selected instrument.
- Provider, timeframe states, evidence agreement and scan timestamp are shown. Read-only; no orders.

## Interpretation and coverage limits
- Universe is limited to the seven configured symbols, not every instrument offered by either provider.
- Evidence agreement is not win probability or a backtested edge. ALIGNED is not an entry instruction.
- Provider history failures are shown as data errors and never converted into synthetic candles or directional signals.
- Physical Android layout, per-symbol provider availability, scan duration/rate limits and refresh behavior still require manual validation.

## Exit criteria
- Latest commit passes typecheck, unit tests and production build.
- Pages deployment succeeds for that exact commit.
- User confirms scanner works on Android, filters work, supported instruments populate, OPEN CHART changes symbol, and failures remain WAIT.
