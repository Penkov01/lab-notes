import { RotateCcw, Trash2 } from 'lucide-react';
import { useConfirm } from '../components/Confirm';
import { useToast } from '../components/Toast';
import { Loading, TopBar } from '../components/TopBar';
import * as repo from '../db/repo';
import { useLive } from '../hooks/useLive';
import { bg } from '../i18n/bg';
import { formatDate } from '../lib/format';

const nameOf = (item: repo.TrashItem) => repo.trashRecord(item).name || bg.trash.untitled;

function describe(item: repo.TrashItem): string {
  switch (item.kind) {
    case 'analyzer':
      return bg.trash.kindAnalyzer(item.tabCount, item.fileCount);
    case 'tab':
      return bg.trash.kindTab(item.analyzerName, item.fileCount);
    case 'attachment':
      return bg.trash.kindAttachment(item.tabName, item.analyzerName);
  }
}

export function TrashScreen({ isDesktop }: { isDesktop: boolean }) {
  const items = useLive(() => repo.listTrash(), []);
  const confirm = useConfirm();
  const toast = useToast();

  if (!items) return <Loading />;

  const restore = async (item: repo.TrashItem) => {
    if (item.kind === 'analyzer') await repo.restoreAnalyzer(item.analyzer.id);
    else if (item.kind === 'tab') await repo.restoreTab(item.tab.id);
    else await repo.restoreAttachment(item.attachment.id);
    toast({ message: bg.trash.restored(nameOf(item)) });
  };

  const forever = async (item: repo.TrashItem) => {
    const ok = await confirm({ title: bg.trash.confirmForeverTitle, body: bg.trash.confirmForeverBody(nameOf(item)) });
    if (!ok) return;
    await repo.purgeNow(repo.trashRecord(item).id);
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
              const record = repo.trashRecord(item);
              return (
                <li key={record.id} className="trash-item">
                  <div className="trash-text">
                    <span className="trash-name">{nameOf(item)}</span>
                    <span className="muted small">{describe(item)}</span>
                    <span className="muted small">
                      {bg.trash.deletedOn(formatDate(record.deletedAt!), repo.daysLeftInTrash(record.deletedAt!))}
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
