/** Traveller handle rules shared by the profile page and the publish flow. */

export type HandleAvailability = {
  handle?: string;
  available: boolean;
  reason?: "invalid" | "reserved" | "taken";
};

/** The same normalization the server applies before storing a handle. */
export function normalizeHandle(value: string): string {
  return value.trim().replace(/^@+/, "").toLowerCase();
}

export function availabilityMessage(result: HandleAvailability): string {
  if (result.available) return "That handle is available.";
  if (result.reason === "taken") return "That handle is already taken.";
  if (result.reason === "reserved")
    return "That word is reserved. Please choose another.";
  return "Use 3–24 lowercase letters, numbers or underscores.";
}

/** What blocks saving this (normalized) handle, or null when it may be sent. */
export function handleProblem(
  handle: string,
  checked?: HandleAvailability | null,
): string | null {
  if (!handle) return "Choose a handle to publish.";
  if (handle.length < 3 || handle.length > 24)
    return "Handles must be 3–24 characters.";
  if (!/^[a-z0-9_]+$/.test(handle))
    return "Handles can use lowercase letters, numbers and underscores only.";
  if (checked && !checked.available && checked.handle === handle)
    return availabilityMessage(checked);
  return null;
}

type MaybeApiError = { name?: string; message?: string; status?: number; code?: string };

/** True for the server's "choose a traveller handle first" refusal. */
export function isHandleRequired(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { status, code, message } = error as MaybeApiError;
  if (code === "HANDLE_REQUIRED") return true;
  return status === 400 && /traveller handle/i.test(message ?? "");
}

const unconfirmed =
  "We couldn’t confirm publication. Check the invitation in My journeys before trying again.";

/** The server's reason when it gave one; network and unknown failures stay cautious. */
export function publishFailure(error: unknown): string {
  if (!error || typeof error !== "object") return unconfirmed;
  const { status, message } = error as MaybeApiError;
  return typeof status === "number" && status < 500 && message ? message : unconfirmed;
}

/** Router state that sends a host from a journey to /profile and back again. */
export function handleReturnState(ideaId: string) {
  return { returnTo: { ideaId } };
}

/** The journey to return to after choosing a handle, if the state names one. */
export function returnIdeaId(state: unknown): string | undefined {
  const id = (state as { returnTo?: { ideaId?: unknown } } | null)?.returnTo?.ideaId;
  return typeof id === "string" && /^[a-f0-9]{24}$/i.test(id) ? id : undefined;
}
