import { Types } from 'mongoose';
import Trip from '../src/models/Trip.js';

// Fresh unsaved documents per test. No database, accounts or network required.
export function baseline() {
  const host = new Types.ObjectId();
  const applicant = new Types.ObjectId();
  const outsider = new Types.ObjectId();
  const agency = { userId: new Types.ObjectId(), agencyId: new Types.ObjectId() };
  const plan = {
    userId: host,
    title: 'Trail weekend',
    status: 'planned',
    createdAt: new Date('2026-01-01T00:00:00Z'),
    tripDetails: {
      trip_title: 'Trail weekend',
      duration_days: 1,
      budget_per_person: 6000,
      day_by_day_itinerary: [{ day: 1, title: 'Trail', activities: [] }],
    },
    members: [{ userId: host, role: 'owner' }],
  };
  return {
    host, applicant, outsider, agency,
    privateTrip: new Trip(plan),
    shared: new Trip({
      ...plan, visibility: 'unlisted', isPublic: true, shareId: 'fixture-link',
      members: [...plan.members, { userId: applicant, role: 'commenter' }],
    }),
    published: new Trip({ ...plan, visibility: 'public', publishedAt: plan.createdAt }),
    commercial: new Trip({
      ...plan, ...agency, workspace: 'agency', members: [{ userId: agency.userId, role: 'owner' }],
    }),
  };
}
