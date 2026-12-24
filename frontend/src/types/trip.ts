import type { TripGallery, TripModeration, TripVisibility } from './gallery';

/**
 * A trip photo reference. `id` is the only stored key; `url` appears on the
 * public share payload, where anonymous viewers cannot build the member URL.
 */
export interface MediaRef {
  id: string;
  url?: string;
  alt?: string;
  width?: number;
  height?: number;
}

/** Server view of an uploaded trip photo (`POST /api/itinerary/:id/media`). */
export interface TripPhoto {
  id: string;
  url: string;
  mime: string;
  bytes: number;
  width?: number;
  height?: number;
}

export interface ActivityItem {
  name?: string;
  title?: string;
  time?: string;
  description?: string;
  location?: string;
  location_name?: string;
  approx_cost?: number;
  coordinates?: [number, number];
  image?: MediaRef;
}

export interface StayItem {
  name: string;
  location?: string;
  price_per_night?: string | number;
  vibe?: string;
  description?: string;
  coordinates?: [number, number];
  image?: MediaRef;
}

export interface FoodItem {
  name: string;
  cuisine?: string;
  price?: string;
  note?: string;
  image?: MediaRef;
}

export interface ItineraryData {
  trip_title: string;
  duration_days: number;
  budget_per_person: number;
  season: string;
  group_type: string;
  highlights: string[];
  weather_advisory: {
    expected_weather: string;
    packing_tips: string[];
    risks: string[];
    seasonal_highlights: string[];
  };
  day_by_day_itinerary: {
    day: number;
    title: string;
    /** Day hero photo, shown above the day's timeline. */
    image?: MediaRef;
    activities: (string | ActivityItem)[];
    stay_recommendations: (string | StayItem)[];
    transport: string[];
    food_spots: (string | FoodItem)[];
    pro_tip: string[];
    permit_required: boolean;
  }[];
  budget_breakdown: {
    accommodation: number;
    food_and_drinks: number;
    activities_and_entry: number;
    local_transport: number;
    miscellaneous_buffer: number;
    total: number;
  };
  local_transport: {
    walking: string;
    auto_rickshaw: string;
    local_buses: string;
    shared_cabs: string;
    tips: string[];
  };
  footnotes_safety_tips: {
    cultural_etiquette: string[];
    safety: string[];
    payment: {
      upi: string;
      cash: string;
    };
    permits: {
      rohtang_pass_required: boolean;
      apply_online: string;
    };
    connectivity: {
      wifi: string;
      mobile_networks: string;
    };
  };
}

export type TripLanguage = 'en' | 'hi' | 'ta' | 'bn' | 'te' | 'mr' | 'kn' | 'ml' | 'gu';

export type TravelPace = 'relaxed' | 'balanced' | 'packed';

export interface TripPreferences {
  pace?: TravelPace;
  dietary?: string[];
  avoid?: string[];
  accessibility?: string[];
}

export interface TripFeedback {
  rating: 'up' | 'down';
  comment?: string;
  submittedAt: string;
}

export interface TripGenerationMeta {
  promptVersion?: string;
  variant?: 'A' | 'B';
  language?: string;
  season?: string;
  interestWeights?: Record<string, number>;
  historyUsed?: boolean;
  provider?: string;
  cached?: boolean;
  qualityScore?: number;
  qualityGrade?: 'excellent' | 'good' | 'fair' | 'poor';
  qualityIssues?: string[];
  generatedAt?: string;
  /** The generation request; `destination` is the public gallery label. */
  request?: {
    destination?: string;
    [key: string]: unknown;
  };
}

export type ExpenseCategory =
  | 'accommodation'
  | 'food_and_drinks'
  | 'activities_and_entry'
  | 'local_transport'
  | 'miscellaneous_buffer'
  | 'other';

export type ExpenseSplitMode = 'none' | 'equal' | 'custom';

export interface ExpenseShare {
  participantId: string;
  amount: number;
}

