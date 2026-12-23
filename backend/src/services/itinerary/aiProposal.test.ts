import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  aiProposalSchema,
  buildAiProposalResult,
  buildProposalPromptText,
  generateAiProposal,
  proposalToManualPlanInput,
} from './aiProposal.js';
import { manualPlanSchema } from './manualPlan.js';

test('aiProposalSchema rejects private fields and invalid date ranges', () => {
  // Rejects extra keys like chat messages, emails, phones, or join request notes
  for (const forbidden of [
    { messages: ['private chat'] },
    { introduction: 'please let me join' },
    { email: 'secret@example.com' },
    { phone: '+919876543210' },
    { applicationNote: 'first trek' },
  ]) {
    assert.equal(
      aiProposalSchema.safeParse({
        destination: 'Coorg',
        days: 2,
        interests: ['Nature'],
        ...forbidden,
      }).success,
      false
    );
  }

  // Rejects partial or inverted date pairs
  assert.equal(
    aiProposalSchema.safeParse({ destination: 'Coorg', days: 2, interests: ['Nature'], startDate: '2027-04-01' }).success,
    false
  );
  assert.equal(
    aiProposalSchema.safeParse({
      destination: 'Coorg',
      days: 2,
      interests: ['Nature'],
      startDate: '2027-04-05',
      endDate: '2027-04-01',
    }).success,
    false
  );
});

test('buildProposalPromptText excludes contact details and history and handles flexible budget/dates', () => {
  const input = aiProposalSchema.parse({
    destination: 'Coorg reach me at host@example.com or +91 98765 43210',
    days: 3,
    interests: ['Nature', 'Food'],
    pace: 'relaxed',
  });
  const prompt = buildProposalPromptText(input, 4);
  assert.doesNotMatch(prompt, /host@example\.com/);
  assert.doesNotMatch(prompt, /98765 43210/);
  assert.doesNotMatch(prompt, /Returning Traveller Personalization/);
  assert.match(prompt, /Flexible \/ undecided/);
  assert.match(prompt, /Group \(4\)/);
  assert.match(prompt, /Start Date: Flexible/);
});

test('buildAiProposalResult produces days compatible with manualPlanSchema', () => {
  const input = aiProposalSchema.parse({
    destination: 'Wayanad',
    days: 2,
    startDate: '2027-05-01',
    endDate: '2027-05-02',
    budgetPerPerson: 5500,
    interests: ['Nature'],
    pace: 'balanced',
  });
  const proposal = buildAiProposalResult(
    {
      trip_title: 'Wayanad Green Escape',
      season: 'Summer',
      highlights: ['Tea gardens', 'Waterfalls'],
      day_by_day_itinerary: [
        {
          day: 1,
          title: 'Arrival',
          activities: [
            'Check in to homestay',
            {
              title: 'Sunset viewpoint',
              time: '17:00',
              description: 'Short walk to the ridge.',
              location_name: 'Lakkidi Viewpoint',
              approx_cost: 200,
              coordinates: [11.512, 76.021],
            },
            {
              title: 'Invalid coords ignored',
              coordinates: [999, -999],
            },
          ],
        },
      ],
    },
    input,
    { provider: 'gemini', cached: false }
  );

  assert.equal(proposal.days.length, 1);
  assert.equal(proposal.days[0].activities[1].coordinates?.[0], 11.512);
  assert.equal(proposal.days[0].activities[2].coordinates, undefined);

  const manualInput = proposalToManualPlanInput(proposal, input, 3, 'attempt-123');
  const validated = manualPlanSchema.safeParse(manualInput);
  assert.equal(validated.success, true);
});

test('generateAiProposal deduplicates concurrent requests and propagates cancellation/failure cleanly', async () => {
  const trip = {
    _id: '000000000000000000000077' as any,
    workspace: 'personal' as const,
    members: [{ userId: 'u1' as any, role: 'owner' as const, joinedAt: new Date() }],
  };
  const input = aiProposalSchema.parse({
    destination: 'Hampi',
    days: 2,
    interests: ['Culture'],
    attemptId: 'dedupe-1',
  });

  let calls = 0;
  const fakeGen = async () => {
    calls += 1;
    await new Promise((resolve) => setTimeout(resolve, 25));
    return {
      text: JSON.stringify({
        trip_title: 'Hampi Heritage',
        day_by_day_itinerary: [{ day: 1, title: 'Ruins', activities: ['Virupaksha Temple'] }],
      }),
      provider: 'gemini' as const,
      cached: false,
    };
  };

  const [a, b] = await Promise.all([
    generateAiProposal(trip, 'u1', input, { generator: fakeGen }),
    generateAiProposal(trip, 'u1', input, { generator: fakeGen }),
  ]);
  assert.equal(calls, 1);
  assert.deepEqual(a, b);

  // Cancellation throws GenerationAbortedError
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    generateAiProposal(trip, 'u1', { ...input, attemptId: 'aborted-1' }, { signal: controller.signal, generator: fakeGen }),
    (err: any) => err.name === 'GenerationAbortedError'
  );

  // Provider failure surfaces clean 502 without leaking internal message
  await assert.rejects(
    generateAiProposal(trip, 'u1', { ...input, attemptId: 'fail-1' }, {
      generator: async () => { throw new Error('provider boom'); },
    }),
    (err: any) => err.statusCode === 502
  );
});
