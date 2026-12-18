"""任务 1：高清图片智能转 WebP（自动识别真实 Alpha 通道，避免二次抠图；不透明纯白底洪泛去底）。"""
from collections import deque
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
RAW_DIR = ROOT / "raw_assets" / "img"
OUT_DIR = ROOT / "assets" / "img"

SPRITE_NAMES = {
    "rg_idle",
    "rg_flying",
    "rg_laser",
    "rg_happy",
    "villain_fog",
    "villain_robot",
    "villain_master",
    "villain_weatherman",
    "villain_bonnie",
    "villain_drodd",
    "villain_thunderhawk",
    "villain_bubbles",
    "villain_ditto",
}

# 含白色/浅色衣物或高光描边的角色，使用更严格纯白阈值防止衣服边缘被误抠
STRICT_WHITE_SPRITES = {
    "villain_drodd",
    "villain_bonnie",
    "villain_ditto",
    "villain_bubbles",
}

AVATAR_NAMES = {
    "mayor_call",
}

BG_NAMES = {
    "map_metro_city",
    "bg_zone_fog",
    "bg_zone_city",
}

VALID_EXTS = {".png", ".jpg", ".jpeg", ".webp"}


def has_real_transparency(img: Image.Image) -> tuple[bool, float]:
    """检查图像是否已包含真实透明像素（alpha < 250）。"""
    if img.mode not in ("RGBA", "LA", "PA"):
        if img.mode == "P" and "transparency" in img.info:
            rgba = img.convert("RGBA")
        else:
            return False, 0.0
    else:
        rgba = img.convert("RGBA")

    alpha = rgba.getchannel("A")
    hist = alpha.histogram()
    total = rgba.width * rgba.height
    transparent_px = sum(hist[:250])
    ratio = transparent_px / max(total, 1)
    return ratio >= 0.005, ratio


