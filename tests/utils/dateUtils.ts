/**
 * Date helpers matching how the app builds its API payloads.
 *
 * The front-end sends the *local* calendar day labelled as UTC, e.g. selecting
 * 09/11/2026 produces fromDate "2026-11-09T00:00:00.000Z" / toDate
 * "2026-11-09T23:59:59.999Z", regardless of the browser's timezone offset.
 */

const pad = (n: number) => String(n).padStart(2, '0');

/** Local midnight of `date` (time stripped). */
export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** Local date `days` days before `from` (default: today). */
export function daysAgo(days: number, from: Date = new Date()): Date {
  const d = startOfDay(from);
  d.setDate(d.getDate() - days);
  return d;
}

export function addDays(date: Date, days: number): Date {
  const d = startOfDay(date);
  d.setDate(d.getDate() + days);
  return d;
}

/** "YYYY-MM-DD" of the local calendar day. */
export function isoDay(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** "DD/MM/YYYY" - the format shown in the Date textbox and used as calendar button labels. */
export function ddmmyyyy(date: Date): string {
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
}

/** API-style day window: { fromDate: 'YYYY-MM-DDT00:00:00.000Z', toDate: '...T23:59:59.999Z' }. */
export function apiRange(from: Date, to: Date = from) {
  return {
    fromDate: `${isoDay(from)}T00:00:00.000Z`,
    toDate: `${isoDay(to)}T23:59:59.999Z`,
  };
}

/** The last `n` days ending yesterday (oldest first). */
export function lastNDays(n: number, from: Date = new Date()): Date[] {
  return Array.from({ length: n }, (_, i) => daysAgo(n - i, from));
}

/** Number of whole months between two dates' calendar months (b - a). */
export function monthDiff(a: Date, b: Date): number {
  return (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
}
