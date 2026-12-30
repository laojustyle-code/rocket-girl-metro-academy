// ============================================================================
// engine-daily-poem.js — v42 每日首次出击「🏮 诗画启程 · 看画背古诗」独立引擎
// - 12 首经典古诗轮换（6 首二上课内必背 + 6 首拓展名篇），不碰任何已做旧题
// - 国风山水画卷 + 3~4 枚意象关键词盲背（不展示诗句原文）
// - 讯飞 IAT 实时中文听写逐句点亮金色诗句 + 同音容错 + 「提示首字」+ 家人兜底
// ============================================================================

import { playSfx, stopVoice } from './asset-manager.js?v=v47';
import { getTodayKey } from './analytics-manager.js?v=v47';
import { syncAllFullscreenButtons } from './fullscreen-helper.js?v=v47';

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
 * 按「单元:房间」精准挑选本房间专属古诗（每单元 4 首，覆盖 stage2~stage7 共 24 首不重样）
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
 * 挑选诗画馆下一首要背的古诗：优先选尚未背过的第 1 首；全部背完后开启新一轮循环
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

  // 构建 错字/同音字 -> 标准字 反向表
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

    // 统计按顺序/集合命中的字数（二年级朗读偶有漏字或错 1~2 字，取较高比例容错）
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

export async function loadDailyPoemsPack() {
  if (POEMS_PACK_CACHE) return POEMS_PACK_CACHE;
  const resp = await fetch('data/daily_poems_pack.json?v=v47');
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  POEMS_PACK_CACHE = await resp.json();
  return POEMS_PACK_CACHE;
}

export class DailyPoemModal {
  constructor({ overlayEl, iseRecorder, getSettings, getProgress, onPoemCompleted }) {
    this.overlayEl = overlayEl;
    this.iseRecorder = iseRecorder;
    this.getSettings = getSettings || (() => ({}));
    this.getProgress = getProgress || (() => ({}));
    this.onPoemCompleted = onPoemCompleted || null;

    this.poem = null;
    this.matchedFlags = [];
    this.hintLevel = 0; // 0=全盲背 | 1=首字提示 | 2=前两字+意境提示
    this.isRecording = false;
    this.liveText = '';
    this.statusText = '';
    this.attempts = 0;
    this.completed = false;
    this.resolveFn = null;
    this.packPoems = [];
    this.roomContext = null; // { stageId, stageShortTag, roomKey, roomIndex, roomTitle, roomSlotKey }
  }

  async openForRoom({ stageId = '', stageShortTag = '', roomKey = '', roomIndex = 1, roomTitle = '', forceOpen = false } = {}) {
    if (!this.overlayEl) return { skipped: true };
    let pack;
    try {
      pack = await loadDailyPoemsPack();
    } catch (_err) {
      return { skipped: true };
    }
    this.packPoems = Array.isArray(pack?.poems) ? pack.poems : [];
    if (this.packPoems.length === 0) return { skipped: true };

    const progress = this.getProgress();
    const roomSlotKey = stageId && roomKey ? `${stageId}:${roomKey}` : '';
    const roomMap = progress?.poemRoomCompleted && typeof progress.poemRoomCompleted === 'object'
      ? progress.poemRoomCompleted
      : {};
    if (!forceOpen && roomSlotKey && roomMap[roomSlotKey]) {
      return { skipped: true, alreadyDone: true };
    }

    this.poem = pickPoemForStageRoom(pack, stageId, roomKey, progress);
    if (!this.poem) return { skipped: true };

    this.roomContext = {
      stageId,
      stageShortTag: stageShortTag || stageId,
      roomKey,
      roomIndex: Number(roomIndex || 1),
      roomTitle: roomTitle || '',
      roomSlotKey
    };
    this.matchedFlags = (this.poem.lines || []).map(() => false);
    this.hintLevel = 0;
    this.isRecording = false;
    this.liveText = '';
    this.statusText = '看山水画和提示词，大声背出整首古诗就能推开密室大门！';
    this.attempts = 0;
    this.completed = false;

    this.overlayEl.classList.remove('hidden');
    this.render();
    syncAllFullscreenButtons();

    return new Promise((resolve) => {
      this.resolveFn = resolve;
    });
  }

