# Checkpoint 8 — Dynamic Market Catalogue and Controlled Scanner

## Implemented in this revision
- Replaced the seven-symbol-only scanner universe with a BiQuote catalogue request using `/api/symbols?quotedWithinDays=7`.
- Catalogue parsing accepts the documented array-style response and common `items` / `symbols` wrappers; malformed entries are ignored rather than guessed.
- Classifies catalogue candidates into FX, crypto, metals, commodities, energy, indices and stocks using provider asset type plus symbol/description text. This is a browsing classification, not proof of feed availability.
- Added searchable catalogue UI with provider/name/type context and multi-select scan universe.
- Scan universe is explicitly capped at 12 selected instruments. Existing seven quick-list symbols remain the default selection.
- Each selected instrument is scanned through the existing provider router with independent 4H, 1H, 15M and 5M OHLC requests. Failed or unsupported histories remain DATA ERROR / WAIT; no synthetic data is created.
- Scanner refresh interval reduced to 3 minutes; catalogue refreshes every 10 minutes. Manual SCAN NOW remains available.
- Provider metadata is preserved in scan rows instead of inferring provider solely from asset class.

## Important boundaries
- The catalogue endpoint is a recent-quote discovery catalogue, not a guarantee of live quotes at this instant or historical coverage on every timeframe.
- The currently configured Kraken routing still supports only BTCUSD, ETHUSD and SOLUSD. Additional crypto instruments discovered in BiQuote are treated as BiQuote candidates unless provider routing is explicitly expanded and verified.
- Kraken's complete AssetPairs catalogue is not yet integrated into this UI; do not label the current list as all Kraken markets.
- Instrument classifications are heuristic because provider metadata categories may vary. Confirm the instrument and source before analysis.
- Scan selection cap is 12 to control provider load. It does not mean the provider only offers 12 instruments.
- Evidence agreement is not win probability or a backtested edge. ALIGNED is not an entry instruction.

## Verification still required
- Typecheck, tests, production build and Pages deployment for the exact commit.
- Verify BiQuote catalogue response shape and CORS behavior from a real browser session.
- Verify representative symbols across each category, including history availability for all four scanner timeframes.
- Verify Android catalogue search, selection cap, filtering, refresh and OPEN CHART behavior.
- Physical Android validation remains a user-side checkpoint; CI cannot prove device behavior.

## Exit criteria
- Exact commit passes typecheck, unit tests and production build.
- Pages deployment succeeds for that exact commit.
- User confirms the catalogue loads and selected instruments behave correctly on Android.
