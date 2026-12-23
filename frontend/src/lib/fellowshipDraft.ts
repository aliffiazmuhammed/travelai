import { z } from "zod";

const form = z.object({
  title: z.string(), destination: z.string(), introduction: z.string(),
  month: z.string(), origin: z.string(), min: z.string(), max: z.string(),
  currency: z.enum(["INR", "USD", "EUR", "GBP"]),
  pace: z.enum(["", "relaxed", "balanced", "active"]),
  capacity: z.string(), interests: z.string(), languages: z.string(), flexibleDetails: z.string(),
});
export type IdeaForm = z.infer<typeof form>;
export type Fellowship = Pick<IdeaForm, "destination" | "introduction"> &
  Partial<Pick<IdeaForm, "origin" | "month" | "pace" | "interests" | "languages" | "flexibleDetails">> & {
    capacity: number;
    budget?: { min: number; max: number; currency: IdeaForm["currency"] };
  };
export type Idea = Fellowship & { title: string };

export function toForm(limit: number, title = "", idea?: Fellowship): IdeaForm {
  return {
    title, destination: idea?.destination ?? "", introduction: idea?.introduction ?? "",
    month: idea?.month ?? "", origin: idea?.origin ?? "", pace: idea?.pace ?? "",
    capacity: String(idea?.capacity ?? Math.min(4, limit)),
    min: idea?.budget?.min.toString() ?? "", max: idea?.budget?.max.toString() ?? "",
    currency: idea?.budget?.currency ?? "INR", interests: idea?.interests ?? "",
    languages: idea?.languages ?? "", flexibleDetails: idea?.flexibleDetails ?? "",
  };
}

export function fromSearch(limit: number, search: string): IdeaForm {
  const params = new URLSearchParams(search);
  const values = toForm(limit);
  values.destination = (params.get("q") ?? "").slice(0, 100);
  values.interests = (params.get("interests") ?? "").slice(0, 120);
  values.origin = (params.get("origin") ?? "").slice(0, 80);
  const pace = form.shape.pace.safeParse(params.get("pace"));
  if (pace.success) values.pace = pace.data;
  const currency = form.shape.currency.safeParse(params.get("currency"));
  if (currency.success) {
    values.currency = currency.data;
    for (const key of ["min", "max"] as const) {
      const amount = params.get(key);
      if (amount && /^\d{1,9}$/.test(amount) && Number(amount) <= 100000000) values[key] = amount;
    }
  }
  const [from, to] = ["from", "to"].map(key => params.get(key)).map(value =>
    value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? value : "");
  if (from && from === to) values.month = from;
  else if (from || to) values.flexibleDetails = [from && "From " + from, to && "through " + to].filter(Boolean).join(" ");
  return values;
}

export function toIdea(values: IdeaForm, limit: number): Idea {
  const { title, destination, introduction, origin, month, min, max, currency, pace,
    interests, languages, flexibleDetails } = values;
  if (!title.trim() || !destination.trim() || !introduction.trim()) {
    throw new Error("Add a title, a place or activity, and an invitation.");
  }
  const capacity = Number(values.capacity);
  if (!Number.isInteger(capacity) || capacity < 2 || capacity > limit) {
    throw new Error(`Choose between 2 and ${limit} people, including yourself.`);
  }
  const budget = min || max ? { min: Number(min), max: Number(max), currency } : undefined;
  if (budget && (!min || !max || !Number.isInteger(budget.min) || !Number.isInteger(budget.max)
    || budget.min < 0 || budget.max > 100000000 || budget.min > budget.max)) {
    throw new Error("Enter both budget amounts in ascending order, or leave both blank.");
  }
  return {
    title: title.trim(), destination: destination.trim(), introduction: introduction.trim(), capacity,
    origin: origin.trim() || undefined, month: month || undefined, budget, pace: pace || undefined,
    interests: interests.trim() || undefined, languages: languages.trim() || undefined,
    flexibleDetails: flexibleDetails.trim() || undefined,
  };
}

const session = z.object({
  values: form, attempt: z.string().uuid(), step: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  baseRev: z.number().int().positive().optional(),
});
export type IdeaSession = z.infer<typeof session>;

export function readIdeaSession(key: string): IdeaSession | undefined {
  try {
    return session.parse(JSON.parse(sessionStorage.getItem(key) ?? "null"));
  } catch {
    return undefined;
  }
}
