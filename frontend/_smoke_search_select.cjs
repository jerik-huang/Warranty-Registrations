const { chromium } = require('playwright-core')
const BASE = 'http://127.0.0.1:8000/'

async function closeSafe(browser) {
  await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]).catch(() => {})
}

// AntD renders the dropdown in a portal at <body>, so options live outside the
// field <div>. Use the globally-visible dropdown.
const dropOpts = (page) =>
  page.locator('.ant-select-dropdown:visible .ant-select-item-option')

;(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage()
  const logs = []
  page.on('console', (m) => { if (m.type() === 'error') logs.push('CONSOLE: ' + m.text()) })
  page.on('pageerror', (e) => logs.push('PAGEERR: ' + String(e)))

  let exitCode = 0
  const log = (s) => console.log(s)

  try {
    await page.goto(BASE, { waitUntil: 'networkidle', timeout: 30000 })
    await page.waitForSelector('[data-field-key="product"]', { timeout: 15000 })
    await page.waitForSelector('[data-field-key="platform"]', { timeout: 15000 })
    log('PASS: form loaded')

    // ---- Product ----
    const prod = page.locator('[data-field-key="product"]')
    await prod.locator('.ant-select').click()
    await page.waitForTimeout(300)
    const before = await dropOpts(page).count()
    log(`INFO: product options after open = ${before}`)
    if (before !== 2) { log(`FAIL: expected 2 product options, got ${before}`); exitCode = 1 }

    const pin = prod.locator('input.ant-select-selection-search-input')
    await pin.click(); await pin.focus()
    await page.keyboard.type('8Ah', { delay: 30 })
    await page.waitForTimeout(500)
    const after = await dropOpts(page).count()
    log(`INFO: product options after "8Ah" = ${after}`)
    if (after !== 1) {
      log(`FAIL: expected 1 product suggestion (no dup), got ${after}`); exitCode = 1
    } else {
      const label = (await dropOpts(page).first().innerText()).trim()
      if (label !== '12V 8Ah') { log(`FAIL: wrong suggestion "${label}"`); exitCode = 1 }
      else log('PASS: product "8Ah" -> "12V 8Ah" (single, no dup)')
    }
    if (after > 0) {
      await dropOpts(page).first().click()
      await page.waitForTimeout(200)
      const sel = (await prod.locator('.ant-select-selection-item').innerText()).trim()
      if (sel !== '12V 8Ah') { log(`FAIL: product value not filled ("${sel}")`); exitCode = 1 }
      else log('PASS: product value filled + dropdown closed')
    }

    // ---- Platform ----
    const plat = page.locator('[data-field-key="platform"]')
    await plat.locator('.ant-select').click()
    await page.waitForTimeout(300)
    const plin = plat.locator('input.ant-select-selection-search-input')
    await plin.click(); await plin.focus()
    await page.keyboard.type('am', { delay: 30 })
    await page.waitForTimeout(500)
    const pcount = await dropOpts(page).count()
    log(`INFO: platform options after "am" = ${pcount}`)
    if (pcount !== 1) { log(`FAIL: expected 1 platform suggestion, got ${pcount}`); exitCode = 1 }
    else {
      const plabel = (await dropOpts(page).first().innerText()).trim()
      if (plabel !== 'Amazon') { log(`FAIL: wrong platform "${plabel}"`); exitCode = 1 }
      else log('PASS: platform "am" -> "Amazon" (case-insensitive)')
      await dropOpts(page).first().click()
      await page.waitForTimeout(200)
      const psel = (await plat.locator('.ant-select-selection-item').innerText()).trim()
      if (psel !== 'Amazon') { log(`FAIL: platform value not filled ("${psel}")`); exitCode = 1 }
      else log('PASS: platform value filled + dropdown closed')
    }

    if (logs.length) log('WARN: ' + logs.join(' | '))
    log(exitCode === 0 ? 'RESULT: ALL PASS' : 'RESULT: FAIL')
  } catch (e) {
    log('ERROR: ' + (e && e.message ? e.message : e))
    if (logs.length) log('WARN: ' + logs.join(' | '))
    exitCode = 1
  } finally {
    await closeSafe(browser)
    process.exit(exitCode)
  }
})()
