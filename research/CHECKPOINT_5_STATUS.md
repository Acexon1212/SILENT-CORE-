# Checkpoint 5 — Interactive chart terminal

## Implemented

- OpenAlgo Charts 2.7.5 widget mounted in the market terminal and connected to the unified BiQuote/Kraken market feed.
- Interactive chart symbol search is supplied by the feed's `searchSymbols` implementation; BiQuote symbol search and the explicitly supported Kraken spot pair list are queried separately.
- Instrument switching, timeframe switching, indicator picker, drawing rail, chart type controls, chart settings, chart objects, keyboard shortcuts and responsive mobile controls are provided by the chart widget.
- Custom quick watchlist remains available for one-tap symbol changes.
- Chart layout persistence uses a named namespace so the terminal does not collide with other OpenAlgo widgets on the same origin.
- Named chart workspaces and indicator templates are enabled through the OpenAlgo workspace repository backed by IndexedDB. Users can save, rename, duplicate and reopen chart layouts from the widget's Layouts control.
- Fullscreen chart control enabled.
- Chart time axis configured to Africa/Lagos.
- Live chart zoom is anchored to the right edge so the newest bar remains the visual focus during zoom.
- Multi-chart grid layouts (1x1, 1x2, 2x1, 2x2), active chart selection, cross-chart crosshair/viewport links and compact chart switching are implemented.
- Phone-sized touch devices use a 960 CSS-pixel compact grid threshold, so a landscape phone keeps one active chart full-size and switches between other charts with chart tabs rather than squeezing several charts side-by-side.
- Portrait phone chart height is increased to a responsive 56svh, bounded between 350px and 640px.
- Landscape phone mode hides the app brand header, duplicate page-level symbol/timeframe controls, workspace navigation, quote strip, watchlist and secondary analysis/footer panels. OpenAlgo's own mobile header and bottom Draw/Studies/Objects/More controls remain available; a compact feed/source status strip remains visible and the chart host flexes to the remaining viewport.

## Verification and boundaries

- Chart/workspace foundation was committed as `c6e0ac1396d5d2be6b04291910143e9e3bd44287`.
- Multi-chart desk and responsive styling are recorded in the subsequent Git history; latest phone layout source commit is `fafe98cab7428afc9324a0335a4809dc617aa2b7`.
- The latest implementation still requires TypeScript, unit test and production build verification, successful Pages deployment, and manual Android checks in portrait and landscape.
- Do not mark this checkpoint complete until the deployed version is observed on Android and touch gestures, internal chart controls, chart tabs, multi-chart restoration, named workspace save/restore and real-data loading are checked.
- Provider coverage is limited to the instruments actually returned by BiQuote and the supported Kraken spot pair map. A search result is not proof that every instrument has reliable historical and live data.
- Saved workspace documents are local to the browser's IndexedDB on that device/origin; they are not cloud-synchronised.
- Provider failures must remain visible; cached/stale candles must never be represented as live data.
- No broker execution, orders or account connections are enabled.
