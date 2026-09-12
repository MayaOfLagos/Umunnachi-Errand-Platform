#!/usr/bin/env node
/**
 * Proves prepush-migration-guard.mjs actually detects the defect class.
 * ============================================================================
 * A guard that exits 0 might be passing or might be broken, and the two look
 * identical from the outside. This plants each failure — including the real
 * incident of 2026-09-12 — and asserts the guard catches it, then plants the
 * healthy cases and asserts it does NOT.
 *
 *   node scripts/qa/prepush-migration-guard.selftest.mjs
 *
 * Every case runs the shipped script as a child process through `--fixture`,
 * so exit codes and the wording an agent actually reads are covered, not a
 * re-implementation of the rule that could drift from it.
 *
 * Exit 0 = the guard works. Anything else = the guard is broken; do not trust a
 * green run of it until this passes.
 */
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const GUARD = resolve(HERE, 'prepush-migration-guard.mjs');
const tmp = mkdtempSync(join(tmpdir(), 'prepush-guard-'));

let failures = 0;
let ran = 0;

function run(fixture) {
  const file = join(tmp, `fx-${ran}.json`);
  writeFileSync(file, JSON.stringify(fixture));
  const r = spawnSync(process.execPath, [GUARD, '--fixture', file], { encoding: 'utf8' });
  return { code: r.status, out: `${r.stdout || ''}${r.stderr || ''}` };
}

function check(label, fixture, expect) {
  ran += 1;
  const { code, out } = run(fixture);
  const problems = [];
  if (code !== expect.code) problems.push(`expected exit ${expect.code}, got ${code}`);
  for (const needle of expect.mentions ?? []) {
    if (!out.includes(needle)) problems.push(`output does not mention ${JSON.stringify(needle)}`);
  }
  for (const needle of expect.omits ?? []) {
    if (out.includes(needle)) problems.push(`output should not mention ${JSON.stringify(needle)}`);
  }
  if (problems.length) {
    failures += 1;
    console.error(`✗ ${label}`);
    for (const p of problems) console.error(`    ${p}`);
    console.error(`    --- guard said ---\n${out.replace(/^/gm, '    ')}`);
  } else {
    console.log(`✓ ${label}`);
  }
}

// ---------------------------------------------------------------------------
// The healthy cases. Without these, a guard hard-wired to fail would look
// perfect: every "it catches the bug" test would pass.
// ---------------------------------------------------------------------------

check(
  'aligned and nothing to push — passes',
  {
    remote: ['20260911000009', '20260912000001'],
    local: ['20260911000009', '20260912000001'],
    onBase: ['20260911000009', '20260912000001'],
  },
  { code: 0, mentions: ['safe to push'] },
);

check(
  'your own unpushed migration is not a problem — passes, and says what it will apply',
  {
    remote: ['20260912000001'],
    local: ['20260912000001', '20260912000007'],
    onBase: ['20260912000001'],
  },
  { code: 0, mentions: ['safe to push', '20260912000007'] },
);

check(
  'a migration on main but not yet applied anywhere — passes',
  {
    remote: ['20260912000001'],
    local: ['20260912000001', '20260912000002'],
    onBase: ['20260912000001', '20260912000002'],
  },
  { code: 0, mentions: ['safe to push'] },
);

// ---------------------------------------------------------------------------
// The defect class, both faces of it.
// ---------------------------------------------------------------------------

check(
  'applied to the database with no local file at all — caught',
  {
    remote: ['20260912000001', '20260912000003'],
    local: ['20260912000001'],
    onBase: ['20260912000001'],
  },
  {
    code: 1,
    mentions: ['20260912000003', 'no migration file', 'blocked'],
    omits: ['safe to push'],
  },
);

check(
  'applied to the database, file in your tree but not on main — caught',
  {
    remote: ['20260912000001', '20260912000003'],
    local: ['20260912000001', '20260912000003'],
    onBase: ['20260912000001'],
  },
  {
    code: 1,
    mentions: ['20260912000003', 'not on `main`', 'Every agent'],
    omits: ['safe to push'],
  },
);

// ---------------------------------------------------------------------------
// The real incident, replayed. 2026-09-12: 000002 and 000003 reached the shared
// database while their files sat on checkout/chinaza and checkout/nneka, and
// every agent's `db push` refused. The guard must be green the moment before it
// and red for the whole of it.
// ---------------------------------------------------------------------------

check(
  'the moment before the incident — green',
  { remote: ['20260912000001'], local: ['20260912000001'], onBase: ['20260912000001'] },
  { code: 0, mentions: ['safe to push'] },
);

check(
  'the incident, one branch in — red, naming 000003',
  {
    remote: ['20260912000001', '20260912000003'],
    local: ['20260912000001', '20260912000003'],
    onBase: ['20260912000001'],
  },
  { code: 1, mentions: ['20260912000003'], omits: ['safe to push'] },
);

check(
  'the incident, both branches in — red, naming BOTH, and never suggesting repair as the fix',
  {
    remote: ['20260912000001', '20260912000002', '20260912000003'],
    local: ['20260912000001', '20260912000002', '20260912000003'],
    onBase: ['20260912000001'],
  },
  {
    code: 1,
    mentions: ['20260912000002', '20260912000003', 'The fix is a merge'],
    omits: ['safe to push'],
  },
);

check(
  'after the two merges — green again, with 000007 ready to go',
  {
    remote: ['20260912000001', '20260912000002', '20260912000003'],
    local: ['20260912000001', '20260912000002', '20260912000003', '20260912000007'],
    onBase: ['20260912000001', '20260912000002', '20260912000003'],
  },
  { code: 0, mentions: ['safe to push', '20260912000007'] },
);

// ---------------------------------------------------------------------------
// Failing closed. "I could not check" must never read as "it is fine" — this is
// the case that decides whether the guard is worth having at all.
// ---------------------------------------------------------------------------

check(
  'cannot read the remote state — exits 2, not 0, and says it did not check',
  { unreadable: 'not linked: supabase/.temp/project-ref is missing' },
  { code: 2, mentions: ['cannot check', 'not a pass'], omits: ['safe to push'] },
);

// ---------------------------------------------------------------------------

rmSync(tmp, { recursive: true, force: true });

console.log('');
if (failures) {
  console.error(`✗ ${failures} of ${ran} cases failed — the guard is broken, do not rely on it`);
  process.exit(1);
}
console.log(`✓ ${ran}/${ran} — the guard catches the defect and clears the healthy cases`);
