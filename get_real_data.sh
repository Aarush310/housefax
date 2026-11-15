#!/usr/bin/env bash
# Fetch REAL NASA data for HouseFax. Run from Terminal on your Mac:  ./get_real_data.sh
#   SCENES=4 ./get_real_data.sh      quick test with 4 radar passes
#   FIRE_SINCE=2005 ./get_real_data.sh   longer fire history (slower; NASA rate-limits big downloads)
set -e
cd "$(dirname "$0")"
[ -d .venv ] || python3 -m venv .venv
source .venv/bin/activate
echo "Checking Python packages (first run can take a few minutes)..."
pip install -q --upgrade pip
pip install -q -r etl/requirements.txt -r backend/requirements.txt

echo "== 1/2 Floods: NISAR radar (asks for your NASA Earthdata login the first time) =="
(cd etl && PYTHONUNBUFFERED=1 python nisar_flood.py --max-scenes "${SCENES:-0}")

echo "== 2/2 Fires: NASA FIRMS (MODIS + VIIRS), since ${FIRE_SINCE:-2015} =="
if [ -z "$FIRMS_MAP_KEY" ]; then
  read -r -p "Paste your FIRMS MAP_KEY (free: https://firms.modaps.eosdis.nasa.gov/api/map_key/): " FIRMS_MAP_KEY
  export FIRMS_MAP_KEY
fi
(cd etl && PYTHONUNBUFFERED=1 python firms_fires.py --since "${FIRE_SINCE:-2015}-01-01")

echo "Done. Restart the app (Ctrl+C, then ./start.sh). The 'Demo data' badge disappears once both sources are real."
