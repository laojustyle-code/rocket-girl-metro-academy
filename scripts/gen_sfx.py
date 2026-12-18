"""任务 3-B：使用 wave + ffmpeg 合成全套高打击感游戏音效（assets/audio/sfx/*.mp3）。
严格对齐 js/config.js 中的 7 个文件名：
  sfx_laser.mp3, sfx_snap.mp3, sfx_bounce.mp3, sfx_ding.mp3,
  sfx_alarm.mp3, sfx_rain.mp3, sfx_wind.mp3
"""
import math
from pathlib import Path
import random
import struct
import subprocess
import tempfile
import wave

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "assets" / "audio" / "sfx"
SR = 44100


def clamp(v: float) -> float:
    return max(-0.98, min(0.98, v))


def write_wav_and_convert(samples: list[float], out_mp3: Path) -> float:
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
        wav_path = Path(tf.name)
    try:
        with wave.open(str(wav_path), "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(SR)
            raw = bytearray()
            for s in samples:
                raw += struct.pack("<h", int(clamp(s) * 32767))
            wf.writeframes(bytes(raw))

        cmd = [
            "ffmpeg",
            "-y",
            "-i",
            str(wav_path),
            "-c:a",
            "libmp3lame",
            "-b:a",
            "128k",
            str(out_mp3),
        ]
        res = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
        if res.returncode != 0:
            raise RuntimeError(f"ffmpeg 转 MP3 失败 ({out_mp3.name}):\n{res.stderr[-800:]}")
        return out_mp3.stat().st_size / 1024
    finally:
        if wav_path.exists():
            wav_path.unlink()


def gen_laser() -> list[float]:
    """高能双束激光：锐利高频扫频 + 能量爆冲低频冲击 + 电流滋滋谐波。"""
    dur = 0.52
    n = int(SR * dur)
    rng = random.Random(42)
    out = []
    phase1 = 0.0
    phase2 = 0.0
    for i in range(n):
        t = i / SR
        p = t / dur
        # 主激光由 1650Hz 急速扫频至 180Hz
        f1 = 1650.0 * math.exp(-3.8 * p) + 140.0
        f2 = 2400.0 * math.exp(-4.6 * p) + 280.0
        phase1 += 2 * math.pi * f1 / SR
        phase2 += 2 * math.pi * f2 / SR
        saw = 2.0 * ((phase1 / (2 * math.pi)) % 1.0) - 1.0
        beam = 0.55 * math.sin(phase1) + 0.30 * saw + 0.25 * math.sin(phase2)
        # 初期爆破脉冲 + 电流嘶嘶
        punch = 0.65 * math.sin(2 * math.pi * (110.0 * (1 - 0.5 * p)) * t) * math.exp(-16 * t)
        sizzle = (rng.uniform(-1, 1)) * 0.22 * math.exp(-5.5 * t)
        env = min(1.0, t / 0.012) * math.exp(-3.2 * p)
        out.append((beam * env + punch + sizzle) * 0.85)
    return out


def gen_snap() -> list[float]:
    """清脆磁吸咔哒吸附声。"""
    dur = 0.14
    n = int(SR * dur)
    out = []
    phase = 0.0
    for i in range(n):
        t = i / SR
        p = t / dur
        freq = 560.0 + 720.0 * (p ** 0.7)
        phase += 2 * math.pi * freq / SR
        click = math.sin(2 * math.pi * 2400 * t) * math.exp(-90 * t) * 0.5
        body = (math.sin(phase) + 0.35 * math.sin(2 * phase)) * math.exp(-18 * t)
        env = min(1.0, t / 0.004)
        out.append((body + click) * env * 0.85)
    return out


def gen_bounce() -> list[float]:
    """错误弹回：橡胶弹跳式双降调嘟嘟声。"""
    dur = 0.34
    n = int(SR * dur)
    out = []
    phase = 0.0
    for i in range(n):
        t = i / SR
        if t < 0.15:
            lt = t
            f = 330.0 - 110.0 * (lt / 0.15)
            env = min(1.0, lt / 0.008) * math.exp(-10 * lt)
        else:
            lt = t - 0.15
            f = 240.0 - 105.0 * (lt / 0.19)
            env = min(1.0, lt / 0.008) * math.exp(-9 * lt)
        phase += 2 * math.pi * f / SR
        tri = 2.0 * abs(2.0 * ((phase / (2 * math.pi)) % 1.0) - 1.0) - 1.0
        sig = 0.65 * math.sin(phase) + 0.35 * tri
        out.append(sig * env * 0.82)
    return out


def gen_ding() -> list[float]:
    """答对叮咚：清亮大三和弦琶音 + 金属铃铛高音闪耀。"""
    dur = 0.65
    n = int(SR * dur)
    notes = [
        (0.00, 587.33, 0.32),   # D5
        (0.065, 739.99, 0.32),  # F#5
        (0.13, 880.00, 0.36),   # A5
        (0.20, 1174.66, 0.45),  # D6
    ]
    out = [0.0] * n
    for start, freq, decay_dur in notes:
        s_idx = int(start * SR)
        for i in range(s_idx, n):
            lt = (i - s_idx) / SR
            env = min(1.0, lt / 0.006) * math.exp(-lt / (decay_dur * 0.45))
            tone = (
                0.65 * math.sin(2 * math.pi * freq * lt)
                + 0.25 * math.sin(2 * math.pi * freq * 2.0 * lt) * math.exp(-8 * lt)
                + 0.12 * math.sin(2 * math.pi * freq * 3.0 * lt) * math.exp(-14 * lt)
            )
            out[i] += tone * env * 0.42
    return out


def gen_alarm() -> list[float]:
    """Mayor Bloom 紧急来电双音高能警报（3 连脉冲）。"""
    dur = 1.05
    n = int(SR * dur)
    out = []
    for i in range(n):
        t = i / SR
        cycle = t % 0.35
        if cycle < 0.22:
            # 交替双音警报（880Hz <-> 1180Hz）
            f = 880.0 if cycle < 0.11 else 1180.0
            lt = cycle % 0.11
            env = min(1.0, lt / 0.008) * min(1.0, (0.11 - lt) / 0.012)
            s = (0.65 * math.sin(2 * math.pi * f * t) + 0.25 * math.sin(2 * math.pi * f * 2 * t)) * env * 0.72
        else:
            s = 0.0
        out.append(s)
    return out


def gen_rain() -> list[float]:
    """柔和雨滴声（滤波雨幕噪声 + 若干清脆滴答水滴）。"""
    dur = 1.6
    n = int(SR * dur)
    rng = random.Random(2026)
    out = [0.0] * n
    # 柔和低通噪声模拟细雨
    prev = 0.0
    for i in range(n):
        t = i / SR
        env = math.sin(math.pi * t / dur) ** 0.5
        raw = rng.uniform(-1, 1)
        prev = 0.72 * prev + 0.28 * raw
        out[i] = prev * 0.18 * env

    # 叠加 18 颗清脆雨滴微共振
    for k in range(18):
        start = 0.06 + (k / 18.0) * 1.42 + rng.uniform(-0.02, 0.02)
        s_idx = max(0, int(start * SR))
        base_f = rng.uniform(900, 1750)
        drop_len = int(0.075 * SR)
        for j in range(drop_len):
            idx = s_idx + j
            if idx >= n:
                break
            lt = j / SR
            f = base_f + 420.0 * (lt / 0.075)
            out[idx] += 0.35 * math.sin(2 * math.pi * f * lt) * math.exp(-42 * lt)
    return out


def gen_wind() -> list[float]:
    """轻柔微风拂过（双层平滑噪声扫频）。"""
    dur = 1.7
    n = int(SR * dur)
    rng = random.Random(99)
    out = [0.0] * n
    y1 = 0.0
    y2 = 0.0
    for i in range(n):
        t = i / SR
        p = t / dur
        swell = math.sin(math.pi * p) * (0.7 + 0.3 * math.sin(2 * math.pi * 1.4 * t))
        alpha = 0.05 + 0.08 * math.sin(math.pi * p)
        white = rng.uniform(-1, 1)
        y1 = y1 + alpha * (white - y1)
        y2 = y2 + (alpha * 0.7) * (y1 - y2)
        whistle = 0.08 * math.sin(2 * math.pi * (380 + 140 * math.sin(math.pi * p)) * t)
        out[i] = (y2 * 2.2 + whistle) * swell * 0.75
    return out


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    specs = [
        ("sfx_laser.mp3", gen_laser),
        ("sfx_snap.mp3", gen_snap),
        ("sfx_bounce.mp3", gen_bounce),
        ("sfx_ding.mp3", gen_ding),
        ("sfx_alarm.mp3", gen_alarm),
        ("sfx_rain.mp3", gen_rain),
        ("sfx_wind.mp3", gen_wind),
    ]
    print(f"开始合成 {len(specs)} 个战斗与交互音效...")
    for fname, builder in specs:
        kb = write_wav_and_convert(builder(), OUT_DIR / fname)
        print(f"  [OK] {fname:<18} ({kb:.1f} KB)")
    print(f"全部音效已写入 {OUT_DIR}")


if __name__ == "__main__":
    main()
