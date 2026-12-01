import { FlaskConical, Plus, Upload } from 'lucide-react';
import { useBackup } from '../backup/BackupProvider';
import { bg } from '../i18n/bg';

interface EmptyStateProps {
  onAdd: () => void;
  onLoadSample: () => void;
}

/** First run: no analyzers yet. */
export function EmptyState({ onAdd, onLoadSample }: EmptyStateProps) {
  const { busy, chooseRestoreFile } = useBackup();
  return (
    <div className="empty-state">
      <div className="empty-icon" aria-hidden>
        <FlaskConical />
      </div>
      <h2>{bg.analyzers.emptyTitle}</h2>
      <p>{bg.analyzers.emptyBody}</p>
      <div className="empty-actions">
        <button type="button" className="btn btn-primary btn-lg" onClick={onAdd}>
          <Plus aria-hidden />
          {bg.analyzers.addFirst}
        </button>
        <button type="button" className="btn btn-secondary" onClick={onLoadSample}>
          {bg.analyzers.loadSample}
        </button>
        <button type="button" className="btn btn-ghost" onClick={chooseRestoreFile} disabled={busy}>
          <Upload aria-hidden />
          {bg.backup.restore}
        </button>
      </div>
    </div>
  );
}
