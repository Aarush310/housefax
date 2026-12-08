import { useEffect, useState } from 'react'
import ProjectLinks from './components/ProjectLinks'
import { ArrowUpRight, Plus } from 'lucide-react'
import SearchBar from './components/SearchBar'
import { Logo } from './App'
import { api, type Sample } from './lib/api'

const goToApp = (label: string, lat: number, lng: number) => {
  window.location.href = `/app?lat=${lat.toFixed(5)}&lng=${lng.toFixed(5)}&q=${encodeURIComponent(label)}`
}

const FACTS = [
  {
    text: 'About 50,000 Irish households already sit in zones with a high likelihood of flooding. Climate projections push that past 78,000 by 2100.',
    source: 'Central Bank of Ireland',
    href: 'https://edit.centralbank.ie/publication/research-publications/staff-insights/household-exposure-to-flooding',
  },
  {
    text: 'After Storm Babet in 2023, most of the flooded homes in Midleton could not get flood cover from insurers.',
    source: 'Irish Examiner',
    href: 'https://www.irishexaminer.com/news/munster/arid-41255002.html',
  },
  {
    text: "Official flood maps show areas, not individual properties, so a buyer can't tell whether a particular house is affected.",
    source: 'OPW, Dáil answer, Feb 2024',
    href: 'https://www.oireachtas.ie/en/debates/question/2024-02-07/127/',
  },
]

const FAQ = [
  ['Is a HouseFax score a guarantee?', 'No. It shows what satellites actually saw on each pass. That is strong evidence, but only an insurer can tell you whether a home can be covered. Use HouseFax to know which questions to ask.'],
  ['Where does it work today?', 'Along the River Shannon from Athlone to Shannonbridge, using NISAR radar from June to October 2026. Outside that area we show no score rather than a falsely reassuring one.'],
  ["Why radar and not satellite photos?", "Floods in Ireland come with cloud. Ordinary satellite cameras can't see through it, but radar can, day or night, and standing water shows up clearly."],
  ['How is this different from floodinfo.ie?', 'floodinfo.ie models where flooding could happen. HouseFax shows what was observed around one address, pass by pass, and turns it into questions you can ask. Use both.'],
  ['Is it free?', 'Yes, for renters and buyers. Brokers and councils can download reports and area heatmaps.'],
]

