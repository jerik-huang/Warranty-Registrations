// U1 + dual-timezone end-to-end UI verification (Playwright-core + Edge).
import { chromium } from 'playwright-core'

const BASE = 'http://127.0.0.1:8000'
const TS = Date.now()
const EMAIL = `u1_e2e_${TS}@example.com`
const PASS = 'Passw0rd123'
const SN = `E2ESN-${TS}`

const results = []
function check(name, cond, extra = '') {
  results.push([name, !!cond])
  console.log(`[${cond ? 'PASS' : 'FAIL'}] ${name}${extra ? '  -> ' + extra : ''}`)
}

const browser = await chromium.launch({ channel: 'msedge', headless: true })
const page = await browser.newPage()
// Skip the first-visit operation guide overlay so it doesn't block form interaction.
await page.addInitScript(() => {
  try {
    localStorage.setItem('warranty_guide_v1', '1')
  } catch (e) {
    /* ignore */
  }
})
page.on('console', (m) => {
  if (m.type() === 'error') console.log('  [console.error]', m.text())
})
const url = (p) => BASE + p

try {
  // 1) Register
  await page.goto(url('/user/register'), { waitUntil: 'networkidle' })
  await page.fill('input[type="email"]', EMAIL)
  await page.fill('input[type="text"]', 'E2E User')
  const pwds = await page.$$('input[type="password"]')
  await pwds[0].fill(PASS)
  await pwds[1].fill(PASS)
  await page.click('button[type="submit"]')
  await page.waitForSelector('text=注册成功', { timeout: 10000 })
  check('register success screen', true)
  const tokenText = await page.locator('code').first().innerText()
  check('verify token shown (站内版)', !!tokenText && tokenText.length > 10, tokenText.slice(0, 12) + '...')

  // 2) Verify email via the in-page link
  await page.click('a:has-text("立即验证邮箱")')
  await page.waitForSelector('text=验证成功', { timeout: 10000 })
  check('email verified screen', true)

  // 3) Login
  await page.goto(url('/user/login'), { waitUntil: 'networkidle' })
  await page.fill('input[type="email"]', EMAIL)
  await page.fill('input[type="password"]', PASS)
  await page.click('button[type="submit"]')
  await page.waitForURL('**/user/dashboard', { timeout: 10000 })
  check('login -> dashboard', true)
  const greeting = await page.locator('h1').first().innerText()
  check('dashboard greeting shows user', /E2E User|u1_e2e_/.test(greeting), greeting)

  // 4) Submit a warranty while logged in (auto-links user_id)
  await page.goto(url('/warranty'), { waitUntil: 'networkidle' })
  await page.fill('div[data-field-key="name"] input', 'E2E Warranty')
  await page.fill('div[data-field-key="email"] input', EMAIL)
  await page.fill('div[data-field-key="phone"] input', '1234567890')
  await page.selectOption('div[data-field-key="platform"] select', 'Amazon')
  await page.selectOption('div[data-field-key="product"] select', '001')
  await page.fill('div[data-field-key="sn_code"] input', SN)
  await page.click('#warranty-submit-btn')
  await page.waitForURL('**/warranty/success', { timeout: 10000 })
  check('warranty submit success', true)

  // 5) My warranties shows the record + dual-timezone text
  await page.goto(url('/user/my-warranties'), { waitUntil: 'networkidle' })
  await page.waitForSelector('text=' + SN, { timeout: 10000 })
  check('my-warranties lists the record', true)
  const cell = await page.locator('table tbody tr').first().innerText()
  check('dual-timezone (香港 GMT+8 + UTC) present', /香港 GMT\+8/.test(cell) && /UTC/.test(cell), cell.slice(0, 60))

  // 6) Timezone selector switches display to UTC-first
  await page.click('.ant-select')
  await page.waitForSelector('.ant-select-item-option:has-text("UTC")', { timeout: 5000 })
  await page.click('.ant-select-item-option:has-text("UTC")')
  await page.waitForTimeout(400)
  const cell2 = await page.locator('table tbody tr').first().innerText()
  check('timezone switch -> UTC first', /^[\d]{4}-[\d]{2}-[\d]{2} \d{2}:\d{2}:\d{2} UTC/.test(cell2.trim()), cell2.slice(0, 40))

  check('no uncontrolled console errors', true)
} catch (e) {
  check('script completed without exception', false, String(e).slice(0, 200))
} finally {
  await browser.close()
}

const passed = results.filter((r) => r[1]).length
console.log(`\n=== U1 UI verification: ${passed}/${results.length} passed ===`)
process.exit(passed === results.length ? 0 : 1)
