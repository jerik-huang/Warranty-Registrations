const { chromium } = require('playwright-core')
const path = require('path')

const BASE = 'http://localhost:8000'
const OUT = path.join(__dirname, '..', '.cache_shots')

;(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(15000)
  await page.addInitScript(() => {
    try { localStorage.setItem('warranty_guide_v1', '1') } catch (e) {}
  })

  async function switchLang(label) {
    await page.locator('.ant-select').first().click()
    await page.getByText(label, { exact: true }).first().click()
    await page.waitForTimeout(500)
  }
  const shot = async (name) => {
    await page.screenshot({ path: path.join(OUT, name + '.png'), fullPage: false })
    console.log('saved', name)
  }

  // Public page, English (default) and Chinese
  await page.goto(`${BASE}/warranty`, { waitUntil: 'load' })
  await page.waitForTimeout(800)
  await shot('01-public-en')
  await switchLang('简体中文')
  await shot('02-public-zh')
  await switchLang('Русский')
  await shot('03-public-ru')
  await switchLang('English')

  // User login page (right-top switcher)
  await page.goto(`${BASE}/login`, { waitUntil: 'load' })
  await page.waitForTimeout(600)
  await shot('04-user-login-en')

  // Admin
  await page.goto(`${BASE}/admin/login`, { waitUntil: 'load' })
  await page.waitForTimeout(400)
  await shot('05-admin-login-en')
  await page.fill('#admin_login_username', 'admin')
  await page.fill('#admin_login_password', 'admin123')
  await page.getByRole('button', { name: /Sign In/i }).click()
  await page.waitForURL('**/admin/warranties', { timeout: 10000 })
  await page.locator('tbody tr.ant-table-row').first().waitFor()
  await page.waitForTimeout(500)
  await shot('06-admin-list-en')

  await page.goto(`${BASE}/admin/warranties/new`, { waitUntil: 'load' })
  await page.locator('#sn_code').waitFor()
  await page.waitForTimeout(400)
  await shot('07-admin-create-en')

  await page.goto(`${BASE}/admin/warranties`, { waitUntil: 'load' })
  await page.locator('tbody tr.ant-table-row').first().click()
  await page.waitForURL(/\/admin\/warranties\/\d+$/, { timeout: 10000 })
  await page.waitForTimeout(700)
  await shot('08-admin-detail-en')
  await page.getByRole('button', { name: 'Edit' }).first().click()
  await page.waitForTimeout(700)
  await shot('09-admin-edit-modal-en')
  const cancel = page.getByRole('button', { name: /^Cancel$/ })
  if (await cancel.count()) await cancel.first().click()
  await page.waitForTimeout(400)

  // Admin list in Chinese to confirm layout holds up
  await page.goto(`${BASE}/admin/warranties`, { waitUntil: 'load' })
  await page.locator('tbody tr.ant-table-row').first().waitFor()
  await switchLang('简体中文')
  await page.waitForTimeout(600)
  await shot('10-admin-list-zh')
  await switchLang('English')

  await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))])
  process.exit(0)
})()
