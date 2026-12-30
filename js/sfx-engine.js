// ============================================================================
// sfx-engine.js — 蛋仔巅峰语文学院：纯 Web Audio 萌系合成音效与可选中文朗读
// 零外部音频文件依赖，支持 file:// 双击离线秒开
// ============================================================================
(function (global) {
  'use strict';

  const NS = (global.EggyAcademy = global.EggyAcademy || {});

  let audioCtx = null;
  let soundOn = true;
  let voiceOn = true;

  function ensureAudio() {
    if (!soundOn) return null;
    if (!audioCtx) {
      const AC = global.AudioContext || global.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(function () {});
    }
    return audioCtx;
  }

  function play(type) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    try {
      if (type === 'squish') {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(245 + Math.random() * 45, now);
        osc.frequency.exponentialRampToValueAtTime(140, now + 0.08);
        osc.frequency.exponentialRampToValueAtTime(300, now + 0.14);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.16, now + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        osc.connect(g).connect(ctx.destination);
        osc.start(now); osc.stop(now + 0.17);
      } else if (type === 'boing') {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(190, now);
        osc.frequency.exponentialRampToValueAtTime(510, now + 0.11);
        osc.frequency.exponentialRampToValueAtTime(330, now + 0.24);
        g.gain.setValueAtTime(0.14, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.27);
        osc.connect(g).connect(ctx.destination);
        osc.start(now); osc.stop(now + 0.28);
      } else if (type === 'gacha') {
        // 盲盒机咔嗒转盘 + 嘭变大
        [320, 400, 480, 640].forEach(function (f, i) {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'square';
          osc.frequency.setValueAtTime(f, now + i * 0.09);
          g.gain.setValueAtTime(0.05, now + i * 0.09);
          g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.07);
          osc.connect(g).connect(ctx.destination);
          osc.start(now + i * 0.09); osc.stop(now + i * 0.09 + 0.08);
        });
        const pop = ctx.createOscillator();
        const pg = ctx.createGain();
        pop.type = 'sine';
        pop.frequency.setValueAtTime(180, now + 0.42);
        pop.frequency.exponentialRampToValueAtTime(760, now + 0.56);
        pg.gain.setValueAtTime(0.20, now + 0.42);
        pg.gain.exponentialRampToValueAtTime(0.001, now + 0.68);
        pop.connect(pg).connect(ctx.destination);
        pop.start(now + 0.42); pop.stop(now + 0.70);
      } else if (type === 'eggy') {
        // 奶萌升调提示音
        [587.3, 880].forEach(function (f, i) {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(f, now + i * 0.09);
          osc.frequency.exponentialRampToValueAtTime(f * 1.18, now + i * 0.09 + 0.14);
          g.gain.setValueAtTime(0.11, now + i * 0.09);
          g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.16);
          osc.connect(g).connect(ctx.destination);
          osc.start(now + i * 0.09); osc.stop(now + i * 0.09 + 0.18);
        });
      } else if (type === 'slap') {
        const bufLen = Math.floor(ctx.sampleRate * 0.09);
        const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < bufLen; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.22));
        const noise = ctx.createBufferSource();
        noise.buffer = buf;
        const filt = ctx.createBiquadFilter();
        filt.type = 'bandpass'; filt.frequency.value = 1350; filt.Q.value = 1.2;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.28, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        noise.connect(filt).connect(g).connect(ctx.destination);
        noise.start(now);
        const osc = ctx.createOscillator();
        const g2 = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(460, now);
        osc.frequency.exponentialRampToValueAtTime(120, now + 0.18);
        g2.gain.setValueAtTime(0.14, now); g2.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
        osc.connect(g2).connect(ctx.destination);
        osc.start(now); osc.stop(now + 0.21);
      } else if (type === 'ice') {
        [980, 1320, 1760].forEach(function (f, idx) {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(f, now + idx * 0.035);
          osc.frequency.exponentialRampToValueAtTime(f * 0.72, now + idx * 0.035 + 0.14);
          g.gain.setValueAtTime(0.07, now + idx * 0.035);
          g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.035 + 0.18);
          osc.connect(g).connect(ctx.destination);
          osc.start(now + idx * 0.035); osc.stop(now + idx * 0.035 + 0.19);
        });
      } else if (type === 'shatter') {
        [2100, 1680, 2480, 1420].forEach(function (f, idx) {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(f, now + idx * 0.02);
          osc.frequency.exponentialRampToValueAtTime(f * 0.45, now + idx * 0.02 + 0.16);
          g.gain.setValueAtTime(0.09, now + idx * 0.02);
          g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.02 + 0.18);
          osc.connect(g).connect(ctx.destination);
          osc.start(now + idx * 0.02); osc.stop(now + idx * 0.02 + 0.19);
        });
      } else if (type === 'correct') {
        [523.25, 659.25, 783.99].forEach(function (f, idx) {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(f, now + idx * 0.06);
          g.gain.setValueAtTime(0.001, now + idx * 0.06);
          g.gain.linearRampToValueAtTime(0.11, now + idx * 0.06 + 0.02);
          g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.06 + 0.25);
          osc.connect(g).connect(ctx.destination);
          osc.start(now + idx * 0.06); osc.stop(now + idx * 0.06 + 0.26);
        });
      } else if (type === 'wrong') {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(145, now + 0.18);
        const filt = ctx.createBiquadFilter();
        filt.type = 'lowpass'; filt.frequency.value = 600;
        g.gain.setValueAtTime(0.07, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        osc.connect(filt).connect(g).connect(ctx.destination);
        osc.start(now); osc.stop(now + 0.24);
      } else if (type === 'crown') {
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach(function (f, idx) {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(f, now + idx * 0.065);
          g.gain.setValueAtTime(0.001, now + idx * 0.065);
          g.gain.linearRampToValueAtTime(0.11, now + idx * 0.065 + 0.02);
          g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.065 + 0.36);
          osc.connect(g).connect(ctx.destination);
          osc.start(now + idx * 0.065); osc.stop(now + idx * 0.065 + 0.38);
        });
      } else if (type === 'roll') {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(660, now + 0.25);
        osc.frequency.exponentialRampToValueAtTime(340, now + 0.55);
        g.gain.setValueAtTime(0.11, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
        osc.connect(g).connect(ctx.destination);
        osc.start(now); osc.stop(now + 0.6);
      }
    } catch (_e) {}
  }

  function speak(text) {
    if (!soundOn || !voiceOn) return;
    if (!('speechSynthesis' in global) || !text) return;
    try {
      global.speechSynthesis.cancel();
      const clean = String(text).replace(/[🎉✨👑🐟🛡️📦❄️🔥💛💙🩷🖤❤️🟢🎬🕵️‍♂️🏆]/g, '');
      const u = new SpeechSynthesisUtterance(clean);
      u.lang = 'zh-CN';
      u.rate = 1.08;
      u.pitch = 1.18;
      global.speechSynthesis.speak(u);
    } catch (_e) {}
  }

  function stopSpeak() {
    try {
      if ('speechSynthesis' in global) global.speechSynthesis.cancel();
    } catch (_e) {}
  }

  NS.SFX = {
    play: play,
    speak: speak,
    stopSpeak: stopSpeak,
    isEnabled: function () { return soundOn; },
    setEnabled: function (v) {
      soundOn = Boolean(v);
      if (!soundOn) stopSpeak();
    },
    toggle: function () {
      soundOn = !soundOn;
      if (!soundOn) stopSpeak();
      else play('boing');
      return soundOn;
    },
    setVoiceEnabled: function (v) { voiceOn = Boolean(v); }
  };
})(window);
