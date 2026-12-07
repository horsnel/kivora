// ════════════════════════════════════════════════════════════════════
// ui_v550_shots.mjs — v5.50.0 live verification: hamburger/Workspace/Chat
// icon swaps, rename card, delete card. Output: download/ui-v550-shots/
// ════════════════════════════════════════════════════════════════════
import { createRequire } from 'node:module'
const { chromium } = createRequire('/home/z/.npm-global/lib/node_modules/')('playwright')
const reqRepo = createRequire('/home/z/my-project/kivora/package.json')
const { createClient } = reqRepo('@supabase/supabase-js')
import { readFileSync, mkdirSync } from 'node:fs'

const ORIGIN = 'https://kivora.pages.dev'
const OUT = '/home/z/my-project/download/ui-v550-shots'
mkdirSync(OUT, { recursive: true })
const src = readFileSync('/home/z/my-project/kivora/scripts/test_vfs_integration.mjs', 'utf8')
const key = /createClient\('([^']+)',\s*'([^']+)'\)/.exec(src)
const admin = createClient(key[1], key[2])
const EMAIL = `ui-v550-${Date.now()}@kivora-local.test`
const PASSWORD = 'Ui-v550-' + Math.random().toString(36).slice(2, 12) + '9!'
let UID = null
try {
  const cu = await admin.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true })
  UID = cu.data.user.id
  await admin.from('profiles').upsert({ id: UID, onboarding_done: true })
  // /api/messages is gated (403) for fresh accounts — seed the session row
  // directly so the sidebar flows (menu → rename → delete) can be captured.
  const ins = await admin.from('chat_sessions').insert({ user_id: UID, title: 'Rename and delete card check', messages: [] })
  console.log('[v550] account + session seeded:', ins.error ? String(ins.error.message).slice(0, 90) : 'ok')
} catch (e) { console.log('[v550] seed:', String(e?.message || e).slice(0, 80)) }

