import type { ExportDocument } from './document.js';
import type { ExportRenderBrand } from './render.js';

/** Explicit client-facing fields. Keep the renderer DTO and internal estimates on the server. */
export function projectClientProposalText(doc: ExportDocument, sections: ExportRenderBrand = {}) {
  const { trip, quote } = doc;
  return {
    title: trip.title,
    agencyName: doc.agency.name,
    destination: trip.destination,
    startDate: trip.startDate,
    endDate: trip.endDate,
    highlights: sections.showOverview === false ? [] : doc.recommendations,
    days: trip.days.map((day) => ({
      day: day.day,
      date: day.date,
      title: day.title,
      summary: day.summary,
      activities: day.activities.map(({ title, time, description, location }) => ({
        title, time, description, location,
      })),
      stays: day.stay.map(({ name, location, description }) => ({ name, location, description })),
      food: day.food,
      transport: day.transport,
      notes: day.tips,
      permitRequired: day.permitRequired,
    })),
    pricing: quote && sections.showPricing !== false ? {
      number: quote.number,
      version: quote.version,
      status: quote.status,
      validUntil: quote.validUntil,
      currency: quote.currency,
      total: quote.total,
      perPerson: quote.perPerson,
      inclusions: quote.inclusions,
      exclusions: quote.exclusions,
      terms: quote.terms,
    } : null,
    practical: sections.showPractical === false ? null : {
      packingList: doc.thingsToCarry,
      paymentAndCancellation: doc.cancellationPolicy,
    },
  };
}
