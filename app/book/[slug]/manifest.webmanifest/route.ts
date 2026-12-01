// Temple / Milk Studio: per-business manifest so clients can add the booking
// page to their Home Screen with the shop's name and logo. It opens straight
// on /book/{slug}, not on the owner's dashboard.
import { NextRequest, NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/service'

export async function GET(_req: NextRequest, props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  const supabase = createServiceClient()
  const { data: biz } = await supabase
    .from('businesses')
    .select('name, logo_url, brand_color')
    .eq('slug', slug)
    .maybeSingle()
  if (!biz) return NextResponse.json({ error: 'not_found' }, { status: 404 })

  const icons = biz.logo_url
    ? [{ src: biz.logo_url, sizes: '512x512', type: 'image/png', purpose: 'any' }]
    : [
        { src: '/android-chrome-192x192.png', sizes: '192x192', type: 'image/png' },
        { src: '/android-chrome-512x512.png', sizes: '512x512', type: 'image/png' },
      ]

  return NextResponse.json(
    {
      name: `${biz.name} – Prenota`,
      short_name: biz.name.slice(0, 12),
      start_url: `/book/${slug}`,
      scope: `/book/${slug}`,
      display: 'standalone',
      background_color: '#000000',
      theme_color: biz.brand_color || '#000000',
      icons,
    },
    { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'public, max-age=3600' } }
  )
}
