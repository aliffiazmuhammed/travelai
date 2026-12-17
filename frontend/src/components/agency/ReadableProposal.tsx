import { formatMoney } from '@/lib/currency';
import { formatDateOnly } from '@/lib/date';
import type { AgencyReadableProposal } from '@/types/agency';

function ProposalList({ title, items, nested = false }: { title: string; items: string[]; nested?: boolean }) {
  if (!items.length) return null;
  const Heading = nested ? 'h6' : 'h5';
  return (
    <div className="space-y-2">
      <Heading className="font-semibold">{title}</Heading>
      <ul className="list-disc space-y-1 ps-5">
        {items.map((item, index) => <li key={index}>{item}</li>)}
      </ul>
    </div>
  );
}

export function ReadableProposal({ proposal }: { proposal: AgencyReadableProposal }) {
  const { pricing, practical, startDate, endDate } = proposal;
  const dates = [startDate, endDate !== startDate ? endDate : null]
    .filter(Boolean)
    .map(formatDateOnly)
    .join(' to ');

  return (
    <article className="space-y-6 break-words rounded-xl border border-border p-4 text-sm leading-relaxed sm:p-6">
      <header className="space-y-1">
        <h4 className="text-xl font-semibold">{proposal.title}</h4>
        <p>{proposal.agencyName}</p>
        {proposal.destination && <p>{proposal.destination}</p>}
        {dates && <p>{dates}</p>}
      </header>

      <ProposalList title="Trip highlights" items={proposal.highlights} />

      {proposal.days.map((day) => (
        <section key={day.day} className="space-y-3 border-t border-border pt-4">
          <h5 className="font-semibold">Day {day.day} · {day.title}</h5>
          {day.date && <p>{formatDateOnly(day.date)}</p>}
          {day.summary && <p>{day.summary}</p>}
          {day.activities.length > 0 && (
            <ul className="list-disc space-y-2 ps-5" aria-label="Activities">
              {day.activities.map((activity, index) => (
                <li key={index}>
                  <p className="font-medium">{activity.time ? `${activity.time} · ` : ''}{activity.title}</p>
                  {activity.location && <p>{activity.location}</p>}
                  {activity.description && <p className="whitespace-pre-line">{activity.description}</p>}
                </li>
              ))}
            </ul>
          )}
          {day.stays.length > 0 && (
            <ul className="list-disc space-y-2 ps-5" aria-label="Stays">
              {day.stays.map((stay, index) => (
                <li key={index}>
                  <p className="font-medium">{stay.name}{stay.location ? ` · ${stay.location}` : ''}</p>
                  {stay.description && <p>{stay.description}</p>}
                </li>
              ))}
            </ul>
          )}
          <ProposalList title="Food" items={day.food} nested />
          <ProposalList title="Transport" items={day.transport} nested />
          <ProposalList title="Day notes" items={day.notes} nested />
          {day.permitRequired && <p>Permit required</p>}
        </section>
      ))}

      {pricing && (
        <section className="space-y-3 border-t border-border pt-4">
          <h5 className="text-base font-semibold">Quote and terms</h5>
          <p className="capitalize">{pricing.number} · Version {pricing.version} · {pricing.status}</p>
          {pricing.validUntil && <p>Valid until {formatDateOnly(pricing.validUntil)}</p>}
          <dl className="space-y-1">
            <div className="flex flex-wrap justify-between gap-x-4"><dt>Total</dt><dd>{formatMoney(pricing.total, pricing.currency)}</dd></div>
            <div className="flex flex-wrap justify-between gap-x-4"><dt>Per person</dt><dd>{formatMoney(pricing.perPerson, pricing.currency)}</dd></div>
          </dl>
          <ProposalList title="Included" items={pricing.inclusions} nested />
          <ProposalList title="Excluded" items={pricing.exclusions} nested />
          <ProposalList title="Terms" items={pricing.terms} nested />
        </section>
      )}
      {practical && (
        <section className="space-y-3">
          <ProposalList title="Things to carry" items={practical.packingList} />
          <ProposalList title="Payment and cancellation" items={practical.paymentAndCancellation} />
        </section>
      )}
    </article>
  );
}
