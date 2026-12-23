import UserBlock from '../../models/UserBlock.js';
import { seatAvailable } from './capacity.js';
import crypto from 'crypto';
import TripInvite, { ITripInvite } from '../../models/TripInvite.js';
import Trip, { ITrip } from '../../models/Trip.js';
import { AppError } from '../../utils/AppError.js';
import { env } from '../../config/env.js';
import { ROLE_RANK, can, invitableRoleSchema, type TripRole } from './access.js';
import { emitTripUpdated } from './presence.js';
import User from '../../models/User.js';
import { notifyTripInvite } from '../mail/notify.js';

/**
 * Invitation mechanics (Milestone 6 §3.5, sprint E2).
 *
 * Token lifecycle: the raw token exists only at mint time and in the link the
 * owner shares; from then on only `sha256(token)` is stored. Redemption paths
 * fail **safe**: an unknown/expired/revoked token is always the same generic
 * 404 on lookup. When joining, a valid invitation use is reserved before
 * changing the roster. A retry can finish a reservation for the same account.
 */

export type InvitableRole = Exclude<TripRole, 'owner'>;

const sha256 = (value: string): string =>
  crypto.createHash('sha256').update(value).digest('hex');

/** 256-bit random token, URL-safe. Never persisted in this form. */
export function mintInviteToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function hashToken(rawToken: string): string {
  return sha256(String(rawToken || ''));
}

/** First characters of the raw token — safe enough to show to its owner. */
export function tokenHint(rawToken: string): string {
  return String(rawToken || '').slice(0, 6);
}

/** Where the invitee's browser should land. Derived per request, never guessed. */
export interface LinkOriginHints {
  /** The page the owner is actually on (`Origin` header) — strongest signal. */
  browserOrigin?: string | null;
  /** `X-Forwarded-Proto` + host of this very request (same-origin deploys). */
  sameOrigin?: string | null;
  /** `RENDER_EXTERNAL_URL`, the platform's own public URL, when present. */
  renderUrl?: string | null;
}

const LOOPBACK_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

const cleanOrigin = (value?: string | null): string => {
  const trimmed = String(value || '').trim().replace(/\/+$/, '');
  return /^https?:\/\//i.test(trimmed) ? trimmed : '';
};

/**
 * The single base an invite link may use. **Pure** so the precedence is
 * testable: a non-loopback browser origin always wins, because that is
 * literally the page the owner is looking at. Only when no real origin can be
 * observed do we fall back to configuration, and only then to localhost.
 *
 * This is what keeps production from handing out `http://localhost:8080/invite/…`
 * when `FRONTEND_URL` is unset (or left at its local-dev value) on Render.
 */
export function pickLinkOrigin(hints: LinkOriginHints = {}, configuredOrigin?: string): string {
  const browserOrigin = cleanOrigin(hints.browserOrigin);
  const sameOrigin = cleanOrigin(hints.sameOrigin);
  const renderUrl = cleanOrigin(hints.renderUrl);
  const configured = cleanOrigin(
    configuredOrigin === undefined ? (env.FRONTEND_URL || '').split(',')[0] : configuredOrigin
  );

  return (
    (browserOrigin && !LOOPBACK_ORIGIN.test(browserOrigin) ? browserOrigin : '') ||
    (configured && !LOOPBACK_ORIGIN.test(configured) ? configured : '') ||
    (sameOrigin && !LOOPBACK_ORIGIN.test(sameOrigin) ? sameOrigin : '') ||
    renderUrl ||
    configured ||
    browserOrigin ||
    sameOrigin ||
    'http://localhost:8080'
  );
}

/** The browser URL an invitee opens. Base is the deployed SPA. */
export function inviteLinkFor(rawToken: string, hints: LinkOriginHints = {}): string {
  return `${pickLinkOrigin(hints)}/invite/${rawToken}`;
}

/** The slice of an Express request needed to observe where it came from. */
export interface OriginCarrier {
  get(name: string): string | undefined;
  protocol?: string;
}