export interface TripExpense {
  _id: string;
  label: string;
  category: ExpenseCategory;
  amount: number;
  currency: string;
  amountInBase: number;
  exchangeRate: number;
  date: string;
  day?: number;
  paidBy?: string;
  splitMode: ExpenseSplitMode;
  shares: ExpenseShare[];
  notes?: string;
  receiptUrl?: string;
  createdAt: string;
}

export interface TripParticipant {
  _id: string;
  name: string;
  isMe?: boolean;
  /** Set when the traveller is a trip member, added automatically on acceptance. */
  userId?: string;
  /** Set when that member left or was removed; their past spends stay on the ledger. */
  departedAt?: string;
}

export interface TripFinance {
  baseCurrency: string;
  exchangeRates?: Record<string, number>;
  ratesUpdatedAt?: string;
}

export interface ExpenseInput {
  label: string;
  amount: number;
  category?: ExpenseCategory;
  currency?: string;
  exchangeRate?: number;
  date?: string;
  day?: number;
  paidBy?: string;
  splitMode?: ExpenseSplitMode;
  shares?: ExpenseShare[];
  notes?: string;
}

export type RouteTravelMode = 'walk' | 'bike' | 'drive';

/** A user-drawn path on the map (Milestone 4). */
export interface CustomRoute {
  _id: string;
  name: string;
  day?: number;
  color: string;
  mode: RouteTravelMode;
  points: [number, number][];
  distanceKm: number;
  createdAt: string;
}

export interface RouteInput {
  name: string;
  day?: number | null;
  color?: string;
  mode?: RouteTravelMode;
  points: [number, number][];
}

export interface CurrencyMeta {
  code: string;
  name: string;
  symbol: string;
}

export interface CurrencyRateSnapshot {
  success?: boolean;
  base: string;
  provider: string;
  updatedAt: string;
  rates: Record<string, number>;
}

export interface PersonBalance {
  participantId: string;
  name?: string;
  paid: number;
  share: number;
  net: number;
}

export interface SettlementTransfer {
  from: string;
  to: string;
  amount: number;
}

/* -------------------------------------------------------------------------- */
/* Weather advisories (Milestone 4.4)                                          */
/* -------------------------------------------------------------------------- */

export type WeatherRiskLevel = "none" | "low" | "moderate" | "high";

export interface DailyWeather {
  /** ISO date (`YYYY-MM-DD`). */
  date: string;
  tempMin: number | null;
  tempMax: number | null;
  precipitationMm: number | null;
  precipitationProbability: number | null;
  windKph: number | null;
  weatherCode: number | null;
  riskLevel: WeatherRiskLevel;
  advisories: string[];
  source: "forecast" | "seasonal";
}

export interface WeatherResponse {
  success?: boolean;
  days: DailyWeather[];
  provider: string;
  cached?: boolean;
  note?: string;
}

export interface DayAlternative {
  success?: boolean;
  day: number;
  activities: ActivityItem[];
  rationale: string;
  weather?: DailyWeather | null;
  provider?: string;
  cached?: boolean;
}

/* -------------------------------------------------------------------------- */
/* Nearby search (Milestone 4.5)                                               */
/* -------------------------------------------------------------------------- */

export type NearbyCategory =
  | "restaurant"
  | "cafe"
  | "atm"
  | "pharmacy"
  | "fuel"
  | "attraction";

export interface NearbyPlaceTags {
  cuisine?: string;
  openingHours?: string;
  website?: string;
  phone?: string;
  address?: string;
}

export interface NearbyPlace {
  id: string;
  name: string;
  category: NearbyCategory;
  coordinates: [number, number];
  distanceKm: number;
  tags: NearbyPlaceTags;
}

export interface NearbyResponse {
  success?: boolean;
  places: NearbyPlace[];
  provider: string;
  radius: number;
  cached?: boolean;
  /** False when no provider could be reached — `places` is then not authoritative. */
  available?: boolean;
  note?: string;
  /** Attribution required by the provider that served the results. */
  attribution?: string;
  categories?: NearbyCategory[];
}

