#!/usr/bin/env node
/**
 * Move every setting that names Errand's domain to the domain we actually own.
 *
 *   node scripts/ops/set-domain.mjs errandapp.ng
 *   node scripts/ops/set-domain.mjs errandapp.ng --dry
 *   node scripts/ops/set-domain.mjs errandapp.ng --support=help --ops=ops --feedback=feedback
 *
 * Four settings carry the domain, and until it is bought all four sit on
 * errand.ng — which nobody owns — where the admin's "Needs the owner" panel
 * keeps flagging them:
 *
 *   payments.fallback_email_domain   every phone-only customer's Paystack receipt
 *   support.email                    the address the three support pages offer
 *   admin.support_email              the admin sidebar's Support link
 *   admin.feedback_email             the admin sidebar's Feedback link
 *
 * It writes through `admin_update_setting` signed in as the admin, exactly as
 * the Settings page does — so each change is refused if the admin may not make
 * it, and each one lands in `admin_settings_history` with its note. Nothing is
 * written directly to the table.
 *
 * Exit codes: 0 every setting is on the new domain · 1 something was refused.
 */
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const domain = args.find((a) => !a.startsWith('--'));
const dry = args.includes('--dry');
const flag = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};

if (!domain || !/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i.test(domain)) {
  console.error(
    'Give the bare domain, no scheme and no path:\n  node scripts/ops/set-domain.mjs errandapp.ng',
  );
  process.exit(1);
}

const env = Object.fromEntries(
  readFileSync('.env.local', 'utf8')
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith('#') && l.includes('='))
    .map((l) => {
      const i = l.indexOf('=');
      return [
        l.slice(0, i).trim(),
        l
          .slice(i + 1)
          .trim()
          .replace(/^["']|["']$/g, ''),
      ];
    }),
);
const U = env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

const WANTED = [
  ['payments.fallback_email_domain', domain],
  ['support.email', `${flag('support', 'support')}@${domain}`],
  ['admin.support_email', `${flag('ops', 'ops')}@${domain}`],
  ['admin.feedback_email', `${flag('feedback', 'feedback')}@${domain}`],
];

async function signIn(email, password) {
  const r = await fetch(`${U}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: ANON, 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const j = await r.json();
  if (!j.access_token) throw new Error(`sign-in failed for ${email}`);
  return j.access_token;
}

const H = (token) => ({
  apikey: ANON,
  authorization: `Bearer ${token}`,
  'content-type': 'application/json',
});

async function rpc(token, fn, body) {
  const r = await fetch(`${U}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: H(token),
    body: JSON.stringify(body ?? {}),
  });
  return { status: r.status, body: await r.json().catch(() => null) };
}

async function main() {
  const admin = JSON.parse(readFileSync('.qa/credentials.json', 'utf8'));
  const token = await signIn(admin.email, admin.password);

  const read = await fetch(`${U}/rest/v1/admin_settings_with_pending?select=key,value`, {
    headers: H(token),
  });
  const rows = await read.json().catch(() => null);
  if (!Array.isArray(rows)) throw new Error('could not read the settings as this admin');
  const now = new Map(rows.map((r) => [r.key, r.value]));

  console.log(`\nErrand domain -> ${domain}${dry ? '   (dry run, nothing written)' : ''}\n`);
  let failed = 0;

  for (const [key, value] of WANTED) {
    const was = now.has(key) ? JSON.stringify(now.get(key)) : '(no such setting)';
    if (dry) {
      console.log(`  ${key}\n      ${was}  ->  ${JSON.stringify(value)}`);
      continue;
    }
    const res = await rpc(token, 'admin_update_setting', {
      _key: key,
      _value: value,
      _note: `domain bought: ${domain}`,
    });
    const ok = res.status >= 200 && res.status < 300;
    if (!ok) failed += 1;
    console.log(
      `  ${ok ? 'ok  ' : 'FAIL'} ${key}\n      ${was}  ->  ${JSON.stringify(value)}` +
        (ok ? '' : `\n      ${res.body?.message ?? res.body?.error ?? `HTTP ${res.status}`}`),
    );
  }

  if (dry) {
    console.log('\nDry run. Re-run without --dry to write.\n');
    return;
  }
  console.log(
    failed
      ? `\n${failed} setting(s) refused. Nothing else was changed.\n`
      : '\nAll four settings are on the new domain. They leave the "Needs the owner" panel\n' +
          'as soon as the admin Settings page is reloaded.\n\n' +
          'Still to do by hand: point the mailboxes at somebody who reads them, and give\n' +
          'Paystack the domain so its receipts are not sent from a stranger.\n',
  );
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
