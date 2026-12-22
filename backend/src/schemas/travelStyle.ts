import { z } from 'zod';

export const styleFields = ['pace', 'languages', 'interests', 'origin'] as const;
const audience = z.array(z.enum(styleFields)).max(styleFields.length);
const text = z.string().trim().max(100).regex(/^[\p{L}\p{M} ,’'&-]*$/u,
  'Use words only. Leave out contact details, addresses and links.');
export const travelStyleSchema = z.object({
  pace: z.enum(['', 'relaxed', 'balanced', 'active']),
  languages: text, interests: text, origin: text.max(60),
  publicFields: audience, introductionFields: audience,
}).strict().transform(style => {
  // Clearing a field also clears its permission, including when later re-entered.
  for (const key of ['publicFields', 'introductionFields'] as const) {
    style[key] = styleFields.filter(field => style[field] && style[key].includes(field));
  }
  return style;
});

export type TravelStyle = z.infer<typeof travelStyleSchema>;
export type VisibleStyle = Partial<Pick<TravelStyle, typeof styleFields[number]>>;

export function visibleStyle(input: unknown, audience: 'publicFields' | 'introductionFields') {
  const parsed = travelStyleSchema.safeParse(input);
  if (!parsed.success || !parsed.data[audience].length) return {};
  const travelStyle: VisibleStyle = {};
  for (const field of parsed.data[audience]) Object.assign(travelStyle, { [field]: parsed.data[field] });
  return { travelStyle };
}
