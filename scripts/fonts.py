"""Build the shipped web fonts from source-assets/fonts (see the cafe-media skill).

Run: npm run assets:fonts   (needs: pip install fonttools brotli)

- cs-lamont.woff2           CS Lamont demo: letters + space only (that is all the demo file has)
- cs-lamont-fallback.woff2  digits + punctuation CS Lamont is missing, cut from Bricolage Grotesque
                            at wght 800 so they match its weight. Declared under the same family
                            with a unicode-range, so the fallback is explicit, never silent.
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
# Everything in LATIN that CS Lamont does not have (keep in sync with LAMONT_FALLBACK_RANGE in index.css)
LAMONT_MISSING = [c for c in LATIN if c not in LETTERS]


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
    write_subset(heavy, LAMONT_MISSING, OUT / "cs-lamont-fallback.woff2")

    print(f"{'file':28} {'bytes':>8}")
    for f in sorted(OUT.glob("*.woff2")):
        print(f"{f.name:28} {f.stat().st_size:>8}")


if __name__ == "__main__":
    main()