  async openForToday({ forceOpen = false, specificPoemId = '' } = {}) {
    if (!this.overlayEl) return { skipped: true };
    let pack;
    try {
      pack = await loadDailyPoemsPack();
    } catch (_err) {
      return { skipped: true };
    }
    this.packPoems = Array.isArray(pack?.poems) ? pack.poems : [];
    if (this.packPoems.length === 0) return { skipped: true };

    const progress = this.getProgress();
    const today = getTodayKey();
    if (!forceOpen && progress.poemDailyCompletedDate === today) {
      return { skipped: true, alreadyDone: true };
    }

    this.roomContext = null;
    this.poem = specificPoemId
      ? this.packPoems.find((p) => p.id === specificPoemId) || pickTodayPoem(this.packPoems, progress)
      : pickTodayPoem(this.packPoems, progress);
    if (!this.poem) return { skipped: true };

    this.matchedFlags = (this.poem.lines || []).map(() => false);
    this.hintLevel = 0;
    this.isRecording = false;
    this.liveText = '';
    this.statusText = '看山水画和提示词，大声背出整首古诗吧！';
    this.attempts = 0;
    this.completed = false;

    this.overlayEl.classList.remove('hidden');
    this.render();
    syncAllFullscreenButtons();

    return new Promise((resolve) => {
      this.resolveFn = resolve;
    });
  }

  close(result = { completed: false }) {
    this.stopRecordingIfNeeded();
    stopVoice();
    this.overlayEl?.classList.add('hidden');
    if (this.resolveFn) {
      const fn = this.resolveFn;
      this.resolveFn = null;
      fn(result);
    }
  }

  stopRecordingIfNeeded() {
    if (!this.isRecording) return;
    this.isRecording = false;
    try {
      this.iseRecorder?.stopStoryRecording?.();
    } catch (_err) {}
  }

  formatMaskedLine(line, idx) {
    const clean = String(line || '').trim();
    if (this.matchedFlags[idx] || this.completed) {
      return `<span class="dp-line-revealed">${esc(clean)}</span>`;
    }
    const chars = Array.from(clean);
    let shownCount = 0;
    return chars
      .map((ch) => {
        if (!/[\u4e00-\u9fa5]/.test(ch)) {
          return `<span class="dp-punct">${esc(ch)}</span>`;
        }
        shownCount += 1;
        if (this.hintLevel >= 2 && shownCount <= 2) {
          return `<span class="dp-char-hint">${esc(ch)}</span>`;
        }
        if (this.hintLevel >= 1 && shownCount === 1) {
          return `<span class="dp-char-hint">${esc(ch)}</span>`;
        }
        return `<span class="dp-char-blank">☐</span>`;
      })
      .join('');
  }

