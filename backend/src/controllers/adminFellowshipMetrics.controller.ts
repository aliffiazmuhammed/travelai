import { Response } from 'express';
import { catchAsync } from '../utils/catchAsync.js';
import { parseQuery } from '../utils/parseQuery.js';
import { fellowshipMetricsQuerySchema } from '../schemas/platformFellowshipMetrics.schema.js';
import { AuthenticatedRequest } from '../types/index.js';
import {
  loadFellowshipFunnelReport,
  parseFellowshipReportRange,
} from '../services/fellowshipMetricsReport.js';

/**
 * Fellowship pilot funnel report (#41), mounted at `/api/admin`.
 *
 * Runs behind the platform kill switch and `protectPlatform` from the router.
 * The response is aggregate counts only: no user, trip or request identifiers.
 *
 * GET /api/admin/fellowship-metrics?from=2026-12-01&to=2026-12-31
 */
export const fellowshipFunnelReport = catchAsync(
  async (req: AuthenticatedRequest, res: Response) => {
    const query = parseQuery(fellowshipMetricsQuerySchema, req.query);
    const range = parseFellowshipReportRange(query);
    const report = await loadFellowshipFunnelReport(range);
    res.status(200).json({ success: true, report });
  }
);
