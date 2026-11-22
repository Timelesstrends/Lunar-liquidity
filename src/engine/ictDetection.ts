import type {
  AmdSequence,
  Candle,
  FairValueGap,
  IctParams,
  KeyLevels,
  LiquiditySweep,
  MarketStructureAnalysis,
  MssEvent,
  SwingPoint,
} from '../shared/types.ts';

export function computeATR(candles: Candle[], period: number): number[] {
  const atr = new Array<number>(candles.length).fill(0);
  if (candles.length === 0) return atr;

  const tr = new Array<number>(candles.length).fill(0);
  tr[0] = candles[0].high - candles[0].low;
  for (let i = 1; i < candles.length; i++) {
    const prevClose = candles[i - 1].close;
    tr[i] = Math.max(
      candles[i].high - candles[i].low,
      Math.abs(candles[i].high - prevClose),
      Math.abs(candles[i].low - prevClose)
    );
  }

  let runningSum = 0;
  for (let i = 0; i < candles.length; i++) {
    if (i < period) {
      runningSum += tr[i];
      atr[i] = runningSum / (i + 1);
    } else {
      atr[i] = (atr[i - 1] * (period - 1) + tr[i]) / period;
    }
  }
  return atr;
}

export function detectSwings(candles: Candle[], lookback: number): SwingPoint[] {
  const swings: SwingPoint[] = [];
  if (candles.length < lookback * 2 + 1) return swings;

  for (let i = lookback; i < candles.length - lookback; i++) {
    let isHigh = true;
    let isLow = true;
    for (let k = 1; k <= lookback; k++) {
      if (candles[i].high <= candles[i - k].high || candles[i].high <= candles[i + k].high) {
        isHigh = false;
      }
      if (candles[i].low >= candles[i - k].low || candles[i].low >= candles[i + k].low) {
        isLow = false;
      }
    }
    if (isHigh) {
      swings.push({
        index: i,
        time: candles[i].time,
        price: candles[i].high,
        type: 'high',
        confirmedAtIndex: i + lookback,
      });
    }
    if (isLow) {
      swings.push({
        index: i,
        time: candles[i].time,
        price: candles[i].low,
        type: 'low',
        confirmedAtIndex: i + lookback,
      });
    }
  }
  return swings;
}

function getUtcDayKey(unixSec: number): string {
  const d = new Date(unixSec * 1000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

function getUtcWeekKey(unixSec: number): string {
  const d = new Date(unixSec * 1000);
  const day = d.getUTCDay();
  const diffToMonday = (day + 6) % 7;
  const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - diffToMonday));
  return `${monday.getUTCFullYear()}-W${String(monday.getUTCMonth() + 1).padStart(2, '0')}-${String(monday.getUTCDate()).padStart(2, '0')}`;
}

