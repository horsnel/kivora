// ════════════════════════════════════════════════════════════════════
// ui_v553_shots.mjs — v5.53.0 live verification: editing architecture
// restored on the memory settings page — pencils, '+ Add to memory',
// and the conditional bottom text bar (hidden in view mode).
// Output: download/ui-v553-shots/
// ════════════════════════════════════════════════════════════════════
import { createRequire } from 'node:module'
const { chromium } = createRequire('/home/z/.npm-global/lib/node_modules/')('playwright')
const reqRepo = createRequire('/home/z/my-project/kivora/package.json')
const { createClient } = reqRepo('@supabase/supabase-js')
import { readFileSync, mkdirSync } from 'node:fs'

const ORIGIN = 'https://kivora.pages.dev'
const OUT = '/home/z/my-project/download/ui-v553-shots'
mkdirSync(OUT, { recursive: true })
const src = readFileSync('/home/z/my-project/kivora/scripts/test_vfs_integration.mjs', 'utf8')
const key = /createClient\('([^']+)',\s*'([^']+)'\)/.exec(src)
const admin = createClient(key[1], key[2])
const EMAIL = `ui-v553-${Date.now()}@kivora-local.test`
const PASSWORD = 'Ui-v553-' + Math.random().toString(36).slice(2, 12) + '9!'
try {
  const cu = await admin.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true })
  await admin.from('profiles').upsert({ id: cu.data.user.id, onboarding_done: true })
  console.log('[v553] account ready')
} catch (e) { console.log('[v553] seed:', String(e?.message || e).slice(0, 80)) }

const browser = await chromium.launch({ channel: 'chromium', headless: true })
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
await page.goto(ORIGIN + '/auth', { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.fill('input[type="email"]', EMAIL)
await page.fill('input[type="password"]', PASSWORD)
await page.keyboard.press('Enter')
await page.waitForTimeout(3000)
await page.goto(ORIGIN + '/chat', { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.waitForTimeout(4000)

await page.locator('aside button', { hasText: 'Settings' }).first().click()
await page.waitForTimeout(600)
await page.locator('button', { hasText: 'Memory summary' }).first().click()
await page.waitForTimeout(900)

// 1. view mode — bar hidden, pencils present in DOM
const view = await page.evaluate(() => {
  const h1 = [...document.querySelectorAll('h1')].find(x => /What Kivora remembers/.test(x.textContent))
  if (!h1) return null
  const pageDiv = h1.closest('div.relative')
  const bar = !!document.querySelector('input[maxlength="600"]')
  const pencils = [...pageDiv.querySelectorAll('button[aria-label^="Edit"]')].map(b => b.getAttribute('aria-label'))
  const add = [...pageDiv.querySelectorAll('button')].some(b => b.textContent.trim() === '+ Add to memory')
  return { inputInView: bar, pencils, addToMemory: add }
})
console.log('[v553] view:', JSON.stringify(view))
await page.screenshot({ path: `${OUT}/memory-view.png` })

// 2. pencil → edit mode (bar appears)
await page.locator('[aria-label="Edit About you"]').hover()
await page.waitForTimeout(250)
await page.locator('[aria-label="Edit About you"]').click()
await page.waitForTimeout(400)
const edit = await page.evaluate(() => {
  const send = document.querySelector('button[aria-label="Send"]')
  const inp = document.querySelector('input[maxlength="600"]')
  if (!inp || !send) return null
  const barDiv = inp.closest('div.shrink-0')
  const caption = barDiv?.querySelector('p')?.textContent
  return { caption, value: inp.value.slice(0, 30), sendBg: send ? getComputedStyle(send).backgroundColor : null, sendRadius: send ? getComputedStyle(send).borderRadius : null, sendDisabled: send?.disabled }
})
console.log('[v553] edit:', JSON.stringify(edit))
await page.fill('input[maxlength="600"]', 'You ship Kivora versioned UI updates and verify each against the baseline grid before calling it done.')
await page.screenshot({ path: `${OUT}/memory-edit.png` })
await page.keyboard.press('Enter')
await page.waitForTimeout(400)
const afterEdit = await page.evaluate(() => {
  const bar = !!document.querySelector('input[maxlength="600"]')
  const body = [...document.querySelectorAll('p')].find(x => /versioned UI updates/.test(x.textContent))
  return { barAfterSend: bar, sectionUpdated: !!body }
})
console.log('[v553] afterEdit:', JSON.stringify(afterEdit))
await page.screenshot({ path: `${OUT}/memory-committed.png` })

// 3. '+ Add to memory' → add mode
await page.locator('button', { hasText: '+ Add to memory' }).first().click()
await page.waitForTimeout(400)
const add = await page.evaluate(() => {
  const inp = document.querySelector('input[type="text"]')
  if (!inp) return null
  const caption = inp.closest('div.shrink-0')?.querySelector('p')?.textContent
  return { caption, empty: inp.value === '', placeholder: inp.placeholder }
})
console.log('[v553] add:', JSON.stringify(add))
await page.screenshot({ path: `${OUT}/memory-add.png` })
await page.locator('input[maxlength="600"]').click()
await page.keyboard.press('Escape')
await page.waitForTimeout(400)
const closed = await page.evaluate(() => !document.querySelector('input[maxlength="600"]'))
console.log('[v553] escapeHidesBar:', closed)
await browser.close()
console.log('[v553] done →', OUT)
