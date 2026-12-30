// ============================================================================
// engine-daily-poem.js — v48 百首诗画馆 · 双轨分级背诵 & 新唐诗四步速背工坊
// - 100 首经典古诗（15 已学巩固 + 25 单元新唐诗 + 60 百首进阶储备，唐诗 89 首）
// - 轨道 A（已学古诗）：默认无首字，直接展示「高清意境画 + 引导提示句 + 听提示」盲背；
//   卡壳再点「提示首字」→「闪看 3 秒 / 听一句范读」复习后再盲背。
// - 轨道 B（单元压轴新唐诗 / 未学新诗）：先按轨道 A 试背 → 可随时进入「四步速背工坊」：
//   ① 听故事懂意思（断句+拼音词义+节奏范读+故事+10秒小题）
//   ② 逐句跟读顺嘴皮（讯飞 IAT 实时跟读点亮）
//   ③ 消隐魔术半背（第1轮藏后半句 -> 第2轮仅留首字）
//   ④ 关书看画全盲背通关（授「新唐诗大师印章 + 50 太阳能」）
// - 百首「诗画馆」图鉴：3 梯队切换、搜索、隔关复查抽背、随时点开盲背或四步学。
// ============================================================================

import { playSfx, playVoice, stopVoice } from './asset-manager.js?v=v51';
import { getTodayKey } from './analytics-manager.js?v=v51';
import { syncAllFullscreenButtons } from './fullscreen-helper.js?v=v51';

let POEMS_PACK_CACHE = null;

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function stripPunct(str) {
  return String(str || '').replace(/[^\u4e00-\u9fa5]/g, '');
}

/**
 * 按「单元:房间」精准挑选本房间专属古诗
 */
export function pickPoemForStageRoom(pack, stageId, roomKey, progress = {}) {
  const poems = Array.isArray(pack?.poems) ? pack.poems : [];
  if (poems.length === 0) return null;
  const mappedId = pack?.stageRoomMap?.[stageId]?.[roomKey];
  if (mappedId) {
    const found = poems.find((p) => p && p.id === mappedId);
    if (found) return found;
  }
  return pickTodayPoem(poems, progress);
}

/**
 * 挑选下一首要背的古诗：优先未掌握的第 1 首
 */
export function pickTodayPoem(poems = [], progress = {}) {
  if (!Array.isArray(poems) || poems.length === 0) return null;
  const mastered = new Set(Array.isArray(progress?.poemMasteredIds) ? progress.poemMasteredIds : []);
  const unmastered = poems.find((p) => p && p.id && !mastered.has(p.id));
  if (unmastered) return unmastered;
  const histCount = Array.isArray(progress?.poemHistory) ? progress.poemHistory.length : 0;
  return poems[histCount % poems.length];
}

/**
 * 将转写文本按古诗同音容错映射后，逐句判断 ≥ 60% 汉字命中即点亮
 */
export function matchPoemLinesBySpeech(transcript, poem, alreadyMatched = []) {
  const lines = Array.isArray(poem?.lines) ? poem.lines : [];
  const homophones = poem?.homophones && typeof poem.homophones === 'object' ? poem.homophones : {};

  const reverseMap = new Map();
  for (const [stdChar, alts] of Object.entries(homophones)) {
    if (!Array.isArray(alts)) continue;
    for (const a of alts) {
      if (a) reverseMap.set(a, stdChar);
    }
  }

  const rawNorm = stripPunct(transcript);
  const mappedNorm = Array.from(rawNorm)
    .map((ch) => reverseMap.get(ch) || ch)
    .join('');

  const matchedFlags = lines.map((_, idx) => Boolean(alreadyMatched && alreadyMatched[idx]));
  const newlyMatchedIndices = [];

  for (let i = 0; i < lines.length; i++) {
    if (matchedFlags[i]) continue;
    const cleanLine = stripPunct(lines[i]);
    if (!cleanLine) continue;

    const lineChars = Array.from(cleanLine);
    let orderedHits = 0;
    let cursor = 0;
    for (const ch of lineChars) {
      const found = mappedNorm.indexOf(ch, cursor);
      if (found >= 0) {
        orderedHits += 1;
        cursor = found + 1;
      }
    }

    const pool = Array.from(mappedNorm);
    let bagHits = 0;
    for (const ch of lineChars) {
      const pos = pool.indexOf(ch);
      if (pos >= 0) {
        bagHits += 1;
        pool.splice(pos, 1);
      }
    }

    const bestHits = Math.max(orderedHits, bagHits);
    const ratio = bestHits / lineChars.length;
    if (ratio >= 0.6 || (lineChars.length <= 5 && bestHits >= 3)) {
      matchedFlags[i] = true;
      newlyMatchedIndices.push(i);
    }
  }

  return {
    matchedFlags,
    newlyMatchedIndices,
    allCleared: matchedFlags.length > 0 && matchedFlags.every(Boolean)
  };
}

function matchSingleLineBySpeech(transcript, lineText, homophones = {}) {
  const res = matchPoemLinesBySpeech(transcript, { lines: [lineText], homophones }, [false]);
  return res.allCleared;
}

export async function loadDailyPoemsPack() {
  if (POEMS_PACK_CACHE) return POEMS_PACK_CACHE;
  const resp = await fetch('data/daily_poems_pack.json?v=v51');
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  POEMS_PACK_CACHE = await resp.json();
  return POEMS_PACK_CACHE;
}

function getMasteredSet(prog) {
  return new Set(Array.isArray(prog?.poemMasteredIds) ? prog.poemMasteredIds : []);
}

function getMasterStampSet(prog) {
  const out = new Set();
  const hist = Array.isArray(prog?.poemHistory) ? prog.poemHistory : [];
  for (const h of hist) {
    if (h && h.poemId && h.masterStamp) out.add(h.poemId);
  }
  return out;
}

export class DailyPoemModal {
  constructor({ overlayEl, iseRecorder, getSettings, getProgress, onPoemCompleted }) {
    this.overlayEl = overlayEl;
    this.iseRecorder = iseRecorder;
    this.getSettings = getSettings || (() => ({}));
    this.getProgress = getProgress || (() => ({}));
    this.onPoemCompleted = onPoemCompleted || null;

    this.packPoems = [];
    this.tiersMeta = null;
    this.poem = null;
    this.viewMode = 'recite'; // 'recite' | 'workshop' | 'library'
    this.openedFromLibrary = false;

    // 看画背诵态
    this.isNewChallenge = false;
    this.matchedFlags = [];
    this.hintLevel = 0; // 0=全盲背（不给首字） | 1=仅首字
    this.flashCountdown = 0; // >0 时闪看完整诗句
    this.flashTimer = null;
    this.isRecording = false;
    this.recordPurpose = 'recite'; // 'recite' | 'follow' | 'cloze' | 'blind'
    this.liveText = '';
    this.statusText = '';
    this.attempts = 0;
    this.completed = false;
    this.completedReward = 30;
    this.completedMasterStamp = false;

    // 四步速背工坊态
    this.workshopStep = 1; // 1..4
    this.quizSelected = -1;
    this.quizPassed = false;
    this.followIdx = 0;
    this.followMatched = [];
    this.followAllReadDone = false;
    this.clozeRound = 1; // 1=藏后半段 | 2=仅留首字
    this.clozeMatched = [];
    this.clozeRoundCleared = false;
    this.blindMatched = [];
    this.blindAttempts = 0;

    // 诗画馆筛选态
    this.libTier = 'learned';
    this.libSearch = '';

    // 异步语音序列号，用于安全中断逐句范读
    this.ttsSeq = 0;
    this.isPlayingSequence = false;

    this.resolveFn = null;
    this.roomContext = null;
  }

