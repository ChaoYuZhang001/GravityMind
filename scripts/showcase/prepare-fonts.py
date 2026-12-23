"""Resolve local fonts for FFmpeg Drawtext. Never distribute the extracted files."""

import glob
import os
import shutil
from pathlib import Path

from fontTools.ttLib import TTCollection, TTFont

out = Path(os.environ.get("FILM_DIR", "artifacts/movie")).resolve()
out.mkdir(exist_ok=True, parents=True)


def choose(filepath, family, weight, filename):
    path = Path(filepath)
    if not path.is_file():
        raise FileNotFoundError(
            "Set CHINESE_FONT, LATIN_FONT and MONO_FONT to local font files. Missing " + str(path)
        )
    if path.suffix.lower() in [".ttc", ".otc"]:
        collection = TTCollection(str(path), lazy=True)
        entries = []
        for i, font in enumerate(collection.fonts):
            names = font["name"]
            group = names.getDebugName(16) or names.getDebugName(1) or ""
            style = names.getDebugName(17) or names.getDebugName(2) or ""
            if "italic" not in style.lower():
                entries.append(
                    (group != family, abs(font["OS/2"].usWeightClass - weight), i, group, style)
                )
        entry = min(entries)
        print(filename, entry[3:], flush=True)
        collection.close()
        font = TTFont(str(path), fontNumber=entry[2])
        font.save(out / filename)
        font.close()
    else:
        shutil.copy(path, out / filename)


mac = glob.glob("/System/Library/AssetsV2/com_apple_MobileAsset_Font*/*/AssetData/PingFang.ttc")
cn = os.environ.get("CHINESE_FONT", mac[0] if mac else "/System/Library/Fonts/PingFang.ttc")
choose(os.environ.get("CHINESE_BOLD_FONT", cn), "PingFang SC", 600, "han-bold.ttf")
choose(cn, "PingFang SC", 500, "han.ttf")
choose(
    os.environ.get("LATIN_FONT", "/System/Library/Fonts/Avenir Next.ttc"),
    "Avenir Next",
    700,
    "latin.ttf",
)
choose(os.environ.get("MONO_FONT", "/System/Library/Fonts/Menlo.ttc"), "Menlo", 400, "mono.ttf")
