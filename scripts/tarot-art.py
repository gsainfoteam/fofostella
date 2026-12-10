"""타로 그림 생성: shuffle.gif, pick-{1..7}.gif, flip-{00..77}{u,r}.gif, card-{00..77}{u,r}.png

    python3 scripts/tarot-art.py [출력 폴더] [원본 폴더]

rsvg-convert(librsvg)와 Pillow 가 필요하다. 카드 앞면은 1909년 라이더-웨이트-스미스 덱
(퍼블릭 도메인)의 스캔을 위키미디어 공용에서 받는다. 슬랙은 이미지를 URL로 캐시하므로
이미 배포한 그림을 바꿀 때는 파일 이름도 바꾼다.
"""
import io, math, subprocess, sys, tempfile, time, urllib.request
from pathlib import Path
from PIL import Image, ImageDraw

W, H = 600, 300
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "assets/tarot")
SRC = Path(sys.argv[2] if len(sys.argv) > 2 else Path(tempfile.gettempdir()) / "rws-tarot")
OUT.mkdir(parents=True, exist_ok=True)
SRC.mkdir(parents=True, exist_ok=True)

NAMES = ["Fool", "Magician", "High_Priestess", "Empress", "Emperor", "Hierophant", "Lovers", "Chariot",
         "Strength", "Hermit", "Wheel_of_Fortune", "Justice", "Hanged_Man", "Death", "Temperance", "Devil",
         "Tower", "Star", "Moon", "Sun", "Judgement", "World"]
# 위키미디어 파일 이름. 순서는 src/tarot.ts 의 CARDS 와 같다.
FILES = [f"RWS_Tarot_{n:02d}_{name}" for n, name in enumerate(NAMES)]
FILES += [f"{suit}{rank:02d}" for suit in ["Wands", "Cups", "Swords", "Pents"] for rank in range(1, 15)]

NIGHT, GOLD, CREAM = "#241b45", "#d8b56a", "#f6ecd2"
CARDS = 7
CARD_W, CARD_H = 66, 112
XS = [60 + 80 * i for i in range(CARDS)]
Y = 134
FACE_H = 272


def source(n):
    path = SRC / f"{n:02d}.jpg"
    if not path.exists():
        url = f"https://commons.wikimedia.org/wiki/Special:FilePath/{FILES[n]}.jpg?width=500"
        request = urllib.request.Request(url, headers={"User-Agent": "tarot-art/1.0"})
        with urllib.request.urlopen(request, timeout=60) as res:
            path.write_bytes(res.read())
        time.sleep(1)
    return Image.open(path).convert("RGB")


def render(svg):
    png = subprocess.run(["rsvg-convert"], input=svg.encode(), capture_output=True, check=True).stdout
    return Image.open(io.BytesIO(png))


def star(x, y, r, opacity=1.0, fill=GOLD):
    pts = " ".join(
        f"{x + math.cos(k * math.pi / 4) * (r if k % 2 == 0 else r * 0.3)},"
        f"{y + math.sin(k * math.pi / 4) * (r if k % 2 == 0 else r * 0.3)}" for k in range(8))
    return f'<polygon points="{pts}" fill="{fill}" opacity="{opacity}"/>'


def back(w=CARD_W, h=CARD_H):
    """카드 뒷면. 중심이 원점이다. 180도 돌려도 같은 무늬라 방향을 알 수 없다."""
    return (f'<rect x="{-w / 2}" y="{-h / 2}" width="{w}" height="{h}" rx="{w * .09}" fill="#3a2a6e" stroke="{GOLD}" stroke-width="2.5"/>'
            f'<rect x="{-w / 2 + 6}" y="{-h / 2 + 6}" width="{w - 12}" height="{h - 12}" rx="{w * .05}" fill="none" stroke="{GOLD}" stroke-width="1"/>'
            f'<circle r="{w * .27}" fill="none" stroke="{GOLD}" stroke-width="1.5"/>' + star(0, 0, w * .25)
            + star(0, -h * .32, w * .09) + star(0, h * .32, w * .09))


