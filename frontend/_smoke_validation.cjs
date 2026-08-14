const { chromium } = require('playwright-core');

const BASE = 'http://localhost:8000';
let pass = 0, fail = 0;
const errors = [];
async function step(name, fn) {
  try { await fn(); console.log('  PASS:', name); pass++; }
  catch (e) { console.log('  FAIL:', name, '->', e.message); fail++; }
}

const ts = String(Date.now());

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

    await step('open Create admin modal', async () => {
      await page.getByRole('button', { name: /New Admin|新建/ }).click();
      await page.locator('.ant-modal').waitFor({ timeout: 6000 });
    });

    const modal = page.locator('.ant-modal');
    const inputs = modal.locator('input');

    await step('reuse existing password -> warning toast, modal stays open', async () => {
      await inputs.nth(0).fill('ui_reuse_' + ts);
      await inputs.nth(1).fill('admin123'); // seed admin's password
      await page.getByRole('button', { name: /Submit|提交/ }).click();
      await page.getByText(/已被其他管理员使用|already used by another admin/).waitFor({ timeout: 6000 });
      if (!(await modal.isVisible())) throw new Error('modal closed after reuse error');
    });

    await step('fresh password -> success toast, modal closes (pending created)', async () => {
      await inputs.nth(0).fill('ui_dup_' + ts);
      await inputs.nth(1).fill('BrandNewPass1');
      await page.getByRole('button', { name: /Submit|提交/ }).click();
      await page.getByText(/[Ss]ubmitted|已提交/).waitFor({ timeout: 6000 });
      await modal.waitFor({ state: 'hidden', timeout: 6000 });
    });

    await step('reopen + same username -> dedupe warning, modal stays open', async () => {
      await page.getByRole('button', { name: /New Admin|新建/ }).click();
      const m2 = page.locator('.ant-modal');
      await m2.waitFor({ timeout: 6000 });
      const i2 = m2.locator('input');
      await i2.nth(0).fill('ui_dup_' + ts);
      await i2.nth(1).fill('OtherPass99');
      await page.getByRole('button', { name: /Submit|提交/ }).click();
      await page.getByText(/待审批申请|pending create request/).waitFor({ timeout: 6000 });
      if (!(await m2.isVisible())) throw new Error('modal closed after dedupe error');
      await page.keyboard.press('Escape'); // close leftover modal
    });

    await step('no unexpected console errors', async () => {
      // 409 responses are EXPECTED here (password reuse / duplicate pending) and
      // are surfaced as user-facing warnings, not real errors. Ignore them.
      const real = errors.filter(
        (e) => !/409|Failed to load resource|Request failed with status code/.test(e)
      );
      if (real.length) throw new Error('console errors: ' + JSON.stringify(real.slice(0, 5)));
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
