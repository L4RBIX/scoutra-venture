"""Pipeline artifacts → the website's AnalysisResult contract (src/lib/analysis/types.ts, CONTRACT_VERSION).

The frontend never sees model output formats. Everything the current model cannot produce is sent as null / empty with
a reason, so the existing report shows "Not available in the current model" instead of a number.
"""
from __future__ import annotations

from datetime import datetime, timezone

from . import __version__
from .pipeline import PIPELINE_VERSION, Artifacts

CONTRACT_VERSION = "2026-11-26.1"
NA = "Not available in the current model: the supplied Scoutra model detects the ball only."

# the same metric keys the report already renders (src/lib/analysis/derive.ts)
METRICS = [
    ("passes", "Passes attempted", "possession", "count"), ("passes_completed", "Completed passes", "possession", "count"),
    ("pass_accuracy", "Pass accuracy", "possession", "pct"), ("key_passes", "Key passes", "attacking", "count"),
    ("progressive_passes", "Progressive passes", "possession", "count"), ("assists", "Assists", "attacking", "count"),
    ("shots", "Shots", "attacking", "count"), ("shots_on_target", "Shots on target", "attacking", "count"),
    ("goals", "Goals", "attacking", "count"), ("dribbles", "Successful dribbles", "attacking", "count"),
    ("interceptions", "Interceptions", "defending", "count"), ("tackles", "Tackles won", "defending", "count"),
    ("recoveries", "Ball recoveries", "defending", "count"), ("touches", "Touches", "involvement", "count"),
    ("duels", "Duels won", "involvement", "count"),
]
ATTRS = [("passing", "Passing"), ("control", "Ball control"), ("dribbling", "Dribbling"), ("vision", "Vision"),
         ("movement", "Movement"), ("finishing", "Finishing"), ("defending", "Defensive contribution"), ("decisions", "Decision-making")]

CAPABILITIES = [
    ("ball_detection", "Ball detection", "available", "RF-DETR Small fine-tuned on football (ball_v21_ft), run on sampled frames of your video."),
    ("ball_trajectory", "Ball trajectory", "experimental", "Detections linked frame to frame in image coordinates; gaps are kept, camera cuts are not detected."),
    ("player_detection", "Player detection", "unavailable", "No player detector was supplied with the model."),
    ("player_tracking", "Player tracking and identity", "unavailable", "No tracker or identity-linking model was supplied."),
    ("team_classification", "Team classification", "unavailable", "Not part of the supplied files."),
    ("jersey_numbers", "Jersey number recognition", "unavailable", "Not part of the supplied files."),
    ("calibration", "Pitch calibration", "unavailable", "No calibration model: positions stay in image pixels, never metres."),
    ("scene_cuts", "Camera-cut and replay detection", "unavailable", "Not part of the supplied files: trajectories may join across cuts."),
    ("passes", "Pass detection and attribution", "unavailable", "Needs player tracks and the event logic, which were not supplied."),
    ("other_events", "Shots, dribbles, defensive actions", "unavailable", "Not part of the supplied files."),
    ("player_stats", "Player statistics and heatmaps", "unavailable", "Need a tracked player."),
    ("rating", "Scoutra Rating", "unavailable", "Needs counted player actions."),
]


