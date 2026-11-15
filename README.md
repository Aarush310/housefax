# HouseFax: a satellite background check for any home

*Daft shows you the kitchen. HouseFax shows you what the satellites saw.*

Built for NASA Space Apps 2026 (HackAthlone), challenge **Dancing with the SARs**.

**Live:** https://housefax-three.vercel.app · **30-second demo:** https://housefax-three.vercel.app/demo/housefax-30s.mp4

**Live:** https://housefax-three.vercel.app · [Try a flooded example](https://housefax-three.vercel.app/app?lat=53.32680&lng=-7.98060&q=Callows%20farmhouse%2C%20Clonmacnoise)

## The problem
About **50,000 Irish households** already sit in high-risk flood zones, rising to ~78,000 by 2100
([Central Bank of Ireland](https://edit.centralbank.ie/publication/research-publications/staff-insights/household-exposure-to-flooding)).
One flood can make a home uninsurable, and the official flood maps
[don’t show individual properties](https://www.oireachtas.ie/en/debates/question/2024-02-07/127/).
Buyers and renters usually find out after they sign. HouseFax shows them before.

## Real data
- **Flooding:** 7 NASA-ISRO NISAR L2 GCOV radar passes over the Shannon (Athlone to Shannonbridge), 19 Jun to 29 Oct 2026, via ASF DAAC.
  Water is detected per 150 m cell from HV darkness + smoothness + HH (thresholds measured on the real scenes; see `etl/nisar_flood.py`).
- **Fire:** NASA FIRMS MODIS + VIIRS detections, 2001-2025, harmonised and de-duplicated (`etl/firms_fires.py`).
- **River:** live OPW water level at Athlone Weir (waterlevel.ie, CC BY 4.0).

## What’s in the repo
| Folder | What it is |
|---|---|
| `backend/` | FastAPI API: scoring, heatmaps, report, river, chat (`/api/*`) |
| `frontend/` | React + Vite + Tailwind web app (landing page and `/app` map) |
| `etl/` | Scripts that turn NISAR and FIRMS data into `backend/data/` |
| `extension/` | Chrome extension that grades Daft.ie listings |
| `mobile/` | Expo app (wraps the web app) |
| `api/`, `vercel.json` | Vercel deployment |
Type an address, or tap the map. HouseFax checks every NASA-ISRO **NISAR** radar pass for standing water
(radar sees through Irish cloud, day and night) and every **NASA FIRMS** fire detection nearby. You get:

- a 0-100 score with a grade and a plain-English verdict
- a flood timeline (one bar per radar pass); tap a bar to see that day on the map
- a heatmap of flooding and fires, with a play button that animates the whole flood season
- questions to ask the landlord or seller, a printable PDF report and a share link
- a landing page (`/`), the map app (`/app`), and a native mobile app (`mobile/`, Expo)

## Run it (2 minutes)

Needs Python 3.10+ and Node 18+.

```bash
./start.sh            # builds the web app, serves everything on http://localhost:8000
```

Without a Google key the map falls back to free OpenStreetMap tiles, so the app always works.

### Add Google Maps (recommended for the demo)

1. In Google Cloud, enable **Maps JavaScript API**, **Places API (New)** and **Geocoding API**; create an API key.
   Restrict it to HTTP referrers `localhost:*` and your deployed domain.
2. `cp frontend/.env.example frontend/.env` and set `VITE_GOOGLE_MAPS_API_KEY=...`
   (optional `VITE_GOOGLE_MAP_ID`; the built-in `DEMO_MAP_ID` works for testing).
3. Run `./start.sh` again. You now get Google address/Eircode autocomplete, reverse geocoding on tap and the dark Google map.

Heatmaps use **deck.gl** on top of Google Maps: Google removed its own HeatmapLayer in May 2026 and
recommends deck.gl instead. Zoomed out you see a heatmap; zoomed in (14+) you see the actual ~150 m radar cells.

### Develop with hot reload

```bash
cd backend && uvicorn app.main:app --reload --port 8000     # API
cd frontend && npm run dev                                  # UI on :5173, proxies /api to :8000
```

## Ask HouseFax (local AI chat) and the live river

- **Live Shannon level:** every report shows the OPW gauge at Athlone Weir (waterlevel.ie, every 15 minutes):
  current level, 24-hour and 7-day change, a 5-week chart and whether it's rising. The last good download is
  saved to `backend/data/`, so the card still works (marked "cached") if the venue Wi-Fi drops.
- **Ask HouseFax:** a chat assistant that runs on your own laptop with Ollama. It answers only from the home's
  satellite record, the live river level and how HouseFax works, and it never promises a home will or won't flood.
  1. Install Ollama from https://ollama.com and open it.
  2. In Terminal: `ollama pull llama3.2` (about 2 GB, one time).
  3. Restart `./start.sh`. The chat footer says "Runs privately on this computer" when it's connected.
  Use a different model with `OLLAMA_MODEL=qwen2.5:7b ./start.sh`. If Ollama isn't running, the chat still
  answers simple questions from the same data.

## Mobile app (iPhone and Android)

The app in `mobile/` is an Expo app that wraps the HouseFax map in a native shell (icon, splash,
location, back gestures, offline screen). Fastest way to run it on your phone:

```bash
./start.sh                       # terminal 1: serves HouseFax on port 8000 (all network interfaces)
cd mobile && npm install && npx expo start    # terminal 2
```

Install **Expo Go** from the App Store or Play Store, scan the QR code, and the app opens straight
into the map. It finds your computer automatically; the phone and computer must be on the same Wi-Fi.
If you deploy HouseFax online, set `EXPO_PUBLIC_HOUSEFAX_URL` in `mobile/.env` and it works anywhere.
For App Store / Play Store builds: `npx eas-cli@latest build`.

If you use a Google Maps key, add your computer's local address (e.g. `http://192.168.1.20:8000/*`)
to the key's allowed referrers so the map loads on the phone.

## Load the REAL satellite data (do this before judging)

The repo ships with **demo data**: simulated water on the real NISAR pass dates over Athlone. The app shows a
yellow **Demo data** badge until you replace it.

```bash
pip install -r etl/requirements.txt

# 1) Floods from NISAR radar: needs a free NASA Earthdata login (https://urs.earthdata.nasa.gov)
export EARTHDATA_USERNAME=... EARTHDATA_PASSWORD=...
python etl/nisar_flood.py --max-scenes 4      # quick test first
python etl/nisar_flood.py                     # all ~43 passes over Athlone (Jun to Oct 2026)

# 2) Fires from NASA FIRMS (MODIS + VIIRS, harmonized): free MAP_KEY
export FIRMS_MAP_KEY=...                      # https://firms.modaps.eosdis.nasa.gov/api/map_key/
python etl/firms_fires.py

# restart the API; the badge disappears once both sources are real
```

`nisar_flood.py` streams only the pixels inside the area from each GCOV file
(`/science/LSAR/GCOV/grids/frequencyA/HHHH`), converts to dB, picks a per-scene water threshold (Otsu, clamped to
-23 to -15 dB), and summarises into ~150 m cells. Cells wet on 85%+ of passes are treated as the river or lake itself.

## How the score works (shown in the app too)

| Signal | Penalty |
| --- | --- |
| Water seen by radar at the spot (50 m) | -45, plus -2 per wet pass (max -65) |
| Water within 150 m | -30, plus -1 per wet pass |
| Water within 500 m | -12 |
| Flooding within 1 km | -4 |
| River or lake within 200 m | -4 |
| Fire detections within 5 km | -5 (1-2), -10 (3-9), -20 (10+); -5 more if within 1 km |

Grades: A 85+, B 70+, C 50+, D 30+, E below 30. Outside the processed area the app gives **no score**
rather than a falsely reassuring 100.

## API

| Endpoint | What it returns |
| --- | --- |
| `GET /api/check?lat=&lng=` | score, grade, flood + fire evidence, timeline, questions |
| `GET /api/heatmap?layer=flood\|fire\|water[&date=YYYY-MM-DD]` | points for the map |
| `GET /api/report?lat=&lng=&address=` | printable HTML report (Save as PDF) |
| `POST /api/explain` | optional AI rewrite of the summary (set `ANTHROPIC_API_KEY` or `GROQ_API_KEY`); only the computed numbers are sent |
| `GET /api/meta` | data mode, sources, pass dates, sample places |
| `GET /api/river` | live Shannon level at Athlone: latest, 24 h and 7 day change, trend, 5-week series |
| `POST /api/chat` | Ask HouseFax: `{messages, place}` in, streamed plain-text answer out (local Ollama) |
| `GET /api/chat/status` | whether Ollama is running and the model is installed |

## Honest limits (say them in the pitch)

- L-band radar finds **open water**; flooded grass or trees can look bright (double bounce), so floods under vegetation may be under-counted.
- Public NISAR data starts June 2026, so this is one season. Next step: add Sentinel-1 radar back to 2015.
- Satellite observations show what was seen on each pass, not a guarantee of future risk. HouseFax points people to floodinfo.ie and their insurer.

## Project layout

```
backend/   FastAPI app (app/), scoring rules, demo-data generator (scripts/), data files (data/)
frontend/  React + Vite + Tailwind: landing page and map app, Google Maps (@vis.gl/react-google-maps) + deck.gl heatmaps
mobile/    Expo (React Native) app that wraps the map app
qa/        radar quality-check images (also the landing-page hero)
etl/       Real-data scripts: NISAR flood detection, NASA FIRMS fire harmonization
```

Data: NASA-ISRO NISAR via ASF DAAC; NASA FIRMS (MODIS, VIIRS). Map: Google Maps Platform, or © OpenStreetMap contributors.


## Chrome extension (Daft.ie)
The `extension/` folder is a Chrome extension that shows the HouseFax check on Daft.ie listings and search results. See `extension/README.md` to install it.


## Use of AI (Super Intelligence) tools
In keeping with NASA Space Apps rules, here is where AI was used:
- **Code:** written by Aarush Prasad with heavy assistance from Claude (Anthropic), an AI coding assistant. This covers the backend, frontend, ETL scripts, Chrome extension and mobile app.
- **Data processing:** the NISAR flood extraction and FIRMS processing scripts were written with Claude. The data itself is unmodified NASA data, processed by those scripts.
- **Demo videos and slides:** edited and laid out with Claude from real screen recordings of the working app. The videos carry an on-screen "AI-assisted edit" label.
- **In the app:** the optional "Ask HouseFax" chat can use a local open model (Llama 3.2 via Ollama). Online it answers only from HouseFax's own data, without a language model.
- No AI-generated images. No NASA logos or branding are used.
