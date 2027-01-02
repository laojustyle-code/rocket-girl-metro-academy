#!/usr/bin/env python3
"""
合成「完成第三单元最后一题自动弹出的《大都会 × 小鸟世界》跨界引导短片动画」
输出：assets/video/episodes/bird_portal_teaser.mp4 (1280x720, 24fps, ~14.5秒, 平板秒开)
"""
import math
import subprocess
import sys
import wave
import struct
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
FONTS_DIR = Path(r"C:\Windows\Fonts")
W, H = 1280, 720


def load_font(names: list[str], size: int) -> ImageFont.FreeTypeFont:
    for n in names:
        p = FONTS_DIR / n
        if p.exists():
            try:
                return ImageFont.truetype(str(p), size=size)
            except Exception:
                pass
    return ImageFont.load_default()


def cover_resize(src_path: Path) -> Image.Image:
    im = Image.open(src_path).convert("RGBA")
    sr = im.width / max(1, im.height)
    dr = W / H
    if sr > dr:
        nh = H
        nw = int(H * sr)
    else:
        nw = W
        nh = int(W / sr)
    im = im.resize((nw, nh), Image.Resampling.LANCZOS)
    cx = (nw - W) // 2
    cy = (nh - H) // 2
    return im.crop((cx, cy, cx + W, cy + H))


def render_shot_card(src_path: Path, out_png: Path, badge: str, headline: str, subline: str, accent=(253, 224, 71)):
    img = cover_resize(src_path)
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)

    # 电影级上下暗角渐层条
    for y in range(0, 120):
        a = int(165 * (1 - y / 120))
        d.line([(0, y), (W, y)], fill=(5, 10, 25, a))
    for y in range(H - 210, H):
        a = int(218 * ((y - (H - 210)) / 210))
        d.line([(0, y), (W, y)], fill=(5, 10, 25, a))

    f_badge = load_font(["msyhbd.ttc", "simhei.ttf"], 26)
    f_head = load_font(["STXINGKA.TTF", "msyhbd.ttc", "simhei.ttf"], 58)
    f_sub = load_font(["msyhbd.ttc", "simhei.ttf"], 28)

    # 顶部警报/跨界徽章
    bw = d.textbbox((0, 0), badge, font=f_badge)[2] + 44
    d.rounded_rectangle([(44, 30), (44 + bw, 76)], radius=22, fill=(220, 38, 38, 232), outline=(253, 224, 71, 240), width=2)
    d.text((66, 38), badge, font=f_badge, fill=(255, 253, 231, 255))

    # 底部电影主标题与引导台词
    hb = d.textbbox((0, 0), headline, font=f_head)
    hx = (W - (hb[2] - hb[0])) // 2
    hy = H - 156
    d.text((hx + 3, hy + 3), headline, font=f_head, fill=(0, 0, 0, 235))
    d.text((hx, hy), headline, font=f_head, fill=(*accent, 255))

    sb = d.textbbox((0, 0), subline, font=f_sub)
    sx = (W - (sb[2] - sb[0])) // 2
    sy = H - 78
    d.rounded_rectangle([(sx - 24, sy - 8), (sx + (sb[2] - sb[0]) + 24, sy + 44)], radius=16, fill=(10, 20, 45, 200), outline=(125, 211, 252, 185), width=2)
    d.text((sx, sy), subline, font=f_sub, fill=(255, 255, 255, 255))

    Image.alpha_composite(img, ov).convert("RGB").save(out_png, format="PNG")


