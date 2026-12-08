// ════════════════════════════════════════════════════════════════════
// ui_v551_shots.mjs — v5.51.0 live verification: Memory Summary overlay
// (view mode / edit-mode bar) + the 3-dot Ghost Bottom Sheet.
// Output: download/ui-v551-shots/
// ════════════════════════════════════════════════════════════════════
import { createRequire } from 'node:module'
const { chromium } = createRequire('/home/z/.npm-global/lib/node_modules/')('playwright')
const reqRepo = createRequire('/home/z/my-project/kivora/package.json')
const { createClient } = reqRepo('@supabase/supabase-js')
import { readFileSync, mkdirSync } from 'node:fs'

const ORIGIN = 'https://kivora.pages.dev'
const OUT = '/home/z/my-project/download/ui-v551-shots'
mkdirSync(OUT, { recursive: true })
const src = readFileSync('/home/z/my-project/kivora/scripts/test_vfs_integration.mjs', 'utf8')
const key = /createClient\('([^']+)',\s*'([^']+)'\)/.exec(src)
const admin = createClient(key[1], key[2])
const EMAIL = `ui-v551-${Date.now()}@kivora-local.test`
const PASSWORD = 'Ui-v551-' + Math.random().toString(36).slice(2, 12) + '9!'
try {
  const cu = await admin.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true })
  await admin.from('profiles').upsert({ id: cu.data.user.id, onboarding_done: true })
  console.log('[v551] account ready')
} catch (e) { console.log('[v551] seed:', String(e?.message || e).slice(0, 80)) }

const browser = await chromium.launch({ channel: 'chromium', headless: true })
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
await page.goto(ORIGIN + '/auth', { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.fill('input[type="email"]', EMAIL)
await page.fill('input[type="password"]', PASSWORD)
await page.keyboard.press('Enter')
await page.waitForTimeout(3000)
await page.goto(ORIGIN + '/chat', { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.waitForTimeout(4000)

// open the overlay via the sidebar trigger row
const trig = page.locator('aside button', { hasText: 'Memory summary' }).first()
try { await trig.waitFor({ state: 'visible', timeout: 8000 }); await trig.click(); console.log('[v551] trigger clicked') } catch (e) { console.log('[v551] trigger fail:', String(e).slice(0, 90)) }
await page.waitForTimeout(700)

// 1. view-mode audit
const view = await page.evaluate(() => {
  const dlg = document.querySelector('[role="dialog"][aria-label="Memory summary"]')
  if (!dlg) return null
  const h1 = dlg.querySelector('h1')?.textContent
  const sub = [...dlg.querySelectorAll('p')].map(p => p.textContent).find(x => /Updated/.test(x))
  const heads = [...dlg.querySelectorAll('h3')].map(h => h.textContent)
  const body = dlg.querySelector('h3')?.parentElement?.parentElement?.querySelector('p.text-\\[14px\\]')
  const bar = !!dlg.querySelector('input[type="text"]')
  const info = /How memory works/i.test(dlg.textContent)
  const back = !!dlg.querySelector('button[aria-label="Back"]')
  const dots = !!dlg.querySelector('button[aria-label="More options"]')
  return { h1, sub, heads, bodyColor: body ? getComputedStyle(body).color : null, barInDefault: bar, infoCallout: info, back, dots }
})
console.log('[v551] view:', JSON.stringify(view))
await page.screenshot({ path: `${OUT}/memory-view.png` })

// 2. edit mode → bar appears
const sec = page.locator('[aria-label="Memory summary"] h3').first()
await sec.hover()
await page.waitForTimeout(300)
await page.locator('[aria-label="Memory summary"] button[aria-label^="Edit"]').first().click()
await page.waitForTimeout(400)
const edit = await page.evaluate(() => {
  const dlg = document.querySelector('[aria-label="Memory summary"]')
  const bar = dlg?.querySelector('input[type="text"]')
  const send = [...(dlg?.querySelectorAll('button') || [])].find(b => (b.getAttribute('aria-label') || '') === 'Send')
  return { barShown: !!bar, sendBg: send ? getComputedStyle(send).backgroundColor : null, sendRadius: send ? getComputedStyle(send).borderRadius : null }
})
console.log('[v551] edit:', JSON.stringify(edit))
await page.screenshot({ path: `${OUT}/memory-edit.png` })
// leave edit mode
await page.keyboard.press('Escape')
await page.waitForTimeout(300)

// 3. 3-dot ghost sheet
await page.locator('[aria-label="Memory summary"] button[aria-label="More options"]').click()
await page.waitForTimeout(700)
const sheet = await page.evaluate(() => {
  const wrap = document.querySelector('.chat-sheet-wrap')
  if (!wrap) return null
  const rows = [...wrap.querySelectorAll('button')].map(b => {
    const cs = getComputedStyle(b)
    return { label: b.textContent.trim(), color: cs.color }
  })
  const bd = document.querySelector('.chat-sheet-wrap') // card
  return { rows, wrapTransform: getComputedStyle(wrap).transform }
})
console.log('[v551] sheet:', JSON.stringify(sheet))
await page.screenshot({ path: `${OUT}/memory-sheet.png` })

// 4. Disable memory → overlay closes
await page.locator('.chat-sheet-wrap button', { hasText: 'Disable memory' }).click()
await page.waitForTimeout(500)
const closed = await page.evaluate(() => !document.querySelector('[aria-label="Memory summary"]'))
console.log('[v551] overlay closed by Disable:', closed)
await browser.close()
console.log('[v551] done →', OUT)
