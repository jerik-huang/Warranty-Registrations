/* Playwright + Edge smoke test for user self-service edit/delete UI. */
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
  const email = `e2e_${ts}@example.com`
  const pw = 'Test1234'
  const orig = {
    name: 'E2E Name ' + ts,
    email: email,
    phone: '100200300',
    platform: 'Amazon',
    product: '12V 8Ah',
    sn_code: 'E2ESN' + ts,
  }

  let r = await api('POST', '/api/auth/register', { email, password: pw, display_name: 'e2e' })
  check('register 201', r.status === 201, 'status=' + r.status)
  r = await api('POST', '/api/auth/login', { username: email, password: pw }, null, true)
  check('login 200', r.status === 200, 'status=' + r.status)
  const token = r.data.access_token
  check('token present', !!token)
  r = await api('POST', '/api/warranty-registrations', { answers: orig }, token)
  check('submit 201', r.status === 201, 'status=' + r.status)
  const wid = r.data.id
  r = await api('GET', `/api/auth/my-warranties/${wid}`, null, token)
  check('detail 200', r.status === 200, 'status=' + r.status)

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
  }, token)
  await page.reload({ waitUntil: 'networkidle' })

  await page.goto(BASE + '/user/my-warranties', { waitUntil: 'networkidle' })
  await page.waitForSelector('table tbody tr', { timeout: 10000 })

  // Enter edit page
  await page.locator('table a', { hasText: /Edit|编辑/ }).first().click()
  await page.waitForURL(/\/user\/my-warranties\/\d+/, { timeout: 10000 })
  await page.waitForSelector('form', { timeout: 10000 })

  // name input placeholder shows the ORIGINAL value
  const namePh = await page.locator('div[data-field-key="name"] input').getAttribute('placeholder')
  check('name placeholder = original', namePh && namePh.includes(orig.name), 'placeholder=' + namePh)
  // original-value hint visible
  const bodyText = await page.locator('body').innerText()
  check('original-value hint shows original', bodyText.includes(orig.name))

  // Change ONLY the phone field
  const phoneInput = page.locator('div[data-field-key="phone"] input')
  check('phone input present', (await phoneInput.count()) > 0)
  await phoneInput.fill('999888777')
  // Save
  await page.locator('button[type="submit"]').click()
  await page.waitForTimeout(1500)

  r = await api('GET', `/api/auth/my-warranties/${wid}`, null, token)
  check('after save: phone updated', r.data.phone === '999888777', 'phone=' + r.data.phone)
  check('after save: name preserved', r.data.name === orig.name, 'name=' + r.data.name)
  check('after save: platform preserved', r.data.platform === orig.platform, 'platform=' + r.data.platform)
  check('after save: sn preserved', r.data.sn_code === orig.sn_code, 'sn=' + r.data.sn_code)

  // Delete flow
  await page.goto(BASE + '/user/my-warranties', { waitUntil: 'networkidle' })
  await page.waitForSelector('table tbody tr', { timeout: 10000 })
  // click the row's Delete button
  await page.locator('table button', { hasText: /Delete|删除/ }).first().click()
  await page.waitForTimeout(400)
  // confirm: click the confirm Delete button inside the table
  await page.locator('table button', { hasText: /Delete|删除/ }).first().click()
  await page.waitForTimeout(1500)

  r = await api('GET', `/api/auth/my-warranties/${wid}`, null, token)
  check('after delete: GET 404', r.status === 404, 'status=' + r.status)

  check('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '))

  await browser.close()

  const passed = results.filter((x) => x.cond).length
  console.log(`\n=== ${passed}/${results.length} passed ===`)
  if (passed !== results.length) { console.log('SOME FAILED'); process.exit(1) }
  else console.log('ALL PASS')
})().catch((e) => { console.error('SCRIPT ERROR', e); process.exit(2) })
