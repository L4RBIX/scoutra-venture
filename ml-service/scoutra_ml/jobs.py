"""Durable local job store + one background worker (the accelerator is the bottleneck, so jobs run one at a time).

storage/jobs/<id>/job.json     status, request, owner token hash (never the token itself)
storage/jobs/<id>/source.<ext> the uploaded video (private: served only to the owner token)
storage/jobs/<id>/result.json  the AnalysisResult once completed
"""
from __future__ import annotations

import hashlib
import json
import logging
import os
import queue
import secrets
import shutil
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from . import pipeline
from .adapter import build_result
from .config import Settings
from .detector import get_detector
from .video import probe as probe_video

log = logging.getLogger("scoutra.jobs")

STAGES = [
    {"stage": "preparing", "label": "Validating video", "detail": "Decoding the file and reading its frame timing"},
    {"stage": "detecting", "label": "Detecting the ball", "detail": "Running the Scoutra ball model on sampled frames"},
    {"stage": "tracking", "label": "Linking detections", "detail": "Joining ball detections into trajectory segments"},
    {"stage": "generating_report", "label": "Building the report", "detail": "Writing the result with its coverage and limits"},
]
TERMINAL = {"completed", "failed", "canceled"}


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class JobStore:
    def __init__(self, settings: Settings):
        self.s = settings
        self.root = settings.storage_dir / "jobs"
        self.root.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._cancel: set[str] = set()
        self._q: "queue.Queue[str]" = queue.Queue()
        self._recover()
        threading.Thread(target=self._worker, name="scoutra-worker", daemon=True).start()
        threading.Thread(target=self._janitor, name="scoutra-janitor", daemon=True).start()

    # ---------- files ----------
    def dir(self, job_id: str) -> Path:
        # ids are generated here (hex); refuse anything else so a request can never point outside the store
        if not job_id.isalnum() or len(job_id) != 32:
            raise KeyError(job_id)
        return self.root / job_id

    def _read(self, job_id: str) -> dict:
        p = self.dir(job_id) / "job.json"
        if not p.is_file():
            raise KeyError(job_id)
        return json.loads(p.read_text())

    def _write(self, job: dict) -> None:
        d = self.dir(job["id"])
        tmp = d / "job.json.tmp"
        tmp.write_text(json.dumps(job))
        os.replace(tmp, d / "job.json")       # atomic: a crash never leaves a half-written status

    # ---------- public ----------
    def new_job_dir(self) -> tuple[str, Path]:
        job_id = secrets.token_hex(16)
        d = self.root / job_id
        d.mkdir(parents=True)
        return job_id, d

    def create(self, job_id: str, request: dict, source: Path, sha256: str) -> tuple[dict, str]:
        token = secrets.token_urlsafe(24)
        job = {
            "id": job_id, "createdAt": now(), "request": request, "provider": "live", "stages": STAGES,
            "owner": _hash(token), "source": source.name, "sha256": sha256,
            "status": {"stage": "queued", "progress": None, "stageProgress": None, "message": "Waiting for the analysis worker", "error": None, "lastStage": None, "updatedAt": now()},
        }
        with self._lock:
            self._write(job)
        self._q.put(job_id)
        return job, token

    def get(self, job_id: str, token: str | None) -> dict:
        job = self._read(job_id)
        if not token or not secrets.compare_digest(job["owner"], _hash(token)):
            raise KeyError(job_id)            # not yours = not found (no existence oracle)
        return job

    def public(self, job: dict) -> dict:
        return {k: job[k] for k in ("id", "createdAt", "request", "status", "provider", "stages")}

    def result(self, job_id: str) -> dict:
        return json.loads((self.dir(job_id) / "result.json").read_text())

    def source(self, job_id: str) -> Path:
        job = self._read(job_id)
        return self.dir(job_id) / job["source"]

    def cancel(self, job_id: str) -> dict:
        with self._lock:
            job = self._read(job_id)
            if job["status"]["stage"] in TERMINAL:
                return job
            self._cancel.add(job_id)
            if job["status"]["stage"] == "queued":
                self._set(job, "canceled", None, None, "Analysis canceled", last=job["status"]["stage"])
            return self._read(job_id)

    def delete(self, job_id: str) -> None:
        with self._lock:
            self._cancel.add(job_id)
            shutil.rmtree(self.dir(job_id), ignore_errors=True)

    # ---------- internals ----------
    def _set(self, job: dict, stage: str, progress: float | None, stage_progress: float | None, message: str | None,
             error: dict | None = None, last: str | None = None) -> None:
        job["status"] = {"stage": stage, "progress": progress, "stageProgress": stage_progress, "message": message,
                         "error": error, "lastStage": last, "updatedAt": now()}
        self._write(job)

    def _update(self, job_id: str, **kw: Any) -> None:
        with self._lock:
            try:
                job = self._read(job_id)
            except KeyError:
                return
            if job["status"]["stage"] in TERMINAL:
                return
            self._set(job, **kw)

    def _recover(self) -> None:
        """After a restart: unfinished jobs cannot resume mid-video, so they fail with a clear reason (results kept)."""
        for d in self.root.iterdir():
            try:
                job = json.loads((d / "job.json").read_text())
            except Exception:  # noqa: BLE001
                continue
            if job["status"]["stage"] not in TERMINAL:
                self._set(job, "failed", None, None, None, {"code": "service_restarted", "message": "The analysis service restarted while this video was being processed. Start the analysis again."}, last=job["status"]["stage"])

    def _worker(self) -> None:
        while True:
            job_id = self._q.get()
            try:
                self._process(job_id)
            except Exception:  # noqa: BLE001
                log.exception("job %s crashed", job_id)

    def _process(self, job_id: str) -> None:
        try:
            job = self._read(job_id)
        except KeyError:
            return
        if job["status"]["stage"] in TERMINAL or job_id in self._cancel:
            return
        stop = lambda: job_id in self._cancel  # noqa: E731
        stage_order = [s["stage"] for s in STAGES]
        weights = {"preparing": 0.03, "detecting": 0.9, "tracking": 0.03, "generating_report": 0.04}

        def progress(stage: str, sp: float | None, msg: str) -> None:
            if stop():
                return
            base = sum(weights[s] for s in stage_order[: stage_order.index(stage)])
            overall = base + weights[stage] * sp if sp is not None else None
            self._update(job_id, stage=stage, progress=round(overall, 4) if overall is not None else None, stage_progress=sp, message=msg)

        t0 = time.perf_counter()
        current = "preparing"
        try:
            progress("preparing", None, "Decoding the file and reading its frame timing")
            src = self.dir(job_id) / job["source"]
            pr = probe_video(src)
            detector = get_detector(self.s.model_path, self.s.device, self.s.ball_threshold)
            current = "detecting"
            art = pipeline.run(src, pr, detector, self.s.sample_fps, self.s.batch_size, progress, stop)
            current = "generating_report"
            progress("generating_report", None, "Writing the result with its coverage and limits")
            art.timings["totalSec"] = round(time.perf_counter() - t0, 2)
            result = build_result(job, art, detector.info(), detector.load_seconds)
            (self.dir(job_id) / "result.json").write_text(json.dumps(result))
            with self._lock:
                job = self._read(job_id)
                self._set(job, "completed", 1.0, 1.0, None)
        except pipeline.Canceled:
            with self._lock:
                try:
                    job = self._read(job_id)
                    self._set(job, "canceled", None, None, "Analysis canceled", last=current)
                except KeyError:
                    pass
        except Exception as e:  # noqa: BLE001
            log.exception("job %s failed", job_id)
            code = getattr(e, "code", "analysis_failed")
            msg = getattr(e, "message", None) or "The analysis failed on the server. Try again, or try a shorter MP4 (H.264) clip."
            with self._lock:
                try:
                    job = self._read(job_id)
                    self._set(job, "failed", None, None, None, {"code": code, "message": msg}, last=current)
                except KeyError:
                    pass
        finally:
            self._cancel.discard(job_id)

    def _janitor(self) -> None:
        while True:
            cutoff = time.time() - self.s.retention_hours * 3600
            for d in list(self.root.iterdir()):
                try:
                    if (d / "job.json").stat().st_mtime < cutoff:
                        shutil.rmtree(d, ignore_errors=True)
                except FileNotFoundError:
                    pass
            time.sleep(1800)
