import { Body, Illumination, MoonPhase, NextMoonQuarter, SearchMoonQuarter } from 'astronomy-engine';
import type {
  LeadTimeHours,
  LunarAlertConfig,
  LunarEvent,
  LunarPhaseName,
  LunarSnapshot,
  TimezoneOption,
  TriggeredLunarAlert,
} from '../shared/types.ts';

const QUARTER_NAMES: LunarPhaseName[] = [
  'New Moon',
  'First Quarter',
  'Full Moon',
  'Last Quarter',
];

const QUARTER_ANGLES = [0, 90, 180, 270];

export function describeContinuousLunarPhase(angleDeg: number): string {
  const deg = ((angleDeg % 360) + 360) % 360;
  if (deg < 11.25 || deg >= 348.75) return 'New Moon';
  if (deg < 78.75) return 'Waxing Crescent';
  if (deg < 101.25) return 'First Quarter';
  if (deg < 168.75) return 'Waxing Gibbous';
  if (deg < 191.25) return 'Full Moon';
  if (deg < 258.75) return 'Waning Gibbous';
  if (deg < 281.25) return 'Last Quarter';
  return 'Waning Crescent';
}

export function getNearestMajorQuarter(angleDeg: number): LunarPhaseName {
  const deg = ((angleDeg % 360) + 360) % 360;
  if (deg < 45 || deg >= 315) return 'New Moon';
  if (deg < 135) return 'First Quarter';
  if (deg < 225) return 'Full Moon';
  return 'Last Quarter';
}

export function getLunarEventsInRange(startDate: Date, endDate: Date): LunarEvent[] {
  const events: LunarEvent[] = [];
  let mq = SearchMoonQuarter(startDate);

  while (mq.time.date.getTime() <= endDate.getTime()) {
    const dt = mq.time.date;
    if (dt.getTime() >= startDate.getTime()) {
      const illum = Illumination(Body.Moon, dt);
      const phaseName = QUARTER_NAMES[mq.quarter];
      const unixSec = Math.floor(dt.getTime() / 1000);
      events.push({
        id: `${phaseName.toLowerCase().replace(/\s+/g, '-')}-${unixSec}`,
        phase: phaseName,
        timestamp: unixSec,
        isoUtc: dt.toISOString(),
        illumination: Number((illum.phase_fraction * 100).toFixed(2)),
        phaseAngleDeg: QUARTER_ANGLES[mq.quarter],
      });
    }
    mq = NextMoonQuarter(mq);
  }

  return events;
}

export function getCurrentLunarSnapshot(now: Date = new Date()): LunarSnapshot {
  const angleDeg = MoonPhase(now);
  const illum = Illumination(Body.Moon, now);
  const synodicMonthDays = 29.53058867;
  const moonAgeDays = Number(((angleDeg / 360) * synodicMonthDays).toFixed(2));
  const isWaxing = angleDeg < 180;

  const upcomingFour: LunarEvent[] = [];
  let mq = SearchMoonQuarter(now);
  for (let i = 0; i < 4; i++) {
    const dt = mq.time.date;
    const phaseName = QUARTER_NAMES[mq.quarter];
    const unixSec = Math.floor(dt.getTime() / 1000);
    const qIllum = Illumination(Body.Moon, dt);
    upcomingFour.push({
      id: `${phaseName.toLowerCase().replace(/\s+/g, '-')}-${unixSec}`,
      phase: phaseName,
      timestamp: unixSec,
      isoUtc: dt.toISOString(),
      illumination: Number((qIllum.phase_fraction * 100).toFixed(2)),
      phaseAngleDeg: QUARTER_ANGLES[mq.quarter],
    });
    mq = NextMoonQuarter(mq);
  }

  const nextEvent = upcomingFour[0];
  const nowUnix = Math.floor(now.getTime() / 1000);

  return {
    nowUnix,
    currentPhaseLabel: describeContinuousLunarPhase(angleDeg),
    nearestQuarter: getNearestMajorQuarter(angleDeg),
    illuminationPct: Number((illum.phase_fraction * 100).toFixed(1)),
    phaseAngleDeg: Number(angleDeg.toFixed(1)),
    moonAgeDays,
    isWaxing,
    nextEvent,
    countdownSeconds: Math.max(0, nextEvent.timestamp - nowUnix),
    upcomingFour,
  };
}

