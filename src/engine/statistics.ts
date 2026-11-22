import type { ConfidenceInterval } from '../shared/types.ts';

export function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  let sum = 0;
  for (let i = 0; i < values.length; i++) sum += values[i];
  return sum / values.length;
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function sampleStdDev(values: number[]): number | null {
  if (values.length < 2) return null;
  const m = mean(values)!;
  let sqSum = 0;
  for (let i = 0; i < values.length; i++) {
    const d = values[i] - m;
    sqSum += d * d;
  }
  return Math.sqrt(sqSum / (values.length - 1));
}

export function wilsonConfidenceInterval(
  successes: number,
  total: number,
  z = 1.95996398454
): ConfidenceInterval | null {
  if (total < 5) return null;
  const p = successes / total;
  const z2 = z * z;
  const denom = 1 + z2 / total;
  const center = (p + z2 / (2 * total)) / denom;
  const margin = (z * Math.sqrt((p * (1 - p)) / total + z2 / (4 * total * total))) / denom;
  return {
    low: Number((Math.max(0, center - margin) * 100).toFixed(2)),
    high: Number((Math.min(1, center + margin) * 100).toFixed(2)),
  };
}

export function meanConfidenceInterval(values: number[], z = 1.95996398454): ConfidenceInterval | null {
  if (values.length < 5) return null;
  const m = mean(values)!;
  const sd = sampleStdDev(values)!;
  const se = sd / Math.sqrt(values.length);
  return {
    low: Number((m - z * se).toFixed(4)),
    high: Number((m + z * se).toFixed(4)),
  };
}

// Standard normal CDF (Abramowitz & Stegun 7.1.26)
function normalCdf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const absX = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * absX);
  const y =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t +
      0.254829592) *
      t) *
      Math.exp(-absX * absX);
  return 0.5 * (1 + sign * y);
}

// Log Gamma via Lanczos approximation
function logGamma(z: number): number {
  const g = 7;
  const p = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  z -= 1;
  let x = p[0];
  for (let i = 1; i < g + 2; i++) {
    x += p[i] / (z + i);
  }
  const t = z + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}

function betacf(a: number, b: number, x: number): number {
  const maxIter = 200;
  const eps = 3e-7;
  const fpMin = 1e-30;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < fpMin) d = fpMin;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= maxIter; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpMin) d = fpMin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpMin) c = fpMin;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpMin) d = fpMin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpMin) c = fpMin;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < eps) break;
  }
  return h;
}

function incompleteBeta(a: number, b: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x)
  );
  if (x < (a + 1) / (a + b + 2)) {
    return (bt * betacf(a, b, x)) / a;
  }
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

export function welchTTestPValue(sampleA: number[], sampleB: number[]): number | null {
  if (sampleA.length < 5 || sampleB.length < 5) return null;
  const m1 = mean(sampleA)!;
  const m2 = mean(sampleB)!;
  const s1 = sampleStdDev(sampleA)!;
  const s2 = sampleStdDev(sampleB)!;
  const v1 = (s1 * s1) / sampleA.length;
  const v2 = (s2 * s2) / sampleB.length;
  const denom = Math.sqrt(v1 + v2);
  if (denom === 0) return 1;
  const t = Math.abs(m1 - m2) / denom;
  const dfNum = (v1 + v2) * (v1 + v2);
  const dfDen = (v1 * v1) / (sampleA.length - 1) + (v2 * v2) / (sampleB.length - 1);
  const df = dfDen === 0 ? sampleA.length + sampleB.length - 2 : dfNum / dfDen;
  const x = df / (df + t * t);
  const p = incompleteBeta(df / 2, 0.5, x);
  return Number(Math.min(1, Math.max(0, p)).toFixed(4));
}

export function twoProportionZTestPValue(
  k1: number,
  n1: number,
  k2: number,
  n2: number
): number | null {
  if (n1 < 5 || n2 < 5) return null;
  const p1 = k1 / n1;
  const p2 = k2 / n2;
  const pooled = (k1 + k2) / (n1 + n2);
  const se = Math.sqrt(pooled * (1 - pooled) * (1 / n1 + 1 / n2));
  if (se === 0) return 1;
  const z = Math.abs(p1 - p2) / se;
  const p = 2 * (1 - normalCdf(z));
  return Number(Math.min(1, Math.max(0, p)).toFixed(4));
}

export function benjaminiHochbergAdjust(pValues: (number | null)[]): (number | null)[] {
  const indexed: { idx: number; p: number }[] = [];
  for (let i = 0; i < pValues.length; i++) {
    const val = pValues[i];
    if (val !== null && Number.isFinite(val)) {
      indexed.push({ idx: i, p: val });
    }
  }
  const m = indexed.length;
  const adjusted: (number | null)[] = new Array(pValues.length).fill(null);
  if (m === 0) return adjusted;

  indexed.sort((a, b) => a.p - b.p);
  const rawAdj = new Array<number>(m);
  for (let rank = 0; rank < m; rank++) {
    rawAdj[rank] = (indexed[rank].p * m) / (rank + 1);
  }
  // Enforce monotonicity from largest to smallest
  for (let rank = m - 2; rank >= 0; rank--) {
    rawAdj[rank] = Math.min(rawAdj[rank], rawAdj[rank + 1]);
  }
  for (let rank = 0; rank < m; rank++) {
    adjusted[indexed[rank].idx] = Number(Math.min(1, rawAdj[rank]).toFixed(4));
  }
  return adjusted;
}

/**
 * Deterministic circular-shift permutation test over the chronological candle series.
 * Preserves autocorrelation and volatility clustering while breaking lunar-phase alignment.
 */
export function circularPermutationReturnPValue(
  seriesReturns: number[],
  targetIndices: number[],
  iterations = 400
): number | null {
  const nSeries = seriesReturns.length;
  const k = targetIndices.length;
  if (nSeries < 20 || k < 5) return null;

  let obsSum = 0;
  for (let i = 0; i < k; i++) {
    const idx = targetIndices[i];
    if (idx < 0 || idx >= nSeries) return null;
    obsSum += seriesReturns[idx];
  }
  const obsAbsMean = Math.abs(obsSum / k);

  // Deterministic Mulberry32 PRNG
  let state = 0x4c554e41;
  const nextRand = () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  let extremeCount = 0;
  for (let it = 0; it < iterations; it++) {
    const shift = 1 + Math.floor(nextRand() * (nSeries - 1));
    let permSum = 0;
    for (let i = 0; i < k; i++) {
      permSum += seriesReturns[(targetIndices[i] + shift) % nSeries];
    }
    if (Math.abs(permSum / k) >= obsAbsMean) {
      extremeCount++;
    }
  }

  return Number(((extremeCount + 1) / (iterations + 1)).toFixed(4));
}
