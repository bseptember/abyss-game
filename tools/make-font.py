"""Draws the Abyss stencil alphabet and writes src/abyss-stencil.woff2
(text) and src/title-shapes.ts (the four title letters, for the 3D title).

Our own outlines: every letter is a few centre lines with rounded corners, swept
to a fixed stroke, then cut by the thin bridges a real stencil plate needs.
Run:  python tools/make-font.py     (needs: pip install fonttools brotli shapely)
"""
import math, os, sys
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from shapely.geometry import LineString, Polygon, box
from shapely.geometry.polygon import orient
from shapely.ops import unary_union

H = 700          # cap height
S = 124          # stroke
h = S / 2
W = 392          # standard letter width
R = 150          # corner radius, on the outside of the stroke
CUT = 34         # stencil bridge
SIDE = 34        # side bearing


def path(pts, r=R - h, closed=False):
    """Polyline with rounded corners, swept to the stroke."""
    n = len(pts)
    out = []
    idx = range(n) if closed else range(1, n - 1)
    if not closed:
        out.append(pts[0])
    for i in idx:
        p0, p1, p2 = pts[(i - 1) % n], pts[i], pts[(i + 1) % n]
        a = math.atan2(p0[1] - p1[1], p0[0] - p1[0])
        b = math.atan2(p2[1] - p1[1], p2[0] - p1[0])
        d = abs((a - b + math.pi) % (2 * math.pi) - math.pi)
        t = r / math.tan(d / 2)
        t = min(t, 0.5 * math.dist(p0, p1) if (closed or i > 1) else math.dist(p0, p1),
                0.5 * math.dist(p1, p2) if (closed or i < n - 2) else math.dist(p1, p2))
        q0 = (p1[0] + math.cos(a) * t, p1[1] + math.sin(a) * t)
        q1 = (p1[0] + math.cos(b) * t, p1[1] + math.sin(b) * t)
        for k in range(13):   # quadratic-ish blend, close to a circle for 90 degree corners
            u = k / 12
            w = 0.7071 if d > 1 else 1
            den = (1 - u) ** 2 + 2 * w * u * (1 - u) + u * u
            out.append(tuple(((1 - u) ** 2 * q0[j] + 2 * w * u * (1 - u) * p1[j] + u * u * q1[j]) / den for j in (0, 1)))
    if closed:
        out.append(out[0])
    else:
        out.append(pts[-1])
    return LineString(out).buffer(h, cap_style='flat', join_style='mitre', mitre_limit=3)


def stem(x, y0=0, y1=H, w=S):
    return box(x, y0, x + w, y1)


def bar(x0, x1, y, w=S):
    return box(x0, y, x1, y + w)


def poly(*p):
    return Polygon(p)


def vcut(x, y0=-50, y1=H + 50, w=CUT):
    return box(x - w / 2, y0, x + w / 2, y1)


def hcut(y, x0=-50, x1=900, w=CUT):
    return box(x0, y - w / 2, x1, y + w / 2)


L, RGT, T, B, M = h, W - h, H - h, h, H / 2
cx = W / 2
ring = lambda: path([(L, B), (L, T), (RGT, T), (RGT, B)], closed=True)

G = {}


def g(ch, add, cut=(), width=W):
    s = unary_union(add)
    if cut:
        s = s.difference(unary_union(list(cut)))
    G[ch] = (s, width)


def leg(x0, x1, top, bot, w=S):   # slanted stroke given by its left edges
    return poly((bot, 0), (bot + w, 0), (top + w, H), (top, H))


# letters
AW = 440
g('A', [poly((0, 0), (S + 4, 0), (AW / 2 + 12, H), (AW / 2 - 78, H)), poly((AW, 0), (AW - S - 4, 0), (AW / 2 - 12, H), (AW / 2 + 78, H)), bar(96, AW - 96, 138, 112)],
  [poly((120, 100), (120 + CUT, 100), (190 + CUT, 420), (190, 420))], AW)
