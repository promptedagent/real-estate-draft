"""Builds src/fonts/residence-display.woff2, the display face of the interface.

It is Tenor Sans by Denis Masharov (SIL Open Font License) with three faults repaired that
spoil Turkish: the dotless i carries a dot, s with cedilla has a loose tick instead of a
cedilla, and the hinting pushes the dots of O umlaut into the letter at text sizes. The raised
2 of square metres is added. The licence reserves the original name, so the changed font has
another one.

    pip install fonttools brotli
    python scripts/font.py
"""
from copy import deepcopy
from pathlib import Path

from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont, newTable

ROOT = Path(__file__).resolve().parent.parent
FILES = ROOT / 'node_modules/@fontsource/tenor-sans/files'
OUT = ROOT / 'src/fonts/residence-display.woff2'
NAME = 'Residence Display'

font = TTFont(FILES / 'tenor-sans-latin-400-normal.woff2')
extra = TTFont(FILES / 'tenor-sans-latin-ext-400-normal.woff2')
glyphs = font.getGlyphSet()


def contours(source, name):
    """Outline of a glyph as a list of closed contours."""
    pen = DecomposingRecordingPen(source.getGlyphSet())
    source.getGlyphSet()[name].draw(pen)
    result = []
    for command in pen.value:
        if command[0] == 'moveTo':
            result.append([])
        result[-1].append(command)
    return result


def height(contour):
    ys = [p[1] for _, points in contour for p in points if p]
    return min(ys), max(ys)


def span(contour, low, high):
    """Horizontal extent of the points between two heights."""
    xs = [p[0] for _, points in contour for p in points if p and low <= p[1] <= high]
    return min(xs), max(xs)


def draw(pieces, scale=1):
    """Glyph made of (contours, shift) pairs."""
    pen = TTGlyphPen(None)
    for parts, (dx, dy) in pieces:
        moved = TransformPen(pen, (scale, 0, 0, scale, dx, dy))
        for contour in parts:
            for operator, points in contour:
                getattr(moved, operator)(*points)
    return pen.glyph()


def put(name, code, glyph, advance):
    if name not in font.getGlyphOrder():
        font.setGlyphOrder([*font.getGlyphOrder(), name])
    font['glyf'][name] = glyph
    glyph.recalcBounds(font['glyf'])
    font['hmtx'][name] = (advance, glyph.xMin)
    for table in font['cmap'].tables:
        if table.isUnicode():
            table.cmap[code] = name


# The dotless i keeps its stem only.
stem = [c for c in contours(font, 'dotlessi') if height(c)[1] <= 520]
assert len(stem) == 1
put('dotlessi', 0x131, draw([(stem, (0, 0))]), font['hmtx']['dotlessi'][0])

# The cedilla hangs from the lowest point of the s, like the one below the c does.
cedilla = contours(font, 'cedilla')
root = sum(span(cedilla[0], -30, 0)) / 2
for name, base, code in (('scedilla', 's', 0x15F), ('Scedilla', 'S', 0x15E)):
    letter = contours(font, base)
    foot = sum(span(letter[0], -12, -6)) / 2
    put(name, code, draw([(letter, (0, 0)), (cedilla, (round(foot - root), 0))]), font['hmtx'][base][0])

for name, code in (('gbreve', 0x11F), ('Gbreve', 0x11E), ('Idotaccent', 0x130)):
    put(name, code, draw([(contours(extra, name), (0, 0))]), extra['hmtx'][name][0])

# The raised 2 of "m²" is missing in the original. A smaller 2 ends level with the figures.
two = contours(font, 'two')
SMALL = 0.62
put('twosuperior', 0xB2, draw([(two, (0, round(height(two[0])[1] * (1 - SMALL))))], SMALL), round(font['hmtx']['two'][0] * SMALL))

# New letters are spaced like the plain ones.
TWINS = {'s': 'scedilla', 'S': 'Scedilla', 'g': 'gbreve', 'G': 'Gbreve', 'I': 'Idotaccent'}


def widen(coverage):
    for plain, twin in TWINS.items():
        if plain in coverage.glyphs and twin not in coverage.glyphs:
            coverage.glyphs.append(twin)
    coverage.glyphs.sort(key=font.getGlyphID)


for lookup in font['GPOS'].table.LookupList.Lookup:
    for sub in lookup.SubTable:
        sub = getattr(sub, 'ExtSubTable', sub)
        if sub.LookupType != 2:
            continue
        if sub.Format == 2:
            for classes in (sub.ClassDef1.classDefs, sub.ClassDef2.classDefs):
                classes.update({twin: classes[plain] for plain, twin in TWINS.items() if plain in classes})
            widen(sub.Coverage)
        else:
            pairs = dict(zip(sub.Coverage.glyphs, sub.PairSet))
            for group in pairs.values():
                known = {r.SecondGlyph: r for r in group.PairValueRecord}
                for plain, twin in TWINS.items():
                    if plain in known and twin not in known:
                        record = deepcopy(known[plain])
                        record.SecondGlyph = twin
                        group.PairValueRecord.append(record)
                group.PairValueRecord.sort(key=lambda r: font.getGlyphID(r.SecondGlyph))
                group.PairValueCount = len(group.PairValueRecord)
            for plain, twin in TWINS.items():
                if plain in pairs and twin not in pairs:
                    pairs[twin] = deepcopy(pairs[plain])
            sub.Coverage.glyphs = sorted(pairs, key=font.getGlyphID)
            sub.PairSet = [pairs[g] for g in sub.Coverage.glyphs]
            sub.PairSetCount = len(sub.PairSet)

# Without hinting, letters keep their shape at every size.
for tag in ('fpgm', 'prep', 'cvt ', 'hdmx', 'VDMX'):
    if tag in font:
        del font[tag]
for name in font.getGlyphOrder():
    glyph = font['glyf'][name]
    if hasattr(glyph, 'program'):
        glyph.removeHinting()
font['gasp'] = newTable('gasp')
font['gasp'].version = 1
font['gasp'].gaspRange = {0xFFFF: 0x000A}

for record in list(font['name'].names):
    plain = {1: NAME, 3: f'{NAME}: 1.0', 4: NAME, 6: NAME.replace(' ', '')}.get(record.nameID)
    if plain:
        record.string = plain
font['name'].setName('Changed copy of a font by Denis Masharov: Turkish letters corrected, raised 2 added, hinting removed.', 10, 3, 1, 0x409)

font.flavor = 'woff2'
OUT.parent.mkdir(exist_ok=True)
font.save(OUT)
print(f'{OUT.relative_to(ROOT)} {OUT.stat().st_size / 1024:.1f} kB')
