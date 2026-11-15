"""Download and harmonize NASA FIRMS active-fire detections (MODIS + VIIRS) for the HouseFax area.

MODIS (2000-) and VIIRS (2012-) report fires differently: MODIS gives a 0-100 confidence and
~1 km pixels, VIIRS gives low/nominal/high and 375 m pixels. This script puts both on one
scale, drops low-confidence detections, and removes double counts (the same fire seen by
both sensors on the same day within 1 km keeps the sharper VIIRS point).

Setup: get a free MAP_KEY at https://firms.modaps.eosdis.nasa.gov/api/map_key/
Run:   FIRMS_MAP_KEY=xxxx python etl/firms_fires.py              # default area + 8 km buffer
       FIRMS_MAP_KEY=xxxx python etl/firms_fires.py --ireland    # all of Ireland (slower)
Writes backend/data/fire_points.csv and updates meta.json.
"""
from __future__ import annotations

import argparse
import io
import os
import sys
import time
from datetime import date, timedelta

import numpy as np
import pandas as pd
import requests

from common import AOI, DATA, update_meta

API = "https://firms.modaps.eosdis.nasa.gov/api"
# One MODIS + one VIIRS satellite is enough for a fire history; extra VIIRS satellites mostly repeat the same fires.
SOURCES = ["MODIS_SP", "VIIRS_SNPP_SP", "MODIS_NRT", "VIIRS_SNPP_NRT"]
IRELAND = (-10.7, 51.3, -5.4, 55.5)


def availability(key: str) -> dict[str, tuple[date, date]]:
    try:
        r = requests.get(f"{API}/data_availability/csv/{key}/ALL", timeout=60)
        r.raise_for_status()
        df = pd.read_csv(io.StringIO(r.text))
        out = {row.data_id: (date.fromisoformat(str(row.min_date)[:10]), date.fromisoformat(str(row.max_date)[:10]))
               for row in df.itertuples() if row.data_id in SOURCES}
        if out:
            return out
    except Exception as ex:
        print(f"Availability lookup failed ({ex}); using default date ranges.")
    today = date.today()
    sp_end = today - timedelta(days=120)
    return {"MODIS_SP": (date(2000, 11, 1), sp_end), "VIIRS_SNPP_SP": (date(2012, 1, 20), sp_end),
            "MODIS_NRT": (sp_end + timedelta(days=1), today), "VIIRS_SNPP_NRT": (sp_end + timedelta(days=1), today)}


def _get_chunk(key, source, area, d: date, span: int):
    url = f"{API}/area/csv/{key}/{source}/{area}/{span}/{d.isoformat()}"
    for attempt in range(5):
        try:
            r = requests.get(url, timeout=60)
        except requests.RequestException:
            time.sleep(3 * (attempt + 1)); continue
        if r.status_code == 429 or "Exceeding allowed transaction" in r.text:
            time.sleep(45); continue
        if "Invalid MAP_KEY" in r.text[:200]:
            raise SystemExit("FIRMS says the MAP_KEY is invalid. Check the key from your email.")
        if 400 <= r.status_code < 500 and r.status_code != 429:
            return None, f"HTTP {r.status_code}: {r.text[:160].strip()}"
        if r.ok:
            text = r.text.strip()
            if not text or text.startswith("Invalid") or "latitude" not in text[:200]:
                return None, text[:120]
            df = pd.read_csv(io.StringIO(text))
            df["source"] = source
            return (df if len(df) else None), None
        time.sleep(3 * (attempt + 1))
    return None, f"failed after retries: {url.split(key)[0]}..."


