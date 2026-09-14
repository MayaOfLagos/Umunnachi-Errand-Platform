#!/usr/bin/env node
/**
 * Provision an admin user for the Errand ops dashboard.
 *
 *   pnpm admin:create --email you@errand.ng --password 'S3cure!' --name "Chidinma Eze"
 *
 * Idempotent: if the email already exists it just ensures the `admin` role.
 * Uses the service-role key from .env.local so it bypasses RLS + signup rules.
 * Talks to Supabase via plain fetch (supabase-js needs Node 22+ for WebSocket).
 */
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const { values: args } = parseArgs({
  options: {
    email: { type: 'string' },
    password: { type: 'string' },
    name: { type: 'string' },
  },
  strict: true,
});

if (!args.email || !args.password) {
  console.error(
    'Usage: pnpm admin:create --email <email> --password <password> [--name "Full Name"]',
  );
  process.exit(1);
}
if (args.password.length < 8) {
  console.error('Password must be at least 8 characters.');
  process.exit(1);
}

// --- env ---------------------------------------------------------------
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
if (!SB || !KEY) {
  console.error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env.local');
  process.exit(1);
}
const headers = {
  apikey: KEY,
  Authorization: `Bearer ${KEY}`,
  'Content-Type': 'application/json',
};

// --- 1. create (or find) the auth user --------------------------------
const displayName = args.name ?? args.email.split('@')[0];
let userId;

const createRes = await fetch(`${SB}/auth/v1/admin/users`, {
  method: 'POST',
  headers,
  body: JSON.stringify({
    email: args.email,
    password: args.password,
    email_confirm: true,
    user_metadata: { display_name: displayName },
  }),
});

if (createRes.ok) {
  userId = (await createRes.json()).id;
  console.log(`✓ created auth user ${args.email} (${userId})`);
} else {
  const body = await createRes.json().catch(() => ({}));
  const msg = (body.msg ?? body.message ?? body.error_description ?? '').toLowerCase();
  if (!msg.includes('already')) {
    console.error(`✗ create user failed (${createRes.status}):`, body);
    process.exit(1);
  }
  // Already exists — look it up.
  const listRes = await fetch(`${SB}/auth/v1/admin/users?per_page=1000`, { headers });
  const { users = [] } = await listRes.json();
  const existing = users.find((u) => u.email?.toLowerCase() === args.email.toLowerCase());
  if (!existing) {
    console.error('✗ user reported as existing but not found in list');
    process.exit(1);
  }
  userId = existing.id;
  console.log(`• auth user ${args.email} already exists (${userId})`);
}

// --- 2. ensure the profile row exists (trigger should have made it) ----
const profRes = await fetch(`${SB}/rest/v1/profiles?id=eq.${userId}&select=id`, { headers });
const profiles = await profRes.json();
if (!Array.isArray(profiles) || profiles.length === 0) {
  console.log('• profile row missing — inserting');
  const ins = await fetch(`${SB}/rest/v1/profiles`, {
    method: 'POST',
    headers: { ...headers, Prefer: 'return=minimal' },
    body: JSON.stringify({ id: userId, display_name: displayName }),
  });
  if (!ins.ok) {
    console.error('✗ profile insert failed:', await ins.text());
    process.exit(1);
  }
}

// --- 3. grant admin role (idempotent on the (user_id, role) PK) --------
const roleRes = await fetch(`${SB}/rest/v1/user_roles?on_conflict=user_id,role`, {
  method: 'POST',
  headers: { ...headers, Prefer: 'resolution=ignore-duplicates,return=minimal' },
  body: JSON.stringify({ user_id: userId, role: 'admin' }),
});
if (!roleRes.ok) {
  console.error('✗ role grant failed:', await roleRes.text());
  process.exit(1);
}
console.log(`✓ admin role granted to ${args.email}`);
console.log(`\nSign in at http://localhost:3003/login with ${args.email}`);