/* -------------------------------------------------------------------------- */
/* Weather-aware routing (Milestone 4.6)                                       */
/* -------------------------------------------------------------------------- */

export interface WeatherDayFlag {
  day: number;
  riskLevel: WeatherRiskLevel;
  weatherSafe: boolean;
  travelExposureKm: number;
  riskyLegCount: number;
}

export interface RiskyLeg {
  day: number;
  fromIndex: number;
  toIndex: number;
  riskLevel: WeatherRiskLevel;
  km: number;
  minutes: number;
  reason: string;
}

export type WeatherRoutingAction =
  | { kind: "swap_days"; fromDay: number; toDay: number }
  | { kind: "indoor_swap"; day: number };

export interface WeatherRoutingSuggestion {
  type: "swap_days" | "indoor_swap" | "buffer_time";
  day: number;
  withDay?: number;
  severity: WeatherRiskLevel;
  title: string;
  detail: string;
  action?: WeatherRoutingAction;
}

export type WeatherRoutingSuggestionType = WeatherRoutingSuggestion["type"];

export interface WeatherRoutingAnalysis {
  dayFlags: WeatherDayFlag[];
  riskyLegs: RiskyLeg[];
  suggestions: WeatherRoutingSuggestion[];
  summary: {
    riskyDayCount: number;
    totalRiskyLegs: number;
    exposureKm: number;
    worstDay: number | null;
    worstRiskLevel: WeatherRiskLevel;
    headline: string;
  };
}

export interface WeatherRoutingResponse {
  success?: boolean;
  startDate: string | null;
  endDate: string | null;
  weather: {
    provider: string;
    days: DailyWeather[];
    note?: string;
  };
  analysis: WeatherRoutingAnalysis;
}

/** Distance/travel-time result for a sequence of coordinates. */
export interface RouteLeg {
  fromIndex: number;
  toIndex: number;
  km: number;
  minutes: number;
}

export interface RouteResult {
  success?: boolean;
  legs: RouteLeg[];
  totalKm: number;
  totalMinutes: number;
  provider: string;
}

/** M8 G4: attribution for a draft cloned from a published trip. */
export interface TripClonedFrom {
  tripId: string;
  ownerHandle: string;
  clonedAt?: string;
}

