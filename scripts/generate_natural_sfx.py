#!/usr/bin/env python3
"""
高质感自然原声风格提示音生成器 (v59)
- 彻底淘汰廉价 8-bit 方波/锯齿波电子嘀嘀声
- 使用物理建模与温暖声学合成（马林巴木琴、钢片琴/风铃泛音、实木轻叩、温暖铜管呼唤、
  柔和低音鼓、滤波粉红噪声自然风雨、立体声短房间混响 + 柔和限幅）
- 输出 48kHz 立体声高质量 MP3 到 assets/audio/sfx/
"""
import subprocess
import tempfile
import wave
from pathlib import Path

import numpy as np

SR = 48000
OUT_DIR = Path(__file__).resolve().parents[1] / "assets" / "audio" / "sfx"


def ensure_stereo(x: np.ndarray) -> np.ndarray:
    if x.ndim == 1:
        return np.stack([x, x], axis=1)
    return x


def simple_room_reverb(stereo: np.ndarray, mix: float = 0.22, decay: float = 0.34) -> np.ndarray:
    """轻量立体声早期反射 + 温暖短尾混响（让乐器音像在真实空间里自然呼吸）。"""
    out = stereo.copy().astype(np.float64)
    taps_l = [(0.017, 0.42), (0.031, 0.30), (0.053, 0.22), (0.089, 0.16), (0.143, 0.10)]
    taps_r = [(0.021, 0.40), (0.037, 0.29), (0.061, 0.21), (0.101, 0.15), (0.157, 0.09)]
    wet = np.zeros_like(out)
    n = len(out)
    for dt, g in taps_l:
        off = int(dt * SR)
        if off < n:
            wet[off:, 0] += stereo[: n - off, 0] * g * decay * 2.2
    for dt, g in taps_r:
        off = int(dt * SR)
        if off < n:
            wet[off:, 1] += stereo[: n - off, 1] * g * decay * 2.2
    # 混响高频柔化（低通，避免金属感）
    alpha = 0.18
    for ch in (0, 1):
        y = np.zeros(n)
        for i in range(1, n):
            y[i] = y[i - 1] + alpha * (wet[i, ch] - y[i - 1])
        wet[:, ch] = y
    return (1.0 - mix) * out + mix * wet


def normalize_and_softclip(stereo: np.ndarray, target_peak: float = 0.80) -> np.ndarray:
    out = np.tanh(stereo * 1.15)
    peak = float(np.max(np.abs(out)) + 1e-9)
    return out * (target_peak / peak)


