// ════════════════════════════════════════════════════════════════════
// ui_v548_shots.mjs — v5.48.0 live verification: composer swap,
// Add-Context ghost sheet, full-screen Workspace overlay (Platform Red).
// Output: /home/z/my-project/download/ui-v548-shots/
// ════════════════════════════════════════════════════════════════════
import { createRequire } from 'node:module'
const { chromium } = createRequire('/home/z/.npm-global/lib/node_modules/')('playwright')
const reqRepo = createRequire('/home/z/my-project/kivora/package.json')
const { createClient } = reqRepo('@supabase/supabase-js')
import { readFileSync, mkdirSync } from 'node:fs'

const ORIGIN = 'https://kivora.pages.dev'
const OUT = '/home/z/my-project/download/ui-v548-shots'
mkdirSync(OUT, { recursive: true })
const src = readFileSync('/home/z/my-project/kivora/scripts/test_vfs_integration.mjs', 'utf8')
const key = /createClient\('([^']+)',\s*'([^']+)'\)/.exec(src)
const admin = createClient(key[1], key[2])
const EMAIL = `ui-v548-${Date.now()}@kivora-local.test`
const PASSWORD = 'Ui-v548-' + Math.random().toString(36).slice(2, 12) + '9!'

try {
  const cu = await admin.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true })
  await admin.from('profiles').upsert({ id: cu.data.user.id, onboarding_done: true })
  console.log('[v548] account ready')
} catch (e) { console.log('[v548] seed:', String(e?.message || e).slice(0, 100)) }

const browser = await chromium.launch({ channel: 'chromium', headless: true })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const page = await ctx.newPage()
await page.goto(ORIGIN + '/auth', { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.fill('input[type="email"]', EMAIL)
await page.fill('input[type="password"]', PASSWORD)
await page.keyboard.press('Enter')
await page.waitForTimeout(3500)
await page.goto(ORIGIN + '/chat', { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.waitForTimeout(4000)

// expand the composer
const input = page.locator('textarea.chat-collapsed-input').first()
if (await input.count()) { await input.click(); await page.waitForTimeout(800) }
const swap = await page.evaluate(() => ({
  workspacePill: !!document.querySelector('[data-workspace-pill="true"]'),
  pillLabel: document.querySelector('[data-workspace-pill="true"] span')?.textContent,
  addCtxToolbar: !!document.querySelector('[data-context-add="true"].chat-toolbar-btn, button[data-context-add="true"]'),
  inlineDropdownGone: !document.querySelector('[data-context-menu="true"]'),
}))
console.log('[v548] swap audit:', JSON.stringify(swap))
await page.screenshot({ path: `${OUT}/composer-swapped.png`, clip: { x: 0, y: 560, width: 1440, height: 440 } })

// open the Add-Context ghost sheet
await page.locator('button[data-context-add="true"]').first().click()
await page.waitForTimeout(700)
const sheet = await page.evaluate(() => {
  const wrap = document.querySelector('.chat-sheet-wrap')
  return { mounted: !!wrap, transform: wrap ? getComputedStyle(wrap).transform : null, title: wrap?.querySelector('.chat-dd-title')?.textContent }
})
console.log('[v548] ctx sheet:', JSON.stringify(sheet))
await page.screenshot({ path: `${OUT}/ctx-ghost-sheet.png`, clip: { x: 0, y: 380, width: 1440, height: 620 } })
await page.keyboard.press('Escape')
await page.locator('.chat-sheet-backdrop').first().click({ force: true }).catch(() => {})
await page.waitForTimeout(500)

// open the full-screen Workspace overlay
await page.locator('[data-workspace-pill="true"]').first().click()
await page.waitForTimeout(1800)
const ws = await page.evaluate(() => {
  const dlg = document.querySelector('[role="dialog"][aria-label*="Workspace"], [aria-label*="Workspace"]')
  if (!dlg) return { found: false }
  const r = dlg.getBoundingClientRect()
  const back = [...dlg.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === 'Back' || b.getAttribute('title') === 'Back')
  const create = [...dlg.querySelectorAll('button, a')].find(el => /create new/i.test(el.textContent || ''))
  const tabs = [...dlg.querySelectorAll('button')].filter(b => /overview|files|projects|tasks|documents|planner/i.test(b.textContent || ''))
  const ff3366 = [...dlg.querySelectorAll('*')].some(el => (el.getAttribute('class') || '').includes('FF3366'))
  return {
    found: true, coversViewport: r.width >= window.innerWidth - 2 && r.height >= window.innerHeight - 2,
    backArrow: !!back, createBg: create ? getComputedStyle(create).backgroundColor : null,
    tabCount: tabs.length, activeTab: tabs.find(t => (t.className || '').includes('bg-red-400/10'))?.textContent?.trim(),
    pinkRed: ff3366, cardBg: getComputedStyle(dlg.querySelector(':scope > div:last-child') || dlg).backgroundColor,
  }
})
console.log('[v548] workspace overlay:', JSON.stringify(ws))
await page.screenshot({ path: `${OUT}/workspace-overlay.png` })
await ctx.close(); await browser.close()
console.log('[v548] done →', OUT)
