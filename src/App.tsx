import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { LunarAlertToast } from './components/LunarAlertToast.tsx';
import { LunarAlertsPopover } from './components/LunarAlertsPopover.tsx';
import { Sidebar, type PageId } from './components/Sidebar.tsx';
import { TopBar } from './components/TopBar.tsx';
import {
  createTestLunarAlert,
  evaluateApproachingLunarAlerts,
} from './engine/astronomy.ts';
import { auth, googleProvider } from './lib/firebase.ts';
import { BacktestingPage } from './pages/BacktestingPage.tsx';
import { DataCentrePage } from './pages/DataCentrePage.tsx';
import { LunarCalendarPage } from './pages/LunarCalendarPage.tsx';
import { MarketExplorerPage } from './pages/MarketExplorerPage.tsx';
import { OverviewPage } from './pages/OverviewPage.tsx';
import { SettingsPage } from './pages/SettingsPage.tsx';
import { StatisticsPage } from './pages/StatisticsPage.tsx';
import {
  executeBacktest,
  fetchDataStatus,
  fetchLunarSnapshot,
  refreshMarketData,
} from './services/apiClient.ts';
import {
  loadLunarAlertConfig,
  loadResearchRuns,
  loadUserPreferences,
  saveLunarAlertConfig,
  saveUserPreferences,
} from './services/firestoreService.ts';
import {
  dispatchBrowserNotification,
  getBrowserNotificationPermission,
  loadLocalLunarAlertConfig,
  playAlertChime,
  requestBrowserNotificationPermission,
  saveLocalLunarAlertConfig,
  type BrowserNotificationPermission,
} from './services/notificationService.ts';
import {
  DEFAULT_ICT_PARAMS,
  type BacktestConfig,
  type BacktestResult,
  type DataSourceMetadata,
  type LunarAlertConfig,
  type LunarPhaseName,
  type LunarSnapshot,
  type SavedResearchRun,
  type Timeframe,
  type TriggeredLunarAlert,
  type UserSettings,
  type WindowHours,
} from './shared/types.ts';

