"""Decoding, PTS sampling and detection linking (no model needed)."""
from scoutra_ml.pipeline import FrameResult, link_ball
from scoutra_ml.video import VideoError, probe, sample_frames
import pytest


def test_probe_reads_the_content(synthetic_video):
    p = probe(synthetic_video)
    assert (p.width, p.height) == (320, 180) and 1.8 <= p.duration_sec <= 2.2


def test_probe_rejects_non_video(tmp_path):
    f = tmp_path / "fake.mp4"
    f.write_text("not a video " * 100)
    with pytest.raises(VideoError) as e:
        probe(f)
    assert e.value.code == "undecodable"


def test_sampling_follows_presentation_time(synthetic_video):
    frames = list(sample_frames(synthetic_video, 10))
    ts = [f.t for f in frames]
    assert ts[0] == 0
    assert all(abs(b - a - 0.1) < 0.045 for a, b in zip(ts, ts[1:]))     # 25 fps source → one frame per 0.1 s (±1 frame)
    assert [f.index for f in frames] == list(range(len(frames)))
    assert all(f.native_index >= f.index for f in frames)


def ball(x, y, conf=0.8):
    return {"cls": "ball", "x1": x - 5, "y1": y - 5, "x2": x + 5, "y2": y + 5, "conf": conf}


def test_linking_keeps_gaps_and_breaks_on_jumps():
    fr = [FrameResult(i, i * 3, i / 10, [ball(100 + i * 5, 100)]) for i in range(5)]
    fr += [FrameResult(9, 27, 0.9, [ball(130, 100)])]                    # 5 sampled frames later: a gap → new segment
    fr += [FrameResult(10, 30, 1.0, [ball(1200, 600)])]                  # teleport → new segment
    segs = link_ball(fr, 1280, 720, 10)
    assert [len(s["points"]) for s in segs] == [5, 1, 1]
    assert segs[0]["start"] == 0 and segs[0]["end"] == 0.4


def test_linking_uses_the_most_confident_ball_and_ignores_empty_frames():
    fr = [FrameResult(0, 0, 0, [ball(100, 100, 0.6), ball(300, 300, 0.9)]), FrameResult(1, 3, 0.1, [])]
    segs = link_ball(fr, 1280, 720, 10)
    assert len(segs) == 1 and segs[0]["points"][0]["x"] == 300
