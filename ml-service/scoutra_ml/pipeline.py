"""The real analysis pipeline for the supplied model: sample frames → detect the ball → link detections → artifacts.

Only what the checkpoint can do. No player detection, tracking, events or ratings are produced here, because the
supplied files contain no model or code for them.
"""
from __future__ import annotations

import math
import resource
import time
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Callable

from .detector import BallDetector, Box
from .video import Probe, sample_frames

# linking: a detection joins the current segment if it comes within MAX_GAP sampled frames of the last one and the
# ball moved less than MAX_JUMP of the frame diagonal per sampled step. Otherwise a new segment starts (gaps are kept).
MAX_GAP = 3
MAX_JUMP = 0.12
PIPELINE_VERSION = "scoutra-ml 0.1.0 · ball detection + detection linking"


@dataclass
class FrameResult:
    i: int
    n: int
    t: float
    boxes: list[dict]


@dataclass
class Artifacts:
    probe: dict
    sample_fps: float
    threshold: float
    frames: list[FrameResult] = field(default_factory=list)
    segments: list[dict] = field(default_factory=list)
    timings: dict = field(default_factory=dict)


class Canceled(Exception):
    pass


def link_ball(frames: list[FrameResult], width: int, height: int, fps: float) -> list[dict]:
    diag = math.hypot(width, height)
    segs: list[dict] = []
    cur: list[dict] | None = None
    last_i = -10
    for f in frames:
        balls = [b for b in f.boxes if b["cls"] == "ball"]
        if not balls:
            continue
        b = max(balls, key=lambda x: x["conf"])
        p = {"t": f.t, "frame": f.n, "x": round((b["x1"] + b["x2"]) / 2, 1), "y": round((b["y1"] + b["y2"]) / 2, 1), "conf": round(b["conf"], 3)}
        gap = f.i - last_i
        if cur and gap <= MAX_GAP and math.hypot(p["x"] - cur[-1]["x"], p["y"] - cur[-1]["y"]) <= MAX_JUMP * diag * gap:
            cur.append(p)
        else:
            cur = [p]
            segs.append({"points": cur})
        last_i = f.i
    out = []
    for k, s in enumerate(segs):
        pts = s["points"]
        out.append({"id": f"B{k + 1:03d}", "start": pts[0]["t"], "end": pts[-1]["t"], "points": pts})
    return out


def run(path: Path, probe_: Probe, detector: BallDetector, fps: float, batch: int,
        on_progress: Callable[[str, float | None, str], None], should_stop: Callable[[], bool]) -> Artifacts:
    art = Artifacts(probe=asdict(probe_), sample_fps=fps, threshold=detector.threshold)
    expected = max(1, int(probe_.duration_sec * fps) + 1)
    t0 = time.perf_counter()
    infer = 0.0
    pending: list = []

    def flush():
        nonlocal infer
        if not pending:
            return
        t = time.perf_counter()
        results = detector.detect([p.image for p in pending])
        infer += time.perf_counter() - t
        for p, boxes in zip(pending, results):
            art.frames.append(FrameResult(p.index, p.native_index, p.t, [box_dict(b) for b in boxes]))
        pending.clear()
        done = len(art.frames)
        on_progress("detecting", min(done / expected, 1.0), f"Frame {done} of about {expected} sampled ({fps:g} per second of video)")

    on_progress("detecting", 0.0, f"Frame 0 of about {expected} sampled ({fps:g} per second of video)")
    for fr in sample_frames(path, fps):
        if should_stop():
            raise Canceled()
        pending.append(fr)
        if len(pending) >= batch:
            flush()
    flush()
    decode_infer = time.perf_counter() - t0

    on_progress("tracking", None, "Linking ball detections into trajectory segments")
    art.segments = link_ball(art.frames, probe_.width, probe_.height, fps)
    art.timings = {
        "decodeAndInferSec": round(decode_infer, 2), "inferenceSec": round(infer, 2),
        "msPerFrame": round(infer / max(1, len(art.frames)) * 1000, 1), "sampledFrames": len(art.frames),
        "peakRssMb": round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / (1024 * 1024), 0),
    }
    return art


def box_dict(b: Box) -> dict:
    return {"cls": b.cls, "x1": round(b.x1, 1), "y1": round(b.y1, 1), "x2": round(b.x2, 1), "y2": round(b.y2, 1), "conf": round(b.conf, 3)}
