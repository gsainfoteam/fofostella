"""포춘쿠키 그림 생성: cookies.png, crack-{1,2,3}.gif, open-{1,2,3}.png

    python3 scripts/cookie-art.py [출력 폴더]

rsvg-convert(librsvg)와 Pillow 가 필요하다. 슬랙은 이미지를 URL로 캐시하므로
이미 배포한 그림을 바꿀 때는 파일 이름도 바꾼다.
"""
import io, math, random, subprocess, sys
from pathlib import Path
from PIL import Image

W, H = 600, 300
XS = [118, 300, 482]
Y = 150
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "assets/fortune-cookie")
OUT.mkdir(parents=True, exist_ok=True)

BODY = ("M -74,22 C -78,-28 -38,-56 0,-50 C 38,-56 78,-28 74,22 "
        "C 66,44 36,46 18,28 C 9,18 5,8 0,6 C -5,8 -9,18 -18,28 C -36,46 -66,44 -74,22 Z")
# 깨지는 선. 위에서 아래로.
CRACK = [(2, -62), (9, -38), (-7, -24), (7, -9), (-2, 12)]


def cookie():
    return f'''
  <path d="{BODY}" fill="url(#dough)" stroke="#a8641f" stroke-width="3" stroke-linejoin="round"/>
  <path d="M 0,6 C -6,-14 -30,-26 -54,-18 C -34,-38 -8,-30 0,-8 C 8,-30 34,-38 54,-18 C 30,-26 6,-14 0,6 Z" fill="#c9822f" opacity="0.75"/>
  <path d="M -62,-4 C -56,-28 -36,-40 -18,-42" fill="none" stroke="#ffe3a6" stroke-width="6" stroke-linecap="round" opacity="0.9"/>
  <circle cx="38" cy="-30" r="3" fill="#b9732a" opacity="0.6"/><circle cx="52" cy="8" r="2.5" fill="#b9732a" opacity="0.6"/>
  <circle cx="-44" cy="16" r="2.5" fill="#b9732a" opacity="0.6"/>'''


def half(side, dx, dy, angle):
    pts = " ".join(f"{x},{y}" for x, y in CRACK)
    edge = -100 if side == "l" else 100
    clip = f"{edge},-80 {pts} {edge},60" if side == "l" else f"{edge},-80 {pts} {edge},60"
    line = "M " + " L ".join(f"{x},{y}" for x, y in CRACK)
    return f'''<g transform="translate({dx},{dy}) rotate({angle})">
  <clipPath id="clip-{side}"><polygon points="{clip}"/></clipPath>
  <g clip-path="url(#clip-{side})">{cookie()}
    <path d="{line}" fill="none" stroke="#fff3cc" stroke-width="14" stroke-linejoin="round"/>
    <path d="{line}" fill="none" stroke="#8a4c14" stroke-width="4" stroke-linejoin="round"/></g>
</g>'''


def shadow(x, w=70):
    return f'<ellipse cx="{x}" cy="{Y + 52}" rx="{w}" ry="9" fill="#7a2c1c" opacity="0.22"/>'


def number(x, n, opacity):
    return (f'<g opacity="{opacity}"><circle cx="{x}" cy="252" r="17" fill="#8f2f22"/>'
            f'<text x="{x}" y="259" text-anchor="middle" font-family="Helvetica" font-weight="bold" '
            f'font-size="20" fill="#fff3dc">{n}</text></g>')


