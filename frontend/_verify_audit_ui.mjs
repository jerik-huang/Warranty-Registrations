import { chromium } from 'playwright-core';

const BASE = 'http://127.0.0.1:8000';

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage();

const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('PAGEERROR: ' + e.message));

// 1) login
await page.goto(`${BASE}/admin/login`, { waitUntil: 'networkidle' });
await page.fill('input#username, input[placeholder*="username" i], input[type="text"]', 'admin').catch(() => {});
// More robust: target by label
await page.getByLabel(/username/i).fill('admin');
await page.getByLabel(/password/i).fill('admin123');
await page.getByRole('button', { name: /login|sign in/i }).click();

// 2) wait for warranties page
await page.waitForURL('**/admin/warranties', { timeout: 10000 });
console.log('[ok] logged in, redirected to', page.url());

// 3) navigate to audit logs
await page.goto(`${BASE}/admin/audit-logs`, { waitUntil: 'networkidle' });

// 4) wait for antd table data rows
await page.waitForSelector('.ant-table-row', { timeout: 10000 });
const rowCount = await page.locator('.ant-table-row').count();
console.log('[ok] audit table rows rendered:', rowCount);

// 5) check the page title text present
const title = await page.locator('h4, .ant-typography').first().innerText().catch(() => '');
console.log('[ok] page title:', JSON.stringify(title));

// 6) expand first row to confirm detail_json renders without crashing
const firstExpand = page.locator('.ant-table-row-expand-icon').first();
if (await firstExpand.count()) {
  await firstExpand.click();
  await page.waitForTimeout(300);
  console.log('[ok] expanded a row (detail panel rendered)');
}

if (errors.length) {
  console.log('[WARN] console/page errors:\n' + errors.join('\n'));
} else {
  console.log('[ok] no console/page errors');
}

await browser.close();
console.log(rowCount > 0 ? '\n[PASS] Audit Logs page renders with data.' : '\n[WARN] 0 rows (but page rendered fine)');
