import { z } from 'zod';
import {
  AGENCY_ENQUIRY_BUDGET_BANDS,
  type AgencyEnquiryBudgetBand,
} from '../../models/AgencyEnquiry.js';
import type { ITrip } from '../../models/Trip.js';
import { AppError } from '../../utils/AppError.js';
import {
  submitAgencyEnquiry,
  type EnquiryAcknowledgement,
} from '../directory/enquiries.js';

/**
 * Request help from a group (Phase 32 / Issue #19).
 *
 * Lets an authorised traveller (owner or editor) preview a minimal brief and
 * explicitly send it to 1–3 published agencies through the existing
 * `AgencyEnquiry` pipeline.
 *
 * Privacy invariants:
 * - No enquiry is created without explicit `confirmShare: true`.
 * - By default the brief excludes the member roster, contact details, chat
 *   history, and exact logistics / day-by-day itinerary.
 * - `AgencyEnquiry` stores NO `tripId`, membership, or fellowship reference, so
 *   a provider can never access group membership, chat, or private itinerary
 *   through the enquiry.
 * - Only replies/proposals the requesting traveller views or intentionally
 *   shares back reach the group.
 */

export const GROUP_HELP_MAX_PROVIDERS = 3;
export const GROUP_HELP_EXCLUDED_FIELDS = [
  'roster',
  'contact_details',
  'chat',
  'exact_logistics',
] as const;

export interface GroupHelpBrief {
  destination: string;
  durationDays: number | null;
  dateWindow: {
    start: string | null;
    end: string | null;
    flexible: boolean;
  };
  partySize: number;
  travelStyle: string | null;
  excluded: readonly string[];
}

export const sendGroupHelpSchema = z
  .object({
    confirmShare: z.literal(true, {
      message: 'Confirm that you want to share this brief with the selected agencies.',
    }),
    agencySlugs: z
      .array(
        z
          .string()
          .trim()
          .toLowerCase()
          .min(2, 'Choose a valid agency.')
          .max(80, 'Agency slug is too long.')
      )
      .min(1, 'Select at least one agency.')
      .max(
        GROUP_HELP_MAX_PROVIDERS,
        `Select up to ${GROUP_HELP_MAX_PROVIDERS} agencies at a time.`
      ),
    contactName: z
      .string()
      .trim()
      .min(2, 'Enter your name so the agency knows who to reply to.')
      .max(80, 'Keep your name under 80 characters.'),
    contactEmail: z
      .string()
      .trim()
      .toLowerCase()
      .email('Enter a valid reply email address.')
      .max(160, 'Keep your email under 160 characters.'),
    budgetBand: z.enum(AGENCY_ENQUIRY_BUDGET_BANDS).optional(),
    note: z
      .string()
      .trim()
      .max(800, 'Keep your note under 800 characters.')
      .optional(),
    includeDates: z.boolean().optional().default(true),
    includePartySize: z.boolean().optional().default(true),
  })
  .strict();

export type SendGroupHelpInput = z.infer<typeof sendGroupHelpSchema>;

function calendarDay(value?: Date | string | null): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

function coarseDestination(trip: Partial<ITrip>): string {
  const fromFellowship = (trip.fellowship as { destination?: string } | undefined)?.destination;
  const fromDetails = (trip.tripDetails as { destination?: string } | undefined)?.destination;
  const fromTitle = trip.title;
  const raw = String(fromFellowship || fromDetails || fromTitle || 'Upcoming group trip')
    .replace(/\s+/g, ' ')
    .trim();
  // Strip obvious email or phone patterns if a host accidentally typed them in a title.
  const sanitized = raw
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '')
    .replace(/\+?\d[\d\s().-]{7,}\d/g, '')
    .trim();
  return (sanitized || 'Upcoming group trip').slice(0, 120);
}

function durationDaysOf(trip: Partial<ITrip>): number | null {
  const days = (
    trip.tripDetails as { day_by_day_itinerary?: unknown[] } | undefined
  )?.day_by_day_itinerary;
  if (Array.isArray(days) && days.length > 0) return days.length;

  const start = calendarDay(trip.startDate ?? null);
  const end = calendarDay(trip.endDate ?? null);
  if (start && end) {
    const diff =
      Math.round(
        (new Date(`${end}T00:00:00Z`).getTime() -
          new Date(`${start}T00:00:00Z`).getTime()) /
          86_400_000
      ) + 1;
    if (diff >= 1 && diff <= 90) return diff;
  }
  return null;
}

/**
 * Pure, minimal brief builder. Deliberately excludes member names, emails,
 * phones, chat messages, day-by-day activities, and street addresses.
 */
