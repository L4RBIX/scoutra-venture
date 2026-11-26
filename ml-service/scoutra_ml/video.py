"""Video probing and PTS-accurate frame sampling (PyAV, in-process: no shell, no subprocess)."""
from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Iterator

import av
from PIL import Image


class VideoError(Exception):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


@dataclass(frozen=True)
class Probe:
    duration_sec: float
    width: int
    height: int
    codec: str
    avg_fps: float | None
    frame_count: int | None
    variable_frame_rate: bool | None


def probe(path: Path) -> Probe:
    """Opens the container and decodes the first frame: the content decides, not the file extension."""
    try:
        with av.open(str(path)) as c:
            if not c.streams.video:
                raise VideoError("no_video_stream", "This file has no video track.")
            v = c.streams.video[0]
            first = next(c.decode(v), None)
            if first is None:
                raise VideoError("undecodable", "No frame could be decoded from this file.")
            dur = float(c.duration / av.time_base) if c.duration else (float(v.duration * v.time_base) if v.duration else 0.0)
            avg = float(v.average_rate) if v.average_rate else None
            guessed = float(v.guessed_rate) if getattr(v, "guessed_rate", None) else None
            vfr = None if not (avg and guessed) else abs(avg - guessed) > 0.5
            return Probe(dur, int(first.width), int(first.height), v.codec_context.name, avg, int(v.frames) or None, vfr)
    except VideoError:
        raise
    except Exception as e:  # noqa: BLE001
        raise VideoError("undecodable", "This video could not be decoded. Export it as MP4 (H.264) and try again.") from e


@dataclass(frozen=True)
class SampledFrame:
    index: int          # index among sampled frames (0, 1, 2…)
    native_index: int   # decode-order index of the source frame
    t: float            # presentation time in seconds (from PTS, not index / fps)
    image: Image.Image


def sample_frames(path: Path, fps: float) -> Iterator[SampledFrame]:
    """Yields one frame per 1/fps seconds of *presentation time*, so variable frame rates and gaps are handled."""
    step = 1.0 / fps
    next_t = 0.0
    k = 0
    with av.open(str(path)) as c:
        v = c.streams.video[0]
        v.thread_type = "AUTO"
        start = None
        for n, frame in enumerate(c.decode(v)):
            if frame.pts is None:
                continue
            t = float(frame.pts * frame.time_base)
            if start is None:
                start = t
            t -= start              # timestamps relative to the first frame, as the browser's <video> shows them
            if t + 1e-6 < next_t:
                continue
            yield SampledFrame(k, n, round(t, 4), frame.to_image())
            k += 1
            next_t = (int(t / step + 1e-6) + 1) * step   # (+1e-6: 0.6 / 0.1 is 5.999… in floating point)