/**
 * Reads the origins a request exposes. `req.protocol` is proxy-aware because
 * `app.set('trust proxy', 1)` is on, and Render also sets the forwarding
 * headers explicitly.
 */
export function linkOriginHints(req: OriginCarrier): LinkOriginHints {
  const first = (value?: string) => String(value || '').split(',')[0].trim();
  const host = first(req.get('x-forwarded-host') || req.get('host'));
  const proto = first(req.get('x-forwarded-proto') || req.protocol).toLowerCase();
  return {
    browserOrigin: req.get('origin') || null,
    sameOrigin: host && (proto === 'http' || proto === 'https') ? `${proto}://${host}` : null,
    renderUrl: process.env.RENDER_EXTERNAL_URL || null,
  };
}

export function resolveTtlHours(requested?: unknown): number {
  const value = Number(requested);
  if (Number.isFinite(value) && value > 0) return value;
  return env.INVITE_TTL_HOURS;
}

export function resolveMaxUses(requested?: unknown): number {
  const value = Number(requested);
  if (Number.isFinite(value) && value >= 1) return Math.floor(value);
  return env.INVITE_DEFAULT_MAX_USES;
}

export interface CreateInviteInput {
  tripId: string;
  createdBy: string;
  role: unknown;
  kind: unknown;
  email?: unknown;
  maxUses?: unknown;
  ttlHours?: unknown;
  /** Where to point the invite link (see {@link pickLinkOrigin}). */
  linkOrigins?: LinkOriginHints;
}

export interface CreateInviteResult {
  invite: ITripInvite;
  /** The shared-once token, already embedded in the link. */
  link: string;
}

/** Creates the invite row and returns the raw link exactly once. */
export async function createTripInvite(input: CreateInviteInput): Promise<CreateInviteResult> {
  const parsedRole = invitableRoleSchema.safeParse(input.role);
  if (!parsedRole.success) {
    throw new AppError('Choose a role of editor, commenter or viewer for the invitation.', 400);
  }

  const kind = input.kind === 'email' ? 'email' : 'link';
  let email: string | undefined;
  if (kind === 'email') {
    email = String(input.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new AppError('Enter the email address this invitation should be bound to.', 400);
    }
  }

  // An email-bound invite is single-use by definition — it names one person.
  const maxUses = kind === 'email' ? 1 : resolveMaxUses(input.maxUses);

  const rawToken = mintInviteToken();
  const invite = await TripInvite.create({
    tripId: input.tripId,
    tokenHash: hashToken(rawToken),
    tokenHint: tokenHint(rawToken),
    role: parsedRole.data,
    kind,
    email,
    createdBy: input.createdBy,
    expiresAt: new Date(Date.now() + resolveTtlHours(input.ttlHours) * 60 * 60 * 1000),
    maxUses,
    acceptedBy: [],
  });

  const link = inviteLinkFor(rawToken, input.linkOrigins);
  void notifyTripInvite({ invite, link });
  return { invite, link };
}

/** Owner-facing projection — no raw token ever makes it back out. */
export function projectInvite(invite: ITripInvite) {
  return {
    _id: String(invite._id),
    role: invite.role,
    kind: invite.kind,
    email: invite.email ?? null,
    tokenHint: invite.tokenHint,
    expiresAt: invite.expiresAt,
    maxUses: invite.maxUses,
    usedCount: (invite.acceptedBy || []).length,
    revokedAt: invite.revokedAt ?? null,
    createdAt: invite.createdAt,
  };
}

export async function revokeTripInvite(tripId: string, inviteId: string): Promise<ITripInvite> {
  const invite = await TripInvite.findOneAndUpdate(
    {
      _id: inviteId, tripId, revokedAt: null,
      $or: [{ enquiryId: null }, { 'acceptedBy.0': { $exists: false } }],
    },
    { revokedAt: new Date() },
    { new: true }
  );
  if (!invite) {
    throw new AppError('That invitation was not found or is already revoked.', 404);
  }
  return invite;
}

