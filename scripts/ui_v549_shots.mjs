// ════════════════════════════════════════════════════════════════════
// ui_v549_shots.mjs — v5.49.0 live verification: restored spacing,
// thinner red hover, plain profile link. Output: download/ui-v549-shots/
// ════════════════════════════════════════════════════════════════════
import { createRequire } from 'node:module'
const { chromium } = createRequire('/home/z/.npm-global/lib/node_modules/')('playwright')
const reqRepo = createRequire('/home/z/my-project/kivora/package.json')
const { createClient } = reqRepo('@supabase/supabase-js')
import { readFileSync, mkdirSync } from 'node:fs'

const ORIGIN = 'https://kivora.pages.dev'
const OUT = '/home/z/my-project/download/ui-v549-shots'
mkdirSync(OUT, { recursive: true })
const src = readFileSync('/home/z/my-project/kivora/scripts/test_vfs_integration.mjs', 'utf8')
const key = /createClient\('([^']+)',\s*'([^']+)'\)/.exec(src)
const admin = createClient(key[1], key[2])
const EMAIL = `ui-v549-${Date.now()}@kivora-local.test`
const PASSWORD = 'Ui-v549-' + Math.random().toString(36).slice(2, 12) + '9!'
try {
  const cu = await admin.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true })
  await admin.from('profiles').upsert({ id: cu.data.user.id, onboarding_done: true })
  console.log('[v549] account ready')
} catch (e) { console.log('[v549] seed:', String(e?.message || e).slice(0, 80)) }

const browser = await chromium.launch({ channel: 'chromium', headless: true })
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const page = await ctx.newPage()
await page.goto(ORIGIN + '/auth', { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.fill('input[type="email"]', EMAIL)
await page.fill('input[type="password"]', PASSWORD)
await page.keyboard.press('Enter')
await page.waitForTimeout(3500)
await page.goto(ORIGIN + '/chat', { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.waitForTimeout(4000)

const audit = await page.evaluate(() => {
  const aside = document.querySelector('aside')
  const nav = [...aside.querySelectorAll('a')].find(a => a.getAttribute('href') === '/explore')
  const prof = [...aside.querySelectorAll('a')].find(a => a.getAttribute('href') === '/profile')
  const list = aside.querySelector('.overscroll-behavior-contain')
  const pill = aside.querySelector('input')
  const navCS = getComputedStyle(nav), profCS = getComputedStyle(prof)
  return {
    asideBg: getComputedStyle(aside).backgroundColor,
    navRowHeight: Math.round(nav.getBoundingClientRect().height),
    navGap: navCS.columnGap, navPadding: navCS.paddingTop + '/' + navCS.paddingBottom,
    navHoverBg: navCS.hoverBg || null,
    listMarginTop: getComputedStyle(list).marginTop,
    pillHeight: pill ? Math.round(pill.getBoundingClientRect().height) : null,
    profile: {
      isCard: profCS.backgroundColor !== 'rgba(0, 0, 0, 0)' && profCS.borderRadius !== '0px',
      bg: profCS.backgroundColor, radius: profCS.borderRadius,
      height: Math.round(prof.getBoundingClientRect().height),
      avatarOnly: prof.querySelectorAll('img, svg, span').length <= 2,
    },
  }
})
console.log('[v549] audit:', JSON.stringify(audit))
await page.screenshot({ path: `${OUT}/sidebar-restored.png`, clip: { x: 0, y: 0, width: 288, height: 900 } })
await ctx.close(); await browser.close()
console.log('[v549] done →', OUT)