def scene(pick=None, shake=0.0, crack=0.0, split=0.0, slip=0.0, burst=None, dim=0.0):
    parts = []
    for i, x in enumerate(XS):
        chosen = i == pick
        opacity = 1 if chosen or pick is None else 1 - 0.5 * dim
        parts.append(number(x, i + 1, opacity))
        if not chosen:
            parts.append(f'<g opacity="{opacity}">{shadow(x)}<g transform="translate({x},{Y})">{cookie()}</g></g>')
    if pick is not None:
        x = XS[pick]
        parts.append(shadow(x, 70 + 14 * split))
        g = [f'<g transform="translate({x},{Y}) rotate({shake})">']
        if split == 0:
            g.append(cookie())
            if crack > 0:
                n = max(2, math.ceil(crack * len(CRACK)))
                line = "M " + " L ".join(f"{a},{b}" for a, b in CRACK[:n])
                g.append(f'<path d="{line}" fill="none" stroke="#6e3a0c" stroke-width="3.5" stroke-linejoin="round"/>')
        else:
            g.append(half("l", -25 * split, 14 * split, -22 * split))
            g.append(half("r", 25 * split, 14 * split, 22 * split))
        if slip > 0:
            y = -6 - 46 * slip
            g.append(f'''<g transform="translate(0,{y}) rotate(-7)">
  <rect x="{-52 * slip - 8}" y="-13" width="{104 * slip + 16}" height="26" rx="2" fill="#fffdf6" stroke="#d6c6a4" stroke-width="2"/>
  <path d="M {-40 * slip},-3 H {40 * slip} M {-30 * slip},5 H {24 * slip}" stroke="#c0392b" stroke-width="2.5" stroke-linecap="round"/>
</g>''')
        g.append("</g>")
        parts.append("".join(g))
        if burst is not None:
            rng = random.Random(7)
            for k in range(14):
                a = rng.uniform(-math.pi, 0.15)
                v = rng.uniform(45, 82)
                px = x + math.cos(a) * v * burst
                py = Y - 10 + math.sin(a) * v * burst + 90 * burst * burst
                r = rng.uniform(2.5, 6)
                parts.append(f'<polygon points="{px},{py - r} {px + r},{py + r * .6} {px - r * .8},{py + r}" '
                             f'fill="#e2a24a" stroke="#a8641f" stroke-width="1" opacity="{max(0, 1 - burst ** 3)}"/>')
            # 멈춘 뒤에도 남는 부스러기
            for k, (ox, oy) in enumerate([(-30, 50), (-8, 55), (14, 51), (33, 54), (2, 46)]):
                if burst > 0.6:
                    parts.append(f'<circle cx="{x + ox}" cy="{Y + oy}" r="{2.5 + k % 3}" fill="#d9953f"/>')

    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">
<defs><radialGradient id="dough" cx="0.35" cy="0.25" r="0.9">
  <stop offset="0" stop-color="#ffd27d"/><stop offset="0.6" stop-color="#eeaa49"/><stop offset="1" stop-color="#d08a2f"/>
</radialGradient></defs>
<rect width="{W}" height="{H}" fill="#c4472f"/>
<rect x="16" y="16" width="{W - 32}" height="{H - 32}" rx="22" fill="#f7e3bd"/>
<rect x="28" y="28" width="{W - 56}" height="{H - 56}" rx="14" fill="none" stroke="#c4472f" stroke-width="2" opacity="0.5"/>
{"".join(parts)}
</svg>'''


def render(svg):
    png = subprocess.run(["rsvg-convert"], input=svg.encode(), capture_output=True, check=True).stdout
    return Image.open(io.BytesIO(png)).convert("RGB")


def frames(pick):
    out = [(scene(), 300)]
    for k, a in enumerate([-5, 5, -8, 8, -10, 10, -11, 11]):
        out.append((scene(pick, shake=a, dim=min(1, (k + 1) / 5)), 70))
    out += [(scene(pick, crack=0.4, dim=1), 130), (scene(pick, crack=1, dim=1), 260)]
    for t in [0.45, 0.8, 1.08, 0.97, 1.0]:
        out.append((scene(pick, split=t, burst=min(1, t) * 0.7, slip=max(0, t - 0.45), dim=1), 60))
    for b, s in [(0.8, 0.7), (0.9, 0.9), (1.0, 1.0)]:
        out.append((scene(pick, split=1, burst=b, slip=s, dim=1), 70))
    out.append((scene(pick, split=1, burst=1, slip=1, dim=1), 4000))
    return out


render(scene()).save(OUT / "cookies.png", optimize=True)
for i in range(3):
    seq = frames(i)
    images = [render(s) for s, _ in seq]
    images[-1].save(OUT / f"open-{i + 1}.png", optimize=True)
    # 모든 프레임이 같은 팔레트를 써야 색이 깜빡이지 않는다.
    sheet = Image.new("RGB", (W, H * 3))
    for k, im in enumerate([images[0], images[len(images) // 2 + 2], images[-1]]):
        sheet.paste(im, (0, H * k))
    palette = sheet.quantize(colors=128, method=Image.Quantize.MEDIANCUT)
    paletted = [im.quantize(palette=palette, dither=Image.Dither.NONE) for im in images]
    # loop 를 지정하지 않으면 한 번만 재생한다.
    paletted[0].save(OUT / f"crack-{i + 1}.gif", save_all=True, append_images=paletted[1:],
                     duration=[d for _, d in seq], optimize=True)
