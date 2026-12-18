# Rocket Girl: Metro Academy — Antigravity Debugging, 4K WebP Pipeline & Deployment Guide

A zero-build, pure ES6 Modules superhero review web application built for **11-inch Android Tablets (16:10 Landscape, 2560×1600 / 1280×800 + Active Stylus)** covering **Shanghai 5-4 System Grade 2 Semester 1 (2024 New Edition)** Mathematics, Chinese, and English.

---

## 1. Local Debugging in Google Antigravity & Tablet LAN Testing

Because the project uses native `<script type="module" src="js/app.js">` and loads `data/*.json` via `fetch()`, open it through any static HTTP server rather than `file://`.

### Start Local HTTP Server
Run inside `rocket-girl-metro-academy/`:

```bash
# Option A: Python 3 built-in HTTP server (Zero install)
python3 -m http.server 8080 --bind 0.0.0.0

# Option B: Node static server (optional)
npx serve -l 8080 .
```

Then open `http://localhost:8080` in Antigravity's preview browser.

### Android Tablet HTTPS & Microphone Authorization (`getUserMedia`)
Modern Chromium / Android WebView browsers enforce **Secure Context (`https://` or `localhost`)** for `navigator.mediaDevices.getUserMedia` (required for live iFlytek ISE speech recording):
1. **Production (GitHub Pages / WorkBuddy)**: Automatically served over `https://`. On first tap of **🎙️开始声波背诵 / SPEAK INTO MIC**, tap **Allow Microphone** on the tablet prompt.
2. **LAN HTTP Testing (`http://192.168.x.x:8080` on Redmi Pad before pushing)**:
   - Either keep **Mock Speech Mode (`Auto High Score` / `Auto Low Score`)** enabled in Parent Settings (works without HTTPS or mic), **or**
   - In Chrome on the Redmi Pad, open `chrome://flags/#unsafely-treat-insecure-origin-as-secure`, add `http://192.168.x.x:8080`, set to **Enabled**, and relaunch Chrome.
3. **Opening Parent Settings Console**:
   - **Press and hold the top-left `🚀` Rocket Girl badge for 2 full seconds** on either the Map screen or Combat screen.
   - All API keys (`iFlytek AppID / APIKey / APISecret`, `DeepSeek APIKey`) are stored strictly in the browser's `localStorage` (`rg_metro_academy_settings_v1`) and are never hardcoded in source files.

---

## 2. Ready-to-Use Python (`Pillow`) Batch 4K/2K PNG → Transparent WebP Converter

Drop your raw 4K/2K `.png` artwork into a staging folder (e.g. `raw_png/`) and run the script below to automatically resize to each slot's target specification while preserving alpha transparency and exporting high-clarity `.webp` files directly into `assets/img/`:

```python
#!/usr/bin/env python3
"""
batch_to_webp.py — Compress & convert 4K/2K raw PNG assets into transparent WebP
Install dependency once: pip install Pillow
Usage: python3 batch_to_webp.py ./raw_png ./assets/img
"""

import sys
from pathlib import Path
from PIL import Image

# Max bounding-box dimensions per fixed asset base name
TARGET_SPECS = {
    # 4K 16:10 Map & Zone Backgrounds
    "map_metro_city": (3840, 2400),
    "bg_zone_fog": (3840, 2400),
    "bg_zone_city": (3840, 2400),
    # 2K Transparent Character & Villain Sprites
    "rg_idle": (2048, 2048),
    "rg_flying": (2048, 2048),
    "rg_laser": (2048, 2048),
    "rg_happy": (2048, 2048),
    "villain_fog": (2048, 2048),
    "villain_robot": (2048, 2048),
    "villain_master": (2048, 2048),
    # 1K Mayor Avatar
    "mayor_call": (1024, 1024),
}


def convert_folder(src_dir: Path, dst_dir: Path, quality: int = 86) -> None:
    dst_dir.mkdir(parents=True, exist_ok=True)
    png_files = sorted(src_dir.glob("*.png"))
    if not png_files:
        print(f"No .png files found in {src_dir}")
        return

    for png_path in png_files:
        stem = png_path.stem
        max_size = TARGET_SPECS.get(stem, (2048, 2048))

        with Image.open(png_path) as im:
            # Preserve alpha channel for character sprites
            has_alpha = im.mode in ("RGBA", "LA") or (
                im.mode == "P" and "transparency" in im.info
            )
            img = im.convert("RGBA" if has_alpha else "RGB")
            img.thumbnail(max_size, Image.Resampling.LANCZOS)

            out_path = dst_dir / f"{stem}.webp"
            save_kwargs = {
                "format": "WEBP",
                "quality": quality,
                "method": 6,
            }
            if has_alpha:
                save_kwargs[" exact"] = False
                save_kwargs.pop(" exact", None)
                save_kwargs["alpha_quality"] = 92

            img.save(out_path, **save_kwargs)
            orig_kb = png_path.stat().st_size / 1024
            webp_kb = out_path.stat().st_size / 1024
            ratio = (1 - webp_kb / max(orig_kb, 1)) * 100
            print(
                f"[OK] {png_path.name} ({orig_kb:.0f} KB) -> {out_path.name} "
                f"({img.width}x{img.height}, {webp_kb:.0f} KB, -{ratio:.1f}%)"
            )


if __name__ == "__main__":
    src = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("./raw_png")
    dst = Path(sys.argv[2]) if len(sys.argv) > 2 else Path("./assets/img")
    convert_folder(src, dst)
```

