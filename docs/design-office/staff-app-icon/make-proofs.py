"""Design Office proof sheets for the KCLC Staff icon (run from the repo root)."""
import math
import textwrap
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

LOGO = Path.home() / "Corex-AI-System/02_Client_Intelligence/kclc/brand-assets/logo/"
ICONS = Path("public/staff-app/")
OUT = Path("docs/design-office/staff-app-icon/")
SF = "/System/Library/Fonts/SFNS.ttf"
NAVY, GOLD, OFF, BURG = (19, 20, 48, 255), (241, 194, 42, 255), (247, 245, 240, 255), (105, 38, 56, 255)


def font(size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(SF, size)


def rounded(im: Image.Image, ratio: float = 0.2237) -> Image.Image:
    mask = Image.new("L", im.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, im.width - 1, im.height - 1], round(im.width * ratio), fill=255)
    out = Image.new("RGBA", im.size, (0, 0, 0, 0))
    out.paste(im, (0, 0), mask)
    return out


def circle(im: Image.Image) -> Image.Image:
    mask = Image.new("L", im.size, 0)
    ImageDraw.Draw(mask).ellipse([0, 0, im.width - 1, im.height - 1], fill=255)
    out = Image.new("RGBA", im.size, (0, 0, 0, 0))
    out.paste(im, (0, 0), mask)
    return out


def shield(src: str = "kclc_logo2_Shield.png", one_colour: tuple | None = None) -> Image.Image:
    s = Image.open(LOGO / src).convert("RGBA")
    s = s.crop(s.getchannel("A").getbbox())
    if one_colour:
        alpha = s.getchannel("A")
        s = Image.new("RGBA", s.size, one_colour)
        s.putalpha(alpha)
    return s


