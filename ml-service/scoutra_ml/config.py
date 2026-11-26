"""Service configuration, from environment variables (see ../.env.example). Nothing here is sent to the browser."""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path


def _env(name: str, default: str) -> str:
    return os.environ.get(name, default).strip()


@dataclass(frozen=True)
class Settings:
    # the supplied checkpoint (RF-DETR Small, one class: "ball"). Never bundled with the frontend
    model_path: Path = field(default_factory=lambda: Path(_env("SCOUTRA_ML_MODEL_PATH", str(Path.home() / "Downloads" / "ball_v21_ft.pth"))))
    # auto | cpu | mps | cuda
    device: str = field(default_factory=lambda: _env("SCOUTRA_ML_DEVICE", "auto"))
    # the model's own default (rfdetr predict threshold). Change only with a documented reason
    ball_threshold: float = field(default_factory=lambda: float(_env("SCOUTRA_ML_BALL_THRESHOLD", "0.5")))
    # frames per second of source video sent to the detector (the historical pipeline sampled at 10 Hz)
    sample_fps: float = field(default_factory=lambda: float(_env("SCOUTRA_ML_SAMPLE_FPS", "10")))
    batch_size: int = field(default_factory=lambda: int(_env("SCOUTRA_ML_BATCH", "4")))
    storage_dir: Path = field(default_factory=lambda: Path(_env("SCOUTRA_ML_STORAGE", str(Path(__file__).resolve().parent.parent / "storage"))))
    max_upload_mb: int = field(default_factory=lambda: int(_env("SCOUTRA_ML_MAX_UPLOAD_MB", "2048")))
    max_duration_sec: float = field(default_factory=lambda: float(_env("SCOUTRA_ML_MAX_DURATION_SEC", str(20 * 60))))
    retention_hours: float = field(default_factory=lambda: float(_env("SCOUTRA_ML_RETENTION_HOURS", "72")))
    allowed_origins: tuple[str, ...] = field(default_factory=lambda: tuple(o.strip() for o in _env(
        "SCOUTRA_ML_ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000,https://scoutra-ai.vercel.app").split(",") if o.strip()))

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024


def get_settings() -> Settings:
    return Settings()