g('B', [stem(0), path([(L, T), (RGT - 14, T), (RGT - 14, M), (L, M)], 80), path([(L, M), (RGT, M), (RGT, B), (L, B)], 88)], [vcut(S + CUT / 2 + 4)])
g('C', [path([(RGT, 470), (RGT, T), (L, T), (L, B), (RGT, B), (RGT, 230)])], [vcut(cx)])
g('D', [stem(0), path([(L, T), (RGT, T), (RGT, B), (L, B)])], [vcut(S + CUT / 2 + 4)])
EW = 340
g('E', [stem(0), bar(0, EW, H - S), bar(0, EW - 34, M - h), bar(0, EW, 0)], [vcut(S + CUT / 2 + 4)], EW)
g('F', [stem(0), bar(0, EW, H - S), bar(0, EW - 34, M - h - 20)], [vcut(S + CUT / 2 + 4)], EW)
g('G', [path([(RGT, 480), (RGT, T), (L, T), (L, B), (RGT, B), (RGT, 370)]), bar(cx + 6, W, 262, 112)], [vcut(cx - 10, 300), vcut(cx - 10, -50, 200)])
g('H', [stem(0), stem(W - S), bar(0, W, M - h)], [vcut(S + CUT / 2 + 4, 200, 500)])
g('I', [stem(0)], (), S)
g('J', [path([(L, 210), (L, B), (RGT - 20, B), (RGT - 20, H)])], [vcut(cx - 10, -50, 200)], W - 20)
g('K', [stem(0), poly((S + 10, 250), (S + 10, 420), (268, H), (W + 14, H)), poly((190, 384), (290, 470), (W + 22, 0), (W - 118, 0))], [vcut(S + CUT / 2 + 4)], W + 18)
g('L', [stem(0), bar(0, EW - 10, 0)], [vcut(S + CUT / 2 + 4)], EW - 10)
MW = 520
g('M', [stem(0), stem(MW - S), poly((0, H), (S + 8, H), (MW / 2 + 52, 190), (MW / 2 - 52, 190)), poly((MW, H), (MW - S - 8, H), (MW / 2 - 52, 190), (MW / 2 + 52, 190))],
  [vcut(S + CUT / 2 + 4, -50, 480), vcut(MW - S - CUT / 2 - 4, -50, 480)], MW)
