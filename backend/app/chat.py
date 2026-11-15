"""'Ask HouseFax': a chat assistant that runs on a local Ollama model.

The model never sees the open web and is told to use ONLY the facts we hand it:
the satellite check for the selected home, the live Shannon level, and how HouseFax works.
If Ollama isn't running, we answer from the same facts with a simple template instead.

Setup on your laptop:  install Ollama (ollama.com), then  `ollama pull llama3.2`
Change model:          OLLAMA_MODEL=qwen2.5:7b ./start.sh
"""
from __future__ import annotations

import json
import os
from typing import AsyncIterator

import httpx

OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "llama3.2")

ABOUT = """HOW HOUSEFAX WORKS
- Floods: NASA-ISRO NISAR L-band radar passes over the River Shannon (Athlone to Shannonbridge), June to October 2026.
  Radar sees through cloud. Each ~150 m square is marked wet or dry on every pass. Squares wet on 85%+ of passes are the river or lake itself.
- Fires: NASA FIRMS detections (MODIS and VIIRS satellites), merged so one fire isn't counted twice.
- Score: starts at 100. Flooding takes off up to 70 (water at the spot, within 150 m, within 500 m). Fire takes off up to 25. Grades A 85+, B 70+, C 50+, D 30+, E below 30.
- Live river: OPW gauge at Athlone Weir, metres above Ordnance Datum, every 15 minutes.
- Limits: shows what satellites saw, not a guarantee. Water under grass or trees can be missed. NISAR public data starts June 2026.
- Insurance: insurers cover unforeseen risk; homes that flood repeatedly can lose flood cover. Only an insurer can say if a home is insurable.
- Always also check floodinfo.ie (OPW flood maps) and ask an insurer before signing."""

SYSTEM = """You are Ask HouseFax, the assistant inside HouseFax, an app that checks Irish homes against NASA satellite records of flooding and fire.
Rules:
1. Use ONLY the facts in CONTEXT. Never invent numbers, dates, places or history.
2. If CONTEXT doesn't answer the question, say so plainly and suggest floodinfo.ie, the landlord or seller, or an insurer.
3. Never promise a home will or won't flood. Describe what was observed and what the river trend is doing.
4. The river "outlook" is a straight-line trend, not a forecast; say so if you use it.
5. Plain English, friendly and direct, under 120 words. Use short bullet points only for lists of questions or steps.
6. You are not a lawyer, surveyor or insurer; say so if asked for that kind of advice."""


def _fmt_place(place: dict | None, check: dict | None) -> str:
    if not place or not check:
        return "SELECTED HOME: none. The user hasn't picked a home yet; suggest they search an address or tap the map."
    f, fi = check["flood"], check["fire"]
    raw = f.get("raw", {})
    lines = [
        f"SELECTED HOME: {place.get('label')} ({place['lat']:.5f}, {place['lng']:.5f})",
        f"- HouseFax score: {check['score'] if check['score'] is not None else 'not scored'} / 100, grade {check['grade']}, '{check['label']}'",
        f"- Flooding ({f['level']}): {f['headline']}. {f['detail']}",
    ]
    if raw.get("wet_dates"):
        lines.append(f"- Radar passes with water within 150 m: {', '.join(raw['wet_dates'])}")
    lines.append(f"- Fire ({fi['level']}): {fi['headline']}. {fi['detail']}")
    lines.append("- Suggested questions for the landlord or seller: " + " | ".join(check.get("questions", [])))
    if check.get("mode") == "demo":
        lines.append("- NOTE: this app is currently running on DEMO data (illustrative values on real NISAR pass dates). Say so if the user relies on the numbers.")
    elif check.get("mode") == "partial":
        lines.append("- NOTE: flood history is real NISAR radar; the FIRE figures are simulated demo values. Say so if the user relies on fire numbers.")
    return "\n".join(lines)


