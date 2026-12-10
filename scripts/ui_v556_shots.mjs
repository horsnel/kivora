// ════════════════════════════════════════════════════════════════════
// ui_v556_shots.mjs — v5.56.0 verification.
//   1. Chat header geometry: sidebar header 56px, K-mark 24px, wordmark
//      present, compass gray-400 (and white on hover).
//   2. Workspace loop test: open the panel, count /api/vfs requests
//      over 12s of idle (must stay ~1; the old code refetched forever).
//   3. /explore: drawer's Explore link red-active state.
// Output: download/ui-v556-shots/
// ════════════════════════════════════════════════════════════════════
import { createRequire } from 'node:module'
const { chromium } = createRequire('/home/z/.npm-global/lib/node_modules/')('playwright')
const reqRepo = createRequire('/home/z/my-project/kivora/package.json')
const { createClient } = reqRepo('@supabase/supabase-js')
import { readFileSync, mkdirSync } from 'node:fs'

const OUT = '/home/z/my-project/download/ui-v556-shots'
mkdirSync(OUT, { recursive: true })
const src = readFileSync('/home/z/my-project/kivora/scripts/test_vfs_integration.mjs', 'utf8')
const key = /createClient\('([^']+)',\s*'([^']+)'\)/.exec(src)
const admin = createClient(key[1], key[2])
const EMAIL = `ui-v556-${Date.now()}@kivora-local.test`
const PASSWORD = 'Ui-v556-' + Math.random().toString(36).slice(2, 12) + '9!'
try {
  const cu = await admin.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true })
  await admin.from('profiles').upsert({ id: cu.data.user.id, onboarding_done: true })
  console.log('[v556] account ready')
} catch (e) { console.log('[v556] seed:', String(e?.message || e).slice(0, 80)) }

const browser = await chromium.launch({ channel: 'chromium', headless: true })
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
await page.goto('https://kivora.pages.dev/auth', { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.fill('input[type="email"]', EMAIL)
await page.fill('input[type="password"]', PASSWORD)
await page.keyboard.press('Enter')
await page.waitForTimeout(3000)
await page.goto('https://kivora.pages.dev/chat', { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.waitForTimeout(4500)

// ── 1. header geometry audit ──
const geo = await page.evaluate(() => {
  const q = (s) => document.querySelector(s)
  const mark = q('.h-14.px-4 span.w-6')
  const wordmark = [...document.querySelectorAll('.h-14.px-4 span')].find(x => x.textContent.includes('vora'))
  const compass = q('[href="/explore"] svg')
  const link = q('[href="/explore"]')
  const cs = (el) => el ? getComputedStyle(el) : null
  const markBox = mark?.getBoundingClientRect()
  const linkBox = link?.getBoundingClientRect()
  return {
    headerHeight: mark?.parentElement?.getBoundingClientRect().height,
    markSize: markBox ? `${Math.round(markBox.width)}x${Math.round(markBox.height)}` : null,
    wordmark: wordmark?.textContent || null,
    compassColor: cs(compass)?.color,
    compassSize: compass ? `${compass.getAttribute('width')}x${compass.getAttribute('height')}` : null,
    linkHeight: linkBox ? Math.round(linkBox.height) : null,
  }
})
console.log('[v556] header:', JSON.stringify(geo))
await page.screenshot({ path: `${OUT}/chat-header.png`, clip: { x: 0, y: 0, width: 480, height: 260 } })

// hover the Explore link → compass goes white
await page.hover('[href="/explore"]')
await page.waitForTimeout(400)
const hoverColor = await page.evaluate(() => getComputedStyle(document.querySelector('[href="/explore"] svg')).color)
console.log('[v556] compass on hover:', hoverColor)

// ── 2. Workspace loop test ──
let vfsCount = 0
page.on('request', (r) => { if (r.url().includes('/api/vfs')) vfsCount++ })
await page.click('button[data-workspace-pill="true"]')
await page.waitForTimeout(1500)
const panelOpen = await page.evaluate(() => !!document.querySelector('[role="dialog"], .workspace-shell, [data-workspace-shell]'))
const panelProbe = await page.evaluate(() => document.body.innerText.slice(0, 0) || 'probe-ok')
console.log('[v556] workspace panel open probe:', panelOpen, panelProbe)
const afterOpen = vfsCount
await page.waitForTimeout(12000)
console.log(`[v556] /api/vfs requests: ${afterOpen} on open → ${vfsCount} after 12s idle (loop = continuously climbing)`)
await page.screenshot({ path: `${OUT}/workspace-panel.png` })
await page.keyboard.press('Escape')
await page.waitForTimeout(600)

// ── 3. /explore active state ──
await page.goto('https://kivora.pages.dev/explore', { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.waitForTimeout(4000)
const exp = await page.evaluate(() => {
  const drawerLink = [...document.querySelectorAll('a[href="/explore"]')].find(a => a.className.includes('rounded-none'))
  return drawerLink ? { cls: drawerLink.className.includes('bg-red-400/10') ? 'ACTIVE (red bg + red text)' : drawerLink.className, color: getComputedStyle(drawerLink).color } : null
})
console.log('[v556] /explore drawer link:', JSON.stringify(exp))
await page.screenshot({ path: `${OUT}/explore-active.png`, clip: { x: 0, y: 0, width: 320, height: 420 } })

await browser.close()
console.log('[v556] done →', OUT)