def fade_edges(stereo: np.ndarray, fade_in_ms: float = 4.0, fade_out_ms: float = 28.0) -> np.ndarray:
    out = stereo.copy()
    n = len(out)
    fi = min(n // 4, int(SR * fade_in_ms / 1000))
    fo = min(n // 3, int(SR * fade_out_ms / 1000))
    if fi > 0:
        out[:fi] *= np.linspace(0.0, 1.0, fi)[:, None]
    if fo > 0:
        out[-fo:] *= np.linspace(1.0, 0.0, fo)[:, None]
    return out


def pink_noise(n: int, seed: int = 42) -> np.ndarray:
    rng = np.random.default_rng(seed)
    white = rng.standard_normal(n)
    # 频域 1/f^0.55 粉红柔化
    spec = np.fft.rfft(white)
    freqs = np.fft.rfftfreq(n, 1.0 / SR)
    scale = 1.0 / np.maximum(freqs, 30.0) ** 0.55
    scale[0] = 0.0
    pink = np.fft.irfft(spec * scale, n=n)
    pink /= np.max(np.abs(pink)) + 1e-9
    return pink


def lowpass_onepole(sig: np.ndarray, cutoff_hz: float) -> np.ndarray:
    dt = 1.0 / SR
    rc = 1.0 / (2.0 * np.pi * max(20.0, cutoff_hz))
    alpha = dt / (rc + dt)
    out = np.zeros_like(sig)
    for i in range(1, len(sig)):
        out[i] = out[i - 1] + alpha * (sig[i] - out[i - 1])
    return out


def marimba_note(freq: float, dur: float, amp: float = 0.5, bright: float = 0.25) -> np.ndarray:
    """温润木琴/马林巴击键：基频 + 4倍木质共鸣泛音 + 极短木槌起音噪声。"""
    n = int(SR * dur)
    t = np.arange(n) / SR
    # 柔化起音避免咔哒爆音
    attack = 1.0 - np.exp(-t / 0.0035)
    body = (
        np.sin(2 * np.pi * freq * t) * np.exp(-t * 5.8)
        + 0.34 * bright * np.sin(2 * np.pi * freq * 3.98 * t) * np.exp(-t * 16.0)
        + 0.14 * np.sin(2 * np.pi * freq * 2.0 * t) * np.exp(-t * 10.5)
    )
    # 极轻微木槌击打感
    rng = np.random.default_rng(int(freq * 10))
    mallet = lowpass_onepole(rng.standard_normal(n), min(3200.0, freq * 3.5)) * np.exp(-t * 115.0) * 0.12
    return (body + mallet) * attack * amp


def celesta_note(freq: float, dur: float, amp: float = 0.4) -> np.ndarray:
    """清透钢片琴/水晶铃泛音（柔润不刺耳，类似绘本童话过关音）。"""
    n = int(SR * dur)
    t = np.arange(n) / SR
    attack = 1.0 - np.exp(-t / 0.004)
    sig = (
        np.sin(2 * np.pi * freq * t) * np.exp(-t * 3.6)
        + 0.24 * np.sin(2 * np.pi * freq * 2.002 * t) * np.exp(-t * 6.5)
        + 0.08 * np.sin(2 * np.pi * freq * 3.005 * t) * np.exp(-t * 11.0)
    )
    return sig * attack * amp


def warm_pad_chord(freqs: list[float], dur: float, amp: float = 0.3) -> np.ndarray:
    """温暖铜管/大提琴式柔滑和弦（极轻微失谐双声部，零塑料感）。"""
    n = int(SR * dur)
    t = np.arange(n) / SR
    env = np.sin(np.clip(t / max(0.05, dur * 0.18), 0, 1) * np.pi / 2) * np.exp(-np.maximum(0, t - dur * 0.2) * 2.6)
    out = np.zeros(n)
    for f in freqs:
        out += (
            0.55 * np.sin(2 * np.pi * f * t)
            + 0.22 * np.sin(2 * np.pi * (f * 1.003) * t)
            + 0.18 * np.sin(2 * np.pi * (f * 2.0) * t) * np.exp(-t * 2.2)
            + 0.06 * np.sin(2 * np.pi * (f * 3.0) * t) * np.exp(-t * 4.5)
        )
    return (out / max(1, len(freqs))) * env * amp


def pan(mono: np.ndarray, pos: float = 0.0) -> np.ndarray:
    """等功率声像定位 pos ∈ [-1, 1]。"""
    theta = (np.clip(pos, -1.0, 1.0) + 1.0) * (np.pi / 4.0)
    return np.stack([mono * np.cos(theta), mono * np.sin(theta)], axis=1)


def place(buf: np.ndarray, seg: np.ndarray, start_sec: float):
    s = int(start_sec * SR)
    e = min(len(buf), s + len(seg))
    if s < len(buf) and e > s:
        buf[s:e] += seg[: e - s]


def write_mp3(stereo: np.ndarray, out_path: Path, bitrate: str = "128k"):
    stereo = fade_edges(normalize_and_softclip(stereo, target_peak=0.82))
    pcm = np.clip(stereo * 32767.0, -32768, 32767).astype(np.int16)
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
        wav_path = Path(tf.name)
    try:
        with wave.open(str(wav_path), "wb") as wf:
            wf.setnchannels(2)
            wf.setsampwidth(2)
            wf.setframerate(SR)
            wf.writeframes(pcm.tobytes())
        subprocess.run(
            [
                "ffmpeg", "-y", "-i", str(wav_path),
                "-c:a", "libmp3lame", "-b:a", bitrate,
                "-ar", str(SR), "-ac", "2",
                str(out_path),
            ],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
    finally:
        wav_path.unlink(missing_ok=True)
    print(f"[SFX OK] {out_path.name} ({out_path.stat().st_size} bytes)")


def make_snap() -> np.ndarray:
    """轻盈温润的木质水滴轻叩（iOS/绘本级 UI 点击手感）。"""
    dur = 0.14
    n = int(SR * dur)
    t = np.arange(n) / SR
    click = np.sin(2 * np.pi * (520 + 260 * np.exp(-t * 55)) * t) * np.exp(-t * 42) * 0.55
    wood = marimba_note(660.0, dur, amp=0.35, bright=0.18)
    mix = pan(click + wood, 0.0)
    return simple_room_reverb(mix, mix=0.12, decay=0.22)


def make_ding() -> np.ndarray:
    """明朗悦耳的答对鼓励音：温暖马林巴 + 水晶钢片琴上行五声音阶（C5-E5-G5-C6）。"""
    dur = 0.92
    buf = np.zeros((int(SR * dur), 2))
    notes = [(0.00, 523.25, -0.25), (0.068, 659.25, 0.0), (0.136, 783.99, 0.25), (0.205, 1046.50, 0.08)]
    for t0, f, p in notes:
        seg = marimba_note(f, 0.60, amp=0.45, bright=0.22) + celesta_note(f, 0.60, amp=0.26)
        place(buf, pan(seg, p), t0)
    # 末尾加一颗柔润高音泛音收束
    place(buf, pan(celesta_note(1567.98, 0.58, amp=0.13), 0.15), 0.24)
    return simple_room_reverb(buf, mix=0.24, decay=0.38)


def make_bounce() -> np.ndarray:
    """温柔低沉的木鱼/大提琴提示音（G3 -> E3，不刺耳、不沮丧）。"""
    dur = 0.42
    buf = np.zeros((int(SR * dur), 2))
    place(buf, pan(marimba_note(220.0, 0.24, amp=0.62, bright=0.10), -0.10), 0.00)
    place(buf, pan(marimba_note(164.81, 0.30, amp=0.55, bright=0.06), 0.10), 0.095)
    return simple_room_reverb(buf, mix=0.18, decay=0.28)


def make_alarm() -> np.ndarray:
    """电影感柔和任务呼唤（温暖圆号双音 + 柔鼓轻垫，绝非刺耳蜂鸣警报！）。"""
    dur = 1.05
    buf = np.zeros((int(SR * dur), 2))
    # 轻柔低音鼓垫底
    n_k = int(SR * 0.28)
    tk = np.arange(n_k) / SR
    kick = np.sin(2 * np.pi * np.cumsum(110 * np.exp(-tk * 14) + 46) / SR) * np.exp(-tk * 9.5) * 0.42
    place(buf, pan(kick, 0.0), 0.00)
    # 温暖圆号呼唤双音（D4 -> A4 -> F#4+A4）
    place(buf, pan(warm_pad_chord([293.66, 440.0], 0.36, amp=0.44), -0.12), 0.02)
    place(buf, pan(warm_pad_chord([369.99, 440.0, 587.33], 0.62, amp=0.46), 0.10), 0.30)
    # 顶部一点星光提示
    place(buf, pan(celesta_note(880.0, 0.50, amp=0.14), 0.25), 0.34)
    return simple_room_reverb(buf, mix=0.28, decay=0.42)


def make_laser() -> np.ndarray:
    """厚重电影质感能量射束（丝滑扫频 + 低频脉冲 + 轻柔空气风声）。"""
    dur = 0.48
    n = int(SR * dur)
    t = np.arange(n) / SR
    freq = 90 + 780 * np.exp(-t * 9.5)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    beam = (np.sin(phase) * 0.62 + np.sin(phase * 0.5) * 0.30) * np.exp(-t * 5.6) * (1.0 - np.exp(-t / 0.006))
    whoosh = lowpass_onepole(pink_noise(n, seed=7), 1600) * np.exp(-t * 6.5) * 0.42
    sub = np.sin(2 * np.pi * np.cumsum(135 * np.exp(-t * 11) + 42) / SR) * np.exp(-t * 8.2) * 0.38
    stereo = np.stack([beam + whoosh * 1.1 + sub, beam + whoosh * 0.9 + sub], axis=1)
    return simple_room_reverb(stereo, mix=0.20, decay=0.30)


def make_shield() -> np.ndarray:
    """水晶竖琴护盾展开（温柔上行琶音 + 空气感泛音）。"""
    dur = 0.72
    buf = np.zeros((int(SR * dur), 2))
    freqs = [392.00, 493.88, 587.33, 783.99, 987.77]
    for i, f in enumerate(freqs):
        place(buf, pan(celesta_note(f, 0.50, amp=0.26), -0.45 + i * 0.22), i * 0.045)
    place(buf, ensure_stereo(warm_pad_chord([392.0, 587.33], 0.58, amp=0.18)), 0.02)
    return simple_room_reverb(buf, mix=0.30, decay=0.45)


def make_ultimate() -> np.ndarray:
    """史诗电影级必杀技音效（厚重低音鼓 + 温暖铜管齐鸣 + 璀璨星尘泛音）。"""
    dur = 1.65
    buf = np.zeros((int(SR * dur), 2))
    n = len(buf)
    t = np.arange(n) / SR
    # 蓄力上升风声
    rise_n = int(SR * 0.30)
    rise = lowpass_onepole(pink_noise(rise_n, seed=19), 1800) * np.linspace(0.05, 0.55, rise_n)
    place(buf, pan(rise, 0.0), 0.0)
    # 厚重定音鼓冲击
    nt = int(SR * 0.65)
    tt = np.arange(nt) / SR
    boom = np.sin(2 * np.pi * np.cumsum(140 * np.exp(-tt * 10) + 40) / SR) * np.exp(-tt * 4.5) * 0.65
    place(buf, pan(boom, 0.0), 0.24)
    # 大气和弦齐鸣（C 大调加九音）
    place(buf, ensure_stereo(warm_pad_chord([261.63, 329.63, 392.0, 523.25, 587.33], 1.25, amp=0.52)), 0.24)
    # 星光木琴与水晶铃洒满
    sparkles = [(0.26, 783.99, -0.4), (0.33, 987.77, 0.3), (0.40, 1046.5, -0.2), (0.48, 1318.5, 0.4), (0.56, 1567.98, 0.0)]
    for t0, f, p in sparkles:
        place(buf, pan(celesta_note(f, 0.85, amp=0.22), p), t0)
    return simple_room_reverb(buf, mix=0.32, decay=0.46)


def make_rain() -> np.ndarray:
    """自然细密轻雨 + 稀疏清亮水滴。"""
    dur = 1.60
    n = int(SR * dur)
    t = np.arange(n) / SR
    base_l = lowpass_onepole(pink_noise(n, seed=101), 2400) * 0.22
    base_r = lowpass_onepole(pink_noise(n, seed=202), 2300) * 0.22
    env = np.sin(np.clip(t / dur, 0, 1) * np.pi) ** 0.55
    buf = np.stack([base_l * env, base_r * env], axis=1)
    rng = np.random.default_rng(77)
    for _ in range(14):
        ts = float(rng.uniform(0.05, dur - 0.18))
        f = float(rng.uniform(680, 1350))
        p = float(rng.uniform(-0.7, 0.7))
        dn = int(SR * 0.10)
        td = np.arange(dn) / SR
        drop = np.sin(2 * np.pi * (f + 220 * np.exp(-td * 48)) * td) * np.exp(-td * 34) * 0.20
        place(buf, pan(drop, p), ts)
    return simple_room_reverb(buf, mix=0.24, decay=0.35)


def make_wind() -> np.ndarray:
    """自然轻柔山风拂过树梢。"""
    dur = 1.65
    n = int(SR * dur)
    t = np.arange(n) / SR
    lfo = 0.55 + 0.45 * np.sin(2 * np.pi * 0.65 * t - 0.5)
    env = np.sin(np.clip(t / dur, 0, 1) * np.pi) ** 0.7 * lfo
    nl = lowpass_onepole(pink_noise(n, seed=303), 920)
    nr = lowpass_onepole(pink_noise(n, seed=404), 860)
    buf = np.stack([nl * env * 0.55, nr * env * 0.55], axis=1)
    return simple_room_reverb(buf, mix=0.18, decay=0.28)


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    jobs = [
        ("sfx_snap.mp3", make_snap),
        ("sfx_ding.mp3", make_ding),
        ("sfx_bounce.mp3", make_bounce),
        ("sfx_alarm.mp3", make_alarm),
        ("sfx_laser.mp3", make_laser),
        ("sfx_shield.mp3", make_shield),
        ("sfx_ultimate.mp3", make_ultimate),
        ("sfx_rain.mp3", make_rain),
        ("sfx_wind.mp3", make_wind),
    ]
    for fname, fn in jobs:
        write_mp3(fn(), OUT_DIR / fname)


if __name__ == "__main__":
    main()
