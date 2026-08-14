const { chromium } = require('playwright-core')
;(async () => {
  const b = await chromium.launch({ channel: 'msedge', headless: true })
  const p = await b.newPage()
  await p.goto('http://localhost:8000/admin/login', { waitUntil: 'networkidle' })
  await p.waitForTimeout(800)
  const info = await p.evaluate(() => {
    return Array.from(document.querySelectorAll('input')).map(i => ({
      id: i.id, name: i.name, type: i.type,
      placeholder: i.placeholder, autocomplete: i.getAttribute('autocomplete')
    }))
  })
  console.log(JSON.stringify(info, null, 2))
  await Promise.race([b.close(), new Promise(r=>setTimeout(r,5000))])
  process.exit(0)
})()
