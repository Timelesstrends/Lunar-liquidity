export type LunarPhaseName = 'New Moon' | 'First Quarter' | 'Full Moon' | 'Last Quarter';

export type Timeframe = 'D1' | 'H4' | 'H1' | 'M15';

export type WindowHours = 24 | 48 | 72;

export type LeadTimeHours = 1 | 6 | 12 | 24 | 48 | 72;

export type TimezoneOption =
  | 'Africa/Johannesburg'
  | 'UTC'
  | 'America/New_York'
  | 'Europe/London';

export type ResearchCategory =
  | 'liquidity_reversals'
  | 'amd_continuation'
  | 'volatility_expansion'
  | 'forward_excursions';

export interface Candle {
  time: number; // Unix timestamp in seconds (UTC)
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface LunarEvent {
  id: string;
  phase: LunarPhaseName;
  timestamp: number; // Unix seconds UTC
  isoUtc: string;
  illumination: number; // 0..100
  phaseAngleDeg: number; // 0, 90, 180, 270
}

export interface LunarSnapshot {
  nowUnix: number;
  currentPhaseLabel: string;
  nearestQuarter: LunarPhaseName;
  illuminationPct: number;
  phaseAngleDeg: number;
  moonAgeDays: number;
  isWaxing: boolean;
  nextEvent: LunarEvent;
  countdownSeconds: number;
  upcomingFour: LunarEvent[];
}

export interface IctParams {
  swingLookback: number;
  atrPeriod: number;
  displacementAtrMult: number;
  fvgMinAtrRatio: number;
  amdMaxAccumRangePct: number;
  inSampleRatio: number;
}

export const DEFAULT_ICT_PARAMS: IctParams = {
  swingLookback: 5,
  atrPeriod: 14,
  displacementAtrMult: 1.5,
  fvgMinAtrRatio: 0.25,
  amdMaxAccumRangePct: 2.8,
  inSampleRatio: 0.7,
};

export interface SwingPoint {
  index: number;
  time: number;
  price: number;
  type: 'high' | 'low';
  confirmedAtIndex: number;
}

export interface LiquiditySweep {
  time: number;
  price: number;
  sweptLevel: number;
  levelSource: 'PDH' | 'PDL' | 'PWH' | 'PWL' | 'Swing High' | 'Swing Low';
  direction: 'bullish_sweep' | 'bearish_sweep'; // bullish_sweep = swept sell-side low & rejected up
  confirmedClose: number;
}

export interface MssEvent {
  time: number;
  price: number;
  brokenLevel: number;
  direction: 'bullish' | 'bearish';
  displacementAtrRatio: number;
  hasDisplacement: boolean;
}

export interface FairValueGap {
  startTime: number;
  endTime: number;
  low: number;
  high: number;
  direction: 'bullish' | 'bearish';
  atrRatio: number;
}

export interface AmdSequence {
  startTime: number;
  endTime: number;
  accumHigh: number;
  accumLow: number;
  accumRangePct: number;
  manipulationDirection: 'up' | 'down';
  manipulationSweepPrice: number;
  distributionCompleted: boolean;
  distributionDirection: 'bullish' | 'bearish';
  expansionPct: number;
}

export interface KeyLevels {
  pdh: number | null;
  pdl: number | null;
  pwh: number | null;
  pwl: number | null;
}

export interface MarketStructureAnalysis {
  keyLevels: KeyLevels;
  swings: SwingPoint[];
  sweeps: LiquiditySweep[];
  mssEvents: MssEvent[];
  fvgs: FairValueGap[];
  amdSequences: AmdSequence[];
}

export interface BacktestConfig {
  title?: string;
  phases: LunarPhaseName[];
  windowHours: WindowHours;
  timeframe: Timeframe;
  categories: ResearchCategory[];
  ictParams: IctParams;
  sampleScope: 'Full' | 'In-Sample' | 'Out-of-Sample';
}

export interface EventBacktestObservation {
  eventId: string;
  phase: LunarPhaseName;
  eventTimestamp: number;
  entryPrice: number;
  exitPrice: number;
  returnPct: number;
  rangeVolatilityPct: number;
  muePct: number; // Max upside excursion from t0 (%)
  mdePct: number; // Max downside excursion from t0 (%)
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
  sampleSplit: 'In-Sample' | 'Out-of-Sample';
}

export interface ConfidenceInterval {
  low: number;
  high: number;
}

export interface PhaseMetricsSummary {
  phase: LunarPhaseName | 'All Selected';
  observationCount: number;
  insufficientData: boolean;
  bullishCount: number;
  bearishCount: number;
  flatCount: number;
  bullishPct: number | null;
  bearishPct: number | null;
  flatPct: number | null;
  bullishCi95: ConfidenceInterval | null;
  avgReturnPct: number | null;
  medianReturnPct: number | null;
  returnCi95: ConfidenceInterval | null;
  avgVolatilityPct: number | null;
  avgMuePct: number | null;
  avgMdePct: number | null;
  avgMfePct: number | null;
  avgMaePct: number | null;
  // Separate analytical buckets
  preSweepCount: number;
  preSweepFreqPct: number | null;
  sweepCount: number;
  sweepFreqPct: number | null;
  sweepCi95: ConfidenceInterval | null;
  reversalAfterSweepCount: number;
  reversalAfterSweepPct: number | null;
  displacementCount: number;
  continuationAfterDispCount: number;
  continuationAfterDispPct: number | null;
  amdCount: number;
  amdCompletedCount: number;
  amdCompletionPct: number | null;
  // Hypothesis tests vs baseline control
  returnPValue: number | null;
  returnPValueAdjusted: number | null;
  permutationPValue: number | null;
  sweepPValue: number | null;
  sweepPValueAdjusted: number | null;
  directionPValue: number | null;
  directionPValueAdjusted: number | null;
  bearishPValue: number | null;
  bearishPValueAdjusted: number | null;
  reversalAfterSweepPValueAdjusted: number | null;
  amdCompletionPValueAdjusted: number | null;
}

export interface YearlyStabilityRow {
  year: number;
  observationCount: number;
  bullishPct: number | null;
  bearishPct: number | null;
  flatPct: number | null;
  avgReturnPct: number | null;
  sweepFreqPct: number | null;
  amdCompletionPct: number | null;
}

export interface BaselineSummary {
  observationCount: number;
  bullishPct: number | null;
  bearishPct: number | null;
  flatPct: number | null;
  avgReturnPct: number | null;
  avgVolatilityPct: number | null;
  avgMuePct: number | null;
  avgMdePct: number | null;
  sweepFreqPct: number | null;
  reversalAfterSweepPct: number | null;
  continuationAfterDispPct: number | null;
  amdCompletionPct: number | null;
}

export interface BacktestResult {
  runId: string;
  config: BacktestConfig;
  dataSourceName: string;
  provider: string;
  algorithmVersion: string;
  statisticalMethod: string;
  periodStart: string;
  periodEnd: string;
  totalCandlesAnalyzed: number;
  overallSummary: PhaseMetricsSummary;
  byPhase: PhaseMetricsSummary[];
  baseline: BaselineSummary;
  yearlyStability: YearlyStabilityRow[];
  observations: EventBacktestObservation[];
  warnings: string[];
  executedAt: string;
}

export interface DataSourceMetadata {
  timeframe: Timeframe;
  sourceName: string;
  provider: string;
  quoteConvention: string;
  candleCount: number;
  startDate: string;
  endDate: string;
  missingCount: number;
  duplicateCount: number;
  invalidOhlcCount: number;
  rollGapCount?: number;
  timezoneNormalized: string;
  status: 'Validated' | 'Partial Coverage' | 'Failed';
  lastUpdated: string;
  warnings: string[];
}

export interface UserSettings {
  timezone: TimezoneOption;
  defaultWindowHours: WindowHours;
  ictParams: IctParams;
}

export interface LunarAlertConfig {
  enabled: boolean;
  phases: LunarPhaseName[];
  leadTimeHours: LeadTimeHours;
  browserNotifications: boolean;
  soundEnabled: boolean;
  dismissedEventIds: string[];
}

export const DEFAULT_LUNAR_ALERT_CONFIG: LunarAlertConfig = {
  enabled: true,
  phases: ['Full Moon', 'New Moon'],
  leadTimeHours: 24,
  browserNotifications: false,
  soundEnabled: false,
  dismissedEventIds: [],
};

export interface TriggeredLunarAlert {
  event: LunarEvent;
  secondsRemaining: number;
  leadTimeHours: LeadTimeHours;
  severity: 'imminent' | 'approaching';
  dismissed: boolean;
  isTest?: boolean;
}

export interface SavedResearchRun {
  id: string;
  userId: string;
  title: string;
  instrument: 'XAUUSD';
  timeframe: Timeframe;
  windowHours: WindowHours;
  phases: LunarPhaseName[];
  sampleScope: 'Full' | 'In-Sample' | 'Out-of-Sample';
  dataSourceName: string;
  algorithmVersion: string;
  periodStart: string;
  periodEnd: string;
  observationCount: number;
  bullishPct: number;
  bearishPct: number;
  avgReturnPct: number;
  sweepFreqPct: number;
  reversalAfterSweepPct: number;
  continuationAfterDispPct: number;
  amdCompletionPct: number;
  pValue: number;
  permutationPValue: number;
  createdAt: string;
}

export interface EventObservationNote {
  id: string;
  userId: string;
  eventKey: string;
  phaseType: LunarPhaseName;
  eventTimestamp: string;
  timeframe: Timeframe;
  classification:
    | 'Liquidity Sweep Reversal'
    | 'AMD Continuation'
    | 'Range Expansion'
    | 'No Clear Structure';
  note: string;
  createdAt: string;
  updatedAt: string;
}
