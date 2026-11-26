import os
from pathlib import Path

import av
import numpy as np
import pytest

MODEL = Path(os.environ.get("SCOUTRA_ML_MODEL_PATH", str(Path.home() / "Downloads" / "ball_v21_ft.pth")))
# a real youth-match clip (local test footage, never committed). The ball is at about (847, 356) at t = 2 s
REAL_VIDEO = Path(os.environ.get("SCOUTRA_TEST_VIDEO", str(Path.home() / "Downloads" / "2026-04-23 17-59-20.mp4")))

needs_model = pytest.mark.skipif(not MODEL.is_file(), reason="model checkpoint not present")
needs_real_video = pytest.mark.skipif(not (MODEL.is_file() and REAL_VIDEO.is_file()), reason="model or real test footage not present")


def make_video(path: Path, seconds: float = 2.0, fps: int = 25, size=(320, 180)) -> Path:
    """A synthetic clip (green field, no ball) to test decoding, sampling and the job mechanics."""
    with av.open(str(path), "w") as c:
        s = c.add_stream("mpeg4", rate=fps)
        s.width, s.height, s.pix_fmt = size[0], size[1], "yuv420p"
        for i in range(int(seconds * fps)):
            img = np.zeros((size[1], size[0], 3), dtype=np.uint8)
            img[:, :, 1] = 120 + (i % 20)
            for p in s.encode(av.VideoFrame.from_ndarray(img, format="rgb24")):
                c.mux(p)
        for p in s.encode():
            c.mux(p)
    return path


@pytest.fixture
def synthetic_video(tmp_path):
    return make_video(tmp_path / "clip.mp4")
