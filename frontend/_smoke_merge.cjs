const { chromium } = require('playwright-core');

const BASE = 'http://localhost:8000';
let pass = 0, fail = 0;
const errors = [];
async function step(name, fn) {
  try { await fn(); console.log('  PASS:', name); pass++; }
  catch (e) { console.log('  FAIL:', name, '->', e.message); fail++; }
}

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const page = await browser.newPage();
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));

  try {
    // 1) Login as super_admin
    await step('login as admin', async () => {
      await page.goto(`${BASE}/admin/login`, { waitUntil: 'networkidle' });
      await page.getByPlaceholder('Username').fill('admin');
      await page.getByPlaceholder('Password').fill('admin123');
      await page.getByRole('button', { name: 'Sign In' }).click();
      await page.waitForURL('**/admin/warranties', { timeout: 10000 });
    });

    // 2) Unified parent entry visible; old flat entries gone
    await step('unified parent "Access & Admin" visible', async () => {
      await page.waitForTimeout(1200);
      await page.getByText('Access & Admin', { exact: true }).waitFor({ timeout: 8000 });
    });
    await step('old flat "Roles & Permissions" entry removed', async () => {
      // the old top-level label was renamed; ensure it no longer appears in the menu
      const cnt = await page.getByText('Roles & Permissions', { exact: true }).count();
      if (cnt !== 0) throw new Error('legacy top-level label still present');
    });

    // 3) Expand parent and see three sub-items
    await step('submenu shows 3 child functions', async () => {
      // ensure expanded
      const parent = page.getByText('Access & Admin', { exact: true });
      await parent.click();
      await page.getByText('Role Permissions Config', { exact: true }).waitFor({ timeout: 6000 });
      await page.getByText('Admin Management', { exact: true }).waitFor({ timeout: 6000 });
      await page.getByText('Approval Workflow', { exact: true }).waitFor({ timeout: 6000 });
    });

    // 4) Navigate to Role Permissions Config
    await step('click -> /admin/roles', async () => {
      await page.getByText('Role Permissions Config', { exact: true }).click();
      await page.waitForURL('**/admin/roles', { timeout: 8000 });
      await page.getByRole('button', { name: 'New Role' }).waitFor({ timeout: 6000 });
    });

    // 5) Navigate to Admin Management
    await step('click -> /admin/admins', async () => {
      await page.getByText('Access & Admin', { exact: true }).click();
      await page.getByText('Admin Management', { exact: true }).click();
      await page.waitForURL('**/admin/admins', { timeout: 8000 });
      await page.getByRole('button', { name: 'New Admin' }).waitFor({ timeout: 6000 });
    });

    // 6) Navigate to Approval Workflow
    await step('click -> /admin/approval-requests', async () => {
      await page.getByText('Access & Admin', { exact: true }).click();
      await page.getByText('Approval Workflow', { exact: true }).click();
      await page.waitForURL('**/admin/approval-requests', { timeout: 8000 });
      await page.getByText('Approval Center', { exact: true }).waitFor({ timeout: 6000 });
    });

    // 7) No console errors
    await step('no console errors', async () => {
      if (errors.length) throw new Error('console errors: ' + JSON.stringify(errors.slice(0, 5)));
    });
  } catch (e) {
    console.log('FATAL:', e.message);
    fail++;
  } finally {
    await browser.close();
  }
  console.log(`\n=== RESULT: pass=${pass} fail=${fail} ===`);
  process.exit(fail === 0 ? 0 : 1);
})();