export function computeKeyLevels(candles: Candle[], focusTime?: number): KeyLevels {
  if (candles.length === 0) return { pdh: null, pdl: null, pwh: null, pwl: null };

  const dayMap = new Map<string, { high: number; low: number }>();
  const weekMap = new Map<string, { high: number; low: number }>();

  for (const c of candles) {
    const dk = getUtcDayKey(c.time);
    const dPrev = dayMap.get(dk);
    if (!dPrev) dayMap.set(dk, { high: c.high, low: c.low });
    else {
      if (c.high > dPrev.high) dPrev.high = c.high;
      if (c.low < dPrev.low) dPrev.low = c.low;
    }

    const wk = getUtcWeekKey(c.time);
    const wPrev = weekMap.get(wk);
    if (!wPrev) weekMap.set(wk, { high: c.high, low: c.low });
    else {
      if (c.high > wPrev.high) wPrev.high = c.high;
      if (c.low < wPrev.low) wPrev.low = c.low;
    }
  }

  const dayKeys = Array.from(dayMap.keys());
  const weekKeys = Array.from(weekMap.keys());

  let targetDayIdx = dayKeys.length - 1;
  let targetWeekIdx = weekKeys.length - 1;

  if (typeof focusTime === 'number' && Number.isFinite(focusTime)) {
    const focusDk = getUtcDayKey(focusTime);
    const foundDay = dayKeys.findIndex((k) => k >= focusDk);
    if (foundDay !== -1) targetDayIdx = foundDay;

    const focusWk = getUtcWeekKey(focusTime);
    const foundWeek = weekKeys.findIndex((k) => k >= focusWk);
    if (foundWeek !== -1) targetWeekIdx = foundWeek;
  }

  const prevDay = targetDayIdx >= 1 ? dayMap.get(dayKeys[targetDayIdx - 1]) ?? null : null;
  const prevWeek = targetWeekIdx >= 1 ? weekMap.get(weekKeys[targetWeekIdx - 1]) ?? null : null;

  return {
    pdh: prevDay ? Number(prevDay.high.toFixed(2)) : null,
    pdl: prevDay ? Number(prevDay.low.toFixed(2)) : null,
    pwh: prevWeek ? Number(prevWeek.high.toFixed(2)) : null,
    pwl: prevWeek ? Number(prevWeek.low.toFixed(2)) : null,
  };
}

