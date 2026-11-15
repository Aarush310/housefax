"""Detect standing water from real NISAR L-band radar (GCOV) over the HouseFax area.

What it does
  1. Finds every NISAR GCOV scene over the area (ASF search API, no login needed).
  2. Streams only the pixels inside the area from each HDF5 file (NASA Earthdata login needed).
  3. Converts backscatter to decibels. Open water is darkest in cross-pol (HV): a per-scene
     Otsu threshold on HV (clamped to -24.5..-20.5 dB), excluding bright HH pixels, marks water.
  4. Summarises pixels into ~150 m grid cells: water=1 if most of the cell is dark.
  5. Writes backend/data/flood_obs.csv (cell_id,lat,lng,date,water) and updates meta.json.

The app treats cells that are wet on >=85% of passes as the river/lake itself, not a flood.

Setup
  pip install -r etl/requirements.txt
  Create a free login at https://urs.earthdata.nasa.gov and either set
  EARTHDATA_USERNAME / EARTHDATA_PASSWORD, or let earthaccess prompt you.

Run
  python etl/nisar_flood.py                     # whole default area, all scenes
  python etl/nisar_flood.py --max-scenes 4      # quick test
  python etl/nisar_flood.py --bbox -8.08 53.26 -7.90 53.46

Known limits (say these in the pitch, judges like honesty)
  - Flooded grass or trees can look BRIGHT at L-band (double bounce), so this method
    finds open water only; it may under-count flooding under vegetation.
  - NISAR public data starts June 2026, so this is one season. Add Sentinel-1 for history.
"""
from __future__ import annotations

import argparse
import math
import os
import sys
import time

import numpy as np
import pandas as pd
import requests

from common import AOI, DATA, update_meta

ASF_SEARCH = "https://api.daac.asf.alaska.edu/services/search/param"
GRID = "/science/LSAR/GCOV/grids/frequencyA"


def find_scenes(bbox):
    w, s, e, n = bbox
    wkt = f"POLYGON(({w} {s},{e} {s},{e} {n},{w} {n},{w} {s}))"
    r = requests.get(ASF_SEARCH, params={
        "dataset": "NISAR", "processingLevel": "GCOV", "intersectsWith": wkt,
        "output": "json", "maxResults": 1000}, timeout=60)
    r.raise_for_status()
    items = r.json()[0]
    # Keep the newest file per (date, track, frame): reprocessed versions end in _002 etc.
    best = {}
    for it in sorted(items, key=lambda x: x["fileName"]):
        key = (it["startTime"][:10], it.get("track"), it.get("frameNumber"))
        best[key] = it
    scenes = sorted(best.values(), key=lambda x: x["startTime"])
    return [{"date": s["startTime"][:10], "url": s["downloadUrl"], "name": s["fileName"],
             "direction": s.get("flightDirection")} for s in scenes]


def otsu_db(values: np.ndarray) -> float:
    hist, edges = np.histogram(values, bins=256, range=(-35, 5))
    centers = (edges[:-1] + edges[1:]) / 2
    w0 = np.cumsum(hist); w1 = w0[-1] - w0
    m0 = np.cumsum(hist * centers) / np.maximum(w0, 1)
    m1 = (np.sum(hist * centers) - np.cumsum(hist * centers)) / np.maximum(w1, 1)
    between = w0 * w1 * (m0 - m1) ** 2
    return float(centers[np.argmax(between)])


def make_grid(bbox, cell_deg_lat=0.00135, cell_deg_lng=0.0022):
    w, s, e, n = bbox
    lats = np.arange(s, n, cell_deg_lat)
    lngs = np.arange(w, e, cell_deg_lng)
    LA, LN = np.meshgrid(lats, lngs, indexing="ij")
    return LA.ravel(), LN.ravel()


def _to_db(a):
    a = a.astype("float32")
    out = np.full(a.shape, np.nan, dtype="float32")
    ok = np.isfinite(a) & (a > 0)
    out[ok] = 10 * np.log10(a[ok])
    return out


