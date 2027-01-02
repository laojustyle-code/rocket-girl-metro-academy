// ============================================================================
// asset-manager.js — HD WebP Loader with Zero-404 Fallback Reuse Rules,
// Dynamic CSS Pose Overlays, Tablet GPU Memory Unloader, Cloned Voice MP3 ->
// TTS Fallback, WebAudio SFX Fallback, and Curriculum Vector SVG Renderer
// ============================================================================

import { ASSET_PATHS, IMAGE_FALLBACK_RULES } from './config.js?v=v56';
import { hasCloudXunfeiProxy } from './cloudbase-bridge.js?v=v56';

const missingImageCache = new Set();
const missingAudioCache = new Set();
let sharedAudioCtx = null;
let currentVoiceAudio = null;
let lastStylusTs = 0;

/**
 * 11寸平板主动式手写笔防掌触过滤：
 * - 检测到手写笔(pen)使用后 30 秒内，屏蔽手腕/手掌大面积 touch 误触
 * - 平时也过滤宽高超过 34px 的明显手掌误压
 */
export function isLikelyPalmTouch(e) {
  if (!e) return false;
  if (e.pointerType === 'pen') {
    lastStylusTs = Date.now();
    return false;
  }
  if (e.pointerType === 'touch') {
    const w = e.width || 0;
    const h = e.height || 0;
    const stylusActive = Date.now() - lastStylusTs < 30000;
    if (stylusActive && (w > 22 || h > 22)) return true;
    if (w > 34 || h > 34) return true;
  }
  return false;
}

/**
 * 展示层题目标题清洗：剥离原 JSON 里给数学/语文加的英文代号前缀（绝不改动原题库 JSON）
 * 例如："Regroup Laser 3: 整十数减两位数" -> "整十数减两位数"
 *      "By Function (按用途分)" -> "按用途分"
 */
export function cleanQuestDisplayTitle(title = '', isEnglish = false) {
  const raw = String(title || '').trim();
  if (!raw || isEnglish) return raw;
  // 处理 "By Function (按用途分)" 括号中文形态
  const parenCn = raw.match(/^[A-Za-z0-9\s\-&/]+[(（]([^)）]*[\u4e00-\u9fa5][^)）]*)[)）]\s*$/);
  if (parenCn && parenCn[1]) {
    return parenCn[1].trim();
  }
  // 处理 "Regroup Laser 3: 整十数减两位数" 冒号前缀形态
  const colonIdx = raw.search(/[:：]/);
  if (colonIdx > 0) {
    const prefix = raw.slice(0, colonIdx).trim();
    const rest = raw.slice(colonIdx + 1).trim();
    const prefixHasCn = /[\u4e00-\u9fa5]/.test(prefix);
    const restHasCn = /[\u4e00-\u9fa5]/.test(rest);
    if (!prefixHasCn && rest && restHasCn) {
      return rest;
    }
    if (/^(Regroup Laser|Two-Step Stream|Price Scanner|Vault Sonic Seal|Reactor Grid|Energy Array|Shopping Counter|Chant|Matrix|Route|Skyway|Frost)/i.test(prefix) && rest) {
      return rest;
    }
  }
  return raw;
}

/**
 * 数学题辅助小字过滤：屏蔽纯英文小提示（不含汉字），让二年级学生专注看中文题干与算式
 */
export function cleanMathSubNote(note = '') {
  const raw = String(note || '').trim();
  if (!raw) return '';
  if (!/[\u4e00-\u9fa5]/.test(raw) && /[A-Za-z]{3,}/.test(raw)) {
    return '';
  }
  return raw;
}

/**
 * 学生端界面保持清爽，不再向孩子展示技术来源/模拟打分等工程徽章
 */
export function getSpeechModeBadgeHtml(_settings) {
  return '';
}

