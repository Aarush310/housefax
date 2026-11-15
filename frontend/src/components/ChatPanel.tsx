import type React from 'react'
import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Bot, Loader2, Square, X } from 'lucide-react'
import { riverApi, type ChatMsg, type ChatStatus } from '../lib/api'

interface Place { label: string; lat: number; lng: number }

const SUGGESTIONS_HOME = ['Is this home safe to rent?', 'What should I ask the landlord?', 'Is the Shannon rising right now?', 'Why did it get this score?']
const SUGGESTIONS_NONE = ['Is the Shannon rising right now?', 'How does HouseFax work?', 'Can a flooded home lose its insurance?']

/** Renders the model's plain text with light formatting: paragraphs and "- " / "1." bullet lists. */
const BULLET = /^\s*([-*•]|\d+[.)])\s+/
function Answer({ text }: { text: string }) {
  const out: React.ReactNode[] = []
  let para: string[] = [], items: string[] = []
  const flush = () => {
    if (para.length) out.push(<p key={out.length}>{para.join(' ').replace(/\*\*/g, '')}</p>)
    if (items.length) out.push(<ul key={out.length} className="list-disc space-y-1 pl-5">{items.map((t, j) => <li key={j}>{t.replace(/\*\*/g, '')}</li>)}</ul>)
    para = []; items = []
  }
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line) { flush(); continue }
    if (BULLET.test(line)) { if (para.length) { const p = para; para = []; out.push(<p key={out.length}>{p.join(' ').replace(/\*\*/g, '')}</p>) } items.push(line.replace(BULLET, '')) }
    else { if (items.length) flush(); para.push(line) }
  }
  flush()
  return <div className="space-y-2">{out}</div>
}

export default function ChatPanel({ place, onClose }: { place: Place | null; onClose: () => void }) {
  const [msgs, setMsgs] = useState<ChatMsg[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<ChatStatus | null>(null)
  const abort = useRef<AbortController | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => { riverApi.chatStatus().then(setStatus).catch(() => setStatus(null)) }, [])
  useEffect(() => { scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' }) }, [msgs])
  useEffect(() => { inputRef.current?.focus() }, [])
  // A new home starts a new conversation.
  useEffect(() => { setMsgs([]) }, [place?.lat, place?.lng])

  const send = async (text: string) => {
    const q = text.trim()
    if (!q || busy) return
    const history: ChatMsg[] = [...msgs, { role: 'user', content: q }]
    setMsgs([...history, { role: 'assistant', content: '' }])
    setInput(''); setBusy(true)
    abort.current = new AbortController()
    try {
      await riverApi.chat(history, place, (chunk) => {
        setMsgs((m) => { const c = [...m]; c[c.length - 1] = { role: 'assistant', content: c[c.length - 1].content + chunk }; return c })
      }, abort.current.signal)
    } catch (e) {
      if ((e as Error).name !== 'AbortError') {
        setMsgs((m) => { const c = [...m]; c[c.length - 1] = { role: 'assistant', content: "I couldn't reach the HouseFax server. Check that ./start.sh is running." }; return c })
      }
    } finally { setBusy(false); abort.current = null }
  }

  const statusLine = !status ? 'Checking local AI…'
    : !status.running ? 'Answers come only from HouseFax’s satellite records and the live river gauge.'
    : !status.installed ? `Run "ollama pull ${status.model}" in Terminal to enable full answers.`
    : `Runs privately on this computer (${status.model}). Answers use HouseFax data only.`

  const suggestions = place ? SUGGESTIONS_HOME : SUGGESTIONS_NONE

  return (
    <div className="panel fade-in fixed inset-0 z-50 flex flex-col bg-surface md:inset-auto md:bottom-5 md:right-5 md:h-[600px] md:max-h-[calc(100dvh-40px)] md:w-[400px] md:rounded-2xl"
      role="dialog" aria-label="Ask HouseFax">
      <header className="flex items-center justify-between border-b border-line px-4 py-3 pt-[max(12px,env(safe-area-inset-top))] md:pt-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[15.5px] font-bold text-ink"><Bot className="h-[18px] w-[18px] text-water" /> Ask HouseFax</p>
          <p className="truncate text-[12.5px] text-ink-3">{place ? `About ${place.label}` : 'No home selected yet'}</p>
        </div>
        <button onClick={onClose} className="grid h-9 w-9 place-items-center rounded-xl text-ink-2 hover:bg-paper hover:text-ink" aria-label="Close chat"><X className="h-5 w-5" /></button>
      </header>

      <div ref={scroller} className="scroll-thin min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4" aria-live="polite">
        {msgs.length === 0 && (
          <div>
            <p className="text-[14.5px] leading-relaxed text-ink-2">
              Ask anything about {place ? 'this home, its flood record' : 'flood risk'} or the river right now. I only use satellite records, the live Shannon gauge and how HouseFax works, so I won't guess.
            </p>
            <div className="mt-4 flex flex-col items-start gap-2">
              {suggestions.map((s) => (
                <button key={s} onClick={() => send(s)} className="rounded-xl border border-line-2 px-3.5 py-2 text-left text-[14px] font-medium text-ink hover:border-water hover:text-deep">{s}</button>
              ))}
            </div>
          </div>
        )}
        {msgs.map((m, i) => m.role === 'user' ? (
          <div key={i} className="ml-10 rounded-2xl rounded-br-md bg-ink px-3.5 py-2.5 text-[14.5px] leading-relaxed text-paper">{m.content}</div>
        ) : (
          <div key={i} className="mr-6 text-[14.5px] leading-relaxed text-ink">
            {m.content ? <Answer text={m.content} /> : <span className="inline-flex items-center gap-2 text-ink-3"><Loader2 className="h-4 w-4 animate-spin" /> Checking the records…</span>}
          </div>
        ))}
      </div>

      <form onSubmit={(e) => { e.preventDefault(); send(input) }} className="border-t border-line px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-3">
        <div className="flex items-end gap-2 rounded-2xl border border-line-2 bg-surface px-3 py-2 focus-within:border-ink/40">
          <textarea ref={inputRef} value={input} rows={1} onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input) } }}
            placeholder={place ? 'Ask about this home…' : 'Ask about flood risk or the river…'}
            className="max-h-32 min-h-[24px] flex-1 resize-none bg-transparent py-1 text-[15px] text-ink placeholder:text-ink-3 focus:outline-none" aria-label="Your question" />
          {busy ? (
            <button type="button" onClick={() => abort.current?.abort()} className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-paper text-ink" aria-label="Stop answering"><Square className="h-4 w-4" /></button>
          ) : (
            <button type="submit" disabled={!input.trim()} className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-ink text-paper disabled:opacity-30" aria-label="Send"><ArrowUp className="h-4 w-4" /></button>
          )}
        </div>
        <p className="mt-2 px-1 text-[11.5px] leading-snug text-ink-3">{statusLine}</p>
      </form>
    </div>
  )
}