def build_result(job: dict, art: Artifacts, model: dict, model_load_sec: float) -> dict:
    req = job["request"]
    pr = art.probe
    frames = art.frames
    with_ball = [f for f in frames if any(b["cls"] == "ball" for b in f.boxes)]
    n_det = sum(len(f.boxes) for f in frames)
    step = 1.0 / art.sample_fps
    seg_secs = [s["end"] - s["start"] + step for s in art.segments if len(s["points"]) >= 3]
    player = req.get("player") or {}
    video = req.get("video") or {}
    mode = req.get("mode", "highlights")

    notes = [
        "Real inference on your video with the current Scoutra model, which detects the ball only.",
        f"{len(frames)} frames analysed ({art.sample_fps:g} per second of video); the ball was detected in {len(with_ball)} of them.",
        "No player is tracked yet, so the player details above are the ones you entered and no player statistics are derived.",
        "Ball positions are image pixels from the camera view, not pitch coordinates.",
    ]
    if mode == "highlights":
        notes.append("Highlights: camera cuts and replays are not detected, so a ball trajectory may run across a cut.")

    na_section = lambda title: {"title": title, "body": NA, "evidence": []}  # noqa: E731
    return {
        "jobId": job["id"],
        "mode": mode,
        "sample": False,
        "player": {
            "name": player.get("name"), "jersey": player.get("jersey"), "position": player.get("position"),
            "team": player.get("team"), "ageGroup": player.get("ageGroup"), "primary": player.get("position"), "secondary": None,
        },
        "video": {
            "fileName": video.get("fileName") or "video", "sizeBytes": video.get("sizeBytes") or 0, "mimeType": video.get("mimeType"),
            "durationSec": round(pr["duration_sec"], 2), "width": pr["width"], "height": pr["height"],
        },
        "coverage": {"videoDurationSec": round(pr["duration_sec"], 2), "observedSec": None, "minutesPlayed": None, "notes": notes},
        "events": [],
        "metrics": [{"key": k, "label": l, "group": g, "value": None, "unit": u, "reason": NA, "definition": NA} for k, l, g, u in METRICS],
        "attributes": [{"key": k, "label": l, "value": None, "reason": NA, "definition": NA, "basis": "—"} for k, l in ATTRS],
        "rating": {"value": None, "eligible": False, "reason": "Insufficient data for rating: the current model detects the ball, not player actions.",
                   "components": [], "method": "Not computed: needs counted player actions.", "illustrative": True},
        "spatial": {"positions": [], "heat": {"cols": 21, "rows": 14, "values": [0] * (21 * 14)}, "movement": [], "network": None},
        "report": {
            "summary": f"The Scoutra ball model analysed {len(frames)} frames of this {'highlight reel' if mode == 'highlights' else 'match recording'} and found the ball in {len(with_ball)} of them. Player-level analysis needs models that were not supplied yet.",
            "profile": f"Ball visible in {round(100 * len(with_ball) / max(1, len(frames)))}% of sampled frames · {len([s for s in art.segments if len(s['points']) >= 3])} trajectory segments.",
            "strengths": [], "development": [],
            "technical": na_section("Technical ability"), "tactical": na_section("Tactical understanding"),
            "inPossession": na_section("Contribution in possession"), "outOfPossession": na_section("Contribution out of possession"),
            "focus": [],
        },
        "capabilities": [{"key": k, "label": l, "status": s, "note": n} for k, l, s, n in CAPABILITIES],
        "ball": {
            "model": model,
            "sampleFps": art.sample_fps,
            "threshold": art.threshold,
            "frameSize": {"width": pr["width"], "height": pr["height"]},
            "frames": [{"t": f.t, "frame": f.n, "boxes": [{k: b[k] for k in ("x1", "y1", "x2", "y2", "conf")} for b in f.boxes if b["cls"] == "ball"]} for f in frames],
            "segments": art.segments,
            "stats": {
                "sampledFrames": len(frames), "framesWithBall": len(with_ball), "detections": n_det,
                "visibleSec": round(len(with_ball) * step, 1), "segments": len([s for s in art.segments if len(s["points"]) >= 3]),
                "longestSegmentSec": round(max(seg_secs), 2) if seg_secs else None,
                "meanConfidence": round(sum(max(b["conf"] for b in f.boxes) for f in with_ball) / len(with_ball), 3) if with_ball else None,
            },
        },
        "provenance": {
            "provider": "live", "dataSource": "real", "generatedBy": f"scoutra-ml-service {__version__}",
            "pipelineVersion": PIPELINE_VERSION, "profile": f"{model['checkpoint']} · threshold {art.threshold:g} · {art.sample_fps:g} fps · {model['device']}",
            "contractVersion": CONTRACT_VERSION, "generatedAt": datetime.now(timezone.utc).isoformat(),
            "disclaimer": "Real inference with the current Scoutra model, which detects the ball only. Player statistics, events and ratings are not produced by this model and are marked as not available.",
            "processing": {**art.timings, "device": model["device"], "modelLoadSec": round(model_load_sec, 2),
                           "videoDurationSec": round(pr["duration_sec"], 2), "resolution": f"{pr['width']}×{pr['height']}", "modelInput": f"{model['resolution']}×{model['resolution']}"},
        },
    }
