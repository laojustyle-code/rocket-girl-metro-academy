#!/usr/bin/env python3
"""
生成《唐宋好声音》电影级「互动式导演注解版」轻量化媒体资产 (v69)
- 7 张原片舞台人物高清剧照：assets/img/tangsong_cards/{id}.webp (640x420，自动裁去原片底部 20% 字幕带)
- 7 段柔和铺底伴奏：assets/audio/tangsong_notes/bgm_{id}.mp3 (12s, lowpass=2200Hz 柔和压低人声, 淡入淡出)
- 7 段回合轻松导读 + 领读开场 + 逐句慢速正音领读 MP3：assets/audio/tangsong_notes/{id}_*.mp3

用法：
  python scripts/build_tangsong_director_pack.py --local-only   # 仅沙盒内用 ffmpeg/Pillow 抽取剧照和伴奏
  python scripts/build_tangsong_director_pack.py --tts-only     # 仅联网用 edge-tts 合成配音 MP3
  python scripts/build_tangsong_director_pack.py --verify       # 校验全部资源大小与各回合总时长
"""
import argparse
import asyncio
import json
import subprocess
from pathlib import Path

import edge_tts
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SOURCE_VIDEO = ROOT / "raw_assets" / "tangsong_source.mp4"
CARDS_DIR = ROOT / "assets" / "img" / "tangsong_cards"
AUDIO_DIR = ROOT / "assets" / "audio" / "tangsong_notes"

