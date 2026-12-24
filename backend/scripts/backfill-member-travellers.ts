/**
 * One-off backfill for issue #43: puts every current trip member on the
 * trip's expense ledger (`participants`), linked to their account.
 *
 * Uses the same rules as approval (`mergeMemberTravellers`): a member's own
 * linked row is kept (re-activated if it was departed), a name the host
 * already typed is linked rather than duplicated, the host claims the unlinked
 * "you" row, and anyone else gets a new row named after their display name or
 * handle. A linked row whose account is no longer a member is marked departed.
 * Expenses are never touched, so past balances stay exactly as they were.
 *
 * Idempotent: a second run changes nothing. Each trip is written with a
 * `rev` guard (and bumps `rev`, so open clients refetch); a trip edited
 * mid-run is skipped and reported, and a re-run picks it up.
 *
 * Run: npm run migrate:member-travellers            (dry run, reports only)
 *      npm run migrate:member-travellers -- --apply (writes)
 */
import mongoose, { Types } from 'mongoose';
import dotenv from 'dotenv';
import { mergeMemberTravellers } from '../src/services/finance/travellers.js';

dotenv.config();

const MONGODB_URI = process.env.MONGODB_URI ?? '';
const APPLY = process.argv.includes('--apply');
const TAG = 'migrate:member-travellers';

function labelOf(user: any): string {
  const name = String(user?.name ?? '').trim();
  if (name) return name;
  const handle = String(user?.profile?.handle ?? '').trim();
  if (handle) return handle;
  return String(user?.email ?? '').split('@')[0] ?? '';
}

async function run(): Promise<void> {
  if (!MONGODB_URI) {
    console.error(`${TAG} — MONGODB_URI is not set. Aborting (nothing was changed).`);
    process.exit(1);
  }

  await mongoose.connect(MONGODB_URI);
  console.log(`${TAG} — connected (${APPLY ? 'applying' : 'dry run'})`);

  const trips = mongoose.connection.collection('trips');
  const users = mongoose.connection.collection('users');

  // Only trips shared with someone besides the creator can be missing a member row.
  const cursor = trips.find(
    { isDeleted: { $ne: true }, 'members.1': { $exists: true } },
    { projection: { _id: 1, rev: 1, members: 1, participants: 1 } }
  );

  let scanned = 0;
  let changed = 0;
  let written = 0;
  let skipped = 0;

  for await (const trip of cursor) {
    scanned += 1;
    const members: any[] = Array.isArray(trip.members) ? trip.members : [];
    const people = await users
      .find({ _id: { $in: members.map((member) => member.userId) } })
      .project({ _id: 1, name: 1, email: 1, 'profile.handle': 1 })
      .toArray();
    const byId = new Map(people.map((user) => [String(user._id), user]));

    const participants: any[] = Array.isArray(trip.participants)
      ? trip.participants.map((row: any) => ({ ...row }))
      : [];
    const merged = mergeMemberTravellers(
      participants,
      members.map((member) => ({
        userId: String(member.userId),
        label: labelOf(byId.get(String(member.userId))),
        role: member.role,
      })),
      { makeId: () => new Types.ObjectId() }
    );
    if (!merged) continue;
    changed += 1;

    // Stored ids stay ObjectIds; new rows match the schema defaults.
    const rows = participants.map((row) => ({
      ...row,
      isMe: Boolean(row.isMe),
      userId: row.userId ? new Types.ObjectId(String(row.userId)) : undefined,
    })).map((row) => {
      if (row.userId === undefined) delete row.userId;
      if (!row.departedAt) delete row.departedAt;
      return row;
    });

    if (!APPLY) continue;
    const result = await trips.updateOne(
      { _id: trip._id, rev: trip.rev },
      { $set: { participants: rows }, $inc: { rev: 1 } }
    );
    if (result.modifiedCount === 1) written += 1;
    else skipped += 1;
  }

  console.log(
    `${TAG} — scanned ${scanned}, needing changes ${changed}, written ${written}, skipped (edited mid-run) ${skipped}`
  );
  if (!APPLY && changed > 0) console.log(`${TAG} — dry run: re-run with --apply to write.`);
  if (skipped > 0) process.exitCode = 1;
}

run()
  .catch((error) => {
    console.error(`${TAG} — failed:`, error);
    process.exitCode = 1;
  })
  .finally(() => mongoose.connection.close());
