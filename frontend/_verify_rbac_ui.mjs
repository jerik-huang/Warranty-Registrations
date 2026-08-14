import { chromium } from 'playwright-core';

const BASE = 'http://127.0.0.1:8000';

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const errors = [];

// --- Context 1: super_admin ---
const ctxSA = await browser.newContext();
const pageSA = await ctxSA.newPage();
pageSA.on('console', (m) => { if (m.type() === 'error') errors.push('[SA] ' + m.text()); });
pageSA.on('pageerror', (e) => errors.push('[SA] PAGEERROR: ' + e.message));

await pageSA.goto(`${BASE}/admin/login`, { waitUntil: 'networkidle' });
await pageSA.getByLabel(/username/i).fill('admin');
await pageSA.getByLabel(/password/i).fill('admin123');
await pageSA.getByRole('button', { name: /sign in/i }).click();
await pageSA.waitForURL('**/admin/warranties', { timeout: 10000 });

await pageSA.waitForSelector('.ant-menu-item', { timeout: 10000 });
const saMenus = await pageSA.locator('.ant-menu-item').allInnerTexts();
console.log('[super_admin] menu items:', JSON.stringify(saMenus));

await pageSA.goto(`${BASE}/admin/roles`, { waitUntil: 'networkidle' });
await pageSA.waitForSelector('.ant-table-tbody tr.ant-table-row', { timeout: 10000 });
const saRoleRows = await pageSA.locator('.ant-table-row').count();
console.log('[super_admin] roles page rows:', saRoleRows);
await ctxSA.close();

// --- Context 2: viewer (isolated storage) ---
const ctxV = await browser.newContext();
const pageV = await ctxV.newPage();
pageV.on('console', (m) => { if (m.type() === 'error') errors.push('[V] ' + m.text()); });
pageV.on('pageerror', (e) => errors.push('[V] PAGEERROR: ' + e.message));

await pageV.goto(`${BASE}/admin/login`, { waitUntil: 'networkidle' });
await pageV.getByLabel(/username/i).fill('viewer_test');
await pageV.getByLabel(/password/i).fill('viewer123');
await pageV.getByRole('button', { name: /sign in/i }).click();
await pageV.waitForURL('**/admin/warranties', { timeout: 10000 });

await pageV.waitForSelector('.ant-menu-item', { timeout: 10000 });
const vMenus = await pageV.locator('.ant-menu-item').allInnerTexts();
console.log('[viewer]     menu items:', JSON.stringify(vMenus));
await ctxV.close();

if (errors.length) {
  console.log('[WARN] console/page errors:\n' + errors.join('\n'));
} else {
  console.log('[ok] no console/page errors');
}

await browser.close();
const saOk = saMenus.length === 4 &&
  saMenus.some((m) => /form config/i.test(m)) &&
  saMenus.some((m) => /roles/i.test(m)) && saRoleRows === 2;
const vOk = vMenus.length === 2 &&
  !vMenus.some((m) => /form config/i.test(m)) &&
  !vMenus.some((m) => /roles/i.test(m)) &&
  vMenus.some((m) => /audit logs/i.test(m));
const pass = saOk && vOk;
console.log(pass ? '\n[PASS] RBAC UI gating verified (super_admin=4 items, viewer=2 read-only).' : '\n[FAIL] RBAC UI gating mismatch.');
process.exit(pass ? 0 : 1);
