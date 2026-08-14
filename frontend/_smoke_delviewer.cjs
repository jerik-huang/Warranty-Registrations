const { chromium } = require('playwright-core');

const BASE = 'http://localhost:8000';
let pass = 0, fail = 0;
const errors = [];
async function step(name, fn) {
  try { await fn(); console.log('  PASS:', name); pass++; }
  catch (e) { console.log('  FAIL:', name, '->', e.message); fail++; }
}

const DEL_BTN = { name: /Delete|删除/ };

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const page = await browser.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));

  try {
    await step('login as super_admin', async () => {
      await page.goto(`${BASE}/admin/login`, { waitUntil: 'networkidle' });
      await page.getByPlaceholder('Username').fill('admin');
      await page.getByPlaceholder('Password').fill('admin123');
      await page.getByRole('button', { name: 'Sign In' }).click();
      await page.waitForURL('**/admin/warranties', { timeout: 10000 });
    });

    await step('open Admin Management', async () => {
      await page.goto(`${BASE}/admin/admins`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(800);
    });

    await step('exactly one Delete button (only viewer rows, super_admin sees it)', async () => {
      const cnt = await page.getByRole('button', DEL_BTN).count();
      if (cnt !== 1) throw new Error('expected 1 Delete button, got ' + cnt);
    });

    await step('viewer row Delete button is ENABLED for super_admin', async () => {
      const row = page.locator('tr', { hasText: 'jerik_huang@163.com' });
      const btn = row.getByRole('button', DEL_BTN);
      await btn.waitFor({ timeout: 6000 });
      if (await btn.isDisabled()) throw new Error('Delete button disabled for super_admin');
    });

    await step('click Delete -> confirm modal appears', async () => {
      const row = page.locator('tr', { hasText: 'jerik_huang@163.com' });
      await row.getByRole('button', DEL_BTN).click();
      await page.getByText(/Delete viewer admin|删除 viewer 管理员/).waitFor({ timeout: 6000 });
    });

    await step('confirm submit -> pending feedback, row stays (awaiting approval)', async () => {
      await page.getByRole('button', { name: /Submit|提交/ }).click();
      await page.getByText(/submitted|已提交/).waitFor({ timeout: 6000 });
      await page.locator('tr', { hasText: 'jerik_huang@163.com' }).waitFor({ timeout: 6000 });
    });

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
