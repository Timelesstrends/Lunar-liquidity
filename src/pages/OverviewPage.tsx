import React, { useEffect, useState } from 'react';
import { ArrowRight, RefreshCw } from 'lucide-react';
import { LunarOrrery3D } from '../components/LunarOrrery3D.tsx';
import { MoonPhaseSvg } from '../components/MoonPhaseSvg.tsx';
import { formatCountdown, formatTimestampInTimezone } from '../engine/astronomy.ts';
import type {
  BacktestResult,
  DataSourceMetadata,
  LunarEvent,
  LunarSnapshot,
  TimezoneOption,
} from '../shared/types.ts';
import type { PageId } from '../components/Sidebar.tsx';

interface OverviewPageProps {
  snapshot: LunarSnapshot | null;
  backtestResult: BacktestResult | null;
  backtestLoading: boolean;
  dataSources: DataSourceMetadata[];
  timezone: TimezoneOption;
  onNavigate: (page: PageId) => void;
  onInspectEventOnChart: (eventTimestamp: number, phaseName?: LunarEvent['phase']) => void;
  onRefreshData: () => void;
  refreshing: boolean;
}

function formatMetricPct(val: number | null, insufficient: boolean): string {
  if (insufficient || val === null) return 'Insufficient data';
  return `${val.toFixed(1)}%`;
}

