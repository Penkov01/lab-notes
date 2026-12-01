import { Download, Upload } from 'lucide-react';
import * as repo from '../db/repo';
import { useLive } from '../hooks/useLive';
import { bg } from '../i18n/bg';
import { formatDateTime } from '../lib/format';
import { useBackup } from './BackupProvider';
import { isBackupOverdue } from './reminder';

/** Settings card: last backup, export, restore. */
export function BackupCard() {
  const { busy, exportNow, chooseRestoreFile } = useBackup();
  const info = useLive(async () => {
    const [state, first, sync] = await Promise.all([repo.getBackupState(), repo.firstDataAt(), repo.getMeta<{ lastSyncAt: number | null }>('syncMeta')]);
    return {
      last: state.lastBackupAt,
      overdue: isBackupOverdue({ lastBackupAt: state.lastBackupAt, lastSyncAt: sync?.lastSyncAt ?? null, firstDataAt: first, now: Date.now() }),
    };
  }, []);

  return (
    <section className="card" aria-labelledby="set-backup">
      <h2 id="set-backup">{bg.backup.title}</h2>
      <p className="hint">{bg.backup.hint}</p>
      {info && (
        <p className={info.overdue ? 'warning-text' : 'muted small'} data-testid="last-backup">
          {info.last ? bg.backup.last(formatDateTime(info.last)) : bg.backup.never}
        </p>
      )}
      <div className="row-actions">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void exportNow()}>
          <Download aria-hidden />
          {bg.backup.export}
        </button>
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={chooseRestoreFile}>
          <Upload aria-hidden />
          {bg.backup.restore}
        </button>
      </div>
      <p className="hint small restore-hint">{bg.backup.restoreHint}</p>
    </section>
  );
}
