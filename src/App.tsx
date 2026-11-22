import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { Sidebar, type PageId } from './components/Sidebar.tsx';
import { TopBar } from './components/TopBar.tsx';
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
  loadResearchRuns,
  loadUserPreferences,
  saveUserPreferences,
} from './services/firestoreService.ts';
import {
  DEFAULT_ICT_PARAMS,
  type BacktestConfig,
  type BacktestResult,
  type DataSourceMetadata,
  type LunarPhaseName,
  type LunarSnapshot,
  type SavedResearchRun,
  type Timeframe,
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
        await refreshSavedRunsForUser(nextUser.uid);
      } else {
        setSavedRuns([]);
      }
    });
    return () => unsub();
  }, [refreshSavedRunsForUser]);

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

  return (
    <div className="min-h-screen bg-[#10151D] text-[#D9DDE4] flex">
      <Sidebar
        activePage={activePage}
        onSelectPage={setActivePage}
        phaseAngleDeg={snapshot?.phaseAngleDeg ?? 0}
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
        />

        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {activePage === 'overview' && (
            <OverviewPage
              snapshot={snapshot}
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
              snapshot={snapshot}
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
              user={user}
            />
          )}
        </main>
      </div>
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
