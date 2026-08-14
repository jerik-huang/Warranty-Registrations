const { chromium } = require('playwright-core');
const BASE = 'http://localhost:8000';
(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const page = await browser.newPage();
  await page.goto(`${BASE}/admin/login`, { waitUntil: 'networkidle' });
  await page.getByPlaceholder('Username').fill('admin');
  await page.getByPlaceholder('Password').fill('admin123');
  await page.getByRole('button', { name: 'Sign In' }).click();
  await page.waitForURL('**/admin/warranties', { timeout: 10000 });
  await page.goto(`${BASE}/admin/admins`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  const btns = await page.getByRole('button').allInnerTexts();
  console.log('BUTTONS:', JSON.stringify(btns));
  const txt = await page.locator('.ant-layout-content, .ant-card, body').innerText().catch(() => '');
  console.log('PAGE HAS 新建?', txt.includes('新建'), ' HAS Create?', txt.includes('Create'));
  await browser.close();
})();
