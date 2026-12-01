import { lazy, Suspense, useEffect, useState, type CSSProperties } from 'react';
import { ArrowLeft, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { Attachments } from '../attachments/Attachments';
import { useConfirm } from '../components/Confirm';
import { HistoryButton } from '../components/HistoryDialog';
import { Link } from '../components/Link';
import { TabBar, tabColorStyle } from '../components/TabBar';
import { TabForm } from '../components/TabForm';
import { TabManager } from '../components/TabManager';
import { useToast } from '../components/Toast';
import { Loading, TopBar } from '../components/TopBar';
import * as repo from '../db/repo';
import { useAppActions } from '../hooks/useAppActions';
import { useLive } from '../hooks/useLive';
import { goBack, navigate, parseHash, paths } from '../hooks/useRoute';
import { bg } from '../i18n/bg';
import { readableTextColor } from '../lib/color';
import { formatDateTime } from '../lib/format';
import { lastTab } from '../lib/uiState';

// The editor (TipTap) is loaded on demand.
const NoteEditor = lazy(() => import('../editor/NoteEditor'));

interface AnalyzerScreenProps {
  analyzerId: string;
  tabId: string | null;
  isDesktop: boolean;
}

export function AnalyzerScreen({ analyzerId, tabId, isDesktop }: AnalyzerScreenProps) {
  const data = useLive(async () => {
    const [analyzer, tabs] = await Promise.all([repo.getAnalyzer(analyzerId), repo.listTabs(analyzerId)]);
    return { analyzer, tabs };
  }, [analyzerId]);
  const { editAnalyzer } = useAppActions();
  const confirm = useConfirm();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const [managing, setManaging] = useState(false);

  const loaded = data !== undefined;
  const tabs = data?.tabs ?? [];
  const fallback = tabs.find((t) => t.id === lastTab.get(analyzerId)) ?? tabs[0] ?? null;
  const active = tabId ? (tabs.find((t) => t.id === tabId) ?? null) : fallback;
  const activeId = active?.id ?? null;
  const fallbackId = fallback?.id ?? null;

  // Keep the URL pointing at an existing tab, and remember the open tab for next time.
  useEffect(() => {
    if (!loaded) return;
    if (!tabId) {
      if (fallbackId) navigate(paths.tab(analyzerId, fallbackId), { replace: true });
      return;
    }
    if (activeId) {
      lastTab.set(analyzerId, activeId);
      return;
    }
    // The URL names a tab that is not in the list: it was either just created (the list
    // will refresh) or deleted. Only redirect when the database confirms it is gone.
    let cancelled = false;
    void repo.getTab(tabId).then((t) => {
      if (cancelled || (t && t.deletedAt === null && t.analyzerId === analyzerId)) return;
      navigate(fallbackId ? paths.tab(analyzerId, fallbackId) : paths.analyzer(analyzerId), { replace: true });
    });
    return () => {
      cancelled = true;
    };
  }, [loaded, analyzerId, tabId, activeId, fallbackId]);

  if (!data) return <Loading />;
  const { analyzer } = data;

  if (!analyzer || analyzer.deletedAt !== null) {
    return (
      <>
        <TopBar back={!isDesktop} title={bg.app.title} />
        <div className="screen">
          <p className="muted">{bg.analyzers.notFound}</p>
          <Link to={paths.home()} className="btn btn-secondary">
            {bg.nav.home}
          </Link>
        </div>
      </>
    );
  }

  const remove = async () => {
    const ok = await confirm({
      title: bg.analyzers.confirmDeleteTitle,
      body: bg.analyzers.confirmDeleteBody(analyzer.name),
    });
    if (!ok) return;
    await repo.deleteAnalyzer(analyzer.id);
    // Leave the deleted analyzer, unless the user has already gone somewhere else.
    const route = parseHash(window.location.hash);
    if (route.name === 'analyzer' && route.analyzerId === analyzer.id) navigate(paths.home(), { replace: true });
    toast({
      message: bg.analyzers.deleted(analyzer.name),
      action: { label: bg.common.undo, onClick: () => void repo.restoreAnalyzer(analyzer.id) },
    });
  };

  const headerStyle = {
    '--a-color': analyzer.color,
    '--a-text': readableTextColor(analyzer.color),
  } as CSSProperties;

  return (
    <div className="analyzer-screen">
      <header className="analyzer-header" style={headerStyle}>
        {!isDesktop && (
          <button type="button" className="icon-btn" onClick={() => goBack()} aria-label={bg.nav.back}>
            <ArrowLeft aria-hidden />
          </button>
        )}
        <div className="analyzer-heading">
          <h1>{analyzer.name}</h1>
          {analyzer.model && <p className="analyzer-sub">{analyzer.model}</p>}
        </div>
        <div className="analyzer-actions">
          {!isDesktop && (
            <Link to={paths.search()} className="icon-btn" aria-label={bg.nav.search} title={bg.nav.search}>
              <Search aria-hidden />
            </Link>
          )}
          <button type="button" className="icon-btn" onClick={() => editAnalyzer(analyzer)} aria-label={bg.analyzers.edit} title={bg.analyzers.edit}>
            <Pencil aria-hidden />
          </button>
          <button type="button" className="icon-btn" onClick={() => void remove()} aria-label={bg.analyzers.delete} title={bg.analyzers.delete}>
            <Trash2 aria-hidden />
          </button>
        </div>
      </header>
      {analyzer.description && <p className="analyzer-description">{analyzer.description}</p>}

      <TabBar
        analyzerId={analyzer.id}
        tabs={tabs}
        activeId={activeId}
        onAdd={() => setAdding(true)}
        onManage={() => setManaging(true)}
      />

      {active ? (
        <section className="tab-panel" aria-labelledby="tab-title" style={tabColorStyle(active.color)}>
          <div className="tab-panel-head">
            <h2 id="tab-title">{active.name}</h2>
            <p className="muted small" data-testid="last-change">
              {active.contentUpdatedAt ? bg.tabs.lastChange(formatDateTime(active.contentUpdatedAt)) : bg.tabs.neverEdited}
            </p>
            <HistoryButton tab={active} />
          </div>
          <Attachments key={`files-${active.id}`} tab={active} />
          <Suspense fallback={<div className="editor-loading">{bg.editor.loading}</div>}>
            <NoteEditor key={active.id} tab={active} />
          </Suspense>
        </section>
      ) : tabs.length === 0 ? (
        <div className="screen">
          <p className="muted">{bg.tabs.none}</p>
          <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>
            <Plus aria-hidden />
            {bg.tabs.add}
          </button>
        </div>
      ) : null}

      <TabForm
        open={adding}
        showScope
        onClose={() => setAdding(false)}
        onSubmit={async (input, scope) => {
          const created = await repo.createTab(analyzer.id, input, scope);
          setAdding(false);
          navigate(paths.tab(analyzer.id, created[0].id), { replace: true });
          const name = input.name.trim();
          toast({ message: scope === 'all' ? bg.tabs.addedAll(name, created.length) : bg.tabs.addedOne(name) });
        }}
      />
      <TabManager open={managing} tabs={tabs} onClose={() => setManaging(false)} />
    </div>
  );
}
