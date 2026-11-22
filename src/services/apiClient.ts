import type {
  BacktestConfig,
  BacktestResult,
  Candle,
  DataSourceMetadata,
  IctParams,
  LunarEvent,
  LunarSnapshot,
  MarketStructureAnalysis,
  Timeframe,
} from '../shared/types.ts';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export function fetchLunarSnapshot(): Promise<LunarSnapshot> {
  return requestJson<LunarSnapshot>('/api/astronomy/snapshot');
}

export function fetchLunarEvents(startSec: number, endSec: number): Promise<{ events: LunarEvent[] }> {
  return requestJson<{ events: LunarEvent[] }>(
    `/api/astronomy/events?start=${Math.floor(startSec)}&end=${Math.floor(endSec)}`
  );
}

export function fetchDataStatus(): Promise<{ sources: DataSourceMetadata[] }> {
  return requestJson<{ sources: DataSourceMetadata[] }>('/api/market-data/status');
}

export function refreshMarketData(): Promise<{ sources: DataSourceMetadata[] }> {
  return requestJson<{ sources: DataSourceMetadata[] }>('/api/market-data/refresh', {
    method: 'POST',
  });
}

export function uploadCsvDataset(payload: {
  csvContent: string;
  timeframe: Timeframe;
  sourceName: string;
}): Promise<{ meta: DataSourceMetadata; sources: DataSourceMetadata[] }> {
  return requestJson<{ meta: DataSourceMetadata; sources: DataSourceMetadata[] }>(
    '/api/market-data/upload-csv',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
}

export interface CandlesResponse {
  timeframe: Timeframe;
  meta: DataSourceMetadata;
  candles: Candle[];
  structure: MarketStructureAnalysis;
  lunarEvents: LunarEvent[];
}

export function fetchCandlesWindow(payload: {
  timeframe: Timeframe;
  centerTime?: number;
  barsAround?: number;
  limit?: number;
  ictParams?: IctParams;
}): Promise<CandlesResponse> {
  return requestJson<CandlesResponse>('/api/market-data/candles', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function executeBacktest(config: BacktestConfig): Promise<BacktestResult> {
  return requestJson<BacktestResult>('/api/backtest/run', {
    method: 'POST',
    body: JSON.stringify(config),
  });
}

export function downloadCsvFile(filename: string, rows: Array<Record<string, string | number | boolean | null>>): void {
  if (rows.length === 0) return;
  const headers = Object.keys(rows[0]);
  const escape = (val: unknown) => {
    const str = val === null || val === undefined ? '' : String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [
    headers.join(','),
    ...rows.map((r) => headers.map((h) => escape(r[h])).join(',')),
  ].join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
