import { useState } from 'react';
import { FlaskConical, Plus, Search, Settings, Trash2 } from 'lucide-react';
import { AnalyzerList } from '../components/AnalyzerList';
import { InstallButton } from '../components/InstallButton';
import { SyncStatusButton } from '../sync/SyncUi';
import { Link } from '../components/Link';
import type { Analyzer } from '../db/types';
import { useAppActions } from '../hooks/useAppActions';
import { paths, type Route } from '../hooks/useRoute';
import { bg } from '../i18n/bg';

/** Desktop navigation: analyzers, search, trash, settings. */
export function Sidebar({ analyzers, route }: { analyzers: Analyzer[]; route: Route }) {
  const { addAnalyzer } = useAppActions();
  const [reordering, setReordering] = useState(false);
  const canReorder = analyzers.length > 1;
  const activeId = route.name === 'analyzer' ? route.analyzerId : null;
  const current = (name: Route['name']) => (route.name === name ? 'page' : undefined);

  return (
    <aside className="sidebar" aria-label={bg.nav.mainNav}>
      <Link to={paths.home()} className="brand">
        <FlaskConical aria-hidden />
        <span>{bg.app.title}</span>
      </Link>
      <Link to={paths.search()} className="sidebar-search" aria-current={current('search')}>
        <Search aria-hidden />
        <span>{bg.nav.search}</span>
      </Link>
      <div className="section-head">
        <h2>{bg.analyzers.listTitle}</h2>
        {canReorder && (
          <button type="button" className="btn btn-ghost btn-sm" aria-pressed={reordering} onClick={() => setReordering((r) => !r)}>
            {reordering ? bg.analyzers.reorderDone : bg.analyzers.reorder}
          </button>
        )}
      </div>
      <div className="sidebar-list">
        <AnalyzerList analyzers={analyzers} activeId={activeId} reordering={reordering && canReorder} />
      </div>
      <button type="button" className="btn btn-primary sidebar-add" onClick={addAnalyzer}>
        <Plus aria-hidden />
        {bg.analyzers.add}
      </button>
      <nav className="sidebar-foot">
        <SyncStatusButton />
        <InstallButton className="sidebar-link sidebar-install" />
        <Link to={paths.trash()} className="sidebar-link" aria-current={current('trash')}>
          <Trash2 aria-hidden />
          {bg.nav.trash}
        </Link>
        <Link to={paths.settings()} className="sidebar-link" aria-current={current('settings')}>
          <Settings aria-hidden />
          {bg.nav.settings}
        </Link>
      </nav>
    </aside>
  );
}
