/**
 * One vocabulary for a fellowship's month, dates, budget and pace (#46).
 * Discovery cards, the invitation, the dashboard, chat decisions and the plan
 * form all read through these so a fellowship looks identical on every screen.
 * Mirror of `frontend/src/lib/format.ts`; keep the two in step.
 */
export const DEFAULT_LOCALE = 'en-IN';

/** '2027-07' → 'July 2027'. Anything else is returned unchanged. */
export function formatMonth(month: string, locale = DEFAULT_LOCALE): string {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return month;
  return new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(month + '-01T00:00:00Z'));
}

type DateInput = string | number | Date;

function calendarDay(value: DateInput, locale: string): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  // Trip days are stored as UTC midnight / end-of-day; read them in UTC so a
  // viewer east of Greenwich does not see the next day.
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

/** '3 Jul 2027 – 5 Jul 2027', or a single day when both ends match. */
export function formatDateRange(
  start: DateInput,
  end: DateInput,
  locale = DEFAULT_LOCALE,
): string {
  const from = calendarDay(start, locale);
  const to = calendarDay(end, locale);
  if (!from || !to) return from || to;
  return from === to ? from : from + ' – ' + to;
}

/**
 * '1 Aug 2027, 5:30 am' in the viewer's timezone (an instant such as an
 * invitation expiry), never with seconds.
 */
export function formatDateTime(
  value: DateInput,
  { locale = DEFAULT_LOCALE, timeZone }: { locale?: string; timeZone?: string } = {},
): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone,
  }).format(date);
}

export interface BudgetRange {
  min: number;
  /** Omit for an open-ended range ('₹8,000+'). */
  max?: number;
  currency: string;
}

/** '₹8,000 – ₹15,000' per person; a single amount when both ends match. */
export function formatBudget(
  { min, max, currency }: BudgetRange,
  locale = DEFAULT_LOCALE,
): string {
  let money: (value: number) => string;
  try {
    const format = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    });
    money = (value) => format.format(value);
  } catch {
    money = (value) => currency + ' ' + value.toLocaleString(locale);
  }
  if (max === undefined) return money(min) + '+';
  return min === max ? money(min) : money(min) + ' – ' + money(max);
}

const PACE_LABELS: Record<string, string> = {
  relaxed: 'Relaxed',
  balanced: 'Balanced',
  active: 'Active',
  // Itinerary pace used by the plan form; same intent as a fellowship's 'active'.
  packed: 'Active',
};

/** 'relaxed' → 'Relaxed'; unknown or empty values give ''. */
export function formatPace(pace: string | undefined | null): string {
  return (pace && PACE_LABELS[pace]) || '';
}
