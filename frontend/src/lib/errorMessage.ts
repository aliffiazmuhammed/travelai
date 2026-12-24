/**
 * Reads a displayable message from anything a `catch` can receive. Errors and
 * error-shaped objects with a non-empty string `message` keep it; everything
 * else falls back to the caller's copy.
 */
export function errorMessage(error: unknown, fallback: string): string {
  if (typeof error === "object" && error !== null && "message" in error) {
    const { message } = error as { message: unknown };
    if (typeof message === "string" && message.trim()) return message;
  }
  return fallback;
}
