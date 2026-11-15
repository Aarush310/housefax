"""Shared helpers for the HouseFax data scripts."""
import json
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "backend" / "data"
DATA.mkdir(parents=True, exist_ok=True)

# Default area: River Shannon from Lough Ree (Athlone) down to Shannonbridge.
AOI = {"south": 53.262, "west": -8.075, "north": 53.456, "east": -7.905,
       "name": "River Shannon, Athlone to Shannonbridge"}


def update_meta(**fields):
    """Merge fields into backend/data/meta.json; mode becomes 'live' once no source is demo."""
    p = DATA / "meta.json"
    meta = json.loads(p.read_text()) if p.exists() else {}
    meta.update(fields)
    sources = [meta.get("flood_source") or "", meta.get("fire_source") or ""]
    flood_demo = str(meta.get("flood_source", "DEMO")).startswith("DEMO")
    fire_demo = str(meta.get("fire_source", "DEMO")).startswith("DEMO")
    meta["mode"] = "demo" if flood_demo else ("partial" if fire_demo else "live")
    if meta["mode"] == "live":
        meta.pop("notes", None)
    elif meta["mode"] == "partial":
        meta["notes"] = "Flood history is real NISAR radar. Fire layer is simulated until NASA FIRMS data is loaded."
    p.write_text(json.dumps(meta, indent=2))
    return meta
