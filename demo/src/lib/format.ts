import type { WriteResult } from '@blackbyte7/react-cookie-manager';

// Follow the page language so dates match the rest of the UI.
const locale = document.documentElement.lang || 'en';
const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
const dtf = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });

export const formatBytes = (bytes: number) =>
  bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;

export const formatDate = (ts: number) => dtf.format(ts);

export function formatRelative(ts: number, now = Date.now()): string {
  const diff = ts - now;
  const abs = Math.abs(diff);
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 365 * 864e5],
    ['month', 30 * 864e5],
    ['day', 864e5],
    ['hour', 36e5],
    ['minute', 6e4],
  ];
  for (const [unit, ms] of units) if (abs >= ms) return rtf.format(Math.round(diff / ms), unit);
  return rtf.format(Math.round(diff / 1000), 'second');
}

export const describeResult = (result: WriteResult) =>
  result.ok ? 'Saved' : `${result.reason}: ${result.message}`;
