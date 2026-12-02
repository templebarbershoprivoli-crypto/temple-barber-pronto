/**
 * lib/fonts.ts
 *
 * Temple: fonts are bundled in the repo (app/fonts, variable woff2 from Fontsource, OFL licence)
 * instead of next/font/google, so `next build` never depends on reaching Google Fonts.
 */
import localFont from 'next/font/local'

export const inter = localFont({
  src: '../app/fonts/inter-latin-wght-normal.woff2',
  weight: '100 900',
  display: 'swap',
})

export const bricolage = localFont({
  src: '../app/fonts/bricolage-grotesque-latin-wght-normal.woff2',
  weight: '200 800',
  variable: '--font-bricolage',
  display: 'swap',
})

export const dmSans = localFont({
  src: '../app/fonts/dm-sans-latin-wght-normal.woff2',
  weight: '100 1000',
  variable: '--font-dm-sans',
  display: 'swap',
})
