import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  Calendar,
  Check,
  Clock,
  LineChart,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { formatCountdown, formatTimestampInTimezone } from '../engine/astronomy.ts';
import type { BrowserNotificationPermission } from '../services/notificationService.ts';
import type {
  LeadTimeHours,
  LunarAlertConfig,
  LunarEvent,
  LunarPhaseName,
  TimezoneOption,
  TriggeredLunarAlert,
} from '../shared/types.ts';
import { MoonPhaseSvg } from './MoonPhaseSvg.tsx';

const ALL_PHASES: LunarPhaseName[] = [
  'New Moon',
  'First Quarter',
  'Full Moon',
  'Last Quarter',
];

const LEAD_TIME_OPTIONS: LeadTimeHours[] = [1, 6, 12, 24, 48, 72];

interface LunarAlertsPopoverProps {
  nowMs: number;
  timezone: TimezoneOption;
  config: LunarAlertConfig;
  alerts: TriggeredLunarAlert[];
  nextMonitoredEvent: LunarEvent | null;
  nextMonitoredSeconds: number | null;
  browserPermission: BrowserNotificationPermission;
  onUpdateConfig: (next: LunarAlertConfig) => void;
  onRequestBrowserPermission: () => Promise<void>;
  onDismissAlert: (eventId: string) => void;
  onClearDismissed: () => void;
  onTriggerTestAlert: () => void;
  onInspectChart: (timestamp: number, phase: LunarPhaseName) => void;
  onOpenCalendar: () => void;
}

