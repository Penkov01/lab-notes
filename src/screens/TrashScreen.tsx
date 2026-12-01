import { RotateCcw, Trash2 } from 'lucide-react';
import { useConfirm } from '../components/Confirm';
import { useToast } from '../components/Toast';
import { Loading, TopBar } from '../components/TopBar';
import * as repo from '../db/repo';
import { useLive } from '../hooks/useLive';
import { bg } from '../i18n/bg';
import { formatDate } from '../lib/format';

export function TrashScreen({ isDesktop }: { isDesktop: boolean }) {
  const items = useLive(() => repo.listTrash(), []);
  const confirm = useConfirm();
  const toast = useToast();

  if (!items) return <Loading />;

  const nameOf = (item: repo.TrashItem) =>
    (item.kind === 'analyzer' ? item.analyzer.name : item.tab.name) || bg.trash.untitled;

  const restore = async (item: repo.TrashItem) => {
    if (item.kind === 'analyzer') await repo.restoreAnalyzer(item.analyzer.id);
    else await repo.restoreTab(item.tab.id);
    toast({ message: bg.trash.restored(nameOf(item)) });
  };

  const forever = async (item: repo.TrashItem) => {
    const ok = await confirm({ title: bg.trash.confirmForeverTitle, body: bg.trash.confirmForeverBody(nameOf(item)) });
    if (!ok) return;
    await repo.purgeNow(item.kind === 'analyzer' ? item.analyzer.id : item.tab.id);
    toast({ message: bg.trash.purged });
  };

  const emptyAll = async () => {
    const ok = await confirm({ title: bg.trash.confirmEmptyTitle, body: bg.trash.confirmEmptyBody });
    if (!ok) return;
    await repo.emptyTrash();
    toast({ message: bg.trash.purged });
  };

  return (
    <>
      <TopBar
        back={!isDesktop}
        title={bg.trash.title}
        actions={
          items.length > 0 && (
            <button type="button" className="btn btn-ghost btn-sm btn-danger-text" onClick={() => void emptyAll()}>
              {bg.trash.emptyTrash}
            </button>
          )
        }
      />
      <div className="screen">
        <p className="hint">{bg.trash.info}</p>
        {items.length === 0 ? (
          <p className="muted">{bg.trash.empty}</p>
        ) : (
          <ul className="trash-list">
            {items.map((item) => {
              const id = item.kind === 'analyzer' ? item.analyzer.id : item.tab.id;
              const deletedAt = item.kind === 'analyzer' ? item.analyzer.deletedAt! : item.tab.deletedAt!;
              return (
                <li key={id} className="trash-item">
                  <div className="trash-text">
                    <span className="trash-name">{nameOf(item)}</span>
                    <span className="muted small">
                      {item.kind === 'analyzer' ? bg.trash.kindAnalyzer(item.tabCount) : bg.trash.kindTab(item.analyzerName)}
                    </span>
                    <span className="muted small">
                      {bg.trash.deletedOn(formatDate(deletedAt), repo.daysLeftInTrash(deletedAt))}
                    </span>
                  </div>
                  <div className="trash-actions">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => void restore(item)}>
                      <RotateCcw aria-hidden />
                      {bg.common.restore}
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm btn-danger-text" onClick={() => void forever(item)}>
                      <Trash2 aria-hidden />
                      {bg.trash.deleteForever}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}
