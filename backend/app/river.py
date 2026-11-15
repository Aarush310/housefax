"""Live River Shannon levels at Athlone from the OPW hydrometric network (waterlevel.ie).

Data: 15-minute water level, metres above Ordnance Datum (OD), last ~5 weeks.
Licence: Creative Commons Attribution 4.0, Office of Public Works.
The "outlook" is a straight-line extension of the last 3 days. It is a trend, not a forecast.
"""
from __future__ import annotations

import io
import time
from datetime import datetime, timezone
from pathlib import Path

import httpx
import numpy as np
import pandas as pd

STATIONS = {
    "26333": {"name": "Athlone Weir (upstream)", "lat": 53.422891, "lng": -7.941778},
    "26027": {"name": "Athlone", "lat": 53.421534, "lng": -7.940756},
}
PRIMARY = "26333"
CACHE_DIR = Path(__file__).resolve().parent.parent / "data"  # last good download, for offline demos
_CACHE: dict[str, tuple[float, dict]] = {}
TTL = 15 * 60


def _fetch(station: str) -> pd.DataFrame:
    url = f"https://waterlevel.ie/data/month/{station}_OD.csv"
    r = httpx.get(url, timeout=20, headers={"User-Agent": "HouseFax/1.0 (NASA Space Apps Athlone)"})
    r.raise_for_status()
    try:
        (CACHE_DIR / f"river_{station}.csv").write_text(r.text)
    except OSError:  # read-only filesystem (e.g. Vercel): just skip the offline copy
        pass
    df = pd.read_csv(io.StringIO(r.text))
    df["datetime"] = pd.to_datetime(df["datetime"], utc=True)
    df["value"] = pd.to_numeric(df["value"], errors="coerce")
    return df.dropna().sort_values("datetime")


def summarize(df: pd.DataFrame, station: str = PRIMARY) -> dict:
    s = df.set_index("datetime")["value"]
    now = s.index[-1]
    latest = float(s.iloc[-1])

    def change(hours: int):
        past = s[s.index <= now - pd.Timedelta(hours=hours)]
        return None if past.empty else round((latest - float(past.iloc[-1])) * 100, 1)  # cm

    recent = s[s.index >= now - pd.Timedelta(days=3)]
    slope_cm_day = None
    if len(recent) > 10:
        x = (recent.index - recent.index[0]).total_seconds() / 86400
        slope_cm_day = round(float(np.polyfit(x, recent.values, 1)[0]) * 100, 1)
    trend = "steady"
    if slope_cm_day is not None and slope_cm_day >= 1:
        trend = "rising"
    elif slope_cm_day is not None and slope_cm_day <= -1:
        trend = "falling"

    hourly = s.resample("6h").mean().dropna()
    return {
        "station": station,
        "station_name": STATIONS.get(station, {}).get("name", station),
        "units": "m above Ordnance Datum",
        "latest_m": round(latest, 3),
        "updated": now.isoformat(),
        "change_24h_cm": change(24),
        "change_7d_cm": change(24 * 7),
        "min_m": round(float(s.min()), 3),
        "max_m": round(float(s.max()), 3),
        "period_start": s.index[0].isoformat(),
        "is_period_high": bool(latest >= float(s.max()) - 0.005),
        "slope_cm_per_day": slope_cm_day,
        "trend": trend,
        "outlook_3d_m": round(latest + (slope_cm_day or 0) * 3 / 100, 3),
        "series": [[t.isoformat(), round(float(v), 3)] for t, v in hourly.items()],
        "source": "OPW hydrometric network, waterlevel.ie (CC BY 4.0)",
    }


def river_status(station: str = PRIMARY) -> dict:
    hit = _CACHE.get(station)
    if hit and time.time() - hit[0] < TTL:
        return hit[1]
    try:
        out = summarize(_fetch(station), station)
        out["live"] = True
    except Exception as ex:  # offline demo, site down
        if hit:
            return {**hit[1], "live": False, "stale": True}
        saved = CACHE_DIR / f"river_{station}.csv"
        if saved.exists():  # last real download, shown as cached
            df = pd.read_csv(saved)
            df["datetime"] = pd.to_datetime(df["datetime"], utc=True)
            df["value"] = pd.to_numeric(df["value"], errors="coerce")
            out = {**summarize(df.dropna().sort_values("datetime"), station), "live": False, "stale": True}
            _CACHE[station] = (time.time() - TTL + 60, out)  # retry the live feed in a minute
            return out
        return {"live": False, "error": f"Couldn't reach waterlevel.ie ({type(ex).__name__})",
                "station_name": STATIONS[station]["name"], "fetched": datetime.now(timezone.utc).isoformat()}
    _CACHE[station] = (time.time(), out)
    return out