const browser = await chromium.launch({ channel: 'chromium', headless: true })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const page = await ctx.newPage()
page.on('pageerror', e => console.log('[v550] PAGEERROR:', String(e).slice(0, 150)))
page.on('console', m => { if (m.type() === 'error') console.log('[v550] CONSOLE:', m.text().slice(0, 130)) })
await page.goto(ORIGIN + '/auth', { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.fill('input[type="email"]', EMAIL)
await page.fill('input[type="password"]', PASSWORD)
await page.keyboard.press('Enter')
await page.waitForTimeout(3500)
await page.goto(ORIGIN + '/chat', { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.waitForTimeout(4000)

// icon geometry audit (composer pill = blocks, hamburger = panels-top-left)
const icons = await page.evaluate(() => {
  const pill = document.querySelector('[data-workspace-pill]')
  const ham = [...document.querySelectorAll('aside button, button')].find(b => (b.getAttribute('aria-label') || '').toLowerCase().includes('history'))
  const pick = b => { const s = b?.querySelector('svg'); return s ? s.innerHTML.slice(0, 160) : null }
  return { pillSvg: pick(pill), hamSvg: pick(ham) }
})
console.log('[v550] icons:', JSON.stringify(icons))

// session pre-seeded in Supabase — reload to hydrate the sidebar
await page.reload({ waitUntil: 'domcontentloaded' })
await page.waitForTimeout(5000)
console.log('[v550] rows:', await page.locator('aside button').count())
const row = page.locator('aside button, aside a').filter({ hasText: 'Rename and delete card check' }).first()
try { await row.waitFor({ state: 'visible', timeout: 8000 }); console.log('[v550] row visible') } catch (e) { console.log('[v550] row wait fail:', String(e).slice(0, 100)) }
await row.scrollIntoViewIfNeeded().catch(() => {})
const bb = await row.boundingBox()
console.log('[v550] bb:', JSON.stringify(bb))
if (bb) {
  await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2)
  await page.mouse.down(); await page.waitForTimeout(750); await page.mouse.up()
  await page.waitForTimeout(600)
  const menu = await page.evaluate(() => {
    const el = document.getElementById('session-action-card')
    if (!el) return null
    const cs = getComputedStyle(el)
    return { width: cs.width, radius: cs.borderRadius, border: cs.borderColor }
  })
  console.log('[v550] menu:', JSON.stringify(menu))
  await page.screenshot({ path: `${OUT}/session-menu.png` })
  // rename card
  await page.locator('#session-action-card button', { hasText: 'Rename' }).first().click()
  await page.waitForTimeout(400)
  const rn = await page.evaluate(() => {
    const el = document.getElementById('session-action-card')
    if (!el) return null
    const cs = getComputedStyle(el)
    const h3 = el.querySelector('h3'); const input = el.querySelector('input')
    const btns = [...el.querySelectorAll('button')]
    const save = btns.find(b => /save/i.test(b.textContent)) || btns[btns.length - 1]
    const cancel = btns.find(b => /cancel/i.test(b.textContent))
    return {
      cardBg: cs.backgroundColor, radius: cs.borderRadius, borderWidth: cs.borderTopWidth,
      title: h3?.textContent, inputBg: input ? getComputedStyle(input).backgroundColor : null,
      inputRadius: input ? getComputedStyle(input).borderRadius : null,
      saveBg: save ? getComputedStyle(save).backgroundColor : null,
      cancelBg: cancel ? getComputedStyle(cancel).backgroundColor : null,
      rightAligned: cancel && save ? (save.getBoundingClientRect().right >= cancel.getBoundingClientRect().right) : null,
    }
  })
  console.log('[v550] rename card:', JSON.stringify(rn))
  await page.screenshot({ path: `${OUT}/rename-card.png` })
  // cancel → reopen → delete card
  await page.locator('#session-action-card button', { hasText: 'Cancel' }).first().click()
  await page.waitForTimeout(300)
  await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2)
  await page.mouse.down(); await page.waitForTimeout(900); await page.mouse.up()
  await page.waitForTimeout(900)
  const menuThere = await page.evaluate(() => !!document.getElementById('session-action-card'))
  console.log('[v550] menu reopened:', menuThere)
  await page.locator('#session-action-card button', { hasText: 'Delete' }).first().click()
  try { await page.waitForSelector('[role="alertdialog"]', { timeout: 5000 }); console.log('[v550] dialog open') } catch (e) {
    console.log('[v550] dialog wait fail; body:', await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 220)))
  }
  const del = await page.evaluate(() => {
    const btn = [...document.querySelectorAll('button')].find(b => /yes, delete/i.test(b.textContent || ''))
    let el = btn; for (let i = 0; i < 6 && el; i++) { el = el.parentElement; if (el && el.className && String(el.className).includes('max-w-')) break }
    if (!el) return { html: btn ? btn.parentElement.outerHTML.slice(0, 200) : 'no-btn' }
    const cs = getComputedStyle(el)
    const btns = [...el.querySelectorAll('button')]
    const delBtn = btns.find(b => /delete/i.test(b.textContent))
    const cancelBtn = btns.find(b => /cancel/i.test(b.textContent))
    return {
      maxW: cs.maxWidth, pad: cs.padding, borderStyle: cs.borderStyle,
      title: el.querySelector('h3')?.textContent,
      delBg: getComputedStyle(btn).backgroundColor,
      cancelBg: cancelBtn ? getComputedStyle(cancelBtn).backgroundColor : null,
      text: el.textContent.slice(0, 120),
    }
  })
  console.log('[v550] delete card:', JSON.stringify(del))
  await page.screenshot({ path: `${OUT}/delete-card.png` })
  // cancel the delete — do not remove the session
  const cancelBtn = page.locator('[role="alertdialog"] button', { hasText: 'Cancel' }).first()
  if (await cancelBtn.count()) await cancelBtn.click()
} else { console.log('[v550] row not found — no session row') }
await ctx.close(); await browser.close()
console.log('[v550] done →', OUT)