def is_border_white(rgba: Image.Image, threshold: int = 238) -> bool:
    """判断图像四角与边缘是否以纯白底为主。"""
    w, h = rgba.size
    px = rgba.load()
    samples = []
    step_x = max(1, w // 40)
    step_y = max(1, h // 40)
    for x in range(0, w, step_x):
        samples.append(px[x, 0])
        samples.append(px[x, h - 1])
    for y in range(0, h, step_y):
        samples.append(px[0, y])
        samples.append(px[w - 1, y])
    white_cnt = sum(1 for r, g, b, _a in samples if r >= threshold and g >= threshold and b >= threshold)
    return (white_cnt / max(len(samples), 1)) >= 0.65


def flood_remove_white_bg(
    rgba: Image.Image,
    white_thresh: int = 240,
    max_diff: int = 18,
    feather_thresh: int = 222,
) -> Image.Image:
    """使用边缘 BFS 洪泛算法去除纯白背景，并进行去白晕柔化边缘抗锯齿。"""
    img = rgba.copy()
    w, h = img.size
    px = img.load()
    visited = bytearray(w * h)
    q = deque()

    def is_bg_pixel(r: int, g: int, b: int) -> bool:
        return r >= white_thresh and g >= white_thresh and b >= white_thresh and (max(r, g, b) - min(r, g, b)) <= max_diff

    # 从四条边入队
    for x in range(w):
        for y in (0, h - 1):
            r, g, b, _a = px[x, y]
            if is_bg_pixel(r, g, b):
                idx = y * w + x
                if not visited[idx]:
                    visited[idx] = 1
                    q.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            r, g, b, _a = px[x, y]
            if is_bg_pixel(r, g, b):
                idx = y * w + x
                if not visited[idx]:
                    visited[idx] = 1
                    q.append((x, y))

    removed = 0
    while q:
        x, y = q.popleft()
        px[x, y] = (255, 255, 255, 0)
        removed += 1
        for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
            if 0 <= nx < w and 0 <= ny < h:
                idx = ny * w + nx
                if not visited[idx]:
                    r, g, b, _a = px[nx, ny]
                    if is_bg_pixel(r, g, b):
                        visited[idx] = 1
                        q.append((nx, ny))

    # 2 轮柔和去白边（仅作用于紧邻透明背景的 1~2px 浅白抗锯齿像素，不伤衣物内部）
    for _pass in range(2):
        edge_updates = []
        for y in range(1, h - 1):
            for x in range(1, w - 1):
                r, g, b, a = px[x, y]
                if a == 0:
                    continue
                if r >= feather_thresh and g >= feather_thresh and b >= feather_thresh and (max(r, g, b) - min(r, g, b)) <= 24:
                    if (
                        px[x - 1, y][3] == 0
                        or px[x + 1, y][3] == 0
                        or px[x, y - 1][3] == 0
                        or px[x, y + 1][3] == 0
                    ):
                        lum = (r + g + b) / 3.0
                        ratio = max(0.0, min(1.0, (255.0 - lum) / max(1.0, 255.0 - feather_thresh)))
                        new_a = int(a * ratio * 0.72)
                        edge_updates.append((x, y, (r, g, b, new_a)))
        for x, y, val in edge_updates:
            px[x, y] = val

    print(f"    -> 边缘洪泛去白底完成，清除背景像素 {removed} 个 (white_thresh={white_thresh}, max_diff={max_diff})")
    return img


def crop_to_16_10(img: Image.Image) -> Image.Image:
    """保持 16:10 构图（若原图接近 16:10 则原样保留，偏差较大时居中裁切为 16:10）。"""
    w, h = img.size
    target_ratio = 16 / 10
    cur_ratio = w / h
    if abs(cur_ratio - target_ratio) <= 0.04:
        return img
    if cur_ratio > target_ratio:
        new_w = int(round(h * target_ratio))
        left = (w - new_w) // 2
        return img.crop((left, 0, left + new_w, h))
    new_h = int(round(w / target_ratio))
    top = (h - new_h) // 2
    return img.crop((0, top, w, top + new_h))


def resize_long_edge(img: Image.Image, max_edge: int) -> Image.Image:
    w, h = img.size
    long_edge = max(w, h)
    if long_edge <= max_edge:
        return img
    scale = max_edge / long_edge
    new_size = (max(1, int(round(w * scale))), max(1, int(round(h * scale))))
    return img.resize(new_size, Image.Resampling.LANCZOS)


def process_all() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    if not RAW_DIR.exists():
        raise FileNotFoundError(f"原始图片目录不存在: {RAW_DIR}")

    files = sorted(p for p in RAW_DIR.iterdir() if p.is_file() and p.suffix.lower() in VALID_EXTS)
    if not files:
        print(f"警告：{RAW_DIR} 中未找到图片文件")
        return

    for src in files:
        stem = src.stem
        out_path = OUT_DIR / f"{stem}.webp"
        orig_kb = src.stat().st_size / 1024

        with Image.open(src) as im:
            im.load()
            print(f"[扫描] {src.name}: mode={im.mode}, size={im.width}x{im.height}, {orig_kb:.1f} KB")

            if stem in AVATAR_NAMES:
                rgb = im.convert("RGB")
                rgb = resize_long_edge(rgb, 1024)
                rgb.save(out_path, format="WEBP", quality=90, method=6)
                out_kb = out_path.stat().st_size / 1024
                print(f"[导出头像] {out_path.name}: {rgb.width}x{rgb.height}, {out_kb:.1f} KB (压缩 {(1 - out_kb / orig_kb) * 100:.1f}%)")
            elif stem in SPRITE_NAMES or src.suffix.lower() == ".png":
                real_alpha, alpha_ratio = has_real_transparency(im)
                rgba = im.convert("RGBA")
                if real_alpha:
                    print(f"    -> 已含真实透明通道 (透明像素占比 {alpha_ratio * 100:.1f}%)，严禁二次抠图，直接保留原 Alpha")
                elif is_border_white(rgba):
                    print("    -> 检测到不透明纯白底，执行边缘洪泛去白底...")
                    if stem in STRICT_WHITE_SPRITES:
                        rgba = flood_remove_white_bg(rgba, white_thresh=246, max_diff=12, feather_thresh=232)
                    else:
                        rgba = flood_remove_white_bg(rgba, white_thresh=240, max_diff=18, feather_thresh=222)
                else:
                    print("    -> 非白底且无透明通道，保持原图 RGBA")

                rgba = resize_long_edge(rgba, 2048)
                rgba.save(out_path, format="WEBP", quality=90, alpha_quality=95, method=6)
                out_kb = out_path.stat().st_size / 1024
                print(f"[导出角色] {out_path.name}: {rgba.width}x{rgba.height}, {out_kb:.1f} KB (压缩 {(1 - out_kb / orig_kb) * 100:.1f}%)")
            else:
                rgb = im.convert("RGB")
                if stem in BG_NAMES:
                    rgb = crop_to_16_10(rgb)
                rgb = resize_long_edge(rgb, 2560)
                rgb.save(out_path, format="WEBP", quality=88, method=6)
                out_kb = out_path.stat().st_size / 1024
                print(f"[导出背景] {out_path.name}: {rgb.width}x{rgb.height}, {out_kb:.1f} KB (压缩 {(1 - out_kb / orig_kb) * 100:.1f}%)")


if __name__ == "__main__":
    process_all()
