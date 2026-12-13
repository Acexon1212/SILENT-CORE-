import { useEffect, useRef, useState } from 'react';
import { createWidget } from 'openalgo-charts/widget';
import 'openalgo-charts/indicators';
import { type CandleInterval, type Quote } from './feeds/biquote';
import { MultiProviderFeed, getMarketQuote, providerForSymbol, providerLabel } from './feeds/market-feed';

const watchlist = ['EURUSD', 'GBPUSD', 'USDJPY', 'XAUUSD', 'BTCUSD', 'ETHUSD', 'SOLUSD'];
const intervals: CandleInterval[] = ['1m', '5m', '15m', '30m', '1h', '4h', '1d'];
type FeedState = 'CONNECTING' | 'CONNECTED' | 'RECONNECTING' | 'STALE' | 'ERROR';

export default function App() {
  const chartHost = useRef<HTMLDivElement>(null);
  const widget = useRef<ReturnType<typeof createWidget> | null>(null);
  const feed = useRef<MultiProviderFeed | null>(null);
  const [symbol, setSymbol] = useState('EURUSD');
  const [interval, setInterval] = useState<CandleInterval>('5m');
  const [quote, setQuote] = useState<Quote | null>(null);
  const [feedState, setFeedState] = useState<FeedState>('CONNECTING');
  const [message, setMessage] = useState('Connecting to the selected market-data provider…');
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const handler = (event: Event) => { event.preventDefault(); setInstallPrompt(event as BeforeInstallPromptEvent); };
    window.addEventListener('beforeinstallprompt', handler);
    const installedHandler = () => setInstalled(true);
    window.addEventListener('appinstalled', installedHandler);
    return () => {
      window.removeEventListener('beforeinstallprompt', handler);
      window.removeEventListener('appinstalled', installedHandler);
    };
  }, []);

  useEffect(() => {
    if (!chartHost.current || widget.current) return;
    const marketFeed = new MultiProviderFeed();
    feed.current = marketFeed;
    const instance = createWidget(chartHost.current, {
      feed: marketFeed, symbol: 'EURUSD', exchange: 'BiQuote', interval: '5m',
      theme: 'dark', mobile: 'always', persist: true, intervals,
      lookbackBars: 250, typingNavigation: true, indicators: true,
    });
    widget.current = instance;
    const unsubscribeSymbol = instance.on('symbol', (event) => {
      marketFeed.setActiveSymbol(event.symbol);
      setSymbol(event.symbol);
      setMessage(`Loading ${event.symbol} from ${providerLabel(event.symbol)}…`);
    });
    const unsubscribeInterval = instance.on('interval', (event) => {
      if (intervals.includes(event.interval as CandleInterval)) setInterval(event.interval as CandleInterval);
    });
    const unsubscribeData = instance.on('data', (event) => {
      if (event.error) { setFeedState('ERROR'); setMessage(`Chart history error: ${event.error}`); }
      else if (event.bars > 0) setMessage(`${event.bars} historical bars loaded. Live quotes stream separately; chart bars update from provider candle events.`);
    });
    return () => {
      unsubscribeSymbol(); unsubscribeInterval(); unsubscribeData();
      instance.destroy(); widget.current = null; feed.current = null; void marketFeed.close();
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
  }, [symbol]);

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
      if (latest.stale || latest.marketState.toLowerCase() !== 'open' || latest.quoteAgeSeconds > 60) {
        setFeedState('STALE');
        setMessage(latest.marketState.toLowerCase() === 'closed'
          ? `Market closed — displaying the last known quote (${latest.quoteAgeSeconds}s old).`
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
      if (nextQuote.stale || nextQuote.marketState.toLowerCase() !== 'open' || nextQuote.quoteAgeSeconds > 60) {
        setFeedState('STALE');
        setMessage(nextQuote.marketState.toLowerCase() === 'closed'
          ? `Market closed — last known quote is ${nextQuote.quoteAgeSeconds}s old.`
          : `Last source quote is ${nextQuote.quoteAgeSeconds}s old.`);
      } else {
        setFeedState('CONNECTED');
        setMessage(`${nextQuote.source} live bid/ask stream active.`);
      }
    });
    return () => { alive = false; controller.abort(); unsubscribe(); };
  }, [symbol]);

  function chooseSymbol(nextSymbol: string) {
    feed.current?.setActiveSymbol(nextSymbol);
    setSymbol(nextSymbol);
    widget.current?.setSymbol(nextSymbol, providerForSymbol(nextSymbol));
  }
  function chooseInterval(nextInterval: CandleInterval) { setInterval(nextInterval); widget.current?.setInterval(nextInterval); }
  async function install() {
    if (!installPrompt) return;
    await installPrompt.prompt(); await installPrompt.userChoice; setInstallPrompt(null);
  }

  return <main className="app-shell">
    <header className="topbar">
      <div className="brand"><span className="brand-mark">SC</span><div><strong>SILENT CORE</strong><small>MARKET ANALYSIS TERMINAL</small></div></div>
      <div className="header-actions"><span className={`status-dot ${feedState.toLowerCase()}`}></span><span className="status-label">{feedState}</span>
        {installPrompt && <button className="install-button" onClick={install}>INSTALL APP</button>}
        {installed && <span className="installed-label">INSTALLED</span>}
      </div>
    </header>
    <section className="market-strip">
      <div><span className="eyebrow">INSTRUMENT</span><strong>{symbol}</strong></div>
      <div><span className="eyebrow">MID PRICE</span><strong>{quote ? quote.mid.toLocaleString(undefined, { maximumFractionDigits: 6 }) : '—'}</strong></div>
      <div><span className="eyebrow">BID / ASK</span><strong>{quote ? `${quote.bid} / ${quote.ask}` : '—'}</strong></div>
      <div><span className="eyebrow">SPREAD</span><strong>{quote ? quote.spread : '—'}</strong></div>
      <div><span className="eyebrow">QUOTE AGE</span><strong>{quote ? `${quote.quoteAgeSeconds}s` : '—'}</strong></div>
    </section>
    <nav className="watchlist" aria-label="Quick watchlist">
      {watchlist.map((item) => <button key={item} className={symbol === item ? 'active' : ''} onClick={() => chooseSymbol(item)}>{item}</button>)}
    </nav>
    <section className="chart-section">
      <div className="chart-heading"><div><span className="eyebrow">OHLC MARKET CHART</span><h1>{symbol}</h1></div>
        <div className="intervals" aria-label="Chart timeframe">{intervals.map((value) => <button key={value} className={interval === value ? 'active' : ''} onClick={() => chooseInterval(value)}>{value.toUpperCase()}</button>)}</div>
      </div>
      <div className="chart-host" ref={chartHost} />
      <div className="feed-note"><span>{message}</span><span>MARKET DATA BY {providerLabel(symbol)} · READ ONLY · NO EXECUTION</span></div>
    </section>
    <section className="indicator-categories">
      <div className="section-heading"><div><span className="eyebrow">ANALYSIS TOOLBOX</span><h2>Indicators</h2></div><span className="muted">Two categories · Shared chart</span></div>
      <div className="category-grid">
        <article className="category-card technical"><span className="category-icon">◫</span><div><h3>Technical Analysis</h3><p>Trend · Momentum · Volatility · Volume</p></div><button onClick={() => widget.current?.openIndicatorPicker()}>OPEN STUDIES</button></article>
        <article className="category-card institutional"><span className="category-icon">⌖</span><div><h3>Institutional Analysis</h3><p>Structure · Liquidity · Imbalances · Order flow</p></div><button disabled title="Institutional tools are planned, not implemented yet">IN DEVELOPMENT</button></article>
      </div>
    </section>
    <footer><span>SILENT CORE FOUNDATION 0.3.0</span><span>PUBLIC DATA MAY BE INDICATIVE OR DELAYED · VERIFY BEFORE USE</span></footer>
  </main>;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}
