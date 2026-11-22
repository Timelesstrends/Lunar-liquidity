import type { Candle, DataSourceMetadata, Timeframe } from '../shared/types.ts';

interface TimeframeStore {
  candles: Candle[];
  meta: DataSourceMetadata;
}

const YAHOO_BASE = 'https://query1.finance.yahoo.com/v8/finance/chart/GC=F';

const store = new Map<Timeframe, TimeframeStore>();
let initialFetchPromise: Promise<void> | null = null;

function expectedIntervalSeconds(tf: Timeframe): number {
  switch (tf) {
    case 'D1':
      return 86400;
    case 'H4':
      return 14400;
    case 'H1':
      return 3600;
    case 'M15':
      return 900;
  }
}

export function auditAndNormalizeCandles(
  rawCandles: Candle[],
  timeframe: Timeframe,
  sourceName: string,
  provider: string,
  quoteConvention: string
): { candles: Candle[]; meta: DataSourceMetadata } {
  const seen = new Set<number>();
  let duplicateCount = 0;
  let invalidOhlcCount = 0;

  const valid: Candle[] = [];
  for (const c of rawCandles) {
    if (
      !Number.isFinite(c.time) ||
      !Number.isFinite(c.open) ||
      !Number.isFinite(c.high) ||
      !Number.isFinite(c.low) ||
      !Number.isFinite(c.close) ||
      c.open <= 0 ||
      c.high <= 0 ||
      c.low <= 0 ||
      c.close <= 0
    ) {
      invalidOhlcCount++;
      continue;
    }

    const time = Math.floor(c.time);
    if (seen.has(time)) {
      duplicateCount++;
      continue;
    }
    seen.add(time);

    if (c.high < Math.max(c.open, c.close) || c.low > Math.min(c.open, c.close)) {
      invalidOhlcCount++;
    }

    valid.push({
      time,
      open: Number(c.open.toFixed(2)),
      high: Number(Math.max(c.high, c.open, c.close).toFixed(2)),
      low: Number(Math.min(c.low, c.open, c.close).toFixed(2)),
      close: Number(c.close.toFixed(2)),
      volume: Number.isFinite(c.volume) && c.volume >= 0 ? Math.round(c.volume) : 0,
    });
  }

  valid.sort((a, b) => a.time - b.time);

  // Detect unexpected weekday gaps & futures roll / overnight shock jumps
  const step = expectedIntervalSeconds(timeframe);
  let missingCount = 0;
  let rollGapCount = 0;

  const ranges: number[] = [];
  for (const c of valid) ranges.push(c.high - c.low);
  const sortedRanges = [...ranges].sort((a, b) => a - b);
  const medianRange =
    sortedRanges.length > 0 ? sortedRanges[Math.floor(sortedRanges.length / 2)] : 0;

  for (let i = 1; i < valid.length; i++) {
    const prevBar = valid[i - 1];
    const currBar = valid[i];
    const delta = currBar.time - prevBar.time;
    if (delta > step * 1.5) {
      const prevDay = new Date(prevBar.time * 1000).getUTCDay();
      const currDay = new Date(currBar.time * 1000).getUTCDay();
      const isWeekendSpan =
        (prevDay === 5 && (currDay === 0 || currDay === 1) && delta <= 86400 * 3.5) ||
        (timeframe === 'D1' && delta <= 86400 * 4);
      if (!isWeekendSpan) {
        const missed = Math.max(1, Math.round(delta / step) - 1);
        missingCount += timeframe === 'D1' && delta <= 86400 * 4 ? 0 : Math.min(missed, 500);
      }
    }

    const openGap = Math.abs(currBar.open - prevBar.close);
    const openGapPct = prevBar.close > 0 ? (openGap / prevBar.close) * 100 : 0;
    if (medianRange > 0 && openGap > medianRange * 4 && openGapPct > 1.5) {
      rollGapCount++;
    }
  }

  const startDate = valid.length > 0 ? new Date(valid[0].time * 1000).toISOString().slice(0, 10) : 'N/A';
  const endDate =
    valid.length > 0 ? new Date(valid[valid.length - 1].time * 1000).toISOString().slice(0, 10) : 'N/A';

  const spanDays =
    valid.length > 1 ? (valid[valid.length - 1].time - valid[0].time) / 86400 : 0;

  const warnings: string[] = [];
  if (valid.length === 0) {
    warnings.push('No valid OHLC candles remained after validation.');
  } else if (timeframe === 'D1' && spanDays < 365 * 8) {
    warnings.push(`D1 coverage spans ${(spanDays / 365).toFixed(1)} years (< 10-year target).`);
  } else if ((timeframe === 'H1' || timeframe === 'H4') && spanDays < 365 * 5) {
    warnings.push(
      `Automatic feed provides ${(spanDays / 365).toFixed(1)} years of ${timeframe} history. Upload a multi-year CSV for full 10-year intraday testing.`
    );
  } else if (timeframe === 'M15' && spanDays < 180) {
    warnings.push(
      `Automatic feed provides ${Math.round(spanDays)} days of M15 history. Upload an OTC XAUUSD M15 CSV for deeper intraday sampling.`
    );
  }
  if (duplicateCount > 0) {
    warnings.push(`Removed ${duplicateCount} duplicate candle timestamps during normalization.`);
  }
  if (invalidOhlcCount > 0) {
    warnings.push(`Corrected or skipped ${invalidOhlcCount} bars with malformed OHLC geometry.`);
  }
  if (rollGapCount > 0) {
    warnings.push(
      `Flagged ${rollGapCount} large open-gap jumps (>4× median bar range & >1.5%) — likely contract rolls or weekend shock openings.`
    );
  }

  const status: DataSourceMetadata['status'] =
    valid.length === 0
      ? 'Failed'
      : timeframe === 'D1' && spanDays >= 365 * 8
        ? 'Validated'
        : 'Partial Coverage';

  return {
    candles: valid,
    meta: {
      timeframe,
      sourceName,
      provider,
      quoteConvention,
      candleCount: valid.length,
      startDate,
      endDate,
      missingCount,
      duplicateCount,
      invalidOhlcCount,
      rollGapCount,
      timezoneNormalized: 'UTC',
      status,
      lastUpdated: new Date().toISOString(),
      warnings,
    },
  };
}

