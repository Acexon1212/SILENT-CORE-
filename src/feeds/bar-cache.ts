import type { Bar } from 'openalgo-charts';

type CachedBar = Bar & { id: string; seriesKey: string; provider: string; symbol: string; interval: string; cachedAt: number };
const DB_NAME = 'silent-core-market-cache';
const DB_VERSION = 3;
const STORE = 'bars';
const MAX_BARS_PER_SERIES = 12000;

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed.'));
  });
}
function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB transaction failed.'));
    transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB transaction was aborted.'));
  });
}

export class CandleCache {
  private readonly maxBarsPerSeries: number;
  private readonly trimAfterWrites: number;
  private readonly databaseName: string;
  constructor(maxBarsPerSeries = MAX_BARS_PER_SERIES, trimAfterWrites = 100, databaseName = DB_NAME) {
    this.maxBarsPerSeries = Math.max(1, maxBarsPerSeries);
    this.trimAfterWrites = Math.max(1, trimAfterWrites);
    this.databaseName = databaseName;
  }

  private database: Promise<IDBDatabase> | null = null;
  private readonly writesSinceTrim = new Map<string, number>();

  close(): void {
    void this.database?.then((db) => db.close()).catch(() => undefined);
    this.database = null;
    this.writesSinceTrim.clear();
  }

  private open(): Promise<IDBDatabase> {
    if (typeof indexedDB === 'undefined') return Promise.reject(new Error('IndexedDB is unavailable.'));
    if (this.database) return this.database;
    const opening = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(this.databaseName, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        const store = db.objectStoreNames.contains(STORE)
          ? request.transaction!.objectStore(STORE)
          : db.createObjectStore(STORE, { keyPath: 'id' });
        if (!store.indexNames.contains('seriesKey')) store.createIndex('seriesKey', 'seriesKey', { unique: false });
        if (!store.indexNames.contains('seriesTime')) store.createIndex('seriesTime', ['seriesKey', 'time'], { unique: true });
        if (!store.indexNames.contains('cachedAt')) store.createIndex('cachedAt', 'cachedAt', { unique: false });
        if (!store.indexNames.contains('cachedAtTime')) store.createIndex('cachedAtTime', ['cachedAt', 'time'], { unique: false });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('Could not open local candle cache.'));
      request.onblocked = () => reject(new Error('Local candle cache upgrade is blocked by another tab.'));
    }).catch((error: unknown) => {
      this.database = null;
      throw error;
    });
    this.database = opening;
    return opening;
  }

  async save(provider: string, symbol: string, interval: string, bars: Bar[]): Promise<void> {
    if (!bars.length) return;
    const db = await this.open();
    const seriesKey = this.key(provider, symbol, interval);
    let saved: number;
    try {
      saved = await this.writeRows(db, seriesKey, provider, symbol, interval, bars);
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== 'QuotaExceededError') throw error;
      await this.pruneOldest(db);
      saved = await this.writeRows(db, seriesKey, provider, symbol, interval, bars);
    }
    const writes = (this.writesSinceTrim.get(seriesKey) ?? 0) + saved;
    if (writes >= this.trimAfterWrites) {
      this.writesSinceTrim.set(seriesKey, 0);
      await this.trim(db, seriesKey);
    } else {
      this.writesSinceTrim.set(seriesKey, writes);
    }
  }

  async read(
    provider: string,
    symbol: string,
    interval: string,
    from?: number,
    to?: number,
    countBack = MAX_BARS_PER_SERIES,
  ): Promise<Bar[]> {
    const db = await this.open();
    const seriesKey = this.key(provider, symbol, interval);
    const lower = Number.isFinite(from) ? Math.floor(from as number) : 0;
    const upper = Number.isFinite(to) ? Math.floor(to as number) + 1 : Number.MAX_SAFE_INTEGER;
    const transaction = db.transaction(STORE, 'readonly');
    const range = IDBKeyRange.bound([seriesKey, lower], [seriesKey, upper], false, true);
    const rows = await requestResult(transaction.objectStore(STORE).index('seriesTime').getAll(range)) as CachedBar[];
    return rows
      .sort((a, b) => a.time - b.time)
      .slice(-Math.max(1, countBack))
      .map(({ id: _id, seriesKey: _series, provider: _provider, symbol: _symbol, interval: _interval, cachedAt: _cachedAt, ...bar }) => bar);
  }

  private async writeRows(db: IDBDatabase, seriesKey: string, provider: string, symbol: string, interval: string, bars: Bar[]): Promise<number> {
    const transaction = db.transaction(STORE, 'readwrite');
    const done = transactionDone(transaction);
    const store = transaction.objectStore(STORE);
    let saved = 0;
    try {
      for (const bar of bars) {
        if (!Number.isFinite(bar.time) || ![bar.open, bar.high, bar.low, bar.close].every(Number.isFinite)) continue;
        const cached: CachedBar = {
          ...bar, id: `${seriesKey}:${bar.time}`, seriesKey, provider, symbol, interval, cachedAt: Date.now(),
        };
        store.put(cached);
        saved += 1;
      }
    } catch (error) {
      transaction.abort();
      await done.catch(() => undefined);
      throw error;
    }
    await done;
    return saved;
  }

  private async pruneOldest(db: IDBDatabase): Promise<void> {
    const transaction = db.transaction(STORE, 'readwrite');
    const done = transactionDone(transaction);
    const store = transaction.objectStore(STORE);
    const count = await requestResult(store.count());
    const removeCount = Math.max(1, Math.ceil(count * 0.2));
    let removed = 0;
    await new Promise<void>((resolve, reject) => {
      const request = store.index('cachedAtTime').openCursor(null, 'next');
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor || removed >= removeCount) { resolve(); return; }
        cursor.delete();
        removed += 1;
        cursor.continue();
      };
      request.onerror = () => reject(request.error ?? new Error('Could not reclaim local cache storage.'));
    });
    await done;
  }

  private key(provider: string, symbol: string, interval: string): string {
    return [provider, symbol.toUpperCase(), interval].join('|');
  }

  private async trim(db: IDBDatabase, seriesKey: string): Promise<void> {
    const transaction = db.transaction(STORE, 'readwrite');
    const index = transaction.objectStore(STORE).index('seriesTime');
    const range = IDBKeyRange.bound([seriesKey, 0], [seriesKey, Number.MAX_SAFE_INTEGER]);
    let count = 0;
    const done = transactionDone(transaction);
    await new Promise<void>((resolve, reject) => {
      const request = index.openCursor(range, 'prev');
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) { resolve(); return; }
        count += 1;
        if (count > this.maxBarsPerSeries) cursor.delete();
        cursor.continue();
      };
      request.onerror = () => reject(request.error ?? new Error('Could not trim local candle cache.'));
    });
    await done;
  }
}
