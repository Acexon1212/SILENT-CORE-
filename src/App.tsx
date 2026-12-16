import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Bar, BarsRequest } from 'openalgo-charts';
import { createChartGrid } from 'openalgo-charts/widget';
import type { User } from '@supabase/supabase-js';
import { AccountPanel } from './components/AccountPanel';
import { PatternIntelligencePanel } from './components/PatternIntelligencePanel';
import { supabaseClient } from './feeds/supabase-client';
import { SupabaseCandleBridge, type CandleArchiveState } from './feeds/supabase-candle-bridge';
import { loadLatestLiveAnalysisReports, saveLiveAnalysisReport, type LiveAnalysisReportInput } from './feeds/market-analysis-reports';
import { WorkspaceRepository, createIndexedDbWorkspaceStorage } from 'openalgo-charts/workspace';
import 'openalgo-charts/indicators';
import './indicators/register-smc';
import './indicators/register-smc-advanced';
import { type CandleInterval, type Quote } from './feeds/biquote';
import { MultiProviderFeed, getMarketQuote, providerForSymbol, providerLabel, type CacheHealth } from './feeds/market-feed';
import { quoteFreshness } from './feeds/market-session.js';
import type { BarQualityReport } from './feeds/data-quality.js';
import { buildAnalysisSnapshot, type AnalysisSnapshot } from './indicators/engine.js';
import { buildMultiTimeframeConfluence, type MultiTimeframeConfluence } from './analysis/confluence.js';
import { buildPivotMap } from './analysis/pivot-zones.js';
import { analyzePivotReaction, type PivotReactionResult } from './analysis/pivot-reaction.js';
import { rankMarketScanRows, type MarketScanInput, type MarketScanRow } from './analysis/market-scanner.js';
import { attachPinePlots, type PineChartHost, type PineLineSeries } from './pine/chart-adapter.js';
import { runEmaCrossoverResearch, type BacktestConfig, type ResearchBacktestResult } from './research/backtest.js';
import { assessResearchContext } from './research/analysis-bridge.js';

const watchlist = ['EURUSD', 'GBPUSD', 'USDJPY', 'XAUUSD', 'BTCUSD', 'ETHUSD', 'SOLUSD'];
const intervals: CandleInterval[] = ['1m', '5m', '15m', '30m', '1h', '4h', '1d'];
const watchlistGroups = { ALL: watchlist, FX: ['EURUSD', 'GBPUSD', 'USDJPY'], METALS: ['XAUUSD'], CRYPTO: ['BTCUSD', 'ETHUSD', 'SOLUSD'] } as const;
type WatchlistGroup = keyof typeof watchlistGroups;
type ScannerMarket = 'ALL' | 'FX' | 'METALS' | 'COMMODITIES' | 'ENERGY' | 'INDICES' | 'STOCKS' | 'CRYPTO';
type ScannerFilter = 'ALL' | 'ALIGNED' | 'WAIT' | 'BULLISH' | 'BEARISH';
type ScannerTimeframe = 'ALL' | '4h' | '1h' | '15m' | '5m';
type FeedState = 'CONNECTING' | 'CONNECTED' | 'RECONNECTING' | 'STALE' | 'CLOSED' | 'ERROR';
type PineRunStatus = 'IDLE' | 'LOADING DATA' | 'RUNNING' | 'READY' | 'ERROR';
type ResearchRunRecord = { symbol: string; interval: string; completedAt: number; result: ResearchBacktestResult };
type PineRunMessage =
  | { ok: true; symbol: string; interval: string; bars: number; plots: Array<{name:string;latestValue:number|null;points:number;values:Array<{time:number;value:number|null}>}>; alerts:number; warnings:string[]; overlay:boolean }
  | { ok: false; error: string };

type DeviceProfile = 'PHONE' | 'TABLET' | 'LAPTOP / DESKTOP';

function detectDeviceProfile(): DeviceProfile {
  const ua = navigator.userAgent || '';
  const width = Math.max(window.innerWidth, document.documentElement.clientWidth || 0);
  const isTabletUA = /iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua)) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isPhoneUA = /iPhone|iPod|Android.*Mobile|Windows Phone|IEMobile|BlackBerry/i.test(ua);
  if (isTabletUA) return 'TABLET';
  if (isPhoneUA || width <= 700) return 'PHONE';
  return 'LAPTOP / DESKTOP';
}

