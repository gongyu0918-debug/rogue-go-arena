"""Convert shipped static textures and Rogue medal icons into compact WebP assets."""

from __future__ import annotations

from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "static" / "assets"

TEXTURE_SPECS = {
    "board-kaya-classic-v1": (1600, 84),
    "board-table-platform-v1": (1600, 82),
    "stone-black-traditional-v1": (1024, 85),
    "stone-materials-tech-v3": (1024, 85),
    "ui-dark-wood-v1": (1400, 82),
}


def convert_png_to_webp(src: Path, *, max_side: int, quality: int, remove_source: bool = True) -> tuple[int, int]:
    dst = src.with_suffix(".webp")
    old_size = src.stat().st_size
    with Image.open(src) as im:
        has_alpha = im.mode in {"RGBA", "LA"} or (im.mode == "P" and "transparency" in im.info)
        im = im.convert("RGBA" if has_alpha else "RGB")
        if max(im.size) > max_side:
            im.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
        im.save(dst, format="WEBP", quality=quality, method=6)
    if remove_source:
        src.unlink()
    return old_size, dst.stat().st_size


def main() -> None:
    before_total = 0
    after_total = 0

    textures_dir = ASSETS / "textures"
    for stem, (max_side, quality) in TEXTURE_SPECS.items():
        src = textures_dir / f"{stem}.png"
        if src.exists():
            old_b, new_b = convert_png_to_webp(src, max_side=max_side, quality=quality)
            before_total += old_b
            after_total += new_b
            print(f"texture {stem}: {old_b / 1024:.0f} KB -> {new_b / 1024:.0f} KB")

    medals_dir = ASSETS / "icons" / "cards-medal"
    for png in sorted(medals_dir.glob("*.png")):
        old_b, new_b = convert_png_to_webp(png, max_side=256, quality=85)
        before_total += old_b
        after_total += new_b

    if before_total:
        print(
            f"Total optimized: {before_total / (1024 * 1024):.2f} MB -> "
            f"{after_total / (1024 * 1024):.2f} MB "
            f"(-{(1 - after_total / before_total) * 100:.1f}%)"
        )
    else:
        print("No PNG sources left to optimize.")


if __name__ == "__main__":
    main()
