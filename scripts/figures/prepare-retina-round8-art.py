#!/usr/bin/env python3
"""OPENBRAIN-105: larger Retina section pictures, from the supplied originals.

uv run --with pillow python scripts/figures/prepare-retina-round8-art.py \
  --source /path/to/november-images --bipolar /path/to/emailed-image \
  --fundus /path/to/private-photo

The private photo's filename is never stored in a public file or metadata.
Fresh RGB exports omit EXIF, XMP, ICC and source filenames. Lanczos resampling
and mild unsharp masking improve the small scans without inventing anatomy.
"""
import argparse
import json
from pathlib import Path

from PIL import Image, ImageFilter, ImageOps

ROOT = Path(__file__).resolve().parents[2]
SIZE = (1920, 1920)
GROUND = "#39D8BA"


def source_image(path):
    return ImageOps.exif_transpose(Image.open(path)).convert("RGB")


def tinted(image):
    grey = ImageOps.autocontrast(ImageOps.grayscale(image), cutoff=0.5)
    return ImageOps.colorize(grey, black="#1c1c1c", white=GROUND)


def scaled(image, size, fill=False):
    scale = ImageOps.fit if fill else ImageOps.contain
    return scale(image, size, Image.Resampling.LANCZOS).filter(
        ImageFilter.UnsharpMask(radius=1.1, percent=70, threshold=3)
    )


def put(frame, image, box, fill=False):
    x, y, w, h = box
    image = scaled(image, (w, h), fill)
    frame.paste(image, (x + (w - image.width) // 2, y + (h - image.height) // 2))


def fundus(path):
    image = source_image(path)
    grey = ImageOps.grayscale(image)
    # The supplied image has a circular optical field against near-black.
    # Locate that field and feather an ellipse just inside its edge, retaining
    # dark vessels and pixels inside the eye rather than keying them out.
    bounds = grey.point(lambda p: 255 if p > 28 else 0).getbbox()
    if not bounds:
        raise ValueError("No fundus field found")
    image = image.crop(bounds)
    from PIL import ImageDraw
    mask = Image.new("L", image.size)
    ImageDraw.Draw(mask).ellipse((3, 3, image.width - 4, image.height - 4), fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(2))
    field = tinted(image)
    background = Image.new("RGB", image.size, GROUND)
    return Image.composite(field, background, mask)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", required=True, type=Path)
    parser.add_argument("--bipolar", required=True, type=Path)
    parser.add_argument("--fundus", required=True, type=Path)
    args = parser.parse_args()
    entries = json.loads((ROOT / "scripts/figures/retina-stuart-section-art.json").read_text())
    entries.append({"section": "bipolar-cells-diversify-photoreceptor-signals",
                    "art": {"src": "/publicAssets/images/the-retina/sections/bipolar-dacey-2022.webp"}})
    for entry in entries:
        frame = Image.new("RGB", SIZE, GROUND)
        section = entry["section"]
        if section == "story-of-the-eye":
            sources = ROOT / "scripts/figures/sources/retina-zinn"
            for name, box in [("eye-1.png", (45, 60, 900, 1120)),
                              ("eye-2.png", (975, 60, 900, 1120)),
                              ("eye-3.jpg", (580, 1180, 760, 700))]:
                put(frame, tinted(source_image(sources / name)), box)
        elif section == "diseases-disorders-and-treatments":
            # About twice the old visible diameter, with a quiet rim.
            put(frame, fundus(args.fundus), (175, 175, 1570, 1570))
        else:
            image = source_image(args.bipolar if section.startswith("bipolar-")
                                 else args.source / entry["source"])
            if section == "horizontal-cells-and-feedback":
                image = image.transpose(Image.Transpose.ROTATE_90)
            # Texture and the opening manuscript can bleed at the edges.
            # Anatomical plates keep every panel and label inside the safe
            # centre shared by the square contents and narrower pane crop.
            fill = section in ("horizontal-cells-and-feedback", "looking-forward")
            put(frame, tinted(image), (0, 0, *SIZE) if fill else (160, 120, 1600, 1680), fill)
        target = ROOT / "public" / entry["art"]["src"].lstrip("/")
        frame = Image.frombytes("RGB", frame.size, frame.tobytes())
        frame.save(target, "WEBP", quality=90, method=6)
        check = Image.open(target)
        assert not {"exif", "xmp", "icc_profile"} & check.info.keys()
        print(f"{target.relative_to(ROOT)}: {target.stat().st_size} bytes")


if __name__ == "__main__":
    main()
