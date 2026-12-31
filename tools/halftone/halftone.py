# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "pillow"]
# ///
"""Turns public-domain prints from The Met into the stand-in covers in public/art/covers.

Run from the repo root:

    uv run tools/halftone/halftone.py            # writes the covers
    uv run tools/halftone/halftone.py --sheet x.png   # also saves a contact sheet

Originals are downloaded once into tools/halftone/originals, which git ignores.
Each cover is ink on a transparent background, so the page picks the color behind it.
Every size gets its own cut: shrinking a finished dot screen makes muddy patterns.
"""

import argparse
import json
import urllib.request
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter, ImageOps

HERE = Path(__file__).parent
ORIGINALS = HERE / "originals"
OUT = HERE.parent.parent / "public" / "art" / "covers"
MET_API = "https://collectionapi.metmuseum.org/public/collection/v1/objects"

INK = (42, 39, 37)  # brand-text
SCALE = 2  # pixels per CSS pixel


@dataclass(frozen=True)
class Crop:
    name: str
    met_id: int
    left: float
    top: float
    width: float  # all three are fractions of the original; the height follows from the 2:3 shape
    paper: float = 0.93  # brightness that counts as blank paper


# Keep in step with COVER_PRINTS in src/lib/cover-art.ts.
# Faces belong in the top half: the title label covers the bottom of the larger sizes.
CROPS = [
    Crop("griffin", 336196, 0.50, 0.02, 0.47, 0.72),  # Schongauer, Griffin
    Crop("jerome", 387569, 0.38, 0.36, 0.42),  # Dürer, Saint Jerome in His Study
    Crop("lion", 387569, 0.33, 0.675, 0.28),  # the same print: Jerome's lion
    Crop("knight", 388149, 0.26, 0.04, 0.48),  # Dürer, Saint George Killing the Dragon
    Crop("dragon", 388149, 0.13, 0.62, 0.34),  # the same print: the dragon
    Crop("erasmus", 336231, 0.49, 0.035, 0.45),  # Dürer, Erasmus of Rotterdam
    Crop("michael", 360117, 0.18, 0.03, 0.50),  # Dürer, Saint Michael Fighting the Dragon
    Crop("john", 359821, 0.45, 0.34, 0.50, 0.80),  # Schongauer, Saint John on Patmos
    Crop("eagle", 359821, 0.09, 0.33, 0.33, 0.80),  # the same print: John's eagle
]


@dataclass(frozen=True)
class Size:
    width: int  # CSS pixels; the height is 1.5 times this
    cell: float  # dot spacing in CSS pixels, or 0 for plain line work


SIZES = [Size(176, 2.2), Size(96, 1.9), Size(64, 0), Size(40, 0)]


def original(met_id: int) -> Image.Image:
    path = ORIGINALS / f"{met_id}.jpg"
    if not path.exists():
        ORIGINALS.mkdir(exist_ok=True)
        with urllib.request.urlopen(f"{MET_API}/{met_id}", timeout=30) as response:
            record = json.load(response)
        if not record["isPublicDomain"]:
            raise SystemExit(f"Met object {met_id} isn't in the public domain")
        with urllib.request.urlopen(record["primaryImage"], timeout=120) as response:
            path.write_bytes(response.read())
    return Image.open(path).convert("L")


def screen(tone: np.ndarray, cell: float) -> np.ndarray:
    """Ink coverage for a 45° dot screen, where `tone` runs from 0 (paper) to 1 (solid)."""
    y, x = np.mgrid[0 : tone.shape[0], 0 : tone.shape[1]]
    k = np.sqrt(2) * np.pi / cell
    dots = (np.cos((x + y) * k) + np.cos((y - x) * k) + 2) / 4
    return np.clip((tone + dots - 1) * 4 + 0.5, 0, 1) * (tone > 0.03)


def cut(crop: Crop, size: Size) -> Image.Image:
    source = original(crop.met_id)
    left, top = round(crop.left * source.width), round(crop.top * source.height)
    width = round(crop.width * source.width)
    box = (left, top, left + width, min(source.height, top + round(width * 1.5)))
    target = (size.width * SCALE, size.width * SCALE * 3 // 2)
    image = ImageOps.autocontrast(source.crop(box).resize(target, Image.Resampling.LANCZOS), cutoff=2)

    light = np.asarray(image, float) / 255 / crop.paper
    if size.cell:
        blurred = np.asarray(image.filter(ImageFilter.GaussianBlur(size.cell * SCALE * 0.3)), float) / 255 / crop.paper
        tone = 1 - np.clip(0.4 * blurred + 0.6 * light, 0, 1)
        ink = screen(tone, size.cell * SCALE)
    else:
        ink = np.clip((1 - light - 0.42) * 2.2 + 0.5, 0, 1)

    pixels = np.empty((*ink.shape, 4), np.uint8)
    pixels[..., :3] = INK
    pixels[..., 3] = np.round(ink * 7) / 7 * 255
    return Image.fromarray(pixels, "RGBA")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--sheet", type=Path, help="also save every cover on one contact sheet")
    args = parser.parse_args()

    OUT.mkdir(parents=True, exist_ok=True)
    tones = [(145, 166, 115), (174, 143, 96), (234, 226, 211), (246, 242, 241)]
    sheet = Image.new("RGB", (len(CROPS) * 372, 1300), "white")
    total = 0
    for column, crop in enumerate(CROPS):
        y = 0
        for row, size in enumerate(SIZES):
            image = cut(crop, size)
            path = OUT / f"{crop.name}-{size.width}.webp"
            image.save(path, lossless=True, method=6)
            total += path.stat().st_size
            tile = Image.new("RGBA", image.size, (*tones[(column + row) % 4], 255))
            tile.alpha_composite(image)
            sheet.paste(tile.convert("RGB"), (column * 372, y))
            y += image.height + 10
    print(f"{len(CROPS) * len(SIZES)} covers, {total // 1024} KB")
    if args.sheet:
        sheet.save(args.sheet)


if __name__ == "__main__":
    main()
