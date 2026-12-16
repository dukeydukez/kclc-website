"""Build the KCLC Staff home-screen icons from the supplied logo.

The shield is placed, never redrawn: its pixels are scaled once (Lanczos)
onto a full-bleed navy square. iOS and Android round the corners themselves.

Usage: python3 scripts/make-staff-icons.py [path/to/kclc_logo2_Shield.png]
"""
import sys
from pathlib import Path

from PIL import Image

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


def build_badge(source: Path, size: int = 96, mark_share: float = 0.86) -> Image.Image:
    """Android status-bar badge: the same shield, white on transparent (only alpha matters)."""
    shield = Image.open(source).convert("RGBA")
    shield = shield.crop(shield.getchannel("A").getbbox())
    height = round(size * mark_share)
    width = round(shield.width * height / shield.height)
    alpha = shield.getchannel("A").resize((width, height), Image.LANCZOS)
    canvas = Image.new("RGBA", (size, size), (255, 255, 255, 0))
    white = Image.new("RGBA", (width, height), (255, 255, 255, 255))
    white.putalpha(alpha)
    canvas.alpha_composite(white, ((size - width) // 2, (size - height) // 2))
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
