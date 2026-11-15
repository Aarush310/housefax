import { useEffect, useRef, useState } from 'react'
import { Droplets, Flame, History, Pause, Play } from 'lucide-react'
import { fmtDate, scoreColor, type Recent, type Sample } from '../lib/api'
import RiverCard from './RiverCard'

/* ---------- Empty state: what to do first ---------- */
export function EmptyState({ samples, recent, onPick }: { samples: Sample[]; recent: Recent[]; onPick: (label: string, lat: number, lng: number) => void }) {
  return (
    <div className="fade-in">
      <h1 className="text-[28px] font-extrabold leading-[1.1] tracking-tight text-ink">Check a home before you sign.</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-ink-2">
        Search an address, or click anywhere on the map. You'll see every time NASA radar saw standing water nearby, plus 25 years of satellite fire records.
      </p>

      <div className="mt-6"><RiverCard /></div>

      <div className="mt-6">
        <p className="mb-2.5 text-[14px] font-semibold text-ink">Try a home on the Shannon</p>
        <ul className="divide-y divide-line border-y border-line">
          {samples.map((s) => (
            <li key={s.label}>
              <button onClick={() => onPick(s.label, s.lat, s.lng)} className="flex w-full items-center justify-between py-3 text-left text-[14.5px] text-ink hover:text-water">
                {s.label}<span aria-hidden className="text-ink-3">›</span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      {recent.length > 0 && (
        <div className="mt-7">
          <p className="mb-2.5 flex items-center gap-1.5 text-[14px] font-semibold text-ink"><History className="h-4 w-4 text-ink-3" /> Recently checked</p>
          <ul className="divide-y divide-line border-y border-line">
            {recent.map((r) => (
              <li key={`${r.lat},${r.lng}`}>
                <button onClick={() => onPick(r.label, r.lat, r.lng)} className="flex w-full items-center justify-between gap-3 py-3 text-left">
                  <span className="truncate text-[14.5px] text-ink">{r.label}</span>
                  <span className="tnum text-[17px] font-bold" style={{ color: scoreColor(r.score) }}>{r.score ?? '–'}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="mt-8 text-[12.5px] leading-relaxed text-ink-3">
        Coverage today: the River Shannon from Athlone to Shannonbridge. Radar data from NASA-ISRO NISAR, June to October 2026.
      </p>
    </div>
  )
}

/* ---------- Map controls: layers, radar-pass player, legend ---------- */
export function LayerControls({ show, setShow, dates, dateIdx, setDateIdx, compact }: {
  compact?: boolean
  show: { flood: boolean; fire: boolean }
  setShow: (s: { flood: boolean; fire: boolean }) => void
  dates: string[]
  dateIdx: number | null
  setDateIdx: (i: number | null) => void
}) {
  const [playing, setPlaying] = useState(false)
  const timer = useRef<number>()
  useEffect(() => {
    if (!playing) return
    timer.current = window.setInterval(() => setDateIdx(((dateIdx ?? -1) + 1) % dates.length), 650)
    return () => window.clearInterval(timer.current)
  }, [playing, dateIdx, dates.length, setDateIdx])

  const toggle = (k: 'flood' | 'fire') => setShow({ ...show, [k]: !show[k] })
  const chip = (k: 'flood' | 'fire') => {
    const on = show[k]
    const flood = k === 'flood'
    return (
      <button onClick={() => toggle(k)} aria-pressed={on}
        className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-[13.5px] font-semibold transition-colors ${on ? (flood ? 'bg-mist text-deep' : 'bg-[#fdeee5] text-[#a8431c]') : 'text-ink-3 hover:bg-paper hover:text-ink-2'}`}>
        {flood ? <Droplets className="h-4 w-4" /> : <Flame className="h-4 w-4" />} {flood ? 'Flooding' : 'Fires'}
      </button>
    )
  }
  const playBtn = (
    <button onClick={() => { if (dateIdx === null) setDateIdx(0); setPlaying(!playing) }}
      className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ink text-paper hover:bg-deep" aria-label={playing ? 'Pause' : 'Play the flood season'}>
      {playing ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
    </button>
  )

  if (compact) return (
    <div className="panel w-full rounded-2xl p-1.5">
      <div className="flex items-center gap-1.5">{chip('flood')}{chip('fire')}{show.flood && dates.length > 0 && playBtn}</div>
      {dateIdx !== null && (
        <div className="flex items-center justify-between px-2 pb-0.5 pt-1.5 text-[12.5px]">
          <span className="tnum font-medium text-ink">Radar pass, {fmtDate(dates[dateIdx])}</span>
          <button onClick={() => { setPlaying(false); setDateIdx(null) }} className="font-semibold text-water">Whole season</button>
        </div>
      )}
    </div>
  )

  return (
    <div className="panel w-[372px] rounded-2xl p-2.5">
      <div className="flex items-center gap-1.5">{chip('flood')}{chip('fire')}</div>
      {show.flood && dates.length > 0 && (
        <div className="mt-3 px-1">
          <div className="flex items-center gap-3">
            {playBtn}
            <input type="range" min={-1} max={dates.length - 1} value={dateIdx ?? -1}
              onChange={(e) => { setPlaying(false); const v = Number(e.target.value); setDateIdx(v < 0 ? null : v) }}
              className="flex-1" aria-label="Radar pass date" />
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[12.5px]">
            <span className="tnum font-medium text-ink">{dateIdx === null ? 'Whole season: how often each spot was wet' : `Radar pass, ${fmtDate(dates[dateIdx])}`}</span>
            {dateIdx !== null && <button onClick={() => { setPlaying(false); setDateIdx(null) }} className="font-semibold text-water">Whole season</button>}
          </div>
        </div>
      )}
      <div className="mt-3 flex items-center gap-4 border-t border-line px-1 pt-2.5 text-[12px] text-ink-2">
        {show.flood && <span className="flex items-center gap-2"><i className="h-2 w-12 rounded-full bg-gradient-to-r from-[#c6e0fa] via-[#1e6fd9] to-[#0b3d7a]" /> rarely to often wet</span>}
        {show.fire && <span className="flex items-center gap-2"><i className="h-2 w-10 rounded-full bg-gradient-to-r from-[#fddec4] via-[#e2622b] to-[#80240e]" /> fires</span>}
      </div>
    </div>
  )
}

/* ---------- Mobile bottom sheet with three snap points ---------- */
type Snap = 'peek' | 'half' | 'full'
export function BottomSheet({ children, snap, setSnap, peekLabel }: { children: React.ReactNode; snap: Snap; setSnap: (s: Snap) => void; peekLabel: React.ReactNode }) {
  const heights: Record<Snap, number> = { peek: 128, half: Math.round(window.innerHeight * 0.56), full: Math.round(window.innerHeight * 0.9) }
  const [drag, setDrag] = useState<number | null>(null)
  const start = useRef(0), startH = useRef(0)
  const h = drag ?? heights[snap]

  const onDown = (e: React.PointerEvent) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); start.current = e.clientY; startH.current = heights[snap]; setDrag(startH.current) }
  const onMove = (e: React.PointerEvent) => { if (drag !== null) setDrag(Math.max(96, Math.min(heights.full, startH.current + (start.current - e.clientY)))) }
  const onUp = () => {
    if (drag === null) return
    const moved = Math.abs(drag - startH.current) > 6
    const nearest = (Object.keys(heights) as Snap[]).reduce((a, b) => (Math.abs(heights[b] - drag) < Math.abs(heights[a] - drag) ? b : a))
    setSnap(moved ? nearest : snap === 'peek' ? 'half' : snap === 'half' ? 'full' : 'half')
    setDrag(null)
  }

  return (
    <div className="fixed inset-x-0 bottom-0 z-30 flex flex-col rounded-t-[24px] border-t border-line bg-surface shadow-[0_-18px_50px_-20px_rgba(19,35,31,.4)] md:hidden"
      style={{ height: h, transition: drag === null ? 'height .32s cubic-bezier(.2,.8,.2,1)' : 'none', paddingBottom: 'env(safe-area-inset-bottom)' }}>
      <div onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        className="shrink-0 cursor-grab touch-none px-5 pb-2 pt-2.5" role="button" aria-label="Drag to resize panel">
        <div className="mx-auto mb-2.5 h-1.5 w-10 rounded-full bg-line-2" />
        {snap === 'peek' && drag === null && peekLabel}
      </div>
      <div className={`scroll-thin min-h-0 flex-1 overflow-y-auto px-5 pb-8 ${snap === 'peek' && drag === null ? 'hidden' : ''}`}>{children}</div>
    </div>
  )
}