export const LunarAlertsPopover: React.FC<LunarAlertsPopoverProps> = ({
  nowMs,
  timezone,
  config,
  alerts,
  nextMonitoredEvent,
  nextMonitoredSeconds,
  browserPermission,
  onUpdateConfig,
  onRequestBrowserPermission,
  onDismissAlert,
  onClearDismissed,
  onTriggerTestAlert,
  onInspectChart,
  onOpenCalendar,
}) => {
  const [open, setOpen] = useState<boolean>(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const activeAlerts = alerts.filter((a) => !a.dismissed);
  const dismissedAlerts = alerts.filter((a) => a.dismissed);
  const unreadCount = activeAlerts.length;

  const formattedClock = new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(new Date(nowMs));

  const togglePhase = (phase: LunarPhaseName) => {
    const exists = config.phases.includes(phase);
    const nextPhases = exists
      ? config.phases.filter((p) => p !== phase)
      : [...config.phases, phase];
    onUpdateConfig({ ...config, phases: nextPhases });
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`relative inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors ${
          open || unreadCount > 0
            ? 'bg-[#192535] border-[#C6A66A]/60 text-[#D9DDE4]'
            : 'bg-[#192535] border-[#253447] text-[#8D99AE] hover:text-[#D9DDE4] hover:border-[#364A63]'
        }`}
        aria-label="Open lunar phase notifications"
        aria-expanded={open}
      >
        {config.enabled ? (
          <Bell className={`w-3.5 h-3.5 ${unreadCount > 0 ? 'text-[#C6A66A]' : ''}`} />
        ) : (
          <BellOff className="w-3.5 h-3.5 text-[#6D7B91]" />
        )}
        <span className="hidden md:inline">Alerts</span>
        {unreadCount > 0 && (
          <span className="min-w-[18px] h-[18px] px-1 inline-flex items-center justify-center rounded bg-[#C6A66A] text-[#10151D] text-[10px] font-mono font-bold tabular-nums">
            {unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          className="fixed left-3 right-3 top-16 sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[390px] max-h-[calc(100vh-5rem)] overflow-y-auto bg-[#192535] border border-[#253447] rounded-lg shadow-2xl z-50 divide-y divide-[#253447]"
          role="dialog"
          aria-label="Lunar phase alert center"
        >
          {/* Header */}
          <div className="p-4 flex items-center justify-between gap-2">
            <div>
              <div className="text-sm font-display font-semibold text-[#D9DDE4]">
                Lunar Phase Alerts
              </div>
              <div className="flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-[#8D99AE] mt-0.5">
                <Clock className="w-3 h-3 text-[#C6A66A]" />
                <span>System Clock: {formattedClock}</span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onUpdateConfig({ ...config, enabled: !config.enabled })}
                className={`px-2.5 py-1 text-[11px] font-semibold rounded border transition-colors ${
                  config.enabled
                    ? 'bg-[#36B58A]/15 border-[#36B58A]/50 text-[#36B58A]'
                    : 'bg-[#10151D] border-[#253447] text-[#8D99AE]'
                }`}
              >
                {config.enabled ? 'Monitoring On' : 'Paused'}
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-2 py-1 text-[11px] rounded border border-[#253447] bg-[#10151D] text-[#8D99AE] hover:text-[#D9DDE4]"
                aria-label="Close alerts window"
              >
                Close
              </button>
            </div>
          </div>

          {/* Active & Next Monitored Status */}
          <div className="p-4 space-y-3">
            {!config.enabled ? (
              <div className="bg-[#10151D] border border-[#253447] rounded-md p-3 text-xs text-[#8D99AE]">
                Alert monitoring is paused. Enable monitoring to receive approaching phase alerts.
              </div>
            ) : config.phases.length === 0 ? (
              <div className="bg-[#10151D] border border-[#253447] rounded-md p-3 text-xs text-[#8D99AE]">
                Select at least one lunar phase below to monitor against system time.
              </div>
            ) : activeAlerts.length > 0 ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-[#C6A66A] font-semibold">
                  <span>Active Within {config.leadTimeHours}h Window</span>
                  <span className="font-mono tabular-nums">{activeAlerts.length} alert</span>
                </div>
                {activeAlerts.map((alert) => (
                  <div
                    key={alert.event.id}
                    className="bg-[#10151D] border border-[#C6A66A]/45 rounded-md p-3 space-y-2"
                  >
                    <div className="flex items-start gap-2.5">
                      <MoonPhaseSvg phaseAngleDeg={alert.event.phaseAngleDeg} size={32} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#D9DDE4]">
                            {alert.event.phase}
                          </span>
                          <span
                            className={`text-[11px] font-mono tabular-nums font-semibold ${
                              alert.severity === 'imminent' ? 'text-[#D66D72]' : 'text-[#C6A66A]'
                            }`}
                          >
                            T-{formatCountdown(alert.secondsRemaining)}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-[#8D99AE] mt-0.5">
                          {formatTimestampInTimezone(alert.event.timestamp, timezone, true)} ·{' '}
                          {alert.event.illumination.toFixed(1)}% illum
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          onInspectChart(alert.event.timestamp, alert.event.phase);
                          setOpen(false);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded bg-[#192535] border border-[#253447] text-[#D9DDE4] hover:border-[#C6A66A]/60"
                      >
                        <LineChart className="w-3 h-3 text-[#C6A66A]" />
                        Chart
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onOpenCalendar();
                          setOpen(false);
                        }}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded bg-[#192535] border border-[#253447] text-[#8D99AE] hover:text-[#D9DDE4]"
                      >
                        <Calendar className="w-3 h-3" />
                        Calendar
                      </button>
                      <button
                        type="button"
                        onClick={() => onDismissAlert(alert.event.id)}
                        className="ml-auto inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded text-[#8D99AE] hover:text-[#D9DDE4] hover:bg-[#192535]"
                      >
                        <Check className="w-3 h-3" />
                        Acknowledge
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="bg-[#10151D] border border-[#253447] rounded-md p-3 space-y-2">
                <div className="flex items-center justify-between text-[11px] text-[#8D99AE]">
                  <span>No phase within {config.leadTimeHours}h alert window</span>
                  {dismissedAlerts.length > 0 && (
                    <button
                      type="button"
                      onClick={onClearDismissed}
                      className="inline-flex items-center gap-1 text-[#C6A66A] hover:underline"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Restore ({dismissedAlerts.length})
                    </button>
                  )}
                </div>
                {nextMonitoredEvent && nextMonitoredSeconds !== null && (
                  <div className="flex items-center gap-2.5 pt-1 border-t border-[#253447]/60">
                    <MoonPhaseSvg phaseAngleDeg={nextMonitoredEvent.phaseAngleDeg} size={28} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-[#D9DDE4]">
                          Next: {nextMonitoredEvent.phase}
                        </span>
                        <span className="font-mono tabular-nums text-[#C6A66A]">
                          T-{formatCountdown(nextMonitoredSeconds)}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-[#8D99AE]">
                        {formatTimestampInTimezone(nextMonitoredEvent.timestamp, timezone, true)}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Monitored Phases & Lead Window */}
          <div className="p-4 space-y-3">
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium uppercase tracking-wider text-[#8D99AE]">
                Monitored Phases
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {ALL_PHASES.map((phase) => {
                  const selected = config.phases.includes(phase);
                  return (
                    <button
                      key={phase}
                      type="button"
                      onClick={() => togglePhase(phase)}
                      className={`px-2.5 py-1.5 text-left text-xs rounded-md border transition-colors ${
                        selected
                          ? 'bg-[#C6A66A]/15 border-[#C6A66A]/60 text-[#D9DDE4]'
                          : 'bg-[#10151D] border-[#253447] text-[#8D99AE] hover:text-[#D9DDE4]'
                      }`}
                    >
                      {phase}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] font-medium uppercase tracking-wider text-[#8D99AE]">
                Lead Time Before Exact Syzygy
              </div>
              <div className="grid grid-cols-6 gap-1">
                {LEAD_TIME_OPTIONS.map((hrs) => {
                  const active = config.leadTimeHours === hrs;
                  return (
                    <button
                      key={hrs}
                      type="button"
                      onClick={() => onUpdateConfig({ ...config, leadTimeHours: hrs })}
                      className={`py-1.5 text-[11px] font-mono tabular-nums rounded border transition-colors ${
                        active
                          ? 'bg-[#C6A66A] border-[#C6A66A] text-[#10151D] font-semibold'
                          : 'bg-[#10151D] border-[#253447] text-[#8D99AE] hover:text-[#D9DDE4]'
                      }`}
                    >
                      {hrs}h
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Delivery Channels & Test Trigger */}
          <div className="p-4 space-y-2.5 bg-[#131C29] rounded-b-lg">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    if (config.browserNotifications) {
                      onUpdateConfig({ ...config, browserNotifications: false });
                      return;
                    }
                    if (browserPermission === 'default') {
                      await onRequestBrowserPermission();
                    }
                    onUpdateConfig({ ...config, browserNotifications: true });
                  }}
                  disabled={browserPermission === 'unsupported'}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border transition-colors ${
                    config.browserNotifications && browserPermission === 'granted'
                      ? 'bg-[#36B58A]/15 border-[#36B58A]/50 text-[#36B58A]'
                      : 'bg-[#10151D] border-[#253447] text-[#8D99AE] hover:text-[#D9DDE4]'
                  } disabled:opacity-50`}
                >
                  <BellRing className="w-3.5 h-3.5" />
                  {browserPermission === 'denied'
                    ? 'Push Blocked'
                    : browserPermission === 'unsupported'
                      ? 'Push N/A'
                      : config.browserNotifications
                        ? 'Desktop Push On'
                        : 'Desktop Push Off'}
                </button>

                <button
                  type="button"
                  onClick={() => onUpdateConfig({ ...config, soundEnabled: !config.soundEnabled })}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border transition-colors ${
                    config.soundEnabled
                      ? 'bg-[#C6A66A]/15 border-[#C6A66A]/50 text-[#C6A66A]'
                      : 'bg-[#10151D] border-[#253447] text-[#8D99AE] hover:text-[#D9DDE4]'
                  }`}
                >
                  {config.soundEnabled ? (
                    <Volume2 className="w-3.5 h-3.5" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5" />
                  )}
                  Chime
                </button>
              </div>

              <button
                type="button"
                onClick={onTriggerTestAlert}
                className="px-2.5 py-1.5 rounded bg-[#192535] border border-[#253447] text-[#D9DDE4] hover:border-[#C6A66A]/60 text-[11px] font-medium"
              >
                Test Alert
              </button>
            </div>

            {browserPermission === 'denied' && (
              <div className="text-[11px] text-[#8D99AE]">
                Browser notifications are blocked in site settings; in-app alerts remain active.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