ROUNDS = [
    {
        "id": "r1",
        "roundLabel": "第一回合 · 初唐男团 vs 婉约双壁",
        "frameSec": 46.0,
        "bgmStart": 46.0,
        "introVoice": "zh-CN-YunjianNeural",
        "introRate": "+5%",
        "introText": "哇，初唐四杰和晏殊欧阳修这波对飙太炸啦！刚才骆宾王用一句鹅鹅鹅瞬间燃爆全场。其实他写下这首爆款神诗的时候才七岁！跟着画面记住白毛浮绿水、红掌拨清波，我们一起慢读一遍！",
        "reciteIntro": "现在跟着老师慢慢读一遍：咏鹅，唐，骆宾王。",
        "reciteLines": [
            {"display": "鹅，/ 鹅，/ 鹅，", "speak": "鹅，鹅，鹅，", "pauseSec": 1.65},
            {"display": "曲项 / 向天歌。", "speak": "曲项向天歌。", "pauseSec": 1.75},
            {"display": "白毛 / 浮绿水，", "speak": "白毛浮绿水，", "pauseSec": 1.75},
            {"display": "红掌 / 拨清波。", "speak": "红掌拨清波。", "pauseSec": 1.95},
        ],
    },
    {
        "id": "r2",
        "roundLabel": "第二回合 · 山水田园 vs 慢词宗师",
        "frameSec": 134.0,
        "bgmStart": 126.0,
        "introVoice": "zh-CN-XiaoyiNeural",
        "introRate": "+4%",
        "introText": "刚才孟浩然坐在小船上、王维抱着琵琶在月亮里唱歌，是不是像走进山水画一样？柳永还带着满天细雨和雨伞来接招！咱们挑开场那首最清新的《春晓》来读一读：春天早晨睡得香，到处都是小鸟叫！",
        "reciteIntro": "跟着老师轻快地读一遍：春晓，唐，孟浩然。",
        "reciteLines": [
            {"display": "春眠 / 不觉晓，", "speak": "春眠不觉晓，", "pauseSec": 1.75},
            {"display": "处处 / 闻啼鸟。", "speak": "处处闻啼鸟。", "pauseSec": 1.75},
            {"display": "夜来 / 风雨声，", "speak": "夜来风雨声，", "pauseSec": 1.75},
            {"display": "花落 / 知多少。", "speak": "花落知多少。", "pauseSec": 1.95},
        ],
    },
    {
        "id": "r3",
        "roundLabel": "第三回合 · 边塞雄风 vs 铁血豪放",
        "frameSec": 186.0,
        "bgmStart": 180.0,
        "introVoice": "zh-CN-YunjianNeural",
        "introRate": "+5%",
        "introText": "好燃的战鼓！大唐有王昌龄、岑参和王维守边关，南宋有岳飞和辛弃疾沙场点兵，鸡皮疙瘩都起来啦！记住王昌龄《出塞》里那轮穿越两千年的边关明月，感受一下英雄保家卫国的气势！",
        "reciteIntro": "挺起胸膛，跟着老师读：出塞，唐，王昌龄。",
        "reciteLines": [
            {"display": "秦时 / 明月 / 汉时关，", "speak": "秦时明月汉时关，", "pauseSec": 1.95},
            {"display": "万里 / 长征 / 人未还。", "speak": "万里长征人未还。", "pauseSec": 1.95},
            {"display": "但使 / 龙城 / 飞将在，", "speak": "但使龙城飞将在，", "pauseSec": 1.95},
            {"display": "不教 / 胡马 / 度阴山。", "speak": "不教胡马度阴山。", "pauseSec": 2.1},
        ],
    },
    {
        "id": "r4",
        "roundLabel": "第四回合 · 刘白通俗派 vs 雅致风流",
        "frameSec": 250.0,
        "bgmStart": 252.0,
        "introVoice": "zh-CN-XiaoyiNeural",
        "introRate": "+4%",
        "introText": "白居易写诗特别讲究人人都能听懂，秦观和姜夔又把宋词唱得像梦一样轻盈！还记得台下戴墨镜挥荧光棒的玄奘彩蛋吗？咱们把白居易夸小草顽强生命力的《赋得古原草送别》大声读出来！",
        "reciteIntro": "带着满满活力，跟老师读：赋得古原草送别，唐，白居易。",
        "reciteLines": [
            {"display": "离离 / 原上草，", "speak": "离离原上草，", "pauseSec": 1.75},
            {"display": "一岁 / 一枯荣。", "speak": "一岁一枯荣。", "pauseSec": 1.75},
            {"display": "野火 / 烧不尽，", "speak": "野火烧不尽，", "pauseSec": 1.75},
            {"display": "春风 / 吹又生。", "speak": "春风吹又生。", "pauseSec": 1.95},
        ],
    },
    {
        "id": "r5",
        "roundLabel": "第五回合 · 朦胧深情 vs 千古第一才女",
        "frameSec": 376.0,
        "bgmStart": 362.0,
        "introVoice": "zh-CN-XiaoyiNeural",
        "introRate": "+4%",
        "introText": "满台红烛遇上黑色电吉他，李商隐的深情对上李清照的摇滚直球，全场喊海棠依旧太震撼啦！李清照可不只写海棠花，她在《夏日绝句》里写下做人要有骨气的超燃金句，一起来读！",
        "reciteIntro": "拿出摇滚女侠的气势，跟老师读：夏日绝句，宋，李清照。",
        "reciteLines": [
            {"display": "生当 / 作人杰，", "speak": "生当作人杰，", "pauseSec": 1.75},
            {"display": "死亦 / 为鬼雄。", "speak": "死亦为鬼雄。", "pauseSec": 1.75},
            {"display": "至今 / 思项羽，", "speak": "至今思项羽，", "pauseSec": 1.75},
            {"display": "不肯 / 过江东。", "speak": "不肯过江东。", "pauseSec": 1.95},
        ],
    },
    {
        "id": "r6a",
        "roundLabel": "终极对决上 · 诗仙李白 & 诗圣杜甫",
        "frameSec": 436.0,
        "bgmStart": 435.0,
        "introVoice": "zh-CN-YunjianNeural",
        "introRate": "+5%",
        "introText": "刚才巨型圆月和满场灯笼海是不是直接唱进心里啦？李白洒脱浪漫，杜甫心里装着天下寒士，喊出安得广厦千万间！咱们先读李白歌里唱到相看两不厌的《独坐敬亭山》，感受一下大山陪他的可爱画面！",
        "reciteIntro": "放慢呼吸，跟老师读：独坐敬亭山，唐，李白。",
        "reciteLines": [
            {"display": "众鸟 / 高飞尽，", "speak": "众鸟高飞尽，", "pauseSec": 1.75},
            {"display": "孤云 / 独去闲。", "speak": "孤云独去闲。", "pauseSec": 1.75},
            {"display": "相看 / 两不厌，", "speak": "相看两不厌，", "pauseSec": 1.75},
            {"display": "只有 / 敬亭山。", "speak": "只有敬亭山。", "pauseSec": 1.95},
        ],
    },
    {
        "id": "r6b",
        "roundLabel": "终极对决下 · 李煜 & 苏轼",
        "frameSec": 640.0,
        "bgmStart": 622.0,
        "introVoice": "zh-CN-YunjianNeural",
        "introRate": "+5%",
        "introText": "李煜的嗓音像月光一样温柔，苏轼背起电吉他一登场，全场立刻跟着开心起来！马上就要迎来全员大合唱啦！先跟老师把苏轼开头那句淡妆浓抹的原诗《饮湖上初晴后雨》读一遍，再去迎接震撼尾声！",
        "reciteIntro": "微笑着跟老师读：饮湖上初晴后雨，宋，苏轼。",
        "reciteLines": [
            {"display": "水光 / 潋滟 / 晴方好，", "speak": "水光潋滟晴方好，", "pauseSec": 1.95},
            {"display": "山色 / 空蒙 / 雨亦奇。", "speak": "山色空蒙雨亦奇。", "pauseSec": 1.95},
            {"display": "欲把 / 西湖 / 比西子，", "speak": "欲把西湖比西子，", "pauseSec": 1.95},
            {"display": "淡妆 / 浓抹 / 总相宜。", "speak": "淡妆浓抹总相宜。", "pauseSec": 2.1},
        ],
    },
]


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


