#!/usr/bin/env python3
"""
将 Google Flow 生成的 12 段 8 秒镜头合成为 1 部完整的高清 H.264 电影级单集动画片，
输出到 assets/video/episodes/<output>.mp4，自动音量均衡并优化安卓平板秒开体积。

用法：
  python scripts/assemble_flow_episode.py --input raw_assets/flow_ep1_clips --output assets/video/episodes/ep1_storm_sapphire.mp4
"""
import argparse
import json
import subprocess
import sys
from pathlib import Path


def probe_clip(path: Path) -> dict:
    cmd = [
        "ffprobe",
        "-v", "error",
        "-show_entries", "format=duration:stream=codec_type,width,height,r_frame_rate,sample_rate",
        "-of", "json",
        str(path),
    ]
    res = subprocess.check_output(cmd, text=True)
    return json.loads(res)


def assemble(input_dir: Path, output_path: Path, crf: int = 26) -> None:
    clips = sorted(input_dir.glob("shot*.mp4"))
    if not clips:
        raise SystemExit(f"[ERR] 未在 {input_dir} 找到 shot*.mp4")

    print(f"找到 {len(clips)} 个镜头片段：")
    for c in clips:
        print(f"  - {c.name} ({c.stat().st_size / 1024 / 1024:.2f} MB)")

    output_path.parent.mkdir(parents=True, exist_ok=True)

    # 使用 filter_complex 统一帧率(24fps)、分辨率(1280x720)、采样率(48000Hz stereo)
    # 并在每镜首尾加 0.04s 极短音频微淡入淡出消除拼接爆音，最后统一做广播级响度均衡
    inputs = []
    filter_parts = []
    concat_refs = []
    for idx, c in enumerate(clips):
        inputs.extend(["-i", str(c)])
        filter_parts.append(
            f"[{idx}:v]scale=1280:720:force_original_aspect_ratio=decrease,"
            f"pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=24,format=yuv420p[v{idx}]"
        )
        filter_parts.append(
            f"[{idx}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,"
            f"afade=t=in:st=0:d=0.04,afade=t=out:st=7.94:d=0.06[a{idx}]"
        )
        concat_refs.append(f"[v{idx}][a{idx}]")

    n = len(clips)
    filter_parts.append(f"{''.join(concat_refs)}concat=n={n}:v=1:a=1[vcat][acat]")
    filter_parts.append("[acat]loudnorm=I=-16:TP=-1.5:LRA=11[aout]")
    filter_complex = ";".join(filter_parts)

    cmd = [
        "ffmpeg",
        "-y",
        *inputs,
        "-filter_complex", filter_complex,
        "-map", "[vcat]",
        "-map", "[aout]",
        "-c:v", "libx264",
        "-profile:v", "high",
        "-level", "4.0",
        "-pix_fmt", "yuv420p",
        "-crf", str(crf),
        "-maxrate", "1000k",
        "-bufsize", "2000k",
        "-preset", "medium",
        "-c:a", "aac",
        "-b:a", "96k",
        "-ar", "48000",
        "-ac", "2",
        "-movflags", "+faststart",
        str(output_path),
    ]

    print(f"正在调用 ffmpeg 合成完整动画片 (crf={crf}) -> {output_path} ...")
    subprocess.run(cmd, check=True)

    size_mb = output_path.stat().st_size / 1024 / 1024
    dur = subprocess.check_output(
        [
            "ffprobe", "-v", "error",
            "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1",
            str(output_path),
        ],
        text=True,
    ).strip()
    print(f"[OK] 合成成功！输出: {output_path}")
    print(f"     总时长: {float(dur):.2f} 秒 | 文件体积: {size_mb:.2f} MB")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--crf", type=int, default=26)
    args = parser.parse_args()
    assemble(Path(args.input), Path(args.output), args.crf)


if __name__ == "__main__":
    main()
