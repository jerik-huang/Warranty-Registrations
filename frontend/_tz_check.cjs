const { chromium } = require('playwright-core')

const BASE = 'http://localhost:8000'
const results = []
function log(name, ok, detail) {
  results.push(ok)
  console.log(`[${ok ? 'PASS' : 'FAIL'}] ${name}${detail ? ' -- ' + detail : ''}`)
}
// A single-timezone cell must contain exactly one zone marker.
function zoneMarkers(s) {
  return (s.match(/GMT\+8|UTC/g) || []).length
}

;(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(15000)
  await page.addInitScript(() => {
    try { localStorage.setItem('warranty_guide_v1', '1') } catch (e) {}
  })

  async function setTz(label) {
    // TzSelector is the 2nd .ant-select in the header (1st is LangSwitcher).
    await page.locator('header .ant-select, .ant-layout-header .ant-select').nth(1).click()
    await page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)')
      .locator('.ant-select-item-option', { hasText: label }).first().click()
    await page.waitForTimeout(500)
  }

  try {
    await page.goto(`${BASE}/admin/login`, { waitUntil: 'load' })
    await page.fill('#admin_login_username', 'admin')
    await page.fill('#admin_login_password', 'admin123')
    await page.getByRole('button', { name: /Sign In/i }).click()
    await page.waitForURL('**/admin/warranties', { timeout: 10000 })
    await page.locator('tbody tr.ant-table-row').first().waitFor()

    // ---- Admin list: default zone (GMT+8) ----
    let cell = (await page.locator('tbody tr.ant-table-row td').first().innerText()).trim()
    log('list: single zone, GMT+8', zoneMarkers(cell) === 1 && cell.includes('GMT+8'), cell)

    // ---- Switch to UTC ----
    await setTz('UTC')
    let cellUtc = (await page.locator('tbody tr.ant-table-row td').first().innerText()).trim()
    log('list: single zone, UTC after switch',
        zoneMarkers(cellUtc) === 1 && cellUtc.includes('UTC') && !cellUtc.includes('GMT+8'), cellUtc)

    // 8h offset sanity check
    const hk = cell.match(/(\d{2}):(\d{2}):(\d{2})/)
    const ut = cellUtc.match(/(\d{2}):(\d{2}):(\d{2})/)
    const diff = hk && ut ? ((+hk[1] - +ut[1]) + 24) % 24 : -1
    log('UTC is 8h behind GMT+8', diff === 8, `hk=${hk && hk[0]} utc=${ut && ut[0]} diff=${diff}h`)

    // ---- Detail page reacts to the selected zone ----
    await page.goto(`${BASE}/admin/warranties`, { waitUntil: 'load' })
    await page.locator('tbody tr.ant-table-row').first().click()
    await page.waitForURL(/\/admin\/warranties\/\d+$/, { timeout: 10000 })
    await page.waitForTimeout(600)
    let detailTime = (await page.locator('.ant-descriptions-item-content').nth(1).innerText()).trim()
    log('detail: single zone, honours UTC selection',
        zoneMarkers(detailTime) === 1 && detailTime.includes('UTC'), detailTime)

    await setTz('GMT+8')
    await page.waitForTimeout(500)
    detailTime = (await page.locator('.ant-descriptions-item-content').nth(1).innerText()).trim()
    log('detail: re-renders on tz change (was non-reactive before)',
        zoneMarkers(detailTime) === 1 && detailTime.includes('GMT+8'), detailTime)

    // ---- Audit logs ----
    await page.goto(`${BASE}/admin/audit-logs`, { waitUntil: 'load' })
    await page.locator('tbody tr.ant-table-row').first().waitFor()
    // The audit table has a leading expand column, so the time cell is td[1].
    const auditCells = await page.locator('tbody tr.ant-table-row').first().locator('td').allInnerTexts()
    const audit = (auditCells.find((c) => /GMT\+8|UTC/.test(c)) || '').trim()
    log('audit logs: single zone', zoneMarkers(audit) === 1 && audit.includes('GMT+8'), audit)

    // ---- Only one timezone selector in the header ----
    const tzCount = await page.locator('.ant-layout-header .ant-select').count()
    log('exactly one lang + one tz selector in header', tzCount === 2, `selects=${tzCount}`)

    // ---- Timezone label wording ----
    await page.locator('.ant-layout-header .ant-select').nth(1).click()
    const opts = await page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden) .ant-select-item-option')
      .allInnerTexts()
    log('tz option labels correct', opts.some((o) => o.includes('Hong Kong, China')), JSON.stringify(opts))
  } catch (err) {
    log('script error', false, err.message)
  } finally {
    const passed = results.filter(Boolean).length
    console.log(`\n=== ${passed}/${results.length} checks passed ===`)
    await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))])
    process.exit(passed === results.length ? 0 : 1)
  }
})()
