import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { goBack } from '../hooks/useRoute';
import { bg } from '../i18n/bg';

interface TopBarProps {
  title: ReactNode;
  /** Show a back button (mobile sub-screens). */
  back?: boolean;
  actions?: ReactNode;
}

export function TopBar({ title, back, actions }: TopBarProps) {
  return (
    <header className="top-bar">
      {back && (
        <button type="button" className="icon-btn" onClick={() => goBack()} aria-label={bg.nav.back}>
          <ArrowLeft aria-hidden />
        </button>
      )}
      <h1 className="top-bar-title">{title}</h1>
      {actions && <div className="top-bar-actions">{actions}</div>}
    </header>
  );
}

export function Loading() {
  return (
    <div className="loading" role="status">
      {bg.app.loading}
    </div>
  );
}