function getAudioCtx() {
  if (!sharedAudioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx && sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

/**
 * Unloads large 4K/2K bitmap references inside a container before switching scenes
 * to protect 11-inch Android tablet browser VRAM.
 */
export function releaseSceneImages(container) {
  if (!container) return;
  const imgs = container.querySelectorAll('img');
  imgs.forEach((img) => {
    img.onload = null;
    img.onerror = null;
    img.removeAttribute('src');
  });
  container.innerHTML = '';
}

/**
 * Resolves logical asset key (e.g. rg_laser, bg_zone_city, villain_robot) to
 * an existing HD .webp file + CSS pose/theme class so zero 404 requests occur.
 */
export function resolveImageSpec(baseKey) {
  const rule = IMAGE_FALLBACK_RULES[baseKey];
  if (rule) {
    return {
      file: rule.file || `${baseKey}.webp`,
      poseClass: rule.poseClass || '',
      isHero: Boolean(rule.isHero),
      isVillain: Boolean(rule.isVillain),
      fallbackSvgOnly: Boolean(rule.fallbackSvgOnly)
    };
  }
  if (baseKey.startsWith('rg_')) {
    return { file: 'rg_idle.webp', poseClass: `rg-pose-${baseKey.slice(3)}`, isHero: true, isVillain: false, fallbackSvgOnly: false };
  }
  if (baseKey.startsWith('villain_')) {
    return { file: 'villain_fog.webp', poseClass: 'villain-theme-freeze', isHero: false, isVillain: true, fallbackSvgOnly: false };
  }
  if (baseKey.startsWith('bg_zone_')) {
    return { file: 'bg_zone_fog.webp', poseClass: 'bg-theme-city', isHero: false, isVillain: false, fallbackSvgOnly: false };
  }
  return { file: `${baseKey}.webp`, poseClass: '', isHero: false, isVillain: false, fallbackSvgOnly: false };
}

/**
 * Mounts HD WebP image using fallback reuse rules + CSS pose visual overlays.
 * For Rocket Girl poses (rg_flying / rg_laser / rg_happy), automatically mounts
 * jet thruster flame, dual eye heat-vision pulse nodes, and victory aura layers.
 */
export function mountSmartImage(container, baseKey, altText = '', fitMode = 'contain', extraClass = '') {
  if (!container) return;

  const spec = resolveImageSpec(baseKey);
  const srcPath = `${ASSET_PATHS.imgDir}${spec.file}?mv=m1`;

  // Fast path: if hero sprite is already mounted with the same file, only switch CSS pose classes cleanly
  const existingStage = container.querySelector('.smart-sprite-wrap');
  if (spec.isHero && existingStage && existingStage.dataset.assetFile === spec.file) {
    existingStage.className = `smart-sprite-wrap hero-sprite-wrap ${spec.poseClass} ${extraClass}`.trim();
    return;
  }

  releaseSceneImages(container);

  if (spec.fallbackSvgOnly || window.__CANVAS_PREVIEW__ || missingImageCache.has(spec.file)) {
    container.innerHTML = getCharacterOrSceneSvg(baseKey);
    return;
  }

  const wrap = document.createElement('div');
  wrap.className = [
    'smart-sprite-wrap',
    spec.isHero ? 'hero-sprite-wrap' : '',
    spec.isVillain ? 'villain-sprite-wrap' : '',
    spec.poseClass,
    extraClass
  ]
    .filter(Boolean)
    .join(' ');
  wrap.dataset.assetFile = spec.file;

  const img = document.createElement('img');
  img.decoding = 'async';
  img.alt = altText || baseKey;
  img.className = 'smart-sprite-img';
  img.style.width = '100%';
  img.style.height = '100%';
  img.style.objectFit = fitMode;
  img.draggable = false;

  img.onerror = () => {
    missingImageCache.add(spec.file);
    if (container.isConnected) {
      container.innerHTML = getCharacterOrSceneSvg(baseKey);
    }
  };

  img.src = srcPath;
  wrap.appendChild(img);

  // Rocket Girl dynamic CSS pose overlays (thruster flame, dual eye laser glow, victory halo)
  if (spec.isHero) {
    const aura = document.createElement('div');
    aura.className = 'rg-fx-layer rg-victory-aura';
    aura.setAttribute('aria-hidden', 'true');

    const flame = document.createElement('div');
    flame.className = 'rg-fx-layer rg-jet-flame';
    flame.setAttribute('aria-hidden', 'true');

    const eyes = document.createElement('div');
    eyes.className = 'rg-fx-layer rg-eye-glow-group';
    eyes.setAttribute('aria-hidden', 'true');
    eyes.innerHTML = `
      <span class="rg-eye-node rg-eye-left"></span>
      <span class="rg-eye-node rg-eye-right"></span>
    `;

    wrap.appendChild(aura);
    wrap.appendChild(flame);
    wrap.appendChild(eyes);
  }

  if (spec.isVillain) {
    const hitFlash = document.createElement('div');
    hitFlash.className = 'villain-hit-aura';
    hitFlash.setAttribute('aria-hidden', 'true');
    wrap.appendChild(hitFlash);
  }

  container.appendChild(wrap);
}

/**
 * Plays cloned voice MP3 from assets/audio/voice/ or falls back to speechSynthesis.
 * Returns a Promise that resolves when playback finishes (or immediately on fallback error).
 */
export function playVoice(filename, fallbackText, lang = 'en-US', enabled = true) {
  return new Promise((resolve) => {
    if (!enabled) {
      resolve();
      return;
    }
    stopVoice();

    let settled = false;
    const done = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };

    const speakFallback = () => {
      if (!fallbackText || !('speechSynthesis' in window)) {
        done();
        return;
      }
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(fallbackText);
        utter.lang = lang;
        utter.rate = lang.startsWith('en') ? 0.94 : 0.92;
        utter.pitch = 1.08;
        const voices = window.speechSynthesis.getVoices() || [];
        const preferred =
          voices.find(
            (v) =>
              v.lang &&
              v.lang.toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()) &&
              /female|samantha|zira|google|xiaoxiao|ting/i.test(v.name)
          ) || voices.find((v) => v.lang && v.lang.toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()));
        if (preferred) utter.voice = preferred;
        utter.onend = done;
        utter.onerror = done;
        window.speechSynthesis.speak(utter);
      } catch (_e) {
        done();
      }
    };

    if (!filename || window.__CANVAS_PREVIEW__ || missingAudioCache.has(filename)) {
      speakFallback();
      return;
    }

    try {
      const audio = new Audio(`${ASSET_PATHS.voiceDir}${filename}`);
      currentVoiceAudio = audio;
      audio.onended = done;
      audio.onerror = () => {
        missingAudioCache.add(filename);
        speakFallback();
      };
      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          // Autoplay blocked or missing audio: gracefully degrade without logging broken state
          speakFallback();
        });
      }
    } catch (_e) {
      speakFallback();
    }
  });
}

