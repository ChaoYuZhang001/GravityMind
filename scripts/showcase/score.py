"""GravityMind | Orbital study in D. Original synthesis, no samples.
The recorded audio event list provides exact Web Audio note envelopes and
times. Music, transitions and room impulses are generated at 48 kHz.
"""

import argparse
import json
import math
import os
from pathlib import Path

import numpy as np
from scipy import signal
from scipy.io import wavfile

parser = argparse.ArgumentParser()
parser.add_argument(
    "--rehearsal", action="store_true", help="use preview event lists for the first music pass only"
)
args = parser.parse_args()
root = Path(os.environ.get("FILM_DIR", "artifacts/movie")).resolve()
plan = json.loads(Path(__file__).with_name("plan.json").read_text())
sr = 48000
second = 60 / plan["bpm"]
bar = 4 * second
tau = math.tau
rng = np.random.default_rng(11384)


def clock(d):
    return np.arange(round(sr * d), dtype=np.float64) / sr


duration = sum(s["length"] for s in plan["scenes"])
length = sr * duration


def track():
    return np.zeros((length, 2), dtype=np.float32)


pads, low, hits, lead, fx, screen = [track() for i in range(6)]


def add(bus, sec, mono, gain=1, pan=0):
    start = round(sec * sr)
    k0 = max(-start, 0)
    k1 = min(len(mono), length - start)
    if k1 <= k0:
        return
    samples = mono[k0:k1] * gain
    angle = (1 + pan) * math.pi / 4
    bus[start + k0 : start + k1, 0] += samples * np.cos(angle)
    bus[start + k0 : start + k1, 1] += samples * np.sin(angle)


def pitch(note):
    return 440 * 2 ** ((note - 69) / 12)


def sin(note, t):
    return np.sin(tau * note * t)


def shape(t, attack, release, life):
    return (np.minimum(1, t / attack) * np.clip((life - t) / release, 0, 1)) ** 1.2


def noise(n, band):
    y = rng.normal(0, 1, n)
    b = signal.butter(3, band, btype="bandpass", fs=sr, output="sos")
    s = signal.sosfilt(b, y)
    return s / (np.std(s) + 1e-6)


def thump(at, amp=0.24, key=38):
    t = clock(0.55)
    f = pitch(key) * 0.73
    wave = np.sin(
        tau * (t * f + 148 * 0.02 * (1 - np.exp(-t / 0.02)) + 8 * 0.095 * (1 - np.exp(-t / 0.095)))
    )
    skin = noise(len(t), (320, 4700)) * np.exp(-t / 0.004) * 0.111
    y = (wave * np.exp(-t * 11) + skin) * shape(t, 0.0017, 0.12, t[-1])
    add(hits, at, y, amp)


def dust(at, amp=0.025, pan=0, open_hat=False):
    life = 0.218 if open_hat else 0.086
    t = clock(life)
    y = noise(len(t), (6300, 14700))
    y = (
        (0.78 * y + sin(7211, t) * 0.13 + sin(9433, t) * 0.21)
        * np.exp(-t * 5.9 / life)
        * shape(t, 0.0013, 0.025, life)
    )
    add(hits, at, y, amp, pan)


def rim(at, amp=0.062):
    t = clock(0.212)
    for start, level, p in ((0, 1, -0.17), (0.008, 0.45, 0.31), (0.019, 0.32, -0.36)):
        air = noise(len(t), (1220, 8920))
        y = (0.66 * air + sin(254, t) * 0.66 + sin(614, t) * 0.21) * np.exp(-t * 28)
        add(hits, at + start, y * shape(t, 0.001, 0.06, t[-1]), level * amp, p)


def bass(at, key, d, amp=0.105):
    t = clock(d + 0.14)
    f = pitch(key)
    phase = tau * (f * t + 0.62 * 0.045 * (1 - np.exp(-t / 0.045)))
    tone = (
        np.sin(phase)
        + 0.37 * np.sin(2 * phase + 0.18)
        + 0.16 * np.sin(3 * phase + 0.21) * np.exp(-t * 4)
    )
    env = shape(t, 0.011, 0.17, t[-1]) * (0.38 + 0.62 * np.exp(-t * 3.4))
    add(low, at, np.tanh(tone * 1.45) * env, amp)