def canvas(body, glow=0.0):
    sky = "".join(star((i * 137) % 560 + 20, (i * 89) % 262 + 19, 2 + i % 3, 0.2 + 0.12 * (i % 3), CREAM)
                  for i in range(26))
    return f'''<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">
<defs><radialGradient id="glow"><stop offset="0" stop-color="#ffe9a8"/><stop offset="1" stop-color="#ffe9a8" stop-opacity="0"/></radialGradient></defs>
<rect width="{W}" height="{H}" fill="{NIGHT}"/>
<rect x="9" y="9" width="{W - 18}" height="{H - 18}" rx="12" fill="none" stroke="{GOLD}" stroke-width="1.5" opacity="0.6"/>
{sky}<ellipse cx="{W / 2}" cy="{H / 2}" rx="210" ry="190" fill="url(#glow)" opacity="{glow}"/>{body}
</svg>'''


def placed(x, y, angle=0.0):
    return f'<g transform="translate({x},{y}) rotate({angle})">{back()}</g>'


def number(x, n, opacity):
    return (f'<g opacity="{opacity}"><circle cx="{x}" cy="232" r="15" fill="{GOLD}"/>'
            f'<text x="{x}" y="238" text-anchor="middle" font-family="Helvetica" font-weight="bold" '
            f'font-size="18" fill="{NIGHT}">{n}</text></g>')


def spread(progress=1.0, numbers=1.0):
    """덱에서 카드 7장이 펼쳐진다. progress 0 은 한 뭉치."""
    cards = []
    for i, x in enumerate(XS):
        t = max(0, min(1, progress * 1.6 - i * 0.1))
        t = 1 - (1 - t) ** 3
        cards.append(placed(300 + (x - 300) * t, Y - (1 - t) * (CARDS - i) * 1.5))
    return canvas("".join(cards) + "".join(number(x, i + 1, numbers) for i, x in enumerate(XS)))


def riffle(gap, phase):
    """덱을 둘로 갈라 섞는다."""
    cards = []
    for k in range(6):
        side = 1 if (k + phase) % 2 else -1
        cards.append(placed(300 + side * gap, Y - k * 3, side * gap * 0.12))
    return canvas("".join(cards))


def shuffle_frames():
    out = [(canvas(placed(300, Y)), 250)]
    for phase in range(2):
        for gap in [30, 62, 78, 52, 22, 0]:
            out.append((riffle(gap, phase), 70))
    out += [(spread(t, 0), 70) for t in [0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1.0]]
    out += [(spread(1, 0.5), 80), (spread(), 4000)]
    return out


def lift(pick, up, fly):
    """고른 카드가 줄에서 올라온(up) 뒤 가운데로 커진다(fly). 끝 장면은 뒤집기 GIF의 첫 장면과 같다."""
    t = fly * fly * (3 - 2 * fly)
    others = "".join(placed(x, Y) + number(x, i + 1, 1) for i, x in enumerate(XS) if i != pick)
    x = XS[pick] + (W / 2 - XS[pick]) * t
    y = (Y - 34 * up) * (1 - t) + H / 2 * t
    # 앞면 스캔의 가로세로 비율에 맞춘 큰 카드 크기
    w = CARD_W + (153 - CARD_W) * t
    h = CARD_H + (FACE_H - 3 - CARD_H) * t
    dim = max(0, 1 - 0.55 * min(1, up) - t)
    return canvas(f'<g opacity="{dim}">{others}</g>' + number(XS[pick], pick + 1, 1 - t)
                  + f'<g transform="translate({x},{y})">{back(w, h)}</g>')


def lift_frames(pick):
    out = [(lift(pick, 0, 0), 100)]
    out += [(lift(pick, up, 0), 50) for up in [0.25, 0.6, 0.9, 1.1, 1.0]]
    out.append((lift(pick, 1, 0), 180))
    out += [(lift(pick, 1, fly), 50) for fly in [0.12, 0.28, 0.46, 0.64, 0.8, 0.92]]
    out.append((lift(pick, 1, 1), 4000))
    return out


