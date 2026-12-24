/**
 * #41 Fellowship pilot funnel report (read-only).
 *
 * Aggregates `FellowshipMetricEvent` rows against the PRD pilot targets and
 * prints aggregate counts only: no user, trip or request identifiers.
 *
 * Usage:
 *   npm run metrics:fellowship --workspace=backend
 *   npm run metrics:fellowship --workspace=backend -- --from=2026-12-01 --to=2026-12-31
 *   npm run metrics:fellowship --workspace=backend -- --from=2026-12-01 --json
 *
 * Defaults to the last 30 days. Needs MONGODB_URI (read from backend/.env).
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import {
  formatFellowshipFunnelReport,
  loadFellowshipFunnelReport,
  parseFellowshipReportRange,
} from '../src/services/fellowshipMetricsReport.js';

dotenv.config();

function flag(name: string): string | undefined {
  const prefix = `--${name}=`;
  const hit = process.argv.find((arg) => arg.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : undefined;
}

const MONGODB_URI = process.env.MONGODB_URI ?? '';
if (!MONGODB_URI) {
  console.error('Set MONGODB_URI (backend/.env) before running the fellowship metrics report.');
  process.exit(1);
}

let range;
try {
  range = parseFellowshipReportRange({ from: flag('from'), to: flag('to') });
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}

await mongoose.connect(MONGODB_URI);
try {
  const report = await loadFellowshipFunnelReport(range);
  console.log(process.argv.includes('--json') ? JSON.stringify(report, null, 2) : formatFellowshipFunnelReport(report));
} finally {
  await mongoose.disconnect();
}