export function formatTimestampInTimezone(
  unixSec: number,
  timezone: TimezoneOption,
  includeTime = true
): string {
  const dt = new Date(unixSec * 1000);
  const opts: Intl.DateTimeFormatOptions = {
    timeZone: timezone,
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    ...(includeTime
      ? {
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }
      : {}),
  };

  const formatted = new Intl.DateTimeFormat('en-GB', opts).format(dt);
  const tzTag =
    timezone === 'Africa/Johannesburg'
      ? 'SAST'
      : timezone === 'UTC'
        ? 'UTC'
        : timezone === 'America/New_York'
          ? 'NY'
          : 'LDN';

  return includeTime ? `${formatted} ${tzTag}` : formatted;
}

export function getDateKeyInTimezone(unixSec: number, timezone: TimezoneOption): string {
  const dt = new Date(unixSec * 1000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(dt);
}

export function formatCountdown(totalSeconds: number): string {
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = Math.floor(totalSeconds % 60);
  if (days > 0) {
    return `${days}d ${String(hours).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${String(hours).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
}

export interface LunarAlertEvaluation {
  snapshot: LunarSnapshot;
  alerts: TriggeredLunarAlert[];
  nextMonitoredEvent: LunarEvent | null;
  nextMonitoredSeconds: number | null;
}

/**
 * Evaluates approaching lunar phase alerts directly against a caller-provided system timestamp (`nowMs`).
 * Checks all upcoming major quarters within `config.leadTimeHours` hours.
 */
export function evaluateApproachingLunarAlerts(
  nowMs: number,
  config: LunarAlertConfig
): LunarAlertEvaluation {
  const now = new Date(nowMs);
  const snapshot = getCurrentLunarSnapshot(now);
  const nowUnix = Math.floor(nowMs / 1000);

  if (config.phases.length === 0) {
    return {
      snapshot,
      alerts: [],
      nextMonitoredEvent: null,
      nextMonitoredSeconds: null,
    };
  }

  const monitored = snapshot.upcomingFour
    .filter((ev) => config.phases.includes(ev.phase))
    .sort((a, b) => a.timestamp - b.timestamp);

  const nextMonitoredEvent = monitored[0] ?? null;
  const nextMonitoredSeconds = nextMonitoredEvent
    ? Math.max(0, nextMonitoredEvent.timestamp - nowUnix)
    : null;

  if (!config.enabled) {
    return {
      snapshot,
      alerts: [],
      nextMonitoredEvent,
      nextMonitoredSeconds,
    };
  }

  const thresholdSeconds = config.leadTimeHours * 3600;
  const alerts: TriggeredLunarAlert[] = [];

  for (const ev of monitored) {
    const secondsRemaining = ev.timestamp - nowUnix;
    if (secondsRemaining >= 0 && secondsRemaining <= thresholdSeconds) {
      alerts.push({
        event: ev,
        secondsRemaining,
        leadTimeHours: config.leadTimeHours,
        severity: secondsRemaining <= 6 * 3600 ? 'imminent' : 'approaching',
        dismissed: config.dismissedEventIds.includes(ev.id),
      });
    }
  }

  return {
    snapshot,
    alerts,
    nextMonitoredEvent,
    nextMonitoredSeconds,
  };
}

export function createTestLunarAlert(
  nowMs: number,
  preferredPhase: LunarPhaseName = 'Full Moon',
  leadTimeHours: LeadTimeHours = 24
): TriggeredLunarAlert {
  const snapshot = getCurrentLunarSnapshot(new Date(nowMs));
  const match =
    snapshot.upcomingFour.find((ev) => ev.phase === preferredPhase) ?? snapshot.nextEvent;
  const simSeconds = Math.min(Math.max(1800, Math.floor((leadTimeHours * 3600) / 3)), 4 * 3600);
  return {
    event: {
      ...match,
      id: `test-${match.id}-${Math.floor(nowMs / 1000)}`,
    },
    secondsRemaining: simSeconds,
    leadTimeHours,
    severity: simSeconds <= 6 * 3600 ? 'imminent' : 'approaching',
    dismissed: false,
    isTest: true,
  };
}
