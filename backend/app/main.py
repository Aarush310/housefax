"""HouseFax API: a satellite background check for any home.

Run:  uvicorn app.main:app --reload --port 8000   (from backend/)
"""
from __future__ import annotations

import html
import os
from datetime import date
from pathlib import Path

import httpx
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles

from .chat import OLLAMA_MODEL, OLLAMA_URL, stream_answer
from .river import river_status
from .scoring import assess
from .store import Store

app = FastAPI(title="HouseFax API", version="1.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
STORE = Store.load()


def _data_stamp():
    from .store import DATA_DIR
    return tuple((DATA_DIR / n).stat().st_mtime if (DATA_DIR / n).exists() else 0
                 for n in ("meta.json", "flood_obs.csv", "fire_points.csv"))


_STAMP = _data_stamp()


@app.middleware("http")
async def _reload_data_when_changed(request, call_next):
    """Pick up new satellite data written by the etl/ scripts without a server restart."""
    global STORE, _STAMP
    if request.url.path.startswith("/api/"):
        stamp = _data_stamp()
        if stamp != _STAMP:
            STORE, _STAMP = Store.load(), stamp
    return await call_next(request)

SAMPLES = [
    {"label": "Riverside, Athlone", "lat": 53.4182, "lng": -7.9447},
    {"label": "Callows farmhouse, Clonmacnoise", "lat": 53.3268, "lng": -7.9806},
    {"label": "Athlone town, high ground", "lat": 53.4296, "lng": -7.9271},
    {"label": "Shannonbridge village", "lat": 53.2776, "lng": -8.0477},
]


@app.get("/api/meta")
def meta():
    return {
        "mode": STORE.meta.get("mode", "empty"),
        "flood_source": STORE.meta.get("flood_source"),
        "fire_source": STORE.meta.get("fire_source"),
        "aoi": STORE.meta.get("aoi"),
        "dates": STORE.dates,
        "samples": SAMPLES,
        "notes": STORE.meta.get("notes"),
    }


@app.get("/api/check")
def check(lat: float = Query(..., ge=-90, le=90), lng: float = Query(..., ge=-180, le=180)):
    result = assess(STORE.flood_at(lat, lng), STORE.fire_at(lat, lng))
    result["location"] = {"lat": lat, "lng": lng}
    result["mode"] = STORE.meta.get("mode", "empty")
    result["sources"] = [s for s in (STORE.meta.get("flood_source"), STORE.meta.get("fire_source")) if s]
    return result


@app.get("/api/heatmap")
def heatmap(layer: str = Query("flood", pattern="^(flood|fire|water)$"), date: str | None = None):
    if layer == "flood":
        return {"layer": layer, "date": date, "points": STORE.heat_flood(date)}
    if layer == "fire":
        return {"layer": layer, "points": STORE.heat_fire()}
    return {"layer": layer, "points": STORE.permanent_water()}


@app.get("/api/river")
def river():
    """Live River Shannon level at Athlone (OPW), cached for 15 minutes."""
    return river_status()


@app.post("/api/chat")
async def chat(payload: dict):
    """Ask HouseFax: streams a plain-text answer from the local Ollama model, grounded in our data only."""
    messages = payload.get("messages") or []
    place = payload.get("place")
    check_result = None
    if place and place.get("lat") is not None and place.get("lng") is not None:
        check_result = check(float(place["lat"]), float(place["lng"]))
    return StreamingResponse(stream_answer(messages, place, check_result, river_status()),
                             media_type="text/plain; charset=utf-8")


@app.get("/api/chat/status")
async def chat_status():
    """Is the local model reachable? Used to show 'Local AI on/off' in the chat panel."""
    try:
        async with httpx.AsyncClient(timeout=2) as c:
            tags = (await c.get(f"{OLLAMA_URL}/api/tags")).json().get("models", [])
        names = [m.get("name", "") for m in tags]
        installed = any(n.split(":")[0] == OLLAMA_MODEL.split(":")[0] for n in names)
        return {"running": True, "model": OLLAMA_MODEL, "installed": installed, "models": names[:10]}
    except Exception:
        return {"running": False, "model": OLLAMA_MODEL, "installed": False}


@app.post("/api/explain")
async def explain(payload: dict):
    """Optional: rewrite the summary with an LLM. Only the computed numbers are sent, so it cannot invent facts."""
    facts = {k: payload.get(k) for k in ("score", "label")}
    facts["flood"] = {k: payload.get("flood", {}).get(k) for k in ("level", "headline", "detail")}
    facts["fire"] = {k: payload.get("fire", {}).get(k) for k in ("level", "headline", "detail")}
    prompt = ("You explain a home's satellite flood and fire check to a renter in Ireland. "
              "Use ONLY these facts, add no numbers of your own, 3 short sentences, friendly and plain:\n" + str(facts))
    if key := os.getenv("ANTHROPIC_API_KEY"):
        async with httpx.AsyncClient(timeout=20) as c:
            r = await c.post("https://api.anthropic.com/v1/messages",
                             headers={"x-api-key": key, "anthropic-version": "2023-06-01"},
                             json={"model": os.getenv("ANTHROPIC_MODEL", "claude-sonnet-5-5"), "max_tokens": 200,
                                   "messages": [{"role": "user", "content": prompt}]})
            r.raise_for_status()
            return {"text": r.json()["content"][0]["text"], "ai": True}
    if key := os.getenv("GROQ_API_KEY"):
        async with httpx.AsyncClient(timeout=20) as c:
            r = await c.post("https://api.groq.com/openai/v1/chat/completions",
                             headers={"Authorization": f"Bearer {key}"},
                             json={"model": os.getenv("GROQ_MODEL", "llama-3.3-70b-versatile"),
                                   "messages": [{"role": "user", "content": prompt}]})
            r.raise_for_status()
            return {"text": r.json()["choices"][0]["message"]["content"], "ai": True}
    return {"text": payload.get("summary", ""), "ai": False}


@app.get("/api/report", response_class=HTMLResponse)
def report(lat: float, lng: float, address: str = ""):
    r = check(lat, lng)
    e = html.escape
    demo = ('<div class="demo">DEMO DATA: illustrative values, not real satellite results. '
            'Run the etl/ scripts to load real NISAR and FIRMS data.</div>') if r["mode"] == "demo" else ""
    qs = "".join(f"<li>{e(q)}</li>" for q in r["questions"])
    src = "".join(f"<li>{e(s)}</li>" for s in r["sources"])
    timeline = r["flood"]["raw"].get("timeline", [])
    bars = "".join(f'<span class="b {"w" if t["water"] else ""}" title="{e(t["date"])}"></span>' for t in timeline)
    return f"""<!doctype html><html><head><meta charset="utf-8"><title>HouseFax report</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
body{{font-family:Inter,system-ui,sans-serif;max-width:760px;margin:32px auto;padding:0 20px;color:#0f172a}}
h1{{font-size:26px;margin:0}} .muted{{color:#64748b}} .score{{font-size:56px;font-weight:800}}
.card{{border:1px solid #e2e8f0;border-radius:14px;padding:16px 18px;margin:14px 0}}
.lvl{{display:inline-block;padding:2px 10px;border-radius:99px;font-size:12px;font-weight:700;text-transform:uppercase;background:#f1f5f9}}
.high{{background:#fee2e2;color:#991b1b}} .medium{{background:#fef3c7;color:#92400e}} .low{{background:#e0f2fe;color:#075985}} .none{{background:#dcfce7;color:#166534}}
.demo{{background:#fef3c7;border:1px solid #f59e0b;padding:10px 14px;border-radius:10px;font-weight:600}}
.tl{{display:flex;gap:2px;height:28px;align-items:end}} .b{{flex:1;height:8px;background:#e2e8f0;border-radius:2px}} .b.w{{height:28px;background:#0ea5e9}}
@media print{{button{{display:none}}}}
</style></head><body>
{demo}
<p class="muted">HouseFax satellite background check · {date.today().isoformat()}</p>
<h1>{e(address) or f"{lat:.5f}, {lng:.5f}"}</h1>
<p class="muted">{lat:.5f}, {lng:.5f}</p>
<div class="card"><div class="score">{r["score"] if r["score"] is not None else "–"}<span style="font-size:22px">/100</span> · {r["grade"]}</div>
<b>{e(r["label"])}</b><p>{e(r["summary"])}</p></div>
<div class="card"><span class="lvl {r["flood"]["level"]}">Flood · {r["flood"]["level"]}</span>
<h3>{e(r["flood"]["headline"])}</h3><p class="muted">{e(r["flood"]["detail"])}</p>
<div class="tl">{bars}</div><p class="muted" style="font-size:12px">Each bar = one radar pass; blue = water detected within 150 m.</p></div>
<div class="card"><span class="lvl {r["fire"]["level"]}">Fire · {r["fire"]["level"]}</span>
<h3>{e(r["fire"]["headline"])}</h3><p class="muted">{e(r["fire"]["detail"])}</p></div>
<div class="card"><h3>Questions to ask the landlord or seller</h3><ul>{qs}</ul></div>
<div class="card"><h3>Data sources</h3><ul>{src}</ul>
<p class="muted" style="font-size:12px">Satellite observations show what was seen on each pass; they are not a guarantee of future risk. Always check floodinfo.ie and ask your insurer.</p></div>
<button onclick="window.print()">Save as PDF</button>
</body></html>"""


# Serve the built frontend (frontend/dist) when present, so one process runs the whole app.
DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if DIST.exists():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        f = DIST / path
        if path and f.is_file():
            return FileResponse(f)
        if path.startswith("api/"):
            raise HTTPException(404)
        return FileResponse(DIST / "index.html")