// Align H4 buckets to CME/NY daily open (22:00 UTC) and skip empty maintenance-hour flat ticks
function aggregateH1ToH4(h1Candles: Candle[]): Candle[] {
  const SESSION_OFFSET = 7200; // Shifts 22:00 UTC to 00:00 mod 4h
  const buckets = new Map<number, Candle>();
  for (const c of h1Candles) {
    if (c.open === c.high && c.high === c.low && c.low === c.close && c.volume === 0) {
      continue;
    }
    const bucketTime = Math.floor((c.time + SESSION_OFFSET) / 14400) * 14400 - SESSION_OFFSET;
    const existing = buckets.get(bucketTime);
    if (!existing) {
      buckets.set(bucketTime, {
        time: bucketTime,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume,
      });
    } else {
      existing.high = Math.max(existing.high, c.high);
      existing.low = Math.min(existing.low, c.low);
      existing.close = c.close;
      existing.volume += c.volume;
    }
  }
  return Array.from(buckets.values()).sort((a, b) => a.time - b.time);
}

async function fetchYahooChart(range: string, interval: string): Promise<Candle[]> {
  const url = `${YAHOO_BASE}?range=${encodeURIComponent(range)}&interval=${encodeURIComponent(interval)}`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; LunarLiquidityResearch/1.0)',
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    throw new Error(`Yahoo Finance returned HTTP ${res.status} for ${interval} (${range})`);
  }

  const json = (await res.json()) as {
    chart?: {
      result?: Array<{
        timestamp?: number[];
        indicators?: {
          quote?: Array<{
            open?: Array<number | null>;
            high?: Array<number | null>;
            low?: Array<number | null>;
            close?: Array<number | null>;
            volume?: Array<number | null>;
          }>;
        };
      }>;
      error?: { description?: string };
    };
  };

  if (json.chart?.error?.description) {
    throw new Error(json.chart.error.description);
  }

  const result = json.chart?.result?.[0];
  const timestamps = result?.timestamp ?? [];
  const quote = result?.indicators?.quote?.[0];
  if (!quote || timestamps.length === 0) {
    throw new Error(`No candle records returned for ${interval} (${range})`);
  }

  const candles: Candle[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const t = timestamps[i];
    const o = quote.open?.[i];
    const h = quote.high?.[i];
    const l = quote.low?.[i];
    const c = quote.close?.[i];
    const v = quote.volume?.[i] ?? 0;
    if (
      typeof t === 'number' &&
      typeof o === 'number' &&
      typeof h === 'number' &&
      typeof l === 'number' &&
      typeof c === 'number'
    ) {
      // For D1 normalize to UTC 00:00:00 of that date so lunar alignment is clean
      const normalizedTime = interval === '1d' ? Math.floor(t / 86400) * 86400 : t;
      candles.push({
        time: normalizedTime,
        open: o,
        high: h,
        low: l,
        close: c,
        volume: typeof v === 'number' ? v : 0,
      });
    }
  }
  return candles;
}

