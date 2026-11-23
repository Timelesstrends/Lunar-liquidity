import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { BellRing, RotateCcw, Save } from 'lucide-react';
import type { BrowserNotificationPermission } from '../services/notificationService.ts';
import {
  DEFAULT_ICT_PARAMS,
  DEFAULT_LUNAR_ALERT_CONFIG,
  type LeadTimeHours,
  type LunarAlertConfig,
  type LunarPhaseName,
  type TimezoneOption,
  type UserSettings,
  type WindowHours,
} from '../shared/types.ts';

const ALL_PHASES: LunarPhaseName[] = [
  'New Moon',
  'First Quarter',
  'Full Moon',
  'Last Quarter',
];

const LEAD_TIME_OPTIONS: LeadTimeHours[] = [1, 6, 12, 24, 48, 72];

interface SettingsPageProps {
  settings: UserSettings;
  onUpdateSettings: (next: UserSettings) => Promise<void>;
  alertConfig: LunarAlertConfig;
  onUpdateAlertConfig: (next: LunarAlertConfig) => Promise<void> | void;
  browserPermission: BrowserNotificationPermission;
  onRequestBrowserPermission: () => Promise<void>;
  onTriggerTestAlert: () => void;
  user: User | null;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({
  settings,
  onUpdateSettings,
  alertConfig,
  onUpdateAlertConfig,
  browserPermission,
  onRequestBrowserPermission,
  onTriggerTestAlert,
  user,
}) => {
  const [draft, setDraft] = useState<UserSettings>(settings);
  const [alertDraft, setAlertDraft] = useState<LunarAlertConfig>(alertConfig);
  const [saving, setSaving] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  useEffect(() => {
    setAlertDraft(alertConfig);
  }, [alertConfig]);

  const toggleAlertPhase = (phase: LunarPhaseName) => {
    setAlertDraft((prev) => {
      const exists = prev.phases.includes(phase);
      return {
        ...prev,
        phases: exists ? prev.phases.filter((p) => p !== phase) : [...prev.phases, phase],
      };
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    try {
      await onUpdateSettings(draft);
      await onUpdateAlertConfig(alertDraft);
      setStatusMsg(
        user
          ? 'Settings & alert rules saved to your research profile and applied.'
          : 'Settings & alert rules applied to current session. Sign in to persist across devices.'
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setDraft({
      timezone: 'Africa/Johannesburg',
      defaultWindowHours: 48,
      ictParams: { ...DEFAULT_ICT_PARAMS },
    });
    setAlertDraft({ ...DEFAULT_LUNAR_ALERT_CONFIG });
  };

  return (
    <form onSubmit={handleSave} className="max-w-3xl space-y-6">
      <section className="bg-[#192535] border border-[#253447] rounded-lg p-6 space-y-5">
        <div>
          <h1 className="text-lg font-display font-semibold text-[#D9DDE4]">
            Display &amp; Timezone Configuration
          </h1>
          <p className="text-xs text-[#8D99AE] mt-0.5">
            All historical candles are normalized to UTC internally and converted on display.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs text-[#8D99AE]">Display Timezone</label>
            <select
              value={draft.timezone}
              onChange={(e) =>
                setDraft((d) => ({ ...d, timezone: e.target.value as TimezoneOption }))
              }
              className="w-full bg-[#10151D] border border-[#253447] rounded-md px-3 py-2 text-xs text-[#D9DDE4] focus:outline-none focus:border-[#C6A66A]"
            >
              <option value="Africa/Johannesburg">SAST — Africa/Johannesburg (UTC+2)</option>
              <option value="UTC">UTC — Coordinated Universal Time</option>
              <option value="America/New_York">New York — America/New_York</option>
              <option value="Europe/London">London — Europe/London</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs text-[#8D99AE]">Default Observation Window</label>
            <select
              value={draft.defaultWindowHours}
              onChange={(e) =>
                setDraft((d) => ({
                  ...d,
                  defaultWindowHours: Number(e.target.value) as WindowHours,
                }))
              }
              className="w-full bg-[#10151D] border border-[#253447] rounded-md px-3 py-2 text-xs font-mono text-[#D9DDE4] focus:outline-none focus:border-[#C6A66A]"
            >
              <option value={24}>±24 Hours</option>
              <option value={48}>±48 Hours</option>
              <option value={72}>±72 Hours</option>
            </select>
          </div>
        </div>
      </section>

      <section className="bg-[#192535] border border-[#253447] rounded-lg p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-display font-semibold text-[#D9DDE4]">
              Approaching Lunar Phase Notifications
            </h2>
            <p className="text-xs text-[#8D99AE] mt-0.5">
              Monitor upcoming astronomical quarters against your system clock and receive alerts before syzygy.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setAlertDraft((a) => ({ ...a, enabled: !a.enabled }))}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors ${
              alertDraft.enabled
                ? 'bg-[#36B58A]/15 border-[#36B58A]/50 text-[#36B58A]'
                : 'bg-[#10151D] border-[#253447] text-[#8D99AE]'
            }`}
          >
            {alertDraft.enabled ? 'Alerts Enabled' : 'Alerts Paused'}
          </button>
        </div>

        <div className="space-y-2">
          <label className="block text-xs text-[#8D99AE]">Monitored Lunar Phases</label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {ALL_PHASES.map((phase) => {
              const selected = alertDraft.phases.includes(phase);
              return (
                <button
                  key={phase}
                  type="button"
                  onClick={() => toggleAlertPhase(phase)}
                  className={`px-3 py-2 text-xs rounded-md border transition-colors ${
                    selected
                      ? 'bg-[#C6A66A]/15 border-[#C6A66A]/60 text-[#D9DDE4] font-medium'
                      : 'bg-[#10151D] border-[#253447] text-[#8D99AE] hover:text-[#D9DDE4]'
                  }`}
                >
                  {phase}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="space-y-1.5">
            <label className="block text-[#8D99AE]">Lead Time Threshold</label>
            <select
              value={alertDraft.leadTimeHours}
              onChange={(e) =>
                setAlertDraft((a) => ({
                  ...a,
                  leadTimeHours: Number(e.target.value) as LeadTimeHours,
                }))
              }
              className="w-full bg-[#10151D] border border-[#253447] rounded-md px-3 py-2 font-mono tabular-nums text-[#D9DDE4] focus:outline-none focus:border-[#C6A66A]"
            >
              {LEAD_TIME_OPTIONS.map((hrs) => (
                <option key={hrs} value={hrs}>
                  {hrs} {hrs === 1 ? 'Hour' : 'Hours'} before exact phase
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-[#8D99AE]">Delivery Channels</label>
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              <button
                type="button"
                disabled={browserPermission === 'unsupported'}
                onClick={async () => {
                  if (!alertDraft.browserNotifications && browserPermission === 'default') {
                    await onRequestBrowserPermission();
                  }
                  setAlertDraft((a) => ({
                    ...a,
                    browserNotifications: !a.browserNotifications,
                  }));
                }}
                className={`px-3 py-2 rounded-md border text-xs transition-colors ${
                  alertDraft.browserNotifications && browserPermission === 'granted'
                    ? 'bg-[#36B58A]/15 border-[#36B58A]/50 text-[#36B58A]'
                    : 'bg-[#10151D] border-[#253447] text-[#8D99AE] hover:text-[#D9DDE4]'
                } disabled:opacity-50`}
              >
                Desktop Push:{' '}
                {browserPermission === 'denied'
                  ? 'Blocked'
                  : browserPermission === 'unsupported'
                    ? 'N/A'
                    : alertDraft.browserNotifications
                      ? 'On'
                      : 'Off'}
              </button>

              <button
                type="button"
                onClick={() => setAlertDraft((a) => ({ ...a, soundEnabled: !a.soundEnabled }))}
                className={`px-3 py-2 rounded-md border text-xs transition-colors ${
                  alertDraft.soundEnabled
                    ? 'bg-[#C6A66A]/15 border-[#C6A66A]/50 text-[#C6A66A]'
                    : 'bg-[#10151D] border-[#253447] text-[#8D99AE] hover:text-[#D9DDE4]'
                }`}
              >
                Chime: {alertDraft.soundEnabled ? 'On' : 'Off'}
              </button>

              <button
                type="button"
                onClick={onTriggerTestAlert}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#253447] bg-[#10151D] text-xs text-[#D9DDE4] hover:border-[#C6A66A]/60"
              >
                <BellRing className="w-3.5 h-3.5 text-[#C6A66A]" />
                Test Alert
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="bg-[#192535] border border-[#253447] rounded-lg p-6 space-y-5">
        <div>
          <h2 className="text-base font-display font-semibold text-[#D9DDE4]">
            ICT &amp; AMD Detection Rules
          </h2>
          <p className="text-xs text-[#8D99AE] mt-0.5">
            Objective, deterministic thresholds governing market structure detection across Market Explorer and Backtesting.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="space-y-1.5">
            <label className="block text-[#8D99AE]">Swing Pivot Lookback (bars L/R)</label>
            <input
              type="number"
              min={2}
              max={20}
              step={1}
              value={draft.ictParams.swingLookback}
              onChange={(e) =>
                setDraft((d) => ({
                  ...d,
                  ictParams: { ...d.ictParams, swingLookback: Number(e.target.value) },
                }))
              }
              className="w-full bg-[#10151D] border border-[#253447] rounded-md px-3 py-2 font-mono tabular-nums text-[#D9DDE4]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-[#8D99AE]">ATR Period</label>
            <input
              type="number"
              min={5}
              max={50}
              step={1}
              value={draft.ictParams.atrPeriod}
              onChange={(e) =>
                setDraft((d) => ({
                  ...d,
                  ictParams: { ...d.ictParams, atrPeriod: Number(e.target.value) },
                }))
              }
              className="w-full bg-[#10151D] border border-[#253447] rounded-md px-3 py-2 font-mono tabular-nums text-[#D9DDE4]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-[#8D99AE]">Displacement Body ≥ (× ATR)</label>
            <input
              type="number"
              min={0.5}
              max={5.0}
              step={0.1}
              value={draft.ictParams.displacementAtrMult}
              onChange={(e) =>
                setDraft((d) => ({
                  ...d,
                  ictParams: { ...d.ictParams, displacementAtrMult: Number(e.target.value) },
                }))
              }
              className="w-full bg-[#10151D] border border-[#253447] rounded-md px-3 py-2 font-mono tabular-nums text-[#D9DDE4]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-[#8D99AE]">FVG Minimum Gap (× ATR)</label>
            <input
              type="number"
              min={0}
              max={2.0}
              step={0.05}
              value={draft.ictParams.fvgMinAtrRatio}
              onChange={(e) =>
                setDraft((d) => ({
                  ...d,
                  ictParams: { ...d.ictParams, fvgMinAtrRatio: Number(e.target.value) },
                }))
              }
              className="w-full bg-[#10151D] border border-[#253447] rounded-md px-3 py-2 font-mono tabular-nums text-[#D9DDE4]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-[#8D99AE]">AMD Max Accumulation Range (%)</label>
            <input
              type="number"
              min={0.1}
              max={10.0}
              step={0.1}
              value={draft.ictParams.amdMaxAccumRangePct}
              onChange={(e) =>
                setDraft((d) => ({
                  ...d,
                  ictParams: { ...d.ictParams, amdMaxAccumRangePct: Number(e.target.value) },
                }))
              }
              className="w-full bg-[#10151D] border border-[#253447] rounded-md px-3 py-2 font-mono tabular-nums text-[#D9DDE4]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-[#8D99AE]">In-Sample Chronological Ratio</label>
            <input
              type="number"
              min={0.5}
              max={0.9}
              step={0.05}
              value={draft.ictParams.inSampleRatio}
              onChange={(e) =>
                setDraft((d) => ({
                  ...d,
                  ictParams: { ...d.ictParams, inSampleRatio: Number(e.target.value) },
                }))
              }
              className="w-full bg-[#10151D] border border-[#253447] rounded-md px-3 py-2 font-mono tabular-nums text-[#D9DDE4]"
            />
          </div>
        </div>

        {statusMsg && <div className="text-xs text-[#C6A66A]">{statusMsg}</div>}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#253447]">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-[#253447] text-[#8D99AE] hover:text-[#D9DDE4]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Defaults
          </button>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-[#C6A66A] text-[#10151D] hover:bg-[#d3b67e] disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Applying...' : 'Save Configuration'}
          </button>
        </div>
      </section>
    </form>
  );
};
