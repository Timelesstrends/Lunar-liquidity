import React from 'react';
import { Download } from 'lucide-react';
import { LunarMetrics3D } from '../components/LunarMetrics3D.tsx';
import { downloadCsvFile } from '../services/apiClient.ts';
import type { BacktestResult } from '../shared/types.ts';

interface StatisticsPageProps {
  result: BacktestResult | null;
  loading: boolean;
}

function formatCi(ci: { low: number; high: number } | null, suffix = '%', decimals = 2): string {
  if (!ci) return 'Insufficient data';
  return `[${ci.low.toFixed(decimals)}${suffix}, ${ci.high.toFixed(decimals)}${suffix}]`;
}

export const StatisticsPage: React.FC<StatisticsPageProps> = ({ result, loading }) => {
  if (loading && !result) {
    return (
      <div className="bg-[#192535] border border-[#253447] rounded-lg p-10 text-center text-xs text-[#8D99AE]">
        Computing statistical validation and confidence intervals...
      </div>
    );
  }

  if (!result) {
    return (
      <div className="bg-[#192535] border border-[#253447] rounded-lg p-10 text-center text-xs text-[#8D99AE]">
        Run a backtest first to view statistical intelligence.
      </div>
    );
  }

  const handleExportSummary = () => {
    downloadCsvFile(`lunar_liquidity_summary_${result.config.timeframe}.csv`, [
      ...result.byPhase.map((p) => ({
        phase: p.phase,
        n: p.observationCount,
        bullish_pct: p.bullishPct,
        bearish_pct: p.bearishPct,
        flat_pct: p.flatPct,
        bullish_ci95_low: p.bullishCi95?.low ?? null,
        bullish_ci95_high: p.bullishCi95?.high ?? null,
        avg_return_pct: p.avgReturnPct,
        return_ci95_low: p.returnCi95?.low ?? null,
        return_ci95_high: p.returnCi95?.high ?? null,
        avg_volatility_pct: p.avgVolatilityPct,
        avg_mue_pct: p.avgMuePct,
        avg_mde_pct: p.avgMdePct,
        pre_sweep_freq_pct: p.preSweepFreqPct,
        sweep_freq_pct: p.sweepFreqPct,
        reversal_after_sweep_pct: p.reversalAfterSweepPct,
        continuation_after_disp_pct: p.continuationAfterDispPct,
        amd_completion_pct: p.amdCompletionPct,
        return_p_value_raw: p.returnPValue,
        return_p_value_bh_adj: p.returnPValueAdjusted,
        permutation_p_value: p.permutationPValue,
        sweep_p_value_bh_adj: p.sweepPValueAdjusted,
        bearish_p_value_bh_adj: p.bearishPValueAdjusted,
        data_source: result.dataSourceName,
        period: `${result.periodStart} to ${result.periodEnd}`,
        window_hours: result.config.windowHours,
        algorithm_version: result.algorithmVersion,
        sample_scope: result.config.sampleScope,
      })),
    ]);
  };

  const handleExportObservations = () => {
    downloadCsvFile(`lunar_liquidity_events_${result.config.timeframe}.csv`, [
      ...result.observations.map((o) => ({
        event_id: o.eventId,
        phase: o.phase,
        timestamp_utc: new Date(o.eventTimestamp * 1000).toISOString(),
        entry_price: o.entryPrice,
        exit_price: o.exitPrice,
        return_pct: o.returnPct,
        range_volatility_pct: o.rangeVolatilityPct,
        mue_pct: o.muePct,
        mde_pct: o.mdePct,
        pre_sweep_detected: o.preSweepDetected,
        sweep_detected: o.sweepDetected,
        sweep_type: o.sweepType,
        reversed_after_sweep: o.reversedAfterSweep,
        displacement_detected: o.displacementDetected,
        continued_after_displacement: o.continuedAfterDisplacement,
        amd_detected: o.amdDetected,
        amd_completed: o.amdCompleted,
        direction: o.direction,
        sample_split: o.sampleSplit,
      })),
    ]);
  };

  // Determine chart scaling for return CI SVG
  const ciValues = result.byPhase
    .flatMap((p) => (p.returnCi95 ? [p.returnCi95.low, p.returnCi95.high] : []))
    .concat(result.baseline.avgReturnPct !== null ? [result.baseline.avgReturnPct] : []);
  const maxAbsReturn = Math.max(0.5, ...ciValues.map((v) => Math.abs(v)));

  return (
    <div className="space-y-6">
      {/* Research Integrity Header */}
      <section className="bg-[#192535] border border-[#253447] rounded-lg p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-lg font-display font-semibold text-[#D9DDE4]">
              Quantitative Statistical Validation
            </h1>
            <p className="text-xs text-[#8D99AE] mt-1">
              {result.statisticalMethod}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportSummary}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#253447] text-[#D9DDE4] hover:border-[#C6A66A] transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Export Summary CSV
            </button>
            <button
              type="button"
              onClick={handleExportObservations}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#C6A66A] text-[#10151D] hover:bg-[#d3b67e] transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Export Events CSV
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 pt-4 border-t border-[#253447] text-xs">
          <div>
            <div className="text-[#8D99AE]">Observations</div>
            <div className="font-mono tabular-nums text-[#D9DDE4] font-medium mt-0.5">
              n = {result.overallSummary.observationCount}
            </div>
          </div>
          <div>
            <div className="text-[#8D99AE]">Sample Split</div>
            <div className="font-mono text-[#C6A66A] font-medium mt-0.5">
              {result.config.sampleScope}
            </div>
          </div>
          <div>
            <div className="text-[#8D99AE]">Window / TF</div>
            <div className="font-mono text-[#D9DDE4] font-medium mt-0.5">
              ±{result.config.windowHours}h · {result.config.timeframe}
            </div>
          </div>
          <div>
            <div className="text-[#8D99AE]">Period</div>
            <div className="font-mono tabular-nums text-[#D9DDE4] font-medium mt-0.5">
              {result.periodStart} → {result.periodEnd}
            </div>
          </div>
          <div>
            <div className="text-[#8D99AE]">Data Source</div>
            <div className="text-[#D9DDE4] font-medium mt-0.5 truncate">
              {result.dataSourceName}
            </div>
          </div>
          <div>
            <div className="text-[#8D99AE]">Algorithm</div>
            <div className="font-mono text-[#D9DDE4] font-medium mt-0.5">
              {result.algorithmVersion}
            </div>
          </div>
        </div>
      </section>

      {/* Interactive 3D Phase Regime Observatory */}
      <LunarMetrics3D byPhase={result.byPhase} baseline={result.baseline} />

      {/* Side-by-Side Confidence Interval Visuals: Return CI & Sweep CI */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-stretch">
        <section className="bg-[#192535] border border-[#253447] rounded-lg p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-display font-semibold text-[#D9DDE4]">
              Mean Forward Return (95% CI) vs. Baseline
            </h2>
            <div className="text-xs font-mono tabular-nums text-[#8D99AE]">
              Baseline:{' '}
              <span className="text-[#D9DDE4]">
                {result.baseline.avgReturnPct !== null
                  ? `${result.baseline.avgReturnPct >= 0 ? '+' : ''}${result.baseline.avgReturnPct.toFixed(3)}%`
                  : 'N/A'}
              </span>{' '}
              (n={result.baseline.observationCount})
            </div>
          </div>

          <div className="space-y-3 pt-2">
            {result.byPhase.map((row) => {
              const avg = row.avgReturnPct ?? 0;
              const low = row.returnCi95?.low ?? avg;
              const high = row.returnCi95?.high ?? avg;
              const toPctX = (val: number) => 50 + (val / maxAbsReturn) * 42;
              const leftX = Math.max(4, Math.min(96, toPctX(low)));
              const rightX = Math.max(4, Math.min(96, toPctX(high)));
              const centerX = Math.max(4, Math.min(96, toPctX(avg)));
              const baseX =
                result.baseline.avgReturnPct !== null
                  ? Math.max(4, Math.min(96, toPctX(result.baseline.avgReturnPct)))
                  : 50;

              return (
                <div key={row.phase} className="grid grid-cols-12 items-center gap-3 text-xs">
                  <div className="col-span-4 font-medium text-[#D9DDE4] truncate">
                    {row.phase}{' '}
                    <span className="font-mono text-[#8D99AE]">(n={row.observationCount})</span>
                  </div>
                  <div className="col-span-5 h-7 bg-[#10151D] border border-[#253447] rounded relative">
                    <div
                      className="absolute top-0 bottom-0 w-px bg-[#304156]"
                      style={{ left: '50%' }}
                    />
                    <div
                      className="absolute top-0 bottom-0 w-px border-l border-dashed border-[#C6A66A]"
                      style={{ left: `${baseX}%` }}
                      title="Non-lunar baseline mean"
                    />
                    {!row.insufficientData && row.returnCi95 && (
                      <>
                        <div
                          className="absolute top-1/2 -translate-y-1/2 h-1.5 rounded bg-[#4A596E]"
                          style={{
                            left: `${leftX}%`,
                            width: `${Math.max(1, rightX - leftX)}%`,
                          }}
                        />
                        <div
                          className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full ${
                            avg >= 0 ? 'bg-[#36B58A]' : 'bg-[#D66D72]'
                          }`}
                          style={{ left: `${centerX}%` }}
                        />
                      </>
                    )}
                  </div>
                  <div className="col-span-3 text-right font-mono tabular-nums text-[#8D99AE]">
                    {row.insufficientData || row.avgReturnPct === null
                      ? 'Insufficient data'
                      : `${avg >= 0 ? '+' : ''}${avg.toFixed(3)}%`}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="bg-[#192535] border border-[#253447] rounded-lg p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-display font-semibold text-[#D9DDE4]">
              Liquidity Sweep Frequency (95% Wilson CI) vs. Baseline
            </h2>
            <div className="text-xs font-mono tabular-nums text-[#8D99AE]">
              Baseline:{' '}
              <span className="text-[#C6A66A]">
                {result.baseline.sweepFreqPct !== null
                  ? `${result.baseline.sweepFreqPct.toFixed(1)}%`
                  : 'N/A'}
              </span>
            </div>
          </div>

          <div className="space-y-3 pt-2">
            {result.byPhase.map((row) => {
              const freq = row.sweepFreqPct ?? 0;
              const low = row.sweepCi95?.low ?? freq;
              const high = row.sweepCi95?.high ?? freq;
              const baseSweep = result.baseline.sweepFreqPct ?? 50;

              return (
                <div key={row.phase} className="grid grid-cols-12 items-center gap-3 text-xs">
                  <div className="col-span-4 font-medium text-[#D9DDE4] truncate">
                    {row.phase}{' '}
                    <span className="font-mono text-[#8D99AE]">({row.sweepCount})</span>
                  </div>
                  <div className="col-span-5 h-7 bg-[#10151D] border border-[#253447] rounded relative">
                    <div
                      className="absolute top-0 bottom-0 w-px border-l border-dashed border-[#D9DDE4]/60"
                      style={{ left: `${Math.max(4, Math.min(96, baseSweep))}%` }}
                      title="Non-lunar baseline sweep frequency"
                    />
                    {!row.insufficientData && row.sweepCi95 && (
                      <>
                        <div
                          className="absolute top-1/2 -translate-y-1/2 h-1.5 rounded bg-[#4A596E]"
                          style={{
                            left: `${Math.max(2, Math.min(98, low))}%`,
                            width: `${Math.max(1, Math.min(98, high) - Math.max(2, low))}%`,
                          }}
                        />
                        <div
                          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-[#C6A66A]"
                          style={{ left: `${Math.max(2, Math.min(98, freq))}%` }}
                        />
                      </>
                    )}
                  </div>
                  <div className="col-span-3 text-right font-mono tabular-nums text-[#C6A66A]">
                    {row.insufficientData || row.sweepFreqPct === null
                      ? 'Insufficient data'
                      : `${freq.toFixed(1)}%`}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Full Hypothesis Testing & Excursion Table */}
      <section className="bg-[#192535] border border-[#253447] rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-[#253447]">
          <h2 className="text-sm font-display font-semibold text-[#D9DDE4]">
            Conditional Probabilities, Unbiased Excursions &amp; Significance Tests
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#141D29] border-b border-[#253447] text-[#8D99AE]">
                <th className="py-3 px-4 font-medium">Phase</th>
                <th className="py-3 px-4 font-medium text-right">n</th>
                <th className="py-3 px-4 font-medium text-right">Bullish % (95% CI)</th>
                <th className="py-3 px-4 font-medium text-right">Bearish %</th>
                <th className="py-3 px-4 font-medium text-right">Return 95% CI</th>
                <th className="py-3 px-4 font-medium text-right">+MUE / -MDE</th>
                <th className="py-3 px-4 font-medium text-right">Pre-Swp / Swp %</th>
                <th className="py-3 px-4 font-medium text-right">Rev | Sweep</th>
                <th className="py-3 px-4 font-medium text-right">Cont | Disp</th>
                <th className="py-3 px-4 font-medium text-right">AMD Comp</th>
                <th className="py-3 px-4 font-medium text-right">Perm. p</th>
                <th className="py-3 px-4 font-medium text-right">BH p (Ret / Swp)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#253447] font-mono tabular-nums">
              {result.byPhase.map((row) => (
                <tr key={row.phase} className="hover:bg-[#141D29]/70">
                  <td className="py-3 px-4 font-sans font-medium text-[#D9DDE4]">
                    {row.phase}
                  </td>
                  <td className="py-3 px-4 text-right text-[#D9DDE4]">{row.observationCount}</td>
                  <td className="py-3 px-4 text-right text-[#36B58A]">
                    {row.insufficientData || row.bullishPct === null
                      ? 'Insufficient data'
                      : `${row.bullishPct.toFixed(1)}% ${formatCi(row.bullishCi95, '%', 1)}`}
                  </td>
                  <td className="py-3 px-4 text-right text-[#D66D72]">
                    {row.insufficientData || row.bearishPct === null
                      ? 'Insufficient data'
                      : `${row.bearishPct.toFixed(1)}%`}
                  </td>
                  <td className="py-3 px-4 text-right text-[#8D99AE]">
                    {formatCi(row.returnCi95, '%', 2)}
                  </td>
                  <td className="py-3 px-4 text-right text-[#D9DDE4]">
                    {row.avgMuePct !== null && row.avgMdePct !== null
                      ? `+${row.avgMuePct.toFixed(2)}% / -${row.avgMdePct.toFixed(2)}%`
                      : 'Insufficient data'}
                  </td>
                  <td className="py-3 px-4 text-right text-[#D9DDE4]">
                    {row.preSweepFreqPct !== null && row.sweepFreqPct !== null
                      ? `${row.preSweepFreqPct.toFixed(1)}% / ${row.sweepFreqPct.toFixed(1)}%`
                      : '--'}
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
                  <td className="py-3 px-4 text-right text-[#D9DDE4]">
                    {row.amdCompletionPct !== null
                      ? `${row.amdCompletionPct.toFixed(1)}%`
                      : 'Insufficient data'}
                  </td>
                  <td className="py-3 px-4 text-right text-[#C6A66A]">
                    {row.permutationPValue !== null ? row.permutationPValue.toFixed(3) : '--'}
                  </td>
                  <td className="py-3 px-4 text-right text-[#8D99AE]">
                    {row.returnPValueAdjusted !== null ? row.returnPValueAdjusted.toFixed(3) : '--'}{' '}
                    /{' '}
                    {row.sweepPValueAdjusted !== null ? row.sweepPValueAdjusted.toFixed(3) : '--'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Year-by-Year Stability Table */}
      <section className="bg-[#192535] border border-[#253447] rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-[#253447]">
          <h2 className="text-sm font-display font-semibold text-[#D9DDE4]">
            Year-by-Year Regime Stability
          </h2>
          <p className="text-xs text-[#8D99AE] mt-0.5">
            Evaluates whether observed lunar phase distributions persist across different annual volatility regimes.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#141D29] border-b border-[#253447] text-[#8D99AE]">
                <th className="py-2.5 px-4 font-medium">Year</th>
                <th className="py-2.5 px-4 font-medium text-right">Samples (n)</th>
                <th className="py-2.5 px-4 font-medium text-right">Bullish %</th>
                <th className="py-2.5 px-4 font-medium text-right">Bearish %</th>
                <th className="py-2.5 px-4 font-medium text-right">Avg Return</th>
                <th className="py-2.5 px-4 font-medium text-right">Sweep Freq</th>
                <th className="py-2.5 px-4 font-medium text-right">AMD Completion</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#253447] font-mono tabular-nums">
              {result.yearlyStability.map((yr) => (
                <tr key={yr.year} className="hover:bg-[#141D29]/70">
                  <td className="py-2.5 px-4 font-semibold text-[#D9DDE4]">{yr.year}</td>
                  <td className="py-2.5 px-4 text-right text-[#D9DDE4]">{yr.observationCount}</td>
                  <td className="py-2.5 px-4 text-right text-[#36B58A]">
                    {yr.bullishPct !== null ? `${yr.bullishPct.toFixed(1)}%` : 'Insufficient data'}
                  </td>
                  <td className="py-2.5 px-4 text-right text-[#D66D72]">
                    {yr.bearishPct !== null ? `${yr.bearishPct.toFixed(1)}%` : 'Insufficient data'}
                  </td>
                  <td
                    className={`py-2.5 px-4 text-right ${
                      yr.avgReturnPct !== null && yr.avgReturnPct >= 0
                        ? 'text-[#36B58A]'
                        : 'text-[#D66D72]'
                    }`}
                  >
                    {yr.avgReturnPct !== null
                      ? `${yr.avgReturnPct >= 0 ? '+' : ''}${yr.avgReturnPct.toFixed(3)}%`
                      : 'Insufficient data'}
                  </td>
                  <td className="py-2.5 px-4 text-right text-[#D9DDE4]">
                    {yr.sweepFreqPct !== null ? `${yr.sweepFreqPct.toFixed(1)}%` : 'Insufficient data'}
                  </td>
                  <td className="py-2.5 px-4 text-right text-[#C6A66A]">
                    {yr.amdCompletionPct !== null
                      ? `${yr.amdCompletionPct.toFixed(1)}%`
                      : 'Insufficient data'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
