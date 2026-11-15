import { useState } from 'react'
import { Bot, Check, ChevronDown, Copy, Droplets, FileDown, Flame, Link2, Loader2, Sparkles } from 'lucide-react'
import RiverCard from './RiverCard'
import { api, fmtDate, fmtShort, LEVEL_STYLE, scoreColor, type CheckResult, type Level } from '../lib/api'

function ScoreDial({ score, grade }: { score: number | null; grade: string }) {
  const r = 52, c = 2 * Math.PI * r, pct = score === null ? 0 : score / 100
  const col = scoreColor(score)
  return (
    <div className="relative h-[132px] w-[132px] shrink-0">
      <svg viewBox="0 0 132 132" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx="66" cy="66" r={r} fill="none" stroke="#e6ebe8" strokeWidth="10" />
        <circle cx="66" cy="66" r={r} fill="none" stroke={col} strokeWidth="10" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - pct)} style={{ transition: 'stroke-dashoffset 1s cubic-bezier(.2,.8,.2,1)' }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <div className="tnum text-[44px] font-extrabold leading-none tracking-tight" style={{ color: col }}>{score ?? '–'}</div>
          <div className="mt-1 text-[12px] font-medium text-ink-3">out of 100</div>
        </div>
      </div>
      <div className="absolute -right-1 -top-1 grid h-9 w-9 place-items-center rounded-xl text-[17px] font-extrabold text-white shadow-md" style={{ background: col }} aria-label={`Grade ${grade}`}>{grade}</div>
    </div>
  )
}

function Level({ level }: { level: Level }) {
  const s = LEVEL_STYLE[level]
  return (
    <span className={`inline-flex items-center gap-1.5 text-[13px] font-semibold ${s.text}`}>
      <i className={`h-2 w-2 rounded-full ${s.dot}`} />{s.label}
    </span>
  )
}

