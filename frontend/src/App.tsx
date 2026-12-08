import { useCallback, useEffect, useRef, useState } from 'react'
import { useMapsLibrary } from '@vis.gl/react-google-maps'
import { AlertTriangle, ArrowLeft, Bot, FlaskConical, MousePointerClick } from 'lucide-react'
import ChatPanel from './components/ChatPanel'
import ProjectLinks from './components/ProjectLinks'
import MapView, { HAS_GOOGLE, type Focus } from './components/MapView'
import SearchBar from './components/SearchBar'
import ResultPanel from './components/ResultPanel'
import { BottomSheet, EmptyState, LayerControls } from './components/Panels'
import { api, recents, scoreColor, type CheckResult, type HeatPoint, type Meta, type Recent } from './lib/api'

type Geocode = (lat: number, lng: number) => Promise<string | null>

function useIsMobile() {
  const q = '(max-width: 767px)'
  const [m, setM] = useState(() => window.matchMedia(q).matches)
  useEffect(() => {
    const mq = window.matchMedia(q)
    const on = () => setM(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return m
}

/** Exposes Google's reverse geocoder to the app (only mounted when a Google key is set). */
function GeocoderBridge({ onReady }: { onReady: (fn: Geocode) => void }) {
  const lib = useMapsLibrary('geocoding')
  useEffect(() => {
    if (!lib) return
    const g = new lib.Geocoder()
    onReady(async (lat, lng) => {
      try {
        const { results } = await g.geocode({ location: { lat, lng } })
        return results[0]?.formatted_address ?? null
      } catch { return null }
    })
  }, [lib, onReady])
  return null
}

export function Logo({ href = '/' }: { href?: string }) {
  return (
    <a href={href} className="flex items-center gap-2.5" aria-label="HouseFax home">
      <img src="/icon.svg" alt="" className="h-8 w-8" />
      <span className="text-[21px] font-extrabold tracking-tight text-ink">HouseFax</span>
    </a>
  )
}

function DemoPill({ meta }: { meta: Meta | null }) {
  if (meta?.mode !== 'demo' && meta?.mode !== 'partial') return null
  const partial = meta.mode === 'partial'
  return (
    <span title={partial
      ? 'Flood history is real NASA-ISRO NISAR radar. The fire layer is simulated until NASA FIRMS data is loaded.'
      : 'Illustrative values placed on the real NISAR pass dates. Run the data scripts to load real satellite results.'}
      className="inline-flex items-center gap-1.5 rounded-full bg-[#fdf3dc] px-2.5 py-1 text-[12px] font-semibold text-[#8a5a00]">
      <FlaskConical className="h-3.5 w-3.5" /> {partial ? 'Demo fire data' : 'Demo data'}
    </span>
  )
}

function Skeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Checking satellite records">
      <div className="h-7 w-60 animate-pulse rounded-lg bg-line" />
      <div className="flex items-center gap-5">
        <div className="h-[132px] w-[132px] animate-pulse rounded-full bg-line" />
        <div className="flex-1 space-y-2"><div className="h-5 w-32 animate-pulse rounded bg-line" /><div className="h-16 animate-pulse rounded bg-line" /></div>
      </div>
      <div className="h-40 animate-pulse rounded-xl bg-line" />
      <p className="text-[13px] text-ink-3">Checking every radar pass and fire record nearby…</p>
    </div>
  )
}

export default function App() {
  const [meta, setMeta] = useState<Meta | null>(null)
  const [floodAll, setFloodAll] = useState<HeatPoint[]>([])
  const [fire, setFire] = useState<HeatPoint[]>([])
  const floodCache = useRef<Record<string, HeatPoint[]>>({})
  const [floodShown, setFloodShown] = useState<HeatPoint[]>([])
  const [dateIdx, setDateIdx] = useState<number | null>(null)
  const [show, setShow] = useState({ flood: true, fire: true })
  const [selected, setSelected] = useState<{ label: string; lat: number; lng: number } | null>(null)
  const [result, setResult] = useState<CheckResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [focus, setFocus] = useState<Focus>({ lat: 53.37, lng: -7.97, zoom: 11, key: 0 })
  const [snap, setSnap] = useState<'peek' | 'half' | 'full'>('peek')
  const [recent, setRecent] = useState<Recent[]>(() => recents.load())
  const isMobile = useIsMobile()
  const [chatOpen, setChatOpen] = useState(false)
  const geocode = useRef<Geocode | null>(null)
  const onGeocoder = useCallback((fn: Geocode) => { geocode.current = fn }, [])

  const run = useCallback(async (label: string, lat: number, lng: number, zoom?: number) => {
    setSelected({ label, lat, lng }); setError(''); setLoading(true); setResult(null)
    const mobile = window.matchMedia('(max-width: 767px)').matches
    setFocus((f) => ({ lat, lng, zoom: Math.min(zoom ?? Math.max(f.zoom, 13.75), mobile ? 13.25 : 99), key: f.key + 1, offsetY: mobile ? Math.round(window.innerHeight * 0.2) : 0 }))
    setSnap('half')
    const url = new URL(window.location.href)
    url.searchParams.set('lat', lat.toFixed(5)); url.searchParams.set('lng', lng.toFixed(5)); url.searchParams.set('q', label)
    window.history.replaceState(null, '', url)
    try {
      const r = await api.check(lat, lng)
      setResult(r)
      recents.push({ label, lat, lng, score: r.score }); setRecent(recents.load())
    } catch {
      setError('Check that the API is running (./start.sh), then try again.')
    } finally { setLoading(false) }
  }, [])

  // Initial load: metadata, heatmaps, and a shared link if present.
  useEffect(() => {
    api.meta().then(setMeta).catch(() => setError('The API is not running. Start it with ./start.sh.'))
    api.heat('flood').then((p) => { setFloodAll(p); setFloodShown(p) }).catch(() => {})
    api.heat('fire').then(setFire).catch(() => {})
    const q = new URLSearchParams(window.location.search)
    const lat = Number(q.get('lat')), lng = Number(q.get('lng'))
    if (q.get('lat') && Number.isFinite(lat) && Number.isFinite(lng)) run(q.get('q') || 'Shared location', lat, lng, 13.75)
  }, [run])

  // Scrub through radar passes.
  useEffect(() => {
    if (dateIdx === null || !meta) { setFloodShown(floodAll); return }
    const d = meta.dates[dateIdx]
    if (floodCache.current[d]) { setFloodShown(floodCache.current[d]); return }
    let live = true
    api.heat('flood', d).then((p) => { floodCache.current[d] = p; if (live) setFloodShown(p) }).catch(() => {})
    return () => { live = false }
  }, [dateIdx, meta, floodAll])

  const pickOnMap = useCallback(async (lat: number, lng: number) => {
    const label = (await geocode.current?.(lat, lng)) ?? `Pinned spot ${lat.toFixed(4)}, ${lng.toFixed(4)}`
    run(label, lat, lng)
  }, [run])

  const reset = () => {
    setSelected(null); setResult(null); setError(''); setSnap('peek')
    window.history.replaceState(null, '', '/app')
  }

  const samples = meta?.samples ?? []
  const activeDate = dateIdx !== null && meta ? meta.dates[dateIdx] : null
  const onTimelineDate = (d: string) => { if (meta) { setShow((s) => ({ ...s, flood: true })); setDateIdx(meta.dates.indexOf(d)) } }

  const body = error ? (
    <div className="fade-in rounded-2xl border border-bad/25 bg-[#fbecea] p-4 text-[14px] text-ink">
      <p className="flex items-center gap-2 font-semibold text-bad"><AlertTriangle className="h-4 w-4" /> Can't reach the HouseFax server</p>
      <p className="mt-1 text-ink-2">{error}</p>
      {selected && <button onClick={() => run(selected.label, selected.lat, selected.lng)} className="mt-3 rounded-lg bg-ink px-3 py-1.5 text-sm font-semibold text-paper">Try again</button>}
    </div>
  ) : loading ? <Skeleton /> : result && selected ? (
    <ResultPanel result={result} label={selected.label} activeDate={activeDate} onDate={onTimelineDate} onAsk={() => setChatOpen(true)} />
  ) : (
    <EmptyState samples={samples} recent={recent} onPick={(l, a, b) => run(l, a, b, 13.75)} />
  )

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-paper">
      {HAS_GOOGLE && <GeocoderBridge onReady={onGeocoder} />}

      {/* Map */}
      <div className="absolute inset-0 md:left-[440px]">
        <MapView flood={floodShown} fire={fire} show={show} selected={selected} focus={focus} onPick={pickOnMap} />
        {!selected && (
          <div className="pointer-events-none absolute bottom-6 left-1/2 hidden -translate-x-1/2 md:block">
            <div className="panel flex items-center gap-2 rounded-full px-4 py-2.5 text-[13.5px] font-medium text-ink">
              <MousePointerClick className="h-4 w-4 text-water" /> Click any spot on the map to check it
            </div>
          </div>
        )}
        <div className="absolute right-4 top-4 hidden md:block">
          <LayerControls show={show} setShow={setShow} dates={meta?.dates ?? []} dateIdx={dateIdx} setDateIdx={setDateIdx} />
        </div>
      </div>

      {/* Desktop side panel */}
      <aside className="absolute inset-y-0 left-0 z-20 hidden w-[440px] flex-col border-r border-line bg-surface md:flex">
        <div className="flex items-center justify-between px-6 pb-4 pt-5">
          <Logo /><DemoPill meta={meta} />
          <div className="flex items-center gap-0.5"><ProjectLinks compact /></div>
        </div>
        <div className="px-6 pb-3"><SearchBar samples={samples} onSelect={(l, a, b) => run(l, a, b, 13.75)} /></div>
        {selected && (
          <button onClick={reset} className="mx-6 mb-1 inline-flex w-fit items-center gap-1.5 text-[13.5px] font-medium text-ink-2 hover:text-ink">
            <ArrowLeft className="h-4 w-4" /> New search
          </button>
        )}
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-6 pb-10 pt-3">{!isMobile && body}</div>
      </aside>

      {/* Mobile: floating search + layer controls, bottom sheet for results */}
      <div className="absolute inset-x-0 top-0 z-30 space-y-2 px-3 pt-[max(12px,env(safe-area-inset-top))] md:hidden">
        <div className="panel flex items-center justify-between rounded-2xl px-3 py-2"><Logo /><DemoPill meta={meta} /><div className="flex items-center"><ProjectLinks compact /></div></div>
        <SearchBar compact samples={samples} onSelect={(l, a, b) => run(l, a, b, 13.75)} />
        {snap !== 'full' && <LayerControls compact show={show} setShow={setShow} dates={meta?.dates ?? []} dateIdx={dateIdx} setDateIdx={setDateIdx} />}
      </div>
      <BottomSheet snap={snap} setSnap={setSnap} peekLabel={
        result && selected ? (
          <div className="flex items-center gap-3">
            <span className="tnum text-[34px] font-extrabold leading-none" style={{ color: scoreColor(result.score) }}>{result.score ?? '–'}</span>
            <div className="min-w-0">
              <p className="truncate text-[15px] font-semibold text-ink">{selected.label}</p>
              <p className="text-[13px] text-ink-2">{result.label}. Swipe up for the evidence.</p>
            </div>
          </div>
        ) : loading ? <p className="text-[14px] text-ink-2">Checking satellite records…</p> : (
          <div><p className="text-[19px] font-bold leading-tight text-ink">Check a home before you sign.</p>
            <p className="text-[13px] text-ink-2">Search above, or tap the map. Swipe up for examples.</p></div>
        )
      }>
        {selected && !loading && (
          <button onClick={reset} className="mb-3 inline-flex items-center gap-1.5 text-[13.5px] font-medium text-ink-2"><ArrowLeft className="h-4 w-4" /> New search</button>
        )}
        {isMobile && body}
      </BottomSheet>

      {/* Ask HouseFax */}
      {chatOpen ? (
        <ChatPanel place={selected} onClose={() => setChatOpen(false)} />
      ) : (snap !== 'full' || !isMobile) && (
        <button onClick={() => setChatOpen(true)}
          className="fixed right-4 z-40 flex items-center gap-2 rounded-full bg-ink py-3 pl-4 pr-5 text-[14.5px] font-semibold text-paper shadow-[0_12px_30px_-10px_rgba(19,35,31,.6)] hover:bg-deep md:bottom-5 md:right-5"
          style={{ bottom: isMobile ? (snap === 'peek' ? 144 : Math.round(window.innerHeight * 0.56) + 16) : undefined }}>
          <Bot className="h-5 w-5" /> Ask HouseFax
        </button>
      )}
    </div>
  )
}
