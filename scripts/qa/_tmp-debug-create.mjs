import { chromium } from 'playwright';

const BASE = 'http://localhost:3106';
const STATE = 'C:/Users/DELL/errand_app-wt/chidi/.qa/state.json';
const OUT = 'C:/Users/DELL/errand_app-wt/chidi/.qa/shots';

const browser = await chromium.launch();
const context = await browser.newContext({ storageState: STATE, viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
page.on('console', (m) => console.log('console:', m.type(), m.text()));
page.on('pageerror', (e) => console.log('pageerror:', e.message));
page.on('response', async (r) => {
  if (r.url().includes('announcements') || r.request().method() === 'POST') {
    console.log('response', r.status(), r.request().method(), r.url());
  }
});

await page.goto(`${BASE}/announcements`, { waitUntil: 'networkidle' });
await page.locator("text='New announcement'").click();
await page.locator('#announcement-title').fill('QA exercise: debug create');
await page.locator('#announcement-body').fill('Simple **body** text.');
await page.locator("button:has-text('Create announcement')").click();
await page.waitForTimeout(3000);
await page.screenshot({ path: `${OUT}/debug-after-create.png` });
console.log('URL after:', page.url());
const dialogVisible = await page.locator('#announcement-title').count();
console.log('Dialog still open (title field present):', dialogVisible);

await browser.close();
