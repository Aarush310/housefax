"""Loads HouseFax data files and answers spatial questions about them.

Data files (written by etl/ scripts, or by scripts/make_demo_data.py):
  data/flood_obs.csv   cell_id,lat,lng,date,water   one row per grid cell per radar pass
  data/fire_points.csv lat,lng,date,sensor,confidence,frp
  data/meta.json       {"mode": "live"|"demo", sources, aoi, ...}
"""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import pandas as pd

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
EARTH_R = 6_371_000.0
PERMANENT_WATER_SHARE = 0.85  # water on >=85% of passes = river/lake, not a flood


def haversine_m(lat, lng, lats, lngs):
    lat1, lng1 = np.radians(lat), np.radians(lng)
    lat2, lng2 = np.radians(lats), np.radians(lngs)
    a = np.sin((lat2 - lat1) / 2) ** 2 + np.cos(lat1) * np.cos(lat2) * np.sin((lng2 - lng1) / 2) ** 2
    return 2 * EARTH_R * np.arcsin(np.sqrt(a))


@dataclass
class Store:
    meta: dict = field(default_factory=dict)
    cells: pd.DataFrame = field(default_factory=pd.DataFrame)      # one row per cell
    obs: pd.DataFrame = field(default_factory=pd.DataFrame)        # cell x date
    fires: pd.DataFrame = field(default_factory=pd.DataFrame)
    dates: list[str] = field(default_factory=list)

    @classmethod
    def load(cls, data_dir: Path = DATA_DIR) -> "Store":
        s = cls()
        meta_path = data_dir / "meta.json"
        s.meta = json.loads(meta_path.read_text()) if meta_path.exists() else {"mode": "empty"}

        flood_path = data_dir / "flood_obs.csv"
        if flood_path.exists():
            obs = pd.read_csv(flood_path, dtype={"cell_id": str, "date": str})
            obs["water"] = obs["water"].astype(int)
            s.obs = obs
            s.dates = sorted(obs["date"].unique().tolist())
            g = obs.groupby("cell_id")
            cells = g.agg(lat=("lat", "first"), lng=("lng", "first"),
                          passes=("water", "size"), wet=("water", "sum")).reset_index()
            cells["share"] = cells["wet"] / cells["passes"]
            cells["permanent"] = cells["share"] >= PERMANENT_WATER_SHARE
            cells["flood_passes"] = np.where(cells["permanent"], 0, cells["wet"])
            s.cells = cells

        fire_path = data_dir / "fire_points.csv"
        if fire_path.exists():
            s.fires = pd.read_csv(fire_path, dtype={"date": str})
        return s

    # ---------- coverage ----------
    def in_flood_coverage(self, lat: float, lng: float) -> bool:
        if self.cells.empty:
            return False
        d = haversine_m(lat, lng, self.cells["lat"].values, self.cells["lng"].values)
        return bool(d.min() <= 400)

    # ---------- flood ----------
    def flood_at(self, lat: float, lng: float) -> dict:
        if not self.in_flood_coverage(lat, lng):
            return {"covered": False}
        c = self.cells
        d = haversine_m(lat, lng, c["lat"].values, c["lng"].values)
        c = c.assign(dist=d)
        flooded = c[c["flood_passes"] > 0]
        perm = c[c["permanent"]]

        def ring(r):
            sub = flooded[flooded["dist"] <= r]
            return int(sub["flood_passes"].max()) if len(sub) else 0

        near_cells = c[c["dist"] <= 150]["cell_id"]
        o = self.obs[self.obs["cell_id"].isin(near_cells)]
        o = o[~o["cell_id"].isin(perm["cell_id"])]
        per_date = o.groupby("date")["water"].max().reindex(self.dates, fill_value=0)
        wet_dates = [dt for dt, v in per_date.items() if v]

        return {
            "covered": True,
            "passes_total": len(self.dates),
            "passes_wet_50m": ring(50),
            "passes_wet_150m": ring(150),
            "passes_wet_500m": ring(500),
            "nearest_flood_m": float(flooded["dist"].min()) if len(flooded) else None,
            "nearest_permanent_water_m": float(perm["dist"].min()) if len(perm) else None,
            "wet_dates": wet_dates,
            "last_wet": wet_dates[-1] if wet_dates else None,
            "timeline": [{"date": dt, "water": int(v)} for dt, v in per_date.items()],
            "first_pass": self.dates[0] if self.dates else None,
            "last_pass": self.dates[-1] if self.dates else None,
        }

    # ---------- fire ----------
    def fire_at(self, lat: float, lng: float, radius_m: float = 5000) -> dict:
        if self.fires.empty:
            return {"covered": bool(self.meta.get("fire_source")), "count": 0, "by_year": {}}
        f = self.fires
        d = haversine_m(lat, lng, f["lat"].values, f["lng"].values)
        near = f.assign(dist=d)[d <= radius_m].sort_values("date")
        by_year = near["date"].str[:4].value_counts().sort_index().to_dict()
        return {
            "covered": True,
            "radius_m": radius_m,
            "count": int(len(near)),
            "count_1km": int((near["dist"] <= 1000).sum()),
            "nearest_m": float(near["dist"].min()) if len(near) else None,
            "last_date": near["date"].iloc[-1] if len(near) else None,
            "by_year": {str(k): int(v) for k, v in by_year.items()},
        }

    # ---------- heatmaps ----------
    def heat_flood(self, date: str | None = None) -> list[dict]:
        if self.cells.empty:
            return []
        if date:
            o = self.obs[(self.obs["date"] == date) & (self.obs["water"] == 1)]
            o = o[~o["cell_id"].isin(self.cells.loc[self.cells["permanent"], "cell_id"])]
            return [{"lat": r.lat, "lng": r.lng, "w": 1.0} for r in o.itertuples()]
        c = self.cells[self.cells["flood_passes"] > 0]
        return [{"lat": r.lat, "lng": r.lng, "w": float(r.flood_passes)} for r in c.itertuples()]

    def heat_fire(self) -> list[dict]:
        if self.fires.empty:
            return []
        w = self.fires["frp"].fillna(1).clip(lower=1, upper=50) if "frp" in self.fires else 1
        return [{"lat": float(a), "lng": float(b), "w": float(c)}
                for a, b, c in zip(self.fires["lat"], self.fires["lng"], np.broadcast_to(w, len(self.fires)))]

    def permanent_water(self) -> list[dict]:
        if self.cells.empty:
            return []
        c = self.cells[self.cells["permanent"]]
        return [{"lat": r.lat, "lng": r.lng} for r in c.itertuples()]
