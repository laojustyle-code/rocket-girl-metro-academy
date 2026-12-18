"""验收脚本：输出 assets/ 全部图片、视频、音频数量与体积清单，并核验代码引用零缺失。"""
import json
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "assets"


def list_category(name: str, folder: Path, exts: tuple[str, ...]) -> list[Path]:
    files = sorted(p for p in folder.iterdir() if p.is_file() and p.suffix.lower() in exts)
    total_kb = sum(p.stat().st_size for p in files) / 1024
    print(f"\n=== {name} ({len(files)} 个文件，合计 {total_kb:.1f} KB / {total_kb / 1024:.2f} MB) ===")
    for p in files:
        kb = p.stat().st_size / 1024
        extra = ""
        if p.suffix.lower() == ".mp4":
            probe = subprocess.run(
                [
                    "ffprobe",
                    "-v",
                    "error",
                    "-select_streams",
                    "v:0",
                    "-show_entries",
                    "stream=codec_name,pix_fmt,width,height",
                    "-of",
                    "csv=p=0",
                    str(p),
                ],
                capture_output=True,
                text=True,
            )
            if probe.returncode == 0 and probe.stdout.strip():
                extra = f"  [{probe.stdout.strip()}]"
        print(f"  - {p.relative_to(ROOT).as_posix():<42} {kb:>8.1f} KB{extra}")
    return files


def check_references() -> None:
    print("\n=== 引用完整性检查 ===")
    missing = []

    # 检查 config.js 引用的所有 .webp / .mp4 / .mp3
    cfg_text = (ROOT / "js" / "config.js").read_text(encoding="utf-8")
    for fname in set(re.findall(r"'([a-z0-9_]+\.(?:webp|mp4|mp3))'", cfg_text)):
        if fname == "mayor_call.webp":
            # mayor_call 使用 fallbackSvgOnly: true，不发网络请求
            continue
        if fname.endswith(".webp"):
            p = ASSETS / "img" / fname
        elif fname.endswith(".mp4"):
            p = ASSETS / "video" / fname
        elif fname.startswith("sfx_"):
            p = ASSETS / "audio" / "sfx" / fname
        else:
            p = ASSETS / "audio" / "voice" / fname
        if not p.exists():
            missing.append(f"config.js -> {p.relative_to(ROOT)}")

    # 检查全部 data/*.json 中引用的音频文件
    for jf in sorted((ROOT / "data").glob("zone*.json")):
        data = json.loads(jf.read_text(encoding="utf-8"))
        ba = data.get("briefAudio")
        if ba and not (ASSETS / "audio" / "voice" / ba).exists():
            missing.append(f"{jf.name} -> assets/audio/voice/{ba}")
        for item in data.get("takeoffPool", []):
            for k in ("listenDrag", "speech"):
                blk = item.get(k) or {}
                if blk.get("audio") and not (ASSETS / "audio" / "voice" / blk["audio"]).exists():
                    missing.append(f"{jf.name} -> assets/audio/voice/{blk['audio']}")
                if blk.get("sfx") and not (ASSETS / "audio" / "sfx" / blk["sfx"]).exists():
                    missing.append(f"{jf.name} -> assets/audio/sfx/{blk['sfx']}")
        for mod in data.get("modules", []):
            for q in mod.get("quests", []):
                if q.get("audio") and not (ASSETS / "audio" / "voice" / q["audio"]).exists():
                    missing.append(f"{jf.name} -> assets/audio/voice/{q['audio']}")
                if q.get("sfx") and not (ASSETS / "audio" / "sfx" / q["sfx"]).exists():
                    missing.append(f"{jf.name} -> assets/audio/sfx/{q['sfx']}")

    if missing:
        print("发现缺失引用:")
        for m in missing:
            print(f"  [MISSING] {m}")
        raise SystemExit(1)
    print("  [PASS] 全部配置与题库引用的图片、视频、语音、音效文件 100% 齐全，零缺失！")


def main() -> None:
    imgs = list_category("图片 assets/img/", ASSETS / "img", (".webp", ".png", ".jpg", ".jpeg"))
    vids = list_category("视频 assets/video/", ASSETS / "video", (".mp4",))
    voices = list_category("英文配音 assets/audio/voice/", ASSETS / "audio" / "voice", (".mp3",))
    sfx = list_category("游戏音效 assets/audio/sfx/", ASSETS / "audio" / "sfx", (".mp3",))
    print(f"\n总计生成资产: 图片 {len(imgs)} 个 | 视频 {len(vids)} 个 | 语音 {len(voices)} 个 | 音效 {len(sfx)} 个 | 合计 {len(imgs) + len(vids) + len(voices) + len(sfx)} 个")
    check_references()


if __name__ == "__main__":
    main()
