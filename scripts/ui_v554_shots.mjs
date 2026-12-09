// ════════════════════════════════════════════════════════════════════
// ui_v554_shots.mjs — v5.54.0 live verification: conversation-history
// pin/star indicators at 14px, aligned. Pins + stars a session via the
// v5.44 action menu, audits the svg geometry vs the row's text axis.
// Output: download/ui-v554-shots/
// ════════════════════════════════════════════════════════════════════
import { createRequire } from 'node:module'
const { chromium } = createRequire('/home/z/.npm-global/lib/node_modules/')('playwright')
const reqRepo = createRequire('/home/z/my-project/kivora/package.json')
const { createClient } = reqRepo('@supabase/supabase-js')
import { readFileSync, mkdirSync } from 'node:fs'

const ORIGIN = 'https://kivora.pages.dev'
const OUT = '/home/z/my-project/download/ui-v554-shots'
mkdirSync(OUT, { recursive: true })
const src = readFileSync('/home/z/my-project/kivora/scripts/test_vfs_integration.mjs', 'utf8')
const key = /createClient\('([^']+)',\s*'([^']+)'\)/.exec(src)
const admin = createClient(key[1], key[2])
const EMAIL = `ui-v554-${Date.now()}@kivora-local.test`
const PASSWORD = 'Ui-v554-' + Math.random().toString(36).slice(2, 12) + '9!'
try {
  const cu = await admin.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true })
  await admin.from('profiles').upsert({ id: cu.data.user.id, onboarding_done: true })
  console.log('[v554] account ready')
} catch (e) { console.log('[v554] seed:', String(e?.message || e).slice(0, 80)) }

const browser = await chromium.launch({ channel: 'chromium', headless: true })
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
await page.goto(ORIGIN + '/auth', { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.fill('input[type="email"]', EMAIL)
await page.fill('input[type="password"]', PASSWORD)
await page.keyboard.press('Enter')
await page.waitForTimeout(3000)
await page.goto(ORIGIN + '/chat', { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.waitForTimeout(4000)

// create a session so history has a row: send one message
const composer = page.locator('textarea, input[type="text"]').last()
await composer.fill('history row seed')
await page.keyboard.press('Enter')
await page.waitForTimeout(2500)
const row = page.locator('aside button', { hasText: 'history row seed' }).first()
try { await row.waitFor({ state: 'visible', timeout: 8000 }); console.log('[v554] row visible') } catch { console.log('[v554] NO ROW — aborting'); await browser.close(); process.exit(1) }

// open the session action menu (right-click, fallback long-press) → Pin, then Star
const menuRow = async (label) => {
  const btn = page.locator('button, [role="menuitem"]', { hasText: label }).last()
  await btn.click()
  await page.waitForTimeout(500)
}
try { await row.click({ button: 'right' }); await page.waitForTimeout(500) } catch { console.log('[v554] right-click fail') }
let menuOpen = await page.evaluate(() => !!document.querySelector('[class*="session-menu"], [class*="hush-pop"], [class*="action-card"]'))
if (!menuOpen) { // long-press fallback
  const bb = await row.boundingBox()
  await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2)
  await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up()
  await page.waitForTimeout(500)
}
await page.screenshot({ path: `${OUT}/session-menu.png` })
await menuRow('Pin')
await row.click({ button: 'right' }).catch(async () => {
  const bb = await row.boundingBox()
  await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2)
  await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up()
})
await page.waitForTimeout(500)
await menuRow('Star')
await page.waitForTimeout(400)

// audit: both svgs 14×14, centered on the text axis, gray-500
const audit = await page.evaluate(() => {
  const rowBtn = [...document.querySelectorAll('aside button')].find(b => /history row seed/.test(b.textContent))
  if (!rowBtn) return null
  const svgs = [...rowBtn.querySelectorAll('svg')]
  const title = [...rowBtn.childNodes].find(n => n.nodeType === 3 && n.textContent.trim())
  const r = rowBtn.getBoundingClientRect()
  return svgs.map(s => {
    const b = s.getBoundingClientRect()
    return { w: Math.round(b.width), h: Math.round(b.height), offFromRowCenter: Math.round((b.top + b.height / 2) - (r.top + r.height / 2)), color: getComputedStyle(s).color, isPin: s.getAttribute('stroke-width') === '2.5' }
  })
})
console.log('[v554] markers:', JSON.stringify(audit))
await page.screenshot({ path: `${OUT}/history-pinned-starred.png` })
await browser.close()
console.log('[v554] done →', OUT)