export async function refreshAllAutomaticFeeds(): Promise<DataSourceMetadata[]> {
  const quoteConvention =
    'COMEX Gold Continuous Futures (GC=F) proxy for XAUUSD USD/oz; OTC spot brokers may vary slightly by roll/spread.';

  const tasks: Array<Promise<void>> = [];

  tasks.push(
    fetchYahooChart('10y', '1d')
      .then((raw) => {
        const audited = auditAndNormalizeCandles(
          raw,
          'D1',
          'Yahoo Finance GC=F (10Y Daily)',
          'Yahoo Finance Market Data API',
          quoteConvention
        );
        store.set('D1', audited);
      })
      .catch((err) => {
        if (!store.has('D1')) {
          store.set('D1', {
            candles: [],
            meta: {
              timeframe: 'D1',
              sourceName: 'Yahoo Finance GC=F (10Y Daily)',
              provider: 'Yahoo Finance Market Data API',
              quoteConvention,
              candleCount: 0,
              startDate: 'N/A',
              endDate: 'N/A',
              missingCount: 0,
              duplicateCount: 0,
              invalidOhlcCount: 0,
              timezoneNormalized: 'UTC',
              status: 'Failed',
              lastUpdated: new Date().toISOString(),
              warnings: [`Automatic retrieval failed: ${err instanceof Error ? err.message : String(err)}`],
            },
          });
        }
      })
  );

  tasks.push(
    fetchYahooChart('730d', '1h')
      .then((rawH1) => {
        const auditedH1 = auditAndNormalizeCandles(
          rawH1,
          'H1',
          'Yahoo Finance GC=F (730D Hourly)',
          'Yahoo Finance Market Data API',
          quoteConvention
        );
        store.set('H1', auditedH1);

        const rawH4 = aggregateH1ToH4(auditedH1.candles);
        const auditedH4 = auditAndNormalizeCandles(
          rawH4,
          'H4',
          'Yahoo Finance GC=F (H4 Aggregated from H1)',
          'Yahoo Finance Market Data API',
          quoteConvention
        );
        store.set('H4', auditedH4);
      })
      .catch((err) => {
        const msg = `Automatic retrieval failed: ${err instanceof Error ? err.message : String(err)}`;
        for (const tf of ['H1', 'H4'] as const) {
          if (!store.has(tf)) {
            store.set(tf, {
              candles: [],
              meta: {
                timeframe: tf,
                sourceName: `Yahoo Finance GC=F (${tf})`,
                provider: 'Yahoo Finance Market Data API',
                quoteConvention,
                candleCount: 0,
                startDate: 'N/A',
                endDate: 'N/A',
                missingCount: 0,
                duplicateCount: 0,
                invalidOhlcCount: 0,
                timezoneNormalized: 'UTC',
                status: 'Failed',
                lastUpdated: new Date().toISOString(),
                warnings: [msg],
              },
            });
          }
        }
      })
  );

  tasks.push(
    fetchYahooChart('60d', '15m')
      .then((rawM15) => {
        const auditedM15 = auditAndNormalizeCandles(
          rawM15,
          'M15',
          'Yahoo Finance GC=F (60D 15-Min)',
          'Yahoo Finance Market Data API',
          quoteConvention
        );
        store.set('M15', auditedM15);
      })
      .catch((err) => {
        if (!store.has('M15')) {
          store.set('M15', {
            candles: [],
            meta: {
              timeframe: 'M15',
              sourceName: 'Yahoo Finance GC=F (60D 15-Min)',
              provider: 'Yahoo Finance Market Data API',
              quoteConvention,
              candleCount: 0,
              startDate: 'N/A',
              endDate: 'N/A',
              missingCount: 0,
              duplicateCount: 0,
              invalidOhlcCount: 0,
              timezoneNormalized: 'UTC',
              status: 'Failed',
              lastUpdated: new Date().toISOString(),
              warnings: [`Automatic retrieval failed: ${err instanceof Error ? err.message : String(err)}`],
            },
          });
        }
      })
  );

  await Promise.all(tasks);
  return getAllDataStatus();
}

export async function ensureMarketDataLoaded(): Promise<void> {
  if (store.size === 4 && (store.get('D1')?.candles.length ?? 0) > 0) {
    return;
  }
  if (!initialFetchPromise) {
    initialFetchPromise = refreshAllAutomaticFeeds().then(() => undefined);
  }
  await initialFetchPromise;
}

export function getAllDataStatus(): DataSourceMetadata[] {
  const order: Timeframe[] = ['D1', 'H4', 'H1', 'M15'];
  return order.map((tf) => {
    const entry = store.get(tf);
    if (entry) return entry.meta;
    return {
      timeframe: tf,
      sourceName: 'Not loaded',
      provider: 'None',
      quoteConvention: 'XAUUSD USD/oz',
      candleCount: 0,
      startDate: 'N/A',
      endDate: 'N/A',
      missingCount: 0,
      duplicateCount: 0,
      invalidOhlcCount: 0,
      timezoneNormalized: 'UTC',
      status: 'Failed',
      lastUpdated: new Date().toISOString(),
      warnings: ['Dataset not yet fetched.'],
    };
  });
}

