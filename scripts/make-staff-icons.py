"""Build the KCLC Staff home-screen icons from the supplied logo.

The shield is placed, never redrawn: its pixels are scaled once (Lanczos)
onto a full-bleed navy square. iOS and Android round the corners themselves.

The status-bar badge is rebuilt as a solid silhouette (see build_badge).
Needs Pillow and NumPy.

Usage: python3 scripts/make-staff-icons.py [path/to/kclc_logo2_Shield.png]
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

NAVY = (0x13, 0x14, 0x30, 255)
DEFAULT_SOURCE = Path.home() / (
    "Corex-AI-System/02_Client_Intelligence/kclc/brand-assets/logo/kclc_logo2_Shield.png"
)
OUT = Path(__file__).resolve().parent.parent / "public" / "staff-app"

# name -> (canvas size, shield height as a share of the canvas)
# The shield is tall and narrow (about 0.68 wide to 1 high), so it needs 70%
# of the height to hold its own beside first-party tiles. Maskable icons must
# keep the mark inside the centre 80% circle: at 64% the half-diagonal of the
# shield's box is 0.39 of the canvas, inside the 0.40 safe radius.
ICONS = {
    "apple-touch-icon.png": (180, 0.70),
    "icon-192.png": (192, 0.70),
    "icon-512.png": (512, 0.70),
    "icon-maskable-512.png": (512, 0.64),
}

# The crown makes the top heavier than the point, so the box centre reads low.
# Nudge the mark up by this share of the canvas to sit on the optical centre.
OPTICAL_LIFT = 0.01


def build(source: Path, size: int, mark_share: float) -> Image.Image:
    shield = Image.open(source).convert("RGBA")
    shield = shield.crop(shield.getchannel("A").getbbox())
    height = round(size * mark_share)
    width = round(shield.width * height / shield.height)
    mark = shield.resize((width, height), Image.LANCZOS)
    canvas = Image.new("RGBA", (size, size), NAVY)
    left = (size - width) // 2
    top = (size - height) // 2 - round(size * OPTICAL_LIFT)
    canvas.alpha_composite(mark, (left, top))
    return canvas.convert("RGB")  # opaque: iOS fills transparency with black


# Status-bar badge. Android draws only its alpha, as a tiny white glyph, so it is
# rebuilt as one solid silhouette rather than scaled down from the outline art:
# - the shield's outer contour, filled solid (row by row, from the logo's own rows);
# - the K and the sword blade knocked out as counters, one unit (S/12) wide, with
#   a clear margin (MARGIN) inside the contour, so each stays 2 px at 24 px;
# - the crown and pommel fused into one solid cap on top: the crown's three
#   points become a block with two notches, the pommel rises from the centre;
# - alpha thresholded on the 24 px grid (no soft edges to smear), hand-fixed there
#   (GRID_FIXES) to 22 of 24 px tall with 1 px clear top and bottom, then enlarged.
# Geometry comes from the logo: rows are measured on the 466 x 684 crop.
BADGE_SHARE = 0.92
SHIELD_TOP = 232 / 684  # first row of the shield's outer contour
SUPERSAMPLE = 8
JUNCTION = 0.58  # where the K's arm and leg meet the stem, as a share of the height
ARM, LEG = 1.0, 0.9  # across per row: the arm at 45 degrees, the leg a little steeper to clear the point
MARGIN = 0.75  # white kept between a counter and the outer contour, in counter widths


def _shield_fill(source: Path) -> Image.Image:
    """The shield's rows of the logo, each filled from its leftmost to rightmost opaque pixel."""
    shield = Image.open(source).convert("RGBA")
    alpha = np.array(shield.crop(shield.getchannel("A").getbbox()).getchannel("A")) > 128
    first = round(SHIELD_TOP * alpha.shape[0])
    filled = np.zeros_like(alpha)
    for y in range(first, alpha.shape[0]):
        xs = np.flatnonzero(alpha[y])
        if xs.size:
            filled[y, xs[0] : xs[-1] + 1] = True
    return Image.fromarray((filled * 255).astype(np.uint8))


def _bar(draw: ImageDraw.ImageDraw, x0: float, y0: float, x1: float, y1: float, width: float) -> None:
    """A straight stroke of the given width from (x0, y0) to (x1, y1)."""
    dx, dy = x1 - x0, y1 - y0
    length = (dx * dx + dy * dy) ** 0.5
    nx, ny = -dy / length * width / 2, dx / length * width / 2
    draw.polygon([(x0 + nx, y0 + ny), (x1 + nx, y1 + ny), (x1 - nx, y1 - ny), (x0 - nx, y0 - ny)], fill=255)