export interface Trip {
  recruitment?: "open" | "paused" | "closed";
  cancelledAt?: string | null;
  cancellationReason?: string;
  invitationExpiresAt?: string | null;
  renewalReminderAt?: string | null;
  isIdeaDraft?: boolean;
  confirmedDatePolls?: string[];
  fellowship?: import("../lib/fellowshipDraft").Fellowship;
  _id: string;
  /** Present on personal dashboard summaries for the trip owner. */
  pendingJoinRequests?: number;
  title?: string;
  /** Creator's user id (audit trail; Milestone 6 keeps authorization in members[]). */
  userId?: string;
  /** A2: absent/pre-A2 means personal. */
  workspace?: 'personal' | 'agency';
  agencyId?: string;
  assignedTo?: string;
  clientId?: string;
  /** The caller's agency membership on this trip (agency staff only). */
  agencyRole?: 'owner' | 'admin' | 'planner' | 'viewer';
  /** Planned trip window (drives per-day weather). */
  startDate?: string;
  endDate?: string;
  status?: 'draft' | 'planned' | 'ongoing' | 'completed';
  isDeleted?: boolean;
  /** M7.7: when the owner moved the trip to Recently deleted. */
  deletedAt?: string;
  /** A8: when an admin archived the trip (read-only; excluded from the active list). */
  archivedAt?: string;
  /**
   * Agency library only: the commercial state shown in the trips table. The
   * server batches it onto every row, so it costs no extra request.
   */
  agencySummary?: {
    clientName: string | null;
    packageState: 'none' | 'draft' | 'published';
    quoteStatus: 'draft' | 'sent' | 'accepted' | 'expired' | 'cancelled' | null;
    quoteNumber: string | null;
    proposalState: 'none' | 'active' | 'accepted' | 'declined' | 'expired';
  };
  version?: number;
  hasEdited?: boolean;
  /** Public share token — owner-only on the wire (Milestone 6 F6). */
  shareId?: string;
  /** Whether the share link is active — owner-only on the wire. */
  isPublic?: boolean;
  /** Milestone 8: private / unlisted (share link) / public (gallery listing). */
  visibility?: TripVisibility;
  /** First time the trip entered the gallery; cleared on unpublish. */
  publishedAt?: string | null;
  /** Gallery copy and the hide-exact-dates switch (absent until first publish). */
  gallery?: TripGallery;
  /** M8 G4: the public trip this draft was cloned from, if any. */
  clonedFrom?: TripClonedFrom;
  /** M8 G6: set when reports or an admin removed this trip from the gallery. */
  moderation?: TripModeration;
  /** Optimistic-concurrency counter (Milestone 6 §3.6) — moves on every write. */
  rev?: number;
  /** The caller's role on this trip (Milestone 6). Absent for legacy payloads. */
  role?: TripRole;
  /** Member list — visible to every member (used to render "who is on this trip"). */
  members?: TripMemberSummary[];
  tripDetails: ItineraryData;
  promptVersion?: string;
  generationMeta?: TripGenerationMeta;
  feedback?: TripFeedback;
  /** Group travellers used for expense splitting (Milestone 5). */
  participants?: TripParticipant[];
  /** Actual logged expenses against the planned budget (Milestone 5). */
  expenses?: TripExpense[];
  /** Base currency + cached FX rates for the trip (Milestone 5). */
  finance?: TripFinance;
  /** User-drawn custom routes on the map (Milestone 4). */
  customRoutes?: CustomRoute[];
  createdAt: string;
  updatedAt: string;
}

/* -------------------------------------------------------------------------- */
/* Collaboration (Milestone 6)                                                 */
/* -------------------------------------------------------------------------- */

export type TripRole = 'owner' | 'editor' | 'commenter' | 'viewer';

/** A member row as returned by `GET /:id/members`. */
export interface TripMember {
  userId: string;
  role: TripRole;
  joinedAt: string;
  /** F14: display name (or email local part) — visible to every member. */
  label?: string;
  /** F14: managed profile-photo URL, absent while the member keeps initials. */
  avatarUrl?: string;
  /** Email - populated for the owner's view only (F6). */
  email?: string;
  /** True on the caller's own row. */
  isYou?: boolean;
}

/** Embedded member shape on sanitized trip payloads (no email). */
export interface TripMemberSummary {
  userId: string;
  role: TripRole;
  invitedBy?: string;
  joinedAt?: string;
}

/** An invitation as seen in the owner's list — token hints, never raw tokens. */
export interface TripInviteInfo {
  enquiry?: { id: string; status: 'joined' | 'revoked' | 'expired' | 'access removed' | 'pending' };
  _id: string;
  role: Exclude<TripRole, 'owner'>;
  kind: 'link' | 'email';
  email?: string | null;
  tokenHint: string;
  expiresAt: string;
  maxUses: number;
  usedCount: number;
  revokedAt: string | null;
  createdAt: string;
}

/** F12f: the stay a suggestion names — enough for the card, nothing else. */
export interface StayProposal {
  name: string;
  location?: string;
  vibe?: string;
}

/**
 * F12b: ONE typed itinerary change TravelAI may SUGGEST. Never applied by the
 * bot — a human with edit access taps Apply through the normal save path (PUT
 * with required baseRev → versioned like any edit). Shape mirrors the server
 * `assistantProposalSchema` zod union exactly.
 */