def face_card(n, reversed_):
    """둥근 모서리와 금테를 두른 앞면."""
    art = source(n)
    inner_h = FACE_H - 10
    art = art.resize((round(art.width * inner_h / art.height), inner_h), Image.Resampling.LANCZOS)
    card = Image.new("RGBA", (art.width + 10, FACE_H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(card)
    draw.rounded_rectangle((0, 0, card.width - 1, FACE_H - 1), radius=11, fill=CREAM, outline=GOLD, width=2)
    card.paste(art, (5, 5))
    return card.rotate(180) if reversed_ else card


def flip_frames(face, base, glow, back_big):
    def frame(card, scale, lift, bg):
        im = bg.copy()
        width = max(2, round(card.width * scale))
        shown = card.resize((width, card.height), Image.Resampling.LANCZOS)
        im.paste(shown, ((W - width) // 2, (H - card.height) // 2 - lift), shown)
        return im

    out = [(frame(back_big, 1, 0, base), 120)]
    for a in [-1, 1, -1, 1]:
        out.append((frame(back_big.rotate(a * 2.5, resample=Image.Resampling.BICUBIC, expand=True), 1, 0, base), 80))
    out += [(frame(back_big, s, l, base), 60) for s, l in [(0.8, 4), (0.5, 7), (0.18, 9)]]
    out += [(frame(face, s, l, glow), 60) for s, l in [(0.18, 9), (0.5, 7), (0.8, 4)]]
    out.append((frame(face, 1, 0, glow), 4000))
    return out


def save_gif(path, seq, samples):
    # 모든 프레임이 같은 팔레트를 써야 색이 깜빡이지 않는다.
    sheet = Image.new("RGB", (W, H * len(samples)))
    for k, i in enumerate(samples):
        sheet.paste(seq[i][0], (0, H * k))
    palette = sheet.quantize(colors=128, method=Image.Quantize.MEDIANCUT)
    paletted = [im.quantize(palette=palette, dither=Image.Dither.NONE) for im, _ in seq]
    # loop 를 지정하지 않으면 한 번만 재생한다.
    paletted[0].save(path, save_all=True, append_images=paletted[1:],
                     duration=[d for _, d in seq], optimize=True)


shuffled = [(render(svg).convert("RGB"), d) for svg, d in shuffle_frames()]
save_gif(OUT / "shuffle.gif", shuffled, [1, len(shuffled) - 1])

for i in range(CARDS):
    seq = [(render(svg).convert("RGB"), d) for svg, d in lift_frames(i)]
    save_gif(OUT / f"pick-{i + 1}.gif", seq, [0, 5, len(seq) - 1])

base = render(canvas("")).convert("RGB")
glow = render(canvas("", 0.55)).convert("RGB")
for n in range(len(FILES)):
    for suffix, reversed_ in [("u", False), ("r", True)]:
        face = face_card(n, reversed_)
        back_big = render(
            f'<svg xmlns="http://www.w3.org/2000/svg" width="{face.width}" height="{FACE_H}">'
            f'<g transform="translate({face.width / 2},{FACE_H / 2})">{back(face.width - 3, FACE_H - 3)}</g></svg>'
        ).convert("RGBA")
        # 메시지 옆에 붙는 작은 그림. 정사각형 칸에서 잘리지 않도록 바탕에 얹는다.
        thumb = Image.new("RGB", (FACE_H + 8, FACE_H + 8), NIGHT)
        thumb.paste(face, ((thumb.width - face.width) // 2, 4), face)
        thumb.resize((200, 200), Image.Resampling.LANCZOS).save(OUT / f"card-{n:02d}{suffix}.png", optimize=True)
        seq = flip_frames(face, base, glow, back_big)
        save_gif(OUT / f"flip-{n:02d}{suffix}.gif", seq, [0, len(seq) - 1])
