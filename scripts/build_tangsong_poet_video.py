#!/usr/bin/env python3
"""
《唐宋好声音》单人诗人精讲微电影全自动混剪生成器 (v57)
- 配合《唐宋好声音》原视频的旋律与人物形象，全自动生成 45~65 秒六神磊磊幽默说书风格短视频
- 自动工序：
  1) 从原视频无损截取开场/结尾原声高光片段，并抽取原片高清人物定格剧照 + 铺底旋律 BGM
  2) 用微软 edge-tts 合成高表现力中文脱口秀旁白，精确探测每段语音时长
  3) 用 Pillow 渲染 1280x720 电影级国潮人物档案卡与古诗精讲图文分镜（华文行楷/楷体/微软雅黑）
  4) 用 ffmpeg 添加 Ken Burns 缓慢推拉运镜、BGM 压低混音、转场与广播级响度均衡
  5) 输出平板秒开 720p H.264 MP4 到 assets/video/tangsong/<poet_id>.mp4

用法：
  python scripts/build_tangsong_poet_video.py --spec scripts/tangsong_video_specs/li_bai.json --source "C:/Users/gaotj/Desktop/学习资料下载/唐宋好声音.mp4"
"""
import argparse
import asyncio
import json
import math
import shutil
import subprocess
import sys
import textwrap
from pathlib import Path

import edge_tts
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[1]
FONTS_DIR = Path(r"C:\Windows\Fonts")
W, H = 1280, 720


def load_font(candidates: list[str], size: int) -> ImageFont.FreeTypeFont:
    for name in candidates:
        p = FONTS_DIR / name
        if p.exists():
            try:
                return ImageFont.truetype(str(p), size=size)
            except Exception:
                pass
    return ImageFont.load_default()


def load_font_for_text(candidates: list[str], size: int, text: str) -> ImageFont.FreeTypeFont:
    """选择能完整覆盖 text 所有非空白字符的第一个字体，彻底避免行楷缺生僻字变空白。"""
    chars = [ch for ch in text if not ch.isspace()]
    fallback = None
    for name in candidates:
        p = FONTS_DIR / name
        if not p.exists():
            continue
        try:
            font = ImageFont.truetype(str(p), size=size)
            if fallback is None:
                fallback = font
            if all(bool(font.getmask(ch).getbbox()) for ch in chars):
                return font
        except Exception:
            pass
    return fallback or ImageFont.load_default()


def ffprobe_duration(path: Path) -> float:
    out = subprocess.check_output(
        [
            "ffprobe",
            "-v", "error",
            "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1",
            str(path),
        ],
        text=True,
    ).strip()
    return float(out)


async def synth_tts(text: str, out_mp3: Path, voice: str = "zh-CN-YunjianNeural", rate: str = "+6%") -> float:
    last_err = None
    for attempt in range(3):
        try:
            comm = edge_tts.Communicate(text=text, voice=voice, rate=rate)
            await comm.save(str(out_mp3))
            if out_mp3.exists() and out_mp3.stat().st_size > 800:
                return ffprobe_duration(out_mp3)
        except Exception as err:
            last_err = err
            await asyncio.sleep(1.0 * (attempt + 1))
    raise RuntimeError(f"TTS 合成失败: {last_err}")


