#!/usr/bin/env python3
"""Cuts the web fonts down to what the site shows. docs/rules/homepage.md#fonts says when to run it.

    pip install "fonttools[woff]==4.62.1" brotli==1.2.1 uharfbuzz==0.57.0
    python3 apps/web/scripts/cut-fonts.py
"""

import hashlib
import io
import os
import random
import subprocess
import sys
import tarfile
import unicodedata
import urllib.request
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from typing import NamedTuple

import uharfbuzz as hb
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

os.environ["SOURCE_DATE_EPOCH"] = "0"

WEB = Path(__file__).resolve().parent.parent
CACHE = WEB / "node_modules/.cache/cut-fonts"
SITE = WEB / "src/fonts"
FIRST = WEB / "src/prerender"

# On by default in every browser, so the text changes without them, and tabular-nums, the only one the styles
# turn on.
FEATURES = ["kern", "mark", "mkmk", "ccmp", "liga", "clig", "calt", "tnum"]
# Browsers turn these on for the digits around this slash.
FRACTION_SLASH = "\u2044"
FRACTIONS = ["frac", "numr", "dnom"]
LICENSE_URL = "https://openfontlicense.org"
LICENSE = f"This Font Software is licensed under the SIL Open Font License, Version 1.1. It is at {LICENSE_URL}"
BOX = ("xMin", "yMin", "xMax", "yMax")


class Source(NamedTuple):
    url: str
    sha256: str
    file: str
    license: str
    # Orbitron is a Reserved Font Name, which a cut font may not carry.
    name: str


ALLO = Source(
    "https://registry.npmjs.org/allo-font/-/allo-font-1.2.5.tgz",
    "6603cec5bb017a47fd6492c8ab3741d0e61bd8c1e8a95b12b271159801f97eef",
    "package/fonts/webfonts/AlloVariableFriendly.woff2",
    "package/OFL.txt",
    "Allo",
)
ORBITRON = Source(
    "https://registry.npmjs.org/@fontsource-variable/orbitron/-/orbitron-5.3.0.tgz",
    "65d468165b21a5373141b8d34078980c3cb80cdff10d71abee8a9cbe645014dd",
    "package/files/orbitron-latin-wght-normal.woff2",
    "package/LICENSE",
    "Myakiba Display",
)
INTER = Source(
    "https://registry.npmjs.org/@fontsource-variable/inter/-/inter-5.2.8.tgz",
    "de400e4154a9cbd8ecdaf99183b39a1277a217d967472bfa8b33af1dafc324a7",
    "package/files/inter-latin-ext-opsz-normal.woff2",
    "package/LICENSE",
    "Inter",
)
INTER_GREEK = INTER._replace(file="package/files/inter-greek-opsz-normal.woff2")


def between(first: int, last: int) -> set[int]:
    return set(range(first, last + 1))


def of(text: str) -> set[int]:
    return {ord(letter) for letter in text}


def composed(letter: str, accent: str) -> set[int]:
    both = unicodedata.normalize("NFC", letter + accent)
    return of(both) if len(both) == 1 else set()


def with_accented(letters: set[int]) -> set[int]:
    """A browser draws a letter and an accent of its own as one accented letter, so a file with both needs that too."""
    accents = [chr(code) for code in letters if unicodedata.combining(chr(code))]
    return letters.union(*(composed(chr(code), accent) for code in letters for accent in accents))


SPACES = {code for code in between(0xA0, 0x206F) if unicodedata.category(chr(code)) in ("Zs", "Cf")}
# Allo makes arrows of "->" and "=>", so a file with ASCII holds their drawings anyway.
CORE = between(0x20, 0x7E) | SPACES | of("‐‑–—‘’“”…·•¥€£−←↑→↓↔↵⇐⇒⇔⌘")
# A greeting has a grave accent of its own.
CORE = with_accented(CORE | of("\u0300"))
# Names such as Pokémon and Façade are common, and these letters cost 10 KB here where the extended file costs
# 113 KB. The signs before them, such as ½, would cost 10 KB more. The long vowels of Japanese names, as in
# Tōkyō, cost 0.7 KB. Orbitron sets no names, so it goes without.
TEXT_CORE = with_accented(CORE | between(0xC0, 0xFF) | of("ĀāĒēĪīŌōŪū"))
# An accented letter keeps its distance from its neighbors, and a bracket its height beside a capital, only
# inside one file, so this one holds the core too.
EXTENDED = TEXT_CORE | between(0xA1, 0x17F) | between(0x2012, 0x205E) | between(0x2190, 0x21FF)
# The signs of the currencies a collector can choose.
EXTENDED |= between(0x2500, 0x27BF) | of("₩₱₹₫₺₽₪฿™")
# Its features cost 3 KB, and few pages show it.
EXTENDED = with_accented(EXTENDED - of(FRACTION_SLASH))
PRIVATE = between(0xE000, 0xF8FF)
# Allo has only π and θ. Inter draws those too, so a Greek word keeps to one font, and a π fetches 30 KB instead
# of 181 KB.
GREEK = between(0x370, 0x3FF)
EVERYTHING = between(0x20, 0xFFFF) - PRIVATE - GREEK