def generate_epic_bgm_wav(out_wav: Path, duration_sec: float = 14.8):
    """纯离线合成史诗感英雄脉冲节奏低音 + 热血五声激励和弦铺底 BGM。"""
    sr = 48000
    n = int(sr * duration_sec)
    freqs = [261.63, 329.63, 392.00, 523.25]  # C大调英雄进行
    with wave.open(str(out_wav), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        frames = bytearray()
        for i in range(n):
            t = i / sr
            beat = (t * 2.4) % 1.0
            # 低音脉冲鼓
            kick = math.sin(2 * math.pi * (120 * math.exp(-beat * 14)) * beat) * math.exp(-beat * 8) * 0.28
            # 史诗铺底和弦
            bar_idx = int(t / 2.5) % 4
            root = [130.81, 146.83, 164.81, 196.00][bar_idx]
            pad = (
                math.sin(2 * math.pi * root * t) * 0.14
                + math.sin(2 * math.pi * root * 1.5 * t) * 0.09
                + math.sin(2 * math.pi * freqs[int(t * 4.8) % len(freqs)] * t) * math.exp(-((t * 4.8) % 1.0) * 6) * 0.08
            )
            env = min(1.0, t / 0.6) * min(1.0, max(0.0, (duration_sec - t) / 0.8))
            val = max(-0.92, min(0.92, (kick + pad) * env * 0.65))
            s16 = int(val * 32767)
            frames.extend(struct.pack("<hh", s16, s16))
        wf.writeframes(frames)


def build_clip(png_path: Path, dur: float, out_mp4: Path, mode: str = "zoom_in"):
    fps = 24
    frames = int(math.ceil(dur * fps))
    if mode == "zoom_in":
        z = f"1+0.11*on/{frames}"
        x = "iw/2-(iw/zoom/2)"
        y = "ih/2-(ih/zoom/2)"
    elif mode == "pan_right":
        z = "1.10"
        x = f"(iw-iw/zoom)*on/{frames}"
        y = "ih/2-(ih/zoom/2)"
    else:
        z = f"1.12-0.10*on/{frames}"
        x = "iw/2-(iw/zoom/2)"
        y = "ih/2-(ih/zoom/2)"

    vf = (
        f"scale=1600:900,"
        f"zoompan=z='{z}':x='{x}':y='{y}':d={frames}:s={W}x{H}:fps={fps},"
        f"fade=t=in:st=0:d=0.35,fade=t=out:st={max(0.3, dur - 0.35):.2f}:d=0.35,format=yuv420p"
    )
    cmd = [
        "ffmpeg", "-y",
        "-loop", "1", "-i", str(png_path),
        "-vf", vf,
        "-t", f"{dur:.2f}",
        "-c:v", "libx264", "-preset", "fast", "-crf", "21", "-pix_fmt", "yuv420p",
        str(out_mp4),
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def main():
    shot_paths = [
        ROOT / "raw_assets" / "bird_teaser_shot1.png",
        ROOT / "raw_assets" / "bird_teaser_shot2.png",
        ROOT / "raw_assets" / "bird_teaser_shot3.png",
    ]
    for p in shot_paths:
        if not p.exists():
            raise SystemExit(f"缺少分镜图片: {p}")

    tmp = ROOT / "raw_assets" / "bird_teaser_tmp"
    tmp.mkdir(parents=True, exist_ok=True)

    specs = [
        (
            shot_paths[0],
            4.8,
            "zoom_in",
            "★ 第三单元通关彩蛋 · 异世界紧急求救！",
            "时空漩涡开启！小鸟世界遭袭！",
            "机械乌鸦偷走了七彩鸟蛋！神奇小鸟穿越到大都会求救啦！",
            (253, 224, 71),
        ),
        (
            shot_paths[1],
            4.8,
            "pan_right",
            "★ SUPER HALEY × ROXY 紧急集结！",
            "联手小鸟战队 · 合力拉满超级弹弓！",
            "先用怒鸟红开路，遇上硬核难题就破案放更多特种小鸟！",
            (125, 211, 252),
        ),
        (
            shot_paths[2],
            5.0,
            "zoom_out",
            "★ 全新特殊地图 · 小鸟世界已解锁！",
            "出发！轰碎机械堡垒赢取《唐宋好声音》！",
            "点击下方传送门按钮，立刻进入《小鸟世界特殊救援行动》！",
            (253, 224, 71),
        ),
    ]

    clip_files = []
    for i, (src, dur, mode, badge, head, sub, acc) in enumerate(specs, start=1):
        card_png = tmp / f"card_{i}.png"
        render_shot_card(src, card_png, badge, head, sub, acc)
        clip_mp4 = tmp / f"clip_{i}.mp4"
        build_clip(card_png, dur, clip_mp4, mode)
        clip_files.append(clip_mp4)

    bgm_wav = tmp / "bgm.wav"
    generate_epic_bgm_wav(bgm_wav, 14.6)

    # 组合项目已有真实音效与 Roxy 语音
    sfx_alarm = ROOT / "assets" / "audio" / "sfx" / "sfx_alarm.mp3"
    voice_rg = ROOT / "assets" / "audio" / "voice" / "rg_ready.mp3"
    sfx_ult = ROOT / "assets" / "audio" / "sfx" / "sfx_ultimate.mp3"

    inputs = [
        "-i", str(clip_files[0]),
        "-i", str(clip_files[1]),
        "-i", str(clip_files[2]),
        "-i", str(bgm_wav),
    ]
    filter_parts = [
        "[0:v][1:v][2:v]concat=n=3:v=1:a=0[vout]",
        "[3:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=0.85[a0]",
    ]
    mix_labels = ["[a0]"]
    next_idx = 4

    if sfx_alarm.exists():
        inputs.extend(["-i", str(sfx_alarm)])
        filter_parts.append(f"[{next_idx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=0.65,adelay=300|300[a_alarm]")
        mix_labels.append("[a_alarm]")
        next_idx += 1

    if voice_rg.exists():
        inputs.extend(["-i", str(voice_rg)])
        filter_parts.append(f"[{next_idx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=1.25,adelay=5200|5200[a_rg]")
        mix_labels.append("[a_rg]")
        next_idx += 1

    if sfx_ult.exists():
        inputs.extend(["-i", str(sfx_ult)])
        filter_parts.append(f"[{next_idx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,volume=0.95,adelay=9800|9800[a_ult]")
        mix_labels.append("[a_ult]")
        next_idx += 1

    filter_parts.append(f"{''.join(mix_labels)}amix=inputs={len(mix_labels)}:duration=first:dropout_transition=0.4[amix]")
    filter_parts.append("[amix]loudnorm=I=-16:TP=-1.5:LRA=11[aout]")

    out_mp4 = ROOT / "assets" / "video" / "episodes" / "bird_portal_teaser.mp4"
    out_mp4.parent.mkdir(parents=True, exist_ok=True)

    cmd = [
        "ffmpeg", "-y",
        *inputs,
        "-filter_complex", ";".join(filter_parts),
        "-map", "[vout]",
        "-map", "[aout]",
        "-c:v", "libx264", "-profile:v", "high", "-level", "4.0",
        "-pix_fmt", "yuv420p", "-crf", "23",
        "-maxrate", "1300k", "-bufsize", "2600k", "-preset", "medium",
        "-c:a", "aac", "-b:a", "112k", "-ar", "48000", "-ac", "2",
        "-movflags", "+faststart",
        str(out_mp4),
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    size_mb = out_mp4.stat().st_size / 1024 / 1024
    print(f"[OK] 小鸟世界引导短片合成完成：{out_mp4} ({size_mb:.2f} MB)")


if __name__ == "__main__":
    main()