export function stopVoice() {
  if (currentVoiceAudio) {
    try {
      currentVoiceAudio.onended = null;
      currentVoiceAudio.onerror = null;
      currentVoiceAudio.pause();
      currentVoiceAudio.currentTime = 0;
    } catch (_e) {}
    currentVoiceAudio = null;
  }
  if ('speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch (_e) {}
  }
}

/**
 * Plays SFX from assets/audio/sfx/ or synthesizes crisp superhero audio via Web Audio API.
 */
export function playSfx(filename, enabled = true) {
  if (!enabled) return;

  if (filename && !window.__CANVAS_PREVIEW__ && !missingAudioCache.has(filename)) {
    try {
      const sfx = new Audio(`${ASSET_PATHS.sfxDir}${filename}?v=v59`);
      sfx.onerror = () => {
        missingAudioCache.add(filename);
        synthSfx(filename);
      };
      const p = sfx.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          synthSfx(filename);
        });
      }
      return;
    } catch (_e) {
      synthSfx(filename);
      return;
    }
  }
  synthSfx(filename);
}

function synthMarimbaTone(ctx, freq, startTime, dur = 0.28, amp = 0.14) {
  const osc = ctx.createOscillator();
  const overtone = ctx.createOscillator();
  const filt = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, startTime);
  overtone.type = 'triangle';
  overtone.frequency.setValueAtTime(freq * 2.0, startTime);
  const ovGain = ctx.createGain();
  ovGain.gain.setValueAtTime(0.18, startTime);
  ovGain.gain.exponentialRampToValueAtTime(0.001, startTime + dur * 0.45);
  filt.type = 'lowpass';
  filt.frequency.setValueAtTime(Math.min(3400, freq * 4), startTime);
  gain.gain.setValueAtTime(0.001, startTime);
  gain.gain.linearRampToValueAtTime(amp, startTime + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
  osc.connect(filt);
  overtone.connect(ovGain).connect(filt);
  filt.connect(gain).connect(ctx.destination);
  osc.start(startTime);
  overtone.start(startTime);
  osc.stop(startTime + dur + 0.02);
  overtone.stop(startTime + dur + 0.02);
}

function synthSfx(filename) {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  if (filename === 'sfx_laser.mp3') {
    const osc = ctx.createOscillator();
    const filt = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(98, now + 0.28);
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(1400, now);
    filt.frequency.exponentialRampToValueAtTime(280, now + 0.28);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.30);
    osc.connect(filt).connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.32);
  } else if (filename === 'sfx_ding.mp3') {
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
      synthMarimbaTone(ctx, freq, now + idx * 0.065, 0.38, 0.12);
    });
  } else if (filename === 'sfx_bounce.mp3') {
    synthMarimbaTone(ctx, 220.0, now, 0.18, 0.14);
    synthMarimbaTone(ctx, 164.81, now + 0.09, 0.24, 0.12);
  } else if (filename === 'sfx_alarm.mp3') {
    [293.66, 440.0].forEach((f) => synthMarimbaTone(ctx, f, now, 0.32, 0.09));
    [369.99, 440.0, 587.33].forEach((f) => synthMarimbaTone(ctx, f, now + 0.24, 0.48, 0.09));
  } else if (filename === 'sfx_shield.mp3') {
    [392.0, 493.88, 587.33, 783.99, 987.77].forEach((f, i) => {
      synthMarimbaTone(ctx, f, now + i * 0.045, 0.42, 0.09);
    });
  } else if (filename === 'sfx_ultimate.mp3') {
    [261.63, 329.63, 392.0, 523.25].forEach((f) => synthMarimbaTone(ctx, f, now, 0.72, 0.09));
    [783.99, 1046.5, 1318.5].forEach((f, i) => synthMarimbaTone(ctx, f, now + 0.08 + i * 0.07, 0.55, 0.08));
  } else if (filename === 'sfx_rain.mp3') {
    [680, 820, 740, 920, 790].forEach((freq, i) => {
      synthMarimbaTone(ctx, freq, now + i * 0.12, 0.22, 0.06);
    });
  } else if (filename === 'sfx_wind.mp3') {
    const bufferSize = Math.floor(ctx.sampleRate * 0.7);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / bufferSize) * Math.PI);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(620, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.11, now);
    noise.connect(filter).connect(gain).connect(ctx.destination);
    noise.start(now);
  } else {
    synthMarimbaTone(ctx, 660, now, 0.11, 0.11);
  }
}

/**
 * Built-in Vector SVG Fallback Portraits (Only used if an external WebP asset is completely missing)
 */
