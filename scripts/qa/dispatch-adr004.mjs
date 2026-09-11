#!/usr/bin/env node
/**
 * ADR-004 — "money buys rate and speed, performance buys reach."
 *
 *   node scripts/qa/dispatch-adr004.mjs
 *
 * Runs `scripts/qa/dispatch-adr004.sql` against the linked Supabase project and
 * fails if any assertion in it fails. The headline one:
 *
 *     a platinum rider on the free plan outranks a bronze rider on Runner Pro,
 *     in the same distance band.
 *
 * If that ever goes red, the dispatch ranking has become pay-to-play: a rider
 * who pays is beating a rider who is better, delivery times slide, and riders
 * are right to stop trusting the app. It is not a flaky test to be retried —
 * it is the product decision behind the whole money build, and something has
 * broken it.
 *
 * The SQL puts real riders at exact distances from a real pickup point, gives
 * them real grades and a real plan-boost function, and calls the real
 * `find_dispatch_candidates`. An assertion about dispatch that does not go
 * through that function is an assertion about nothing. Everything happens
 * inside one transaction that ends in `rollback`, so it is safe to run against
 * the shared project — which is the only database there is.
 *
 * Exit codes: 0 every assertion passed · 2 one or more failed · 1 harness error.
 */
import { spawnSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const sqlFile = resolve(root, 'scripts/qa/dispatch-adr004.sql');

// `shell: true` and quoted arguments: on Windows, Node 20+ refuses to
// spawnSync a `.cmd` directly (EINVAL), and npx is a .cmd.
const run = spawnSync(
  'npx',
  ['--yes', 'supabase@latest', 'db', 'query', '--linked', '-f', JSON.stringify(sqlFile)],
  { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, shell: true },
);

if (run.error) {
  console.error('✗ could not run the Supabase CLI:', run.error.message);
  process.exit(1);
}

const stdout = run.stdout ?? '';
const start = stdout.indexOf('{');
if (start === -1) {
  console.error('✗ no JSON in the CLI output.');
  console.error(stdout || run.stderr);
  process.exit(1);
}

let payload;
try {
  payload = JSON.parse(stdout.slice(start));
} catch (e) {
  console.error('✗ could not parse the CLI output:', e.message);
  console.error(stdout.slice(start, start + 2000));
  process.exit(1);
}

if (payload._tag === 'Error' || !Array.isArray(payload.rows)) {
  console.error('✗ the query failed:');
  console.error(JSON.stringify(payload.error ?? payload, null, 2));
  process.exit(1);
}

const rows = payload.rows;
const failures = rows.filter((r) => r.pass !== true);

console.log('\nADR-004 — dispatch ranking\n');
for (const r of rows) {
  console.log(`${r.pass ? '✓' : '✗'} ${String(r.ord).padStart(2)} ${r.name}`);
  console.log(`     ${r.detail ?? ''}`);
}

console.log(
  `\n${rows.length - failures.length}/${rows.length} passed` +
    (failures.length ? ` · ${failures.length} FAILED` : ''),
);

if (failures.length) {
  console.error(
    '\nADR-004 is broken. Read docs/money-build/01-DESIGN.md ADR-004 and §4.1 before changing\n' +
      'anything: the ranking has stopped protecting the rule that a paying rider never beats a\n' +
      'better one. Do not "fix" the assertion.',
  );
  process.exit(2);
}

if (rows.length < 16) {
  console.error(
    `\n✗ expected at least 16 assertions, saw ${rows.length}. Did the SQL get truncated?`,
  );
  process.exit(2);
}
