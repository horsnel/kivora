// ════════════════════════════════════════════════════════════════════
// ui_v547_shots.mjs — v5.47.0 live verification: landing header no
// longer overlaps the hero. Measures nav bottom vs h1 top at 375px and
// 1440px, screenshots both.
// Output: /home/z/my-project/download/ui-v547-shots/
// ════════════════════════════════════════════════════════════════════
import { createRequire } from 'node:module'
const { chromium } = createRequire('/home/z/.npm-global/lib/node_modules/')('playwright')
import { mkdirSync } from 'node:fs'

const ORIGIN = 'https://kivora.pages.dev'
const OUT = '/home/z/my-project/download/ui-v547-shots'
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({ channel: 'chromium', headless: true })
for (const [label, vp, clip] of [
  ['mobile-375', { width: 375, height: 812 }, { x: 0, y: 0, width: 375, height: 812 }],
  ['desktop-1440', { width: 1440, height: 900 }, { x: 0, y: 0, width: 1440, height: 900 }],
]) {
  const ctx = await browser.newContext({ viewport: vp })
  const page = await ctx.newPage()
  await page.goto(ORIGIN + '/', { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForTimeout(3000)
  const geo = await page.evaluate(() => {
    const nav = document.querySelector('nav')
    const h1 = document.querySelector('h1')
    const nR = nav.getBoundingClientRect(), hR = h1.getBoundingClientRect()
    const h1fs = getComputedStyle(h1).fontSize
    return {
      navPosition: getComputedStyle(nav).position,
      navBg: getComputedStyle(nav).backgroundColor,
      navBottom: Math.round(nR.bottom), h1Top: Math.round(hR.top),
      overlap: hR.top < nR.bottom, gapPx: Math.round(hR.top - nR.bottom),
      heroFontSize: h1fs, navInFlow: nR.top >= 0 && nR.height > 0,
    }
  })
  console.log(`[v547] ${label}:`, JSON.stringify(geo))
  await page.screenshot({ path: `${OUT}/landing-${label}.png`, clip })
  await ctx.close()
}
await browser.close()
console.log('[v547] done →', OUT)
