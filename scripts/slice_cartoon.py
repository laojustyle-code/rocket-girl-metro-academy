"""任务 2：用 ffmpeg 从 RocketGirl_Assets 原版 AV1 动画切片 3 段安卓平板兼容 H.264 过场视频。"""
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
SRC_DIR = ROOT / "RocketGirl_Assets"
OUT_DIR = ROOT / "assets" / "video"

CLIPS = [
    ("fx_takeoff.mp4", "00:00:20", "3.5"),
    ("fx_laser_cut.mp4", "00:04:20", "4.0"),
    ("fx_victory.mp4", "00:14:30", "3.5"),
]


def find_source_video() -> Path:
    if not SRC_DIR.exists():
        raise FileNotFoundError(f"未找到视频目录: {SRC_DIR}")
    candidates = sorted(SRC_DIR.glob("*pebuizFl9R8*.mp4"))
    if not candidates:
        candidates = sorted(SRC_DIR.glob("*.mp4"))
    if not candidates:
        raise FileNotFoundError(f"{SRC_DIR} 中未找到 .mp4 文件")
    return candidates[0]


def transcode_clip(src: Path, dst: Path, start_ts: str, duration: str, crf: int = 24) -> None:
    cmd = [
        "ffmpeg",
        "-y",
        "-ss",
        start_ts,
        "-i",
        str(src),
        "-t",
        duration,
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-vf",
        "scale=1280:-2",
        "-crf",
        str(crf),
        "-preset",
        "medium",
        "-c:a",
        "aac",
        "-b:a",
        "96k",
        "-movflags",
        "+faststart",
        str(dst),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if res.returncode != 0:
        raise RuntimeError(f"ffmpeg 转码失败 ({dst.name}):\n{res.stderr[-1200:]}")


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    src = find_source_video()
    print(f"[视频源] {src.name} ({src.stat().st_size / (1024 * 1024):.1f} MB)")

    for out_name, start_ts, dur in CLIPS:
        out_path = OUT_DIR / out_name
        transcode_clip(src, out_path, start_ts, dur, crf=24)
        size_mb = out_path.stat().st_size / (1024 * 1024)
        # 若单文件超出 1.5MB，自动适度提高 CRF 再次压制以严格满足 < 1.5MB 要求
        if size_mb >= 1.5:
            print(f"    -> {out_name} 当前 {size_mb:.2f} MB >= 1.5MB，重新压缩 (crf=27)...")
            transcode_clip(src, out_path, start_ts, dur, crf=27)
            size_mb = out_path.stat().st_size / (1024 * 1024)
        print(f"[导出视频] {out_name}: start={start_ts}, dur={dur}s, size={size_mb * 1024:.1f} KB ({size_mb:.2f} MB)")


if __name__ == "__main__":
    main()
