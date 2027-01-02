// ============================================================================
// engine-daily-homework.js — v43 今日学校作业执行引擎（每日必做闭环）
// 1) 语文复习词语报词听写：自动分组、语音报词 2 遍 + 防歧义短提示、纸本拍照 OCR 核对、错词记入错词本
// 2) 英语音频极简加速听读：完全自由拖拽快进/跳跃、-5s/+10s、1.0x/1.25x/1.5x/1.75x 倍速、满遍/一键打卡
// 3) 看图写话/纸面拍照作业：复用拍照 OCR 与四维 AI 批改，存入 writingLogs
// ============================================================================

import { getLocalDateKey, evaluateHomeworkGate } from './config.js?v=v56';
import { playSfx, stopVoice } from './asset-manager.js?v=v59';
import { recognizePassageWithDeepSeek, reviewWritingWithAI } from './api-deepseek.js?v=v56';
import { openCameraCaptureModal, preprocessPhotoForOcr } from './engine-writing-photo.js?v=v60';
import { resolveHomeworkMediaUrl } from './cloudbase-bridge.js?v=v56';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * 从 OCR 或粘贴文本中精准拆出中文词语表（兼容空格/换行/逗号/顿号/分号分隔）
 */
export function parseWordListFromOcrText(rawText = '') {
  const s = String(rawText || '')
    .replace(/[，,、；;。.！!？?：:\t\r\n|/\\（）()【】\[\]0-9]+/g, ' ')
    .trim();
  if (!s) return [];
  const tokens = s.split(/\s+/);
  const out = [];
  const seen = new Set();
  for (const tok of tokens) {
    const clean = tok.replace(/[^\u4e00-\u9fa5]/g, '');
    if (clean.length < 1 || clean.length > 8) continue;
    // 过滤明显标题噪声词
    if (/^(复习词语|听写|生字|词语表|二年级|语文)$/.test(clean)) continue;
    if (!seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

/**
 * 核对听写本 OCR 文字与目标词语列表
 */
export function matchDictationWords(ocrText = '', targetWords = []) {
  const normalizedOcr = String(ocrText || '').replace(/[\s，,、；;。.！!？?：:\-—()（）]/g, '');
  const results = [];
  for (const raw of Array.isArray(targetWords) ? targetWords : []) {
    const word = typeof raw === 'string' ? raw : String((raw && raw.word) || '');
    const hint = typeof raw === 'object' && raw && raw.hint ? String(raw.hint) : '';
    if (!word) continue;
    const matched = normalizedOcr.includes(word);
    results.push({ word, hint, matched });
  }
  const hitCount = results.filter((r) => r.matched).length;
  const total = results.length;
  const score = total > 0 ? Math.round((hitCount / total) * 100) : 100;
  return {
    results,
    hitCount,
    total,
    score,
    pass: total === 0 || hitCount >= total,
    wrongWords: results.filter((r) => !r.matched)
  };
}

function fmtSec(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export class DailyHomeworkModal {
  constructor({ overlayEl, getSettings, getProgress, onItemDone, onAllDone, onWrongWords, onWritingLogged, onToast }) {
    this.overlayEl = overlayEl;
    this.getSettings = getSettings;
    this.getProgress = getProgress;
    this.onItemDone = onItemDone || null;
    this.onAllDone = onAllDone || null;
    this.onWrongWords = onWrongWords || null;
    this.onWritingLogged = onWritingLogged || null;
    this.onToast = onToast || null;

    this.activeItemId = '';
    this.isOpen = false;

    // 报词听写状态
    this.dictGroupIdx = 0;
    this.dictWordIdx = 0;
    this.dictAutoTimer = null;
    this.dictAutoOn = false;
    this.dictGroupDone = {}; // itemId -> Set of groupIdx
    this.dictPhotoUrl = '';
    this.dictPhotoUrls = [];
    this.dictOcrText = '';
    this.dictOcrBusy = false;
    this.dictMatchResult = null;
    this.dictAttempts = 0;

    // 英语音频状态（允许自由拖拽快进、跳跃与倍速！）
    this.audioUrl = '';
    this.audioEl = null;
    this.audioRate = 1.0;
    this.audioRepeats = 0;
    this.audioLoading = false;
    this.audioError = '';

    // 写话作业状态
    this.wrImgUrl = '';
    this.wrPhotoUrl = '';
    this.wrPhotoUrls = [];
    this.wrText = '';
    this.wrBusy = false;
    this.wrReview = null;
    this.wrAttempts = 0;
  }

  getTodayItems() {
    const s = this.getSettings() || {};
    const todayKey = getLocalDateKey();
    const hw = s.dailyHomework && typeof s.dailyHomework === 'object' ? s.dailyHomework : { date: '', items: [] };
    return hw.date === todayKey && Array.isArray(hw.items) ? hw.items : [];
  }

  getItemProg(itemId) {
    const todayKey = getLocalDateKey();
    const prog = this.getProgress() || {};
    return (prog.homeworkProgress && prog.homeworkProgress[todayKey] && prog.homeworkProgress[todayKey][itemId]) || null;
  }

  stopTimersAndAudio() {
    if (this.dictAutoTimer) {
      window.clearInterval(this.dictAutoTimer);
      this.dictAutoTimer = null;
    }
    this.dictAutoOn = false;
    try {
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    } catch (_e) {}
    if (this.audioEl) {
      try {
        this.audioEl.pause();
      } catch (_e) {}
      this.audioEl = null;
    }
  }

  open(itemId = '') {
    if (!this.overlayEl) return;
    this.stopTimersAndAudio();
    this.isOpen = true;
    const items = this.getTodayItems();
    const chosen = (itemId && items.find((x) => x.id === itemId)) || items.find((x) => !this.getItemProg(x.id)?.done) || items[0] || null;
    this.activeItemId = chosen ? chosen.id : '';
    this.resetSubStateForItem(chosen);
    this.overlayEl.classList.remove('hidden');
    this.render();
    if (chosen && chosen.type === 'en_audio') {
      this.loadMediaForAudio(chosen);
    } else if (chosen && chosen.type === 'cn_writing') {
      this.loadMediaForWriting(chosen);
    }
  }

  close() {
    this.stopTimersAndAudio();
    this.isOpen = false;
    this.overlayEl?.classList.add('hidden');
  }

  resetSubStateForItem(item) {
    this.dictGroupIdx = 0;
    this.dictWordIdx = 0;
    this.dictAutoOn = false;
    this.dictPhotoUrl = '';
    this.dictPhotoUrls = [];
    this.dictOcrText = '';
    this.dictOcrBusy = false;
    this.dictMatchResult = null;
    this.dictAttempts = 0;
    this.audioUrl = '';
    this.audioLoading = false;
    this.audioError = '';
    const prevProg = item ? this.getItemProg(item.id) : null;
    this.audioRepeats = Number(prevProg?.completedRepeats || 0);
    this.audioRate = Number(prevProg?.playbackRate || 1.0);
    this.wrImgUrl = '';
    this.wrPhotoUrl = '';
    this.wrText = String(prevProg?.text || '');
    this.wrBusy = false;
    this.wrReview = null;
    this.wrAttempts = 0;
  }

  async loadMediaForAudio(item) {
    this.audioLoading = true;
    this.audioError = '';
    this.render();
    try {
      const url = await resolveHomeworkMediaUrl(item, this.getSettings());
      this.audioUrl = url || '';
      if (!url) this.audioError = '音频暂未加载到本机或云端，请家长重新上传。';
    } catch (_err) {
      this.audioError = '音频加载失败，请检查网络。';
    }
    this.audioLoading = false;
    if (this.isOpen && this.activeItemId === item.id) {
      this.render();
    }
  }

  async loadMediaForWriting(item) {
    try {
      const url = await resolveHomeworkMediaUrl(item, this.getSettings());
      this.wrImgUrl = url || '';
      if (this.isOpen && this.activeItemId === item.id) this.render();
    } catch (_e) {}
  }

  splitWordGroups(item) {
    const words = Array.isArray(item.words) ? item.words : [];
    const gSize = Number(item.groupSize || 0);
    if (!gSize || gSize <= 0 || words.length <= gSize) return [words];
    const out = [];
    for (let i = 0; i < words.length; i += gSize) {
      out.push(words.slice(i, i + gSize));
    }
    return out;
  }

  speakDictWord(wordObj) {
    if (!wordObj) return;
    stopVoice();
    const text = typeof wordObj === 'string' ? wordObj : wordObj.word;
    const hint = typeof wordObj === 'object' && wordObj.hint ? wordObj.hint : '';
    const line = hint ? `${text}。${hint}。${text}` : `${text}。请写：${text}`;
    try {
      if (window.speechSynthesis && typeof SpeechSynthesisUtterance !== 'undefined') {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(line);
        u.lang = 'zh-CN';
        u.rate = 0.88;
        window.speechSynthesis.speak(u);
      }
    } catch (_err) {}
  }

  finishItem(item, extra = {}) {
    const todayKey = getLocalDateKey();
    const sfxOn = this.getSettings()?.sfxEnabled !== false;
    playSfx('sfx_ding.mp3', sfxOn);
    if (this.onItemDone) {
      this.onItemDone(todayKey, item, { done: true, doneAt: Date.now(), ...extra });
    }
    const gateAfter = evaluateHomeworkGate(this.getSettings(), this.getProgress(), todayKey);
    const allItemsDone = gateAfter.total > 0 && gateAfter.pendingItems.length === 0;
    if ((gateAfter.enabled ? gateAfter.cleared : allItemsDone) && this.onAllDone) {
      this.onAllDone(gateAfter);
    }
    if (this.isOpen) this.render();
  }

  render() {
    if (!this.overlayEl) return;
    const items = this.getTodayItems();
    const gate = evaluateHomeworkGate(this.getSettings(), this.getProgress());
    const activeItem = items.find((x) => x.id === this.activeItemId) || items[0] || null;

    if (items.length === 0) {
      this.overlayEl.innerHTML = `
        <div class="dh-shell">
          <header class="dh-header">
            <h2>📬 今日学校作业</h2>
            <button type="button" id="btn-dh-close" class="tool-btn clear-btn">✕ 关闭</button>
          </header>
          <div class="dh-empty-card">
            <div style="font-size:2.6rem;">📋</div>
            <h3>今天还没有在平台布置作业哦</h3>
            <p>${!gate.enabled ? '今日学校作业门禁已关闭，可以直接继续闯关！' : gate.cleared ? '爸爸妈妈已确认今日作业完成，可以放心出发！' : '请爸爸妈妈在家长端「📋 作业」页上传今天的任务，或在首页直接点击「✅ 确认今日作业已完成」即可放行！'}</p>
            <button type="button" id="btn-dh-close-2" class="tool-btn primary-fire-btn">返回</button>
          </div>
        </div>
      `;
      this.overlayEl.querySelector('#btn-dh-close')?.addEventListener('click', () => this.close());
      this.overlayEl.querySelector('#btn-dh-close-2')?.addEventListener('click', () => this.close());
      return;
    }

    const tabsHtml = items
      .map((it) => {
        const done = Boolean(this.getItemProg(it.id)?.done);
        const ico = it.type === 'cn_dictation' ? '🗣️' : it.type === 'en_audio' ? '🎧' : '✍️';
        return `<button type="button" class="dh-tab-btn ${activeItem && it.id === activeItem.id ? 'active' : ''} ${done ? 'is-done' : ''}" data-dh-tab="${esc(it.id)}">${done ? '✅ ' : `${ico} `}${esc(it.title || '今日作业')}</button>`;
      })
      .join('');

    let bodyHtml = '';
    if (activeItem?.type === 'cn_dictation') bodyHtml = this.renderDictationBody(activeItem);
    else if (activeItem?.type === 'en_audio') bodyHtml = this.renderAudioBody(activeItem);
    else if (activeItem?.type === 'cn_writing') bodyHtml = this.renderWritingBody(activeItem);

    this.overlayEl.innerHTML = `
      <div class="dh-shell">
        <header class="dh-header">
          <div style="display:flex;align-items:center;gap:10px;min-width:0;">
            <h2>📬 今日学校作业</h2>
            <span class="zone-pill ${gate.cleared ? '' : 'gold'}">${gate.doneCount} / ${gate.total} 已完成</span>
          </div>
          <button type="button" id="btn-dh-close" class="tool-btn clear-btn">✕ 关闭</button>
        </header>
        <nav class="dh-tabs-row">${tabsHtml}</nav>
        <main class="dh-body">${bodyHtml}</main>
      </div>
    `;

    this.overlayEl.querySelector('#btn-dh-close')?.addEventListener('click', () => this.close());
    this.overlayEl.querySelectorAll('[data-dh-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextId = btn.getAttribute('data-dh-tab') || '';
        const next = items.find((x) => x.id === nextId);
        if (!next || next.id === this.activeItemId) return;
        this.stopTimersAndAudio();
        this.activeItemId = next.id;
        this.resetSubStateForItem(next);
        this.render();
        if (next.type === 'en_audio') this.loadMediaForAudio(next);
        else if (next.type === 'cn_writing') this.loadMediaForWriting(next);
      });
    });

    if (activeItem?.type === 'cn_dictation') this.bindDictationEvents(activeItem);
    else if (activeItem?.type === 'en_audio') this.bindAudioEvents(activeItem);
    else if (activeItem?.type === 'cn_writing') this.bindWritingEvents(activeItem);
  }

  // --------------------------------------------------------------------------
  // 1) 语文复习词语报词听写
  // --------------------------------------------------------------------------
  renderDictationBody(item) {
    const groups = this.splitWordGroups(item);
    const gIdx = Math.min(groups.length - 1, Math.max(0, this.dictGroupIdx));
    const curWords = groups[gIdx] || [];
    const wIdx = Math.min(Math.max(0, curWords.length - 1), Math.max(0, this.dictWordIdx));
    const doneSet = this.dictGroupDone[item.id] || new Set();
    const itemDone = Boolean(this.getItemProg(item.id)?.done);
    const res = this.dictMatchResult;

    return `
      <div class="dh-card">
        ${
          groups.length > 1
            ? `<div class="dh-group-row">
                ${groups.map((g, i) => `<button type="button" class="dh-group-pill ${i === gIdx ? 'active' : ''} ${doneSet.has(i) ? 'done' : ''}" data-dh-grp="${i}">${doneSet.has(i) ? '✅ ' : ''}第 ${i + 1} 组（${g.length} 词）</button>`).join('')}
              </div>`
            : ''
        }

        <div class="dh-dict-stage">
          <div class="dh-dict-counter">第 <strong>${wIdx + 1}</strong> / ${curWords.length} 词（听声音在本子上写，写完拍照片核对）</div>
          <div class="dh-dict-orb" id="dh-dict-orb">
            <span style="font-size:2.6rem;">🔊</span>
            <span>点击「报这个词」开始听写</span>
          </div>
          <div class="dh-dict-ctrls">
            <button type="button" id="btn-dh-dict-prev" class="tool-btn" ${wIdx <= 0 ? 'disabled' : ''}>◀ 上一个</button>
            <button type="button" id="btn-dh-dict-say" class="tool-btn primary-fire-btn" style="min-width:150px;">🔊 报这个词</button>
            <button type="button" id="btn-dh-dict-next" class="tool-btn" ${wIdx >= curWords.length - 1 ? 'disabled' : ''}>下一个 ▶</button>
            <button type="button" id="btn-dh-dict-auto" class="tool-btn ${this.dictAutoOn ? 'active' : ''}">${this.dictAutoOn ? '⏹ 停止连播' : '⏱️ 自动连播(9秒)'}</button>
          </div>
        </div>

        <div class="dh-photo-section">
          <div class="dh-photo-btns">
            <button type="button" id="btn-dh-dict-cam" class="tool-btn primary-fire-btn" ${this.dictOcrBusy ? 'disabled' : ''}>
              ${this.dictOcrBusy ? '🔍 正在识别听写本…' : this.dictPhotoUrls.length > 0 ? '📸 继续拍/加照片' : '📸 本组写完，拍本子批改'}
            </button>
            <label class="tool-btn ww-upload-lbl">
              🖼️ 相册多选
              <input id="input-dh-dict-file" type="file" accept="image/*" multiple style="display:none;" />
            </label>
            ${
              this.dictPhotoUrls.length > 0
                ? `<button type="button" id="btn-dh-dict-clear-photos" class="tool-btn clear-btn">🗑️ 清空</button>`
                : ''
            }
            ${
              (this.dictAttempts >= 2 || itemDone)
                ? `<button type="button" id="btn-dh-dict-manual-ok" class="tool-btn" style="border-color:#00e676;color:#b9f6ca;">✅ ${itemDone ? '本项已完成' : '家人已核对过关'}</button>`
                : ''
            }
          </div>

          ${
            this.dictPhotoUrls.length > 0 || this.dictOcrText || res
              ? `<div class="dh-ocr-box" style="flex-direction:column;align-items:stretch;">
                  ${
                    this.dictPhotoUrls.length > 0
                      ? `<div class="multi-photo-strip">
                          ${this.dictPhotoUrls
                            .map(
                              (url, idx) => `
                              <div class="multi-photo-thumb">
                                <img src="${url}" alt="听写本第 ${idx + 1} 张" />
                                <span class="multi-photo-idx">${idx + 1}</span>
                                <button type="button" class="multi-photo-del" data-dh-dict-del="${idx}" title="移除这张">×</button>
                              </div>`
                            )
                            .join('')}
                        </div>`
                      : ''
                  }
                  <div style="flex:1;min-width:200px;">
                    <textarea id="dh-dict-ocr-ta" class="ww-textarea" rows="2" placeholder="识别出的词语可在此修正后重检…">${esc(this.dictOcrText)}</textarea>
                    <button type="button" id="btn-dh-dict-recheck" class="tool-btn" style="margin-top:6px;min-height:36px;">🔍 按文字重新核对</button>
                  </div>
                </div>`
              : ''
          }

          ${
            res
              ? `<div class="dh-match-report ${res.pass ? 'is-pass' : 'is-retry'}">
                  <strong>${res.pass ? `🎉 全对啦！（${res.hitCount}/${res.total}）` : `已写对 ${res.hitCount} / ${res.total} 词，请检查标红词语：`}</strong>
                  <div class="dh-match-chips">
                    ${res.results.map((r) => `<span class="dh-m-chip ${r.matched ? 'ok' : 'err'}">${r.matched ? '✅' : '❌'} ${esc(r.word)}</span>`).join('')}
                  </div>
                </div>`
              : ''
          }
        </div>
      </div>
    `;
  }

  bindDictationEvents(item) {
    const groups = this.splitWordGroups(item);
    const gIdx = Math.min(groups.length - 1, Math.max(0, this.dictGroupIdx));
    const curWords = groups[gIdx] || [];

    this.overlayEl.querySelectorAll('[data-dh-grp]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.stopTimersAndAudio();
        this.dictGroupIdx = Number(btn.getAttribute('data-dh-grp') || 0);
        this.dictWordIdx = 0;
        this.dictMatchResult = null;
        this.dictOcrText = '';
        this.dictPhotoUrl = '';
        this.dictPhotoUrls = [];
        this.render();
      });
    });

    this.overlayEl.querySelector('#btn-dh-dict-say')?.addEventListener('click', () => {
      this.speakDictWord(curWords[this.dictWordIdx]);
    });
    this.overlayEl.querySelector('#btn-dh-dict-prev')?.addEventListener('click', () => {
      if (this.dictWordIdx > 0) {
        this.dictWordIdx -= 1;
        this.render();
        this.speakDictWord(curWords[this.dictWordIdx]);
      }
    });
    this.overlayEl.querySelector('#btn-dh-dict-next')?.addEventListener('click', () => {
      if (this.dictWordIdx < curWords.length - 1) {
        this.dictWordIdx += 1;
        this.render();
        this.speakDictWord(curWords[this.dictWordIdx]);
      }
    });
    this.overlayEl.querySelector('#btn-dh-dict-auto')?.addEventListener('click', () => {
      if (this.dictAutoOn) {
        if (this.dictAutoTimer) window.clearInterval(this.dictAutoTimer);
        this.dictAutoTimer = null;
        this.dictAutoOn = false;
        this.render();
        return;
      }
      this.dictAutoOn = true;
      this.speakDictWord(curWords[this.dictWordIdx]);
      this.dictAutoTimer = window.setInterval(() => {
        if (this.dictWordIdx < curWords.length - 1) {
          this.dictWordIdx += 1;
          this.render();
          this.speakDictWord(curWords[this.dictWordIdx]);
        } else {
          window.clearInterval(this.dictAutoTimer);
          this.dictAutoTimer = null;
          this.dictAutoOn = false;
          if (this.isOpen) this.render();
        }
      }, 9000);
      this.render();
    });

    const runCheck = (text) => {
      const m = matchDictationWords(text, curWords);
      this.dictMatchResult = m;
      this.dictAttempts += 1;
      if (m.wrongWords.length > 0 && this.onWrongWords) {
        this.onWrongWords(m.wrongWords);
      }
      if (m.pass) {
        if (!this.dictGroupDone[item.id]) this.dictGroupDone[item.id] = new Set();
        this.dictGroupDone[item.id].add(gIdx);
        if (this.dictGroupDone[item.id].size >= groups.length) {
          this.finishItem(item, { score: m.score, wrongWords: [] });
          return;
        }
      }
      this.render();
    };

    const handlePhotos = async (dataUrls) => {
      const list = Array.isArray(dataUrls) ? dataUrls.filter(Boolean) : [dataUrls].filter(Boolean);
      if (list.length === 0) return;
      this.dictPhotoUrls = [...this.dictPhotoUrls, ...list];
      this.dictPhotoUrl = this.dictPhotoUrls[this.dictPhotoUrls.length - 1] || '';
      this.dictOcrBusy = true;
      this.render();
      const texts = [];
      for (let i = 0; i < list.length; i += 1) {
        const res = await recognizePassageWithDeepSeek({ imageDataUrl: list[i], maxChars: 600, settings: this.getSettings() });
        if (res && res.ok && res.text && res.text.trim()) texts.push(res.text.trim());
      }
      this.dictOcrBusy = false;
      if (texts.length > 0) {
        const cur = (this.dictOcrText || '').trim();
        this.dictOcrText = cur ? `${cur} ${texts.join(' ')}` : texts.join(' ');
        runCheck(this.dictOcrText);
      } else {
        this.render();
      }
    };

    this.overlayEl.querySelector('#btn-dh-dict-clear-photos')?.addEventListener('click', () => {
      this.dictPhotoUrls = [];
      this.dictPhotoUrl = '';
      this.dictOcrText = '';
      this.dictMatchResult = null;
      this.render();
    });
    this.overlayEl.querySelectorAll('[data-dh-dict-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const di = Number(btn.getAttribute('data-dh-dict-del'));
        if (!Number.isNaN(di)) {
          this.dictPhotoUrls.splice(di, 1);
          this.dictPhotoUrl = this.dictPhotoUrls[this.dictPhotoUrls.length - 1] || '';
          this.render();
        }
      });
    });

    this.overlayEl.querySelector('#btn-dh-dict-cam')?.addEventListener('click', () => {
      openCameraCaptureModal({
        cropMode: 'landscape',
        title: '📸 拍下本组听写本',
        guideText: '把写好的词语完整放进框内，写多页可连拍多张！',
        allowMultiple: true,
        onCapturedMany: handlePhotos
      });
    });
    this.overlayEl.querySelector('#input-dh-dict-file')?.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      if (files.length === 0) return;
      const urls = [];
      for (const f of files) {
        try {
          const proc = await preprocessPhotoForOcr(f, { cropMode: 'landscape', maxWidth: 1024, enhance: true });
          urls.push(proc.dataUrl);
        } catch (_err) {}
      }
      if (urls.length > 0) await handlePhotos(urls);
    });
    this.overlayEl.querySelector('#btn-dh-dict-recheck')?.addEventListener('click', () => {
      const ta = this.overlayEl.querySelector('#dh-dict-ocr-ta');
      this.dictOcrText = (ta?.value || '').trim();
      runCheck(this.dictOcrText);
    });
    this.overlayEl.querySelector('#btn-dh-dict-manual-ok')?.addEventListener('click', () => {
      if (!this.dictGroupDone[item.id]) this.dictGroupDone[item.id] = new Set();
      groups.forEach((_, idx) => this.dictGroupDone[item.id].add(idx));
      this.finishItem(item, { score: this.dictMatchResult?.score || 90 });
    });
  }

  // --------------------------------------------------------------------------
  // 2) 英语音频极简加速听读（完全自由拖拽快进、跳跃与倍速！）
  // --------------------------------------------------------------------------
  renderAudioBody(item) {
    const targetReps = Math.max(1, Number(item.targetRepeats || 3));
    const itemDone = Boolean(this.getItemProg(item.id)?.done);
    const rates = [1.0, 1.25, 1.5, 1.75];

    return `
      <div class="dh-card dh-audio-card">
        <div class="dh-audio-head">
          <h3>🎧 ${esc(item.title || '英语听力跟读')}</h3>
          <span class="zone-pill ${itemDone || this.audioRepeats >= targetReps ? '' : 'gold'}">已完成 ${this.audioRepeats} / ${targetReps} 遍</span>
        </div>
        <p class="dh-audio-note">基础内容可以<strong>自由拖动进度条快进、跳跃或倍速</strong>高效刷完！</p>

        ${
          this.audioLoading
            ? `<div class="dh-audio-loading">⏳ 正在加载音频并缓存到本机…</div>`
            : this.audioError
            ? `<div class="dh-audio-err">${esc(this.audioError)}</div>`
            : `<audio id="dh-audio-player" src="${esc(this.audioUrl)}" preload="metadata"></audio>
               <div class="dh-player-panel">
                 <div class="dh-player-progress-row">
                   <span id="dh-aud-cur">00:00</span>
                   <input id="dh-aud-seek" type="range" min="0" max="100" step="0.1" value="0" class="dh-seek-slider" aria-label="音频进度条（支持自由拖拽快进跳跃）" />
                   <span id="dh-aud-dur">00:00</span>
                 </div>
                 <div class="dh-player-btns">
                   <button type="button" id="btn-dh-aud-back" class="tool-btn">⏪ -5秒</button>
                   <button type="button" id="btn-dh-aud-play" class="tool-btn primary-fire-btn" style="min-width:130px;">▶️ 播放</button>
                   <button type="button" id="btn-dh-aud-fwd" class="tool-btn">⏩ +10秒</button>
                 </div>
                 <div class="dh-rate-row">
                   <span style="font-size:0.84rem;color:#9ec5f8;font-weight:800;">倍速：</span>
                   ${rates.map((r) => `<button type="button" class="dh-rate-btn ${Math.abs(this.audioRate - r) < 0.01 ? 'active' : ''}" data-dh-rate="${r}">${r === 1 ? '1.0' : String(r)}x</button>`).join('')}
                 </div>
               </div>`
        }

        <div class="dh-audio-done-row">
          <button type="button" id="btn-dh-aud-rep-plus" class="tool-btn">✅ 本遍已听完 (+1)</button>
          <button type="button" id="btn-dh-aud-finish" class="tool-btn primary-fire-btn">${itemDone ? '✅ 已完成打卡' : '🎉 已听懂练熟，完成打卡'}</button>
        </div>
      </div>
    `;
  }

  bindAudioEvents(item) {
    const targetReps = Math.max(1, Number(item.targetRepeats || 3));
    const audio = this.overlayEl.querySelector('#dh-audio-player');
    this.audioEl = audio;
    const playBtn = this.overlayEl.querySelector('#btn-dh-aud-play');
    const seekEl = this.overlayEl.querySelector('#dh-aud-seek');
    const curEl = this.overlayEl.querySelector('#dh-aud-cur');
    const durEl = this.overlayEl.querySelector('#dh-aud-dur');

    if (audio) {
      audio.playbackRate = this.audioRate;
      audio.addEventListener('loadedmetadata', () => {
        if (durEl) durEl.textContent = fmtSec(audio.duration);
        if (seekEl && Number.isFinite(audio.duration) && audio.duration > 0) {
          seekEl.max = String(audio.duration);
        }
      });
      audio.addEventListener('timeupdate', () => {
        if (curEl) curEl.textContent = fmtSec(audio.currentTime);
        if (seekEl && !seekEl.matches(':active') && Number.isFinite(audio.duration) && audio.duration > 0) {
          seekEl.value = String(audio.currentTime);
        }
      });
      audio.addEventListener('play', () => { if (playBtn) playBtn.textContent = '⏸ 暂停'; });
      audio.addEventListener('pause', () => { if (playBtn) playBtn.textContent = '▶️ 播放'; });
      audio.addEventListener('ended', () => {
        this.audioRepeats += 1;
        if (this.audioRepeats >= targetReps) {
          this.finishItem(item, { completedRepeats: this.audioRepeats, playbackRate: this.audioRate });
        } else {
          if (this.onItemDone) {
            this.onItemDone(getLocalDateKey(), item, { done: false, completedRepeats: this.audioRepeats, playbackRate: this.audioRate });
          }
          this.render();
        }
      });

      seekEl?.addEventListener('input', () => {
        const nextT = Number(seekEl.value || 0);
        if (Number.isFinite(nextT)) {
          audio.currentTime = nextT;
          if (curEl) curEl.textContent = fmtSec(nextT);
        }
      });
      playBtn?.addEventListener('click', () => {
        if (audio.paused) audio.play().catch(() => {});
        else audio.pause();
      });
      this.overlayEl.querySelector('#btn-dh-aud-back')?.addEventListener('click', () => {
        audio.currentTime = Math.max(0, (audio.currentTime || 0) - 5);
      });
      this.overlayEl.querySelector('#btn-dh-aud-fwd')?.addEventListener('click', () => {
        const maxT = Number.isFinite(audio.duration) ? audio.duration : (audio.currentTime || 0) + 10;
        audio.currentTime = Math.min(maxT, (audio.currentTime || 0) + 10);
      });
    }

    this.overlayEl.querySelectorAll('[data-dh-rate]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audioRate = Number(btn.getAttribute('data-dh-rate') || 1.0);
        if (audio) audio.playbackRate = this.audioRate;
        this.overlayEl.querySelectorAll('[data-dh-rate]').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
      });
    });

    this.overlayEl.querySelector('#btn-dh-aud-rep-plus')?.addEventListener('click', () => {
      this.audioRepeats += 1;
      if (this.audioRepeats >= targetReps) {
        this.finishItem(item, { completedRepeats: this.audioRepeats, playbackRate: this.audioRate });
      } else {
        if (this.onItemDone) {
          this.onItemDone(getLocalDateKey(), item, { done: false, completedRepeats: this.audioRepeats, playbackRate: this.audioRate });
        }
        this.render();
      }
    });

    this.overlayEl.querySelector('#btn-dh-aud-finish')?.addEventListener('click', () => {
      this.audioRepeats = Math.max(this.audioRepeats, targetReps);
      this.finishItem(item, { completedRepeats: this.audioRepeats, playbackRate: this.audioRate });
    });
  }

  // --------------------------------------------------------------------------
  // 3) 看图写话 / 纸面拍照作业
  // --------------------------------------------------------------------------
  renderWritingBody(item) {
    const rev = this.wrReview;
    const itemDone = Boolean(this.getItemProg(item.id)?.done);
    return `
      <div class="dh-card cn-simple-split">
        <div class="cn-simple-art">
          ${this.wrImgUrl ? `<img src="${esc(this.wrImgUrl)}" alt="作业图片" style="width:100%;max-height:280px;object-fit:contain;border-radius:12px;border:2px solid rgba(128,216,255,0.4);" />` : `<div class="dh-audio-loading">写字本拍照作业</div>`}
          ${rev ? `<div class="cn-eval-card ${rev.pass ? 'is-pass' : 'is-retry'}" style="margin-top:10px;"><div class="cn-eval-head"><strong>${rev.pass ? '🎉 写得很棒！' : '💪 再润色一下吧！'}</strong><span class="cn-eval-score">${rev.score} 分</span></div><p class="cn-eval-praise">${esc(rev.praise || '')}</p></div>` : ''}
        </div>
        <div class="cn-simple-work">
          <div class="cn-simple-prompt">${esc(item.promptCn || '在本子上认真写完作业后拍照上传交卷！')}</div>
          ${Array.isArray(item.wordBank) && item.wordBank.length > 0 ? `<div class="cn-word-chips-box"><span class="cn-word-box-lbl">尽量用上：</span><div class="cn-word-chips-row">${item.wordBank.map((w) => `<span class="cn-static-word">${esc(w)}</span>`).join('')}</div></div>` : ''}
          <div class="cn-oral-actions">
            <button type="button" id="btn-dh-wr-cam" class="tool-btn primary-fire-btn" ${this.wrBusy ? 'disabled' : ''}>${this.wrBusy ? '🔍 识别批改中…' : this.wrPhotoUrls.length > 0 ? '📸 继续拍/加照片' : '📸 写好啦，拍本子交卷'}</button>
            <label class="tool-btn ww-upload-lbl">🖼️ 相册多选<input id="input-dh-wr-file" type="file" accept="image/*" multiple style="display:none;" /></label>
            ${this.wrPhotoUrls.length > 0 ? `<button type="button" id="btn-dh-wr-clear-photos" class="tool-btn clear-btn">🗑️ 清空</button>` : ''}
          </div>
          ${
            this.wrPhotoUrls.length > 0
              ? `<div class="multi-photo-strip" style="margin:4px 0 6px;">
                  ${this.wrPhotoUrls
                    .map(
                      (url, idx) => `
                      <div class="multi-photo-thumb">
                        <img src="${url}" alt="写话作业第 ${idx + 1} 张" />
                        <span class="multi-photo-idx">${idx + 1}</span>
                        <button type="button" class="multi-photo-del" data-dh-wr-del="${idx}" title="移除这张">×</button>
                      </div>`
                    )
                    .join('')}
                </div>`
              : ''
          }
          <textarea id="dh-wr-ta" class="ww-textarea" rows="4" placeholder="拍完照文字会出现在这里，检查错字后交卷批改…">${esc(this.wrText)}</textarea>
          <div class="cn-oral-actions">
            <button type="button" id="btn-dh-wr-submit" class="tool-btn primary-fire-btn" ${this.wrBusy ? 'disabled' : ''}>⚡ 请老师批改</button>
            ${(this.wrAttempts >= 2 || itemDone) ? `<button type="button" id="btn-dh-wr-ok" class="tool-btn" style="border-color:#00e676;color:#b9f6ca;">✅ ${itemDone ? '已完成' : '家人已检查过关'}</button>` : ''}
          </div>
        </div>
      </div>
    `;
  }

  bindWritingEvents(item) {
    const ta = this.overlayEl.querySelector('#dh-wr-ta');
    ta?.addEventListener('input', () => { this.wrText = ta.value; });

    const runReview = async () => {
      const txt = (ta?.value || this.wrText).trim();
      this.wrText = txt;
      if (!txt) return;
      this.wrBusy = true;
      this.render();
      const res = await reviewWritingWithAI({
        quest: {
          title: item.title || '今日学校写话',
          promptCn: item.promptCn || '',
          wordBank: Array.isArray(item.wordBank) ? item.wordBank : [],
          minChars: Number(item.minChars || 24),
          writingLevel: 'essay'
        },
        studentText: txt,
        pickedWords: Array.isArray(item.wordBank) ? item.wordBank : [],
        settings: this.getSettings()
      });
      this.wrBusy = false;
      this.wrAttempts += 1;
      this.wrReview = res;
      if (this.onWritingLogged) {
        this.onWritingLogged({
          questId: item.id,
          stageTag: '今日作业',
          title: item.title || '今日学校写话',
          level: 'essay',
          studentText: txt,
          score: Number(res.score || 0),
          pass: Boolean(res.pass),
          cnCount: txt.replace(/[^\u4e00-\u9fa5]/g, '').length,
          praise: res.praise || ''
        });
      }
      if (res.pass) {
        this.finishItem(item, { score: res.score, text: txt.slice(0, 300) });
      } else {
        this.render();
      }
    };

    const handlePhotos = async (dataUrls) => {
      const list = Array.isArray(dataUrls) ? dataUrls.filter(Boolean) : [dataUrls].filter(Boolean);
      if (list.length === 0) return;
      this.wrPhotoUrls = [...this.wrPhotoUrls, ...list];
      this.wrPhotoUrl = this.wrPhotoUrls[this.wrPhotoUrls.length - 1] || '';
      this.wrBusy = true;
      this.render();
      const texts = [];
      for (let i = 0; i < list.length; i += 1) {
        const ocr = await recognizePassageWithDeepSeek({ imageDataUrl: list[i], maxChars: 600, settings: this.getSettings() });
        if (ocr && ocr.ok && ocr.text && ocr.text.trim()) texts.push(ocr.text.trim());
      }
      this.wrBusy = false;
      if (texts.length > 0) {
        const cur = (this.wrText || '').trim();
        this.wrText = cur ? `${cur}\n${texts.join('\n')}` : texts.join('\n');
      }
      this.render();
    };

    this.overlayEl.querySelector('#btn-dh-wr-clear-photos')?.addEventListener('click', () => {
      this.wrPhotoUrls = [];
      this.wrPhotoUrl = '';
      this.render();
    });
    this.overlayEl.querySelectorAll('[data-dh-wr-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const di = Number(btn.getAttribute('data-dh-wr-del'));
        if (!Number.isNaN(di)) {
          this.wrPhotoUrls.splice(di, 1);
          this.wrPhotoUrl = this.wrPhotoUrls[this.wrPhotoUrls.length - 1] || '';
          this.render();
        }
      });
    });

    this.overlayEl.querySelector('#btn-dh-wr-cam')?.addEventListener('click', () => {
      openCameraCaptureModal({
        cropMode: 'landscape',
        title: '📸 拍下今日写话作业',
        guideText: '把本子平整放进框内拍清楚，写多页可连拍多张！',
        allowMultiple: true,
        onCapturedMany: handlePhotos
      });
    });
    this.overlayEl.querySelector('#input-dh-wr-file')?.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      if (files.length === 0) return;
      const urls = [];
      for (const f of files) {
        try {
          const proc = await preprocessPhotoForOcr(f, { cropMode: 'landscape', maxWidth: 1024, enhance: true });
          urls.push(proc.dataUrl);
        } catch (_err) {}
      }
      if (urls.length > 0) await handlePhotos(urls);
    });
    this.overlayEl.querySelector('#btn-dh-wr-submit')?.addEventListener('click', runReview);
    this.overlayEl.querySelector('#btn-dh-wr-ok')?.addEventListener('click', () => {
      this.finishItem(item, { score: this.wrReview?.score || 90, text: (this.wrText || '').slice(0, 300) });
    });
  }
}