LETTERS = of((FIRST / "letters.txt").read_text())
MARKS = of("˂˃˵˶")


class Cut(NamedTuple):
    out: Path
    source: Source
    letters: set[int]
    axes: dict[str, float | tuple[float, float]]


class Face(NamedTuple):
    family: str
    cut: Cut


def site(name: str, *rest) -> Cut:
    return Cut(SITE / f"{name}.woff2", *rest)


def first(name: str, *rest) -> Cut:
    return Cut(FIRST / f"{name}.woff2", *rest)


TEXT = {"wght": (400, 600)}
# Orbitron's whole range: ending it at 500 saves 0.5 KB and moves the letters, whose widths then round.
LABEL = {"wght": (400, 900)}

# A browser combines only the faces of a family that declare the same weights.
WEIGHTS = {"Allo": TEXT["wght"], "Orbitron Variable": LABEL["wght"]}
FACES = [
    Face("Allo", site("allo-core", ALLO, TEXT_CORE, TEXT)),
    Face("Allo", site("allo-extended", ALLO, EXTENDED, TEXT)),
    Face("Allo", site("allo-rest", ALLO, EVERYTHING, TEXT)),
    Face("Allo", site("inter-marks", INTER, MARKS, {"wght": (100, 900)})),
    # Ending the weights at 400 and 600 saves 10 KB and moves the letters.
    Face("Allo", site("inter-greek", INTER_GREEK, GREEK, {"wght": (100, 900)})),
    Face("Orbitron Variable", site("orbitron-core", ORBITRON, CORE, LABEL)),
    Face("Orbitron Variable", site("orbitron-extended", ORBITRON, EVERYTHING - CORE, LABEL)),
]
CUTS = [
    *(face.cut for face in FACES),
    first("allo-first", ALLO, LETTERS, TEXT),
    first("inter-marks-first", INTER, of("˂˃˶"), {"wght": 400, "opsz": 17.6}),
    first("orbitron-first", ORBITRON, of("abcdefghijklmnopqrstuvwxyz "), {"wght": 500}),
    # The 3D shelf draws names, months, numbers and a "1/7" on a canvas, all larger than 32px. Its boldest is
    # 800, but ending the weights there saves 1 KB and moves the outlines further.
    first(
        "allo-shelf",
        ALLO,
        {code for code in LETTERS if chr(code).isalnum()} | of(" /?&'.-⌘"),
        {"wght": (600, 900), "opsz": 32},
    ),
]


def fetch(source: Source, file: str = "") -> bytes:
    kept = CACHE / source.url.rsplit("/", 1)[1]
    if not kept.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(source.url) as answer:
            kept.write_bytes(answer.read())
    package = kept.read_bytes()
    found = hashlib.sha256(package).hexdigest()
    if found != source.sha256:
        kept.unlink()
        sys.exit(f"{source.url} has the hash {found}, not {source.sha256}")
    with tarfile.open(fileobj=io.BytesIO(package)) as files:
        return files.extractfile(file or source.file).read()


def opened(source: Source) -> TTFont:
    return TTFont(io.BytesIO(fetch(source)))


def features_of(cut: Cut) -> list[str]:
    return FEATURES + FRACTIONS if of(FRACTION_SLASH) <= cut.letters else FEATURES


