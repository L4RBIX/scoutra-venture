"""The supplied ball detector, loaded once per process.

Checkpoint (inspected without unpickling, then loaded weights-only by rfdetr's own loader):
  model_name RFDETRSmall · rfdetr 1.11.2 · encoder dinov2_windowed_small · resolution 768 · class_names ["ball"]
  trained on Kaggle (PyTorch Lightning 2.6.6), best weights = EMA. Preprocessing, resizing and postprocessing are the
  rfdetr library's own (RFDETR.predict); nothing here re-implements them.
"""
from __future__ import annotations

import logging
import threading
import time
import warnings
from dataclasses import dataclass
from pathlib import Path
from typing import Sequence

from PIL import Image

log = logging.getLogger("scoutra.ml")


@dataclass(frozen=True)
class Box:
    cls: str
    x1: float
    y1: float
    x2: float
    y2: float
    conf: float


class BallDetector:
    """Thread-safe wrapper: one model instance, inference serialised (the GPU/MPS is the bottleneck anyway)."""

    def __init__(self, model_path: Path, device: str = "auto", threshold: float = 0.5):
        if not model_path.is_file():
            raise FileNotFoundError(f"Model checkpoint not found: {model_path.name}")
        import torch  # local imports: the API process starts even when the ML stack is missing
        from rfdetr import RFDETR

        dev = device
        if dev == "auto":
            dev = "cuda" if torch.cuda.is_available() else "mps" if torch.backends.mps.is_available() else "cpu"
        t0 = time.perf_counter()
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            # trust_checkpoint=False (default): weights-only torch.load; a checkpoint needing full pickle is refused
            self.model = RFDETR.from_checkpoint(str(model_path), device=dev)
        self.load_seconds = time.perf_counter() - t0
        cfg = self.model.model_config
        self.device = str(getattr(cfg, "device", dev))
        self.resolution = int(cfg.resolution)
        self.class_names: list[str] = list(getattr(self.model, "class_names", None) or ["ball"])
        self.model_name = type(self.model).__name__
        self.threshold = threshold
        self.checkpoint = model_path.name
        self._lock = threading.Lock()
        log.info("loaded %s (%s) on %s in %.1fs", self.model_name, self.checkpoint, self.device, self.load_seconds)

    def info(self) -> dict:
        return {
            "name": self.model_name, "checkpoint": self.checkpoint, "classes": self.class_names, "resolution": self.resolution,
            "device": self.device, "threshold": self.threshold, "framework": "rfdetr 1.11.2 (Roboflow, Apache-2.0)",
        }

    def detect(self, images: Sequence[Image.Image]) -> list[list[Box]]:
        """Boxes in the source image's own pixel coordinates (rfdetr rescales from the 768² model input)."""
        if not images:
            return []
        with self._lock, warnings.catch_warnings():
            warnings.simplefilter("ignore")
            out = self.model.predict(list(images), threshold=self.threshold, include_source_image=False)
        if not isinstance(out, list):
            out = [out]
        result: list[list[Box]] = []
        for det in out:
            boxes = []
            for xyxy, conf, cid in zip(det.xyxy, det.confidence, det.class_id):
                name = self.class_names[int(cid)] if 0 <= int(cid) < len(self.class_names) else str(int(cid))
                boxes.append(Box(name, *(float(v) for v in xyxy), conf=float(conf)))
            result.append(boxes)
        return result


_detector: BallDetector | None = None
_detector_error: str | None = None
_detector_lock = threading.Lock()


def get_detector(model_path: Path, device: str, threshold: float) -> BallDetector:
    """The process-wide detector (loaded on first use, then reused for every job)."""
    global _detector, _detector_error
    with _detector_lock:
        if _detector is None:
            try:
                _detector = BallDetector(model_path, device, threshold)
                _detector_error = None
            except Exception as e:  # noqa: BLE001 — reported through /v1/health and the job error
                _detector_error = f"{type(e).__name__}: {e}"
                raise
        return _detector


def detector_status() -> tuple[BallDetector | None, str | None]:
    return _detector, _detector_error
