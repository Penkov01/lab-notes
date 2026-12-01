import { useState } from 'react';
import { Download, X } from 'lucide-react';
import { useInstall } from '../hooks/useInstall';
import { bg } from '../i18n/bg';
import { promptInstall } from '../lib/install';
import { installCard } from '../lib/uiState';

export function InstallButton({ className = 'btn btn-primary' }: { className?: string }) {
  const { canInstall } = useInstall();
  if (!canInstall) return null;
  return (
    <button type="button" className={className} onClick={() => void promptInstall()}>
      <Download aria-hidden />
      {bg.pwa.install}
    </button>
  );
}

/** Dismissible invitation on the start screen, shown only when installing is possible. */
export function InstallCard() {
  const { canInstall } = useInstall();
  const [hidden, setHidden] = useState(installCard.dismissed);
  if (!canInstall || hidden) return null;
  return (
    <div className="install-card">
      <p>{bg.pwa.installHint}</p>
      <div className="install-card-actions">
        <InstallButton />
        <button
          type="button"
          className="icon-btn"
          aria-label={bg.pwa.dismiss}
          title={bg.pwa.dismiss}
          onClick={() => {
            installCard.dismiss();
            setHidden(true);
          }}
        >
          <X aria-hidden />
        </button>
      </div>
    </div>
  );
}
