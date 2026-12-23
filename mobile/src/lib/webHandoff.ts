const OBJECT_ID = /^[0-9a-fA-F]{24}$/;

/**
 * Pure, credential-free web handoff URL builders for fellowship steps that
 * live on the web client (manual/AI itinerary setup and encrypted date-poll
 * confirmation). No tokens, emails, or query parameters are ever embedded.
 */
export function buildFellowshipWebUrl(
  baseWebUrl: string,
  tripId: string,
  surface: 'plan' | 'chat'
): string | null {
  if (!OBJECT_ID.test(tripId)) return null;
  const trimmed = baseWebUrl.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) return null;
    if (parsed.search || parsed.hash) return null;
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const basePath = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${basePath}/fellowships/${tripId}/${surface}`;
  } catch {
    return null;
  }
}

export function formatAgreedDateLabel(trip: {
  startDate?: string;
  endDate?: string;
  confirmedDatePolls?: string[];
}): string {
  const start = trip.startDate ? String(trip.startDate).slice(0, 10) : '';
  const end = trip.endDate ? String(trip.endDate).slice(0, 10) : '';
  if (trip.confirmedDatePolls?.length && start && end) {
    return `Agreed dates: ${start} to ${end}`;
  }
  if (start && end) {
    return `Planned dates: ${start} to ${end}`;
  }
  return 'Travel dates still to decide';
}

export function activeMobileTripDay(
  startDate?: string,
  endDate?: string,
  totalDays?: number,
  now: Date = new Date()
): number | null {
  if (!startDate) return null;
  const startKey = String(startDate).slice(0, 10);
  const todayKey = now.toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startKey) || todayKey < startKey) return null;
  const day = Math.round((Date.parse(todayKey) - Date.parse(startKey)) / 86_400_000) + 1;
  if (endDate && /^\d{4}-\d{2}-\d{2}$/.test(String(endDate).slice(0, 10)) && todayKey > String(endDate).slice(0, 10)) {
    return null;
  }
  if (typeof totalDays === 'number' && totalDays > 0 && day > totalDays) return null;
  return day;
}