export function analyzeMarketStructure(
  candles: Candle[],
  params: IctParams,
  focusTime?: number
): MarketStructureAnalysis {
  const atr = computeATR(candles, params.atrPeriod);
  const swings = detectSwings(candles, params.swingLookback);
  const keyLevels = computeKeyLevels(candles, focusTime);

  const sweeps: LiquiditySweep[] = [];
  const mssEvents: MssEvent[] = [];
  const fvgs: FairValueGap[] = [];
  const amdSequences: AmdSequence[] = [];

  if (candles.length < 10) {
    return { keyLevels, swings, sweeps, mssEvents, fvgs, amdSequences };
  }

  // Track rolling previous-day and previous-week highs/lows per candle
  let currentDayKey = getUtcDayKey(candles[0].time);
  let curDayHigh = candles[0].high;
  let curDayLow = candles[0].low;
  let pdh: number | null = null;
  let pdl: number | null = null;

  let currentWeekKey = getUtcWeekKey(candles[0].time);
  let curWeekHigh = candles[0].high;
  let curWeekLow = candles[0].low;
  let pwh: number | null = null;
  let pwl: number | null = null;

  let lastConfirmedHigh: SwingPoint | null = null;
  let lastConfirmedLow: SwingPoint | null = null;
  let swingPtr = 0;
  let brokenHighIndex = -1;
  let brokenLowIndex = -1;

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];

    // Advance confirmed swings up to i
    while (swingPtr < swings.length && swings[swingPtr].confirmedAtIndex <= i) {
      const s = swings[swingPtr];
      if (s.type === 'high') lastConfirmedHigh = s;
      else lastConfirmedLow = s;
      swingPtr++;
    }

    // Day/week transitions
    const dk = getUtcDayKey(c.time);
    if (dk !== currentDayKey) {
      pdh = curDayHigh;
      pdl = curDayLow;
      currentDayKey = dk;
      curDayHigh = c.high;
      curDayLow = c.low;
    } else {
      curDayHigh = Math.max(curDayHigh, c.high);
      curDayLow = Math.min(curDayLow, c.low);
    }

    const wk = getUtcWeekKey(c.time);
    if (wk !== currentWeekKey) {
      pwh = curWeekHigh;
      pwl = curWeekLow;
      currentWeekKey = wk;
      curWeekHigh = c.high;
      curWeekLow = c.low;
    } else {
      curWeekHigh = Math.max(curWeekHigh, c.high);
      curWeekLow = Math.min(curWeekLow, c.low);
    }

    // 1. Liquidity Sweeps: wick pierces PDH/PDL/PWH/PWL or confirmed swing, closes back inside
    const highTargets: { level: number; source: LiquiditySweep['levelSource'] }[] = [];
    if (pwh !== null) highTargets.push({ level: pwh, source: 'PWH' });
    if (pdh !== null) highTargets.push({ level: pdh, source: 'PDH' });
    if (lastConfirmedHigh) highTargets.push({ level: lastConfirmedHigh.price, source: 'Swing High' });

    for (const target of highTargets) {
      if (c.high > target.level && c.close < target.level) {
        sweeps.push({
          time: c.time,
          price: Number(c.high.toFixed(2)),
          sweptLevel: Number(target.level.toFixed(2)),
          levelSource: target.source,
          direction: 'bearish_sweep',
          confirmedClose: Number(c.close.toFixed(2)),
        });
        break;
      }
    }

    const lowTargets: { level: number; source: LiquiditySweep['levelSource'] }[] = [];
    if (pwl !== null) lowTargets.push({ level: pwl, source: 'PWL' });
    if (pdl !== null) lowTargets.push({ level: pdl, source: 'PDL' });
    if (lastConfirmedLow) lowTargets.push({ level: lastConfirmedLow.price, source: 'Swing Low' });

    for (const target of lowTargets) {
      if (c.low < target.level && c.close > target.level) {
        sweeps.push({
          time: c.time,
          price: Number(c.low.toFixed(2)),
          sweptLevel: Number(target.level.toFixed(2)),
          levelSource: target.source,
          direction: 'bullish_sweep',
          confirmedClose: Number(c.close.toFixed(2)),
        });
        break;
      }
    }

    // 2. Market Structure Shift (MSS) & Displacement
    const curAtr = atr[i] > 0 ? atr[i] : c.high - c.low || 1;
    const body = Math.abs(c.close - c.open);
    const dispRatio = Number((body / curAtr).toFixed(2));
    const hasDisplacement = dispRatio >= params.displacementAtrMult;

    if (
      lastConfirmedHigh &&
      lastConfirmedHigh.index > brokenHighIndex &&
      c.close > lastConfirmedHigh.price
    ) {
      brokenHighIndex = lastConfirmedHigh.index;
      mssEvents.push({
        time: c.time,
        price: Number(c.close.toFixed(2)),
        brokenLevel: Number(lastConfirmedHigh.price.toFixed(2)),
        direction: 'bullish',
        displacementAtrRatio: dispRatio,
        hasDisplacement,
      });
    }

    if (
      lastConfirmedLow &&
      lastConfirmedLow.index > brokenLowIndex &&
      c.close < lastConfirmedLow.price
    ) {
      brokenLowIndex = lastConfirmedLow.index;
      mssEvents.push({
        time: c.time,
        price: Number(c.close.toFixed(2)),
        brokenLevel: Number(lastConfirmedLow.price.toFixed(2)),
        direction: 'bearish',
        displacementAtrRatio: dispRatio,
        hasDisplacement,
      });
    }

    // 3. Fair Value Gap (FVG): 3-candle imbalance
    if (i >= 2) {
      const cPrev = candles[i - 2];
      const cNext = candles[i];
      const midAtr = atr[i - 1] > 0 ? atr[i - 1] : 1;

      if (cPrev.high < cNext.low) {
        const gap = cNext.low - cPrev.high;
        const atrRatio = Number((gap / midAtr).toFixed(2));
        if (atrRatio >= params.fvgMinAtrRatio) {
          fvgs.push({
            startTime: cPrev.time,
            endTime: cNext.time,
            low: Number(cPrev.high.toFixed(2)),
            high: Number(cNext.low.toFixed(2)),
            direction: 'bullish',
            atrRatio,
          });
        }
      } else if (cPrev.low > cNext.high) {
        const gap = cPrev.low - cNext.high;
        const atrRatio = Number((gap / midAtr).toFixed(2));
        if (atrRatio >= params.fvgMinAtrRatio) {
          fvgs.push({
            startTime: cPrev.time,
            endTime: cNext.time,
            low: Number(cNext.high.toFixed(2)),
            high: Number(cPrev.low.toFixed(2)),
            direction: 'bearish',
            atrRatio,
          });
        }
      }
    }
  }

  // 4. AMD Sequences (Accumulation -> Manipulation -> Distribution)
  // Scan non-overlapping windows: 4-bar accumulation range <= amdMaxAccumRangePct,
  // followed within 3 bars by manipulation sweep of one boundary,
  // followed within 6 bars by distribution break of the opposite boundary.
  let idx = 4;
  while (idx < candles.length - 8) {
    const accumSlice = candles.slice(idx - 4, idx);
    let accumHigh = -Infinity;
    let accumLow = Infinity;
    for (const bar of accumSlice) {
      if (bar.high > accumHigh) accumHigh = bar.high;
      if (bar.low < accumLow) accumLow = bar.low;
    }
    const accumRangePct = accumLow > 0 ? ((accumHigh - accumLow) / accumLow) * 100 : 999;
    const localAtr = atr[idx - 1] > 0 ? atr[idx - 1] : accumHigh - accumLow;
    const atrPct = accumLow > 0 ? (localAtr / accumLow) * 100 : 999;
    // Scale-invariant across D1/H4/H1/M15 and Gold price regimes while respecting user cap
    const effectiveMaxAccumPct = Math.min(
      params.amdMaxAccumRangePct,
      Math.max(0.15, atrPct * 1.75)
    );

    if (accumRangePct > 0 && accumRangePct <= effectiveMaxAccumPct) {
      // Look for manipulation in next 1..3 bars
      let manipIdx = -1;
      let manipDir: 'up' | 'down' | null = null;
      let manipSweepPrice = 0;

      for (let m = idx; m < Math.min(idx + 3, candles.length - 4); m++) {
        const bar = candles[m];
        if (bar.low < accumLow && bar.close >= accumLow * 0.999) {
          manipIdx = m;
          manipDir = 'down';
          manipSweepPrice = bar.low;
          break;
        }
        if (bar.high > accumHigh && bar.close <= accumHigh * 1.001) {
          manipIdx = m;
          manipDir = 'up';
          manipSweepPrice = bar.high;
          break;
        }
      }

      if (manipIdx !== -1 && manipDir !== null) {
        let distCompleted = false;
        let maxExpansion = 0;
        const endSearch = Math.min(manipIdx + 6, candles.length - 1);

        for (let d = manipIdx + 1; d <= endSearch; d++) {
          const dBar = candles[d];
          if (manipDir === 'down') {
            // Expected bullish distribution above accumHigh
            if (dBar.close > accumHigh) {
              distCompleted = true;
            }
            const exp = ((dBar.high - accumLow) / accumLow) * 100;
            if (exp > maxExpansion) maxExpansion = exp;
          } else {
            // Expected bearish distribution below accumLow
            if (dBar.close < accumLow) {
              distCompleted = true;
            }
            const exp = ((accumHigh - dBar.low) / accumHigh) * 100;
            if (exp > maxExpansion) maxExpansion = exp;
          }
        }

        amdSequences.push({
          startTime: accumSlice[0].time,
          endTime: candles[endSearch].time,
          accumHigh: Number(accumHigh.toFixed(2)),
          accumLow: Number(accumLow.toFixed(2)),
          accumRangePct: Number(accumRangePct.toFixed(2)),
          manipulationDirection: manipDir,
          manipulationSweepPrice: Number(manipSweepPrice.toFixed(2)),
          distributionCompleted: distCompleted,
          distributionDirection: manipDir === 'down' ? 'bullish' : 'bearish',
          expansionPct: Number(maxExpansion.toFixed(2)),
        });

        idx = endSearch + 1;
        continue;
      }
    }
    idx++;
  }

  return { keyLevels, swings, sweeps, mssEvents, fvgs, amdSequences };
}