/* -------------------------------------------------------------------------- */
/*  Redemption                                                                  */
/* -------------------------------------------------------------------------- */

export interface InvitePreview {
  trip: { title: string; destination?: string };
  role: InvitableRole;
  kind: 'link' | 'email';
  invitedBy?: string;
  expiresAt: Date;
  emailBoundTo?: string;
}

function resolveTripHeadline(trip: any): { title: string; destination?: string } {
  const title = String(trip?.title || trip?.tripDetails?.trip_title || 'A shared trip');
  const destination = trip?.generationMeta?.request?.destination;
  return { title, destination: destination ? String(destination) : undefined };
}

/**
 * Preview: tells a signed-in user what they would join. Never consumes a use.
 */
export async function previewInvite(rawToken: string, viewerEmail?: string): Promise<InvitePreview> {
  const invite = await TripInvite.findOne({
    tokenHash: hashToken(rawToken),
    enquiryId: null,
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  });
  if (!invite) {
    throw new AppError('This invite link is invalid or has expired.', 404);
  }

  const trip = await Trip.findOne({ _id: invite.tripId, isDeleted: { $ne: true } }).select(
    'title tripDetails.trip_title generationMeta.request.destination isDeleted isIdeaDraft fellowship'
  );
  if (!trip || ((trip.isIdeaDraft || trip.fellowship) && !env.ENABLE_FELLOWSHIP_RECRUITMENT)) {
    throw new AppError('This invite link is invalid or has expired.', 404);
  }

  let invitedBy: string | undefined;
  try {
    const creator = await User.findOne({ _id: invite.createdBy }).select('name email');
    // Prefer the display name the inviter chose; the email local-part is only a
    // last resort for legacy accounts that never set one.
    invitedBy =
      String(creator?.name ?? '').trim() ||
      String(creator?.email ?? '').split('@')[0] ||
      undefined;
  } catch {
    /* name hint is best-effort */
  }

  return {
    trip: resolveTripHeadline(trip),
    role: invite.role,
    kind: invite.kind,
    invitedBy,
    expiresAt: invite.expiresAt,
    emailBoundTo: invite.email,
  };
}

export interface RedeemResult {
  trip: any;
  invite: ITripInvite;
  role: InvitableRole;
  /** True when the caller was already a member (no consume / idempotent). */
  alreadyMember: boolean;
}

/**
 * E-mail binding: only the invited address may accept an email invite. Returns
 * a friendly 403 (the invitee already knows the trip exists — the invite target
 * — so unlike trip probing, hiding existence would only add confusion).
 */
function assertEmailBinding(invite: ITripInvite, userEmail: string): void {
  if (invite.email && invite.email !== String(userEmail || '').toLowerCase()) {
    throw new AppError('This invitation was sent to a different email address.', 403);
  }
}

export async function appliedEnquiryHashes(tripId: unknown) {
  return (await Trip.findById(tripId).select('+appliedEnquiryInviteHashes').lean())?.appliedEnquiryInviteHashes;
}

