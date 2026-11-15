import { useEffect, useMemo, useRef, useState } from 'react'
import { useMapsLibrary } from '@vis.gl/react-google-maps'
import { Loader2, LocateFixed, MapPin, Search, X } from 'lucide-react'
import type { Sample } from '../lib/api'
import { HAS_GOOGLE } from './MapView'

interface Option { id: string; main: string; sub?: string; resolve: () => Promise<{ label: string; lat: number; lng: number }> }

interface Props {
  samples: Sample[]
  onSelect: (label: string, lat: number, lng: number) => void
  compact?: boolean
  size?: 'hero' | 'panel'
  autoFocus?: boolean
}

const COORDS = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/

function useGoogleSuggestions(query: string) {
  const places = useMapsLibrary('places')
  const [opts, setOpts] = useState<Option[]>([])
  const [loading, setLoading] = useState(false)
  const token = useRef<google.maps.places.AutocompleteSessionToken | null>(null)

  useEffect(() => {
    if (!places || query.trim().length < 3 || COORDS.test(query)) { setOpts([]); return }
    token.current ??= new places.AutocompleteSessionToken()
    let live = true
    setLoading(true)
    const t = setTimeout(async () => {
      try {
        const { suggestions } = await places.AutocompleteSuggestion.fetchAutocompleteSuggestions({
          input: query, sessionToken: token.current!, includedRegionCodes: ['ie', 'gb'],
        })
        if (!live) return
        setOpts(suggestions.flatMap((s) => {
          const p = s.placePrediction
          if (!p) return []
          return [{
            id: p.placeId, main: p.mainText?.text ?? p.text.text, sub: p.secondaryText?.text,
            resolve: async () => {
              const place = p.toPlace()
              await place.fetchFields({ fields: ['location', 'formattedAddress', 'displayName'] })
              token.current = null
              return { label: place.formattedAddress ?? p.text.text, lat: place.location!.lat(), lng: place.location!.lng() }
            },
          }]
        }))
      } catch { if (live) setOpts([]) } finally { if (live) setLoading(false) }
    }, 220)
    return () => { live = false; clearTimeout(t) }
  }, [places, query])
  return { opts, loading }
}

function GoogleSearch(p: Props & { query: string; children: (o: Option[], loading: boolean) => JSX.Element }) {
  const { opts, loading } = useGoogleSuggestions(p.query)
  return p.children(opts, loading)
}

