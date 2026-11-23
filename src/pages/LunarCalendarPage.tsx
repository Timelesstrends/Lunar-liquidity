import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, CandlestickChart } from 'lucide-react';
import { LunarOrrery3D } from '../components/LunarOrrery3D.tsx';
import { MoonPhaseSvg } from '../components/MoonPhaseSvg.tsx';
import {
  formatCountdown,
  formatTimestampInTimezone,
  getDateKeyInTimezone,
  getLunarEventsInRange,
} from '../engine/astronomy.ts';
import type {
  BacktestResult,
  EventBacktestObservation,
  LunarEvent,
  LunarPhaseName,
  LunarSnapshot,
  TimezoneOption,
  WindowHours,
} from '../shared/types.ts';

interface LunarCalendarPageProps {
  snapshot: LunarSnapshot | null;
  backtestResult: BacktestResult | null;
  timezone: TimezoneOption;
  windowHours: WindowHours;
  onChangeWindowHours: (w: WindowHours) => void;
  onInspectEventOnChart: (timestamp: number, phase: LunarPhaseName) => void;
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const LunarCalendarPage: React.FC<LunarCalendarPageProps> = ({
  snapshot,
  backtestResult,
  timezone,
  windowHours,
  onChangeWindowHours,
  onInspectEventOnChart,
}) => {
  const now = new Date();
  const [viewYear, setViewYear] = useState<number>(now.getUTCFullYear());
  const [viewMonth, setViewMonth] = useState<number>(now.getUTCMonth()); // 0..11
  const [selectedEvent, setSelectedEvent] = useState<LunarEvent | null>(
    snapshot?.nextEvent ?? null
  );
  const [phaseFilter, setPhaseFilter] = useState<LunarPhaseName | 'All'>('All');
  const [tickNow, setTickNow] = useState<number>(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    const id = window.setInterval(() => setTickNow(Math.floor(Date.now() / 1000)), 1000);
    return () => window.clearInterval(id);
  }, []);

  const monthEvents = useMemo(() => {
    const start = new Date(Date.UTC(viewYear, viewMonth, 0, 0, 0, 0));
    const end = new Date(Date.UTC(viewYear, viewMonth + 1, 2, 23, 59, 59));
    return getLunarEventsInRange(start, end);
  }, [viewYear, viewMonth]);

  // Index historical observations by lunar event id
  const observationLookup = useMemo(() => {
    const map = new Map<string, EventBacktestObservation>();
    if (!backtestResult) return map;
    for (const obs of backtestResult.observations) {
      map.set(obs.eventId, obs);
    }
    return map;
  }, [backtestResult]);

  // All 10-year + upcoming events for quick historical lookup table
  const timelineEvents = useMemo(() => {
    const start = new Date(Date.UTC(now.getUTCFullYear() - 10, 0, 1));
    const end = new Date(Date.UTC(now.getUTCFullYear() + 1, 11, 31));
    const all = getLunarEventsInRange(start, end);
    const filtered =
      phaseFilter === 'All' ? all : all.filter((ev) => ev.phase === phaseFilter);
    return filtered.slice().reverse();
  }, [phaseFilter]);

