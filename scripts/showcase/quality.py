"""Verify the final file, including presentation timestamps, a full decode,
clip continuity, AAC timing vs the actual score, and review sheets.
Usage: python3 scripts/showcase/quality.py [--proof layouts.mp4] [--reuse-video]
"""

import argparse
import hashlib
import json
import re
from fractions import Fraction
from itertools import groupby

from film import DURATION, FF, FPS, FRAMES, PROBE, ROOT, frame, info, run, timings

parser = argparse.ArgumentParser()
parser.add_argument("--proof", help="check a silent layout proof instead of the delivery")
parser.add_argument(
    "--reuse-video", action="store_true", help="reuse the existing decode logs if checking audio again"
)
args = parser.parse_args()
movie = args.proof or "showcase.mp4"
review = ROOT / ("proof-qa" if args.proof else "review")
review.mkdir(exist_ok=True)


def save(name, data):
    (review / name).write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")


def digest(path):
    sha = hashlib.sha256()
    with open(path, "rb") as f:
        for data in iter(lambda: f.read(1 << 20), b""):
            sha.update(data)
    return sha.hexdigest()


data = info(movie)
save("ffprobe.json", data)
v = next(s for s in data["streams"] if s["codec_type"] == "video")
assert v["codec_name"] == "h264" and v["width"] == 1920 and v["height"] == 1080
assert v["pix_fmt"] == "yuv420p"
assert Fraction(v["avg_frame_rate"]) == FPS and Fraction(v["r_frame_rate"]) == FPS
seconds = float(v["duration"])
n = int(v["nb_frames"])
assert abs(n / FPS - seconds) < 0.001
if not args.proof:
    assert 45 <= seconds <= 90 and seconds == DURATION
    assert n == FRAMES
    assert len(data["streams"]) == 2
# Read every packet. Decode order may include B-frames, so test presentation
# times after sorting by PTS, and separately require monotonic decoding time.
packets = json.loads(
    run(
        [
            PROBE,
            "-v",
            "error",
            "-select_streams",
            "v:0",
            "-show_packets",
            "-show_entries",
            "packet=pts,dts,duration,size",
            "-of",
            "json",
            movie,
        ],
        capture_output=True,
    ).stdout
)["packets"]
unit = Fraction(v["time_base"])
assert len(packets) == n
assert all(int(p["size"]) > 0 for p in packets)
stamps = sorted(int(p["pts"]) for p in packets)
assert all(int(a["dts"]) < int(b["dts"]) for a, b in zip(packets, packets[1:]))
assert all(t * unit == Fraction(i, FPS) for i, t in enumerate(stamps))
print(
    "PASS ffprobe",
    v["codec_name"],
    v["width"],
    v["height"],
    n,
    v["avg_frame_rate"],
    seconds,
    "seconds, no PTS gaps",
    flush=True,
)
report = {
    "filename": movie,
    "sha256": digest(ROOT / movie),
    "bytes": (ROOT / movie).stat().st_size,
    "duration": seconds,
    "video": {
        "codec": v["codec_name"],
        "size": [v["width"], v["height"]],
        "fps": v["avg_frame_rate"],
        "frameCount": n,
        "pixelFormat": v["pix_fmt"],
        "firstFrameSeconds": float(stamps[0] * unit),
        "lastFrameSeconds": float(stamps[-1] * unit),
        "exact60HzPresentationTimes": True,
        "monotonicDecodeTimes": True,
    },
}
if not args.proof:
    a = next(s for s in data["streams"] if s["codec_type"] == "audio")
    assert a["codec_name"] == "aac" and a["channels"] == 2 and a["sample_rate"] == "48000"
    assert abs(float(a["duration"]) - seconds) < 0.024
    assert abs(float(v["start_time"]) - float(a["start_time"])) < 0.001
    cue = json.loads((ROOT / "score-timeline.json").read_text())
    blooms = [e["time"] + 0.22 for e in cue["events"] if e["cue"] == "bloom"]
    assert len(blooms) == 3
    times = [
        0,
        0.62,
        1.88,
        3.57,
        4.55,
        5.69,
        6.9,
        8.68,
        10.12,
        11.58,
        13.04,
        14.42,
        15.54,
        17.22,
        18.58,
        19.8,
        21.64,
        22.49,
        23.5,
        24.92,
        26.8,
        28.58,
        29.38,
        *blooms,
        31.74,
        34.69,
        37.5,
        38.51,
        39.66,
        41.27,
        42.79,
        44.25,
        45.7,
        47.35,
        49.12,
        50.89,
        51.89,
        53.52,
        55.16,
        56.61,
        57.86,
        59.11,
        60.86,
        61.74,
        62.48,
        64.01,
        65.73,
        66.62,
        67.79,
        68.96,
        69.58,
        70.74,
        71.54,
        72.59,
        73.62,
        74.33,
        75.69,
        seconds - 1 / FPS,
    ]
    assert all(0 <= t < seconds for t in times)