g('N', [stem(0), stem(W + 10 - S), poly((0, H), (S + 14, H), (W + 10, 0), (W - 4 - S, 0))], [vcut(S + CUT / 2, -50, 430), vcut(W + 10 - S - CUT / 2, 270)], W + 10)
g('O', [ring()], [vcut(cx)])
g('P', [stem(0), path([(L, T), (RGT, T), (RGT, M - 40), (L, M - 40)], 96)], [vcut(S + CUT / 2 + 4)])
g('Q', [ring(), poly((cx + 10, 190), (cx + 120, 190), (W + 20, -50), (W - 110, -50))], [vcut(cx - 24)])
g('R', [stem(0), path([(L, T), (RGT, T), (RGT, M - 20), (L, M - 20)], 92), poly((cx - 16, 300), (cx + 116, 300), (W + 16, 0), (W - 122, 0))], [vcut(S + CUT / 2 + 4), hcut(278, S + 34, 900, 26)], W + 10)
g('S', [path([(RGT, 500), (RGT, T), (L, T), (L, M), (RGT, M), (RGT, B), (L, B), (L, 200)], 92)], [vcut(cx, 500), vcut(cx, -50, 200)])
g('T', [bar(0, W - 10, H - S), stem(W / 2 - 5 - h)], [hcut(H - S - CUT / 2 - 2)], W - 10)
g('U', [path([(L, H), (L, B), (RGT, B), (RGT, H)])], [vcut(cx, -50, 200)])
g('V', [poly((0, H), (S + 8, H), (AW / 2 + 70, 0), (AW / 2 - 70, 0)), poly((AW, H), (AW - S - 8, H), (AW / 2 - 70, 0), (AW / 2 + 70, 0))], [vcut(AW / 2, -50, 330)], AW)
WW = 620
g('W', [poly((0, H), (S, H), (214, 0), (96, 0)), poly((WW, H), (WW - S, H), (WW - 214, 0), (WW - 96, 0)), poly((96, 0), (214, 0), (WW / 2 + 50, 560), (WW / 2 - 50, 560)), poly((WW - 96, 0), (WW - 214, 0), (WW / 2 - 50, 560), (WW / 2 + 50, 560))], [vcut(155, -50, 260), vcut(WW - 155, -50, 260)], WW)
g('X', [poly((0, H), (S + 14, H), (AW, 0), (AW - S - 14, 0)), poly((AW, H), (AW - S - 14, H), (0, 0), (S + 14, 0))], [vcut(AW / 2)], AW)
g('Y', [poly((0, H), (S + 10, H), (AW / 2 + h, 300), (AW / 2 - h, 300)), poly((AW, H), (AW - S - 10, H), (AW / 2 - h, 300), (AW / 2 + h, 300)), stem(AW / 2 - h, 0, 302)], [hcut(282)], AW)
g('Z', [bar(0, W - 20, H - S), bar(0, W - 20, 0), poly((0, S - 2), (S + 22, S - 2), (W - 20, H - S + 2), (W - 42 - S, H - S + 2))], [hcut(H - S - CUT / 2 - 2, -50, 230), hcut(S + CUT / 2 + 2, 150, 900)], W - 20)

# digits share one width so a running number never jitters
g('0', [ring()], [vcut(cx)])
g('1', [stem(150), poly((150, H), (150, 560), (40, 500), (40, 628))], [vcut(150 - CUT / 2 + 8)])
g('2', [path([(L, 490), (L, T), (RGT, T), (RGT, 400), (L, 150), (L, B)], 88), bar(0, W, 0)], [vcut(cx, 500), hcut(S + CUT / 2, 150, 900)])
g('3', [path([(L, 520), (L, T), (RGT - 8, T), (RGT - 8, M), (cx - 60, M)], 88), path([(cx - 60, M), (RGT, M), (RGT, B), (L, B), (L, 180)], 92)], [vcut(cx, 500), vcut(cx, -50, 200)])
g('4', [stem(W - S - 40), bar(0, W, 130, 112), poly((0, 232), (S + 16, 232), (W - S - 20, H), (W - 2 * S - 62, H))], [vcut(W - S - 40 - CUT / 2, -50, 520)])
g('5', [bar(0, W - 24, H - S), stem(0, 330, H), path([(h - 10, 440 - h + 14), (RGT, 440 - h + 14), (RGT, B), (L, B), (L, 180)], 96)], [hcut(H - S - CUT / 2, S - 4, 900), vcut(cx, -50, 200)])
g('6', [path([(RGT, 520), (RGT, T), (L, T), (L, B), (RGT, B), (RGT, 388), (L, 388)], 92)], [vcut(cx, 500), vcut(cx, -50, 200)])
g('7', [bar(0, W, H - S), poly((W, H - S + 2), (W - S - 16, H - S + 2), (90, 0), (90 + S + 8, 0))], [hcut(H - S - CUT / 2, 0, 900)])
g('8', [path([(L + 10, M), (L + 10, T), (RGT - 10, T), (RGT - 10, M)], 88, True), path([(L, B), (L, M), (RGT, M), (RGT, B)], 92, True)], [vcut(cx, 480), vcut(cx, -50, 220)])
g('9', [path([(L, 180), (L, B), (RGT, B), (RGT, T), (L, T), (L, 312), (RGT, 312)], 92)], [vcut(cx, 500), vcut(cx, -50, 200)])
g('-', [bar(0, 220, M - 50, 100)], (), 220)
g('.', [box(0, 0, S, S)], (), S)
g(',', [poly((0, S), (S, S), (S - 20, -70), (20, -70))], (), S)
g(':', [box(0, 90, S, 90 + S), box(0, 440, S, 440 + S)], (), S)
g('/', [poly((0, -40), (90, -40), (300, H + 40), (210, H + 40))], (), 300)
g('#', [stem(70, 60, H - 60, 84), stem(240, 60, H - 60, 84), bar(0, 400, 190, 84), bar(0, 400, 420, 84)], (), 400)
g('!', [box(0, 220, S, H), box(0, 0, S, S)], (), S)
g("'", [box(0, 470, 96, H)], (), 96)


