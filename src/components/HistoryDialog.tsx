import { useState } from 'react';
import { History } from 'lucide-react';
import * as repo from '../db/repo';
import type { Tab } from '../db/types';
import { bg } from '../i18n/bg';
import { formatDateTime } from '../lib/format';
import { useConfirm } from './Confirm';
import { Dialog, DialogBody, DialogFooter } from './Dialog';
import { useToast } from './Toast';

/** "Предишни версии" of a tab: versions kept when the same note was changed on two devices. */
export function HistoryButton({ tab }: { tab: Tab }) {
  const [open, setOpen] = useState(false);
  const confirm = useConfirm();
  const toast = useToast();
  const versions = tab.history ?? [];
  if (versions.length === 0) return null;

  const restore = async (v: (typeof versions)[number]) => {
    const ok = await confirm({
      title: bg.history.restoreTitle,
      body: bg.history.restoreBody,
      confirmLabel: bg.history.restoreConfirm,
      danger: false,
    });
    if (!ok) return;
    await repo.restoreTabVersion(tab.id, v.keptAt, v.contentUpdatedAt);
    setOpen(false);
    toast({ message: bg.history.restored });
  };

  return (
    <>
      <button type="button" className="btn btn-ghost btn-sm history-btn" onClick={() => setOpen(true)}>
        <History aria-hidden />
        {bg.history.button(versions.length)}
      </button>
      <Dialog open={open} title={bg.history.title} onClose={() => setOpen(false)} wide>
        <DialogBody>
          <p className="hint">{bg.history.hint}</p>
          <ul className="history-list">
            {versions.map((v) => (
              <li key={`${v.contentUpdatedAt}-${v.keptAt}`} className="history-item">
                <p className="history-date">{bg.history.version(formatDateTime(v.contentUpdatedAt))}</p>
                <p className="history-text">{v.text.trim() || bg.history.empty}</p>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => void restore(v)}>
                  {bg.history.restore}
                </button>
              </li>
            ))}
          </ul>
        </DialogBody>
        <DialogFooter>
          <button type="button" className="btn btn-primary" onClick={() => setOpen(false)}>
            {bg.common.done}
          </button>
        </DialogFooter>
      </Dialog>
    </>
  );
}
