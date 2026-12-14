"""Build the shipped web fonts from source-assets/fonts (see the cafe-media skill).

Run: npm run assets:fonts   (needs: pip install fonttools brotli)

- cs-lamont.woff2           CS Lamont demo: letters + space only (that is all the demo file has)
- cs-lamont-fallback.woff2  digits + punctuation CS Lamont is missing, cut from Bricolage Grotesque
                            at wght 800 so they match its weight. Declared under the same family
                            with a unicode-range, so the fallback is explicit, never silent.
- cs-lamont-boot.woff2      the same cut, "?" only: the one fallback glyph the boot screen's line
                            needs. It and cs-lamont.woff2 are inlined into index.html as data URIs
                            (src/critical.css), so the first paint never waits for a font.
- gerstein.woff2            Gerstein demo: Latin-1 + quotes, dashes, ellipsis
- bricolage-grotesque.woff2 body font (OFL). Optical size pinned to 14 (the text cut),
                            weight stays variable 200-800. Latin only.

Both demo files lack U+00A0 (no-break space). We map it to the space glyph so "140 egp"
can be kept on one line without the browser borrowing a space from another font.
"""

from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "source-assets" / "fonts"
OUT = ROOT / "public" / "fonts"
BRICOLAGE = (
    ROOT
    / "node_modules/@fontsource-variable/bricolage-grotesque/files"
    / "bricolage-grotesque-latin-opsz-normal.woff2"
)

LETTERS = [0x20, 0xA0, *range(0x41, 0x5B), *range(0x61, 0x7B)]
LATIN = [
    *range(0x20, 0x7F),
    *range(0xA0, 0x100),
    0x2013, 0x2014, *range(0x2018, 0x2020), 0x2026,
]
# Everything in LATIN that CS Lamont does not have. "?" is split off into the
# inlined boot face. Keep both in sync with the unicode-ranges of the CS Lamont
# @font-face rules in src/critical.css (boot) and src/index.css (fallback).
LAMONT_MISSING = [c for c in LATIN if c not in LETTERS]
BOOT_EXTRA = [0x3F]
LAMONT_FALLBACK = [c for c in LAMONT_MISSING if c not in BOOT_EXTRA]


def add_nbsp(font: TTFont) -> None:
    for table in font["cmap"].tables:
        if table.isUnicode() and 0x20 in table.cmap and 0xA0 not in table.cmap:
            table.cmap[0xA0] = table.cmap[0x20]


def write_subset(font: TTFont, unicodes: list[int], out: Path) -> None:
    opts = subset.Options()
    opts.flavor = "woff2"
    opts.layout_features = ["*"]
    opts.name_IDs = ["*"]
    opts.notdef_outline = True
    sub = subset.Subsetter(opts)
    sub.populate(unicodes=unicodes)
    sub.subset(font)
    font.flavor = "woff2"
    font.save(out)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)

    lamont = TTFont(SRC / "cs-lamont-regular-demo.otf")
    add_nbsp(lamont)
    write_subset(lamont, LETTERS, OUT / "cs-lamont.woff2")

    gerstein = TTFont(SRC / "gerstein-regular-demo.otf")
    add_nbsp(gerstein)
    write_subset(gerstein, LATIN, OUT / "gerstein.woff2")

    text_cut = instantiateVariableFont(TTFont(BRICOLAGE), {"opsz": 14})
    write_subset(text_cut, LATIN, OUT / "bricolage-grotesque.woff2")

    # display cut (opsz 96) at its heaviest weight, so it sits next to CS Lamont
    heavy = instantiateVariableFont(TTFont(BRICOLAGE), {"opsz": 96, "wght": 800})
    write_subset(heavy, LAMONT_FALLBACK, OUT / "cs-lamont-fallback.woff2")

    heavy = instantiateVariableFont(TTFont(BRICOLAGE), {"opsz": 96, "wght": 800})
    write_subset(heavy, BOOT_EXTRA, OUT / "cs-lamont-boot.woff2")

    print(f"{'file':28} {'bytes':>8}")
    for f in sorted(OUT.glob("*.woff2")):
        print(f"{f.name:28} {f.stat().st_size:>8}")


if __name__ == "__main__":
    main()
