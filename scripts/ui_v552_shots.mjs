// ════════════════════════════════════════════════════════════════════
// ui_v552_shots.mjs — v5.52.0 live verification: Memory Summary inside
// Settings (stack sub-page) + floating 3-dot popover + per-action ghost
// sheets + read-only (no input bar). Output: download/ui-v552-shots/
// ════════════════════════════════════════════════════════════════════
import { createRequire } from 'node:module'
const { chromium } = createRequire('/home/z/.npm-global/lib/node_modules/')('playwright')
const reqRepo = createRequire('/home/z/my-project/kivora/package.json')
const { createClient } = reqRepo('@supabase/supabase-js')
import { readFileSync, mkdirSync } from 'node:fs'

const ORIGIN = 'https://kivora.pages.dev'
const OUT = '/home/z/my-project/download/ui-v552-shots'
mkdirSync(OUT, { recursive: true })
const src = readFileSync('/home/z/my-project/kivora/scripts/test_vfs_integration.mjs', 'utf8')
const key = /createClient\('([^']+)',\s*'([^']+)'\)/.exec(src)
const admin = createClient(key[1], key[2])
const EMAIL = `ui-v552-${Date.now()}@kivora-local.test`
const PASSWORD = 'Ui-v552-' + Math.random().toString(36).slice(2, 12) + '9!'
try {
  const cu = await admin.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true })
  await admin.from('profiles').upsert({ id: cu.data.user.id, onboarding_done: true })
  console.log('[v552] account ready')
} catch (e) { console.log('[v552] seed:', String(e?.message || e).slice(0, 80)) }

const browser = await chromium.launch({ channel: 'chromium', headless: true })
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
await page.goto(ORIGIN + '/auth', { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.fill('input[type="email"]', EMAIL)
await page.fill('input[type="password"]', PASSWORD)
await page.keyboard.press('Enter')
await page.waitForTimeout(3000)
await page.goto(ORIGIN + '/chat', { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.waitForTimeout(4000)

// open Settings → Memory summary sub-page
const settingsBtn = page.locator('aside button', { hasText: 'Settings' }).first()
await settingsBtn.click()
await page.waitForTimeout(600)
const memRow = page.locator('button', { hasText: 'Memory summary' }).first()
try { await memRow.waitFor({ state: 'visible', timeout: 6000 }); await memRow.click(); console.log('[v552] memory row clicked') } catch (e) { console.log('[v552] row fail:', String(e).slice(0, 90)) }
await page.waitForTimeout(900)

// 1. memory sub-page audit (read-only: no input bar)
const pg = await page.evaluate(() => {
  const h1 = [...document.querySelectorAll('h1')].find(x => /What Kivora remembers/.test(x.textContent))
  if (!h1) return null
  const pageDiv = h1.closest('div.relative')
  const heads = [...pageDiv.querySelectorAll('h3')].map(h => h.textContent)
  const body = pageDiv.querySelector('p.text-\\[14px\\]')
  const bar = !!pageDiv.querySelector('input')
  const title = [...document.querySelectorAll('span')].some(s => s.textContent.trim() === 'Memory summary' && s.className.includes('font-semibold'))
  const back = !!document.querySelector('button[aria-label="Back"], button[class*="BackButton"]')
  return { heads, bodyColor: body ? getComputedStyle(body).color : null, inputOnPage: bar, titleBar: title, backBtn: back }
})
console.log('[v552] page:', JSON.stringify(pg))
await page.screenshot({ path: `${OUT}/memory-settings.png` })

// 2. 3-dot popover audit
await page.locator('button[aria-label="More options"]').click()
await page.waitForTimeout(400)
const pop = await page.evaluate(() => {
  const card = document.querySelector('.w-56.bg-\\[\\#141414\\]')
  if (!card) return null
  const cs = getComputedStyle(card)
  const rows = [...card.querySelectorAll('button')].map(b => ({ label: b.textContent.trim(), color: getComputedStyle(b).color }))
  const catcher = card.parentElement.querySelector('.fixed.inset-0')
  return { bg: cs.backgroundColor, border: cs.borderColor, radius: cs.borderRadius, width: cs.width, shadow: cs.boxShadow !== 'none', rows, catcherTransparent: catcher ? getComputedStyle(catcher).backgroundColor === 'rgba(0, 0, 0, 0)' : false }
})
console.log('[v552] popover:', JSON.stringify(pop))
await page.screenshot({ path: `${OUT}/memory-popover.png` })

// 3. rows → per-action ghost sheets
const runSheet = async (label, name) => {
  await page.locator('button', { hasText: label }).first().click()
  await page.waitForTimeout(700)
  const st = await page.evaluate(() => {
    const wrap = document.querySelector('.chat-sheet-wrap')
    if (!wrap) return null
    const card = wrap.querySelector('.chat-dd-card')
    const bd = document.querySelector('.chat-sheet-backdrop')
    return { title: card?.querySelector('.chat-dd-title')?.textContent, transform: getComputedStyle(wrap).transform, backdropOpacity: bd ? getComputedStyle(bd).opacity : null, backdropBlur: bd ? getComputedStyle(bd).backdropFilter : null, text: card?.textContent.slice(0, 60) }
  })
  console.log(`[v552] sheet:${name}`, JSON.stringify(st))
  await page.screenshot({ path: `${OUT}/sheet-${name}.png` })
  await page.locator('.chat-sheet-wrap button').first().click() // dismiss via first action
  await page.waitForTimeout(500)
}
await runSheet('How memory works', 'how')
// reopen popover for the next action
await page.locator('button[aria-label="More options"]').click()
await page.waitForTimeout(300)
await runSheet('Regenerate summary', 'regen')
await page.locator('button[aria-label="More options"]').click()
await page.waitForTimeout(300)
await runSheet('Disable memory', 'disable')

// 4. back arrow returns to settings root
await page.locator('aside button', { hasText: 'Settings' }).first().click()
await page.waitForTimeout(400)
await page.locator('button', { hasText: 'Memory summary' }).first().click()
await page.waitForTimeout(700)
const back = await page.evaluate(() => {
  const bb = document.querySelector('button[aria-label="Back"]')
  if (bb) bb.click()
  return !!bb
})
await page.waitForTimeout(700)
const rootBack = await page.evaluate(() => {
  const hero = [...document.querySelectorAll('h1')].find(x => /Settings/.test(x.textContent || ''))
  const memTitle = [...document.querySelectorAll('span')].some(s => s.textContent.trim() === 'Memory summary')
  return { backBtnPresent: back, backAtRoot: !!hero, memTitleGone: !memTitle }
})
console.log('[v552] back:', JSON.stringify(rootBack))
await browser.close()
console.log('[v552] done →', OUT)
