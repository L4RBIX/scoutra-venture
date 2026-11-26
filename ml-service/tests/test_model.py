"""Genuine model tests: they load the supplied checkpoint and run it (skipped when the file is absent)."""
import pickle
import zipfile
import collections

import av
import pytest

from scoutra_ml.detector import BallDetector
from .conftest import MODEL, REAL_VIDEO, needs_model, needs_real_video


@needs_model
def test_checkpoint_only_references_safe_globals():
    """Inspected without executing it: the pickle only rebuilds tensors and plain containers."""
    with zipfile.ZipFile(MODEL) as z:
        name = next(n for n in z.namelist() if n.endswith("data.pkl"))
        seen = set()

        class Probe(pickle.Unpickler):
            def find_class(self, mod, cls):
                seen.add(f"{mod}.{cls}")
                allowed = {"collections.OrderedDict": collections.OrderedDict}
                if f"{mod}.{cls}" in allowed:
                    return allowed[f"{mod}.{cls}"]
                return lambda *a, **k: None

            def persistent_load(self, pid):
                return None

        ckpt = Probe(z.open(name)).load()
    assert seen <= {"collections.OrderedDict", "torch._utils._rebuild_tensor_v2", "torch.BoolStorage", "torch.FloatStorage", "torch.LongStorage"}
    assert ckpt["model_name"] == "RFDETRSmall"
    assert ckpt["args"]["class_names"] == ["ball"]
    assert ckpt["model_config"]["resolution"] == 768


@pytest.fixture(scope="module")
def detector():
    if not MODEL.is_file():
        pytest.skip("model checkpoint not present")
    return BallDetector(MODEL, "auto", 0.5)


@needs_model
def test_model_metadata(detector):
    info = detector.info()
    assert info["name"] == "RFDETRSmall" and info["classes"] == ["ball"] and info["resolution"] == 768


@needs_real_video
def test_detects_the_ball_where_it_is_on_a_real_frame(detector):
    """Verified by eye on this frame: the ball is at about (847, 356) in the 1280×720 source."""
    with av.open(str(REAL_VIDEO)) as c:
        v = c.streams.video[0]
        frame = next(f for f in c.decode(v) if float(f.pts * f.time_base) >= 2.0).to_image()
    boxes = detector.detect([frame])[0]
    assert boxes, "no ball detected on a frame where it is clearly visible"
    best = max(boxes, key=lambda b: b.conf)
    cx, cy = (best.x1 + best.x2) / 2, (best.y1 + best.y2) / 2
    assert abs(cx - 847) < 15 and abs(cy - 356) < 15
    assert best.cls == "ball" and 0.5 <= best.conf <= 1.0
    # boxes are in source pixels, inside the frame
    assert 0 <= best.x1 < best.x2 <= frame.width and 0 <= best.y1 < best.y2 <= frame.height


@needs_model
def test_empty_batch_and_blank_frame(detector):
    from PIL import Image
    assert detector.detect([]) == []
    assert detector.detect([Image.new("RGB", (640, 360), (40, 140, 60))]) == [[]]