def extract_frame(source_video: Path, ts_sec: float, out_png: Path) -> Path:
    cmd = [
        "ffmpeg", "-y",
        "-ss", f"{max(0.0, ts_sec):.2f}",
        "-i", str(source_video),
        "-frames:v", "1",
        "-q:v", "2",
        str(out_png),
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return out_png


def cut_source_clip(source_video: Path, start_sec: float, duration_sec: float, out_mp4: Path, title_overlay: str = "") -> Path:
    """从原视频裁出高燃旋律原画片段，并统一规范到 1280x720 24fps 48kHz stereo。"""
    vf = (
        f"scale={W}:{H}:force_original_aspect_ratio=decrease,"
        f"pad={W}:{H}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=24,format=yuv420p"
    )
    af = (
        "aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,"
        f"afade=t=in:st=0:d=0.18,afade=t=out:st={max(0.2, duration_sec - 0.35):.2f}:d=0.35"
    )
    cmd = [
        "ffmpeg", "-y",
        "-ss", f"{max(0.0, start_sec):.2f}",
        "-t", f"{duration_sec:.2f}",
        "-i", str(source_video),
        "-vf", vf,
        "-af", af,
        "-c:v", "libx264", "-preset", "fast", "-crf", "20", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-ac", "2",
        str(out_mp4),
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return out_mp4


def extract_bgm_audio(source_video: Path, start_sec: float, duration_sec: float, out_wav: Path) -> Path:
    cmd = [
        "ffmpeg", "-y",
        "-ss", f"{max(0.0, start_sec):.2f}",
        "-t", f"{duration_sec:.2f}",
        "-i", str(source_video),
        "-vn",
        "-af", "aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo",
        str(out_wav),
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return out_wav


def make_gradient_bg(color_top: tuple[int, int, int], color_bottom: tuple[int, int, int]) -> Image.Image:
    base = Image.new("RGBA", (W, H))
    draw = ImageDraw.Draw(base)
    for y in range(H):
        t = y / max(1, H - 1)
        r = int(color_top[0] * (1 - t) + color_bottom[0] * t)
        g = int(color_top[1] * (1 - t) + color_bottom[1] * t)
        b = int(color_top[2] * (1 - t) + color_bottom[2] * t)
        draw.line([(0, y), (W, y)], fill=(r, g, b, 255))
    return base


def paste_cover(
    bg: Image.Image,
    fg_path: Path,
    box: tuple[int, int, int, int],
    radius: int = 24,
    border_color=(253, 224, 71, 220),
    crop_bottom_ratio: float = 0.0,
):
    x0, y0, x1, y1 = box
    bw, bh = x1 - x0, y1 - y0
    im = Image.open(fg_path).convert("RGBA")
    # 裁掉原片底部固定字幕带，避免人物海报框内残留半截白字
    if crop_bottom_ratio > 0.0:
        keep_h = max(64, int(im.height * (1.0 - min(0.35, crop_bottom_ratio))))
        im = im.crop((0, 0, im.width, keep_h))
    src_ratio = im.width / max(1, im.height)
    dst_ratio = bw / max(1, bh)
    if src_ratio > dst_ratio:
        new_h = bh
        new_w = int(bh * src_ratio)
    else:
        new_w = bw
        new_h = int(bw / src_ratio)
    im = im.resize((new_w, new_h), Image.Resampling.LANCZOS)
    cx = (new_w - bw) // 2
    cy = int((new_h - bh) * 0.38)
    cropped = im.crop((cx, cy, cx + bw, cy + bh))

    mask = Image.new("L", (bw, bh), 0)
    md = ImageDraw.Draw(mask)
    md.rounded_rectangle([(0, 0), (bw - 1, bh - 1)], radius=radius, fill=255)
    bg.paste(cropped, (x0, y0), mask)

    if border_color:
        ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        od = ImageDraw.Draw(ov)
        od.rounded_rectangle([(x0, y0), (x1, y1)], radius=radius, outline=border_color, width=5)
        bg.alpha_composite(ov)


def split_balanced_subtitle(subtitle: str, max_single: int = 33) -> list[str]:
    text = subtitle.strip()
    if len(text) <= max_single:
        return [text]
    mid = len(text) // 2
    best_idx = -1
    best_dist = 999
    for idx, ch in enumerate(text):
        if ch in "，。、！？：；" and 8 <= idx <= len(text) - 6:
            dist = abs(idx - mid)
            if dist < best_dist:
                best_dist = dist
                best_idx = idx + 1
    if best_idx > 0:
        return [text[:best_idx].strip(), text[best_idx:].strip()]
    return [text[:mid].strip(), text[mid:].strip()]


def draw_subtitle_bar(img: Image.Image, subtitle: str):
    if not subtitle:
        return
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    f_sub = load_font(["msyhbd.ttc", "simhei.ttf"], 29)
    lines = split_balanced_subtitle(subtitle, max_single=34)[:2]
    bar_h = 44 + len(lines) * 40
    y0 = H - bar_h - 22
    d.rounded_rectangle([(56, y0), (W - 56, H - 18)], radius=18, fill=(8, 15, 35, 215), outline=(253, 224, 71, 175), width=2)
    cy = y0 + 21
    for ln in lines:
        bbox = d.textbbox((0, 0), ln, font=f_sub)
        tw = bbox[2] - bbox[0]
        tx = (W - tw) // 2
        d.text((tx + 2, cy + 2), ln, font=f_sub, fill=(0, 0, 0, 220))
        d.text((tx, cy), ln, font=f_sub, fill=(255, 251, 214, 255))
        cy += 40
    img.alpha_composite(ov)


def render_profile_slide(slide: dict, portrait_path: Path | None, out_png: Path, theme: dict):
    """渲染人物档案分镜（左侧原片人物剧照，右侧华文行楷大名号 + 幽默人设标签卡）。"""
    c_top = tuple(theme.get("bgTop", [12, 26, 62]))
    c_bot = tuple(theme.get("bgBottom", [25, 16, 54]))
    img = make_gradient_bg(c_top, c_bot)

    # 柔和原片背景氛围
    if portrait_path and portrait_path.exists():
        blur_bg = Image.open(portrait_path).convert("RGBA").resize((W, H), Image.Resampling.LANCZOS).filter(ImageFilter.GaussianBlur(26))
        dark = Image.new("RGBA", (W, H), (8, 14, 34, 178))
        img = Image.alpha_composite(blur_bg, dark)

    if portrait_path and portrait_path.exists():
        paste_cover(img, portrait_path, (62, 68, 560, 548), radius=26, crop_bottom_ratio=0.19)

    d = ImageDraw.Draw(img)
    f_badge = load_font(["msyhbd.ttc", "simhei.ttf"], 24)
    poet_name = slide.get("poetName", "")
    f_hero = load_font_for_text(["STXINGKA.TTF", "STKAITI.TTF", "msyhbd.ttc"], 86, poet_name)
    f_sub = load_font(["msyhbd.ttc", "simhei.ttf"], 32)
    f_tag = load_font(["msyhbd.ttc", "simhei.ttf"], 25)
    f_body = load_font(["msyh.ttc", "simhei.ttf"], 28)

    rx = 602
    # 顶部徽章（自适应文字宽度，避免右侧溢出）
    badge_txt = slide.get("badge", "《唐宋好声音》人物档案")
    bb = d.textbbox((0, 0), badge_txt, font=f_badge)
    badge_w = max(260, (bb[2] - bb[0]) + 44)
    d.rounded_rectangle([(rx, 72), (min(W - 50, rx + badge_w), 118)], radius=22, fill=(234, 88, 12, 235))
    d.text((rx + 20, 81), badge_txt, font=f_badge, fill=(255, 255, 255, 255))

    # 大号行楷姓名 + 副标题
    d.text((rx, 134), slide.get("poetName", ""), font=f_hero, fill=(253, 224, 71, 255))
    d.text((rx + 4, 232), slide.get("poetTitle", ""), font=f_sub, fill=(186, 230, 253, 255))

    # 3 个幽默人设标签胶囊
    ty = 294
    for tag in slide.get("tags", [])[:3]:
        d.rounded_rectangle([(rx, ty), (W - 60, ty + 52)], radius=14, fill=(15, 23, 42, 200), outline=(125, 211, 252, 180), width=2)
        d.text((rx + 18, ty + 11), tag, font=f_tag, fill=(255, 255, 255, 255))
        ty += 64

    # 歌里的高燃金句
    quote = slide.get("rapQuote", "")
    if quote:
        d.text((rx, ty + 8), quote, font=f_body, fill=(254, 240, 138, 255))

    draw_subtitle_bar(img, slide.get("subtitle", ""))
    img.convert("RGB").save(out_png, format="PNG")


def render_poem_slide(slide: dict, bg_img_path: Path | None, portrait_path: Path | None, out_png: Path, theme: dict):
    """渲染作品精读与幽默讲解分镜（山水诗画底图 + 楷体超大金字诗句 + 金句标红 + 字幕条）。"""
    c_top = tuple(theme.get("bgTop", [12, 26, 62]))
    c_bot = tuple(theme.get("bgBottom", [25, 16, 54]))
    img = make_gradient_bg(c_top, c_bot)

    if bg_img_path and bg_img_path.exists():
        bg = Image.open(bg_img_path).convert("RGBA").resize((W, H), Image.Resampling.LANCZOS)
        dark = Image.new("RGBA", (W, H), (8, 16, 36, 152))
        img = Image.alpha_composite(bg, dark)

    # 左上角小圆框放入原片诗人形象呼应旋律人物（自动裁除底部字幕带）
    if portrait_path and portrait_path.exists():
        paste_cover(img, portrait_path, (54, 48, 214, 208), radius=24, border_color=(253, 224, 71, 240), crop_bottom_ratio=0.20)

    d = ImageDraw.Draw(img)
    f_badge = load_font(["msyhbd.ttc", "simhei.ttf"], 24)
    f_title = load_font(["STXINGKA.TTF", "STKAITI.TTF", "msyhbd.ttc"], 58)
    f_meta = load_font(["msyh.ttc", "simhei.ttf"], 24)
    f_poem = load_font(["STKAITI.TTF", "simkai.ttf", "msyhbd.ttc"], 52)
    f_note = load_font(["msyhbd.ttc", "simhei.ttf"], 26)

    tx = 244 if (portrait_path and portrait_path.exists()) else 76
    badge_txt = slide.get("badge", "旋律里的经典名篇")
    bb = d.textbbox((0, 0), badge_txt, font=f_badge)
    badge_w = max(260, (bb[2] - bb[0]) + 40)
    d.rounded_rectangle([(tx, 52), (min(W - 50, tx + badge_w), 94)], radius=18, fill=(37, 99, 235, 225))
    d.text((tx + 18, 59), badge_txt, font=f_badge, fill=(255, 255, 255, 255))

    title_txt = slide.get("poemTitle", "")
    max_title_w = W - tx - 56
    title_size = 58
    f_title_fit = f_title
    while title_size >= 34:
        f_title_fit = load_font_for_text(["STXINGKA.TTF", "STKAITI.TTF", "msyhbd.ttc"], title_size, title_txt)
        tb = d.textbbox((0, 0), title_txt, font=f_title_fit)
        if (tb[2] - tb[0]) <= max_title_w:
            break
        title_size -= 4
    d.text((tx, 108), title_txt, font=f_title_fit, fill=(255, 253, 231, 255))
    d.text((tx + 4, 174), slide.get("poemMeta", ""), font=f_meta, fill=(186, 230, 253, 255))

    # 中央诗句卡片
    card = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    cd = ImageDraw.Draw(card)
    cd.rounded_rectangle([(72, 228), (W - 72, 548)], radius=22, fill=(9, 18, 42, 198), outline=(253, 224, 71, 165), width=2)
    img.alpha_composite(card)

    d = ImageDraw.Draw(img)
    lines = slide.get("lines", [])
    highlight_lines = set(slide.get("highlightIndices", []))
    if len(lines) <= 3:
        y, step = 258, 72
    elif len(lines) == 4:
        y, step = 240, 60
    else:
        y, step = 236, 52
    for idx, line in enumerate(lines[:5]):
        color = (253, 224, 71, 255) if (not highlight_lines or idx in highlight_lines) else (226, 232, 240, 235)
        f_line = load_font_for_text(["STKAITI.TTF", "simkai.ttf", "msyhbd.ttc"], 52 if len(lines) <= 4 else 46, line)
        bbox = d.textbbox((0, 0), line, font=f_line)
        lw = bbox[2] - bbox[0]
        lx = (W - lw) // 2
        d.text((lx + 2, y + 2), line, font=f_line, fill=(0, 0, 0, 210))
        d.text((lx, y), line, font=f_line, fill=color)
        y += step

    tip = slide.get("highlightNote", "")
    if tip:
        bbox = d.textbbox((0, 0), tip, font=f_note)
        tw = bbox[2] - bbox[0]
        d.text(((W - tw) // 2, 502), tip, font=f_note, fill=(125, 211, 252, 255))

    draw_subtitle_bar(img, slide.get("subtitle", ""))
    img.convert("RGB").save(out_png, format="PNG")


def render_recite_slide(
    slide: dict,
    bg_img_path: Path | None,
    portrait_path: Path | None,
    out_png: Path,
    theme: dict,
    active_idx: int = -1,
    phase: str = "intro",
):
    """渲染慢速带停顿领读分镜：支持逐句高亮 + '老师领读 / 轮到你大声跟读' 状态切换。"""
    c_top = tuple(theme.get("bgTop", [12, 26, 62]))
    c_bot = tuple(theme.get("bgBottom", [25, 16, 54]))
    img = make_gradient_bg(c_top, c_bot)

    if bg_img_path and bg_img_path.exists():
        bg = Image.open(bg_img_path).convert("RGBA").resize((W, H), Image.Resampling.LANCZOS)
        dark = Image.new("RGBA", (W, H), (7, 15, 34, 158))
        img = Image.alpha_composite(bg, dark)

    if portrait_path and portrait_path.exists():
        paste_cover(
            img,
            portrait_path,
            (54, 44, 206, 196),
            radius=24,
            border_color=(253, 224, 71, 240),
            crop_bottom_ratio=0.20,
        )

    d = ImageDraw.Draw(img)
    f_badge = load_font(["msyhbd.ttc", "simhei.ttf"], 24)
    f_meta = load_font(["msyh.ttc", "simhei.ttf"], 24)
    f_poem = load_font(["STKAITI.TTF", "simkai.ttf", "msyhbd.ttc"], 56)
    f_cue = load_font(["msyhbd.ttc", "simhei.ttf"], 28)

    tx = 236 if (portrait_path and portrait_path.exists()) else 76
    badge_txt = slide.get("badge", "跟读时刻 · 听一句，大声跟读一句！")
    bb = d.textbbox((0, 0), badge_txt, font=f_badge)
    badge_w = max(300, (bb[2] - bb[0]) + 42)
    badge_fill = (16, 185, 129, 235) if phase == "repeat" else (234, 88, 12, 235)
    d.rounded_rectangle([(tx, 48), (min(W - 50, tx + badge_w), 90)], radius=18, fill=badge_fill)
    d.text((tx + 18, 55), badge_txt, font=f_badge, fill=(255, 255, 255, 255))

    title_txt = slide.get("poemTitle", "")
    max_title_w = W - tx - 56
    title_size = 56
    f_title_fit = load_font_for_text(["STXINGKA.TTF", "STKAITI.TTF", "msyhbd.ttc"], title_size, title_txt)
    while title_size >= 34:
        f_title_fit = load_font_for_text(["STXINGKA.TTF", "STKAITI.TTF", "msyhbd.ttc"], title_size, title_txt)
        tb = d.textbbox((0, 0), title_txt, font=f_title_fit)
        if (tb[2] - tb[0]) <= max_title_w:
            break
        title_size -= 4
    title_color = (253, 224, 71, 255) if phase == "intro" else (255, 253, 231, 255)
    d.text((tx, 102), title_txt, font=f_title_fit, fill=title_color)
    d.text((tx + 4, 168), slide.get("poemMeta", ""), font=f_meta, fill=(186, 230, 253, 255))

    # 中央大诗卡
    card = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    cd = ImageDraw.Draw(card)
    card_border = (52, 211, 153, 230) if phase == "repeat" else (253, 224, 71, 195)
    cd.rounded_rectangle([(72, 216), (W - 72, 588)], radius=24, fill=(8, 17, 40, 208), outline=card_border, width=3)

    lines = slide.get("reciteLines", [])
    n_lines = max(1, min(len(lines), 6))
    step = 80 if n_lines <= 4 else 64
    start_y = 248 if n_lines <= 4 else 234

    for li, item in enumerate(lines[:6]):
        disp = item.get("display", "") if isinstance(item, dict) else str(item)
        ly = start_y + li * step
        is_cur = li == active_idx
        if is_cur:
            f_line_box = load_font_for_text(["STKAITI.TTF", "simkai.ttf", "msyhbd.ttc"], 56 if n_lines <= 4 else 46, disp)
            tb = cd.textbbox((0, ly), disp, font=f_line_box)
            box_top = tb[1] - 12
            box_bot = tb[3] + 14
            row_fill = (6, 95, 70, 175) if phase == "repeat" else (30, 64, 175, 165)
            row_outline = (110, 231, 183, 240) if phase == "repeat" else (253, 224, 71, 235)
            cd.rounded_rectangle([(118, box_top), (W - 118, box_bot)], radius=16, fill=row_fill, outline=row_outline, width=3)

    img.alpha_composite(card)
    d = ImageDraw.Draw(img)

    for li, item in enumerate(lines[:6]):
        disp = item.get("display", "") if isinstance(item, dict) else str(item)
        ly = start_y + li * step
        is_cur = li == active_idx
        f_line = load_font_for_text(["STKAITI.TTF", "simkai.ttf", "msyhbd.ttc"], 56 if n_lines <= 4 else 46, disp)
        bbox = d.textbbox((0, 0), disp, font=f_line)
        lw = bbox[2] - bbox[0]
        lx = (W - lw) // 2
        if is_cur:
            prefix = ">> " if phase == "repeat" else "★ "
            text_color = (167, 243, 208, 255) if phase == "repeat" else (253, 224, 71, 255)
            full_line = f"{prefix}{disp}"
            fb = d.textbbox((0, 0), full_line, font=f_line)
            fx = (W - (fb[2] - fb[0])) // 2
            d.text((fx + 2, ly + 2), full_line, font=f_line, fill=(0, 0, 0, 225))
            d.text((fx, ly), full_line, font=f_line, fill=text_color)
        else:
            dim_color = (226, 232, 240, 230) if phase == "intro" else (186, 200, 222, 165)
            d.text((lx + 2, ly + 2), disp, font=f_line, fill=(0, 0, 0, 190))
            d.text((lx, ly), disp, font=f_line, fill=dim_color)

    # 底部状态提示胶囊（清晰区分：准备 / 老师慢读 / 轮到小朋友大声跟读）
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    od = ImageDraw.Draw(ov)
    if phase == "intro":
        cue_txt = slide.get("introBanner", "准备好了吗？听完老师读一句，轮到你大声跟读！")
        cue_bg = (15, 23, 42, 220)
        cue_bd = (253, 224, 71, 200)
        cue_fg = (255, 251, 214, 255)
    elif phase == "read":
        cue_txt = f"【老师慢速领读 · 第 {active_idx + 1} 句】认真听清节奏和读音..."
        cue_bg = (30, 58, 138, 230)
        cue_bd = (147, 197, 253, 225)
        cue_fg = (255, 255, 255, 255)
    else:
        cue_txt = f"【轮到你啦！请大声跟读第 {active_idx + 1} 句】"
        cue_bg = (6, 95, 70, 238)
        cue_bd = (110, 231, 183, 245)
        cue_fg = (236, 253, 245, 255)

    od.rounded_rectangle([(86, H - 98), (W - 86, H - 26)], radius=20, fill=cue_bg, outline=cue_bd, width=3)
    cb = od.textbbox((0, 0), cue_txt, font=f_cue)
    cx = (W - (cb[2] - cb[0])) // 2
    od.text((cx + 2, H - 79), cue_txt, font=f_cue, fill=(0, 0, 0, 200))
    od.text((cx, H - 81), cue_txt, font=f_cue, fill=cue_fg)
    img.alpha_composite(ov)
    img.convert("RGB").save(out_png, format="PNG")


def build_static_step_clip(
    png_path: Path,
    tts_mp3: Path | None,
    bgm_wav: Path | None,
    duration_sec: float,
    out_mp4: Path,
    bgm_vol: float = 0.12,
):
    """生成领读子片段（静态清透画卷，零缩放抖动，确保孩子看清每一个字）。"""
    fps = 24
    vf = f"scale={W}:{H},fps={fps},format=yuv420p"
    if tts_mp3 and tts_mp3.exists():
        if bgm_wav and bgm_wav.exists():
            af = (
                f"[1:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,apad=whole_dur={duration_sec:.2f},volume=1.22[v_voice];"
                f"[2:a]aloop=loop=-1:size=2e+09,atrim=0:{duration_sec:.2f},asetpts=PTS-STARTPTS,"
                f"aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume={bgm_vol:.2f}[v_bgm];"
                "[v_voice][v_bgm]amix=inputs=2:duration=first:dropout_transition=0.2[aout]"
            )
            cmd = [
                "ffmpeg", "-y",
                "-loop", "1", "-i", str(png_path),
                "-i", str(tts_mp3),
                "-i", str(bgm_wav),
                "-filter_complex", f"[0:v]{vf}[vout];{af}",
                "-map", "[vout]", "-map", "[aout]",
                "-t", f"{duration_sec:.2f}",
                "-c:v", "libx264", "-preset", "fast", "-crf", "21", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-ac", "2",
                str(out_mp4),
            ]
        else:
            cmd = [
                "ffmpeg", "-y",
                "-loop", "1", "-i", str(png_path),
                "-i", str(tts_mp3),
                "-vf", vf,
                "-af", f"aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,apad=whole_dur={duration_sec:.2f}",
                "-t", f"{duration_sec:.2f}",
                "-c:v", "libx264", "-preset", "fast", "-crf", "21", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-ac", "2",
                str(out_mp4),
            ]
    else:
        # 孩子跟读停顿气口：极轻柔铺底旋律或柔和静音，绝不干扰孩子开口朗读
        if bgm_wav and bgm_wav.exists():
            af = (
                f"[1:a]aloop=loop=-1:size=2e+09,atrim=0:{duration_sec:.2f},asetpts=PTS-STARTPTS,"
                f"aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume={max(0.06, bgm_vol * 0.75):.2f}[aout]"
            )
            cmd = [
                "ffmpeg", "-y",
                "-loop", "1", "-i", str(png_path),
                "-i", str(bgm_wav),
                "-filter_complex", f"[0:v]{vf}[vout];{af}",
                "-map", "[vout]", "-map", "[aout]",
                "-t", f"{duration_sec:.2f}",
                "-c:v", "libx264", "-preset", "fast", "-crf", "21", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-ac", "2",
                str(out_mp4),
            ]
        else:
            cmd = [
                "ffmpeg", "-y",
                "-loop", "1", "-i", str(png_path),
                "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo",
                "-vf", vf,
                "-t", f"{duration_sec:.2f}",
                "-c:v", "libx264", "-preset", "fast", "-crf", "21", "-pix_fmt", "yuv420p",
                "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-ac", "2",
                str(out_mp4),
            ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


async def synth_recite_tts(slide: dict, work_dir: Path, idx: int, default_voice: str, skip_existing: bool = True):
    """合成领读分镜的引导语 + 逐句慢速标准正音配音。"""
    r_voice = slide.get("reciteVoice", "zh-CN-XiaoxiaoNeural") or default_voice
    r_rate = slide.get("reciteRate", "-12%")

    intro_text = slide.get("introText", "")
    if intro_text:
        p0 = work_dir / f"tts_{idx:02d}_00.mp3"
        if not (skip_existing and p0.exists() and p0.stat().st_size > 800):
            dur = await synth_tts(intro_text, p0, voice=r_voice, rate=slide.get("introRate", "-4%"))
            print(f"[TTS OK] {p0.name}: {dur:.2f}s")
        else:
            print(f"[TTS CACHED] {p0.name}: {ffprobe_duration(p0):.2f}s")

    for li, item in enumerate(slide.get("reciteLines", []), start=1):
        speak_txt = item.get("speak", item.get("display", "")) if isinstance(item, dict) else str(item)
        pl = work_dir / f"tts_{idx:02d}_{li:02d}.mp3"
        if not (skip_existing and pl.exists() and pl.stat().st_size > 800):
            dur = await synth_tts(speak_txt, pl, voice=r_voice, rate=r_rate)
            print(f"[TTS OK] {pl.name}: {dur:.2f}s")
        else:
            print(f"[TTS CACHED] {pl.name}: {ffprobe_duration(pl):.2f}s")


async def build_recite_segment(
    slide: dict,
    work_dir: Path,
    idx: int,
    bg_img: Path | None,
    slide_portrait: Path | None,
    bgm_wav: Path | None,
    theme: dict,
    default_voice: str,
    reuse_tts: bool,
    out_mp4: Path,
):
    """构建逐句高亮 + 老师慢读 + 孩子停顿跟读的完整领读视频段。"""
    if not reuse_tts:
        await synth_recite_tts(slide, work_dir, idx, default_voice, skip_existing=True)

    pause_sec = float(slide.get("pauseSec", 1.65))
    sub_clips: list[Path] = []

    # 引导语 + 全诗静览
    intro_mp3 = work_dir / f"tts_{idx:02d}_00.mp3"
    if intro_mp3.exists() and intro_mp3.stat().st_size > 800:
        intro_png = work_dir / f"slide_{idx:02d}_00_intro.png"
        render_recite_slide(slide, bg_img, slide_portrait, intro_png, theme, active_idx=-1, phase="intro")
        intro_dur = ffprobe_duration(intro_mp3) + 0.35
        clip0 = work_dir / f"seg_{idx:02d}_00_intro.mp4"
        build_static_step_clip(intro_png, intro_mp3, bgm_wav, intro_dur, clip0, bgm_vol=0.11)
        sub_clips.append(clip0)

    # 逐句：老师慢速领读 -> 绿卡亮起留气口让孩子大声跟读
    for li, item in enumerate(slide.get("reciteLines", []), start=1):
        line_mp3 = work_dir / f"tts_{idx:02d}_{li:02d}.mp3"
        if not (line_mp3.exists() and line_mp3.stat().st_size > 800):
            raise RuntimeError(f"缺少领读音频: {line_mp3}")
        line_dur = ffprobe_duration(line_mp3) + 0.16

        read_png = work_dir / f"slide_{idx:02d}_{li:02d}_read.png"
        render_recite_slide(slide, bg_img, slide_portrait, read_png, theme, active_idx=li - 1, phase="read")
        clip_r = work_dir / f"seg_{idx:02d}_{li:02d}_read.mp4"
        build_static_step_clip(read_png, line_mp3, bgm_wav, line_dur, clip_r, bgm_vol=0.10)
        sub_clips.append(clip_r)

        rep_pause = float(item.get("pauseSec", pause_sec)) if isinstance(item, dict) else pause_sec
        rep_png = work_dir / f"slide_{idx:02d}_{li:02d}_repeat.png"
        render_recite_slide(slide, bg_img, slide_portrait, rep_png, theme, active_idx=li - 1, phase="repeat")
        clip_p = work_dir / f"seg_{idx:02d}_{li:02d}_repeat.mp4"
        build_static_step_clip(rep_png, None, bgm_wav, rep_pause, clip_p, bgm_vol=0.09)
        sub_clips.append(clip_p)

    # 拼接全部领读子片段为一个完整 segment
    inputs = []
    fparts = []
    refs = []
    for i, sc in enumerate(sub_clips):
        inputs.extend(["-i", str(sc)])
        fparts.append(f"[{i}:v]fps=24,format=yuv420p[v{i}]")
        fparts.append(f"[{i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[a{i}]")
        refs.append(f"[v{i}][a{i}]")
    fparts.append(f"{''.join(refs)}concat=n={len(sub_clips)}:v=1:a=1[vcat][acat]")
    cmd = [
        "ffmpeg", "-y",
        *inputs,
        "-filter_complex", ";".join(fparts),
        "-map", "[vcat]", "-map", "[acat]",
        "-c:v", "libx264", "-preset", "fast", "-crf", "21", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-ac", "2",
        str(out_mp4),
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def build_narrated_segment(
    png_path: Path,
    tts_mp3: Path,
    bgm_wav: Path | None,
    duration_sec: float,
    out_mp4: Path,
    zoom_in: bool = True,
):
    """将单张 1280x720 电影卡片加上柔和 Ken Burns 运镜，并与配音+低音铺底原曲混音。"""
    fps = 24
    total_frames = max(24, int(math.ceil(duration_sec * fps)))
    if zoom_in:
        z_expr = f"1+0.055*on/{total_frames}"
    else:
        z_expr = f"1.055-0.055*on/{total_frames}"

    vf = (
        f"scale=1600:900,"
        f"zoompan=z='{z_expr}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={total_frames}:s={W}x{H}:fps={fps},"
        f"fade=t=in:st=0:d=0.25,fade=t=out:st={max(0.2, duration_sec - 0.25):.2f}:d=0.25,format=yuv420p"
    )

    if bgm_wav and bgm_wav.exists():
        af = (
            "[1:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=1.18[v_voice];"
            f"[2:a]aloop=loop=-1:size=2e+09,atrim=0:{duration_sec:.2f},asetpts=PTS-STARTPTS,"
            "aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=0.14[v_bgm];"
            "[v_voice][v_bgm]amix=inputs=2:duration=first:dropout_transition=0.4[aout]"
        )
        cmd = [
            "ffmpeg", "-y",
            "-loop", "1", "-i", str(png_path),
            "-i", str(tts_mp3),
            "-i", str(bgm_wav),
            "-filter_complex", f"[0:v]{vf}[vout];{af}",
            "-map", "[vout]", "-map", "[aout]",
            "-t", f"{duration_sec:.2f}",
            "-c:v", "libx264", "-preset", "fast", "-crf", "22", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-ac", "2",
            str(out_mp4),
        ]
    else:
        cmd = [
            "ffmpeg", "-y",
            "-loop", "1", "-i", str(png_path),
            "-i", str(tts_mp3),
            "-vf", vf,
            "-af", "aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo",
            "-t", f"{duration_sec:.2f}",
            "-c:v", "libx264", "-preset", "fast", "-crf", "22", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "128k", "-ar", "48000", "-ac", "2",
            str(out_mp4),
        ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def concat_segments(segment_paths: list[Path], output_mp4: Path, crf: int = 24):
    output_mp4.parent.mkdir(parents=True, exist_ok=True)
    inputs = []
    fparts = []
    refs = []
    for i, seg in enumerate(segment_paths):
        inputs.extend(["-i", str(seg)])
        fparts.append(f"[{i}:v]fps=24,format=yuv420p[v{i}]")
        fparts.append(f"[{i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo[a{i}]")
        refs.append(f"[v{i}][a{i}]")
    fparts.append(f"{''.join(refs)}concat=n={len(segment_paths)}:v=1:a=1[vcat][acat]")
    fparts.append("[acat]loudnorm=I=-16:TP=-1.5:LRA=11[aout]")

    cmd = [
        "ffmpeg", "-y",
        *inputs,
        "-filter_complex", ";".join(fparts),
        "-map", "[vcat]", "-map", "[aout]",
        "-c:v", "libx264", "-profile:v", "high", "-level", "4.0",
        "-pix_fmt", "yuv420p", "-crf", str(crf),
        "-maxrate", "1200k", "-bufsize", "2400k", "-preset", "medium",
        "-c:a", "aac", "-b:a", "112k", "-ar", "48000", "-ac", "2",
        "-movflags", "+faststart",
        str(output_mp4),
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


async def build_poet_video(
    spec_path: Path,
    source_video: Path | None,
    output_mp4: Path,
    tts_only: bool = False,
    reuse_tts: bool = False,
    tail_spec_path: Path | None = None,
):
    spec = json.loads(spec_path.read_text(encoding="utf-8"))
    slides = list(spec.get("slides", []))
    if tail_spec_path and tail_spec_path.exists():
        tail_data = json.loads(tail_spec_path.read_text(encoding="utf-8"))
        slides.extend(tail_data.get("slides", []) if isinstance(tail_data, dict) else tail_data)

    poet_id = spec["poetId"]
    voice = spec.get("voice", "zh-CN-YunjianNeural")
    rate = spec.get("rate", "+6%")
    theme = spec.get("theme", {})

    work_dir = ROOT / "raw_assets" / "tangsong_build_tmp" / poet_id
    if not reuse_tts and not tts_only and work_dir.exists():
        shutil.rmtree(work_dir)
    work_dir.mkdir(parents=True, exist_ok=True)

    if tts_only:
        for idx, slide in enumerate(slides, start=1):
            if slide.get("kind") == "recite":
                await synth_recite_tts(slide, work_dir, idx, voice, skip_existing=True)
            else:
                tts_mp3 = work_dir / f"tts_{idx:02d}.mp3"
                if tts_mp3.exists() and tts_mp3.stat().st_size > 800:
                    print(f"[TTS CACHED] {tts_mp3.name}: {ffprobe_duration(tts_mp3):.2f}s")
                else:
                    s_voice = slide.get("voice", voice)
                    s_rate = slide.get("rate", rate)
                    dur = await synth_tts(slide["narration"], tts_mp3, voice=s_voice, rate=s_rate)
                    print(f"[TTS OK] {tts_mp3.name}: {dur:.2f}s")
        return

    segments: list[Path] = []
    portrait_path: Path | None = None
    bgm_wav: Path | None = None

    # 1. 从原视频抽取人物剧照、原声开场高光与铺底旋律
    if source_video and source_video.exists():
        if "portraitSec" in spec:
            portrait_path = extract_frame(source_video, float(spec["portraitSec"]), work_dir / "portrait.png")
        if spec.get("bgmClip"):
            bgm_wav = extract_bgm_audio(
                source_video,
                float(spec["bgmClip"]["start"]),
                float(spec["bgmClip"]["duration"]),
                work_dir / "bgm.wav",
            )
        if spec.get("introClip"):
            intro_mp4 = work_dir / "seg_00_intro.mp4"
            cut_source_clip(
                source_video,
                float(spec["introClip"]["start"]),
                float(spec["introClip"]["duration"]),
                intro_mp4,
            )
            segments.append(intro_mp4)
    elif spec.get("fallbackPortrait"):
        fp = ROOT / spec["fallbackPortrait"]
        if fp.exists():
            portrait_path = fp

    # 2. 逐镜生成配音 + 电影级图文卡 + 运镜/领读视频段
    for idx, slide in enumerate(slides, start=1):
        slide_portrait = portrait_path
        if source_video and source_video.exists() and "frameSec" in slide:
            slide_portrait = extract_frame(source_video, float(slide["frameSec"]), work_dir / f"frame_{idx:02d}.png")

        seg_mp4 = work_dir / f"seg_{idx:02d}.mp4"
        if slide.get("kind") == "recite":
            bg_img = (ROOT / slide["bgImage"]) if slide.get("bgImage") else None
            await build_recite_segment(
                slide,
                work_dir,
                idx,
                bg_img,
                slide_portrait,
                bgm_wav,
                theme,
                voice,
                reuse_tts,
                seg_mp4,
            )
            segments.append(seg_mp4)
            continue

        tts_mp3 = work_dir / f"tts_{idx:02d}.mp3"
        if reuse_tts and tts_mp3.exists() and tts_mp3.stat().st_size > 800:
            dur = ffprobe_duration(tts_mp3)
        else:
            s_voice = slide.get("voice", voice)
            s_rate = slide.get("rate", rate)
            dur = await synth_tts(slide["narration"], tts_mp3, voice=s_voice, rate=s_rate)
        seg_dur = dur + float(slide.get("padSec", 0.45))

        card_png = work_dir / f"slide_{idx:02d}.png"
        if slide.get("kind") == "profile":
            render_profile_slide(slide, slide_portrait, card_png, theme)
        else:
            bg_img = (ROOT / slide["bgImage"]) if slide.get("bgImage") else None
            render_poem_slide(slide, bg_img, slide_portrait, card_png, theme)

        build_narrated_segment(
            card_png,
            tts_mp3,
            bgm_wav,
            seg_dur,
            seg_mp4,
            zoom_in=(idx % 2 == 1),
        )
        segments.append(seg_mp4)

    # 3. 结尾原声旋律高潮收尾（可选）
    if source_video and source_video.exists() and spec.get("outroClip"):
        outro_mp4 = work_dir / "seg_99_outro.mp4"
        cut_source_clip(
            source_video,
            float(spec["outroClip"]["start"]),
            float(spec["outroClip"]["duration"]),
            outro_mp4,
        )
        segments.append(outro_mp4)

    if not segments:
        raise RuntimeError("没有任何可拼接的视频片段")

    concat_segments(segments, output_mp4, crf=24)
    total_dur = ffprobe_duration(output_mp4)
    size_mb = output_mp4.stat().st_size / 1024 / 1024
    print(f"[OK] 诗人精讲视频生成完成：{output_mp4}")
    print(f"     时长：{total_dur:.1f} 秒 | 体积：{size_mb:.2f} MB | 分段数：{len(segments)}")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--spec", required=True, help="诗人主体分镜 JSON 路径")
    parser.add_argument("--tail-spec", default="", help="可选：分龄可插拔尾章 JSON 路径（讲画面+领读）")
    parser.add_argument("--source", default="", help="《唐宋好声音》原视频 MP4 路径")
    parser.add_argument("--output", default="", help="输出 MP4 路径（默认 assets/video/tangsong/<poetId>.mp4）")
    parser.add_argument("--tts-only", action="store_true", help="仅联网增量合成中文配音 MP3")
    parser.add_argument("--reuse-tts", action="store_true", help="复用已合成配音，纯离线渲染并混剪")
    args = parser.parse_args()

    spec_path = Path(args.spec)
    spec_data = json.loads(spec_path.read_text(encoding="utf-8"))
    out_path = Path(args.output) if args.output else (ROOT / "assets" / "video" / "tangsong" / f"{spec_data['poetId']}.mp4")
    src_path = Path(args.source) if args.source else None
    tail_path = Path(args.tail_spec) if args.tail_spec else None
    asyncio.run(
        build_poet_video(
            spec_path,
            src_path,
            out_path,
            tts_only=args.tts_only,
            reuse_tts=args.reuse_tts,
            tail_spec_path=tail_path,
        )
    )


if __name__ == "__main__":
    main()
