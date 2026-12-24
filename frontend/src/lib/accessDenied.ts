/** Shown when a trip or fellowship is private to someone else or was removed. */
export const PRIVATE_JOURNEY_COPY = "This journey is private or no longer available.";

export type AccessFailure = "denied" | "offline" | "other";

/**
 * Reads why a journey failed to open from the HTTP status of the failed
 * request. `undefined` or 0 means the request never got an answer. Use
 * `accessFailureOf` in asyncError.ts to read it straight from a caught error.
 */
export function accessFailure(status: number | undefined): AccessFailure {
  if (status === 403 || status === 404) return "denied";
  if (!status) return "offline";
  return "other";
}
