import { Response } from 'express';
import { catchAsync } from '../utils/catchAsync.js';
import { AuthenticatedRequest } from '../types/index.js';
import { parseQuery } from '../utils/parseQuery.js';
import { deletionRequestQuerySchema } from '../schemas/platformDeletionRequests.schema.js';
import {
  listDeletionRequests,
  resolveDeletionRequest,
  type DeletionDecision,
} from '../services/platform/deletionRequests.js';

/**
 * Account deletion queue (#38), mounted at `/api/admin`. Every handler runs
 * behind the platform kill switch and `protectPlatform` from the router.
 */

function clientContext(req: AuthenticatedRequest) {
  return {
    ip: req.ip,
    userAgent: req.get?.('user-agent'),
  };
}

/** GET /api/admin/deletion-requests?status=all|pending|completed|rejected */
export const listDeletionRequestQueue = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const query = parseQuery(deletionRequestQuerySchema, req.query);
    const result = await listDeletionRequests(query);
    res.status(200).json({ success: true, ...result });
  }
);

const decide = (decision: DeletionDecision) =>
  catchAsync(async (req: AuthenticatedRequest, res: Response) => {
    const result = await resolveDeletionRequest({
      actorId: String(req.userId),
      requestId: String(req.params.id),
      decision,
      note: req.body?.note,
      client: clientContext(req),
    });
    res.status(200).json({ success: true, ...result });
  });

/** POST /api/admin/deletion-requests/:id/complete — erase the account, then close. */
export const completeDeletionRequest = decide('completed');

/** POST /api/admin/deletion-requests/:id/reject — close with a note; nothing is erased. */
export const rejectDeletionRequest = decide('rejected');
