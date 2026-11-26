<div align="center">

# Scoutra AI

**Player-level football analysis from a single camera.**

### [scoutra-ai.vercel.app](https://scoutra-ai.vercel.app)

</div>

---

Reviewing one player's decisions usually means watching a whole match recording. Scoutra links match footage to individual player actions, so a coach can jump straight to the moments that matter and check each one against the original frames.

## What's inside

| | |
|---|---|
| **Story site** | A WebGL scroll story: particle ink, fluid simulation and shader typography. It walks through tracking the play, detecting candidate passes, attributing them to player tracks and exporting video evidence. |
| **Analysis workspace** | `/analysis`: upload a match video, follow progress in real time, then open the report with the video overlay, detection timeline and PDF export. |
| **ML service** | `ml-service/`: FastAPI with an RF-DETR Small model fine-tuned for ball detection. It handles private uploads, measures real progress and returns results in the website's own contract. |

## What we demonstrated

- A manually verified pass from track 16 to track 8, with **0.87 s** from release to reception.
- A **12:15** match recording processed, **7,350** frames sampled.
- **22** clips prepared for blind review.
- **7 of 7** checkpoints recovered by identity linking, in one replay sequence.

## Stack

- **Website:** Next.js 16, React 19, TypeScript, Tailwind v4, three.js, GSAP, Lenis. Hosted on Vercel.
- **ML:** Python 3.12, FastAPI, PyTorch, RF-DETR, PyAV. Hosted on Railway.

## Run locally

```bash
# website
npm install
NEXT_PUBLIC_SCOUTRA_ANALYSIS_API=http://127.0.0.1:8000 npm run dev

# ML service (needs the model checkpoint, which is not in git)
cd ml-service
python3.12 -m venv .venv && .venv/bin/pip install -r requirements.txt
SCOUTRA_ML_MODEL_PATH=/path/to/ball_v21_ft.pth .venv/bin/uvicorn scoutra_ml.api:app --port 8000
```

`npm run check` runs lint, typecheck, tests and the production build.

## Docs

- [Analysis API](docs/ml-integration/ANALYSIS_API.md)
- [Model capabilities](docs/ml-integration/CAPABILITIES.md)
- [ML service](ml-service/README.md)

## Roadmap

We are testing pass detection and player attribution on independently annotated matches. Next come interceptions, shots and player reports.

---

<div align="center">Built for youth football academies and coaches.</div>
