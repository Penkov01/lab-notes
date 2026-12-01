import { useEffect, useRef } from 'react';
import { Cloud, CloudAlert, CloudCheck, CloudOff, RefreshCw } from 'lucide-react';
import { Link } from '../components/Link';
import { useConfirm } from '../components/Confirm';
import { useToast } from '../components/Toast';
import { paths } from '../hooks/useRoute';
import { bg } from '../i18n/bg';
import { formatDateTime } from '../lib/format';
import { syncManager, type SyncState } from './manager';
import { statusLabel, useSyncAction, useSyncState } from './useSync';

function StatusIcon({ state }: { state: SyncState }) {
  switch (state.status) {
    case 'syncing':
      return <RefreshCw className="spin" aria-hidden />;
    case 'offline':
      return <CloudOff aria-hidden />;
    case 'needsAuth':
    case 'error':
      return <CloudAlert aria-hidden />;
    case 'idle':
      return <CloudCheck aria-hidden />;
    default:
      return <Cloud aria-hidden />;
  }
}

const timeOf = (ms: number | null) => (ms ? formatDateTime(ms) : null);

/**
 * Sync indicator (синхронизирано / синхронизиране… / офлайн / изисква вход / грешка).
 * Tap: sync now (or reconnect); when sync is off it opens Settings.
 */
export function SyncStatusButton({ compact }: { compact?: boolean }) {
  const state = useSyncState();
  const act = useSyncAction();
  if (state.status === 'unconfigured') return null;
  const label = bg.sync.chip(statusLabel(state), state.status === 'idle' ? timeOf(state.lastSyncAt) : null);
  const className = `sync-status is-${state.status}${compact ? ' icon-btn' : ''}`;
  if (state.status === 'off') {
    return (
      <Link to={paths.settings()} className={className} aria-label={label} title={label}>
        <StatusIcon state={state} />
        {!compact && <span>{label}</span>}
      </Link>
    );
  }
  return (
    <button
      type="button"
      className={className}
      aria-label={label}
      title={label}
      data-status={state.status}
      onClick={() => void act(() => syncManager.syncNow())}
    >
      <StatusIcon state={state} />
      {!compact && <span>{label}</span>}
    </button>
  );
}

/** Non-blocking bar shown when the hour-long Google access expired. */
export function SyncBanner() {
  const state = useSyncState();
  const act = useSyncAction();
  if (state.status !== 'needsAuth') return null;
  return (
    <div className="sync-banner" role="status">
      <CloudAlert aria-hidden />
      <p>{bg.sync.reconnectBanner}</p>
      <button type="button" className="btn btn-primary btn-sm" onClick={() => void act(() => syncManager.reconnect())}>
        {bg.sync.reconnect}
      </button>
    </div>
  );
}

/** One-time notice when a sync kept an older version in "Предишни версии". */
export function SyncNotices() {
  const state = useSyncState();
  const toast = useToast();
  const seen = useRef<object | null>(null);
  useEffect(() => {
    const report = state.lastReport;
    if (!report || report === seen.current) return;
    seen.current = report;
    if (report.conflicts > 0) toast({ message: bg.sync.conflicts(report.conflicts), duration: 10_000 });
  }, [state.lastReport, toast]);
  return null;
}

/** Settings: connect, account, status, sync now, disconnect. */
export function SyncCard() {
  const state = useSyncState();
  const act = useSyncAction();
  const confirm = useConfirm();
  const toast = useToast();

  if (state.status === 'unconfigured') {
    return (
      <section className="card" aria-labelledby="set-sync">
        <h2 id="set-sync">{bg.sync.title}</h2>
        <p className="hint">{bg.sync.notConfigured}</p>
      </section>
    );
  }

  const disconnect = async () => {
    const ok = await confirm({
      title: bg.sync.disconnectTitle,
      body: bg.sync.disconnectBody,
      confirmLabel: bg.sync.disconnectConfirm,
    });
    if (!ok) return;
    await syncManager.disconnect();
    toast({ message: bg.sync.disconnected });
  };

  return (
    <section className="card" aria-labelledby="set-sync">
      <h2 id="set-sync">{bg.sync.title}</h2>
      <p className="hint">{bg.sync.hint}</p>
      {state.account ? (
        <>
          <p className="sync-account">{bg.sync.account(state.account.email || state.account.name)}</p>
          <p className={`sync-line is-${state.status}`} data-testid="sync-status">
            <StatusIcon state={state} />
            <span>
              {statusLabel(state)}
              {state.lastSyncAt ? ` · ${bg.sync.lastSync(formatDateTime(state.lastSyncAt))}` : ''}
            </span>
          </p>
          <div className="row-actions">
            {state.status === 'needsAuth' ? (
              <button type="button" className="btn btn-primary" onClick={() => void act(() => syncManager.reconnect())}>
                {bg.sync.reconnect}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                disabled={state.status === 'syncing'}
                onClick={() => void act(() => syncManager.syncNow())}
              >
                <RefreshCw aria-hidden className={state.status === 'syncing' ? 'spin' : undefined} />
                {bg.sync.syncNow}
              </button>
            )}
            <button type="button" className="btn btn-ghost btn-danger-text" onClick={() => void disconnect()}>
              {bg.sync.disconnect}
            </button>
          </div>
        </>
      ) : (
        <button type="button" className="btn btn-primary" onClick={() => void act(() => syncManager.connect())}>
          <Cloud aria-hidden />
          {bg.sync.connect}
        </button>
      )}
    </section>
  );
}
