import { chromium } from 'playwright';

const BASE = 'http://localhost:3106';
const STATE = 'C:/Users/DELL/errand_app-wt/chidi/.qa/state.json';
const OUT = 'C:/Users/DELL/errand_app-wt/chidi/.qa/shots';

const browser = await chromium.launch();
const context = await browser.newContext({ storageState: STATE, viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
page.on('pageerror', (e) => console.log('pageerror:', e.message));

await page.goto(`${BASE}/announcements`, { waitUntil: 'networkidle' });

async function deleteRowByTitle(title) {
  const row = page.locator('table tbody tr', { hasText: title });
  const count = await row.count();
  if (count === 0) {
    console.log(`No row for "${title}"`);
    return;
  }
  await row.first().locator('button').last().click();
  await page.locator("text='Delete'").click();
  await page.waitForTimeout(400);
  await page.locator("button:has-text('Delete announcement')").click();
  await page.waitForTimeout(2500);
  console.log(`Deleted "${title}"`);
}

// Edit one first to prove the edit path, then delete both test rows.
const editRow = page.locator('table tbody tr', { hasText: 'QA exercise: Diaspora orders paused for maintenance' });
if (await editRow.count()) {
  await editRow.first().locator('button').last().click();
  await page.locator("text='Edit'").click();
  await page.waitForTimeout(500);
  await page.locator('#announcement-title').fill('QA exercise: Diaspora orders paused (edited)');
  await page.locator("button:has-text('Save changes')").click();
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${OUT}/announcements-edited-confirmed.png` });
}

await deleteRowByTitle('QA exercise: debug create');
await deleteRowByTitle('QA exercise: Diaspora orders paused (edited)');

await page.screenshot({ path: `${OUT}/announcements-cleaned-up.png` });
await browser.close();
console.log('done');
