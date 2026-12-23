"""Compare motion in the edited video with its Chromium source.

For each cut, decode a frame of the final edit outside its caption area. Compare
this with the intended source frame and the two preceding and following frames.
For the desktop/phone layout compare each inner screen at the final scale.
This is independent of the audio checks in quality.py.
"""

import json

import numpy as np
from film import FF, FPS, ROOT, frame, run, timings


def sample(path, index, count, filters, width, height):
    # Seek between two frame boundaries to avoid decimal timestamp tie-breaking.
    when = (index - 0.25) / FPS
    out = run(
        [
            FF,
            "-nostdin",
            "-loglevel",
            "error",
            "-threads",
            "2",
            "-ss",
            f"{when:.8f}",
            "-i",
            path,
            "-an",
            "-sn",
            "-filter_threads",
            "1",
            "-vf",
            ",".join(filters + ["format=gray"]),
            "-frames:v",
            str(count),
            "-threads",
            "1",
            "-fps_mode",
            "passthrough",
            "-f",
            "rawvideo",
            "pipe:1",
        ],
        capture_output=True,
    ).stdout
    return np.frombuffer(out, dtype=np.uint8).reshape(count, height, width)


def probe(name, first, local, movie="showcase.mp4"):
    offset_x = offset_y = 0
    prep = []
    if name in ("orbit", "outro"):
        # Outside the full-height title gradient.
        x, y, w, h = 1136, 80, 740, 910
    elif name == "wide":
        prep = ["scale=1280:720:flags=lanczos"]
        offset_x, offset_y = 72, 214
        x, y, w, h = 28, 24, 1224, 672
    elif name == "phone":
        prep = ["scale=404:874:flags=lanczos"]
        offset_x, offset_y = 1436, 68
        x, y, w, h = 16, 34, 372, 804
    else:
        # All other feature titles enter below y=802.
        x, y, w, h = 64, 64, 1792, 720
    source = sample(name + ".mp4", local - 2, 5, prep + [f"crop={w}:{h}:{x}:{y}"], w, h)
    deliver = sample(movie, first + local, 1, [f"crop={w}:{h}:{x + offset_x}:{y + offset_y}"], w, h)[0]
    errors = [float(np.abs(im.astype(np.int16) - deliver).mean()) for im in source]
    drift = int(np.argmin(errors)) - 2
    record = {
        "source": name,
        "sourceFrame": local,
        "finalFrame": first + local,
        "atSeconds": round((first + local) / FPS, 5),
        "cropXYWH": [x + offset_x, y + offset_y, w, h],
        "meanAbsoluteLumaError": round(errors[2], 5),
        "errorByFrameOffsetMinus2ToPlus2": [round(v, 5) for v in errors],
        "closestOffsetFrames": drift,
    }
    print(name, local, first + local, "MAE", round(errors[2], 4), "closest offset", drift, flush=True)
    return record


def main():
    cue = json.loads((ROOT / "score-timeline.json").read_text())
    marks = {
        "orbit": [202],
        "matter": [157],
        "seed": [303],
        "tension": [60],
        "time": [241],
        "exchange": [95],
        "scale": [143],
        "live": [63, 121, 186],
        "wide": [277],
        "phone": [277],
        "outro": [62],
    }
    result = []
    for cut, start, _ in timings():
        for name in [cut["id"], cut.get("pair")]:
            if not name:
                continue
            # The three fast ring expansions just after the logged creation sounds.
            picks = (
                [e["frame"] - frame(start) + 12 for e in cue["events"] if e["cue"] == "bloom"]
                if name == "cascade"
                else marks[name]
            )
            for local in picks:
                result.append(probe(name, frame(start), local))
    summary = {
        "unit": "8-bit grayscale levels, decoded at the presentation size inside each content rectangle",
        "method": "Compare final pixels with five source frames centered on the requested local time. Exclude caption overlays, gradients, masks and dissolves.",
        "samples": result,
        "maxIntendedLumaError": max(r["meanAbsoluteLumaError"] for r in result),
        "nearestIntended": sum(r["closestOffsetFrames"] == 0 for r in result),
    }
    (ROOT / "review").mkdir(exist_ok=True)
    (ROOT / "review" / "alignment.json").write_text(json.dumps(summary, indent=2) + "\n")
    assert len(result) == 16
    assert summary["maxIntendedLumaError"] < 4
    assert all(abs(r["closestOffsetFrames"]) <= 1 for r in result if r["source"] == "cascade")
    print(
        "PASS video to source comparison",
        summary["nearestIntended"],
        "of",
        len(result),
        "closest on the exact intended frame",
    )


if __name__ == "__main__":
    main()