else:
    times = [0, 1.25, 2.8, 3.46, 5.6, 6.47, 8.6, 10.13, 12.84, 14.55, 16.5, seconds - 1 / FPS]
picks = sorted(set(round(t * FPS) for t in times))
assert all(0 <= k < n for k in picks)
report["reviewTimesSeconds"] = [round(k / FPS, 4) for k in picks]
if not args.reuse_video:
    for f in review.glob("still-???.jpg"):
        f.unlink()
    condition = "+".join(f"eq(n,{k})" for k in picks)
    filters = (
        "[0:v]blackdetect=d=0.016:pix_th=0.045:pic_th=0.98,freezedetect=n=-90dB:d=0.75,split=2[all][select];"
        "[all]scale=320:180:flags=fast_bilinear,format=gray[crc];"
        f"[select]select='{condition}'[stills]"
    )
    with open(review / "decode.log", "w") as log:
        run(
            [
                FF,
                "-y",
                "-v",
                "info",
                "-xerror",
                "-nostdin",
                "-hide_banner",
                "-nostats",
                "-threads",
                "4",
                "-i",
                movie,
                "-filter_complex_threads",
                "2",
                "-filter_complex",
                filters,
                "-map",
                "[crc]",
                "-threads",
                "1",
                "-fps_mode",
                "passthrough",
                "-f",
                "framecrc",
                review / "frames.crc",
                "-map",
                "[stills]",
                "-threads",
                "2",
                "-fps_mode",
                "passthrough",
                "-q:v",
                "2",
                review / "still-%03d.jpg",
            ],
            stderr=log,
        )
    run(
        [
            FF,
            "-y",
            "-v",
            "error",
            "-nostdin",
            "-threads",
            "2",
            "-framerate",
            "1",
            "-i",
            review / "still-%03d.jpg",
            "-filter_threads",
            "2",
            "-vf",
            "scale=440:248:flags=lanczos,tile=4x3:margin=6:padding=5:color=0xDDE5F4",
            "-q:v",
            "2",
            "-threads",
            "2",
            review / "sheet-%02d.jpg",
        ]
    )
