import { useEffect, useState } from 'react'
import { ArrowDownRight, ArrowRight, ArrowUpRight, Waves } from 'lucide-react'
import { riverApi, type RiverStatus } from '../lib/api'

function Sparkline({ series }: { series: [string, number][] }) {
  if (series.length < 2) return null
  const w = 360, h = 64, pad = 4
  const vals = series.map((p) => p[1])
  const lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 0.01
  const pts = vals.map((v, i) => [pad + (i / (vals.length - 1)) * (w - 2 * pad), h - pad - ((v - lo) / span) * (h - 2 * pad)])
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ')
  const area = `${line} L${pts[pts.length - 1][0].toFixed(1)} ${h} L${pts[0][0].toFixed(1)} ${h} Z`
  const [lx, ly] = pts[pts.length - 1]
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="mt-3 h-16 w-full" role="img" aria-label={`River level over the last ${series.length / 4 | 0} days, from ${lo.toFixed(2)} to ${hi.toFixed(2)} metres`}>
      <path d={area} fill="#1e6fd9" fillOpacity="0.10" />
      <path d={line} fill="none" stroke="#1e6fd9" strokeWidth="2" strokeLinejoin="round" />
      <circle cx={lx} cy={ly} r="4" fill="#0b3d7a" stroke="#fff" strokeWidth="2" />
    </svg>
  )
}

const fmtCm = (v?: number | null) => (v == null ? '–' : `${v > 0 ? '+' : ''}${v.toFixed(0)} cm`)

export default function RiverCard({ compact = false }: { compact?: boolean }) {
  const [r, setR] = useState<RiverStatus | null>(null)
  useEffect(() => {
    let live = true
    const load = () => riverApi.status().then((x) => live && setR(x)).catch(() => live && setR({ live: false, station_name: 'Athlone Weir', error: 'offline' }))
    load()
    const t = window.setInterval(load, 15 * 60 * 1000)
    return () => { live = false; window.clearInterval(t) }
  }, [])

  if (!r) return <div className="h-24 animate-pulse rounded-xl bg-line/60" aria-label="Loading live river level" />
  if (!r.latest_m) {
    return (
      <section className="rounded-xl border border-line px-4 py-3 text-[13.5px] text-ink-2">
        <p className="flex items-center gap-2 font-semibold text-ink"><Waves className="h-4 w-4 text-water" /> Shannon at Athlone, live</p>
        <p className="mt-1">Live river levels are unavailable right now. Check waterlevel.ie.</p>
      </section>
    )
  }
  const Trend = r.trend === 'rising' ? ArrowUpRight : r.trend === 'falling' ? ArrowDownRight : ArrowRight
  const trendColor = r.trend === 'rising' ? 'text-bad bg-[#fbecea]' : r.trend === 'falling' ? 'text-good bg-[#e6f4ec]' : 'text-ink-2 bg-paper'
  const updated = r.updated ? new Date(r.updated).toLocaleString('en-IE', { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : ''

  return (
    <section className="rounded-xl border border-line px-4 py-3.5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-[14px] font-semibold text-ink"><Waves className="h-4 w-4 text-water" /> Shannon at Athlone, live</p>
          <p className="tnum mt-1 text-[26px] font-extrabold leading-none tracking-tight text-ink">{r.latest_m.toFixed(2)} <span className="text-[14px] font-semibold text-ink-3">m</span></p>
        </div>
        <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12.5px] font-semibold capitalize ${trendColor}`}>
          <Trend className="h-3.5 w-3.5" /> {r.trend}
        </span>
      </div>
      {!compact && r.series && <Sparkline series={r.series} />}
      <dl className="tnum mt-2 grid grid-cols-3 gap-2 text-[12.5px]">
        <div><dt className="text-ink-3">24 hours</dt><dd className="font-semibold text-ink">{fmtCm(r.change_24h_cm)}</dd></div>
        <div><dt className="text-ink-3">7 days</dt><dd className="font-semibold text-ink">{fmtCm(r.change_7d_cm)}</dd></div>
        <div><dt className="text-ink-3">5-week high</dt><dd className="font-semibold text-ink">{r.max_m?.toFixed(2)} m</dd></div>
      </dl>
      {!compact && (
        <p className="mt-2.5 text-[12px] leading-relaxed text-ink-3">
          {r.is_period_high ? 'At its highest level in 5 weeks. ' : ''}OPW gauge {r.station_name}, metres above Ordnance Datum, updated {updated}{r.live ? '' : ' (cached)'}.
        </p>
      )}
    </section>
  )
}
