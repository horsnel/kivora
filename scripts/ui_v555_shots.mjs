// ════════════════════════════════════════════════════════════════════
// ui_v555_shots.mjs — v5.55.0 verification.
//   Part A (production): a REAL tool turn → live AgentTrace driven by
//     actual /api/chat events; audits pill/runmeta/actions; screenshots
//     mid-stream (working) and settled (completed, final text below).
//   Part B (localhost:3123, NODE_ENV=development): throwaway harness
//     page renders the component; the dev-only state preview panel is
//     visible → click through all four states, screenshot each.
// Output: download/ui-v555-shots/
// ════════════════════════════════════════════════════════════════════
import { createRequire } from 'node:module'
const { chromium } = createRequire('/home/z/.npm-global/lib/node_modules/')('playwright')
const reqRepo = createRequire('/home/z/my-project/kivora/package.json')
const { createClient } = reqRepo('@supabase/supabase-js')
import { readFileSync, mkdirSync } from 'node:fs'

const OUT = '/home/z/my-project/download/ui-v555-shots'
mkdirSync(OUT, { recursive: true })
const src = readFileSync('/home/z/my-project/kivora/scripts/test_vfs_integration.mjs', 'utf8')
const key = /createClient\('([^']+)',\s*'([^']+)'\)/.exec(src)
const admin = createClient(key[1], key[2])
const EMAIL = `ui-v555-${Date.now()}@kivora-local.test`
const PASSWORD = 'Ui-v555-' + Math.random().toString(36).slice(2, 12) + '9!'
try {
  const cu = await admin.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true })
  await admin.from('profiles').upsert({ id: cu.data.user.id, onboarding_done: true })
  console.log('[v555] account ready')
} catch (e) { console.log('[v555] seed:', String(e?.message || e).slice(0, 80)) }

const browser = await chromium.launch({ channel: 'chromium', headless: true })

// ── Part A: production, real tool turn ──
{
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
  await page.goto('https://kivora.pages.dev/auth', { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.fill('input[type="email"]', EMAIL)
  await page.fill('input[type="password"]', PASSWORD)
  await page.keyboard.press('Enter')
  await page.waitForTimeout(3000)
  await page.goto('https://kivora.pages.dev/chat', { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForTimeout(4000)
  const composer = page.locator('textarea').last()
  await composer.fill("What's the weather in Lagos right now?")
  // v5.30.36 — Enter inserts a newline by design; sending is the button
  await page.locator('button[aria-label="Send message"]').click()
  // wait for the live trace; "Hit a snag" (AI service unreachable) → retry
  let traceLive = false
  for (let attempt = 0; attempt < 3 && !traceLive; attempt++) {
    try { await page.waitForSelector('.kv-trace', { timeout: 60000 }); traceLive = true }
    catch {
      const snag = page.locator('button', { hasText: 'Try again' }).first()
      const hasSnag = await snag.isVisible().catch(() => false)
      console.log(`[v555] attempt ${attempt + 1}: ${hasSnag ? 'AI service snag — retrying' : 'no trace, no snag'}`)
      if (hasSnag) { await snag.click(); await page.waitForTimeout(4000) }
    }
  }
  console.log('[v555] live trace appeared:', traceLive)
  if (traceLive) {
    await page.waitForTimeout(1200)
    const liveAudit = await page.evaluate(() => {
      const pill = document.querySelector('.kv-trace .status')
      const meta = document.querySelector('.kv-trace .runmeta')
      const cmds = [...document.querySelectorAll('.kv-trace .cmd')].map(c => c.textContent.slice(0, 30))
      const active = document.querySelectorAll('.kv-trace .command.active').length
      return { pill: pill?.textContent, pillClass: pill?.className, meta: meta?.textContent, cmds, activeCmds: active }
    })
    console.log('[v555] live:', JSON.stringify(liveAudit))
    await page.screenshot({ path: `${OUT}/trace-live.png` })
    // wait for the turn to settle (composer enabled again / status Completed)
    await page.waitForFunction(() => {
      const p = document.querySelector('.kv-trace .status')
      return p && /Completed|Failed/i.test(p.textContent)
    }, { timeout: 180000 })
    await page.waitForTimeout(800)
    const doneAudit = await page.evaluate(() => {
      const pill = document.querySelector('.kv-trace .status')
      const meta = document.querySelector('.kv-trace .runmeta')
      const out = document.querySelector('.kv-trace .cmdout')
      const sections = [...document.querySelectorAll('.kv-trace .label')].map(x => x.textContent)
      // the final text below the trace = the message bubble content after .kv-trace
      const root = document.querySelector('.kv-trace').parentElement
      const after = root.textContent.indexOf('Agent run complete')
      return { pill: pill?.textContent, meta: meta?.textContent, firstOut: out?.textContent?.slice(0, 60), sections, completionPresent: after >= 0 }
    })
    console.log('[v555] done:', JSON.stringify(doneAudit))
    await page.screenshot({ path: `${OUT}/trace-completed.png` })
  } else {
    await page.screenshot({ path: `${OUT}/no-trace.png` })
    console.log('[v555] no trace rendered for this turn')
  }
  await page.context().close()
}

// ── Part B: dev server harness — state preview panel (4 states) ──
{
  const page = await (await browser.newContext({ viewport: { width: 780, height: 1400 } })).newPage()
  await page.goto('http://localhost:3123/dev-trace-preview', { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForTimeout(6000)
  const barVisible = await page.evaluate(() => !!document.querySelector('.kv-trace .statebar'))
  console.log('[v555] dev state bar visible (NODE_ENV=development):', barVisible)
  if (barVisible) {
    const audit = {}
    for (const key of ['working', 'approval', 'failed', 'completed']) {
      await page.click(`.statebtn[data-state="${key}"]`)
      await page.waitForTimeout(700)
      audit[key] = await page.evaluate(() => {
        const pill = document.querySelector('.kv-trace .status')
        return { pill: pill?.textContent, cls: pill?.className.replace('status ', '') }
      })
      await page.screenshot({ path: `${OUT}/state-${key}.png` })
    }
    console.log('[v555] states:', JSON.stringify(audit))
  }
  await page.context().close()
}

await browser.close()
console.log('[v555] done →', OUT)