def cut_font(cut: Cut) -> bytes:
    font = opened(cut.source)
    box = {side: getattr(font["head"], side) for side in BOX}
    options = subset.Options()
    options.layout_features = features_of(cut)
    options.hinting = False
    options.name_IDs = [0]
    options.notdef_outline = True
    # macOS smooths a letter by its glyph's name and the font's box, so every edge changes without them.
    options.glyph_names = True
    cutter = subset.Subsetter(options)
    cutter.populate(unicodes=cut.letters)
    cutter.subset(font)
    font = instancer.instantiateVariableFont(
        font, cut.axes, overlap=instancer.OverlapMode.KEEP_AND_DONT_SET_FLAGS
    )
    # Only font menus read these, and their names would bring the reserved one back. The STAT table looks as
    # unused, but Safari picks no optical size without it.
    if "fvar" in font:
        font["fvar"].instances = []
    names = font["name"]
    names.removeUnusedNames(font)
    # Each copy of a font must carry its copyright, which name 0 holds, and its license.
    texts = {1: cut.source.name, 4: cut.source.name, 6: cut.source.name.replace(" ", ""), 13: LICENSE, 14: LICENSE_URL}
    for name_id, name in texts.items():
        names.setName(name, name_id, 3, 1, 0x409)
    font.recalcBBoxes = False
    for side, value in box.items():
        setattr(font["head"], side, value)
    font.flavor = "woff2"
    made = io.BytesIO()
    font.save(made)
    return made.getvalue()


class Shaper:
    def __init__(self, font: bytes):
        plain = TTFont(io.BytesIO(font))
        plain.flavor = None
        sfnt = io.BytesIO()
        plain.save(sfnt)
        self.face = hb.Face(sfnt.getvalue())

    def drawn(self, text: str, place: dict[str, float], features: dict[str, bool]) -> list[tuple]:
        """Every outline of the text where it lands, then the text's width."""
        font = hb.Font(self.face)
        font.set_variations(place)
        buffer = hb.Buffer()
        buffer.add_str(text)
        buffer.guess_segment_properties()
        hb.shape(font, buffer, features)
        lines: list[tuple] = []
        left = 0
        for info, at in zip(buffer.glyph_infos, buffer.glyph_positions):
            glyph: list[tuple] = []
            font.draw_glyph(info.codepoint, DRAW, glyph)
            for points in glyph:
                lines.append(tuple(n + (at.y_offset if i % 2 else left + at.x_offset) for i, n in enumerate(points)))
            left += at.x_advance
        return [*lines, (left,)]


JOINED = ["ff", "fi", "ffi", "fl", "tt", "ft", "tf", "->", "<-", "=>", "<->", "<=>", "(A)", "[B]", "{C}", "A-B", "10x20", "1/7", "10:30", f"1{FRACTION_SLASH}2"]

DRAW = hb.DrawFuncs()
DRAW.set_move_to_func(lambda x, y, lines: lines.append((x, y)))
DRAW.set_line_to_func(lambda x, y, lines: lines.append((x, y)))
DRAW.set_quadratic_to_func(lambda a, b, x, y, lines: lines.append((a, b, x, y)))
DRAW.set_cubic_to_func(lambda a, b, c, d, x, y, lines: lines.append((a, b, c, d, x, y)))
DRAW.set_close_path_func(lambda lines: lines.append(()))


def ends(limit: float | tuple[float, float]) -> tuple[float, ...]:
    return (*limit, sum(limit) / 2) if isinstance(limit, tuple) else (limit,)


def furthest(ours: list[tuple], theirs: list[tuple]) -> float:
    if [len(line) for line in ours] != [len(line) for line in theirs]:
        return float("inf")
    return max(abs(a - b) for line, other in zip(ours, theirs) for a, b in zip(line, other))


