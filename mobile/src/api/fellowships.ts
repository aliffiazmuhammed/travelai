import { apiRequest } from './client';
import {
  buildFellowshipQuery,
  type FellowshipBudget,
  type FellowshipFilters,
  type FellowshipPace,
} from '@/lib/fellowship';
import type { JoinRequest } from './joinRequests';

export interface FellowshipConfig {
  enabled: boolean;
  recruitment: boolean;
  navigation: boolean;
  capacityLimit: number;
}

export interface FellowshipSummary {
  id: string;
  title: string;
  destination: string;
  month?: string;
  capacity: number;
  occupancy: number;
  introduction: string;
  handle: string;
  budget?: FellowshipBudget;
  reasons?: string[];
}

export interface FellowshipDetail {
  title: string;
  destination: string;
  introduction: string;
  origin?: string;
  month?: string;
  pace?: FellowshipPace;
  interests?: string;
  languages?: string;
  flexibleDetails?: string;
  capacity: number;
  occupancy: number;
  handle: string;
  budget?: FellowshipBudget;
  travelStyle?: {
    pace?: string;
    languages?: string[];
    interests?: string[];
    origin?: string;
  };
}

export interface FellowshipsPage {
  items: FellowshipSummary[];
  hasMore: boolean;
}

export interface SentIntroduction {
  tripId: string;
  request: JoinRequest;
  isMember: boolean;
}

export type ReportReason = 'spam' | 'harassment' | 'scam' | 'privacy' | 'other';

export function fetchFellowshipConfig(): Promise<FellowshipConfig> {
  return apiRequest<FellowshipConfig>('/fellowships/config', { auth: false });
}

export function fetchFellowships(filters: FellowshipFilters = {}): Promise<FellowshipsPage> {
  return apiRequest<FellowshipsPage>(`/fellowships${buildFellowshipQuery(filters)}`);
}

export function fetchFellowship(id: string): Promise<FellowshipDetail> {
  return apiRequest<FellowshipDetail>(`/fellowships/${encodeURIComponent(id)}`);
}

export function blockFellowshipHost(id: string, handle: string): Promise<{ success: boolean }> {
  return apiRequest<{ success: boolean }>(`/fellowships/${encodeURIComponent(id)}/block-host`, {
    method: 'POST',
    body: { handle },
  });
}

export function reportFellowshipInvitation(input: {
  targetId: string;
  reason: ReportReason;
  note?: string;
}): Promise<{ success: boolean; hidden?: boolean }> {
  return apiRequest<{ success: boolean; hidden?: boolean }>('/reports', {
    method: 'POST',
    body: {
      targetType: 'trip',
      targetId: input.targetId,
      reason: input.reason,
      ...(input.note?.trim() ? { note: input.note.trim() } : {}),
    },
  });
}

export function fetchSentIntroductions(page = 1): Promise<{
  items: SentIntroduction[];
  hasMore: boolean;
}> {
  return apiRequest(`/fellowships/me/introductions?page=${page}`);
}

export interface FellowshipIdeaInput {
  title: string;
  destination: string;
  introduction: string;
  origin?: string;
  month?: string;
  budget?: FellowshipBudget;
  pace?: FellowshipPace;
  interests?: string;
  languages?: string;
  flexibleDetails?: string;
  capacity: number;
}

export function createFellowshipIdea(
  attempt: string,
  idea: FellowshipIdeaInput
): Promise<{ id: string; rev: number }> {
  return apiRequest('/fellowships', {
    method: 'POST',
    body: { attempt, idea },
  });
}

export function reviseFellowshipIdea(
  id: string,
  baseRev: number,
  idea: FellowshipIdeaInput
): Promise<{ id: string; rev: number }> {
  return apiRequest(`/fellowships/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: { baseRev, idea },
  });
}

export function setFellowshipRecruitment(
  id: string,
  baseRev: number,
  action: 'open' | 'pause' | 'renew' | 'close'
): Promise<{
  recruitment: 'open' | 'paused' | 'closed';
  rev: number;
  invitationExpiresAt?: string | null;
  renewalReminderAt?: string | null;
}> {
  return apiRequest(`/fellowships/${encodeURIComponent(id)}/recruitment`, {
    method: 'POST',
    body: { baseRev, action },
  });
}

export interface JourneyConfirmationState {
  confirmedCount: number;
  qualified: boolean;
  mine: { confirmed: boolean; note: string; confirmedAt: string } | null;
}

export function fetchJourneyConfirmation(tripId: string): Promise<JourneyConfirmationState> {
  return apiRequest(`/itinerary/${encodeURIComponent(tripId)}/journey-confirmation`);
}

export function saveJourneyConfirmation(
  tripId: string,
  input: { confirmed: boolean; note?: string }
): Promise<JourneyConfirmationState> {
  return apiRequest(`/itinerary/${encodeURIComponent(tripId)}/journey-confirmation`, {
    method: 'PUT',
    body: input,
  });
}

export function createRepeatIdea(
  tripId: string,
  attempt: string
): Promise<{ id: string; rev: number }> {
  return apiRequest(`/itinerary/${encodeURIComponent(tripId)}/repeat-idea`, {
    method: 'POST',
    body: { attempt },
  });
}