export type AssistantProposal =
  | { kind: "title"; value: string }
  | { kind: "budget"; value: number }
  | { kind: "day_title"; day: number; value: string }
  | { kind: "day_tip"; day: number; value: string }
  | { kind: "swap_days"; from_day: number; to_day: number }
  | {
      kind: "move_activity";
      day: number;
      index: number;
      to_day: number;
      to_index: number;
      expect: string;
    }
  | { kind: "update_activity"; day: number; index: number; value: string; expect: string }
  | { kind: "add_activity"; day: number; index?: number; value: string }
  | {
      kind: "activity_choices";
      day: number;
      index?: number;
      expect?: string;
      options: string[];
    }
  | { kind: "add_stay"; day: number; value: StayProposal; expect?: string }
  | {
      kind: "stay_choices";
      day: number;
      expect?: string;
      options: StayProposal[];
    };

/**
 * F12b/F12f: the JSON envelope encrypted into a bot row when the answer
 * proposes changes. `proposal` is the single-edit legacy shape; `proposals`
 * carries a multi-edit set (server-validated to at most 3, disjoint days,
 * a picker always alone).
 */
export interface BotBubblePayload {
  v: 1;
  text: string;
  proposal?: AssistantProposal | null;
  proposals?: AssistantProposal[] | null;
}

/**
 * One comment row as returned by the `/comments` endpoints (Milestone 6 §19.5,
 * F6a). `userId` is deliberately NOT on the wire: identity ships as `label`
 * (email local-part) + `isYou`. A tombstone keeps its slot with an empty body.
 * On SSE frames `isYou` is the *author's* view — clients must not trust it
 * (they dedupe by `_id` and know their own rows from POST responses).
 */
export interface TripComment {
  _id: string;
  tripId: string;
  label: string;
  /** F14: managed profile-photo URL of the author, absent while they keep initials. */
  avatarUrl?: string;
  /** Empty string on a tombstone; `<b64 iv>.<b64 ct>` when `e2ee` (F10). */
  body: string;
  /**
   * F10: true → `body` is end-to-end ciphertext ONLY decryptable by members
   * with the trip's conversation key. Absent/false → the legacy plaintext
   * format renders verbatim (no migration: old rows stay plaintext).
   */
  e2ee?: boolean;
  /**
   * F12a: persona flag — this row is a @TravelAI answer the asker's browser
   * encrypted and posted. Rendered as the "TravelAI" participant regardless
   * of the row's actual author.
   */
  bot?: boolean;
  /** Optional day anchor (1..day count); absent = about the trip in general. */
  day?: number;
  /** True on rows authored by the caller (reliable in HTTP responses only). */
  isYou: boolean;
  createdAt: string;
  editedAt?: string;
  deletedAt?: string;
}

/**
 * A logged decision (Milestone 7, F9) — a comment promoted into a durable
 * "what we agreed" card. The server freezes `body` (a snapshot taken at
 * promotion), so it deliberately SURVIVES the comment being edited or even
 * tombstoned afterwards: decisions are history, not live thread state.
 *
 * `label` is the comment author (whose words are on record);
 * `markedByLabel` is whoever promoted it. On SSE frames `isYou` is the
 * promoter's view — same untrusted-on-frames rule as comments.
 */
export interface TripDecision {
  _id: string;
  tripId: string;
  /** The source comment; keeps the card linkable back to the thread. */
  commentId: string;
  label: string;
  markedByLabel: string;
  /** Snapshot of the comment body at promotion time. */
  body: string;
  /** F10: true → the snapshot body is end-to-end ciphertext. */
  e2ee?: boolean;
  day?: number;
  /** True when the caller promoted it (reliable in HTTP responses only). */
  isYou: boolean;
  createdAt: string;
  deletedAt?: string;
}

/**
 * One vote on a poll (Milestone 7, F13a). `choice` is the *sealed* option index:
 * the server never learns which option won, and the client decrypts each vote
 * with the trip key before tallying. `userId` is membership metadata (presence
 * publishes the same ids) — it is what makes `isYou` reliable on a broadcast
 * frame as well as on your own HTTP response.
 */
