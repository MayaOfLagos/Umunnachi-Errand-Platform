#!/usr/bin/env node
/**
 * QA harness — sign in once as the throwaway QA admin and save the browser
 * storage state, so screenshot/e2e runs can hit authenticated admin pages
 * without touching a real person's credentials.
 *
 *   node scripts/qa/login.mjs                      # against http://localhost:3003
 *   node scripts/qa/login.mjs --base http://localhost:3101
 *
 * Reads  .qa/credentials.json  (git-ignored; created by the coordinator with
 * `pnpm admin:create`). Writes .qa/state.json. Cookies are host-scoped, so one
 * state file works for every dev-server port on localhost.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { values: args } = parseArgs({
  options: { base: { type: 'string', default: 'http://localhost:3003' } },
  strict: true,
});

const creds = JSON.parse(readFileSync(resolve(root, '.qa/credentials.json'), 'utf8'));
const statePath = resolve(root, '.qa/state.json');
mkdirSync(resolve(root, '.qa'), { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();

try {
  await page.goto(`${args.base}/login`, { waitUntil: 'networkidle', timeout: 90_000 });
  await page.getByLabel('Email').fill(creds.email);
  await page.getByLabel('Password', { exact: true }).fill(creds.password);
  // The login-04 block also has "Login with Apple/Google/Meta" buttons, so
  // target the form's submit control rather than matching on the label.
  await page.locator('form button[type="submit"]').first().click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 60_000 });
  await context.storageState({ path: statePath });
  console.log(`✓ signed in as ${creds.email} → ${statePath}`);
} catch (err) {
  const shot = resolve(root, '.qa/login-failure.png');
  await page.screenshot({ path: shot, fullPage: true }).catch(() => {});
  console.error(`✗ login failed: ${err.message}\n  screenshot: ${shot}`);
  process.exitCode = 1;
} finally {
  await browser.close();
}