export default function SearchBar({ samples, onSelect, compact, size = 'panel', autoFocus }: Props) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [busy, setBusy] = useState(false)
  const [locErr, setLocErr] = useState('')
  const box = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const close = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [])

  const localOpts = useMemo<Option[]>(() => {
    const m = q.match(COORDS)
    const out: Option[] = []
    if (m) {
      const lat = Number(m[1]), lng = Number(m[2])
      out.push({ id: 'coords', main: `${lat.toFixed(5)}, ${lng.toFixed(5)}`, sub: 'Coordinates', resolve: async () => ({ label: `${lat.toFixed(5)}, ${lng.toFixed(5)}`, lat, lng }) })
    }
    const ql = q.trim().toLowerCase()
    samples.filter((s) => !ql || s.label.toLowerCase().includes(ql)).forEach((s) =>
      out.push({ id: `s-${s.label}`, main: s.label, sub: 'Example place', resolve: async () => s }))
    return out
  }, [q, samples])

  const choose = async (o: Option) => {
    setBusy(true)
    try {
      const r = await o.resolve()
      setQ(r.label); setOpen(false)
      onSelect(r.label, r.lat, r.lng)
    } finally { setBusy(false) }
  }

  const locate = () => {
    setLocErr('')
    if (!navigator.geolocation) { setLocErr('Location is not available in this browser.'); return }
    setBusy(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => { setBusy(false); setOpen(false); onSelect('My location', pos.coords.latitude, pos.coords.longitude) },
      () => { setBusy(false); setLocErr('Location permission was denied.') },
      { enableHighAccuracy: true, timeout: 10000 },
    )
  }

  const render = (googleOpts: Option[], loading: boolean) => {
    const all = [...googleOpts, ...localOpts]
    const onKey = (e: React.KeyboardEvent) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, all.length - 1)) }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)) }
      else if (e.key === 'Enter' && all[active]) { e.preventDefault(); choose(all[active]) }
      else if (e.key === 'Escape') setOpen(false)
    }
    const hero = size === 'hero'
    return (
      <div ref={box} className="relative w-full">
        <div className={`flex items-center gap-2 rounded-2xl border bg-surface pl-4 pr-1.5 transition-shadow ${open ? 'border-ink/25 shadow-[0_8px_30px_-10px_rgba(19,35,31,.35)]' : 'border-line shadow-[0_1px_0_rgba(19,35,31,.04)]'} ${hero ? 'h-16' : compact ? 'h-12' : 'h-13'}`}>
          {busy || loading ? <Loader2 className="h-5 w-5 shrink-0 animate-spin text-ink-3" /> : <Search className="h-5 w-5 shrink-0 text-ink-3" />}
          <input
            value={q}
            autoFocus={autoFocus}
            onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(0) }}
            onFocus={() => setOpen(true)}
            onKeyDown={onKey}
            placeholder={HAS_GOOGLE ? 'Enter an address or Eircode' : compact ? 'Search a place, or paste lat, lng' : hero ? 'Search a place' : 'Search an example place, or paste lat, lng'}
            className={`h-full min-w-0 flex-1 bg-transparent text-ink placeholder:text-ink-3 focus:outline-none ${hero ? 'text-[16px] sm:text-[18px]' : 'text-[15px]'}`}
            role="combobox" aria-expanded={open} aria-controls="hf-options" aria-label="Search for a home"
            autoComplete="off" enterKeyHint="search"
          />
          {q && (
            <button onClick={() => { setQ(''); setOpen(true) }} className="rounded-full p-1.5 text-ink-3 hover:bg-paper hover:text-ink" aria-label="Clear search">
              <X className="h-4 w-4" />
            </button>
          )}
          {hero ? (
            <button onClick={() => (all[active] ? choose(all[active]) : setOpen(true))}
              className="h-12 shrink-0 rounded-xl bg-ink px-4 text-[15px] font-semibold text-paper hover:bg-deep sm:px-5">
              <span className="hidden sm:inline">Check this home</span><span className="sm:hidden">Check</span>
            </button>
          ) : (
            <button onClick={locate} className="grid h-9 w-9 place-items-center rounded-xl text-ink-2 hover:bg-paper hover:text-ink" aria-label="Use my location" title="Use my location">
              <LocateFixed className="h-[18px] w-[18px]" />
            </button>
          )}
        </div>
        {locErr && <p className="mt-1.5 px-2 text-xs text-bad">{locErr}</p>}
        {open && all.length > 0 && (
          <ul id="hf-options" role="listbox" className="fade-in scroll-thin absolute z-40 mt-2 max-h-80 w-full overflow-auto rounded-2xl border border-line bg-surface p-1.5 shadow-[0_18px_40px_-12px_rgba(19,35,31,.35)]">
            {hero && (
              <li>
                <button onClick={locate} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[14px] text-ink hover:bg-paper">
                  <LocateFixed className="h-4 w-4 text-water" /> Use my current location
                </button>
              </li>
            )}
            {all.map((o, i) => (
              <li key={o.id} role="option" aria-selected={i === active}>
                <button
                  onPointerEnter={() => setActive(i)}
                  onClick={() => choose(o)}
                  className={`flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left ${i === active ? 'bg-paper' : ''}`}
                >
                  <MapPin className={`mt-0.5 h-4 w-4 shrink-0 ${o.sub === 'Example place' ? 'text-water' : 'text-ink-3'}`} />
                  <span className="min-w-0">
                    <span className="block truncate text-[14px] text-ink">{o.main}</span>
                    {o.sub && <span className="block truncate text-xs text-ink-3">{o.sub}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    )
  }

  return HAS_GOOGLE ? <GoogleSearch samples={samples} onSelect={onSelect} query={q}>{render}</GoogleSearch> : render([], false)
}
