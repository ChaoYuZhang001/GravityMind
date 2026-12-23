"""FFmpeg Drawtext graphics for real camera footage. No stock media.
Run once before composition. Only generated captions, matte masks and the
background of the device comparison are cached as lossless graphics.
"""

import argparse
import json
import re

from film import FF, ROOT, run

fonts = {"cn": "han-bold.ttf", "light": "han.ttf", "en": "latin.ttf", "num": "mono.ttf"}


def label(text, font, px, x, base, color):
    # All literals are from the editorial script, never from an imported notebook.
    assert not re.search("[;:'%]", text), text
    return f"drawtext=fontfile={fonts[font]}:text='{text}':fontsize={px}:fontcolor=0x{color}:x={x}:y={base}:y_align=baseline:expansion=none"


def slab(x, y, w, h, color):
    return f"drawbox=x={x}:y={y}:w={w}:h={h}:color=0x{color}:t=fill"


def distance(w, h, r):
    return f"hypot(max(0,abs(X-{(w - 1) / 2})-{w / 2 - r}),max(0,abs(Y-{(h - 1) / 2})-{h / 2 - r}))"


def mask(w, h, r):
    return f"clip({r + 0.5}-{distance(w, h, r)},0,1)"


def basic(w, h, color):
    return f"color=c=0x{color}:s={w}x{h}:r=1:d=1,format=rgba"


def corner(w, h, r, opacity):
    return (
        "geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='"
        + str(opacity)
        + "*"
        + mask(w, h, r)
        + "':interpolation=nearest,format=rgba"
    )


def render(name, code):
    script = ROOT / ("g-" + name + ".txt")
    script.write_text(code + "[graphic]\n")
    run(
        [
            FF,
            "-y",
            "-nostdin",
            "-loglevel",
            "error",
            "-filter_complex_threads",
            "2",
            "-/filter_complex",
            script.name,
            "-map",
            "[graphic]",
            "-frames:v",
            "1",
            "-threads",
            "1",
            "-c:v",
            "png",
            "-update",
            "1",
            "g-" + name + ".png",
        ]
    )
    print("drawtext", name, flush=True)


def title(id_, description):
    graphic = [
        basic(920, 368, "FFFFFF@0"),
        slab(10, 49, 68, 6, "3966FF") + ":replace=1",
        label("引力思域", "cn", 46, 102, 68, "335FF0"),
        label("GravityMind", "en", 118, 2, 211, "141F38"),
        label(description, "light", 39, 11, 322, "425473"),
    ]
    render(id_, ",".join(graphic))


def panel(id_, num, name, cn, width, accent):
    h = 136
    labels = [
        basic(width, h, "121E35"),
        slab(0, 0, width, 1, "7385A8"),
        slab(0, h - 1, width, 1, "485C82"),
        slab(0, 0, 8, h, accent),
        slab(34, 29, 22, 3, accent),
        label(num + "  /  " + name, "num", 20, 70, 39, accent),
        label(cn, "cn", 37, 33, 103, "F8FBFF"),
        corner(width, h, 20, 243),
    ]
    render(id_, ",".join(labels))


def rounded(name, w, h, r):
    render(name, f"color=s={w}x{h}:r=1:d=1,format=gray,geq=lum='255*{mask(w, h, r)}'")


def compare():
    # Create the soft backdrop at quarter resolution. Then draw
    # typography at native 1920 x 1080 and place two moving video streams.
    def shade(x, y, w, h, r):
        ax = f"max(0,abs(4*X-{x + w / 2})-{w / 2 - r})"
        ay = f"max(0,abs(4*Y-{y + h / 2 + 14})-{h / 2 - r})"
        return f"exp(-pow(max(0,hypot({ax},{ay})-{r})/47,1.31))"

    shadow = shade(72, 214, 1280, 720, 24) + "+" + shade(1428, 60, 420, 890, 39)
    color = ["246-15*X/W-5*Y/H", "249-10*X/W-5*Y/H", "255-4*X/W-3*Y/H"]
    gradient = "geq=" + ":".join(f"{channel}='{c}-32*({shadow})'" for channel, c in zip("rgb", color))
    base = [
        basic(480, 270, "ffffff"),
        gradient,
        "scale=1920:1080:flags=bicubic",
        "format=rgba",
        slab(74, 65, 49, 4, "3869FF"),
        label("09  /  DESKTOP  +  MOBILE", "num", 22, 144, 75, "335FF0"),
        label("同一张画布，两种视野", "cn", 56, 71, 164, "13203A"),
        label("桌面端", "cn", 28, 73, 1003, "233451"),
        label("鼠标滚轮缩放", "light", 25, 192, 1003, "61708A"),
        label("竖屏端", "cn", 28, 1442, 1003, "233451"),
        label("双指捏合缩放", "light", 25, 1561, 1003, "61708A"),
    ]
    bezel = [basic(420, 890, "14213A"), corner(420, 890, 41, 255)]
    render(
        "compare",
        ",".join(base)
        + "[bg];"
        + ",".join(bezel)
        + "[bezel];[bg][bezel]overlay=x=1428:y=60:format=rgb",
    )
    rounded("landscape", 1280, 720, 22)
    rounded("portrait", 404, 874, 33)


def titles():
    render(
        "vignette",
        basic(280, 270, "F8FAFF")
        + ",geq=r=248:g=250:b=254:a='249*(1-pow(clip((X/W-.19)/.81,0,1),2.22))',scale=1120:1080:flags=bicubic,format=rgba",
    )
    title("intro", "一张会推演的无限画布")
    title("end", "离线创作，随时带走你的画布")


def chapters():
    blue = "93B9FF"
    purple = "BDA7FF"
    green = "7FE3D8"
    red = "FF92A4"
    yellow = "FFD096"
    rows = [
        ("matter", "01", "MASS + CHARGE", "为灵感赋予质量与电荷", 470, purple),
        ("seed", "02", "SEMANTIC GRAVITY", "相近的想法自动聚拢", 438, yellow),
        ("tension", "03", "LOGICAL TENSION", "红色张力线标出冲突", 438, red),
        ("cascade", "04", "CHAIN REACTION", "一键启动连锁推演", 402, blue),
        ("cascade2", "04", "DERIVATION  /  02", "从分级授权到动态接管阈值", 534, purple),
        ("cascade3", "04", "DERIVATION  /  03", "生成对照实验，追溯每步依据", 572, green),
        ("time", "05", "HISTORY", "撤销、重做与时间轴回放", 504, blue),
        ("replay", "05", "REPLAY  /  2x", "从第八版开始两倍速回放", 506, purple),
        ("exchange", "06", "OPEN JSON", "导入导出，保留推演依据", 506, green),
        ("scale", "07", "BARNES-HUT", "四叉树加速大规模引力计算", 546, blue),
    ]
    live = json.loads((ROOT / "live.json").read_text())
    score = re.search(r"平均 (.+?) FPS", live["test"]).group(1)
    nodes = live["before"]["nodes"]
    rows.append(
        ("live", "08", "10 SEC  /  ZOOM TEST", f"{nodes:,} 节点同屏，平均 {score} FPS", 620, green)
    )
    for args in rows:
        panel(*args)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", choices=["titles", "compare", "chapters"])
    opt = parser.parse_args()
    for fn in [titles, chapters, compare]:
        if not opt.only or fn.__name__ == opt.only:
            fn()
