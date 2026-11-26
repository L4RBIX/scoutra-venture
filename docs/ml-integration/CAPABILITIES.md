# Scoutra ML: what the supplied files can do

Inspected and tested on 2026-11-26. The file supplied was `ball_v21_ft.pth`, 129 MB. No code, configuration, tracker or other model was supplied with it.

## 1. The checkpoint

The pickle was read with a restricted unpickler that executes nothing. It references only `collections.OrderedDict`, `torch._utils._rebuild_tensor_v2` and three tensor storage types, so it is safe to load weights-only.

| Field | Value |
|---|---|
| Container | PyTorch zip; a dict with `model` (488 tensors), `args`, `model_name`, `model_config`, `rfdetr_version`, `state_dict`, Lightning loop/callback state and EMA weights |
| Architecture | `RFDETRSmall`: encoder `dinov2_windowed_small`, patch 16, 2 windows, 3 decoder layers, hidden size 256, 300 queries, two-stage, deformable cross-attention |
| Library | `rfdetr` 1.11.2 (Roboflow, Apache-2.0); the model card in the checkpoint says Apache-2.0 |
| Classes | `["ball"]` (`num_classes` 1) |
| Input | 768 × 768 (`resolution`), library preprocessing |
| Training | Kaggle (`/kaggle/temp/ds`, `dataset_file: roboflow`), PyTorch Lightning 2.6.6, lr 5e-5, batch 6 × 3 accumulation, up to 25 epochs with early stopping, EMA (best = EMA) |
| Starting weights | `ball_v2_small.pth`, an earlier ball model from the same team |

## 2. Capability matrix

| Capability | Status | Evidence |
|---|---|---|
| Ball detection | **Implemented and tested** | The checkpoint loads and detects the ball at the verified position on real frames (tests `test_model.py`, `test_real_end_to_end`) |
| Ball trajectory (linked detections) | **Experimental** | Our linking of per-frame detections (gap ≤ 3 samples, jump ≤ 12% of the frame diagonal per sample). It doesn't detect camera cuts. |
| Video ingestion, PTS sampling | Implemented and tested | PyAV decoding, presentation-time sampling, VFR-safe (`test_pipeline.py`) |
| Player detection | **Missing** | No player model supplied |
| Player tracking and identity linking | Missing | No tracker (the historical McByte++ / ReID components weren't supplied) |
| Player segmentation | Missing | — |
| Jersey numbers, team classification | Missing | — |
| Pitch calibration | Missing | Positions stay in image pixels |
| Camera-cut / replay detection | Missing | — |
| Pass candidates, release, reception, attribution | Missing | Needs player tracks and the v07–v09 event code |
| Dribbles, shots, defensive events | Missing | — |
| Movement statistics, player heatmaps | Missing | Need a tracked player |
| Player-level report | Missing | The report describes the ball detections and states what's unavailable |
| Scoutra Rating | Missing | No counted player actions; the UI shows "Insufficient data for rating" |

## 3. Files to request from the ML developer

To go beyond ball detection, the following are needed, each with its exact version:
- **Player detection:** the person/player detector weights and their config. For the historical pipeline, these were RF-DETR / RF768 weights.
- **Tracking:** the multi-object tracker (McByte++ or its replacement) with its config, plus Sports-ReID weights if identity linking is wanted.
- **Events:** the pipeline code itself: the `scoutra analyze` package with the v07/v08/v09 profiles, the candidate generators, the scene filter, the verifier and the attribution logic.
- **Calibration:** model weights, if spatial metrics in metres are needed.
- **Evaluation:** a labelled evaluation clip, so accuracy can be reported instead of left unknown.
- **Verified example:** one historical recording with its run artifacts, which would enable the "verified example" mode.

## 4. Measured performance

All measurements on an Apple M2 (16 GB), PyTorch 2.15, rfdetr 1.11.2, the checkpoint at 768 px:

| Video | Duration | Resolution | Sampled frames (10 fps) | Ball found | Inference | Total pipeline | Peak RSS |
|---|---|---|---|---|---|---|---|
| Youth league match capture (`2026-04-23 17-59-20.mp4`) | 32.5 s | 1280×720 | 325 | 152 (47%) | 49.0 s (151 ms/frame, MPS) | 50.9 s | 779 MB |
| Youth match clip (`scoutra-demo-match.mp4`) | 9.1 s | 1280×576 | 91 | 60 (66%) | 169 ms/frame (MPS) | 16 s | — |

Other measurements:
- **Model load:** 0.45–1.0 s, once per process.
- **Batching:** batches of 4 cut per-frame time by about 3% on MPS (141 → 137 ms; batches of 8: 132 ms).
- **CPU:** 484 ms per frame on the M2's CPU, with an identical detection (box `[842, 351, 852, 362]`, confidence 0.776) on the test frame.
- **Result size:** 40 KB of JSON for the 32-second clip.
- **Accuracy:** no figure is claimed. The model has not been evaluated against labelled footage here.
