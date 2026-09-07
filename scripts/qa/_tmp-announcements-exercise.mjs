// One-off QA exercise for /announcements create/edit/delete — not part of the app.
import { chromium } from 'playwright';

const BASE = 'http://localhost:3106';
const STATE = 'C:/Users/DELL/errand_app-wt/chidi/.qa/state.json';
const OUT = 'C:/Users/DELL/errand_app-wt/chidi/.qa/shots';

const browser = await chromium.launch();
const context = await browser.newContext({ storageState: STATE, viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
page.on('console', (m) => { if (m.type() === 'error') console.log('console.error:', m.text()); });
page.on('pageerror', (e) => console.log('pageerror:', e.message));

await page.goto(`${BASE}/announcements`, { waitUntil: 'networkidle' });

// --- Create ---
await page.locator("text='New announcement'").click();
await page.locator('#announcement-title').fill('QA exercise: Diaspora orders paused for maintenance');
await page.locator('#announcement-body').fill(
  'We are doing scheduled maintenance on **diaspora orders** tonight.\n\nSee [status page](https://status.example.com) for updates.\n\n- No new diaspora orders 10pm-11pm\n- Existing orders unaffected',
);
// Preview toggle
await page.locator("button:has-text('Preview')").click();
await page.waitForTimeout(300);
await page.screenshot({ path: `${OUT}/announcements-dialog-preview.png` });
await page.locator("button:has-text('Write')").click();

// Audience: also check Admin
await page.locator("label:has-text('Admin') input[type=checkbox]").check({ force: true });

await page.locator("button:has-text('Create announcement')").click();
await page.waitForTimeout(1200);
await page.screenshot({ path: `${OUT}/announcements-created-toast.png` });

// --- Verify row exists, then edit it ---
await page.waitForTimeout(500);
const row = page.locator('table tbody tr', { hasText: 'QA exercise: Diaspora orders paused for maintenance' });
const rowCount = await row.count();
console.log('Row found after create:', rowCount);

if (rowCount > 0) {
  await row.first().locator('button').last().click(); // row actions trigger
  await page.locator("text='Edit'").click();
  await page.waitForTimeout(400);
  await page.locator('#announcement-title').fill('QA exercise: Diaspora orders paused (edited)');
  await page.locator("button:has-text('Save changes')").click();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/announcements-edited-toast.png` });

  // --- Delete it ---
  const editedRow = page.locator('table tbody tr', { hasText: 'QA exercise: Diaspora orders paused (edited)' });
  await editedRow.first().locator('button').last().click();
  await page.locator("text='Delete'").click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/announcements-delete-confirm.png` });
  await page.locator("button:has-text('Delete announcement')").click();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/announcements-deleted-toast.png` });

  const goneRow = page.locator('table tbody tr', { hasText: 'QA exercise: Diaspora orders paused (edited)' });
  console.log('Row found after delete (should be 0):', await goneRow.count());
}

await browser.close();
console.log('done');
