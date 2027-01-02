#!/usr/bin/env python3
"""
批量合成 6 支 40~50 秒《Super Haley × Roxy × Angry Birds · Season 2》纯英文字幕关卡任务动画短片
- 严格要求：
  1) 每支时长严格落在 40~50 秒
  2) 纯英文字幕（0 个中文字符），美式双角色活泼英语配音（edge-tts: AnaNeural + GuyNeural）
  3) 每支不同关卡内容 + 不同小鸟/蛋仔技能特色
  4) 严守零猪反派，1280x720 24fps H.264 + AAC + faststart
"""
import asyncio
import math
import shutil
import struct
import subprocess
import wave
from pathlib import Path

import edge_tts
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
SHOTS_DIR = ROOT / "raw_assets" / "bird_s2_shots"
OUT_DIR = ROOT / "assets" / "video" / "episodes"
WORK_DIR = ROOT / "raw_assets" / "bird_s2_build_tmp"
FONTS_DIR = Path(r"C:\Windows\Fonts")
W, H = 1280, 720
FPS = 24


def load_font(candidates: list[str], size: int) -> ImageFont.FreeTypeFont:
    for name in candidates:
        p = FONTS_DIR / name
        if p.exists():
            try:
                return ImageFont.truetype(str(p), size=size)
            except Exception:
                pass
    return ImageFont.load_default()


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


def cover_resize(src: Path) -> Image.Image:
    im = Image.open(src).convert("RGBA")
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


def wrap_english_lines(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.FreeTypeFont, max_w: int) -> list[str]:
    words = text.split()
    lines = []
    cur = ""
    for w in words:
        test = w if not cur else f"{cur} {w}"
        bw = draw.textbbox((0, 0), test, font=font)[2]
        if bw <= max_w:
            cur = test
        else:
            if cur:
                lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def render_english_shot(src_img: Path, out_png: Path, badge: str, speaker: str, caption: str, accent=(253, 224, 71)):
    # 断言纯英文（无任何中文字符 U+4E00..U+9FFF）
    for fld in (badge, speaker, caption):
        assert not any("\u4e00" <= ch <= "\u9fff" for ch in fld), f"Non-English char found in: {fld}"

    img = cover_resize(src_img)
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)

    # 电影级上下暗角渐层
    for y in range(0, 108):
        a = int(155 * (1 - y / 108))
        d.line([(0, y), (W, y)], fill=(6, 12, 28, a))
    for y in range(H - 195, H):
        a = int(218 * ((y - (H - 195)) / 195))
        d.line([(0, y), (W, y)], fill=(6, 12, 28, a))

    f_badge = load_font(["segoeuib.ttf", "arialbd.ttf"], 22)
    f_speaker = load_font(["segoeuib.ttf", "arialbd.ttf"], 20)
    f_cap = load_font(["segoeuib.ttf", "arialbd.ttf"], 30)

    # 左上角关卡徽章
    bw = d.textbbox((0, 0), badge, font=f_badge)[2] + 40
    d.rounded_rectangle([(38, 28), (38 + bw, 68)], radius=20, fill=(15, 23, 42, 215), outline=(*accent, 235), width=2)
    d.text((58, 36), badge, font=f_badge, fill=(*accent, 255))

    # 底部纯英文字幕框
    lines = wrap_english_lines(d, caption, f_cap, 1060)
    line_h = 40
    box_h = 26 + len(lines) * line_h + 18
    box_y = H - 30 - box_h
    d.rounded_rectangle([(74, box_y), (W - 74, H - 24)], radius=20, fill=(8, 16, 36, 212), outline=(125, 211, 252, 165), width=2)

    # 说话人小标签
    sp_w = d.textbbox((0, 0), speaker, font=f_speaker)[2] + 28
    d.rounded_rectangle([(96, box_y - 16), (96 + sp_w, box_y + 18)], radius=14, fill=(*accent, 245))
    d.text((110, box_y - 11), speaker, font=f_speaker, fill=(15, 23, 42, 255))

    ty = box_y + 24
    for ln in lines:
        lw = d.textbbox((0, 0), ln, font=f_cap)[2]
        tx = (W - lw) // 2
        d.text((tx + 2, ty + 2), ln, font=f_cap, fill=(0, 0, 0, 220))
        d.text((tx, ty), ln, font=f_cap, fill=(255, 255, 255, 255))
        ty += line_h

    Image.alpha_composite(img, ov).convert("RGB").save(out_png, format="PNG")