  async ensurePackLoaded() {
    if (this.packPoems.length > 0) return true;
    try {
      const pack = await loadDailyPoemsPack();
      this.packPoems = Array.isArray(pack?.poems) ? pack.poems : [];
      this.tiersMeta = pack?.tiersMeta || null;
      return this.packPoems.length > 0;
    } catch (_err) {
      return false;
    }
  }

  clearTimers() {
    if (this.flashTimer) {
      clearInterval(this.flashTimer);
      this.flashTimer = null;
    }
    this.flashCountdown = 0;
  }

  stopAudioAndTts() {
    this.ttsSeq += 1;
    this.isPlayingSequence = false;
    stopVoice();
  }

  stopRecordingIfNeeded() {
    if (!this.isRecording) return;
    this.isRecording = false;
    try {
      this.iseRecorder?.stopStoryRecording?.();
    } catch (_err) {}
  }

  async openForRoom({
    stageId = '',
    stageShortTag = '',
    roomKey = '',
    roomIndex = 1,
    roomTitle = '',
    isNewChallenge = false,
    forceOpen = false
  } = {}) {
    if (!this.overlayEl) return { skipped: true };
    const ok = await this.ensurePackLoaded();
    if (!ok) return { skipped: true };

    const progress = this.getProgress();
    const roomSlotKey = stageId && roomKey ? `${stageId}:${roomKey}` : '';
    const roomMap =
      progress?.poemRoomCompleted && typeof progress.poemRoomCompleted === 'object'
        ? progress.poemRoomCompleted
        : {};
    if (!forceOpen && roomSlotKey && roomMap[roomSlotKey]) {
      return { skipped: true, alreadyDone: true };
    }

    const pack = await loadDailyPoemsPack();
    const poem = pickPoemForStageRoom(pack, stageId, roomKey, progress);
    if (!poem) return { skipped: true };

    this.roomContext = {
      stageId,
      stageShortTag: stageShortTag || stageId,
      roomKey,
      roomIndex: Number(roomIndex || 1),
      roomTitle: roomTitle || '',
      roomSlotKey
    };
    this.openedFromLibrary = false;
    this.enterReciteForPoem(poem, {
      isNewChallenge: Boolean(isNewChallenge || Number(roomIndex) === 4 || poem.tier !== 'learned'),
      autoSpeakHint: true
    });

    this.overlayEl.classList.remove('hidden');
    syncAllFullscreenButtons();

    return new Promise((resolve) => {
      this.resolveFn = resolve;
    });
  }

  async openLibrary({ initialTier = '' } = {}) {
    if (!this.overlayEl) return { skipped: true };
    const ok = await this.ensurePackLoaded();
    if (!ok) return { skipped: true };

    this.clearTimers();
    this.stopRecordingIfNeeded();
    this.stopAudioAndTts();
    this.roomContext = null;
    this.openedFromLibrary = false;
    this.viewMode = 'library';
    if (initialTier && ['learned', 'new_core', 'reserve'].includes(initialTier)) {
      this.libTier = initialTier;
    }
    this.overlayEl.classList.remove('hidden');
    this.render();
    syncAllFullscreenButtons();
    return { opened: true };
  }

  async openForToday({ forceOpen = false, specificPoemId = '' } = {}) {
    if (!this.overlayEl) return { skipped: true };
    const ok = await this.ensurePackLoaded();
    if (!ok) return { skipped: true };

    if (!specificPoemId && forceOpen) {
      return this.openLibrary();
    }

    const progress = this.getProgress();
    const today = getTodayKey();
    if (!forceOpen && progress.poemDailyCompletedDate === today) {
      return { skipped: true, alreadyDone: true };
    }

    this.roomContext = null;
    this.openedFromLibrary = false;
    const poem = specificPoemId
      ? this.packPoems.find((p) => p.id === specificPoemId) || pickTodayPoem(this.packPoems, progress)
      : pickTodayPoem(this.packPoems, progress);
    if (!poem) return { skipped: true };

    this.enterReciteForPoem(poem, {
      isNewChallenge: poem.tier !== 'learned',
      autoSpeakHint: true
    });
    this.overlayEl.classList.remove('hidden');
    syncAllFullscreenButtons();

    return new Promise((resolve) => {
      this.resolveFn = resolve;
    });
  }

  enterReciteForPoem(poem, { isNewChallenge = false, autoSpeakHint = false } = {}) {
    this.clearTimers();
    this.stopRecordingIfNeeded();
    this.stopAudioAndTts();
    this.poem = poem;
    this.viewMode = 'recite';
    this.isNewChallenge = Boolean(isNewChallenge);
    this.matchedFlags = (poem.lines || []).map(() => false);
    this.hintLevel = 0; // 默认严格不给首字！
    this.liveText = '';
    this.attempts = 0;
    this.completed = false;
    this.completedReward = 30;
    this.completedMasterStamp = false;
    this.statusText = this.isNewChallenge
      ? '先看画试着背一背！背不出来点「💡 提示首字」或「📖 没学过，教我背！」'
      : '先看画和提示句直接盲背，卡壳再点「💡 提示首字」哦！';
    this.render();
    if (autoSpeakHint && this.getSettings().voiceEnabled !== false && poem.imageryHint) {
      playVoice(null, poem.imageryHint, 'zh-CN', true);
    }
  }

  enterWorkshopForPoem(poem) {
    this.clearTimers();
    this.stopRecordingIfNeeded();
    this.stopAudioAndTts();
    this.poem = poem;
    this.viewMode = 'workshop';
    this.workshopStep = 1;
    this.quizSelected = -1;
    this.quizPassed = false;
    this.followIdx = 0;
    this.followMatched = (poem.lines || []).map(() => false);
    this.followAllReadDone = false;
    this.clozeRound = 1;
    this.clozeMatched = (poem.lines || []).map(() => false);
    this.clozeRoundCleared = false;
    this.blindMatched = (poem.lines || []).map(() => false);
    this.blindAttempts = 0;
    this.liveText = '';
    this.attempts = 0;
    this.completed = false;
    this.completedReward = 50;
    this.completedMasterStamp = false;
    this.statusText = '先听一听节奏范读和故事，再答 1 道超简单小题解锁跟读！';
    this.render();
  }

  close(result = { completed: false }) {
    this.clearTimers();
    this.stopRecordingIfNeeded();
    this.stopAudioAndTts();
    this.overlayEl?.classList.add('hidden');
    if (this.resolveFn) {
      const fn = this.resolveFn;
      this.resolveFn = null;
      fn(result);
    }
  }

  startFlashPeek(seconds = 3, onDone = null) {
    this.clearTimers();
    this.flashCountdown = seconds;
    playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
    this.render();
    this.flashTimer = setInterval(() => {
      this.flashCountdown -= 1;
      if (this.flashCountdown <= 0) {
        this.clearTimers();
        if (typeof onDone === 'function') onDone();
      }
      this.render();
    }, 1000);
  }