def _fmt_river(river: dict) -> str:
    if not river.get("latest_m"):
        return "LIVE RIVER: unavailable right now (couldn't reach waterlevel.ie)."
    parts = [
        f"LIVE RIVER: Shannon at {river['station_name']}: {river['latest_m']} m OD at {river['updated'][:16].replace('T', ' ')} UTC.",
        f"Change: {river['change_24h_cm']} cm in 24 h, {river['change_7d_cm']} cm in 7 days. Trend over 3 days: {river['trend']} ({river['slope_cm_per_day']} cm/day).",
        f"Range since {river['period_start'][:10]}: {river['min_m']} to {river['max_m']} m. {'Currently at its highest in this period.' if river.get('is_period_high') else ''}",
        f"If the 3-day trend simply continued, the level in 3 days would be about {river['outlook_3d_m']} m (a trend, not a forecast).",
    ]
    if not river.get("live", True):
        parts.append("(These readings are cached and may be out of date.)")
    return " ".join(parts)


def build_context(place: dict | None, check: dict | None, river: dict) -> str:
    return "\n\n".join(["CONTEXT", _fmt_place(place, check), _fmt_river(river), ABOUT])


def fallback_answer(question: str, place: dict | None, check: dict | None, river: dict) -> str:
    q = question.lower()
    out = []
    if any(w in q for w in ("river", "shannon", "rising", "level", "now", "week", "predict", "forecast")) and river.get("latest_m"):
        out.append(f"The Shannon at {river['station_name']} is {river['latest_m']} m and {river['trend']} "
                   f"({river['change_7d_cm']} cm over 7 days). That's a trend, not a forecast.")
    if check and any(w in q for w in ("ask", "question", "landlord", "seller", "agent")):
        out.append("Ask:\n" + "\n".join(f"- {x}" for x in check["questions"]))
    if check and check.get("score") is not None and any(
            w in q for w in ("safe", "rent", "buy", "worry", "risk", "flood", "score", "why", "insur")):
        fl, fi = check["flood"], check["fire"]
        out.append(f"{check['label']}: {check['score']}/100.")
        out.append("What the satellites saw:\n"
                   f"- Flooding: {fl['headline']}. {fl['detail']}\n"
                   f"- Fire: {fi['headline']}.")
        if fl["level"] in ("high", "medium"):
            out.append("Before you sign, ask for the flood claims history and get a home insurance quote "
                       "that includes flood cover. Insurers can refuse flood cover where water keeps coming back.")
        else:
            out.append("No standing water was seen at this spot, which is a good sign. Still check floodinfo.ie for the area.")
    if check and not out:
        out.append(check["summary"])
    if not out:
        out.append("Search an address or tap the map, and I can tell you what the satellites saw there.")
    return "\n\n".join(out)


async def stream_answer(messages: list[dict], place: dict | None, check: dict | None, river: dict) -> AsyncIterator[str]:
    context = build_context(place, check, river)
    convo = [{"role": "system", "content": SYSTEM + "\n\n" + context}] + [
        {"role": m["role"], "content": str(m["content"])[:2000]} for m in messages[-8:] if m.get("role") in ("user", "assistant")
    ]
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(120, connect=3)) as c:
            async with c.stream("POST", f"{OLLAMA_URL}/api/chat",
                                json={"model": OLLAMA_MODEL, "messages": convo, "stream": True,
                                      "options": {"temperature": 0.2, "num_ctx": 4096}}) as r:
                if r.status_code == 404:
                    yield f"The local model '{OLLAMA_MODEL}' isn't installed. Run `ollama pull {OLLAMA_MODEL}` in Terminal, then ask again."
                    return
                r.raise_for_status()
                async for line in r.aiter_lines():
                    if not line:
                        continue
                    chunk = json.loads(line)
                    if text := chunk.get("message", {}).get("content"):
                        yield text
                    if chunk.get("done"):
                        return
    except (httpx.ConnectError, httpx.ConnectTimeout):
        last = next((m["content"] for m in reversed(messages) if m.get("role") == "user"), "")
        yield fallback_answer(last, place, check, river)
