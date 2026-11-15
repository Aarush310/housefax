// HouseFax service worker: talks to the HouseFax API so the Daft page never has to.
const DEFAULT_BASE = 'https://housefax-three.vercel.app'
const cache = new Map() // "lat,lng" -> { at, data }
const TTL = 30 * 60 * 1000
let active = 0
const queue = []

async function base() {
  const { apiBase } = await chrome.storage.sync.get('apiBase')
  return (apiBase || DEFAULT_BASE).replace(/\/+$/, '')
}

function slot(fn) {
  return new Promise((resolve, reject) => {
    const run = async () => {
      active++
      try { resolve(await fn()) } catch (e) { reject(e) } finally { active--; queue.shift()?.() }
    }
    active < 4 ? run() : queue.push(run)
  })
}

async function check(lat, lng) {
  const key = `${lat.toFixed(5)},${lng.toFixed(5)}`
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < TTL) return hit.data
  const b = await base()
  const data = await slot(async () => {
    const r = await fetch(`${b}/api/check?lat=${lat}&lng=${lng}`)
    if (!r.ok) throw new Error(`HouseFax answered ${r.status}`)
    return r.json()
  })
  cache.set(key, { at: Date.now(), data })
  return data
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg.type === 'check') {
    check(msg.lat, msg.lng)
      .then(async data => reply({ ok: true, data, base: await base() }))
      .catch(async e => reply({ ok: false, error: String(e.message || e), base: await base() }))
    return true
  }
  if (msg.type === 'meta') {
    base().then(b => fetch(`${b}/api/meta`).then(r => r.json()))
      .then(async data => reply({ ok: true, data, base: await base() }))
      .catch(async e => reply({ ok: false, error: String(e.message || e), base: await base() }))
    return true
  }
  if (msg.type === 'clearCache') { cache.clear(); reply({ ok: true }) }
})