export interface TripPollVote {
  userId: string;
  label: string;
  /** Ciphertext of the chosen option index (`<b64 iv>.<b64 ct>`). */
  choice: string;
  at: string;
}

/**
 * A group poll (Milestone 7, F13a) — created and voted on from the chat.
 * `body` is the sealed `{ q, o[] }` payload (question + option labels), so a
 * poll is unreadable to the server exactly like a message.
 */
export interface TripPoll {
  _id: string;
  tripId: string;
  createdBy: string;
  /** Display label of whoever started it. */
  createdByLabel: string;
  /** True when the caller started this poll. */
  isYou: boolean;
  /** Sealed `{ q: string, o: string[] }`. */
  body: string;
  e2ee: boolean;
  votes: TripPollVote[];
  createdAt: string;
  closedAt?: string;
  deletedAt?: string;
}

/**
 * F10e: the state of ONE device key's envelope slot in the current epoch.
 * `wrapper`/`wrapperPub` are the (clear-text) envelope metadata the client
 * itself wrote; they exist so a keyholder can tell a slot the recipient can
 * actually open from a dead one that needs re-wrapping.
 */
export interface ChatKeySlot {
  /** The recipient device key this slot is addressed to. */
  pub: string;
  /** The wrapper's userId (`w`); null when the blob cannot be read. */
  wrapper?: string | null;
  /** The wrapper's device key (`wk`, v2 envelopes only); null for v1. */
  wrapperPub?: string | null;
}

/** What the E2EE key state route (F10) returns for `GET /:id/chat/keys`. */
export interface ChatKeyMember {
  userId: string;
  label: string;
  /** Base64 SPKI when this member has published a chat identity (newest). */
  pubKey?: string;
  /** Every device (browser) this member published from — F10d slots. */
  pubKeys?: string[];
  /** Which device keys already have an envelope for the current epoch. */
  envelopedPubKeys?: string[];
  /** F10e: the same slots with their wrapper metadata. */
  slots?: ChatKeySlot[];
  /** Whether the CURRENT epoch already has an envelope for this member. */
  hasEnvelope: boolean;
}

export interface ChatKeysState {
  /** Current conversation-key epoch; absent until the first bootstrap. */
  rotationRequired?: boolean;
  epoch?: number;
  /** The caller's first envelope (base64) — kept for older clients. */
  mine?: string;
  /** Every envelope addressed to this caller (any of their devices). */
  mineAll?: string[];
  members: ChatKeyMember[];
}

/** What a signed-in user sees before accepting an invite. */
export interface InvitePreview {
  trip: { title: string; destination?: string };
  role: Exclude<TripRole, 'owner'>;
  kind: 'link' | 'email';
  invitedBy?: string;
  expiresAt: string;
  emailBoundTo?: string;
}

export interface TripVersionSummary {
  version: number;
  title?: string;
  note?: string;
  savedAt: string;
  days: number;
  budget: number | null;
}

export interface TripVersionsResponse {
  success: boolean;
  currentVersion: number;
  hasEdited: boolean;
  versions: TripVersionSummary[];
}

export interface TripVersionDetails {
  success: boolean;
  version: number;
  title?: string;
  note?: string;
  savedAt: string;
  tripDetails: ItineraryData;
}

export interface TripInput {
  destination: string;
  title?: string;
  days: number;
  budget: number | string;
  startdate: string;
  enddate: string;
  interests: string[] | string;
  groupType: string;
  language?: TripLanguage;
  preferences?: TripPreferences;
  /** A2: set only by the agency wizard. */
  agencyId?: string;
}

export interface TripInsights {
  success: boolean;
  totalTrips: number;
  feedback: { up: number; down: number; total: number };
  avgQualityScore: number | null;
  variantStats: Record<string, { up: number; down: number; count: number }>;
  topDestinations: { name: string; count: number }[];
}