export async function redeemInvite(rawToken: string, user: { id: string; email?: string }): Promise<RedeemResult> {
  const invite = await TripInvite.findOne({
    tokenHash: hashToken(rawToken),
    enquiryId: null,
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  });
  if (!invite) {
    throw new AppError('This invite link is invalid or has expired.', 404);
  }

  assertEmailBinding(invite, String(user.email || ''));
  const tripScope = { _id: invite.tripId, isDeleted: { $ne: true } };
  const trip = await Trip.findOne(tripScope);
  if (!trip) {
    throw new AppError('This invite link is invalid or has expired.', 404);
  }

  const isFellowship = Boolean(trip.isIdeaDraft || trip.fellowship);
  if (isFellowship) {
    if (!env.ENABLE_FELLOWSHIP_RECRUITMENT) throw new AppError('This invitation is unavailable.', 404);
    const host = trip.members.find(member => member.role === 'owner')?.userId;
    if (!host || trip.moderation?.hiddenAt || !await User.exists({ _id: host, status: 'active', accountType: 'personal' }) || await UserBlock.exists({ $or: [
      { blockerId: host, blockedId: user.id }, { blockerId: user.id, blockedId: host },
    ] })) throw new AppError('This invitation is unavailable.', 404);
  }
  const role = invite.role;
  const activeInvite = {
    _id: invite._id,
    enquiryId: null,
    revokedAt: null,
    $expr: { $gt: ['$expiresAt', '$$NOW'] },
  };

  const existingMember = trip.members?.find((member) => String(member.userId) === user.id);
  if (existingMember) {
    if (can(existingMember.role, role)) {
      return { trip, invite, role: existingMember.role as InvitableRole, alreadyMember: true };
    }
    if (!(await TripInvite.exists(activeInvite))) {
      throw new AppError('This invite link is no longer valid.', 410);
    }
    // Match lower roles on the same member so concurrent upgrades and removals win safely.
    const lowerRoles = (Object.keys(ROLE_RANK) as TripRole[]).filter((value) => !can(value, role));
    const upgrade = await Trip.updateOne(
      { ...tripScope, members: { $elemMatch: { userId: user.id, role: { $in: lowerRoles } } } },
      { $set: { 'members.$.role': role } },
    );
    const fresh = await Trip.findOne(tripScope);
    const member = fresh?.members?.find((entry) => String(entry.userId) === user.id);
    if (!member) throw new AppError('Trip access changed. Ask the owner for a new invitation.', 409);
    if (upgrade.modifiedCount) emitTripUpdated(String(trip._id));
    return { trip: fresh, invite, role: member.role as InvitableRole, alreadyMember: true };
  }

  if ((trip.members?.length ?? 0) >= Math.min(env.TRIP_MAX_MEMBERS, trip.fellowship?.capacity ?? Infinity)) {
    throw new AppError('This trip has reached its collaborator limit.', 409);
  }

  // Claim before touching membership. Expiry and revocation compete with this
  // write, and only the same account can resume an interrupted reservation.
  const claimed = await TripInvite.findOneAndUpdate(
    {
      ...activeInvite,
      $or: [
        { reservedBy: user.id },
        {
          acceptedBy: { $ne: user.id },
          $expr: { $lt: [{ $size: { $ifNull: ['$acceptedBy', []] } }, '$maxUses'] },
        },
      ],
    },
    { $addToSet: { acceptedBy: user.id, reservedBy: user.id } },
    { new: true },
  );
  if (!claimed) throw new AppError('This invite link is no longer valid or has no uses left.', 410);

  // Record application in the same write as membership. Even after member
  // removal, replaying this reservation cannot add the account again.
  const claimKey = sha256(`${invite._id}:${user.id}`);
  const result = await Trip.updateOne(
    {
      ...tripScope,
      ...(isFellowship && { 'moderation.hiddenAt': null, rev: trip.rev }),
      'members.userId': { $ne: user.id },
      appliedGroupInviteClaims: { $ne: claimKey },
      ...(isFellowship && { recruitment: 'open' }),
      ...seatAvailable(isFellowship),
      [`members.${env.TRIP_MAX_MEMBERS - 1}`]: { $exists: false },
    },
    {
      $push: {
        members: {
          userId: user.id,
          role,
          invitedBy: invite.createdBy,
          joinedAt: new Date(),
        },
      },
      $addToSet: { appliedGroupInviteClaims: claimKey },
    }
  );

  const fresh = await Trip.findOne(tripScope);
  const member = fresh?.members?.find((entry) => String(entry.userId) === user.id);
  if (!member) {
    throw new AppError('Could not join this trip. It may be full or the owner may have removed your access.', 409);
  }
  if (result.modifiedCount) emitTripUpdated(String(trip._id));
  return { trip: fresh, invite: claimed, role: member.role as InvitableRole, alreadyMember: !result.modifiedCount };
}