  const calendarDays = useMemo(() => {
    const firstOfMonth = new Date(Date.UTC(viewYear, viewMonth, 1));
    const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
    const startWeekday = (firstOfMonth.getUTCDay() + 6) % 7; // Monday = 0

    const eventsByDateKey = new Map<string, LunarEvent[]>();
    for (const ev of monthEvents) {
      const key = getDateKeyInTimezone(ev.timestamp, timezone);
      const bucket = eventsByDateKey.get(key) ?? [];
      bucket.push(ev);
      eventsByDateKey.set(key, bucket);
    }

    const cells: Array<{ day: number | null; events: LunarEvent[] }> = [];
    for (let i = 0; i < startWeekday; i++) {
      cells.push({ day: null, events: [] });
    }
    const ymPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;
    for (let d = 1; d <= daysInMonth; d++) {
      const cellKey = `${ymPrefix}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, events: eventsByDateKey.get(cellKey) ?? [] });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ day: null, events: [] });
    }
    return cells;
  }, [viewYear, viewMonth, monthEvents, timezone]);

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const selectedObs = selectedEvent ? observationLookup.get(selectedEvent.id) : undefined;

  return (
    <div className="space-y-6">
      {/* Top Controls & Upcoming Countdown */}
      <section className="flex flex-wrap items-center justify-between gap-4 bg-[#192535] border border-[#253447] rounded-lg px-6 py-4">
        <div className="space-y-0.5">
          <div className="text-xs text-[#8D99AE]">Upcoming Astronomical Milestone</div>
          <div className="text-sm font-medium text-[#D9DDE4]">
            {snapshot ? (
              <>
                <span className="text-[#C6A66A]">{snapshot.nextEvent.phase}</span> ·{' '}
                <span className="font-mono tabular-nums">
                  {formatTimestampInTimezone(snapshot.nextEvent.timestamp, timezone)}
                </span>{' '}
                ·{' '}
                <span className="font-mono tabular-nums text-[#8D99AE]">
                  T-{formatCountdown(Math.max(0, snapshot.nextEvent.timestamp - tickNow))}
                </span>
              </>
            ) : (
              'Calculating ephemeris...'
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-[#8D99AE]">Evaluation Window:</span>
          <div className="inline-flex bg-[#10151D] border border-[#253447] rounded-md p-0.5">
            {([24, 48, 72] as WindowHours[]).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => onChangeWindowHours(w)}
                className={`px-3 py-1 text-xs font-mono rounded transition-colors ${
                  windowHours === w
                    ? 'bg-[#C6A66A] text-[#10151D] font-semibold'
                    : 'text-[#8D99AE] hover:text-[#D9DDE4]'
                }`}
              >
                ±{w}h
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Main Split: Monthly Calendar Grid + Selected Event Detail */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 bg-[#192535] border border-[#253447] rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-[#253447] flex items-center justify-between gap-4">
            <h2 className="text-base font-display font-semibold text-[#D9DDE4]">
              {MONTH_NAMES[viewMonth]} {viewYear}
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={prevMonth}
                className="p-1.5 rounded border border-[#253447] text-[#D9DDE4] hover:border-[#C6A66A]"
                aria-label="Previous month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setViewYear(now.getUTCFullYear());
                  setViewMonth(now.getUTCMonth());
                }}
                className="px-3 py-1 text-xs font-medium rounded border border-[#253447] text-[#D9DDE4] hover:border-[#C6A66A]"
              >
                Current Month
              </button>
              <button
                type="button"
                onClick={nextMonth}
                className="p-1.5 rounded border border-[#253447] text-[#D9DDE4] hover:border-[#C6A66A]"
                aria-label="Next month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 border-b border-[#253447] bg-[#141D29] text-[11px] font-medium text-[#8D99AE]">
            {WEEKDAYS.map((wd) => (
              <div key={wd} className="py-2 px-2 text-center">
                {wd}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 divide-x divide-y divide-[#253447]">
            {calendarDays.map((cell, idx) => {
              const hasEvent = cell.events.length > 0;
              return (
                <div
                  key={idx}
                  className={`min-h-[88px] p-2 flex flex-col justify-between ${
                    cell.day === null ? 'bg-[#10151D]/50' : 'bg-[#192535]'
                  }`}
                >
                  {cell.day !== null && (
                    <>
                      <div className="text-xs font-mono tabular-nums text-[#8D99AE]">
                        {cell.day}
                      </div>
                      {hasEvent && (
                        <div className="space-y-1 mt-1">
                          {cell.events.map((ev) => {
                            const isSelected = selectedEvent?.id === ev.id;
                            return (
                              <button
                                key={ev.id}
                                type="button"
                                onClick={() => setSelectedEvent(ev)}
                                className={`w-full flex items-center gap-1.5 p-1 rounded text-left transition-colors ${
                                  isSelected
                                    ? 'bg-[#C6A66A]/20 border border-[#C6A66A]'
                                    : 'bg-[#141D29] border border-[#253447] hover:border-[#C6A66A]/60'
                                }`}
                              >
                                <MoonPhaseSvg
                                  phaseAngleDeg={ev.phaseAngleDeg}
                                  size={18}
                                  className="shrink-0"
                                />
                                <span className="text-[11px] font-medium text-[#D9DDE4] truncate">
                                  {ev.phase}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Selected Astronomical Event Panel */}
        <div className="xl:col-span-4 bg-[#192535] border border-[#253447] rounded-lg p-6 space-y-5">
          {selectedEvent ? (
            <>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs text-[#C6A66A] font-medium">Selected Phase</div>
                  <h3 className="text-lg font-display font-semibold text-[#D9DDE4]">
                    {selectedEvent.phase}
                  </h3>
                  <div className="text-xs font-mono tabular-nums text-[#8D99AE]">
                    {formatTimestampInTimezone(selectedEvent.timestamp, timezone)}
                  </div>
                </div>
                <MoonPhaseSvg
                  phaseAngleDeg={selectedEvent.phaseAngleDeg}
                  size={44}
                  className="shrink-0"
                />
              </div>

              <LunarOrrery3D
                phaseAngleDeg={selectedEvent.phaseAngleDeg}
                illuminationPct={selectedEvent.illumination}
                phaseLabel={selectedEvent.phase}
                contextMode="selected"
                compact
              />

              <div className="border-t border-[#253447] pt-4 space-y-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#8D99AE]">UTC Timestamp</span>
                  <span className="font-mono text-[#D9DDE4]">{selectedEvent.isoUtc}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#8D99AE]">Illumination</span>
                  <span className="font-mono tabular-nums text-[#D9DDE4]">
                    {selectedEvent.illumination.toFixed(2)}%
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#8D99AE]">Observation Window</span>
                  <span className="font-mono text-[#D9DDE4]">±{windowHours}h</span>
                </div>
              </div>

              <div className="border-t border-[#253447] pt-4 space-y-2.5 text-xs">
                <div className="text-xs font-semibold text-[#D9DDE4]">
                  Associated XAUUSD Performance
                </div>
                {selectedObs ? (
                  <div className="space-y-2 font-mono tabular-nums">
                    <div className="flex justify-between">
                      <span className="font-sans text-[#8D99AE]">Window Return</span>
                      <span
                        className={
                          selectedObs.returnPct >= 0 ? 'text-[#36B58A]' : 'text-[#D66D72]'
                        }
                      >
                        {selectedObs.returnPct >= 0 ? '+' : ''}
                        {selectedObs.returnPct.toFixed(3)}% ({selectedObs.direction})
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-sans text-[#8D99AE]">Range Volatility</span>
                      <span className="text-[#D9DDE4]">
                        {selectedObs.rangeVolatilityPct.toFixed(2)}%
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-sans text-[#8D99AE]">Liquidity Sweep</span>
                      <span className="text-[#D9DDE4]">
                        {selectedObs.sweepType}
                        {selectedObs.preSweepDetected ? ' (Pre-Event)' : ''}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="font-sans text-[#8D99AE]">+MUE / -MDE</span>
                      <span className="text-[#D9DDE4]">
                        +{selectedObs.muePct.toFixed(2)}% / -{selectedObs.mdePct.toFixed(2)}%
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="text-[#8D99AE]">
                    {selectedEvent.timestamp > Math.floor(Date.now() / 1000)
                      ? 'Upcoming future event — no realized market candles yet.'
                      : 'Outside loaded D1 window or insufficient surrounding candles.'}
                  </p>
                )}
              </div>

              {selectedEvent.timestamp <= Math.floor(Date.now() / 1000) && (
                <button
                  type="button"
                  onClick={() => onInspectEventOnChart(selectedEvent.timestamp, selectedEvent.phase)}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-[#C6A66A] text-[#10151D] hover:bg-[#d3b67e] transition-colors"
                >
                  <CandlestickChart className="w-4 h-4" />
                  Inspect Event in Market Explorer
                </button>
              )}
            </>
          ) : (
            <p className="text-xs text-[#8D99AE]">
              Select a lunar phase on the calendar or in the historical log below.
            </p>
          )}
        </div>
      </section>

      {/* Historical Event Log */}
      <section className="bg-[#192535] border border-[#253447] rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-[#253447] flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-display font-semibold text-[#D9DDE4]">
            Historical &amp; Upcoming Lunar Ephemeris Archive (10 Years)
          </h2>
          <div className="flex flex-wrap items-center gap-1 bg-[#10151D] border border-[#253447] rounded-md p-0.5">
            {(['All', 'New Moon', 'First Quarter', 'Full Moon', 'Last Quarter'] as const).map(
              (ph) => (
                <button
                  key={ph}
                  type="button"
                  onClick={() => setPhaseFilter(ph)}
                  className={`px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap ${
                    phaseFilter === ph
                      ? 'bg-[#192535] text-[#C6A66A] font-medium'
                      : 'text-[#8D99AE] hover:text-[#D9DDE4]'
                  }`}
                >
                  {ph}
                </button>
              )
            )}
          </div>
        </div>

        <div className="overflow-x-auto max-h-[380px]">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-[#141D29] border-b border-[#253447] text-[#8D99AE]">
              <tr>
                <th className="py-2.5 px-4 font-medium">Phase</th>
                <th className="py-2.5 px-4 font-medium">Timestamp</th>
                <th className="py-2.5 px-4 font-medium text-right">XAUUSD Return (±{windowHours}h)</th>
                <th className="py-2.5 px-4 font-medium text-right">Sweep</th>
                <th className="py-2.5 px-4 font-medium text-right">AMD</th>
                <th className="py-2.5 px-4 font-medium text-right">Chart</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#253447] font-mono tabular-nums">
              {timelineEvents.slice(0, 120).map((ev) => {
                const obs = observationLookup.get(ev.id);
                const isPast = ev.timestamp <= Math.floor(Date.now() / 1000);
                return (
                  <tr
                    key={ev.id}
                    onClick={() => setSelectedEvent(ev)}
                    className="hover:bg-[#141D29]/70 cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 px-4 font-sans font-medium text-[#D9DDE4]">
                      <div className="flex items-center gap-2">
                        <MoonPhaseSvg phaseAngleDeg={ev.phaseAngleDeg} size={18} />
                        <span>{ev.phase}</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-[#8D99AE]">
                      {formatTimestampInTimezone(ev.timestamp, timezone)}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {obs ? (
                        <span
                          className={
                            obs.returnPct >= 0 ? 'text-[#36B58A]' : 'text-[#D66D72]'
                          }
                        >
                          {obs.returnPct >= 0 ? '+' : ''}
                          {obs.returnPct.toFixed(2)}%
                        </span>
                      ) : (
                        <span className="text-[#6D7B91]">--</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right text-[#D9DDE4]">
                      {obs ? obs.sweepType : '--'}
                    </td>
                    <td className="py-2.5 px-4 text-right text-[#C6A66A]">
                      {obs
                        ? obs.amdCompleted
                          ? 'Completed'
                          : obs.amdDetected
                            ? 'Partial'
                            : 'None'
                        : '--'}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {isPast ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onInspectEventOnChart(ev.timestamp, ev.phase);
                          }}
                          className="font-sans text-[#C6A66A] hover:underline font-medium"
                        >
                          Inspect
                        </button>
                      ) : (
                        <span className="font-sans text-[#6D7B91]">Upcoming</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
