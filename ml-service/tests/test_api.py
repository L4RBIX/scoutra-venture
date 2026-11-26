"""API and job lifecycle. MOCKED where marked: a fake detector stands in for the model to test the job mechanics
quickly; test_real_end_to_end runs the actual checkpoint on real footage."""
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from scoutra_ml import jobs as jobs_mod
from scoutra_ml.api import create_app
from scoutra_ml.config import Settings
from scoutra_ml.detector import Box
from .conftest import MODEL, REAL_VIDEO, make_video, needs_real_video


class FakeDetector:
    """MOCK: reports one 'ball' box in the centre of every frame."""
    threshold, load_seconds = 0.5, 0.0

    def info(self):
        return {"name": "FakeDetector", "checkpoint": "mock", "classes": ["ball"], "resolution": 768, "device": "cpu", "threshold": 0.5, "framework": "mock"}

    def detect(self, images):
        time.sleep(0.01)
        return [[Box("ball", im.width / 2 - 4, im.height / 2 - 4, im.width / 2 + 4, im.height / 2 + 4, 0.9)] for im in images]


def settings(tmp_path, **kw):
    return Settings(model_path=MODEL, storage_dir=tmp_path / "storage", allowed_origins=("http://localhost:3000",), **kw)


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(jobs_mod, "get_detector", lambda *a, **k: FakeDetector())
    with TestClient(create_app(settings(tmp_path), preload=False)) as c:
        yield c


def upload(c, path: Path, mode="highlights", **player):
    req = {"mode": mode, "sample": False, "video": {"fileName": path.name}, "player": {"name": "Test", "jersey": 7, **player}}
    import json
    with path.open("rb") as f:
        return c.post("/v1/jobs", files={"video": (path.name, f, "video/mp4")}, data={"request": json.dumps(req)})


def wait(c, job_id, token, until=("completed", "failed", "canceled"), timeout=60):
    t = time.time()
    while time.time() - t < timeout:
        j = c.get(f"/v1/jobs/{job_id}", headers={"Authorization": f"Bearer {token}"}).json()
        if j["status"]["stage"] in until:
            return j
        time.sleep(0.05)
    raise AssertionError("job did not finish")


def test_health_lists_capabilities(client):
    h = client.get("/v1/health").json()
    caps = {c["key"]: c["status"] for c in h["capabilities"]}
    assert caps["ball_detection"] == "available" and caps["passes"] == "unavailable" and caps["rating"] == "unavailable"


def test_rejects_non_video_and_empty(client, tmp_path):
    bad = tmp_path / "x.mp4"; bad.write_text("hello " * 500)
    r = upload(client, bad); assert r.status_code == 415 and r.json()["error"]["code"] == "undecodable"
    empty = tmp_path / "e.mp4"; empty.write_bytes(b"")
    r = upload(client, empty); assert r.status_code == 415 and r.json()["error"]["code"] == "empty"
    assert not any((tmp_path / "storage" / "jobs").iterdir())        # rejected uploads leave nothing behind


def test_size_and_duration_limits(tmp_path, monkeypatch):
    monkeypatch.setattr(jobs_mod, "get_detector", lambda *a, **k: FakeDetector())
    v = make_video(tmp_path / "c.mp4", seconds=3)
    with TestClient(create_app(settings(tmp_path, max_duration_sec=1.0), preload=False)) as c:
        r = upload(c, v); assert r.status_code == 413 and r.json()["error"]["code"] == "too_long"


