import React, { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { Download, Save, Trash2 } from 'lucide-react';
import { GoldChart, type ChartLayerToggles } from '../components/GoldChart.tsx';
import { MoonPhaseSvg } from '../components/MoonPhaseSvg.tsx';
import { formatTimestampInTimezone } from '../engine/astronomy.ts';
import { downloadCsvFile, fetchCandlesWindow, type CandlesResponse } from '../services/apiClient.ts';
import {
  deleteEventObservation,
  loadEventObservations,
  saveEventObservation,
} from '../services/firestoreService.ts';
import type {
  EventObservationNote,
  IctParams,
  LunarEvent,
  LunarPhaseName,
  Timeframe,
  TimezoneOption,
} from '../shared/types.ts';

interface MarketExplorerPageProps {
  timeframe: Timeframe;
  onChangeTimeframe: (tf: Timeframe) => void;
  focusTimestamp: number | null;
  focusPhase: LunarPhaseName | null;
  onClearFocus: () => void;
  ictParams: IctParams;
  timezone: TimezoneOption;
  user: User | null;
}

export const MarketExplorerPage: React.FC<MarketExplorerPageProps> = ({
  timeframe,
  onChangeTimeframe,
  focusTimestamp,
  focusPhase,
  onClearFocus,
  ictParams,
  timezone,
  user,
}) => {
  const [data, setData] = useState<CandlesResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [rangeDays, setRangeDays] = useState<number | null>(180);

  const [layers, setLayers] = useState<ChartLayerToggles>({
    lunarMarkers: true,
    keyLevels: true,
    swings: true,
    sweeps: true,
    mss: false,
    fvgs: true,
    amd: false,
  });

  const [selectedEvent, setSelectedEvent] = useState<LunarEvent | null>(null);
  const [notes, setNotes] = useState<EventObservationNote[]>([]);
  const [noteClass, setNoteClass] =
    useState<EventObservationNote['classification']>('Liquidity Sweep Reversal');
  const [noteText, setNoteText] = useState<string>('');
  const [savingNote, setSavingNote] = useState<boolean>(false);
  const [noteFeedback, setNoteFeedback] = useState<string | null>(null);

  const loadChart = useCallback(async () => {
    setLoading(true);
    setError(null);
    const windowSpec =
      timeframe === 'D1'
        ? { barsAround: 260, limit: 900 }
        : timeframe === 'H4'
          ? { barsAround: 900, limit: 2200 }
          : timeframe === 'H1'
            ? { barsAround: 2500, limit: 5000 }
            : { barsAround: 2500, limit: 5000 };
    try {
      const res = await fetchCandlesWindow({
        timeframe,
        centerTime: focusTimestamp ?? undefined,
        barsAround: windowSpec.barsAround,
        limit: windowSpec.limit,
        ictParams,
      });
      setData(res);

      if (res.lunarEvents.length > 0) {
        if (focusTimestamp) {
          let best = res.lunarEvents[0];
          let minDiff = Math.abs(best.timestamp - focusTimestamp);
          for (const ev of res.lunarEvents) {
            const d = Math.abs(ev.timestamp - focusTimestamp);
            if (d < minDiff) {
              minDiff = d;
              best = ev;
            }
          }
          setSelectedEvent(best);
        } else {
          setSelectedEvent(res.lunarEvents[res.lunarEvents.length - 1]);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load candles');
    } finally {
      setLoading(false);
    }
  }, [timeframe, focusTimestamp, ictParams]);

  useEffect(() => {
    loadChart();
  }, [loadChart]);

  useEffect(() => {
    if (!user) {
      setNotes([]);
      return;
    }
    loadEventObservations(user.uid)
      .then(setNotes)
      .catch(() => {
        // Handled cleanly by service logging
      });
  }, [user]);

  const toggleLayer = (key: keyof ChartLayerToggles) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !selectedEvent || !noteText.trim()) return;
    setSavingNote(true);
    setNoteFeedback(null);
    try {
      await saveEventObservation(user.uid, {
        eventKey: selectedEvent.id,
        phaseType: focusPhase ?? selectedEvent.phase,
        eventTimestamp: selectedEvent.isoUtc,
        timeframe,
        classification: noteClass,
        note: noteText.trim(),
      });
      const updated = await loadEventObservations(user.uid);
      setNotes(updated);
      setNoteText('');
      setNoteFeedback('Observation saved.');
    } catch (err) {
      setNoteFeedback(err instanceof Error ? err.message : 'Failed to save observation.');
    } finally {
      setSavingNote(false);
    }
  };

  const handleExportWindow = () => {
    if (!data) return;
    downloadCsvFile(`xauusd_${timeframe}_structure.csv`, [
      ...data.candles.map((c) => ({
        timestamp_utc: new Date(c.time * 1000).toISOString(),
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: c.volume,
      })),
    ]);
  };

  const structure = data?.structure;
  const firstCandleTime = data && data.candles.length > 0 ? data.candles[0].time : null;
  const lastCandleTime =
    data && data.candles.length > 0 ? data.candles[data.candles.length - 1].time : null;
  const focusOutOfCoverage =
    focusTimestamp !== null &&
    firstCandleTime !== null &&
    lastCandleTime !== null &&
    (focusTimestamp < firstCandleTime - 86400 * 7 || focusTimestamp > lastCandleTime + 86400 * 7);

  return (
    <div className="space-y-4">
      {/* Toolbar: Timeframe + ICT/AMD Layer Toggles + Export */}
      <div className="bg-[#192535] border border-[#253447] rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex bg-[#10151D] border border-[#253447] rounded-md p-0.5">
            {(['D1', 'H4', 'H1', 'M15'] as Timeframe[]).map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => onChangeTimeframe(tf)}
                className={`px-3 py-1 text-xs font-mono rounded transition-colors ${
                  timeframe === tf
                    ? 'bg-[#C6A66A] text-[#10151D] font-semibold'
                    : 'text-[#8D99AE] hover:text-[#D9DDE4]'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>

          <div className="inline-flex bg-[#10151D] border border-[#253447] rounded-md p-0.5">
            {(
              [
                [30, '1M'],
                [90, '3M'],
                [180, '6M'],
                [365, '1Y'],
                [null, 'All'],
              ] as Array<[number | null, string]>
            ).map(([days, label]) => (
              <button
                key={label}
                type="button"
                onClick={() => setRangeDays(days)}
                className={`px-2.5 py-1 text-xs font-mono rounded transition-colors ${
                  rangeDays === days
                    ? 'bg-[#192535] text-[#C6A66A] font-semibold'
                    : 'text-[#8D99AE] hover:text-[#D9DDE4]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(
              [
                ['lunarMarkers', 'Lunar'],
                ['keyLevels', 'PDH/PDL/PWH/PWL'],
                ['swings', 'Swings (H/L)'],
                ['sweeps', 'Sweeps'],
                ['mss', 'MSS + Disp'],
                ['fvgs', 'FVG'],
                ['amd', 'AMD'],
              ] as Array<[keyof ChartLayerToggles, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => toggleLayer(key)}
                className={`px-2.5 py-1 rounded border transition-colors whitespace-nowrap ${
                  layers[key]
                    ? 'bg-[#141D29] border-[#C6A66A]/70 text-[#D9DDE4]'
                    : 'bg-[#10151D] border-[#253447] text-[#6D7B91]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {focusTimestamp !== null && (
            <button
              type="button"
              onClick={onClearFocus}
              className="px-3 py-1.5 text-xs font-medium rounded-md border border-[#C6A66A]/60 text-[#C6A66A] hover:bg-[#C6A66A]/10 transition-colors whitespace-nowrap"
            >
              Reset to Latest
            </button>
          )}
          <button
            type="button"
            onClick={handleExportWindow}
            disabled={!data}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-[#253447] text-[#D9DDE4] hover:border-[#C6A66A] transition-colors disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export Loaded CSV
          </button>
        </div>
      </div>

      {focusOutOfCoverage && focusTimestamp !== null && (
        <div className="bg-[#192535] border border-[#C6A66A]/50 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="text-[#D9DDE4]">
            Focused event ({formatTimestampInTimezone(focusTimestamp, timezone, false)}) predates the
            loaded <span className="font-mono text-[#C6A66A]">{timeframe}</span> window (
            <span className="font-mono">{data?.meta.startDate}</span> →{' '}
            <span className="font-mono">{data?.meta.endDate}</span>). Switch to D1 or upload an OTC{' '}
            {timeframe} CSV in Data Centre.
          </div>
          {timeframe !== 'D1' && (
            <button
              type="button"
              onClick={() => onChangeTimeframe('D1')}
              className="px-3 py-1 rounded bg-[#C6A66A] text-[#10151D] font-semibold whitespace-nowrap"
            >
              Switch to D1 (10Y)
            </button>
          )}
        </div>
      )}

      {/* Main Chart + Event Inspector Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-8 bg-[#192535] border border-[#253447] rounded-lg overflow-hidden flex flex-col min-h-[500px] relative">
          {loading && !data ? (
            <div className="flex-1 flex items-center justify-center text-xs text-[#8D99AE]">
              Loading {timeframe} candles &amp; structural annotations...
            </div>
          ) : error && !data ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
              <div className="text-sm text-[#D66D72]">{error}</div>
              <button
                type="button"
                onClick={loadChart}
                className="px-4 py-1.5 text-xs font-medium rounded-md bg-[#C6A66A] text-[#10151D]"
              >
                Retry
              </button>
            </div>
          ) : data ? (
            <>
              <GoldChart
                candles={data.candles}
                lunarEvents={data.lunarEvents}
                structure={data.structure}
                layers={layers}
                timezone={timezone}
                focusTimestamp={focusTimestamp}
                visibleRangeDays={rangeDays}
                onSelectLunarEvent={(ev) => setSelectedEvent(ev)}
              />
              {loading && (
                <div className="absolute top-12 right-4 px-2.5 py-1 rounded bg-[#10151D]/90 border border-[#253447] text-[11px] font-mono text-[#C6A66A]">
                  Updating {timeframe}...
                </div>
              )}
            </>
          ) : null}
        </div>

        {/* Right Inspector Sidebar */}
        <div className="xl:col-span-4 bg-[#192535] border border-[#253447] rounded-lg p-5 flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-[#253447] pb-3">
              <h2 className="text-sm font-display font-semibold text-[#D9DDE4]">
                Event &amp; Structure Inspector
              </h2>
              <span className="text-[11px] font-mono text-[#8D99AE]">
                {data ? `${data.candles.length} bars` : '--'}
              </span>
            </div>

            {selectedEvent ? (
              <div className="flex items-center gap-3">
                <MoonPhaseSvg phaseAngleDeg={selectedEvent.phaseAngleDeg} size={42} />
                <div>
                  <div className="text-sm font-medium text-[#C6A66A]">{selectedEvent.phase}</div>
                  <div className="text-xs font-mono tabular-nums text-[#8D99AE]">
                    {formatTimestampInTimezone(selectedEvent.timestamp, timezone)}
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-xs text-[#8D99AE]">
                Click near any lunar marker on the chart to inspect that phase.
              </div>
            )}

            {/* Key Levels Readout */}
            {structure && (
              <div className="grid grid-cols-2 gap-2 text-xs font-mono tabular-nums pt-2 border-t border-[#253447]">
                <div className="flex justify-between px-2 py-1.5 bg-[#141D29] rounded">
                  <span className="text-[#8D99AE]">PDH</span>
                  <span className="text-[#D9DDE4]">{structure.keyLevels.pdh ?? '--'}</span>
                </div>
                <div className="flex justify-between px-2 py-1.5 bg-[#141D29] rounded">
                  <span className="text-[#8D99AE]">PDL</span>
                  <span className="text-[#D9DDE4]">{structure.keyLevels.pdl ?? '--'}</span>
                </div>
                <div className="flex justify-between px-2 py-1.5 bg-[#141D29] rounded">
                  <span className="text-[#C6A66A]">PWH</span>
                  <span className="text-[#D9DDE4]">{structure.keyLevels.pwh ?? '--'}</span>
                </div>
                <div className="flex justify-between px-2 py-1.5 bg-[#141D29] rounded">
                  <span className="text-[#C6A66A]">PWL</span>
                  <span className="text-[#D9DDE4]">{structure.keyLevels.pwl ?? '--'}</span>
                </div>
              </div>
            )}

            {/* Detected Events Summary */}
            {structure && (
              <div className="space-y-2 text-xs pt-2 border-t border-[#253447]">
                <div className="font-medium text-[#D9DDE4]">Detected Events in View</div>
                <div className="grid grid-cols-2 gap-y-1.5 font-mono tabular-nums text-[#8D99AE]">
                  <span>Structural Swings:</span>
                  <span className="text-right text-[#D9DDE4]">{structure.swings.length}</span>
                  <span>Liquidity Sweeps:</span>
                  <span className="text-right text-[#D9DDE4]">{structure.sweeps.length}</span>
                  <span>MSS + Displacement:</span>
                  <span className="text-right text-[#D9DDE4]">
                    {structure.mssEvents.filter((m) => m.hasDisplacement).length}
                  </span>
                  <span>Fair Value Gaps:</span>
                  <span className="text-right text-[#D9DDE4]">{structure.fvgs.length}</span>
                  <span>AMD Sequences:</span>
                  <span className="text-right text-[#C6A66A]">
                    {structure.amdSequences.length} (
                    {structure.amdSequences.filter((a) => a.distributionCompleted).length} completed)
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Researcher Observation Form */}
          <form onSubmit={handleSaveNote} className="space-y-3 pt-3 border-t border-[#253447]">
            <div className="text-xs font-medium text-[#D9DDE4]">Record Event Observation</div>
            <select
              value={noteClass}
              onChange={(e) =>
                setNoteClass(e.target.value as EventObservationNote['classification'])
              }
              className="w-full bg-[#10151D] border border-[#253447] rounded-md px-3 py-1.5 text-xs text-[#D9DDE4] focus:outline-none focus:border-[#C6A66A]"
            >
              <option value="Liquidity Sweep Reversal">Liquidity Sweep Reversal</option>
              <option value="AMD Continuation">AMD Continuation</option>
              <option value="Range Expansion">Range Expansion</option>
              <option value="No Clear Structure">No Clear Structure</option>
            </select>
            <textarea
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              rows={3}
              maxLength={2000}
              placeholder={
                user
                  ? 'Document sweep level, displacement quality, or FVG reaction...'
                  : 'Sign in with Google to save observations to your research log...'
              }
              className="w-full bg-[#10151D] border border-[#253447] rounded-md px-3 py-2 text-xs text-[#D9DDE4] placeholder-[#6D7B91] focus:outline-none focus:border-[#C6A66A]"
            />
            {noteFeedback && <div className="text-xs text-[#C6A66A]">{noteFeedback}</div>}
            <button
              type="submit"
              disabled={!user || !selectedEvent || !noteText.trim() || savingNote}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md bg-[#C6A66A] text-[#10151D] hover:bg-[#d3b67e] disabled:opacity-40 transition-colors"
            >
              <Save className="w-3.5 h-3.5" />
              {savingNote ? 'Saving...' : 'Save Observation'}
            </button>
          </form>
        </div>
      </div>

      {/* Saved Event Observations Table */}
      {notes.length > 0 && (
        <section className="bg-[#192535] border border-[#253447] rounded-lg overflow-hidden">
          <div className="px-6 py-3 border-b border-[#253447] flex items-center justify-between">
            <h3 className="text-sm font-display font-semibold text-[#D9DDE4]">
              Saved Event Observations ({notes.length})
            </h3>
          </div>
          <div className="divide-y divide-[#253447]">
            {notes.map((n) => (
              <div
                key={n.id}
                className="px-6 py-3 flex items-start justify-between gap-4 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-[#D9DDE4] font-medium">
                    <span>{n.phaseType}</span>
                    <span className="text-[#4A596E]">·</span>
                    <span className="text-[#C6A66A]">{n.classification}</span>
                    <span className="text-[#4A596E]">·</span>
                    <span className="font-mono text-[#8D99AE]">
                      {n.timeframe} · {n.eventTimestamp.slice(0, 10)}
                    </span>
                  </div>
                  <p className="text-[#8D99AE]">{n.note}</p>
                </div>
                {user && (
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteEventObservation(user.uid, n.id);
                      setNotes((prev) => prev.filter((item) => item.id !== n.id));
                    }}
                    className="p-1.5 text-[#8D99AE] hover:text-[#D66D72]"
                    aria-label="Delete observation"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
