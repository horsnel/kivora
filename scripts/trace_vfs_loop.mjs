// Diagnostic: capture the JS initiator stack of every /api/vfs call while
// the Workspace panel sits open and idle — pinpoints the refiring effect.
import { createRequire } from 'node:module'
const { chromium } = createRequire('/home/z/.npm-global/lib/node_modules/')('playwright')
const reqRepo = createRequire('/home/z/my-project/kivora/package.json')
const { createClient } = reqRepo('@supabase/supabase-js')
import { readFileSync } from 'node:fs'
const src = readFileSync('/home/z/my-project/kivora/scripts/test_vfs_integration.mjs', 'utf8')
const key = /createClient\('([^']+)',\s*'([^']+)'\)/.exec(src)
const admin = createClient(key[1], key[2])
const EMAIL = `loop-${Date.now()}@kivora-local.test`
const PASSWORD = 'Loop-' + Math.random().toString(36).slice(2, 12) + '9!'
const cu = await admin.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true })
await admin.from('profiles').upsert({ id: cu.data.user.id, onboarding_done: true })
const browser = await chromium.launch({ channel: 'chromium', headless: true })
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
await page.goto('https://kivora.pages.dev/auth', { waitUntil: 'domcontentloaded' })
await page.fill('input[type="email"]', EMAIL); await page.fill('input[type="password"]', PASSWORD)
await page.keyboard.press('Enter'); await page.waitForTimeout(3000)
await page.goto('https://kivora.pages.dev/chat', { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(4000)
await page.evaluate(() => {
  window.__vfs = []
  const of_ = window.fetch
  window.fetch = async function (u, ...a) {
    if (String(u).includes('/api/vfs')) {
      const stack = (new Error().stack || '').split('\n').filter(l => l.includes('at ') && !l.includes('window.fetch')).slice(0, 6).join(' | ')
      window.__vfs.push({ t: Date.now() % 100000, u: String(u).slice(0, 60), stack: stack.slice(0, 700) })
    }
    return of_.call(this, u, ...a)
  }
})
await page.click('button[data-workspace-pill="true"]')
await page.waitForTimeout(15000)
const calls = await page.evaluate(() => window.__vfs)
console.log(`calls: ${calls.length}`)
calls.forEach((c, i) => console.log(`#${i} +${c.t}ms ${c.u}\n    ${c.stack.replace(/\s+/g, ' ').slice(0, 400)}`))
await browser.close()