log = (review / "decode.log").read_text()
black = [line for line in log.splitlines() if "black_start:" in line]
freezes = [line for line in log.splitlines() if "freeze_start:" in line]
frames = [
    line.split(",")[-1].strip()
    for line in (review / "frames.crc").read_text().splitlines()
    if line and not line.startswith("#")
]
assert len(frames) == n
assert len(list(review.glob("still-???.jpg"))) == len(picks)
maxhold = max(len(list(seq)) for _, seq in groupby(frames))
report["visualAudit"] = {
    "fullyDecoded": len(frames),
    "blackIntervals": black,
    "freezeCandidates": freezes,
    "longestEqualLumaChecksumRunFrames": maxhold,
    "checksumResolution": [320, 180],
    "reviewFrames": len(picks),
    "blackCriteria": "98% dark pixels at threshold 0.045 for >=16 ms",
    "freezeCriteria": "FFmpeg freezedetect -90 dB, 0.75 s",
}
print(
    "FULL DECODE",
    len(frames),
    "black",
    len(black),
    "freezes",
    len(freezes),
    "longest equal thumbnail run",
    maxhold,
    flush=True,
)
save("quality.json", report)
assert not black
assert maxhold < 30
if not args.proof:
    import numpy as np
    from scipy.io import wavfile
    from scipy.signal import correlate, correlation_lags

    with open(review / "meter.log", "w") as log:
        run(
            [
                FF,
                "-y",
                "-v",
                "info",
                "-nostdin",
                "-hide_banner",
                "-nostats",
                "-threads",
                "1",
                "-i",
                movie,
                "-vn",
                "-filter_threads",
                "1",
                "-af",
                "ebur128=peak=true",
                "-f",
                "null",
                "-",
            ],
            stderr=log,
        )
    stats = (review / "meter.log").read_text().split("Summary:")[-1]

    def measure(pattern):
        return float(re.search(pattern, stats).group(1))

    lufs = measure(r"I:\s*([-.\d]+)\s*LUFS")
    peak = measure(r"Peak:\s*([-.\d]+)\s*dBFS")
    assert -24 < lufs < -11 and peak < -0.1
    stream = run(
        [
            FF,
            "-nostdin",
            "-loglevel",
            "error",
            "-i",
            movie,
            "-map",
            "0:a:0",
            "-vn",
            "-f",
            "f32le",
            "-ac",
            "2",
            "-ar",
            "48000",
            "pipe:1",
        ],
        capture_output=True,
    ).stdout
    pcm = np.frombuffer(stream, dtype="<f4").reshape(-1, 2)
    rate, master = wavfile.read(ROOT / "score.wav", mmap=True)
    assert rate == 48000 and len(master) == DURATION * rate
    assert abs(len(pcm) - len(master)) < 1025
    lag_tests = []
    for t in [0.48, 8.6, 18.19, 23.74, *blooms, 41.38, 48.6, 53.96, 61.9, 64.55, 67.15, 71.4, 74.3]:
        i = round((t - 0.35) * rate)
        j = i + round(0.7 * rate)
        x = master[i:j].mean(axis=1)
        y = pcm[i:j].mean(axis=1)
        lags = correlation_lags(len(y), len(x))
        lag = int(lags[np.argmax(correlate(y, x, method="fft"))])
        corr = float(np.corrcoef(x, y)[0, 1])
        lag_tests.append({"atSeconds": round(t, 4), "lagSamples": lag, "correlation": round(corr, 5)})
    assert max(abs(t["lagSamples"]) for t in lag_tests) <= 48
    assert min(t["correlation"] for t in lag_tests) > 0.96
    chunks = pcm[: len(master)].reshape(-1, rate // 2, 2)
    levels = 20 * np.log10(np.sqrt((chunks**2).mean(axis=(1, 2))) + 1e-9)
    assert np.min(levels) > -60
    report["audio"] = {
        "codec": a["codec_name"],
        "startSeconds": float(a["start_time"]),
        "duration": float(a["duration"]),
        "rate": a["sample_rate"],
        "channels": a["channels"],
        "loudnessLUFS": lufs,
        "truePeakDb": peak,
        "quietestHalfSecondRmsDb": round(float(np.min(levels)), 3),
        "cueCount": len(cue["events"]),
        "crossCorrelationVsEventMaster": lag_tests,
    }
    capture = 0
    hashes = set()
    for chapter, start, span in timings():
        for ident in [chapter["id"], chapter.get("pair")]:
            if not ident:
                continue
            item = json.loads((ROOT / (ident + ".json")).read_text())
            if "htmlSHA256" in item:
                hashes.add(item["htmlSHA256"])
            capture += item["frames"]
            assert not item["errors"] and item["frames"] == frame(span)
    assert len(hashes) == 1
    report["video"]["capturedFramesIncludingTransitionsAndMobile"] = capture
    report["offlineBuildSHA256"] = hashes.pop()
    print(
        "PASS AAC stereo",
        lufs,
        "LUFS",
        peak,
        "dBTP, max lag",
        max(abs(t["lagSamples"]) for t in lag_tests),
        "samples",
        flush=True,
    )
    save("quality.json", report)
print("PASS review sheets ready:", len(picks), "extracted frames", flush=True)
