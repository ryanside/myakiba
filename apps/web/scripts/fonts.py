#!/usr/bin/env python3
"""Cuts the app's fonts from the @fontsource-variable packages into src/fonts.

Run `python3 scripts/fonts.py` in apps/web after `pip install "fonttools[woff]==4.62.1"`, and commit what it
writes. docs/rules/homepage.md#app-fonts says when.
"""

import json
import re
import subprocess
import sys
import unicodedata
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.ttLib.standardGlyphOrder import standardGlyphOrder
from fontTools.varLib import instancer

WEB = Path(__file__).resolve().parent.parent
PACKAGES = WEB / "node_modules/@fontsource-variable"
OUT = WEB / "src/fonts"

ASCII = {chr(code) for code in range(0x20, 0x7F)}
LATIN_EXTENDED_A = {chr(code) for code in range(0x100, 0x180)}
MARKS = set("\u0300\u0301\u0303\u0304\u0308\u0309\u0323")

def drawn_without_glyph(code):
    """Browsers draw these with the font whose range has them, though it has no glyph for them.

    Chrome and Safari take its hyphen for U+2010 and U+2011. A space or an invisible character outside the range cuts
    the text in two, and the letters beside it lose their kerning.
    """
    return code in (0x2010, 0x2011) or unicodedata.category(chr(code)) in ("Cc", "Cf", "Zl", "Zp", "Zs")


# The browser turns on every one of these without being asked, but for `tnum`, which is `tabular-nums`. It uses
# the last three on the digits beside a fraction slash.
FEATURES = ["kern", "mark", "mkmk", "calt", "ccmp", "tnum", "frac", "numr", "dnom"]

# Both fonts are drawn at 400 and 900, and a limit between those two would round every outline and change its pixels.
WEIGHTS = (400, 900)

FONTS = {
    "inter": {
        "css": "inter/opsz.css",
        "split": {
            # Every letter here kerns with the others, and no pair kerns across two files. Safari draws a mark with the
            # file its letter is in, although the range leaves the mark out.
            "inter-latin-opsz-normal": {"rest": "core", "parts": {}},
            "inter-latin-ext-opsz-normal": {
                "rest": "inter-latin-ext-opsz-normal",
                "parts": {
                    "greeting": set("˂˃˵˶"),
                    # Romanian, Vietnamese and Azerbaijani words mix the letters after Latin Extended-A with those in it.
                    # A browser can draw one of these letters and one more mark as a letter from Ḕ to ẛ.
                    "extended": LATIN_EXTENDED_A | set("ȘșȚțƠơƯưƏə₩₪₫₱₹₺₽ḔḕḖḗṐṑṒṓṤṥṦṧṸṹṺṻẛ") | MARKS,
                },
            },
        },
    },
    "orbitron": {
        "css": "orbitron/index.css",
        # Its license reserves the name "Orbitron" for the uncut font.
        "rename": "Myakiba Display",
        "split": {
            "orbitron-latin-wght-normal": {
                "rest": "extended",
                "parts": {"core": ASCII | set("\u00a0£·–—‘’“”•…€")},
            },
        },
    },
}


def ranges_of(text):
    codes = set()
    for part in text.split(","):
        first, _, last = part.strip().removeprefix("U+").partition("-")
        codes.update(range(int(first, 16), int(last or first, 16) + 1))
    return codes


def range_text(codes):
    runs = []
    for code in sorted(codes):
        if runs and runs[-1][1] == code - 1:
            runs[-1][1] = code
        else:
            runs.append([code, code])
    return ", ".join(f"U+{a:04X}" if a == b else f"U+{a:04X}-{b:04X}" for a, b in runs)


def cut(source, codes, rename):
    font = TTFont(source, recalcBBoxes=False, recalcTimestamp=False)
    measures = [name for name in ("X", "o", "space") if name in font.getGlyphOrder()]
    options = subset.Options()
    options.layout_features = FEATURES
    options.hinting = False
    options.notdef_outline = True
    options.name_IDs = [0, 14]
    options.glyph_names = True
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=codes, glyphs=measures)
    subsetter.subset(font)
    # By default this marks every glyph as overlapping, and some systems draw a marked glyph differently.
    font = instancer.instantiateVariableFont(
        font, {"wght": WEIGHTS}, overlap=instancer.OverlapMode.KEEP_AND_DONT_SET_FLAGS
    )
    # macOS fits letters to whole pixels by the glyphs named X, o and space and by the box around all glyphs, so a file
    # without them, or with a smaller box, draws the same letter differently. The standard names take no room.
    post = font["post"]
    post.extraNames = []
    post.mapping = {name: ".notdef" for name in font.getGlyphOrder() if name not in standardGlyphOrder}
    reserved = re.search(r'Reserved Font Name:? "([^"]+)"', font["name"].getDebugName(0))
    if reserved and (not rename or reserved[1].lower() in rename.lower()):
        sys.exit(f"{source.name} needs a name without {reserved[1]}")
    if rename:
        for name_id in (1, 4, 6):
            text = rename.replace(" ", "") if name_id == 6 else rename
            font["name"].setName(text, name_id, 3, 1, 0x409)
    font.flavor = "woff2"
    return font


def parts_of(codes, split):
    rest = set(codes)
    parts = []
    for part, letters in split["parts"].items():
        taken = {ord(letter) for letter in letters} & codes
        rest -= taken - {ord(mark) for mark in MARKS}
        parts.append((part, taken))
    return [(split["rest"], rest), *parts]


def main():
    for old in OUT.glob("*.woff2"):
        old.unlink()
    faces = []
    cut_from = []
    for family, font in FONTS.items():
        css = (PACKAGES / font["css"]).read_text()
        package = json.loads((PACKAGES / family / "package.json").read_text())
        cut_from.append(f"{package['name']} {package['version']}")
        for block in re.findall(r"@font-face \{.*?\}", css, re.S):
            file = re.search(r"files/([\w-]+)\.woff2", block)[1]
            source = PACKAGES / family / f"files/{file}.woff2"
            asked = ranges_of(re.search(r"unicode-range: ([^;]+);", block)[1])
            codes = set(TTFont(source).getBestCmap()) - {0}
            for part, letters in parts_of(codes, font["split"].get(file, {"rest": file, "parts": {}})):
                made = cut(source, letters, font.get("rename"))
                if lost := letters - set(made.getBestCmap()):
                    sys.exit(f"{part} lost {lost}")
                shown = letters & asked
                if ord("-") in letters:
                    shown |= {code for code in asked if drawn_without_glyph(code)}
                name = part if part.startswith(family) else f"{family}-{part}"
                made.save(OUT / f"{name}.woff2")
                low, high = WEIGHTS
                face = re.sub(r"font-weight: [^;]+", f"font-weight: {low} {high}", block)
                # Vite would write a small file into the stylesheet, which every page downloads.
                face = re.sub(r"url\([^)]+\)", f'url("./{name}.woff2?no-inline")', face)
                face = re.sub(r"unicode-range: [^;]+", f"unicode-range: {range_text(shown)}", face)
                faces.append(face.replace("'", '"'))
                print(f"{name:32} {(OUT / f'{name}.woff2').stat().st_size:7} B  {len(shown):4} characters")
        license_text = (PACKAGES / family / "LICENSE").read_text()
        (OUT / f"{family}-license.txt").write_text(license_text)
    header = f"/* scripts/fonts.py cut these from {' and '.join(cut_from)}. */\n\n"
    (OUT / "fonts.css").write_text(header + "\n\n".join(faces) + "\n")
    subprocess.run(["bunx", "oxfmt", str(OUT / "fonts.css")], check=True)


main()