export function getCharacterOrSceneSvg(key) {
  if (key === 'map_metro_city' || key === 'bg_zone_city' || key === 'bg_zone_fog') {
    const fogTint = key === 'bg_zone_fog' ? '#1c3b57' : '#0e234a';
    return `<svg viewBox="0 0 1280 800" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="sky_${key}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#071229"/>
          <stop offset="60%" stop-color="${fogTint}"/>
          <stop offset="100%" stop-color="#17386e"/>
        </linearGradient>
      </defs>
      <rect width="1280" height="800" fill="url(#sky_${key})"/>
      <circle cx="1040" cy="140" r="68" fill="#ffd54f" opacity="0.22"/>
      <g fill="#102750" stroke="#29b6f6" stroke-opacity="0.32" stroke-width="2">
        <rect x="60" y="340" width="130" height="460"/>
        <rect x="220" y="250" width="160" height="550"/>
        <rect x="420" y="300" width="140" height="500"/>
        <rect x="600" y="190" width="180" height="610"/>
        <rect x="820" y="280" width="150" height="520"/>
        <rect x="1010" y="230" width="190" height="570"/>
      </g>
      <path d="M0 690 L1280 690" stroke="#18ffff" stroke-opacity="0.3" stroke-width="3"/>
    </svg>`;
  }

  if (key.startsWith('rg_')) {
    const isLaser = key === 'rg_laser';
    const isHappy = key === 'rg_happy';
    const isFlying = key === 'rg_flying';
    return `<svg viewBox="0 0 220 220" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="aura_${key}" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="${isLaser ? '#ff2e55' : '#18ffff'}" stop-opacity="0.45"/>
          <stop offset="100%" stop-color="#081124" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <circle cx="110" cy="110" r="98" fill="url(#aura_${key})"/>
      <path d="${isFlying ? 'M65 110 L25 185 L185 170 L148 110 Z' : 'M68 112 L48 196 L172 196 L152 112 Z'}" fill="#e51c44" stroke="#ff8a9d" stroke-width="2.5"/>
      <rect x="78" y="112" width="64" height="68" rx="18" fill="#1e88e5" stroke="#80d8ff" stroke-width="2.5"/>
      <polygon points="110,126 115,138 128,138 118,146 122,158 110,150 98,158 102,146 92,138 105,138" fill="#ffd54f"/>
      <circle cx="110" cy="74" r="36" fill="#ffe0bd" stroke="#ffd54f" stroke-width="3"/>
      <path d="M74 68 Q110 26 146 68 L142 50 Q110 20 78 50 Z" fill="#e51c44"/>
      <circle cx="97" cy="74" r="${isLaser ? 6 : 4.5}" fill="${isLaser ? '#ff1744' : '#0f1f3d'}"/>
      <circle cx="123" cy="74" r="${isLaser ? 6 : 4.5}" fill="${isLaser ? '#ff1744' : '#0f1f3d'}"/>
      ${isLaser ? '<line x1="97" y1="74" x2="215" y2="52" stroke="#ff1744" stroke-width="5"/><line x1="123" y1="74" x2="215" y2="58" stroke="#ffd54f" stroke-width="3"/>' : ''}
      <path d="${isHappy ? 'M96 90 Q110 104 124 90' : 'M99 92 Q110 99 121 92'}" stroke="#c62828" stroke-width="3" fill="none" stroke-linecap="round"/>
    </svg>`;
  }

  if (key === 'mayor_call') {
    return `<svg viewBox="0 0 160 160" xmlns="http://www.w3.org/2000/svg">
      <circle cx="80" cy="80" r="76" fill="#173469" stroke="#ffd54f" stroke-width="4"/>
      <rect x="44" y="104" width="72" height="46" rx="16" fill="#283593"/>
      <polygon points="80,108 73,138 80,145 87,138" fill="#ff2e55"/>
      <circle cx="80" cy="68" r="30" fill="#ffe0bd"/>
      <path d="M50 60 Q80 34 110 60" fill="#cfd8dc"/>
      <rect x="60" y="62" width="16" height="10" rx="3" fill="none" stroke="#ffd54f" stroke-width="2.5"/>
      <rect x="84" y="62" width="16" height="10" rx="3" fill="none" stroke="#ffd54f" stroke-width="2.5"/>
      <line x1="76" y1="67" x2="84" y2="67" stroke="#ffd54f" stroke-width="2.5"/>
      <path d="M70 84 Q80 91 90 84" stroke="#5d4037" stroke-width="3" fill="none"/>
    </svg>`;
  }

  const vColor = key === 'villain_fog' ? '#78909c' : key === 'villain_master' ? '#8e24aa' : '#ff5252';
  return `<svg viewBox="0 0 220 220" xmlns="http://www.w3.org/2000/svg">
    <circle cx="110" cy="110" r="90" fill="${vColor}" fill-opacity="0.2"/>
    <rect x="62" y="54" width="96" height="104" rx="22" fill="#263238" stroke="${vColor}" stroke-width="4"/>
    <line x1="110" y1="26" x2="110" y2="54" stroke="${vColor}" stroke-width="5"/>
    <circle cx="110" cy="24" r="9" fill="#ff1744"/>
    <polygon points="80,86 102,94 82,102" fill="#ffea00"/>
    <polygon points="140,86 118,94 138,102" fill="#ffea00"/>
    <rect x="82" y="122" width="56" height="14" rx="5" fill="#ff1744"/>
  </svg>`;
}

/**
 * Vector SVG Renderer for All Curriculum Teaching Props (Stationery, Fruits, Toys, Animals, Icons)
 */
