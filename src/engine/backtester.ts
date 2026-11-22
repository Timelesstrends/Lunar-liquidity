import type {
  BacktestConfig,
  BacktestResult,
  BaselineSummary,
  Candle,
  EventBacktestObservation,
  LunarEvent,
  LunarPhaseName,
  PhaseMetricsSummary,
  YearlyStabilityRow,
} from '../shared/types.ts';
import { analyzeMarketStructure } from './ictDetection.ts';
import {
  benjaminiHochbergAdjust,
  circularPermutationReturnPValue,
  mean,
  meanConfidenceInterval,
  median,
  twoProportionZTestPValue,
  welchTTestPValue,
  wilsonConfidenceInterval,
} from './statistics.ts';

export const ALGORITHM_VERSION = 'LL-ICT-AMD-1.3.0';
export const STATISTICAL_METHOD =
  'Welch t-test, Two-Proportion Z-test & Circular-Shift Permutation vs Non-Lunar Control + Benjamini-Hochberg FDR';

interface WindowMeasure {
  anchorIdx: number;
  entryPrice: number;
  exitPrice: number;
  returnPct: number;
  rangeVolatilityPct: number;
  muePct: number;
  mdePct: number;
  mfePct: number;
  maePct: number;
  direction: 'Bullish' | 'Bearish' | 'Flat';
  preSweepDetected: boolean;
  sweepDetected: boolean;
  sweepType: 'Bullish Sweep' | 'Bearish Sweep' | 'None';
  reversedAfterSweep: boolean | null;
  displacementDetected: boolean;
  continuedAfterDisplacement: boolean | null;
  amdDetected: boolean;
  amdCompleted: boolean | null;
}

