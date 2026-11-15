// HouseFax on Daft.ie: a satellite flood & fire check on every listing.
// Daft puts each listing's exact coordinates in the page's __NEXT_DATA__ JSON ("point"),
// so we never have to guess from the address.
(() => {
  if (window.__houseFaxLoaded) return
  window.__houseFaxLoaded = true

  const C = {
    paper: '#f5f7f4', ink: '#13231f', ink2: '#4b5c56', ink3: '#7d8b86', line: '#dde3df',
    water: '#1e6fd9', deep: '#0b3d7a', mist: '#e7f0fb', good: '#23855a', warn: '#b97c0c', bad: '#c8412f', fire: '#e2622b',
  }
  const GRADE = { A: C.good, B: C.good, C: C.warn, D: C.bad, E: C.bad }
  const LEVEL = { high: C.bad, medium: C.warn, low: C.water, none: C.good, unknown: C.ink3 }

  // Font for our widgets (declared on the page so shadow roots can use it).
  const font = document.createElement('style')
  font.textContent = `@font-face{font-family:"HF Grotesk";font-weight:400 900;font-display:swap;src:url(${chrome.runtime.getURL('fonts/schibsted-grotesk-latin-wght-normal.woff2')}) format("woff2")}`
  document.documentElement.appendChild(font)

  const ask = msg => new Promise(res => chrome.runtime.sendMessage(msg, res))
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

  // ---------- page data (works across Daft's client-side navigation) ----------
  const listings = new Map() // id -> { lat, lng, title }
  let lastFetchedPath = null

  function absorb(pp) {
    if (!pp) return
    const add = l => {
      const c = l?.point?.coordinates
      if (l?.id && Array.isArray(c)) listings.set(String(l.id), { lng: +c[0], lat: +c[1], title: l.title || l.seoTitle || '' })
    }
    add(pp.listing)
    for (const x of pp.listings || []) add(x.listing || x)
    for (const x of pp.showcaseListings || []) add(x.listing || x)
  }

  function readInline() {
    try { absorb(JSON.parse(document.getElementById('__NEXT_DATA__').textContent).props.pageProps) } catch {}
  }

  async function refetchPage() {
    if (lastFetchedPath === location.href) return
    lastFetchedPath = location.href
    try {
      const html = await (await fetch(location.href, { credentials: 'include' })).text()
      const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)
      if (m) absorb(JSON.parse(m[1]).props.pageProps)
    } catch {}
  }

  async function find(id) {
    if (!listings.has(id)) readInline()
    if (!listings.has(id)) await refetchPage()
    return listings.get(id)
  }

  // ---------- shared styles ----------
  const CSS = `
    :host{all:initial}
    *{box-sizing:border-box;margin:0;padding:0}
    .hf{font-family:"HF Grotesk",ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:${C.ink};-webkit-font-smoothing:antialiased}
    a{color:inherit}
    .tnum{font-variant-numeric:tabular-nums}
  `

  // ---------- listing page panel ----------
  function panelHTML(state) {
    const head = `
      <div class="top">
        <div class="brand"><span class="mark" aria-hidden="true"></span>HouseFax</div>
        <div class="tag">Satellite background check</div>
      </div>`
    if (state.kind === 'loading') return `${head}<div class="body"><div class="skel w60"></div><div class="skel w90"></div><div class="skel w80"></div></div>`
    if (state.kind === 'error') return `${head}<div class="body"><p class="lead">HouseFax isn't running.</p>
      <p class="muted">The extension looks for it at <b>${esc(state.base)}</b>. Start it with <code>./start.sh</code>, then reload this page.</p></div>`
    const r = state.data, o = state.open
    if (r.score == null) return `${head}<div class="body"><p class="lead">No satellite record here yet.</p>
      <p class="muted">HouseFax covers the River Shannon from Athlone to Shannonbridge for now. This home is outside that area.</p>
      <div class="actions"><a class="btn ghost" target="_blank" rel="noopener" href="${o.map}">Open HouseFax map</a></div></div>`
    const g = GRADE[r.grade] || C.ink3
    const row = (name, part) => `
      <div class="row">
        <span class="dot" style="background:${LEVEL[part.level] || C.ink3}"></span>
        <div><p class="rname">${name}</p><p class="rhead">${esc(part.headline)}</p><p class="rdet">${esc(part.detail)}</p></div>
      </div>`
    const q = (r.questions || []).slice(0, 2).map(x => `<li>${esc(x)}</li>`).join('')
    return `${head}
      <div class="body">
        <div class="score">
          <div class="num tnum" style="color:${g}">${r.score}</div>
          <div><span class="grade" style="background:${g}">${esc(r.grade)}</span><p class="label">${esc(r.label)}</p>
          <p class="muted small">out of 100, from NASA radar and fire satellites</p></div>
        </div>
        ${row('Flooding', r.flood)}
        ${row('Fire', r.fire)}
        ${q ? `<div class="ask"><p class="rname">Ask the agent</p><ul>${q}</ul></div>` : ''}
        <div class="actions">
          <a class="btn" target="_blank" rel="noopener" href="${o.report}">Full report</a>
          <a class="btn ghost" target="_blank" rel="noopener" href="${o.map}">See it on the map</a>
        </div>
        <p class="src">Sources: ${esc((r.sources || []).join('; '))}</p>
      </div>`
  }

  const PANEL_CSS = CSS + `
    .card{margin:16px 0;border:1px solid ${C.line};border-radius:14px;background:#fff;overflow:hidden}
    .top{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:11px 16px;background:${C.ink};color:#fff}
    .brand{display:flex;align-items:center;gap:8px;font-weight:800;font-size:15px;letter-spacing:-.01em}
    .mark{width:16px;height:16px;border-radius:5px;background:linear-gradient(135deg,${C.water},${C.deep});box-shadow:inset 0 0 0 2px rgba(255,255,255,.85)}
    .tag{font-size:12.5px;color:#c9d6d1}
    .body{padding:16px}
    .score{display:flex;align-items:center;gap:16px;margin-bottom:14px}
    .num{font-size:52px;font-weight:850;line-height:.9;letter-spacing:-.03em}
    .grade{display:inline-block;color:#fff;font-weight:800;font-size:13px;border-radius:6px;padding:2px 8px;margin-right:6px}
    .label{display:inline;font-weight:700;font-size:17px}
    .small{font-size:12.5px;margin-top:4px}
    .row{display:flex;gap:10px;padding:11px 0;border-top:1px solid ${C.line}}
    .dot{flex:none;width:9px;height:9px;border-radius:50%;margin-top:6px}
    .rname{font-size:12.5px;color:${C.ink3};font-weight:600}
    .rhead{font-size:15px;font-weight:700;margin-top:1px}
    .rdet{font-size:13.5px;color:${C.ink2};margin-top:2px;line-height:1.4}
    .ask{border-top:1px solid ${C.line};padding-top:11px}
    .ask ul{margin:4px 0 0 18px;font-size:13.5px;color:${C.ink2};line-height:1.45}
    .actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}
    .btn{display:inline-flex;align-items:center;height:38px;padding:0 16px;border-radius:10px;background:${C.water};color:#fff;font-weight:700;font-size:14px;text-decoration:none}
    .btn:hover{background:${C.deep}}
    .btn.ghost{background:${C.mist};color:${C.deep}}
    .btn.ghost:hover{background:#d6e6fa}
    .btn:focus-visible{outline:2px solid ${C.water};outline-offset:2px}
    .lead{font-weight:700;font-size:16px}
    .muted{color:${C.ink2};font-size:14px;line-height:1.45;margin-top:4px}
    code{font-family:ui-monospace,Menlo,monospace;font-size:12.5px;background:${C.paper};padding:1px 5px;border-radius:5px}
    .src{font-size:11.5px;color:${C.ink3};margin-top:12px;line-height:1.4}
    .skel{height:14px;border-radius:7px;background:${C.paper};margin:10px 0;animation:p 1.2s ease-in-out infinite}
    .w60{width:60%;height:40px}.w90{width:90%}.w80{width:80%}
    @keyframes p{50%{opacity:.5}}
    @media (prefers-reduced-motion:reduce){.skel{animation:none}}
  `

  function links(base, lat, lng, title) {
    const q = encodeURIComponent(title || '')
    return {
      report: `${base}/api/report?lat=${lat}&lng=${lng}&address=${q}`,
      map: `${base}/app?lat=${lat}&lng=${lng}&q=${q}`,
    }
  }

  let triedListing = null
  async function renderListing(id) {
    const anchor = document.querySelector('[data-testid="title-block"]') || document.querySelector('h1')
    if (!anchor) return
    let host = document.getElementById('housefax-panel')
    if (host?.dataset.id === id || triedListing === id) return
    triedListing = id
    host?.remove()
    host = document.createElement('div')
    host.id = 'housefax-panel'; host.dataset.id = id
    const root = host.attachShadow({ mode: 'open' })
    root.innerHTML = `<style>${PANEL_CSS}</style><section class="hf card" aria-label="HouseFax satellite check" aria-live="polite"></section>`
    const card = root.querySelector('.card')
    const block = anchor.closest('[data-testid="title-block"]') || anchor
    block.insertAdjacentElement('afterend', host)
    card.innerHTML = panelHTML({ kind: 'loading' })

    const l = await find(id)
    if (!l) { host.remove(); return }
    const res = await ask({ type: 'check', lat: l.lat, lng: l.lng })
    if (!document.contains(host)) return
    card.innerHTML = res?.ok
      ? panelHTML({ kind: 'ok', data: res.data, open: links(res.base, l.lat, l.lng, l.title) })
      : panelHTML({ kind: 'error', base: res?.base || 'http://localhost:8000' })
  }

  // ---------- search results: a small grade badge on each card ----------
  const BADGE_CSS = CSS + `
    .b{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 10px 0 4px;border-radius:999px;background:#fff;
       box-shadow:0 1px 2px rgba(19,35,31,.25);font-size:13px;font-weight:700;white-space:nowrap}
    .g{display:inline-grid;place-items:center;width:20px;height:20px;border-radius:50%;color:#fff;font-size:12px;font-weight:800}
    .s{color:${C.ink3};font-weight:600}
  `
  async function badge(card, id) {
    if (card.dataset.housefax === id) return // already handled (even if no badge was shown)
    card.dataset.housefax = id
    const host = document.createElement('div')
    host.className = 'housefax-badge'
    // Sit on the listing photo (featured cards have an agent banner across the top).
    const holder = card.querySelector('[data-testid="imageContainer"]') || card
    host.style.cssText = 'position:absolute;top:12px;left:12px;z-index:6;pointer-events:auto'
    if (getComputedStyle(holder).position === 'static') holder.style.position = 'relative'
    holder.appendChild(host)
    const l = await find(id)
    if (!l) { host.remove(); return }
    const res = await ask({ type: 'check', lat: l.lat, lng: l.lng })
    const r = res?.ok ? res.data : null
    if (!r || r.score == null) { host.remove(); return } // only label homes we have satellite records for
    const g = GRADE[r.grade] || C.ink3
    const root = host.attachShadow({ mode: 'open' })
    root.innerHTML = `<style>${BADGE_CSS}</style><span class="hf b" title="${esc(r.summary)}">
      <span class="g" style="background:${g}">${esc(r.grade)}</span>${esc(r.label)}<span class="s tnum">${r.score}</span></span>`
  }

  // ---------- route ----------
  function scan() {
    const m = location.pathname.match(/\/(?:for-sale|for-rent|share|new-home|holiday-home|commercial)[^/]*\/[^/]+\/(\d+)\/?$/) ||
              location.pathname.match(/\/(\d{5,})\/?$/)
    if (m) renderListing(m[1])
    else { document.getElementById('housefax-panel')?.remove(); triedListing = null }
    for (const card of document.querySelectorAll('li[data-testid^="result-"]')) {
      const id = card.getAttribute('data-testid').slice(7)
      if (/^\d+$/.test(id)) badge(card, id)
    }
  }

  let t = null, lastUrl = location.href
  new MutationObserver(() => {
    if (location.href !== lastUrl) { lastUrl = location.href }
    clearTimeout(t); t = setTimeout(scan, 250)
  }).observe(document.body, { childList: true, subtree: true })
  readInline()
  scan()
})()
