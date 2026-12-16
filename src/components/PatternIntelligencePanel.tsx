import { useCallback, useEffect, useMemo, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { CandleInterval } from '../feeds/biquote';

const PATTERN_API_URL = 'https://silent-pattern-ai-api.onrender.com';
const PIVOT_FAMILIES = ['CLASSIC', 'FIBONACCI', 'CAMARILLA', 'WOODIE', 'DEMARK'];
const PIVOT_LEVEL_ORDER = ['P', 'S1', 'R1', 'S2', 'R2', 'S3', 'R3', 'S4', 'R4'];

type TradingStyle = 'CLASSIC_INTRADAY' | 'FAST_SCALPING' | 'SLOWER_INTRADAY';
type PivotLevel = { period?: string; family: string; level: string; price: number };
type TradePlan = {
  status?: string; direction?: string; entry?: number; tp1?: number; tp2?: number; sl?: number;
  risk_reward_1?: number; risk_reward_2?: number; reason?: string; note?: string;
  signal_qualification?: string; pivot_primary_period?: string; pivot_confluence_score?: number;
};
type Pattern = { type?: string; name?: string; direction?: string; status?: string; confirmed_at?: string; evidence?: string[]; trade_plan?: TradePlan | null };
type ScanResult = {
  status?: string; symbol?: string; candle_count?: number; provider?: string; last_closed_at?: string;
  age_seconds?: number; reasons?: string[]; patterns?: Pattern[]; pivot_levels?: PivotLevel[];
  timeframe_status?: Record<string, { available?: boolean; candle_count?: number; stale?: boolean; error?: string }>;
  pivot_primary_timeframe?: string; pivot_score?: { score?: number; state?: string; methodology?: string };
  pattern_signal?: { position?: string; reason?: string; qualified_patterns?: string[]; ignored_unvalidated_count?: number };
  trade_plan?: TradePlan;
};
type ScanRow = { symbol: string; result: ScanResult | null; error: string | null };
type JournalStatus = 'OPEN' | 'MISSED' | 'TAKEN' | 'DISMISSED';
type JournalEntry = {
  id: string; symbol: string; timeframe: string; direction: string; setup: string;
  entry: number; tp1: number; tp2: number; sl: number; triggerAt: number; capturedAt: number;
  status: JournalStatus;
};
type PivotSignalLike = {
  state?: string; direction?: string; stage?: string; reason?: string;
  setup?: { type?: string; triggerTime?: number } | null;
  plan?: { entry?: number; tp1?: number; tp2?: number; sl?: number } | null;
};

type Props = {
  client: SupabaseClient;
  userId: string | null;
  symbol: string;
  symbols: string[];
  tradingStyle: TradingStyle;
  executionTimeframe: string;
  pivotSignal: unknown;
  prepareHistory: (symbol: string, frames: readonly CandleInterval[]) => Promise<unknown>;
  feedReady: boolean;
  active: boolean;
  onSelectSymbol: (symbol: string) => void;
};

function price(value: unknown): string {
  return typeof value === 'number' && Number.isFinite(value)
    ? value.toLocaleString('en-US', { maximumSignificantDigits: 9 }) : '—';
}
function time(value: unknown): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return new Date(value * 1000).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' });
}
function entryValues(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function PatternIntelligencePanel({
  client, userId, symbol, symbols, tradingStyle, executionTimeframe, pivotSignal, prepareHistory, feedReady, active, onSelectSymbol,
}: Props) {
  const [scanRows, setScanRows] = useState<ScanRow[]>([]);
  const [scanBusy, setScanBusy] = useState(false);
  const [scanProgress, setScanProgress] = useState('');
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanUpdatedAt, setScanUpdatedAt] = useState<number | null>(null);
  const [selectedPivotPeriod, setSelectedPivotPeriod] = useState('OPERATIVE');
  const [journal, setJournal] = useState<JournalEntry[]>([]);
  const [loadedJournalKey, setLoadedJournalKey] = useState<string | null>(null);
  const [journalFilter, setJournalFilter] = useState<'OPEN' | 'MISSED' | 'TAKEN' | 'ALL'>('OPEN');

  const journalKey = 'silent-core-signal-journal:' + (userId || 'device');

  useEffect(() => {
    setLoadedJournalKey(null);
    try {
      const stored = window.localStorage.getItem(journalKey);
      const parsed = stored ? JSON.parse(stored) : [];
      const safe = Array.isArray(parsed) ? parsed.filter((item) =>
        item && typeof item.id === 'string' && typeof item.symbol === 'string' &&
        ['OPEN', 'MISSED', 'TAKEN', 'DISMISSED'].includes(item.status)
      ).slice(0, 100) as JournalEntry[] : [];
      setJournal(safe);
    } catch {
      setJournal([]);
    }
    setLoadedJournalKey(journalKey);
  }, [journalKey]);

  useEffect(() => {
    if (loadedJournalKey !== journalKey) return;
    try { window.localStorage.setItem(journalKey, JSON.stringify(journal.slice(0, 100))); }
    catch { /* The on-screen journal still works for this session if storage is unavailable. */ }
  }, [journal, journalKey, loadedJournalKey]);

  useEffect(() => {
    if (loadedJournalKey !== journalKey) return;
    const signal = pivotSignal as PivotSignalLike | null;
    const plan = signal?.plan;
    const triggerAt = signal?.setup?.triggerTime;
    if (signal?.state !== 'SIGNAL' || !signal.setup || !entryValues(triggerAt) ||
        !plan || ![plan.entry, plan.tp1, plan.tp2, plan.sl].every(entryValues)) return;
    const id = [userId || 'device', symbol, executionTimeframe, triggerAt].join('|');
    setJournal((current) => {
      if (current.some((item) => item.id === id)) return current;
      const event: JournalEntry = {
        id, symbol, timeframe: executionTimeframe, direction: signal.direction || 'neutral',
        setup: signal.setup?.type || 'PIVOT_REACTION',
        entry: plan.entry as number, tp1: plan.tp1 as number, tp2: plan.tp2 as number,
        sl: plan.sl as number, triggerAt, capturedAt: Date.now(), status: 'OPEN',
      };
      return [event, ...current].slice(0, 100);
    });
  }, [pivotSignal, symbol, executionTimeframe, userId, loadedJournalKey, journalKey]);

  const runScan = useCallback(async () => {
    if (!userId) {
      setScanError('Sign in to SILENT CORE to scan your private, verified candle archive.');
      return;
    }
    setScanBusy(true);
    setScanError(null);
    setScanRows([]);
    setScanProgress('Authenticating with the current SILENT CORE session…');
    try {
      const sessionResult = await client.auth.getSession();
      if (sessionResult.error) throw sessionResult.error;
      const token = sessionResult.data.session?.access_token;
      if (!token) throw new Error('Your SILENT CORE session has expired. Sign in again.');
      const selected = [...new Set(symbols.map((item) => item.trim().toUpperCase()).filter(Boolean))].slice(0, 12);
      const universe = selected.includes(symbol.toUpperCase()) || selected.length >= 12
        ? selected : [symbol.toUpperCase(), ...selected];
      if (!universe.length) throw new Error('Choose at least one market in the SILENT CORE market scanner.');
      const timeframe = tradingStyle === 'FAST_SCALPING' ? '1m'
        : tradingStyle === 'SLOWER_INTRADAY' ? '30m' : '5m';
      const archiveFrames: CandleInterval[] = tradingStyle === 'FAST_SCALPING'
        ? ['15m', '5m', '1m', '1d']
        : tradingStyle === 'SLOWER_INTRADAY'
          ? ['1d', '4h', '30m']
          : ['1h', '15m', '5m', '1d'];
      const allRows: ScanRow[] = [];
      for (let index = 0; index < universe.length; index += 2) {
        const batch = universe.slice(index, index + 2);
        setScanProgress('Scanning ' + Math.min(index + batch.length, universe.length) + ' of ' + universe.length + ' markets…');
        const batchRows = await Promise.all(batch.map(async (market): Promise<ScanRow> => {
          try {
            setScanProgress('Refreshing ' + market + ' closed candles and scanning…');
            const archive = await prepareHistory(market, archiveFrames);
            const response = await fetch(PATTERN_API_URL + '/v1/scan', {
              method: 'POST',
              headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
              body: JSON.stringify({ symbol: market, timeframe, trading_style: tradingStyle, limit: 500 }),
            });
            const body = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(body.detail || ('Pattern service returned HTTP ' + response.status + '.'));
            const responseResult = body as ScanResult;
            if (Array.isArray(archive) && archive.length) {
              const counts = archive as Array<{ timeframe: string; candles: number }>;
              responseResult.reasons = [
                ...(responseResult.reasons ?? []),
                'Core archive prepared: ' + counts.map((item) => item.timeframe.toUpperCase() + ' ' + item.candles).join(' · ') + ' closed candles.',
              ];
            }
            return { symbol: market, result: responseResult, error: null };
          } catch (error) {
            return { symbol: market, result: null, error: error instanceof Error ? error.message : 'Pattern scan failed.' };
          }
        }));
        allRows.push(...batchRows);
        setScanRows([...allRows]);
      }
      setScanUpdatedAt(Date.now());
      setScanProgress('Finished ' + universe.length + ' selected markets.');
    } catch (error) {
      setScanError(error instanceof Error ? error.message : 'Could not run the pattern scan.');
      setScanProgress('');
    } finally {
      setScanBusy(false);
    }
  }, [client, userId, symbol, symbols, tradingStyle, prepareHistory]);

  useEffect(() => {
    if (active && userId && feedReady) void runScan();
  }, [active, userId, feedReady, runScan]);

  const activeResult = scanRows.find((row) => row.symbol === symbol)?.result ?? null;
  const activeScanError = scanRows.find((row) => row.symbol === symbol)?.error ?? null;
  const pivotLevels = activeResult?.pivot_levels ?? [];
  const periods = useMemo(() => {
    const values = [...new Set(pivotLevels.map((item) => item.period).filter((item): item is string => Boolean(item)))];
    const order = ['INTRADAY_1M', 'INTRADAY_5M', 'INTRADAY_15M', 'INTRADAY_30M', 'INTRADAY_1H', 'INTRADAY_4H', 'DAILY', 'WEEKLY'];
    return values.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  }, [activeResult]);
  const operativePeriod = activeResult?.pivot_primary_timeframe
    ? 'INTRADAY_' + activeResult.pivot_primary_timeframe.toUpperCase() : '';
  const displayedPeriod = selectedPivotPeriod === 'OPERATIVE' ? operativePeriod
    : periods.includes(selectedPivotPeriod) ? selectedPivotPeriod : operativePeriod;
  const displayedLevels = pivotLevels.filter((level) => level.period === displayedPeriod);
  const filteredJournal = journal.filter((item) => journalFilter === 'ALL'
    ? item.status !== 'DISMISSED' : item.status === journalFilter);

  function updateJournal(id: string, status: JournalStatus) {
    setJournal((current) => current.map((item) => item.id === id ? { ...item, status } : item));
  }

  const live = pivotSignal as PivotSignalLike | null;
  const livePlan = live?.plan;
  const livePlanReady = live?.state === 'SIGNAL' && livePlan &&
    [livePlan.entry, livePlan.tp1, livePlan.tp2, livePlan.sl].every(entryValues);

  return (
    <section className="workspace-panel pattern-desk" hidden={!active}>
      <div className="pattern-desk-hero">
        <div>
          <span className="eyebrow">SILENT CORE · INTEGRATED PATTERN ENGINE</span>
          <h1>Signal Intelligence<span className="accent">.</span></h1>
          <p>One market catalogue, one account, one verified candle archive. Pattern analysis runs as a Core module.</p>
        </div>
        <div className="pattern-desk-live-state">
          <span className={livePlanReady ? 'pattern-live-indicator active' : 'pattern-live-indicator'}></span>
          <strong>{livePlanReady ? 'CORE SIGNAL CONFIRMED' : 'WAIT / NO QUALIFIED CORE SIGNAL'}</strong>
          <small>{symbol} · {executionTimeframe.toUpperCase()} · {live?.stage || 'AWAITING EVIDENCE'}</small>
        </div>
      </div>

      <div className="pattern-desk-grid">
        <article className="pattern-desk-panel pattern-primary-panel">
          <div className="pattern-desk-heading">
            <div><span className="eyebrow">LIVE CORE PIVOT REACTION</span><h2>{symbol} · {executionTimeframe.toUpperCase()}</h2></div>
            <span className={'pattern-state ' + (livePlanReady ? 'is-live' : 'is-wait')}>{live?.state || 'WAIT'}</span>
          </div>
          <p className="pattern-desk-copy">{live?.reason || 'Waiting for verified closed-candle context, an operative pivot reaction and valid risk geometry.'}</p>
          <div className="pattern-plan-levels">
            <div><span>ENTRY</span><strong>{livePlanReady ? price(livePlan?.entry) : '—'}</strong></div>
            <div><span>TAKE PROFIT 1</span><strong>{livePlanReady ? price(livePlan?.tp1) : '—'}</strong></div>
            <div><span>TAKE PROFIT 2</span><strong>{livePlanReady ? price(livePlan?.tp2) : '—'}</strong></div>
            <div><span>STOP LOSS</span><strong>{livePlanReady ? price(livePlan?.sl) : '—'}</strong></div>
          </div>
          <small className="pattern-disclaimer">Core pivot reactions use closed provider candles. These are analytical levels, never orders. A WAIT state is not a failed scan.</small>
        </article>
        <article className="pattern-desk-panel">
          <div className="pattern-desk-heading"><div><span className="eyebrow">PATTERN ENGINE STATUS</span><h2>Validation gate</h2></div><span className="pattern-state is-wait">{activeResult?.pattern_signal?.position || 'WAIT'}</span></div>
          <div className="pattern-validation-metrics">
            <span>Closed candles <b>{activeResult?.candle_count ?? '—'}</b></span>
            <span>Detected families <b>{activeResult?.patterns?.length ?? '—'}</b></span>
            <span>Qualified families <b>{activeResult?.pattern_signal?.qualified_patterns?.length ?? 0}</b></span>
            <span>Pivot score <b>{typeof activeResult?.pivot_score?.score === 'number' ? Math.round(activeResult.pivot_score.score) + '/100' : '—'}</b></span>
          </div>
          <p className="pattern-desk-copy">{activeResult?.pattern_signal?.reason || activeScanError ||
            'The pattern engine is waiting for a scan from your authenticated Core archive.'}</p>
          <p className="pattern-disclaimer">A detector hit is not sufficient to qualify a BUY or SELL. A pattern family must pass the cost-aware out-of-sample strategy backtest gate before it can be called validated; detections and candidate levels remain provisional until then.</p>
        </article>
      </div>

      <article className="pattern-desk-panel pattern-universe-panel">
        <div className="pattern-desk-heading">
          <div><span className="eyebrow">SHARED CORE MARKET UNIVERSE</span><h2>Selected-market pattern scan</h2></div>
          <button className="pattern-action-button" onClick={() => void runScan()} disabled={scanBusy || !userId || !feedReady}>
            {scanBusy ? 'SCANNING…' : !feedReady ? 'CONNECTING CORE…' : 'SCAN SELECTED MARKETS'}
          </button>
        </div>
        <p className="pattern-desk-copy">Uses the same selected instruments as Market Scanner (maximum 12 per run). Catalogue availability is not proof of archived history; missing or stale candles remain WAIT_DATA.</p>
        <div className="pattern-universe-meta">
          <span>{symbols.length} selected in Core</span>
          <span>{scanProgress || (scanUpdatedAt ? 'Updated ' + new Date(scanUpdatedAt).toLocaleTimeString('en-NG') : 'Not scanned yet')}</span>
          <span>{scanRows.length} / {Math.max(1, Math.min(12, new Set([symbol, ...symbols]).size))} responses</span>
        </div>
        {scanError && <p className="analysis-warning">{scanError}</p>}
        <div className="pattern-market-table-wrap"><table className="pattern-market-table">
          <thead><tr><th>MARKET</th><th>DATA STATE</th><th>DETECTIONS</th><th>PATTERN SIGNAL</th><th>UPDATED</th><th></th></tr></thead>
          <tbody>
            {scanRows.map((row) => {
              const result = row.result;
              const qualified = ['BUY', 'SELL'].includes(result?.pattern_signal?.position || '');
              const provisional = ['CONDITIONAL', 'PROVISIONAL'].includes(result?.trade_plan?.status || '');
              const requiredFrames: CandleInterval[] = tradingStyle === 'FAST_SCALPING'
                ? ['15m', '5m', '1m']
                : tradingStyle === 'SLOWER_INTRADAY' ? ['1d', '4h', '30m'] : ['1h', '15m', '5m'];
              const frameSummary = result?.timeframe_status
                ? requiredFrames.map((frame) => {
                    const detail = result.timeframe_status?.[frame];
                    return frame.toUpperCase() + ' ' + (detail?.candle_count ?? 0) +
                      (detail?.stale ? ' STALE' : detail?.available ? ' READY' : ' INCOMPLETE');
                  }).join(' · ')
                : '';
              return <tr key={row.symbol}>
                <td><strong>{row.symbol}</strong></td>
                <td>{row.error ? 'SERVICE ERROR' : result?.status || 'WAIT_DATA'}
                  {frameSummary && <small className="pattern-frame-summary">{frameSummary}</small>}
                </td>
                <td>{result?.patterns?.length ?? '—'}</td>
                <td className={qualified ? 'pattern-qualified-text' : 'pattern-wait-text'}>{qualified ? result?.pattern_signal?.position : provisional ? 'PROVISIONAL PLAN' : result?.pattern_signal?.position || 'WAIT'}</td>
                <td>{result?.last_closed_at ? new Date(result.last_closed_at).toLocaleTimeString('en-NG') : '—'}</td>
                <td><button className="pattern-open-button" onClick={() => onSelectSymbol(row.symbol)}>INSPECT</button></td>
              </tr>;
            })}
          </tbody>
        </table></div>
        {!scanRows.length && !scanBusy && <p className="pattern-empty-state">No scan results yet. Run the selected-market scan after signing in to Core.</p>}
        {scanBusy && <p className="pattern-empty-state">The service checks each market's own archive. Markets without sufficient fresh data are retained as WAIT_DATA rather than skipped silently.</p>}
      </article>

      <article className="pattern-desk-panel">
        <div className="pattern-desk-heading"><div><span className="eyebrow">CONFIRMED CLOSED-CANDLE DETECTIONS</span><h2>{symbol} pattern evidence</h2></div><span className="pattern-state is-wait">{activeResult?.patterns?.length ?? 0} DETECTIONS</span></div>
        {activeResult?.trade_plan && ['CONDITIONAL', 'PROVISIONAL'].includes(activeResult.trade_plan.status || '') &&
          <div className="pattern-candidate-plan">
            <div className="pattern-desk-heading"><div><span className="eyebrow">RESEARCH-ONLY TRADE GEOMETRY</span><h3>{activeResult.trade_plan.status} · {activeResult.trade_plan.direction || 'UNASSESSED'}</h3></div><span className="pattern-state is-wait">NOT VALIDATED</span></div>
            <div className="pattern-plan-levels">
              <div><span>ENTRY</span><strong>{price(activeResult.trade_plan.entry)}</strong></div>
              <div><span>TP1</span><strong>{price(activeResult.trade_plan.tp1)}</strong></div>
              <div><span>TP2</span><strong>{price(activeResult.trade_plan.tp2)}</strong></div>
              <div><span>SL</span><strong>{price(activeResult.trade_plan.sl)}</strong></div>
            </div>
            <p className="pattern-disclaimer">{activeResult.trade_plan.note || activeResult.trade_plan.reason || 'Provisional geometry only; not a qualified signal or order.'}</p>
          </div>}
        {activeResult?.patterns?.length ? <div className="pattern-detection-list">
          {activeResult.patterns.slice(0, 30).map((pattern, index) => <div className="pattern-detection-row" key={pattern.type + '-' + pattern.name + '-' + index}>
            <div><strong>{pattern.name || pattern.type || 'Pattern'}</strong><small>{pattern.type || 'DETECTOR'} · {pattern.status || 'UNVERIFIED'} · {pattern.direction || 'NEUTRAL'}</small></div>
            <span>{pattern.confirmed_at ? new Date(pattern.confirmed_at).toLocaleString('en-NG') : '—'}</span>
          </div>)}
        </div> : <p className="pattern-empty-state">{activeResult ? 'No native pattern detections on the latest scan. This is a valid result, not a service failure.' : 'Select a market scan response to inspect its pattern evidence.'}</p>}
      </article>

      <article className="pattern-desk-panel">
        <div className="pattern-desk-heading"><div><span className="eyebrow">MULTI-PERIOD PIVOT MATRIX</span><h2>{symbol} · pivot levels</h2></div><span className="pattern-state is-wait">{activeResult?.pivot_primary_timeframe ? 'OPERATIVE ' + activeResult.pivot_primary_timeframe.toUpperCase() : 'WAIT / DATA'}</span></div>
        <p className="pattern-desk-copy">The active style determines the operative set. Other intraday periods plus daily and weekly are context only.</p>
        <div className="pattern-pivot-tabs">
          <button className={selectedPivotPeriod === 'OPERATIVE' ? 'active' : ''} onClick={() => setSelectedPivotPeriod('OPERATIVE')}>OPERATIVE</button>
          {periods.map((period) => <button key={period} className={selectedPivotPeriod === period ? 'active' : ''} onClick={() => setSelectedPivotPeriod(period)}>{period.replace('INTRADAY_', '')}</button>)}
        </div>
        <div className="pattern-pivot-grid">
          {PIVOT_FAMILIES.map((family) => {
            const levels = displayedLevels.filter((item) => item.family === family)
              .slice().sort((a, b) => PIVOT_LEVEL_ORDER.indexOf(a.level) - PIVOT_LEVEL_ORDER.indexOf(b.level));
            return <div className="pattern-pivot-family" key={family}>
              <strong>{family}</strong>
              <div>{levels.map((item) => <span key={item.level}><small>{item.level}</small><b>{price(item.price)}</b></span>)}</div>
              {!levels.length && <small className="pattern-muted">No verified level for this source.</small>}
            </div>;
          })}
        </div>
        <p className="pattern-disclaimer">{displayedPeriod || 'No operative period'} · {activeResult?.pivot_score?.methodology || 'A multi-timeframe evidence score is not a probability of profit.'}</p>
      </article>

      <article className="pattern-desk-panel journal-panel">
        <div className="pattern-desk-heading"><div><span className="eyebrow">LOCAL SIGNAL HISTORY</span><h2>Signals you may have missed</h2></div><span className="pattern-state is-wait">{journal.filter((item) => item.status === 'MISSED').length} MISSED</span></div>
        <p className="pattern-desk-copy">Confirmed Core pivot signals are captured while SILENT CORE is open. Mark a signal Missed or Taken here. This journal is saved on this device; no old signals are fabricated or backfilled.</p>
        <div className="pattern-pivot-tabs">
          {(['OPEN', 'MISSED', 'TAKEN', 'ALL'] as const).map((value) =>
            <button key={value} className={journalFilter === value ? 'active' : ''} onClick={() => setJournalFilter(value)}>{value}</button>
          )}
        </div>
        <div className="pattern-journal-list">
          {filteredJournal.map((item) => <div className="pattern-journal-row" key={item.id}>
            <div className="pattern-journal-summary">
              <strong>{item.symbol} · {item.direction.toUpperCase()} · {item.timeframe.toUpperCase()}</strong>
              <small>{item.setup} · Trigger {time(item.triggerAt)} · Captured {new Date(item.capturedAt).toLocaleString('en-NG')}</small>
              <span>ENTRY {price(item.entry)} · TP1 {price(item.tp1)} · TP2 {price(item.tp2)} · SL {price(item.sl)}</span>
            </div>
            <div className="pattern-journal-actions">
              <span className={'pattern-state ' + (item.status === 'MISSED' ? 'is-missed' : item.status === 'TAKEN' ? 'is-live' : 'is-wait')}>{item.status}</span>
              {item.status === 'OPEN' && <>
                <button onClick={() => updateJournal(item.id, 'MISSED')}>MARK MISSED</button>
                <button onClick={() => updateJournal(item.id, 'TAKEN')}>MARK TAKEN</button>
              </>}
              {item.status !== 'DISMISSED' && <button onClick={() => updateJournal(item.id, 'DISMISSED')}>DISMISS</button>}
            </div>
          </div>)}
          {!filteredJournal.length && <p className="pattern-empty-state">{journalFilter === 'MISSED' ? 'No missed signals have been marked yet.' : 'No captured signals in this category. Only confirmed Core signals are logged.'}</p>}
        </div>
        <p className="pattern-disclaimer">This is an on-device journal, not a background alert service. It captures qualified Core signals while the app is running and never invents historical missed trades.</p>
      </article>
      {!userId && <div className="pattern-desk-panel"><strong>SIGN IN REQUIRED</strong><p>Connect your SILENT CORE account to use Pattern Intelligence with your private archived candles.</p></div>}
    </section>
  );
}
