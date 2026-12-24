/**
 * The body for `POST /api/auth/account-deletion-request` (#33). The API
 * requires the literal `confirm: true`; a backend contract test parses this
 * exact shape with `accountDeletionRequestSchema`.
 */
export interface AccountDeletionRequestBody {
  confirm: true;
  reason?: string;
}

export function buildAccountDeletionRequestBody(
  reason?: string,
): AccountDeletionRequestBody {
  const trimmed = reason?.trim();
  return trimmed ? { confirm: true, reason: trimmed } : { confirm: true };
}