def generate_bgm_wav(out_wav: Path, duration_sec: float, style: int = 0):
    sr = 44100
    n = int(sr * (duration_sec + 1.0))
    chords = [
        [261.63, 329.63, 392.00, 523.25],
        [220.00, 261.63, 329.63, 440.00],
        [174.61, 220.00, 261.63, 349.23],
        [196.00, 246.94, 293.66, 392.00],
    ]
    tempo = 2.1 + (style % 3) * 0.25
    with wave.open(str(out_wav), "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        frames = bytearray()
        for i in range(n):
            t = i / sr
            beat = (t * tempo) % 1.0
            kick = math.sin(2 * math.pi * (115 * math.exp(-beat * 15)) * beat) * math.exp(-beat * 9) * 0.20
            bar = int(t / 2.2) % 4
            c = chords[(bar + style) % 4]
            arp_freq = c[int(t * tempo * 2) % len(c)]
            arp = math.sin(2 * math.pi * arp_freq * t) * math.exp(-((t * tempo * 2) % 1.0) * 5.0) * 0.08
            pad = (
                math.sin(2 * math.pi * (c[0] * 0.5) * t) * 0.09
                + math.sin(2 * math.pi * (c[2] * 0.5) * t) * 0.05
            )
            env = min(1.0, t / 0.8) * min(1.0, max(0.0, (duration_sec - t) / 1.2))
            v = max(-0.85, min(0.85, (kick + arp + pad) * env * 0.55))
            s16 = int(v * 32767)
            frames.extend(struct.pack("<hh", s16, s16))
        wf.writeframes(frames)


async def synth_en_tts(text: str, voice: str, out_mp3: Path, rate: str = "+4%") -> float:
    last_err = None
    for attempt in range(3):
        try:
            comm = edge_tts.Communicate(text=text, voice=voice, rate=rate)
            await comm.save(str(out_mp3))
            if out_mp3.exists() and out_mp3.stat().st_size > 600:
                return ffprobe_duration(out_mp3)
        except Exception as err:
            last_err = err
            await asyncio.sleep(1.0 * (attempt + 1))
    raise RuntimeError(f"English TTS failed for '{text[:30]}': {last_err}")


def render_clip_segment(card_png: Path, tts_mp3: Path, bgm_wav: Path, bgm_offset: float, seg_dur: float, out_mp4: Path, mode: str):
    frames = max(24, int(math.ceil(seg_dur * FPS)))
    if mode == "zoom_in":
        z = f"1+0.09*on/{frames}"
        x = "iw/2-(iw/zoom/2)"
        y = "ih/2-(ih/zoom/2)"
    elif mode == "zoom_out":
        z = f"1.09-0.09*on/{frames}"
        x = "iw/2-(iw/zoom/2)"
        y = "ih/2-(ih/zoom/2)"
    elif mode == "pan_right":
        z = "1.07"
        x = f"(iw-iw/zoom)*on/{frames}"
        y = "ih/2-(ih/zoom/2)"
    else:
        z = "1.07"
        x = f"(iw-iw/zoom)*(1-on/{frames})"
        y = "ih/2-(ih/zoom/2)"

    vf = (
        f"scale=1600:900:flags=lanczos,"
        f"zoompan=z='{z}':x='{x}':y='{y}':d={frames}:s={W}x{H}:fps={FPS},"
        f"format=yuv420p"
    )
    af = (
        f"[2:a]atrim={bgm_offset:.2f}:{bgm_offset + seg_dur:.2f},asetpts=PTS-STARTPTS,volume=0.22[bgm];"
        f"[1:a]adelay=220|220,apad=whole_dur={seg_dur:.2f},volume=1.18[vox];"
        f"[vox][bgm]amix=inputs=2:duration=first:dropout_transition=0,"
        f"afade=t=in:st=0:d=0.12,afade=t=out:st={max(0.05, seg_dur - 0.18):.2f}:d=0.18[aout]"
    )

    subprocess.check_call(
        [
            "ffmpeg", "-y", "-loglevel", "error",
            "-loop", "1", "-i", str(card_png),
            "-i", str(tts_mp3),
            "-i", str(bgm_wav),
            "-filter_complex", f"[0:v]{vf}[vout];{af}",
            "-map", "[vout]", "-map", "[aout]",
            "-t", f"{seg_dur:.2f}",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "24", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-ac", "2",
            str(out_mp4),
        ]
    )


def concat_with_xfade(seg_mp4s: list[Path], out_mp4: Path):
    # 使用简洁可靠的 concat demuxer + faststart（每段尾音已柔和淡出，切换流畅且零声画漂移）
    lst = WORK_DIR / f"{out_mp4.stem}.concat.txt"
    lst.write_text("\n".join(f"file '{p.as_posix()}'" for p in seg_mp4s), encoding="utf-8")
    subprocess.check_call(
        [
            "ffmpeg", "-y", "-loglevel", "error",
            "-f", "concat", "-safe", "0", "-i", str(lst),
            "-c:v", "libx264", "-preset", "medium", "-profile:v", "high", "-crf", "25",
            "-pix_fmt", "yuv420p", "-movflags", "+faststart",
            "-c:a", "aac", "-b:a", "112k",
            str(out_mp4),
        ]
    )


EPISODES = [
    {
        "id": "bird_s2_ep1_math1a",
        "badge": "MISSION 1  |  MATH EXAM 1A",
        "accent": (253, 224, 71),
        "style": 0,
        "scenes": [
            ("07_hero_cover.jpg", "ROXY", "en-US-AnaNeural", "Welcome back, Super Haley! Season Two starts now with six giant exam missions!", "zoom_in"),
            ("01_red_chuck.jpg", "HALEY", "en-US-GuyNeural", "Mechanical crows built a wooden fortress on Floating Island One. Ready to launch Red and Chuck?", "pan_right"),
            ("01_red_chuck.jpg", "ROXY", "en-US-AnaNeural", "Meet Red! Tap the screen mid-air to blast triple red shockwaves straight through wooden towers.", "zoom_out"),
            ("05_tnt_blast.jpg", "HALEY", "en-US-GuyNeural", "Chuck is the yellow speedster. Tap in flight for a blazing turbo dash that pierces heavy planks!", "zoom_in"),
            ("08_forest_guard.jpg", "ROXY", "en-US-AnaNeural", "Exam rule: highlight key clues, speak your plan, snap your work photo, and finish every answer silently.", "pan_left"),
            ("06_allstar_win.jpg", "HALEY", "en-US-GuyNeural", "After we check and fix all answers together, you unlock three full minutes of slingshot fun. Let's roll!", "zoom_in"),
        ],
    },
    {
        "id": "bird_s2_ep2_math1b",
        "badge": "MISSION 2  |  MATH EXAM 1B",
        "accent": (56, 189, 248),
        "style": 1,
        "scenes": [
            ("02_blues_bomb.jpg", "HALEY", "en-US-GuyNeural", "Whoa! Aurora Canyon is guarded by tall ice towers and thick granite bunkers.", "zoom_in"),
            ("02_blues_bomb.jpg", "ROXY", "en-US-AnaNeural", "That means it is time for The Blues! Tap high in the sky to split one bird into three icy rockets.", "pan_right"),
            ("02_blues_bomb.jpg", "HALEY", "en-US-GuyNeural", "And Bomb is our heavy hitter! He drops like a cannonball and blasts stone walls sky high.", "zoom_out"),
            ("05_tnt_blast.jpg", "ROXY", "en-US-AnaNeural", "Watch out for ribbon remainders, walking back for money, and the classmate who stayed home sick!", "zoom_in"),
            ("07_hero_cover.jpg", "HALEY", "en-US-GuyNeural", "Remember, no instant hints during the exam. Highlight carefully, record your thinking, and snap your math steps.", "pan_left"),
            ("06_allstar_win.jpg", "ROXY", "en-US-AnaNeural", "Clear Part Two and command The Blues and Bomb for three explosive minutes. Mission start!", "zoom_in"),
        ],
    },
    {
        "id": "bird_s2_ep3_cna1",
        "badge": "MISSION 3  |  WORD QUEST A1",
        "accent": (192, 132, 252),
        "style": 2,
        "scenes": [
            ("03_matilda.jpg", "ROXY", "en-US-AnaNeural", "Look ahead! The clockwork bots are hiding behind a tall steel shield wall in the clouds.", "zoom_in"),
            ("03_matilda.jpg", "HALEY", "en-US-GuyNeural", "Matilda can fly right over that wall! Tap above the target to drop a glowing golden egg bomb.", "pan_right"),
            ("03_matilda.jpg", "ROXY", "en-US-AnaNeural", "Then she zooms upward like a rocket! Today she needs your neatest handwriting on paper.", "zoom_out"),
            ("08_forest_guard.jpg", "HALEY", "en-US-GuyNeural", "Read the pinyin clues, choose the right measure words, expand sentences, and write poems from memory.", "zoom_in"),
            ("07_hero_cover.jpg", "ROXY", "en-US-AnaNeural", "No keyboard popping up today, so every word comes straight from your smart brain! Snap clear photos when done.", "pan_left"),
            ("06_allstar_win.jpg", "HALEY", "en-US-GuyNeural", "Need help? Tap Dad's avatar and speak by voice for clues without giving away any characters!", "zoom_in"),
        ],
    },
    {
        "id": "bird_s2_ep4_cna2",
        "badge": "MISSION 4  |  EGGY DEBUT A2",
        "accent": (250, 204, 21),
        "style": 0,
        "scenes": [
            ("04_eggy_debut.jpg", "ROXY", "en-US-AnaNeural", "Surprise! A mystery friend bounced through the rainbow portal straight into our slingshot squad!", "zoom_in"),
            ("04_eggy_debut.jpg", "HALEY", "en-US-GuyNeural", "It is Eggy! Tap in mid-air to turn Eggy into a glowing golden shield ball that bounces three times!", "pan_right"),
            ("04_eggy_debut.jpg", "ROXY", "en-US-AnaNeural", "Eggy smashes crates, crystal blocks, and silly crow drones with a giant rainbow splash!", "zoom_out"),
            ("08_forest_guard.jpg", "HALEY", "en-US-GuyNeural", "Before we launch Eggy, read two short stories and highlight the exact sentence that hides the key clue.", "zoom_in"),
            ("03_matilda.jpg", "ROXY", "en-US-AnaNeural", "Then look carefully at the save-water picture, tell the story out loud, and write it neatly on paper.", "pan_left"),
            ("06_allstar_win.jpg", "HALEY", "en-US-GuyNeural", "Finish strong and unlock Eggy's wild bouncing party plus a three-minute victory blast!", "zoom_in"),
        ],
    },
    {
        "id": "bird_s2_ep5_cnb1",
        "badge": "MISSION 5  |  TNT BLAST B1",
        "accent": (251, 146, 60),
        "style": 1,
        "scenes": [
            ("05_tnt_blast.jpg", "HALEY", "en-US-GuyNeural", "Whoa, look at those glowing red crates stacked right in the middle of the sunset fortresses!", "zoom_in"),
            ("05_tnt_blast.jpg", "ROXY", "en-US-AnaNeural", "One hit triggers a huge golden chain reaction! Aim smart and let gravity do the magic.", "pan_right"),
            ("01_red_chuck.jpg", "HALEY", "en-US-GuyNeural", "Pro tip: if any battle stops you four times, our golden aim helper will show the exact angle and power!", "zoom_out"),
            ("02_blues_bomb.jpg", "ROXY", "en-US-AnaNeural", "Your mission today tests tricky sounds, look-alike characters, creative word patterns, and sentence flips.", "zoom_in"),
            ("07_hero_cover.jpg", "HALEY", "en-US-GuyNeural", "Pick pronunciations carefully, write your answers neatly, and upload multiple photos anytime you need.", "pan_left"),
            ("06_allstar_win.jpg", "ROXY", "en-US-AnaNeural", "Once every fix is checked, step into the sunset canyon and set off those chain explosions!", "zoom_in"),
        ],
    },
    {
        "id": "bird_s2_ep6_cnb2",
        "badge": "FINALE 6  |  ALL-STAR SHOWDOWN",
        "accent": (52, 211, 153),
        "style": 2,
        "scenes": [
            ("08_forest_guard.jpg", "ROXY", "en-US-AnaNeural", "Our grand finale takes us to Emerald Forest Island to guard a glowing little sapling!", "zoom_in"),
            ("08_forest_guard.jpg", "HALEY", "en-US-GuyNeural", "Read the frog-in-the-well story and the sweet strawberry passage, and highlight the key proof lines.", "pan_right"),
            ("04_eggy_debut.jpg", "ROXY", "en-US-AnaNeural", "Then tell how three friends plant a tree together, write your paragraph on paper, and snap your photo!", "zoom_out"),
            ("05_tnt_blast.jpg", "HALEY", "en-US-GuyNeural", "Every single star hero is ready: Red, Chuck, The Blues, Bomb, Matilda, and our bouncing champion Eggy!", "zoom_in"),
            ("07_hero_cover.jpg", "ROXY", "en-US-AnaNeural", "After review, unlock the biggest three-minute fireworks showdown and invite 3D Eggy to dance!", "pan_left"),
            ("06_allstar_win.jpg", "HALEY", "en-US-GuyNeural", "You worked hard, thought carefully, and leveled up like a true hero. Ready for the finale? Let's fly!", "zoom_in"),
        ],
    },
]


async def build_one_episode(ep: dict):
    ep_id = ep["id"]
    ep_dir = WORK_DIR / ep_id
    if ep_dir.exists():
        shutil.rmtree(ep_dir)
    ep_dir.mkdir(parents=True, exist_ok=True)

    seg_mp4s = []
    seg_durs = []
    raw_meta = []

    for i, (img_name, speaker, voice, line, mode) in enumerate(ep["scenes"]):
        src_img = SHOTS_DIR / img_name
        assert src_img.exists(), f"Missing shot: {src_img}"
        card_png = ep_dir / f"s{i:02d}.png"
        tts_mp3 = ep_dir / f"s{i:02d}.mp3"
        render_english_shot(src_img, card_png, ep["badge"], speaker, line, accent=ep["accent"])
        dur = await synth_en_tts(line, voice, tts_mp3, rate="+2%")
        seg_dur = round(max(6.2, dur + 1.05), 2)
        seg_durs.append(seg_dur)
        raw_meta.append((card_png, tts_mp3, seg_dur, mode))

    # 精确把总时长落在 42~49 秒之间
    total = sum(seg_durs)
    if total < 41.5:
        extra = (43.5 - total) / len(raw_meta)
        raw_meta = [(c, m, round(d + extra, 2), mo) for (c, m, d, mo) in raw_meta]
        total = sum(x[2] for x in raw_meta)
    elif total > 49.0:
        shrink = (47.5 / total)
        raw_meta = [(c, m, round(max(5.5, d * shrink), 2), mo) for (c, m, d, mo) in raw_meta]
        total = sum(x[2] for x in raw_meta)

    bgm_wav = ep_dir / "bgm.wav"
    generate_bgm_wav(bgm_wav, total + 1.5, style=ep["style"])

    offset = 0.0
    for i, (card_png, tts_mp3, seg_dur, mode) in enumerate(raw_meta):
        seg_mp4 = ep_dir / f"s{i:02d}.mp4"
        render_clip_segment(card_png, tts_mp3, bgm_wav, offset, seg_dur, seg_mp4, mode)
        seg_mp4s.append(seg_mp4)
        offset += seg_dur

    out_mp4 = OUT_DIR / f"{ep_id}.mp4"
    concat_with_xfade(seg_mp4s, out_mp4)
    final_dur = ffprobe_duration(out_mp4)
    mb = out_mp4.stat().st_size / 1024 / 1024
    print(f"[OK] {ep_id}.mp4  dur={final_dur:.1f}s  size={mb:.2f}MB")


async def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    # 顺便导出首页小鸟入口高清轻量封面图 assets/img/bird_squad_cover.webp
    cover_src = SHOTS_DIR / "07_hero_cover.jpg"
    if cover_src.exists():
        im = Image.open(cover_src).convert("RGB").resize((960, 540), Image.Resampling.LANCZOS)
        out_cov = ROOT / "assets" / "img" / "bird_squad_cover.webp"
        im.save(out_cov, format="WEBP", quality=84)
        print(f"[OK] bird_squad_cover.webp size={out_cov.stat().st_size/1024:.1f}KB")

    for ep in EPISODES:
        await build_one_episode(ep)


if __name__ == "__main__":
    asyncio.run(main())
