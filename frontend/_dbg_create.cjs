const { chromium } = require('playwright-core')
const BASE = 'http://localhost:8000'

;(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage()
  page.setDefaultTimeout(15000)
  await page.addInitScript(() => {
    try { localStorage.setItem('warranty_guide_v1', '1') } catch (e) {}
  })
  page.on('console', (m) => console.log('[console]', m.type(), m.text()))
  page.on('response', async (r) => {
    if (r.url().includes('/api/admin/warranties') && r.request().method() === 'POST') {
      let body = ''
      try { body = await r.text() } catch (e) {}
      console.log('[POST]', r.status(), body.slice(0, 500))
      console.log('[POST req]', r.request().postData())
    }
  })

  await page.goto(`${BASE}/admin/login`, { waitUntil: 'load' })
  await page.fill('#admin_login_username', 'admin')
  await page.fill('#admin_login_password', 'admin123')
  await page.getByRole('button', { name: /Sign In/i }).click()
  await page.waitForURL('**/admin/warranties', { timeout: 10000 })

  await page.goto(`${BASE}/admin/warranties/new`, { waitUntil: 'load' })
  await page.locator('#sn_code').waitFor()
  await page.fill('#name', 'UI Verify User')
  await page.fill('#email', 'uiverify@example.com')
  await page.fill('#phone', '0987654321')
  await page.fill('#sn_code', 'SN-DBG-' + Date.now())

  async function pick(id, text) {
    await page.locator(`#${id}`).click()
    const opt = page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)')
      .locator('.ant-select-item-option', { hasText: text }).first()
    await opt.waitFor()
    await opt.click()
    await page.waitForTimeout(300)
  }
  await pick('platform', 'Amazon')
  await pick('product', '12V 8Ah')

  await page.getByRole('button', { name: 'Create Registration' }).click()
  await page.waitForTimeout(4000)
  console.log('URL after submit:', page.url())
  const errs = await page.locator('.ant-form-item-explain-error').allInnerTexts()
  console.log('form errors:', JSON.stringify(errs))
  const msgs = await page.locator('.ant-message-notice-content').allInnerTexts()
  console.log('messages:', JSON.stringify(msgs))

  await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))])
  process.exit(0)
})()