export function renderItemSvg(svgType, colorHex = '#29b6f6') {
  const c = colorHex || '#29b6f6';
  switch (svgType) {
    case 'pencil':
      return `<svg viewBox="0 0 64 64"><rect x="14" y="26" width="32" height="12" rx="2" fill="${c}" transform="rotate(-35 32 32)"/><polygon points="46,12 54,20 48,24" fill="#ffe082"/><polygon points="51,14 55,18 52,20" fill="#263238"/></svg>`;
    case 'pen':
      return `<svg viewBox="0 0 64 64"><rect x="12" y="27" width="36" height="10" rx="5" fill="${c}" transform="rotate(-35 32 32)"/><circle cx="48" cy="16" r="4" fill="#ffd54f"/></svg>`;
    case 'crayon':
      return `<svg viewBox="0 0 64 64"><rect x="16" y="24" width="30" height="16" rx="3" fill="${c}"/><polygon points="46,24 56,32 46,40" fill="${c}"/><rect x="22" y="24" width="5" height="16" fill="#0d1b38" opacity="0.35"/></svg>`;
    case 'brush':
      return `<svg viewBox="0 0 64 64"><rect x="12" y="29" width="28" height="6" rx="3" fill="${c}"/><path d="M40 25 Q54 24 56 32 Q52 40 40 39 Z" fill="#ffb74d"/></svg>`;
    case 'box':
      return `<svg viewBox="0 0 64 64"><rect x="8" y="18" width="48" height="28" rx="7" fill="${c}" stroke="#fff" stroke-width="2"/><line x1="12" y1="32" x2="52" y2="32" stroke="#fff" stroke-width="2"/></svg>`;
    case 'folder':
      return `<svg viewBox="0 0 64 64"><path d="M8 18 L24 18 L29 24 L56 24 L56 50 L8 50 Z" fill="${c}" stroke="#fff" stroke-width="2"/></svg>`;
    case 'book':
      return `<svg viewBox="0 0 64 64"><rect x="12" y="10" width="40" height="44" rx="5" fill="${c}" stroke="#fff" stroke-width="2"/><line x1="20" y1="10" x2="20" y2="54" stroke="#fff" stroke-width="2"/><rect x="26" y="20" width="18" height="8" rx="2" fill="#fff" opacity="0.8"/></svg>`;
    case 'notebook':
      return `<svg viewBox="0 0 64 64"><rect x="14" y="10" width="38" height="44" rx="4" fill="${c}" stroke="#ffd54f" stroke-width="2"/><line x1="24" y1="22" x2="44" y2="22" stroke="#fff" stroke-width="2"/><line x1="24" y1="32" x2="44" y2="32" stroke="#fff" stroke-width="2"/><line x1="24" y1="42" x2="38" y2="42" stroke="#fff" stroke-width="2"/></svg>`;
    case 'badge_circle':
      return `<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="22" fill="${c}" stroke="#fff" stroke-width="3"/></svg>`;
    case 'badge_tri':
      return `<svg viewBox="0 0 64 64"><polygon points="32,10 54,50 10,50" fill="${c}" stroke="#fff" stroke-width="3"/></svg>`;
    case 'badge_sq':
      return `<svg viewBox="0 0 64 64"><rect x="12" y="12" width="40" height="40" rx="4" fill="${c}" stroke="#fff" stroke-width="3"/></svg>`;
    case 'cube':
    case 'blocks':
      return `<svg viewBox="0 0 64 64"><rect x="12" y="16" width="18" height="18" fill="${c}" stroke="#fff" stroke-width="2"/><rect x="30" y="16" width="18" height="18" fill="#29b6f6" stroke="#fff" stroke-width="2"/><rect x="12" y="34" width="18" height="18" fill="#ffd54f" stroke="#fff" stroke-width="2"/><rect x="30" y="34" width="18" height="18" fill="#66bb6a" stroke="#fff" stroke-width="2"/></svg>`;
    case 'ring':
    case 'metal_ring':
      return `<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="20" fill="none" stroke="${c}" stroke-width="6"/></svg>`;
    case 'rope':
      return `<svg viewBox="0 0 64 64"><path d="M14 44 Q32 8 50 44" fill="none" stroke="${c}" stroke-width="5"/><rect x="10" y="42" width="8" height="14" rx="3" fill="#ff7043"/><rect x="46" y="42" width="8" height="14" rx="3" fill="#ff7043"/></svg>`;
    case 'bear':
    case 'bunny':
    case 'robot_toy':
      return `<svg viewBox="0 0 64 64"><circle cx="20" cy="18" r="8" fill="${c}"/><circle cx="44" cy="18" r="8" fill="${c}"/><circle cx="32" cy="34" r="18" fill="${c}" stroke="#fff" stroke-width="2"/><circle cx="26" cy="31" r="2.5" fill="#111"/><circle cx="38" cy="31" r="2.5" fill="#111"/><circle cx="32" cy="38" r="3.5" fill="#fff"/></svg>`;
    case 'scooter':
      return `<svg viewBox="0 0 64 64"><line x1="16" y1="46" x2="48" y2="46" stroke="${c}" stroke-width="5"/><line x1="44" y1="46" x2="40" y2="16" stroke="${c}" stroke-width="4"/><line x1="33" y1="16" x2="47" y2="16" stroke="#ff7043" stroke-width="4"/><circle cx="16" cy="50" r="6" fill="#ffd54f"/><circle cx="48" cy="50" r="6" fill="#ffd54f"/></svg>`;
    case 'apple':
      return `<svg viewBox="0 0 64 64"><circle cx="32" cy="36" r="18" fill="#ef5350"/><path d="M32 18 Q36 10 42 14" stroke="#66bb6a" stroke-width="4" fill="none"/></svg>`;
    case 'pear':
      return `<svg viewBox="0 0 64 64"><path d="M32 14 Q40 14 42 28 Q50 38 46 48 Q32 56 18 48 Q14 38 22 28 Q24 14 32 14 Z" fill="#dce775"/><line x1="32" y1="8" x2="32" y2="15" stroke="#8d6e63" stroke-width="3"/></svg>`;
    case 'banana':
      return `<svg viewBox="0 0 64 64"><path d="M14 42 Q32 54 50 20 Q44 46 18 50 Z" fill="#ffee58" stroke="#fbc02d" stroke-width="2"/></svg>`;
    case 'grape':
      return `<svg viewBox="0 0 64 64"><g fill="#ab47bc" stroke="#e1bee7" stroke-width="1.2"><circle cx="24" cy="24" r="7"/><circle cx="38" cy="24" r="7"/><circle cx="19" cy="35" r="7"/><circle cx="31" cy="35" r="7"/><circle cx="43" cy="35" r="7"/><circle cx="26" cy="46" r="7"/><circle cx="37" cy="46" r="7"/></g><path d="M31 12 L31 18" stroke="#66bb6a" stroke-width="3"/></svg>`;
    case 'orange':
      return `<svg viewBox="0 0 64 64"><circle cx="32" cy="35" r="19" fill="#ffa726"/><circle cx="32" cy="15" r="4" fill="#66bb6a"/></svg>`;
    case 'kiwi':
      return `<svg viewBox="0 0 64 64"><circle cx="32" cy="34" r="19" fill="#8d6e63"/><circle cx="32" cy="34" r="14" fill="#9ccc65"/><circle cx="32" cy="34" r="5" fill="#f1f8e9"/></svg>`;
    case 'strawberry':
      return `<svg viewBox="0 0 64 64"><path d="M32 54 Q14 40 16 24 Q24 14 32 18 Q40 14 48 24 Q50 40 32 54 Z" fill="#ff2e55"/><polygon points="22,18 32,10 42,18 32,22" fill="#43a047"/><g fill="#fff59d"><circle cx="24" cy="28" r="1.8"/><circle cx="32" cy="30" r="1.8"/><circle cx="40" cy="28" r="1.8"/><circle cx="28" cy="39" r="1.8"/><circle cx="36" cy="39" r="1.8"/><circle cx="32" cy="46" r="1.8"/></g></svg>`;
    case 'mango':
      return `<svg viewBox="0 0 64 64"><path d="M22 16 Q44 12 48 32 Q50 50 28 52 Q14 48 16 32 Q17 20 22 16 Z" fill="#ffb300" stroke="#ff7043" stroke-width="2"/><path d="M28 14 Q36 8 42 12" stroke="#43a047" stroke-width="3.5" fill="none"/></svg>`;
    case 'watermelon':
      return `<svg viewBox="0 0 64 64"><path d="M10 26 A24 24 0 0 0 54 26 Z" fill="#2e7d32"/><path d="M14 26 A20 20 0 0 0 50 26 Z" fill="#ff5252"/><g fill="#212121"><circle cx="24" cy="34" r="2"/><circle cx="32" cy="39" r="2"/><circle cx="40" cy="34" r="2"/></g></svg>`;
    case 'pineapple':
      return `<svg viewBox="0 0 64 64"><polygon points="32,6 24,22 40,22" fill="#43a047"/><polygon points="22,10 24,24 32,20" fill="#2e7d32"/><polygon points="42,10 40,24 32,20" fill="#2e7d32"/><ellipse cx="32" cy="40" rx="15" ry="18" fill="#ffb300" stroke="#e65100" stroke-width="2"/><path d="M22 32 L42 48 M22 48 L42 32" stroke="#ef6c00" stroke-width="1.8"/></svg>`;
    case 'cherry':
      return `<svg viewBox="0 0 64 64"><path d="M24 36 Q28 16 38 14 Q36 22 42 36" fill="none" stroke="#43a047" stroke-width="3"/><circle cx="22" cy="42" r="11" fill="#d50032"/><circle cx="42" cy="44" r="11" fill="#e53935"/><circle cx="19" cy="38" r="3" fill="#ff8a9d"/><circle cx="39" cy="40" r="3" fill="#ff8a9d"/></svg>`;
    case 'coconut':
      return `<svg viewBox="0 0 64 64"><circle cx="32" cy="34" r="20" fill="#6d4c41"/><circle cx="32" cy="34" r="14" fill="#ffffff"/><circle cx="32" cy="34" r="8" fill="#e1f5fe"/></svg>`;
    case 'blueberry':
      return `<svg viewBox="0 0 64 64"><circle cx="24" cy="38" r="12" fill="#3949ab" stroke="#9fa8da" stroke-width="2"/><circle cx="40" cy="36" r="12" fill="#283593" stroke="#9fa8da" stroke-width="2"/><circle cx="32" cy="24" r="11" fill="#5c6bc0" stroke="#c5cae9" stroke-width="2"/></svg>`;
    case 'avocado':
      return `<svg viewBox="0 0 64 64"><path d="M32 10 Q42 12 45 28 Q49 46 32 54 Q15 46 19 28 Q22 12 32 10 Z" fill="#2e7d32"/><path d="M32 15 Q39 17 41 30 Q44 43 32 49 Q20 43 23 30 Q25 17 32 15 Z" fill="#c5e1a5"/><circle cx="32" cy="38" r="8" fill="#795548"/></svg>`;
    case 'rainbow':
      return `<svg viewBox="0 0 64 64"><path d="M10 46 A22 22 0 0 1 54 46" fill="none" stroke="#ff5252" stroke-width="5"/><path d="M15 46 A17 17 0 0 1 49 46" fill="none" stroke="#ffca28" stroke-width="5"/><path d="M20 46 A12 12 0 0 1 44 46" fill="none" stroke="#42a5f5" stroke-width="5"/></svg>`;
    case 'octopus':
      return `<svg viewBox="0 0 64 64"><circle cx="32" cy="26" r="15" fill="#ec407a"/><circle cx="27" cy="25" r="3" fill="#fff"/><circle cx="37" cy="25" r="3" fill="#fff"/><circle cx="27" cy="25" r="1.5" fill="#111"/><circle cx="37" cy="25" r="1.5" fill="#111"/><path d="M18 36 Q12 48 18 54 M26 38 Q24 50 28 54 M38 38 Q40 50 36 54 M46 36 Q52 48 46 54" stroke="#ec407a" stroke-width="4.5" stroke-linecap="round" fill="none"/></svg>`;
    case 'coral':
      return `<svg viewBox="0 0 64 64"><path d="M32 54 V24 M32 38 L18 22 M32 34 L46 20 M24 30 L16 32 M40 28 L50 32" stroke="#ff7043" stroke-width="6" stroke-linecap="round" fill="none"/></svg>`;
    case 'sun':
      return `<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="14" fill="#ffd54f"/><g stroke="#ffca28" stroke-width="3"><line x1="32" y1="6" x2="32" y2="14"/><line x1="32" y1="50" x2="32" y2="58"/><line x1="6" y1="32" x2="14" y2="32"/><line x1="50" y1="32" x2="58" y2="32"/></g></svg>`;
    case 'moon':
      return `<svg viewBox="0 0 64 64"><path d="M40 12 A20 20 0 1 0 48 46 A16 16 0 1 1 40 12 Z" fill="#fff176"/></svg>`;
    case 'star':
      return `<svg viewBox="0 0 64 64"><polygon points="32,8 39,23 55,25 43,36 46,52 32,44 18,52 21,36 9,25 25,23" fill="#ffd54f"/></svg>`;
    case 'cloud':
    case 'rain':
      return `<svg viewBox="0 0 64 64"><path d="M18 38 H46 A10 10 0 0 0 46 20 A13 13 0 0 0 22 18 A10 10 0 0 0 18 38 Z" fill="#81d4fa"/><line x1="24" y1="44" x2="20" y2="54" stroke="#29b6f6" stroke-width="3"/><line x1="34" y1="44" x2="30" y2="54" stroke="#29b6f6" stroke-width="3"/><line x1="44" y1="44" x2="40" y2="54" stroke="#29b6f6" stroke-width="3"/></svg>`;
    case 'dolphin':
      return `<svg viewBox="0 0 64 64"><path d="M10 38 Q18 18 40 20 Q46 14 48 16 Q46 21 50 24 Q56 26 56 30 Q49 32 42 32 Q30 32 22 40 L18 50 L12 44 L4 44 Z" fill="#29b6f6" stroke="#e1f5fe" stroke-width="1.8"/><path d="M26 32 Q36 36 44 31" fill="none" stroke="#b3e5fc" stroke-width="2"/><circle cx="46" cy="26" r="2.2" fill="#081124"/></svg>`;
    case 'seahorse':
      return `<svg viewBox="0 0 64 64"><path d="M36 10 Q46 10 44 20 L52 22 L43 26 Q42 36 34 40 Q42 48 34 54 Q26 56 26 48 Q26 44 30 44" fill="none" stroke="#ffb74d" stroke-width="7" stroke-linecap="round"/><circle cx="38" cy="18" r="2.2" fill="#081124"/><path d="M28 24 L19 28 L28 32" fill="#ffd54f"/></svg>`;
    case 'fish':
      return `<svg viewBox="0 0 64 64"><ellipse cx="30" cy="34" rx="18" ry="12" fill="#ff7043" stroke="#fff3e0" stroke-width="1.8"/><polygon points="48,34 60,24 58,44" fill="#ffab40"/><rect x="24" y="23" width="6" height="22" rx="2" fill="#ffffff" opacity="0.9"/><rect x="35" y="25" width="4" height="18" rx="1.5" fill="#ffffff" opacity="0.85"/><circle cx="20" cy="32" r="2.4" fill="#081124"/></svg>`;
    case 'turtle':
      return `<svg viewBox="0 0 64 64"><ellipse cx="32" cy="34" rx="18" ry="13" fill="#2e7d32" stroke="#a5d6a7" stroke-width="2"/><circle cx="52" cy="34" r="6" fill="#66bb6a"/><path d="M18 24 L12 18 M18 44 L12 50 M42 23 L48 16 M42 45 L48 52" stroke="#66bb6a" stroke-width="4.5" stroke-linecap="round"/><circle cx="54" cy="32" r="1.6" fill="#081124"/></svg>`;
    case 'crab':
      return `<svg viewBox="0 0 64 64"><ellipse cx="32" cy="38" rx="16" ry="11" fill="#e53935"/><path d="M18 32 L10 22 Q14 14 20 20 Z M46 32 L54 22 Q50 14 44 20 Z" fill="#ff5252"/><path d="M18 44 L10 50 M22 47 L16 54 M46 44 L54 50 M42 47 L48 54" stroke="#ef5350" stroke-width="3" stroke-linecap="round"/><circle cx="26" cy="28" r="2.5" fill="#fff"/><circle cx="38" cy="28" r="2.5" fill="#fff"/><circle cx="26" cy="28" r="1.2" fill="#111"/><circle cx="38" cy="28" r="1.2" fill="#111"/></svg>`;
    case 'jellyfish':
      return `<svg viewBox="0 0 64 64"><path d="M14 32 A18 18 0 0 1 50 32 Z" fill="#ce93d8" stroke="#f3e5f5" stroke-width="2"/><path d="M20 34 Q18 44 22 54 M28 34 Q30 46 26 56 M36 34 Q34 45 38 56 M44 34 Q46 44 42 54" stroke="#ba68c8" stroke-width="3" fill="none" stroke-linecap="round"/></svg>`;
    case 'starfish':
      return `<svg viewBox="0 0 64 64"><polygon points="32,8 39,24 56,26 43,38 47,55 32,46 17,55 21,38 8,26 25,24" fill="#ff8a65" stroke="#ffe0b2" stroke-width="2"/></svg>`;
    case 'meteor':
      return `<svg viewBox="0 0 64 64"><path d="M10 12 L42 36" stroke="#ffd54f" stroke-width="6" stroke-linecap="round"/><path d="M18 8 L46 32" stroke="#ff7043" stroke-width="3.5" stroke-linecap="round"/><circle cx="46" cy="40" r="10" fill="#ffab00" stroke="#fff59d" stroke-width="2"/></svg>`;
    case 'lightning':
      return `<svg viewBox="0 0 64 64"><polygon points="36,6 16,36 30,36 24,58 48,26 34,26" fill="#ffea00" stroke="#ff9100" stroke-width="2"/></svg>`;
    case 'shoe':
      return `<svg viewBox="0 0 64 64"><path d="M14 24 L28 24 L34 36 L52 38 L52 48 L14 48 Z" fill="#ff7043" stroke="#fff" stroke-width="2"/></svg>`;
    case 'flower':
      return `<svg viewBox="0 0 64 64"><g fill="#f48fb1"><circle cx="32" cy="18" r="9"/><circle cx="46" cy="28" r="9"/><circle cx="40" cy="44" r="9"/><circle cx="24" cy="44" r="9"/><circle cx="18" cy="28" r="9"/></g><circle cx="32" cy="32" r="8" fill="#ffd54f"/></svg>`;
    case 'tree':
      return `<svg viewBox="0 0 64 64"><rect x="28" y="38" width="8" height="18" fill="#8d6e63"/><circle cx="32" cy="26" r="17" fill="#66bb6a"/></svg>`;
    case 'compass':
      return `<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="22" fill="#10254a" stroke="#ffd54f" stroke-width="3"/><polygon points="32,14 38,32 26,32" fill="#ff2e55"/><polygon points="32,50 38,32 26,32" fill="#e0e0e0"/></svg>`;
    default:
      return `<svg viewBox="0 0 64 64"><rect x="12" y="12" width="40" height="40" rx="10" fill="${c}" stroke="#fff" stroke-width="2"/><circle cx="32" cy="32" r="10" fill="#ffd54f"/></svg>`;
  }
}

