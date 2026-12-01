import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';
import { useConfirm } from '../components/Confirm';
import { useToast } from '../components/Toast';
import * as repo from '../db/repo';
import { bg } from '../i18n/bg';
import { downloadBlob, isQuotaError } from '../lib/attachments';
import { fileStamp, formatDate, formatDateTime } from '../lib/format';
import { backupReminder } from '../lib/uiState';
import { BackupError, backupFileName, createBackup, readBackup, restoreBackup } from './archive';
import { isBackupOverdue } from './reminder';

interface BackupApi {
  busy: boolean;
  exportNow: () => Promise<void>;
  /** Opens the file picker; the chosen backup is checked, confirmed and restored. */
  chooseRestoreFile: () => void;
}

const BackupContext = createContext<BackupApi>({
  busy: false,
  exportNow: async () => {},
  chooseRestoreFile: () => {},
});

export const useBackup = () => useContext(BackupContext);

const today = () => fileStamp(Date.now()).slice(0, 10);

/** Backup export/restore with progress, plus the "no backup for 14 days" reminder. */
export function BackupProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [status, setStatus] = useState<string | null>(null);
  const running = useRef(false);
  const input = useRef<HTMLInputElement>(null);

  const exportNow = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setStatus(bg.backup.exporting(0, 0));
    try {
      const at = Date.now();
      const blob = await createBackup((done, total) => setStatus(bg.backup.exporting(done, total)), at);
      downloadBlob(blob, backupFileName(at));
      await repo.markBackupDone(at);
      toast({ message: bg.backup.exported });
    } catch (err) {
      console.error(err);
      toast({ message: isQuotaError(err) ? bg.backup.noSpace : bg.backup.exportFailed, duration: 10_000 });
    } finally {
      setStatus(null);
      running.current = false;
    }
  }, [toast]);

  const restoreFile = useCallback(
    async (file: File) => {
      if (running.current) return;
      running.current = true;
      try {
        setStatus(bg.backup.reading);
        let parsed;
        try {
          parsed = await readBackup(file);
        } catch (err) {
          if (!(err instanceof BackupError)) console.error(err);
          const newer = err instanceof BackupError && err.code === 'newer';
          toast({ message: newer ? bg.backup.newer : bg.backup.invalid, duration: 10_000 });
          return;
        } finally {
          setStatus(null);
        }
        const s = parsed.summary;
        const ok = await confirm({
          title: bg.backup.confirmTitle,
          body: bg.backup.confirmBody(formatDateTime(s.exportedAt), s.analyzers, s.tabs, s.files),
          confirmLabel: bg.backup.confirm,
          danger: false,
        });
        if (!ok) return;
        setStatus(bg.backup.restoring);
        try {
          const r = await restoreBackup(parsed);
          const changed = r.analyzers + r.tabs + r.files > 0 || r.settings;
          toast({ message: changed ? bg.backup.restored(r.analyzers, r.tabs, r.files) : bg.backup.nothingNew });
          if (r.missingFiles) toast({ message: bg.backup.missingFiles(r.missingFiles), duration: 10_000 });
        } catch (err) {
          console.error(err);
          toast({ message: isQuotaError(err) ? bg.backup.noSpace : bg.backup.restoreFailed, duration: 10_000 });
        } finally {
          setStatus(null);
        }
      } finally {
        running.current = false;
      }
    },
    [confirm, toast],
  );

  // Reminder: at most once a day, when the last backup is 14+ days old.
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      Promise.all([repo.getBackupState(), repo.firstDataAt(), repo.getMeta<{ lastSyncAt: number | null }>('syncMeta')])
        .then(([state, first, sync]) => {
          if (cancelled || backupReminder.shownOn() === today()) return;
          if (!isBackupOverdue({ lastBackupAt: state.lastBackupAt, lastSyncAt: sync?.lastSyncAt ?? null, firstDataAt: first, now: Date.now() })) return;
          backupReminder.markShown(today());
          toast({
            message: bg.backup.reminder(state.lastBackupAt ? formatDate(state.lastBackupAt) : null),
            action: { label: bg.backup.reminderAction, onClick: () => void exportNow() },
            duration: 20_000,
          });
        })
        .catch((err: unknown) => console.error(err));
    }, 1500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [toast, exportNow]);

  const api = useMemo<BackupApi>(
    () => ({ busy: status !== null, exportNow, chooseRestoreFile: () => input.current?.click() }),
    [status, exportNow],
  );

  return (
    <BackupContext.Provider value={api}>
      {children}
      <input
        ref={input}
        type="file"
        accept=".zip,application/zip"
        hidden
        data-testid="restore-input"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void restoreFile(file);
        }}
      />
      {status && (
        <div className="busy-pill" role="status">
          <LoaderCircle className="spin" aria-hidden />
          {status}
        </div>
      )}
    </BackupContext.Provider>
  );
}
