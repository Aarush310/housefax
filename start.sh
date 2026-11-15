#!/usr/bin/env bash
# One command: build the web app and serve everything at http://localhost:8000
set -e
cd "$(dirname "$0")"

command -v node >/dev/null || { echo "Node.js is missing. Install it from https://nodejs.org (LTS), then run ./start.sh again."; exit 1; }

# Python packages live in the project's own virtual environment (.venv)
[ -d .venv ] || python3 -m venv .venv
source .venv/bin/activate
pip install -q -r backend/requirements.txt

[ -f backend/data/meta.json ] || python backend/scripts/make_demo_data.py

echo "Building the web app..."
(cd frontend && npm install --silent && npm run build --silent)

IP=$(ipconfig getifaddr en0 2>/dev/null || hostname -I 2>/dev/null | awk '{print $1}')
echo ""
echo "HouseFax is running:"
echo "  On this laptop:   http://localhost:8000"
[ -n "$IP" ] && echo "  On your phone:    http://$IP:8000   (same Wi-Fi)"
echo "Press Ctrl+C to stop."
echo ""
# Stop an older HouseFax still holding port 8000, so the fresh data and build are what you see.
OLD=$(lsof -ti tcp:8000 2>/dev/null || true)
[ -n "$OLD" ] && { echo "Stopping the previous HouseFax server..."; kill $OLD 2>/dev/null || true; sleep 1; }
cd backend && python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
