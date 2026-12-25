# RoadFix — Road Intelligence & Maintenance Planner

## GitHub deployment

- Repository: https://github.com/Priyansh0506/InfraMend
- GitHub Pages: https://priyansh0506.github.io/InfraMend/

The frontend is automatically built and deployed by `.github/workflows/deploy-pages.yml`. Set the `VITE_API_URL` repository variable to the public HTTPS FastAPI URL for live database and AI operations. `render.yaml` provides a Render web-service configuration for the backend.

## Project

RoadFix combines road-damage inspection, inspector verification, transparent repair priority scoring and budget-aware maintenance planning.

## Architecture

- React + Vite + TypeScript frontend
- FastAPI + SQLAlchemy + SQLite backend
- Ultralytics YOLOv8 CPU inference
- Leaflet map, Recharts analytics and React Three Fiber preview
- ReportLab PDF and CSV exports

## Setup (Windows)

```powershell
cd c:\Users\priya\Desktop\Pavenex-Roadfix
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python seed.py
uvicorn app.main:app --reload --port 8000
```

Open a second terminal:

```powershell
cd c:\Users\priya\Desktop\Pavenex-Roadfix\frontend
npm install
npm run dev -- --host 0.0.0.0
```

Frontend: http://localhost:5173  
Backend: http://127.0.0.1:8000  
API docs: http://127.0.0.1:8000/docs

## Model

The reference weight `YOLOv8_Small_RDD.pt` is copied to `models/best.pt`. Classes:

- Pothole
- Longitudinal Crack
- Transverse Crack
- Alligator Crack

No accuracy claim is made beyond the reference repository's training description. The model was not retrained or independently evaluated in this workspace.

## Priority Algorithm

`score = 40*(severity/5) + 30*(traffic/5) + 20*(proximity/5) + 10*(min(days_pending,30)/30)`

High >= 75, Medium >= 50, Low < 50. Prototype weights only; not an official engineering standard.

## Budget Algorithms

- Priority First sorts descending priority, with ID tie-breaking, and skips repairs that do not fit remaining budget.
- Optimized uses integer-currency 0/1 dynamic-programming knapsack to maximize sum of priority scores.

## Demo Data

Run `python seed.py`. It creates 10 fictional records with `DEMO-` IDs and is idempotent. Demo records are clearly labeled in the UI and CSV.

## Tests

Backend algorithm tests passed: `5 passed`.

Frontend production build passed.

## Remaining Items

- Independent model evaluation and mAP/precision/recall measurement remain to be run on a project-owned dataset.
- Browser automation and full WebGL visual testing remain to be completed with a live backend.
- Leaflet tile availability depends on internet access; core app remains local.
