import React, { useState } from 'react';
import type { User } from 'firebase/auth';
import { CandlestickChart, Play, RotateCcw, Save, Trash2 } from 'lucide-react';
import { formatTimestampInTimezone } from '../engine/astronomy.ts';
import { deleteResearchRun, saveResearchRun } from '../services/firestoreService.ts';
import type {
  BacktestConfig,
  BacktestResult,
  IctParams,
  LunarPhaseName,
  ResearchCategory,
  SavedResearchRun,
  Timeframe,
  TimezoneOption,
  WindowHours,
} from '../shared/types.ts';

interface BacktestingPageProps {
  ictParams: IctParams;
  timezone: TimezoneOption;
  lastResult: BacktestResult | null;
  running: boolean;
  runError: string | null;
  onExecuteBacktest: (config: BacktestConfig) => Promise<BacktestResult | null>;
  savedRuns: SavedResearchRun[];
  onRefreshSavedRuns: () => Promise<void>;
  onInspectEventOnChart: (timestamp: number, phase: LunarPhaseName) => void;
  user: User | null;
}

const ALL_PHASES: LunarPhaseName[] = ['New Moon', 'First Quarter', 'Full Moon', 'Last Quarter'];

export const BacktestingPage: React.FC<BacktestingPageProps> = ({
  ictParams,
  timezone,
  lastResult,
  running,
  runError,
  onExecuteBacktest,
  savedRuns,
  onRefreshSavedRuns,
  onInspectEventOnChart,
  user,
}) => {
  const [title, setTitle] = useState<string>('10Y XAUUSD Full Lunar Cycle');
  const [phases, setPhases] = useState<LunarPhaseName[]>([...ALL_PHASES]);
  const [windowHours, setWindowHours] = useState<WindowHours>(48);
  const [timeframe, setTimeframe] = useState<Timeframe>('D1');
  const [sampleScope, setSampleScope] = useState<BacktestConfig['sampleScope']>('Full');
  const [categories, setCategories] = useState<ResearchCategory[]>([
    'liquidity_reversals',
    'amd_continuation',
    'volatility_expansion',
    'forward_excursions',
  ]);
  const [savingRun, setSavingRun] = useState<boolean>(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  const togglePhase = (p: LunarPhaseName) => {
    setPhases((prev) =>
      prev.includes(p) ? (prev.length > 1 ? prev.filter((x) => x !== p) : prev) : [...prev, p]
    );
  };

  const toggleCategory = (c: ResearchCategory) => {
    setCategories((prev) =>
      prev.includes(c) ? (prev.length > 1 ? prev.filter((x) => x !== c) : prev) : [...prev, c]
    );
  };

  const handleRun = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveMessage(null);
    await onExecuteBacktest({
      title,
      phases,
      windowHours,
      timeframe,
      categories,
      ictParams,
      sampleScope,
    });
  };

  const handleSaveResult = async () => {
    if (!user || !lastResult) return;
    setSavingRun(true);
    setSaveMessage(null);
    try {
      await saveResearchRun(user.uid, title, lastResult);
      await onRefreshSavedRuns();
      setSaveMessage('Research run saved to your workspace.');
    } catch (err) {
      setSaveMessage(err instanceof Error ? err.message : 'Failed to save run.');
    } finally {
      setSavingRun(false);
    }
  };

  const handleLoadSavedRun = async (run: SavedResearchRun) => {
    setTitle(run.title);
    setPhases(run.phases.length > 0 ? [...run.phases] : [...ALL_PHASES]);
    setWindowHours(run.windowHours);
    setTimeframe(run.timeframe);
    setSampleScope(run.sampleScope ?? 'Full');
    setSaveMessage(null);
    await onExecuteBacktest({
      title: run.title,
      phases: run.phases.length > 0 ? [...run.phases] : [...ALL_PHASES],
      windowHours: run.windowHours,
      timeframe: run.timeframe,
      categories,
      ictParams,
      sampleScope: run.sampleScope ?? 'Full',
    });
  };

  const activeCats = lastResult?.config.categories ?? categories;
  const showLiq = activeCats.includes('liquidity_reversals');
  const showAmd = activeCats.includes('amd_continuation');
  const showVol = activeCats.includes('volatility_expansion');
  const showExc = activeCats.includes('forward_excursions');

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Experiment Configuration Panel */}
        <form
          onSubmit={handleRun}
          className="xl:col-span-4 bg-[#192535] border border-[#253447] rounded-lg p-6 space-y-5"
        >
          <div>
            <h1 className="text-base font-display font-semibold text-[#D9DDE4]">
              Configure Experiment
            </h1>
            <p className="text-xs text-[#8D99AE] mt-0.5">
              Instrument fixed to XAUUSD · Separate conditional analytics
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs text-[#8D99AE]">Experiment Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={140}
              className="w-full bg-[#10151D] border border-[#253447] rounded-md px-3 py-2 text-xs text-[#D9DDE4] focus:outline-none focus:border-[#C6A66A]"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs text-[#8D99AE]">Lunar Phases</label>
            <div className="grid grid-cols-2 gap-2">
              {ALL_PHASES.map((p) => {
                const active = phases.includes(p);
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => togglePhase(p)}
                    className={`px-3 py-2 text-xs font-medium rounded-md border text-left transition-colors ${
                      active
                        ? 'bg-[#141D29] border-[#C6A66A] text-[#D9DDE4]'
                        : 'bg-[#10151D] border-[#253447] text-[#6D7B91]'
                    }`}
                  >
                    {p}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs text-[#8D99AE]">Observation Window</label>
              <div className="flex bg-[#10151D] border border-[#253447] rounded-md p-0.5">
                {([24, 48, 72] as WindowHours[]).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setWindowHours(w)}
                    className={`flex-1 py-1.5 text-xs font-mono rounded ${
                      windowHours === w
                        ? 'bg-[#C6A66A] text-[#10151D] font-semibold'
                        : 'text-[#8D99AE]'
                    }`}
                  >
                    ±{w}h
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs text-[#8D99AE]">Timeframe</label>
              <div className="flex bg-[#10151D] border border-[#253447] rounded-md p-0.5">
                {(['D1', 'H4', 'H1', 'M15'] as Timeframe[]).map((tf) => (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => setTimeframe(tf)}
                    className={`flex-1 py-1.5 text-xs font-mono rounded ${
                      timeframe === tf
                        ? 'bg-[#C6A66A] text-[#10151D] font-semibold'
                        : 'text-[#8D99AE]'
                    }`}
                  >
                    {tf}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs text-[#8D99AE]">Chronological Validation Split</label>
            <div className="flex bg-[#10151D] border border-[#253447] rounded-md p-0.5">
              {(['Full', 'In-Sample', 'Out-of-Sample'] as const).map((sc) => (
                <button
                  key={sc}
                  type="button"
                  onClick={() => setSampleScope(sc)}
                  className={`flex-1 py-1.5 text-xs rounded ${
                    sampleScope === sc
                      ? 'bg-[#192535] text-[#C6A66A] font-medium'
                      : 'text-[#8D99AE]'
                  }`}
                >
                  {sc}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs text-[#8D99AE]">Research Categories</label>
            <div className="space-y-1.5">
              {(
                [
                  ['liquidity_reversals', 'Liquidity sweeps and reversals'],
                  ['amd_continuation', 'AMD and directional continuation'],
                  ['volatility_expansion', 'Volatility and price expansion'],
                  ['forward_excursions', 'Forward returns, MFE & MAE'],
                ] as Array<[ResearchCategory, string]>
              ).map(([id, label]) => {
                const active = categories.includes(id);
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => toggleCategory(id)}
                    className={`w-full px-3 py-2 text-xs rounded-md border text-left transition-colors ${
                      active
                        ? 'bg-[#141D29] border-[#C6A66A]/60 text-[#D9DDE4]'
                        : 'bg-[#10151D] border-[#253447] text-[#6D7B91]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-2 border-t border-[#253447] text-[11px] font-mono text-[#8D99AE] space-y-1">
            <div>
              Rules: Pivot={ictParams.swingLookback} · ATR={ictParams.atrPeriod} · Disp≥
              {ictParams.displacementAtrMult}x
            </div>
            <div>
              FVG≥{ictParams.fvgMinAtrRatio}x · AMD Accum≤{ictParams.amdMaxAccumRangePct}%
            </div>
          </div>

          {runError && <div className="text-xs text-[#D66D72]">{runError}</div>}

          <button
            type="submit"
            disabled={running}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-md bg-[#C6A66A] text-[#10151D] hover:bg-[#d3b67e] disabled:opacity-50 transition-colors"
          >
            <Play className="w-3.5 h-3.5" />
            {running ? 'Executing Backtest...' : 'Run Quantitative Backtest'}
          </button>
        </form>

        {/* Right Output & Individual Observations */}
        <div className="xl:col-span-8 space-y-6">
          {lastResult ? (
            <>
              <div className="bg-[#192535] border border-[#253447] rounded-lg p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-display font-semibold text-[#D9DDE4]">
                      {lastResult.config.title || 'Latest Backtest Output'}
                    </h2>
                    <div className="text-xs font-mono text-[#8D99AE] mt-0.5">
                      {lastResult.dataSourceName} · {lastResult.periodStart} to{' '}
                      {lastResult.periodEnd} · {lastResult.algorithmVersion}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSaveResult}
                      disabled={!user || savingRun}
                      title={!user ? 'Sign in to save research runs' : 'Save run to Firestore'}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#253447] text-[#D9DDE4] hover:border-[#C6A66A] disabled:opacity-40 transition-colors"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {savingRun ? 'Saving...' : user ? 'Save Run' : 'Sign In to Save'}
                    </button>
                  </div>
                </div>

                {saveMessage && <div className="text-xs text-[#C6A66A]">{saveMessage}</div>}

                {/* Filtered Analytical Summary Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 pt-3 border-t border-[#253447] font-mono tabular-nums">
                  <div>
                    <div className="font-sans text-[11px] text-[#8D99AE]">Bullish / Bearish</div>
                    <div className="text-base font-semibold mt-1 flex items-center gap-1.5">
                      {lastResult.overallSummary.bullishPct !== null &&
                      lastResult.overallSummary.bearishPct !== null ? (
                        <>
                          <span className="text-[#36B58A]">
                            {lastResult.overallSummary.bullishPct.toFixed(1)}%
                          </span>
                          <span className="text-[#4A596E]">/</span>
                          <span className="text-[#D66D72]">
                            {lastResult.overallSummary.bearishPct.toFixed(1)}%
                          </span>
                        </>
                      ) : (
                        <span className="text-[#8D99AE]">Insufficient data</span>
                      )}
                    </div>
                  </div>
                  {showLiq && (
                    <>
                      <div>
                        <div className="font-sans text-[11px] text-[#8D99AE]">Sweep Frequency</div>
                        <div className="text-lg font-semibold text-[#D9DDE4] mt-1">
                          {lastResult.overallSummary.sweepFreqPct !== null
                            ? `${lastResult.overallSummary.sweepFreqPct.toFixed(1)}%`
                            : 'Insufficient data'}
                        </div>
                      </div>
                      <div>
                        <div className="font-sans text-[11px] text-[#8D99AE]">Reversal | Sweep</div>
                        <div className="text-lg font-semibold text-[#C6A66A] mt-1">
                          {lastResult.overallSummary.reversalAfterSweepPct !== null
                            ? `${lastResult.overallSummary.reversalAfterSweepPct.toFixed(1)}%`
                            : 'Insufficient data'}
                        </div>
                      </div>
                    </>
                  )}
                  {showAmd && (
                    <>
                      <div>
                        <div className="font-sans text-[11px] text-[#8D99AE]">Cont. | Displacement</div>
                        <div className="text-lg font-semibold text-[#D9DDE4] mt-1">
                          {lastResult.overallSummary.continuationAfterDispPct !== null
                            ? `${lastResult.overallSummary.continuationAfterDispPct.toFixed(1)}%`
                            : 'Insufficient data'}
                        </div>
                      </div>
                      <div>
                        <div className="font-sans text-[11px] text-[#8D99AE]">AMD Completion</div>
                        <div className="text-lg font-semibold text-[#D9DDE4] mt-1">
                          {lastResult.overallSummary.amdCompletionPct !== null
                            ? `${lastResult.overallSummary.amdCompletionPct.toFixed(1)}%`
                            : 'Insufficient data'}
                        </div>
                      </div>
                    </>
                  )}
                  {showVol && (
                    <div>
                      <div className="font-sans text-[11px] text-[#8D99AE]">Avg Range Vol</div>
                      <div className="text-lg font-semibold text-[#D9DDE4] mt-1">
                        {lastResult.overallSummary.avgVolatilityPct !== null
                          ? `${lastResult.overallSummary.avgVolatilityPct.toFixed(2)}%`
                          : 'Insufficient data'}
                      </div>
                    </div>
                  )}
                  {showExc && (
                    <div>
                      <div className="font-sans text-[11px] text-[#8D99AE]">Avg +MUE / -MDE</div>
                      <div className="text-sm font-semibold text-[#D9DDE4] mt-1.5">
                        {lastResult.overallSummary.avgMuePct !== null &&
                        lastResult.overallSummary.avgMdePct !== null
                          ? `+${lastResult.overallSummary.avgMuePct.toFixed(2)}% / -${lastResult.overallSummary.avgMdePct.toFixed(2)}%`
                          : 'Insufficient data'}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Event-Level Drilldown Table (Click to Open Chart) */}
              <div className="bg-[#192535] border border-[#253447] rounded-lg overflow-hidden">
                <div className="px-6 py-3.5 border-b border-[#253447] flex items-center justify-between">
                  <h3 className="text-sm font-display font-semibold text-[#D9DDE4]">
                    Individual Historical Observations ({lastResult.observations.length})
                  </h3>
                  <span className="text-xs text-[#8D99AE]">
                    Click any row to inspect candles in Market Explorer
                  </span>
                </div>
                <div className="overflow-x-auto max-h-[380px]">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-[#141D29] border-b border-[#253447] text-[#8D99AE]">
                      <tr>
                        <th className="py-2.5 px-4 font-medium">Timestamp</th>
                        <th className="py-2.5 px-4 font-medium">Phase</th>
                        <th className="py-2.5 px-4 font-medium text-right">Return</th>
                        {showVol && <th className="py-2.5 px-4 font-medium text-right">Range Vol</th>}
                        {showExc && <th className="py-2.5 px-4 font-medium text-right">+MUE / -MDE</th>}
                        {showLiq && <th className="py-2.5 px-4 font-medium">Sweep</th>}
                        {showAmd && <th className="py-2.5 px-4 font-medium">AMD</th>}
                        <th className="py-2.5 px-4 font-medium">Split</th>
                        <th className="py-2.5 px-4 font-medium text-right">Chart</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#253447] font-mono tabular-nums">
                      {lastResult.observations
                        .slice()
                        .reverse()
                        .slice(0, 120)
                        .map((obs) => (
                          <tr
                            key={obs.eventId}
                            onClick={() =>
                              onInspectEventOnChart(obs.eventTimestamp, obs.phase)
                            }
                            className="hover:bg-[#141D29] cursor-pointer transition-colors"
                          >
                            <td className="py-2.5 px-4 text-[#8D99AE]">
                              {formatTimestampInTimezone(obs.eventTimestamp, timezone)}
                            </td>
                            <td className="py-2.5 px-4 font-sans text-[#D9DDE4]">
                              {obs.phase}
                            </td>
                            <td
                              className={`py-2.5 px-4 text-right ${
                                obs.returnPct >= 0 ? 'text-[#36B58A]' : 'text-[#D66D72]'
                              }`}
                            >
                              {obs.returnPct >= 0 ? '+' : ''}
                              {obs.returnPct.toFixed(2)}%
                            </td>
                            {showVol && (
                              <td className="py-2.5 px-4 text-right text-[#D9DDE4]">
                                {obs.rangeVolatilityPct.toFixed(2)}%
                              </td>
                            )}
                            {showExc && (
                              <td className="py-2.5 px-4 text-right text-[#D9DDE4]">
                                +{obs.muePct.toFixed(2)} / -{obs.mdePct.toFixed(2)}%
                              </td>
                            )}
                            {showLiq && (
                              <td className="py-2.5 px-4 font-sans text-[#D9DDE4]">
                                {obs.sweepType}
                                {obs.preSweepDetected ? ' · Pre' : ''}
                              </td>
                            )}
                            {showAmd && (
                              <td className="py-2.5 px-4 font-sans text-[#C6A66A]">
                                {obs.amdCompleted
                                  ? 'Completed'
                                  : obs.amdDetected
                                    ? 'Manipulated'
                                    : 'None'}
                              </td>
                            )}
                            <td className="py-2.5 px-4 font-sans text-[#8D99AE]">
                              {obs.sampleSplit}
                            </td>
                            <td className="py-2.5 px-4 text-right">
                              <span className="inline-flex items-center gap-1 font-sans text-[#C6A66A]">
                                <CandlestickChart className="w-3.5 h-3.5" /> Open
                              </span>
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : (
            <div className="bg-[#192535] border border-[#253447] rounded-lg p-10 text-center text-xs text-[#8D99AE]">
              Configure parameters on the left and execute a quantitative run.
            </div>
          )}

          {/* Saved Research Run History */}
          {savedRuns.length > 0 && (
            <div className="bg-[#192535] border border-[#253447] rounded-lg overflow-hidden">
              <div className="px-6 py-3.5 border-b border-[#253447]">
                <h3 className="text-sm font-display font-semibold text-[#D9DDE4]">
                  Saved Research Run History ({savedRuns.length})
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-[#141D29] border-b border-[#253447] text-[#8D99AE]">
                    <tr>
                      <th className="py-2.5 px-4 font-medium">Title</th>
                      <th className="py-2.5 px-4 font-medium">TF / Window</th>
                      <th className="py-2.5 px-4 font-medium">Scope</th>
                      <th className="py-2.5 px-4 font-medium text-right">n</th>
                      <th className="py-2.5 px-4 font-medium text-right">Bull / Bear %</th>
                      <th className="py-2.5 px-4 font-medium text-right">Rev | Sweep</th>
                      <th className="py-2.5 px-4 font-medium text-right">Perm. p</th>
                      <th className="py-2.5 px-4 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#253447] font-mono tabular-nums">
                    {savedRuns.map((run) => (
                      <tr key={run.id} className="hover:bg-[#141D29]/60">
                        <td className="py-2.5 px-4 font-sans text-[#D9DDE4]">{run.title}</td>
                        <td className="py-2.5 px-4 text-[#8D99AE]">
                          {run.timeframe} · ±{run.windowHours}h
                        </td>
                        <td className="py-2.5 px-4 font-sans text-[#8D99AE]">
                          {run.sampleScope}
                        </td>
                        <td className="py-2.5 px-4 text-right text-[#D9DDE4]">
                          {run.observationCount}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <span className="text-[#36B58A]">{run.bullishPct.toFixed(1)}%</span>
                          <span className="text-[#4A596E] mx-1">/</span>
                          <span className="text-[#D66D72]">{run.bearishPct.toFixed(1)}%</span>
                        </td>
                        <td className="py-2.5 px-4 text-right text-[#C6A66A]">
                          {run.reversalAfterSweepPct.toFixed(1)}%
                        </td>
                        <td className="py-2.5 px-4 text-right text-[#8D99AE]">
                          {run.permutationPValue.toFixed(4)}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleLoadSavedRun(run)}
                              disabled={running}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#253447] font-sans text-[#C6A66A] hover:border-[#C6A66A] disabled:opacity-40"
                              title="Load and re-run this configuration"
                            >
                              <RotateCcw className="w-3 h-3" />
                              Load
                            </button>
                            {user && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await deleteResearchRun(user.uid, run.id);
                                  await onRefreshSavedRuns();
                                }}
                                className="p-1 text-[#8D99AE] hover:text-[#D66D72]"
                                aria-label="Delete saved run"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
