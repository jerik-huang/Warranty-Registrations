import { chromium } from 'playwright-core'

const BASE = 'http://127.0.0.1:8000'
const errors = []
let pass = 0, fail = 0
const check = (label, cond, extra = '') => {
  if (cond) { pass++; console.log(`  [PASS] ${label}`) }
  else { fail++; console.log(`  [FAIL] ${label} ${extra}`) }
}

const browser = await chromium.launch({ channel: 'msedge', headless: true })
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
const page = await ctx.newPage()
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', (e) => errors.push(String(e)))

// Fresh context -> no localStorage -> guide should auto-open on first visit
await page.goto(`${BASE}/warranty`, { waitUntil: 'networkidle' })
await page.waitForSelector('#warranty-form-card', { timeout: 10000 })

// Stepper visible
check('Stepper (填写信息) visible', await page.getByText('填写信息').first().isVisible())

// Guide auto-opened
const overlayVisible = await page.locator('.fixed.inset-0.z-\\[1000\\]').isVisible().catch(() => false)
check('Tour overlay auto-opened on first visit', overlayVisible)
check('Tour tooltip text present', await page.getByText('这是保修登记表单').isVisible())
check('Tour step counter 1 / 3', await page.getByText('1 / 3').isVisible())

// Highlight applied to the form card (outline style; hex is normalized to rgb)
const outlined = await page.evaluate(() => {
  const el = document.querySelector('#warranty-form-card')
  return el ? (el.style.outlineOffset === '2px' && !!el.style.outline) : false
})
check('Form card highlighted (blue outline)', outlined)

// Advance: 下一步 -> 下一步 -> 完成
await page.getByRole('button', { name: '下一步' }).click()
await page.waitForTimeout(400)
check('Step 2 highlights required field', await page.evaluate(() => {
  const el = document.querySelector('[data-required="true"]')
  return el ? (el.style.outlineOffset === '2px' && !!el.style.outline) : false
}))
await page.getByRole('button', { name: '下一步' }).click()
await page.waitForTimeout(400)
check('Step 3 highlights submit button', await page.evaluate(() => {
  const el = document.querySelector('#warranty-submit-btn')
  return el ? (el.style.outlineOffset === '2px' && !!el.style.outline) : false
}))
await page.getByRole('button', { name: '完成' }).click()
await page.waitForTimeout(400)
check('Tour closed after 完成', !(await page.getByText('1 / 3').isVisible().catch(() => false)))
const seen = await page.evaluate(() => localStorage.getItem('warranty_guide_v1'))
check('localStorage flag set (won\'t auto-open again)', seen === '1')

// Re-open via help button
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
await page.waitForTimeout(300)
const helpBtn = page.locator('button[aria-label="操作引导"]')
check('Help (?) button visible', await helpBtn.isVisible())
await helpBtn.click()
await page.waitForTimeout(400)
check('Tour re-opens via help button', await page.getByText('1 / 3').isVisible())
// Skip it
await page.getByRole('button', { name: '跳过' }).click()
await page.waitForTimeout(300)

// Responsive @375px: no horizontal overflow on the form page
await page.setViewportSize({ width: 375, height: 800 })
await page.goto(`${BASE}/warranty`, { waitUntil: 'networkidle' })
await page.waitForSelector('#warranty-form-card', { timeout: 10000 })
await page.waitForTimeout(300)
const overflow = await page.evaluate(() => ({
  sw: document.documentElement.scrollWidth,
  iw: window.innerWidth,
}))
check('No horizontal overflow @375px', overflow.sw <= overflow.iw + 1,
      `scrollWidth=${overflow.sw} innerWidth=${overflow.iw}`)
// Required field + submit button reachable at 375px
check('Submit button reachable @375px', await page.locator('#warranty-submit-btn').isVisible())

check('no console/page errors', errors.length === 0, errors.slice(0, 3).join(' | '))

await browser.close()
console.log(`\n==== UI RESULT: ${pass} passed, ${fail} failed ====`)
process.exit(fail === 0 ? 0 : 1)
