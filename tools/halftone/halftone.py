# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "pillow"]
# ///
"""Turns public-domain prints from The Met into the art in public/art/covers and public/art/prints.

Run from the repo root:

    uv run tools/halftone/halftone.py            # writes everything
    uv run tools/halftone/halftone.py --sheet x.png   # also saves a contact sheet

Originals are downloaded once into tools/halftone/originals, which git ignores.
Each file is ink on a transparent background, so the page picks the color behind it.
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
ART = HERE.parent.parent / "public" / "art"
OUT = ART / "covers"
PRINTS_OUT = ART / "prints"
MET_API = "https://collectionapi.metmuseum.org/public/collection/v1/objects"

INK = (42, 39, 37)  # brand-text
MOSS = (145, 166, 115)  # brand-moss
DEEP = (20, 27, 22)  # darker than ink, for the forest band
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


SIZES = [Size(264, 2.7), Size(176, 2.2), Size(64, 0), Size(40, 0)]


@dataclass(frozen=True)
class Scene:
    """A large print that sits on a band of color, with a separate cut for phones."""

    name: str
    met_id: int
    box: tuple[float, float, float, float]  # left, top, right, and bottom, as fractions of the original
    wide: Size
    phone: Size
    paper: float
    fades: tuple[float, float, float, float]  # how far each edge fades out: left, top, right, and bottom
    detail: float = 0.62
    gamma: float = 1.05
    ink: tuple[int, int, int] = INK
    glow: bool = False  # draw the light parts instead of the dark ones, for a dark band


# Keep in step with PRINTS in src/lib/prints.ts.
SCENES = [
    Scene("jerome", 387569, (0.03, 0.36, 0.955, 0.955), Size(864, 4.75), Size(430, 3.75), 0.93, (0.42, 0.16, 0, 0)),
    Scene("erasmus", 336231, (0.03, 0.035, 0.97, 0.97), Size(480, 3.4), Size(340, 3), 0.93, (0.3, 0.12, 0.16, 0), 0.65),
    Scene("griffin", 336196, (0.02, 0.01, 0.985, 0.93), Size(500, 3.55), Size(340, 3), 0.70, (0.02, 0.02, 0.02, 0.02), 0.7, 1.0),
    Scene("michael", 360117, (0.02, 0.03, 0.98, 0.40), Size(1040, 4.7), Size(430, 3.5), 1, (0.45, 0.12, 0, 0), 0.6, 1.25, MOSS, True),
    Scene("dragon", 388149, (0.05, 0.47, 0.955, 0.955), Size(860, 5.3), Size(460, 3.75), 0.93, (0.35, 0.12, 0, 0), 0.62, 1.0, DEEP),
    Scene("john", 359821, (0.03, 0.30, 0.96, 0.95), Size(680, 4.5), Size(430, 3.75), 0.80, (0.3, 0.15, 0.02, 0), 0.68),
    Scene("scholar", 336231, (0.03, 0.035, 0.97, 0.58), Size(560, 3.6), Size(340, 3), 0.93, (0.3, 0.1, 0.16, 0), 0.65),
]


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


def fade(length: int, start: float, end: float) -> np.ndarray:
    x = np.linspace(0, 1, length)
    ramp = np.ones(length)
    if start:
        ramp *= np.clip(x / start, 0, 1)
    if end:
        ramp *= np.clip((1 - x) / end, 0, 1)
    return ramp


def scene_cut(scene: Scene, size: Size) -> Image.Image:
    source = original(scene.met_id)
    left, top, right, bottom = scene.box
    crop = source.crop(
        (int(left * source.width), int(top * source.height), int(right * source.width), int(bottom * source.height))
    )
    width = size.width * SCALE
    image = ImageOps.autocontrast(crop.resize((width, round(crop.height * width / crop.width)), Image.Resampling.LANCZOS), cutoff=2)
    cell = size.cell * SCALE

    sharp = np.asarray(image, float) / 255
    smooth = np.asarray(image.filter(ImageFilter.GaussianBlur(cell * 0.3)), float) / 255
    low, high = np.percentile(smooth, (3, 97))
    smooth = np.clip((smooth - low) / (high - low), 0, 1)
    light = np.clip(((1 - scene.detail) * smooth + scene.detail * sharp) / scene.paper, 0, 1)
    tone = (light if scene.glow else 1 - light) ** scene.gamma
    fade_left, fade_top, fade_right, fade_bottom = scene.fades
    tone *= np.outer(fade(tone.shape[0], fade_top, fade_bottom), fade(tone.shape[1], fade_left, fade_right))

    pixels = np.empty((*tone.shape, 4), np.uint8)
    pixels[..., :3] = scene.ink
    pixels[..., 3] = np.round(screen(tone, cell) * 5) * 51
    return Image.fromarray(pixels, "RGBA")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--sheet", type=Path, help="also save every cover on one contact sheet")
    args = parser.parse_args()

    OUT.mkdir(parents=True, exist_ok=True)
    tones = [(145, 166, 115), (174, 143, 96), (234, 226, 211), (246, 242, 241)]
    sheet = Image.new("RGB", (len(CROPS) * 548, 2000), "white")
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
            sheet.paste(tile.convert("RGB"), (column * 548, y))
            y += image.height + 10
    print(f"{len(CROPS) * len(SIZES)} covers, {total // 1024} KB")
    if args.sheet:
        sheet.save(args.sheet)

    PRINTS_OUT.mkdir(parents=True, exist_ok=True)
    for scene in SCENES:
        for suffix, size in (("", scene.wide), ("-phone", scene.phone)):
            image = scene_cut(scene, size)
            path = PRINTS_OUT / f"{scene.name}{suffix}.webp"
            image.save(path, lossless=True, method=6)
            print(f"{path.name}: {image.width}x{image.height}, {path.stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
