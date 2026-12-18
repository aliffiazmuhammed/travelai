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
  values: form, attempt: z.string().uuid(), step: z.union([z.literal(1), z.literal(2)]),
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

export function safeAuthReturn(path: unknown): string {
  return typeof path === "string" && /^\/(?![\\/])/.test(path) && !/[\\\s]/.test(path)
    ? path : "/dashboard";
}