def pluck(at, key, amp=0.042, pan=0, soft=0.91, life=0.92):
    t = clock(life)
    f = pitch(key)
    a = tau * f * t
    mod = 0.53 * soft * np.sin(a * 2.005) * np.exp(-t * 11)
    tone = (
        np.sin(a + mod)
        + np.sin(2.005 * a + 0.04) * 0.28 * np.exp(-t * 10)
        + np.sin(3.99 * a) * 0.055 * np.exp(-t * 16)
    )
    felt = noise(len(t), (1600, 7300)) * 0.021 * np.exp(-t * 95)
    y = (tone + felt) * shape(t, 0.0045, 0.18, t[-1]) * np.exp(-t * 5.1 / life)
    add(lead, at, y, amp, pan)


def keys(at, notes, amp=0.021, life=2.32):
    for k, n in enumerate(notes):
        pluck(at + k * 0.018, n, amp * (1 - k * 0.063), -0.46 + k * 0.22, 0.35, life)


def velvet(at, notes, d=2.9, amp=0.032):
    t = clock(d)
    env = shape(t, 0.54, 1.12, d) * (0.76 + 0.24 * np.sin(math.pi * t / d))
    for k, n in enumerate(notes):
        f = pitch(n)
        for sign in [-1, 1]:
            pan = sign * (0.45 + 0.1 * (k % 4))
            a = (
                tau * f * ((1 + sign * 0.00164) * t)
                + rng.uniform(-3, 3)
                + 0.062 * sin(0.29 + 0.039 * k, t)
            )
            y = (
                np.sin(a)
                + 0.245 * np.sin(2 * a + 0.16)
                + 0.083 * np.sin(3 * a)
                + 0.042 * np.sin(a * 4.004 + 0.22)
            )
            y += 0.033 * np.sin(a * 6.003) * (0.52 + 0.48 * sin(0.65, t))
            add(pads, at, y * env, amp * 0.64 * (1 - k * 0.054), pan)


def breath(at, life=1.1, amp=0.043, rising=True):
    t = clock(life)
    p = t / life
    for sign in [-1, 1]:
        air = noise(len(t), (690, 6300))
        soft = noise(len(t), (115, 1070))
        env = (p**2.37 if rising else (1 - p) ** 3.4) * shape(t, 0.03, 0.07, life)
        y = (air * 0.39 + soft * 0.74) * env
        add(fx, at, y, amp, sign * 0.79)


def travel(at, strength=1, deep=False):
    # Inhale into the cut and leave a falling, panned tail on its downbeat.
    breath(at - 0.38, 0.49, 0.047 * strength)
    breath(at + 0.02, 0.55, 0.036 * strength, False)
    t = clock(0.68)
    swoop = np.sin(tau * (t * 74 + 105 * 0.068 * (1 - np.exp(-t / 0.068))))
    add(
        fx,
        at,
        swoop * np.exp(-t * 8.8) * shape(t, 0.014, 0.1, t[-1]),
        strength * (0.16 if deep else 0.073),
    )
    pluck(at + 0.036, 86, 0.034 * strength, 0.42, 0.38, 0.63)
    pluck(at + 0.11, 81, 0.019 * strength, -0.45, 0.26, 0.77)


def sparkle(at, strength=1, offset=0):
    for i, step in enumerate([74, 81, 86, 90]):
        pluck(
            at + i * 0.069,
            step + offset,
            0.034 * strength * (1 - i * 0.115),
            -0.66 + 0.42 * i,
            0.43,
            1.84,
        )
    breath(at - 0.27, 0.37, 0.024 * strength)
    breath(at + 0.035, 0.66, 0.018 * strength, False)


