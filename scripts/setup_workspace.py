"""任务 0：平铺解压工程文件并归位原始图片资产。"""
from pathlib import Path
import shutil
import zipfile

ROOT = Path(__file__).resolve().parents[1]
ZIP_PATH = ROOT / "rocket-girl-metro-academy.zip"
RAW_IMG_DIR = ROOT / "raw_assets" / "img"
RAW_IMAGES = [
    "rg_idle.png",
    "villain_fog.png",
    "map_metro_city.jpeg",
    "bg_zone_fog.jpeg",
]
PREFIX = "rocket-girl-metro-academy/"


def main() -> None:
    if not ZIP_PATH.exists():
        raise FileNotFoundError(f"未找到压缩包: {ZIP_PATH}")

    extracted = 0
    with zipfile.ZipFile(ZIP_PATH, "r") as zf:
        for info in zf.infolist():
            name = info.filename
            if name.startswith(PREFIX):
                rel = name[len(PREFIX):]
            else:
                rel = name
            if not rel or info.is_dir():
                continue
            target = ROOT / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            with zf.open(info, "r") as src, open(target, "wb") as dst:
                shutil.copyfileobj(src, dst)
            extracted += 1
    print(f"已平铺解压 {extracted} 个文件至 {ROOT}")

    RAW_IMG_DIR.mkdir(parents=True, exist_ok=True)
    moved = []
    for fname in RAW_IMAGES:
        src = ROOT / fname
        dst = RAW_IMG_DIR / fname
        if src.exists():
            shutil.move(str(src), str(dst))
            moved.append(fname)
        elif dst.exists():
            print(f"已存在于 raw_assets/img: {fname}")
        else:
            print(f"警告：未找到原始图片 {fname}")
    print(f"已移动原始图片: {moved}")

    gitignore_path = ROOT / ".gitignore"
    required_rules = [
        "raw_assets/",
        "RocketGirl_Assets/",
        "rocket-girl-metro-academy.zip",
        "scripts/__pycache__/",
        "__pycache__/",
        "*.pyc",
        ".DS_Store",
        "Thumbs.db",
    ]
    existing_lines = []
    if gitignore_path.exists():
        existing_lines = gitignore_path.read_text(encoding="utf-8").splitlines()
    existing_set = {line.strip() for line in existing_lines}
    new_lines = list(existing_lines)
    for rule in required_rules:
        if rule not in existing_set:
            new_lines.append(rule)
    gitignore_path.write_text("\n".join(new_lines) + "\n", encoding="utf-8")
    print(f"已更新 {gitignore_path}")


if __name__ == "__main__":
    main()
