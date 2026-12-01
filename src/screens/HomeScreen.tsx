import { useState } from 'react';
import { Plus, Search, Settings, Trash2 } from 'lucide-react';
import { AnalyzerList } from '../components/AnalyzerList';
import { EmptyState } from '../components/EmptyState';
import { InstallCard } from '../components/InstallButton';
import { SyncStatusButton } from '../sync/SyncUi';
import { Link } from '../components/Link';
import { TopBar } from '../components/TopBar';
import type { Analyzer } from '../db/types';
import { useAppActions } from '../hooks/useAppActions';
import { paths } from '../hooks/useRoute';
import { bg } from '../i18n/bg';

/** Phone start screen: list of analyzers. */
export function HomeScreen({ analyzers }: { analyzers: Analyzer[] }) {
  const { addAnalyzer, loadSample } = useAppActions();
  const [reordering, setReordering] = useState(false);
  const canReorder = analyzers.length > 1;

  return (
    <>
      <TopBar
        title={bg.app.title}
        actions={
          <>
            <SyncStatusButton compact />
            <Link to={paths.search()} className="icon-btn" aria-label={bg.nav.search} title={bg.nav.search}>
              <Search aria-hidden />
            </Link>
            <Link to={paths.trash()} className="icon-btn" aria-label={bg.nav.trash} title={bg.nav.trash}>
              <Trash2 aria-hidden />
            </Link>
            <Link to={paths.settings()} className="icon-btn" aria-label={bg.nav.settings} title={bg.nav.settings}>
              <Settings aria-hidden />
            </Link>
          </>
        }
      />
      <div className="screen">
        <InstallCard />
        {analyzers.length === 0 ? (
          <EmptyState onAdd={addAnalyzer} onLoadSample={() => void loadSample()} />
        ) : (
          <>
            <div className="section-head">
              <h2>{bg.analyzers.listTitle}</h2>
              {canReorder && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  aria-pressed={reordering}
                  onClick={() => setReordering((r) => !r)}
                >
                  {reordering ? bg.analyzers.reorderDone : bg.analyzers.reorder}
                </button>
              )}
            </div>
            {reordering && canReorder && <p className="hint">{bg.analyzers.reorderHint}</p>}
            <AnalyzerList analyzers={analyzers} reordering={reordering && canReorder} />
          </>
        )}
      </div>
      {analyzers.length > 0 && (
        <button type="button" className="fab" onClick={addAnalyzer}>
          <Plus aria-hidden />
          <span>{bg.analyzers.add}</span>
        </button>
      )}
    </>
  );
}
