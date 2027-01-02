// ============================================================================
// engine-bird-rescue.js — 小鸟世界 · 大都会跨界特殊救援行动引擎 (v57)
// - 全新独立异世界特殊地图：5 座反派机械堡垒岛 × 6 题 = 30 道抓坑应用题
// - 节奏：先做数学题（先抓坑 -> 再破案），每做 2 题立刻由 Super Haley × Roxy
//   合力拉弹弓发射不同技能小鸟，轰碎机械乌鸦/发条机甲堡垒（零猪反派设计）！
// - 数学救援完成后，一键直通《唐宋好声音》新春音乐会专场听歌学唐诗宋词！
// - 支持手写笔/手指透明演算草稿板（防误触掌压）、Web Audio 实时弹弓与爆破音效
// ============================================================================

import { ASSET_PATHS } from './config.js?v=v56';
import { playSfx, stopVoice, isLikelyPalmTouch } from './asset-manager.js?v=v59';
import { syncAllFullscreenButtons } from './fullscreen-helper.js?v=v56';
import { evaluateMathVoiceExplain } from './api-deepseek.js?v=v58';
import { getUnlockedEggySkins } from './eggy-guest-stage.js?v=v56';
import {
  BirdExamController,
  loadBirdExamSeason2Pack,
  loadExamProgressMap
} from './engine-bird-exam.js?v=v68';

const EGGY_SKIN_HEX = {
  yellow: '#facc15',
  blue: '#38bdf8',
  pink: '#f472b6',
  green: '#4ade80',
  black: '#334155',
  red: '#ef4444'
};

/**
 * 卡关 4 次瞄准引导纯函数反解器：
 * 根据弹弓坐标、目标坐标、小鸟重力与弹射系数及是否存在前方防弹钢墙，搜索必中黄金拉点与预测轨迹。
 */
export function solveOptimalAimGuide({
  slingX = 225,
  slingY = 368,
  groundY = 486,
  targetX = 820,
  targetY = 430,
  gravity = 0.42,
  powerScale = 0.235,
  hasSteelWall = false,
  birdType = 'red'
} = {}) {
  const maxPull = 114;
  let best = null;
  for (let angDeg = 18; angDeg <= 68; angDeg += 2.5) {
    const rad = (angDeg * Math.PI) / 180;
    for (let pull = 58; pull <= maxPull; pull += 4) {
      const dragX = slingX - Math.cos(rad) * pull;
      const dragY = Math.min(groundY - 30, slingY + Math.sin(rad) * pull);
      const vx0 = (slingX - dragX) * powerScale;
      const vy0 = (slingY - dragY) * powerScale;
      let minDist = Infinity;
      let hitWall = false;
      const pts = [];
      let skillPt = null;
      for (let t = 2; t <= 92; t += 2) {
        const px = dragX + vx0 * t;
        const py = dragY + vy0 * t + 0.5 * gravity * t * t;
        if (py > groundY) break;
        if (hasSteelWall && px >= 655 && px <= 705 && py >= groundY - 224) {
          hitWall = true;
          break;
        }
        if (t % 4 === 0 && pts.length < 24) pts.push({ x: px, y: py });
        const d =
          birdType === 'white' && Math.abs(px - targetX) < 38 && py < targetY - 50 && py > 80
            ? Math.abs(px - targetX) * 0.45 + Math.abs(py - (groundY - 265)) * 0.35
            : Math.hypot(px - targetX, py - targetY);
        if (d < minDist) {
          minDist = d;
          if (!skillPt && t >= 12) {
            skillPt = { x: birdType === 'white' ? targetX : (dragX + px) / 2, y: birdType === 'white' ? Math.max(115, py) : Math.max(95, (dragY + py) / 2) };
          }
        }
      }
      if (hitWall) continue;
      // 对白公主优选高抛弧线，对飞镖黄优选平直高速弧线
      const stylePenalty = birdType === 'yellow' ? Math.abs(angDeg - 26) * 0.35 : birdType === 'white' ? Math.abs(angDeg - 54) * 0.35 : 0;
      const score = minDist + stylePenalty;
      if (!best || score < best.score) {
        best = {
          score,
          minDist,
          dragX: Math.round(dragX),
          dragY: Math.round(dragY),
          angDeg: Math.round(angDeg),
          pullPct: Math.round((pull / 118) * 100),
          pts,
          skillPt:
            birdType === 'white'
              ? { x: targetX, y: Math.max(120, groundY - 265) }
              : skillPt || { x: Math.round((slingX + targetX) * 0.55), y: Math.max(120, slingY - 120) }
        };
      }
    }
  }
  return best || {
    score: 999,
    minDist: 999,
    dragX: slingX - 82,
    dragY: slingY + 56,
    angDeg: 34,
    pullPct: 84,
    pts: [],
    skillPt: { x: 540, y: 240 }
  };
}

let BIRD_PACK_CACHE = null;
const BIRD_JOURNAL_STORAGE_KEY = 'rg_bird_voice_journal_v1';

export function loadBirdVoiceJournal() {
  try {
    const raw = window.localStorage.getItem(BIRD_JOURNAL_STORAGE_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch (_e) {
    return [];
  }
}

export function appendBirdVoiceJournal(entry) {
  const list = loadBirdVoiceJournal();
  const next = [entry, ...list].slice(0, 120);
  try {
    window.localStorage.setItem(BIRD_JOURNAL_STORAGE_KEY, JSON.stringify(next));
  } catch (_e) {}
  return next;
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function loadBirdRescuePack() {
  if (BIRD_PACK_CACHE) return BIRD_PACK_CACHE;
  const resp = await fetch('data/bird_rescue_math_30.json?v=v58');
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  BIRD_PACK_CACHE = await resp.json();
  return BIRD_PACK_CACHE;
}

export function getBirdRescueSolvedSet(progress = {}) {
  const arr = progress?.completedQuests?.bird_rescue;
  return new Set(Array.isArray(arr) ? arr : []);
}

export function getPoetEagleFeatherCount(progress = {}) {
  const bag = progress?.holidayGiftClaimed && typeof progress.holidayGiftClaimed === 'object'
    ? progress.holidayGiftClaimed
    : {};
  let earned = 0;
  for (const [k, v] of Object.entries(bag)) {
    if (v && k.startsWith('tangsong_poet_')) earned += 1;
  }
  return earned;
}

// ============================================================================
// 题干原文荧光笔划重点纯函数判定器（v67：彻底替代 3 选 1 按钮防盲点）
// ============================================================================
export function isCoreHighlightChar(ch) {
  return !/[\s，。、；：？！“”‘’（）()·《》,.?!]/.test(String(ch || ''));
}

export function computeTrapSpans(storyPrompt, trapWord) {
  const rawPrompt = String(storyPrompt || '');
  const chars = Array.from(rawPrompt);
  const totalCoreCount = chars.reduce((acc, ch) => acc + (isCoreHighlightChar(ch) ? 1 : 0), 0);
  const parts = String(trapWord || '')
    .split('……')
    .map((p) => p.trim())
    .filter(Boolean);

  const spans = [];
  let searchFrom = 0;
  for (const part of parts) {
    let utf16Start = rawPrompt.indexOf(part, searchFrom);
    if (utf16Start < 0) utf16Start = rawPrompt.indexOf(part);
    if (utf16Start < 0) continue;
    const start = Array.from(rawPrompt.slice(0, utf16Start)).length;
    const partLen = Array.from(part).length;
    const end = start + partLen - 1;
    let coreLen = 0;
    for (let i = start; i <= end && i < chars.length; i++) {
      if (isCoreHighlightChar(chars[i])) coreLen += 1;
    }
    spans.push({ text: part, start, end, coreLen });
    searchFrom = utf16Start + part.length;
  }

  let primarySpan = spans[0] || { text: '', start: 0, end: -1, coreLen: 0 };
  for (const sp of spans) {
    if (sp.coreLen > primarySpan.coreLen) primarySpan = sp;
  }

  const countCoreInRange = (s, e) => {
    let cnt = 0;
    for (let i = Math.max(0, s); i <= Math.min(chars.length - 1, e); i++) {
      if (isCoreHighlightChar(chars[i])) cnt += 1;
    }
    return cnt;
  };

  // 计算连续划错 ≥ 3 次时的「Roxy 放大镜缩小范围」区间
  const isClauseStop = (ch) => /[，。；：？！]/.test(ch);
  let scopeStart = primarySpan.start;
  let scopeEnd = primarySpan.end;
  if (primarySpan.end >= primarySpan.start) {
    while (scopeStart > 0 && !isClauseStop(chars[scopeStart - 1])) scopeStart -= 1;
    while (scopeEnd < chars.length - 1 && !isClauseStop(chars[scopeEnd + 1])) scopeEnd += 1;

    const maxScopeCore = Math.max(primarySpan.coreLen + 6, Math.floor(totalCoreCount * 0.65));
    if (countCoreInRange(scopeStart, scopeEnd) < primarySpan.coreLen + 6) {
      let candStart = scopeStart;
      if (candStart > 0) {
        let p = candStart - 1;
        while (p > 0 && isClauseStop(chars[p])) p -= 1;
        while (p > 0 && !isClauseStop(chars[p - 1])) p -= 1;
        candStart = p;
      }
      let candEnd = scopeEnd;
      if (candEnd < chars.length - 1) {
        let n = candEnd + 1;
        while (n < chars.length - 1 && isClauseStop(chars[n])) n += 1;
        while (n < chars.length - 1 && !isClauseStop(chars[n + 1])) n += 1;
        candEnd = n;
      }
      const tryLeft = candStart < scopeStart && countCoreInRange(candStart, scopeEnd) <= maxScopeCore;
      const tryRight = candEnd > scopeEnd && countCoreInRange(scopeStart, candEnd) <= maxScopeCore;
      if (tryLeft && (!tryRight || countCoreInRange(candStart, scopeEnd) <= countCoreInRange(scopeStart, candEnd))) {
        scopeStart = candStart;
      } else if (tryRight) {
        scopeEnd = candEnd;
      }
    }
    // 跳过最首尾无意义的标点/空格
    while (scopeStart < scopeEnd && !isCoreHighlightChar(chars[scopeStart])) scopeStart += 1;
    while (scopeEnd > scopeStart && !isCoreHighlightChar(chars[scopeEnd])) scopeEnd -= 1;
  }

  return {
    chars,
    totalCoreCount,
    spans,
    primarySpan,
    clueScope: { start: scopeStart, end: scopeEnd }
  };
}

export function buildTrapCategoryClue(quest = {}) {
  const hay = `${quest.category || ''} ${quest.title || ''} ${quest.trapWord || ''}`;
  if (/单位|只转双|厘米换米/.test(hay)) {
    return '💡 Roxy 线索：擦亮眼睛看看题目的【单位】有没有偷偷变身哦！';
  }
  if (/人数|老师|朋友|免票/.test(hay)) {
    return '💡 Roxy 线索：仔细数一数一共有【几个人】参加，别漏掉自己或悄悄免票的人哦！';
  }
  if (/干扰项|多余/.test(hay)) {
    return '💡 Roxy 线索：先看最后问什么，找出题干里故意混进来捣乱的【多余条件】哦！';
  }
  if (/重叠|下滑|折返|买七赠一|差|不变/.test(hay)) {
    return '💡 Roxy 线索：找找题目里藏着的【特殊规则或隐藏变化】（比如重叠、下滑、促销、差几本）！';
  }
  return '💡 Roxy 线索：先读最后一句话看清楚问什么，再回头找那个决定用加法、乘法还是除法的关键条件！';
}

export function evaluateTrapHighlight(quest, startIdx, endIdx) {
  const { chars, totalCoreCount, spans, primarySpan } = computeTrapSpans(quest?.storyPrompt, quest?.trapWord);
  if (!chars.length || primarySpan.coreLen <= 0) {
    return { status: 'wrong', pickedText: '', message: '题目数据暂时异常，请刷新重试。' };
  }
  const s = Math.max(0, Math.min(startIdx, endIdx));
  const e = Math.min(chars.length - 1, Math.max(startIdx, endIdx));
  const pickedText = chars.slice(s, e + 1).join('').trim();

  const countCore = (a, b) => {
    let cnt = 0;
    for (let i = Math.max(0, a); i <= Math.min(chars.length - 1, b); i++) {
      if (isCoreHighlightChar(chars[i])) cnt += 1;
    }
    return cnt;
  };
  const overlapCoreBetween = (a1, b1, a2, b2) => {
    const lo = Math.max(a1, a2);
    const hi = Math.min(b1, b2);
    if (lo > hi) return 0;
    return countCore(lo, hi);
  };

  const pickedCoreCount = countCore(s, e);
  if (pickedCoreCount === 0) {
    return {
      status: 'empty',
      pickedText,
      message: '请划出题干里的文字，不要只点到标点或空格哦！'
    };
  }

  // 防整句全划作弊（too_long）
  let maxAllowedCore = Math.max(
    primarySpan.coreLen + 5,
    Math.min(Math.floor(totalCoreCount * 0.55), Math.max(primarySpan.coreLen + 8, Math.ceil(primarySpan.coreLen * 1.9)))
  );
  const firstSpan = spans[0];
  const lastSpan = spans[spans.length - 1];
  const wrapsAllSpans =
    spans.length > 1 && s >= firstSpan.start - 2 && e <= lastSpan.end + 2;
  if (wrapsAllSpans) {
    const spanBridgeCore = countCore(firstSpan.start, lastSpan.end);
    maxAllowedCore = Math.max(maxAllowedCore, spanBridgeCore + 4);
  }

  if (pickedCoreCount > maxAllowedCore) {
    return {
      status: 'too_long',
      pickedText,
      message: '🖍️ 你把大半句话都划上啦！只划出最关键、最容易算错的那几个字哦，点「🧹 重划」收窄一点吧！'
    };
  }

  const overlapCore = overlapCoreBetween(s, e, primarySpan.start, primarySpan.end);
  const recall = overlapCore / primarySpan.coreLen;
  const precision = overlapCore / pickedCoreCount;

  // 专项教学校验 1：漏掉主角自己（如“方方和他的 3 个好朋友”）
  if (/(和他的|和她的)/.test(primarySpan.text) && overlapCore >= 2 && s > primarySpan.start + 1) {
    return {
      status: 'almost',
      pickedText,
      message: '👀 很接近啦！你划出了好朋友，再往前看两个字——还有谁也在一起呢？把 TA 一起划进来！'
    };
  }

  // 专项教学校验 2：多段题只划到短辅段（如 br_24 只划 “5 根”）
  if (spans.length > 1 && overlapCore === 0) {
    const hitSecondary = spans.some(
      (sp) => sp !== primarySpan && overlapCoreBetween(s, e, sp.start, sp.end) >= Math.min(2, sp.coreLen)
    );
    if (hitSecondary) {
      return {
        status: 'almost',
        pickedText,
        message: '👀 找到一个线索啦！再往后读读，它们合在一起时哪里会变短或变化？把后面那个关键条件也划出来！'
      };
    }
  }

  // 精准过关判定（match）
  const isShortUnitTrap =
    primarySpan.coreLen <= 4 && /多少/.test(primarySpan.text) && /(双|米)$/.test(primarySpan.text);
  if (isShortUnitTrap && s <= primarySpan.end && e >= primarySpan.end && pickedCoreCount <= 10) {
    return { status: 'match', pickedText };
  }
  if (primarySpan.coreLen <= 4 && overlapCore >= 2 && precision >= 0.35 && pickedCoreCount <= 10) {
    return { status: 'match', pickedText };
  }
  const coversAllMulti =
    spans.length > 1 &&
    overlapCoreBetween(s, e, firstSpan.start, firstSpan.end) >= firstSpan.coreLen &&
    recall >= 0.6;
  if (
    coversAllMulti ||
    (primarySpan.coreLen >= 5 &&
      ((recall >= 0.5 && precision >= 0.35) || (overlapCore >= 5 && recall >= 0.45 && precision >= 0.35)))
  ) {
    return { status: 'match', pickedText };
  }

  // 近中鼓励（almost）
  if (overlapCore >= 2 && recall >= 0.25) {
    return {
      status: 'almost',
      pickedText,
      message: '👀 已经摸到陷阱边啦！再把前后相关的几个字一起划完整试试！'
    };
  }

  // 划错（wrong）
  return {
    status: 'wrong',
    pickedText,
    message: `🤔 你划的「${pickedText}」只是普通信息哦！再把题目慢声读一遍，哪几个字不看清最容易算错？`
  };
}

// 轻量 Web Audio 拟真弹弓与爆破音效（无外链依赖）
class BirdSfxSynth {
  constructor(isEnabledFn) {
    this.isEnabledFn = isEnabledFn || (() => true);
    this.ctx = null;
  }

  ensureCtx() {
    if (!this.isEnabledFn()) return null;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!this.ctx) this.ctx = new AC();
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return this.ctx;
    } catch (_e) {
      return null;
    }
  }

  tone(freqStart, freqEnd, dur = 0.16, type = 'sine', gainVal = 0.16, cutoffHz = 2200) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const flt = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = type === 'square' || type === 'sawtooth' ? 'triangle' : type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + dur);
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(cutoffHz, now);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(gainVal, now + Math.min(0.012, dur * 0.18));
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(flt);
    flt.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  noiseBurst(dur = 0.22, gainVal = 0.22, lowpassHz = 900) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.45);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.value = lowpassHz;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, ctx.currentTime);
    g.gain.linearRampToValueAtTime(gainVal, ctx.currentTime + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(ctx.destination);
    src.start();
  }

  playStretch() {
    this.tone(145, 198, 0.08, 'sine', 0.06, 600);
    this.noiseBurst(0.05, 0.04, 700);
  }
  playLaunch(birdType) {
    // 弹弓木弹与破空风声（更像真实弹射而不是电子激光）
    this.tone(180, 390, 0.14, 'triangle', 0.13, 950);
    this.noiseBurst(0.18, 0.16, 1300);
    if (birdType === 'yellow') setTimeout(() => this.noiseBurst(0.16, 0.18, 2200), 45);
    else if (birdType === 'blue') setTimeout(() => this.tone(660, 990, 0.11, 'sine', 0.10, 1800), 45);
    else if (birdType === 'black') setTimeout(() => this.tone(175, 82, 0.18, 'sine', 0.15, 480), 45);
    else setTimeout(() => this.tone(420, 620, 0.12, 'sine', 0.10, 1400), 40);
  }
  playSkill(birdType) {
    if (birdType === 'black' || birdType === 'poet_eagle') {
      this.noiseBurst(0.42, 0.30, 520);
      this.tone(125, 36, 0.38, 'sine', 0.24, 380);
    } else if (birdType === 'yellow') {
      this.noiseBurst(0.22, 0.24, 2400);
      this.tone(320, 960, 0.18, 'triangle', 0.12, 1600);
    } else if (birdType === 'blue') {
      this.tone(659, 880, 0.09, 'sine', 0.10, 1800);
      setTimeout(() => this.tone(784, 1046, 0.10, 'sine', 0.10, 2000), 65);
      setTimeout(() => this.tone(988, 1318, 0.12, 'sine', 0.10, 2200), 130);
    } else if (birdType === 'white') {
      this.tone(360, 680, 0.18, 'sine', 0.12, 1200);
      this.noiseBurst(0.24, 0.16, 720);
    } else {
      this.tone(340, 580, 0.16, 'sine', 0.11, 1200);
      this.noiseBurst(0.14, 0.14, 1000);
    }
  }
  playHit(mat = 'wood') {
    if (mat === 'ice') {
      this.tone(1480, 1120, 0.09, 'sine', 0.08, 3200);
      this.noiseBurst(0.13, 0.12, 3400);
    } else if (mat === 'stone') {
      this.tone(125, 58, 0.16, 'sine', 0.20, 420);
      this.noiseBurst(0.18, 0.18, 480);
    } else {
      this.tone(215, 96, 0.11, 'sine', 0.14, 720);
      this.noiseBurst(0.11, 0.14, 1050);
    }
  }
  playBotDefeat() {
    this.tone(360, 150, 0.14, 'triangle', 0.12, 850);
    this.noiseBurst(0.14, 0.12, 950);
    setTimeout(() => this.tone(523.25, 783.99, 0.16, 'sine', 0.11, 1800), 90);
  }
  playVictory() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      setTimeout(() => this.tone(f, f, 0.34, 'sine', 0.12, 2200), idx * 95);
    });
  }
}

export class BirdRescueEngine {
  constructor({
    overlayEl,
    iseRecorder,
    getSettings,
    getProgress,
    onQuestSolved,
    onQuestMistake,
    onIslandCleared,
    onVoiceExplainLogged,
    onExamArchiveUpdate,
    onOpenEggyEncore,
    onOpenTangSongConcert,
    onReplayTeaser,
    onToast
  } = {}) {
    this.overlayEl = overlayEl;
    this.iseRecorder = iseRecorder || null;
    this.getSettings = getSettings || (() => ({}));
    this.getProgress = getProgress || (() => ({}));
    this.onQuestSolved = onQuestSolved || null;
    this.onQuestMistake = onQuestMistake || null;
    this.onIslandCleared = onIslandCleared || null;
    this.onVoiceExplainLogged = onVoiceExplainLogged || null;
    this.onExamArchiveUpdate = onExamArchiveUpdate || null;
    this.onOpenEggyEncore = onOpenEggyEncore || null;
    this.onOpenTangSongConcert = onOpenTangSongConcert || null;
    this.onReplayTeaser = onReplayTeaser || null;
    this.onToast = onToast || null;

    this.pack = null;
    this.examPack = null;
    this.season = 's2'; // 's2' = 期末特攻队 6 关 | 's1' = 八大应用题 30 题 5 岛
    this.examCtrl = null;
    this.activeExamObj = null;
    this.rewardWaveIdx = 0;
    this.rewardTotalWaves = 3;
    this.rewardTimerSec = 180;
    this.rewardTimerId = null;
    this.rewardBonusRate = 1;
    this.waveFailCountMap = {}; // waveKey -> 连败次数（>= 4 自动触发瞄准引导！）
    this.aimGuideActive = false;
    this.cachedAimGuide = null;
    this.isOpen = false;
    this.view = 'map'; // 'map' | 'quiz' | 'slingshot' | 'journal' | 'exam'
    this.journalReturnView = 'map';
    this.currentIslandId = 'island_1';
    this.currentWaveIdx = 0; // 0, 1, 2 (每波 2 题 -> 弹射 1 次)
    this.currentQuestIdxInWave = 0; // 0 or 1
    this.waveQuests = [];
    this.waveFireBoostSlots = {}; // subIdx -> boolean（语音说题通过授予本槽小鸟 🔥 1.5× 暴击金焰！）

    // 抓坑破案 & 语音说题状态
    this.trapSolved = false;
    this.trapWrongCount = 0;
    this.hlStart = -1;
    this.hlEnd = -1;
    this.hlTapAnchor = -1;
    this.hlWrongRange = null;
    this.hlFeedback = null;
    this.trapCooldownSec = 0;
    this.trapCooldownTimer = null;
    this.answerInput = '';
    this.answerWrongCount = 0;
    this.showHintBox = false;
    this.justSolvedBanner = false;
    this.scratchOpen = false;
    this.scratchMode = 'pen';
    this.isVoiceRecording = false;
    this.voiceStatusText = '';
    this.voiceTranscript = '';
    this.voiceEvaluating = false;
    this.voiceReview = null;
    this.browserSpeechRec = null;

    // 弹弓物理与顶级动画特效状态
    this.rafId = null;
    this.canvas = null;
    this.ctx = null;
    this.stageW = 1120;
    this.stageH = 560;
    this.groundY = 486;
    this.slingX = 225;
    this.slingY = 368;
    this.birdQueue = [];
    this.activeBird = null;
    this.extraProjectiles = [];
    this.blocks = [];
    this.enemies = [];
    this.particles = [];
    this.shockwaves = [];
    this.floatTexts = [];
    this.afterimages = [];
    this.isDragging = false;
    this.dragX = this.slingX;
    this.dragY = this.slingY;
    this.bandVibAmp = 0;
    this.bandVibPhase = 0;
    this.shakeTimer = 0;
    this.hitStopFrames = 0;
    this.slowMoFrames = 0;
    this.sceneFrame = 0;
    this.heroCheerTimer = 0;
    this.heroBubbleText = '我和 Roxy 一起拉弹弓！往后拖小鸟瞄准机械反派！';
    this.waveScore = 0;
    this.waveFinished = false;
    this.waveWon = false;
    this.eagleUsedThisWave = false;
    this.slingshotMode = 'full_rescue'; // 'intro_red' | 'blocked_trial' | 'full_rescue'
    this.introCleared = false;
    this.cageOpenFlash = 0;
    this.settleFrames = 0;
    this.lastStretchSfxAt = 0;

    // 角色图像缓存（Haley, Roxy, Boss）
    this.imgCache = {};
    this.sfx = new BirdSfxSynth(() => this.getSettings?.().sfxEnabled !== false);
  }