  async speakPoemLinesSequence(lines, introText = '') {
    if (this.getSettings().voiceEnabled === false) return;
    this.stopAudioAndTts();
    const mySeq = this.ttsSeq;
    this.isPlayingSequence = true;
    this.render();
    if (introText) {
      await playVoice(null, introText, 'zh-CN', true);
      if (this.ttsSeq !== mySeq) return;
    }
    for (const line of lines) {
      if (this.ttsSeq !== mySeq) return;
      await playVoice(null, String(line || ''), 'zh-CN', true);
      if (this.ttsSeq !== mySeq) return;
      await new Promise((r) => setTimeout(r, 260));
    }
    if (this.ttsSeq === mySeq) {
      this.isPlayingSequence = false;
      this.render();
    }
  }

  highlightDifficultChars(text, pinyinNotes = []) {
    const hardSet = new Set();
    for (const n of pinyinNotes || []) {
      for (const ch of Array.from(String(n?.char || ''))) {
        if (/[\u4e00-\u9fa5]/.test(ch)) hardSet.add(ch);
      }
    }
    return Array.from(String(text || ''))
      .map((ch) => {
        if (hardSet.has(ch)) {
          return `<span class="dp-hard-char">${esc(ch)}</span>`;
        }
        return esc(ch);
      })
      .join('');
  }

  formatMaskedLine(line, revealed, { mode = 'recite', hintLevel = 0 } = {}) {
    const clean = String(line || '').trim();
    if (revealed) {
      return `<span class="dp-line-revealed">${esc(clean)}</span>`;
    }
    const chars = Array.from(clean);
    const hanziCount = chars.filter((c) => /[\u4e00-\u9fa5]/.test(c)).length;
    let shownCount = 0;
    const keepFront =
      mode === 'cloze1'
        ? hanziCount <= 5
          ? 2
          : 4
        : mode === 'cloze2'
          ? 1
          : hintLevel >= 1
            ? 1
            : 0;

    return chars
      .map((ch) => {
        if (!/[\u4e00-\u9fa5]/.test(ch)) {
          return `<span class="dp-punct">${esc(ch)}</span>`;
        }
        shownCount += 1;
        if (shownCount <= keepFront) {
          return `<span class="dp-char-hint">${esc(ch)}</span>`;
        }
        return `<span class="dp-char-blank">☐</span>`;
      })
      .join('');
  }

  render() {
    if (!this.overlayEl) return;
    if (this.viewMode === 'library') {
      this.renderLibraryView();
      return;
    }
    if (!this.poem) return;
    if (this.viewMode === 'workshop') {
      this.renderWorkshopView();
      return;
    }
    this.renderReciteView();
  }

