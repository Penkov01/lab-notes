import { useEffect, useMemo, useState } from 'react';
import { BackupProvider } from './backup/BackupProvider';
import { AnalyzerForm } from './components/AnalyzerForm';
import { ConfirmProvider } from './components/Confirm';
import { EmptyState } from './components/EmptyState';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider, useToast } from './components/Toast';
import { PwaStatus } from './components/PwaStatus';
import { syncManager } from './sync/manager';
import { SyncBanner, SyncNotices } from './sync/SyncUi';
import { Loading } from './components/TopBar';
import { getDB, onDatabaseBlocking } from './db/db';
import * as repo from './db/repo';
import type { Analyzer, AnalyzerInput } from './db/types';
import { AppActionsContext, type AppActions } from './hooks/useAppActions';
import { useLive } from './hooks/useLive';
import { DESKTOP_QUERY, useMediaQuery } from './hooks/useMediaQuery';
import { navigate, paths, useRoute } from './hooks/useRoute';
import { useTheme } from './hooks/useTheme';
import { bg } from './i18n/bg';
import { PALETTE } from './lib/color';
import { requestPersistentStorage } from './lib/storage';
import { AnalyzerScreen } from './screens/AnalyzerScreen';
import { HomeScreen } from './screens/HomeScreen';
import { SearchScreen } from './screens/SearchScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { Sidebar } from './screens/Sidebar';
import { TrashScreen } from './screens/TrashScreen';

export function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <ConfirmProvider>
          <BackupProvider>
            <Shell />
          </BackupProvider>
        </ConfirmProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}

function Shell() {
  useTheme();
  const route = useRoute();
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const analyzers = useLive(() => repo.listAnalyzers(), []);
  const toast = useToast();
  const [form, setForm] = useState<{ analyzer?: Analyzer } | null>(null);
  const [dbFailed, setDbFailed] = useState(false);

  useEffect(() => {
    getDB().then(
      () => {
        void requestPersistentStorage();
        repo.purgeExpired().catch((err: unknown) => console.error(err));
        syncManager.start().catch((err: unknown) => console.error(err));
      },
      (err: unknown) => {
        console.error(err);
        setDbFailed(true);
      },
    );
    onDatabaseBlocking(() =>
      toast({
        message: bg.app.dbBlocked,
        duration: Infinity,
        action: { label: bg.app.reload, onClick: () => window.location.reload() },
      }),
    );
  }, [toast]);

  const actions = useMemo<AppActions>(
    () => ({
      addAnalyzer: () => setForm({}),
      editAnalyzer: (analyzer) => setForm({ analyzer }),
      loadSample: async () => {
        const a = await repo.createSampleAnalyzer();
        navigate(paths.analyzer(a.id));
      },
    }),
    [],
  );

  const submitForm = async (input: AnalyzerInput) => {
    const editing = form?.analyzer;
    if (editing) {
      await repo.updateAnalyzer(editing.id, input);
      setForm(null);
      return;
    }
    const a = await repo.createAnalyzer(input);
    setForm(null);
    navigate(paths.analyzer(a.id));
    toast({ message: bg.analyzers.created(a.name) });
  };

  if (dbFailed) {
    return (
      <div className="fatal">
        <h1>{bg.app.errorTitle}</h1>
        <p>{bg.app.dbError}</p>
      </div>
    );
  }
  if (!analyzers) return <Loading />;

  let screen;
  switch (route.name) {
    case 'analyzer':
      screen = <AnalyzerScreen key={route.analyzerId} analyzerId={route.analyzerId} tabId={route.tabId} isDesktop={isDesktop} />;
      break;
    case 'search':
      screen = <SearchScreen q={route.q} isDesktop={isDesktop} />;
      break;
    case 'settings':
      screen = <SettingsScreen isDesktop={isDesktop} />;
      break;
    case 'trash':
      screen = <TrashScreen isDesktop={isDesktop} />;
      break;
    default:
      screen = isDesktop ? (
        analyzers.length === 0 ? (
          <EmptyState onAdd={actions.addAnalyzer} onLoadSample={() => void actions.loadSample()} />
        ) : (
          <div className="welcome">
            <p className="muted">{bg.analyzers.selectHint}</p>
          </div>
        )
      ) : (
        <HomeScreen analyzers={analyzers} />
      );
  }

  return (
    <AppActionsContext.Provider value={actions}>
      <PwaStatus />
      <SyncNotices />
      {isDesktop ? (
        <div className="layout layout-desktop">
          <Sidebar analyzers={analyzers} route={route} />
          <main className="main">
            <SyncBanner />
            {screen}
          </main>
        </div>
      ) : (
        <main className="layout layout-mobile">
          <SyncBanner />
          {screen}
        </main>
      )}
      <AnalyzerForm
        open={form !== null}
        analyzer={form?.analyzer}
        defaultColor={PALETTE[analyzers.length % PALETTE.length].hex}
        onClose={() => setForm(null)}
        onSubmit={submitForm}
      />
    </AppActionsContext.Provider>
  );
}
