"""Shared film settings, source validation and FFmpeg helpers."""

import json
import os
import subprocess
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = Path(os.environ.get("FILM_DIR", "artifacts/movie")).resolve()
ROOT.mkdir(parents=True, exist_ok=True)
PLAN = json.loads((HERE / "plan.json").read_text())
FPS = PLAN["rate"]
OVERLAP = PLAN["overlap"]
DURATION = sum(i["length"] for i in PLAN["scenes"])
FRAMES = round(DURATION * FPS)
FF = os.environ.get("FFMPEG")
if not FF:
    try:
        import imageio_ffmpeg

        FF = imageio_ffmpeg.get_ffmpeg_exe()
    except ImportError:
        FF = "ffmpeg"
PROBE = os.environ.get("FFPROBE", "ffprobe")


def run(args, **kwargs):
    return subprocess.run(list(map(str, args)), cwd=ROOT, check=True, **kwargs)


def info(name):
    return json.loads(
        run(
            [PROBE, "-v", "error", "-show_streams", "-show_format", "-of", "json", name],
            capture_output=True,
        ).stdout
    )


def timings():
    start = 0
    for scene in PLAN["scenes"]:
        duration = scene["length"] + (OVERLAP if scene != PLAN["scenes"][-1] else 0)
        yield scene, start, duration
        start += scene["length"]


def frame(time):
    return round(time * FPS)
