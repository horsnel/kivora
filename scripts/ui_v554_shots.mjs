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
let UID = null
try {
  const cu = await admin.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true })
  UID = cu.data.user.id
  await admin.from('profiles').upsert({ id: UID, onboarding_done: true })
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

// seed sessions directly in chat_sessions (composer path is flaky on
// fresh signups): one DB-pinned row, one unpinned row to star via menu
const mkMsg = () => [{ role: 'user', content: 'seed' }, { role: 'assistant', content: 'seed reply' }]
await admin.from('chat_sessions').insert([
  { user_id: UID, title: 'history row seed — pinned', messages: mkMsg(), pinned: true },
  { user_id: UID, title: 'star seed row', messages: mkMsg(), pinned: false },
])
console.log('[v554] sessions seeded')
await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 })
await page.waitForTimeout(4500)
const row = page.locator('aside button', { hasText: 'star seed row' }).first()
try { await row.waitFor({ state: 'visible', timeout: 8000 }); console.log('[v554] row visible') } catch { console.log('[v554] NO ROW — aborting'); await browser.close(); process.exit(1) }

// open the session action menu (right-click, fallback long-press) → Star
const openMenu = async () => {
  try { await row.click({ button: 'right' }) } catch {}
  await page.waitForTimeout(500)
  const open = await page.evaluate(() => !!document.querySelector('[class*="session-menu"], [class*="hush-pop"], [class*="action-card"]'))
  if (!open) {
    const bb = await row.boundingBox()
    await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2)
    await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up()
    await page.waitForTimeout(500)
  }
}
await openMenu()
await page.screenshot({ path: `${OUT}/session-menu.png` })
const menuBtn = page.locator('button, [role="menuitem"]', { hasText: 'Star' }).last()
await menuBtn.click()
await page.waitForTimeout(500)

// audit: both svgs 14×14, centered on the text axis, gray-500
const audit = await page.evaluate(() => {
  const scan = (needle) => {
    const rowBtn = [...document.querySelectorAll('aside button')].find(b => b.textContent.includes(needle))
    if (!rowBtn) return null
    const r = rowBtn.getBoundingClientRect()
    return [...rowBtn.querySelectorAll('svg')].map(s => {
      const b = s.getBoundingClientRect()
      return { w: Math.round(b.width), h: Math.round(b.height), offRowCenter: Math.round((b.top + b.height / 2) - (r.top + r.height / 2)), color: getComputedStyle(s).color, isPin: s.getAttribute('stroke-width') === '2.5' }
    })
  }
  return { pinnedRow: scan('pinned'), starredRow: scan('star seed') }
})
console.log('[v554] markers:', JSON.stringify(audit))
await page.screenshot({ path: `${OUT}/history-pinned-starred.png` })
await browser.close()
console.log('[v554] done →', OUT)
