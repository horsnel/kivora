// ════════════════════════════════════════════════════════════════════
// ui_v545_shots.mjs — v5.45.0 live verification: square edge-to-edge
// sidebar hover. Login → /chat → seed conversation → hover a row →
// screenshot the sidebar with the hover state active.
// Output: /home/z/my-project/download/ui-v545-shots/
// ════════════════════════════════════════════════════════════════════
import { createRequire } from 'node:module'
const requireGlobal = createRequire('/home/z/.npm-global/lib/node_modules/')
const { chromium } = requireGlobal('playwright')
const requireRepo = createRequire('/home/z/my-project/kivora/package.json')
const { createClient } = requireRepo('@supabase/supabase-js')
import { readFileSync, mkdirSync } from 'node:fs'

const ORIGIN = 'https://kivora.pages.dev'
const OUT = '/home/z/my-project/download/ui-v545-shots'
mkdirSync(OUT, { recursive: true })

const src = readFileSync('/home/z/my-project/kivora/scripts/test_vfs_integration.mjs', 'utf8')
const key = /createClient\('([^']+)',\s*'([^']+)'\)/.exec(src)
const admin = createClient(key[1], key[2])
const EMAIL = `ui-v545-${Date.now()}@kivora-local.test`
const PASSWORD = 'Ui-v545-' + Math.random().toString(36).slice(2, 12) + '9!'

try {
  const cu = await admin.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true })
  const uid = cu.data.user.id
  await admin.from('profiles').upsert({ id: uid, onboarding_done: true })
  for (const t of ['Design review notes', 'API migration plan']) {
    await admin.from('chat_sessions').insert({ user_id: uid, title: t })
  }
  console.log('[v545] seeded 2 conversations')
} catch (e) { console.log('[v545] seed:', String(e?.message || e).slice(0, 120)) }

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
const row = page.locator('button[title="API migration plan"]').first()
const box = await row.boundingBox()
if (box) {
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${OUT}/sidebar-hover-1440.png`, clip: { x: 0, y: 0, width: 500, height: 700 } })
  // verify the hover highlight really spans the sidebar edges
  const geo = await page.evaluate(() => {
    const aside = document.querySelector('aside')
    const rows = [...aside.querySelectorAll('.group.relative')].filter(r => r.getBoundingClientRect().width > 100)
    const r = rows[rows.length - 1]?.getBoundingClientRect()
    const hovered = [...document.querySelectorAll(':hover')].some(el => el.className?.includes?.('rounded-none'))
    return { asideW: aside.getBoundingClientRect().width, rowLeft: r?.left, rowRight: r?.right, rowW: r?.width, hoveredSquare: hovered }
  })
  console.log('[v545] hover geometry:', JSON.stringify(geo))
} else console.log('[v545] row not found')
await ctx.close(); await browser.close()
console.log('[v545] done →', OUT)
