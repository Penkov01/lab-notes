import { FlaskConical, Plus } from 'lucide-react';
import { bg } from '../i18n/bg';

interface EmptyStateProps {
  onAdd: () => void;
  onLoadSample: () => void;
}

/** First run: no analyzers yet. */
export function EmptyState({ onAdd, onLoadSample }: EmptyStateProps) {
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
      </div>
    </div>
  );
}
