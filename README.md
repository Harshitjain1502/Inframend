# InfraMend

InfraMend is a road-damage inspection and repair-budget planning system for municipal road teams. It connects uploaded evidence, inspector-reviewed findings, transparent priority scoring, repair planning and downloadable reports.

## Deployment

- Repository: https://github.com/Priyansh0506/InfraMend
- GitHub Pages: https://priyansh0506.github.io/InfraMend/
- The frontend is built by `.github/workflows/deploy-pages.yml`.
- `render.yaml` retains the existing Render FastAPI service configuration.

Set the GitHub Actions repository variable `VITE_API_URL` to the public HTTPS URL of the deployed FastAPI service. The browser cannot reach a backend running only on your computer.

## Stack

- React, Vite and TypeScript
- FastAPI, SQLAlchemy and SQLite
- Ultralytics YOLO weights at `models/best.pt`
- Leaflet, Recharts and the existing React Three Fiber road preview
- ReportLab PDF and CSV exports

## Run Locally (Windows)

Use Python 3.12 for the pinned Ultralytics/PyTorch environment.

```powershell
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python seed.py
python -m uvicorn app.main:app --reload --port 8000
```

In a second terminal, from the project root:

```powershell
cd frontend
npm ci
npm run dev
```

Open the Vite URL printed in the terminal (normally http://localhost:5173). The API is at http://127.0.0.1:8000 and its interactive docs are at http://127.0.0.1:8000/docs.

The frontend defaults to `http://127.0.0.1:8000`. Set `VITE_API_URL` in `frontend/.env.local` only when using a different API URL:

```dotenv
VITE_API_URL=http://127.0.0.1:8000
```

Backend environment variables are optional:

- `CORS_ORIGINS`: comma-separated allowed browser origins; localhost origins and GitHub Pages are supported by default.
- `INFRAMEND_DB_PATH`: SQLite database path. Default: `roadfix.db` in the project root.
- `INFRAMEND_UPLOAD_DIR`: persisted photo/report directory. Default: `uploads` in the project root.

For Render, attach a persistent disk before setting `INFRAMEND_DB_PATH` and `INFRAMEND_UPLOAD_DIR` to paths on that disk. The free service filesystem is ephemeral; without a persistent disk, SQLite records and uploaded photos can be lost on restart.

## Inspection Flow

1. Upload a JPG/PNG road photo (maximum 10 MB) and enter road, location and inspection date.
2. Run the trained detector when it reports ready, or choose clearly labelled Manual Demo Mode.
3. Review model candidates or draw finding boxes on the exact uploaded photo. Edit damage type, acceptance and inspector-entered dimensions.
4. Confirm severity, damage extent, traffic, location impact, wait time, repair estimate and notes.
5. Review the factor breakdown and save the record as Verified.
6. Open the saved inspection, update its status, plan the repair and download its photo/finding PDF.

Model detections and inspector annotations are kept distinct. Manual Demo Mode never fabricates inference or confidence scores and never places fixed boxes on an unrelated image. A verified no-damage result can be saved explicitly.

## Model and Priority

`models/best.pt` is present and loads with the pinned local environment. The model exposes longitudinal crack, transverse crack, alligator crack and pothole classes (the model's plural `Potholes` label is displayed as `Pothole`). Inference results still require inspector review. No accuracy, precision or recall claim is made; independent evaluation on a labelled project-owned dataset has not been performed.

The prototype priority score is:

```text
35% severity + 25% damage extent + 25% traffic exposure
+ 10% location impact + 5% days pending
```

Each 1–5 factor is normalized to its weight. Damage extent is capped at 2 m² for scoring. High is 75+, Medium is 50–74.9, and Low is below 50. These are planning weights, not an official engineering standard. Repair estimates are editable INR inputs.

Budget planning offers priority-first selection and a 0/1 knapsack optimizer. Both return selected work, deferred work and remaining budget; saved plans can be exported as PDF.

## Demo Data

Run `python seed.py` from `backend` to insert 10 idempotent fictional Indian-road records. Their IDs begin with `DEMO-`, and the UI/CSV mark them as demo data. Seed records intentionally have no inspection photos; use a real or explicitly synthetic local JPG/PNG for the complete upload-to-report walkthrough.

## Tests

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -q
```

The backend suite covers priority scoring, budget selection, photo validation/storage, manual fallback, persistence, status totals and PDF/CSV exports. Frontend production validation is `cd frontend; npm run build`.

## Two-Minute College Demo

1. Start the backend and frontend using the commands above; seed data once with `python seed.py`.
2. Open **Dashboard** and point out saved demo counts; filter by High priority or Pending and open one `DEMO-` record.
3. Choose **New Inspection**, upload a road JPG/PNG, and enter a road name, area and date.
4. Choose **Run model** to show actual inference, or **Start Demo Mode** to manually draw a region on that uploaded image. Do not describe manual findings as AI output.
5. Edit the finding type and dimensions; continue to verification and set severity, extent, traffic, location impact and INR estimate.
6. Review the visible score factors and save as Verified. Show the saved photo/report page and change status to Assigned, then Completed.
7. Open History to find the new ID, then download its inspection PDF. Return to Dashboard to show live totals changed.

## Known Limits

- Demo seed rows are fictional and do not include photos.
- The model was load-tested and inference was exercised, but it has not been independently evaluated for accuracy.
- Map tiles require internet access.
- Render needs persistent storage configured to retain SQLite and uploaded files across service restarts.