export default function Landing() {
  const [samples, setSamples] = useState<Sample[]>([])
  useEffect(() => { api.meta().then((m) => setSamples(m.samples)).catch(() => {}) }, [])

  return (
    <div className="min-h-dvh overflow-x-clip bg-paper text-ink">
      {/* Nav */}
      <header className="mx-auto flex max-w-[1180px] items-center justify-between px-5 py-5 md:px-8">
        <Logo />
        <nav className="hidden items-center gap-7 text-[14.5px] font-medium text-ink-2 md:flex">
          <a href="#how" className="hover:text-ink">How it works</a>
          <a href="#data" className="hover:text-ink">The data</a>
          <a href="#who" className="hover:text-ink">Who it's for</a>
          <a href="#faq" className="hover:text-ink">FAQ</a>
          <span className="h-4 w-px bg-line" aria-hidden="true" />
          <ProjectLinks />
        </nav>
        <a href="/app" className="rounded-xl bg-ink px-4 py-2.5 text-[14px] font-semibold text-paper hover:bg-deep">Open the map</a>
      </header>
      <div className="-mt-2 flex items-center gap-2 px-4 md:hidden"><ProjectLinks compact /></div>

      {/* Hero */}
      <section className="mx-auto grid max-w-[1180px] grid-cols-1 items-center gap-10 px-5 pb-16 pt-6 md:grid-cols-[1.05fr_.95fr] md:gap-14 md:px-8 md:pb-24 md:pt-10">
        <div className="min-w-0">
          <h1 className="text-[44px] font-black leading-[1.02] tracking-[-0.025em] text-ink sm:text-[58px] md:text-[68px]">
            See what the satellites saw before you sign.
          </h1>
          <p className="mt-6 max-w-[34rem] text-[18px] leading-[1.6] text-ink-2">
            HouseFax checks any Irish home against NASA radar that sees through cloud, so you know whether the street has flooded before you rent or buy it.
          </p>
          <div className="mt-8 max-w-[36rem]">
            <SearchBar size="hero" samples={samples} onSelect={goToApp} />
            <p className="mt-3 text-[13.5px] text-ink-3">
              Free, no account. Try{' '}
              <button className="font-semibold text-ink underline decoration-line-2 underline-offset-4 hover:decoration-ink" onClick={() => goToApp('Riverside, Athlone', 53.4182, -7.9447)}>Riverside, Athlone</button>
              {' '}or{' '}
              <button className="font-semibold text-ink underline decoration-line-2 underline-offset-4 hover:decoration-ink" onClick={() => goToApp('Callows farmhouse, Clonmacnoise', 53.3268, -7.9806)}>a Callows farmhouse</button>.
            </p>
          </div>
        </div>

        <figure className="relative mx-auto w-full min-w-0 max-w-[460px] md:max-w-none">
          <div className="relative overflow-hidden rounded-[28px] border border-line bg-[#e9ede9] shadow-[0_30px_80px_-30px_rgba(11,61,122,.45)]">
            <picture>
              <source srcSet="/hero-radar.webp" type="image/webp" />
              <img src="/hero-radar.jpg" alt="NISAR radar image of the River Shannon from Lough Ree to Clonmacnoise, with standing water shown in blue" className="radar-scan block aspect-[613/965] w-full object-cover" />
            </picture>
            <span aria-hidden className="radar-line pointer-events-none absolute inset-x-0 h-[3px] bg-water shadow-[0_0_24px_6px_rgba(30,111,217,.55)]" />
            <div className="absolute left-[31%] top-[83%] -translate-x-1/2 -translate-y-1/2">
              <span className="ping-soft absolute inset-0 rounded-full bg-white/70" />
              <span className="relative block h-4 w-4 rounded-full border-[3px] border-white bg-ink" />
            </div>
            <div className="fade-in absolute left-[31%] top-[83%] ml-4 -translate-y-[130%] rounded-xl bg-surface px-3 py-2 text-[12.5px] shadow-lg" style={{ animationDelay: '2s' }}>
              <p className="font-semibold text-ink">Standing water detected</p>
              <p className="text-ink-3">Shannon Callows, 29 Oct 2026</p>
            </div>
            <div className="absolute left-4 top-4 rounded-lg bg-surface/90 px-2.5 py-1.5 text-[12px] font-semibold text-ink backdrop-blur">Lough Ree</div>
            <div className="absolute left-[60%] top-[27%] rounded-lg bg-surface/90 px-2.5 py-1.5 text-[12px] font-semibold text-ink backdrop-blur">Athlone</div>
          </div>
          <figcaption className="mt-3 text-[13px] leading-relaxed text-ink-3">
            Real NASA-ISRO NISAR radar of the River Shannon, 29 October 2026. Blue marks standing water the radar detected through cloud.
          </figcaption>
        </figure>
      </section>

      {/* Problem */}
      <section className="border-y border-line bg-surface">
        <div className="mx-auto max-w-[1180px] px-5 py-16 md:px-8 md:py-24">
          <div className="grid grid-cols-1 gap-10 md:grid-cols-[.9fr_1.1fr] md:gap-16">
            <div>
              <h2 className="text-[34px] font-extrabold leading-[1.08] tracking-tight md:text-[44px]">One flood can make a home uninsurable.</h2>
              <p className="mt-5 max-w-[34rem] text-[17px] leading-[1.65] text-ink-2">
                Insurers cover risks that are uncertain. Once a home has flooded, the next flood isn't uncertain any more, so flood cover gets withdrawn, premiums climb or the home can't be insured at all. Without insurance it's hard to get a mortgage on it, and hard to sell. Buyers and renters usually find out after they've signed.
              </p>
            </div>
            <blockquote className="self-center border-l-4 border-water pl-6">
              <p className="text-[28px] font-bold leading-[1.25] tracking-tight text-ink md:text-[34px]">"If we flood again, we're homeless."</p>
              <footer className="mt-3 text-[14px] text-ink-3">
                Midleton homeowners after Storm Babet,{' '}
                <a className="underline underline-offset-4 hover:text-ink" href="https://www.irishtimes.com/environment/climate-crisis/2025/03/30/if-we-flood-again-were-homeless-midleton-homeowners-in-crisis-without-flood-insurance-after-storms" target="_blank" rel="noreferrer">The Irish Times, March 2025</a>
              </footer>
            </blockquote>
          </div>
          <ul className="mt-14 grid gap-8 border-t border-line pt-8 md:grid-cols-3 md:gap-10">
            {FACTS.map((f) => (
              <li key={f.source}>
                <p className="text-[16px] leading-[1.6] text-ink">{f.text}</p>
                <a href={f.href} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-[13px] font-semibold text-ink-3 hover:text-water">
                  {f.source} <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="mx-auto max-w-[1180px] scroll-mt-6 px-5 py-16 md:px-8 md:py-24">
        <div className="grid grid-cols-1 gap-12 md:grid-cols-[.8fr_1.2fr] md:items-center md:gap-16">
          <div>
            <h2 className="text-[34px] font-extrabold leading-[1.08] tracking-tight md:text-[44px]">A background check in ten seconds.</h2>
            <ol className="mt-8 space-y-7">
              {[
                ['Search the address', 'Type an address or Eircode, or tap any spot on the map.'],
                ['We check what was seen', 'Every NISAR radar pass around the home, and 25 years of NASA fire detections within 5 km.'],
                ['Get the evidence', 'A score out of 100, the dates water was seen, and the questions to ask before you sign.'],
              ].map(([t, d], i) => (
                <li key={t} className="flex gap-5">
                  <span className="tnum grid h-10 w-10 shrink-0 place-items-center rounded-full border-2 border-ink text-[16px] font-extrabold">{i + 1}</span>
                  <div>
                    <p className="text-[18px] font-bold text-ink">{t}</p>
                    <p className="mt-1 text-[15.5px] leading-relaxed text-ink-2">{d}</p>
                  </div>
                </li>
              ))}
            </ol>
            <a href="/app" className="mt-9 inline-flex rounded-xl bg-ink px-5 py-3 text-[15px] font-semibold text-paper hover:bg-deep">Check a home</a>
          </div>
          <div className="overflow-hidden rounded-[22px] border border-line bg-surface shadow-[0_30px_80px_-35px_rgba(19,35,31,.5)]">
            <div className="flex items-center gap-1.5 border-b border-line px-4 py-3">
              <i className="h-2.5 w-2.5 rounded-full bg-line-2" /><i className="h-2.5 w-2.5 rounded-full bg-line-2" /><i className="h-2.5 w-2.5 rounded-full bg-line-2" />
              <span className="ml-3 text-[12.5px] text-ink-3">housefax.ie/app</span>
            </div>
            <img src="/app-shot.png" alt="The HouseFax map: a home near the Shannon Callows with a score of 30 out of 100 and a flood timeline" className="block w-full" loading="lazy" />
          </div>
        </div>
      </section>

      {/* Data */}
      <section id="data" className="scroll-mt-6 bg-ink text-paper">
        <div className="mx-auto max-w-[1180px] px-5 py-16 md:px-8 md:py-24">
          <h2 className="max-w-[44rem] text-[34px] font-extrabold leading-[1.08] tracking-tight md:text-[44px]">Built on NASA data you can check yourself.</h2>
          <div className="mt-12 grid gap-12 md:grid-cols-3 md:gap-10">
            <div>
              <p className="text-[19px] font-bold">Radar that ignores the weather</p>
              <p className="mt-3 text-[15.5px] leading-[1.65] text-paper/75">
                NISAR, a joint NASA and Indian Space Research Organisation satellite, images the ground with L-band radar every few days. It sees through cloud and at night, and calm water shows up dark. We turn each pass into a wet-or-dry record for every 150 m square.
              </p>
            </div>
            <div>
              <p className="text-[19px] font-bold">Twenty-five years of fire records</p>
              <p className="mt-3 text-[15.5px] leading-[1.65] text-paper/75">
                NASA FIRMS logs every fire the MODIS and VIIRS satellites have detected since 2000. We merge the two sensors into one consistent record so the same fire is never counted twice.
              </p>
            </div>
            <div>
              <p className="text-[19px] font-bold">Honest about the limits</p>
              <ul className="mt-3 space-y-2 text-[15.5px] leading-[1.6] text-paper/75">
                <li>Shows what was seen, not what will happen.</li>
                <li>Water hidden under grass or trees can be missed.</li>
                <li>NISAR's public record starts in June 2026.</li>
                <li>Always check floodinfo.ie and ask an insurer.</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Who */}
      <section id="who" className="mx-auto max-w-[1180px] scroll-mt-6 px-5 py-16 md:px-8 md:py-24">
        <h2 className="text-[34px] font-extrabold leading-[1.08] tracking-tight md:text-[44px]">Who it's for</h2>
        <div className="mt-10 grid gap-x-10 gap-y-8 border-t border-line pt-8 md:grid-cols-3">
          {[
            ['Renters and buyers', "Know a street's flood record before the viewing, and walk in with the right questions."],
            ['Brokers and solicitors', 'Attach a dated satellite report to a purchase file in one click.'],
            ['Councils', 'See where water sits pass by pass across the county, without waiting for complaints.'],
          ].map(([t, d]) => (
            <div key={t}>
              <p className="text-[19px] font-bold text-ink">{t}</p>
              <p className="mt-2 text-[15.5px] leading-relaxed text-ink-2">{d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-6 border-t border-line bg-surface">
        <div className="mx-auto grid max-w-[1180px] grid-cols-1 gap-10 px-5 py-16 md:grid-cols-[.8fr_1.2fr] md:px-8 md:py-24">
          <h2 className="text-[34px] font-extrabold leading-[1.08] tracking-tight md:text-[44px]">Questions</h2>
          <div className="divide-y divide-line border-y border-line">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-6 text-[17px] font-semibold text-ink">
                  {q}<Plus className="h-5 w-5 shrink-0 text-ink-3 transition-transform group-open:rotate-45" />
                </summary>
                <p className="mt-3 max-w-[40rem] text-[15.5px] leading-[1.65] text-ink-2">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* CTA + footer */}
      <section className="bg-water text-white">
        <div className="mx-auto flex max-w-[1180px] flex-col items-start justify-between gap-6 px-5 py-14 md:flex-row md:items-center md:px-8">
          <p className="max-w-[36rem] text-[30px] font-extrabold leading-[1.1] tracking-tight md:text-[38px]">Check the home before it checks your bank balance.</p>
          <a href="/app" className="rounded-xl bg-white px-6 py-3.5 text-[16px] font-bold text-deep hover:bg-paper">Check a home</a>
        </div>
      </section>
      <footer className="mx-auto flex max-w-[1180px] flex-col gap-3 px-5 py-8 text-[13px] text-ink-3 md:flex-row md:items-center md:justify-between md:px-8">
        <p>Built at NASA Space Apps Challenge 2026, Athlone.</p>
        <p>Data from NASA-ISRO NISAR (via ASF DAAC) and NASA FIRMS. Not affiliated with NASA.</p>
      </footer>
    </div>
  )
}