function formatMetric(value: unknown, digits = 5): string {
  return typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString(undefined, { maximumFractionDigits: digits }) : '—';
}
function equityPolyline(points: Array<{ time: number; equity: number }>): string {
  if (points.length < 2) return '';
  const values = points.map((point) => point.equity);
  const min = Math.min(...values);
  const range = Math.max(...values) - min || 1;
  return points.map((point, index) => {
    const x = 5 + index / (points.length - 1) * 290;
    const y = 85 - (point.equity - min) / range * 75;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
}
function drawdownPolyline(points: Array<{ time: number; drawdownPct: number }>): string {
  if (points.length < 2) return '';
  const max = Math.max(1, ...points.map((point) => point.drawdownPct));
  return points.map((point, index) => {
    const x = 5 + index / (points.length - 1) * 290;
    const y = 5 + point.drawdownPct / max * 75;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
}

export default function App() {
  const chartHost = useRef<HTMLDivElement>(null);
  const grid = useRef<ReturnType<typeof createChartGrid> | null>(null);
  const feed = useRef<MultiProviderFeed | null>(null);
  const archiveBridge = useRef<SupabaseCandleBridge | null>(null);
  const liveReportRef = useRef<LiveAnalysisReportInput | null>(null);
  const pineWorker = useRef<Worker | null>(null);
  const pineTimeout = useRef<number | null>(null);
  const pineSeries = useRef<PineLineSeries[]>([]);
  const pineOutputPane = useRef<unknown | null>(null);
  const [symbol, setSymbol] = useState('EURUSD');
  const [watchlistGroup, setWatchlistGroup] = useState<WatchlistGroup>('ALL');
  const [interval, setInterval] = useState<CandleInterval>('5m');
  const [quote, setQuote] = useState<Quote | null>(null);
  const [dataQuality, setDataQuality] = useState<{ symbol: string; interval: string; report: BarQualityReport } | null>(null);
  const [cacheHealth, setCacheHealth] = useState<CacheHealth | null>(null);
  const [browserOnline, setBrowserOnline] = useState(() => navigator.onLine);
  const [storageInfo, setStorageInfo] = useState<{ usage?: number; quota?: number } | null>(null);
  const [feedState, setFeedState] = useState<FeedState>('CONNECTING');
  const [feedReady, setFeedReady] = useState(false);
  const [archiveUser, setArchiveUser] = useState<User | null>(null);
  const [archiveState, setArchiveState] = useState<CandleArchiveState>('DISCONNECTED');
  const [archiveMessage, setArchiveMessage] = useState('Sign in to enable private candle archiving.');
  const [liveReports, setLiveReports] = useState<Array<{id:string;symbol:string;preset:string;execution_timeframe:string;state:string;direction:string;stage:string;reason:string;as_of:string;report:unknown;created_at:string}>>([]);
  const [liveReportsLoading, setLiveReportsLoading] = useState(false);
  const [liveReportsError, setLiveReportsError] = useState<string|null>(null);
  const [liveReportsUpdatedAt, setLiveReportsUpdatedAt] = useState<number|null>(null);
  const handleArchiveUserChange = useCallback((user: User | null) => setArchiveUser(user), []);
  const [clockNow, setClockNow] = useState(() => Date.now());
  const [message, setMessage] = useState('Connecting to the selected market-data provider…');
  const [analysis, setAnalysis] = useState<AnalysisSnapshot | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [confluence, setConfluence] = useState<MultiTimeframeConfluence | null>(null);
  const [confluenceError, setConfluenceError] = useState<string | null>(null);
  const [pivotMap, setPivotMap] = useState<ReturnType<typeof buildPivotMap> | null>(null);
  const [pivotMapError, setPivotMapError] = useState<string | null>(null);
  const [pivotSignal, setPivotSignal] = useState<PivotReactionResult | null>(null);
  const [timeframePreset, setTimeframePreset] = useState<'classic'|'fast'|'slow'>('classic');
  const [fastContextTimeframe, setFastContextTimeframe] = useState<'1h'|'15m'>('1h');
  const [fastExecutionTimeframe, setFastExecutionTimeframe] = useState<'5m'|'1m'>('5m');
  const [slowContextTimeframe, setSlowContextTimeframe] = useState<'1d'|'4h'>('4h');
  const [slowSetupTimeframe, setSlowSetupTimeframe] = useState<'30m'|'15m'>('15m');
  const presetConfig = useMemo(() => {
    if (timeframePreset === 'classic') return {
      name: 'Classic intraday', frames: ['1h','15m','5m'], context: ['1h'],
      confirmation: ['15m','5m'], roles: ['1H trend direction','15M structure','5M execution'],
      pivotTimeframe: '15m',
    };
    if (timeframePreset === 'fast') return {
      name: 'Fast-paced / scalping', frames: [fastContextTimeframe,fastExecutionTimeframe],
      context: [fastContextTimeframe], confirmation: [fastExecutionTimeframe],
      roles: [`${fastContextTimeframe.toUpperCase()} major levels / bias`,`${fastExecutionTimeframe.toUpperCase()} entry`],
      pivotTimeframe: fastExecutionTimeframe === '1m' ? '5m' : '15m',
    };
    return {
      name: 'Slower intraday', frames: [slowContextTimeframe,slowSetupTimeframe],
      context: [slowContextTimeframe], confirmation: [slowSetupTimeframe],
      roles: [`${slowContextTimeframe.toUpperCase()} key zones`,`${slowSetupTimeframe.toUpperCase()} setup`],
      pivotTimeframe: '4h',
    };
  }, [timeframePreset,fastContextTimeframe,fastExecutionTimeframe,slowContextTimeframe,slowSetupTimeframe]);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(() => window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
  const [installHelp, setInstallHelp] = useState(false);
  const [updateReady, setUpdateReady] = useState(false);
  const [updateCheck, setUpdateCheck] = useState<'idle' | 'checking' | 'current'>('idle');
  const [activeWorkspace, setActiveWorkspace] = useState<'terminal' | 'analysis' | 'scanner' | 'patterns' | 'pine' | 'research'>(() => new URLSearchParams(window.location.search).get('module') === 'patterns' ? 'patterns' : 'terminal');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [deviceProfile, setDeviceProfile] = useState<DeviceProfile>(() => detectDeviceProfile());
  useEffect(() => {
    let frame = 0;
    const updateDeviceProfile = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => setDeviceProfile(detectDeviceProfile()));
    };
    window.addEventListener('resize', updateDeviceProfile, { passive: true });
    window.addEventListener('orientationchange', updateDeviceProfile, { passive: true });
    window.visualViewport?.addEventListener('resize', updateDeviceProfile, { passive: true });
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', updateDeviceProfile);
      window.removeEventListener('orientationchange', updateDeviceProfile);
      window.visualViewport?.removeEventListener('resize', updateDeviceProfile);
    };
  }, []);
  useEffect(() => { if (!drawerOpen) return; const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setDrawerOpen(false); }; window.addEventListener('keydown', closeOnEscape); return () => window.removeEventListener('keydown', closeOnEscape); }, [drawerOpen]);
  const [analysisView, setAnalysisView] = useState<'all' | 'confluence' | 'technical' | 'institutional'>('all');
  const [pivotDisplayPeriod, setPivotDisplayPeriod] = useState('OPERATIVE');
  useEffect(() => {
    const url = new URL(window.location.href);
    if (activeWorkspace === 'patterns') url.searchParams.set('module', 'patterns');
    else url.searchParams.delete('module');
    window.history.replaceState({}, '', url);
  }, [activeWorkspace]);
  const [scannerRows, setScannerRows] = useState<MarketScanRow[]>([]);
  const [marketCatalogue, setMarketCatalogue] = useState<Array<{symbol:string;name:string;market:Exclude<ScannerMarket,'ALL'>;provider:string;assetClass:string}>>([
    {symbol:'BTCUSD',name:'Bitcoin / US Dollar',market:'CRYPTO',provider:'BiQuote',assetClass:'Crypto Spot'},
    {symbol:'ETHUSD',name:'Ether / US Dollar',market:'CRYPTO',provider:'BiQuote',assetClass:'Crypto Spot'},
    {symbol:'SOLUSD',name:'Solana / US Dollar',market:'CRYPTO',provider:'BiQuote',assetClass:'Crypto Spot'},
  ]);
  const [catalogueState, setCatalogueState] = useState<'LOADING'|'READY'|'ERROR'>('LOADING');
  const [catalogueError, setCatalogueError] = useState<string|null>(null);
  const [catalogueQuery, setCatalogueQuery] = useState('');
  const [selectedScanSymbols, setSelectedScanSymbols] = useState<string[]>(watchlist);
  const [scannerBusy, setScannerBusy] = useState(false);
  const [scannerError, setScannerError] = useState<string | null>(null);
  const [scannerMarket, setScannerMarket] = useState<ScannerMarket>('ALL');
  const [scannerFilter, setScannerFilter] = useState<ScannerFilter>('ALL');
  const [scannerTimeframe, setScannerTimeframe] = useState<ScannerTimeframe>('ALL');
  const [scannerUpdatedAt, setScannerUpdatedAt] = useState<number | null>(null);
  const [pineDraft, setPineDraft] = useState('//@version=6\nindicator("My SILENT CORE script", overlay=true)\nplot(ta.ema(close, 20), "EMA 20")');
  const [pineStatus, setPineStatus] = useState<PineRunStatus>('IDLE');
  const [pineError, setPineError] = useState<string | null>(null);
  const [pineResult, setPineResult] = useState<Extract<PineRunMessage,{ok:true}> | null>(null);
  const [researchBusy, setResearchBusy] = useState(false);
  const [researchError, setResearchError] = useState<string | null>(null);
  const [researchRun, setResearchRun] = useState<ResearchRunRecord | null>(null);
  const [researchConfig, setResearchConfig] = useState<BacktestConfig>({ fastLength: 8, slowLength: 21, initialCapital: 10000, feeBps: 10, spreadBps: 5, slippageBps: 5 });
  const clearPinePlots = () => {
    pineSeries.current.forEach((series) => series.remove());
    pineSeries.current = [];
  };

  const stopPineScript = () => {
    pineWorker.current?.terminate();
    pineWorker.current = null;
    if (pineTimeout.current !== null) window.clearTimeout(pineTimeout.current);
    pineTimeout.current = null;
    setPineStatus('IDLE');
  };

  const runPineScript = async () => {
    stopPineScript();
    clearPinePlots();
    setPineError(null);
    setPineResult(null);
    setPineStatus('LOADING DATA');
    try {
      const active = grid.current?.active();
      const runCellId = active?.id;
      const runSymbol = active?.widget.symbol() || symbol;
      const rawInterval = active?.widget.interval() || interval;
      const runInterval = intervals.includes(rawInterval as CandleInterval) ? rawInterval : interval;
      if (!feed.current) throw new Error('Market feed is not ready.');
      const bars = await feed.current.getBars({
        symbol: runSymbol, exchange: providerForSymbol(runSymbol), interval: runInterval,
        countBack: 500, noCache: true,
      });
      if (bars.length < 30) throw new Error('At least 30 current provider candles are required to run a script.');
      const worker = new Worker(new URL('./pine/pine-worker.ts', import.meta.url), { type: 'module' });
      pineWorker.current = worker;
      setPineStatus('RUNNING');
      pineTimeout.current = window.setTimeout(() => {
        if (pineWorker.current !== worker) return;
        worker.terminate();
        pineWorker.current = null;
        pineTimeout.current = null;
        setPineStatus('ERROR');
        setPineError('Execution exceeded the 10-second limit. The worker was terminated.');
      }, 10_000);
      worker.onmessage = (event: MessageEvent<PineRunMessage>) => {
        if (pineWorker.current !== worker) return;
        if (pineTimeout.current !== null) window.clearTimeout(pineTimeout.current);
        pineTimeout.current = null;
        pineWorker.current = null;
        worker.terminate();
        if (!event.data.ok) { setPineStatus('ERROR'); setPineError(event.data.error); return; }
        const activeCell = grid.current?.active();
        const activeWidget = activeCell?.widget;
        if (activeCell?.id === runCellId && activeWidget && activeWidget.symbol() === event.data.symbol && activeWidget.interval() === event.data.interval) {
          const attached = attachPinePlots(
            activeWidget.chart as unknown as PineChartHost,
            event.data.plots,
            pineSeries.current,
            pineOutputPane.current,
            event.data.overlay,
          );
          pineSeries.current = attached.series;
          pineOutputPane.current = attached.outputPane;
        } else {
          setPineError('The chart symbol changed while the script was running. Results are shown below but were not attached to the chart.');
        }
        setPineResult(event.data);
        setPineStatus('READY');
      };
      worker.onerror = (event) => {
        if (pineWorker.current !== worker) return;
        if (pineTimeout.current !== null) window.clearTimeout(pineTimeout.current);
        pineTimeout.current = null;
        pineWorker.current = null;
        worker.terminate();
        setPineStatus('ERROR');
        setPineError(event.message || 'Pine worker failed.');
      };
      worker.postMessage({ source: pineDraft, symbol: runSymbol, interval: runInterval, bars });
    } catch (error) {
      setPineStatus('ERROR');
      setPineError(error instanceof Error ? error.message : 'Could not run Pine script.');
    }
  };

  const runResearchBacktest = async () => {
    setResearchBusy(true);
    setResearchError(null);
    setResearchRun(null);
    try {
      const active = grid.current?.active();
      const runSymbol = active?.widget.symbol() || symbol;
      const runInterval = active?.widget.interval() || interval;
      if (!feed.current) throw new Error('Market feed is not ready.');
      const bars = await feed.current.getClosedBars({
        symbol: runSymbol, exchange: providerForSymbol(runSymbol), interval: runInterval,
        countBack: 500, noCache: true,
      });
      if (bars.length < 120) throw new Error(`Only ${bars.length} closed provider candles are available for ${runSymbol} ${runInterval}. At least 120 are required; the still-forming candle is excluded.`);
      const result = runEmaCrossoverResearch(bars, researchConfig);
      setResearchRun({ symbol: runSymbol, interval: runInterval, completedAt: Date.now(), result });
    } catch (error) {
      setResearchError(error instanceof Error ? error.message : 'Research backtest failed.');
    } finally {
      setResearchBusy(false);
    }
  };
  useEffect(() => () => {
    pineWorker.current?.terminate();
    pineSeries.current.forEach((series) => series.remove());
    pineSeries.current = [];
    if (pineTimeout.current !== null) window.clearTimeout(pineTimeout.current);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setClockNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const online = () => setBrowserOnline(true);
    const offline = () => setBrowserOnline(false);
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    void navigator.storage?.estimate().then((estimate) => {
      setStorageInfo({ usage: estimate.usage, quota: estimate.quota });
    }).catch(() => setStorageInfo(null));
    return () => {
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
    };
  }, []);

  useEffect(() => {
    const handler = (event: Event) => { event.preventDefault(); setInstallPrompt(event as BeforeInstallPromptEvent); };
    window.addEventListener('beforeinstallprompt', handler);
    const installedHandler = () => { setInstalled(true); setInstallPrompt(null); setInstallHelp(false); };
    const updateHandler = () => setUpdateReady(true);
    window.addEventListener('appinstalled', installedHandler);
    window.addEventListener('silent-core-update-ready', updateHandler);
    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker.ready.then(async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        if (registration?.waiting && navigator.serviceWorker.controller) setUpdateReady(true);
      }).catch(() => undefined);
    }
    return () => {
      window.removeEventListener('beforeinstallprompt', handler);
      window.removeEventListener('appinstalled', installedHandler);
      window.removeEventListener('silent-core-update-ready', updateHandler);
    };
  }, []);

  useEffect(() => {
    if (!archiveUser) {
      const previous = archiveBridge.current;
      archiveBridge.current = null;
      if (previous) void previous.disconnect();
      setArchiveState('DISCONNECTED');
      setArchiveMessage('Sign in to enable private candle archiving.');
      return;
    }
    const bridge = new SupabaseCandleBridge(supabaseClient, (state) => {
      setArchiveState(state);
      if (state === 'CONNECTED') setArchiveMessage('Private sender and independent authenticated broadcast observer are connected.');
      else if (state === 'ARCHIVE_ONLY') setArchiveMessage('Candle storage is available; sender or private broadcast observer authorization needs attention.');
    }, (notice) => {
      setArchiveMessage(`Private Realtime broadcast received: ${notice.symbol} ${notice.timeframe} · ${notice.count} candles · ${new Date(notice.receivedAt).toLocaleTimeString()}.`);
    });
    archiveBridge.current = bridge;
    void bridge.connect().catch((error: unknown) => {
      setArchiveState('DISCONNECTED');
      setArchiveMessage(error instanceof Error ? error.message : 'Could not connect to the private archive.');
    });
    return () => {
      if (archiveBridge.current === bridge) archiveBridge.current = null;
      void bridge.disconnect();
    };
  }, [archiveUser?.id]);

  useEffect(() => {
    if (!archiveUser || !symbol || !feed.current) return;
    let active = true;
    const bridge = archiveBridge.current;
    const currentFeed = feed.current;
    if (!bridge) return;
    const archiveMarketHistory = async () => {
      setArchiveMessage(`Syncing verified closed-candle history for ${symbol} across all supported timeframes…`);
      await bridge.connect();
      const frames: CandleInterval[] = ['1m', '5m', '15m', '30m', '1h', '4h', '1d'];
      const outcomes: Array<{ timeframe: CandleInterval; count: number; error?: string }> = [];
      for (let index = 0; index < frames.length; index += 2) {
        if (!active) return;
        const batch = frames.slice(index, index + 2);
        const results = await Promise.all(batch.map(async (timeframe) => {
          try {
            const bars = await currentFeed.getClosedBars({
              symbol,
              exchange: providerForSymbol(symbol),
              interval: timeframe,
              countBack: 500,
              noCache: true,
            });
            return { timeframe, count: bars.length };
          } catch (error) {
            return { timeframe, count: 0, error: error instanceof Error ? error.message : 'Archive sync failed.' };
          }
        }));
        outcomes.push(...results);
      }
      if (!active) return;
      const total = outcomes.reduce((sum, item) => sum + item.count, 0);
      const ready = outcomes.filter(item => item.count > 0).length;
      const failures = outcomes.filter(item => item.error).map(item => `${item.timeframe}: ${item.error}`);
      setArchiveMessage(
        `Archived ${total} provider-confirmed closed candles for ${symbol} across ${ready}/${frames.length} timeframes.` +
        (failures.length ? ` Issues: ${failures.join(' · ')}` : ''),
      );
    };
    void archiveMarketHistory().catch((error: unknown) => {
      if (active) setArchiveMessage(error instanceof Error ? error.message : 'Candle archive sync failed.');
    });
    return () => { active = false; };
  }, [archiveUser?.id, symbol, feedReady]);

  useEffect(() => {
    if (!chartHost.current || grid.current) return;
    const marketFeed = new MultiProviderFeed((qualitySymbol, qualityInterval, report) => {
      setDataQuality({ symbol: qualitySymbol, interval: qualityInterval, report });
    }, setCacheHealth, async (events) => {
      const bridge = archiveBridge.current;
      if (bridge) await bridge.publish(events);
    }, async (request: BarsRequest): Promise<Bar[]> => {
      // Read only this signed-in user's previously verified, explicitly closed
      // candles. RLS remains the security boundary; owner_id is also scoped here.
      const { data: { session } } = await supabaseClient.auth.getSession();
      if (!session?.user) return [];
      const limit = Math.max(1, Math.min(request.countBack ?? 500, 1000));
      const baseArchiveQuery = () => supabaseClient.from('market_candles')
        .select('opened_at,open,high,low,close,volume,tick_volume,volume_source')
        .eq('owner_id', session.user.id)
        .eq('provider', providerForSymbol(request.symbol))
        .eq('symbol', request.symbol.toUpperCase())
        .eq('timeframe', request.interval)
        .order('opened_at', { ascending: false })
        .limit(limit);
      // Honor the chart's requested range first. If its lower boundary falls
      // outside retained archive coverage, retry without that lower bound.
      // Keep the upper boundary so recovery never returns future candles.
      let query = baseArchiveQuery();
      if (request.from !== undefined && Number.isFinite(request.from)) {
        query = query.gte('opened_at', new Date(request.from * 1000).toISOString());
      }
      if (request.to !== undefined && Number.isFinite(request.to)) {
        query = query.lte('opened_at', new Date(request.to * 1000).toISOString());
      }
      let { data, error } = await query;
      if (error) throw error;
      if ((!data || data.length === 0) && request.from !== undefined) {
        let recoveryQuery = baseArchiveQuery();
        if (request.to !== undefined && Number.isFinite(request.to)) {
          recoveryQuery = recoveryQuery.lte('opened_at', new Date(request.to * 1000).toISOString());
        }
        const recovery = await recoveryQuery;
        if (recovery.error) throw recovery.error;
        data = recovery.data;
      }
      return (data ?? []).map((row) => ({
        time: Math.floor(Date.parse(row.opened_at) / 1000),
        open: row.open,
        high: row.high,
        low: row.low,
        close: row.close,
        ...(row.volume !== null ? { volume: row.volume } : {}),
        ...(row.tick_volume !== null ? { tickVolume: row.tick_volume } : {}),
        volumeType: row.volume_source === 'PROVIDER_REPORTED' ? 'PROVIDER_REPORTED'
          : row.tick_volume !== null ? 'TICK_COUNT' : 'UNAVAILABLE',
        isClosed: true,
      } as Bar)).filter((bar) => Number.isFinite(bar.time)).sort((a, b) => a.time - b.time);
    });
    feed.current = marketFeed;
    setFeedReady(true);
    const workspaceStorage = createIndexedDbWorkspaceStorage(window.indexedDB, 'silent-core-workspaces');
    const workspaces = new WorkspaceRepository(workspaceStorage, 'silent-core');
    // Keep phone layouts to one active chart in both orientations. The shortest
    // viewport side remains small after rotation, while touch tablets retain the grid.
    const phoneSizedTouch = window.matchMedia('(pointer: coarse)').matches &&
      Math.min(window.innerWidth, window.innerHeight) < 600;
    const defaultStudyPaneWeight = phoneSizedTouch ? 0.55 : 0.42;
    const desk = createChartGrid(chartHost.current, {
      feed: marketFeed, symbol: 'EURUSD', exchange: 'BiQuote', interval: '5m',
      theme: 'dark', mobile: 'always', persist: 'silent-core-desk', intervals,
      workspaces, fullscreen: true, timezone: 'Africa/Lagos', zoomAnchor: 'right',
      lookbackBars: 250, typingNavigation: true, indicators: true,
      // A phone starts with one readable chart; the grid toolbar still offers
      // every multi-chart preset, including 1x2 and 2x2.
      preset: phoneSizedTouch ? '1x1' : '1x2', presets: ['1x1', '1x2', '2x1', '2x2'],
      compactWidth: phoneSizedTouch ? 960 : 640, toolbar: true, links: { crosshair: true, viewport: true },
    });
    grid.current = desk;
    let disposed = false;
    const cellSubscriptions = new Map<string, Array<() => void>>();
    const paneWeightsInitialized = new Set<string>();
    const syncActiveCell = () => {
      const active = desk.active();
      const activeSymbol = active.widget.symbol();
      const activeInterval = active.widget.interval();
      if (activeSymbol) {
        marketFeed.setActiveSymbol(activeSymbol);
        setSymbol(activeSymbol);
        setMessage(`Loading ${activeSymbol} from ${providerLabel(activeSymbol)}…`);
      }
      if (activeInterval && intervals.includes(activeInterval as CandleInterval)) setInterval(activeInterval as CandleInterval);
    };
    const bindCells = () => {
      for (const stops of cellSubscriptions.values()) stops.forEach((stop) => stop());
      cellSubscriptions.clear();
      for (const cell of desk.cells()) {
        const chart = cell.widget.chart;
        const setReadableStudyPaneWeight = ({ paneIndex }: { paneIndex: number }) => {
          if (paneIndex === chart.primaryPaneIndex()) return;
          if (Math.abs(chart.paneWeight(paneIndex) - 0.32) < 0.001) {
            chart.setPaneWeight(paneIndex, defaultStudyPaneWeight);
          }
        };
        // Enlarge only engine-default study panes. User-adjusted weights remain untouched.
        if (!paneWeightsInitialized.has(cell.id)) {
          const state = chart.getState();
          const primaryPane = state.primaryPane ?? 0;
          state.panes?.forEach((pane, paneIndex) => {
            if (paneIndex !== primaryPane && Math.abs(pane.weight - 0.32) < 0.001) {
              chart.setPaneWeight(paneIndex, defaultStudyPaneWeight);
            }
          });
          paneWeightsInitialized.add(cell.id);
        }
        const stops = [
          chart.on('paneAdded', setReadableStudyPaneWeight),
          cell.widget.on('symbol', (event) => {
            if (desk.active().id !== cell.id) return;
            marketFeed.setActiveSymbol(event.symbol);
            clearPinePlots();
            setSymbol(event.symbol);
            setDataQuality(null);
            setMessage(`Loading ${event.symbol} from ${providerLabel(event.symbol)}…`);
          }),
          cell.widget.on('interval', (event) => {
            if (desk.active().id === cell.id && intervals.includes(event.interval as CandleInterval)) {
              clearPinePlots();
              setInterval(event.interval as CandleInterval);
              setDataQuality(null);
            }
          }),
          cell.widget.on('data', (event) => {
            if (desk.active().id !== cell.id) return;
            if (event.error) { setMessage(`Chart history error: ${event.error}`); }
            else if (event.bars > 0) setMessage(`${event.bars} historical bars loaded from the selected provider.`);
          }),
        ];
        cellSubscriptions.set(cell.id, stops);
      }
      syncActiveCell();
    };
    const unsubscribeActive = desk.on('active', syncActiveCell);
    const unsubscribeLayout = desk.on('layout', bindCells);
    void desk.ready.then(() => {
      if (disposed) return;
      bindCells();
      syncActiveCell();
    });
    return () => {
      disposed = true;
      unsubscribeActive(); unsubscribeLayout();
      for (const stops of cellSubscriptions.values()) stops.forEach((stop) => stop());
      cellSubscriptions.clear();
      desk.destroy(); grid.current = null; feed.current = null; setFeedReady(false);
      void workspaceStorage.close(); void marketFeed.close();
    };
  }, []);

  useEffect(() => {
    if (!symbol || !feed.current) return;
    const currentFeed = feed.current;
    currentFeed.setActiveSymbol(symbol);
    return currentFeed.subscribeStatusForSymbol(symbol, (status, detail) => {
      const source = providerLabel(symbol);
      if (status === 'live') {
        setFeedState('CONNECTED');
        setMessage(`${source} live market stream connected.`);
      } else if (status === 'reconnecting' || status === 'disconnected') {
        setFeedState('RECONNECTING');
        setMessage(detail ?? `${source} stream disconnected; waiting for reconnection.`);
      } else if (status === 'error') {
        setFeedState('ERROR');
        setMessage(detail ?? `${source} market data connection failed.`);
      } else {
        setFeedState('CONNECTING');
        setMessage(`Connecting to ${source} market data…`);
      }
    });
  }, [symbol, presetConfig]);

  useEffect(() => {
    if (!symbol || !feed.current) return;
    let alive = true;
    const currentFeed = feed.current;
    const refresh = async () => {
      try {
        const bars = await currentFeed.getBars({ symbol, exchange: providerForSymbol(symbol), interval, countBack: 250, noCache: true });
        if (!alive) return;
        setAnalysis(buildAnalysisSnapshot(bars));
        setAnalysisError(null);
      } catch (error) {
        if (!alive) return;
        setAnalysisError(error instanceof Error ? error.message : 'Indicator history unavailable.');
      }
    };
    setAnalysis(null);
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 10_000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [symbol, interval]);

  useEffect(() => {
    if (!symbol || !feed.current) return;
    let alive = true;
    const currentFeed = feed.current;
    const frames = presetConfig.frames;
    const refreshConfluence = async () => {
      const entries = await Promise.all(frames.map(async (timeframe) => {
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 15_000);
        try {
          const bars = await currentFeed.getClosedBars({
            symbol, exchange: providerForSymbol(symbol), interval: timeframe as CandleInterval,
            countBack: 250, noCache: true, signal: controller.signal,
          });
          const snapshot = buildAnalysisSnapshot(bars);
          const quality = currentFeed.getDataQuality(symbol, timeframe);
          const intervalSeconds: Record<string, number> = {
            '1m': 60, '5m': 300, '15m': 900, '30m': 1800,
            '1h': 3600, '4h': 14400, '1d': 86400,
          };
          const maxAge = (intervalSeconds[timeframe] ?? 0) * 3;
          const latestAge = snapshot.lastTime ? Date.now() / 1000 - snapshot.lastTime : Number.POSITIVE_INFINITY;
          const allProviderClosed = bars.length > 0 && bars.every((bar) => (bar as { isClosed?: boolean }).isClosed === true);
          const qualityReady = quality?.quality === 'GOOD' && quality.gaps === 0 &&
            quality.rejected === 0 && quality.duplicates === 0;
          const fresh = maxAge > 0 && latestAge >= -60 && latestAge <= maxAge;
          if (!qualityReady || !allProviderClosed || bars.length < 52 || !fresh || !snapshot.ready) {
            const reasons = [
              !qualityReady ? `candle quality ${quality?.quality ?? 'UNASSESSED'} (gaps ${quality?.gaps ?? 'unknown'}, rejected ${quality?.rejected ?? 'unknown'}, duplicates ${quality?.duplicates ?? 'unknown'})` : '',
              !allProviderClosed ? 'provider close confirmation missing' : '',
              bars.length < 52 ? `only ${bars.length}/52 minimum candles` : '',
              !fresh ? `latest closed candle is stale or future-dated (age ${Number.isFinite(latestAge) ? Math.round(latestAge) + 's' : 'unknown'})` : '',
            ].filter(Boolean);
            return [timeframe, { ready: false, reason: reasons.join('; ') || snapshot.reason, providerCandleCount:bars.length, providerQuality:quality?.quality ?? 'UNASSESSED', latestAgeSeconds:Number.isFinite(latestAge)?Math.round(latestAge):null }] as const;
          }
          return [timeframe, { ...snapshot, providerCandleCount:bars.length, providerQuality:quality.quality, latestAgeSeconds:Math.round(latestAge) }] as const;
        } catch (error) {
          const reason = controller.signal.aborted ? 'provider history request timed out after 15 seconds'
            : error instanceof Error ? error.message : 'provider history unavailable';
          return [timeframe, { ready: false, reason }] as const;
        } finally {
          window.clearTimeout(timeout);
        }
      }));
      if (!alive) return;
      setConfluence(buildMultiTimeframeConfluence(Object.fromEntries(entries), {
        timeframes: frames, contextTimeframes: presetConfig.context,
        confirmationTimeframes: presetConfig.confirmation,
        weights: Object.fromEntries(frames.map((frame,index)=>[frame,index===0?3:2])),
      }));
      setConfluenceError(null);
    };
    setConfluence(null);
    void refreshConfluence().catch((error) => {
      if (!alive) return;
      setConfluence(null);
      setConfluenceError(error instanceof Error ? error.message : 'Multi-timeframe history unavailable.');
    });
    const timer = window.setInterval(() => {
      void refreshConfluence().catch((error) => {
        if (!alive) return;
        setConfluence(null);
        setConfluenceError(error instanceof Error ? error.message : 'Multi-timeframe history unavailable.');
      });
    }, 15_000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [symbol, presetConfig]);

  useEffect(() => {
    if (!symbol || !feed.current) return;
    let alive = true;
    const currentFeed = feed.current;
    const refreshPivotMap = async () => {
      setPivotMap(null);
      setPivotMapError(null);
      try {
        const pivotFrames = ['1m','5m','15m','30m','1h','4h'] as const;
        const [dailyResult, intradayResults] = await Promise.all([
          currentFeed.getClosedBars({
            symbol, exchange: providerForSymbol(symbol), interval: '1d',
            countBack: 90, noCache: true,
          }).catch(() => []),
          Promise.all(pivotFrames.map(async (timeframe) => {
            try {
              const bars = await currentFeed.getClosedBars({
                symbol, exchange: providerForSymbol(symbol),
                interval: timeframe as CandleInterval, countBack: 250, noCache: true,
              });
              return [timeframe, bars] as const;
            } catch {
              return [timeframe, []] as const;
            }
          })),
        ]);
        if (!alive) return;
        const asOf = Date.now() / 1000;
        const secondsByTimeframe: Record<string, number> = {
          '1m':60,'5m':300,'15m':900,'30m':1800,'1h':3600,'4h':14400,'1d':86400,
        };
        const intradayBarsByTimeframe: Record<string, Array<{
          time:number;open:number;high:number;low:number;close:number;isClosed?:boolean;
        }>> = {};
        const unavailable: string[] = [];
        for (const [timeframe, bars] of intradayResults) {
          const quality = currentFeed.getDataQuality(symbol, timeframe as CandleInterval);
          const latestAge = asOf - (bars.at(-1)?.time ?? 0);
          const trusted = quality?.quality === 'GOOD' && quality.gaps === 0 &&
            quality.rejected === 0 && quality.duplicates === 0 &&
            bars.length >= 15 && bars.every((bar) => (bar as {isClosed?:boolean}).isClosed === true) &&
            latestAge <= (secondsByTimeframe[timeframe] ?? 900) * 4 && latestAge >= -60;
          if (trusted) intradayBarsByTimeframe[timeframe] = Array.from(bars);
          else unavailable.push(timeframe);
        }
        const operativeBars = intradayBarsByTimeframe[presetConfig.pivotTimeframe];
        if (!operativeBars) {
          throw new Error(`The operative ${presetConfig.pivotTimeframe} pivot source failed candle-quality, closed-bar, history-depth or freshness checks. Other periods cannot replace it.`);
        }
        let trustedDailyBars: typeof dailyResult = [];
        const dailyQuality = currentFeed.getDataQuality(symbol, '1d');
        const dailyAge = asOf - (dailyResult.at(-1)?.time ?? 0);
        const dailyTrusted = dailyQuality?.quality === 'GOOD' && dailyQuality.gaps === 0 &&
          dailyQuality.rejected === 0 && dailyQuality.duplicates === 0 &&
          dailyResult.length >= 15 && dailyAge <= 4 * 86400 && dailyAge >= -60 &&
          dailyResult.every((bar) => (bar as {isClosed?:boolean}).isClosed === true);
        if (dailyTrusted) trustedDailyBars = dailyResult;
        const result = buildPivotMap(
          trustedDailyBars as Array<{time:number;open:number;high:number;low:number;close:number;isClosed?:boolean}>,
          asOf,
          {
            intradayBarsByTimeframe: intradayBarsByTimeframe as Record<string, Array<{time:number;open:number;high:number;low:number;close:number;isClosed?:boolean}>>,
            intradayTimeframe: presetConfig.pivotTimeframe,
            currentPrice: operativeBars.at(-1)?.close,
            minimumWeeklyCandles: /^(BTC|ETH|SOL)/i.test(symbol) ? 7 : 5,
          },
        );
        if (!alive) return;
        setPivotMap(result);
        const missing = [
          ...unavailable.map((timeframe) => timeframe + ' unavailable or not verified'),
          ...(!dailyTrusted ? ['daily context unavailable'] : []),
          ...(result.weekly ? [] : ['weekly context unavailable or incomplete']),
        ];
        setPivotMapError(missing.length ? 'Optional confluence periods: ' + missing.join(' · ') + '.' : null);
      } catch (error) {
        if (!alive) return;
        setPivotMap(null);
        setPivotMapError(error instanceof Error ? error.message : 'Style-matched pivot history unavailable.');
      }
    };
    void refreshPivotMap();
    const timer = window.setInterval(() => { void refreshPivotMap(); }, 60_000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [symbol, feedReady, presetConfig]);

  useEffect(() => {
    if (!symbol || !feed.current || !confluence || !pivotMap?.ready) {
      setPivotSignal(null);
      return;
    }
    let alive = true;
    const currentFeed = feed.current;
    const executionTimeframe = presetConfig.frames.at(-1) as CandleInterval;
    const intervalSeconds: Record<string,number> = {'1m':60,'5m':300,'15m':900,'30m':1800,'1h':3600,'4h':14400,'1d':86400};
    const refreshSignal = async () => {
      try {
        if (confluence.state !== 'ALIGNED') {
          setPivotSignal({state:'WAIT',stage:'BIAS',direction:'neutral',reason:'Higher-timeframe context and setup frames are not aligned.',setup:null,plan:null});
          return;
        }
        const bars = await currentFeed.getClosedBars({
          symbol, exchange: providerForSymbol(symbol), interval:executionTimeframe,
          countBack:250,noCache:true,
        });
        if (!alive) return;
        const quality = currentFeed.getDataQuality(symbol,executionTimeframe);
        const qualityReady = quality?.quality === 'GOOD' && quality.gaps === 0 && quality.rejected === 0 && quality.duplicates === 0;
        if (!qualityReady || bars.length < 30 || !bars.every((bar)=>(bar as {isClosed?:boolean}).isClosed===true)) {
          setPivotSignal({state:'WAIT',stage:'DATA_QUALITY',direction:'neutral',reason:`Execution candle quality is not verified (quality ${quality?.quality ?? 'UNASSESSED'}, ${bars.length}/30 closed bars).`,setup:null,plan:null});
          return;
        }
        const snapshot = buildAnalysisSnapshot(bars);
        const technical = snapshot.technical as {rsi14?:number;macdHistogram?:number}|undefined;
        const levels = pivotMap.levels.map((level)=>({
          price:level.price,period:level.period,name:level.name,
          family:level.family,sourceTimeframe:level.sourceTimeframe,
        }));
        const result = analyzePivotReaction({
          bars:bars as Array<{time:number;open:number;high:number;low:number;close:number;volume?:number;isClosed?:boolean}>,
          levels,asOf:Date.now()/1000,contextDirection:confluence.direction,
          intervalSeconds:intervalSeconds[executionTimeframe] ?? 300,
          primaryPeriod:pivotMap.primaryPeriod ?? undefined,
          minimumPivotScore:55,
          volumeReliable:false,
          technical:technical ? {rsi14:technical.rsi14,macdHistogram:technical.macdHistogram} : undefined,
        });
        if (alive) setPivotSignal(result);
      } catch(error) {
        if (alive) setPivotSignal({state:'WAIT',stage:'DATA_ERROR',direction:'neutral',reason:error instanceof Error?error.message:'Execution timeframe data unavailable.',setup:null,plan:null});
      }
    };
    setPivotSignal(null);
    void refreshSignal();
    const timer=window.setInterval(()=>{void refreshSignal();},10_000);
    return ()=>{alive=false;window.clearInterval(timer);};
  },[symbol,confluence,pivotMap,presetConfig]);

  useEffect(() => {
    if (!symbol || !feed.current) return;
    const controller = new AbortController();
    let alive = true;
    const currentFeed = feed.current;
    setQuote(null);
    setMessage(`Loading ${symbol} quote snapshot from ${providerLabel(symbol)}…`);
    void getMarketQuote(symbol, controller.signal).then((latest) => {
      if (!alive) return;
      setQuote(latest);
      const freshness = quoteFreshness(latest);
      if (freshness.stale || freshness.state === 'CLOSED') {
        setFeedState(freshness.state === 'CLOSED' ? 'CLOSED' : 'STALE');
        setMessage(freshness.state === 'CLOSED'
          ? `Market closed — displaying the last known quote (${latest.quoteAgeSeconds}s old).`
          : freshness.state === 'UNKNOWN'
            ? `Market session is unconfirmed. Quote age: ${latest.quoteAgeSeconds}s.`
            : `Latest quote is ${latest.quoteAgeSeconds}s old. It may be delayed.`);
      }
    }).catch((error: unknown) => {
      if (!alive || (error instanceof DOMException && error.name === 'AbortError')) return;
      setFeedState('ERROR');
      setMessage(error instanceof Error ? error.message : 'Could not load the initial quote.');
    });
    const unsubscribe = currentFeed.subscribeQuote(symbol, (nextQuote) => {
      if (!alive) return;
      setQuote(nextQuote);
      const freshness = quoteFreshness(nextQuote);
      if (freshness.stale || freshness.state === 'CLOSED') {
        setFeedState(freshness.state === 'CLOSED' ? 'CLOSED' : 'STALE');
        setMessage(freshness.state === 'CLOSED'
          ? `Market closed — last known quote is ${nextQuote.quoteAgeSeconds}s old.`
          : freshness.state === 'UNKNOWN'
            ? `Market session is unconfirmed. Quote age: ${nextQuote.quoteAgeSeconds}s.`
            : `Last source quote is ${nextQuote.quoteAgeSeconds}s old.`);
      } else {
        setFeedState('CONNECTED');
        setMessage(`${nextQuote.source} live bid/ask stream active.`);
      }
    });
    return () => { alive = false; controller.abort(); unsubscribe(); };
  }, [symbol]);


  useEffect(() => {
    let alive = true;
    const loadCatalogue = async () => {
      try {
        const response = await fetch('https://biquote.io/api/symbols?quotedWithinDays=7', { headers: { Accept: 'application/json' }, cache: 'no-store' });
        if (!response.ok) throw new Error(`BiQuote catalogue returned HTTP ${response.status}.`);
        const payload: unknown = await response.json();
        const rows = Array.isArray(payload) ? payload :
          payload && typeof payload === 'object' && Array.isArray((payload as {items?:unknown}).items) ? (payload as {items:unknown[]}).items :
          payload && typeof payload === 'object' && Array.isArray((payload as {symbols?:unknown}).symbols) ? (payload as {symbols:unknown[]}).symbols : [];
        const mapped = rows.flatMap((raw) => {
          if (!raw || typeof raw !== 'object') return [];
          const item = raw as {name?:unknown;symbol?:unknown;description?:unknown;type?:unknown;exchange?:unknown};
          const symbol = String(item.symbol ?? item.name ?? '').trim().toUpperCase();
          if (!/^[A-Z0-9._/-]{3,24}$/.test(symbol)) return [];
          const type = String(item.type ?? 'Other');
          const text = `${type} ${symbol} ${String(item.description ?? '')}`.toLowerCase();
          const market: Exclude<ScannerMarket,'ALL'> = /forex|currency|fx/.test(text) ? 'FX' :
            /crypto|digital asset|coin/.test(text) ? 'CRYPTO' :
            /energy|oil|gas|crude|brent|wti/.test(text) ? 'ENERGY' :
            /index|indices|indices cfd/.test(text) ? 'INDICES' :
            /stock|equity|share/.test(text) ? 'STOCKS' :
            /metal|gold|silver|platinum|palladium/.test(text) ? 'METALS' : 'COMMODITIES';
          return [{ symbol, name: String(item.description ?? item.name ?? symbol), market,
            provider: String(item.exchange ?? 'BiQuote'), assetClass: type }];
        });
        const merged = new Map<string, typeof mapped[number]>();
        for (const item of mapped) if (!merged.has(item.symbol)) merged.set(item.symbol,item);
        for (const item of [
          {symbol:'BTCUSD',name:'Bitcoin / US Dollar',market:'CRYPTO' as const,provider:'BiQuote',assetClass:'Crypto Spot'},
          {symbol:'ETHUSD',name:'Ether / US Dollar',market:'CRYPTO' as const,provider:'BiQuote',assetClass:'Crypto Spot'},
          {symbol:'SOLUSD',name:'Solana / US Dollar',market:'CRYPTO' as const,provider:'BiQuote',assetClass:'Crypto Spot'},
        ]) merged.set(item.symbol,item);
        if (!alive) return;
        setMarketCatalogue([...merged.values()].sort((a,b)=>a.symbol.localeCompare(b.symbol)));
        setCatalogueState('READY'); setCatalogueError(null);
      } catch (error) {
        if (!alive) return;
        setCatalogueState('ERROR');
        setCatalogueError(error instanceof Error ? error.message : 'Market catalogue unavailable.');
      }
    };
    void loadCatalogue();
    const timer = window.setInterval(() => { void loadCatalogue(); }, 10 * 60_000);
    return () => { alive = false; window.clearInterval(timer); };
  }, []);

  const scannerSelectionKey = selectedScanSymbols.join('|');
  useEffect(() => {
    if (!feed.current || !selectedScanSymbols.length) return;
    let alive = true;
    let running = false;
    const currentFeed = feed.current;
    const catalogueBySymbol = new Map(marketCatalogue.map(item => [item.symbol,item]));
    const universe = selectedScanSymbols.slice(0, 12).map((item) => ({
      symbol: item,
      market: catalogueBySymbol.get(item)?.market ?? (watchlistGroups.FX.includes(item as never) ? 'FX' :
        item === 'XAUUSD' ? 'METALS' : 'CRYPTO') as Exclude<ScannerMarket,'ALL'>,
      provider: providerForSymbol(item),
    }));
    const scan = async () => {
      if (running) return;
      running = true; setScannerBusy(true); setScannerError(null);
      try {
        const rows: MarketScanInput[] = [];
        for (let index = 0; index < universe.length; index += 2) {
          const batch = universe.slice(index, index + 2);
          const batchRows = await Promise.all(batch.map(async ({ symbol: scanSymbol, market, provider }) => {
            const frames = ['4h', '1h', '15m', '5m'] as const;
            // Keep only one history request in flight per instrument. The previous
            // four-timeframe Promise.all multiplied by two symbols created up to
            // eight simultaneous BiQuote OHLC requests, which was triggering
            // provider timeouts on mobile and slower networks.
            const outcomes: Array<{
              timeframe: typeof frames[number];
              snapshot: ReturnType<typeof buildAnalysisSnapshot> | null;
              error: string | null;
            }> = [];
            for (const timeframe of frames) {
              const controller = new AbortController();
              // Higher-timeframe OHLC history can take longer at the provider.
              // Keep the scanner bounded while allowing 1H/4H requests more time.
              const timeoutMs = timeframe === '4h' || timeframe === '1h' ? 30000 : 20000;
              const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
              try {
                const bars = await currentFeed.getClosedBars({
                  symbol: scanSymbol, exchange: provider, interval: timeframe,
                  countBack: 250, noCache: true, signal: controller.signal,
                });
                const quality = currentFeed.getDataQuality(scanSymbol, timeframe);
                const seconds: Record<string, number> = {
                  '1m':60, '5m':300, '15m':900, '30m':1800,
                  '1h':3600, '4h':14400, '1d':86400,
                };
                const latestTime = bars.at(-1)?.time ?? 0;
                const age = Date.now() / 1000 - latestTime;
                const qualityReady = quality?.quality === 'GOOD' &&
                  quality.gaps === 0 && quality.rejected === 0 && quality.duplicates === 0;
                if (!bars.length) throw new Error('Provider returned no explicitly confirmed closed candles.');
                if (!bars.every((bar) => (bar as {isClosed?:boolean}).isClosed === true)) {
                  throw new Error('Provider close confirmation missing.');
                }
                if (!qualityReady) throw new Error(`Candle quality ${quality?.quality ?? 'UNASSESSED'} (gaps ${quality?.gaps ?? 'unknown'}, rejected ${quality?.rejected ?? 'unknown'}, duplicates ${quality?.duplicates ?? 'unknown'}).`);
                if (bars.length < 52) throw new Error(`Only ${bars.length}/52 minimum closed candles available.`);
                if (!latestTime || age < -60 || age > (seconds[timeframe] ?? 0) * 3) {
                  throw new Error(`Latest closed candle is stale or future-dated (${Number.isFinite(age) ? Math.round(age) + 's' : 'unknown'} old).`);
                }
                const snapshot = buildAnalysisSnapshot(bars);
                if (!snapshot.ready) throw new Error(snapshot.reason ?? 'Indicator evidence is not ready.');
                outcomes.push({ timeframe, snapshot, error: null });
              } catch (error) {
                const detail = controller.signal.aborted
                  ? `History request timed out after ${Math.round(timeoutMs / 1000)} seconds.`
                  : error instanceof Error ? error.message : 'Provider history unavailable.';
                outcomes.push({ timeframe, snapshot: null, error: detail });
              } finally {
                window.clearTimeout(timeout);
              }
            }
            const snapshots = Object.fromEntries(outcomes.flatMap(item =>
              item.snapshot ? [[item.timeframe, item.snapshot]] : [],
            ));
            const errors = outcomes.filter(item => item.error).map(item => `${item.timeframe.toUpperCase()}: ${item.error}`);
            return {
              symbol: scanSymbol, market, provider,
              result: buildMultiTimeframeConfluence(snapshots),
              error: errors.length ? errors.join(' · ') : null,
            };
          }));
          rows.push(...batchRows);
          if (!alive) return;
          setScannerRows(rankMarketScanRows(rows));
        }
        if (alive) { setScannerRows(rankMarketScanRows(rows)); setScannerUpdatedAt(Date.now()); }
      } catch (error) {
        if (alive) setScannerError(error instanceof Error ? error.message : 'Market scan failed.');
      } finally { running = false; if (alive) setScannerBusy(false); }
    };
    const manualScan = () => { void scan(); };
    window.addEventListener('silent-core-scan', manualScan);
    void scan();
    const timer = window.setInterval(() => { void scan(); }, 3 * 60_000);
    return () => { alive = false; window.clearInterval(timer); window.removeEventListener('silent-core-scan', manualScan); };
  // Re-run the scanner after authentication becomes available. Initial scans can
  // happen before the private archive bridge exists; without this dependency
  // those early market histories were never retried for archival.
  }, [scannerSelectionKey, marketCatalogue, archiveUser?.id]);

  function chooseSymbol(nextSymbol: string) {
    setDataQuality(null);
    feed.current?.setActiveSymbol(nextSymbol);
    setSymbol(nextSymbol);
    grid.current?.active().widget.setSymbol(nextSymbol, providerForSymbol(nextSymbol));
  }
  function chooseInterval(nextInterval: CandleInterval) { setInterval(nextInterval); setDataQuality(null); grid.current?.active().widget.setInterval(nextInterval); }

  const preparePatternHistory = useCallback(async (market: string, timeframes: readonly CandleInterval[]) => {
    if (!archiveUser) throw new Error('Sign in to SILENT CORE before preparing market history.');
    const currentFeed = feed.current;
    const bridge = archiveBridge.current;
    if (!currentFeed) throw new Error('The market data feed is not connected yet.');
    if (!bridge) throw new Error('The private candle archive is not initialized yet.');
    await bridge.connect();

    const uniqueFrames = [...new Set(timeframes)];
    const outcomes: Array<{ timeframe: CandleInterval; candles: number; error?: string }> = [];
    for (let index = 0; index < uniqueFrames.length; index += 2) {
      const batch = uniqueFrames.slice(index, index + 2);
      const results = await Promise.all(batch.map(async (timeframe) => {
        try {
          const bars = await currentFeed.getClosedBars({
            symbol: market,
            exchange: providerForSymbol(market),
            interval: timeframe,
            countBack: 500,
            noCache: true,
          });
          return { timeframe, candles: bars.length };
        } catch (error) {
          return {
            timeframe,
            candles: 0,
            error: error instanceof Error ? error.message : 'History request failed.',
          };
        }
      }));
      outcomes.push(...results);
    }
    const failures = outcomes.filter((item) => item.error);
    if (failures.length === outcomes.length) {
      throw new Error('No verified history could be archived for ' + market + ': ' +
        failures.map((item) => item.timeframe.toUpperCase() + ' ' + item.error).join(' · '));
    }
    return outcomes;
  }, [archiveUser?.id]);
  async function install() {
    if (!installPrompt) { setInstallHelp((visible) => !visible); return; }
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  }
  async function applyAppUpdate() {
    if (!('serviceWorker' in navigator)) {
      window.location.reload();
      return;
    }
    setUpdateCheck('checking');
    try {
      const registration = await navigator.serviceWorker.getRegistration(import.meta.env.BASE_URL);
      if (!registration) {
        await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, {
          scope: import.meta.env.BASE_URL,
          updateViaCache: 'none',
        });
        window.location.reload();
        return;
      }
      const activateWaiting = () => {
        if (registration.waiting) {
          registration.waiting.postMessage({ type: 'SKIP_WAITING' });
          setUpdateReady(false);
          return true;
        }
        return false;
      };
      if (activateWaiting()) return;
      registration.addEventListener('updatefound', () => {
        const installing = registration.installing;
        installing?.addEventListener('statechange', () => {
          if (installing.state === 'installed') {
            if (activateWaiting()) return;
            setUpdateCheck('current');
          }
        });
      }, { once: true });
      await registration.update();
      if (activateWaiting()) return;
      if (!registration.installing) setUpdateCheck('current');
    } catch (error) {
      console.error('SILENT CORE update check failed', error);
      setUpdateCheck('current');
    }
  }

  liveReportRef.current = confluence && pivotMap?.ready && pivotSignal ? {
    reportKey:`${symbol}|${timeframePreset}|${presetConfig.frames.join('-')}|${Math.floor(Date.now()/60_000)}`,
    provider:providerLabel(symbol),symbol,preset:timeframePreset,
    contextTimeframes:presetConfig.context,executionTimeframe:presetConfig.frames.at(-1) as '1m'|'5m'|'15m'|'30m'|'1h'|'4h'|'1d',
    asOf:Date.now()/1000,state:pivotSignal.state,direction:pivotSignal.direction,stage:pivotSignal.stage,reason:pivotSignal.reason,
    report:{
      confluence:{state:confluence.state,direction:confluence.direction,reason:confluence.reason,rows:confluence.rows},
      pivotMap:{primaryPeriod:pivotMap.primaryPeriod,intraday:pivotMap.intraday,daily:pivotMap.daily,weekly:pivotMap.weekly,levels:pivotMap.levels,zones:pivotMap.zones,convention:pivotMap.convention},
      execution:{setup:pivotSignal.setup??null,plan:pivotSignal.plan??null,pivotScore:pivotSignal.pivotScore??null,momentum:pivotSignal.momentum??null,volume:pivotSignal.volume??null},
      lastClosedExecutionCandle:pivotSignal.setup?.triggerTime??null,
    },
  } : null;

  useEffect(() => {
    if(!archiveUser) { setLiveReports([]); return; }
    let active=true;
    const load=async()=>{
      setLiveReportsLoading(true);setLiveReportsError(null);
      try {
        const rows=await loadLatestLiveAnalysisReports(supabaseClient,50);
        if(!active)return;
        setLiveReports(rows as typeof liveReports);
        setLiveReportsUpdatedAt(Date.now());
      } catch(error) {
        if(active)setLiveReportsError(error instanceof Error?error.message:'Could not load private live reports.');
      } finally {if(active)setLiveReportsLoading(false);}
    };
    const save=async()=>{
      const draft=liveReportRef.current;
      if(!draft)return;
      try {await saveLiveAnalysisReport(supabaseClient,draft);await load();}
      catch(error){if(active)setLiveReportsError(error instanceof Error?error.message:'Could not save the live analysis report.');}
    };
    void load();
    const timer=window.setInterval(()=>{void save();},60_000);
    return ()=>{active=false;window.clearInterval(timer);};
  },[archiveUser?.id]);

  const liveQuoteHealth = quote ? quoteFreshness(quote, clockNow) : null;
  const visibleFeedState: FeedState = liveQuoteHealth?.state === 'CLOSED'
    ? 'CLOSED'
    : liveQuoteHealth?.stale ? 'STALE' : feedState;
  const visibleMessage = liveQuoteHealth?.state === 'CLOSED'
    ? `MARKET CLOSED — last provider quote from ${quote?.timestamp ? new Date(quote.timestamp).toLocaleString() : 'unknown time'}; quote age ${liveQuoteHealth.ageSeconds}s.`
    : liveQuoteHealth?.stale
      ? `QUOTE STALE — no fresh provider update; last quote age ${liveQuoteHealth.ageSeconds}s.`
      : message;

  return <main data-device={deviceProfile.toLowerCase().replace(/[^a-z]+/g, '-')} className={`app-shell device-${deviceProfile.toLowerCase().replace(/[^a-z]+/g, '-')} ${activeWorkspace === 'analysis' || activeWorkspace === 'scanner' || activeWorkspace === 'patterns' ? 'analysis-active' : ''}`}>
    <header className="topbar">
      <div className="brand"><span className="brand-mark">SC</span><div><strong>SILENT CORE</strong><small>MARKET ANALYSIS TERMINAL</small></div></div>\n      <span className="device-profile" title="Automatically detected from device type and available viewport" aria-live="polite">{deviceProfile} MODE</span>
      <div className="header-actions">
        <button className="drawer-toggle" type="button" aria-label="Open navigation menu" aria-expanded={drawerOpen} aria-controls="sc-navigation-drawer" onClick={() => setDrawerOpen(true)}><span aria-hidden="true">☰</span><small>MENU</small></button>
        <span className={`status-dot ${visibleFeedState.toLowerCase()}`}></span><span className="status-label">{visibleFeedState}</span>
        {!installed && <button className="install-button" onClick={() => void install()}>{installPrompt ? 'INSTALL' : 'INSTALL APP'}</button>}
        <button className="install-button update-button" onClick={() => void applyAppUpdate()} disabled={updateCheck === 'checking'}>{updateReady ? 'UPDATE' : updateCheck === 'checking' ? 'CHECKING…' : updateCheck === 'current' ? 'CHECK AGAIN' : 'CHECK UPDATE'}</button>
        {installed && <span className="installed-label">INSTALLED</span>}
        {installHelp && !installed && <div className="pwa-install-help" role="status"><strong>Install SILENT CORE</strong><span>Android Chrome: open the browser menu ⋮ and choose Install app or Add to Home screen.</span><span>Desktop Chrome / Edge: use the install icon in the address bar or the browser menu.</span><span>iPhone Safari: Share → Add to Home Screen.</span><small>The installed shell can open offline; live quotes and analysis still require an internet connection.</small><button onClick={() => setInstallHelp(false)}>CLOSE</button></div>}
        <AccountPanel client={supabaseClient} archiveState={archiveState} archiveDetail={archiveMessage} onUserChange={handleArchiveUserChange} />
      </div>
    </header>
    {drawerOpen && <div className="drawer-backdrop" role="presentation" onClick={() => setDrawerOpen(false)} />}
    <aside id="sc-navigation-drawer" className={`navigation-drawer ${drawerOpen ? 'is-open' : ''}`} aria-label="SILENT CORE navigation" aria-hidden={!drawerOpen}>
      <div className="drawer-heading"><div><strong>SILENT CORE</strong><span>WORKSPACES</span></div><button type="button" aria-label="Close navigation menu" onClick={() => setDrawerOpen(false)}>×</button></div>
      <nav className="drawer-links">
        <button className={activeWorkspace === 'terminal' ? 'active' : ''} onClick={() => { setActiveWorkspace('terminal'); setDrawerOpen(false); }}> <span>▦</span> MARKET TERMINAL</button>
        <button className={activeWorkspace === 'analysis' ? 'active' : ''} onClick={() => { setActiveWorkspace('analysis'); setDrawerOpen(false); }}><span>⌁</span> LIVE ANALYSIS</button>
        <button className={activeWorkspace === 'scanner' ? 'active' : ''} onClick={() => { setActiveWorkspace('scanner'); setDrawerOpen(false); }}><span>⌕</span> MARKET SCANNER</button>
        <button className={activeWorkspace === 'patterns' ? 'active' : ''} onClick={() => { setActiveWorkspace('patterns'); setDrawerOpen(false); }}><span>◇</span> SIGNAL INTELLIGENCE</button>
        <button className={activeWorkspace === 'pine' ? 'active' : ''} onClick={() => { setActiveWorkspace('pine'); setDrawerOpen(false); }}><span>⌘</span> PINE LAB</button>
        <button className={activeWorkspace === 'research' ? 'active' : ''} onClick={() => { setActiveWorkspace('research'); setDrawerOpen(false); }}><span>◷</span> RESEARCH LAB</button>
      </nav>
      <div className="drawer-footer"><span className={`status-dot ${visibleFeedState.toLowerCase()}`}></span><span>{visibleFeedState} · READ ONLY</span><small>Market research only. No trade execution.</small></div>
    </aside>
    <section className="terminal-workspace" hidden={activeWorkspace !== 'terminal'}>
    <section className="market-strip">
      <div><span className="eyebrow">INSTRUMENT</span><strong>{symbol}</strong></div>
      <div><span className="eyebrow">MID PRICE</span><strong>{quote ? quote.mid.toLocaleString(undefined, { maximumFractionDigits: 6 }) : '—'}</strong></div>
      <div><span className="eyebrow">BID / ASK</span><strong>{quote ? `${quote.bid} / ${quote.ask}` : '—'}</strong></div>
      <div><span className="eyebrow">SPREAD</span><strong>{quote ? quote.spread : '—'}</strong></div>
      <div><span className="eyebrow">QUOTE AGE</span><strong>{liveQuoteHealth ? `${liveQuoteHealth.ageSeconds}s` : '—'}</strong></div>
      <div><span className="eyebrow">MARKET SESSION</span><strong>{liveQuoteHealth?.state ?? 'UNKNOWN'}</strong></div>
    </section>
    <div className="watchlist-wrap">
      <nav className="watchlist-filters" aria-label="Watchlist market groups">
        {(Object.keys(watchlistGroups) as WatchlistGroup[]).map((group) => <button key={group} className={watchlistGroup === group ? 'active' : ''} onClick={() => setWatchlistGroup(group)}>{group}</button>)}
      </nav>
      <nav className="watchlist" aria-label="Quick watchlist">
        {watchlistGroups[watchlistGroup].map((item) => <button key={item} className={symbol === item ? 'active' : ''} onClick={() => chooseSymbol(item)}>{item}</button>)}
      </nav>
    </div>
    <section className="chart-section">
      <div className="chart-heading"><div><span className="eyebrow">OHLC MARKET CHART</span><h1>{symbol}</h1></div>
        <div className="intervals" aria-label="Chart timeframe">{intervals.map((value) => <button key={value} className={interval === value ? 'active' : ''} onClick={() => chooseInterval(value)}>{value.toUpperCase()}</button>)}</div>
      </div>
      <div className="chart-host" ref={chartHost} />
      <div className="feed-note"><span>{visibleMessage}</span><span>MARKET DATA BY {providerLabel(symbol)} · READ ONLY · NO EXECUTION</span></div>
      <section className="data-quality-panel" aria-live="polite">
        <div className="quality-heading"><strong>CANDLE DATA QUALITY</strong><span>{dataQuality && dataQuality.symbol === symbol && dataQuality.interval === interval ? dataQuality.report.quality : 'WAITING FOR HISTORY'}</span></div>
        {dataQuality && dataQuality.symbol === symbol && dataQuality.interval === interval ? <div className="quality-metrics">
          <span>Accepted <b>{dataQuality.report.accepted}</b></span>
          <span>Rejected <b>{dataQuality.report.rejected}</b></span>
          <span>Duplicates <b>{dataQuality.report.duplicates}</b></span>
          <span>Missing intervals <b>{dataQuality.report.gaps}</b></span>
          <span>Latest bar age <b>{dataQuality.report.latestBarAgeSeconds === null ? '—' : `${dataQuality.report.latestBarAgeSeconds}s`}</b></span>
          <span>Local cache <b>{cacheHealth?.state ?? 'CHECKING'}</b></span>
          <span>Device network <b>{browserOnline ? 'ONLINE' : 'OFFLINE'}</b></span>
          <span>Browser storage <b>{storageInfo?.quota ? `${Math.round((storageInfo.usage ?? 0) / 1048576)} / ${Math.round(storageInfo.quota / 1048576)} MB` : 'UNAVAILABLE'}</b></span>
        </div> : <p>Quality is reported after historical candles load for the selected instrument and timeframe.</p>}
        {cacheHealth?.state === 'DEGRADED' && <p>History fallback notice: {cacheHealth.detail ?? 'Local storage is unavailable.'} Cached or archived candles are historical evidence, not a live quote. Live updates remain dependent on the provider stream.</p>}
      </section>
    </section>
    <section className="indicator-categories">
      <div className="section-heading"><div><span className="eyebrow">ANALYSIS TOOLBOX</span><h2>Indicators</h2></div><span className="muted">Two categories · Shared chart</span></div>
      <div className="category-grid">
        <article className="category-card technical"><span className="category-icon">◫</span><div><h3>Technical Analysis</h3><p>Trend · Momentum · Volatility · Volume</p></div><button onClick={() => grid.current?.active().widget.openIndicatorPicker()}>OPEN STUDIES</button></article>
        <article className="category-card institutional"><span className="category-icon">⌖</span><div><h3>Institutional Analysis</h3><p>Structure · Liquidity · Imbalances · Order flow</p></div><button onClick={() => { grid.current?.active().widget.openIndicatorPicker(); document.getElementById('institutional-readout')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>OPEN SMC STUDIES</button></article>
      </div>

    </section>
    </section>
    {activeWorkspace === 'analysis' && <section className="workspace-panel analysis-workspace">
      <div className="section-heading"><div><span className="eyebrow">PROVIDER-DERIVED MARKET INTELLIGENCE</span><h1>Live Analysis</h1></div><span className="muted">{symbol} · AUTO REFRESH</span></div>
      <p className="workspace-copy">Confluence, technical indicators and confirmed institutional price-action calculations for the selected instrument. Use the interactive controls to switch views.</p>
      {(() => {
        const researchContext = assessResearchContext(researchRun, symbol, interval);
        return <section className="notice-panel research-context-panel" aria-live="polite">
          <div className="readout-heading"><div><span className="eyebrow">CHECKPOINT 11 · RESEARCH CONTEXT</span><h3>Historical research evidence</h3></div><strong className={researchContext.matched ? 'confluence-wait' : 'muted'}>{researchContext.label}</strong></div>
          <p>{researchContext.explanation}</p>
          {researchContext.matched && <>
            <div className="readout-metrics">
              <span>Research run <b>{new Date(researchContext.completedAt!).toLocaleString()}</b></span>
              <span>Test trades <b>{researchContext.testTrades}</b></span>
              <span>Test return <b>{formatMetric(researchContext.testReturnPct,2)}%</b></span>
              <span>Buy & hold <b>{formatMetric(researchContext.buyHoldReturnPct,2)}%</b></span>
              <span>Test max drawdown <b>{formatMetric(researchContext.maxDrawdownPct,2)}%</b></span>
            </div>
            <p className="analysis-footnote">Matched to {symbol} · {interval.toUpperCase()}. This is a historical, local backtest summary—not live confluence, a probability of profit, a trade signal, or an execution instruction. It is not refreshed automatically when new candles arrive. Rerun Research Lab to update it.</p>
          </>}
          {!researchContext.matched && <p className="analysis-footnote">Research evidence is kept separate from live indicator calculations. A result from another symbol or timeframe is never reused.</p>}
          <div className="workspace-actions"><button onClick={() => setActiveWorkspace('research')}>OPEN RESEARCH LAB</button></div>
        </section>;
      })()}
      <section className="indicator-readout analysis-readout" aria-live="polite">
        <div className="readout-heading"><div><span className="eyebrow">CALCULATED FROM PROVIDER OHLCV</span><h3>Live analysis snapshot</h3></div><span className="readout-status">{analysis ? (analysis.ready ? 'READY' : 'WARMING UP') : 'LOADING'}</span></div>

        {(() => {
          // Directional evidence and trade qualification are separate outputs.
          // A valid bearish/bullish bias must remain visible even when a setup is WAIT.
          const meterValid = Boolean(analysis?.ready && !analysisError && confluence &&
            confluence.rows.length > 0 && confluence.rows.every(row => {
              const seconds = ({ '1m':60, '5m':300, '15m':900, '30m':1800, '1h':3600, '4h':14400, '1d':86400 } as Record<string,number>)[row.timeframe];
              return row.ready && seconds !== undefined && typeof row.latestAgeSeconds === 'number' &&
                Number.isFinite(row.latestAgeSeconds) && row.latestAgeSeconds <= seconds * 3 && !['STALE','MISSING','ERROR','UNASSESSED'].includes(String(row.providerQuality).toUpperCase());
            }));
          const delta = (confluence?.bullishPercent ?? 0) - (confluence?.bearishPercent ?? 0);
          const position = !meterValid ? 'wait' : delta >= 35 ? 'strong-buy' : delta >= 12 ? 'buy' :
            delta <= -35 ? 'strong-sell' : delta <= -12 ? 'sell' : 'neutral';
          const labels = { 'strong-sell':'STRONG SELL BIAS', sell:'SELL BIAS', neutral:'NEUTRAL', buy:'BUY BIAS', 'strong-buy':'STRONG BUY BIAS', wait:'WAIT / UNASSESSED' };
          const conflictDetails = confluence?.rows.flatMap(row => row.conflicts.map(detail => `${row.timeframe.toUpperCase()}: ${detail}`)) ?? [];
          const evidencePercent = delta < 0 ? confluence?.bearishPercent ?? 0 : confluence?.bullishPercent ?? 0;
          const reason = !meterValid ? (confluence?.reason ?? analysisError ?? 'Waiting for fresh, complete provider evidence.') :
            confluence?.state !== 'ALIGNED'
              ? `${delta < 0 ? 'Bearish' : delta > 0 ? 'Bullish' : 'Neutral'} evidence leads (${evidencePercent}% weighted agreement), but trade qualification remains WAIT: ${confluence?.reason ?? 'setup conditions are incomplete'}${conflictDetails.length ? ` Details: ${conflictDetails.join('; ')}` : ''}`
              : position === 'neutral' ? 'Fresh multi-timeframe evidence is balanced.' :
              'Evidence-weighted direction from confirmed closed-candle analysis. Trade qualification is separately reviewed below.';
          const meterStatus = !meterValid ? 'WAIT' : confluence?.state === 'ALIGNED' ? 'EVIDENCE VALID' : 'BIAS ONLY · SETUP WAIT';
          return <div className={`direction-meter meter-reading-${position}`} role="img" aria-label={labels[position]}>
            <div className="readout-heading"><div><span className="eyebrow">FIVE-POSITION SHAKY METER</span><h3>Directional evidence</h3></div><span className="readout-status">{meterStatus}</span></div>
            <div className="direction-meter-track" aria-hidden="true"><span className="meter-zone meter-strong-sell"></span><span className="meter-zone meter-sell"></span><span className="meter-zone meter-neutral"></span><span className="meter-zone meter-buy"></span><span className="meter-zone meter-strong-buy"></span><span className="meter-needle"></span></div>
            <div className="direction-meter-labels"><span>STRONG SELL</span><span>SELL</span><span>NEUTRAL</span><span>BUY</span><span>STRONG BUY</span></div>
            <div className="direction-meter-state"><strong>{labels[position]}</strong><span>{reason}</span></div>
          </div>;
        })()}
        <nav className="analysis-tabs" aria-label="Analysis sections">
          <button className={analysisView === 'all' ? 'active' : ''} onClick={() => setAnalysisView('all')}>OVERVIEW</button>
          <button className={analysisView === 'confluence' ? 'active' : ''} onClick={() => setAnalysisView('confluence')}>CONFLUENCE</button>
          <button className={analysisView === 'technical' ? 'active' : ''} onClick={() => setAnalysisView('technical')}>TECHNICAL</button>
          <button className={analysisView === 'institutional' ? 'active' : ''} onClick={() => setAnalysisView('institutional')}>INSTITUTIONAL</button>
        </nav>

      <section className={`confluence-panel ${analysisView !== 'all' && analysisView !== 'confluence' ? 'analysis-hidden' : ''}`} aria-live="polite">
        <div className="confluence-heading">
          <div><span className="eyebrow">CHECKPOINT 7 · MULTI-TIMEFRAME</span><h3>Human-style confluence review</h3></div>
          <strong className={confluence?.state === 'ALIGNED' ? 'confluence-aligned' : 'confluence-wait'}>{confluence?.state ?? 'LOADING'}</strong>
        </div>
        <div className="timeframe-preset-controls">
          <span className="eyebrow">SELECT YOUR TRADING STYLE</span>
          <div className="preset-buttons" role="group" aria-label="Multi-timeframe preset">
            <button className={timeframePreset==='classic'?'active':''} onClick={()=>setTimeframePreset('classic')}>CLASSIC INTRADAY</button>
            <button className={timeframePreset==='fast'?'active':''} onClick={()=>setTimeframePreset('fast')}>FAST / SCALPING</button>
            <button className={timeframePreset==='slow'?'active':''} onClick={()=>setTimeframePreset('slow')}>SLOWER INTRADAY</button>
          </div>
          {timeframePreset==='fast' && <div className="preset-selectors">
            <label>CONTEXT / MAJOR LEVELS<select value={fastContextTimeframe} onChange={event=>setFastContextTimeframe(event.target.value as '1h'|'15m')}><option value="1h">1H</option><option value="15m">15M</option></select></label>
            <label>ENTRY TIMEFRAME<select value={fastExecutionTimeframe} onChange={event=>setFastExecutionTimeframe(event.target.value as '5m'|'1m')}><option value="5m">5M</option><option value="1m">1M</option></select></label>
          </div>}
          {timeframePreset==='slow' && <div className="preset-selectors">
            <label>KEY ZONES<select value={slowContextTimeframe} onChange={event=>setSlowContextTimeframe(event.target.value as '1d'|'4h')}><option value="1d">1D</option><option value="4h">4H</option></select></label>
            <label>SETUP TIMEFRAME<select value={slowSetupTimeframe} onChange={event=>setSlowSetupTimeframe(event.target.value as '30m'|'15m')}><option value="30m">30M</option><option value="15m">15M</option></select></label>
          </div>}
          <div className="preset-flow"><strong>{presetConfig.name}</strong><span>{presetConfig.roles.join('  →  ')}</span></div>
        </div>

        <p className="confluence-reason">{confluenceError ? `History error: ${confluenceError}` : confluence?.reason ?? 'Loading selected preset provider candles…'}</p>
        {confluence && <div className="confluence-frames">
          {confluence.rows.map((row) => <div className="confluence-frame" key={row.timeframe}>
            <strong>{row.timeframe.toUpperCase()}</strong><small>{row.role}</small><b>{row.ready ? row.direction.toUpperCase() : 'WAIT'}</b>
            <span>{row.ready ? `${row.score}/${row.maxScore} evidence · ${row.providerCandleCount ?? '—'} candles · ${row.latestAgeSeconds ?? '—'}s old · ${row.providerQuality ?? 'UNASSESSED'}` : row.reason ?? 'History incomplete'}</span>
          </div>)}
        </div>}
        {confluence && <div className="confluence-meter">
          <span>BULLISH EVIDENCE <b>{confluence.bullishPercent}%</b></span>
          <span>BEARISH EVIDENCE <b>{confluence.bearishPercent}%</b></span>
        </div>}
        <p className="analysis-footnote">Evidence agreement is not win probability. WAIT is intentional when history is incomplete, timeframes conflict, or confirmation is missing. This panel does not generate orders or replace human risk assessment.</p>
        <section className="pivot-map-panel">
          <div className="section-heading"><div><strong>MULTI-PERIOD PIVOT MAP</strong><span>Operative trading-style levels · other intraday periods · daily/weekly context</span></div><b>{pivotMap?.ready ? 'MAP READY' : 'WAIT / DATA'}</b></div>
          {pivotMapError && <p className="analysis-warning">{pivotMapError}</p>}
          {pivotMap?.ready && <>
            <p className="confluence-reason">Reference bias: {(pivotMap.bias ?? 'UNASSESSED').replaceAll('_',' ')} · operative source: {pivotMap.primaryPeriod ?? 'NOT SET'} · {pivotMap.convention}</p>
            {(() => {
              const primary = pivotMap.primaryPeriod ?? '';
              const optionalPeriods = [...new Set([
                ...Object.keys(pivotMap.intradaySources ?? {}).map((timeframe) => 'INTRADAY_' + timeframe.toUpperCase()),
                'DAILY', 'WEEKLY',
              ])].filter((period) => pivotMap.levels.some((level) => level.period === period));
              const selected = pivotDisplayPeriod === 'OPERATIVE' ? primary
                : optionalPeriods.includes(pivotDisplayPeriod) ? pivotDisplayPeriod : primary;
              const order = ['P', 'S1', 'R1', 'S2', 'R2', 'S3', 'R3', 'S4', 'R4'];
              const families = ['CLASSIC', 'FIBONACCI', 'CAMARILLA', 'WOODIE', 'DEMARK'];
              return <div className="pivot-period-view">
                <div className="pivot-period-tabs" role="group" aria-label="Pivot period selector">
                  <button className={pivotDisplayPeriod === 'OPERATIVE' ? 'active' : ''} onClick={() => setPivotDisplayPeriod('OPERATIVE')}>OPERATIVE · {primary.replace('INTRADAY_', '') || '—'}</button>
                  {optionalPeriods.filter((period) => period !== primary).map((period) =>
                    <button key={period} className={pivotDisplayPeriod === period ? 'active' : ''} onClick={() => setPivotDisplayPeriod(period)}>{period.replace('INTRADAY_', '').replace('DAILY', '1D DAILY').replace('WEEKLY', '1W WEEKLY')}</button>
                  )}
                </div>
                <div className="pivot-family-grid">
                  {families.map((family) => {
                    const rows = pivotMap.levels.filter((level) => level.period === selected && level.family === family)
                      .slice().sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
                    return <article className="pivot-family-card" key={family}>
                      <strong>{family}</strong>
                      {rows.length ? <div className="pivot-family-levels">
                        {rows.map((level) => <span key={level.name}><small>{level.name}</small><b>{formatMetric(level.price, 8)}</b></span>)}
                      </div> : <p className="analysis-muted">No verified levels for this period.</p>}
                    </article>;
                  })}
                </div>
                <p className="analysis-footnote">Showing {selected.replace('INTRADAY_', '') || 'operative'} levels only. Switch periods to compare sources without compressing every timeframe into one panel.</p>
              </div>;
            })()}
            <div className="pivot-overlap-list"><strong>MULTI-PERIOD / FAMILY CONFLUENCE</strong>
              {pivotMap.zones.length ? pivotMap.zones.map((zone,index)=><span key={index}>{zone.levels.map((level)=>(level.period+' '+level.family+' '+level.name)).join(' + ')} · {formatMetric(zone.low)}–{formatMetric(zone.high)}</span>) : <span>No cross-period level overlap within the configured 0.05% tolerance.</span>}
            </div>
          </>}
          <div className="pivot-trade-plan">
            <div className="section-heading"><div><strong>PIVOT REACTION / TRADE PLAN</strong><span>{presetConfig.frames.at(-1)?.toUpperCase()} closed-candle execution</span></div><b>{pivotSignal?.state === 'SIGNAL' ? 'SIGNAL' : pivotSignal?.stage ?? 'WAIT'}</b></div>
            <p className="confluence-reason">{pivotSignal?.reason ?? 'Waiting for aligned context, valid pivot levels and execution candles.'}</p>
            {pivotSignal?.setup && <p className="analysis-footnote">Setup: {pivotSignal.setup.type.replaceAll('_',' ')} · {pivotSignal.setup.pivotPeriod ?? pivotMap?.primaryPeriod ?? '—'} · families {pivotSignal.setup.pivotFamilies?.join(', ') ?? '—'} · zone {formatMetric(pivotSignal.setup.zoneLow)}–{formatMetric(pivotSignal.setup.zoneHigh)}</p>}
            {pivotSignal?.pivotScore && <p className="analysis-footnote">Pivot reaction score: {formatMetric(pivotSignal.pivotScore.score,1)}/100 · {pivotSignal.pivotScore.state} · closed-candle reaction: {Object.entries(pivotSignal.pivotScore.components).map(([name,value])=>name.replaceAll('_',' ')+' '+formatMetric(value,1)).join(' · ')}. {pivotSignal.pivotScore.methodology}</p>}
            {pivotSignal?.pivotScore?.confluence && <p className="analysis-footnote">Multi-period pivot contribution: {Object.entries(pivotSignal.pivotScore.confluence.score_breakdown).map(([name,value])=>name.replaceAll('_',' ')+' +'+formatMetric(value,1)).join(' · ')}. Operative families: {pivotSignal.pivotScore.confluence.operative_families.join(', ') || '—'} · Other aligned intraday periods: {pivotSignal.pivotScore.confluence.other_intraday_periods.join(', ') || '—'} · Macro context: {pivotSignal.pivotScore.confluence.macro_periods.join(', ') || '—'}.</p>}
            <div className="pivot-plan-grid" aria-live="polite">
              <span>ENTRY <b>{pivotSignal?.plan ? formatMetric(pivotSignal.plan.entry) : '—'}</b></span>
              <span>TP1 <b>{pivotSignal?.plan ? formatMetric(pivotSignal.plan.tp1) : '—'}</b></span>
              <span>TP2 <b>{pivotSignal?.plan ? formatMetric(pivotSignal.plan.tp2) : '—'}</b></span>
              <span>STOP LOSS <b>{pivotSignal?.plan ? formatMetric(pivotSignal.plan.sl) : '—'}</b></span>
              <span>R:R TO TP1 <b>{pivotSignal?.plan ? `${formatMetric(pivotSignal.plan.riskReward1,2)}:1` : 'WAIT / UNASSESSED'}</b></span>
            </div>
            {pivotSignal?.volume && <p className="analysis-footnote">Volume: {pivotSignal.volume.reason} Momentum: {pivotSignal.momentum?.reason ?? 'Not assessed.'}</p>}
            <p className="analysis-footnote">Signal levels are analytical proposals from closed candles and confirmed pivot prices. They are not orders. Position sizing and the existing risk policy must be applied separately.</p>
          </div>
          <p className="analysis-footnote">The operative pivot set uses the previous completed {presetConfig.pivotTimeframe} candle. Daily and weekly pivots remain context and target references only; the selected style's operative pivots must be touched and confirmed by closed-candle reaction. Daily/weekly boundaries use UTC and may differ from FX rollover or exchange sessions. Score is a heuristic, not a probability or verified win rate.</p>
        </section>

      </section>
        {analysisError && <p className="analysis-warning">Analysis refresh failed: {analysisError}. Last successful values are not treated as current.</p>}
        {!analysis && !analysisError && <p className="analysis-muted">Loading up to 250 verified candles for {symbol} · {interval}…</p>}
        {analysis && <div className="readout-grid">
          <div className={`readout-group ${analysisView !== 'all' && analysisView !== 'technical' ? 'analysis-hidden' : ''}`}><strong>TECHNICAL</strong>
            <div className="readout-metrics">
              <span>EMA 20 <b>{formatMetric(analysis.technical?.ema20)}</b></span>
              <span>EMA 50 <b>{formatMetric(analysis.technical?.ema50)}</b></span>
              <span>RSI 14 <b>{formatMetric(analysis.technical?.rsi14, 2)}</b></span>
              <span>MACD <b>{formatMetric(analysis.technical?.macd, 5)}</b></span>
              <span>ATR 14 <b>{formatMetric(analysis.technical?.atr14, 5)}</b></span>
              <span>VWAP* <b>{formatMetric(analysis.technical?.vwap, 5)}</b></span>
              <span>OBV* <b>{formatMetric(analysis.technical?.obv, 2)}</b></span>
              <span>CCI <b>{formatMetric(analysis.technical?.cci, 2)}</b></span>
              <span>MFI* <b>{formatMetric(analysis.technical?.mfi, 2)}</b></span>
            </div>
          </div>
          <div className={`readout-group ${analysisView !== 'all' && analysisView !== 'institutional' ? 'analysis-hidden' : ''}`} id="institutional-readout"><strong>INSTITUTIONAL · CONFIRMED EVENTS</strong>
            <div className="readout-metrics">
              <span>Structure bias <b>{analysis.institutional?.structure.bias.toUpperCase() ?? '—'}</b></span>
              <span>Latest structure <b>{analysis.institutional?.structure.latest ? analysis.institutional.structure.latest.type+' '+analysis.institutional.structure.latest.direction : 'NONE'}</b></span>
              <span>FVG zones <b>{analysis.institutional?.fairValueGaps.length ?? 0}</b></span>
              <span>Active FVG <b>{analysis.institutional?.fairValueGaps.filter((x) => !x.mitigated).length ?? 0}</b></span>
              <span>Order blocks <b>{analysis.institutional?.orderBlocks.length ?? 0}</b></span>
              <span>Active blocks <b>{analysis.institutional?.orderBlocks.filter((x) => !x.mitigated).length ?? 0}</b></span>
              <span>Equal highs/lows <b>{analysis.institutional?.equalLevels.length ?? 0}</b></span>
              <span>Liquidity sweeps <b>{analysis.institutional?.liquiditySweeps.length ?? 0}</b></span>
              <span>Inverse FVG <b>{analysis.institutional?.inverseFairValueGaps.length ?? 0}</b></span>
              <span>Balanced price ranges <b>{analysis.institutional?.balancedPriceRanges.length ?? 0}</b></span>
              <span>Displacement events <b>{analysis.institutional?.displacement.length ?? 0}</b></span>
              <span>OTE zone <b>{analysis.institutional?.optimalTradeEntry ? analysis.institutional.optimalTradeEntry.direction.toUpperCase() : '—'}</b></span>
              <span>Session levels <b>{analysis.institutional?.sessions.length ?? 0}</b></span>
              <span>Previous D/W/M <b>{(analysis.institutional?.previousDayLevels.length ?? 0)+(analysis.institutional?.previousWeekLevels.length ?? 0)+(analysis.institutional?.previousMonthLevels.length ?? 0)}</b></span>
              <span>Range position <b>{analysis.institutional?.premiumDiscount?.zone.toUpperCase() ?? '—'}</b></span>
            </div>
          </div>
        </div>}
        <p className="analysis-footnote">* VWAP, OBV and MFI require provider volume. If volume is missing or unreliable, these readings are incomplete. Pivot-based structure confirms only after its right-side bars close. Metrics refresh from provider history every 10 seconds; this panel does not place trades.</p>
      </section>
    </section>}

    {activeWorkspace === 'scanner' && <section className="workspace-panel scanner-workspace">
      <div className="section-heading"><div><span className="eyebrow">CHECKPOINT 8 · MULTI-MARKET DISCOVERY</span><h1>Market Scanner</h1></div><span className="muted">{scannerBusy ? 'SCANNING' : 'READ ONLY'}</span></div>
      <p className="workspace-copy">Browse the provider catalogue, choose a controlled scan universe, then compare independent 4H, 1H, 15M and 5M confluence. The catalogue is broader than the active scan list; only selected instruments are queried.</p>
      <section className="catalogue-panel">
        <div className="catalogue-heading"><strong>MARKET CATALOGUE</strong><span>{catalogueState} · {marketCatalogue.length.toLocaleString()} RECENTLY QUOTED INSTRUMENTS</span></div>
        <div className="catalogue-tools"><input aria-label="Search market catalogue" value={catalogueQuery} onChange={event=>setCatalogueQuery(event.target.value)} placeholder="Search symbol or instrument name…" /><span>{selectedScanSymbols.length}/12 SELECTED</span></div>
        <div className="catalogue-groups">{(['ALL','FX','CRYPTO','METALS','COMMODITIES','ENERGY','INDICES','STOCKS'] as ScannerMarket[]).map(value=><button key={value} className={scannerMarket===value?'active':''} onClick={()=>setScannerMarket(value)}>{value}</button>)}</div>
        <div className="catalogue-list">
          {marketCatalogue.filter(item=>(scannerMarket==='ALL'||item.market===scannerMarket)&&(!catalogueQuery||item.symbol.toLowerCase().includes(catalogueQuery.toLowerCase())||item.name.toLowerCase().includes(catalogueQuery.toLowerCase()))).slice(0,80).map(item=><label key={item.symbol} className="catalogue-item"><input type="checkbox" checked={selectedScanSymbols.includes(item.symbol)} disabled={!selectedScanSymbols.includes(item.symbol)&&selectedScanSymbols.length>=12} onChange={event=>setSelectedScanSymbols(current=>event.target.checked?[...current,item.symbol].slice(0,12):current.filter(value=>value!==item.symbol))} /><span><b>{item.symbol}</b><small>{item.name}</small></span><em>{item.market}</em><small>{item.provider}</small></label>)}
          {!marketCatalogue.length&&<p className="analysis-muted">{catalogueState==='LOADING'?'Loading BiQuote catalogue…':catalogueError??'No catalogue instruments returned.'}</p>}
        </div>
        <div className="catalogue-footer"><span>{catalogueError??'BiQuote catalogue · quoted within the last 7 days · refreshed every 10 minutes'}</span><button onClick={()=>setSelectedScanSymbols(watchlist)}>RESET TO QUICK LIST</button></div>
      </section>
      <div className="scanner-controls">
        <span className="scanner-active-market">MARKET FILTER: {scannerMarket}</span>
        <div className="scanner-control-group" aria-label="Signal filter">{(['ALL','ALIGNED','WAIT','BULLISH','BEARISH'] as ScannerFilter[]).map((value) => <button key={value} className={scannerFilter === value ? 'active' : ''} onClick={() => setScannerFilter(value)}>{value}</button>)}</div>
        <div className="scanner-control-group" aria-label="Timeframe readiness filter">{(['ALL','4h','1h','15m','5m'] as ScannerTimeframe[]).map((value) => <button key={value} className={scannerTimeframe === value ? 'active' : ''} onClick={() => setScannerTimeframe(value)}>{value.toUpperCase()}</button>)}</div>
      </div>
      <div className="scanner-summary"><span>UNIVERSE <b>{scannerRows.length}/{selectedScanSymbols.length}</b></span><span>ALIGNED CONTEXT <b>{scannerRows.filter(row=>row.state==='ALIGNED').length}</b></span><span>WAIT / DATA <b>{scannerRows.filter(row=>row.state!=='ALIGNED').length}</b></span><span>UPDATED <b>{scannerUpdatedAt ? new Date(scannerUpdatedAt).toLocaleTimeString('en-NG',{hour:'2-digit',minute:'2-digit',second:'2-digit'}) : '—'}</b></span><button className="scanner-refresh" disabled={scannerBusy} onClick={() => window.dispatchEvent(new Event('silent-core-scan'))}>SCAN NOW</button></div>
      {scannerError && <p className="analysis-warning">{scannerError}</p>}
      <div className="scanner-table-wrap"><table className="scanner-table"><thead><tr><th>RANK</th><th>INSTRUMENT</th><th>MARKET</th><th>BIAS</th><th>4H</th><th>1H</th><th>15M</th><th>5M</th><th>EVIDENCE</th><th>STATUS</th><th></th></tr></thead><tbody>
        {scannerRows.filter(row=>(scannerMarket==='ALL'||row.market===scannerMarket)&&(scannerFilter==='ALL'||(scannerFilter==='ALIGNED'&&row.state==='ALIGNED')||(scannerFilter==='WAIT'&&row.state!=='ALIGNED')||(scannerFilter==='BULLISH'&&row.direction==='bullish')||(scannerFilter==='BEARISH'&&row.direction==='bearish'))&&(scannerTimeframe==='ALL'||row.timeframes.some(frame=>frame.timeframe===scannerTimeframe&&frame.ready))).map((row,index)=><tr key={row.symbol}><td>{row.state==='ALIGNED'?index+1:'—'}</td><td><strong>{row.symbol}</strong><small>{row.provider}</small>{row.error&&<small className="scanner-error-detail">{row.error}</small>}</td><td>{row.market}</td><td>{row.direction.toUpperCase()}</td>{row.timeframes.map((frame)=><td key={frame.timeframe}>{frame.ready?frame.direction.toUpperCase():'WAIT'}</td>)}<td><strong>{row.evidencePercent===null?'—':row.evidencePercent+'%'}</strong><small>{row.evidenceLabel}</small></td><td><span className={row.state==='ALIGNED'?'scanner-qualified':'scanner-wait'}>{row.state==='ALIGNED'?'ALIGNED CONTEXT':row.error?'DATA ERROR':'WAIT'}</span><small title={row.reason}>{row.reason}</small></td><td><button className="scanner-open" onClick={()=>{chooseSymbol(row.symbol);setActiveWorkspace('terminal');}}>OPEN CHART</button></td></tr>)}
      </tbody></table></div>
      {!scannerRows.length && <p className="analysis-muted">Waiting for the first provider scan…</p>}
      <p className="analysis-footnote">Scanner output is an evidence-agreement index, not a probability of profit. ALIGNED means the Checkpoint 7 rules passed; it is not an entry instruction. Data errors and missing timeframes remain WAIT. Coverage is limited to the selected maximum of 12 instruments. BiQuote catalogue entries are candidates, not proof that every timeframe has usable history; unsupported or unavailable histories remain DATA ERROR / WAIT.</p>
    </section>}

        <PatternIntelligencePanel
      client={supabaseClient}
      userId={archiveUser?.id ?? null}
      symbol={symbol}
      symbols={selectedScanSymbols}
      prepareHistory={preparePatternHistory}
      feedReady={feedReady}
      tradingStyle={timeframePreset === 'fast' ? 'FAST_SCALPING' : timeframePreset === 'slow' ? 'SLOWER_INTRADAY' : 'CLASSIC_INTRADAY'}
      executionTimeframe={presetConfig.frames.at(-1) ?? '5m'}
      pivotSignal={pivotSignal}
      active={activeWorkspace === 'patterns'}
      onSelectSymbol={chooseSymbol}
    />

    {activeWorkspace === 'pine' && <section className="workspace-panel">
      <div className="section-heading"><div><span className="eyebrow">PINE SCRIPT-COMPATIBLE RUNTIME</span><h1>Pine Lab</h1></div><span className="muted">{pineStatus}</span></div>
      <p className="workspace-copy">Run a supported indicator against the active chart's current BiQuote candles. Results are computed locally in a worker to keep the chart responsive. This is not a hardened security sandbox; only run scripts you trust. Chart overlays, inputs and live recalculation are the next integration stage.</p>
      <label className="editor-label" htmlFor="pine-source">SCRIPT SOURCE</label>
      <textarea id="pine-source" className="pine-editor" spellCheck={false} value={pineDraft} onChange={(event) => setPineDraft(event.target.value)} />
      <div className="workspace-actions">
        <button disabled={pineStatus === 'LOADING DATA' || pineStatus === 'RUNNING'} onClick={() => void runPineScript()}>RUN INDICATOR</button>
        <button disabled={pineStatus !== 'RUNNING'} onClick={stopPineScript}>STOP</button>
        <button onClick={() => { setPineDraft('//@version=6\nindicator("My SILENT CORE script")\nplot(ta.ema(close, 20), "EMA 20")'); setPineResult(null); setPineError(null); setPineStatus('IDLE'); }}>RESET EXAMPLE</button>
      </div>
      {pineError && <p className="analysis-warning">{pineError}</p>}
      {pineResult && <div className="notice-panel">
        <strong>COMPUTED PLOT OUTPUTS · {pineResult.symbol} · {pineResult.interval.toUpperCase()}</strong>
        <p>{pineResult.bars} provider candles processed · {pineResult.overlay ? 'PRICE OVERLAY' : 'SEPARATE INDICATOR PANE'} · {pineResult.alerts} alert event(s) captured locally; no notifications or orders were sent.</p>
        <div className="readout-metrics">{pineResult.plots.map((plot) => <span key={plot.name}>{plot.name} <b>{plot.latestValue === null ? '—' : plot.latestValue.toLocaleString(undefined,{maximumFractionDigits:8})}</b></span>)}</div>
        {pineResult.warnings.length > 0 && <p className="analysis-warning">{pineResult.warnings.join(' · ')}</p>}
      </div>}
      <div className="notice-panel"><strong>Current runtime boundaries</strong><p>Indicator scripts only · Pine v5/v6 syntax accepted by the runtime (v6 parity is incomplete) · 500-bar cap · 10-second worker deadline · external imports and request.* disabled · missing volume remains unavailable, not fabricated. Pine plots are drawn on the active chart; rerun after changing the symbol or timeframe. PineTS is independent software and is not affiliated with TradingView.</p></div>
      <p className="analysis-footnote">PineTS 0.13.1 is AGPL-3.0-only. Its licence is included in the repository. <a href="https://github.com/Acexon1212/SILENT-CORE-" target="_blank" rel="noreferrer">View SILENT CORE source</a> · <a href="https://github.com/LuxAlgo/PineTS" target="_blank" rel="noreferrer">PineTS upstream</a>. Review licence obligations before changing the project's distribution model.</p>
    </section>}
        {activeWorkspace === 'research' && <section className="workspace-panel">
      <div className="section-heading"><div><span className="eyebrow">MODEL DEVELOPMENT · VALIDATION</span><h1>Research Lab</h1></div><span className="muted">LOCAL RESEARCH · READ ONLY</span></div>
      <p className="workspace-copy">Run a cost-aware EMA crossover experiment on the active chart's real provider candles. No orders are placed. The final 20% of the loaded history is held out as the test segment.</p>
      <section className="notice-panel live-report-archive">
        <div className="readout-heading"><div><span className="eyebrow">CHECKPOINT 16 · LIVE REPORTS</span><h2>Authenticated market-analysis reports</h2></div>
          <div className="workspace-actions"><button disabled={!archiveUser||liveReportsLoading} onClick={async()=>{setLiveReportsLoading(true);try{const rows=await loadLatestLiveAnalysisReports(supabaseClient,50);setLiveReports(rows as typeof liveReports);setLiveReportsUpdatedAt(Date.now());setLiveReportsError(null);}catch(error){setLiveReportsError(error instanceof Error?error.message:'Report refresh failed.');}finally{setLiveReportsLoading(false);}}}>{liveReportsLoading?'REFRESHING…':'REFRESH REPORTS'}</button></div>
        </div>
        {!archiveUser && <p>Sign in to view and store reports under your private account. No sample reports are displayed.</p>}
        {liveReportsError && <p className="analysis-warning">{liveReportsError}</p>}
        {archiveUser && <p className="analysis-footnote">{liveReports.length} saved reports · Last refresh: {liveReportsUpdatedAt?new Date(liveReportsUpdatedAt).toLocaleTimeString():'not yet loaded'}. Reports are written from the live provider-candle pipeline; WAIT records are retained as well as qualified signals.</p>}
        {archiveUser && liveReports.length===0 && !liveReportsLoading && <p>No live reports have been saved yet. A report is stored after the live analysis pipeline has valid multi-timeframe history and a completed daily/weekly pivot map.</p>}
        {liveReports.length>0 && <div className="scanner-table-wrap"><table className="scanner-table"><thead><tr><th>TIME</th><th>MARKET</th><th>PRESET</th><th>EXECUTION</th><th>STATE</th><th>DIRECTION</th><th>STAGE / REASON</th></tr></thead><tbody>
          {liveReports.map((report)=><tr key={report.id}><td>{new Date(report.as_of).toLocaleString()}</td><td><strong>{report.symbol}</strong></td><td>{report.preset.toUpperCase()}</td><td>{report.execution_timeframe.toUpperCase()}</td><td className={report.state==='SIGNAL'?'scanner-qualified':'scanner-wait'}>{report.state}</td><td>{report.direction.toUpperCase()}</td><td><strong>{report.stage}</strong><small>{report.reason}</small></td></tr>)}
        </tbody></table></div>}
        {liveReports.map((report)=><details key={report.id} className="live-report-detail"><summary>{report.symbol} · {report.preset.toUpperCase()} · {new Date(report.as_of).toLocaleString()} · FULL EVIDENCE</summary><pre>{JSON.stringify(report.report,null,2)}</pre></details>)}
        <p className="analysis-footnote">Private reports are owner-scoped by Supabase RLS. They do not contain fabricated candles, strategy backtest results, or broker orders. The historical EMA experiment below remains a separate research workflow.</p>
      </section>

      <div className="research-controls">
        <label>FAST EMA<input type="number" min={2} max={199} value={researchConfig.fastLength} onChange={(event) => setResearchConfig((current) => ({...current,fastLength:Number(event.target.value)}))} /></label>
        <label>SLOW EMA<input type="number" min={3} max={200} value={researchConfig.slowLength} onChange={(event) => setResearchConfig((current) => ({...current,slowLength:Number(event.target.value)}))} /></label>
        <label>STARTING CAPITAL · QUOTE UNITS<input type="number" min={1} value={researchConfig.initialCapital} onChange={(event) => setResearchConfig((current) => ({...current,initialCapital:Number(event.target.value)}))} /></label>
        <label>FEE · BPS / SIDE<input type="number" min={0} max={500} value={researchConfig.feeBps} onChange={(event) => setResearchConfig((current) => ({...current,feeBps:Number(event.target.value)}))} /></label>
        <label>SPREAD · BPS ROUND TRIP<input type="number" min={0} max={500} value={researchConfig.spreadBps} onChange={(event) => setResearchConfig((current) => ({...current,spreadBps:Number(event.target.value)}))} /></label>
        <label>SLIPPAGE · BPS / SIDE<input type="number" min={0} max={500} value={researchConfig.slippageBps} onChange={(event) => setResearchConfig((current) => ({...current,slippageBps:Number(event.target.value)}))} /></label>
      </div>
      <div className="workspace-actions"><button disabled={researchBusy} onClick={() => void runResearchBacktest()}>{researchBusy ? 'LOADING PROVIDER DATA…' : 'RUN RESEARCH BACKTEST'}</button></div>
      {researchError && <p className="analysis-warning">{researchError}</p>}
      {researchRun && <div className="notice-panel">
        <strong>RESULTS · {researchRun.symbol} · {researchRun.interval.toUpperCase()} · {researchRun.result.totalBars} CLOSED PROVIDER CANDLES</strong>
        <div className="research-result-grid">{(['development','validation','test'] as const).map((name) => {
          const metrics = researchRun.result.splits[name];
          return <article className="research-result-card" key={name}>
            <span className="eyebrow">{name.toUpperCase()} · {metrics.bars} BARS</span>
            <b className="research-return">{formatMetric(metrics.netReturnPct,2)}%</b>
            <span>Buy & hold: {formatMetric(metrics.buyHoldReturnPct,2)}%</span>
            <span>Max drawdown: {formatMetric(metrics.maxDrawdownPct,2)}%</span>
            <span>Trades: {metrics.trades} · Win rate: {metrics.winRate === null ? '—' : `${formatMetric(metrics.winRate,1)}%`}</span>
            <span>Profit factor: {metrics.profitFactor === null ? '—' : formatMetric(metrics.profitFactor,2)}</span>\n            <span>Final equity: {formatMetric(metrics.finalEquity,2)}</span>
          </article>;
        })}</div>
        <p className="analysis-warning"><strong>TEST ASSESSMENT · {researchRun.result.splits.test.trades === 0 ? 'INCONCLUSIVE — ZERO TEST TRADES' : researchRun.result.splits.test.trades < 10 ? `LOW SAMPLE — ${researchRun.result.splits.test.trades} TEST TRADE(S)` : `TRADE ACTIVITY OBSERVED — ${researchRun.result.splits.test.trades} TEST TRADES`}</strong><br />{researchRun.result.splits.test.trades === 0 ? 'No completed trade occurred in the final holdout. The 0% return reflects remaining in cash, not strategy validation.' : researchRun.result.splits.test.trades < 10 ? 'Too few test trades for a meaningful performance assessment. This label is a descriptive warning, not a statistical confidence threshold.' : 'A trade sample exists, but this result is not proof of robustness or future performance.'}</p>
        <p>Research uses closed candles only. The provider may return fewer than the requested 500 bars; available history is not extended with fabricated data.</p>
        <p>Chronological split: development 60% · validation 20% · final test 20%. The test segment is not used to tune parameters.</p>
        <div className="research-equity"><strong>FINAL TEST · EQUITY CURVE</strong><svg viewBox="0 0 300 90" role="img" aria-label="Test segment equity curve"><polyline points={equityPolyline(researchRun.result.splits.test.equityCurve)} /></svg></div>
        <div className="research-equity research-drawdown"><strong>FINAL TEST · DRAWDOWN CURVE</strong><svg viewBox="0 0 300 90" role="img" aria-label="Test segment drawdown curve"><polyline points={drawdownPolyline(researchRun.result.splits.test.drawdownCurve)} /></svg></div>
        <div className="research-walkforward">
          <strong>FIXED-RULE ROLLING HOLDOUT · 3 SEQUENTIAL WINDOWS</strong>
          <p>First 50% of history supplies expanding indicator warm-up; the remaining history is evaluated in three sequential out-of-sample windows. EMA parameters stay fixed; no retraining or parameter search occurs.</p>
          <div className="research-result-grid">{researchRun.result.walkForward.map((fold,index) => <article className="research-result-card" key={index}>
            <span className="eyebrow">WINDOW {index + 1} · {fold.bars} BARS</span>
            <b className="research-return">{formatMetric(fold.netReturnPct,2)}%</b>
            <span>Max drawdown: {formatMetric(fold.maxDrawdownPct,2)}%</span>
            <span>Trades: {fold.trades} · Win rate: {fold.winRate === null ? '—' : `${formatMetric(fold.winRate,1)}%`}</span>
            <span>Final equity: {formatMetric(fold.finalEquity,2)}</span>
          </article>)}</div>
        </div>
        <details><summary>Final test trade ledger ({researchRun.result.splits.test.tradesLog.length} trades)</summary>
          <div className="research-ledger-wrap"><table className="research-ledger"><thead><tr><th>ENTRY</th><th>EXIT</th><th>ENTRY PRICE</th><th>EXIT PRICE</th><th>NET PNL</th><th>RETURN</th><th>EXIT</th></tr></thead>
            <tbody>{researchRun.result.splits.test.tradesLog.slice(-50).map((trade,index) => <tr key={`${trade.entryTime}-${trade.exitTime}-${index}`}>
              <td>{new Date(trade.entryTime * 1000).toLocaleString()}</td><td>{new Date(trade.exitTime * 1000).toLocaleString()}</td>
              <td>{formatMetric(trade.entryPrice,6)}</td><td>{formatMetric(trade.exitPrice,6)}</td>
              <td>{formatMetric(trade.pnl,2)}</td><td>{formatMetric(trade.returnPct,2)}%</td><td>{trade.exitReason}</td>
            </tr>)}</tbody></table></div>
        </details>
        <details><summary>Backtest assumptions and exclusions</summary><ul>{researchRun.result.assumptions.map((assumption) => <li key={assumption}>{assumption}</li>)}</ul></details>
      </div>}
      <div className="notice-panel"><strong>Research controls</strong><p>Long-only, unleveraged simulation · close signal, next-open fill · fixed user-entered costs · no funding, market impact, partial fills or taxes. Provider candle history may be limited; missing data is not fabricated. A good historical result is not proof of future performance.</p></div>
      <h2 className="subheading">Open-source projects under review</h2>
      <ul className="research-links"><li><a href="https://github.com/freqtrade/freqtrade" target="_blank" rel="noreferrer">Freqtrade + FreqAI</a> — adaptive supervised ML and dry-run framework.</li><li><a href="https://github.com/AI4Finance-Foundation/FinRL" target="_blank" rel="noreferrer">FinRL</a> — reinforcement-learning research framework.</li><li><a href="https://github.com/hummingbot/hummingbot" target="_blank" rel="noreferrer">Hummingbot</a> — modular crypto connectors and market-making framework; not our first choice for signal research.</li><li><a href="https://github.com/ccxt/ccxt" target="_blank" rel="noreferrer">CCXT</a> — exchange connector library, not a free market-data provider itself.</li><li><a href="https://github.com/ErcinDedeoglu/crypto-market-data" target="_blank" rel="noreferrer">Crypto Market Data</a> — attribution-required datasets, availability not guaranteed.</li></ul>
    </section>}
    <footer><span>SILENT CORE FOUNDATION 0.4.1</span><span>PUBLIC DATA MAY BE INDICATIVE OR DELAYED · VERIFY BEFORE USE</span></footer>
  </main>;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}