def fetch(key, source, bbox, start: date, end: date, step=5, workers=4):
    """Download [start, end] in 5-day chunks (the FIRMS API maximum), 8 at a time, printing progress per year."""
    from concurrent.futures import ThreadPoolExecutor
    area = ",".join(f"{v:.4f}" for v in bbox)
    # Probe once so a bad key or URL stops immediately instead of retrying thousands of times.
    _, err = _get_chunk(key, source, area, start, step)
    if err and err.startswith("HTTP"):
        raise SystemExit(f"FIRMS rejected the request: {err}")
    chunks, d = [], start
    while d <= end:
        span = min(step, (end - d).days + 1)
        chunks.append((d, span)); d += timedelta(days=span)
    frames, done, warned = [], 0, False
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futs = [(c, pool.submit(_get_chunk, key, source, area, c[0], c[1])) for c in chunks]
        last_year = None
        for (cd, _), f in futs:
            df, err = f.result()
            done += 1
            if df is not None:
                frames.append(df)
            if err and not warned:
                print(f"    note: {err}"); warned = True
            if cd.year != last_year:
                last_year = cd.year
                n = sum(len(x) for x in frames)
                print(f"    {source} {cd.year}: {done}/{len(chunks)} chunks, {n} detections so far", flush=True)
    return pd.concat(frames, ignore_index=True) if frames else pd.DataFrame()


def harmonize(df: pd.DataFrame) -> pd.DataFrame:
    if df.empty:
        return df
    sensor = np.where(df["source"].str.startswith("MODIS"), "MODIS", "VIIRS")
    conf = df["confidence"].astype(str).str.lower()
    viirs_map = {"l": 30, "low": 30, "n": 60, "nominal": 60, "h": 90, "high": 90}
    conf_num = np.where(sensor == "MODIS", pd.to_numeric(conf, errors="coerce"), conf.map(viirs_map))
    out = pd.DataFrame({
        "lat": df["latitude"].round(5), "lng": df["longitude"].round(5),
        "date": df["acq_date"].astype(str), "sensor": sensor,
        "confidence": conf_num, "frp": pd.to_numeric(df.get("frp"), errors="coerce"),
    })
    out = out[out["confidence"] >= 50]
    # Remove MODIS points that duplicate a VIIRS detection (same day, within ~1 km).
    v = out[out["sensor"] == "VIIRS"]
    m = out[out["sensor"] == "MODIS"]
    keep = []
    for row in m.itertuples():
        same = v[v["date"] == row.date]
        if len(same):
            d = np.hypot((same["lat"] - row.lat) * 111.0, (same["lng"] - row.lng) * 66.5)
            if (d < 1.0).any():
                continue
        keep.append(row.Index)
    out = pd.concat([v, m.loc[keep]]).drop_duplicates(["lat", "lng", "date"]).sort_values("date")
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ireland", action="store_true", help="whole island instead of the HouseFax area")
    ap.add_argument("--since", default="2001-01-01")
    args = ap.parse_args()
    key = os.getenv("FIRMS_MAP_KEY") or sys.exit("Set FIRMS_MAP_KEY (free: https://firms.modaps.eosdis.nasa.gov/api/map_key/)")
    pad = 0.08  # ~8 km so the 5 km fire radius is fully covered at the edges
    bbox = IRELAND if args.ireland else (AOI["west"] - pad, AOI["south"] - pad, AOI["east"] + pad, AOI["north"] + pad)

    avail = availability(key)
    since = date.fromisoformat(args.since)
    sp_end = {"MODIS": None, "VIIRS_SNPP": None, "VIIRS_NOAA20": None}
    frames = []
    for src in SOURCES:
        if src not in avail:
            continue
        lo, hi = avail[src]
        family = src.rsplit("_", 1)[0]
        if src.endswith("_NRT") and sp_end.get(family):
            lo = max(lo, sp_end[family] + timedelta(days=1))  # NRT only where standard data ends
        lo = max(lo, since)
        if lo > hi:
            continue
        print(f"{src}: {lo} to {hi}", flush=True)
        frames.append(fetch(key, src, bbox, lo, hi))
        if src.endswith("_SP"):
            sp_end[family] = hi
    raw = pd.concat([f for f in frames if not f.empty], ignore_index=True) if any(not f.empty for f in frames) else pd.DataFrame()
    fires = harmonize(raw)
    fires.to_csv(DATA / "fire_points.csv", index=False)
    years = f"{fires['date'].min()[:4]}-{fires['date'].max()[:4]}" if len(fires) else "none found"
    update_meta(fire_source=f"NASA FIRMS active fires, MODIS + VIIRS harmonized ({years}), confidence >= nominal")
    print(f"Wrote {len(fires)} harmonized fire detections ({len(raw)} raw).")


if __name__ == "__main__":
    main()
