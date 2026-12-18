# /// script
# requires-python = ">=3.11"
# dependencies = ["cairosvg", "pillow"]
# ///
"""Generate the whole icon kit from the SVG masters in public/assets/.

Masters (design B, hand-drawn vectors; the generated reference image is
not a production source):
  public/assets/icon.svg             full icon on Verdigris slate #11131A
  public/assets/icon-foreground.svg  glyph only, for Android adaptive icons
  public/assets/icon-round.svg       glyph on a circular slate
  public/assets/icon-monochrome.svg  single-colour glyph with cut-outs

Run from app/:  uv run scripts/generate-icons.py
Outputs: web PNGs + favicon, the Tauri icon set, Android launcher
mipmaps (launcher / round / foreground per density) and the splash
screens, each at the size of the file it replaces.
"""
import shutil
import sys
from io import BytesIO
from pathlib import Path

import cairosvg
from PIL import Image

APP = Path(__file__).resolve().parent.parent
ASSETS = APP / "public" / "assets"
SLATE = (17, 19, 26, 255)  # #11131A

DENSITIES = {  # density -> (launcher px, foreground px)
    "mdpi": (48, 108),
    "hdpi": (72, 162),
    "xhdpi": (96, 216),
    "xxhdpi": (144, 324),
    "xxxhdpi": (192, 432),
}
TAURI_PNG = {  # filename -> px
    "32x32.png": 32,
    "128x128.png": 128,
    "128x128@2x.png": 256,
    "icon.png": 512,
    "Square30x30Logo.png": 30,
    "Square44x44Logo.png": 44,
    "Square71x71Logo.png": 71,
    "Square89x89Logo.png": 89,
    "Square107x107Logo.png": 107,
    "Square142x142Logo.png": 142,
    "Square150x150Logo.png": 150,
    "Square284x284Logo.png": 284,
    "Square310x310Logo.png": 310,
    "StoreLogo.png": 50,
}


def render(svg: Path, size: int) -> Image.Image:
    png = cairosvg.svg2png(url=str(svg), output_width=size, output_height=size)
    return Image.open(BytesIO(png)).convert("RGBA")


def main() -> int:
    masters = {n: ASSETS / f"icon{n}.svg" for n in ("", "-foreground", "-round")}
    for p in masters.values():
        if not p.exists():
            print(f"FATAL: master missing: {p}", file=sys.stderr)
            return 1

    made = []

    def save(img: Image.Image, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        img.save(path)
        made.append(path)

    # Web: 512 PNG next to the masters + favicon pair in public/.
    save(render(masters[""], 512), ASSETS / "icon.png")
    shutil.copyfile(masters[""], APP / "public" / "favicon.svg")
    made.append(APP / "public" / "favicon.svg")
    save(render(masters[""], 180), APP / "public" / "favicon.png")

    # Tauri set.
    icons_dir = APP / "src-tauri" / "icons"
    master512 = render(masters[""], 512)
    for name, size in TAURI_PNG.items():
        img = master512 if size == 512 else master512.resize((size, size), Image.LANCZOS)
        save(img, icons_dir / name)
    master512.save(icons_dir / "icon.ico", sizes=[(s, s) for s in (16, 24, 32, 48, 64, 128, 256)])
    made.append(icons_dir / "icon.ico")
    master512.save(icons_dir / "icon.icns")
    made.append(icons_dir / "icon.icns")

    # Android launcher mipmaps.
    res = APP / "android" / "app" / "src" / "main" / "res"
    for density, (launcher, fg) in DENSITIES.items():
        folder = res / f"mipmap-{density}"
        save(render(masters[""], launcher), folder / "ic_launcher.png")
        save(render(masters["-round"], launcher), folder / "ic_launcher_round.png")
        save(render(masters["-foreground"], fg), folder / "ic_launcher_foreground.png")

    # Splash screens: slate with the glyph centred, at each existing size.
    glyph = render(masters["-foreground"], 1024)
    for splash in sorted(res.glob("drawable*/splash.png")):
        w, h = Image.open(splash).size
        side = int(min(w, h) * 0.45)
        img = Image.new("RGBA", (w, h), SLATE)
        g = glyph.resize((side, side), Image.LANCZOS)
        img.paste(g, ((w - side) // 2, (h - side) // 2), g)
        save(img.convert("RGB"), splash)

    print(f"Icons generated: {len(made)} files")
    for p in made:
        print(f"  {p.relative_to(APP)} ({p.stat().st_size} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