export function getTimeframeDataset(timeframe: Timeframe): TimeframeStore | undefined {
  return store.get(timeframe);
}

function parseFlexibleTimestamp(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;

  // Numeric Unix timestamp (seconds or milliseconds)
  if (/^\d{10,13}$/.test(s)) {
    const num = Number(s);
    return s.length >= 13 ? Math.floor(num / 1000) : num;
  }

  // MetaTrader format: 2024.05.12 14:00 or 2024.05.12
  const normalized = s.replace(/^(\d{4})\.(\d{2})\.(\d{2})/, '$1-$2-$3');
  const isoCandidate = normalized.includes('T') || normalized.includes('Z') || /[+-]\d{2}:?\d{2}$/.test(normalized)
    ? normalized
    : normalized.includes(' ')
      ? `${normalized.replace(' ', 'T')}Z`
      : `${normalized}T00:00:00Z`;

  const parsed = Date.parse(isoCandidate);
  if (Number.isNaN(parsed)) return null;
  return Math.floor(parsed / 1000);
}

export function parseAndStoreCsvDataset(
  csvContent: string,
  timeframe: Timeframe,
  sourceName: string
): DataSourceMetadata {
  const lines = csvContent
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 10) {
    throw new Error('CSV file must contain at least 10 candle rows.');
  }

  const delimiter = lines[0].includes(';') ? ';' : lines[0].includes('\t') ? '\t' : ',';
  const firstCols = lines[0].split(delimiter).map((c) => c.trim().toLowerCase().replace(/^"|"$/g, ''));

  const hasHeader = firstCols.some((c) =>
    ['time', 'date', 'timestamp', 'datetime', 'open', 'close'].includes(c)
  );

  let startRow = 0;
  let timeIdx = 0;
  let timeSubIdx = -1; // Support MetaTrader Date,Time split columns
  let openIdx = 1;
  let highIdx = 2;
  let lowIdx = 3;
  let closeIdx = 4;
  let volIdx = 5;

  if (hasHeader) {
    startRow = 1;
    const findCol = (names: string[]) => firstCols.findIndex((c) => names.includes(c));
    const tIdx = findCol(['timestamp', 'time', 'datetime', 'date', 'gmt time', 'local time']);
    const t2Idx = findCol(['time']);
    if (tIdx === -1) {
      throw new Error('CSV header must include a timestamp/date/time column.');
    }
    timeIdx = tIdx;
    if (firstCols[tIdx] === 'date' && t2Idx !== -1 && t2Idx !== tIdx) {
      timeSubIdx = t2Idx;
    }

    openIdx = findCol(['open', 'o']);
    highIdx = findCol(['high', 'h']);
    lowIdx = findCol(['low', 'l']);
    closeIdx = findCol(['close', 'c']);
    volIdx = findCol(['volume', 'vol', 'tickvol', 'tick_volume', 'v']);

    if (openIdx === -1 || highIdx === -1 || lowIdx === -1 || closeIdx === -1) {
      throw new Error('CSV header must include open, high, low, and close columns.');
    }
  }

  const parsedCandles: Candle[] = [];
  for (let i = startRow; i < lines.length; i++) {
    const cols = lines[i].split(delimiter).map((c) => c.trim().replace(/^"|"$/g, ''));
    if (cols.length < 5) continue;

    const rawTime =
      timeSubIdx !== -1 && cols[timeSubIdx]
        ? `${cols[timeIdx]} ${cols[timeSubIdx]}`
        : cols[timeIdx];
    const time = parseFlexibleTimestamp(rawTime);
    const open = Number(cols[openIdx]);
    const high = Number(cols[highIdx]);
    const low = Number(cols[lowIdx]);
    const close = Number(cols[closeIdx]);
    const volume = volIdx !== -1 && cols[volIdx] !== undefined ? Number(cols[volIdx]) : 0;

    if (time !== null && Number.isFinite(open) && Number.isFinite(high) && Number.isFinite(low) && Number.isFinite(close)) {
      parsedCandles.push({
        time,
        open,
        high,
        low,
        close,
        volume: Number.isFinite(volume) ? volume : 0,
      });
    }
  }

  if (parsedCandles.length < 5) {
    throw new Error('Could not parse at least 5 valid OHLC rows from the uploaded CSV.');
  }

  const audited = auditAndNormalizeCandles(
    parsedCandles,
    timeframe,
    sourceName.slice(0, 100),
    'User CSV Upload (OTC XAUUSD)',
    'User-provided XAUUSD CSV feed normalized to UTC.'
  );

  store.set(timeframe, audited);
  return audited.meta;
}
