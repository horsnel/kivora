// ════════════════════════════════════════════════════════════════════
// ui_v546_shots.mjs — v5.46.0 live verification: sidebar DNA.
// Captures (1) hover #161616 on an unselected row, (2) active row
// Research Red, (3) profile card, (4) monochrome Starred pill.
// Output: /home/z/my-project/download/ui-v546-shots/
// ════════════════════════════════════════════════════════════════════
import { createRequire } from 'node:module'
const requireGlobal = createRequire('/home/z/.npm-global/lib/node_modules/')
const { chromium } = requireGlobal('playwright')
const requireRepo = createRequire('/home/z/my-project/kivora/package.json')
const { createClient } = requireRepo('@supabase/supabase-js')
import { readFileSync, mkdirSync } from 'node:fs'

const ORIGIN = 'https://kivora.pages.dev'
const OUT = '/home/z/my-project/download/ui-v546-shots'
mkdirSync(OUT, { recursive: true })

const src = readFileSync('/home/z/my-project/kivora/scripts/test_vfs_integration.mjs', 'utf8')
const key = /createClient\('([^']+)',\s*'([^']+)'\)/.exec(src)
const admin = createClient(key[1], key[2])
const EMAIL = `ui-v546-${Date.now()}@kivora-local.test`
const PASSWORD = 'Ui-v546-' + Math.random().toString(36).slice(2, 12) + '9!'

try {
  const cu = await admin.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true })
  const uid = cu.data.user.id
  await admin.from('profiles').upsert({ id: uid, onboarding_done: true })
  await admin.from('chat_sessions').insert([{ user_id: uid, title: 'Active conversation' }, { user_id: uid, title: 'Idle conversation' }])
  console.log('[v546] seeded 2 conversations')
} catch (e) { console.log('[v546] seed:', String(e?.message || e).slice(0, 120)) }

const browser = await chromium.launch({ channel: 'chromium', headless: true })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
const page = await ctx.newPage()
await page.goto(ORIGIN + '/auth', { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.fill('input[type="email"]', EMAIL)
await page.fill('input[type="password"]', PASSWORD)
await page.keyboard.press('Enter')
await page.waitForTimeout(3500)
await page.goto(ORIGIN + '/chat', { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.waitForTimeout(4500)
// load the "Active conversation" so it renders as the Research-Red active row
const active = page.locator('button[title="Active conversation"]').first()
if (await active.count()) { await active.click(); await page.waitForTimeout(1500) }
// hover the OTHER (unselected) row → #161616 square
const idle = page.locator('button[title="Idle conversation"]').first()
const box = await idle.boundingBox()
if (box) {
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${OUT}/sidebar-dna-hover-1440.png`, clip: { x: 0, y: 0, width: 500, height: 760 } })
  const geo = await page.evaluate(() => {
    const aside = document.querySelector('aside')
    const aR = aside.getBoundingClientRect()
    const hoveredRow = [...document.querySelectorAll(':hover')].find(el => el.className?.includes?.('rounded-none'))
    const hR = hoveredRow?.getBoundingClientRect()
    const activeRow = [...aside.querySelectorAll('.group.relative')].find(r => r.className.includes('bg-red-400/10'))
    const card = aside.querySelector('a[href="/profile"]')
    const cR = card?.getBoundingClientRect()
    return {
      asideBg: getComputedStyle(aside).backgroundColor, asideBorder: getComputedStyle(aside).borderRightWidth + ' ' + getComputedStyle(aside).borderRightColor,
      hoverBg: hoveredRow ? getComputedStyle(hoveredRow).backgroundColor : null, hoverSpan: hR ? `${hR.left}-${hR.right} of ${aR.width}` : null,
      activeRowRed: !!activeRow, activeBg: activeRow ? getComputedStyle(activeRow).backgroundColor : null,
      cardBg: card ? getComputedStyle(card).getBoundingClientRect().width > 0 && getComputedStyle(card).borderRadius : null,
      cardW: cR ? Math.round(cR.width) : null, cardRounded: cR ? getComputedStyle(card).borderRadius : null,
      starYellow: !!aside.querySelector('.text-yellow-400, [class*="facc15"]'),
    }
  })
  console.log('[v546] DNA audit:', JSON.stringify(geo, null, 1))
} else console.log('[v546] idle row not found')
await ctx.close(); await browser.close()
console.log('[v546] done →', OUT)
