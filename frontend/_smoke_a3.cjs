// A3 frontend E2E smoke test (Edge channel). Verifies the approval workflow in the UI.
const { chromium } = require('playwright-core');

const BASE = 'http://localhost:8001';
const consoleErrors = [];

async function main() {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const page = await browser.newPage();
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => consoleErrors.push('PAGEERROR: ' + e.message));

  const log = (s) => console.log(s);
  const step = async (name, fn) => {
    try { const r = await fn(); log(`[PASS] ${name}`); return r; }
    catch (e) { log(`[FAIL] ${name}: ${e.message}`); throw e; }
  };

  // 1) Login
  await step('open login page', async () => {
    await page.goto(`${BASE}/admin/login`, { waitUntil: 'networkidle' });
    await page.getByPlaceholder('Username').waitFor({ timeout: 10000 });
  });
  await step('fill + sign in', async () => {
    await page.getByPlaceholder('Username').fill('admin');
    await page.getByPlaceholder('Password').fill('admin123');
    await page.getByRole('button', { name: 'Sign In' }).click();
    await page.waitForURL('**/admin**', { timeout: 10000 });
  });

  // 2) Go to Roles, create a new role (submit -> pending)
  await step('open Roles page', async () => {
    await page.waitForTimeout(1500);
    await page.goto(`${BASE}/admin/roles`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(2000);
    const url = page.url();
    const hasBtn = await page.getByRole('button', { name: 'New Role' }).count();
    const bodyTxt = await page.evaluate(() => document.body.innerText.slice(0, 200));
    console.log(`[diag] roles url=${url} newRoleBtnCount=${hasBtn} body="${bodyTxt.replace(/\n/g,' ')}"`);
    await page.getByRole('button', { name: 'New Role' }).waitFor({ timeout: 15000 });
  });
  await step('create role submits pending', async () => {
    await page.getByRole('button', { name: 'New Role' }).click();
    const modal = page.locator('.ant-modal-content').last();
    await modal.getByLabel('Role Code').fill('ztest_fe');
    await modal.getByLabel('Name').fill('FE Smoke');
    await modal.getByRole('button', { name: 'Submit' }).click();
    // success toast
    await page.getByText('Submitted. Awaits super-admin approval.').waitFor({ timeout: 8000 });
  });
  await step('role NOT yet visible in table', async () => {
    // give table a moment to reload
    await page.waitForTimeout(800);
    const visible = await page.getByText('ztest_fe', { exact: false }).count();
    if (visible > 0) throw new Error('role appeared before approval (invariant violated)');
  });

  // 3) Go to Approval Center, approve it
  await step('open Approval Center', async () => {
    await page.goto(`${BASE}/admin/approval-requests`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1200);
    await page.getByText('Approval Center').first().waitFor({ timeout: 10000 });
  });
  await step('pending request visible', async () => {
    await page.getByText("Create role 'ztest_fe'").first().waitFor({ timeout: 8000 });
  });
  await step('approve the pending request', async () => {
    // Click the Approve button in the row containing ztest_fe
    const row = page.locator('tr', { hasText: "Create role 'ztest_fe'" }).first();
    await row.getByRole('button', { name: 'Approve' }).click();
    // confirm in modal
    const modal = page.locator('.ant-modal-content').last();
    await modal.getByRole('button', { name: 'Approve' }).click();
    await page.getByText('Approved and applied.').waitFor({ timeout: 8000 });
  });

  // 4) Back to Roles, verify it now appears
  await step('role now visible after approval', async () => {
    await page.goto(`${BASE}/admin/roles`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1200);
    await page.getByText('ztest_fe', { exact: false }).first().waitFor({ timeout: 8000 });
  });

  // 5) Admin Accounts page renders
  await step('open Admin Accounts page', async () => {
    await page.goto(`${BASE}/admin/admins`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1200);
    await page.getByText('Admin Accounts').first().waitFor({ timeout: 10000 });
  });

  await browser.close().catch(() => {});
  log('\n=== console errors: ' + consoleErrors.length + ' ===');
  consoleErrors.forEach((e) => log('  ' + e));
  if (consoleErrors.length > 0) { log('RESULT: FAIL (console errors)'); process.exit(1); }
  log('RESULT: PASS - frontend workflow OK, no console errors');
}

main().catch((e) => {
  console.error('E2E ERROR:', e);
  process.exit(1);
});