def process_scene(fs, scene, bbox, cell_lat, cell_lng):
    """Water = dark in cross-pol (HV) AND not bright in co-pol (HH).

    Measured on the real 29 Oct 2026 scene over Athlone (per 150 m cell):
      open water / flooded Callows  HV -24.5 to -25.3 dB, spread ~1.5 dB, HH ~ -15 dB
      milled-peat bog (stripes)     HV -21.6 to -22.5 dB, spread 4-5 dB   -> excluded by darkness + smoothness
      farmland                      HV ~ -17 dB;  Athlone town HH -12, HV -21.5 dB
    Wind-roughened Irish water is too bright in HH alone (textbook -20 dB rules miss it),
    so HV carries the decision, the spread test removes striped bogs and HH removes built-up areas.
    """
    import h5py
    from pyproj import Transformer

    with fs.open(scene["url"], mode="rb", block_size=4 * 1024 * 1024) as fobj, h5py.File(fobj, "r") as f:
        grp = f[GRID]
        co = next((p for p in ("HHHH", "VVVV") if p in grp), None)
        cross = next((p for p in ("HVHV", "VHVH") if p in grp), None)
        if co is None and cross is None:
            print(f"  skip {scene['name']}: no backscatter layer"); return None
        epsg = int(np.asarray(grp["projection"][()]).ravel()[0])
        x = grp["xCoordinates"][:]
        y = grp["yCoordinates"][:]
        to_utm = Transformer.from_crs(4326, epsg, always_xy=True)

        w, s, e, n = bbox
        xs, ys = to_utm.transform([w, e, w, e], [s, s, n, n])
        cols = np.flatnonzero((x >= min(xs) - 200) & (x <= max(xs) + 200))
        rows = np.flatnonzero((y >= min(ys) - 200) & (y <= max(ys) + 200))
        if not len(cols) or not len(rows):
            print(f"  skip {scene['name']}: area not in frame"); return None
        r0, r1, c0, c1 = rows.min(), rows.max() + 1, cols.min(), cols.max() + 1
        hh = _to_db(grp[co][r0:r1, c0:c1]) if co else None
        hv = _to_db(grp[cross][r0:r1, c0:c1]) if cross else None
        xsub, ysub = x[c0:c1], y[r0:r1]

    ref = hv if hv is not None else hh
    valid = np.isfinite(ref)
    if valid.mean() < 0.2:
        print(f"  skip {scene['name']}: mostly no data"); return None

    # Thresholds measured on the real 29 Oct 2026 Athlone scene (see docstring).
    if hv is not None:
        thr = float(np.clip(otsu_db(hv[valid]), -24.0, -22.8))
        band, max_sd = hv, 3.0
        label = f"HV median < {thr:.1f} dB and smooth (sd < {max_sd})"
    else:  # single-pol scene (e.g. SHSH): HH only, less reliable
        thr = float(np.clip(otsu_db(hh[valid]), -16.0, -13.5))
        band, max_sd = hh, 2.5
        label = f"HH median < {thr:.1f} dB (single-pol)"

    dx, dy = xsub[1] - xsub[0], ysub[1] - ysub[0]
    half = max(1, math.ceil(75 / abs(dx)))
    cx, cy = to_utm.transform(cell_lng, cell_lat)
    ci = np.round((np.asarray(cx) - xsub[0]) / dx).astype(int)
    ri = np.round((np.asarray(cy) - ysub[0]) / dy).astype(int)

    out = []
    H, W = band.shape
    for k in range(len(cell_lat)):
        r, c = ri[k], ci[k]
        if r < 0 or c < 0 or r >= H or c >= W:
            continue
        rs, cs = slice(max(0, r - half), r + half + 1), slice(max(0, c - half), c + half + 1)
        win = band[rs, cs]
        win = win[np.isfinite(win)]
        if win.size < 9:
            continue
        wet = np.median(win) < thr and win.std() < max_sd
        if wet and hh is not None and band is not hh:
            hwin = hh[rs, cs]
            wet = np.nanmedian(hwin) < -11.0  # bright co-pol = buildings or crops
        out.append((f"c{k}", round(float(cell_lat[k]), 5), round(float(cell_lng[k]), 5), scene["date"], int(wet)))
    print(f"  {scene['date']} {scene['direction'] or ''}: {label}, {len(out)} cells, {sum(o[4] for o in out)} wet")
    return out


