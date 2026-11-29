// Renders the PWA icons from the route mark (see RouteMark in src/app/AppLayout.tsx).
// Run: node scripts/generate-icons.mjs   (needs Playwright's chromium: npx playwright install chromium)
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'

const NAVY = '#14213D'
const LINE = '#EEF2F0'
const YELLOW = '#E8B200'

// The mark without its background, in the 32 x 32 box of RouteMark.
const mark = `
  <path d="M10 6v20" stroke="${LINE}" stroke-width="3" stroke-linecap="round" fill="none"/>
  <circle cx="10" cy="11" r="4" fill="${YELLOW}" stroke="${LINE}" stroke-width="2"/>
  <circle cx="10" cy="22" r="3" fill="${LINE}"/>
  <path d="M16 11h8M16 22h6" stroke="${LINE}" stroke-width="2.5" stroke-linecap="round" fill="none"/>`

// rounded: the approved mark. bleed: full-bleed square (maskable, iOS) with the mark in the safe zone.
function svg(size, kind) {
  const scale = kind === 'rounded' ? size / 32 : (size * 0.6) / 32
  const offset = kind === 'rounded' ? 0 : (size - size * 0.6) / 2
  const background =
    kind === 'rounded'
      ? `<rect width="${size}" height="${size}" rx="${size / 4}" fill="${NAVY}"/>`
      : `<rect width="${size}" height="${size}" fill="${NAVY}"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    ${background}<g transform="translate(${offset} ${offset}) scale(${scale})">${mark}</g></svg>`
}

const icons = [
  ['pwa-192.png', 192, 'rounded'],
  ['pwa-512.png', 512, 'rounded'],
  ['pwa-maskable-512.png', 512, 'bleed'],
  ['apple-touch-icon-180.png', 180, 'bleed'],
]

mkdirSync('public/icons', { recursive: true })
const browser = await chromium.launch()
for (const [file, size, kind] of icons) {
  const page = await browser.newPage({ viewport: { width: size, height: size } })
  await page.setContent(
    `<style>html,body{margin:0;background:transparent}</style>${svg(size, kind)}`,
  )
  await page.screenshot({
    path: `public/icons/${file}`,
    omitBackground: kind === 'rounded',
    clip: { x: 0, y: 0, width: size, height: size },
  })
  await page.close()
}
await browser.close()