function lowerBoundTime(candles: Candle[], targetTime: number): number {
  let lo = 0;
  let hi = candles.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (candles[mid].time < targetTime) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function measureWindow(
  candles: Candle[],
  startIdx: number,
  endIdx: number,
  centerIdx: number,
  sweepsByTime: Map<number, 'bullish_sweep' | 'bearish_sweep'>,
  mssByTime: Map<number, { direction: 'bullish' | 'bearish'; hasDisplacement: boolean }>,
  amdByTime: Map<number, { completed: boolean }>
): WindowMeasure | null {
  if (startIdx < 0 || endIdx >= candles.length || endIdx <= startIdx) return null;
  const anchorIdx = Math.min(Math.max(centerIdx, startIdx), endIdx);
  const entryPrice = candles[anchorIdx].open;
  const exitPrice = candles[endIdx].close;
  if (entryPrice <= 0) return null;

  let maxHigh = -Infinity;
  let minLow = Infinity;
  let forwardMaxHigh = -Infinity;
  let forwardMinLow = Infinity;

  let preSweepDetected = false;
  let sweepDetected = false;
  let sweepType: WindowMeasure['sweepType'] = 'None';
  let sweepDirection: 'bullish_sweep' | 'bearish_sweep' | null = null;
  let sweepIdx = -1;
  let bestSweepDist = Infinity;

  let displacementDetected = false;
  let dispDirection: 'bullish' | 'bearish' | null = null;
  let dispIdx = -1;
  let bestDispDist = Infinity;

  let amdDetected = false;
  let amdCompleted: boolean | null = null;

  for (let i = startIdx; i <= endIdx; i++) {
    const c = candles[i];
    if (c.high > maxHigh) maxHigh = c.high;
    if (c.low < minLow) minLow = c.low;
    if (i >= anchorIdx) {
      if (c.high > forwardMaxHigh) forwardMaxHigh = c.high;
      if (c.low < forwardMinLow) forwardMinLow = c.low;
    }

    const dist = Math.abs(i - anchorIdx);
    const sw = sweepsByTime.get(c.time);
    if (sw) {
      if (i <= anchorIdx) preSweepDetected = true;
      if (dist < bestSweepDist || (dist === bestSweepDist && i <= anchorIdx)) {
        bestSweepDist = dist;
        sweepDetected = true;
        sweepDirection = sw;
        sweepType = sw === 'bullish_sweep' ? 'Bullish Sweep' : 'Bearish Sweep';
        sweepIdx = i;
      }
    }

    const ms = mssByTime.get(c.time);
    if (ms && ms.hasDisplacement) {
      if (dist < bestDispDist) {
        bestDispDist = dist;
        displacementDetected = true;
        dispDirection = ms.direction;
        dispIdx = i;
      }
    }

    const amd = amdByTime.get(c.time);
    if (amd) {
      amdDetected = true;
      amdCompleted = amdCompleted === true ? true : amd.completed;
    }
  }

  const returnPct = ((exitPrice - entryPrice) / entryPrice) * 100;
  const rangeVolatilityPct = ((maxHigh - minLow) / entryPrice) * 100;

  const muePct = Math.max(0, ((forwardMaxHigh - entryPrice) / entryPrice) * 100);
  const mdePct = Math.max(0, ((entryPrice - forwardMinLow) / entryPrice) * 100);
  const isBullish = returnPct > 0.02;
  const isBearish = returnPct < -0.02;
  const direction: WindowMeasure['direction'] = isBullish
    ? 'Bullish'
    : isBearish
      ? 'Bearish'
      : 'Flat';

  // MFE / MAE anchored to sweep reversal direction when a sweep triggered, avoiding ex-post circularity
  const alignBullish = sweepDirection
    ? sweepDirection === 'bullish_sweep'
    : !isBearish;
  const mfePct = alignBullish ? muePct : mdePct;
  const maePct = alignBullish ? mdePct : muePct;

  let reversedAfterSweep: boolean | null = null;
  if (sweepDetected && sweepDirection && sweepIdx >= 0 && sweepIdx < endIdx) {
    const sweepClose = candles[sweepIdx].close;
    const windowEndClose = candles[endIdx].close;
    reversedAfterSweep =
      sweepDirection === 'bullish_sweep' ? windowEndClose > sweepClose : windowEndClose < sweepClose;
  }

  let continuedAfterDisplacement: boolean | null = null;
  if (displacementDetected && dispDirection && dispIdx >= 0 && dispIdx < endIdx) {
    const dispClose = candles[dispIdx].close;
    const windowEndClose = candles[endIdx].close;
    continuedAfterDisplacement =
      dispDirection === 'bullish' ? windowEndClose > dispClose : windowEndClose < dispClose;
  }

  return {
    anchorIdx,
    entryPrice: Number(entryPrice.toFixed(2)),
    exitPrice: Number(exitPrice.toFixed(2)),
    returnPct: Number(returnPct.toFixed(3)),
    rangeVolatilityPct: Number(rangeVolatilityPct.toFixed(3)),
    muePct: Number(muePct.toFixed(3)),
    mdePct: Number(mdePct.toFixed(3)),
    mfePct: Number(mfePct.toFixed(3)),
    maePct: Number(maePct.toFixed(3)),
    direction,
    preSweepDetected,
    sweepDetected,
    sweepType,
    reversedAfterSweep,
    displacementDetected,
    continuedAfterDisplacement,
    amdDetected,
    amdCompleted,
  };
}

function summarizeGroup(
  phase: LunarPhaseName | 'All Selected',
  items: EventBacktestObservation[],
  baselineObs: WindowMeasure[],
  seriesForwardReturns: number[],
  targetIndices: number[]
): {
  summary: PhaseMetricsSummary;
  rawRevP: number | null;
  rawAmdP: number | null;
} {
  const n = items.length;
  const insufficientData = n < 5;

  const bullishCount = items.filter((i) => i.direction === 'Bullish').length;
  const bearishCount = items.filter((i) => i.direction === 'Bearish').length;
  const flatCount = items.filter((i) => i.direction === 'Flat').length;
  const preSweepCount = items.filter((i) => i.preSweepDetected).length;
  const sweepCount = items.filter((i) => i.sweepDetected).length;

  const sweepReversalEligible = items.filter((i) => i.reversedAfterSweep !== null);
  const reversalAfterSweepCount = sweepReversalEligible.filter((i) => i.reversedAfterSweep === true).length;

  const dispEligible = items.filter((i) => i.continuedAfterDisplacement !== null);
  const continuationAfterDispCount = dispEligible.filter(
    (i) => i.continuedAfterDisplacement === true
  ).length;

  const amdEligible = items.filter((i) => i.amdDetected && i.amdCompleted !== null);
  const amdCompletedCount = amdEligible.filter((i) => i.amdCompleted === true).length;

  const returns = items.map((i) => i.returnPct);
  const vols = items.map((i) => i.rangeVolatilityPct);
  const mues = items.map((i) => i.muePct);
  const mdes = items.map((i) => i.mdePct);
  const mfes = items.map((i) => i.mfePct);
  const maes = items.map((i) => i.maePct);

  const baseReturns = baselineObs.map((b) => b.returnPct);
  const baseBullish = baselineObs.filter((b) => b.direction === 'Bullish').length;
  const baseBearish = baselineObs.filter((b) => b.direction === 'Bearish').length;
  const baseSweeps = baselineObs.filter((b) => b.sweepDetected).length;
  const baseRevElig = baselineObs.filter((b) => b.reversedAfterSweep !== null);
  const baseRevCount = baseRevElig.filter((b) => b.reversedAfterSweep === true).length;
  const baseAmdElig = baselineObs.filter((b) => b.amdDetected && b.amdCompleted !== null);
  const baseAmdComp = baseAmdElig.filter((b) => b.amdCompleted === true).length;

  const rawRevP = twoProportionZTestPValue(
    reversalAfterSweepCount,
    sweepReversalEligible.length,
    baseRevCount,
    baseRevElig.length
  );
  const rawAmdP = twoProportionZTestPValue(
    amdCompletedCount,
    amdEligible.length,
    baseAmdComp,
    baseAmdElig.length
  );

  return {
    rawRevP,
    rawAmdP,
    summary: {
      phase,
      observationCount: n,
      insufficientData,
      bullishCount,
      bearishCount,
      flatCount,
      bullishPct: insufficientData ? null : Number(((bullishCount / n) * 100).toFixed(2)),
      bearishPct: insufficientData ? null : Number(((bearishCount / n) * 100).toFixed(2)),
      flatPct: insufficientData ? null : Number(((flatCount / n) * 100).toFixed(2)),
      bullishCi95: wilsonConfidenceInterval(bullishCount, n),
      avgReturnPct: insufficientData ? null : Number((mean(returns) ?? 0).toFixed(3)),
      medianReturnPct: insufficientData ? null : Number((median(returns) ?? 0).toFixed(3)),
      returnCi95: meanConfidenceInterval(returns),
      avgVolatilityPct: insufficientData ? null : Number((mean(vols) ?? 0).toFixed(3)),
      avgMuePct: insufficientData ? null : Number((mean(mues) ?? 0).toFixed(3)),
      avgMdePct: insufficientData ? null : Number((mean(mdes) ?? 0).toFixed(3)),
      avgMfePct: insufficientData ? null : Number((mean(mfes) ?? 0).toFixed(3)),
      avgMaePct: insufficientData ? null : Number((mean(maes) ?? 0).toFixed(3)),
      preSweepCount,
      preSweepFreqPct: insufficientData ? null : Number(((preSweepCount / n) * 100).toFixed(2)),
      sweepCount,
      sweepFreqPct: insufficientData ? null : Number(((sweepCount / n) * 100).toFixed(2)),
      sweepCi95: wilsonConfidenceInterval(sweepCount, n),
      reversalAfterSweepCount,
      reversalAfterSweepPct:
        sweepReversalEligible.length < 3
          ? null
          : Number(((reversalAfterSweepCount / sweepReversalEligible.length) * 100).toFixed(2)),
      displacementCount: dispEligible.length,
      continuationAfterDispCount,
      continuationAfterDispPct:
        dispEligible.length < 3
          ? null
          : Number(((continuationAfterDispCount / dispEligible.length) * 100).toFixed(2)),
      amdCount: amdEligible.length,
      amdCompletedCount,
      amdCompletionPct:
        amdEligible.length < 3
          ? null
          : Number(((amdCompletedCount / amdEligible.length) * 100).toFixed(2)),
      returnPValue: welchTTestPValue(returns, baseReturns),
      returnPValueAdjusted: null,
      permutationPValue: circularPermutationReturnPValue(seriesForwardReturns, targetIndices, 400),
      sweepPValue: twoProportionZTestPValue(sweepCount, n, baseSweeps, baselineObs.length),
      sweepPValueAdjusted: null,
      directionPValue: twoProportionZTestPValue(bullishCount, n, baseBullish, baselineObs.length),
      directionPValueAdjusted: null,
      bearishPValue: twoProportionZTestPValue(bearishCount, n, baseBearish, baselineObs.length),
      bearishPValueAdjusted: null,
      reversalAfterSweepPValueAdjusted: rawRevP,
      amdCompletionPValueAdjusted: rawAmdP,
    },
  };
}

export function runQuantitativeBacktest(
  candles: Candle[],
  lunarEvents: LunarEvent[],
  config: BacktestConfig,
  meta: { dataSourceName: string; provider: string }
): BacktestResult {
  const warnings: string[] = [];

  if (candles.length < 20) {
    throw new Error('Insufficient historical candles loaded to run quantitative analysis.');
  }

  const minTime = candles[0].time;
  const maxTime = candles[candles.length - 1].time;
  const splitTime = minTime + (maxTime - minTime) * config.ictParams.inSampleRatio;

  const structure = analyzeMarketStructure(candles, config.ictParams);

  const sweepsByTime = new Map<number, 'bullish_sweep' | 'bearish_sweep'>();
  for (const sw of structure.sweeps) {
    if (!sweepsByTime.has(sw.time)) sweepsByTime.set(sw.time, sw.direction);
  }

  const mssByTime = new Map<number, { direction: 'bullish' | 'bearish'; hasDisplacement: boolean }>();
  for (const ms of structure.mssEvents) {
    if (!mssByTime.has(ms.time)) {
      mssByTime.set(ms.time, { direction: ms.direction, hasDisplacement: ms.hasDisplacement });
    }
  }

  const amdByTime = new Map<number, { completed: boolean }>();
  for (const amd of structure.amdSequences) {
    amdByTime.set(amd.startTime, { completed: amd.distributionCompleted });
  }

  const halfWinSec = config.windowHours * 3600;

  // Build chronological forward return series for circular-shift permutation testing
  const seriesForwardReturns = new Array<number>(candles.length).fill(0);
  for (let i = 0; i < candles.length; i++) {
    const fwdEnd = Math.min(candles.length - 1, lowerBoundTime(candles, candles[i].time + halfWinSec));
    const effEnd = config.timeframe === 'D1' && fwdEnd <= i && i + 1 < candles.length ? i + 1 : fwdEnd;
    seriesForwardReturns[i] =
      candles[i].open > 0
        ? ((candles[effEnd].close - candles[i].open) / candles[i].open) * 100
        : 0;
  }

  const relevantEvents = lunarEvents.filter(
    (ev) =>
      config.phases.includes(ev.phase) &&
      ev.timestamp >= minTime + halfWinSec &&
      ev.timestamp <= maxTime - halfWinSec
  );

  const observations: EventBacktestObservation[] = [];
  const anchorIndicesAll: number[] = [];
  const anchorIndicesByPhase = new Map<LunarPhaseName, number[]>();

  for (const ev of relevantEvents) {
    const sampleSplit: 'In-Sample' | 'Out-of-Sample' =
      ev.timestamp <= splitTime ? 'In-Sample' : 'Out-of-Sample';

    if (config.sampleScope === 'In-Sample' && sampleSplit !== 'In-Sample') continue;
    if (config.sampleScope === 'Out-of-Sample' && sampleSplit !== 'Out-of-Sample') continue;

    let startIdx = lowerBoundTime(candles, ev.timestamp - halfWinSec);
    const centerIdx = Math.min(candles.length - 1, lowerBoundTime(candles, ev.timestamp));
    let endIdx = Math.min(candles.length - 1, lowerBoundTime(candles, ev.timestamp + halfWinSec));

    // Prevent weekend/holiday D1 ±24h events from collapsing below 2 bars
    if (config.timeframe === 'D1' && endIdx - startIdx < 2) {
      startIdx = Math.max(0, Math.min(startIdx, centerIdx - 1));
      endIdx = Math.min(candles.length - 1, Math.max(endIdx, centerIdx + 1));
    }

    if (endIdx - startIdx < 2) continue;

    const m = measureWindow(
      candles,
      startIdx,
      endIdx,
      centerIdx,
      sweepsByTime,
      mssByTime,
      amdByTime
    );
    if (!m) continue;

    anchorIndicesAll.push(m.anchorIdx);
    const phaseIdxList = anchorIndicesByPhase.get(ev.phase) ?? [];
    phaseIdxList.push(m.anchorIdx);
    anchorIndicesByPhase.set(ev.phase, phaseIdxList);

    observations.push({
      eventId: ev.id,
      phase: ev.phase,
      eventTimestamp: ev.timestamp,
      entryPrice: m.entryPrice,
      exitPrice: m.exitPrice,
      returnPct: m.returnPct,
      rangeVolatilityPct: m.rangeVolatilityPct,
      muePct: m.muePct,
      mdePct: m.mdePct,
      mfePct: m.mfePct,
      maePct: m.maePct,
      direction: m.direction,
      preSweepDetected: m.preSweepDetected,
      sweepDetected: m.sweepDetected,
      sweepType: m.sweepType,
      reversedAfterSweep: m.reversedAfterSweep,
      displacementDetected: m.displacementDetected,
      continuedAfterDisplacement: m.continuedAfterDisplacement,
      amdDetected: m.amdDetected,
      amdCompleted: m.amdCompleted,
      sampleSplit,
    });
  }

  // Non-lunar baseline control windows across non-overlapping periods outside lunar ±windowHours
  const baselineMeasures: WindowMeasure[] = [];
  const allEventTimes = lunarEvents.map((e) => e.timestamp);
  const avgStepSec = candles.length > 1 ? (maxTime - minTime) / (candles.length - 1) : 86400;
  const barsPerHalfWin = Math.max(1, Math.round(halfWinSec / avgStepSec));
  const fullWindowBars = Math.max(2, barsPerHalfWin * 2);

  for (let i = barsPerHalfWin; i < candles.length - barsPerHalfWin; i += fullWindowBars) {
    const centerTime = candles[i].time;
    const isInScope =
      config.sampleScope === 'Full' ||
      (config.sampleScope === 'In-Sample' && centerTime <= splitTime) ||
      (config.sampleScope === 'Out-of-Sample' && centerTime > splitTime);
    if (!isInScope) continue;

    const nearAnyLunar = allEventTimes.some((t) => Math.abs(t - centerTime) <= halfWinSec);
    if (nearAnyLunar) continue;

    const m = measureWindow(
      candles,
      i - barsPerHalfWin,
      i + barsPerHalfWin,
      i,
      sweepsByTime,
      mssByTime,
      amdByTime
    );
    if (m) baselineMeasures.push(m);
  }

  if (observations.length < 15) {
    warnings.push(
      `Sample size is limited (n=${observations.length}) for timeframe ${config.timeframe}. Interpret conditional probabilities cautiously.`
    );
  }
  if (config.timeframe === 'M15' || config.timeframe === 'H1' || config.timeframe === 'H4') {
    const spanDays = Math.round((maxTime - minTime) / 86400);
    if (spanDays < 365 * 5) {
      warnings.push(
        `${config.timeframe} source covers ${spanDays} days. Upload a full 10-year CSV in Data Centre for multi-year intraday validation.`
      );
    }
  }
  if (config.windowHours === 72) {
    warnings.push(
      '±72h observation windows span 6 days across ~7.4-day lunar quarters; inspect permutation p-values alongside Welch tests for overlap sensitivity.'
    );
  }

  const overallGroup = summarizeGroup(
    'All Selected',
    observations,
    baselineMeasures,
    seriesForwardReturns,
    anchorIndicesAll
  );
  const overallSummary = overallGroup.summary;

  const phaseGroups = config.phases.map((phase) => {
    const subset = observations.filter((o) => o.phase === phase);
    return summarizeGroup(
      phase,
      subset,
      baselineMeasures,
      seriesForwardReturns,
      anchorIndicesByPhase.get(phase) ?? []
    );
  });

  const byPhase = phaseGroups.map((g) => g.summary);

  // Benjamini-Hochberg FDR adjustment across selected lunar phase comparisons
  const adjReturns = benjaminiHochbergAdjust(byPhase.map((p) => p.returnPValue));
  const adjSweeps = benjaminiHochbergAdjust(byPhase.map((p) => p.sweepPValue));
  const adjDirs = benjaminiHochbergAdjust(byPhase.map((p) => p.directionPValue));
  const adjBearish = benjaminiHochbergAdjust(byPhase.map((p) => p.bearishPValue));
  const adjRevs = benjaminiHochbergAdjust(phaseGroups.map((g) => g.rawRevP));
  const adjAmds = benjaminiHochbergAdjust(phaseGroups.map((g) => g.rawAmdP));

  for (let i = 0; i < byPhase.length; i++) {
    byPhase[i].returnPValueAdjusted = adjReturns[i];
    byPhase[i].sweepPValueAdjusted = adjSweeps[i];
    byPhase[i].directionPValueAdjusted = adjDirs[i];
    byPhase[i].bearishPValueAdjusted = adjBearish[i];
    byPhase[i].reversalAfterSweepPValueAdjusted = adjRevs[i];
    byPhase[i].amdCompletionPValueAdjusted = adjAmds[i];
  }

  const bN = baselineMeasures.length;
  const bBull = baselineMeasures.filter((b) => b.direction === 'Bullish').length;
  const bBear = baselineMeasures.filter((b) => b.direction === 'Bearish').length;
  const bFlat = baselineMeasures.filter((b) => b.direction === 'Flat').length;
  const bSweeps = baselineMeasures.filter((b) => b.sweepDetected).length;
  const bRevElig = baselineMeasures.filter((b) => b.reversedAfterSweep !== null);
  const bDispElig = baselineMeasures.filter((b) => b.continuedAfterDisplacement !== null);
  const bAmdElig = baselineMeasures.filter((b) => b.amdDetected && b.amdCompleted !== null);

  const baseline: BaselineSummary = {
    observationCount: bN,
    bullishPct: bN < 5 ? null : Number(((bBull / bN) * 100).toFixed(2)),
    bearishPct: bN < 5 ? null : Number(((bBear / bN) * 100).toFixed(2)),
    flatPct: bN < 5 ? null : Number(((bFlat / bN) * 100).toFixed(2)),
    avgReturnPct:
      bN < 5 ? null : Number((mean(baselineMeasures.map((b) => b.returnPct)) ?? 0).toFixed(3)),
    avgVolatilityPct:
      bN < 5
        ? null
        : Number((mean(baselineMeasures.map((b) => b.rangeVolatilityPct)) ?? 0).toFixed(3)),
    avgMuePct:
      bN < 5 ? null : Number((mean(baselineMeasures.map((b) => b.muePct)) ?? 0).toFixed(3)),
    avgMdePct:
      bN < 5 ? null : Number((mean(baselineMeasures.map((b) => b.mdePct)) ?? 0).toFixed(3)),
    sweepFreqPct: bN < 5 ? null : Number(((bSweeps / bN) * 100).toFixed(2)),
    reversalAfterSweepPct:
      bRevElig.length < 3
        ? null
        : Number(
            (
              (bRevElig.filter((b) => b.reversedAfterSweep === true).length / bRevElig.length) *
              100
            ).toFixed(2)
          ),
    continuationAfterDispPct:
      bDispElig.length < 3
        ? null
        : Number(
            (
              (bDispElig.filter((b) => b.continuedAfterDisplacement === true).length /
                bDispElig.length) *
              100
            ).toFixed(2)
          ),
    amdCompletionPct:
      bAmdElig.length < 3
        ? null
        : Number(
            (
              (bAmdElig.filter((b) => b.amdCompleted === true).length / bAmdElig.length) *
              100
            ).toFixed(2)
          ),
  };

  const yearMap = new Map<number, EventBacktestObservation[]>();
  for (const obs of observations) {
    const yr = new Date(obs.eventTimestamp * 1000).getUTCFullYear();
    const list = yearMap.get(yr) ?? [];
    list.push(obs);
    yearMap.set(yr, list);
  }

  const yearlyStability: YearlyStabilityRow[] = Array.from(yearMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([year, list]) => {
      const yn = list.length;
      const yBull = list.filter((x) => x.direction === 'Bullish').length;
      const yBear = list.filter((x) => x.direction === 'Bearish').length;
      const yFlat = list.filter((x) => x.direction === 'Flat').length;
      const ySweep = list.filter((x) => x.sweepDetected).length;
      const yAmdElig = list.filter((x) => x.amdDetected && x.amdCompleted !== null);
      const yAmdComp = yAmdElig.filter((x) => x.amdCompleted === true).length;

      return {
        year,
        observationCount: yn,
        bullishPct: yn < 3 ? null : Number(((yBull / yn) * 100).toFixed(1)),
        bearishPct: yn < 3 ? null : Number(((yBear / yn) * 100).toFixed(1)),
        flatPct: yn < 3 ? null : Number(((yFlat / yn) * 100).toFixed(1)),
        avgReturnPct:
          yn < 3 ? null : Number((mean(list.map((x) => x.returnPct)) ?? 0).toFixed(3)),
        sweepFreqPct: yn < 3 ? null : Number(((ySweep / yn) * 100).toFixed(1)),
        amdCompletionPct:
          yAmdElig.length < 2 ? null : Number(((yAmdComp / yAmdElig.length) * 100).toFixed(1)),
      };
    });

  return {
    runId: `run-${Date.now()}`,
    config,
    dataSourceName: meta.dataSourceName,
    provider: meta.provider,
    algorithmVersion: ALGORITHM_VERSION,
    statisticalMethod: STATISTICAL_METHOD,
    periodStart: new Date(minTime * 1000).toISOString().slice(0, 10),
    periodEnd: new Date(maxTime * 1000).toISOString().slice(0, 10),
    totalCandlesAnalyzed: candles.length,
    overallSummary,
    byPhase,
    baseline,
    yearlyStability,
    observations,
    warnings,
    executedAt: new Date().toISOString(),
  };
}
