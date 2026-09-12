#!/usr/bin/env node
/**
 * Pre-push guard — refuses `supabase db push` unless `main` already contains
 * every migration that is applied to the shared database.
 * ============================================================================
 *
 *   node scripts/qa/prepush-migration-guard.mjs      # exit 0 = safe to push
 *   node scripts/qa/prepush-migration-guard.mjs && npx supabase db push --linked
 *
 * WHY THIS EXISTS
 *
 * There is one hosted database and every agent pushes to it. The rule that keeps
 * that survivable is: **a migration applied to the database must also be on
 * `main`.** When it is not, the next agent's `db push` refuses with
 *
 *     LegacyDbPushMissingLocalError:
 *     Remote migration versions not found in local migrations directory.
 *
 * and stays refused for everyone until somebody merges. The rule has been
 * written in bold on the build board since the money build. It has now failed
 * four times — twice during the money build, twice during the checkout build,
 * once within an hour of being restated. Writing it down more loudly is not
 * working; the problem is that nothing enforces it.
 *
 * This does. It converts a shared-database outage into a local error message.
 *
 * WHAT IT CHECKS
 *
 *   1. Every version applied to the database has a local migration file.
 *      (If not: you are already blocked. Somebody must merge.)
 *   2. Every version applied to the database has that file on `main`.
 *      (If not: everyone whose branch lacks it is blocked, or about to be.)
 *
 * Both are the same rule seen from two sides, and 2 is the one worth catching
 * because it fires while the damage is still one merge away from being undone.
 *
 * WHAT IT WILL NEVER TELL YOU TO DO
 *
 * The Supabase CLI, when it hits this, suggests:
 *
 *     supabase migration repair --status reverted <version>
 *
 * Never run that against a shared database. It records an applied migration as
 * reverted while its tables and functions still exist, so the history starts
 * lying and the next push tries to create what is already there. The suggestion
 * grows an argument every time another agent pushes, which makes it look more
 * reasonable each time. The fix is always a merge.
 *
 * FAILING CLOSED
 *
 * If the remote state cannot be read — not linked, no network, CLI error — this
 * exits non-zero and says so. A guard that returns green when it is broken is
 * worse than no guard, because it launders "I did not check" into "I checked and
 * it is fine".
 *
 * Exit codes: 0 safe to push · 1 the queue is broken · 2 could not check.
 *
 * Testing: `node scripts/qa/prepush-migration-guard.selftest.mjs` plants each
 * failure and proves this catches it. `--fixture <file.json>` is how the
 * self-test feeds planted state through the real code path rather than a copy;
 * it is not for normal use.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const BASE_BRANCH = process.env.ERRAND_BASE_BRANCH || 'main';

// ---------------------------------------------------------------------------
// The rule, as a pure function. Everything above and below this is plumbing;
// this is the part the self-test exercises.
// ---------------------------------------------------------------------------

/**
 * @param {{remote: string[], local: string[], onBase: string[], baseBranch?: string}} state
 *   remote  — versions applied to the database
 *   local   — versions present as files in the working tree
 *   onBase  — versions present as files on the base branch (main)
 * @returns {{ok: boolean, problems: Array<{kind: string, version: string, message: string}>,
 *            pending: string[]}}
 */
export function evaluate({ remote, local, onBase, baseBranch = BASE_BRANCH }) {
  const localSet = new Set(local);
  const baseSet = new Set(onBase);
  const problems = [];

  for (const version of [...remote].sort()) {
    if (!localSet.has(version)) {
      problems.push({
        kind: 'applied_but_no_local_file',
        version,
        message:
          `${version} is applied to the database but there is no migration file for it ` +
          `in your working tree. You are blocked: \`db push\` will refuse until whoever ` +
          `pushed it gets their branch merged into \`${baseBranch}\` and you \`git merge ${baseBranch}\`.`,
      });
      continue;
    }
    if (!baseSet.has(version)) {
      problems.push({
        kind: 'applied_but_not_on_base',
        version,
        message:
          `${version} is applied to the database but its file is not on \`${baseBranch}\`. ` +
          `Every agent whose branch lacks it is blocked. It must be merged into ` +
          `\`${baseBranch}\` — not repaired, not copied between branches.`,
      });
    }
  }

  // Local files not yet applied: normal, and the reason you are about to push.
  const pending = local.filter((v) => !new Set(remote).has(v)).sort();

  return { ok: problems.length === 0, problems, pending };
}

// ---------------------------------------------------------------------------
// Gathering the real state
// ---------------------------------------------------------------------------

const VERSION_RE = /^(\d{14})_.*\.sql$/;

