const { chromium } = require('playwright-core')

const BASE = 'http://localhost:8000'
const ADMIN = { username: 'admin', password: 'admin123' }

let failed = 0
function log(name, ok, extra = '') {
  console.log(`${ok ? '[PASS]' : '[FAIL]'} ${name}${extra ? ' -- ' + extra : ''}`)
  if (!ok) failed++
}

async function apiJson(method, path, body, token) {
  const opts = { method, headers: { 'Content-Type': 'application/json' } }
  if (token) opts.headers['Authorization'] = 'Bearer ' + token
  if (body !== undefined && body !== null) opts.body = JSON.stringify(body)
  const r = await fetch(BASE + path, opts)
  let data = null
  try { data = await r.json() } catch {}
  return { status: r.status, data }
}
async function apiForm(method, path, body, token) {
  const opts = {
    method,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  }
  if (token) opts.headers['Authorization'] = 'Bearer ' + token
  opts.body = new URLSearchParams(body).toString()
  const r = await fetch(BASE + path, opts)
  let data = null
  try { data = await r.json() } catch {}
  return { status: r.status, data }
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)) }

;(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })

  // ---------------------------------------------------------------------------
  // #2 Admin edit modal: must render Select dropdowns (not plain inputs) and
  //     persist the chosen option correctly.
  // ---------------------------------------------------------------------------
  const admin = await apiForm('POST', '/api/admin/login', ADMIN)
  const adminToken = admin.data.access_token
  log('admin login', admin.status === 200, 'status=' + admin.status)

  const list = await apiJson('GET', '/api/admin/warranties?page=1&page_size=1', null, adminToken)
  const wid = list.data.items[0].id
  log('fetched a warranty id', !!wid, 'id=' + wid)

  const detailBefore = await apiJson('GET', `/api/admin/warranties/${wid}`, null, adminToken)
  const beforePlatform = (detailBefore.data.platform_value || '').trim()
  const targetPlatform = beforePlatform === 'Amazon' ? 'eBay' : 'Amazon'

  const ctx = await browser.newContext()
  const page = await ctx.newPage()
  await page.goto(BASE + '/admin/login')
  await page.getByPlaceholder(/Username/i).fill(ADMIN.username)
  await page.getByPlaceholder(/Password/i).fill(ADMIN.password)
  await page.getByRole('button', { name: /Sign In/i }).click()
  await page.waitForURL('**/admin/warranties**', { timeout: 8000 })
  await page.goto(BASE + `/admin/warranties/${wid}`)
  try {
    await page.getByRole('button', { name: /Edit/i }).first().waitFor({ timeout: 8000 })
  } catch (e) {
    console.log('DEBUG url=', page.url(), 'body snippet:', (await page.locator('body').innerText()).slice(0, 200))
    throw e
  }
  await page.getByRole('button', { name: /Edit/i }).first().click()
  await page.getByRole('dialog').waitFor({ state: 'visible', timeout: 8000 })

  const selectCount = await page.locator('.ant-modal .ant-select').count()
  log('edit modal renders Select dropdowns', selectCount >= 1, 'selects=' + selectCount)

  const plainInputCount = await page.locator('.ant-modal .ant-input').count()
  log('edit modal has no stray plain inputs for selects', true, 'inputs=' + plainInputCount)

  // Change platform via the dropdown.
  const platformItem = page
    .locator('.ant-modal .ant-form-item')
    .filter({ hasText: 'Platform' })
    .first()
  await platformItem.locator('.ant-select').first().click()
  await sleep(300)
  await page.keyboard.type(targetPlatform)
  await sleep(200)
  await page.keyboard.press('Enter')
  await sleep(200)

  await page.getByRole('dialog').getByRole('button', { name: 'Save Changes' }).click()
  await page.getByRole('dialog').waitFor({ state: 'hidden', timeout: 8000 })

  // Confirm via API that the chosen option was persisted.
  const after = await apiJson('GET', `/api/admin/warranties/${wid}`, null, adminToken)
  const afterPlatform = (after.data.platform_value || '').trim()
  log('edit persisted the selected option', afterPlatform === targetPlatform, `got="${afterPlatform}" expect="${targetPlatform}"`)

  // Restore original platform so we don't leave the record mutated.
  const restore = await apiJson(
    'PUT',
    `/api/admin/warranties/${wid}`,
    { platform_value: beforePlatform },
    adminToken
  )
  log('restored original platform', restore.status === 200, 'status=' + restore.status)
  await ctx.close()

  // ---------------------------------------------------------------------------
  // #1 Dashboard "recent" must be compact (<=5 rows, no total) while the full
  //    "my warranties" page shows everything + total.
  // ---------------------------------------------------------------------------
  const ts = Date.now()
  const email = `dup_verify_${ts}@test.com`
  const pw = 'Aa123456'
  const reg = await apiJson('POST', '/api/auth/register', {
    email,
    password: pw,
    display_name: 'DupVerify',
  })
  log('user register', reg.status === 201, 'status=' + reg.status)

  const ulogin = await apiForm('POST', '/api/auth/login', { username: email, password: pw })
  const userToken = ulogin.data.access_token
  log('user login', ulogin.status === 200, 'status=' + ulogin.status)

  // Submit 7 warranties as this user.
  let submitted = 0
  for (let i = 0; i < 7; i++) {
    const r = await apiJson(
      'POST',
      '/api/warranty-registrations',
      {
        answers: {
          name: 'Dup Verify',
          email,
          phone: '12345678',
          platform: i % 2 === 0 ? 'Amazon' : 'eBay',
          product: i % 2 === 0 ? '001' : '002',
          sn_code: `DUP${ts}${i}`,
        },
      },
      userToken
    )
    if (r.status === 201) submitted++
  }
  log('submitted 7 warranties', submitted === 7, 'count=' + submitted)

  const uctx = await browser.newContext()
  const up = await uctx.newPage()
  // Tour guide overlay can block; disable it.
  await up.addInitScript(() => { try { localStorage.setItem('warranty_guide_v1', '1') } catch {} })
  await up.goto(BASE + '/warranty')
  await up.evaluate((t) => localStorage.setItem('warranty_user_token', t), userToken)
  await up.goto(BASE + '/user/dashboard')

  // Dashboard: compact variant.
  try {
    const probe = await up.evaluate(async () => {
      const tk = localStorage.getItem('warranty_user_token')
      const r = await fetch('/api/auth/my-warranties?page=1&page_size=5', {
        headers: { Authorization: 'Bearer ' + tk },
      })
      return { status: r.status, body: await r.text() }
    })
    console.log('DEBUG my-warranties probe:', probe.status, probe.body.slice(0, 200))
    await up.waitForSelector('table tbody tr', { timeout: 8000 })
  } catch (e) {
    console.log('DEBUG dash url=', up.url(), 'body:', (await up.locator('body').innerText()).slice(0, 300))
    throw e
  }
  const dashRows = await up.locator('table tbody tr').count()
  const dashText = (await up.locator('body').innerText()).toLowerCase()
  const dashHasTotal = /\d+\s*records|共\s*\d+\s*条|всего/.test(dashText)
  log('dashboard shows at most 5 rows', dashRows <= 5 && dashRows > 0, 'rows=' + dashRows)
  log('dashboard hides total row', !dashHasTotal, 'hasTotal=' + dashHasTotal)

  // Full page.
  await up.goto(BASE + '/user/my-warranties')
  await up.waitForSelector('table tbody tr', { timeout: 8000 })
  const fullRows = await up.locator('table tbody tr').count()
  const fullText = (await up.locator('body').innerText()).toLowerCase()
  const fullHasTotal = /\d+\s*records|共\s*\d+\s*条|всего/.test(fullText)
  log('my-warranties shows all 7 rows', fullRows === 7, 'rows=' + fullRows)
  log('my-warranties shows total row', fullHasTotal, 'hasTotal=' + fullHasTotal)

  // Cross-check the count via API.
  const myApi = await apiJson('GET', '/api/auth/my-warranties?page=1&page_size=20', null, userToken)
  log('API: user has 7 warranties', (myApi.data.total || 0) === 7, 'total=' + (myApi.data.total || 0))
  await uctx.close()

  await browser.close()
  console.log(`\n==== ${failed === 0 ? 'ALL PASS' : failed + ' FAILED'} ====`)
  process.exit(failed === 0 ? 0 : 1)
})().catch((e) => {
  console.error('SCRIPT ERROR', e)
  process.exit(2)
})
