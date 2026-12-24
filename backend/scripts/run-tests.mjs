#!/usr/bin/env node
/**
 * Cross-platform test runner: `node scripts/run-tests.mjs <tsx --test args>`.
 *
 * Sets NODE_ENV=test so `src/config/env.ts` skips loading any `.env` file, and
 * fills the three variables the env schema requires with inert placeholders
 * (the same ones CI uses) so the suite gives the same result on every machine.
 * Values already exported in the shell win, which keeps CI's own env in charge.
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const tsxCli = require.resolve('tsx/cli');

const env = {
  MONGODB_URI: 'mongodb://127.0.0.1:27017/travelai_test',
  JWT_SECRET: 'test-only-secret-not-used-outside-the-unit-suite',
  GEMINI_API_KEY: 'test-placeholder',
  ...process.env,
  NODE_ENV: 'test',
};

const child = spawn(process.execPath, [tsxCli, ...process.argv.slice(2)], {
  env,
  stdio: 'inherit',
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal));
}

child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  else process.exit(code ?? 1);
});
