import { chromium } from 'playwright-core'

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const BASE = 'http://localhost:3000'

function assert(cond, msg) {
  if (!cond) {
    console.error('ASSERT FAIL:', msg)
    process.exitCode = 1
    throw new Error(msg)
  }
  console.log('PASS:', msg)
}

const browser = await chromium.launch({
  executablePath: EDGE,
  headless: true,
})
const ctx = await browser.newContext()
const page = await ctx.newPage()
const logs = []
page.on('console', (m) => logs.push(`[console.${m.type()}] ${m.text()}`))
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`))

// ---------------------------------------------------------------------------
// Test 1: successful login -> redirect to /admin/warranties
// ---------------------------------------------------------------------------
await page.goto(`${BASE}/admin/login`, { waitUntil: 'domcontentloaded' })
await page.waitForSelector('input[placeholder="Enter username"]', { timeout: 20000 })
await page.fill('input[placeholder="Enter username"]', 'admin')
await page.fill('input[placeholder="Enter password"]', 'admin123')
await page.click('button[type="submit"]')
await page.waitForURL('**/admin/warranties', { timeout: 20000 })
const url1 = page.url()
assert(url1.includes('/admin/warranties'), `successful login redirected to ${url1}`)

// ---------------------------------------------------------------------------
// Test 2: wrong password -> visible error toast (no silent failure)
// ---------------------------------------------------------------------------
await page.goto(`${BASE}/admin/login`, { waitUntil: 'domcontentloaded' })
await page.waitForSelector('input[placeholder="Enter username"]', { timeout: 20000 })
await page.fill('input[placeholder="Enter username"]', 'admin')
await page.fill('input[placeholder="Enter password"]', 'wrongpw')
await page.click('button[type="submit"]')
await page.waitForSelector('.ant-message-notice', { timeout: 20000 })
const txt = (await page.textContent('.ant-message-notice')) || ''
assert(
  /Incorrect username or password/i.test(txt),
  `wrong-password shows error toast: "${txt.trim()}"`
)

console.log('--- browser console / page errors ---')
console.log(logs.join('\n') || '(none)')
try {
  await browser.close()
} catch (e) {
  console.log('browser.close note:', e.message)
}
console.log('E2E_DONE')
process.exit(process.exitCode || 0)
