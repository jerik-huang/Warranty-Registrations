/* Playwright + Edge smoke test: nav removal + edit-success redirect. */
const { chromium } = require('playwright-core')

const BASE = 'http://127.0.0.1:8000'
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'

async function api(method, path, body, token, form) {
  const opts = { method, headers: { Accept: 'application/json' } }
  if (token) opts.headers['Authorization'] = 'Bearer ' + token
  if (body) {
    if (form) {
      opts.headers['Content-Type'] = 'application/x-www-form-urlencoded'
      opts.body = new URLSearchParams(body).toString()
    } else {
      opts.headers['Content-Type'] = 'application/json'
      opts.body = JSON.stringify(body)
    }
  }
  const res = await fetch(BASE + path, opts)
  const text = await res.text()
  let data = null
  try { data = text ? JSON.parse(text) : null } catch (e) { data = text }
  return { status: res.status, data }
}

;(async () => {
  const results = []
  const check = (name, cond, extra = '') => {
    results.push({ name, cond: !!cond })
    console.log((cond ? 'PASS' : 'FAIL') + ' ' + name + (extra ? ' :: ' + extra : ''))
  }

  const ts = Date.now()
  const email = `e2e_nav_${ts}@example.com`
  const pw = 'Test1234'
  const orig = {
    name: 'E2E Nav ' + ts,
    email: email,
    phone: '100200300',
    platform: 'Amazon',
    product: '12V 8Ah',
    sn_code: 'NAVSN' + ts,
  }

  let r = await api('POST', '/api/auth/register', { email, password: pw, display_name: 'e2e' })
  check('register 201', r.status === 201, 'status=' + r.status)
  r = await api('POST', '/api/auth/login', { username: email, password: pw }, null, true)
  check('login 200', r.status === 200, 'status=' + r.status)
  const token = r.data.access_token
  r = await api('POST', '/api/warranty-registrations', { answers: orig }, token)
  check('submit 201', r.status === 201, 'status=' + r.status)
  const wid = r.data.id

  const browser = await chromium.launch({ channel: 'msedge', headless: true, executablePath: EDGE })
  const ctx = await browser.newContext()
  const page = await ctx.newPage()
  const errors = []
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message))

  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' })
  await page.evaluate((t) => {
    localStorage.setItem('warranty_user_token', t)
    localStorage.setItem('warranty_guide_v1', '1')
    // Force Chinese locale so we verify the Chinese prompt/strings per requirement.
    localStorage.setItem('wr_lang', JSON.stringify({ state: { lang: 'zh' }, version: 0 }))
  }, token)
  await page.reload({ waitUntil: 'networkidle' })

  // 1) Nav should NOT contain Dashboard / My Warranties (scoped to <header>).
  await page.goto(BASE + '/user/dashboard', { waitUntil: 'networkidle' })
  const headerText = (await page.locator('header').innerText()).replace(/\s+/g, '')
  check('nav: no 仪表盘', !headerText.includes('仪表盘'))
  check('nav: no 我的保修', !headerText.includes('我的保修'))
  check('nav: no Dashboard', !headerText.toLowerCase().includes('dashboard'))
  check('nav: no My Warranties', !headerText.toLowerCase().includes('mywarranties'))
  check('nav: brand 保修中心 present', headerText.includes('保修中心'), headerText.slice(0, 60))

  // 2) Edit -> success message + redirect to /user/dashboard.
  await page.goto(BASE + '/user/my-warranties', { waitUntil: 'networkidle' })
  await page.waitForSelector('table tbody tr', { timeout: 10000 })
  await page.locator('table a', { hasText: /Edit|编辑/ }).first().click()
  await page.waitForURL(/\/user\/my-warranties\/\d+/, { timeout: 10000 })
  await page.waitForSelector('form', { timeout: 10000 })

  const phoneInput = page.locator('div[data-field-key="phone"] input')
  await phoneInput.fill('999888777')
  await page.locator('button[type="submit"]').click()

  // success message should appear (before the ~1200ms redirect)
  await page.waitForTimeout(600)
  const midBody = (await page.locator('body').innerText()).replace(/\s+/g, '')
  check('edit: shows 更改成功', midBody.includes('更改成功'), midBody.slice(0, 80))

  // then it should auto-redirect to the warranty center home
  await page.waitForURL(/\/user\/dashboard$/, { timeout: 4000 })
  check('edit: redirected to /user/dashboard', page.url().endsWith('/user/dashboard'), page.url())

  // after return, nav still must not contain the two entries
  const headerAfter = (await page.locator('header').innerText()).replace(/\s+/g, '')
  check('after return: no 仪表盘', !headerAfter.includes('仪表盘'))
  check('after return: no 我的保修', !headerAfter.includes('我的保修'))

  // 3) Unauthenticated user cannot reach the edit page (route guard).
  await page.evaluate(() => localStorage.removeItem('warranty_user_token'))
  await page.goto(BASE + '/user/my-warranties/' + wid, { waitUntil: 'networkidle' })
  await page.waitForURL(/\/user\/login/, { timeout: 5000 })
  check('unauth: redirected to login', page.url().includes('/user/login'), page.url())

  check('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '))

  await browser.close()

  const passed = results.filter((x) => x.cond).length
  console.log(`\n=== ${passed}/${results.length} passed ===`)
  if (passed !== results.length) { console.log('SOME FAILED'); process.exit(1) }
  else console.log('ALL PASS')
})().catch((e) => { console.error('SCRIPT ERROR', e); process.exit(2) })
