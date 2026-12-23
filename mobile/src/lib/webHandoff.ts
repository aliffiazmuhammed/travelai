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
  const origin = baseWebUrl.replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(origin)) return null;
  return `${origin}/fellowships/${tripId}/${surface}`;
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