def draw(shape):
    pen = TTGlyphPen(None)
    polys = getattr(shape, 'geoms', [shape])
    for p in polys:
        if p.is_empty or p.area < 60:
            continue
        p = orient(p.simplify(0.8), -1)
        for ringpts in [p.exterior, *p.interiors]:
            c = [(round(x) + SIDE, round(y)) for x, y in ringpts.coords[:-1]]
            c = [q for i, q in enumerate(c) if q != c[i - 1]]
            if len(c) < 3:
                continue
            pen.moveTo(c[0])
            for q in c[1:]:
                pen.lineTo(q)
            pen.closePath()
    return pen.glyph()


def build(out):
    names, cmap, glyphs, metrics = ['.notdef', 'space'], {32: 'space', 160: 'space'}, {}, {}
    empty = TTGlyphPen(None).glyph()
    glyphs['.notdef'] = empty
    glyphs['space'] = empty
    metrics['.notdef'] = metrics['space'] = (230, 0)
    for ch, (s, w) in G.items():
        n = 'u%04X' % ord(ch)
        names.append(n)
        cmap[ord(ch)] = n
        if ch.isalpha():
            cmap[ord(ch.lower())] = n
        glyphs[n] = draw(s)
        metrics[n] = (int(w) + 2 * SIDE, 0)
    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder(names)
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(glyphs)
    glyf = fb.font['glyf']
    fb.setupHorizontalMetrics({n: (metrics[n][0], getattr(glyf[n], 'xMin', 0) or 0) for n in names})
    fb.setupHorizontalHeader(ascent=820, descent=-180)
    fb.setupNameTable({'familyName': 'Abyss Stencil', 'styleName': 'Regular'})
    fb.setupOS2(sTypoAscender=820, sTypoDescender=-180, usWinAscent=820, usWinDescent=180, sCapHeight=H, usWeightClass=700)
    fb.setupPost()
    fb.font.flavor = 'woff2'
    fb.save(out)


def title(out):
    rows = []
    for ch in 'ABYS':
        s, w = G[ch]
        polys = []
        for p in getattr(s, 'geoms', [s]):
            if p.area < 60:
                continue
            assert not p.interiors, ch + ' needs no holes'
            p = orient(p.simplify(2.2), 1)
            polys.append('[' + ','.join('%d,%d' % (round(x), round(y)) for x, y in p.exterior.coords[:-1]) + ']')
        rows.append("  %s: { w: %d, parts: [%s] }," % (ch, w, ','.join(polys)))
    with open(out, 'w', newline='\n') as f:
        f.write('// Made by tools/make-font.py. Flat x,y outlines on a 700-unit cap height.\n'
                'export const CAP = 700;\n'
                'export const LETTERS: Record<string, { w: number; parts: number[][] }> = {\n' + '\n'.join(rows) + '\n};\n')


if __name__ == '__main__':
    here = os.path.dirname(os.path.abspath(__file__))
    out = os.path.join(here, '..', 'src', 'abyss-stencil.woff2')
    build(out)
    print('wrote', os.path.normpath(out), os.path.getsize(out), 'bytes')
    title(os.path.join(here, '..', 'src', 'title-shapes.ts'))