function Timeline({ result, activeDate, onDate }: { result: CheckResult; activeDate: string | null; onDate: (d: string) => void }) {
  const tl = result.flood.raw.timeline ?? []
  if (!tl.length) return null
  const wet = tl.filter((t) => t.water).length
  return (
    <div className="mt-4">
      <div className="flex h-14 items-end gap-[3px]" role="list" aria-label="Water detected on each radar pass">
        {tl.map((t) => (
          <button key={t.date} role="listitem" onClick={() => onDate(t.date)}
            title={`${fmtDate(t.date)}: ${t.water ? 'water detected' : 'dry'}`}
            aria-label={`${fmtDate(t.date)}: ${t.water ? 'water detected' : 'dry'}`}
            className={`flex-1 rounded-[3px] transition-[height,background] ${t.water ? 'h-full bg-water hover:bg-deep' : 'h-2.5 bg-line-2 hover:bg-ink-3'} ${activeDate === t.date ? 'outline-2 outline-offset-2 outline-ink' : ''}`} />
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[12px] text-ink-3">
        <span>{fmtShort(tl[0].date)}</span>
        <span>Water within 150 m on {wet} of {tl.length} passes</span>
        <span>{fmtShort(tl[tl.length - 1].date)}</span>
      </div>
    </div>
  )
}

function Disclosure({ title, children, defaultOpen = false }: { title: string; children: React.ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <section className="border-t border-line">
      <button onClick={() => setOpen(!open)} className="flex w-full items-center justify-between py-4 text-left" aria-expanded={open}>
        <span className="text-[15px] font-semibold text-ink">{title}</span>
        <ChevronDown className={`h-4 w-4 text-ink-3 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="fade-in pb-5">{children}</div>}
    </section>
  )
}

export default function ResultPanel({ result, label, activeDate, onDate, onAsk }: {
  result: CheckResult; label: string; activeDate: string | null; onDate: (d: string) => void; onAsk: () => void
}) {
  const [copied, setCopied] = useState<'q' | 'link' | null>(null)
  const [ai, setAi] = useState<{ text: string; ai: boolean } | null>(null)
  const [aiBusy, setAiBusy] = useState(false)
  const { lat, lng } = result.location

  const copy = async (text: string, what: 'q' | 'link') => {
    try { await navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(null), 1600) } catch { /* clipboard unavailable */ }
  }
  const shareLink = `${location.origin}/app?lat=${lat.toFixed(5)}&lng=${lng.toFixed(5)}&q=${encodeURIComponent(label)}`
  const share = async () => {
    if (navigator.share) { try { await navigator.share({ title: 'HouseFax check', text: `${label}: HouseFax ${result.score ?? '–'}/100`, url: shareLink }); return } catch { /* cancelled */ } }
    copy(shareLink, 'link')
  }
  const explain = async () => {
    setAiBusy(true)
    try { setAi(await api.explain(result)) } catch { setAi({ text: result.summary, ai: false }) } finally { setAiBusy(false) }
  }

  return (
    <div className="fade-in">
      <header>
        <h2 className="text-[26px] font-bold leading-[1.15] tracking-tight text-ink">{label}</h2>
        <p className="tnum mt-1 text-[13px] text-ink-3">{lat.toFixed(5)}, {lng.toFixed(5)}</p>
      </header>

      <section className="mt-5 flex items-center gap-5">
        <ScoreDial score={result.score} grade={result.grade} />
        <div className="min-w-0">
          <p className="text-[22px] font-bold leading-tight" style={{ color: scoreColor(result.score) }}>{result.label}</p>
          <p className="mt-1.5 text-[14px] leading-relaxed text-ink-2">{ai?.text ?? result.summary}</p>
          <button onClick={explain} disabled={aiBusy} className="mt-2 inline-flex items-center gap-1.5 text-[13px] font-semibold text-water hover:text-deep disabled:opacity-60">
            {aiBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            {ai?.ai ? 'Rewritten by AI from these numbers' : 'Explain it in plain English'}
          </button>
        </div>
      </section>

      <div className="mt-5 grid grid-cols-2 gap-2">
        <a href={api.reportUrl(lat, lng, label)} target="_blank" rel="noreferrer"
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-ink px-4 py-3 text-[14px] font-semibold text-paper hover:bg-deep">
          <FileDown className="h-4 w-4" /> Download report
        </a>
        <button onClick={share} className="inline-flex items-center justify-center gap-2 rounded-xl border border-line-2 bg-surface px-4 py-3 text-[14px] font-semibold text-ink hover:border-ink/40">
          {copied === 'link' ? <Check className="h-4 w-4 text-good" /> : <Link2 className="h-4 w-4" />} {copied === 'link' ? 'Link copied' : 'Share'}
        </button>
      </div>

      <section className="mt-6 border-t border-line pt-5">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-[15px] font-semibold text-ink"><Droplets className="h-[18px] w-[18px] text-water" /> Flooding</h3>
          <Level level={result.flood.level} />
        </div>
        <p className="mt-2 text-[16px] font-medium leading-snug text-ink">{result.flood.headline}</p>
        <p className="mt-1 text-[13.5px] leading-relaxed text-ink-2">{result.flood.detail}</p>
        <Timeline result={result} activeDate={activeDate} onDate={onDate} />
        <p className="mt-2 text-[12px] text-ink-3">Source: NASA-ISRO NISAR radar, which sees through cloud.</p>
      </section>

      <section className="mt-5">
        <RiverCard />
      </section>

      <section className="mt-5 border-t border-line pt-5">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-[15px] font-semibold text-ink"><Flame className="h-[18px] w-[18px] text-fire" /> Fire</h3>
          <Level level={result.fire.level} />
        </div>
        <p className="mt-2 text-[16px] font-medium leading-snug text-ink">{result.fire.headline}</p>
        <p className="mt-1 text-[13.5px] leading-relaxed text-ink-2">{result.fire.detail}</p>
        <p className="mt-2 text-[12px] text-ink-3">Source: NASA FIRMS, MODIS and VIIRS satellites.</p>
      </section>

      <button onClick={onAsk} className="mt-6 flex w-full items-center gap-3 rounded-xl bg-mist px-4 py-3.5 text-left hover:bg-[#dbe8f9]">
        <Bot className="h-5 w-5 shrink-0 text-deep" />
        <span>
          <span className="block text-[15px] font-semibold text-deep">Ask about this home</span>
          <span className="block text-[13px] text-ink-2">Questions to ask, the river right now, what the score means</span>
        </span>
      </button>

      <div className="mt-4">
        <Disclosure title="Questions to ask the landlord or seller" defaultOpen>
          <ol className="space-y-2.5">
            {result.questions.map((q, i) => (
              <li key={q} className="flex gap-3 text-[14px] leading-relaxed text-ink">
                <span className="tnum mt-0.5 w-4 shrink-0 text-right font-semibold text-ink-3">{i + 1}</span>{q}
              </li>
            ))}
          </ol>
          <button onClick={() => copy(result.questions.map((q, i) => `${i + 1}. ${q}`).join('\n'), 'q')}
            className="mt-3 inline-flex items-center gap-1.5 text-[13px] font-semibold text-water hover:text-deep">
            {copied === 'q' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copied === 'q' ? 'Copied' : 'Copy questions'}
          </button>
        </Disclosure>
        <Disclosure title="How the score works">
          <ul className="space-y-2 text-[13.5px] leading-relaxed text-ink-2">
            <li>Every home starts at 100.</li>
            <li>Flooding takes off up to 70: water seen by radar at the spot, within 150 m, or within 500 m. River and lake channels are ignored, because they are always wet.</li>
            <li>Fire takes off up to 25: satellite fire detections within 5 km, more if within 1 km.</li>
            <li>Grades: A is 85 and over, B 70, C 50, D 30, E below 30.</li>
          </ul>
          <p className="mt-3 text-[12.5px] leading-relaxed text-ink-3">Satellites record what they saw on each pass; that is evidence, not a guarantee of future risk. Check floodinfo.ie and ask an insurer before you commit.</p>
          {result.sources.length > 0 && (
            <div className="mt-3 space-y-1 text-[12.5px] text-ink-3">
              {result.sources.map((s) => <p key={s}>{s}</p>)}
            </div>
          )}
        </Disclosure>
      </div>
    </div>
  )
}
