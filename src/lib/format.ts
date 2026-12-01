import { bg } from '../i18n/bg';

const locale = bg.dates.locale;
const timeFmt = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' });
const dateFmt = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' });
const dateTimeFmt = new Intl.DateTimeFormat(locale, {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

const startOfDay = (ms: number) => {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};

/** "днес, 14:05", "вчера, 09:12" or "3 декември 2026 г., 14:05". */
export function formatDateTime(ms: number, now: number = Date.now()): string {
  const day = startOfDay(ms);
  const today = startOfDay(now);
  if (day === today) return bg.dates.today(timeFmt.format(ms));
  if (day === startOfDay(today - 12 * 3600 * 1000)) return bg.dates.yesterday(timeFmt.format(ms));
  return dateTimeFmt.format(ms);
}

export function formatDate(ms: number): string {
  return dateFmt.format(ms);
}

export function formatBytes(n: number): string {
  const units = bg.units.bytes;
  let i = 0;
  let v = n;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  const num = new Intl.NumberFormat(locale, { maximumFractionDigits: v < 10 && i > 0 ? 1 : 0 }).format(v);
  return `${num} ${units[i]}`;
}

/** "2026-12-01 21.05": sortable and safe in file names on every system. */
export function fileStamp(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}`;
}
