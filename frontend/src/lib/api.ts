export type Level = 'high' | 'medium' | 'low' | 'none' | 'unknown'

export interface FloodRaw {
  covered: boolean
  passes_total?: number
  passes_wet_50m?: number
  passes_wet_150m?: number
  passes_wet_500m?: number
  nearest_flood_m?: number | null
  nearest_permanent_water_m?: number | null
  wet_dates?: string[]
  last_wet?: string | null
  timeline?: { date: string; water: number }[]
  first_pass?: string
  last_pass?: string
}

export interface FireRaw {
  covered: boolean
  count: number
  count_1km?: number
  nearest_m?: number | null
  last_date?: string | null
  by_year: Record<string, number>
}

export interface Component<R> {
  level: Level
  penalty: number
  headline: string
  detail: string
  raw: R
}

export interface CheckResult {
  score: number | null
  grade: string
  label: string
  summary: string
  questions: string[]
  flood: Component<FloodRaw>
  fire: Component<FireRaw>
  location: { lat: number; lng: number }
  mode: string
  sources: string[]
}

export interface Sample { label: string; lat: number; lng: number }

export interface Meta {
  mode: 'demo' | 'partial' | 'live' | 'empty'
  flood_source?: string
  fire_source?: string
  aoi?: { south: number; west: number; north: number; east: number; name: string }
  dates: string[]
  samples: Sample[]
}

export interface HeatPoint { lat: number; lng: number; w: number }

const BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? ''

async function get<T>(path: string): Promise<T> {
  const r = await fetch(BASE + path)
  if (!r.ok) throw new Error(`${r.status} ${r.statusText}`)
  return r.json() as Promise<T>
}

export const api = {
  meta: () => get<Meta>('/api/meta'),
  check: (lat: number, lng: number) => get<CheckResult>(`/api/check?lat=${lat}&lng=${lng}`),
  heat: (layer: 'flood' | 'fire' | 'water', date?: string) =>
    get<{ points: HeatPoint[] }>(`/api/heatmap?layer=${layer}${date ? `&date=${date}` : ''}`).then((r) => r.points),
  explain: async (result: CheckResult) => {
    const r = await fetch(BASE + '/api/explain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(result),
    })
    if (!r.ok) throw new Error('explain failed')
    return (await r.json()) as { text: string; ai: boolean }
  },
  reportUrl: (lat: number, lng: number, address: string) =>
    `${BASE}/api/report?lat=${lat}&lng=${lng}&address=${encodeURIComponent(address)}`,
}

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const fmtDate = (d?: string | null) => {
  if (!d) return ''
  const [y, m, day] = d.slice(0, 10).split('-')
  return `${Number(day)} ${MONTHS[Number(m) - 1]} ${y}`
}
export const fmtShort = (d: string) => `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`

export const LEVEL_STYLE: Record<Level, { text: string; dot: string; label: string }> = {
  high: { text: 'text-bad', dot: 'bg-bad', label: 'High' },
  medium: { text: 'text-warn', dot: 'bg-warn', label: 'Medium' },
  low: { text: 'text-water', dot: 'bg-water', label: 'Low' },
  none: { text: 'text-good', dot: 'bg-good', label: 'None seen' },
  unknown: { text: 'text-ink-3', dot: 'bg-ink-3', label: 'No data' },
}

export const scoreColor = (s: number | null) =>
  s === null ? '#7d8b86' : s >= 85 ? '#23855a' : s >= 70 ? '#5c8a1e' : s >= 50 ? '#b97c0c' : s >= 30 ? '#d0611f' : '#c8412f'

// Recent checks, kept in this browser only.
export interface Recent { label: string; lat: number; lng: number; score: number | null }
export const recents = {
  load(): Recent[] {
    try { return JSON.parse(localStorage.getItem('hf-recents') || '[]') } catch { return [] }
  },
  push(r: Recent) {
    try {
      const list = recents.load().filter((x) => Math.abs(x.lat - r.lat) + Math.abs(x.lng - r.lng) > 1e-4)
      localStorage.setItem('hf-recents', JSON.stringify([r, ...list].slice(0, 6)))
    } catch { /* storage unavailable */ }
  },
}

// ---------- Live river + chat ----------
export interface RiverStatus {
  live: boolean
  error?: string
  station_name: string
  latest_m?: number
  updated?: string
  change_24h_cm?: number | null
  change_7d_cm?: number | null
  min_m?: number
  max_m?: number
  period_start?: string
  is_period_high?: boolean
  slope_cm_per_day?: number | null
  trend?: 'rising' | 'falling' | 'steady'
  outlook_3d_m?: number
  series?: [string, number][]
  source?: string
}

export interface ChatMsg { role: 'user' | 'assistant'; content: string }
export interface ChatStatus { running: boolean; model: string; installed: boolean }

export const riverApi = {
  status: () => get<RiverStatus>('/api/river'),
  chatStatus: () => get<ChatStatus>('/api/chat/status'),
  /** Streams the assistant's answer; onChunk receives text as it arrives. */
  async chat(messages: ChatMsg[], place: { label: string; lat: number; lng: number } | null, onChunk: (t: string) => void, signal?: AbortSignal) {
    const r = await fetch(BASE + '/api/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages, place }), signal,
    })
    if (!r.ok || !r.body) throw new Error(`chat failed: ${r.status}`)
    const reader = r.body.getReader()
    const dec = new TextDecoder()
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      onChunk(dec.decode(value, { stream: true }))
    }
  },
}