export const OverviewPage: React.FC<OverviewPageProps> = ({
  snapshot,
  backtestResult,
  backtestLoading,
  dataSources,
  timezone,
  onNavigate,
  onInspectEventOnChart,
  onRefreshData,
  refreshing,
}) => {
  const [tickNow, setTickNow] = useState<number>(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    const id = window.setInterval(() => setTickNow(Math.floor(Date.now() / 1000)), 1000);
    return () => window.clearInterval(id);
  }, []);

  const d1Source = dataSources.find((s) => s.timeframe === 'D1');
  const countdownSec = snapshot ? Math.max(0, snapshot.nextEvent.timestamp - tickNow) : 0;
  const overall = backtestResult?.overallSummary;

  return (
    <div className="space-y-6">
      {/* Top Research Summary Banner: 3D Astronomy Orrery + Next Event Countdown */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* Current Astronomical Context with 3D Lunar Orrery */}
        <div className="xl:col-span-7 bg-[#192535] border border-[#253447] rounded-lg p-6 flex flex-col justify-between gap-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs font-medium text-[#C6A66A] tracking-wide">
                Current Astronomical Context
              </div>
              <h1 className="text-2xl font-display font-semibold text-[#D9DDE4]">
                {snapshot ? snapshot.currentPhaseLabel : 'Calculating Ephemeris...'}
              </h1>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono tabular-nums text-[#8D99AE]">
                <span>
                  Illumination:{' '}
                  <span className="text-[#D9DDE4]">
                    {snapshot ? `${snapshot.illuminationPct.toFixed(1)}%` : '--'}
                  </span>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Age:{' '}
                  <span className="text-[#D9DDE4]">
                    {snapshot ? `${snapshot.moonAgeDays}d` : '--'}
                  </span>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Elongation:{' '}
                  <span className="text-[#D9DDE4]">
                    {snapshot ? `${snapshot.phaseAngleDeg}°` : '--'}
                  </span>
                </span>
              </div>
            </div>

            {snapshot && (
              <div className="sm:text-right border-t sm:border-t-0 pt-3 sm:pt-0 border-[#253447] shrink-0">
                <div className="text-xs text-[#8D99AE]">
                  Next: <span className="text-[#C6A66A] font-medium">{snapshot.nextEvent.phase}</span>
                </div>
                <div className="text-2xl font-mono font-semibold tabular-nums text-[#D9DDE4] mt-0.5">
                  {formatCountdown(countdownSec)}
                </div>
                <div className="text-xs font-mono tabular-nums text-[#8D99AE] mt-0.5">
                  {formatTimestampInTimezone(snapshot.nextEvent.timestamp, timezone)}
                </div>
              </div>
            )}
          </div>

          <LunarOrrery3D
            phaseAngleDeg={snapshot?.phaseAngleDeg ?? 0}
            illuminationPct={snapshot?.illuminationPct ?? 0}
            phaseLabel={snapshot?.currentPhaseLabel}
            contextMode="live"
          />

          <div className="pt-4 border-t border-[#253447] flex flex-wrap items-center justify-between gap-3 text-xs text-[#8D99AE]">
            <div>
              Research Universe: <span className="text-[#D9DDE4] font-medium">XAUUSD (Gold)</span> ·{' '}
              <span>10-Year Rolling Horizon</span> ·{' '}
              <span>{d1Source ? `${d1Source.candleCount.toLocaleString()} D1 bars` : 'Loading feed'}</span>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('calendar')}
                className="text-[#C6A66A] hover:underline font-medium inline-flex items-center gap-1 whitespace-nowrap"
              >
                Open Lunar Calendar <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Next 4 Astronomical Events */}
        <div className="xl:col-span-5 bg-[#192535] border border-[#253447] rounded-lg p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-display font-semibold text-[#D9DDE4]">
                Next Four Lunar Phases
              </h2>
              <span className="text-xs text-[#8D99AE] font-mono">
                {timezone === 'Africa/Johannesburg' ? 'SAST (UTC+2)' : timezone}
              </span>
            </div>
            <div className="divide-y divide-[#253447]">
              {(snapshot?.upcomingFour ?? []).map((ev, idx) => (
                <div
                  key={ev.id}
                  className="py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <MoonPhaseSvg phaseAngleDeg={ev.phaseAngleDeg} size={24} className="shrink-0" />
                    <div className="min-w-0">
                      <div className="text-[#D9DDE4] font-medium truncate">
                        {ev.phase}
                        {idx === 0 && (
                          <span className="ml-2 text-[#C6A66A] font-normal">Upcoming</span>
                        )}
                      </div>
                      <div className="font-mono tabular-nums text-[#8D99AE]">
                        {formatTimestampInTimezone(ev.timestamp, timezone)}
                      </div>
                    </div>
                  </div>
                  <div className="font-mono tabular-nums text-[#8D99AE] shrink-0">
                    {ev.illumination.toFixed(0)}% illum
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="pt-3 mt-2 border-t border-[#253447] flex justify-end">
            <button
              type="button"
              onClick={() => onNavigate('backtesting')}
              className="text-xs text-[#C6A66A] hover:underline font-medium inline-flex items-center gap-1"
            >
              Configure Backtest Experiment <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </section>

      {/* Key Analytical Metrics (Separated — Never Combined Into One Win-Rate) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-[#192535] border border-[#253447] rounded-lg p-5">
          <div className="text-xs text-[#8D99AE]">Directional Distribution (All Phases)</div>
          <div className="mt-2 flex items-baseline gap-4">
            <div>
              <span className="text-xl font-mono font-semibold tabular-nums text-[#36B58A]">
                {backtestLoading
                  ? '...'
                  : overall
                    ? formatMetricPct(overall.bullishPct, overall.insufficientData)
                    : '--'}
              </span>
              <span className="ml-1.5 text-xs text-[#8D99AE]">Bullish</span>
            </div>
            <div>
              <span className="text-xl font-mono font-semibold tabular-nums text-[#D66D72]">
                {backtestLoading
                  ? '...'
                  : overall
                    ? formatMetricPct(overall.bearishPct, overall.insufficientData)
                    : '--'}
              </span>
              <span className="ml-1.5 text-xs text-[#8D99AE]">Bearish</span>
            </div>
          </div>
          <div className="mt-2 text-xs font-mono tabular-nums text-[#8D99AE]">
            {overall && !overall.insufficientData
              ? `${overall.bullishCount} bull · ${overall.bearishCount} bear · ${overall.flatCount} flat · n=${overall.observationCount}`
              : 'Awaiting 10Y dataset'}
          </div>
        </div>

        <div className="bg-[#192535] border border-[#253447] rounded-lg p-5">
          <div className="text-xs text-[#8D99AE]">Liquidity Sweep Frequency</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-mono font-semibold tabular-nums text-[#D9DDE4]">
              {backtestLoading
                ? '...'
                : overall
                  ? formatMetricPct(overall.sweepFreqPct, overall.insufficientData)
                  : '--'}
            </span>
            <span className="text-xs text-[#8D99AE]">of windows</span>
          </div>
          <div className="mt-2 text-xs font-mono tabular-nums text-[#8D99AE]">
            Baseline control:{' '}
            {backtestResult?.baseline.sweepFreqPct !== null &&
            backtestResult?.baseline.sweepFreqPct !== undefined
              ? `${backtestResult.baseline.sweepFreqPct.toFixed(1)}%`
              : '--'}
          </div>
        </div>

        <div className="bg-[#192535] border border-[#253447] rounded-lg p-5">
          <div className="text-xs text-[#8D99AE]">Conditional Reversal After Sweep</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-mono font-semibold tabular-nums text-[#C6A66A]">
              {backtestLoading
                ? '...'
                : overall?.reversalAfterSweepPct !== null &&
                    overall?.reversalAfterSweepPct !== undefined
                  ? `${overall.reversalAfterSweepPct.toFixed(1)}%`
                  : 'Insufficient data'}
            </span>
          </div>
          <div className="mt-2 text-xs font-mono tabular-nums text-[#8D99AE]">
            {overall ? `${overall.reversalAfterSweepCount}/${overall.sweepCount} swept windows reversed` : '--'}
          </div>
        </div>

        <div className="bg-[#192535] border border-[#253447] rounded-lg p-5">
          <div className="text-xs text-[#8D99AE]">AMD Sequence Completion</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-mono font-semibold tabular-nums text-[#D9DDE4]">
              {backtestLoading
                ? '...'
                : overall?.amdCompletionPct !== null &&
                    overall?.amdCompletionPct !== undefined
                  ? `${overall.amdCompletionPct.toFixed(1)}%`
                  : 'Insufficient data'}
            </span>
          </div>
          <div className="mt-2 text-xs font-mono tabular-nums text-[#8D99AE]">
            {overall ? `${overall.amdCompletedCount}/${overall.amdCount} qualified AMD sets` : '--'}
          </div>
        </div>
      </section>

      {/* Phase vs Baseline Comparison Visual */}
      {backtestResult && (
        <section className="bg-[#192535] border border-[#253447] rounded-lg p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-display font-semibold text-[#D9DDE4]">
                Phase vs. Non-Lunar Baseline Comparison
              </h2>
              <p className="text-xs text-[#8D99AE] mt-0.5">
                Directional split (Bullish / Flat / Bearish) and liquidity sweep frequency across lunar quarters
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono text-[#8D99AE]">
              <span>
                <span className="text-[#36B58A]">■</span> Bullish %
              </span>
              <span>
                <span className="text-[#4A596E]">■</span> Flat %
              </span>
              <span>
                <span className="text-[#D66D72]">■</span> Bearish %
              </span>
              <span>
                <span className="text-[#C6A66A]">■</span> Sweep Freq %
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-1">
            {/* Directional Proportion Stacked Bars */}
            <div className="space-y-2.5">
              {[
                ...backtestResult.byPhase.map((row) => ({
                  label: row.phase,
                  n: row.observationCount,
                  bull: row.bullishPct,
                  flat: row.flatPct ?? 0,
                  bear: row.bearishPct,
                  isBase: false,
                })),
                {
                  label: 'Non-Lunar Baseline',
                  n: backtestResult.baseline.observationCount,
                  bull: backtestResult.baseline.bullishPct,
                  flat: backtestResult.baseline.flatPct ?? 0,
                  bear: backtestResult.baseline.bearishPct,
                  isBase: true,
                },
              ].map((item) => {
                const valid = item.bull !== null && item.bear !== null;
                return (
                  <div key={item.label} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between font-mono tabular-nums">
                      <span className={`font-sans ${item.isBase ? 'text-[#8D99AE]' : 'text-[#D9DDE4] font-medium'}`}>
                        {item.label} <span className="font-mono text-[#6D7B91]">(n={item.n})</span>
                      </span>
                      {valid ? (
                        <span>
                          <span className="text-[#36B58A]">{item.bull!.toFixed(1)}%</span>
                          <span className="text-[#4A596E] mx-1.5">/</span>
                          <span className="text-[#D66D72]">{item.bear!.toFixed(1)}%</span>
                        </span>
                      ) : (
                        <span className="text-[#8D99AE]">Insufficient data</span>
                      )}
                    </div>
                    <div className="h-2.5 w-full bg-[#10151D] rounded overflow-hidden flex border border-[#253447]">
                      {valid && (
                        <>
                          <div
                            className="h-full bg-[#36B58A]"
                            style={{ width: `${item.bull}%` }}
                          />
                          <div
                            className="h-full bg-[#304156]"
                            style={{ width: `${item.flat}%` }}
                          />
                          <div
                            className="h-full bg-[#D66D72]"
                            style={{ width: `${item.bear}%` }}
                          />
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Sweep Frequency Comparison vs Baseline Marker */}
            <div className="space-y-2.5">
              {(() => {
                const baseSweep = backtestResult.baseline.sweepFreqPct ?? 0;
                return [
                  ...backtestResult.byPhase.map((row) => ({
                    label: row.phase,
                    val: row.sweepFreqPct,
                    delta:
                      row.sweepFreqPct !== null && backtestResult.baseline.sweepFreqPct !== null
                        ? row.sweepFreqPct - backtestResult.baseline.sweepFreqPct
                        : null,
                    isBase: false,
                  })),
                  {
                    label: 'Non-Lunar Baseline',
                    val: backtestResult.baseline.sweepFreqPct,
                    delta: null,
                    isBase: true,
                  },
                ].map((item) => (
                  <div key={item.label} className="space-y-1 text-xs">
                    <div className="flex items-center justify-between font-mono tabular-nums">
                      <span className={`font-sans ${item.isBase ? 'text-[#8D99AE]' : 'text-[#D9DDE4] font-medium'}`}>
                        {item.label}
                      </span>
                      <span>
                        <span className={item.isBase ? 'text-[#8D99AE]' : 'text-[#C6A66A]'}>
                          {item.val !== null ? `${item.val.toFixed(1)}%` : 'Insufficient data'}
                        </span>
                        {item.delta !== null && (
                          <span className="ml-2 text-[#8D99AE]">
                            ({item.delta >= 0 ? '+' : ''}
                            {item.delta.toFixed(1)}pp)
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="h-2.5 w-full bg-[#10151D] rounded relative overflow-hidden border border-[#253447]">
                      {item.val !== null && (
                        <div
                          className={`h-full ${item.isBase ? 'bg-[#6D7B91]' : 'bg-[#C6A66A]'}`}
                          style={{ width: `${Math.min(100, item.val)}%` }}
                        />
                      )}
                      {backtestResult.baseline.sweepFreqPct !== null && (
                        <div
                          className="absolute top-0 bottom-0 w-px bg-[#D9DDE4]/70"
                          style={{ left: `${Math.min(100, baseSweep)}%` }}
                          title={`Baseline: ${baseSweep.toFixed(1)}%`}
                        />
                      )}
                    </div>
                  </div>
                ));
              })()}
            </div>
          </div>
        </section>
      )}

      {/* Historical Phase Performance Matrix */}
      <section className="bg-[#192535] border border-[#253447] rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-[#253447] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-display font-semibold text-[#D9DDE4]">
              10-Year Historical Phase Breakdown
            </h2>
            <p className="text-xs text-[#8D99AE] mt-0.5">
              {backtestResult
                ? `${backtestResult.dataSourceName} · ±${backtestResult.config.windowHours}h window · ${backtestResult.periodStart} to ${backtestResult.periodEnd}`
                : 'Loading historical Gold dataset...'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('statistics')}
            className="px-3.5 py-1.5 text-xs font-medium rounded-md border border-[#253447] text-[#D9DDE4] hover:border-[#C6A66A] transition-colors whitespace-nowrap"
          >
            Full Statistical Validation
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#253447] text-[#8D99AE] bg-[#141D29]">
                <th className="py-3 px-4 font-medium">Lunar Phase</th>
                <th className="py-3 px-4 font-medium text-right">Samples (n)</th>
                <th className="py-3 px-4 font-medium text-right">Bullish %</th>
                <th className="py-3 px-4 font-medium text-right">Bearish %</th>
                <th className="py-3 px-4 font-medium text-right">Avg Return</th>
                <th className="py-3 px-4 font-medium text-right">Avg Range Vol</th>
                <th className="py-3 px-4 font-medium text-right">Sweep Freq</th>
                <th className="py-3 px-4 font-medium text-right">Rev | Sweep</th>
                <th className="py-3 px-4 font-medium text-right">Cont | Disp</th>
                <th className="py-3 px-4 font-medium text-right">Adj. p-val</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#253447] font-mono tabular-nums">
              {(backtestResult?.byPhase ?? []).map((row) => (
                <tr key={row.phase} className="hover:bg-[#141D29]/70 transition-colors">
                  <td className="py-3 px-4 font-sans font-medium text-[#D9DDE4]">
                    {row.phase}
                  </td>
                  <td className="py-3 px-4 text-right text-[#D9DDE4]">{row.observationCount}</td>
                  <td className="py-3 px-4 text-right">
                    {row.insufficientData || row.bullishPct === null ? (
                      <span className="text-[#8D99AE]">Insufficient data</span>
                    ) : (
                      <span className="text-[#36B58A]">{row.bullishPct.toFixed(1)}%</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right">
                    {row.insufficientData || row.bearishPct === null ? (
                      <span className="text-[#8D99AE]">Insufficient data</span>
                    ) : (
                      <span className="text-[#D66D72]">{row.bearishPct.toFixed(1)}%</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right">
                    {row.avgReturnPct === null ? (
                      <span className="text-[#8D99AE]">--</span>
                    ) : (
                      <span
                        className={
                          row.avgReturnPct >= 0 ? 'text-[#36B58A]' : 'text-[#D66D72]'
                        }
                      >
                        {row.avgReturnPct >= 0 ? '+' : ''}
                        {row.avgReturnPct.toFixed(3)}%
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right text-[#D9DDE4]">
                    {row.avgVolatilityPct !== null ? `${row.avgVolatilityPct.toFixed(2)}%` : '--'}
                  </td>
                  <td className="py-3 px-4 text-right text-[#D9DDE4]">
                    {row.sweepFreqPct !== null ? `${row.sweepFreqPct.toFixed(1)}%` : '--'}
                  </td>
                  <td className="py-3 px-4 text-right text-[#C6A66A]">
                    {row.reversalAfterSweepPct !== null
                      ? `${row.reversalAfterSweepPct.toFixed(1)}%`
                      : 'Insufficient data'}
                  </td>
                  <td className="py-3 px-4 text-right text-[#D9DDE4]">
                    {row.continuationAfterDispPct !== null
                      ? `${row.continuationAfterDispPct.toFixed(1)}%`
                      : 'Insufficient data'}
                  </td>
                  <td className="py-3 px-4 text-right text-[#8D99AE]">
                    {row.returnPValueAdjusted !== null ? row.returnPValueAdjusted.toFixed(4) : '--'}
                  </td>
                </tr>
              ))}
              {backtestResult && (
                <tr className="bg-[#141D29] text-[#8D99AE]">
                  <td className="py-3 px-4 font-sans font-medium">
                    Non-Lunar Baseline Control
                  </td>
                  <td className="py-3 px-4 text-right">{backtestResult.baseline.observationCount}</td>
                  <td className="py-3 px-4 text-right text-[#36B58A]">
                    {backtestResult.baseline.bullishPct !== null
                      ? `${backtestResult.baseline.bullishPct.toFixed(1)}%`
                      : '--'}
                  </td>
                  <td className="py-3 px-4 text-right text-[#D66D72]">
                    {backtestResult.baseline.bearishPct !== null
                      ? `${backtestResult.baseline.bearishPct.toFixed(1)}%`
                      : '--'}
                  </td>
                  <td className="py-3 px-4 text-right">
                    {backtestResult.baseline.avgReturnPct !== null
                      ? `${backtestResult.baseline.avgReturnPct >= 0 ? '+' : ''}${backtestResult.baseline.avgReturnPct.toFixed(3)}%`
                      : '--'}
                  </td>
                  <td className="py-3 px-4 text-right">
                    {backtestResult.baseline.avgVolatilityPct !== null
                      ? `${backtestResult.baseline.avgVolatilityPct.toFixed(2)}%`
                      : '--'}
                  </td>
                  <td className="py-3 px-4 text-right">
                    {backtestResult.baseline.sweepFreqPct !== null
                      ? `${backtestResult.baseline.sweepFreqPct.toFixed(1)}%`
                      : '--'}
                  </td>
                  <td className="py-3 px-4 text-right">
                    {backtestResult.baseline.reversalAfterSweepPct !== null
                      ? `${backtestResult.baseline.reversalAfterSweepPct.toFixed(1)}%`
                      : '--'}
                  </td>
                  <td className="py-3 px-4 text-right">
                    {backtestResult.baseline.continuationAfterDispPct !== null
                      ? `${backtestResult.baseline.continuationAfterDispPct.toFixed(1)}%`
                      : '--'}
                  </td>
                  <td className="py-3 px-4 text-right">Control</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Data Coverage & Quality Warnings */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-[#192535] border border-[#253447] rounded-lg p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-display font-semibold text-[#D9DDE4]">
              Data Coverage &amp; Source Status
            </h2>
            <button
              type="button"
              onClick={onRefreshData}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#253447] text-[#D9DDE4] hover:border-[#C6A66A] transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              {refreshing ? 'Refreshing...' : 'Refresh Feed'}
            </button>
          </div>

          <div className="divide-y divide-[#253447] text-xs">
            {dataSources.map((src) => (
              <div key={src.timeframe} className="py-2.5 flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium text-[#D9DDE4]">
                    {src.timeframe} · {src.sourceName}
                  </div>
                  <div className="font-mono tabular-nums text-[#8D99AE] mt-0.5">
                    {src.startDate} to {src.endDate} · {src.candleCount.toLocaleString()} candles
                  </div>
                </div>
                <div
                  className={`font-medium shrink-0 ${
                    src.status === 'Validated'
                      ? 'text-[#36B58A]'
                      : src.status === 'Partial Coverage'
                        ? 'text-[#C6A66A]'
                        : 'text-[#D66D72]'
                  }`}
                >
                  {src.status}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-[#192535] border border-[#253447] rounded-lg p-6 space-y-4">
          <h2 className="text-sm font-display font-semibold text-[#D9DDE4]">
            Research Warnings &amp; Methodological Limitations
          </h2>
          <ul className="space-y-2.5 text-xs text-[#8D99AE] leading-relaxed">
            <li>
              <span className="text-[#D9DDE4] font-medium">Quote Convention:</span> Automatic XAUUSD
              feeds use COMEX Gold Continuous Futures (<span className="font-mono">GC=F</span>) as a
              reproducible proxy. OTC spot feeds may differ slightly around contract rolls; upload OTC
              CSVs in Data Centre when available.
            </li>
            <li>
              <span className="text-[#D9DDE4] font-medium">Daily Candle Alignment:</span> Macro
              direction, sweeps, and AMD on D1 candles evaluate daily-resolution structure; use H4/H1
              in Market Explorer or Backtesting for intraday liquidity precision.
            </li>
            {(backtestResult?.warnings ?? []).map((w, i) => (
              <li key={i} className="text-[#C6A66A]">
                {w}
              </li>
            ))}
          </ul>

          {backtestResult && backtestResult.observations.length > 0 && (
            <div className="pt-3 border-t border-[#253447] flex items-center justify-between">
              <span className="text-xs text-[#8D99AE]">
                Latest observed event:{' '}
                <span className="font-mono text-[#D9DDE4]">
                  {formatTimestampInTimezone(
                    backtestResult.observations[backtestResult.observations.length - 1].eventTimestamp,
                    timezone,
                    false
                  )}
                </span>
              </span>
              <button
                type="button"
                onClick={() => {
                  const last =
                    backtestResult.observations[backtestResult.observations.length - 1];
                  onInspectEventOnChart(last.eventTimestamp, last.phase);
                }}
                className="text-xs text-[#C6A66A] hover:underline font-medium inline-flex items-center gap-1"
              >
                Inspect on Chart <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
