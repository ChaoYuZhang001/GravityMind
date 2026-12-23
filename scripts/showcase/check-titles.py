"""Inspect the pixels of the rendered FFmpeg text overlays at their motion extrema."""

import json
import re
import struct

import numpy as np
from compose import title_times
from film import FF, ROOT, run


def read(name):
    source = ROOT / ("g-" + name + ".png")
    width, height = struct.unpack(">II", source.read_bytes()[16:24])
    stream = run(
        [
            FF,
            "-nostdin",
            "-loglevel",
            "error",
            "-threads",
            "1",
            "-i",
            source.name,
            "-filter_threads",
            "1",
            "-threads",
            "1",
            "-pix_fmt",
            "rgba",
            "-f",
            "rawvideo",
            "pipe:1",
        ],
        capture_output=True,
    ).stdout
    return np.frombuffer(stream, dtype="u1").reshape(height, width, 4)


def location(active, offsets):
    y, x = np.nonzero(active)
    assert len(x) > 200
    a, b, c, d = offsets
    return [int(x.min() + a), int(y.min() + b), int(x.max() + c), int(y.max() + d)]


report = []
names = ["intro", "end", "compare"]
for arr in title_times().values():
    names.extend(part[0] for part in arr)
for name in names:
    rgba = read(name)
    h, w = rgba.shape[:2]
    if name in ("intro", "end"):
        active = rgba[:, :, 3] > 8
        offsets = (82, 346, 148, 359)
    elif name == "compare":
        # The only dark marks outside the blank screen bezels are labels.
        active = np.min(rgba[:, :, :3], axis=2) < 140
        active[190:955, :] = False
        active[:965, 1400:] = False
        offsets = (0, 0, 0, 0)
    else:
        active = (np.max(rgba[:, :, :3], axis=2) > 177) & (rgba[:, :, 3] > 150)
        active[:, :15] = False
        # x = 76 − 52 on entry. y = 802 + 10 on entry. Both ease to rest.
        offsets = (24, 802, 76, 812)
    local = location(active, (0, 0, 0, 0))
    bounds = location(active, offsets)
    assert min(local[0], local[1], w - 1 - local[2], h - 1 - local[3]) > 0, (name, local)
    margin = [bounds[0], bounds[1], 1919 - bounds[2], 1079 - bounds[3]]
    assert min(margin) >= 40, (name, margin)
    captions = re.findall(r"drawtext=.*?:text='([^']+)'", (ROOT / ("g-" + name + ".txt")).read_text())
    assert captions
    report.append(dict(name=name, captions=captions, boundsPx=bounds, marginsLTRB=margin))
print(
    "Verified text bounds for",
    len(report),
    "cards, minimum safe inset",
    min(min(e["marginsLTRB"]) for e in report),
    "px",
    flush=True,
)
(ROOT / "title-bounds.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
