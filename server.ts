import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { getCurrentLunarSnapshot, getLunarEventsInRange } from './src/engine/astronomy.ts';
import { runQuantitativeBacktest } from './src/engine/backtester.ts';
import { analyzeMarketStructure } from './src/engine/ictDetection.ts';
import {
  ensureMarketDataLoaded,
  getAllDataStatus,
  getTimeframeDataset,
  parseAndStoreCsvDataset,
  refreshAllAutomaticFeeds,
} from './src/server/marketDataService.ts';
import {
  DEFAULT_ICT_PARAMS,
  type BacktestConfig,
  type IctParams,
  type LunarPhaseName,
  type Timeframe,
  type WindowHours,
} from './src/shared/types.ts';

const VALID_TIMEFRAMES: Timeframe[] = ['D1', 'H4', 'H1', 'M15'];
const VALID_PHASES: LunarPhaseName[] = ['New Moon', 'First Quarter', 'Full Moon', 'Last Quarter'];
const VALID_WINDOWS: WindowHours[] = [24, 48, 72];

function parseTimeframe(val: unknown): Timeframe {
  if (typeof val === 'string' && (VALID_TIMEFRAMES as string[]).includes(val)) {
    return val as Timeframe;
  }
  return 'D1';
}

function sanitizeIctParams(input: Partial<IctParams> | undefined): IctParams {
  const clamp = (val: unknown, fallback: number, min: number, max: number) =>
    typeof val === 'number' && Number.isFinite(val) ? Math.min(max, Math.max(min, val)) : fallback;

  return {
    swingLookback: Math.round(clamp(input?.swingLookback, DEFAULT_ICT_PARAMS.swingLookback, 2, 20)),
    atrPeriod: Math.round(clamp(input?.atrPeriod, DEFAULT_ICT_PARAMS.atrPeriod, 5, 50)),
    displacementAtrMult: Number(
      clamp(input?.displacementAtrMult, DEFAULT_ICT_PARAMS.displacementAtrMult, 0.5, 5.0).toFixed(2)
    ),
    fvgMinAtrRatio: Number(
      clamp(input?.fvgMinAtrRatio, DEFAULT_ICT_PARAMS.fvgMinAtrRatio, 0, 2.0).toFixed(2)
    ),
    amdMaxAccumRangePct: Number(
      clamp(input?.amdMaxAccumRangePct, DEFAULT_ICT_PARAMS.amdMaxAccumRangePct, 0.1, 10.0).toFixed(2)
    ),
    inSampleRatio: Number(
      clamp(input?.inSampleRatio, DEFAULT_ICT_PARAMS.inSampleRatio, 0.5, 0.9).toFixed(2)
    ),
  };
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '25mb' }));

  // Trigger background preload of real Gold historical data
  ensureMarketDataLoaded().catch((err) => {
    console.error('Initial market data preload failed:', err);
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', instrument: 'XAUUSD', timestamp: new Date().toISOString() });
  });

  app.get('/api/astronomy/snapshot', (_req, res) => {
    try {
      res.json(getCurrentLunarSnapshot(new Date()));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Astronomy calculation failed' });
    }
  });

  app.get('/api/astronomy/events', (req, res) => {
    try {
      const startSec = Number(req.query.start);
      const endSec = Number(req.query.end);
      const now = new Date();
      const startDate = Number.isFinite(startSec)
        ? new Date(startSec * 1000)
        : new Date(Date.UTC(now.getUTCFullYear() - 10, 0, 1));
      const endDate = Number.isFinite(endSec)
        ? new Date(endSec * 1000)
        : new Date(Date.UTC(now.getUTCFullYear() + 1, 11, 31));

      if (endDate.getTime() - startDate.getTime() > 86400 * 1000 * 366 * 20) {
        return res.status(400).json({ error: 'Date range cannot exceed 20 years.' });
      }
      res.json({ events: getLunarEventsInRange(startDate, endDate) });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to compute lunar events' });
    }
  });

  app.get('/api/market-data/status', async (_req, res) => {
    try {
      await ensureMarketDataLoaded();
      res.json({ sources: getAllDataStatus() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load data status' });
    }
  });

  app.post('/api/market-data/refresh', async (_req, res) => {
    try {
      const sources = await refreshAllAutomaticFeeds();
      res.json({ sources });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Refresh failed' });
    }
  });

  app.post('/api/market-data/upload-csv', async (req, res) => {
    try {
      const { csvContent, timeframe, sourceName } = req.body as {
        csvContent?: unknown;
        timeframe?: unknown;
        sourceName?: unknown;
      };

      if (typeof csvContent !== 'string' || csvContent.trim().length === 0) {
        return res.status(400).json({ error: 'CSV content is required.' });
      }
      if (typeof timeframe !== 'string' || !(VALID_TIMEFRAMES as string[]).includes(timeframe)) {
        return res.status(400).json({ error: 'Invalid timeframe. Use D1, H4, H1, or M15.' });
      }
      const cleanName =
        typeof sourceName === 'string' && sourceName.trim().length > 0
          ? sourceName.trim().slice(0, 100)
          : `Uploaded XAUUSD ${timeframe} CSV`;

      const meta = parseAndStoreCsvDataset(csvContent, timeframe as Timeframe, cleanName);
      res.json({ meta, sources: getAllDataStatus() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid CSV file' });
    }
  });

  app.post('/api/market-data/candles', async (req, res) => {
    try {
      await ensureMarketDataLoaded();
      const body = req.body as {
        timeframe?: unknown;
        centerTime?: unknown;
        barsAround?: unknown;
        limit?: unknown;
        ictParams?: Partial<IctParams>;
      };

      const tf = parseTimeframe(body.timeframe);
      const dataset = getTimeframeDataset(tf);
      if (!dataset || dataset.candles.length === 0) {
        return res.status(404).json({
          error: `No ${tf} candles available.`,
          meta: dataset?.meta ?? null,
        });
      }

      const allCandles = dataset.candles;
      const limit = Math.min(5000, Math.max(50, Number(body.limit) || 600));
      let slice = allCandles;

      if (typeof body.centerTime === 'number' && Number.isFinite(body.centerTime)) {
        const barsAround = Math.min(2500, Math.max(20, Number(body.barsAround) || 250));
        let closestIdx = 0;
        let minDiff = Infinity;
        for (let i = 0; i < allCandles.length; i++) {
          const diff = Math.abs(allCandles[i].time - body.centerTime);
          if (diff < minDiff) {
            minDiff = diff;
            closestIdx = i;
          }
        }
        const startIdx = Math.max(0, closestIdx - barsAround);
        const endIdx = Math.min(allCandles.length, closestIdx + barsAround + 1);
        slice = allCandles.slice(startIdx, endIdx);
      } else if (allCandles.length > limit) {
        slice = allCandles.slice(allCandles.length - limit);
      }

      const params = sanitizeIctParams(body.ictParams);
      const centerTime =
        typeof body.centerTime === 'number' && Number.isFinite(body.centerTime)
          ? body.centerTime
          : undefined;
      const structure = analyzeMarketStructure(slice, params, centerTime);
      const startDate = new Date((slice[0].time - 86400 * 3) * 1000);
      const endDate = new Date((slice[slice.length - 1].time + 86400 * 3) * 1000);
      const lunarEvents = getLunarEventsInRange(startDate, endDate);

      res.json({
        timeframe: tf,
        meta: dataset.meta,
        candles: slice,
        structure,
        lunarEvents,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch candles' });
    }
  });

  app.post('/api/backtest/run', async (req, res) => {
    try {
      await ensureMarketDataLoaded();
      const body = req.body as Partial<BacktestConfig>;

      const timeframe = parseTimeframe(body.timeframe);
      const windowHours: WindowHours =
        typeof body.windowHours === 'number' && (VALID_WINDOWS as number[]).includes(body.windowHours)
          ? (body.windowHours as WindowHours)
          : 48;

      const phases: LunarPhaseName[] =
        Array.isArray(body.phases) && body.phases.length > 0
          ? (body.phases.filter((p): p is LunarPhaseName =>
              (VALID_PHASES as string[]).includes(String(p))
            ) as LunarPhaseName[])
          : [...VALID_PHASES];

      if (phases.length === 0) {
        return res.status(400).json({ error: 'Select at least one lunar phase.' });
      }

      const sampleScope =
        body.sampleScope === 'In-Sample' || body.sampleScope === 'Out-of-Sample'
          ? body.sampleScope
          : 'Full';

      const dataset = getTimeframeDataset(timeframe);
      if (!dataset || dataset.candles.length < 20) {
        return res.status(400).json({
          error: `Insufficient historical candles (${dataset?.candles.length ?? 0}) for timeframe ${timeframe}.`,
        });
      }

      const startDate = new Date((dataset.candles[0].time - 86400 * 7) * 1000);
      const endDate = new Date((dataset.candles[dataset.candles.length - 1].time + 86400 * 7) * 1000);
      const lunarEvents = getLunarEventsInRange(startDate, endDate);

      const config: BacktestConfig = {
        title: typeof body.title === 'string' ? body.title.slice(0, 140) : undefined,
        phases,
        windowHours,
        timeframe,
        categories: Array.isArray(body.categories) && body.categories.length > 0
          ? body.categories
          : ['liquidity_reversals', 'amd_continuation', 'volatility_expansion', 'forward_excursions'],
        ictParams: sanitizeIctParams(body.ictParams),
        sampleScope,
      };

      const result = runQuantitativeBacktest(dataset.candles, lunarEvents, config, {
        dataSourceName: dataset.meta.sourceName,
        provider: dataset.meta.provider,
      });

      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Backtest execution failed' });
    }
  });

  // Serve frontend via Vite in dev or built static files in prod
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Lunar Liquidity server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