/**
 * Vector SVG Renderer for RMB Banknotes & Coins (denominations stored in 角 Jiao: 1, 5, 10, 50, 100, 200, 500)
 */
export function renderCurrencySvg(denomJiao) {
  const specs = {
    1: { isCoin: true, label: '1角', sub: '1 JIAO', bg: '#cfd8dc', ring: '#90a4ae', ink: '#102027' },
    5: { isCoin: true, label: '5角', sub: '5 JIAO', bg: '#ffd54f', ring: '#ffb300', ink: '#3e2723' },
    10: { isCoin: false, label: '1元', sub: '¥1 YUAN', bg: '#689f38', border: '#aed581' },
    50: { isCoin: false, label: '5元', sub: '¥5 YUAN', bg: '#7b1fa2', border: '#ce93d8' },
    100: { isCoin: false, label: '10元', sub: '¥10 YUAN', bg: '#1976d2', border: '#90caf9' },
    200: { isCoin: false, label: '20元', sub: '¥20 YUAN', bg: '#c66900', border: '#ffcc80' },
    500: { isCoin: false, label: '50元', sub: '¥50 YUAN', bg: '#00796b', border: '#80cbc4' }
  };
  const s = specs[denomJiao] || specs[10];
  if (s.isCoin) {
    return `<svg viewBox="0 0 72 72" width="64" height="64">
      <circle cx="36" cy="36" r="30" fill="${s.bg}" stroke="${s.ring}" stroke-width="4"/>
      <circle cx="36" cy="36" r="23" fill="none" stroke="${s.ink}" stroke-opacity="0.25" stroke-width="1.5"/>
      <text x="36" y="40" text-anchor="middle" fill="${s.ink}" font-size="16" font-weight="900">${s.label}</text>
    </svg>`;
  }
  return `<svg viewBox="0 0 116 64" width="98" height="54">
    <rect x="3" y="3" width="110" height="58" rx="8" fill="${s.bg}" stroke="${s.border}" stroke-width="3"/>
    <rect x="10" y="10" width="96" height="44" rx="4" fill="none" stroke="#ffffff" stroke-opacity="0.32" stroke-width="1.5"/>
    <text x="58" y="36" text-anchor="middle" fill="#ffffff" font-size="19" font-weight="900">${s.label}</text>
    <text x="58" y="50" text-anchor="middle" fill="#ffffff" fill-opacity="0.82" font-size="9" font-weight="700">${s.sub}</text>
  </svg>`;
}
