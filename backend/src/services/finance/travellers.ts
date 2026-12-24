/**
 * Who is on the expense ledger (issue #43).
 *
 * Trip members belong on the ledger without the host typing their names: an
 * accepted member gets a traveller row linked to their account, and a member
 * who leaves keeps that row, marked departed, so past expenses and balances
 * stay intact. Pure, so the rules are unit-testable.
 */

export interface TravellerRow {
  _id?: unknown;
  name: string;
  isMe?: boolean;
  userId?: unknown;
  departedAt?: Date | null;
}

export type TravellerPlan =
  | { kind: 'add'; row: { name: string; userId: string } }
  | { kind: 'link'; participantId: string }
  | { kind: 'rejoin'; participantId: string }
  | { kind: 'none' };

/** Same cap as the participant schema's `name` field. */
const NAME_MAX = 60;

const normalizeName = (value: unknown): string => String(value ?? '').trim().toLowerCase();

export const isDeparted = (row: Pick<TravellerRow, 'departedAt'> | undefined): boolean =>
  Boolean(row?.departedAt);

/** The ledger name for a member: their display name or handle, trimmed to fit. */
export function travellerName(label: string): string {
  return String(label ?? '').trim().slice(0, NAME_MAX).trim() || 'Traveller';
}

/**
 * Decides how one member joins the ledger:
 * - their own row exists → nothing to do, or `rejoin` when it was departed;
 * - the host already typed their name on an unlinked, current row → `link` it;
 * - otherwise → `add` a new row linked to their account.
 */
export function planMemberTraveller(
  participants: TravellerRow[] | undefined,
  userId: string,
  label: string,
  options: { claimIsMe?: boolean } = {}
): TravellerPlan {
  const rows = Array.isArray(participants) ? participants : [];
  const own = rows.find((row) => row?.userId && String(row.userId) === String(userId));
  if (own) {
    return isDeparted(own) ? { kind: 'rejoin', participantId: String(own._id) } : { kind: 'none' };
  }

  const open = (row: TravellerRow) => row && !row.userId && !isDeparted(row) && row._id != null;
  // The "you" row was typed by the host for themselves: only the host claims it.
  if (options.claimIsMe) {
    const mine = rows.find((row) => open(row) && row.isMe);
    if (mine) return { kind: 'link', participantId: String(mine._id) };
  }

  const name = travellerName(label);
  const typed = rows.find(
    (row) => open(row) && !row.isMe && normalizeName(row.name) === normalizeName(name)
  );
  if (typed) return { kind: 'link', participantId: String(typed._id) };

  return { kind: 'add', row: { name, userId: String(userId) } };
}

/**
 * Who an equal split is shared between: everyone still on the trip, plus any
 * departed traveller who already shared this expense (re-splitting a past
 * spend after an amount or currency change must not wipe their part of it).
 * Ledger order is kept so the rounding cent lands deterministically.
 */
export function splitTravellerIds(
  participants: TravellerRow[] | undefined,
  previousShares: { participantId?: unknown }[] = []
): string[] {
  const shared = new Set(
    (Array.isArray(previousShares) ? previousShares : []).map((share) => String(share?.participantId))
  );
  return (Array.isArray(participants) ? participants : [])
    .filter((row) => row && row._id != null)
    .filter((row) => !isDeparted(row) || shared.has(String(row._id)))
    .map((row) => String(row._id));
}

/**
 * A member who leaves or is removed keeps their ledger row (and its account
 * link, so a return reuses it); the row is only marked departed. Returns true
 * when a row changed.
 */
export function markTravellerDeparted(
  participants: TravellerRow[] | undefined,
  userId: string,
  when: Date = new Date()
): boolean {
  let changed = false;
  for (const row of Array.isArray(participants) ? participants : []) {
    if (row?.userId && String(row.userId) === String(userId) && !isDeparted(row)) {
      row.departedAt = when;
      changed = true;
    }
  }
  return changed;
}

/**
 * One-off backfill (issue #43): brings a trip's ledger in line with its
 * current members. Every member is linked, re-activated or added exactly once,
 * and a linked row whose account is no longer a member is marked departed.
 * Mutates `participants`; returns true when anything changed.
 */
export function mergeMemberTravellers(
  participants: TravellerRow[],
  members: { userId: string; label: string; role?: string }[],
  options: { makeId: () => unknown; when?: Date }
): boolean {
  const when = options.when ?? new Date();
  let changed = false;

  for (const member of members) {
    const plan = planMemberTraveller(participants, member.userId, member.label, {
      claimIsMe: member.role === 'owner',
    });
    if (plan.kind === 'add') {
      participants.push({ _id: options.makeId(), ...plan.row });
    } else if (plan.kind === 'link' || plan.kind === 'rejoin') {
      const row = participants.find((entry) => String(entry._id) === plan.participantId)!;
      if (plan.kind === 'link') row.userId = member.userId;
      else row.departedAt = undefined;
    } else {
      continue;
    }
    changed = true;
  }

  const current = new Set(members.map((member) => String(member.userId)));
  for (const row of participants) {
    if (row?.userId && !current.has(String(row.userId)) && !isDeparted(row)) {
      row.departedAt = when;
      changed = true;
    }
  }
  return changed;
}

/**
 * Finishes a traveller-list save: the client's rows (already reconciled), plus
 * every existing account-linked row the client left out. Members are on the
 * ledger by membership, and departed travellers carry past balances, so
 * neither can be deleted from the settings list — only typed names can.
 * A kept row's departure is carried over as well.
 */
export function keepLinkedTravellers<T extends TravellerRow>(
  existing: T[] | undefined,
  rows: TravellerRow[]
): TravellerRow[] {
  const before = Array.isArray(existing) ? existing : [];
  const byId = new Map(before.map((row) => [String(row?._id), row]));
  const result: TravellerRow[] = rows.map((row) => {
    const previous = row._id != null ? byId.get(String(row._id)) : undefined;
    return previous?.departedAt ? { ...row, departedAt: previous.departedAt } : row;
  });
  const claimed = new Set(rows.filter((row) => row._id != null).map((row) => String(row._id)));
  for (const row of before) {
    if (row?.userId && !claimed.has(String(row._id))) {
      result.push({
        _id: row._id,
        name: row.name,
        isMe: Boolean(row.isMe),
        userId: row.userId,
        ...(row.departedAt ? { departedAt: row.departedAt } : {}),
      });
    }
  }
  return result;
}