  preloadSprite(src) {
    if (!src) return null;
    if (this.imgCache[src]) return this.imgCache[src];
    const im = new Image();
    im.src = src;
    this.imgCache[src] = im;
    return im;
  }

  getWaveKey() {
    if (this.slingshotMode === 'exam_reward') {
      return `exam_${this.activeExamObj?.id || 'r'}_w${this.rewardWaveIdx}`;
    }
    return `${this.currentIslandId}_w${this.currentWaveIdx}_${this.slingshotMode}`;
  }

  injectEggyBirdMeta() {
    if (!this.pack || !this.pack.birds) return;
    const skins = getUnlockedEggySkins(this.getProgress());
    const activeSkin = skins.includes('yellow') ? 'yellow' : skins[0] || 'yellow';
    this.pack.birds.eggy_roll = {
      id: 'eggy_roll',
      name: '滚蛋蛋仔',
      enName: 'Eggy Roll',
      color: EGGY_SKIN_HEX[activeSkin] || '#facc15',
      belly: '#fef9c3',
      eggySkin: activeSkin,
      weightLabel: '🥚 蛋仔彩蛋 · 弹跳冲锋',
      powerScale: 0.246,
      gravity: 0.39,
      mass: 1.55,
      skillTitle: '滚蛋连跳护盾球',
      skillTip: '蛋仔派对客串彩蛋！点屏变身金色霓虹球高速前滚+高弹性连跳 3 次撞飞全场！',
      radius: 24
    };
  }

  clearRewardTimer() {
    if (this.rewardTimerId) {
      clearInterval(this.rewardTimerId);
      this.rewardTimerId = null;
    }
  }

  startRewardCountdown(sec = 180) {
    this.clearRewardTimer();
    this.rewardTimerSec = Math.max(30, Math.floor(sec));
    this.rewardTimerId = setInterval(() => {
      if (!this.isOpen || this.view !== 'slingshot' || this.slingshotMode !== 'exam_reward') {
        this.clearRewardTimer();
        return;
      }
      this.rewardTimerSec = Math.max(0, this.rewardTimerSec - 1);
      const pill = document.getElementById('br-reward-timer');
      if (pill) {
        const m = String(Math.floor(this.rewardTimerSec / 60)).padStart(2, '0');
        const s = String(this.rewardTimerSec % 60).padStart(2, '0');
        pill.textContent = `⏱️ 畅玩倒计时 ${m}:${s}`;
        pill.classList.toggle('is-urgent', this.rewardTimerSec <= 25);
      }
      if (this.rewardTimerSec === 0) {
        this.clearRewardTimer();
        if (!this.waveFinished) {
          this.onToast?.('⏰ 3 分钟畅玩时间到啦！好棒的表现，下次继续闯关！', 3000);
          this.finishSlingshotWave(true, { timeUp: true });
        }
      }
    }, 1000);
  }

  async open({ islandId = '', season = '' } = {}) {
    if (!this.overlayEl) return;
    try {
      this.pack = await loadBirdRescuePack();
      this.examPack = await loadBirdExamSeason2Pack().catch(() => ({ exams: [] }));
      this.injectEggyBirdMeta();
    } catch (_err) {
      if (this.onToast) this.onToast('小鸟世界题库加载失败，请刷新重试', 2600);
      return;
    }

    if (season === 's1' || season === 's2') this.season = season;
    this.preloadSprite('assets/img/hero_haley_idle.webp');
    this.preloadSprite('assets/img/rg_idle.webp');
    this.preloadSprite('assets/img/mayor_call.webp');
    (this.pack.islands || []).forEach((isl) => this.preloadSprite(isl.bossAsset));

    this.isOpen = true;
    this.stopSlingshotLoop();
    this.clearRewardTimer();
    this.examCtrl?.destroy?.();
    this.view = 'map';
    if (islandId && this.pack.islands.some((i) => i.id === islandId)) {
      this.currentIslandId = islandId;
      this.season = 's1';
    }
    this.overlayEl.classList.remove('hidden');
    this.render();
    syncAllFullscreenButtons();
  }

  close() {
    this.isOpen = false;
    this.clearTrapCooldown();
    this.clearRewardTimer();
    this.examCtrl?.destroy?.();
    this.stopVoiceExplainRecording();
    this.stopSlingshotLoop();
    if (this.overlayEl) {
      this.overlayEl.classList.add('hidden');
      this.overlayEl.innerHTML = '';
    }
  }

  clearTrapCooldown() {
    if (this.trapCooldownTimer) {
      clearInterval(this.trapCooldownTimer);
      this.trapCooldownTimer = null;
    }
    this.trapCooldownSec = 0;
  }

  startTrapCooldown(seconds = 2) {
    this.clearTrapCooldown();
    this.trapCooldownSec = Math.max(1, Math.floor(seconds));
    this.trapCooldownTimer = setInterval(() => {
      this.trapCooldownSec -= 1;
      if (this.trapCooldownSec <= 0) {
        this.clearTrapCooldown();
        if (this.isOpen && this.view === 'quiz') this.syncHighlightDom(this.waveQuests[this.currentQuestIdxInWave]);
        return;
      }
      const btn = document.getElementById('btn-br-hl-confirm');
      if (btn && this.isOpen && this.view === 'quiz') {
        btn.disabled = true;
        btn.textContent = `⏳ 先重读一遍题干 (${this.trapCooldownSec}s)`;
      }
    }, 1000);
  }

  stopVoiceExplainRecording() {
    this.isVoiceRecording = false;
    try {
      this.iseRecorder?.stopStoryRecording?.();
    } catch (_e) {}
    if (this.browserSpeechRec) {
      try {
        this.browserSpeechRec.stop();
      } catch (_e) {}
      this.browserSpeechRec = null;
    }
  }

  getIslandById(id) {
    return (this.pack?.islands || []).find((i) => i.id === id) || this.pack?.islands?.[0];
  }

  getIslandQuests(islandId) {
    return (this.pack?.quests || []).filter((q) => q.islandId === islandId);
  }

  getIslandStats(islandId) {
    const solvedSet = getBirdRescueSolvedSet(this.getProgress());
    const qs = this.getIslandQuests(islandId);
    const done = qs.filter((q) => solvedSet.has(q.id)).length;
    return { done, total: qs.length, cleared: qs.length > 0 && done >= qs.length };
  }

  getTotalStats() {
    const solvedSet = getBirdRescueSolvedSet(this.getProgress());
    const all = this.pack?.quests || [];
    const done = all.filter((q) => solvedSet.has(q.id)).length;
    const clearedIslands = (this.pack?.islands || []).filter((isl) => this.getIslandStats(isl.id).cleared).length;
    return { done, total: all.length, clearedIslands, totalIslands: (this.pack?.islands || []).length };
  }

  enterIsland(islandId) {
    const isl = this.getIslandById(islandId);
    if (!isl) return;
    this.currentIslandId = isl.id;
    const qs = this.getIslandQuests(isl.id);
    const solvedSet = getBirdRescueSolvedSet(this.getProgress());

    // 如果孩子从没做过任何题且还没玩过序章：先用第 1 种小鸟（怒鸟红）免费爽打简单木堡！
    if (isl.id === 'island_1' && solvedSet.size === 0 && !this.introCleared) {
      this.currentWaveIdx = 0;
      this.waveQuests = qs.slice(0, 2);
      this.launchSlingshotBattle('intro_red');
      return;
    }

    // 定位到本岛第一个未完成波次（每波 2 题）；先进入“碰壁试射”亲眼见识红鸟搞不定的新难题，再迫不及待做题放特种鸟！
    let firstUnsolvedIdx = qs.findIndex((q) => !solvedSet.has(q.id));
    if (firstUnsolvedIdx >= 0) {
      const targetWave = Math.floor(firstUnsolvedIdx / 2);
      this.currentWaveIdx = targetWave;
      this.waveQuests = qs.slice(targetWave * 2, targetWave * 2 + 2);
      this.currentQuestIdxInWave = firstUnsolvedIdx % 2;
      this.launchSlingshotBattle('blocked_trial');
    } else {
      // 本岛已全通：直接满编特种鸟爽射重玩
      this.currentWaveIdx = 0;
      this.waveQuests = qs.slice(0, 2);
      this.currentQuestIdxInWave = 0;
      this.launchSlingshotBattle('full_rescue');
    }
  }

  getWaveNeededBirdType() {
    const b1 = this.waveQuests?.[0]?.birdType || 'yellow';
    const b2 = this.waveQuests?.[1]?.birdType || 'yellow';
    if (b1 !== 'red') return b1;
    if (b2 !== 'red') return b2;
    return 'yellow';
  }

  getObstacleChallengeMeta(birdType) {
    const map = {
      yellow: {
        title: '🧱 难题：三层加厚硬木壁垒！',
        reason: '怒鸟红撞上去只擦破点皮！必须做 2 道题炸开鸟笼，放出【🟡 飞镖黄】金焰冲刺一穿三！',
        shortTag: '硬木壁垒 · 需飞镖黄'
      },
      blue: {
        title: '❄️ 难题：分散多塔冰晶防阵！',
        reason: '冰塔隔得太远太多，1 只怒鸟红根本砸不完！快做 2 道题放出【🔵 蓝弟弟】空中一变三全粉碎！',
        shortTag: '散落冰阵 · 需蓝弟弟'
      },
      black: {
        title: '🪨 难题：防弹花岗巨石地堡！',
        reason: '普通怒鸟红砸在花岗巨石上直接弹开！必须做 2 道题放出【⚫ 炸弹黑】蘑菇云彻底炸穿！',
        shortTag: '花岗地堡 · 需炸弹黑'
      },
      white: {
        title: '🛡️ 难题：防弹铁盾死角掩体！',
        reason: '正前方竖起防弹钢墙，怒鸟红直线飞不进去！必须做 2 道题放出【⚪ 白公主】飞到头顶投蛋轰炸！',
        shortTag: '铁墙死角 · 需白公主'
      }
    };
    return map[birdType] || map.yellow;
  }

  startWaveQuiz(waveIdx = 0, startSubIdx = 0) {
    this.stopVoiceExplainRecording();
    this.stopSlingshotLoop();
    const qs = this.getIslandQuests(this.currentIslandId);
    this.currentWaveIdx = Math.max(0, Math.min(2, waveIdx));
    this.waveQuests = qs.slice(this.currentWaveIdx * 2, this.currentWaveIdx * 2 + 2);
    if (this.waveQuests.length === 0) {
      this.view = 'map';
      this.render();
      return;
    }
    this.waveFireBoostSlots = {};
    this.currentQuestIdxInWave = Math.max(0, Math.min(this.waveQuests.length - 1, startSubIdx));
    this.resetQuizQuestionState();
    this.view = 'quiz';
    this.render();
  }

  resetQuizQuestionState() {
    this.clearTrapCooldown();
    this.stopVoiceExplainRecording();
    this.trapSolved = false;
    this.trapWrongCount = 0;
    this.hlStart = -1;
    this.hlEnd = -1;
    this.hlTapAnchor = -1;
    this.hlWrongRange = null;
    this.hlFeedback = null;
    this.answerInput = '';
    this.answerWrongCount = 0;
    this.showHintBox = false;
    this.justSolvedBanner = false;
    this.voiceStatusText = '';
    this.voiceTranscript = '';
    this.voiceEvaluating = false;
    this.voiceReview = null;
  }

  render() {
    if (!this.overlayEl || !this.isOpen || !this.pack) return;
    if (this.view === 'map') this.renderMapView();
    else if (this.view === 'quiz') this.renderQuizView();
    else if (this.view === 'slingshot') this.renderSlingshotView();
    else if (this.view === 'journal') this.renderJournalView();
    else if (this.view === 'exam') this.examCtrl?.render();
  }

  openSeason2Exam(examObj, { skipVideo = false } = {}) {
    if (!examObj) return;
    this.stopSlingshotLoop();
    this.clearRewardTimer();
    this.activeExamObj = examObj;
    this.view = 'exam';
    if (!this.examCtrl) {
      this.examCtrl = new BirdExamController({
        overlayEl: this.overlayEl,
        iseRecorder: this.iseRecorder,
        getSettings: this.getSettings,
        onArchiveUpdate: (payload) => this.onExamArchiveUpdate?.(payload),
        onExamRewardReady: ({ exam, rate }) => {
          this.activeExamObj = exam;
          this.rewardWaveIdx = 0;
          this.rewardTotalWaves = 3;
          this.rewardBonusRate = rate || 1;
          this.startRewardCountdown((exam.rewardMin || 3) * 60);
          this.launchSlingshotBattle('exam_reward');
        },
        onExitToMap: () => {
          this.view = 'map';
          this.render();
        },
        onToast: this.onToast
      });
    }
    this.examCtrl.startExam(examObj, { skipVideo });
  }

