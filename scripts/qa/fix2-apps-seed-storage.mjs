#!/usr/bin/env node
/**
 * Fix-second build A3 — prove the seed's new storage code without running the
 * seed.
 *
 *   node scripts/qa/fix2-apps-seed-storage.mjs
 *
 * `scripts/seed-demo.mjs` has no mode that writes without first deleting every
 * piece of demo data (`--reset`), and without `--reset` it refuses as soon as it
 * sees demo users. The shared database is in use by other agents, so the seed is
 * not run. Instead this lifts the seed's "storage helpers" section out of the
 * file, byte for byte, between its two section markers, and runs it:
 *
 *   1. the placeholder loads from `scripts/assets/kyc-placeholder.jpg` and is a JPEG;
 *   2. `uploadKycPlaceholders` puts it at a throwaway path in `vendor-kyc` and in
 *      `runner-kyc`, readable back with the right size and mime type, and a
 *      second call overwrites rather than failing (a re-seed over leftovers);
 *   3. `removeObjects` deletes both, and deleting them again does not throw;
 *   4. the two PostgREST reads `reset()` now makes to find KYC files parse and
 *      return the live demo answers (read-only);
 *   5. `repair-seed-kyc-files-and-item-names.mjs --check-seed` agrees the seed
 *      carries the repaired names.
 *
 * Writes only under `qa-fix2-apps-seed-proof/`, and removes it. Exit 0 when every
 * check passes.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
let failures = 0;
const check = (ok, label, detail = '') => {
  console.log(`   ${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? '  ' + detail : ''}`);
  if (!ok) failures++;
};

const env = Object.fromEntries(
  readFileSync(resolve(root, '.env.local'), 'utf8')
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith('#') && l.includes('='))
    .map((l) => {
      const i = l.indexOf('=');
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    }),
);
const SB = env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = env.SUPABASE_SERVICE_ROLE_KEY;
const H = { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' };

// --- lift the section out of the seed ----------------------------------------
const seed = readFileSync(resolve(root, 'scripts/seed-demo.mjs'), 'utf8').replace(/\r\n/g, '\n');
const start = seed.indexOf('// --- storage helpers');
const end = seed.indexOf('// --- auth helpers');
if (start < 0 || end < start) throw new Error('storage helpers section not found in seed-demo.mjs');
const section = seed.slice(start, end);
// The section's free variables are the seed's own module scope: SB, KEY, H,
// root, readFileSync, resolve. Nothing else is provided, so a new dependency in
// the section fails here rather than in a --reset.
const factory = new Function(
  'SB',
  'KEY',
  'H',
  'root',
  'readFileSync',
  'resolve',
  `${section}\nreturn { KYC_PLACEHOLDER, KYC_PLACEHOLDER_MIME, uploadKycPlaceholders, removeObjects };`,
);
const helpers = factory(SB, KEY, H, root, readFileSync, resolve);
console.log(`lifted ${section.split('\n').length} lines of "storage helpers" from seed-demo.mjs`);

const info = async (bucket, path) => {
  const r = await fetch(`${SB}/storage/v1/object/info/authenticated/${bucket}/${path}`, {
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}` },
  });
  return { status: r.status, body: await r.json().catch(() => null) };
};

console.log('\n1. the placeholder');
const bytes = helpers.KYC_PLACEHOLDER;
check(
  bytes.length > 1000 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
  'scripts/assets/kyc-placeholder.jpg loads and starts with the JPEG marker',
  `${bytes.length} bytes`,
);
check(helpers.KYC_PLACEHOLDER_MIME === 'image/jpeg', 'recorded mime is image/jpeg');

console.log('\n2. uploadKycPlaceholders');
const paths = {
  'vendor-kyc': ['qa-fix2-apps-seed-proof/owner_id_document/nin.jpg'],
  'runner-kyc': ['qa-fix2-apps-seed-proof/runner_vehicle_photo/bike.jpg'],
};
try {
  for (const [bucket, list] of Object.entries(paths)) {
    await helpers.uploadKycPlaceholders(bucket, list);
    const got = await info(bucket, list[0]);
    const size = Number(got.body?.size ?? got.body?.metadata?.size);
    const mime = got.body?.content_type ?? got.body?.metadata?.mimetype;
    check(
      got.status === 200 && size === bytes.length && mime === 'image/jpeg',
      `${bucket}: uploaded and readable back`,
      `HTTP ${got.status}, ${size} bytes, ${mime}`,
    );
    await helpers.uploadKycPlaceholders(bucket, list);
    check(true, `${bucket}: a second upload to the same path overwrites without an error`);
  }

  console.log('\n3. removeObjects');
  for (const [bucket, list] of Object.entries(paths)) {
    await helpers.removeObjects(bucket, list);
    const gone = await info(bucket, list[0]);
    check(gone.status !== 200, `${bucket}: removed`, `info HTTP ${gone.status}`);
    await helpers.removeObjects(bucket, list);
    check(true, `${bucket}: removing an already-missing path does not throw`);
  }
} finally {
  for (const [bucket, list] of Object.entries(paths))
    await fetch(`${SB}/storage/v1/object/${bucket}`, {
      method: 'DELETE',
      headers: H,
      body: JSON.stringify({ prefixes: list }),
    }).catch(() => {});
}

console.log("\n4. reset()'s reads");
const vendorIds = (
  await (await fetch(`${SB}/rest/v1/vendors?select=id&limit=80`, { headers: H })).json()
).map((v) => v.id);
const vr = await fetch(
  `${SB}/rest/v1/vendor_kyc_answers?vendor_id=in.(${vendorIds.join(',')})&file_path=not.is.null&select=file_path`,
  { headers: H },
);
const vRows = await vr.json();
check(
  vr.ok && Array.isArray(vRows) && vRows.length > 0,
  'vendor_kyc_answers file paths by vendor id',
  `${vRows.length} rows`,
);
const runnerIds = (
  await (await fetch(`${SB}/rest/v1/runners?select=user_id&limit=80`, { headers: H })).json()
).map((r) => r.user_id);
const rr = await fetch(
  `${SB}/rest/v1/runner_kyc_answers?runner_id=in.(${runnerIds.join(',')})&file_path=not.is.null&select=file_path`,
  { headers: H },
);
const rRows = await rr.json();
check(
  rr.ok && Array.isArray(rRows) && rRows.length > 0,
  'runner_kyc_answers file paths by runner id',
  `${rRows.length} rows`,
);

console.log('\n5. the seed and the live repair agree');
try {
  const out = execFileSync(
    process.execPath,
    [resolve(root, 'scripts/repair-seed-kyc-files-and-item-names.mjs'), '--check-seed'],
    { encoding: 'utf8' },
  );
  check(/PASS/.test(out), 'repair script --check-seed', out.trim().split('\n').pop().trim());
} catch (e) {
  check(false, 'repair script --check-seed', String(e.stdout ?? e.message).slice(0, 300));
}

console.log(failures ? `\n${failures} check(s) FAILED` : '\nALL CHECKS PASSED');
process.exit(failures ? 1 : 0);
