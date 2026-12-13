# Checkpoint 5 — Interactive chart terminal

## Implemented

- OpenAlgo Charts 2.7.5 widget mounted in the market terminal and connected to the unified BiQuote/Kraken market feed.
- Interactive chart symbol search is supplied by the feed's `searchSymbols` implementation; BiQuote symbol search and the explicitly supported Kraken spot pair list are queried separately.
- Instrument switching, timeframe switching, indicator picker, drawing rail, chart type controls, chart settings, chart objects, keyboard shortcuts and responsive mobile controls are provided by the chart widget.
- Custom quick watchlist remains available for one-tap symbol changes.
- Chart layout persistence uses a named namespace so the terminal does not collide with other OpenAlgo widgets on the same origin.
- Named chart workspaces and indicator templates are now enabled through the OpenAlgo workspace repository backed by IndexedDB. Users can save, rename, duplicate and reopen chart layouts from the widget's Layouts control.
- Fullscreen chart control enabled.
- Chart time axis configured to Africa/Lagos.
- Live chart zoom is anchored to the right edge so the newest bar remains the visual focus during zoom.
- Workspace storage and market feed are closed during component teardown.

## Verification and boundaries

- Source change committed as `c6e0ac1396d5d2be6b04291910143e9e3bd44287`.
- GitHub Actions verification and Pages deployment were triggered for this commit; see the run linked from the repository Actions tab.
- This checkpoint is not marked complete until TypeScript, tests and production build pass, the deployed version is observed on Android, and chart interaction is manually checked.
- Provider coverage is limited to the instruments actually returned by BiQuote and the supported Kraken pair map. A search result is not proof that every instrument has reliable historical and live data.
- Saved workspace documents are local to the browser's IndexedDB on that device/origin; they are not cloud-synchronised.
- Multi-chart grid layouts, cross-chart synchronisation and full device/browser testing remain future work.
- No broker execution, orders or account connections are enabled.
