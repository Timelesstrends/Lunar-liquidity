import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase.ts';
import {
  DEFAULT_LUNAR_ALERT_CONFIG,
  type BacktestResult,
  type DataSourceMetadata,
  type EventObservationNote,
  type LeadTimeHours,
  type LunarAlertConfig,
  type LunarPhaseName,
  type SavedResearchRun,
  type Timeframe,
  type UserSettings,
} from '../shared/types.ts';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function timestampToIso(val: unknown): string {
  if (val && typeof val === 'object' && 'toDate' in val && typeof (val as Timestamp).toDate === 'function') {
    return (val as Timestamp).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

export async function loadUserPreferences(userId: string): Promise<UserSettings | null> {
  const path = `users/${userId}/preferences/default`;
  try {
    const snap = await getDoc(doc(db, 'users', userId, 'preferences', 'default'));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      timezone: d.timezone,
      defaultWindowHours: d.defaultWindowHours,
      ictParams: {
        swingLookback: d.swingLookback,
        atrPeriod: d.atrPeriod,
        displacementAtrMult: d.displacementAtrMult,
        fvgMinAtrRatio: d.fvgMinAtrRatio,
        amdMaxAccumRangePct: d.amdMaxAccumRangePct,
        inSampleRatio: d.inSampleRatio,
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserPreferences(userId: string, settings: UserSettings): Promise<void> {
  const path = `users/${userId}/preferences/default`;
  const ref = doc(db, 'users', userId, 'preferences', 'default');
  try {
    const existing = await getDoc(ref);
    const payload = {
      userId,
      timezone: settings.timezone,
      defaultWindowHours: settings.defaultWindowHours,
      swingLookback: settings.ictParams.swingLookback,
      atrPeriod: settings.ictParams.atrPeriod,
      displacementAtrMult: settings.ictParams.displacementAtrMult,
      fvgMinAtrRatio: settings.ictParams.fvgMinAtrRatio,
      amdMaxAccumRangePct: settings.ictParams.amdMaxAccumRangePct,
      inSampleRatio: settings.ictParams.inSampleRatio,
      updatedAt: serverTimestamp(),
    };
    if (existing.exists()) {
      await updateDoc(ref, {
        timezone: payload.timezone,
        defaultWindowHours: payload.defaultWindowHours,
        swingLookback: payload.swingLookback,
        atrPeriod: payload.atrPeriod,
        displacementAtrMult: payload.displacementAtrMult,
        fvgMinAtrRatio: payload.fvgMinAtrRatio,
        amdMaxAccumRangePct: payload.amdMaxAccumRangePct,
        inSampleRatio: payload.inSampleRatio,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

const VALID_PHASES: LunarPhaseName[] = ['New Moon', 'First Quarter', 'Full Moon', 'Last Quarter'];
const VALID_LEAD_HOURS: LeadTimeHours[] = [1, 6, 12, 24, 48, 72];

export function sanitizeLunarAlertConfig(raw: Partial<LunarAlertConfig>): LunarAlertConfig {
  const phases = Array.isArray(raw.phases)
    ? Array.from(new Set(raw.phases.filter((p): p is LunarPhaseName => VALID_PHASES.includes(p))))
        .slice(0, 4)
    : DEFAULT_LUNAR_ALERT_CONFIG.phases;

  const leadTimeHours = VALID_LEAD_HOURS.includes(raw.leadTimeHours as LeadTimeHours)
    ? (raw.leadTimeHours as LeadTimeHours)
    : DEFAULT_LUNAR_ALERT_CONFIG.leadTimeHours;

  const dismissedEventIds = Array.isArray(raw.dismissedEventIds)
    ? Array.from(
        new Set(
          raw.dismissedEventIds
            .filter((id): id is string => typeof id === 'string')
            .map((id) => id.trim().slice(0, 80))
            .filter((id) => id.length >= 1)
        )
      ).slice(-50)
    : [];

  return {
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : DEFAULT_LUNAR_ALERT_CONFIG.enabled,
    phases,
    leadTimeHours,
    browserNotifications:
      typeof raw.browserNotifications === 'boolean'
        ? raw.browserNotifications
        : DEFAULT_LUNAR_ALERT_CONFIG.browserNotifications,
    soundEnabled:
      typeof raw.soundEnabled === 'boolean'
        ? raw.soundEnabled
        : DEFAULT_LUNAR_ALERT_CONFIG.soundEnabled,
    dismissedEventIds,
  };
}

export async function loadLunarAlertConfig(userId: string): Promise<LunarAlertConfig | null> {
  const path = `users/${userId}/alertConfigs/default`;
  try {
    const snap = await getDoc(doc(db, 'users', userId, 'alertConfigs', 'default'));
    if (!snap.exists()) return null;
    const d = snap.data();
    return sanitizeLunarAlertConfig({
      enabled: d.enabled,
      phases: d.phases,
      leadTimeHours: d.leadTimeHours,
      browserNotifications: d.browserNotifications,
      soundEnabled: d.soundEnabled,
      dismissedEventIds: d.dismissedEventIds,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveLunarAlertConfig(
  userId: string,
  config: LunarAlertConfig
): Promise<void> {
  const path = `users/${userId}/alertConfigs/default`;
  const ref = doc(db, 'users', userId, 'alertConfigs', 'default');
  const clean = sanitizeLunarAlertConfig(config);

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        enabled: clean.enabled,
        phases: clean.phases,
        leadTimeHours: clean.leadTimeHours,
        browserNotifications: clean.browserNotifications,
        soundEnabled: clean.soundEnabled,
        dismissedEventIds: clean.dismissedEventIds,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        userId,
        enabled: clean.enabled,
        phases: clean.phases,
        leadTimeHours: clean.leadTimeHours,
        browserNotifications: clean.browserNotifications,
        soundEnabled: clean.soundEnabled,
        dismissedEventIds: clean.dismissedEventIds,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadResearchRuns(userId: string): Promise<SavedResearchRun[]> {
  const path = `users/${userId}/researchRuns`;
  try {
    const q = query(
      collection(db, 'users', userId, 'researchRuns'),
      where('userId', '==', userId),
      orderBy('createdAt', 'desc')
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        userId: d.userId,
        title: d.title,
        instrument: 'XAUUSD',
        timeframe: d.timeframe,
        windowHours: d.windowHours,
        phases: d.phases,
        sampleScope: d.sampleScope ?? 'Full',
        dataSourceName: d.dataSourceName,
        algorithmVersion: d.algorithmVersion,
        periodStart: d.periodStart,
        periodEnd: d.periodEnd,
        observationCount: d.observationCount,
        bullishPct: d.bullishPct,
        bearishPct:
          typeof d.bearishPct === 'number'
            ? d.bearishPct
            : Number(Math.max(0, 100 - (d.bullishPct ?? 0)).toFixed(2)),
        avgReturnPct: d.avgReturnPct,
        sweepFreqPct: d.sweepFreqPct,
        reversalAfterSweepPct: d.reversalAfterSweepPct,
        continuationAfterDispPct: d.continuationAfterDispPct,
        amdCompletionPct: d.amdCompletionPct,
        pValue: d.pValue,
        permutationPValue: typeof d.permutationPValue === 'number' ? d.permutationPValue : d.pValue ?? 1,
        createdAt: timestampToIso(d.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveResearchRun(
  userId: string,
  title: string,
  result: BacktestResult
): Promise<string> {
  const runId = `run_${Date.now()}`;
  const path = `users/${userId}/researchRuns/${runId}`;
  const s = result.overallSummary;
  const clampPct = (v: number | null) =>
    v !== null && Number.isFinite(v) ? Math.min(100, Math.max(0, Number(v.toFixed(2)))) : 0;

  try {
    await setDoc(doc(db, 'users', userId, 'researchRuns', runId), {
      userId,
      title: (title.trim() || `XAUUSD ${result.config.timeframe} ±${result.config.windowHours}h`).slice(0, 160),
      instrument: 'XAUUSD',
      timeframe: result.config.timeframe,
      windowHours: result.config.windowHours,
      phases: result.config.phases.slice(0, 4),
      sampleScope: result.config.sampleScope,
      dataSourceName: result.dataSourceName.slice(0, 120),
      algorithmVersion: result.algorithmVersion.slice(0, 32),
      periodStart: result.periodStart.slice(0, 40),
      periodEnd: result.periodEnd.slice(0, 40),
      observationCount: Math.min(10000, Math.max(0, s.observationCount)),
      bullishPct: clampPct(s.bullishPct),
      bearishPct: clampPct(s.bearishPct),
      avgReturnPct:
        s.avgReturnPct !== null && Number.isFinite(s.avgReturnPct)
          ? Math.min(100, Math.max(-100, Number(s.avgReturnPct.toFixed(3))))
          : 0,
      sweepFreqPct: clampPct(s.sweepFreqPct),
      reversalAfterSweepPct: clampPct(s.reversalAfterSweepPct),
      continuationAfterDispPct: clampPct(s.continuationAfterDispPct),
      amdCompletionPct: clampPct(s.amdCompletionPct),
      pValue:
        s.returnPValue !== null && Number.isFinite(s.returnPValue)
          ? Math.min(1, Math.max(0, s.returnPValue))
          : 1,
      permutationPValue:
        s.permutationPValue !== null && Number.isFinite(s.permutationPValue)
          ? Math.min(1, Math.max(0, s.permutationPValue))
          : 1,
      createdAt: serverTimestamp(),
    });
    return runId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteResearchRun(userId: string, runId: string): Promise<void> {
  const path = `users/${userId}/researchRuns/${runId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'researchRuns', runId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadEventObservations(userId: string): Promise<EventObservationNote[]> {
  const path = `users/${userId}/observations`;
  try {
    const q = query(
      collection(db, 'users', userId, 'observations'),
      where('userId', '==', userId),
      orderBy('updatedAt', 'desc')
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        id: docSnap.id,
        userId: d.userId,
        eventKey: d.eventKey,
        phaseType: d.phaseType,
        eventTimestamp: d.eventTimestamp,
        timeframe: d.timeframe,
        classification: d.classification,
        note: d.note,
        createdAt: timestampToIso(d.createdAt),
        updatedAt: timestampToIso(d.updatedAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveEventObservation(
  userId: string,
  params: {
    eventKey: string;
    phaseType: LunarPhaseName;
    eventTimestamp: string;
    timeframe: Timeframe;
    classification: EventObservationNote['classification'];
    note: string;
  }
): Promise<string> {
  const obsId = params.eventKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);
  const path = `users/${userId}/observations/${obsId}`;
  const ref = doc(db, 'users', userId, 'observations', obsId);

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        classification: params.classification,
        note: params.note.trim().slice(0, 2000),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        userId,
        eventKey: obsId,
        phaseType: params.phaseType,
        eventTimestamp: params.eventTimestamp.slice(0, 40),
        timeframe: params.timeframe,
        classification: params.classification,
        note: params.note.trim().slice(0, 2000),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return obsId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteEventObservation(userId: string, obsId: string): Promise<void> {
  const path = `users/${userId}/observations/${obsId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'observations', obsId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function logDataSourceImport(
  userId: string,
  meta: DataSourceMetadata
): Promise<string> {
  const logId = `src_${meta.timeframe}_${Date.now()}`;
  const path = `users/${userId}/dataSourceLogs/${logId}`;
  try {
    await setDoc(doc(db, 'users', userId, 'dataSourceLogs', logId), {
      userId,
      sourceName: meta.sourceName.slice(0, 120),
      provider: meta.provider.slice(0, 80),
      timeframe: meta.timeframe,
      candleCount: Math.max(0, meta.candleCount),
      missingCount: Math.max(0, meta.missingCount),
      duplicateCount: Math.max(0, meta.duplicateCount),
      startDate: meta.startDate.slice(0, 40),
      endDate: meta.endDate.slice(0, 40),
      status: meta.status,
      createdAt: serverTimestamp(),
    });
    return logId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
