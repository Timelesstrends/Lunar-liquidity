import { formatCountdown, formatTimestampInTimezone } from '../engine/astronomy.ts';
import {
  DEFAULT_LUNAR_ALERT_CONFIG,
  type LunarAlertConfig,
  type TimezoneOption,
  type TriggeredLunarAlert,
} from '../shared/types.ts';
import { sanitizeLunarAlertConfig } from './firestoreService.ts';

const STORAGE_KEY = 'll_lunar_alert_config_v1';

export type BrowserNotificationPermission = NotificationPermission | 'unsupported';

export function loadLocalLunarAlertConfig(): LunarAlertConfig {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...DEFAULT_LUNAR_ALERT_CONFIG };
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_LUNAR_ALERT_CONFIG };
    const parsed = JSON.parse(raw) as Partial<LunarAlertConfig>;
    return sanitizeLunarAlertConfig(parsed);
  } catch {
    return { ...DEFAULT_LUNAR_ALERT_CONFIG };
  }
}

export function saveLocalLunarAlertConfig(config: LunarAlertConfig): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const clean = sanitizeLunarAlertConfig(config);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota or sandbox restrictions
  }
}

export function getBrowserNotificationPermission(): BrowserNotificationPermission {
  try {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      return 'unsupported';
    }
    return Notification.permission;
  } catch {
    return 'unsupported';
  }
}

export async function requestBrowserNotificationPermission(): Promise<BrowserNotificationPermission> {
  try {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      return 'unsupported';
    }
    if (Notification.permission === 'granted') {
      return 'granted';
    }
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return 'unsupported';
  }
}

export function dispatchBrowserNotification(
  alert: TriggeredLunarAlert,
  timezone: TimezoneOption
): boolean {
  try {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') {
      return false;
    }
    if (Notification.permission !== 'granted') {
      return false;
    }
    const prefix = alert.isTest ? '[Test] ' : '';
    const title = `${prefix}Lunar Phase Approaching: ${alert.event.phase}`;
    const exactTime = formatTimestampInTimezone(alert.event.timestamp, timezone, true);
    const body = `${alert.isTest ? 'Simulated preview' : `Exact syzygy at ${exactTime}`} · T-${formatCountdown(
      alert.secondsRemaining
    )} · Illumination ${alert.event.illumination.toFixed(1)}%`;

    new Notification(title, {
      body,
      tag: alert.event.id,
      requireInteraction: false,
    });
    return true;
  } catch {
    return false;
  }
}

export function playAlertChime(): void {
  try {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [523.25, 659.25]; // C5 -> E5 soft observatory chime
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = now + idx * 0.14;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.08, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.38);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.4);
    });

    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 1000);
  } catch {
    // Ignore autoplay restriction errors before user gesture
  }
}