def check(cut: Cut, made: bytes) -> list[int]:
    """Font tools have quirks, so this reads the file back and shapes the same text in it and in its source."""
    font = TTFont(io.BytesIO(made))
    source = opened(cut.source)
    letters = sorted(font.getBestCmap())
    problems = []
    if set(letters) != cut.letters & set(source.getBestCmap()):
        problems.append("holds other letters than asked")
    if hinted := {"fpgm", "prep", "cvt ", "cvar"} & set(font.keys()):
        problems.append(f"has hinting: {hinted}")
    if font["post"].formatType != 2:
        problems.append("lost its glyph names")
    if [getattr(font["head"], side) for side in BOX] != [getattr(source["head"], side) for side in BOX]:
        problems.append("has a box of its own")
    if "STAT" not in font:
        problems.append("lost its STAT table")
    for table in ("GSUB", "GPOS"):
        found = font[table].table.FeatureList if table in font else None
        if extra := {record.FeatureTag for record in found.FeatureRecord} - set(features_of(cut)) if found else set():
            problems.append(f"has other features: {extra}")
    reserved = "Orbitron"
    if any(reserved in str(name) for name in font["name"].names if name.nameID != 0):
        problems.append(f"carries the reserved name {reserved}")
    if not all(font["name"].getDebugName(name_id) for name_id in (0, 13, 14)):
        problems.append("lost its copyright or license")
    axes = {axis.axisTag for axis in font["fvar"].axes} if "fvar" in font else set()
    if axes != {axis.axisTag for axis in source["fvar"].axes if not isinstance(cut.axes.get(axis.axisTag), (int, float))}:
        problems.append(f"varies in {axes or 'nothing'}")
    for axis in font["fvar"].axes if "fvar" in font else []:
        limit = cut.axes.get(axis.axisTag)
        if isinstance(limit, tuple) and (axis.minValue, axis.maxValue) != limit:
            problems.append(f"has {axis.axisTag} from {axis.minValue} to {axis.maxValue}")

    ranges = {axis.axisTag: (axis.minValue, axis.maxValue) for axis in source["fvar"].axes} | cut.axes
    places: list[dict[str, float]] = [{}]
    for tag, limit in ranges.items():
        places = [{**place, tag: value} for place in places for value in ends(limit)]
    ours, theirs = Shaper(made), Shaper(fetch(cut.source))
    dice = random.Random(0)
    texts = [chr(code) for code in letters]
    texts += ["".join(map(chr, dice.choices(letters, k=12))) for _ in range(200)]
    # What the features join, move or swap, and each letter with an accent of its own, after a T that draws near.
    texts += [text for text in JOINED if of(text) <= set(letters)]
    accents = [chr(code) for code in letters if unicodedata.combining(chr(code))]
    if ord("T") in letters:
        texts += [
            f"T{chr(code)}{accent}"
            for code in letters
            for accent in accents
            if chr(code).isascii() and chr(code).isalpha() or composed(chr(code), accent)
        ]
    worst = max(
        furthest(ours.drawn(text, place, features), theirs.drawn(text, place, features)) / len(text)
        for text in texts
        for place in places
        for features in ({}, {"tnum": True})
    )
    # Ending an axis between two drawings rounds every point and width. A unit is 1/2048 of the font size, or
    # 1/1000 in Orbitron, and adds up along a line of text. The first paint and the shelf show few letters.
    if worst > (0.5 if cut.out.parent == SITE else 1.5):
        problems.append(f"draws a text up to {worst} units a letter off")
    if problems:
        sys.exit(f"{cut.out.name} " + ", ".join(problems))
    print(f"{cut.out.relative_to(WEB)}  {len(made)} bytes, {len(letters)} letters, at most {worst:.2f} units a letter off")
    return letters


def css_range(letters: list[int]) -> str:
    runs: list[list[int]] = []
    for code in letters:
        if runs and code == runs[-1][1] + 1:
            runs[-1][1] = code
        else:
            runs.append([code, code])
    return ", ".join(f"U+{a:X}" if a == b else f"U+{a:X}-{b:X}" for a, b in runs)


def css(faces: list[tuple[Face, list[int]]]) -> str:
    text = "/* Written by scripts/cut-fonts.py. Change that instead. */\n"
    taken: dict[str, set[int]] = {}
    for face, letters in faces:
        before = taken.setdefault(face.family, set())
        own = [code for code in letters if code not in before]
        before.update(own)
        low, high = WEIGHTS[face.family]
        text += f"""
@font-face {{
  font-family: "{face.family}";
  font-style: normal;
  font-display: swap;
  font-weight: {low} {high};
  src: url("./{face.cut.out.name}") format("woff2");
  unicode-range: {css_range(own)};
}}
"""
    return text


def main() -> None:
    sources = (ALLO, ORBITRON, INTER)
    # Each license asks to go wherever its font goes.
    (SITE / "OFL.txt").write_text("\n\n".join(fetch(source, source.license).decode() for source in sources))
    with ProcessPoolExecutor() as pool:
        fonts = [*pool.map(cut_font, CUTS)]
        letters = dict(zip((cut.out for cut in CUTS), pool.map(check, CUTS, fonts)))
    made = dict(zip(letters, fonts))
    for out, font in made.items():
        out.write_bytes(font)
    sheet = SITE / "fonts.css"
    sheet.write_text(css([(face, letters[face.cut.out]) for face in FACES]))
    subprocess.run(["bunx", "oxfmt", str(sheet)], cwd=WEB, check=True)


if __name__ == "__main__":
    main()