def room(stereo, w=1.68):
    # Two independently coloured impulses and sparse early returns.
    out = np.zeros_like(stereo)
    for channel in range(2):
        t = clock(w)
        air = noise(t.size, (348, 5500))
        ir = air * np.exp(-t * 5.85 / w) * np.clip((t - 0.018) / 0.024, 0, 1)
        for j, v in [(0.037, 87), (0.053, -48), (0.078, 39), (0.089, 29)]:
            ir[round(sr * (j + 0.005 * channel))] += v
        ir = ir / np.sqrt(np.sum(np.square(ir)))
        out[:, channel] = signal.oaconvolve(stereo[:, channel], ir.astype(np.float32))[:length]
    return out


def echoes(bus):
    out = bus.copy()
    for sec, g in [(0.375, 0.23), (0.75, 0.09), (1.125, 0.046)]:
        q = round(sr * sec)
        echo = bus[:-q]
        if sec != 0.75:
            echo = echo[:, ::-1]
        out[q:] += echo * g
    return out


# Voicings with a common high A or E keep the interface's calibrated chimes in tune.
harmony = {
    "D": (38, [50, 57, 64, 66, 69]),
    "A": (33, [52, 57, 59, 64, 68]),
    "G": (31, [50, 55, 59, 62, 66]),
    "B": (35, [50, 54, 59, 62, 69]),
    "E": (40, [52, 55, 59, 66, 69]),
    "F": (30, [50, 54, 57, 64, 69]),
    "X": (33, [52, 57, 62, 64, 67]),
    "C": (37, [49, 52, 57, 59, 64]),
}
line = "DAG" + "DBGA" + "BFGX" + "EBX" + "DGBA" + "GD" + "BFGXA" + "DGA" + "BGDAX" + "GAD" + "DD"
assert len(line) * bar == duration, (line, len(line))
motifs = [
    [(0, 74, 1), (0.5, 69, 0.72), (0.875, 76, 0.62), (1.25, 78, 0.74)],
    [(0, 81, 0.83), (0.375, 78, 0.55), (1.0, 76, 0.8), (1.75, 69, 0.42)],
    [(0.0, 71, 0.92), (0.375, 74, 0.73), (1.0, 78, 0.67), (1.25, 76, 0.6), (1.75, 74, 0.5)],
    [(0.0, 69, 0.94), (0.75, 71, 0.59), (1.25, 76, 0.76)],
]
for bar_no, ch in enumerate(line):
    start = bar_no * bar
    root_note, notes = harmony[ch]
    intro = start < 6
    turn = 22 <= start < 28
    ignite = 28 <= start < 40
    rewind = 40 <= start < 50
    galaxy = 56 <= start < 66
    tail = start >= 72
    lift = ignite or galaxy
    level = 0.81 if turn or rewind else 1.1 if lift else 1
    if bar_no != 37:
        velvet(start - 0.28, notes, d=4.29 if tail else 2.98, amp=(0.037 if tail else 0.029) * level)
    if start == 0:
        keys(0.12, [62, 69, 74, 78, 81], 0.065, 3.08)
        sparkle(0.38, 0.84)
        bass(0.04, 38, 1.54, 0.091)
        continue
    if tail:
        if start == 72:
            keys(72.06, [50, 57, 62, 66, 69, 74], 0.061, 3.6)
            bass(72.02, 38, 1.86, 0.123)
            thump(72, 0.126)
            sparkle(73.48, 0.91)
            pluck(73.97, 86, 0.058, 0.14, 0.32, 1.85)
        continue
    if intro:
        bass(start, root_note, 1.58, 0.085)
        keys(start + 0.08, notes[1:], 0.033, 2.98)
        if start == 4:
            thump(start, 0.156)
            thump(start + 1.5, 0.15)
            breath(4.88, 1.15, 0.027)
    elif turn:
        bass(start, root_note, 1.45, 0.101)
        for t in [0, 0.37, 1.0, 1.37]:
            thump(start + t, 0.143 if t % 1 == 0 else 0.074, root_note + 5)
        pluck(start + 0.18, notes[1] + 12, 0.036, -0.33, 0.23, 1.72)
        pluck(start + 1.18, notes[3], 0.042, 0.39, 0.32, 1.22)
        if start == 26:
            breath(26.25, 1.82, 0.05)
            for j in range(6):
                dust(27.25 + j * 0.125, 0.010 + j * 0.003, -0.48 + 0.15 * j)
    else:
        pattern = [0, 1] if rewind else ([0, 0.5, 1, 1.5] if lift else [0, 0.75, 1, 1.63])
        if start in [20, 38, 54, 64, 70]:
            pattern = pattern[:2]
        for j, t in enumerate(pattern):
            thump(start + t, (0.238 if lift else 0.183) * (1 if t % 1 == 0 else 0.8))
        for j, t in enumerate([0.5, 1.5]):
            if start in [20, 38, 54, 64, 70] and j:
                continue
            rim(start + t, 0.037 if rewind else 0.059 if lift else 0.046)
        for j in range(8 if lift else 4):
            t = (0.125 + j * 0.25) if lift else (0.25 + j * 0.5)
            if start in [20, 38, 54, 64, 70] and t > 1.45:
                continue
            dust(start + t, 0.015 * (0.62 + rng.random() * 0.52), 0.39 * (-1) ** j, j == 7)
        bass(start + 0.048, root_note, 0.56, 0.159 * level)
        bass(start + 0.772, root_note + 12, 0.169, 0.067)
        bass(start + 1.024, root_note, 0.448, 0.130 * level)
        if lift or bar_no % 2 == 1:
            bass(start + 1.625, root_note + 7, 0.222, 0.079 * level)
        keys(start + 0.039, notes[1:], 0.035 * level, 1.92)
        order = [0, 2, 3, 1, 4, 2, 3, 1] if bar_no % 2 == 0 else [2, 1, 4, 3, 2, 3, 4, 1]
        for i, index in enumerate(order):
            if not lift and i in [2, 5, 6]:
                continue
            if rewind and i % 2 == 0:
                continue
            if start in [20, 38, 54, 64, 70] and i > 5:
                continue
            n = notes[index] + (12 if i % 3 == 0 or lift else 0)
            pluck(
                start + i * 0.25 + 0.006 * (i % 2),
                n,
                (0.039 if lift else 0.026) * (0.79 + 0.21 * rng.random()),
                0.62 * math.sin(i * 2),
                0.73,
                0.62,
            )
    if bar_no in [1, 2, 3, 4, 7, 8, 15, 16, 18, 19, 25, 26, 28, 29, 30, 31, 33, 34, 35]:
        for j, (t, key, amp) in enumerate(motifs[(bar_no + 1) % 4]):
            pluck(start + t, key, amp * (0.044 if ignite else 0.054), -0.3 + 0.18 * j, 0.78, 1.6)
    if start in [13 * 2, 54, 62, 70]:
        breath(start + 0.77, 1.29, 0.025)

