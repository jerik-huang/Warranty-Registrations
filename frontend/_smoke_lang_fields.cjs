const { chromium } = require('playwright-core')
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const URL = 'http://127.0.0.1:8000/'

const checks = []
function check(name, cond, detail) {
  checks.push({ name, ok: !!cond, detail })
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${detail ? ' | ' + detail : ''}`)
}

async function setLang(page, lang) {
  await page.evaluate((l) => {
    localStorage.setItem('wr_lang', JSON.stringify({ state: { lang: l }, version: 0 }))
  }, lang)
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForSelector('#warranty-form-card', { timeout: 15000 })
  await page.waitForTimeout(400)
}

;(async () => {
  const browser = await chromium.launch({ channel: 'msedge', executablePath: EDGE, headless: true })
  const ctx = await browser.newContext()
  const page = await ctx.newPage()
  const errors = []
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(String(e)))

  // First visit: suppress the first-visit tour so it doesn't block clicks
  await page.addInitScript(() => {
    try { localStorage.setItem('warranty_guide_v1', '1') } catch (e) {}
  })

  // 1) Default English
  await page.goto(URL, { waitUntil: 'networkidle' })
  await page.waitForSelector('#warranty-form-card', { timeout: 15000 })
  const nameEn = await page.locator('[data-field-key="name"] label').innerText()
  check('default EN label = Name', /Name/.test(nameEn), nameEn)
  const emailEn = await page.locator('[data-field-key="email"] label').innerText()
  check('default EN label = Email', /Email/.test(emailEn), emailEn)

  // 2) Switch to Chinese (via localStorage, then verify labels bound to language)
  await setLang(page, 'zh')
  const nameZh = await page.locator('[data-field-key="name"] label').innerText()
  check('ZH 姓名 label', /姓名/.test(nameZh), nameZh)
  const emailZh = await page.locator('[data-field-key="email"] label').innerText()
  check('ZH 邮箱 label', /邮箱/.test(emailZh), emailZh)
  const phoneZh = await page.locator('[data-field-key="phone"] label').innerText()
  check('ZH 电话 label', /电话/.test(phoneZh), phoneZh)
  const platZh = await page.locator('[data-field-key="platform"] label').innerText()
  check('ZH 平台 label', /平台/.test(platZh), platZh)
  const prodZh = await page.locator('[data-field-key="product"] label').innerText()
  check('ZH 产品 label', /产品/.test(prodZh), prodZh)
  const snZh = await page.locator('[data-field-key="sn_code"] label').innerText()
  check('ZH SN码 label', /SN\s*码/.test(snZh), snZh)

  const namePh = await page.locator('[data-field-key="name"] input').getAttribute('placeholder')
  check('ZH name placeholder 中文', /姓名/.test(namePh), namePh)
  const snHelp = await page.locator('[data-field-key="sn_code"] p').innerText()
  check('ZH sn help 中文', /序列号/.test(snHelp), snHelp)

  // 3) Required validation message in Chinese (real-time on submit)
  await page.locator('#warranty-submit-btn').click()
  await page.waitForTimeout(700)
  const firstErr = await page.locator('#warranty-form-card p.text-red-600').first().innerText()
  check('ZH required validation 中文', /必填/.test(firstErr), firstErr)

  // 4) Switch back to English -> labels revert (real-time binding)
  await setLang(page, 'en')
  const nameBack = await page.locator('[data-field-key="name"] label').innerText()
  check('back to EN label = Name (realtime refresh)', /Name/.test(nameBack), nameBack)

  await browser.close()
  const passed = checks.filter((c) => c.ok).length
  console.log(`\n=== ${passed}/${checks.length} checks passed ===`)
  if (errors.length) console.log('console/page errors:', errors.slice(0, 5))
  process.exit(passed === checks.length && errors.length === 0 ? 0 : 1)
})().catch((e) => { console.error('FATAL', e && e.message ? e.message : e); process.exit(2) })