export function buildGroupHelpBrief(trip: Partial<ITrip>): GroupHelpBrief {
  const start = calendarDay(trip.startDate ?? null);
  const end = calendarDay(trip.endDate ?? null);
  const rawStyle =
    (trip.tripDetails as { travel_style?: string } | undefined)?.travel_style ??
    (trip.fellowship as { pace?: string } | undefined)?.pace ??
    '';
  const travelStyle = String(rawStyle).trim().slice(0, 60) || null;
  const members = Array.isArray(trip.members) ? trip.members : [];
  const partySize = Math.max(1, members.length || 1);

  return {
    destination: coarseDestination(trip),
    durationDays: durationDaysOf(trip),
    dateWindow: {
      start,
      end,
      flexible: !start || !end,
    },
    partySize,
    travelStyle,
    excluded: GROUP_HELP_EXCLUDED_FIELDS,
  };
}

/**
 * Formats the minimal brief as a plain-text enquiry opening message. The
 * result always satisfies `submitAgencyEnquiry`'s 20–1500 char requirement.
 */
export function buildGroupHelpMessage(
  brief: GroupHelpBrief,
  options: {
    note?: string;
    includeDates?: boolean;
    includePartySize?: boolean;
  } = {}
): string {
  const parts: string[] = [
    `Hi, our group is looking for trip planning help for ${brief.destination}.`,
  ];

  if (brief.durationDays) {
    parts.push(`Approximate length: ${brief.durationDays} ${brief.durationDays === 1 ? 'day' : 'days'}.`);
  }
  if (options.includePartySize !== false) {
    parts.push(`Group size: about ${brief.partySize} ${brief.partySize === 1 ? 'traveller' : 'travellers'}.`);
  }
  if (options.includeDates !== false && brief.dateWindow.start && brief.dateWindow.end) {
    parts.push(`Rough dates: ${brief.dateWindow.start} to ${brief.dateWindow.end}.`);
  } else {
    parts.push('Dates are flexible right now.');
  }
  if (brief.travelStyle) {
    parts.push(`Preferred pace/style: ${brief.travelStyle}.`);
  }
  if (options.note?.trim()) {
    parts.push(`What we would like help with: ${options.note.trim()}`);
  }
  parts.push(
    'No roster, contact list, chat, or detailed itinerary has been shared in this brief.'
  );

  return parts.join(' ').slice(0, 1500);
}

export interface GroupHelpSendResult {
  sent: Array<{ slug: string; enquiry: EnquiryAcknowledgement }>;
  failed: Array<{ slug: string; error: string }>;
  brief: GroupHelpBrief;
}

/**
 * Sends the confirmed minimal brief through the existing `submitAgencyEnquiry`
 * pipeline. Does not attach `tripId` or mutate any trip/fellowship document.
 */
export async function sendGroupHelpRequest(
  trip: Partial<ITrip>,
  userId: string,
  input: SendGroupHelpInput
): Promise<GroupHelpSendResult> {
  if (trip.workspace === 'agency') {
    throw new AppError(
      'Only personal and fellowship groups can request help from directory agencies.',
      400
    );
  }
  if (input.confirmShare !== true) {
    throw new AppError(
      'Confirm that you want to share this brief before sending.',
      400
    );
  }

  const brief = buildGroupHelpBrief(trip);
  const message = buildGroupHelpMessage(brief, {
    note: input.note,
    includeDates: input.includeDates,
    includePartySize: input.includePartySize,
  });
  const uniqueSlugs = [...new Set(input.agencySlugs.map((slug) => slug.trim().toLowerCase()))];

  const sent: GroupHelpSendResult['sent'] = [];
  const failed: GroupHelpSendResult['failed'] = [];

  const today = new Date().toISOString().slice(0, 10);
  const hasFutureDates =
    input.includeDates !== false &&
    Boolean(brief.dateWindow.start && brief.dateWindow.end) &&
    String(brief.dateWindow.start) >= today;

  for (const slug of uniqueSlugs) {
    try {
      const enquiry = await submitAgencyEnquiry({
        slug,
        userId,
        body: {
          name: input.contactName,
          email: input.contactEmail,
          adults: input.includePartySize !== false ? Math.min(20, brief.partySize) : 1,
          children: 0,
          flexible: !hasFutureDates,
          ...(hasFutureDates
            ? {
                startDate: brief.dateWindow.start!,
                endDate: brief.dateWindow.end!,
              }
            : {}),
          ...(input.budgetBand ? { budgetBand: input.budgetBand as AgencyEnquiryBudgetBand } : {}),
          message,
          consent: true,
        },
      });
      sent.push({ slug, enquiry });
    } catch (err) {
      failed.push({
        slug,
        error:
          err instanceof AppError
            ? err.message
            : 'Could not reach this agency right now.',
      });
    }
  }

  if (sent.length === 0) {
    throw new AppError(
      failed[0]?.error || 'None of the selected agencies could receive your request.',
      400
    );
  }

  return { sent, failed, brief };
}
