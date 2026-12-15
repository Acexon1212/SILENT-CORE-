# Research Lab live analysis report interface

## Implemented

- Added `public.market_analysis_reports` with RLS enabled and authenticated owner-only SELECT/INSERT policies.
- Added private report persistence with an idempotency key and JSON evidence payload.
- Research Lab now contains a Live Analysis Report Archive separate from the historical EMA research experiment.
- Reports are written only when the selected preset has a confluence result, a ready daily/weekly pivot map, and an execution result from provider-confirmed closed candles.
- Both WAIT outcomes and qualified SIGNAL outcomes are retained. No placeholder reports are seeded.
- The report UI reads the latest 50 reports under the signed-in user's RLS scope and displays symbol, preset, execution timeframe, state, direction, stage, reason and full JSON evidence.

## Acceptance still pending

- The migration and table are applied, but the table currently has zero report rows.
- The UI and writer must deploy, then a real authenticated browser session must generate and save its first report.
- Confirm that the report appears after a refresh and that another authenticated user cannot read it.
- This is the live pivot-analysis report archive. It does not yet consume SILENT-PATTERN-AI's separate historical detector replay/report format; that adapter remains a distinct integration task.