# Keep the display clock and the music clock linked by the actual capture logs.
events = []
cursor = 0.0


def cue_notes(e):
    cue = e["cue"]
    gain = {
        "touch": 2.65,
        "focus": 2.21,
        "conflict": 2.05,
        "drop": 2.28,
        "new": 1.64,
        "forward": 2.34,
        "rewind": 2.02,
        "pulse": 1.63,
        "bloom": 1.66,
        "start": 1.83,
        "done": 1.79,
    }.get(cue, 1.86)
    if e["source"] == "phone":
        gain *= 0.48
    for n in e["notes"]:
        t = clock(n["life"])
        # Exact integral of Web Audio's exponential frequency ramp.
        slope = math.log(n["end"] / n["hz"]) / n["life"]
        phase = tau * n["hz"] * (np.expm1(slope * t) / slope if abs(slope) > 1e-9 else t)
        value = np.sin(phase)
        if n["wave"] == "triangle":
            value = 2 / math.pi * np.arcsin(value)
        v = n["volume"]
        ramp = n["attack"]
        env = np.where(
            t < ramp,
            0.00001 + (v - 0.00001) * t / ramp,
            v * (0.00001 / v) ** ((t - ramp) / (n["life"] - ramp)),
        )
        add(screen, e["when"] + n["at"] + 0.006, value * env, gain * 0.78, n["pan"])
    if cue == "bloom":
        sparkle(e["when"], 1.18)
    if cue == "pulse":
        breath(e["when"], 0.44, 0.039)
    if cue == "conflict":
        breath(e["when"], 1.24, 0.058, False)
    if cue == "new":
        sparkle(e["when"], 0.61)


