#!/usr/bin/env node
/**
 * QA harness — run a migration against the **real** linked project inside a
 * transaction that ends in `rollback`, so you can test it long before the push
 * queue reaches you.
 *
 *   node scripts/qa/migration-dry-run.mjs supabase/migrations/20260911000006_runner_score.sql
 *   node scripts/qa/migration-dry-run.mjs <migration.sql> scripts/qa/dispatch-adr004.sql
 *   node scripts/qa/migration-dry-run.mjs <migration.sql> --keep   # write the combined SQL and stop
 *
 * Why this exists. Migrations apply in numeric order against one shared hosted
 * database and nobody may push until every lower number has, so five of the
 * eight agents on this build spend most of it unable to apply the thing they
 * are writing. The alternatives are all bad: a local Docker stack we do not
 * have, `db push` out of order, or reading the SQL very carefully and hoping.
 *
 * `supabase db query --linked` sends a whole file as one implicit transaction,
 * so wrapping it in `begin; … rollback;` gives you the real Postgres, the real
 * schema, the real seeded data and the real extensions — and leaves no trace.
 * Every statement runs. `create type`, `alter table`, `create index`, a trigger
 * firing, an `explain analyze` on a hundred thousand rows you inserted two
 * statements earlier: all of it, none of it kept.
 *
 * Any extra `.sql` files given after the migration are appended inside the same
 * transaction, which is where assertions go. Put a `select` last and its rows
 * are what you get back. **Do not put your own `begin` or `rollback` in them** —
 * a stray `commit` in an appended file writes to the shared project for real.
 *
 * What it cannot tell you: anything about grants. The Management API connects as
 * a superuser, so every `revoke` is invisible to it. Probe those with
 * `set local role service_role` / `set local role authenticated` inside your
 * assertions — see `scripts/qa/dispatch-adr004.sql` §14.
 *
 * Exit codes: 0 the SQL ran · 2 Postgres rejected it · 1 harness failure.
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const argv = process.argv.slice(2);
const keep = argv.includes('--keep');
const files = argv.filter((a) => !a.startsWith('--'));

if (files.length === 0) {
  console.error(
    'Usage: node scripts/qa/migration-dry-run.mjs <migration.sql> [assertions.sql ...] [--keep]',
  );
  process.exit(1);
}

// `qa.dry_run` is the key every writing `*.test.sql` checks before it does
// anything (fix-second build P7). It is `set local`, so it exists only inside
// this transaction — which is exactly the promise it stands for: this run ends
// in `rollback`. Run a test file any other way and its first statement raises
// `qa_dry_run_required`, and the implicit transaction writes nothing.
let sql = "begin;\nset local qa.dry_run = 'on';\n";
for (const f of files) {
  const path = resolve(root, f);
  if (!existsSync(path)) {
    console.error(`✗ no such file: ${f}`);
    process.exit(1);
  }
  let body = readFileSync(path, 'utf8');
  // An assertions file that is itself runnable (ours end in `rollback;`) gets
  // folded in rather than nesting a transaction inside one.
  body = body.replace(/^\s*begin\s*;/im, '').replace(/^\s*rollback\s*;\s*$/im, '');
  sql += `\n-- ===== ${f} =====\n${body}\n`;
}
sql += '\nrollback;\n';

if (/^\s*commit\s*;/im.test(sql)) {
  console.error(
    '✗ one of those files contains a COMMIT. That would write to the shared project for real.',
  );
  process.exit(1);
}

mkdirSync(resolve(root, '.qa'), { recursive: true });
const out = resolve(root, '.qa/migration-dry-run.sql');
writeFileSync(out, sql);
console.log(`· ${files.length} file${files.length === 1 ? '' : 's'}, ${sql.length} bytes → ${out}`);
if (keep) process.exit(0);

// `shell: true` and quoted arguments: on Windows, Node 20+ refuses to
// spawnSync a `.cmd` directly (EINVAL), and npx is a .cmd.
const run = spawnSync(
  'npx',
  ['--yes', 'supabase@latest', 'db', 'query', '--linked', '-f', JSON.stringify(out)],
  { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, shell: true },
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

if (payload._tag === 'Error' || payload.error) {
  const message =
    payload.error?.message ?? payload.message ?? JSON.stringify(payload).slice(0, 2000);
  console.error('\n✗ Postgres rejected it. Nothing was written — the transaction rolled back.\n');
  console.error(message.replace(/\\n/g, '\n'));
  process.exit(2);
}

const rows = payload.rows ?? [];
console.log(`\n✓ ran clean and rolled back · ${rows.length} row${rows.length === 1 ? '' : 's'}\n`);
for (const r of rows.slice(0, 200)) {
  console.log(
    Object.entries(r)
      .map(([k, v]) => `${k}=${v}`)
      .join(' · '),
  );
}
if (rows.length > 200) console.log(`… and ${rows.length - 200} more`);