  // ==========================================================================
  // 视图 1：小鸟世界特殊救援地图（5 座反派机械岛屿）
  // ==========================================================================
  renderMapView() {
    const totals = this.getTotalStats();
    const feathers = getPoetEagleFeatherCount(this.getProgress());
    const canEnjoyConcertNow = totals.done >= 2;
    const isS2 = this.season === 's2' && Array.isArray(this.examPack?.exams) && this.examPack.exams.length > 0;
    const examProgMap = loadExamProgressMap();

    const seasonTabsHtml = `
      <div class="br-season-tabs">
        <button type="button" class="br-season-tab ${isS2 ? 'active' : ''}" data-br-season="s2">🏆 第 2 赛季 · 期末考场 6 关（新）</button>
        <button type="button" class="br-season-tab ${!isS2 ? 'active' : ''}" data-br-season="s1">🏝️ 第 1 赛季 · 抓坑应用题 5 岛 (${totals.done}/${totals.total})</button>
      </div>
    `;

    if (isS2) {
      const cardsHtml = (this.examPack.exams || [])
        .map((ex) => {
          const st = examProgMap[ex.id];
          const cleared = Boolean(st?.cleared);
          const qCnt = (ex.questions || []).length;
          const deepCnt = (ex.questions || []).filter((q) => q.mode === 'deep4').length;
          const isCn = ex.subject === 'cn';
          return `
            <article class="be-mission-card ${isCn ? 'is-cn' : 'is-math'} ${cleared ? 'is-cleared' : ''}">
              <div class="be-mc-top">
                <span class="be-mc-badge">${esc(ex.badge)}</span>
                <span class="be-mc-state">${cleared ? `🏆 已通关 · 首对 ${st.firstPerfect}/${st.total}` : `${isCn ? '📖 语文' : '📐 数学'} · ${qCnt} 题 (${deepCnt} 深度)`}</span>
              </div>
              <h3>${esc(ex.title)}</h3>
              <p>${esc(ex.subtitle)}</p>
              <div class="be-mc-meta">
                <span>🎬 Pure English Briefing (${esc(ex.videoDurationHint || '45s')})</span>
                <span>🎁 通关奖励 ${ex.rewardMin || 3} 分钟畅玩局${(ex.rewardBirds || []).includes('eggy_roll') ? ' + 🥚蛋仔' : ''}</span>
              </div>
              <div class="be-mc-btns">
                <button type="button" class="br-btn primary" data-be-open-exam="${esc(ex.id)}" data-be-skip="0">
                  🎬 ${cleared ? '重看短片再战' : '播放动画进考场 ▶'}
                </button>
                <button type="button" class="br-btn" data-be-open-exam="${esc(ex.id)}" data-be-skip="1">
                  📝 直接做题
                </button>
                ${
                  cleared
                    ? `<button type="button" class="br-btn eagle-btn" data-be-play-reward="${esc(ex.id)}">🧨 再玩 3 分钟</button>`
                    : ''
                }
              </div>
            </article>
          `;
        })
        .join('');

      this.overlayEl.innerHTML = `
        <div class="br-shell br-map-shell">
          <header class="br-topbar">
            <div class="br-brand">
              <div class="br-brand-heroes">
                <img src="assets/img/hero_haley_idle.webp" alt="Super Haley" />
                <img src="assets/img/rg_idle.webp" alt="Roxy" />
              </div>
              <div>
                <h2>🐦 愤怒的小鸟 · 期末特攻队（全科考场 + 蛋仔彩蛋）</h2>
                <small>盲交不判错 → 交卷集中批改订正 → 爸爸看手写照片不泄答案 → 畅玩 3 分钟 TNT + 蛋仔轰炸局！</small>
              </div>
            </div>
            <div class="br-top-actions">
              <button type="button" id="btn-br-eggy-encore" class="br-btn eagle-btn">🥚 3D 蛋仔庆功</button>
              <button type="button" id="btn-br-open-journal" class="br-btn">📓 说题本 (${loadBirdVoiceJournal().length})</button>
              <button type="button" id="btn-br-open-concert" class="br-btn concert-cta is-lit">🎤 唐宋好声音</button>
              <button type="button" id="btn-br-close" class="br-btn close-btn">✕ 返回首页</button>
            </div>
          </header>

          <div class="br-s2-stage">
            ${seasonTabsHtml}
            <div class="be-missions-grid">${cardsHtml}</div>
            <div class="br-squad-bar">
              <span class="br-squad-label">🐦 特攻全明星：</span>
              ${Object.values(this.pack.birds || {})
                .map(
                  (b) => `
                    <span class="br-bird-chip" title="${esc(b.skillTip)}">
                      <i class="br-bird-dot" style="background:${b.color};"></i>
                      <strong>${esc(b.name)}</strong>
                      <small>${esc(b.skillTitle)}</small>
                    </span>
                  `
                )
                .join('')}
            </div>
          </div>
        </div>
      `;

      this.overlayEl.querySelectorAll('[data-br-season]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.season = btn.getAttribute('data-br-season') || 's2';
          this.render();
        });
      });
      this.overlayEl.querySelectorAll('[data-be-open-exam]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const eid = btn.getAttribute('data-be-open-exam');
          const skip = btn.getAttribute('data-be-skip') === '1';
          const ex = (this.examPack?.exams || []).find((x) => x.id === eid);
          if (ex) this.openSeason2Exam(ex, { skipVideo: skip });
        });
      });
      this.overlayEl.querySelectorAll('[data-be-play-reward]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const eid = btn.getAttribute('data-be-play-reward');
          const ex = (this.examPack?.exams || []).find((x) => x.id === eid);
          if (!ex) return;
          this.activeExamObj = ex;
          this.rewardWaveIdx = 0;
          this.rewardTotalWaves = 3;
          this.rewardBonusRate = 1;
          this.startRewardCountdown((ex.rewardMin || 3) * 60);
          this.launchSlingshotBattle('exam_reward');
        });
      });
      document.getElementById('btn-br-eggy-encore')?.addEventListener('click', () => {
        this.onOpenEggyEncore?.();
      });
      document.getElementById('btn-br-open-journal')?.addEventListener('click', () => {
        this.journalReturnView = 'map';
        this.view = 'journal';
        this.render();
      });
      document.getElementById('btn-br-open-concert')?.addEventListener('click', () => {
        this.close();
        this.onOpenTangSongConcert?.({ fromBirdRescue: true, mathSolvedCount: totals.done });
      });
      document.getElementById('btn-br-close')?.addEventListener('click', () => this.close());
      return;
    }

    const islandsHtml = (this.pack.islands || [])
      .map((isl) => {
        const st = this.getIslandStats(isl.id);
        const pct = Math.round((st.done / Math.max(1, st.total)) * 100);
        const isNext = !st.cleared && this.pack.islands.find((x) => !this.getIslandStats(x.id).cleared)?.id === isl.id;
        return `
          <button
            type="button"
            class="br-island-pin ${st.cleared ? 'is-cleared' : ''} ${isNext ? 'is-next' : ''}"
            data-br-island="${isl.id}"
            style="left:${isl.pinX}%;top:${isl.pinY}%;"
          >
            <div class="br-pin-badge">
              <img src="${esc(isl.bossAsset)}" alt="${esc(isl.bossName)}" class="br-pin-boss-img" />
              <span class="br-pin-state">${st.cleared ? '🥚 已救回' : isNext ? '🎯 出击' : `第${isl.order}岛`}</span>
            </div>
            <div class="br-pin-card">
              <div class="br-pin-title">${esc(isl.name)}</div>
              <div class="br-pin-topic">${esc(isl.topicTag)}</div>
              <div class="br-pin-bar"><span style="width:${pct}%"></span></div>
              <div class="br-pin-foot">
                <span>破案 ${st.done}/${st.total} 题</span>
                <strong>${st.cleared ? '重玩弹射 ▶' : '拉弹弓出击 ▶'}</strong>
              </div>
            </div>
          </button>
        `;
      })
      .join('');

    this.overlayEl.innerHTML = `
      <div class="br-shell br-map-shell">
        <header class="br-topbar">
          <div class="br-brand">
            <div class="br-brand-heroes">
              <img src="assets/img/hero_haley_idle.webp" alt="Super Haley" />
              <img src="assets/img/rg_idle.webp" alt="Roxy" />
            </div>
            <div>
              <h2>🏝️ 小鸟世界 · 大都会跨界特殊救援行动</h2>
              <small>先破案做数学题（每 2 题和 Roxy 一起拉弹弓打机械反派）→ 做完直通《唐宋好声音》听歌学诗词！</small>
            </div>
          </div>
          <div class="br-top-actions">
            <div class="br-stat-pill">🧩 破案进度 <strong>${totals.done} / ${totals.total}</strong></div>
            <div class="br-stat-pill gold">🦅 诗仙金羽 <strong>${feathers}</strong></div>
            <button type="button" id="btn-br-open-journal" class="br-btn">📓 破案说题本 (${loadBirdVoiceJournal().length})</button>
            <button type="button" id="btn-br-replay-teaser" class="br-btn">🎬 穿越短片</button>
            <button type="button" id="btn-br-open-concert" class="br-btn concert-cta ${canEnjoyConcertNow ? 'is-lit' : ''}">
              🎤 ${canEnjoyConcertNow ? '数学做完啦 · 听《唐宋好声音》' : '🎤 新春《唐宋好声音》专场'}
            </button>
            <button type="button" id="btn-br-close" class="br-btn close-btn">✕ 返回大都会</button>
          </div>
        </header>

        <main class="br-map-stage">
          <!-- 奇幻小鸟群岛 SVG 航线底图 -->
          <svg class="br-map-svg" viewBox="0 0 1200 580" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="brOcean" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#0284c7" />
                <stop offset="55%" stop-color="#0369a1" />
                <stop offset="100%" stop-color="#0f172a" />
              </linearGradient>
              <radialGradient id="brSun" cx="15%" cy="14%" r="35%">
                <stop offset="0%" stop-color="#fef08a" stop-opacity="0.7" />
                <stop offset="100%" stop-color="#fef08a" stop-opacity="0" />
              </radialGradient>
            </defs>
            <rect width="1200" height="580" fill="url(#brOcean)" />
            <rect width="1200" height="580" fill="url(#brSun)" />
            <!-- 岛屿基座 -->
            <ellipse cx="170" cy="390" rx="115" ry="44" fill="#15803d" opacity="0.92" />
            <ellipse cx="395" cy="255" rx="110" ry="42" fill="#0d9488" opacity="0.92" />
            <ellipse cx="625" cy="410" rx="118" ry="44" fill="#0284c7" stroke="#bae6fd" stroke-width="4" opacity="0.94" />
            <ellipse cx="855" cy="240" rx="114" ry="42" fill="#7c2d12" stroke="#fbbf24" stroke-width="3" opacity="0.92" />
            <ellipse cx="1055" cy="365" rx="115" ry="46" fill="#312e81" stroke="#f43f5e" stroke-width="4" opacity="0.95" />
            <!-- 弹弓虚线航线 -->
            <path d="M 170 360 Q 285 210 395 230 T 625 380 T 855 215 T 1055 340"
              fill="none" stroke="#fde047" stroke-width="6" stroke-dasharray="14 12" stroke-linecap="round" opacity="0.88" />
          </svg>

          <!-- 左上角任务简报条 -->
          <div class="br-brief-card">
            ${seasonTabsHtml}
            <p style="margin-top:8px;">先用 <strong>🔴 怒鸟红</strong> 爽射开路！遇到红鸟撞不穿的<strong>硬木墙 / 冰塔阵 / 巨石堡 / 铁盾死角</strong>时，破案 <strong>2 道数学题</strong> 炸开机械鸟笼，放出更多特种小鸟把反派轰上天！</p>
          </div>

          <!-- 5 座可点击岛屿地标 -->
          <div class="br-islands-layer">
            ${islandsHtml}
          </div>

          <!-- 底部小鸟战队图鉴条 -->
          <div class="br-squad-bar">
            <span class="br-squad-label">🐦 弹弓战队：</span>
            ${Object.values(this.pack.birds || {})
              .map(
                (b) => `
                  <span class="br-bird-chip" title="${esc(b.skillTip)}">
                    <i class="br-bird-dot" style="background:${b.color};"></i>
                    <strong>${esc(b.name)}</strong>
                    <small>${esc(b.skillTitle)}</small>
                  </span>
                `
              )
              .join('')}
          </div>
        </main>
      </div>
    `;

    this.overlayEl.querySelectorAll('[data-br-season]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.season = btn.getAttribute('data-br-season') || 's1';
        this.render();
      });
    });

    this.overlayEl.querySelectorAll('[data-br-island]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-br-island');
        playSfx(ASSET_PATHS.sfx.snap, this.getSettings?.().sfxEnabled !== false);
        this.enterIsland(id);
      });
    });

    document.getElementById('btn-br-close')?.addEventListener('click', () => this.close());
    document.getElementById('btn-br-open-journal')?.addEventListener('click', () => {
      this.journalReturnView = 'map';
      this.view = 'journal';
      this.render();
    });
    document.getElementById('btn-br-replay-teaser')?.addEventListener('click', () => {
      if (typeof this.onReplayTeaser === 'function') this.onReplayTeaser();
    });
    document.getElementById('btn-br-open-concert')?.addEventListener('click', () => {
      this.close();
      if (typeof this.onOpenTangSongConcert === 'function') {
        this.onOpenTangSongConcert({ fromBirdRescue: true, mathSolvedCount: totals.done });
      }
    });
  }

  // ==========================================================================
  // 视图 2：先做数学题（抓坑破案 2 题一轮 -> 立刻进入弹弓轰堡垒）
  // ==========================================================================
  renderQuizView() {
    const isl = this.getIslandById(this.currentIslandId);
    const q = this.waveQuests[this.currentQuestIdxInWave];
    if (!isl || !q) {
      this.view = 'map';
      this.render();
      return;
    }

    const birdMeta = this.pack.birds[q.birdType] || this.pack.birds.red;
    const waveNum = this.currentWaveIdx + 1;
    const qGlobalOrder = (isl.order - 1) * 6 + this.currentWaveIdx * 2 + this.currentQuestIdxInWave + 1;

    // 题干原文荧光笔划重点 HTML（解出前渲染无缝字符 span 防止切缝泄题；解出后显示绿金高亮 mark）
    const spanInfo = computeTrapSpans(q.storyPrompt, q.trapWord);
    const hasHlRange = this.hlStart >= 0 && this.hlEnd >= 0;
    const hlLo = hasHlRange ? Math.min(this.hlStart, this.hlEnd) : -1;
    const hlHi = hasHlRange ? Math.max(this.hlStart, this.hlEnd) : -1;
    const showClueScope = !this.trapSolved && this.trapWrongCount >= 3 && spanInfo.clueScope.end >= spanInfo.clueScope.start;
    let promptHtml = '';
    if (this.trapSolved) {
      let solvedHtml = esc(q.storyPrompt);
      if (q.trapWord) {
        const parts = q.trapWord.split('……');
        for (const part of parts) {
          if (!part) continue;
          const safeP = esc(part);
          solvedHtml = solvedHtml.replace(safeP, `<mark class="br-trap-mark">🔍 ${safeP}</mark>`);
        }
      }
      promptHtml = solvedHtml;
    } else {
      promptHtml = spanInfo.chars
        .map((ch, i) => {
          const cls = ['br-hl-ch'];
          if (showClueScope && i >= spanInfo.clueScope.start && i <= spanInfo.clueScope.end) cls.push('is-clue-scope');
          if (hasHlRange && i >= hlLo && i <= hlHi) {
            cls.push('is-hl');
            if (i === hlLo) cls.push('is-hl-start');
            if (i === hlHi) cls.push('is-hl-end');
          }
          if (this.hlTapAnchor === i) cls.push('is-hl-anchor');
          if (this.hlWrongRange && i >= this.hlWrongRange.start && i <= this.hlWrongRange.end) cls.push('is-hl-wrong');
          return `<span class="${cls.join(' ')}" data-ch-idx="${i}">${esc(ch)}</span>`;
        })
        .join('');
    }

    const previewText = hasHlRange
      ? `🖍️ 已划重点：<strong>「${esc(spanInfo.chars.slice(hlLo, hlHi + 1).join('').trim())}」</strong>`
      : this.hlTapAnchor >= 0
      ? `🖍️ 已点起点「<strong>${esc(spanInfo.chars[this.hlTapAnchor] || '')}</strong>」，向右拖动或再点一下结尾字！`
      : '🖍️ 用手指/手写笔在上面题干里直接划出最容易算错的几个字！';
    const confirmDisabled = !hasHlRange || this.trapCooldownSec > 0;
    const confirmLabel =
      this.trapCooldownSec > 0 ? `⏳ 先重读一遍题干 (${this.trapCooldownSec}s)` : '🔍 确认抓坑！';
    const perfectBadgeHtml =
      this.trapSolved && this.trapWrongCount === 0
        ? '<span class="br-perfect-trap-badge">🎯 一次火眼金睛！</span>'
        : '';

    // 右侧装弹槽（2 题装 2 只鸟，语音讲清思路还会额外附魔 🔥 1.5× 暴击金焰！）
    const ammoSlotsHtml = this.waveQuests
      .map((wq, i) => {
        const bm = this.pack.birds[wq.birdType] || this.pack.birds.red;
        const loaded = i < this.currentQuestIdxInWave || (i === this.currentQuestIdxInWave && this.justSolvedBanner);
        const active = i === this.currentQuestIdxInWave && !this.justSolvedBanner;
        const boosted = Boolean(this.waveFireBoostSlots[i]);
        return `
          <div class="br-ammo-slot ${loaded ? 'is-loaded' : ''} ${active ? 'is-active' : ''} ${boosted ? 'is-boosted' : ''}">
            <div class="br-ammo-bird" style="background:${bm.color};">
              <span>${boosted ? '🔥' : loaded ? '✅' : active ? '⏳' : '🔒'}</span>
            </div>
            <div class="br-ammo-info">
              <strong>第 ${i + 1} 发 · ${esc(bm.name)}${boosted ? ' · 🔥1.5×暴击' : ''}</strong>
              <small>${boosted ? '🔥 语音说题已附魔暴击金焰！' : loaded ? '✅ 已装弹！（语音说题可再加🔥暴击）' : active ? '破案中 · 抓坑即充能' : '待装弹'}</small>
            </div>
          </div>
        `;
      })
      .join('');

    const isLastOfWave = this.currentQuestIdxInWave + 1 >= this.waveQuests.length;
    const voiceBoostedNow = Boolean(this.waveFireBoostSlots[this.currentQuestIdxInWave]);

    this.overlayEl.innerHTML = `
      <div class="br-shell br-quiz-shell">
        <header class="br-topbar">
          <div class="br-brand">
            <button type="button" id="btn-br-back-map" class="br-btn back-btn">⬅ 岛屿地图</button>
            <div>
              <h2>${esc(isl.name)} · 第 ${waveNum}/3 波攻坚（第 ${qGlobalOrder}/30 题）</h2>
              <small>每破案 2 题就立刻由 Super Haley & Roxy 发射小鸟轰炸 ${esc(isl.bossName)}！</small>
            </div>
          </div>
          <div class="br-top-actions">
            <button type="button" id="btn-br-quiz-journal" class="br-btn">📓 说题本 (${loadBirdVoiceJournal().length})</button>
            <button type="button" id="btn-br-toggle-scratch" class="br-btn ${this.scratchOpen ? 'is-lit' : ''}">
              ✏️ ${this.scratchOpen ? '收起草稿纸' : '手写草稿纸'}
            </button>
            <button type="button" id="btn-br-close" class="br-btn close-btn">✕ 离开</button>
          </div>
        </header>

        <main class="br-quiz-grid">
          <!-- 左侧：抓坑破案主面板 -->
          <section class="br-quiz-left">
            <div class="br-q-header-row">
              <span class="br-cat-pill">${esc(q.category)}</span>
              <span class="br-wave-pill">本波进度：第 ${this.currentQuestIdxInWave + 1} / ${this.waveQuests.length} 题（答完第 2 题立刻弹射！）</span>
            </div>

            <!-- STEP 1：亲手荧光笔划重点案卷卡（彻底取代 3 选 1 按钮） -->
            <div class="br-step-card br-highlight-card ${this.trapSolved ? 'is-done' : 'is-current'}">
              <div class="br-step-head">
                <span class="br-step-num">第 1 步</span>
                ${
                  this.trapSolved
                    ? `<strong>✅ 抓坑破案成功！</strong>${perfectBadgeHtml}`
                    : `<strong>🖍️ 亲手划重点！用手指或手写笔直接在题干上划出“关键陷阱”：</strong><span class="br-hl-gesture-pill">👆 按住横划 / 点头尾两字</span>`
                }
              </div>
              <h3 class="br-story-title">${esc(q.title)}</h3>
              <p id="br-story-interactive" class="br-story-text ${this.trapSolved ? 'is-solved' : 'is-interactive'}">${promptHtml}</p>
              ${
                this.trapSolved
                  ? `<div class="br-trap-explain">✅ <strong>抓坑破案成功！</strong>${esc(q.trapExplain)}</div>`
                  : `
                    <div class="br-hl-action-bar">
                      <div id="br-hl-preview" class="br-hl-preview">${previewText}</div>
                      <div class="br-hl-btns">
                        <button type="button" id="btn-br-hl-clear" class="br-hl-clear-btn" ${hasHlRange || this.hlTapAnchor >= 0 ? '' : 'disabled'}>🧹 重划</button>
                        <button type="button" id="btn-br-hl-confirm" class="br-hl-confirm-btn" ${confirmDisabled ? 'disabled' : ''}>${confirmLabel}</button>
                      </div>
                    </div>
                    ${
                      this.hlFeedback
                        ? `<div class="br-hl-feedback is-${esc(this.hlFeedback.kind)}">${esc(this.hlFeedback.text)}</div>`
                        : ''
                    }
                  `
              }
            </div>

            <!-- STEP 2：列式作答 -->
            <div class="br-step-card ${this.trapSolved ? 'is-current' : 'is-wait'}">
              <div class="br-step-head">
                <span class="br-step-num">第 2 步</span>
                <strong>🧮 算出正确得数，为【${esc(birdMeta.name)}】装填弹药！</strong>
                <button type="button" id="btn-br-hint" class="br-mini-hint-btn">💡 Roxy 提示</button>
              </div>

              ${this.showHintBox ? `<div class="br-hint-box">💡 <strong>Roxy 悄悄提示：</strong>${esc(q.hint)}</div>` : ''}

              <div class="br-ans-bar">
                <span class="br-ans-label">${esc(q.expressionLabel || '答案 =')}</span>
                <div id="br-ans-display" class="br-ans-display ${this.answerInput ? 'has-val' : ''}">
                  ${this.answerInput ? esc(this.answerInput) : '?'}
                </div>
                <span class="br-ans-unit">${esc(q.unit || '')}</span>
                <button type="button" id="btn-br-submit" class="br-submit-btn" ${this.trapSolved && this.answerInput ? '' : 'disabled'}>
                  🚀 确认装弹
                </button>
              </div>

              <div class="br-numpad">
                ${[1, 2, 3, 4, 5, 6, 7, 8, 9, 'CLR', 0, 'DEL']
                  .map(
                    (k) => `<button type="button" class="br-key ${k === 'CLR' || k === 'DEL' ? 'fn' : ''}" data-br-key="${k}" ${this.trapSolved ? '' : 'disabled'}>${k === 'CLR' ? '清空' : k === 'DEL' ? '⌫ 退格' : k}</button>`
                  )
                  .join('')}
              </div>
            </div>
          </section>

          <!-- 右侧：Haley & Roxy 双人装弹台 / 🎙️ 小侦探语音说题区 / 手写草稿板 -->
          <aside class="br-quiz-right">
            <div class="br-duo-stage">
              <div class="br-duo-avatars">
                <img src="assets/img/hero_haley_idle.webp" alt="Super Haley" class="br-duo-img haley" />
                <img src="assets/img/rg_idle.webp" alt="Roxy" class="br-duo-img roxy" />
              </div>
              <div class="br-duo-speech">
                ${
                  this.justSolvedBanner
                    ? voiceBoostedNow
                      ? `🔥 太厉害啦小老师！${esc(birdMeta.name)} 已附魔 1.5 倍暴击金焰，快去轰平机械堡垒！`
                      : `🎉 答对装弹啦！花 5 秒对着话筒讲讲你怎么想的，就能给 ${esc(birdMeta.name)} 附魔 🔥 1.5 倍暴击金焰！`
                    : this.trapSolved
                    ? (this.trapWrongCount === 0
                      ? `🎯 一次火眼金睛！太准啦！现在一边对着话筒讲思路，一边填答案装弹！`
                      : `🔥 陷阱抓出来啦！你可以一边对着下面话筒说说怎么算，一边填答案！`)
                    : `🖍️ 拿起荧光笔！先在左边题目原文里亲手把“最容易算错的坑”划出来吧！`
                }
              </div>
            </div>

            <!-- 🎙️ 小侦探语音说题留痕面板（做题中可边想边说，答对后讲思路送 🔥 1.5× 暴击金焰！） -->
            <div class="br-voice-box ${this.justSolvedBanner ? 'is-spotlight' : ''} ${voiceBoostedNow ? 'is-boosted' : ''}">
              <div class="br-voice-head">
                <strong>🎙️ 给 Roxy 讲讲你是怎么想的</strong>
                <span class="br-voice-reward">${voiceBoostedNow ? '🔥 已获 1.5× 金焰暴击' : '讲思路送 🔥1.5×暴击'}</span>
              </div>

              <div class="br-voice-controls">
                <button type="button" id="btn-br-voice-mic" class="br-voice-mic-btn ${this.isVoiceRecording ? 'is-rec' : ''}" ${this.voiceEvaluating ? 'disabled' : ''}>
                  ${this.isVoiceRecording ? '⏹ 说完点我停止' : this.voiceTranscript ? '🎙️ 再补充说一句' : '🎙️ 点我语音讲思路'}
                </button>
                <button type="button" id="btn-br-voice-eval" class="br-voice-eval-btn" ${this.voiceEvaluating || this.isVoiceRecording || !this.voiceTranscript.trim() ? 'disabled' : ''}>
                  ${this.voiceEvaluating ? '🤖 Roxy 听讲中…' : '🔥 提交思路领暴击'}
                </button>
              </div>

              <div id="br-voice-status" class="br-voice-status">
                ${
                  this.isVoiceRecording
                    ? '🔴 正在听你讲案情…（例如：“因为我和4个朋友一共5人，5×6=30”）'
                    : esc(this.voiceStatusText || '点击上面话筒大声说出你的想法，系统会自动转成文字永久留档！')
                }
              </div>

              <textarea
                id="br-voice-textarea"
                class="br-voice-textarea"
                rows="2"
                maxlength="240"
                placeholder="这里会实时显示你的语音思路（也可以轻点键盘补充）…"
              >${esc(this.voiceTranscript)}</textarea>

              ${
                this.voiceReview
                  ? `
                    <div class="br-voice-review ${this.voiceReview.boostGranted ? 'is-pass' : ''}">
                      <div class="br-vr-stars">${'⭐'.repeat(this.voiceReview.clarityStars || 2)} Roxy 点评：</div>
                      <p>${esc(this.voiceReview.praise)}</p>
                    </div>
                  `
                  : ''
              }

              ${
                this.justSolvedBanner
                  ? `
                    <button type="button" id="btn-br-proceed-after-solve" class="br-proceed-btn">
                      ${
                        isLastOfWave
                          ? (voiceBoostedNow ? '🔥 带着暴击金焰！立刻炸笼放小鸟轰堡垒！▶' : '🚀 装弹完毕！立刻炸笼放小鸟轰堡垒！▶')
                          : (voiceBoostedNow ? '🔥 带着暴击金焰！进入本波第 2 题 ▶' : '➡️ 进入本波第 2 题 ▶')
                      }
                    </button>
                  `
                  : ''
              }
            </div>

            <div class="br-ammo-panel">
              <div class="br-ammo-head">🎯 本波弹弓装弹槽（满 2 只立刻破笼发射！）</div>
              ${ammoSlotsHtml}
            </div>

            <!-- 随时展开的手写笔竖式/画图草稿纸 -->
            <div class="br-scratch-card ${this.scratchOpen ? '' : 'hidden'}">
              <div class="br-scratch-bar">
                <span>✏️ 平板手写草稿纸（画图/列竖式）</span>
                <div>
                  <button type="button" id="btn-br-pen" class="br-sc-btn ${this.scratchMode === 'pen' ? 'active' : ''}">画笔</button>
                  <button type="button" id="btn-br-eraser" class="br-sc-btn ${this.scratchMode === 'eraser' ? 'active' : ''}">橡皮</button>
                  <button type="button" id="btn-br-clear" class="br-sc-btn">清空</button>
                </div>
              </div>
              <canvas id="br-scratch-canvas" class="br-scratch-canvas"></canvas>
            </div>
          </aside>
        </main>
      </div>
    `;

    this.bindQuizEvents(q);
  }

  bindQuizEvents(q) {
    document.getElementById('btn-br-back-map')?.addEventListener('click', () => {
      this.clearTrapCooldown();
      this.stopVoiceExplainRecording();
      this.view = 'map';
      this.render();
    });
    document.getElementById('btn-br-quiz-journal')?.addEventListener('click', () => {
      this.clearTrapCooldown();
      this.stopVoiceExplainRecording();
      this.journalReturnView = 'quiz';
      this.view = 'journal';
      this.render();
    });
    document.getElementById('btn-br-close')?.addEventListener('click', () => this.close());
    document.getElementById('btn-br-toggle-scratch')?.addEventListener('click', () => {
      this.scratchOpen = !this.scratchOpen;
      this.render();
    });
    document.getElementById('btn-br-hint')?.addEventListener('click', () => {
      this.showHintBox = true;
      this.render();
    });

    // 语音说题按钮与输入框同步
    document.getElementById('btn-br-voice-mic')?.addEventListener('click', () => {
      this.toggleVoiceExplainRecording(q);
    });
    document.getElementById('btn-br-voice-eval')?.addEventListener('click', () => {
      this.submitVoiceExplain(q);
    });
    document.getElementById('br-voice-textarea')?.addEventListener('input', (e) => {
      this.voiceTranscript = String(e.target.value || '');
      const evalBtn = document.getElementById('btn-br-voice-eval');
      if (evalBtn) evalBtn.disabled = this.voiceEvaluating || this.isVoiceRecording || !this.voiceTranscript.trim();
    });
    document.getElementById('btn-br-proceed-after-solve')?.addEventListener('click', () => {
      this.proceedAfterQuizSolved(q);
    });

    // 题干原文荧光笔划重点：支持拖动横划 + 点头尾两字双模式（拖拽期间不重建 DOM）
    const storyEl = document.getElementById('br-story-interactive');
    if (storyEl && !this.trapSolved) {
      let isDraggingHl = false;
      let dragStartIdx = -1;
      let dragMoved = false;

      storyEl.addEventListener('pointerdown', (e) => {
        if (this.trapSolved || isLikelyPalmTouch(e)) return;
        if (this.trapCooldownSec > 0) {
          if (this.onToast) this.onToast('先认真读一遍题干再划哦～', 1400);
          return;
        }
        const idx = this.findCharIdxAtPoint(storyEl, e.clientX, e.clientY);
        if (idx < 0) return;
        e.preventDefault();
        isDraggingHl = true;
        dragStartIdx = idx;
        dragMoved = false;
        this.hlWrongRange = null;
        this.hlFeedback = null;
        const fbEl = this.overlayEl.querySelector('.br-hl-feedback');
        if (fbEl) fbEl.remove();
        try {
          storyEl.setPointerCapture(e.pointerId);
        } catch (_err) {}
        if (this.hlTapAnchor < 0) {
          this.hlStart = idx;
          this.hlEnd = idx;
          this.syncHighlightDom(q);
        }
      });

      storyEl.addEventListener('pointermove', (e) => {
        if (!isDraggingHl || isLikelyPalmTouch(e)) return;
        const idx = this.findCharIdxAtPoint(storyEl, e.clientX, e.clientY);
        if (idx < 0) return;
        if (idx !== dragStartIdx) {
          dragMoved = true;
          this.hlTapAnchor = -1;
          this.hlStart = Math.min(dragStartIdx, idx);
          this.hlEnd = Math.max(dragStartIdx, idx);
          this.syncHighlightDom(q);
        }
      });

      const endHlPointer = (e) => {
        if (!isDraggingHl) return;
        isDraggingHl = false;
        try {
          storyEl.releasePointerCapture(e.pointerId);
        } catch (_err) {}
        if (dragMoved) {
          playSfx(ASSET_PATHS.sfx.snap, this.getSettings?.().sfxEnabled !== false);
          this.syncHighlightDom(q);
        } else {
          // 原地轻点：第 1 次记锚点，第 2 次选中起点~终点（再点同字则选中单字）
          if (this.hlTapAnchor < 0) {
            this.hlTapAnchor = dragStartIdx;
            this.hlStart = -1;
            this.hlEnd = -1;
          } else {
            this.hlStart = Math.min(this.hlTapAnchor, dragStartIdx);
            this.hlEnd = Math.max(this.hlTapAnchor, dragStartIdx);
            this.hlTapAnchor = -1;
            playSfx(ASSET_PATHS.sfx.snap, this.getSettings?.().sfxEnabled !== false);
          }
          this.syncHighlightDom(q);
        }
      };

      storyEl.addEventListener('pointerup', endHlPointer);
      storyEl.addEventListener('pointercancel', endHlPointer);
    }

    document.getElementById('btn-br-hl-clear')?.addEventListener('click', () => {
      if (this.trapSolved) return;
      this.hlStart = -1;
      this.hlEnd = -1;
      this.hlTapAnchor = -1;
      this.hlWrongRange = null;
      this.syncHighlightDom(q);
    });

    document.getElementById('btn-br-hl-confirm')?.addEventListener('click', () => {
      if (this.trapSolved || this.trapCooldownSec > 0) return;
      if (this.hlStart < 0 || this.hlEnd < 0) return;
      const res = evaluateTrapHighlight(q, this.hlStart, this.hlEnd);
      if (res.status === 'empty') {
        this.hlStart = -1;
        this.hlEnd = -1;
        this.hlFeedback = { kind: 'almost', text: res.message };
        playSfx(ASSET_PATHS.sfx.bounce, this.getSettings?.().sfxEnabled !== false);
        this.render();
        return;
      }
      if (res.status === 'match') {
        this.trapSolved = true;
        this.clearTrapCooldown();
        this.hlStart = -1;
        this.hlEnd = -1;
        this.hlTapAnchor = -1;
        this.hlWrongRange = null;
        this.hlFeedback = null;
        playSfx(ASSET_PATHS.sfx.ding, this.getSettings?.().sfxEnabled !== false);
        this.render();
        return;
      }
      if (res.status === 'too_long') {
        this.hlStart = -1;
        this.hlEnd = -1;
        this.hlTapAnchor = -1;
        this.hlWrongRange = null;
        this.hlFeedback = { kind: 'too_long', text: res.message };
        playSfx(ASSET_PATHS.sfx.bounce, this.getSettings?.().sfxEnabled !== false);
        this.startTrapCooldown(1);
        this.render();
        return;
      }
      if (res.status === 'almost') {
        this.hlFeedback = { kind: 'almost', text: res.message };
        playSfx(ASSET_PATHS.sfx.snap, this.getSettings?.().sfxEnabled !== false);
        this.render();
        return;
      }
      // wrong：计数 + 标红波浪线 + 2 秒冷静期 + 阶梯线索 + 记入错题分析
      this.trapWrongCount += 1;
      this.hlWrongRange = { start: Math.min(this.hlStart, this.hlEnd), end: Math.max(this.hlStart, this.hlEnd) };
      this.hlStart = -1;
      this.hlEnd = -1;
      this.hlTapAnchor = -1;
      let msg = res.message;
      if (this.trapWrongCount === 2) {
        msg = `${res.message} ${buildTrapCategoryClue(q)}`;
      } else if (this.trapWrongCount >= 3) {
        msg = `${res.message} ${buildTrapCategoryClue(q)} 🔎 Roxy 已用虚线帮你缩小到关键范围啦，快在虚线里划出陷阱！`;
      }
      this.hlFeedback = { kind: 'wrong', text: msg };
      this.startTrapCooldown(2);
      playSfx(ASSET_PATHS.sfx.bounce, this.getSettings?.().sfxEnabled !== false);
      if (typeof this.onQuestMistake === 'function') {
        this.onQuestMistake({ quest: q, wrongAnswer: `抓坑误划「${res.pickedText}」` });
      }
      if (this.onToast) this.onToast('先慢下来读一遍题干，再划出最关键的条件哦！', 1800);
      this.render();
    });

    // 数字键盘
    this.overlayEl.querySelectorAll('[data-br-key]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!this.trapSolved || this.justSolvedBanner) return;
        const k = btn.getAttribute('data-br-key');
        if (k === 'CLR') this.answerInput = '';
        else if (k === 'DEL') this.answerInput = this.answerInput.slice(0, -1);
        else if (this.answerInput.length < 4) this.answerInput += String(k);
        playSfx(ASSET_PATHS.sfx.snap, this.getSettings?.().sfxEnabled !== false);
        const disp = document.getElementById('br-ans-display');
        if (disp) {
          disp.textContent = this.answerInput || '?';
          disp.classList.toggle('has-val', Boolean(this.answerInput));
        }
        const sub = document.getElementById('btn-br-submit');
        if (sub) sub.disabled = !this.answerInput;
      });
    });

    document.getElementById('btn-br-submit')?.addEventListener('click', () => {
      this.checkQuizAnswer(q);
    });

    if (this.scratchOpen) {
      this.initQuizScratchpad();
    }
  }

  findCharIdxAtPoint(storyEl, clientX, clientY) {
    const direct = document.elementFromPoint(clientX, clientY)?.closest?.('.br-hl-ch');
    if (direct && storyEl.contains(direct)) {
      const n = parseInt(direct.getAttribute('data-ch-idx') || '-1', 10);
      if (n >= 0) return n;
    }
    const spans = storyEl.querySelectorAll('.br-hl-ch');
    let bestSameRowIdx = -1;
    let bestSameRowDist = Infinity;
    let bestAnyIdx = -1;
    let bestAnyDist = Infinity;
    for (let i = 0; i < spans.length; i++) {
      const r = spans[i].getBoundingClientRect();
      if (!r.width && !r.height) continue;
      const cx = (r.left + r.right) / 2;
      const cy = (r.top + r.bottom) / 2;
      const dx = Math.abs(clientX - cx);
      const dy = Math.abs(clientY - cy);
      if (clientY >= r.top - 10 && clientY <= r.bottom + 10) {
        if (dx < bestSameRowDist) {
          bestSameRowDist = dx;
          bestSameRowIdx = parseInt(spans[i].getAttribute('data-ch-idx') || '-1', 10);
        }
      }
      const dist = Math.hypot(dx, dy);
      if (dist < bestAnyDist) {
        bestAnyDist = dist;
        bestAnyIdx = parseInt(spans[i].getAttribute('data-ch-idx') || '-1', 10);
      }
    }
    if (bestSameRowIdx >= 0) return bestSameRowIdx;
    return bestAnyDist <= 36 ? bestAnyIdx : -1;
  }

  syncHighlightDom(q) {
    const storyEl = document.getElementById('br-story-interactive');
    if (!storyEl || !q) return;
    const chars = Array.from(String(q.storyPrompt || ''));
    const hasHlRange = this.hlStart >= 0 && this.hlEnd >= 0;
    const lo = hasHlRange ? Math.min(this.hlStart, this.hlEnd) : -1;
    const hi = hasHlRange ? Math.max(this.hlStart, this.hlEnd) : -1;

    storyEl.querySelectorAll('.br-hl-ch').forEach((el) => {
      const i = parseInt(el.getAttribute('data-ch-idx') || '-1', 10);
      const inHl = hasHlRange && i >= lo && i <= hi;
      el.classList.toggle('is-hl', inHl);
      el.classList.toggle('is-hl-start', inHl && i === lo);
      el.classList.toggle('is-hl-end', inHl && i === hi);
      el.classList.toggle('is-hl-anchor', this.hlTapAnchor === i);
      el.classList.toggle(
        'is-hl-wrong',
        Boolean(this.hlWrongRange && i >= this.hlWrongRange.start && i <= this.hlWrongRange.end)
      );
    });

    const previewEl = document.getElementById('br-hl-preview');
    if (previewEl) {
      if (hasHlRange) {
        previewEl.innerHTML = `🖍️ 已划重点：<strong>「${esc(chars.slice(lo, hi + 1).join('').trim())}」</strong>`;
      } else if (this.hlTapAnchor >= 0) {
        previewEl.innerHTML = `🖍️ 已点起点「<strong>${esc(chars[this.hlTapAnchor] || '')}</strong>」，向右拖动或再点一下结尾字！`;
      } else {
        previewEl.textContent = '🖍️ 用手指/手写笔在上面题干里直接划出最容易算错的几个字！';
      }
    }
    const clearBtn = document.getElementById('btn-br-hl-clear');
    if (clearBtn) clearBtn.disabled = !(hasHlRange || this.hlTapAnchor >= 0);
    const confirmBtn = document.getElementById('btn-br-hl-confirm');
    if (confirmBtn) {
      if (this.trapCooldownSec > 0) {
        confirmBtn.disabled = true;
        confirmBtn.textContent = `⏳ 先重读一遍题干 (${this.trapCooldownSec}s)`;
      } else {
        confirmBtn.disabled = !hasHlRange;
        confirmBtn.textContent = '🔍 确认抓坑！';
      }
    }
  }

  initQuizScratchpad() {
    const canvas = document.getElementById('br-scratch-canvas');
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(260, Math.floor(rect.width || 340));
    canvas.height = Math.max(180, Math.floor(rect.height || 230));
    const ctx = canvas.getContext('2d');
    let drawing = false;

    canvas.addEventListener('pointerdown', (e) => {
      if (isLikelyPalmTouch(e)) return;
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      drawing = true;
      const r = canvas.getBoundingClientRect();
      ctx.beginPath();
      ctx.moveTo(e.clientX - r.left, e.clientY - r.top);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!drawing || isLikelyPalmTouch(e)) return;
      const r = canvas.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      if (this.scratchMode === 'eraser') {
        ctx.clearRect(x - 16, y - 16, 32, 32);
      } else {
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = e.pointerType === 'pen' && e.pressure > 0 ? Math.max(2, e.pressure * 4.5) : 3;
        ctx.lineCap = 'round';
        ctx.lineTo(x, y);
        ctx.stroke();
      }
    });
    const endDraw = () => { drawing = false; };
    canvas.addEventListener('pointerup', endDraw);
    canvas.addEventListener('pointercancel', endDraw);

    document.getElementById('btn-br-pen')?.addEventListener('click', () => {
      this.scratchMode = 'pen';
      document.getElementById('btn-br-pen')?.classList.add('active');
      document.getElementById('btn-br-eraser')?.classList.remove('active');
    });
    document.getElementById('btn-br-eraser')?.addEventListener('click', () => {
      this.scratchMode = 'eraser';
      document.getElementById('btn-br-eraser')?.classList.add('active');
      document.getElementById('btn-br-pen')?.classList.remove('active');
    });
    document.getElementById('btn-br-clear')?.addEventListener('click', () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    });
  }

  async toggleVoiceExplainRecording(q) {
    if (this.voiceEvaluating) return;
    if (this.isVoiceRecording) {
      this.stopVoiceExplainRecording();
      this.voiceStatusText = this.voiceTranscript.trim()
        ? '✅ 已听清你的思路！点「🔥 提交思路领暴击」让 Roxy 点评！'
        : '还没录到声音，可以再点话筒大声说一次哦～';
      this.render();
      return;
    }

    stopVoice();
    this.isVoiceRecording = true;
    this.voiceStatusText = '🔴 正在录音识别中…大胆说出你怎么算的！';
    this.render();

    // 优先使用项目已集成的讯飞 IAT 实时语音转写
    if (this.iseRecorder && typeof this.iseRecorder.startStoryRecording === 'function') {
      try {
        await this.iseRecorder.startStoryRecording({
          settings: this.getSettings(),
          lang: 'zh_cn',
          onStatus: (msg) => {
            const el = document.getElementById('br-voice-status');
            if (el && this.isVoiceRecording && msg) el.textContent = `🔴 ${msg}`;
          },
          onTranscript: (liveText) => {
            if (!liveText) return;
            this.voiceTranscript = String(liveText).trim();
            const ta = document.getElementById('br-voice-textarea');
            if (ta) ta.value = this.voiceTranscript;
          },
          onComplete: ({ transcript }) => {
            this.isVoiceRecording = false;
            const clean = String(transcript || this.voiceTranscript || '').trim();
            if (clean) {
              this.voiceTranscript = clean;
              this.voiceStatusText = '✅ 已记下你的思路！点「🔥 提交思路领暴击」或直接自动点评！';
              if (this.justSolvedBanner && !this.voiceReview) {
                this.submitVoiceExplain(q);
                return;
              }
            } else {
              this.voiceStatusText = '没太听清，请靠近平板麦克风再说一遍，或在框里补几个字～';
            }
            if (this.isOpen && this.view === 'quiz') this.render();
          }
        });
        return;
      } catch (_err) {
        // 降级到浏览器原生 Web Speech API
      }
    }

    // 浏览器原生 Web Speech API 兜底（Chrome / Android 平板 Edge / Safari）
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      this.isVoiceRecording = false;
      this.voiceStatusText = '当前浏览器暂不支持麦克风直录，你可以直接在下方框里输入一两句想法留档哦！';
      this.render();
      return;
    }

    try {
      const rec = new SR();
      rec.lang = 'zh-CN';
      rec.interimResults = true;
      rec.continuous = false;
      this.browserSpeechRec = rec;
      rec.onresult = (ev) => {
        let merged = '';
        for (let i = 0; i < ev.results.length; i++) {
          merged += ev.results[i][0]?.transcript || '';
        }
        if (merged.trim()) {
          this.voiceTranscript = merged.trim();
          const ta = document.getElementById('br-voice-textarea');
          if (ta) ta.value = this.voiceTranscript;
        }
      };
      rec.onend = () => {
        this.isVoiceRecording = false;
        this.browserSpeechRec = null;
        if (this.voiceTranscript.trim() && this.justSolvedBanner && !this.voiceReview) {
          this.submitVoiceExplain(q);
          return;
        }
        if (this.isOpen && this.view === 'quiz') this.render();
      };
      rec.onerror = () => {
        this.isVoiceRecording = false;
        this.browserSpeechRec = null;
        this.voiceStatusText = '麦克风未授权或未检测到声音，可重新点击或手动输入思路～';
        if (this.isOpen && this.view === 'quiz') this.render();
      };
      rec.start();
    } catch (_e) {
      this.isVoiceRecording = false;
      this.render();
    }
  }

  async submitVoiceExplain(q) {
    const clean = String(this.voiceTranscript || '').trim();
    if (!clean || this.voiceEvaluating) return;
    this.stopVoiceExplainRecording();
    this.voiceEvaluating = true;
    this.render();

    const review = await evaluateMathVoiceExplain({
      quest: q,
      spokenText: clean,
      settings: this.getSettings()
    });
    this.voiceEvaluating = false;
    this.voiceReview = review;

    if (review.boostGranted) {
      this.waveFireBoostSlots[this.currentQuestIdxInWave] = true;
      playSfx(ASSET_PATHS.sfx.ding, this.getSettings?.().sfxEnabled !== false);
      if (this.onToast) this.onToast('🔥 讲题思路超赞！本槽小鸟已附魔 1.5× 暴击金焰！', 2600);
    } else {
      playSfx(ASSET_PATHS.sfx.snap, this.getSettings?.().sfxEnabled !== false);
    }

    // 永久留档到「破案说题本」并同步家长端学情档案！
    const entry = {
      id: `bv_${Date.now()}_${q.id}`,
      ts: Date.now(),
      timeLabel: new Date().toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }),
      islandId: this.currentIslandId,
      questId: q.id,
      questTitle: q.title,
      category: q.category,
      storyPrompt: q.storyPrompt,
      answer: q.answer,
      spokenText: clean,
      praise: review.praise,
      clarityStars: review.clarityStars || 2,
      boostGranted: Boolean(review.boostGranted)
    };
    appendBirdVoiceJournal(entry);
    if (typeof this.onVoiceExplainLogged === 'function') {
      this.onVoiceExplainLogged(entry);
    }

    if (this.isOpen && this.view === 'quiz') this.render();
  }

  proceedAfterQuizSolved(q) {
    this.stopVoiceExplainRecording();
    // 如果孩子说了想法但还没点提交，也自动帮他留档保存，绝不丢失孩子的任何一句思考！
    const clean = String(this.voiceTranscript || '').trim();
    if (clean && !this.voiceReview) {
      const quickEntry = {
        id: `bv_${Date.now()}_${q.id}`,
        ts: Date.now(),
        timeLabel: new Date().toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }),
        islandId: this.currentIslandId,
        questId: q.id,
        questTitle: q.title,
        category: q.category,
        storyPrompt: q.storyPrompt,
        answer: q.answer,
        spokenText: clean,
        praise: '已自动保存小侦探的语音解题思路！',
        clarityStars: 2,
        boostGranted: true
      };
      this.waveFireBoostSlots[this.currentQuestIdxInWave] = true;
      appendBirdVoiceJournal(quickEntry);
      if (typeof this.onVoiceExplainLogged === 'function') {
        this.onVoiceExplainLogged(quickEntry);
      }
    }

    if (this.currentQuestIdxInWave + 1 < this.waveQuests.length) {
      this.currentQuestIdxInWave += 1;
      this.resetQuizQuestionState();
      this.render();
    } else {
      // 满 2 题！立刻破笼放出特种小鸟（带着语音说题附魔的暴击金焰！），一雪前耻！
      this.launchSlingshotBattle('full_rescue');
    }
  }

  checkQuizAnswer(q) {
    const val = parseInt(this.answerInput, 10);
    if (Number.isNaN(val)) return;
    if (val === Number(q.answer)) {
      this.justSolvedBanner = true;
      playSfx(ASSET_PATHS.sfx.ding, this.getSettings?.().sfxEnabled !== false);
      if (typeof this.onQuestSolved === 'function') {
        this.onQuestSolved({ quest: q, islandId: this.currentIslandId, firstTry: this.answerWrongCount === 0 });
      }
      // 不再自动闪跳走！留出「给 Roxy 语音讲思路领 🔥 1.5× 暴击金焰」的黄金留痕窗口！
      if (this.voiceTranscript.trim() && !this.voiceReview) {
        this.submitVoiceExplain(q);
      } else {
        this.render();
      }
    } else {
      const wrongTyped = this.answerInput;
      this.answerWrongCount += 1;
      this.showHintBox = true;
      this.answerInput = '';
      playSfx(ASSET_PATHS.sfx.bounce, this.getSettings?.().sfxEnabled !== false);
      if (typeof this.onQuestMistake === 'function') {
        this.onQuestMistake({ quest: q, wrongAnswer: `算成「${wrongTyped}${q.unit || ''}」` });
      }
      if (this.onToast) this.onToast('差一点点！看看 Roxy 提示，或在草稿纸上画一画再算一次！', 2400);
      this.render();
    }
  }

  // ==========================================================================
  // 视图 4：📓 破案说题本（完整留档孩子每道题的语音解题思路与 Roxy 点评）
  // ==========================================================================
  renderJournalView() {
    const list = loadBirdVoiceJournal();
    const cardsHtml = list.length
      ? list
          .map(
            (it) => `
              <article class="br-j-card ${it.boostGranted ? 'is-boosted' : ''}">
                <div class="br-j-head">
                  <span class="br-cat-pill">${esc(it.category || '应用题')}</span>
                  <strong>${esc(it.questTitle)}（答案：${esc(it.answer)}）</strong>
                  <span class="br-j-time">${esc(it.timeLabel || '')} ${it.boostGranted ? '· 🔥1.5×暴击' : ''}</span>
                </div>
                <p class="br-j-prompt">题目：${esc(it.storyPrompt)}</p>
                <div class="br-j-spoken">
                  <span>🎙️ 小侦探语音原话：</span>
                  <p>“${esc(it.spokenText)}”</p>
                </div>
                <div class="br-j-praise">
                  <span>${'⭐'.repeat(it.clarityStars || 2)} Roxy 点评：</span>${esc(it.praise)}
                </div>
              </article>
            `
          )
          .join('')
      : `<div class="br-j-empty">还没有语音说题记录哦！去做一道数学题，按住话筒给 Roxy 讲讲你是怎么算的，这里就会自动珍藏你的解题思路啦！</div>`;

    this.overlayEl.innerHTML = `
      <div class="br-shell br-journal-shell">
        <header class="br-topbar">
          <div class="br-brand">
            <button type="button" id="btn-br-j-back" class="br-btn back-btn">⬅ 返回</button>
            <div>
              <h2>📓 小侦探破案说题本（共留存 ${list.length} 条解题思路）</h2>
              <small>完整记录每道数学应用题的语音口述思考过程与 Roxy 点评，方便亲子复盘！</small>
            </div>
          </div>
          <div class="br-top-actions">
            ${list.length ? `<button type="button" id="btn-br-j-copy" class="br-btn primary">📋 一键复制全部说题记录</button>` : ''}
            <button type="button" id="btn-br-close" class="br-btn close-btn">✕ 关闭</button>
          </div>
        </header>
        <main class="br-j-scroll">
          ${cardsHtml}
        </main>
      </div>
    `;

    document.getElementById('btn-br-j-back')?.addEventListener('click', () => {
      this.view = this.journalReturnView || 'map';
      this.render();
    });
    document.getElementById('btn-br-close')?.addEventListener('click', () => this.close());
    document.getElementById('btn-br-j-copy')?.addEventListener('click', async () => {
      const txt = list
        .map(
          (it, idx) =>
            `${idx + 1}. [${it.timeLabel}] ${it.questTitle}（答案:${it.answer}）\n   题目：${it.storyPrompt}\n   口述思路：${it.spokenText}\n   点评：${it.praise}`
        )
        .join('\n\n');
      try {
        await navigator.clipboard.writeText(txt);
        if (this.onToast) this.onToast('✅ 已复制全部语音说题记录，可以直接粘贴到微信或笔记保存！', 2600);
      } catch (_e) {
        if (this.onToast) this.onToast('请手动长按选中复制哦～', 2000);
      }
    });
  }

  // ==========================================================================
  // 视图 3：Super Haley × Roxy 合力弹弓物理战场
  // - intro_red：序章免费体验（2 只怒鸟红轻松轰飞脆弱木箱，马上尝甜头）
  // - blocked_trial：遇到怒鸟红搞不定的真实克制难题（先给 1 只红鸟试射碰壁 -> 迫不及待做 2 题放特种鸟！）
  // - full_rescue：破案 2 题炸开机械鸟笼，放出对应特种小鸟满编复仇轰平堡垒！
  // ==========================================================================
  launchSlingshotBattle(mode = 'full_rescue') {
    this.stopSlingshotLoop();
    this.view = 'slingshot';
    this.slingshotMode = mode;
    this.waveFinished = false;
    this.waveWon = false;
    this.waveScore = 0;
    this.eagleUsedThisWave = false;
    this.cageOpenFlash = mode === 'full_rescue' ? 65 : 0;
    this.particles = [];
    this.shockwaves = [];
    this.floatTexts = [];
    this.afterimages = [];
    this.extraProjectiles = [];
    this.shakeTimer = 0;
    this.hitStopFrames = 0;
    this.slowMoFrames = 0;
    this.bandVibAmp = 0;
    this.bandVibPhase = 0;
    this.heroCheerTimer = mode === 'full_rescue' ? 50 : 0;

    const neededBird = this.getWaveNeededBirdType();
    const challenge = this.getObstacleChallengeMeta(neededBird);
    const waveKey = this.getWaveKey();
    const failsHere = Number(this.waveFailCountMap[waveKey] || 0);
    this.aimGuideActive = failsHere >= 4;
    this.cachedAimGuide = null;

    if (mode === 'intro_red') {
      this.birdQueue = ['red', 'red'];
      this.heroBubbleText = '🎉 先拿第 1 只【怒鸟红】热热身！拉住小鸟往后拖，轰碎前面木箱！';
    } else if (mode === 'blocked_trial') {
      this.birdQueue = ['red'];
      this.heroBubbleText = `${challenge.title} 先试试怒鸟红能不能打穿——打不动就做题放新小鸟！`;
    } else if (mode === 'exam_reward') {
      const baseBirds = Array.isArray(this.activeExamObj?.rewardBirds) && this.activeExamObj.rewardBirds.length
        ? [...this.activeExamObj.rewardBirds]
        : ['yellow', 'eggy_roll', 'blue', 'black'];
      // 首次全对率 ≥ 75% 额外赠送蛋仔或炸弹黑狂轰彩蛋！
      if (this.rewardBonusRate >= 0.75 && !baseBirds.includes('eggy_roll')) baseBirds.push('eggy_roll');
      this.birdQueue = baseBirds.map((bt) => ({ type: bt, fireBoost: this.rewardBonusRate >= 0.85 }));
      this.heroBubbleText = this.aimGuideActive
        ? '🎯 瞄准小助手已上线！顺着闪烁小手把弹弓拉进金圈，松手必中！'
        : `🎉 畅玩第 ${this.rewardWaveIdx + 1}/${this.rewardTotalWaves} 波！砸中红色 🧨 TNT 炸药箱引发连环大爆炸！`;
    } else {
      const b1 = this.waveQuests[0]?.birdType || 'red';
      const b2 = this.waveQuests[1]?.birdType || neededBird;
      const boost0 = Boolean(this.waveFireBoostSlots[0]);
      const boost1 = Boolean(this.waveFireBoostSlots[1]);
      const pair =
        b1 === neededBird
          ? [{ type: b1, fireBoost: boost0 }, { type: b2, fireBoost: boost1 }]
          : [{ type: b2, fireBoost: boost1 }, { type: b1, fireBoost: boost0 }];
      this.birdQueue = [...pair, { type: 'red', fireBoost: boost0 && boost1 }];
      const hasAnyBoost = boost0 || boost1;
      this.heroBubbleText = this.aimGuideActive
        ? '🎯 连卡 4 次啦！跟着黄金小手拉到圆圈位置，这一发稳中！'
        : hasAnyBoost
        ? `🔥 讲题暴击金焰已附魔！【${this.pack.birds[neededBird]?.name || '特种鸟'}】威力 ×1.5 破笼出击！`
        : `🔓 鸟笼炸开啦！【${this.pack.birds[neededBird]?.name || '特种鸟'}】破笼出击，一雪前耻！`;
    }

    this.buildWaveFortress();
    if (mode === 'full_rescue' || mode === 'exam_reward') {
      this.sfx.playVictory();
      this.spawnParticles(520, 118, '#fde047', 26, 'spark');
      if (mode === 'full_rescue') {
        this.spawnFloatText(520, 130, `🔓 牢笼炸裂！${this.pack.birds[neededBird]?.name || '特种鸟'}出战！`, '#fde047');
      } else {
        this.spawnFloatText(520, 128, `🧨 第 ${this.rewardWaveIdx + 1} 波 · TNT 狂欢轰炸！`, '#fde047');
      }
    }
    this.loadNextBirdIntoSling();
    if (this.aimGuideActive) this.refreshAimGuide();
    this.render();
  }

  buildWaveFortress() {
    const isl = this.getIslandById(this.currentIslandId);
    const wave = this.currentWaveIdx; // 0, 1, 2
    const mat = isl.fortressMaterial || 'wood';
    const gY = this.groundY;
    this.blocks = [];
    this.enemies = [];

    const mkBlock = (x, y, w, h, material) => {
      const hpMap = {
        ice: 42,
        wood: 62,
        hard_wood: 155,
        stone: 112,
        hard_stone: 260,
        steel_wall: 99999,
        tnt: 18
      };
      return {
        x, y, w, h,
        vx: 0, vy: 0,
        angle: 0,
        angVel: 0,
        material,
        hp: hpMap[material] || 65,
        maxHp: hpMap[material] || 65,
        alive: true
      };
    };

    const mkEnemy = (x, y, r, isBoss = false) => ({
      x, y, r,
      vx: 0, vy: 0,
      hp: isBoss ? 88 : 42,
      maxHp: isBoss ? 88 : 42,
      isBoss,
      kind: isl.minionKind || 'crow_bot',
      bossAsset: isl.bossAsset,
      alive: true,
      blinkT: Math.random() * 6
    });

    // 第 2 赛季畅玩奖励局：3 座含 🧨 TNT 连锁炸药箱的爽感大堡垒！
    if (this.slingshotMode === 'exam_reward') {
      const rw = this.rewardWaveIdx % 3;
      if (rw === 0) {
        this.blocks.push(
          mkBlock(660, gY - 108, 24, 108, 'wood'),
          mkBlock(768, gY - 108, 24, 108, 'wood'),
          mkBlock(652, gY - 130, 148, 22, 'wood'),
          mkBlock(704, gY - 46, 46, 46, 'tnt'),
          mkBlock(860, gY - 118, 24, 118, 'ice'),
          mkBlock(968, gY - 118, 24, 118, 'ice'),
          mkBlock(852, gY - 140, 148, 22, 'ice'),
          mkBlock(904, gY - 46, 46, 46, 'tnt')
        );
        this.enemies.push(
          mkEnemy(727, gY - 156, 24, false),
          mkEnemy(927, gY - 166, 26, false),
          mkEnemy(826, gY - 24, 24, false)
        );
      } else if (rw === 1) {
        this.blocks.push(
          mkBlock(640, gY - 135, 26, 135, 'ice'),
          mkBlock(745, gY - 135, 26, 135, 'ice'),
          mkBlock(632, gY - 158, 146, 23, 'wood'),
          mkBlock(682, gY - 46, 46, 46, 'tnt'),
          mkBlock(835, gY - 98, 26, 98, 'wood'),
          mkBlock(950, gY - 98, 26, 98, 'wood'),
          mkBlock(827, gY - 122, 156, 24, 'stone'),
          mkBlock(882, gY - 46, 46, 46, 'tnt'),
          mkBlock(882, gY - 168, 46, 46, 'tnt')
        );
        this.enemies.push(
          mkEnemy(705, gY - 184, 25, false),
          mkEnemy(906, gY - 24, 24, false),
          mkEnemy(1018, gY - 24, 28, true)
        );
      } else {
        this.blocks.push(
          mkBlock(648, gY - 110, 26, 110, 'wood'),
          mkBlock(748, gY - 110, 26, 110, 'wood'),
          mkBlock(640, gY - 132, 142, 22, 'wood'),
          mkBlock(688, gY - 46, 46, 46, 'tnt'),
          mkBlock(812, gY - 46, 46, 46, 'tnt'),
          mkBlock(878, gY - 152, 28, 152, 'stone'),
          mkBlock(998, gY - 152, 28, 152, 'stone'),
          mkBlock(870, gY - 176, 164, 24, 'stone'),
          mkBlock(930, gY - 46, 46, 46, 'tnt')
        );
        this.enemies.push(
          mkEnemy(710, gY - 156, 25, false),
          mkEnemy(952, gY - 204, 32, true),
          mkEnemy(1056, gY - 24, 24, false)
        );
      }
      return;
    }

    // 序章免费体验：简单木箱前哨，怒鸟红一炮爽碎！
    if (this.slingshotMode === 'intro_red') {
      this.blocks.push(
        mkBlock(740, gY - 82, 24, 82, 'wood'),
        mkBlock(830, gY - 82, 24, 82, 'wood'),
        mkBlock(730, gY - 104, 134, 22, 'wood')
      );
      this.enemies.push(mkEnemy(796, gY - 24, 24, false));
      return;
    }

    const neededBird = this.getWaveNeededBirdType();
    const hasBoss = wave >= 2;

    if (neededBird === 'white') {
      // 🛡️ 铁盾死角掩体：正面高耸不可摧毁防弹钢墙，反派躲在后面，必须白公主飞过头顶垂直投蛋轰炸！
      this.blocks.push(
        mkBlock(665, gY - 220, 30, 220, 'steel_wall'),
        mkBlock(750, gY - 92, 24, 92, 'wood'),
        mkBlock(860, gY - 92, 24, 92, 'wood'),
        mkBlock(742, gY - 114, 152, 22, 'wood'),
        mkBlock(930, gY - 86, 24, 86, 'wood'),
        mkBlock(1025, gY - 86, 24, 86, 'wood'),
        mkBlock(922, gY - 108, 136, 22, 'wood')
      );
      this.enemies.push(
        mkEnemy(816, gY - 24, 24, false),
        mkEnemy(988, gY - 24, hasBoss ? 30 : 24, hasBoss)
      );
    } else if (neededBird === 'black') {
      // 🪨 超厚花岗巨石防弹地堡：怒鸟红砸上去火星四溅弹开，必须炸弹黑蘑菇云炸飞！
      this.blocks.push(
        mkBlock(690, gY - 105, 32, 105, 'hard_stone'),
        mkBlock(826, gY - 105, 32, 105, 'hard_stone'),
        mkBlock(680, gY - 132, 190, 27, 'hard_stone'),
        mkBlock(718, gY - 216, 28, 84, 'hard_stone'),
        mkBlock(800, gY - 216, 28, 84, 'hard_stone'),
        mkBlock(708, gY - 242, 130, 26, 'hard_stone'),
        mkBlock(910, gY - 98, 30, 98, 'hard_stone'),
        mkBlock(1010, gY - 98, 30, 98, 'hard_stone'),
        mkBlock(902, gY - 124, 146, 26, 'hard_stone')
      );
      this.enemies.push(
        mkEnemy(772, gY - 26, 24, false),
        mkEnemy(972, gY - 26, 24, false),
        mkEnemy(772, gY - 160, hasBoss ? 32 : 24, hasBoss)
      );
    } else if (neededBird === 'blue') {
      // ❄️ 分散多点晶冰三塔阵：间距极大，1 只红鸟根本砸不全，必须蓝弟弟空中一变三覆盖！
      this.blocks.push(
        mkBlock(650, gY - 130, 24, 130, 'ice'),
        mkBlock(726, gY - 130, 24, 130, 'ice'),
        mkBlock(642, gY - 152, 116, 22, 'ice'),
        mkBlock(800, gY - 185, 24, 185, 'ice'),
        mkBlock(882, gY - 185, 24, 185, 'ice'),
        mkBlock(792, gY - 207, 122, 22, 'ice'),
        mkBlock(952, gY - 115, 24, 115, 'ice'),
        mkBlock(1030, gY - 115, 24, 115, 'ice'),
        mkBlock(944, gY - 137, 118, 22, 'ice')
      );
      this.enemies.push(
        mkEnemy(698, gY - 24, 23, false),
        mkEnemy(852, gY - 24, hasBoss ? 30 : 24, hasBoss),
        mkEnemy(1002, gY - 24, 23, false)
      );
    } else {
      // 🧱 三层加厚硬木壁垒（需飞镖黄马赫金焰一穿三！）
      this.blocks.push(
        mkBlock(672, gY - 148, 30, 148, 'hard_wood'),
        mkBlock(732, gY - 148, 30, 148, 'hard_wood'),
        mkBlock(792, gY - 148, 30, 148, 'hard_wood'),
        mkBlock(666, gY - 172, 166, 24, 'hard_wood'),
        mkBlock(884, gY - 96, 26, 96, mat === 'stone' ? 'stone' : 'wood'),
        mkBlock(994, gY - 96, 26, 96, mat === 'stone' ? 'stone' : 'wood'),
        mkBlock(876, gY - 120, 152, 24, 'wood')
      );
      this.enemies.push(
        mkEnemy(758, gY - 24, 23, false),
        mkEnemy(950, gY - 24, hasBoss ? 31 : 24, hasBoss)
      );
    }
  }

  loadNextBirdIntoSling() {
    if (this.birdQueue.length === 0) {
      this.activeBird = null;
      return;
    }
    const rawItem = this.birdQueue.shift();
    const type = typeof rawItem === 'string' ? rawItem : rawItem.type;
    const fireBoost = typeof rawItem === 'object' && Boolean(rawItem.fireBoost);
    const meta = this.pack.birds[type] || this.pack.birds.red;
    this.activeBird = {
      type,
      meta,
      fireBoost,
      x: this.slingX,
      y: this.slingY,
      vx: 0,
      vy: 0,
      r: meta.radius || 22,
      gravity: Number(meta.gravity || 0.42),
      powerScale: Number(meta.powerScale || 0.235),
      mass: Number(meta.mass || 1.0) * (fireBoost ? 1.25 : 1.0),
      angle: 0,
      spin: 0,
      squashX: 1,
      squashY: 1,
      state: 'ready', // 'ready' | 'flying' | 'spent'
      skillUsed: false,
      boostMode: false,
      deflated: false,
      hitOnce: false,
      fuseTimer: 0,
      trail: [],
      flyFrames: 0
    };
    this.dragX = this.slingX;
    this.dragY = this.slingY;
    this.settleFrames = 0;
  }

  renderSlingshotView() {
    const isl = this.getIslandById(this.currentIslandId);
    const feathers = getPoetEagleFeatherCount(this.getProgress());
    const curBirdMeta = this.activeBird?.meta || this.pack.birds.red;
    const neededBird = this.getWaveNeededBirdType();
    const neededMeta = this.pack.birds[neededBird] || this.pack.birds.yellow;
    const challenge = this.getObstacleChallengeMeta(neededBird);
    const isTrial = this.slingshotMode === 'blocked_trial';
    const isIntro = this.slingshotMode === 'intro_red';
    const isReward = this.slingshotMode === 'exam_reward';
    const mm = String(Math.floor(this.rewardTimerSec / 60)).padStart(2, '0');
    const ss = String(this.rewardTimerSec % 60).padStart(2, '0');

    this.overlayEl.innerHTML = `
      <div class="br-shell br-sling-shell">
        <header class="br-topbar compact">
          <div class="br-brand">
            <button type="button" id="btn-br-sling-map" class="br-btn back-btn">⬅ 关卡大厅</button>
            <div>
              <h2>${
                isReward
                  ? `🎉 畅玩奖励局 · 第 ${this.rewardWaveIdx + 1}/${this.rewardTotalWaves} 波（${esc(this.activeExamObj?.title || '')}）`
                  : isIntro
                  ? '🚀 序章试射 · 怒鸟红初试身手！'
                  : isTrial
                  ? `⚠️ ${esc(isl.name)} 第 ${this.currentWaveIdx + 1}/3 波 · ${esc(challenge.shortTag)}`
                  : `🎯 ${esc(isl.name)} 第 ${this.currentWaveIdx + 1}/3 波 · 特种小鸟满编反杀！`
              }</h2>
              <small>Super Haley × Roxy 联手发射 · 当前角色：<strong id="br-cur-bird-name">${esc(curBirdMeta.name)}</strong>（${esc(curBirdMeta.skillTip)}）</small>
            </div>
          </div>
          <div class="br-top-actions">
            ${isReward ? `<span id="br-reward-timer" class="br-reward-timer-pill ${this.rewardTimerSec <= 25 ? 'is-urgent' : ''}">⏱️ 畅玩倒计时 ${mm}:${ss}</span>` : ''}
            <button type="button" id="btn-br-toggle-guide" class="br-btn ${this.aimGuideActive ? 'is-lit' : ''}">🎯 瞄准引导 ${this.aimGuideActive ? '开' : '关'}</button>
            ${
              isTrial
                ? `<button type="button" id="btn-br-unlock-bird-top" class="br-btn eagle-btn">🔓 做 2 题放【${esc(neededMeta.name)}】出笼！</button>`
                : ''
            }
            ${
              !isTrial && !isIntro && feathers > 0
                ? `<button type="button" id="btn-br-summon-eagle" class="br-btn eagle-btn" ${this.eagleUsedThisWave ? 'disabled' : ''}>🦅 召唤诗仙金鹰 (${feathers})</button>`
                : ''
            }
            <button type="button" id="btn-br-retry-wave" class="br-btn">🔄 重射本波</button>
            <button type="button" id="btn-br-close" class="br-btn close-btn">✕ 退出</button>
          </div>
        </header>

        <div class="br-canvas-wrap">
          <canvas id="br-slingshot-canvas" class="br-slingshot-canvas" width="${this.stageW}" height="${this.stageH}"></canvas>

          ${
            isTrial
              ? `
                <button type="button" id="btn-br-unlock-bird-fab" class="br-unlock-bird-fab">
                  🔓 怒鸟红搞不定？破案 2 题立刻放出【${esc(neededMeta.name)}】破关！▶
                </button>
              `
              : ''
          }

          <!-- 飞行中专属大招触发按钮（点击画布任意处同样可触发） -->
          <button type="button" id="btn-br-skill-trigger" class="br-skill-fab hidden">
            ⚡ 点击发动绝招！
          </button>

          <!-- 波次结算浮卡 -->
          <div id="br-wave-result-card" class="br-wave-result hidden"></div>
        </div>
      </div>
    `;

    this.canvas = document.getElementById('br-slingshot-canvas');
    this.ctx = this.canvas?.getContext('2d') || null;
    this.bindSlingshotEvents();
    this.startSlingshotLoop();
  }

  bindSlingshotEvents() {
    document.getElementById('btn-br-sling-map')?.addEventListener('click', () => {
      this.clearRewardTimer();
      this.stopSlingshotLoop();
      this.view = 'map';
      this.render();
    });
    document.getElementById('btn-br-toggle-guide')?.addEventListener('click', () => {
      this.aimGuideActive = !this.aimGuideActive;
      if (this.aimGuideActive) this.refreshAimGuide();
      const b = document.getElementById('btn-br-toggle-guide');
      if (b) {
        b.textContent = `🎯 瞄准引导 ${this.aimGuideActive ? '开' : '关'}`;
        b.classList.toggle('is-lit', this.aimGuideActive);
      }
    });
    document.getElementById('btn-br-close')?.addEventListener('click', () => this.close());
    document.getElementById('btn-br-retry-wave')?.addEventListener('click', () => {
      this.launchSlingshotBattle(this.slingshotMode);
    });
    const goUnlockQuiz = () => {
      this.startWaveQuiz(this.currentWaveIdx, this.currentQuestIdxInWave || 0);
    };
    document.getElementById('btn-br-unlock-bird-top')?.addEventListener('click', goUnlockQuiz);
    document.getElementById('btn-br-unlock-bird-fab')?.addEventListener('click', goUnlockQuiz);
    document.getElementById('btn-br-summon-eagle')?.addEventListener('click', () => {
      if (this.eagleUsedThisWave || this.waveFinished) return;
      this.eagleUsedThisWave = true;
      const meta = this.pack.birds.poet_eagle;
      this.activeBird = {
        type: 'poet_eagle',
        meta,
        x: this.slingX,
        y: this.slingY,
        vx: 0,
        vy: 0,
        r: meta.radius || 27,
        gravity: Number(meta.gravity || 0.35),
        powerScale: Number(meta.powerScale || 0.265),
        mass: Number(meta.mass || 2.2),
        angle: 0,
        spin: 0,
        squashX: 1,
        squashY: 1,
        state: 'ready',
        skillUsed: false,
        boostMode: false,
        deflated: false,
        hitOnce: false,
        fuseTimer: 0,
        trail: [],
        flyFrames: 0
      };
      this.heroBubbleText = '🦅 诗仙金鹰来助阵啦！拉弓发射，飞行中点屏清场！';
      this.sfx.playVictory();
      const btn = document.getElementById('btn-br-summon-eagle');
      if (btn) btn.disabled = true;
      const lbl = document.getElementById('br-cur-bird-name');
      if (lbl) lbl.textContent = meta.name;
    });

    document.getElementById('btn-br-skill-trigger')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.triggerActiveBirdSkill();
    });

    if (!this.canvas) return;
    const toStageXY = (e) => {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * this.stageW,
        y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * this.stageH
      };
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.waveFinished) return;
      e.preventDefault();
      const pt = toStageXY(e);

      // 如果小鸟正在空中飞行，点击屏幕任意位置触发专属技能！
      if (this.activeBird && this.activeBird.state === 'flying' && !this.activeBird.skillUsed) {
        this.triggerActiveBirdSkill();
        return;
      }

      // 扩大触控热区，平板手写笔/手指超级好抓弹弓
      if (this.activeBird && this.activeBird.state === 'ready') {
        const dist = Math.hypot(pt.x - this.activeBird.x, pt.y - this.activeBird.y);
        if (dist <= 135) {
          this.isDragging = true;
          this.canvas.setPointerCapture(e.pointerId);
          this.updateDragPoint(pt.x, pt.y);
        }
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.isDragging) return;
      e.preventDefault();
      const pt = toStageXY(e);
      this.updateDragPoint(pt.x, pt.y);
    });

    const releaseSling = () => {
      if (!this.isDragging || !this.activeBird || this.activeBird.state !== 'ready') return;
      this.isDragging = false;
      const dx = this.slingX - this.dragX;
      const dy = this.slingY - this.dragY;
      const pull = Math.hypot(dx, dy);
      if (pull < 18) {
        this.activeBird.x = this.slingX;
        this.activeBird.y = this.slingY;
        return;
      }
      const powerScale = this.activeBird.powerScale || 0.235;
      this.activeBird.vx = dx * powerScale;
      this.activeBird.vy = dy * powerScale;
      this.activeBird.angle = Math.atan2(this.activeBird.vy, this.activeBird.vx);
      this.activeBird.squashX = 1.28;
      this.activeBird.squashY = 0.78;
      this.activeBird.state = 'flying';
      this.activeBird.flyFrames = 0;
      this.bandVibAmp = Math.min(24, pull * 0.22);
      this.bandVibPhase = 0;
      this.heroCheerTimer = 46;
      this.heroBubbleText = `🚀 ${this.activeBird.meta.name}发射！点屏幕释放【${this.activeBird.meta.skillTitle}】！`;
      this.sfx.playLaunch(this.activeBird.type);
      this.spawnFeathers(this.slingX, this.slingY, this.activeBird.meta.color, 5);
      const fab = document.getElementById('btn-br-skill-trigger');
      if (fab) {
        fab.textContent = `⚡ 点屏发动：${this.activeBird.meta.skillTitle}！`;
        fab.classList.remove('hidden');
      }
    };

    this.canvas.addEventListener('pointerup', releaseSling);
    this.canvas.addEventListener('pointercancel', releaseSling);
  }

  updateDragPoint(x, y) {
    const maxPull = 118;
    let dx = x - this.slingX;
    let dy = y - this.slingY;
    const dist = Math.hypot(dx, dy);
    if (dist > maxPull) {
      dx = (dx / dist) * maxPull;
      dy = (dy / dist) * maxPull;
    }
    // 防止拉到地底
    const targetY = Math.min(this.groundY - 28, this.slingY + dy);
    this.dragX = this.slingX + dx;
    this.dragY = targetY;
    if (this.activeBird) {
      this.activeBird.x = this.dragX;
      this.activeBird.y = this.dragY;
    }
    const now = Date.now();
    if (now - this.lastStretchSfxAt > 180) {
      this.lastStretchSfxAt = now;
      this.sfx.playStretch();
    }
  }

  triggerActiveBirdSkill() {
    const b = this.activeBird;
    if (!b || b.state !== 'flying' || b.skillUsed) return;
    b.skillUsed = true;
    document.getElementById('btn-br-skill-trigger')?.classList.add('hidden');
    this.sfx.playSkill(b.type);

    if (b.type === 'yellow') {
      const spd = Math.max(13, Math.hypot(b.vx, b.vy));
      const ang = Math.atan2(b.vy, b.vx);
      b.vx = Math.cos(ang) * spd * 2.35;
      b.vy = Math.sin(ang) * spd * 1.35;
      b.boostMode = true;
      b.squashX = 1.45;
      b.squashY = 0.68;
      this.hitStopFrames = 2;
      this.shockwaves.push({ x: b.x, y: b.y, r: 10, maxR: 78, alpha: 0.95, color: '#fde047' });
      this.spawnFloatText(b.x, b.y - 30, '⚡ ZING!! 马赫金焰冲刺！', '#fde047');
      this.spawnFeathers(b.x, b.y, '#fdd835', 10);
      this.spawnParticles(b.x, b.y, '#fde047', 16, 'spark');
    } else if (b.type === 'blue') {
      for (const offset of [-0.24, 0.24]) {
        const ang = Math.atan2(b.vy, b.vx) + offset;
        const spd = Math.hypot(b.vx, b.vy) * 1.08;
        this.extraProjectiles.push({
          kind: 'mini_blue',
          x: b.x,
          y: b.y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          r: 14,
          gravity: b.gravity,
          mass: 0.78,
          angle: ang,
          color: '#29b6f6',
          alive: true
        });
      }
      this.hitStopFrames = 2;
      this.shockwaves.push({ x: b.x, y: b.y, r: 8, maxR: 66, alpha: 0.9, color: '#38bdf8' });
      this.spawnFloatText(b.x, b.y - 30, '❄️ TRIPLE!! 三连散射！', '#38bdf8');
      this.spawnFeathers(b.x, b.y, '#29b6f6', 12);
    } else if (b.type === 'black') {
      b.fuseTimer = 0;
      this.hitStopFrames = 4;
      this.explodeAt(b.x, b.y, 195, 165, '#ff5722', true);
      this.spawnFloatText(b.x, b.y - 38, '💥 BOOM!! 超级蘑菇云爆！', '#ff8a65');
      this.spawnFeathers(b.x, b.y, '#37474f', 12);
      b.state = 'spent';
    } else if (b.type === 'white') {
      this.extraProjectiles.push({
        kind: 'egg_bomb',
        x: b.x,
        y: b.y + 14,
        vx: b.vx * 0.18,
        vy: 13.5,
        r: 16,
        gravity: 0.48,
        mass: 1.5,
        angle: 0,
        color: '#fff8e1',
        alive: true
      });
      b.deflated = true;
      b.vy = -14.5;
      b.vx = Math.max(6, b.vx * 1.25);
      b.squashX = 1.4;
      b.squashY = 0.62;
      this.spawnFloatText(b.x, b.y - 30, '🥚 轰炸蛋投下！火箭升空！', '#fff59d');
      this.spawnParticles(b.x, b.y + 12, '#e2e8f0', 14, 'smoke');
    } else if (b.type === 'eggy_roll') {
      // 🥚 蛋仔派对彩蛋绝招：化身金色霓虹护盾球高速前滚 + 高弹性连跳 3 次撞飞全场！
      b.eggyShield = true;
      b.eggyBouncesLeft = 3;
      b.vx = Math.max(15.5, b.vx * 1.48);
      b.vy = -5.8;
      b.mass = 2.4;
      b.squashX = 1.25;
      b.squashY = 0.8;
      this.hitStopFrames = 2;
      this.shockwaves.push({ x: b.x, y: b.y, r: 10, maxR: 112, alpha: 0.95, color: '#facc15' });
      this.spawnParticles(b.x, b.y, '#f472b6', 14, 'spark');
      this.spawnParticles(b.x, b.y, '#38bdf8', 14, 'spark');
      this.spawnFloatText(b.x, b.y - 34, '🥚 蛋仔滚蛋护盾冲锋！！', '#fde047');
    } else if (b.type === 'poet_eagle') {
      this.slowMoFrames = 20;
      this.hitStopFrames = 4;
      // 召唤 10 枚青莲金羽剑雨斜劈全场！
      for (let i = 0; i < 10; i++) {
        this.extraProjectiles.push({
          kind: 'golden_feather',
          x: 520 + i * 54,
          y: 25 + (i % 3) * 26,
          vx: 4.5,
          vy: 14 + (i % 3) * 1.6,
          r: 14,
          gravity: 0.22,
          mass: 1.4,
          angle: 1.22,
          color: '#fde047',
          alive: true
        });
      }
      this.explodeAt(b.x + 95, b.y + 45, 340, 220, '#ffd54f', true);
      this.spawnFloatText(b.x, b.y - 36, '🦅 诗仙青莲剑羽风暴！！', '#ffd54f');
      this.shakeTimer = 24;
    } else {
      // 怒鸟红：经典三重红色冲击声波！
      this.hitStopFrames = 3;
      this.explodeAt(b.x, b.y, 155, 92, '#ef5350', false);
      this.shockwaves.push({ x: b.x, y: b.y, r: 4, maxR: 115, alpha: 0.9, color: '#ff8a80' });
      this.shockwaves.push({ x: b.x, y: b.y, r: 2, maxR: 175, alpha: 0.72, color: '#ef4444' });
      b.squashX = 1.38;
      b.squashY = 1.38;
      this.spawnFeathers(b.x, b.y, '#e53935', 10);
      this.spawnFloatText(b.x, b.y - 30, '🔴 ROAR!! 怒吼三重声波！', '#ff8a80');
    }
  }

  explodeAt(cx, cy, radius, maxDmg, color, withMushroomSmoke = false) {
    this.shockwaves.push({ x: cx, y: cy, r: 16, maxR: radius, alpha: 1, color });
    this.spawnParticles(cx, cy, color, 24, 'spark');
    if (withMushroomSmoke) {
      this.spawnParticles(cx, cy, '#facc15', 16, 'spark');
      this.spawnParticles(cx, cy - 10, '#475569', 18, 'smoke');
    }
    this.shakeTimer = Math.max(this.shakeTimer, withMushroomSmoke ? 22 : 14);

    for (const blk of this.blocks) {
      if (!blk.alive || blk.material === 'steel_wall') continue;
      const bx = blk.x + blk.w / 2;
      const by = blk.y + blk.h / 2;
      const d = Math.hypot(bx - cx, by - cy);
      if (d < radius) {
        const factor = 1 - d / radius;
        const dmg = maxDmg * (0.48 + factor * 0.88);
        blk.hp -= dmg;
        const pushX = ((bx - cx) / Math.max(12, d)) * 11 * factor;
        blk.vx += pushX;
        blk.vy -= 6.5 * factor;
        blk.angVel += (pushX >= 0 ? 1 : -1) * 0.085 * factor;
        if (blk.hp <= 0) {
          blk.alive = false;
          this.waveScore += blk.material === 'tnt' ? 300 : 120;
          this.spawnDebris(bx, by, blk.material === 'hard_stone' ? 'stone' : blk.material === 'hard_wood' ? 'wood' : blk.material, 14);
          if (blk.material === 'tnt' && !blk._tntChainDone) {
            blk._tntChainDone = true;
            setTimeout(() => {
              if (!this.isOpen || this.view !== 'slingshot') return;
              this.sfx.playSkill('black');
              this.spawnFloatText(bx, by - 26, '🧨 BOOM!! 连环炸药引爆！', '#fde047');
              this.explodeAt(bx, by, 175, 175, '#f97316', true);
            }, 95);
          }
        }
      }
    }

    for (const en of this.enemies) {
      if (!en.alive) continue;
      const d = Math.hypot(en.x - cx, en.y - cy);
      if (d < radius + en.r) {
        const factor = 1 - d / (radius + en.r);
        en.hp -= maxDmg * (0.58 + factor * 0.88);
        en.vx += ((en.x - cx) / Math.max(12, d)) * 9 * factor;
        en.vy -= 5.8 * factor;
        if (en.hp <= 0) {
          this.defeatEnemy(en);
        }
      }
    }
  }

  defeatEnemy(en) {
    if (!en.alive) return;
    en.alive = false;
    this.waveScore += en.isBoss ? 1000 : 500;
    this.hitStopFrames = Math.max(this.hitStopFrames, en.isBoss ? 4 : 2);
    this.heroCheerTimer = 50;
    this.heroBubbleText = en.isBoss ? '🏆 反派机甲彻底被打飞啦！！' : '💥 击落机械小兵！干得漂亮！';
    this.sfx.playBotDefeat();
    this.spawnParticles(en.x, en.y, '#38bdf8', 18, 'spark');
    this.spawnParticles(en.x, en.y, '#94a3b8', 10, 'gear');
    this.spawnParticles(en.x, en.y, '#475569', 10, 'smoke');
    this.spawnFloatText(en.x, en.y - 28, en.isBoss ? 'BOSS 击败 +1000!' : '机械兵击落 +500!', '#fde047');
  }

  spawnParticles(x, y, color, count = 12, shape = 'dot') {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = shape === 'smoke' ? 1.0 + Math.random() * 2.8 : 2.2 + Math.random() * 7.2;
      this.particles.push({
        x, y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - (shape === 'smoke' ? 2.6 : 2.0),
        r: shape === 'smoke' ? 9 + Math.random() * 12 : 3 + Math.random() * 4.5,
        rot: Math.random() * Math.PI * 2,
        rotSpd: (Math.random() - 0.5) * 0.25,
        life: 1,
        decay: shape === 'smoke' ? 0.016 + Math.random() * 0.012 : 0.02 + Math.random() * 0.02,
        color,
        shape
      });
    }
  }

  spawnFeathers(x, y, color, count = 7) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 4.4;
      this.particles.push({
        x, y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 2.2,
        r: 7 + Math.random() * 5,
        rot: Math.random() * Math.PI * 2,
        rotSpd: (Math.random() - 0.5) * 0.16,
        swayPhase: Math.random() * 6,
        life: 1,
        decay: 0.011 + Math.random() * 0.009,
        color,
        shape: 'feather'
      });
    }
  }

  spawnDebris(x, y, material, count = 12) {
    const colorMap = { wood: '#c2782c', ice: '#7dd3fc', stone: '#94a3b8' };
    const shapeMap = { wood: 'splinter', ice: 'shard', stone: 'chunk' };
    const col = colorMap[material] || '#d97706';
    const shp = shapeMap[material] || 'splinter';
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 2.6 + Math.random() * 6.8;
      this.particles.push({
        x, y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd - 3.2,
        r: 5 + Math.random() * 6,
        rot: Math.random() * Math.PI * 2,
        rotSpd: (Math.random() - 0.5) * 0.34,
        life: 1,
        decay: 0.016 + Math.random() * 0.014,
        color: col,
        shape: shp
      });
    }
  }

  spawnFloatText(x, y, text, color = '#fff') {
    this.floatTexts.push({ x, y, text, color, life: 1 });
  }

  startSlingshotLoop() {
    const step = () => {
      if (!this.isOpen || this.view !== 'slingshot' || !this.ctx) {
        this.rafId = null;
        return;
      }
      this.updatePhysics();
      this.drawSlingshotScene();
      this.rafId = window.requestAnimationFrame(step);
    };
    this.rafId = window.requestAnimationFrame(step);
  }

  stopSlingshotLoop() {
    if (this.rafId) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  updatePhysics() {
    this.sceneFrame += 1;
    // 命中顿帧（Hit-Stop）与史诗慢镜（Slow-Mo）
    if (this.hitStopFrames > 0) {
      this.hitStopFrames -= 1;
      return;
    }
    const dt = this.slowMoFrames > 0 ? 0.36 : 1.0;
    if (this.slowMoFrames > 0) this.slowMoFrames -= 1;

    const baseGravity = 0.42;
    if (this.shakeTimer > 0) this.shakeTimer -= 1;
    if (this.heroCheerTimer > 0) this.heroCheerTimer -= 1;
    if (this.bandVibAmp > 0.2) {
      this.bandVibPhase += 0.72;
      this.bandVibAmp *= 0.86;
    } else {
      this.bandVibAmp = 0;
    }

    // 1. 更新当前飞行小鸟（每只鸟独立的重力、质量、俯仰旋转、引信倒计时与残影！）
    const updateProjectile = (p, isMain = false) => {
      if (!p) return;
      if (isMain && p.state !== 'flying') return;
      if (!isMain && !p.alive) return;

      const g = (p.gravity || baseGravity) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += g;

      if (isMain) {
        p.flyFrames += 1;
        p.squashX += (1 - p.squashX) * 0.18;
        p.squashY += (1 - p.squashY) * 0.18;

        // 未撞击前按速度矢量自然俯仰；撞击后进入翻滚旋转
        if (!p.hitOnce) {
          p.angle = Math.atan2(p.vy, p.vx);
        } else {
          p.angle += p.spin * dt;
        }

        // 飞镖黄冲刺残影 & 白公主火箭尾烟
        if (p.boostMode && p.flyFrames % 2 === 0) {
          this.afterimages.push({ x: p.x, y: p.y, r: p.r, angle: p.angle, color: '#fde047', alpha: 0.62 });
        }
        if (p.deflated && p.flyFrames % 2 === 0) {
          this.particles.push({
            x: p.x - Math.cos(p.angle) * 14,
            y: p.y - Math.sin(p.angle) * 14,
            vx: -p.vx * 0.15 + (Math.random() - 0.5),
            vy: -p.vy * 0.15 + (Math.random() - 0.5),
            r: 7 + Math.random() * 5,
            rot: 0, rotSpd: 0, life: 0.85, decay: 0.035, color: '#e2e8f0', shape: 'smoke'
          });
        }

        // 炸弹黑经典碰撞后“发红发抖倒计时引爆”！
        if (p.type === 'black' && p.fuseTimer > 0) {
          p.fuseTimer -= 1;
          if (p.fuseTimer % 3 === 0) {
            this.spawnParticles(p.x, p.y - p.r, '#fde047', 2, 'spark');
          }
          if (p.fuseTimer <= 0 && !p.skillUsed) {
            this.triggerActiveBirdSkill();
            return;
          }
        }

        if (p.flyFrames % 2 === 0) {
          if (p.fireBoost) {
            this.spawnParticles(p.x, p.y, '#fb923c', 2, 'spark');
          }
          p.trail.push({
            x: p.x,
            y: p.y,
            r: p.boostMode || p.fireBoost ? 6.2 : Math.max(2.6, p.r * 0.24),
            color: p.fireBoost ? 'rgba(251, 146, 60, 0.92)' : p.boostMode ? 'rgba(253, 224, 71, 0.88)' : p.type === 'poet_eagle' ? 'rgba(251, 191, 36, 0.88)' : 'rgba(255,255,255,0.72)'
          });
          if (p.trail.length > 28) p.trail.shift();
        }
      } else {
        p.angle = Math.atan2(p.vy, p.vx);
      }

      // 撞击地面
      if (p.y + p.r >= this.groundY) {
        p.y = this.groundY - p.r;
        if (!isMain && (p.kind === 'egg_bomb' || p.kind === 'golden_feather')) {
          this.explodeAt(p.x, p.y, p.kind === 'egg_bomb' ? 150 : 95, p.kind === 'egg_bomb' ? 135 : 80, '#ffd54f', p.kind === 'egg_bomb');
          if (p.kind === 'egg_bomb') this.sfx.playSkill('black');
          p.alive = false;
          return;
        }
        if (isMain && !p.hitOnce) {
          p.hitOnce = true;
          p.spin = (p.vx >= 0 ? 1 : -1) * 0.22;
          this.spawnFeathers(p.x, p.y, p.meta.color, 5);
        }
        if (isMain) {
          p.squashX = 1.32;
          p.squashY = 0.72;
        }
        if (isMain && p.eggyShield && p.eggyBouncesLeft > 0) {
          p.eggyBouncesLeft -= 1;
          p.vy = -10.8;
          p.vx = Math.max(11.5, p.vx * 0.96);
          this.shakeTimer = Math.max(this.shakeTimer, 7);
          this.sfx.playHit('wood');
          this.shockwaves.push({ x: p.x, y: this.groundY - 6, r: 6, maxR: 62, alpha: 0.9, color: '#facc15' });
          this.spawnParticles(p.x, this.groundY - 6, '#f472b6', 8, 'spark');
        } else {
          p.vy *= -0.38;
          p.vx *= 0.70;
        }
        if (isMain && p.type === 'black' && !p.skillUsed && p.fuseTimer === 0) {
          p.fuseTimer = 24; // 约 0.4 秒通红震颤后爆炸
        }
        if (Math.hypot(p.vx, p.vy) < 1.35 && (!isMain || p.fuseTimer === 0)) {
          if (isMain) p.state = 'spent';
          else p.alive = false;
        }
      }

      // 撞击建筑方块（质量、材质克制、旋转倾倒扭矩！）
      for (const blk of this.blocks) {
        if (!blk.alive) continue;
        const closestX = Math.max(blk.x, Math.min(p.x, blk.x + blk.w));
        const closestY = Math.max(blk.y, Math.min(p.y, blk.y + blk.h));
        const dist = Math.hypot(p.x - closestX, p.y - closestY);
        if (dist < p.r) {
          if (!isMain && (p.kind === 'egg_bomb' || p.kind === 'golden_feather')) {
            this.explodeAt(p.x, p.y, p.kind === 'egg_bomb' ? 155 : 100, p.kind === 'egg_bomb' ? 140 : 88, '#ffd54f', p.kind === 'egg_bomb');
            if (p.kind === 'egg_bomb') this.sfx.playSkill('black');
            p.alive = false;
            return;
          }
          const speed = Math.hypot(p.vx, p.vy);
          const mass = p.mass || 1.0;

          // 防弹钢墙（steel_wall）：直线碰撞直接“当啷”弹开！必须白公主高空飞越投蛋！
          if (blk.material === 'steel_wall') {
            this.sfx.playHit('stone');
            this.spawnParticles(p.x, p.y, '#e2e8f0', 10, 'spark');
            this.spawnFloatText(blk.x + 15, p.y - 26, '🛡️ 防弹铁墙撞不穿！要从头顶投蛋！', '#f87171');
            p.vx = -Math.abs(p.vx) * 0.55;
            p.vy -= 1.5;
            if (isMain && !p.hitOnce) {
              p.hitOnce = true;
              p.spin = -0.28;
            }
            continue;
          }

          let mult = 1.0;
          if (blk.material === 'hard_wood') {
            mult = isMain && p.type === 'yellow' ? (p.boostMode ? 4.2 : 2.6) : 0.22;
            if (isMain && p.type === 'red') {
              this.spawnFloatText(blk.x, p.y - 24, '🧱 太厚啦！需要飞镖黄劈穿！', '#fde047');
            }
          } else if (blk.material === 'hard_stone') {
            mult = isMain && (p.type === 'black' || p.type === 'poet_eagle') ? 3.2 : 0.14;
            if (isMain && p.type === 'red') {
              this.spawnFloatText(blk.x, p.y - 24, '🪨 花岗岩砸不动！快放炸弹黑！', '#f87171');
            }
          } else {
            if (isMain && p.type === 'yellow' && blk.material === 'wood') mult = p.boostMode ? 3.2 : 2.1;
            if ((p.kind === 'mini_blue' || (isMain && p.type === 'blue')) && blk.material === 'ice') mult = 2.6;
            if (isMain && (p.type === 'black' || p.type === 'poet_eagle')) mult = 2.3;
          }

          const dmg = Math.max(12, speed * 5.6 * mass) * mult * (p.fireBoost ? 1.5 : 1.0);
          if (p.fireBoost && mult >= 0.5 && !p._fireCritShown) {
            p._fireCritShown = true;
            this.spawnFloatText(p.x, p.y - 34, '🔥 讲题暴击 ×1.5!!', '#fb923c');
          }
          blk.hp -= dmg;
          const pushScale = mult < 0.3 ? 0.06 : 0.34;
          blk.vx += p.vx * pushScale * mass;
          blk.vy += p.vy * (pushScale * 0.65) - (mult < 0.3 ? 0.2 : 1.4);
          const lever = (p.y - (blk.y + blk.h / 2)) / Math.max(18, blk.h / 2);
          blk.angVel += (p.vx >= 0 ? 1 : -1) * (mult < 0.3 ? 0.008 : 0.04 + Math.abs(lever) * 0.08) * mass;
          this.sfx.playHit(blk.material === 'hard_stone' ? 'stone' : blk.material === 'hard_wood' ? 'wood' : blk.material);
          this.shakeTimer = Math.max(this.shakeTimer, Math.round(5 + mass * 3));

          if (isMain) {
            if (!p.hitOnce) {
              p.hitOnce = true;
              p.spin = (p.vx >= 0 ? 1 : -1) * 0.26;
              this.spawnFeathers(p.x, p.y, p.meta.color, 6);
            }
            p.squashX = 0.76;
            p.squashY = 1.28;
            if (p.type === 'black' && !p.skillUsed && p.fuseTimer === 0) {
              p.fuseTimer = 20;
              this.spawnFloatText(p.x, p.y - 30, '🔥 嘶嘶——要炸啦！', '#ff8a65');
            }
          }

          if (blk.hp <= 0) {
            blk.alive = false;
            this.waveScore += blk.material === 'tnt' ? 300 : 100;
            this.spawnDebris(blk.x + blk.w / 2, blk.y + blk.h / 2, blk.material === 'hard_stone' ? 'stone' : blk.material === 'hard_wood' ? 'wood' : blk.material, 13);
            if (blk.material === 'tnt' && !blk._tntChainDone) {
              blk._tntChainDone = true;
              const tcx = blk.x + blk.w / 2;
              const tcy = blk.y + blk.h / 2;
              this.sfx.playSkill('black');
              this.spawnFloatText(tcx, tcy - 28, '🧨 TNT 连环大爆炸！！', '#fde047');
              this.explodeAt(tcx, tcy, 175, 175, '#f97316', true);
            }
            const keep = isMain && (p.boostMode || p.eggyShield) && (blk.material === 'wood' || blk.material === 'hard_wood' || blk.material === 'tnt') ? 0.94 : Math.min(0.9, 0.72 + mass * 0.08);
            p.vx *= keep;
            p.vy *= keep;
          } else {
            p.vx *= -0.34;
            p.vy *= 0.65;
          }
        }
      }

      // 撞击机械反派
      for (const en of this.enemies) {
        if (!en.alive) continue;
        const d = Math.hypot(p.x - en.x, p.y - en.y);
        if (d < p.r + en.r) {
          const speed = Math.hypot(p.vx, p.vy);
          const mass = p.mass || 1.0;
          en.hp -= Math.max(52, speed * 7.5 * mass);
          en.vx += p.vx * 0.45 * mass;
          en.vy -= 3.2;
          this.shakeTimer = Math.max(this.shakeTimer, 9);
          if (isMain && !p.hitOnce) {
            p.hitOnce = true;
            p.spin = 0.25;
            this.spawnFeathers(p.x, p.y, p.meta.color, 6);
          }
          if (isMain && p.type === 'black' && !p.skillUsed) {
            this.triggerActiveBirdSkill();
            return;
          }
          if (en.hp <= 0) this.defeatEnemy(en);
          p.vx *= 0.68;
          p.vy *= 0.68;
        }
      }

      if (p.x > this.stageW + 140 || p.x < -140 || p.y > this.stageH + 120) {
        if (isMain) p.state = 'spent';
        else p.alive = false;
      }
    };

    updateProjectile(this.activeBird, true);
    for (const ep of this.extraProjectiles) updateProjectile(ep, false);
    this.extraProjectiles = this.extraProjectiles.filter((ep) => ep.alive);

    // 2. 建筑方块旋转倾倒 + 连锁倒塌伤害
    for (const blk of this.blocks) {
      if (!blk.alive || blk.material === 'steel_wall') continue;
      let supported = blk.y + blk.h >= this.groundY - 1;
      if (!supported) {
        for (const other of this.blocks) {
          if (other === blk || !other.alive) continue;
          const overlapX = Math.min(blk.x + blk.w, other.x + other.w) - Math.max(blk.x, other.x);
          if (overlapX > 8 && Math.abs(blk.y + blk.h - other.y) <= 8) {
            supported = true;
            break;
          }
        }
      }
      if (!supported) {
        blk.vy += baseGravity * 0.74 * dt;
      } else if (blk.vy > 0) {
        if (blk.vy > 4.2) {
          blk.hp -= blk.vy * 4.8;
          if (blk.hp <= 0) {
            blk.alive = false;
            this.spawnDebris(blk.x + blk.w / 2, blk.y + blk.h / 2, blk.material, 10);
            continue;
          }
        }
        blk.vy = 0;
      }

      blk.x += blk.vx * dt;
      blk.y += blk.vy * dt;
      blk.angle += blk.angVel * dt;
      blk.vx *= 0.87;
      blk.angVel *= 0.90;
      // 倾斜超过临界角加速倾倒，增强多米诺塌楼手感！
      if (Math.abs(blk.angle) > 0.28 && Math.abs(blk.angle) < 1.35) {
        blk.angVel += Math.sign(blk.angle) * 0.012 * dt;
        blk.vx += Math.sign(blk.angle) * 0.25 * dt;
      }
      if (Math.abs(blk.angle) >= 1.38) {
        blk.angle = Math.sign(blk.angle) * 1.38;
        blk.angVel *= -0.25;
      }
      if (blk.y + blk.h > this.groundY) {
        blk.y = this.groundY - blk.h;
        blk.vy = 0;
      }

      const blkSpeed = Math.hypot(blk.vx, blk.vy) + Math.abs(blk.angVel) * 28;
      if (blkSpeed > 2.2) {
        for (const en of this.enemies) {
          if (!en.alive) continue;
          if (
            en.x + en.r > blk.x - 10 &&
            en.x - en.r < blk.x + blk.w + 10 &&
            en.y + en.r > blk.y - 8 &&
            en.y - en.r < blk.y + blk.h + 8
          ) {
            en.hp -= blkSpeed * 6.8;
            if (en.hp <= 0) this.defeatEnemy(en);
          }
        }
      }
    }

    // 3. 机械反派受重力下落（失去支撑摔落也会掉血）
    for (const en of this.enemies) {
      if (!en.alive) continue;
      en.blinkT += 0.05;
      let supported = en.y + en.r >= this.groundY - 1;
      if (!supported) {
        for (const blk of this.blocks) {
          if (!blk.alive) continue;
          if (en.x > blk.x - 10 && en.x < blk.x + blk.w + 10 && Math.abs(en.y + en.r - blk.y) <= 9) {
            supported = true;
            break;
          }
        }
      }
      if (!supported) {
        en.vy += baseGravity * 0.74 * dt;
      } else if (en.vy > 0) {
        if (en.vy > 4.4) {
          en.hp -= en.vy * 8.5;
          if (en.hp <= 0) {
            this.defeatEnemy(en);
            continue;
          }
        }
        en.vy = 0;
      }
      en.x += en.vx * dt;
      en.y += en.vy * dt;
      en.vx *= 0.85;
      if (en.y + en.r > this.groundY) {
        en.y = this.groundY - en.r;
        en.vy = 0;
      }
    }

    // 4. 羽毛、碎木、冰片、浓烟、冲击波、残影与飘字
    this.afterimages = this.afterimages.filter((ai) => {
      ai.alpha -= 0.065;
      return ai.alpha > 0.02;
    });
    this.particles = this.particles.filter((pt) => {
      if (pt.shape === 'feather') {
        pt.swayPhase = (pt.swayPhase || 0) + 0.14;
        pt.x += (pt.vx + Math.sin(pt.swayPhase) * 1.1) * dt;
        pt.y += pt.vy * dt;
        pt.vy = Math.min(2.1, pt.vy + 0.06 * dt);
        pt.vx *= 0.96;
      } else if (pt.shape === 'smoke') {
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy -= 0.03 * dt;
        pt.r += 0.35 * dt;
      } else {
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.vy += 0.25 * dt;
      }
      pt.rot = (pt.rot || 0) + (pt.rotSpd || 0) * dt;
      pt.life -= pt.decay * dt;
      return pt.life > 0;
    });
    this.shockwaves = this.shockwaves.filter((sw) => {
      sw.r += (sw.maxR - sw.r) * 0.24 * dt;
      sw.alpha -= 0.052 * dt;
      return sw.alpha > 0;
    });
    this.floatTexts = this.floatTexts.filter((ft) => {
      ft.y -= 1.15 * dt;
      ft.life -= 0.017 * dt;
      return ft.life > 0;
    });

    // 5. 胜负与换下一只鸟判定
    if (!this.waveFinished) {
      const aliveEnemies = this.enemies.filter((e) => e.alive).length;
      if (aliveEnemies === 0) {
        this.settleFrames += 1;
        if (this.settleFrames > 32) {
          this.finishSlingshotWave(true);
        }
      } else if (
        this.activeBird &&
        this.activeBird.state === 'spent' &&
        this.extraProjectiles.length === 0
      ) {
        document.getElementById('btn-br-skill-trigger')?.classList.add('hidden');
        this.settleFrames += 1;
        if (this.settleFrames > 35) {
          if (this.birdQueue.length > 0) {
            this.loadNextBirdIntoSling();
            if (this.aimGuideActive) this.refreshAimGuide();
            const lbl = document.getElementById('br-cur-bird-name');
            if (lbl && this.activeBird) lbl.textContent = this.activeBird.meta.name;
            this.heroBubbleText = `还有 ${this.birdQueue.length + 1} 只小鸟！拉弹弓继续轰翻反派！`;
          } else {
            this.finishSlingshotWave(false);
          }
        }
      }
    }
  }

  refreshAimGuide() {
    if (!this.activeBird) {
      this.cachedAimGuide = null;
      return;
    }
    const tntTarget = this.blocks.find((b) => b.alive && b.material === 'tnt');
    const enTarget = this.enemies.find((e) => e.alive);
    const tx = tntTarget ? tntTarget.x + tntTarget.w / 2 : enTarget ? enTarget.x : 820;
    const ty = tntTarget ? tntTarget.y + tntTarget.h / 2 : enTarget ? enTarget.y : this.groundY - 40;
    const hasSteelWall = this.blocks.some((b) => b.alive && b.material === 'steel_wall');
    this.cachedAimGuide = solveOptimalAimGuide({
      slingX: this.slingX,
      slingY: this.slingY,
      groundY: this.groundY,
      targetX: tx,
      targetY: ty,
      gravity: this.activeBird.gravity || 0.42,
      powerScale: this.activeBird.powerScale || 0.235,
      hasSteelWall,
      birdType: this.activeBird.type
    });
  }

  finishSlingshotWave(won, { timeUp = false } = {}) {
    this.waveFinished = true;
    this.waveWon = won;
    document.getElementById('btn-br-skill-trigger')?.classList.add('hidden');
    if (won) this.sfx.playVictory();

    const waveKey = this.getWaveKey();
    if (won) {
      this.waveFailCountMap[waveKey] = 0;
    } else if (this.slingshotMode !== 'blocked_trial') {
      this.waveFailCountMap[waveKey] = Number(this.waveFailCountMap[waveKey] || 0) + 1;
    }
    const failCountNow = Number(this.waveFailCountMap[waveKey] || 0);

    const isl = this.getIslandById(this.currentIslandId);
    const isFinalWaveOfIsland = this.currentWaveIdx >= 2;
    const neededBird = this.getWaveNeededBirdType();
    const neededMeta = this.pack.birds[neededBird] || this.pack.birds.yellow;
    const challenge = this.getObstacleChallengeMeta(neededBird);
    const card = document.getElementById('br-wave-result-card');
    if (!card) return;

    if (this.slingshotMode === 'exam_reward') {
      const moreWaves = !timeUp && this.rewardWaveIdx + 1 < this.rewardTotalWaves && this.rewardTimerSec > 5;
      if (won && moreWaves) {
        card.innerHTML = `
          <div class="br-res-badge">🧨 畅玩第 ${this.rewardWaveIdx + 1}/${this.rewardTotalWaves} 波大获全胜！</div>
          <h3>得分 ${this.waveScore}！趁倒计时还在，快冲下一座 TNT 堡垒！</h3>
          <div class="br-res-actions">
            <button type="button" id="btn-br-next-reward-wave" class="br-btn primary">🚀 冲进第 ${this.rewardWaveIdx + 2} 波 ▶</button>
            <button type="button" id="btn-br-open-eggy-win" class="br-btn eagle-btn">🥚 召唤 3D 蛋仔庆功</button>
          </div>
        `;
      } else if (won) {
        this.clearRewardTimer();
        card.innerHTML = `
          <div class="br-res-badge">${timeUp ? '⏰ 畅玩时间圆满结束！' : '🏆 3 波堡垒全部炸平！'}</div>
          <h3>太爽啦！得分 ${this.waveScore} · 蛋仔都来为你鼓掌啦！</h3>
          <p>考卷订正清零 + 畅玩大胜利！快召唤 3D 蛋仔跳个庆功舞吧！</p>
          <div class="br-res-actions">
            <button type="button" id="btn-br-open-eggy-win" class="br-btn eagle-btn">🥚 召唤 3D 蛋仔来庆功！</button>
            <button type="button" id="btn-br-next-island" class="br-btn primary">🗺️ 回关卡大厅挑战下一卷</button>
          </div>
        `;
      } else {
        card.innerHTML = `
          <div class="br-res-badge warn">${failCountNow >= 4 ? '🎯 已解锁【角度+力度】瞄准小助手！' : `😆 还差一点点！（已试 ${failCountNow}/4 次）`}</div>
          <h3>${failCountNow >= 4 ? '重射时画布会出现闪烁小手和金圈，顺着它拉松手必中！' : '瞄准红色 TNT 炸药箱一举轰平！'}</h3>
          <div class="br-res-actions">
            <button type="button" id="btn-br-replay-shot" class="br-btn primary">${failCountNow >= 4 ? '🎯 带着瞄准引导再射一次！' : '🔄 再试一轮！'}</button>
            <button type="button" id="btn-br-next-island" class="br-btn">🗺️ 返回关卡大厅</button>
          </div>
        `;
      }
      card.classList.remove('hidden');
      document.getElementById('btn-br-next-reward-wave')?.addEventListener('click', () => {
        this.rewardWaveIdx += 1;
        this.launchSlingshotBattle('exam_reward');
      });
      document.getElementById('btn-br-open-eggy-win')?.addEventListener('click', () => {
        this.onOpenEggyEncore?.();
      });
      document.getElementById('btn-br-replay-shot')?.addEventListener('click', () => {
        this.launchSlingshotBattle('exam_reward');
      });
      document.getElementById('btn-br-next-island')?.addEventListener('click', () => {
        this.clearRewardTimer();
        this.stopSlingshotLoop();
        this.view = 'map';
        this.render();
      });
      return;
    }

    if (this.slingshotMode === 'intro_red') {
      this.introCleared = true;
      card.innerHTML = `
        <div class="br-res-badge">🎉 怒鸟红首战告捷！</div>
        <h3>Super Haley × Roxy 配合太默契啦！</h3>
        <p>可是机械反派马上急眼了，正搬出<strong>怒鸟红撞不穿的超级堡垒</strong>，还把更多特种小鸟锁进了机械鸟笼！敢不敢去看看新防线？</p>
        <div class="br-res-actions">
          <button type="button" id="btn-br-after-intro" class="br-btn primary">⚔️ 迎战新防线！（见识新难题）▶</button>
        </div>
      `;
    } else if (this.slingshotMode === 'blocked_trial') {
      card.innerHTML = `
        <div class="br-res-badge warn">${esc(challenge.title)}</div>
        <h3>只靠怒鸟红真的搞不定这座堡垒！</h3>
        <p>${esc(challenge.reason)}</p>
        <div class="br-res-actions">
          <button type="button" id="btn-br-go-unlock-quiz" class="br-btn eagle-btn">🔓 立刻破案 2 道数学题 · 放出【${esc(neededMeta.name)}】！▶</button>
          <button type="button" id="btn-br-replay-shot" class="br-btn">🔄 再用红鸟试射一次</button>
        </div>
      `;
    } else if (won) {
      if (isFinalWaveOfIsland && typeof this.onIslandCleared === 'function') {
        this.onIslandCleared({ island: isl, score: this.waveScore });
      }
      card.innerHTML = `
        <div class="br-res-badge">${isFinalWaveOfIsland ? '🏆 堡垒全破！七彩鸟蛋获救！' : '💥 第 ' + (this.currentWaveIdx + 1) + ' 波机械堡垒已夷平！'}</div>
        <h3>Super Haley × Roxy 完美合击！得分 ${this.waveScore}</h3>
        <p>${
          isFinalWaveOfIsland
            ? `太帅啦！你已经破案完本岛全部 6 道应用题！现在可以去《唐宋好声音》新春音乐会专场听歌学诗词啦！`
            : `特种小鸟太猛啦！前哨已扫平，快去侦察下一层机械堡垒、看看又需要解救哪只特种小鸟！`
        }</p>
        <div class="br-res-actions">
          ${
            isFinalWaveOfIsland
              ? `
                <button type="button" id="btn-br-go-concert-win" class="br-btn concert-cta is-lit">🎤 数学完成！去听《唐宋好声音》学诗词 ▶</button>
                <button type="button" id="btn-br-next-island" class="br-btn">🗺️ 返回岛屿地图攻打下一岛</button>
              `
              : `
                <button type="button" id="btn-br-next-wave" class="br-btn primary">⚔️ 侦察下一层新堡垒 ▶</button>
                <button type="button" id="btn-br-go-concert-mid" class="br-btn concert-cta">🎤 先去听会儿《唐宋好声音》</button>
              `
          }
        </div>
      `;
    } else {
      card.innerHTML = `
        <div class="br-res-badge warn">${failCountNow >= 4 ? '🎯 瞄准小助手已上线！' : `😆 还有机械小兵躲在角落里！（已卡 ${failCountNow}/4 次）`}</div>
        <h3>${failCountNow >= 4 ? '下次重射会出现引导小手 + 金色目标圈 + 黄金弹道，照着拉稳稳通关！' : '别急！Super Haley & Roxy 再拉一次弹弓就搞定！'}</h3>
        <p>记得小鸟飞到半空时点击屏幕发动绝招，威力超级大哦！</p>
        <div class="br-res-actions">
          <button type="button" id="btn-br-replay-shot" class="br-btn primary">${failCountNow >= 4 ? '🎯 开启角度力度引导再射！' : '🔄 免费再射一轮轰平它！'}</button>
          <button type="button" id="btn-br-skip-next" class="br-btn">${isFinalWaveOfIsland ? '🗺️ 返回岛屿地图' : '⚔️ 侦察下一层堡垒'}</button>
        </div>
      `;
    }

    card.classList.remove('hidden');

    document.getElementById('btn-br-after-intro')?.addEventListener('click', () => {
      this.launchSlingshotBattle('blocked_trial');
    });
    document.getElementById('btn-br-go-unlock-quiz')?.addEventListener('click', () => {
      this.startWaveQuiz(this.currentWaveIdx, this.currentQuestIdxInWave || 0);
    });
    document.getElementById('btn-br-next-wave')?.addEventListener('click', () => {
      const qs = this.getIslandQuests(this.currentIslandId);
      this.currentWaveIdx = Math.min(2, this.currentWaveIdx + 1);
      this.waveQuests = qs.slice(this.currentWaveIdx * 2, this.currentWaveIdx * 2 + 2);
      this.currentQuestIdxInWave = 0;
      const solvedSet = getBirdRescueSolvedSet(this.getProgress());
      const alreadySolvedWave = this.waveQuests.every((q) => solvedSet.has(q.id));
      this.launchSlingshotBattle(alreadySolvedWave ? 'full_rescue' : 'blocked_trial');
    });
    document.getElementById('btn-br-next-island')?.addEventListener('click', () => {
      this.stopSlingshotLoop();
      this.view = 'map';
      this.render();
    });
    document.getElementById('btn-br-replay-shot')?.addEventListener('click', () => {
      this.launchSlingshotBattle(this.slingshotMode);
    });
    document.getElementById('btn-br-skip-next')?.addEventListener('click', () => {
      if (isFinalWaveOfIsland) {
        this.stopSlingshotLoop();
        this.view = 'map';
        this.render();
      } else {
        const qs = this.getIslandQuests(this.currentIslandId);
        this.currentWaveIdx = Math.min(2, this.currentWaveIdx + 1);
        this.waveQuests = qs.slice(this.currentWaveIdx * 2, this.currentWaveIdx * 2 + 2);
        this.currentQuestIdxInWave = 0;
        this.launchSlingshotBattle('blocked_trial');
      }
    });
    const openConcertFn = () => {
      const totals = this.getTotalStats();
      this.close();
      if (typeof this.onOpenTangSongConcert === 'function') {
        this.onOpenTangSongConcert({
          fromBirdRescue: true,
          unlockedIsland: isl,
          mathSolvedCount: totals.done
        });
      }
    };
    document.getElementById('btn-br-go-concert-win')?.addEventListener('click', openConcertFn);
    document.getElementById('btn-br-go-concert-mid')?.addEventListener('click', openConcertFn);
  }

  drawSlingshotScene() {
    const ctx = this.ctx;
    const isl = this.getIslandById(this.currentIslandId);
    const W = this.stageW;
    const H = this.stageH;

    ctx.save();
    if (this.shakeTimer > 0) {
      const mag = Math.min(8, this.shakeTimer * 0.6);
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    // 1. 岛屿天空渐变背景 + 云朵 + 远山
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    const stops = isl.skyGrad || ['#38bdf8', '#7dd3fc', '#fef3c7'];
    grad.addColorStop(0, stops[0]);
    grad.addColorStop(0.6, stops[1]);
    grad.addColorStop(1, stops[2]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // 柔和云朵
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    [
      [150, 95, 58], [205, 86, 46], [510, 74, 65], [568, 80, 44], [880, 96, 52], [935, 92, 38]
    ].forEach(([cx, cy, r]) => {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    });

    // 远景绿丘
    ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
    ctx.beginPath();
    ctx.moveTo(0, this.groundY);
    ctx.quadraticCurveTo(280, this.groundY - 120, 560, this.groundY);
    ctx.quadraticCurveTo(860, this.groundY - 140, W, this.groundY);
    ctx.fill();

    // 地面草坪与泥土层
    ctx.fillStyle = isl.groundColor || '#43a047';
    ctx.fillRect(0, this.groundY, W, 22);
    ctx.fillStyle = '#3e2723';
    ctx.fillRect(0, this.groundY + 22, W, H - this.groundY - 22);

    // 2. Super Haley 与 Roxy 并肩站在弹弓两侧（使用真实项目高清角色立绘 + 拉弓互动动效！）
    const haleyImg = this.imgCache['assets/img/hero_haley_idle.webp'];
    const roxyImg = this.imgCache['assets/img/rg_idle.webp'];
    const bounceY = this.heroCheerTimer > 0 ? -Math.abs(Math.sin(this.heroCheerTimer * 0.35)) * 18 : 0;
    const leanRad = this.isDragging ? -0.11 : 0;

    // 左侧 Super Haley
    ctx.save();
    ctx.translate(128, this.groundY - 4 + bounceY);
    ctx.rotate(leanRad);
    if (haleyImg && haleyImg.complete && haleyImg.naturalWidth > 0) {
      ctx.drawImage(haleyImg, -52, -124, 104, 124);
    } else {
      ctx.fillStyle = '#2563eb';
      ctx.beginPath();
      ctx.arc(0, -64, 34, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 弹弓右侧并肩协同的 Roxy
    ctx.save();
    ctx.translate(310, this.groundY - 4 + bounceY);
    ctx.rotate(this.isDragging ? -0.07 : 0);
    if (roxyImg && roxyImg.complete && roxyImg.naturalWidth > 0) {
      ctx.drawImage(roxyImg, -50, -126, 100, 126);
    } else {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(0, -64, 34, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 两人脚下姓名牌与对话气泡
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.beginPath();
    ctx.roundRect(72, this.groundY + 6, 112, 22, 11);
    ctx.roundRect(262, this.groundY + 6, 96, 22, 11);
    ctx.fill();
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🦸‍♂️ Super Haley', 128, this.groundY + 21);
    ctx.fillText('🚀 Roxy', 310, this.groundY + 21);

    // 顶部角色气泡提示
    if (this.heroBubbleText) {
      ctx.save();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.75)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(28, 22, 470, 42, 14);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(this.heroBubbleText, 44, 48);
      ctx.restore();
    }

    // 3. 超级木质弹弓（后叉）
    ctx.strokeStyle = '#5d4037';
    ctx.lineWidth = 16;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(this.slingX, this.groundY);
    ctx.lineTo(this.slingX, this.slingY + 42);
    ctx.lineTo(this.slingX - 22, this.slingY - 12);
    ctx.stroke();

    // 后皮筋（带松手阻尼震颤 + 拉力紧绷变色！）
    const pullRatio = this.isDragging ? Math.min(1, Math.hypot(this.slingX - this.dragX, this.slingY - this.dragY) / 118) : 0;
    const bandColor = pullRatio > 0.75 ? '#b91c1c' : '#3e2723';
    if (this.activeBird && this.activeBird.state === 'ready') {
      ctx.strokeStyle = bandColor;
      ctx.lineWidth = 7 - pullRatio * 2.2;
      ctx.beginPath();
      ctx.moveTo(this.slingX - 18, this.slingY - 6);
      ctx.lineTo(this.activeBird.x, this.activeBird.y);
      ctx.stroke();
    } else if (this.bandVibAmp > 0.2) {
      const vibX = Math.sin(this.bandVibPhase) * this.bandVibAmp;
      ctx.strokeStyle = '#3e2723';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(this.slingX - 18, this.slingY - 6);
      ctx.quadraticCurveTo(this.slingX + vibX, this.slingY - 4, this.slingX + 18, this.slingY - 6);
      ctx.stroke();
    }

    // 精准匹配当前小鸟真实重力 & 弹射系数的抛物线预测虚点！
    if (this.isDragging && this.activeBird && this.activeBird.state === 'ready') {
      const pScale = this.activeBird.powerScale || 0.235;
      const gBird = this.activeBird.gravity || 0.42;
      const vx0 = (this.slingX - this.dragX) * pScale;
      const vy0 = (this.slingY - this.dragY) * pScale;
      for (let i = 1; i <= 20; i++) {
        const t = i * 2.3;
        const px = this.dragX + vx0 * t;
        const py = this.dragY + vy0 * t + 0.5 * gBird * t * t;
        if (py > this.groundY) break;
        ctx.fillStyle = `rgba(255, 250, 210, ${Math.max(0.18, 0.95 - i * 0.04)})`;
        ctx.beginPath();
        ctx.arc(px, py, Math.max(2.6, 6.4 - i * 0.19), 0, Math.PI * 2);
        ctx.fill();
      }
      // 弹弓旁实时显示拉力百分比与当前鸟重力手感标识
      ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
      ctx.beginPath();
      ctx.roundRect(this.slingX - 75, this.slingY - 72, 150, 28, 10);
      ctx.fill();
      ctx.fillStyle = pullRatio > 0.8 ? '#f87171' : '#fde047';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`拉力 ${Math.round(pullRatio * 100)}% · ${this.activeBird.meta.name}`, this.slingX, this.slingY - 53);
    }

    // 🎯 卡关 4 次动态「角度 + 力度」引导手势与黄金预测弹道！
    if (this.aimGuideActive && this.activeBird && this.activeBird.state === 'ready') {
      if (!this.cachedAimGuide) this.refreshAimGuide();
      const gd = this.cachedAimGuide;
      if (gd) {
        const hitTarget = Math.hypot(this.dragX - gd.dragX, this.dragY - gd.dragY) <= 18;
        ctx.save();
        // 黄金预测抛物线
        gd.pts.forEach((pt, idx) => {
          ctx.fillStyle = hitTarget ? 'rgba(74, 222, 128, 0.92)' : `rgba(253, 224, 71, ${Math.max(0.22, 0.85 - idx * 0.028)})`;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, Math.max(3, 5.8 - idx * 0.14), 0, Math.PI * 2);
          ctx.fill();
        });
        // 特种鸟空中最佳点屏放招位置
        if (gd.skillPt && this.activeBird.type !== 'red') {
          const spPulse = 14 + Math.sin(this.sceneFrame * 0.18) * 5;
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 3;
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          ctx.arc(gd.skillPt.x, gd.skillPt.y, spPulse, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = '#0f172a';
          ctx.beginPath();
          ctx.roundRect(gd.skillPt.x - 62, gd.skillPt.y - 44, 124, 24, 10);
          ctx.fill();
          ctx.fillStyle = '#7dd3fc';
          ctx.font = 'bold 12px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('⚡ 飞到这里点屏!', gd.skillPt.x, gd.skillPt.y - 28);
        }
        // 目标拉弓圆圈
        const ringR = 20 + Math.sin(this.sceneFrame * 0.2) * 4;
        ctx.strokeStyle = hitTarget ? '#4ade80' : '#fde047';
        ctx.lineWidth = 4;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.arc(gd.dragX, gd.dragY, ringR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        // 循环从弹弓滑向目标拉点的引导小手
        if (!hitTarget) {
          const p = (this.sceneFrame % 72) / 72;
          const ease = 1 - Math.pow(1 - p, 2);
          const hx = this.slingX + (gd.dragX - this.slingX) * ease;
          const hy = this.slingY + (gd.dragY - this.slingY) * ease;
          ctx.font = '26px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('👆', hx + 6, hy + 20);
        }
        // 角度与力度提示牌
        ctx.fillStyle = hitTarget ? 'rgba(22, 163, 74, 0.92)' : 'rgba(15, 23, 42, 0.88)';
        ctx.beginPath();
        ctx.roundRect(gd.dragX - 96, gd.dragY + 28, 192, 28, 12);
        ctx.fill();
        ctx.fillStyle = hitTarget ? '#fef08a' : '#fff';
        ctx.font = 'bold 12.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(
          hitTarget ? '✅ 角度力度完美！松手！' : `🎯 拉到这里 (${gd.angDeg}° · ${gd.pullPct}%)`,
          gd.dragX,
          gd.dragY + 46
        );
        ctx.restore();
      }
    }

    // 待发备用小鸟队列（在地上活蹦乱跳加油）
    this.birdQueue.forEach((rawItem, idx) => {
      const bType = typeof rawItem === 'string' ? rawItem : rawItem.type;
      const fireBoost = typeof rawItem === 'object' && Boolean(rawItem.fireBoost);
      const meta = this.pack.birds[bType] || this.pack.birds.red;
      const hop = Math.abs(Math.sin(this.sceneFrame * 0.09 + idx * 1.6)) * 6;
      this.drawBirdSprite(ctx, 46 + idx * 42, this.groundY - 16 - hop, 15, bType, meta, { fireBoost });
    });

    // 4. 冲刺残影、飞行轨迹与当前小鸟（含旋转俯仰、挤压形变、发红倒计时与表情！）
    for (const ai of this.afterimages) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, ai.alpha);
      ctx.translate(ai.x, ai.y);
      ctx.rotate(ai.angle || 0);
      ctx.fillStyle = ai.color;
      ctx.beginPath();
      ctx.moveTo(ai.r * 1.4, 0);
      ctx.lineTo(-ai.r, -ai.r * 0.9);
      ctx.lineTo(-ai.r, ai.r * 0.9);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    if (this.activeBird) {
      for (const tr of this.activeBird.trail) {
        ctx.fillStyle = tr.color || 'rgba(255,255,255,0.68)';
        ctx.beginPath();
        ctx.arc(tr.x, tr.y, tr.r, 0, Math.PI * 2);
        ctx.fill();
      }
      if (this.activeBird.state !== 'spent') {
        // 飞行高度地影（增加 3D 高度重力空间感！）
        const alt = Math.max(0, this.groundY - this.activeBird.y);
        const shScale = Math.max(0.22, 1 - alt / 460);
        ctx.fillStyle = `rgba(0, 0, 0, ${0.32 * shScale})`;
        ctx.beginPath();
        ctx.ellipse(this.activeBird.x, this.groundY + 4, this.activeBird.r * 1.1 * shScale, 6 * shScale, 0, 0, Math.PI * 2);
        ctx.fill();

        const jitterX = this.isDragging ? (Math.random() - 0.5) * pullRatio * 2.4 : this.activeBird.fuseTimer > 0 ? (Math.random() - 0.5) * 5 : 0;
        const jitterY = this.activeBird.fuseTimer > 0 ? (Math.random() - 0.5) * 5 : 0;
        this.drawBirdSprite(
          ctx,
          this.activeBird.x + jitterX,
          this.activeBird.y + jitterY,
          this.activeBird.r,
          this.activeBird.type,
          this.activeBird.meta,
          this.activeBird
        );
      }
    }

    // 额外分裂小鸟、蛋弹与诗仙金羽剑雨
    for (const ep of this.extraProjectiles) {
      if (ep.kind === 'egg_bomb') {
        ctx.save();
        ctx.translate(ep.x, ep.y);
        ctx.fillStyle = '#fffde7';
        ctx.strokeStyle = '#ff9800';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(0, 0, 12, 16, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else if (ep.kind === 'golden_feather') {
        ctx.save();
        ctx.translate(ep.x, ep.y);
        ctx.rotate(ep.angle || 1.2);
        ctx.fillStyle = '#fde047';
        ctx.strokeStyle = '#f97316';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(0, 0, 18, 6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else {
        this.drawBirdSprite(ctx, ep.x, ep.y, ep.r, 'blue', this.pack.birds.blue, { state: 'flying', angle: ep.angle });
      }
    }

    // 弹弓前叉 + 前皮筋
    ctx.strokeStyle = '#795548';
    ctx.lineWidth = 15;
    ctx.beginPath();
    ctx.moveTo(this.slingX, this.slingY + 42);
    ctx.lineTo(this.slingX + 20, this.slingY - 10);
    ctx.stroke();

    if (this.activeBird && this.activeBird.state === 'ready') {
      ctx.strokeStyle = pullRatio > 0.75 ? '#dc2626' : '#212121';
      ctx.lineWidth = 7 - pullRatio * 2.2;
      ctx.beginPath();
      ctx.moveTo(this.slingX + 18, this.slingY - 6);
      ctx.lineTo(this.activeBird.x, this.activeBird.y);
      ctx.stroke();
    }

    // 5. 绘制支持旋转倾倒的建筑方块（含硬木/花岗巨石/防弹钢铁盾墙材质外观！）
    for (const blk of this.blocks) {
      if (!blk.alive) continue;
      const dmgRatio = blk.hp / blk.maxHp;
      ctx.save();
      ctx.translate(blk.x + blk.w / 2, blk.y + blk.h / 2);
      ctx.rotate(blk.angle || 0);
      if (blk.material === 'steel_wall') {
        ctx.fillStyle = '#1e293b';
        ctx.strokeStyle = '#94a3b8';
      } else if (blk.material === 'tnt') {
        ctx.fillStyle = '#dc2626';
        ctx.strokeStyle = '#fde047';
      } else if (blk.material === 'ice') {
        ctx.fillStyle = 'rgba(125, 211, 252, 0.84)';
        ctx.strokeStyle = '#e0f2fe';
      } else if (blk.material === 'hard_stone') {
        ctx.fillStyle = '#334155';
        ctx.strokeStyle = '#e2e8f0';
      } else if (blk.material === 'stone') {
        ctx.fillStyle = '#64748b';
        ctx.strokeStyle = '#cbd5e1';
      } else if (blk.material === 'hard_wood') {
        ctx.fillStyle = '#92400e';
        ctx.strokeStyle = '#fef08a';
      } else {
        ctx.fillStyle = '#c2782c';
        ctx.strokeStyle = '#78350f';
      }
      ctx.lineWidth = blk.material === 'steel_wall' || blk.material === 'hard_stone' ? 3.5 : 2.5;
      ctx.fillRect(-blk.w / 2, -blk.h / 2, blk.w, blk.h);
      ctx.strokeRect(-blk.w / 2, -blk.h / 2, blk.w, blk.h);

      // 防弹钢墙铆钉与警示斜纹
      if (blk.material === 'steel_wall') {
        ctx.fillStyle = '#facc15';
        for (let ry = -blk.h / 2 + 18; ry < blk.h / 2 - 12; ry += 34) {
          ctx.fillRect(-blk.w / 2 + 4, ry, blk.w - 8, 8);
        }
      }
      // 🧨 红色 TNT 炸药箱标志
      if (blk.material === 'tnt') {
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(-blk.w / 2 + 2, -10, blk.w - 4, 20);
        ctx.fillStyle = '#b91c1c';
        ctx.font = '900 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('TNT', 0, 5);
      }
      // 冰块高光斜纹
      if (blk.material === 'ice') {
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-blk.w * 0.3, -blk.h * 0.35);
        ctx.lineTo(blk.w * 0.25, blk.h * 0.25);
        ctx.stroke();
      }
      // 受损裂纹
      if (blk.material !== 'steel_wall' && dmgRatio < 0.7) {
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.72)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-blk.w * 0.4, -blk.h * 0.4);
        ctx.lineTo(blk.w * 0.1, 0);
        ctx.lineTo(blk.w * 0.35, blk.h * 0.35);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 5.5 碰壁试射模式：在空中绘制被反派锁住的「🔒 机械鸟笼」，特种小鸟在里面蹦跶求救！
    if (this.slingshotMode === 'blocked_trial') {
      const neededType = this.getWaveNeededBirdType();
      const neededMeta = this.pack.birds[neededType] || this.pack.birds.yellow;
      const cageX = 525;
      const cageY = 122 + Math.sin(this.sceneFrame * 0.06) * 5;
      ctx.save();
      // 吊链
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(cageX, 0);
      ctx.lineTo(cageX, cageY - 46);
      ctx.stroke();
      // 笼内发光底座 + 蹦跶求救的特种鸟
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.strokeStyle = '#f87171';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.roundRect(cageX - 46, cageY - 46, 92, 92, 14);
      ctx.fill();
      ctx.stroke();
      const hopInCage = Math.abs(Math.sin(this.sceneFrame * 0.14)) * 7;
      this.drawBirdSprite(ctx, cageX, cageY + 4 - hopInCage, 22, neededType, neededMeta, {});
      // 铁栏杆
      ctx.strokeStyle = 'rgba(203, 213, 225, 0.82)';
      ctx.lineWidth = 3;
      [-26, -8, 10, 28].forEach((bx) => {
        ctx.beginPath();
        ctx.moveTo(cageX + bx, cageY - 44);
        ctx.lineTo(cageX + bx, cageY + 44);
        ctx.stroke();
      });
      // 求救标签
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.roundRect(cageX - 90, cageY + 52, 180, 28, 10);
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 12.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`🔒 做 2 题救出 ${neededMeta.name}！`, cageX, cageY + 70);
      ctx.restore();
    }

    // 6. 绘制机械反派（100% 非猪设计）
    for (const en of this.enemies) {
      if (!en.alive) continue;
      this.drawMechaEnemy(ctx, en);
    }

    // 7. 冲击波、多样化碎屑（羽毛/木条/冰晶/石块/浓烟/齿轮）与飘字
    for (const sw of this.shockwaves) {
      ctx.save();
      ctx.strokeStyle = sw.color;
      ctx.globalAlpha = Math.max(0, sw.alpha);
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    for (const pt of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, pt.life);
      ctx.translate(pt.x, pt.y);
      ctx.rotate(pt.rot || 0);
      ctx.fillStyle = pt.color;
      if (pt.shape === 'feather') {
        ctx.beginPath();
        ctx.ellipse(0, 0, pt.r, pt.r * 0.42, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (pt.shape === 'splinter') {
        ctx.fillRect(-pt.r * 1.3, -2.5, pt.r * 2.6, 5);
      } else if (pt.shape === 'shard') {
        ctx.beginPath();
        ctx.moveTo(0, -pt.r);
        ctx.lineTo(pt.r * 0.85, 0);
        ctx.lineTo(0, pt.r);
        ctx.lineTo(-pt.r * 0.85, 0);
        ctx.closePath();
        ctx.fill();
      } else if (pt.shape === 'chunk' || pt.shape === 'gear') {
        ctx.fillRect(-pt.r * 0.7, -pt.r * 0.7, pt.r * 1.4, pt.r * 1.4);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, pt.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    for (const ft of this.floatTexts) {
      ctx.save();
      const pop = ft.life > 0.82 ? 1 + (1 - ft.life) * 1.2 : 1;
      ctx.globalAlpha = Math.max(0, ft.life);
      ctx.translate(ft.x, ft.y);
      ctx.scale(pop, pop);
      ctx.font = '900 22px sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 4.5;
      ctx.strokeText(ft.text, 0, 0);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, 0, 0);
      ctx.restore();
    }

    // 右上角实时战况 + 当前小鸟物理手感标签 HUD
    const aliveEn = this.enemies.filter((e) => e.alive).length;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
    ctx.beginPath();
    ctx.roundRect(W - 335, 16, 315, 62, 14);
    ctx.fill();
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`🤖 剩余机械反派：${aliveEn}  |  ⭐ ${this.waveScore}`, W - 34, 41);
    if (this.activeBird?.meta?.weightLabel) {
      ctx.fillStyle = '#7dd3fc';
      ctx.font = 'bold 12.5px sans-serif';
      ctx.fillText(`${this.activeBird.meta.name}：${this.activeBird.meta.weightLabel}`, W - 34, 64);
    }

    ctx.restore();
  }

  drawBirdSprite(ctx, x, y, r, type, meta, stateObj = {}) {
    ctx.save();
    ctx.translate(x, y);
    if (stateObj.angle) ctx.rotate(stateObj.angle);
    const sx = stateObj.squashX || 1;
    const sy = stateObj.squashY || 1;
    const fusePulse = stateObj.fuseTimer > 0 ? 1 + Math.sin(stateObj.fuseTimer * 0.9) * 0.16 : 1;
    ctx.scale(sx * fusePulse, sy * fusePulse);

    // 语音说题 🔥 1.5× 暴击金焰动态外环！
    if (stateObj.fireBoost) {
      const pulse = 5 + Math.sin(this.sceneFrame * 0.25) * 3;
      ctx.strokeStyle = 'rgba(251, 146, 60, 0.92)';
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.arc(0, 0, r + pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.78)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, r + pulse + 4, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 飞镖黄冲刺流线金焰光罩
    if (stateObj.boostMode) {
      ctx.fillStyle = 'rgba(253, 224, 71, 0.42)';
      ctx.beginPath();
      ctx.moveTo(r * 1.9, 0);
      ctx.lineTo(-r * 1.4, -r * 1.25);
      ctx.lineTo(-r * 1.4, r * 1.25);
      ctx.closePath();
      ctx.fill();
    }

    // 🥚 滚蛋蛋仔专属 3D 圆滚滚造型（呆毛、大亮眼、粉腮红、金色护盾球！）
    if (type === 'eggy_roll') {
      if (stateObj.eggyShield) {
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.96)';
        ctx.fillStyle = 'rgba(250, 204, 21, 0.24)';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.arc(0, 0, r + 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = meta.color || '#facc15';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 2, r * 0.92, r * 1.06, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 翘呆毛
      ctx.strokeStyle = meta.color || '#facc15';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.quadraticCurveTo(9, -r - 12, 2, -r - 16);
      ctx.stroke();
      // 萌亮大眼 + 粉腮红 + 开心笑嘴
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(-6, -2, 4.8, 0, Math.PI * 2);
      ctx.arc(8, -2, 4.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(-4.6, -3.5, 1.8, 0, Math.PI * 2);
      ctx.arc(9.4, -3.5, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(244, 114, 182, 0.72)';
      ctx.beginPath();
      ctx.ellipse(-11, 5, 4.5, 2.8, 0, 0, Math.PI * 2);
      ctx.ellipse(13, 5, 4.5, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(1, 5, 4.5, 0.2, Math.PI - 0.2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    // 造型轮廓
    const bodyFill = stateObj.fuseTimer > 0 && stateObj.fuseTimer % 4 < 2 ? '#ef4444' : meta.color;
    if (type === 'yellow') {
      ctx.fillStyle = bodyFill;
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.15);
      ctx.lineTo(r * 1.18, r * 0.9);
      ctx.lineTo(-r * 1.18, r * 0.9);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (type === 'white') {
      ctx.fillStyle = '#fafafa';
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * (stateObj.deflated ? 1.18 : 0.92), r * (stateObj.deflated ? 0.64 : 1.12), 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      if (type === 'poet_eagle') {
        ctx.strokeStyle = 'rgba(253, 224, 71, 0.9)';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(0, 0, r + 6, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = bodyFill;
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = meta.belly || '#ffe0b2';
      ctx.beginPath();
      ctx.arc(2, r * 0.42, r * 0.56, 0, Math.PI);
      ctx.fill();
    }

    // 炸弹黑头顶引信火花
    if (type === 'black') {
      ctx.strokeStyle = '#ffd54f';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(4, -r - 10);
      ctx.stroke();
      ctx.fillStyle = stateObj.fuseTimer > 0 ? '#fef08a' : '#ff5722';
      ctx.beginPath();
      ctx.arc(5, -r - 11, stateObj.fuseTimer > 0 ? 7 : 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // 头顶翘羽毛
    ctx.fillStyle = bodyFill;
    ctx.beginPath();
    ctx.ellipse(-3, -r - 3, 6, 3.5, -0.5, 0, Math.PI * 2);
    ctx.fill();

    // 眼睛（撞击晕眩变 X X，否则炯炯愤怒大眼！）
    if (stateObj.hitOnce) {
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2.6;
      [5, 13].forEach((ex) => {
        ctx.beginPath();
        ctx.moveTo(ex - 3, -6); ctx.lineTo(ex + 3, 0);
        ctx.moveTo(ex + 3, -6); ctx.lineTo(ex - 3, 0);
        ctx.stroke();
      });
    } else {
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(4, -3, r * 0.25, 0, Math.PI * 2);
      ctx.arc(12, -3, r * 0.23, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(6, -3, r * 0.11, 0, Math.PI * 2);
      ctx.arc(14, -3, r * 0.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // 浓眉
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(-2, -10);
    ctx.lineTo(9, -6);
    ctx.lineTo(17, -10);
    ctx.stroke();

    // 橙黄鸟喙（飞行时张嘴呐喊！）
    ctx.fillStyle = '#ff9800';
    if (stateObj.state === 'flying' && !stateObj.hitOnce) {
      ctx.beginPath();
      ctx.moveTo(8, 0); ctx.lineTo(r + 9, 2); ctx.lineTo(8, 6);
      ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(8, 6); ctx.lineTo(r + 6, 12); ctx.lineTo(8, 12);
      ctx.closePath(); ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(9, 1);
      ctx.lineTo(r + 8, 5);
      ctx.lineTo(9, 10);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
  }

  drawMechaEnemy(ctx, en) {
    ctx.save();
    ctx.translate(en.x, en.y);

    if (en.isBoss) {
      // 大都会反派 Boss 机甲舱（加载真实 Boss 头像）
      ctx.fillStyle = '#1e1b4b';
      ctx.strokeStyle = '#f43f5e';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, en.r + 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      const bossImg = this.imgCache[en.bossAsset];
      if (bossImg && bossImg.complete && bossImg.naturalWidth > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(0, 0, en.r, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(bossImg, -en.r, -en.r, en.r * 2, en.r * 2);
        ctx.restore();
      }
      // Boss 血条
      const ratio = Math.max(0, en.hp / en.maxHp);
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(-26, -en.r - 14, 52, 7);
      ctx.fillStyle = '#f43f5e';
      ctx.fillRect(-26, -en.r - 14, 52 * ratio, 7);
    } else {
      // 机械乌鸦 / 发条无人机 / 魔方机甲小兵（可爱又邪恶，完全非猪！）
      const colorMap = {
        crow_bot: '#334155',
        gear_bot: '#475569',
        ice_bot: '#0284c7',
        cube_bot: '#581c87'
      };
      const bodyColor = colorMap[en.kind] || '#334155';

      // 天线
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, -en.r);
      ctx.lineTo(0, -en.r - 10);
      ctx.stroke();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(0, -en.r - 11, 4, 0, Math.PI * 2);
      ctx.fill();

      // 机械球机身 / 方机身
      ctx.fillStyle = bodyColor;
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 2.5;
      if (en.kind === 'cube_bot') {
        ctx.beginPath();
        ctx.roundRect(-en.r, -en.r, en.r * 2, en.r * 2, 7);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, en.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // 发光电子眼
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.roundRect(-en.r * 0.72, -9, en.r * 1.44, 15, 6);
      ctx.fill();
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(-7, -2, 4, 0, Math.PI * 2);
      ctx.arc(7, -2, 4, 0, Math.PI * 2);
      ctx.fill();

      // 机械乌鸦铁嘴
      if (en.kind === 'crow_bot') {
        ctx.fillStyle = '#94a3b8';
        ctx.beginPath();
        ctx.moveTo(-4, 6);
        ctx.lineTo(4, 6);
        ctx.lineTo(0, 14);
        ctx.closePath();
        ctx.fill();
      }
    }

    ctx.restore();
  }
}