def tile(mark: Image.Image, field: tuple, size: int, share: float = 0.70) -> Image.Image:
    h = round(size * share)
    w = round(mark.width * h / mark.height)
    canvas = Image.new("RGBA", (size, size), field)
    canvas.alpha_composite(mark.resize((w, h), Image.LANCZOS), ((size - w) // 2, (size - h) // 2 - round(size * 0.01)))
    return canvas


def icon(name: str, size: int | None = None) -> Image.Image:
    im = Image.open(ICONS / name).convert("RGBA")
    return im.resize((size, size), Image.LANCZOS) if size else im


def neighbour(kind: str, size: int = 180) -> Image.Image:
    """Stand-in first-party tiles with a glyph, so density and contrast read like a real home screen."""
    fills = {"mail": (40, 130, 250), "calendar": (255, 255, 255), "photos": (255, 255, 255),
             "messages": (52, 199, 89), "maps": (120, 190, 110), "notes": (255, 214, 10),
             "settings": (142, 142, 147), "chat": (37, 211, 102)}
    im = Image.new("RGBA", (size, size), fills[kind] + (255,))
    d = ImageDraw.Draw(im)
    c = size / 2
    if kind == "mail":
        d.rectangle([c - 55, c - 38, c + 55, c + 38], fill="white")
        d.line([c - 55, c - 38, c, c + 5, c + 55, c - 38], fill=fills[kind], width=7)
    elif kind == "calendar":
        d.text((c, 42), "WED", fill=(255, 59, 48), font=font(28), anchor="mm")
        d.text((c, 105), "16", fill="black", font=font(80), anchor="mm")
    elif kind == "photos":
        for i, col in enumerate([(255, 149, 0), (255, 204, 0), (52, 199, 89), (0, 199, 190),
                                 (0, 122, 255), (175, 82, 222), (255, 45, 85), (255, 59, 48)]):
            a = math.radians(i * 45)
            x, y = c + 30 * math.cos(a), c + 30 * math.sin(a)
            d.ellipse([x - 26, y - 26, x + 26, y + 26], fill=col + (200,))
    elif kind in ("messages", "chat"):
        d.ellipse([c - 58, c - 46, c + 58, c + 42], fill="white")
        d.polygon([(c - 40, c + 25), (c - 55, c + 55), (c - 15, c + 38)], fill="white")
    elif kind == "maps":
        d.rectangle([0, c - 12, size, c + 12], fill=(255, 255, 255))
        d.rectangle([c - 12, 0, c + 12, size], fill=(250, 200, 60))
    elif kind == "notes":
        d.rectangle([0, 0, size, 45], fill=(255, 255, 255))
        for y in (80, 110, 140):
            d.line([25, y, size - 25, y], fill=(200, 170, 0), width=4)
    elif kind == "settings":
        d.ellipse([c - 55, c - 55, c + 55, c + 55], outline=(60, 60, 64), width=16)
        d.ellipse([c - 20, c - 20, c + 20, c + 20], fill=(60, 60, 64))
    return im


def sheet_masks() -> None:
    big, mk = icon("icon-512.png"), icon("icon-maskable-512.png")
    zone = mk.copy()
    ImageDraw.Draw(zone).ellipse([51, 51, 461, 461], outline=(255, 80, 80, 255), width=3)
    items = [("iOS rounded square", rounded(big)), ("Android squircle (any)", rounded(big, 0.33)),
             ("Android circle (maskable)", circle(mk)), ("Maskable safe zone, 80%", zone)]
    s = Image.new("RGBA", (4 * 560 + 40, 640), (235, 235, 235, 255))
    d = ImageDraw.Draw(s)
    for i, (label, im) in enumerate(items):
        s.alpha_composite(im, (40 + i * 560, 40))
        d.text((40 + i * 560, 575), label, fill=(30, 30, 30), font=font(26))
    s.convert("RGB").save(OUT / "01-masks.png")


def sheet_home(name: str, wallpaper: tuple, ink: tuple) -> None:
    grid = [["mail", "calendar", "photos", "maps"], ["notes", "KCLC Staff", "messages", "settings"]]
    labels = {"mail": "Mail", "calendar": "Calendar", "photos": "Photos", "maps": "Maps", "notes": "Notes",
              "messages": "Messages", "settings": "Settings"}
    s = Image.new("RGBA", (1170, 720), wallpaper + (255,))
    d = ImageDraw.Draw(s)
    for r, row in enumerate(grid):
        for col, kind in enumerate(row):
            x, y = 90 + col * 270, 80 + r * 320
            im = icon("apple-touch-icon.png") if kind == "KCLC Staff" else neighbour(kind)
            s.alpha_composite(rounded(im), (x, y))
            d.text((x + 90, y + 222), labels.get(kind, kind), fill=ink, font=font(36), anchor="mm")
    s.convert("RGB").save(OUT / name)


def sheet_small() -> None:
    sizes = [16, 29, 32, 40, 48, 56, 87]
    s = Image.new("RGB", (900, 330), (255, 255, 255))
    d = ImageDraw.Draw(s)
    one = tile(shield(one_colour=(255, 255, 255, 255)), NAVY, 512)
    for row, (label, src) in enumerate([("Full colour", icon("icon-512.png")), ("One colour", one)]):
        x = 150
        d.text((20, 60 + row * 150), label, fill=(30, 30, 30), font=font(20))
        for px in sizes:
            small = rounded(src.resize((px, px), Image.LANCZOS))
            s.paste(small, (x, 50 + row * 150), small)
            d.text((x, 150 + row * 150), f"{px}", fill=(110, 110, 110), font=font(16))
            x += px + 30
    s.save(OUT / "04-small-sizes.png")


def sheet_routes() -> None:
    rows = [("A (chosen): navy field, white shield, gold crown", tile(shield(), NAVY, 300)),
            ("B (rejected): off-white field, navy shield", tile(shield("kclc_logo1_Shield.png"), OFF, 300)),
            ("C (rejected): gold field, navy shield", tile(shield("kclc_logo1_Shield.png"), GOLD, 300)),
            ("D (rejected): burgundy field, white shield", tile(shield(), BURG, 300)),
            ("One colour: white shield from its own alpha, on navy",
             tile(shield(one_colour=(255, 255, 255, 255)), NAVY, 300))]
    s = Image.new("RGBA", (len(rows) * 340 + 40, 440), (200, 200, 200, 255))
    d = ImageDraw.Draw(s)
    for i, (label, im) in enumerate(rows):
        s.alpha_composite(rounded(im), (40 + i * 340, 30))
        for j, line in enumerate(textwrap.wrap(label, 26)):
            d.text((40 + i * 340, 345 + j * 27), line, fill=(20, 20, 20), font=font(22))
    s.convert("RGB").save(OUT / "05-routes-and-one-colour.png")


def sheet_strip() -> None:
    s = Image.new("RGB", (1200, 420), (255, 255, 255))
    s.paste((0, 0, 0), (600, 0, 1200, 420))
    for x, colour in ((0, (0, 0, 0, 255)), (600, (255, 255, 255, 255))):
        m = shield(one_colour=colour)
        m = m.resize((round(m.width * 340 / m.height), 340), Image.LANCZOS)
        s.paste(m, (x + (600 - m.width) // 2, 40), m)
    s.save(OUT / "06-strip-white-black.png")


if __name__ == "__main__":
    sheet_masks()
    sheet_home("02-home-light.png", (198, 214, 230), (20, 20, 20))
    sheet_home("03-home-dark.png", (24, 24, 28), (245, 245, 245))
    sheet_small()
    sheet_routes()
    sheet_strip()
