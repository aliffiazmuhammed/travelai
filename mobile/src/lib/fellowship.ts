export type FellowshipPace = 'relaxed' | 'balanced' | 'active';
export type FellowshipCurrency = 'INR' | 'USD' | 'EUR' | 'GBP';

export interface FellowshipBudget {
  min: number;
  max: number;
  currency: FellowshipCurrency;
}

export interface FellowshipFilters {
  q?: string;
  origin?: string;
  pace?: FellowshipPace | '';
  from?: string;
  to?: string;
  currency?: FellowshipCurrency | '';
  min?: string;
  max?: string;
  page?: number;
  limit?: number;
}

export function buildFellowshipQuery(filters: FellowshipFilters): string {
  const params = new URLSearchParams();
  if (filters.q?.trim()) params.set('q', filters.q.trim().slice(0, 100));
  if (filters.origin?.trim()) params.set('origin', filters.origin.trim().slice(0, 80));
  if (filters.pace) params.set('pace', filters.pace);
  if (filters.from && /^\d{4}-(0[1-9]|1[0-2])$/.test(filters.from)) params.set('from', filters.from);
  if (filters.to && /^\d{4}-(0[1-9]|1[0-2])$/.test(filters.to)) params.set('to', filters.to);
  if (filters.currency && (filters.min?.trim() || filters.max?.trim())) {
    params.set('currency', filters.currency);
    if (filters.min?.trim() && /^\d{1,9}$/.test(filters.min.trim())) params.set('min', filters.min.trim());
    if (filters.max?.trim() && /^\d{1,9}$/.test(filters.max.trim())) params.set('max', filters.max.trim());
  }
  if (filters.page && filters.page > 1) params.set('page', String(filters.page));
  if (filters.limit) params.set('limit', String(filters.limit));
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export function formatFellowshipBudget(budget?: FellowshipBudget | null): string {
  if (!budget) return 'Budget undecided';
  return `${budget.currency} ${budget.min.toLocaleString('en-IN')}–${budget.max.toLocaleString('en-IN')} pp`;
}

export function formatFellowshipOccupancy(occupancy: number, capacity: number): string {
  const open = Math.max(0, capacity - occupancy);
  if (open === 0) return `${occupancy}/${capacity} · Full`;
  return `${occupancy}/${capacity} · ${open} ${open === 1 ? 'spot' : 'spots'} open`;
}

export type JoinReceiptKind =
  | 'none'
  | 'pending'
  | 'approved'
  | 'declined'
  | 'closed'
  | 'withdrawn';

export function resolveJoinReceipt(request: {
  status?: string;
  recruitmentClosed?: boolean;
} | null | undefined): { kind: JoinReceiptKind; label: string } {
  if (!request) return { kind: 'none', label: '' };
  if (request.recruitmentClosed) {
    return { kind: 'closed', label: 'Recruitment closed' };
  }
  switch (request.status) {
    case 'pending':
      return { kind: 'pending', label: 'Waiting for a reply' };
    case 'approved':
      return { kind: 'approved', label: 'Accepted' };
    case 'declined':
      return { kind: 'declined', label: 'Declined' };
    case 'withdrawn':
      return { kind: 'withdrawn', label: 'Withdrawn' };
    default:
      return { kind: 'none', label: '' };
  }
}