  render() {
    if (!this.overlayEl || !this.poem) return;
    const p = this.poem;
    const prog = this.getProgress();
    const masteredCount = new Set(Array.isArray(prog?.poemMasteredIds) ? prog.poemMasteredIds : []).size;
    const totalCount = this.packPoems.length || 24;
    const hitCount = this.matchedFlags.filter(Boolean).length;
    const showParentFallback = !this.completed && (this.attempts >= 2 || /不可用|未打开|麦克风/.test(this.statusText));
    const headerBadgeText = this.roomContext
      ? `🏮 诗画破门 · ${esc(this.roomContext.stageShortTag)} 第 ${this.roomContext.roomIndex}/4 首（共 ${masteredCount}/${totalCount} 首）`
      : `🏮 诗画馆 · 第 ${Math.min(totalCount, masteredCount + (this.completed ? 0 : 1))} / ${totalCount} 首`;
    const launchBtnText = this.roomContext
      ? '🚀 诗魂充能 +30！推开密室大门！'
      : '🚀 诗魂充能 +30！返回冒险！';

    this.overlayEl.innerHTML = `
      <div class="dp-shell">
        <header class="dp-header">
          <div class="dp-title-row">
            <span class="zone-pill gold">${headerBadgeText}</span>
            <h2 class="dp-poem-title">《${esc(p.title)}》</h2>
            <span class="dp-author">${esc(p.dynasty)} · ${esc(p.author)}</span>
          </div>
          <button type="button" id="btn-dp-skip" class="tool-btn clear-btn" style="min-height:38px;padding:4px 12px;font-size:0.84rem;">先跳过</button>
        </header>

        <div class="dp-body-grid">
          <section class="dp-art-pane">
            <img src="${esc(p.artImg)}?mv=m1" alt="${esc(p.title)}意境画" class="dp-art-img" />
            <div class="dp-cues-bar">
              ${(p.imageCues || []).map((c) => `<span class="dp-cue-stamp">${esc(c)}</span>`).join('')}
            </div>
          </section>

          <section class="dp-scroll-pane">
            <div class="dp-scroll-top">
              <strong>看画背诵（已点亮 ${hitCount} / ${p.lines.length} 句）</strong>
              <button type="button" id="btn-dp-hint" class="tool-btn" style="min-height:36px;padding:4px 12px;font-size:0.84rem;" ${this.completed ? 'disabled' : ''}>
                ${this.hintLevel === 0 ? '💡 提示首字' : this.hintLevel === 1 ? '💡 再提示一字' : '💡 已开意境提示'}
              </button>
            </div>

            ${this.hintLevel >= 2 && p.imageryHint ? `<div class="dp-imagery-tip">🖌️ ${esc(p.imageryHint)}</div>` : ''}

            <div class="dp-lines-wrap">
              ${p.lines
                .map(
                  (line, idx) => `
                  <div class="dp-poem-line ${this.matchedFlags[idx] ? 'is-lit' : ''}" data-dp-line="${idx}">
                    <span class="dp-line-idx">${idx + 1}</span>
                    <div class="dp-line-content">${this.formatMaskedLine(line, idx)}</div>
                    ${this.matchedFlags[idx] ? '<span class="dp-line-star">✨</span>' : ''}
                  </div>`
                )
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
                    ${showParentFallback ? `<button type="button" id="btn-dp-parent-pass" class="tool-btn" style="min-height:48px;">👨‍👩‍👦 家人听完背对啦</button>` : ''}`
              }
            </div>
          </section>
        </div>
      </div>
    `;

    document.getElementById('btn-dp-skip')?.addEventListener('click', () => {
      this.close({ completed: false, skipped: true });
    });

    document.getElementById('btn-dp-hint')?.addEventListener('click', () => {
      if (this.completed) return;
      this.hintLevel = Math.min(2, this.hintLevel + 1);
      playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
      this.render();
    });

    document.getElementById('btn-dp-record')?.addEventListener('click', () => {
      this.toggleReciteRecording();
    });

    document.getElementById('btn-dp-parent-pass')?.addEventListener('click', () => {
      this.markAllCompleted('家人听完点亮');
    });

    document.getElementById('btn-dp-launch')?.addEventListener('click', () => {
      this.close({ completed: true, poemId: this.poem.id });
    });
  }

  markAllCompleted(method = '语音背诵过关') {
    if (this.completed) return;
    this.stopRecordingIfNeeded();
    this.matchedFlags = (this.poem.lines || []).map(() => true);
    this.completed = true;
    this.statusText = `太棒啦！《${this.poem.title}》全部点亮，太阳能 +30！`;
    playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
    this.render();
    if (this.onPoemCompleted) {
      this.onPoemCompleted({
        poem: this.poem,
        date: getTodayKey(),
        method,
        hintLevel: this.hintLevel,
        rewardEnergy: 30,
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
    const matchRes = matchPoemLinesBySpeech(text, this.poem, this.matchedFlags);
    this.matchedFlags = matchRes.matchedFlags;
    if (matchRes.newlyMatchedIndices.length > 0) {
      playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
    }
    if (matchRes.allCleared) {
      this.markAllCompleted('语音背诵全亮');
      return;
    }
    if (isFinal) {
      this.attempts += 1;
      const left = this.matchedFlags.filter((x) => !x).length;
      this.statusText = `已经点亮 ${this.matchedFlags.length - left} 句啦！再背剩下 ${left} 句吧，卡壳可点「提示首字」。`;
    }
    this.render();
  }

  async toggleReciteRecording() {
    if (this.completed) return;
    if (this.isRecording) {
      this.isRecording = false;
      this.render();
      try {
        this.iseRecorder?.stopStoryRecording?.();
      } catch (_err) {}
      return;
    }
    if (!this.iseRecorder || typeof this.iseRecorder.startStoryRecording !== 'function') {
      this.attempts += 2;
      this.statusText = '麦克风暂不可用，可以让家人听完点右边按钮过关哦！';
      this.render();
      return;
    }

    stopVoice();
    this.isRecording = true;
    this.statusText = '正在听你背诵，每背对一句就会点亮金字…';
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
