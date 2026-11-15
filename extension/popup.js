const $ = s => document.querySelector(s)
const DEFAULT = 'https://housefax-three.vercel.app'

async function refresh() {
  const { apiBase } = await chrome.storage.sync.get('apiBase')
  const base = (apiBase || DEFAULT).replace(/\/+$/, '')
  $('#base').value = base
  $('#open').href = `${base}/app`
  const st = $('#status'), title = st.querySelector('b'), sub = st.querySelector('p')
  st.className = 'status'; title.textContent = 'Checking HouseFax…'; sub.textContent = ''
  const res = await new Promise(r => chrome.runtime.sendMessage({ type: 'meta' }, r))
  if (!res?.ok) {
    st.classList.add('bad'); title.textContent = "HouseFax isn't running"
    sub.textContent = `Nothing answered at ${base}. Start it with ./start.sh.`
    return
  }
  const m = res.data
  st.classList.add('ok'); title.textContent = m.mode === 'live' ? 'Live NASA satellite data' : 'Connected'
  const n = (m.dates || []).length
  sub.textContent = `${n} NISAR radar passes${n ? ` (${m.dates[0]} to ${m.dates[n - 1]})` : ''}. Area: ${m.aoi?.name || 'Shannon pilot'}.`
}

$('#save').addEventListener('click', async () => {
  const v = $('#base').value.trim().replace(/\/+$/, '')
  if (!/^https?:\/\//.test(v)) { $('#base').focus(); return }
  const origin = new URL(v).origin + '/*'
  if (!origin.startsWith('http://localhost') && !origin.startsWith('http://127.0.0.1')) {
    const granted = await chrome.permissions.request({ origins: [origin] })
    if (!granted) return
  }
  await chrome.storage.sync.set({ apiBase: v })
  chrome.runtime.sendMessage({ type: 'clearCache' })
  refresh()
})
refresh()
