"""Generate ILLUSTRATIVE demo data so the app runs before the real satellite data is processed.

Everything this writes is synthetic and is labelled mode="demo"; the app shows a DEMO banner.
Replace it by running the etl/ scripts (real NISAR radar + NASA FIRMS fires).

The radar pass dates below are the real NISAR GCOV acquisition dates over Athlone
(ASF search, 13 Nov 2026); the water values on them are simulated.
"""
import json
from pathlib import Path

import numpy as np
import pandas as pd

OUT = Path(__file__).resolve().parent.parent / "data"
OUT.mkdir(exist_ok=True)
rng = np.random.default_rng(42)

DATES = ("2026-06-18 2026-06-19 2026-06-25 2026-06-26 2026-06-30 2026-07-01 2026-07-07 2026-07-08 "
         "2026-07-12 2026-07-13 2026-07-19 2026-07-20 2026-07-24 2026-07-25 2026-08-12 2026-08-13 "
         "2026-08-17 2026-08-18 2026-08-24 2026-08-25 2026-08-29 2026-08-30 2026-09-05 2026-09-06 "
         "2026-09-10 2026-09-11 2026-09-17 2026-09-18 2026-09-22 2026-09-23 2026-09-29 2026-09-30 "
         "2026-10-04 2026-10-05 2026-10-11 2026-10-12 2026-10-16 2026-10-17 2026-10-23 2026-10-24 "
         "2026-10-28 2026-10-29").split()

# Approximate River Shannon centreline, Lough Ree outlet -> Shannonbridge
RIVER = np.array([
    (53.452, -7.948), (53.440, -7.945), (53.4245, -7.9425), (53.415, -7.946), (53.400, -7.955),
    (53.385, -7.965), (53.365, -7.975), (53.345, -7.982), (53.328, -7.988), (53.310, -8.000),
    (53.295, -8.020), (53.280, -8.045), (53.265, -8.055),
])


def dist_to_river_m(lat, lng):
    k = 111_320 * np.cos(np.radians(53.35))
    best = np.full(lat.shape, np.inf)
    for (a1, b1), (a2, b2) in zip(RIVER[:-1], RIVER[1:]):
        px, py = (lng - b1) * k, (lat - a1) * 110_540
        vx, vy = (b2 - b1) * k, (a2 - a1) * 110_540
        t = np.clip((px * vx + py * vy) / (vx * vx + vy * vy), 0, 1)
        best = np.minimum(best, np.hypot(px - t * vx, py - t * vy))
    return best


def wetness(d: str) -> float:
    m, day = int(d[5:7]), int(d[8:10])
    base = {6: 0.12, 7: 0.18, 8: 0.22, 9: 0.40, 10: 0.70}[m]
    if m == 7 and 19 <= day <= 25:
        base = 0.75  # simulated summer flood on the Callows
    return base


lats = np.arange(53.262, 53.456, 0.00135)
lngs = np.arange(-8.075, -7.905, 0.0022)
LA, LN = np.meshgrid(lats, lngs, indexing="ij")
LA, LN = LA.ravel(), LN.ravel()
D = dist_to_river_m(LA, LN)
keep = D <= 1600
LA, LN, D = LA[keep], LN[keep], D[keep]
width = np.where(LA < 53.405, 950.0, 260.0)  # wide Callows south of town, narrow channel in town
noise = rng.normal(1.0, 0.18, size=LA.size)

rows = []
for d in DATES:
    reach = width * wetness(d) * noise * rng.normal(1.0, 0.05)
    water = (D < 70) | (D < reach)
    for i in np.flatnonzero(np.ones_like(D, dtype=bool)):
        rows.append((f"c{i}", round(LA[i], 5), round(LN[i], 5), d, int(water[i])))
pd.DataFrame(rows, columns=["cell_id", "lat", "lng", "date", "water"]).to_csv(OUT / "flood_obs.csv", index=False)

fires = []
for y in range(2016, 2026):  # simulated upland/bog fires, spring season
    for _ in range(rng.integers(1, 4)):
        fires.append((53.07 + rng.normal(0, 0.02), -7.58 + rng.normal(0, 0.03), f"{y}-04-{rng.integers(1, 28):02d}", "VIIRS", "n", round(rng.uniform(2, 30), 1)))
fires += [(53.311, -7.931, "2023-04-12", "VIIRS", "n", 6.4), (53.302, -7.944, "2019-05-03", "MODIS", "62", 11.0)]
pd.DataFrame(fires, columns=["lat", "lng", "date", "sensor", "confidence", "frp"]).to_csv(OUT / "fire_points.csv", index=False)

(OUT / "meta.json").write_text(json.dumps({
    "mode": "demo",
    "flood_source": "DEMO: simulated water on real NISAR GCOV pass dates over Athlone (replace with etl/nisar_flood.py)",
    "fire_source": "DEMO: simulated fire detections (replace with etl/firms_fires.py)",
    "aoi": {"south": 53.262, "west": -8.075, "north": 53.456, "east": -7.905, "name": "River Shannon, Athlone to Shannonbridge"},
    "notes": "Illustrative values only.",
}, indent=2))
print(f"cells={LA.size} rows={len(rows)} fires={len(fires)}")
