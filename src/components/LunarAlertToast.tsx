import React from 'react';
import { Calendar, LineChart, X } from 'lucide-react';
import { formatCountdown, formatTimestampInTimezone } from '../engine/astronomy.ts';
import type { LunarPhaseName, TimezoneOption, TriggeredLunarAlert } from '../shared/types.ts';
import { MoonPhaseSvg } from './MoonPhaseSvg.tsx';

interface LunarAlertToastProps {
  alert: TriggeredLunarAlert | null;
  timezone: TimezoneOption;
  onDismiss: (eventId: string, isTest?: boolean) => void;
  onInspectChart: (timestamp: number, phase: LunarPhaseName) => void;
  onOpenCalendar: () => void;
}

export const LunarAlertToast: React.FC<LunarAlertToastProps> = ({
  alert,
  timezone,
  onDismiss,
  onInspectChart,
  onOpenCalendar,
}) => {
  if (!alert) return null;

  const isImminent = alert.severity === 'imminent';

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] max-w-sm bg-[#192535] border border-[#C6A66A]/60 rounded-lg shadow-2xl p-4 text-[#D9DDE4]"
    >
      <div className="flex items-start gap-3">
        <div className="shrink-0 bg-[#10151D] border border-[#253447] rounded-md p-1.5">
          <MoonPhaseSvg phaseAngleDeg={alert.event.phaseAngleDeg} size={36} />
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded ${
                  isImminent
                    ? 'bg-[#D66D72]/20 text-[#D66D72]'
                    : 'bg-[#C6A66A]/20 text-[#C6A66A]'
                }`}
              >
                {alert.isTest ? 'Test Alert' : isImminent ? 'Imminent Phase' : 'Approaching Phase'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(alert.event.id, alert.isTest)}
              className="p-1 -mr-1 -mt-1 rounded text-[#8D99AE] hover:text-[#D9DDE4] hover:bg-[#10151D]"
              aria-label="Dismiss lunar phase alert"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="text-sm font-display font-semibold text-[#D9DDE4]">
            {alert.event.phase} in{' '}
            <span className="font-mono tabular-nums text-[#C6A66A]">
              {formatCountdown(alert.secondsRemaining)}
            </span>
          </div>

          <div className="text-[11px] font-mono tabular-nums text-[#8D99AE]">
            {formatTimestampInTimezone(alert.event.timestamp, timezone, true)} ·{' '}
            {alert.event.illumination.toFixed(1)}% illum
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                onInspectChart(alert.event.timestamp, alert.event.phase);
                onDismiss(alert.event.id, alert.isTest);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded bg-[#10151D] border border-[#253447] text-[#D9DDE4] hover:border-[#C6A66A]/60 transition-colors"
            >
              <LineChart className="w-3 h-3 text-[#C6A66A]" />
              Inspect Chart
            </button>
            <button
              type="button"
              onClick={() => {
                onOpenCalendar();
                onDismiss(alert.event.id, alert.isTest);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded bg-[#10151D] border border-[#253447] text-[#8D99AE] hover:text-[#D9DDE4] transition-colors"
            >
              <Calendar className="w-3 h-3" />
              Calendar
            </button>
            <button
              type="button"
              onClick={() => onDismiss(alert.event.id, alert.isTest)}
              className="ml-auto text-[11px] text-[#8D99AE] hover:text-[#D9DDE4] px-1.5 py-1"
            >
              Dismiss
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
