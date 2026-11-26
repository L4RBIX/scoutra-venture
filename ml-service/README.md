# Scoutra ML service

This is real inference behind the website's analysis workspace. It wraps the supplied ball-detection checkpoint in a small FastAPI service with a background worker. The service:
- stores uploads privately;
- reports real progress;
- returns results in the website's own contract (`src/lib/analysis/types.ts`).

## What it runs

| | |
|---|---|
| Checkpoint | `ball_v21_ft.pth`, supplied by the ML developer; never committed |
| Architecture | **RF-DETR Small** (`rfdetr` 1.11.2, Roboflow, Apache-2.0). It uses a DINOv2-windowed-small encoder and a 3-layer deformable decoder with 300 queries. |
| Classes | `["ball"]`, a single class |
| Input | 768 × 768. Resizing, normalisation and box rescaling are done by `RFDETR.predict` itself. |
| Threshold | 0.5, the library default |
| Training (from checkpoint metadata) | Kaggle, PyTorch Lightning 2.6.6, 25 epochs max, EMA weights |
| Loading | `RFDETR.from_checkpoint(path)`. This loads weights only: the pickle references only tensors and plain containers, and `trust_checkpoint` stays `False`. |
| Devices tested | Apple M2: MPS (default) and CPU. CUDA is used automatically when present but was not tested here. |

The service does **ball detection only**. The checkpoint contains no player detector, tracker, event logic or rating, so none are produced. See [`docs/ml-integration/CAPABILITIES.md`](../docs/ml-integration/CAPABILITIES.md).

## Run locally

Requires Python 3.11 or 3.12. About 1.2 GB of disk for the environment.

```bash
cd ml-service
python3.12 -m venv .venv
.venv/bin/pip install --no-cache-dir -r requirements.txt
cp .env.example .env                       # set SCOUTRA_ML_MODEL_PATH
set -a; source .env; set +a
.venv/bin/uvicorn scoutra_ml.api:app --host 127.0.0.1 --port 8000
```

Then start the website with the service URL:

```bash
cd ..
NEXT_PUBLIC_SCOUTRA_ANALYSIS_API=http://127.0.0.1:8000 npm run dev
```

Open http://localhost:3000/analysis. The status line under the form should read "Analysis service online · RFDETRSmall (ball) · MPS".

## Tests

```bash
.venv/bin/python -m pytest -q tests
```

- **Model tests:** these are genuine. They load the checkpoint, check it is safe to load, and detect the ball on a real frame at the verified position.
- **Pipeline tests:** decoding, PTS sampling and linking.
- **API tests:** the job lifecycle, ownership, limits, cancel, delete and range video. They use a clearly marked `FakeDetector` for speed.
- **`test_real_end_to_end`:** the real model on real footage, through the API.

Model and real-footage tests skip themselves when the files are absent. Point to them with `SCOUTRA_ML_MODEL_PATH` and `SCOUTRA_TEST_VIDEO`.

## Layout

```
scoutra_ml/
  config.py     settings from environment variables
  detector.py   the checkpoint, loaded once per process (thread-safe)
  video.py      probing and PTS-accurate frame sampling (PyAV, in-process: no shell)
  pipeline.py   sample → detect (batched) → link detections into trajectory segments
  jobs.py       durable job store and one background worker; cancellation, restart recovery, retention
  adapter.py    pipeline artifacts → AnalysisResult (unsupported metrics = null + reason)
  api.py        FastAPI routes (see docs/ml-integration/ANALYSIS_API.md)
```

## Deploying

The frontend stays on Vercel. This service needs a persistent machine, because:
- it loads the model once and keeps it in memory;
- it writes uploads to private storage;
- one job can take minutes.

Vercel functions can't host it. Any small GPU or CPU VM works. Measured on the M2: 151 ms per frame on MPS against 484 ms on CPU, with an identical detection on the test frame. A plain CPU server is therefore about 3× slower; at 10 fps a 30-second clip takes roughly 2.5 minutes instead of 50 s. Set `SCOUTRA_ML_ALLOWED_ORIGINS` to the site's origin, put it behind HTTPS, then set `NEXT_PUBLIC_SCOUTRA_ANALYSIS_API` on Vercel and redeploy. No paid infrastructure has been set up.
