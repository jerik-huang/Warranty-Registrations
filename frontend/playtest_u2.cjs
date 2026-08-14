const { chromium } = require('playwright-core')

const BASE = 'http://localhost:8000'
const results = []
function log(name, ok, detail) {
  results.push(ok)
  console.log(`[${ok ? 'PASS' : 'FAIL'}] ${name}${detail ? ' -- ' + detail : ''}`)
}

async function switchLang(page, label) {
  await page.locator('.ant-select').first().click()
  await page.getByText(label, { exact: true }).first().click()
  await page.waitForTimeout(400)
}
async function h1(page) {
  return (await page.locator('h1').first().innerText()).trim()
}
// antd Select: the inner input carries the Form.Item id; options render in a
// portal, so scope the lookup to the currently open dropdown.
async function pickSelect(page, id, optionText) {
  await page.locator(`#${id}`).click()
  const opt = page
    .locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)')
    .locator('.ant-select-item-option', { hasText: optionText })
    .first()
  await opt.waitFor({ timeout: 10000 })
  await opt.click()
  await page.waitForTimeout(300)
}

;(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true })
  const page = await browser.newPage()
  page.setDefaultTimeout(15000)
  // Suppress the one-time first-visit tour so it doesn't intercept clicks.
  await page.addInitScript(() => {
    try { localStorage.setItem('warranty_guide_v1', '1') } catch (e) {}
  })

  try {
    // ---------- 1. Default language = English ----------
    await page.goto(`${BASE}/warranty`, { waitUntil: 'load' })
    let title = await h1(page)
    log('default language is English', title.includes('Warranty Registration'), title)

    // ---------- 2. Language switching ----------
    await switchLang(page, '简体中文')
    title = await h1(page)
    log('switch -> Chinese', title.includes('保修登记'), title)

    await switchLang(page, 'Français')
    title = await h1(page)
    log('switch -> French', title.includes('Enregistrement de garantie'), title)

    await switchLang(page, 'Русский')
    title = await h1(page)
    log('switch -> Russian', title.includes('Регистрация гарантии'), title)

    // ---------- 3. Persistence on reload ----------
    await page.reload({ waitUntil: 'load' })
    title = await h1(page)
    const storedAfter = await page.evaluate(() => localStorage.getItem('wr_lang'))
    let persistedLang = null
    try { persistedLang = JSON.parse(storedAfter).state.lang } catch (e) {}
    log('language persists after reload', title.includes('Регистрация гарантии') && persistedLang === 'ru',
        `title=${title} wr_lang=${storedAfter}`)

    // back to English for the admin flow
    await switchLang(page, 'English')
    title = await h1(page)
    log('switch back -> English', title.includes('Warranty Registration'), title)

    // ---------- 4. Admin login ----------
    await page.goto(`${BASE}/admin/login`, { waitUntil: 'load' })
    await page.fill('#admin_login_username', 'admin')
    await page.fill('#admin_login_password', 'admin123')
    await page.getByRole('button', { name: /Sign In|登录|Se connecter/i }).click()
    await page.waitForURL('**/admin/warranties', { timeout: 10000 })
    log('admin login -> warranties list', true, page.url())

    // ---------- 5. List page has New Registration + edit/delete ----------
    const newBtn = page.getByRole('button', { name: 'New Registration' })
    log('list shows New Registration button', (await newBtn.count()) > 0)
    await page.locator('tbody tr.ant-table-row').first().waitFor({ timeout: 10000 })
    const editBtns = await page.getByRole('button', { name: 'Edit' }).count()
    const delBtns = await page.getByRole('button', { name: 'Delete' }).count()
    log('list shows Edit/Delete actions', editBtns > 0 && delBtns > 0,
        `edit=${editBtns} delete=${delBtns}`)

    // ---------- 6. Detail page edit/delete ----------
    await page.locator('tbody tr.ant-table-row').first().click()
    await page.waitForURL('**/admin/warranties/**', { timeout: 10000 })
    await page.getByRole('button', { name: 'Edit' }).first().waitFor({ timeout: 10000 })
    const detailEdit = await page.getByRole('button', { name: 'Edit' }).count()
    const detailDel = await page.getByRole('button', { name: 'Delete' }).count()
    log('detail shows Edit/Delete buttons', detailEdit > 0 && detailDel > 0,
        `edit=${detailEdit} delete=${detailDel}`)

    // open edit modal
    await page.getByRole('button', { name: 'Edit' }).click()
    await page.waitForTimeout(600)
    const modal = await page.locator('.ant-modal').count()
    log('edit modal opens', modal > 0)
    const cancelBtn = page.getByRole('button', { name: /Cancel|取消|Annuler/i })
    if ((await cancelBtn.count()) > 0) await cancelBtn.first().click()
    await page.waitForTimeout(400)

    // ---------- 7. Create new registration (end-to-end) ----------
    await page.goto(`${BASE}/admin/warranties/new`, { waitUntil: 'load' })
    // The create page uses antd <Title level={4}> -> renders <h4>, not <h1>.
    const createHeading = page.getByRole('heading', { name: 'New Warranty Registration' })
    await createHeading.waitFor({ timeout: 10000 })
    const createTitle = (await createHeading.innerText()).trim()
    await page.locator('#sn_code').waitFor({ timeout: 10000 })
    log('create page renders', createTitle.includes('New Warranty Registration'), createTitle)
    const sn = 'SN-UI-VERIFY-' + Date.now()
    await page.fill('#name', 'UI Verify User')
    await page.fill('#email', 'uiverify@example.com')
    await page.fill('#phone', '0987654321')
    await page.fill('#sn_code', sn)
    await pickSelect(page, 'platform', 'Amazon')
    await pickSelect(page, 'product', '12V 8Ah')
    await page.getByRole('button', { name: 'Create Registration' }).click()
    // '**/admin/warranties/**' would match '/new' itself, so match the numeric id.
    await page.waitForURL(/\/admin\/warranties\/\d+$/, { timeout: 10000 })
    const createdDetail = page.url()
    log('create -> navigates to detail', /\/admin\/warranties\/\d+$/.test(createdDetail), createdDetail)

    // ---------- 8. Delete the created record (cleanup) ----------
    const createdId = createdDetail.split('/').pop()
    await page.getByRole('button', { name: 'Delete' }).first().click()
    await page.waitForSelector('.ant-popconfirm', { timeout: 5000 })
    await page.locator('.ant-popconfirm').getByRole('button', { name: 'Delete' }).click()
    await page.waitForURL(/\/admin\/warranties$/, { timeout: 10000 })
    log('delete -> back to list', true, page.url())

    // Confirm the record is really gone (API should now 404).
    const afterDelete = await page.evaluate(async (id) => {
      const token = localStorage.getItem('warranty_admin_token')
      const r = await fetch(`/api/admin/warranties/${id}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      })
      return r.status
    }, createdId)
    log('deleted record returns 404', afterDelete === 404, `id=${createdId} status=${afterDelete}`)
  } catch (err) {
    log('script error', false, err.message)
  } finally {
    const passed = results.filter(Boolean).length
    console.log(`\n=== ${passed}/${results.length} checks passed ===`)
    await Promise.race([
      browser.close(),
      new Promise((r) => setTimeout(r, 5000)),
    ])
    process.exit(passed === results.length ? 0 : 1)
  }
})()