CACHE = DATA / "nisar_cache"


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--bbox", nargs=4, type=float, metavar=("WEST", "SOUTH", "EAST", "NORTH"),
                    default=[AOI["west"], AOI["south"], AOI["east"], AOI["north"]])
    ap.add_argument("--max-scenes", type=int, default=0, help="limit scenes (0 = all)")
    ap.add_argument("--local-dir", help="process NISAR GCOV .h5 files already downloaded to this folder (no login needed)")
    args = ap.parse_args()
    bbox = args.bbox

    if args.local_dir:
        import fsspec, glob, re
        files = sorted(glob.glob(os.path.join(os.path.expanduser(args.local_dir), "NISAR_L2_*GCOV*.h5")))
        if not files:
            sys.exit(f"No NISAR GCOV .h5 files found in {args.local_dir}")
        print(f"Found {len(files)} downloaded NISAR files", flush=True)
        cell_lat, cell_lng = make_grid(bbox)
        fs, rows = fsspec.filesystem("file"), []
        CACHE.mkdir(exist_ok=True)
        for i, path in enumerate(files, 1):
            m = re.search(r"_(\d{8})T\d{6}_", os.path.basename(path))
            date = f"{m.group(1)[:4]}-{m.group(1)[4:6]}-{m.group(1)[6:]}" if m else "unknown"
            print(f"[{i}/{len(files)}] {date}: processing {os.path.basename(path)[:60]}...", flush=True)
            try:
                res = process_scene(fs, {"url": path, "name": os.path.basename(path), "date": date, "direction": ""}, bbox, cell_lat, cell_lng)
                if res:
                    pd.DataFrame(res, columns=["cell_id", "lat", "lng", "date", "water"]).to_csv(CACHE / f"{date}.csv", index=False)
            except Exception as ex:
                print(f"  skipped (file incomplete or unreadable: {ex})")
        # Every pass ever extracted (the big .h5 can be deleted afterwards).
        for c in sorted(CACHE.glob("*.csv")):
            rows += list(pd.read_csv(c).itertuples(index=False, name=None))
        print(f"Using {len(list(CACHE.glob('*.csv')))} cached passes", flush=True)
        return _write(rows, bbox)

    print('Logging in to NASA Earthdata (type your username and password if asked)...', flush=True)
    import earthaccess
    auth = earthaccess.login(strategy="environment" if "EARTHDATA_USERNAME" in __import__("os").environ else "interactive", persist=True)
    if not auth or not getattr(auth, "authenticated", True):
        sys.exit("NASA Earthdata login failed. Create a free account at https://urs.earthdata.nasa.gov")
    fs = earthaccess.get_fsspec_https_session()
    print('Logged in. Searching NASA ASF for NISAR radar passes over the Shannon...', flush=True)

    scenes = find_scenes(bbox)
    if args.max_scenes:
        scenes = scenes[: args.max_scenes]
    print(f"Found {len(scenes)} NISAR GCOV scenes over the area")
    cell_lat, cell_lng = make_grid(bbox)

    rows = []
    for i, sc in enumerate(scenes, 1):
        print(f"[{i}/{len(scenes)}] {sc['date']}: streaming the Athlone part of this radar file (1-3 min)...", flush=True)
        for attempt in range(3):
            try:
                res = process_scene(fs, sc, bbox, cell_lat, cell_lng)
                if res:
                    rows += res
                break
            except Exception as ex:  # network hiccups on large files
                print(f"  attempt {attempt + 1} failed: {ex}")
                time.sleep(5 * (attempt + 1))
    return _write(rows, bbox)


def _write(rows, bbox):
    if not rows:
        sys.exit("No water observations produced; check login and area.")

    df = pd.DataFrame(rows, columns=["cell_id", "lat", "lng", "date", "water"])
    # Two passes on the same date (e.g. reprocessed) -> keep 'wet' if either saw water.
    df = df.groupby(["cell_id", "lat", "lng", "date"], as_index=False)["water"].max()
    df.to_csv(DATA / "flood_obs.csv", index=False)
    dates = sorted(df["date"].unique())
    update_meta(
        flood_source=f"NASA-ISRO NISAR L2 GCOV (HV/HH backscatter), {len(dates)} passes {dates[0]} to {dates[-1]}, via ASF DAAC",
        aoi={"west": bbox[0], "south": bbox[1], "east": bbox[2], "north": bbox[3], "name": AOI["name"]},
    )
    print(f"Wrote {len(df)} observations for {df['cell_id'].nunique()} cells across {len(dates)} dates.")


if __name__ == "__main__":
    main()
