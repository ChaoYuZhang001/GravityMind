"""Render the continuous 1080p60 feature. All motion comes from browser video.
Only title graphics, gradients, device masks and captions are synthetic layers.
"""

import argparse
import json
import os

from film import DURATION, FF, OVERLAP, ROOT, frame, info, run, timings


def title_times():
    # time relative to the first frame of each real take
    return {
        "matter": [("matter", 0.29, 4.94)],
        "seed": [("seed", 0.32, 7.48)],
        "tension": [("tension", 0.32, 4.96)],
        "cascade": [("cascade", 0.18, 4.73), ("cascade2", 4.84, 7.96), ("cascade3", 8.08, 11.76)],
        "time": [("time", 0.23, 5.16), ("replay", 5.68, 9.72)],
        "exchange": [("exchange", 0.38, 5.8)],
        "scale": [("scale", 0.35, 5.17)],
        "live": [("live", 0.21, 3.95)],
    }


class Assembly:
    def __init__(self, proof=False):
        self.graph = []
        self.inputs = []
        self.index = 0
        self.proof = proof
        self.video = None
        self.length = 0
        self.hashes = set()
        self.chapters = []

    def tag(self):
        self.index += 1
        return f"[v{self.index}]"

    def add(self, line):
        tag = self.tag()
        self.graph.append(line + tag)
        return tag

    def camera(self, name, duration):
        index = len(self.inputs)
        self.inputs.append(name + ".mp4")
        events = json.loads((ROOT / (name + ".json")).read_text())
        if "htmlSHA256" in events:
            self.hashes.add(events["htmlSHA256"])
        assert events["frames"] == frame(duration), name
        assert not events["errors"], events["errors"]
        assert events["pixels"] == ([780, 1688] if name == "phone" else [1920, 1080])
        return self.add(
            f"[{index}:v]trim=end_frame={frame(duration)},settb=1/60,setpts=N,setsar=1,format=yuv444p"
        )

    def plate(self, name, n, first=0, enter=0, leave=0, fmt="yuva444p"):
        # Reuse only an FFmpeg-created alpha graphic. One source video frame is
        # consumed per output frame on the main pads, including during transitions.
        graph = f"movie=filename=g-{name}.png:dec_threads=1,format={fmt},loop=loop={n - 1}:size=1:start=0,settb=1/60,setpts=N"
        if enter:
            graph += f",fade=t=in:s=0:n={enter}:alpha=1"
        if leave:
            graph += f",fade=t=out:s={n - leave}:n={leave}:alpha=1"
        if first:
            graph += f",setpts=PTS+{first}"
        return self.add(graph)

    def over(self, bg, fg, x, y):
        return self.add(
            bg + fg + f"overlay=x='{x}':y='{y}':eof_action=pass:format=yuv444:eval=frame:repeatlast=0"
        )

    def card(self, base, name, start, end):
        a, b = frame(start), frame(end)
        tag = self.plate(name, b - a, a, 11, 13)
        x = f"76-52*pow(clip(1-(t-{start})/0.34,0,1),3)-10*pow(clip(1-({end}-t)/0.25,0,1),2)"
        y = f"802+10*pow(clip(1-(t-{start})/0.3,0,1),2)"
        return self.over(base, tag, x, y)

    def cover(self, base, opening):
        if opening:
            bg = self.plate("vignette", frame(3.56), 0, 0, 30)
            title = self.plate("intro", frame(3.25), frame(0.14), 20, 22)
            base = self.over(base, bg, 0, 0)
            return self.over(
                base,
                title,
                "148-66*pow(clip(1-(t-0.14)/0.72,0,1),3)-46*pow(clip((t-2.90)/0.51,0,1),2)",
                "346+12*pow(clip(1-(t-0.14)/0.57,0,1),2)",
            )
        bg = self.plate("vignette", frame(3.45), frame(0.55), 31, 0)
        title = self.plate("end", frame(3.01), frame(0.99), 21, 0)
        base = self.over(base, bg, 0, 0)
        return self.over(
            base,
            title,
            "148-64*pow(clip(1-(t-0.99)/0.63,0,1),3)",
            "346+13*pow(clip(1-(t-0.99)/0.52,0,1),2)",
        )

    def split(self, wide, phone, duration):
        n = frame(duration)
        bg = self.plate("compare", n, fmt="yuv444p")
        desktop = self.add(wide + "scale=1280:720:flags=lanczos,setsar=1")
        portrait = self.add(phone + "scale=404:874:flags=lanczos,setsar=1")
        mask1 = self.plate("landscape", n, fmt="gray")
        mask2 = self.plate("portrait", n, fmt="gray")
        pc = self.add(desktop + mask1 + "alphamerge,format=yuva444p")
        ph = self.add(portrait + mask2 + "alphamerge,format=yuva444p")
        return self.over(self.over(bg, pc, 72, 214), ph, 1436, 68)

    def scene(self, scene, duration):
        name = scene["id"]
        camera = self.camera(name, duration)
        if name in ("orbit", "outro"):
            camera = self.cover(camera, name == "orbit")
        elif scene.get("pair"):
            camera = self.split(camera, self.camera(scene["pair"], duration), duration)
        else:
            for layer in title_times().get(name, []):
                camera = self.card(camera, *layer)
        camera = self.add(
            camera
            + f"trim=end_frame={frame(duration)},settb=1/60,setpts=N,setsar=1,format=yuv444p,fps=60:round=near"
        )
        if self.video:
            # Match cuts use a direct dissolve. The big theme change and the
            # side-by-side comparison use eased directional transitions.
            kind = {"scale": "smoothleft", "wide": "smoothup"}.get(name, "fade")
            self.video = self.add(
                self.video + camera + f"xfade=transition={kind}:duration={OVERLAP}:offset={self.length}"
            )
        else:
            self.video = camera
        self.chapters.append({"name": name, "start": self.length, "frames": frame(duration)})
        self.length += scene["length"]

    def finish(self, dest):
        assert len(self.hashes) <= 1, "Camera takes refer to different builds"
        if not self.proof:
            assert self.length == DURATION and len(self.hashes) == 1
        total = frame(self.length)
        self.graph.append(
            self.video
            + f"trim=end_frame={total},settb=1/60,setpts=N,fps=60:round=near,scale=out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p[out]"
        )
        prefix = "proof" if self.proof else "final"
        graphfile = ROOT / (prefix + "-filters.txt")
        graphfile.write_text(";\n".join(self.graph) + "\n")
        (ROOT / (prefix + "-chapters.json")).write_text(json.dumps(self.chapters, indent=2))
        cmd = [
            FF,
            "-loglevel",
            "warning",
            "-hide_banner",
            "-nostdin",
            "-y",
            "-filter_complex_threads",
            os.environ.get("FILTER_THREADS", "3"),
        ]
        for source in self.inputs:
            cmd += ["-threads", "1", "-i", source]
        if not self.proof:
            # The AAC input has exactly 48,000 samples per second. No stretching.
            cmd += ["-threads", "1", "-i", "score.wav"]
        cmd += ["-/filter_complex", graphfile.name, "-map", "[out]"]
        if not self.proof:
            cmd += [
                "-map",
                f"{len(self.inputs)}:a:0",
                "-af",
                "volume=0.35dB",
                "-c:a",
                "aac",
                "-b:a",
                "256k",
                "-ac",
                "2",
                "-ar",
                "48000",
            ]
        cmd += [
            "-c:v",
            "libx264",
            "-threads",
            os.environ.get("ENCODER_THREADS", "4"),
            "-preset",
            "ultrafast" if self.proof else os.environ.get("VIDEO_PRESET", "fast"),
            "-crf",
            "14" if self.proof else "15",
            "-pix_fmt",
            "yuv420p",
            "-r",
            "60",
            "-fps_mode",
            "cfr",
            "-g",
            "120",
            "-movflags",
            "+faststart",
            "-colorspace",
            "bt709",
            "-color_primaries",
            "bt709",
            "-color_trc",
            "bt709",
            "-video_track_timescale",
            "60000",
            "-metadata",
            "title=引力思域 GravityMind · 实机演示",
            "-metadata",
            "comment=Playwright Chromium capture / Original score and interface sounds",
            "-progress",
            prefix + "-progress.log",
            dest,
        ]
        print("Rendering", dest, total, "frames", self.inputs, flush=True)
        run(cmd)
        streams = info(dest)["streams"]
        video = streams[0]
        print(
            video["width"],
            video["height"],
            video["pix_fmt"],
            video["avg_frame_rate"],
            video["nb_frames"],
            video["duration"],
            flush=True,
        )
        assert int(video["nb_frames"]) == total
        if not self.proof:
            assert abs(float(streams[1]["duration"]) - self.length) < 0.024


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--proof", help="comma-separated camera IDs for checking actual footage, no audio")
    ap.add_argument("--out", help="filename inside FILM_DIR")
    args = ap.parse_args()
    project = Assembly(bool(args.proof))
    for scene, start, duration in timings():
        if args.proof and scene["id"] not in args.proof.split(","):
            continue
        project.scene(scene, duration)
    project.finish(args.out or ("proof.mp4" if args.proof else "showcase.mp4"))


if __name__ == "__main__":
    main()
