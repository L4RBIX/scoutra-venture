"""HTTP API for the website (docs/ml-integration/ANALYSIS_API.md). Run: uvicorn scoutra_ml.api:app --port 8000"""
from __future__ import annotations

import hashlib
import json
import logging
import threading
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, File, Form, Header, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse

from . import __version__
from .adapter import CAPABILITIES, CONTRACT_VERSION
from .config import Settings, get_settings
from .detector import detector_status, get_detector
from .jobs import JobStore
from .video import VideoError, probe as probe_video

log = logging.getLogger("scoutra.api")
ALLOWED_EXT = {".mp4", ".mov", ".m4v", ".webm", ".mkv"}
POSITIONS = {"GK", "CB", "FB", "DM", "CM", "AM", "W", "ST"}


def err(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse({"error": {"code": code, "message": message}}, status_code=status)


def create_app(settings: Settings | None = None, preload: bool = True) -> FastAPI:
    s = settings or get_settings()
    store_holder: dict[str, JobStore] = {}

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        store_holder["store"] = JobStore(s)
        if preload:   # load the model in the background so /v1/health answers immediately
            threading.Thread(target=lambda: _try_load(s), daemon=True).start()
        yield

    app = FastAPI(title="Scoutra ML service", version=__version__, lifespan=lifespan)
    app.add_middleware(CORSMiddleware, allow_origins=list(s.allowed_origins), allow_methods=["GET", "POST", "DELETE"],
                       allow_headers=["Authorization", "Content-Type"], max_age=600)

    def store() -> JobStore:
        return store_holder["store"]

    def token_of(authorization: str | None, token: str | None) -> str | None:
        if authorization and authorization.lower().startswith("bearer "):
            return authorization[7:].strip()
        return token

    @app.get("/v1/health")
    def health():
        det, error = detector_status()
        return {
            "status": "ok" if det else ("error" if error else "loading"),
            "service": f"scoutra-ml-service {__version__}", "contractVersion": CONTRACT_VERSION,
            "model": det.info() if det else None, "modelError": error,
            "capabilities": [{"key": k, "label": l, "status": st, "note": n} for k, l, st, n in CAPABILITIES],
            "limits": {"maxUploadMb": s.max_upload_mb, "maxDurationSec": s.max_duration_sec, "sampleFps": s.sample_fps},
        }

    @app.post("/v1/jobs", status_code=201)
    async def create_job(request: Request, video: UploadFile = File(...), request_json: str = Form(..., alias="request")):
        # 1. the request part
        try:
            req = json.loads(request_json)
            if not isinstance(req, dict):
                raise ValueError
        except ValueError:
            return err(400, "bad_request", "The request part must be a JSON object.")
        if req.get("sample"):
            return err(400, "bad_request", "The sample analysis is served by the website, not the analysis service.")
        mode = req.get("mode") if req.get("mode") in ("match", "highlights") else "highlights"
        p = req.get("player") or {}
        jersey = p.get("jersey")
        player = {
            "name": str(p["name"])[:60] if p.get("name") else None,
            "jersey": jersey if isinstance(jersey, int) and 0 <= jersey <= 99 else None,
            "position": p.get("position") if p.get("position") in POSITIONS else None,
            "team": str(p["team"])[:60] if p.get("team") else None,
            "ageGroup": str(p["ageGroup"])[:16] if p.get("ageGroup") else None,
        }
        # 2. the file: a safe stored name, size limit while copying, then real decoding
        cl = request.headers.get("content-length")
        if cl and cl.isdigit() and int(cl) > s.max_upload_bytes + 1024 * 1024:
            return err(413, "too_large", f"The video is larger than the {s.max_upload_mb} MB limit.")
        ext = Path(video.filename or "").suffix.lower()
        ext = ext if ext in ALLOWED_EXT else ".mp4"
        job_id, d = store().new_job_dir()
        dest = d / f"source{ext}"
        h, size = hashlib.sha256(), 0
        try:
            with dest.open("wb") as out:
                while chunk := await video.read(1024 * 1024):
                    size += len(chunk)
                    if size > s.max_upload_bytes:
                        raise VideoError("too_large", f"The video is larger than the {s.max_upload_mb} MB limit.")
                    h.update(chunk)
                    out.write(chunk)
            if size == 0:
                raise VideoError("empty", "The uploaded file is empty.")
            pr = probe_video(dest)
            if pr.duration_sec > s.max_duration_sec:
                raise VideoError("too_long", f"The video is {pr.duration_sec / 60:.1f} minutes long. The limit is {s.max_duration_sec / 60:.0f} minutes.")
        except VideoError as e:
            store().delete(job_id)
            return err(413 if e.code in ("too_large", "too_long") else 415, e.code, e.message)
        meta = req.get("video") or {}
        request_clean = {"mode": mode, "sample": False, "player": player, "video": {
            "fileName": str(meta.get("fileName") or video.filename or "video")[:120], "sizeBytes": size, "mimeType": video.content_type,
            "durationSec": round(pr.duration_sec, 2), "width": pr.width, "height": pr.height}}
        job, token = store().create(job_id, request_clean, dest, h.hexdigest())
        return {**store().public(job), "token": token}

    @app.get("/v1/jobs/{job_id}")
    def get_job(job_id: str, authorization: str | None = Header(None), token: str | None = Query(None)):
        try:
            return store().public(store().get(job_id, token_of(authorization, token)))
        except KeyError:
            return err(404, "not_found", "This analysis does not exist or has been deleted.")

    @app.post("/v1/jobs/{job_id}/cancel")
    def cancel(job_id: str, authorization: str | None = Header(None), token: str | None = Query(None)):
        try:
            store().get(job_id, token_of(authorization, token))
            return store().public(store().cancel(job_id))
        except KeyError:
            return err(404, "not_found", "This analysis does not exist or has been deleted.")

    @app.get("/v1/jobs/{job_id}/result")
    def result(job_id: str, authorization: str | None = Header(None), token: str | None = Query(None)):
        try:
            job = store().get(job_id, token_of(authorization, token))
        except KeyError:
            return err(404, "not_found", "This analysis does not exist or has been deleted.")
        if job["status"]["stage"] != "completed":
            return err(409, "not_ready", "The analysis has not finished yet.")
        return store().result(job_id)

    @app.get("/v1/jobs/{job_id}/video")
    def source_video(job_id: str, authorization: str | None = Header(None), token: str | None = Query(None)):
        """The owner's own upload, with HTTP range support so the report's player can seek."""
        try:
            store().get(job_id, token_of(authorization, token))
            path = store().source(job_id)
        except KeyError:
            return err(404, "not_found", "This analysis does not exist or has been deleted.")
        return FileResponse(path, media_type="video/mp4" if path.suffix in (".mp4", ".m4v") else None,
                            headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff"})

    @app.get("/v1/jobs/{job_id}/players")
    def players(job_id: str, authorization: str | None = Header(None), token: str | None = Query(None)):
        try:
            store().get(job_id, token_of(authorization, token))
        except KeyError:
            return err(404, "not_found", "This analysis does not exist or has been deleted.")
        return err(501, "capability_unavailable", "Player detection is not available in the current model, so players cannot be selected from the video yet.")

    @app.delete("/v1/jobs/{job_id}", status_code=204)
    def delete(job_id: str, authorization: str | None = Header(None), token: str | None = Query(None)):
        try:
            store().get(job_id, token_of(authorization, token))
        except KeyError:
            return err(404, "not_found", "This analysis does not exist or has been deleted.")
        store().delete(job_id)
        return None

    return app


def _try_load(s: Settings) -> None:
    try:
        get_detector(s.model_path, s.device, s.ball_threshold)
    except Exception:  # noqa: BLE001 — surfaced in /v1/health
        log.exception("model failed to load")


logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
app = create_app()