def badge_mask(source: Path, size: int) -> Image.Image:
    """The badge alpha at `size`, 0 or 255 only, built on that size's own pixel grid."""
    k = SUPERSAMPLE
    unit = size / 12  # counter width: 2 px at 24, 8 px at 96
    half = unit / 2  # margins and cap steps: 1 px at 24
    height = round(size * BADGE_SHARE)
    width = round(height * 466 / 684)
    width += (size - width) % 2  # keep the blade on a whole pixel
    left, top = (size - width) // 2, (size - height) // 2
    centre = size / 2
    shield_top = top + SHIELD_TOP * height

    big = size * k
    shield = _shield_fill(source).resize((width * k, height * k), Image.LANCZOS)
    shield = shield.point(lambda v: 255 if v > 128 else 0)
    silhouette = Image.new("L", (big, big), 0)
    silhouette.paste(shield, (left * k, top * k))
    draw = ImageDraw.Draw(silhouette)
    # Cap: horn, notch, centre (two halves wide), notch, horn; the centre carries the pommel to the top.
    cap_left = centre - 3 * half
    draw.rectangle([cap_left * k, (top + 2 * half) * k, (centre + 3 * half) * k - 1, (shield_top + half) * k], fill=255)
    draw.rectangle([(centre - half) * k, top * k, (centre + half) * k - 1, (top + 2 * half) * k], fill=255)
    for notch in (cap_left + half, centre + half):
        draw.rectangle([notch * k, (top + 2 * half) * k, (notch + half) * k - 1, (top + 4 * half) * k - 1], fill=0)

    # Counters: the blade on the centre line doubles as the K's stem (the logo builds
    # its K around the blade); the arm and leg leave it from one point (ARM, LEG).
    counters = Image.new("L", (big, big), 0)
    cdraw = ImageDraw.Draw(counters)
    junction = top + JUNCTION * height
    bottom = top + height
    cdraw.rectangle([(centre - half) * k, shield_top * k, (centre + half) * k - 1, bottom * k], fill=255)
    _bar(cdraw, centre * k, junction * k, (centre + ARM * height) * k, (junction - height) * k, unit * k)
    _bar(cdraw, centre * k, junction * k, (centre + LEG * height) * k, (junction + height) * k, unit * k)
    # Counters stay MARGIN inside the contour, so the outline never breaks.
    inside = silhouette.filter(ImageFilter.MinFilter(2 * round(MARGIN * unit * k) + 1))
    holes = ImageChops.multiply(counters, inside)
    glyph = ImageChops.subtract(silhouette, holes)
    alpha = glyph.resize((size, size), Image.BOX).point(lambda v: 255 if v > 128 else 0)
    return alpha


# The badge is drawn once on a 24 px grid and every size is a whole-number
# nearest-neighbour enlargement of it, so 96 scaled to 72, 48 or 24 lands on whole pixels.
GRID = 24
# Hand fixes on the 24 px grid, (x, y) -> ink. Geometry can't place these single pixels:
# - the K's leg opening is 2 px wide on rows 15 and 16 and steps down and right from the
#   stem, with one ink pixel at (13, 16) between the stem and the leg;
# - the blade tip gets its last row, so the mark is 22 of 24 px tall with 1 px clear top and bottom.
GRID_FIXES = {
    (13, 16): True, (14, 16): False, (15, 16): False,
    (11, 22): True, (12, 22): True,
}


def badge_grid(source: Path) -> Image.Image:
    """The 24 px master alpha (0 or 255): the built mask plus GRID_FIXES."""
    mask = badge_mask(source, GRID)
    pixels = mask.load()
    for (x, y), ink in GRID_FIXES.items():
        pixels[x, y] = 255 if ink else 0
    return mask


def build_badge(source: Path, size: int = 96) -> Image.Image:
    """Android status-bar badge: a white solid shield on transparent (only alpha matters)."""
    if size % GRID:
        raise ValueError(f"badge size must be a multiple of {GRID}, got {size}")
    alpha = badge_grid(source).resize((size, size), Image.NEAREST)
    canvas = Image.new("RGBA", (size, size), (255, 255, 255, 0))
    white = Image.new("RGBA", (size, size), (255, 255, 255, 255))
    canvas.paste(white, (0, 0), alpha)
    return canvas


def main() -> None:
    source = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_SOURCE
    if not source.is_file():
        sys.exit(f"Logo not found: {source}")
    OUT.mkdir(parents=True, exist_ok=True)
    for name, (size, share) in ICONS.items():
        build(source, size, share).save(OUT / name, optimize=True)
        print(f"wrote {OUT / name} ({size}x{size})")
    build_badge(source).save(OUT / "badge-96.png", optimize=True)
    print(f"wrote {OUT / 'badge-96.png'} (96x96)")


if __name__ == "__main__":
    main()
