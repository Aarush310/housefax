"""Turns raw satellite facts into a 0-100 HouseFax score, levels, a summary and questions.

Rules are deliberately simple and shown to the user ("How is this scored?"),
so anyone can see why a home got its score.
"""
from __future__ import annotations


def _fmt_date(d: str | None) -> str:
    if not d:
        return ""
    months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    y, m, day = d[:10].split("-")
    return f"{int(day)} {months[int(m) - 1]} {y}"


def flood_component(f: dict) -> dict:
    if not f.get("covered"):
        return {"level": "unknown", "penalty": 0, "headline": "No radar coverage here yet",
                "detail": "This spot is outside the area we've processed. Flood risk is not included in the score."}
    total = f["passes_total"]
    at, near, area = f["passes_wet_50m"], f["passes_wet_150m"], f["passes_wet_500m"]
    if at:
        penalty, level = 45 + min(at, 10) * 2, "high"
        headline = f"Water detected at this spot on {at} of {total} satellite passes"
    elif near:
        penalty, level = 30 + min(near, 10), "high"
        headline = f"Water detected within 150 m on {near} of {total} passes"
    elif area:
        penalty, level = 12, "medium"
        headline = f"Flooding seen within 500 m ({area} passes)"
    elif f.get("nearest_flood_m") is not None and f["nearest_flood_m"] <= 1000:
        penalty, level = 4, "low"
        headline = f"Nearest flooding seen {round(f['nearest_flood_m'])} m away"
    else:
        penalty, level = 0, "none"
        headline = f"No flooding seen on any of {total} passes"
    river = f.get("nearest_permanent_water_m")
    if river is not None and river <= 200 and level in ("none", "low"):
        penalty += 4
        level = "low" if level == "none" else level
    period = f"{_fmt_date(f.get('first_pass'))} to {_fmt_date(f.get('last_pass'))}"
    detail = f"Radar passes checked: {total} ({period})."
    if f.get("last_wet"):
        detail += f" Most recent water: {_fmt_date(f['last_wet'])}."
    if river is not None and river <= 500:
        detail += f" River or lake {round(river)} m away."
    return {"level": level, "penalty": min(penalty, 70), "headline": headline, "detail": detail}


def fire_component(fi: dict) -> dict:
    if not fi.get("covered"):
        return {"level": "unknown", "penalty": 0, "headline": "Fire data not loaded",
                "detail": "Fire history is not included in the score."}
    n, n1 = fi["count"], fi.get("count_1km", 0)
    if n == 0:
        return {"level": "none", "penalty": 0, "headline": "No fires detected within 5 km",
                "detail": "Checked every satellite fire detection on record for this area."}
    penalty = 5 if n <= 2 else 10 if n <= 9 else 20
    penalty += 5 if n1 else 0
    level = "high" if penalty >= 20 else "medium" if penalty >= 10 else "low"
    years = ", ".join(f"{y}: {c}" for y, c in list(fi["by_year"].items())[-4:])
    return {"level": level, "penalty": penalty,
            "headline": f"{n} fire detection{'s' if n != 1 else ''} within 5 km",
            "detail": f"Nearest {round(fi['nearest_m'] / 1000, 1)} km away, most recent {_fmt_date(fi['last_date'])}. By year: {years}."}


def grade(score: int) -> tuple[str, str]:
    if score >= 85:
        return "A", "Low risk"
    if score >= 70:
        return "B", "Some risk"
    if score >= 50:
        return "C", "Check carefully"
    if score >= 30:
        return "D", "High risk"
    return "E", "Very high risk"


def questions(flood: dict, fire: dict) -> list[str]:
    q = []
    if flood["level"] in ("high", "medium"):
        q += [
            "Has the property or garden flooded since you've owned it? When?",
            "Can the property get home insurance that includes flood cover? Ask for the current policy.",
            "Is there flood damage history: damp, replaced floors, raised sockets?",
            "Is the property behind an OPW flood defence scheme?",
        ]
    elif flood["level"] == "low":
        q += ["Does the road or access flood in winter, even if the house doesn't?"]
    if fire["level"] in ("high", "medium"):
        q += ["Is there gorse, forestry or bog land near the property that has burned before?"]
    q += ["Check the OPW flood maps at floodinfo.ie for this address as well."]
    return q


def summarize(flood: dict, fire: dict, score: int, label: str) -> str:
    parts = [f"HouseFax score {score}/100: {label.lower()}."]
    if flood["level"] in ("high", "medium"):
        parts.append(f"{flood['headline']}. Satellites saw standing water here, so ask about past floods and flood insurance before you sign.")
    elif flood["level"] == "unknown":
        parts.append("We don't have radar coverage for this spot yet, so flood risk isn't scored.")
    else:
        parts.append(f"{flood['headline']}.")
    if fire["level"] in ("high", "medium", "low"):
        parts.append(f"{fire['headline']}.")
    return " ".join(parts)


def assess(flood_raw: dict, fire_raw: dict) -> dict:
    flood = flood_component(flood_raw)
    fire = fire_component(fire_raw)
    if flood["level"] == "unknown":
        # No radar coverage: refuse to give a reassuring number we can't back up.
        return {
            "score": None, "grade": "?", "label": "Outside coverage",
            "flood": {**flood, "raw": flood_raw}, "fire": {**fire, "raw": fire_raw},
            "summary": "We haven't processed satellite radar for this area yet, so we can't score it. "
                       "Try a spot along the River Shannon around Athlone, or check floodinfo.ie.",
            "questions": questions(flood, fire),
        }
    score = max(0, min(100, 100 - flood["penalty"] - fire["penalty"]))
    letter, label = grade(score)
    return {
        "score": score, "grade": letter, "label": label,
        "flood": {**flood, "raw": flood_raw},
        "fire": {**fire, "raw": fire_raw},
        "summary": summarize(flood, fire, score, label),
        "questions": questions(flood, fire),
    }
