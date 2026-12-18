import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Error as MongooseError } from 'mongoose';
import { baseline } from '../../../scripts/fellowshipFixtures.js';
import Trip from '../../models/Trip.js';
import { sanitizeTripFor } from '../../utils/sanitizeTrip.js';
import { roleOf } from '../collab/access.js';
import { projectPublicTrip } from '../collab/publicTrip.js';
import { projectGalleryTrip, projectGalleryTripSummary } from './projection.js';
import { withItineraryDefaults } from '../../../../frontend/src/lib/itineraryDefaults.js';
import { toGalleryDays, tripTitle } from '../../../../mobile/src/lib/personalTrip.js';

test('legacy trip documents validate and retain independent access lists', async () => {
  const { host, applicant, outsider, agency, privateTrip, shared, published, commercial } = baseline();
  for (const trip of [privateTrip, shared, published, commercial]) {
    await trip.validate();
    assert.equal(roleOf(trip, String(outsider)), null);
  }
  assert.equal(privateTrip.visibility, 'private');
  assert.equal(roleOf(privateTrip, String(host)), 'owner');
  assert.equal(roleOf(privateTrip, String(applicant)), null);
  assert.equal(roleOf(published, String(applicant)), null);
  assert.equal(roleOf(shared, String(applicant)), 'commenter');
  assert.equal(roleOf(commercial, String(host)), null);
  assert.equal(roleOf(commercial, String(agency.userId)), 'owner');
  assert.equal(roleOf(published, String(agency.userId)), null);
});

test('member detail preserves the plan while restricting owner fields', () => {
  const { shared } = baseline();
  const owner = sanitizeTripFor(shared, 'owner');
  const member = sanitizeTripFor(shared, 'commenter');
  assert.equal(owner.shareId, 'fixture-link');
  assert.equal(owner.isPublic, true);
  for (const key of ['versions', 'shareId', 'isPublic', 'generationMeta']) {
    assert.equal(key in member, false, key);
  }
  assert.deepEqual(member.tripDetails, owner.tripDetails);
  assert.equal(tripTitle(member), 'Trail weekend');
  assert.equal(toGalleryDays(member.tripDetails.day_by_day_itinerary)[0].title, 'Trail');
  assert.equal(withItineraryDefaults(member.tripDetails).duration_days, 1);
});

test('share links and gallery entries retain distinct wire shapes', () => {
  const { shared, published } = baseline();
  const publisher = { handle: 'trail_host', name: 'Host' };
  const link = projectPublicTrip(shared);
  const card = projectGalleryTripSummary(published, publisher);
  const detail = projectGalleryTrip(published, publisher);
  assert.deepEqual(Object.keys(link).sort(),
    ['_id', 'createdAt', 'customRoutes', 'status', 'title', 'tripDetails']);
  assert.deepEqual(Object.keys(card).sort(), [
    '_id', 'dates', 'destination', 'durationDays', 'groupType', 'publishedAt',
    'publisher', 'season', 'summary', 'tags', 'title',
  ]);
  assert.deepEqual(detail, { ...card, itinerary: detail.itinerary, customRoutes: [] });
  assert.equal(detail.itinerary.day_by_day_itinerary[0].title, 'Trail');
  assert.doesNotMatch(JSON.stringify([link, card, detail]), /fixture-link|budget_per_person|members/);
});

test('an explicit idea draft round-trips with an owner and no invented plan', async () => {
  const { host, outsider, agency } = baseline();
  const draft = new Trip({ userId: host, title: 'Open weekend', isIdeaDraft: true });
  await draft.validate();
  const reloaded = Trip.hydrate(draft.toObject());
  assert.equal(reloaded.isIdeaDraft, true);
  assert.equal(reloaded.status, 'draft');
  assert.equal(reloaded.visibility, 'private');
  assert.equal(roleOf(reloaded, String(host)), 'owner');
  assert.equal(roleOf(reloaded, String(outsider)), null);
  assert.equal(roleOf(reloaded, String(agency.userId)), null);
  assert.deepEqual(reloaded.tripDetails, { trip_title: 'Open weekend', day_by_day_itinerary: [] });
  assert.equal(reloaded.startDate, undefined);
  assert.equal(reloaded.endDate, undefined);
  assert.equal(reloaded.customRoutes.length, 0);
  assert.equal(tripTitle(reloaded), 'Open weekend');
  assert.deepEqual(toGalleryDays(reloaded.tripDetails.day_by_day_itinerary), []);
});

test('an idea cannot be created without a title, shared or placed in an agency', async () => {
  const { host, agency } = baseline();
  for (const invalid of [
    { title: ' ' }, { visibility: 'public' }, { isPublic: true }, { shareId: 'link' },
    { workspace: 'agency', agencyId: agency.agencyId },
  ]) {
    const draft = new Trip({ userId: host, title: 'Idea', isIdeaDraft: true, ...invalid });
    await assert.rejects(draft.validate(), MongooseError.ValidationError);
  }
});

test('legacy unmarked records retain their original validation and defaults', async () => {
  const { host } = baseline();
  const draft = new Trip({ userId: host, status: 'draft', title: 'Open weekend' });
  await assert.rejects(draft.validate(), (error) =>
    error instanceof MongooseError.ValidationError && error.errors.tripDetails?.kind === 'required'
  );
  draft.tripDetails = { trip_title: draft.title };
  await draft.validate();
  const web = withItineraryDefaults(draft.tripDetails);
  assert.deepEqual(web.day_by_day_itinerary, []);
  assert.equal(web.duration_days, 1);
  assert.equal(web.budget_per_person, 0);
  assert.equal(tripTitle(draft), 'Open weekend');
  assert.deepEqual(toGalleryDays(draft.tripDetails.day_by_day_itinerary), []);
});