def build_local_assets():
    if not SOURCE_VIDEO.exists():
        raise FileNotFoundError(f"找不到原视频: {SOURCE_VIDEO}")
    CARDS_DIR.mkdir(parents=True, exist_ok=True)
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)

    for r in ROUNDS:
        rid = r["id"]
        tmp_png = AUDIO_DIR / f"_tmp_{rid}.png"
        out_webp = CARDS_DIR / f"{rid}.webp"
        subprocess.run(
            [
                "ffmpeg", "-y", "-loglevel", "error",
                "-ss", f"{r['frameSec']:.2f}",
                "-i", str(SOURCE_VIDEO),
                "-frames:v", "1",
                str(tmp_png),
            ],
            check=True,
        )
        with Image.open(tmp_png) as im:
            im = im.convert("RGB")
            keep_h = max(120, int(im.height * 0.80))
            im = im.crop((0, 0, im.width, keep_h))
            tw, th = 640, 420
            sr = im.width / max(1, im.height)
            dr = tw / th
            if sr > dr:
                nh = th
                nw = int(th * sr)
            else:
                nw = tw
                nh = int(tw / sr)
            im = im.resize((nw, nh), Image.Resampling.LANCZOS)
            cx = (nw - tw) // 2
            cy = int((nh - th) * 0.35)
            cropped = im.crop((cx, cy, cx + tw, cy + th))
            cropped.save(out_webp, format="WEBP", quality=82, method=6)
        tmp_png.unlink(missing_ok=True)

        out_bgm = AUDIO_DIR / f"bgm_{rid}.mp3"
        subprocess.run(
            [
                "ffmpeg", "-y", "-loglevel", "error",
                "-ss", f"{r['bgmStart']:.2f}",
                "-t", "12.0",
                "-i", str(SOURCE_VIDEO),
                "-vn",
                "-af", "lowpass=f=2200,volume=0.85,afade=t=in:st=0:d=0.6,afade=t=out:st=11.1:d=0.9",
                "-ar", "24000", "-ac", "2", "-c:a", "libmp3lame", "-b:a", "48k",
                str(out_bgm),
            ],
            check=True,
        )
        print(f"[LOCAL OK] {rid}: card={out_webp.stat().st_size // 1024}KB bgm={out_bgm.stat().st_size // 1024}KB")


async def synth_one(text: str, voice: str, rate: str, out_mp3: Path):
    if out_mp3.exists() and out_mp3.stat().st_size > 1200:
        return
    last_err = None
    for attempt in range(4):
        try:
            comm = edge_tts.Communicate(text=text, voice=voice, rate=rate)
            await comm.save(str(out_mp3))
            if out_mp3.exists() and out_mp3.stat().st_size > 1000:
                return
        except Exception as err:
            last_err = err
            await asyncio.sleep(1.0 * (attempt + 1))
    raise RuntimeError(f"TTS failed for {out_mp3.name}: {last_err}")


async def build_tts_assets():
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    for r in ROUNDS:
        rid = r["id"]
        await synth_one(r["introText"], r["introVoice"], r["introRate"], AUDIO_DIR / f"{rid}_intro.mp3")
        await synth_one(r["reciteIntro"], "zh-CN-XiaoxiaoNeural", "-4%", AUDIO_DIR / f"{rid}_recite_0.mp3")
        for li, line in enumerate(r["reciteLines"], start=1):
            await synth_one(line["speak"], "zh-CN-XiaoxiaoNeural", "-12%", AUDIO_DIR / f"{rid}_recite_{li}.mp3")
        print(f"[TTS OK] {rid}: intro + recite_0..{len(r['reciteLines'])}")


def verify_assets():
    ok = True
    total_bytes = 0
    for r in ROUNDS:
        rid = r["id"]
        card = CARDS_DIR / f"{rid}.webp"
        bgm = AUDIO_DIR / f"bgm_{rid}.mp3"
        intro = AUDIO_DIR / f"{rid}_intro.mp3"
        rec0 = AUDIO_DIR / f"{rid}_recite_0.mp3"
        for p, min_sz in [(card, 5000), (bgm, 10000), (intro, 5000), (rec0, 3000)]:
            if not p.exists() or p.stat().st_size < min_sz:
                print(f"[MISSING/SMALL] {p}")
                ok = False
            else:
                total_bytes += p.stat().st_size
        dur_sum = ffprobe_duration(intro) + ffprobe_duration(rec0) + 0.8
        for li, line in enumerate(r["reciteLines"], start=1):
            pl = AUDIO_DIR / f"{rid}_recite_{li}.mp3"
            if not pl.exists() or pl.stat().st_size < 1000:
                print(f"[MISSING/SMALL] {pl}")
                ok = False
            else:
                total_bytes += pl.stat().st_size
                dur_sum += ffprobe_duration(pl) + float(line["pauseSec"]) + 0.25
        print(f"[VERIFY] {rid:4s} total_break_dur={dur_sum:.1f}s")
    print(f"[SUMMARY] ok={ok} total_size={total_bytes / 1024 / 1024:.2f}MB")
    if not ok:
        raise SystemExit(1)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--local-only", action="store_true")
    parser.add_argument("--tts-only", action="store_true")
    parser.add_argument("--verify", action="store_true")
    args = parser.parse_args()
    if args.local_only:
        build_local_assets()
    elif args.tts_only:
        asyncio.run(build_tts_assets())
    elif args.verify:
        verify_assets()
    else:
        build_local_assets()
        asyncio.run(build_tts_assets())
        verify_assets()


if __name__ == "__main__":
    main()