---

## 3. External Media Hot-Swap Filename Contract

`js/asset-manager.js` and `js/engine-fx-laser.js` automatically detect files placed at these exact paths with zero code changes:

- **`assets/img/`** (`.webp` checked first → falls back to `.png` → falls back to built-in vector SVG):
  - Backgrounds: `map_metro_city`, `bg_zone_fog`, `bg_zone_city`
  - Rocket Girl States: `rg_idle`, `rg_flying`, `rg_laser`, `rg_happy`
  - Mayor & Villains: `mayor_call`, `villain_fog`, `villain_robot`, `villain_master`
- **`assets/video/`** (falls back to 2.5s 3D Dual-Beam Laser & Molten Sparks Canvas FX):
  - `fx_laser_cut.mp4`, `fx_takeoff.mp4`, `fx_ice_shatter.mp4`, `fx_victory.mp4`
- **`assets/audio/voice/`** (falls back to browser `speechSynthesis` `en-US` / `zh-CN`):
  - Hero & Mayor: `mayor_intro.mp3`, `rg_ready.mp3`, `rg_laser_go.mp3`, `rg_correct_1.mp3`, `rg_correct_2.mp3`, `rg_try_again.mp3`, `rg_victory.mp3`
  - Zone Briefs: `brief_zone1.mp3` ~ `brief_zone7.mp3`
  - English Prompts: `en_u9_01.mp3` ~ `en_u9_06.mp3`, `en_rev_01.mp3` ~ `en_rev_12.mp3`
- **`assets/audio/sfx/`** (falls back to Web Audio API synthesized sound effects):
  - `sfx_laser.mp3`, `sfx_snap.mp3`, `sfx_bounce.mp3`, `sfx_ding.mp3`, `sfx_alarm.mp3`, `sfx_rain.mp3`, `sfx_wind.mp3`

---

## 4. GitHub Pages & WorkBuddy Static Publishing Checklist

- [ ] **Zero Secret Leak Check**: Run `grep -rn "sk-" js/ data/ index.html` to verify zero API keys exist in the repository before `git push`.
- [ ] **No Jekyll Asset Filtering**: Add an empty `.nojekyll` file in the repository root if deploying directly from a GitHub branch so all folders and filenames are served verbatim.
- [ ] **Relative Paths Intact**: `index.html`, `css/`, `js/`, `data/`, and `assets/` use relative URLs (`css/...`, `js/...`, `data/...`, `assets/...`), working identically at root domains (`https://your-app.workbuddy.app/`) and GitHub Pages project subpaths (`https://username.github.io/rocket-girl-metro-academy/`).
- [ ] **CDN Script Connectivity**: Verify tablet access to `https://cdn.jsdelivr.net/npm/hanzi-writer@3.5.0/dist/hanzi-writer.min.js` (if restricted on an offline network, `engine-hanzi.js` automatically degrades to the built-in Offline Stylus Tianzige Pad).
- [ ] **Tablet Fullscreen PWA / Add to Home Screen**: On the 11-inch Redmi Pad, open the deployed HTTPS URL in Chrome, tap **Add to Home Screen**, rotate to **16:10 Landscape**, hold `🚀` for 2 seconds to enter your iFlytek & DeepSeek keys, and verify the bottom-right `180×120` Palm Guard zone while writing with the stylus.