  // ==========================================================================
  // 视图 1：百首「🏮 诗画馆」图鉴总览
  // ==========================================================================
  renderLibraryView() {
    const prog = this.getProgress();
    const masteredSet = getMasteredSet(prog);
    const stampSet = getMasterStampSet(prog);
    const total = this.packPoems.length || 100;

    const counts = {
      learned: this.packPoems.filter((p) => p.tier === 'learned').length,
      new_core: this.packPoems.filter((p) => p.tier === 'new_core').length,
      reserve: this.packPoems.filter((p) => p.tier === 'reserve').length
    };

    const q = this.libSearch.trim().toLowerCase();
    const filtered = this.packPoems.filter((p) => {
      if (q) {
        return (
          p.title.toLowerCase().includes(q) ||
          p.author.toLowerCase().includes(q) ||
          (p.lines || []).join('').toLowerCase().includes(q)
        );
      }
      return p.tier === this.libTier;
    });

    // 隔关复查抽背（最近在工坊通关的新诗，最多列 3 首）
    const reviewItems = [];
    const seenRev = new Set();
    const hist = Array.isArray(prog?.poemHistory) ? prog.poemHistory : [];
    for (const h of hist) {
      if (!h || !h.poemId || !h.masterStamp || seenRev.has(h.poemId)) continue;
      const found = this.packPoems.find((p) => p.id === h.poemId);
      if (found) {
        reviewItems.push(found);
        seenRev.add(h.poemId);
      }
      if (reviewItems.length >= 3) break;
    }

    this.overlayEl.innerHTML = `
      <div class="dp-shell dp-shell-library">
        <header class="dp-header">
          <div class="dp-title-row">
            <span class="zone-pill gold">🏮 百首诗画馆</span>
            <h2 class="dp-poem-title">已掌握 ${masteredSet.size} / ${total} 首</h2>
            <span class="dp-stamp-pill">🏅 新诗大师印章 ${stampSet.size} 枚</span>
          </div>
          <button type="button" id="btn-dp-lib-close" class="tool-btn clear-btn" style="min-height:38px;padding:4px 14px;font-size:0.86rem;">返回冒险</button>
        </header>

        ${
          reviewItems.length > 0
            ? `<div class="dp-lib-review-bar">
                <span class="dp-lib-review-title">🔄 隔关复查抽背：</span>
                ${reviewItems
                  .map(
                    (rp) =>
                      `<button type="button" class="dp-lib-review-chip" data-lib-recite="${esc(rp.id)}">《${esc(rp.title)}》再盲背</button>`
                  )
                  .join('')}
              </div>`
            : ''
        }

        <div class="dp-lib-toolbar">
          <div class="dp-lib-tabs">
            <button type="button" class="dp-lib-tab ${this.libTier === 'learned' && !q ? 'is-active' : ''}" data-lib-tier="learned">
              📘 已学巩固 (${counts.learned})
            </button>
            <button type="button" class="dp-lib-tab ${this.libTier === 'new_core' && !q ? 'is-active' : ''}" data-lib-tier="new_core">
              🌟 单元新唐诗 (${counts.new_core})
            </button>
            <button type="button" class="dp-lib-tab ${this.libTier === 'reserve' && !q ? 'is-active' : ''}" data-lib-tier="reserve">
              🏔️ 百首储备 (${counts.reserve})
            </button>
          </div>
          <input id="dp-lib-search" class="dp-lib-search" type="search" placeholder="搜诗名 / 作者 / 诗句…" value="${esc(this.libSearch)}" />
        </div>

        <div class="dp-lib-grid">
          ${
            filtered.length === 0
              ? '<div class="dp-lib-empty">没找到匹配的古诗，换个关键词试试吧！</div>'
              : filtered
                  .map((p) => {
                    const isMastered = masteredSet.has(p.id);
                    const hasStamp = stampSet.has(p.id);
                    return `
                      <div class="dp-lib-card ${isMastered ? 'is-done' : ''}">
                        <div class="dp-lib-thumb-wrap">
                          <img src="${esc(p.artImg)}?mv=m2" alt="${esc(p.title)}" class="dp-lib-thumb" loading="lazy" />
                          <span class="dp-lib-num">#${String(p.num).padStart(3, '0')}</span>
                          ${hasStamp ? '<span class="dp-lib-badge is-stamp">🏅 大师</span>' : isMastered ? '<span class="dp-lib-badge is-ok">✅ 已背</span>' : `<span class="dp-lib-badge">${esc(p.gradeTag || p.theme)}</span>`}
                        </div>
                        <div class="dp-lib-meta">
                          <strong class="dp-lib-name">《${esc(p.title)}》</strong>
                          <span class="dp-lib-author">${esc(p.dynasty)} · ${esc(p.author)}</span>
                        </div>
                        <div class="dp-lib-actions">
                          <button type="button" class="dp-lib-act-btn is-recite" data-lib-recite="${esc(p.id)}">🎙️ 看画背</button>
                          <button type="button" class="dp-lib-act-btn is-learn" data-lib-learn="${esc(p.id)}">📖 四步学</button>
                        </div>
                      </div>
                    `;
                  })
                  .join('')
          }
        </div>
      </div>
    `;

    document.getElementById('btn-dp-lib-close')?.addEventListener('click', () => {
      this.close({ completed: false });
    });

    this.overlayEl.querySelectorAll('[data-lib-tier]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.libTier = btn.dataset.libTier;
        this.libSearch = '';
        this.render();
      });
    });

    const searchEl = document.getElementById('dp-lib-search');
    searchEl?.addEventListener('input', (e) => {
      this.libSearch = e.target.value || '';
      this.render();
      const again = document.getElementById('dp-lib-search');
      if (again) {
        again.focus();
        const len = again.value.length;
        try {
          again.setSelectionRange(len, len);
        } catch (_err) {}
      }
    });

    this.overlayEl.querySelectorAll('[data-lib-recite]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pid = btn.dataset.libRecite;
        const found = this.packPoems.find((x) => x.id === pid);
        if (!found) return;
        this.openedFromLibrary = true;
        this.enterReciteForPoem(found, {
          isNewChallenge: found.tier !== 'learned',
          autoSpeakHint: true
        });
      });
    });

    this.overlayEl.querySelectorAll('[data-lib-learn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pid = btn.dataset.libLearn;
        const found = this.packPoems.find((x) => x.id === pid);
        if (!found) return;
        this.openedFromLibrary = true;
        this.enterWorkshopForPoem(found);
      });
    });
  }

  // ==========================================================================
  // 视图 2：轨道 A / B 初始看画盲背（默认零首字 + 引导提示句 + 听提示）
  // ==========================================================================
  renderReciteView() {
    const p = this.poem;
    const prog = this.getProgress();
    const masteredCount = getMasteredSet(prog).size;
    const totalCount = this.packPoems.length || 100;
    const hitCount = this.matchedFlags.filter(Boolean).length;
    const showParentFallback =
      !this.completed && (this.attempts >= 2 || /不可用|未打开|麦克风/.test(this.statusText));
    const emphasizeWorkshop = this.isNewChallenge && !this.completed && (this.hintLevel >= 1 || this.attempts >= 1);

    const badgeText = this.roomContext
      ? this.isNewChallenge
        ? `🌟 单元压轴新唐诗 · ${esc(this.roomContext.stageShortTag)} 第 ${this.roomContext.roomIndex}/4 首`
        : `📘 诗画破门（已学）· ${esc(this.roomContext.stageShortTag)} 第 ${this.roomContext.roomIndex}/4 首`
      : this.isNewChallenge
        ? `🌟 新唐诗挑战 · ${esc(p.gradeTag || '经典唐诗')}`
        : `📘 已学巩固 · ${esc(p.gradeTag || '必背古诗')}（${masteredCount}/${totalCount}）`;

    const launchBtnText = this.roomContext
      ? `🚀 诗魂充能 +${this.completedReward}！推开密室大门！`
      : this.openedFromLibrary
        ? `✅ 太阳能 +${this.completedReward}！返回诗画馆`
        : `🚀 诗魂充能 +${this.completedReward}！返回冒险！`;

    this.overlayEl.innerHTML = `
      <div class="dp-shell">
        <header class="dp-header">
          <div class="dp-title-row">
            ${this.openedFromLibrary ? '<button type="button" id="btn-dp-back-lib" class="tool-btn clear-btn" style="min-height:34px;padding:3px 10px;font-size:0.82rem;">← 诗画馆</button>' : ''}
            <span class="zone-pill ${this.isNewChallenge ? 'dp-pill-new' : 'gold'}">${badgeText}</span>
            <h2 class="dp-poem-title">《${esc(p.title)}》</h2>
            <span class="dp-author">${esc(p.dynasty)} · ${esc(p.author)}</span>
          </div>
          <button type="button" id="btn-dp-skip" class="tool-btn clear-btn" style="min-height:38px;padding:4px 12px;font-size:0.84rem;">先跳过</button>
        </header>

        <div class="dp-body-grid">
          <section class="dp-art-pane">
            <img src="${esc(p.artImg)}?mv=m2" alt="${esc(p.title)}意境画" class="dp-art-img" />
            <div class="dp-cues-bar">
              ${(p.imageCues || []).map((c) => `<span class="dp-cue-stamp">${esc(c)}</span>`).join('')}
            </div>
          </section>

          <section class="dp-scroll-pane">
            ${
              p.imageryHint
                ? `<div class="dp-hint-banner">
                    <span class="dp-hint-text">🖌️ ${esc(p.imageryHint)}</span>
                    <button type="button" id="btn-dp-speak-hint" class="dp-mini-voice-btn" title="听引导提示">🔊 听提示</button>
                  </div>`
                : ''
            }

            <div class="dp-scroll-top">
              <strong>看画盲背（${hitCount}/${p.lines.length} 句）</strong>
              <div class="dp-helper-btns">
                <button type="button" id="btn-dp-hint" class="tool-btn dp-sm-btn" ${this.completed || this.hintLevel >= 1 ? 'disabled' : ''}>
                  ${this.hintLevel === 0 ? '💡 提示首字' : '💡 已亮首字'}
                </button>
                ${
                  !this.completed && this.hintLevel >= 1
                    ? `<button type="button" id="btn-dp-flash" class="tool-btn dp-sm-btn" ${this.flashCountdown > 0 ? 'disabled' : ''}>
                        ${this.flashCountdown > 0 ? `👀 ${this.flashCountdown}秒后隐藏` : '👀 闪看3秒'}
                      </button>
                      <button type="button" id="btn-dp-speak-line" class="tool-btn dp-sm-btn">🔊 听一句</button>`
                    : ''
                }
              </div>
            </div>

            <div class="dp-lines-wrap">
              ${p.lines
                .map((line, idx) => {
                  const revealed = this.matchedFlags[idx] || this.completed || this.flashCountdown > 0;
                  return `
                    <div class="dp-poem-line ${this.matchedFlags[idx] ? 'is-lit' : this.flashCountdown > 0 ? 'is-flash' : ''}" data-dp-line="${idx}">
                      <span class="dp-line-idx">${idx + 1}</span>
                      <div class="dp-line-content">${this.formatMaskedLine(line, revealed, { mode: 'recite', hintLevel: this.hintLevel })}</div>
                      ${this.matchedFlags[idx] ? '<span class="dp-line-star">✨</span>' : ''}
                    </div>`;
                })
                .join('')}
            </div>

            <div id="dp-status" class="dp-status ${this.completed ? 'is-ok' : ''}">${esc(this.statusText)}</div>
            ${this.liveText && !this.completed ? `<div class="dp-live-caption">🎙️ 听到：${esc(this.liveText)}</div>` : ''}

            <div class="dp-actions">
              ${
                this.completed
                  ? `<button type="button" id="btn-dp-launch" class="tool-btn primary-fire-btn dp-big-btn">${launchBtnText}</button>`
                  : `<button type="button" id="btn-dp-record" class="tool-btn ${this.isRecording ? 'danger-btn' : 'primary-fire-btn'} dp-big-btn">
                      ${this.isRecording ? '⏹ 背完啦，停止收音' : '🎙️ 开始看画背诵'}
                    </button>
                    ${
                      this.isNewChallenge
                        ? `<button type="button" id="btn-dp-open-workshop" class="tool-btn dp-workshop-entry-btn ${emphasizeWorkshop ? 'is-pulse' : ''}">
                            📖 没学过，教我背！
                          </button>`
                        : ''
                    }
                    ${
                      showParentFallback
                        ? `<button type="button" id="btn-dp-parent-pass" class="tool-btn dp-sm-btn" style="min-height:48px;">👨‍👩‍👦 家人听完背对啦</button>`
                        : ''
                    }`
              }
            </div>
          </section>
        </div>
      </div>
    `;

    document.getElementById('btn-dp-back-lib')?.addEventListener('click', () => {
      this.openLibrary({ initialTier: this.libTier });
    });
    document.getElementById('btn-dp-skip')?.addEventListener('click', () => {
      this.close({ completed: false, skipped: true });
    });
    document.getElementById('btn-dp-speak-hint')?.addEventListener('click', () => {
      this.stopAudioAndTts();
      playVoice(null, p.imageryHint || '', 'zh-CN', this.getSettings().voiceEnabled !== false);
    });
    document.getElementById('btn-dp-hint')?.addEventListener('click', () => {
      if (this.completed || this.hintLevel >= 1) return;
      this.hintLevel = 1;
      playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
      this.render();
    });
    document.getElementById('btn-dp-flash')?.addEventListener('click', () => {
      if (this.completed || this.flashCountdown > 0) return;
      this.startFlashPeek(3);
    });
    document.getElementById('btn-dp-speak-line')?.addEventListener('click', () => {
      const nextIdx = this.matchedFlags.findIndex((x) => !x);
      const targetLine = p.lines[nextIdx >= 0 ? nextIdx : 0];
      if (targetLine) {
        this.stopAudioAndTts();
        playVoice(null, targetLine, 'zh-CN', this.getSettings().voiceEnabled !== false);
      }
    });
    document.getElementById('btn-dp-open-workshop')?.addEventListener('click', () => {
      playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
      this.enterWorkshopForPoem(p);
    });
    document.getElementById('btn-dp-record')?.addEventListener('click', () => {
      this.toggleReciteRecording('recite');
    });
    document.getElementById('btn-dp-parent-pass')?.addEventListener('click', () => {
      this.markAllCompleted('家人听完点亮', 30, false);
    });
    document.getElementById('btn-dp-launch')?.addEventListener('click', () => {
      if (this.openedFromLibrary && !this.roomContext) {
        this.openLibrary({ initialTier: this.libTier });
      } else {
        this.close({ completed: true, poemId: p.id });
      }
    });
  }

  // ==========================================================================
  // 视图 3：新唐诗四步速背工坊
  // ==========================================================================
  renderWorkshopView() {
    const p = this.poem;
    const stepLabels = [
      { n: 1, t: '听故事懂意思' },
      { n: 2, t: '逐句跟读' },
      { n: 3, t: '消隐半背' },
      { n: 4, t: '看画盲背' }
    ];

    const stepBarHtml = `
      <div class="dp-step-bar">
        ${stepLabels
          .map(
            (s) => `
              <button type="button" class="dp-step-pill ${this.workshopStep === s.n ? 'is-current' : this.workshopStep > s.n || this.completed ? 'is-done' : ''}" data-ws-step="${s.n}">
                <span class="dp-step-num">${this.workshopStep > s.n || this.completed ? '✓' : s.n}</span>
                <span>${s.t}</span>
              </button>`
          )
          .join('')}
      </div>
    `;

    let rightHtml = '';
    if (this.workshopStep === 1) {
      rightHtml = this.renderWorkshopStep1Html(p);
    } else if (this.workshopStep === 2) {
      rightHtml = this.renderWorkshopStep2Html(p);
    } else if (this.workshopStep === 3) {
      rightHtml = this.renderWorkshopStep3Html(p);
    } else {
      rightHtml = this.renderWorkshopStep4Html(p);
    }

    this.overlayEl.innerHTML = `
      <div class="dp-shell dp-shell-workshop">
        <header class="dp-header">
          <div class="dp-title-row">
            ${this.openedFromLibrary ? '<button type="button" id="btn-dp-back-lib" class="tool-btn clear-btn" style="min-height:34px;padding:3px 10px;font-size:0.82rem;">← 诗画馆</button>' : ''}
            <span class="zone-pill dp-pill-new">📖 新唐诗四步速背工坊</span>
            <h2 class="dp-poem-title">《${esc(p.title)}》</h2>
            <span class="dp-author">${esc(p.dynasty)} · ${esc(p.author)}</span>
          </div>
          <button type="button" id="btn-dp-skip" class="tool-btn clear-btn" style="min-height:36px;padding:4px 12px;font-size:0.82rem;">先跳过</button>
        </header>

        ${stepBarHtml}

        <div class="dp-body-grid dp-ws-grid">
          <section class="dp-art-pane">
            <img src="${esc(p.artImg)}?mv=m2" alt="${esc(p.title)}意境画" class="dp-art-img" />
            <div class="dp-cues-bar">
              ${(p.imageCues || []).map((c) => `<span class="dp-cue-stamp">${esc(c)}</span>`).join('')}
            </div>
            ${
              this.workshopStep === 1
                ? `<div class="dp-pinyin-panel">
                    <div class="dp-pinyin-title">🔤 难字读音小抄</div>
                    <div class="dp-pinyin-chips">
                      ${
                        (p.pinyinNotes || []).length > 0
                          ? p.pinyinNotes
                              .map(
                                (n) =>
                                  `<span class="dp-pinyin-chip"><b>${esc(n.char)}</b> <em>${esc(n.pinyin)}</em> ${esc(n.meaning)}</span>`
                              )
                              .join('')
                          : '<span class="dp-pinyin-chip">这首诗字词都挺好读哦！</span>'
                      }
                    </div>
                  </div>`
                : ''
            }
          </section>

          <section class="dp-scroll-pane dp-ws-pane">
            ${rightHtml}
          </section>
        </div>
      </div>
    `;

    this.bindWorkshopEvents(p);
  }

  renderWorkshopStep1Html(p) {
    const qz = p.quiz || { question: '', options: [], answerIndex: 0, feedback: '' };
    const rLines = Array.isArray(p.rhythmLines) && p.rhythmLines.length === p.lines.length ? p.rhythmLines : p.lines;
    return `
      <div class="dp-ws-sec-head">
        <strong>① 看画听故事 · 节奏断句</strong>
        <button type="button" id="btn-ws-read-all" class="tool-btn dp-sm-btn">
          ${this.isPlayingSequence ? '⏹ 停读' : '🔊 听节奏范读'}
        </button>
      </div>

      <div class="dp-rhythm-box">
        ${rLines
          .map(
            (rl) =>
              `<div class="dp-rhythm-line">${this.highlightDifficultChars(rl, p.pinyinNotes)}</div>`
          )
          .join('')}
      </div>

      <div class="dp-story-card">
        <div class="dp-story-head">
          <strong>📜 大白话故事</strong>
          <button type="button" id="btn-ws-read-story" class="dp-mini-voice-btn">🔊 听故事</button>
        </div>
        <p class="dp-story-text">${esc(p.storyExplain || '')}</p>
      </div>

      <div class="dp-quiz-box">
        <div class="dp-quiz-q">⚡ 10秒理解小题：${esc(qz.question || '')}</div>
        <div class="dp-quiz-opts">
          ${(qz.options || [])
            .map((opt, idx) => {
              const cls =
                this.quizSelected === idx
                  ? idx === qz.answerIndex
                    ? 'is-right'
                    : 'is-wrong'
                  : this.quizPassed && idx === qz.answerIndex
                    ? 'is-right'
                    : '';
              return `<button type="button" class="dp-quiz-opt ${cls}" data-ws-quiz="${idx}">${esc(opt)}</button>`;
            })
            .join('')}
        </div>
        ${
          this.quizPassed
            ? `<div class="dp-quiz-fb is-ok">🎉 ${esc(qz.feedback || '答对啦！')}</div>`
            : this.quizSelected >= 0
              ? `<div class="dp-quiz-fb is-try">再读一遍大白话故事，换一个选项试试吧！</div>`
              : ''
        }
      </div>

      <div class="dp-actions">
        <button type="button" id="btn-ws-next-2" class="tool-btn primary-fire-btn dp-big-btn" ${this.quizPassed ? '' : 'disabled'}>
          下一步：② 逐句跟读顺嘴皮 →
        </button>
      </div>
    `;
  }

  renderWorkshopStep2Html(p) {
    const rLines = Array.isArray(p.rhythmLines) && p.rhythmLines.length === p.lines.length ? p.rhythmLines : p.lines;
    const allLit = this.followMatched.every(Boolean);
    return `
      <div class="dp-ws-sec-head">
        <strong>② 逐句跟读顺嘴皮（已读顺 ${this.followMatched.filter(Boolean).length}/${p.lines.length} 句）</strong>
        <button type="button" id="btn-ws-read-curr" class="tool-btn dp-sm-btn">
          🔊 听第 ${Math.min(p.lines.length, this.followIdx + 1)} 句
        </button>
      </div>

      <div class="dp-follow-list">
        ${rLines
          .map((rl, idx) => {
            const lit = this.followMatched[idx];
            const active = !lit && idx === this.followIdx;
            return `
              <div class="dp-follow-item ${lit ? 'is-lit' : active ? 'is-active' : ''}" data-follow-pick="${idx}">
                <span class="dp-line-idx">${lit ? '✓' : idx + 1}</span>
                <div class="dp-follow-text">${esc(rl)}</div>
                ${active ? '<span class="dp-follow-tag">跟读这句</span>' : lit ? '<span class="dp-line-star">✨</span>' : ''}
              </div>`;
          })
          .join('')}
      </div>

      <div id="dp-status" class="dp-status ${allLit ? 'is-ok' : ''}">${esc(this.statusText)}</div>
      ${this.liveText && !allLit ? `<div class="dp-live-caption">🎙️ 听到：${esc(this.liveText)}</div>` : ''}

      <div class="dp-actions">
        ${
          allLit
            ? `<button type="button" id="btn-ws-read-full" class="tool-btn dp-sm-btn" style="min-height:48px;">🔊 看字齐读一遍</button>
               <button type="button" id="btn-ws-next-3" class="tool-btn primary-fire-btn dp-big-btn">下一步：③ 消隐魔术半背 →</button>`
            : `<button type="button" id="btn-ws-follow-rec" class="tool-btn ${this.isRecording ? 'danger-btn' : 'primary-fire-btn'} dp-big-btn">
                 ${this.isRecording ? '⏹ 停止收音' : '🎙️ 跟读这句'}
               </button>
               <button type="button" id="btn-ws-follow-ok" class="tool-btn dp-sm-btn" style="min-height:48px;">✅ 读顺啦，下一句</button>`
        }
      </div>
    `;
  }

  renderWorkshopStep3Html(p) {
    const mode = this.clozeRound === 1 ? 'cloze1' : 'cloze2';
    const roundTitle = this.clozeRound === 1 ? '第 1 轮 · 藏掉后半句' : '第 2 轮 · 只留每句第 1 字';
    const allLit = this.clozeMatched.every(Boolean);
    return `
      <div class="dp-ws-sec-head">
        <strong>③ 消隐魔术 · ${roundTitle}</strong>
        <button type="button" id="btn-ws-cloze-peek" class="tool-btn dp-sm-btn" ${this.flashCountdown > 0 ? 'disabled' : ''}>
          ${this.flashCountdown > 0 ? `👀 ${this.flashCountdown}秒后隐藏` : '👀 偷看2秒'}
        </button>
      </div>

      <div class="dp-round-tabs">
        <span class="dp-round-chip ${this.clozeRound === 1 ? 'is-current' : 'is-done'}">轮1：留前半句</span>
        <span class="dp-round-chip ${this.clozeRound === 2 ? 'is-current' : ''}">轮2：只留首字</span>
      </div>

      <div class="dp-lines-wrap">
        ${p.lines
          .map((line, idx) => {
            const revealed = this.clozeMatched[idx] || this.flashCountdown > 0;
            return `
              <div class="dp-poem-line ${this.clozeMatched[idx] ? 'is-lit' : this.flashCountdown > 0 ? 'is-flash' : ''}">
                <span class="dp-line-idx">${idx + 1}</span>
                <div class="dp-line-content">${this.formatMaskedLine(line, revealed, { mode })}</div>
                ${this.clozeMatched[idx] ? '<span class="dp-line-star">✨</span>' : ''}
              </div>`;
          })
          .join('')}
      </div>

      <div id="dp-status" class="dp-status ${allLit ? 'is-ok' : ''}">${esc(this.statusText)}</div>
      ${this.liveText && !allLit ? `<div class="dp-live-caption">🎙️ 听到：${esc(this.liveText)}</div>` : ''}

      <div class="dp-actions">
        ${
          this.clozeRound === 1 && allLit
            ? `<button type="button" id="btn-ws-cloze-r2" class="tool-btn primary-fire-btn dp-big-btn">🎯 进入第 2 轮：只留首字！</button>`
            : this.clozeRound === 2 && allLit
              ? `<button type="button" id="btn-ws-next-4" class="tool-btn primary-fire-btn dp-big-btn">🏆 第④步：关书看画全盲背！</button>`
              : `<button type="button" id="btn-ws-cloze-rec" class="tool-btn ${this.isRecording ? 'danger-btn' : 'primary-fire-btn'} dp-big-btn">
                   ${this.isRecording ? '⏹ 背完啦，停止收音' : '🎙️ 开始本轮背诵'}
                 </button>
                 <button type="button" id="btn-ws-cloze-pass" class="tool-btn dp-sm-btn" style="min-height:48px;">👨‍👩‍👦 家人确认本轮</button>`
        }
      </div>
    `;
  }

  renderWorkshopStep4Html(p) {
    const allLit = this.blindMatched.every(Boolean) || this.completed;
    const launchBtnText = this.roomContext
      ? '🚀 太阳能 +50！推开密室大门！'
      : this.openedFromLibrary
        ? '🏅 太阳能 +50！返回诗画馆'
        : '🚀 太阳能 +50！返回冒险！';

    return `
      ${
        this.completed
          ? `<div class="dp-master-stamp-box">
              <div class="dp-master-seal">🏮</div>
              <div>
                <strong class="dp-master-title">获得「新唐诗大师印章」</strong>
                <div class="dp-master-sub">《${esc(p.title)}》关书看画全盲背通关！太阳能 <b>+50</b>（已加入隔关复查清单）</div>
              </div>
            </div>`
          : `<div class="dp-hint-banner">
              <span class="dp-hint-text">🎯 终极盲背！${esc(p.imageryHint || '看画一口气背出整首唐诗吧！')}</span>
              <button type="button" id="btn-dp-speak-hint" class="dp-mini-voice-btn">🔊 听提示</button>
            </div>`
      }

      <div class="dp-lines-wrap">
        ${p.lines
          .map((line, idx) => {
            const revealed = this.blindMatched[idx] || this.completed;
            return `
              <div class="dp-poem-line ${revealed ? 'is-lit' : ''}">
                <span class="dp-line-idx">${idx + 1}</span>
                <div class="dp-line-content">${this.formatMaskedLine(line, revealed, { mode: 'recite', hintLevel: 0 })}</div>
                ${revealed ? '<span class="dp-line-star">✨</span>' : ''}
              </div>`;
          })
          .join('')}
      </div>

      <div id="dp-status" class="dp-status ${this.completed ? 'is-ok' : ''}">${esc(this.statusText)}</div>
      ${this.liveText && !this.completed ? `<div class="dp-live-caption">🎙️ 听到：${esc(this.liveText)}</div>` : ''}

      <div class="dp-actions">
        ${
          this.completed
            ? `<button type="button" id="btn-dp-launch" class="tool-btn primary-fire-btn dp-big-btn">${launchBtnText}</button>`
            : `<button type="button" id="btn-ws-blind-rec" class="tool-btn ${this.isRecording ? 'danger-btn' : 'primary-fire-btn'} dp-big-btn">
                 ${this.isRecording ? '⏹ 背完啦，停止收音' : '🎙️ 关书盲背通关！'}
               </button>
               <button type="button" id="btn-ws-blind-pass" class="tool-btn dp-sm-btn" style="min-height:48px;">👨‍👩‍👦 家人确认全背会</button>`
        }
      </div>
    `;
  }

  bindWorkshopEvents(p) {
    document.getElementById('btn-dp-back-lib')?.addEventListener('click', () => {
      this.openLibrary({ initialTier: this.libTier });
    });
    document.getElementById('btn-dp-skip')?.addEventListener('click', () => {
      this.close({ completed: false, skipped: true });
    });

    this.overlayEl.querySelectorAll('[data-ws-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = Number(btn.dataset.wsStep);
        if (target < this.workshopStep || this.completed || target === 1) {
          this.clearTimers();
          this.stopRecordingIfNeeded();
          this.stopAudioAndTts();
          this.workshopStep = target;
          this.liveText = '';
          this.render();
        }
      });
    });

    // Step 1
    document.getElementById('btn-ws-read-all')?.addEventListener('click', () => {
      if (this.isPlayingSequence) {
        this.stopAudioAndTts();
        this.render();
      } else {
        this.speakPoemLinesSequence(p.lines, `${p.title}，${p.dynasty}，${p.author}`);
      }
    });
    document.getElementById('btn-ws-read-story')?.addEventListener('click', () => {
      this.stopAudioAndTts();
      playVoice(null, p.storyExplain || '', 'zh-CN', this.getSettings().voiceEnabled !== false);
    });
    this.overlayEl.querySelectorAll('[data-ws-quiz]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.wsQuiz);
        const ans = Number(p.quiz?.answerIndex ?? 0);
        this.quizSelected = idx;
        if (idx === ans) {
          this.quizPassed = true;
          playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
        } else {
          playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        }
        this.render();
      });
    });
    document.getElementById('btn-ws-next-2')?.addEventListener('click', () => {
      this.stopAudioAndTts();
      this.workshopStep = 2;
      this.liveText = '';
      this.statusText = '点「🔊 听这句」再「🎙️ 跟读这句」，读顺一句就点亮金字！';
      this.render();
    });

    // Step 2
    this.overlayEl.querySelectorAll('[data-follow-pick]').forEach((el) => {
      el.addEventListener('click', () => {
        const idx = Number(el.dataset.followPick);
        if (!Number.isNaN(idx)) {
          this.followIdx = idx;
          playVoice(null, p.lines[idx] || '', 'zh-CN', this.getSettings().voiceEnabled !== false);
          this.render();
        }
      });
    });
    document.getElementById('btn-ws-read-curr')?.addEventListener('click', () => {
      const idx = Math.min(p.lines.length - 1, this.followIdx);
      this.stopAudioAndTts();
      playVoice(null, p.lines[idx] || '', 'zh-CN', this.getSettings().voiceEnabled !== false);
    });
    document.getElementById('btn-ws-follow-rec')?.addEventListener('click', () => {
      this.toggleReciteRecording('follow');
    });
    document.getElementById('btn-ws-follow-ok')?.addEventListener('click', () => {
      this.advanceFollowLine();
    });
    document.getElementById('btn-ws-read-full')?.addEventListener('click', () => {
      this.speakPoemLinesSequence(p.lines, `${p.title}`);
    });
    document.getElementById('btn-ws-next-3')?.addEventListener('click', () => {
      this.clearTimers();
      this.stopRecordingIfNeeded();
      this.stopAudioAndTts();
      this.workshopStep = 3;
      this.clozeRound = 1;
      this.clozeMatched = p.lines.map(() => false);
      this.liveText = '';
      this.statusText = '第 1 轮：看着前半句，把每句后半段大声补全吧！';
      this.render();
    });

    // Step 3
    document.getElementById('btn-ws-cloze-peek')?.addEventListener('click', () => {
      if (this.flashCountdown > 0) return;
      this.startFlashPeek(2);
    });
    document.getElementById('btn-ws-cloze-rec')?.addEventListener('click', () => {
      this.toggleReciteRecording('cloze');
    });
    document.getElementById('btn-ws-cloze-pass')?.addEventListener('click', () => {
      this.stopRecordingIfNeeded();
      this.clozeMatched = p.lines.map(() => true);
      playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
      this.statusText = this.clozeRound === 1 ? '第 1 轮通关啦！挑战只留首字的第 2 轮吧！' : '太厉害啦！现在进入关书看画全盲背！';
      this.render();
    });
    document.getElementById('btn-ws-cloze-r2')?.addEventListener('click', () => {
      this.stopRecordingIfNeeded();
      this.clozeRound = 2;
      this.clozeMatched = p.lines.map(() => false);
      this.liveText = '';
      this.statusText = '第 2 轮：只留每句第 1 字，一口气连背整首！';
      this.render();
    });
    document.getElementById('btn-ws-next-4')?.addEventListener('click', () => {
      this.clearTimers();
      this.stopRecordingIfNeeded();
      this.stopAudioAndTts();
      this.workshopStep = 4;
      this.blindMatched = p.lines.map(() => false);
      this.liveText = '';
      this.statusText = '关掉书本、不给首字！看画一气呵成盲背 4 句拿大师印章！';
      this.render();
    });

    // Step 4
    document.getElementById('btn-dp-speak-hint')?.addEventListener('click', () => {
      this.stopAudioAndTts();
      playVoice(null, p.imageryHint || '', 'zh-CN', this.getSettings().voiceEnabled !== false);
    });
    document.getElementById('btn-ws-blind-rec')?.addEventListener('click', () => {
      this.toggleReciteRecording('blind');
    });
    document.getElementById('btn-ws-blind-pass')?.addEventListener('click', () => {
      this.markAllCompleted('新唐诗四步工坊通关（家人确认）', 50, true);
    });
    document.getElementById('btn-dp-launch')?.addEventListener('click', () => {
      if (this.openedFromLibrary && !this.roomContext) {
        this.openLibrary({ initialTier: this.libTier });
      } else {
        this.close({ completed: true, poemId: p.id, masterStamp: true });
      }
    });
  }

  advanceFollowLine() {
    if (!this.poem) return;
    this.stopRecordingIfNeeded();
    this.followMatched[this.followIdx] = true;
    playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
    const nextUnlit = this.followMatched.findIndex((x) => !x);
    if (nextUnlit >= 0) {
      this.followIdx = nextUnlit;
      this.statusText = `真棒！继续跟读第 ${nextUnlit + 1} 句吧！`;
    } else {
      this.statusText = '🎉 4 句都读顺啦！可以点「看字齐读一遍」或直接进入消隐魔术！';
    }
    this.liveText = '';
    this.render();
  }

  markAllCompleted(method = '语音背诵过关', rewardEnergy = 30, isWorkshopMaster = false) {
    if (this.completed) return;
    this.clearTimers();
    this.stopRecordingIfNeeded();
    this.stopAudioAndTts();
    this.matchedFlags = (this.poem.lines || []).map(() => true);
    this.blindMatched = (this.poem.lines || []).map(() => true);
    this.completed = true;
    this.completedReward = rewardEnergy;
    this.completedMasterStamp = Boolean(isWorkshopMaster);
    this.statusText = isWorkshopMaster
      ? `🎉 新唐诗《${this.poem.title}》盲背通关！授大师印章，太阳能 +${rewardEnergy}！`
      : `太棒啦！《${this.poem.title}》全部点亮，太阳能 +${rewardEnergy}！`;
    playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
    this.render();
    if (this.onPoemCompleted) {
      this.onPoemCompleted({
        poem: this.poem,
        date: getTodayKey(),
        method,
        hintLevel: isWorkshopMaster ? 0 : this.hintLevel,
        rewardEnergy,
        isWorkshopMaster: Boolean(isWorkshopMaster),
        stageId: this.roomContext?.stageId || '',
        roomKey: this.roomContext?.roomKey || '',
        roomSlotKey: this.roomContext?.roomSlotKey || ''
      });
    }
  }

  applyTranscriptMatch(transcript, isFinal = false) {
    if (!this.poem || this.completed) return;
    const text = String(transcript || '').trim();
    if (!text) {
      if (isFinal) {
        this.attempts += 1;
        this.statusText = '刚才没听太清，大声再来一遍试试哦！';
        this.render();
      }
      return;
    }
    this.liveText = text;

    if (this.recordPurpose === 'follow') {
      const targetLine = this.poem.lines[this.followIdx] || '';
      if (matchSingleLineBySpeech(text, targetLine, this.poem.homophones)) {
        this.advanceFollowLine();
        return;
      }
      if (isFinal) {
        this.statusText = `再听一遍第 ${this.followIdx + 1} 句大声跟读试试，或点「读顺啦，下一句」。`;
      }
      this.render();
      return;
    }

    if (this.recordPurpose === 'cloze') {
      const res = matchPoemLinesBySpeech(text, this.poem, this.clozeMatched);
      this.clozeMatched = res.matchedFlags;
      if (res.newlyMatchedIndices.length > 0) {
        playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
      }
      if (res.allCleared) {
        this.stopRecordingIfNeeded();
        this.statusText =
          this.clozeRound === 1 ? '第 1 轮全亮啦！进入只留首字的第 2 轮！' : '消隐魔术通关啦！挑战全盲背！';
      } else if (isFinal) {
        const left = this.clozeMatched.filter((x) => !x).length;
        this.statusText = `还差 ${left} 句点亮，加油哦！`;
      }
      this.render();
      return;
    }

    if (this.recordPurpose === 'blind') {
      const res = matchPoemLinesBySpeech(text, this.poem, this.blindMatched);
      this.blindMatched = res.matchedFlags;
      if (res.newlyMatchedIndices.length > 0) {
        playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
      }
      if (res.allCleared) {
        this.markAllCompleted('新唐诗四步工坊通关', 50, true);
        return;
      }
      if (isFinal) {
        this.blindAttempts += 1;
        const left = this.blindMatched.filter((x) => !x).length;
        this.statusText = `已经盲背亮起 ${this.blindMatched.length - left} 句！继续背剩下 ${left} 句吧！`;
      }
      this.render();
      return;
    }

    // recite（轨道 A / B 初始看画背诵）
    const matchRes = matchPoemLinesBySpeech(text, this.poem, this.matchedFlags);
    this.matchedFlags = matchRes.matchedFlags;
    if (matchRes.newlyMatchedIndices.length > 0) {
      playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
    }
    if (matchRes.allCleared) {
      this.markAllCompleted('语音背诵全亮', 30, false);
      return;
    }
    if (isFinal) {
      this.attempts += 1;
      const left = this.matchedFlags.filter((x) => !x).length;
      this.statusText = this.isNewChallenge
        ? `已经点亮 ${this.matchedFlags.length - left} 句！忘了可以点「💡 提示首字」或「📖 没学过，教我背！」`
        : `已经点亮 ${this.matchedFlags.length - left} 句啦！再背剩下 ${left} 句，卡壳可点「💡 提示首字」。`;
    }
    this.render();
  }

  async toggleReciteRecording(purpose = 'recite') {
    if (this.completed) return;
    if (this.isRecording) {
      this.isRecording = false;
      this.render();
      try {
        this.iseRecorder?.stopStoryRecording?.();
      } catch (_err) {}
      return;
    }
    this.recordPurpose = purpose;
    if (!this.iseRecorder || typeof this.iseRecorder.startStoryRecording !== 'function') {
      this.attempts += 2;
      this.statusText = '麦克风暂不可用，可以让家人听完点确认按钮过关哦！';
      this.render();
      return;
    }

    this.stopAudioAndTts();
    this.isRecording = true;
    this.statusText =
      purpose === 'follow'
        ? `正在听你跟读第 ${this.followIdx + 1} 句…`
        : '正在听你背诵，每背对一句就会点亮金字…';
    this.render();

    await this.iseRecorder.startStoryRecording({
      settings: this.getSettings(),
      lang: 'zh_cn',
      onStatus: (msg) => {
        if (!this.isRecording) return;
        const stEl = document.getElementById('dp-status');
        if (stEl) stEl.textContent = String(msg || '正在听你背诵…');
      },
      onTranscript: (live) => {
        if (!this.isRecording) return;
        this.applyTranscriptMatch(live, false);
      },
      onComplete: ({ transcript }) => {
        this.isRecording = false;
        this.applyTranscriptMatch(transcript, true);
      }
    });
  }
}
