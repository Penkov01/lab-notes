export const REMIND_AFTER_DAYS = 14;
const DAY = 24 * 60 * 60 * 1000;

/**
 * True when there is data and the last successful backup (or sync, once it exists) is
 * 14 days old or more. New data counts from when it was first created.
 */
export function isBackupOverdue(opts: {
  lastBackupAt: number | null;
  lastSyncAt?: number | null;
  firstDataAt: number | null;
  now: number;
}): boolean {
  if (opts.firstDataAt === null) return false;
  const lastSafe = Math.max(opts.lastBackupAt ?? 0, opts.lastSyncAt ?? 0, opts.firstDataAt);
  return opts.now - lastSafe >= REMIND_AFTER_DAYS * DAY;
}