function localVersions() {
  const dir = resolve(ROOT, 'supabase/migrations');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .map((f) => f.match(VERSION_RE)?.[1])
    .filter(Boolean)
    .sort();
}

function baseVersions(baseBranch) {
  const r = spawnSync(
    'git',
    ['-C', ROOT, 'ls-tree', '-r', '--name-only', baseBranch, '--', 'supabase/migrations'],
    { encoding: 'utf8' },
  );
  if (r.status !== 0) {
    throw new Error(
      `could not read \`${baseBranch}\` (git ls-tree exited ${r.status}): ${(r.stderr || '').trim()}`,
    );
  }
  return r.stdout
    .split(/\r?\n/)
    .map((p) => p.split('/').pop())
    .map((f) => (f ? f.match(VERSION_RE)?.[1] : null))
    .filter(Boolean)
    .sort();
}

function remoteVersions() {
  const r = spawnSync('npx', ['supabase', 'migration', 'list', '--linked'], {
    encoding: 'utf8',
    cwd: ROOT,
    shell: process.platform === 'win32',
  });
  const out = `${r.stdout || ''}\n${r.stderr || ''}`;
  const line = out
    .split(/\r?\n/)
    .reverse()
    .find((l) => l.trim().startsWith('{'));
  if (!line) {
    throw new Error(
      `could not read the remote migration list. Is this worktree linked ` +
        `(supabase/.temp/project-ref)? Raw output:\n${out.trim().slice(0, 500)}`,
    );
  }
  const parsed = JSON.parse(line);
  if (parsed.error) {
    throw new Error(`supabase CLI: ${parsed.error.message || JSON.stringify(parsed.error)}`);
  }
  if (!Array.isArray(parsed.migrations)) {
    throw new Error(`unexpected migration list payload: ${line.slice(0, 300)}`);
  }
  return parsed.migrations
    .map((m) => m.remote)
    .filter((v) => v && v.length > 0)
    .sort();
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

const RED = (s) => `\x1b[31m${s}\x1b[0m`;
const GREEN = (s) => `\x1b[32m${s}\x1b[0m`;
const DIM = (s) => `\x1b[2m${s}\x1b[0m`;

function main(argv) {
  const fixtureFlag = argv.indexOf('--fixture');
  let state;

  try {
    if (fixtureFlag !== -1) {
      // Planted state, for the self-test. Runs the same evaluate() and the same
      // reporting as a real invocation, so the test covers the shipped path.
      const fixture = JSON.parse(readFileSync(resolve(ROOT, argv[fixtureFlag + 1]), 'utf8'));
      if (fixture.unreadable) throw new Error(fixture.unreadable);
      state = {
        remote: fixture.remote ?? [],
        local: fixture.local ?? [],
        onBase: fixture.onBase ?? [],
        baseBranch: fixture.baseBranch ?? BASE_BRANCH,
      };
    } else {
      state = {
        remote: remoteVersions(),
        local: localVersions(),
        onBase: baseVersions(BASE_BRANCH),
        baseBranch: BASE_BRANCH,
      };
    }
  } catch (err) {
    // Fail closed. "I could not check" must never read as "it is fine".
    console.error(RED('✗ cannot check the push queue, so refusing to vouch for it'));
    console.error(`  ${err.message}`);
    console.error(
      DIM('  This is exit 2, not a pass. Fix the check before you push, or push knowingly.'),
    );
    return 2;
  }

  const { ok, problems, pending } = evaluate(state);

  if (!ok) {
    console.error(RED(`✗ the push queue is broken — do not push`));
    console.error('');
    for (const p of problems) console.error(`  · ${p.message}`);
    console.error('');
    console.error(`  The fix is a merge into \`${state.baseBranch}\`. It is never`);
    console.error(`  \`supabase migration repair --status reverted\`, whatever the CLI suggests —`);
    console.error(`  that records an applied migration as reverted while its tables still exist.`);
    return 1;
  }

  console.log(GREEN('✓ safe to push'));
  console.log(
    DIM(
      `  ${state.remote.length} applied, all present on \`${state.baseBranch}\`` +
        ` · ${state.local.length} local`,
    ),
  );
  if (pending.length) {
    console.log(`  about to apply: ${pending.join(', ')}`);
    console.log(DIM('  Announce it on 04-BOARD.md before and after, and get it merged — that is'));
    console.log(DIM('  the half of the rule this check cannot enforce for you.'));
  } else {
    console.log(DIM('  nothing local to apply'));
  }
  return 0;
}

if (
  import.meta.url === `file://${process.argv[1]}` ||
  process.argv[1]?.endsWith('prepush-migration-guard.mjs')
) {
  process.exit(main(process.argv.slice(2)));
}