for index, scene in enumerate(plan["scenes"]):
    if index:
        deep = scene["id"] in ["scale", "cascade", "outro"]
        travel(cursor, 0.94 if deep else 0.57, deep)
    for name in [scene["id"], scene.get("pair")]:
        if not name:
            continue
        details = root / (
            name + ("-preview" if args.rehearsal and not scene.get("wall") else "") + ".json"
        )
        if args.rehearsal and not details.exists() and scene.get("wall"):
            continue
        record = json.loads(details.read_text())
        assert not record["errors"]
        for c in record["cues"]:
            e = dict(c, when=cursor + c["time"], source=name)
            events.append(e)
            cue_notes(e)
    cursor += scene["length"]
assert cursor == duration
breath(0.0, 1.63, 0.031, False)
breath(54.48, 1.58, 0.043)
sparkle(56.06, 0.79)
sparkle(66.09, 0.62)

# The bass yields to the kick. The entire backing briefly makes space for the
# product chimes without changing their pitch, timing or relative pan.
t = np.arange(length, dtype=np.float32) / sr
duck = np.ones(length, dtype=np.float32)
for e in events:
    amount = 0.32 if e["cue"] in ["bloom", "pulse", "start", "done", "conflict"] else 0.14
    start = max(0, round((e["when"] - 0.053) * sr))
    dt = t[start : start + round(0.63 * sr)] - e["when"]
    env = 1 - amount * np.where(dt < 0, np.clip(1 + dt / 0.053, 0, 1), np.exp(-dt * 6.5))
    duck[start : start + len(dt)] = np.minimum(duck[start : start + len(dt)], env)
side = (1 - 0.31 * np.exp(-(t % second) * 18))[:, None]
keys_tail = echoes(lead)
music = hits + low * side + pads * side + keys_tail + 0.26 * room(keys_tail) + 0.13 * room(pads)
music += fx + 0.22 * room(fx)
interface = screen + 0.17 * room(screen, 1.33)
bus = music * duck[:, None] + interface
bus *= np.minimum(np.clip(t / 0.075, 0, 1), np.clip((duration - t) / 1.39, 0, 1) ** 1.72)[:, None]
bus = signal.sosfilt(signal.butter(2, 26, btype="highpass", fs=sr, output="sos"), bus, axis=0)
mix = np.tanh(bus * 1.69)
mix *= (10 ** (-1.9 / 20)) / np.max(np.abs(mix))
outname = "draft" if args.rehearsal else "score"


def rms_db(x):
    return round(float(20 * np.log10(max(0.000001, np.sqrt(np.mean(x * x))))), 3)


print(outname, duration, "s ·", len(events), "actual UI cues, RMS dB", rms_db(mix), flush=True)
wavfile.write(root / (outname + ".wav"), sr, mix.astype(np.float32))
summary = {
    "sampleRate": sr,
    "samples": len(mix),
    "duration": duration,
    "stereo": True,
    "bpm": plan["bpm"],
    "composition": "Orbital study in D",
    "rmsDb": rms_db(mix),
    "events": [
        dict(
            source=e["source"],
            time=round(e["when"], 5),
            frame=round(e["when"] * 60),
            cue=e["cue"],
            notes=len(e["notes"]),
        )
        for e in events
    ],
}
(root / (outname + "-timeline.json")).write_text(json.dumps(summary, indent=2) + "\n")
