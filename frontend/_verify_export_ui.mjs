import { chromium } from 'playwright-core'
import fs from 'fs'

const BASE = 'http://127.0.0.1:8000'
const DL_DIR = 'C:/Users/jerik/Desktop/warranty_registration/frontend/_dl_tmp'
fs.mkdirSync(DL_DIR, { recursive: true })

const errors = []
let pass = 0, fail = 0
const check = (label, cond, extra = '') => {
  if (cond) { pass++; console.log(`  [PASS] ${label}`) }
  else { fail++; console.log(`  [FAIL] ${label} ${extra}`) }
}

const browser = await chromium.launch({ channel: 'msedge', headless: true })
const ctx = await browser.newContext({ acceptDownloads: true })
const page = await ctx.newPage()
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
page.on('pageerror', (e) => errors.push(String(e)))

// Login as super_admin
await page.goto(`${BASE}/admin/login`)
await page.fill('input[placeholder="Enter username"]', 'admin')
await page.fill('input[placeholder="Enter password"]', 'admin123')
await page.getByRole('button', { name: /Sign In/i }).click()
await page.waitForURL('**/admin/warranties', { timeout: 10000 })
console.log('=== super_admin landed on warranties ===')

await page.waitForSelector('.ant-table-row', { timeout: 10000 })
const rowCount = await page.locator('.ant-table-row').count()
console.log('  table rows:', rowCount)

// Export buttons visible for super_admin
const csvBtn = page.getByRole('button', { name: /Export CSV/i })
const xlsxBtn = page.getByRole('button', { name: /Export Excel/i })
check('CSV export button visible', await csvBtn.isVisible())
check('Excel export button visible', await xlsxBtn.isVisible())

// Trigger CSV download
const [download] = await Promise.all([
  page.waitForEvent('download', { timeout: 15000 }),
  csvBtn.click(),
])
const fn = download.suggestedFilename()
const dest = `${DL_DIR}/${fn}`
await download.saveAs(dest)
const size = fs.statSync(dest).size
console.log('  downloaded:', fn, 'size=', size)
check('CSV download produced a non-empty file', size > 0, `size=${size}`)
check('CSV filename ends with .csv', fn.endsWith('.csv'))

// Verify CSV content has Chinese header
const content = fs.readFileSync(dest, 'utf-8')
check('CSV contains 提交时间 header', content.includes('提交时间'))
check('CSV contains SN Code header', content.includes('SN Code'))

// Trigger XLSX download
const [dl2] = await Promise.all([
  page.waitForEvent('download', { timeout: 15000 }),
  xlsxBtn.click(),
])
const fn2 = dl2.suggestedFilename()
const dest2 = `${DL_DIR}/${fn2}`
await dl2.saveAs(dest2)
const size2 = fs.statSync(dest2).size
console.log('  downloaded:', fn2, 'size=', size2)
check('XLSX download produced a non-empty file', size2 > 0, `size=${size2}`)
check('XLSX filename ends with .xlsx', fn2.endsWith('.xlsx'))

check('no console/page errors', errors.length === 0, errors.slice(0, 3).join(' | '))

await browser.close()
console.log(`\n==== UI RESULT: ${pass} passed, ${fail} failed ====`)
process.exit(fail === 0 ? 0 : 1)