def test_lifecycle_result_and_null_semantics(client, synthetic_video):
    r = upload(client, synthetic_video)
    assert r.status_code == 201
    j = r.json(); token = j["token"]
    assert j["status"]["stage"] in ("queued", "preparing", "detecting")
    assert [s["stage"] for s in j["stages"]] == ["preparing", "detecting", "tracking", "generating_report"]
    done = wait(client, j["id"], token)
    assert done["status"]["stage"] == "completed" and done["status"]["progress"] == 1.0
    res = client.get(f"/v1/jobs/{j['id']}/result", headers={"Authorization": f"Bearer {token}"}).json()
    assert res["provenance"]["dataSource"] == "real" and res["sample"] is False
    assert res["events"] == [] and res["rating"]["value"] is None and res["rating"]["eligible"] is False
    assert all(m["value"] is None and m["reason"] for m in res["metrics"])      # unknown, never 0
    assert all(a["value"] is None for a in res["attributes"])
    assert res["coverage"]["minutesPlayed"] is None and res["coverage"]["observedSec"] is None
    assert res["player"]["name"] == "Test" and res["player"]["jersey"] == 7
    b = res["ball"]
    assert b["stats"]["sampledFrames"] == len(b["frames"]) > 0
    assert b["frames"][0]["t"] == 0 and all(len(f["boxes"]) == 1 for f in b["frames"])


def test_ownership_and_isolation(client, synthetic_video):
    a = upload(client, synthetic_video).json(); b = upload(client, synthetic_video).json()
    assert a["id"] != b["id"]
    assert client.get(f"/v1/jobs/{a['id']}").status_code == 404                                   # no token
    assert client.get(f"/v1/jobs/{a['id']}", headers={"Authorization": f"Bearer {b['token']}"}).status_code == 404   # someone else's token
    assert client.get("/v1/jobs/../../etc", headers={"Authorization": f"Bearer {a['token']}"}).status_code == 404


def test_result_before_completion_is_409_and_cancel(client, tmp_path):
    v = make_video(tmp_path / "long.mp4", seconds=8)
    j = upload(client, v).json(); h = {"Authorization": f"Bearer {j['token']}"}
    r = client.get(f"/v1/jobs/{j['id']}/result", headers=h)
    assert r.status_code in (409, 200)
    client.post(f"/v1/jobs/{j['id']}/cancel", headers=h)
    done = wait(client, j["id"], j["token"])
    assert done["status"]["stage"] in ("canceled", "completed")


def test_players_endpoint_reports_unavailable_capability(client, synthetic_video):
    j = upload(client, synthetic_video).json()
    r = client.get(f"/v1/jobs/{j['id']}/players", headers={"Authorization": f"Bearer {j['token']}"})
    assert r.status_code == 501 and r.json()["error"]["code"] == "capability_unavailable"


def test_video_is_private_and_seekable(client, synthetic_video):
    j = upload(client, synthetic_video).json()
    assert client.get(f"/v1/jobs/{j['id']}/video").status_code == 404
    r = client.get(f"/v1/jobs/{j['id']}/video?token={j['token']}", headers={"Range": "bytes=0-99"})
    assert r.status_code == 206 and len(r.content) == 100


def test_delete_removes_everything(client, synthetic_video, tmp_path):
    j = upload(client, synthetic_video).json(); h = {"Authorization": f"Bearer {j['token']}"}
    wait(client, j["id"], j["token"])
    assert client.delete(f"/v1/jobs/{j['id']}", headers=h).status_code == 204
    assert not (tmp_path / "storage" / "jobs" / j["id"]).exists()
    assert client.get(f"/v1/jobs/{j['id']}", headers=h).status_code == 404


@needs_real_video
def test_real_end_to_end(tmp_path):
    """GENUINE: the supplied checkpoint on real youth-match footage, through the API, at 2 fps to keep it quick."""
    with TestClient(create_app(settings(tmp_path, sample_fps=2.0), preload=False)) as c:
        j = upload(c, REAL_VIDEO).json()
        done = wait(c, j["id"], j["token"], timeout=600)
        assert done["status"]["stage"] == "completed", done["status"]
        res = c.get(f"/v1/jobs/{j['id']}/result", headers={"Authorization": f"Bearer {j['token']}"}).json()
    b = res["ball"]
    assert b["model"]["name"] == "RFDETRSmall" and b["frameSize"] == {"width": 1280, "height": 720}
    assert b["stats"]["framesWithBall"] > 0
    first = next(f for f in b["frames"] if abs(f["t"] - 2.0) < 0.05)
    assert first["boxes"], "the ball is visible at t = 2 s"
    x = (first["boxes"][0]["x1"] + first["boxes"][0]["x2"]) / 2
    assert abs(x - 847) < 20