function ResearchTerminal() {
  const [activePage, setActivePage] = useState<PageId>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(false);

  const [settings, setSettings] = useState<UserSettings>({
    timezone: 'Africa/Johannesburg',
    defaultWindowHours: 48,
    ictParams: { ...DEFAULT_ICT_PARAMS },
  });

  const [snapshot, setSnapshot] = useState<LunarSnapshot | null>(null);
  const [dataSources, setDataSources] = useState<DataSourceMetadata[]>([]);
  const [refreshingData, setRefreshingData] = useState<boolean>(false);

  const [backtestResult, setBacktestResult] = useState<BacktestResult | null>(null);
  const [backtestLoading, setBacktestLoading] = useState<boolean>(false);
  const [backtestError, setBacktestError] = useState<string | null>(null);

  const [savedRuns, setSavedRuns] = useState<SavedResearchRun[]>([]);

  // Market Explorer focused coordinates (updated when jumping from Calendar / Backtesting / Overview)
  const [explorerTimeframe, setExplorerTimeframe] = useState<Timeframe>('D1');
  const [explorerFocusTime, setExplorerFocusTime] = useState<number | null>(null);
  const [explorerFocusPhase, setExplorerFocusPhase] = useState<LunarPhaseName | null>(null);

  // Calendar window selector
  const [calendarWindowHours, setCalendarWindowHours] = useState<WindowHours>(48);

  // Real-time system-clock notification state
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [alertConfig, setAlertConfig] = useState<LunarAlertConfig>(() =>
    loadLocalLunarAlertConfig()
  );
  const [browserPermission, setBrowserPermission] = useState<BrowserNotificationPermission>(() =>
    getBrowserNotificationPermission()
  );
  const [activeToastAlert, setActiveToastAlert] = useState<TriggeredLunarAlert | null>(null);
  const notifiedEventsRef = useRef<Set<string>>(new Set());

  const runDefaultBacktest = useCallback(
    async (ictParams = settings.ictParams, windowHours = settings.defaultWindowHours) => {
      setBacktestLoading(true);
      setBacktestError(null);
      try {
        const res = await executeBacktest({
          title: '10Y XAUUSD Full Lunar Cycle',
          phases: ['New Moon', 'First Quarter', 'Full Moon', 'Last Quarter'],
          windowHours,
          timeframe: 'D1',
          categories: [
            'liquidity_reversals',
            'amd_continuation',
            'volatility_expansion',
            'forward_excursions',
          ],
          ictParams,
          sampleScope: 'Full',
        });
        setBacktestResult(res);
      } catch (err) {
        setBacktestError(err instanceof Error ? err.message : 'Backtest execution failed');
      } finally {
        setBacktestLoading(false);
      }
    },
    [settings.ictParams, settings.defaultWindowHours]
  );

  // Tick system clock every second for live approaching-phase evaluation
  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Initial load: ephemeris + market data status + 10Y D1 baseline backtest
  useEffect(() => {
    fetchLunarSnapshot()
      .then(setSnapshot)
      .catch((err) => console.error('Snapshot load error:', err));

    fetchDataStatus()
      .then((res) => {
        setDataSources(res.sources);
        const d1 = res.sources.find((s) => s.timeframe === 'D1');
        if (d1 && d1.candleCount > 20) {
          runDefaultBacktest(DEFAULT_ICT_PARAMS, 48);
        }
      })
      .catch((err) => console.error('Data status error:', err));
  }, [runDefaultBacktest]);

  const refreshSavedRunsForUser = useCallback(async (uid: string) => {
    try {
      const runs = await loadResearchRuns(uid);
      setSavedRuns(runs);
    } catch {
      // Logged in firestoreService
    }
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        try {
          const prefs = await loadUserPreferences(nextUser.uid);
          if (prefs) {
            setSettings(prefs);
            setCalendarWindowHours(prefs.defaultWindowHours);
          }
        } catch {
          // Keep default settings if preferences not yet saved
        }
        try {
          const remoteAlerts = await loadLunarAlertConfig(nextUser.uid);
          if (remoteAlerts) {
            setAlertConfig(remoteAlerts);
            saveLocalLunarAlertConfig(remoteAlerts);
          }
        } catch {
          // Keep local alert config if not yet saved in Firestore
        }
        await refreshSavedRunsForUser(nextUser.uid);
      } else {
        setSavedRuns([]);
      }
    });
    return () => unsub();
  }, [refreshSavedRunsForUser]);

  const alertEvaluation = useMemo(
    () => evaluateApproachingLunarAlerts(nowMs, alertConfig),
    [nowMs, alertConfig]
  );

  // Dispatch toast, optional chime, and optional browser push when an approaching phase enters lead window
  useEffect(() => {
    const undismissed = alertEvaluation.alerts.filter((a) => !a.dismissed);
    if (undismissed.length === 0) {
      setActiveToastAlert((prev) => (prev && !prev.isTest ? null : prev));
      return;
    }

    const soonest = undismissed[0];
    const dispatchKey = `${soonest.event.id}:${alertConfig.leadTimeHours}`;

    if (!notifiedEventsRef.current.has(dispatchKey)) {
      notifiedEventsRef.current.add(dispatchKey);
      setActiveToastAlert(soonest);
      if (alertConfig.soundEnabled) {
        playAlertChime();
      }
      if (alertConfig.browserNotifications) {
        dispatchBrowserNotification(soonest, settings.timezone);
      }
    } else {
      // Keep live countdown synchronized inside visible non-test toast
      setActiveToastAlert((prev) => {
        if (!prev || prev.isTest) return prev;
        const matched = undismissed.find((a) => a.event.id === prev.event.id);
        return matched ?? prev;
      });
    }
  }, [
    alertEvaluation.alerts,
    alertConfig.leadTimeHours,
    alertConfig.soundEnabled,
    alertConfig.browserNotifications,
    settings.timezone,
  ]);

  const handleUpdateAlertConfig = useCallback(
    async (next: LunarAlertConfig) => {
      setAlertConfig(next);
      saveLocalLunarAlertConfig(next);
      if (user) {
        await saveLunarAlertConfig(user.uid, next);
      }
    },
    [user]
  );

  const handleRequestBrowserPermission = useCallback(async () => {
    const perm = await requestBrowserNotificationPermission();
    setBrowserPermission(perm);
  }, []);

  const handleDismissAlert = useCallback(
    async (eventId: string, isTest?: boolean) => {
      setActiveToastAlert((prev) => (prev?.event.id === eventId ? null : prev));
      if (isTest) return;
      if (alertConfig.dismissedEventIds.includes(eventId)) return;
      const next: LunarAlertConfig = {
        ...alertConfig,
        dismissedEventIds: [...alertConfig.dismissedEventIds, eventId].slice(-50),
      };
      await handleUpdateAlertConfig(next);
    },
    [alertConfig, handleUpdateAlertConfig]
  );

  const handleClearDismissedAlerts = useCallback(async () => {
    notifiedEventsRef.current.clear();
    await handleUpdateAlertConfig({ ...alertConfig, dismissedEventIds: [] });
  }, [alertConfig, handleUpdateAlertConfig]);

  const handleTriggerTestAlert = useCallback(() => {
    const preferred = alertConfig.phases[0] ?? 'Full Moon';
    const testAlert = createTestLunarAlert(Date.now(), preferred, alertConfig.leadTimeHours);
    setActiveToastAlert(testAlert);
    if (alertConfig.soundEnabled) {
      playAlertChime();
    }
    if (alertConfig.browserNotifications) {
      dispatchBrowserNotification(testAlert, settings.timezone);
    }
  }, [alertConfig.phases, alertConfig.leadTimeHours, alertConfig.soundEnabled, alertConfig.browserNotifications, settings.timezone]);

  const handleSignIn = async () => {
    setAuthLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error('Sign-in cancelled or failed:', err);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    setAuthLoading(true);
    try {
      await signOut(auth);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRefreshData = async () => {
    setRefreshingData(true);
    try {
      const res = await refreshMarketData();
      setDataSources(res.sources);
      await runDefaultBacktest(settings.ictParams, settings.defaultWindowHours);
    } finally {
      setRefreshingData(false);
    }
  };

  const handleExecuteBacktest = async (config: BacktestConfig): Promise<BacktestResult | null> => {
    setBacktestLoading(true);
    setBacktestError(null);
    try {
      const res = await executeBacktest(config);
      setBacktestResult(res);
      return res;
    } catch (err) {
      setBacktestError(err instanceof Error ? err.message : 'Backtest execution failed');
      return null;
    } finally {
      setBacktestLoading(false);
    }
  };

  const handleInspectEventOnChart = (timestamp: number, phase?: LunarPhaseName) => {
    setExplorerFocusTime(timestamp);
    setExplorerFocusPhase(phase ?? null);
    setActivePage('explorer');
  };

  const handleUpdateSettings = async (next: UserSettings) => {
    setSettings(next);
    setCalendarWindowHours(next.defaultWindowHours);
    if (user) {
      await saveUserPreferences(user.uid, next);
    }
    await runDefaultBacktest(next.ictParams, next.defaultWindowHours);
  };

  const d1Source = dataSources.find((s) => s.timeframe === 'D1');
  const coverageSummary = d1Source
    ? `XAUUSD · ${d1Source.startDate} to ${d1Source.endDate} · ${d1Source.candleCount.toLocaleString()} D1 bars`
    : 'XAUUSD · Loading 10Y historical feed';

  const activeSnapshot = snapshot ?? alertEvaluation.snapshot;

  return (
    <div className="min-h-screen bg-[#10151D] text-[#D9DDE4] flex">
      <Sidebar
        activePage={activePage}
        onSelectPage={setActivePage}
        phaseAngleDeg={activeSnapshot.phaseAngleDeg}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          activePage={activePage}
          coverageSummary={coverageSummary}
          user={user}
          authLoading={authLoading}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          alertsControl={
            <LunarAlertsPopover
              nowMs={nowMs}
              timezone={settings.timezone}
              config={alertConfig}
              alerts={alertEvaluation.alerts}
              nextMonitoredEvent={alertEvaluation.nextMonitoredEvent}
              nextMonitoredSeconds={alertEvaluation.nextMonitoredSeconds}
              browserPermission={browserPermission}
              onUpdateConfig={handleUpdateAlertConfig}
              onRequestBrowserPermission={handleRequestBrowserPermission}
              onDismissAlert={(eventId) => handleDismissAlert(eventId)}
              onClearDismissed={handleClearDismissedAlerts}
              onTriggerTestAlert={handleTriggerTestAlert}
              onInspectChart={handleInspectEventOnChart}
              onOpenCalendar={() => setActivePage('calendar')}
            />
          }
        />

        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {activePage === 'overview' && (
            <OverviewPage
              snapshot={activeSnapshot}
              backtestResult={backtestResult}
              backtestLoading={backtestLoading}
              dataSources={dataSources}
              timezone={settings.timezone}
              onNavigate={setActivePage}
              onInspectEventOnChart={handleInspectEventOnChart}
              onRefreshData={handleRefreshData}
              refreshing={refreshingData}
            />
          )}

          {activePage === 'calendar' && (
            <LunarCalendarPage
              snapshot={activeSnapshot}
              backtestResult={backtestResult}
              timezone={settings.timezone}
              windowHours={calendarWindowHours}
              onChangeWindowHours={(w) => {
                setCalendarWindowHours(w);
                runDefaultBacktest(settings.ictParams, w);
              }}
              onInspectEventOnChart={handleInspectEventOnChart}
            />
          )}

          {activePage === 'explorer' && (
            <MarketExplorerPage
              timeframe={explorerTimeframe}
              onChangeTimeframe={setExplorerTimeframe}
              focusTimestamp={explorerFocusTime}
              focusPhase={explorerFocusPhase}
              onClearFocus={() => {
                setExplorerFocusTime(null);
                setExplorerFocusPhase(null);
              }}
              ictParams={settings.ictParams}
              timezone={settings.timezone}
              user={user}
            />
          )}

          {activePage === 'backtesting' && (
            <BacktestingPage
              ictParams={settings.ictParams}
              timezone={settings.timezone}
              lastResult={backtestResult}
              running={backtestLoading}
              runError={backtestError}
              onExecuteBacktest={handleExecuteBacktest}
              savedRuns={savedRuns}
              onRefreshSavedRuns={async () => {
                if (user) await refreshSavedRunsForUser(user.uid);
              }}
              onInspectEventOnChart={handleInspectEventOnChart}
              user={user}
            />
          )}

          {activePage === 'statistics' && (
            <StatisticsPage result={backtestResult} loading={backtestLoading} />
          )}

          {activePage === 'data' && (
            <DataCentrePage
              sources={dataSources}
              refreshing={refreshingData}
              onRefreshFeeds={handleRefreshData}
              onSourcesUpdated={(nextSources) => {
                setDataSources(nextSources);
                runDefaultBacktest(settings.ictParams, settings.defaultWindowHours);
              }}
              user={user}
            />
          )}

          {activePage === 'settings' && (
            <SettingsPage
              settings={settings}
              onUpdateSettings={handleUpdateSettings}
              alertConfig={alertConfig}
              onUpdateAlertConfig={handleUpdateAlertConfig}
              browserPermission={browserPermission}
              onRequestBrowserPermission={handleRequestBrowserPermission}
              onTriggerTestAlert={handleTriggerTestAlert}
              user={user}
            />
          )}
        </main>
      </div>

      <LunarAlertToast
        alert={activeToastAlert}
        timezone={settings.timezone}
        onDismiss={handleDismissAlert}
        onInspectChart={handleInspectEventOnChart}
        onOpenCalendar={() => setActivePage('calendar')}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ResearchTerminal />
    </ErrorBoundary>
  );
}
