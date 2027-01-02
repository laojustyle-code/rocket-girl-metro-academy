// ============================================================================
// engine-bird-exam.js — 愤怒的小鸟 · 第 2 赛季期末特攻队考场引擎 (v68)
// 核心设计：
//   1. 模拟学校真实考场：做题全程绝不即时判错、绝不试答案
//   2. 基础口算/简单填空/选词：填完静默进入下一题（支持附草稿拍照）
//   3. 应用题/文字题/思维题/语文阅读理解：强制 4 步流
//      ① 原文按住拖动划重点（不判对错）→ ② 语音说思路（不判对错）
//      → ③ 手写算式/纸写多张拍照提交 → ④ 填最终答案 → 静默下一题
//   4. 交卷后集中批改 + 四象限分层订正：
//      - 答案对 + 关键字对 → 满分盖章
//      - 答案对 + 关键字错 → 告诉做对了，请重划关键字
//      - 答案错 + 关键字对 → 表扬抓准关键字，请核对算式重算
//      - 答案错 + 关键字错 → 亮出正确关键字，请带着重点重做
//   5. 仍不会做 → 点爸爸头像：自动读取已拍手写算式照片给出主要步骤与思路（严禁泄答案！）
//   6. 语文写字/阅读/写话严格禁用文字输入框，杜绝拼音输入法泄字
// ============================================================================

import { ASSET_PATHS } from './config.js?v=v56';
import { playSfx, stopVoice, isLikelyPalmTouch } from './asset-manager.js?v=v59';
import { preprocessPhotoForOcr } from './engine-writing-photo.js?v=v60';
import { uploadHomeworkMediaToCloudBase } from './cloudbase-bridge.js?v=v56';
import { recognizePassageWithDeepSeek, chatWithStudyTutor } from './api-deepseek.js?v=v61';
import {
  computeTrapSpans,
  evaluateTrapHighlight,
  isCoreHighlightChar
} from './engine-bird-rescue.js?v=v68';

let EXAM_PACK_CACHE = null;
const EXAM_ARCHIVE_KEY = 'rg_bird_exam_archives_v1';

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function loadBirdExamSeason2Pack() {
  if (EXAM_PACK_CACHE) return EXAM_PACK_CACHE;
  const resp = await fetch('data/bird_exam_season2.json?v=v68');
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  EXAM_PACK_CACHE = await resp.json();
  return EXAM_PACK_CACHE;
}

export function loadExamProgressMap() {
  try {
    const raw = window.localStorage.getItem(EXAM_ARCHIVE_KEY);
    const obj = raw ? JSON.parse(raw) : {};
    return obj && typeof obj === 'object' ? obj : {};
  } catch (_e) {
    return {};
  }
}

export function saveExamProgressMap(mapObj) {
  try {
    window.localStorage.setItem(EXAM_ARCHIVE_KEY, JSON.stringify(mapObj || {}));
  } catch (_e) {}
}

export function normalizeAnsToken(v) {
  let s = String(v ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/厘米/g, 'cm')
    .replace(/个|根|块|只|双|人|吨|米|段|颗|粒|元|本|朵|张|支|瓣/g, '');
  const cnMap = { '一': '1', '二': '2', '两': '2', '三': '3', '四': '4', '五': '5', '六': '6', '七': '7', '八': '8', '九': '9', '十': '10', '零': '0' };
  if (cnMap[s] !== undefined) s = cnMap[s];
  return s;
}

export function checkFieldValueOk(field = {}, rawVal = '') {
  const got = String(rawVal ?? '').trim();
  if (!got) return false;
  const candidates = [field.answer, ...(Array.isArray(field.accept) ? field.accept : [])].filter(
    (x) => x !== undefined && x !== null && String(x).trim() !== ''
  );
  const gotNorm = normalizeAnsToken(got);
  return candidates.some((cand) => {
    const cRaw = String(cand).trim().toLowerCase().replace(/\s+/g, '');
    if (got.toLowerCase().replace(/\s+/g, '') === cRaw) return true;
    return gotNorm && gotNorm === normalizeAnsToken(cand);
  });
}

export function gradeExamQuestion(q = {}, draft = {}) {
  const mode = q.mode || 'quick';
  const hasTrap = Boolean(q.trapWord);
  let keywordOk = true;
  let pickedTrapText = '';

  if (hasTrap) {
    const s = Number(draft.hlStart);
    const e = Number(draft.hlEnd);
    if (Number.isInteger(s) && Number.isInteger(e) && s >= 0 && e >= 0) {
      const res = evaluateTrapHighlight(q, s, e);
      keywordOk = res.status === 'match';
      pickedTrapText = res.pickedText || '';
    } else {
      keywordOk = false;
      pickedTrapText = '（未划出关键字）';
    }
  }

  let answerOk = true;
  const fieldResults = {};
  if (mode === 'photo_sheet' || (Array.isArray(q.fields) ? q.fields.length === 0 : true)) {
    // 纯纸写主观/阅读拍照题：提交至少 1 张清晰照片即视作完成，交卷后展示参考答案 + 孩子实拍图核对
    const photoCount = Array.isArray(draft.photos) ? draft.photos.length : 0;
    answerOk = photoCount > 0;
  } else {
    for (const f of q.fields || []) {
      const ok = checkFieldValueOk(f, draft.answers?.[f.key] ?? '');
      fieldResults[f.key] = ok;
      if (!ok) answerOk = false;
    }
  }

  let quadrant = 'both_ok';
  if (answerOk && keywordOk) quadrant = 'both_ok';
  else if (answerOk && !keywordOk) quadrant = 'ans_ok_kw_bad';
  else if (!answerOk && keywordOk) quadrant = 'ans_bad_kw_ok';
  else quadrant = 'both_bad';

  return {
    answerOk,
    keywordOk,
    pickedTrapText,
    fieldResults,
    quadrant,
    isPhotoOnly: mode === 'photo_sheet' || !(Array.isArray(q.fields) && q.fields.length > 0)
  };
}

function buildExamDataUrlFromBlob(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('读取照片失败'));
    reader.readAsDataURL(file);
  });
}

async function compressExamPhoto(file, enhanceGrid = true) {
  const rawDataUrl = await buildExamDataUrlFromBlob(file);
  try {
    const pre = await preprocessPhotoForOcr(rawDataUrl, {
      enhanceGrid,
      maxSide: 1200,
      quality: 0.72
    });
    if (pre && typeof pre === 'string' && pre.startsWith('data:')) return pre;
    if (pre && pre.dataUrl) return pre.dataUrl;
  } catch (_e) {}
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1100;
      let w = img.naturalWidth || img.width || 800;
      let h = img.naturalHeight || img.height || 600;
      if (w > maxDim || h > maxDim) {
        const sc = maxDim / Math.max(w, h);
        w = Math.round(w * sc);
        h = Math.round(h * sc);
      }
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      resolve(c.toDataURL('image/jpeg', 0.72));
    };
    img.onerror = () => resolve(rawDataUrl);
    img.src = rawDataUrl;
  });
}

export class BirdExamController {
  constructor({
    overlayEl,
    iseRecorder,
    getSettings,
    onArchiveUpdate,
    onExamRewardReady,
    onExitToMap,
    onToast
  } = {}) {
    this.overlayEl = overlayEl;
    this.iseRecorder = iseRecorder || null;
    this.getSettings = getSettings || (() => ({}));
    this.onArchiveUpdate = onArchiveUpdate || null;
    this.onExamRewardReady = onExamRewardReady || null;
    this.onExitToMap = onExitToMap || null;
    this.onToast = onToast || null;

    this.exam = null;
    this.phase = 'intro_video'; // 'intro_video' | 'taking' | 'review'
    this.qIdx = 0;
    this.deepStep = 1; // 1=划重点 2=说思路 3=拍照 4=填答案
    this.drafts = {}; // qId -> { hlStart, hlEnd, spokenText, photos:[{id, dataUrl, mediaItem, ocrText}], answers:{}, startedAt, elapsedSec, saved:false }
    this.hlTapAnchor = -1;
    this.grades = {}; // qId -> gradeResult
    this.fixedMap = {}; // qId -> boolean
    this.reviewIdx = 0;
    this.isRecording = false;
    this.browserRec = null;
    this.dadBusy = false;
    this.dadReplyMap = {}; // qId -> [{ ts, text, ocrSnippet }]
    this.dadPanelOpen = false;
    this.dadRecording = false;
    this.isUploadingPhoto = false;
    this.examStartTs = 0;
    this.activeFieldKey = '';
  }

  startExam(examObj, { skipVideo = false } = {}) {
    this.stopVoice();
    this.exam = examObj;
    this.qIdx = 0;
    this.deepStep = 1;
    this.drafts = {};
    this.grades = {};
    this.fixedMap = {};
    this.dadReplyMap = {};
    this.dadPanelOpen = false;
    this.reviewIdx = 0;
    this.examStartTs = Date.now();
    this.hlTapAnchor = -1;
    this.activeFieldKey = '';
    for (const q of examObj.questions || []) {
      this.drafts[q.id] = {
        hlStart: -1,
        hlEnd: -1,
        spokenText: '',
        photos: [],
        answers: {},
        startedAt: 0,
        elapsedSec: 0,
        saved: false
      };
    }
    if (!skipVideo && examObj.videoUrl) {
      this.phase = 'intro_video';
    } else {
      this.phase = 'taking';
      this.touchQuestionStart(examObj.questions?.[0]);
    }
    this.render();
  }

  stopVoice() {
    this.isRecording = false;
    this.dadRecording = false;
    try {
      stopVoice();
      this.iseRecorder?.stopStoryRecording?.();
    } catch (_e) {}
    if (this.browserRec) {
      try { this.browserRec.stop(); } catch (_e) {}
      this.browserRec = null;
    }
  }

  destroy() {
    this.stopVoice();
    const vid = document.getElementById('be-intro-video');
    if (vid) {
      try { vid.pause(); vid.removeAttribute('src'); vid.load(); } catch (_e) {}
    }
  }

  touchQuestionStart(q) {
    if (!q) return;
    const d = this.drafts[q.id];
    if (d && !d.startedAt) d.startedAt = Date.now();
  }

  commitElapsed(q) {
    if (!q) return;
    const d = this.drafts[q.id];
    if (d && d.startedAt) {
      d.elapsedSec += Math.max(1, Math.round((Date.now() - d.startedAt) / 1000));
      d.startedAt = Date.now();
    }
  }

  render() {
    if (!this.overlayEl || !this.exam) return;
    if (this.phase === 'intro_video') {
      this.renderIntroVideo();
      return;
    }
    if (this.phase === 'taking') {
      this.renderTakingView();
      return;
    }
    this.renderReviewView();
  }

  // --------------------------------------------------------------------------
  // 阶段 0：本关 40–50 秒纯英文字幕任务开场动画短片
  // --------------------------------------------------------------------------
  renderIntroVideo() {
    const ex = this.exam;
    this.overlayEl.innerHTML = `
      <div class="br-shell be-video-shell">
        <header class="br-topbar compact">
          <div class="br-brand">
            <button type="button" id="btn-be-back-map" class="br-btn back-btn">⬅ 返回关卡</button>
            <div>
              <h2>🎬 ${esc(ex.videoTitle || ex.title)}</h2>
              <small>${esc(ex.title)} · English Briefing (${esc(ex.videoDurationHint || '45s')}) · Watch & start your exam mission!</small>
            </div>
          </div>
          <div class="br-top-actions">
            <button type="button" id="btn-be-skip-video" class="br-btn eagle-btn">🚀 Start Exam Now ▶</button>
          </div>
        </header>
        <main class="be-video-stage">
          <video id="be-intro-video" class="be-intro-video" src="${esc(ex.videoUrl)}" controls playsinline autoplay></video>
          <div class="be-video-cta-bar">
            <span>🎧 Pure English Subtitles · Watch the birds & Eggy power up!</span>
            <button type="button" id="btn-be-enter-exam" class="br-btn primary">📝 Ready! Enter Exam Mission ▶</button>
          </div>
        </main>
      </div>
    `;
    const goTake = () => {
      this.destroy();
      this.phase = 'taking';
      this.touchQuestionStart(this.exam.questions?.[0]);
      this.render();
    };
    document.getElementById('btn-be-back-map')?.addEventListener('click', () => {
      this.destroy();
      this.onExitToMap?.();
    });
    document.getElementById('btn-be-skip-video')?.addEventListener('click', goTake);
    document.getElementById('btn-be-enter-exam')?.addEventListener('click', goTake);
    document.getElementById('be-intro-video')?.addEventListener('ended', () => {
      this.onToast?.('🎬 Briefing finished! Ready for your exam mission!', 1800);
      goTake();
    });
    document.getElementById('be-intro-video')?.addEventListener('error', () => {
      this.onToast?.('动画加载跳过，直接进入考场！', 1600);
      goTake();
    });
  }

  // --------------------------------------------------------------------------
  // 阶段 1：模拟考场静默作答（绝不即时判对错、绝不试答案）
  // --------------------------------------------------------------------------
  renderTakingView() {
    const ex = this.exam;
    const qs = ex.questions || [];
    const q = qs[this.qIdx] || qs[0];
    if (!q) return;
    const draft = this.drafts[q.id];
    const mode = q.mode || 'quick';
    const isDeep4 = mode === 'deep4';
    const isPhotoSheet = mode === 'photo_sheet';
    const isWordPick = mode === 'word_pick';
    const noKb = Boolean(q.noKeyboardInput || ex.noKeyboardInput || q.subject === 'cn');
    const savedCount = qs.filter((it) => this.drafts[it.id]?.saved).length;

    const navHtml = qs
      .map((it, i) => {
        const d = this.drafts[it.id];
        return `<button type="button" class="be-qnum-pill ${i === this.qIdx ? 'is-cur' : ''} ${d?.saved ? 'is-saved' : ''}" data-be-qidx="${i}">
          ${it.mode === 'deep4' ? '🔍' : ''}${esc(it.paperNo || String(i + 1))}
        </button>`;
      })
      .join('');

    const imgHtml = q.image
      ? `<div class="be-q-img-wrap"><img src="${esc(q.image)}" alt="${esc(q.title)}" class="be-q-img" /></div>`
      : '';

    let bodyHtml = '';
    if (isDeep4) {
      bodyHtml = this.renderDeep4BodyHtml(q, draft, noKb);
    } else if (isPhotoSheet) {
      bodyHtml = `
        <div class="be-card">
          <div class="be-card-head">
            <span class="be-step-badge">纸写拍照</span>
            <strong>✍️ 请在纸上/田字格工整书写，拍 1–4 张清晰照片提交（无输入法防泄字）</strong>
          </div>
          <p class="be-prompt-pre">${esc(q.storyPrompt)}</p>
          ${imgHtml}
          ${this.renderPhotoUploaderHtml(q, draft, '📷 拍下你写的作业（可连拍多张）')}
        </div>
      `;
    } else if (isWordPick) {
      bodyHtml = this.renderWordPickBodyHtml(q, draft);
    } else {
      bodyHtml = this.renderQuickMathBodyHtml(q, draft, imgHtml);
    }

    const canSave = this.canSaveQuestion(q, draft);
    const allSaved = savedCount >= qs.length;

    this.overlayEl.innerHTML = `
      <div class="br-shell be-exam-shell">
        <header class="br-topbar compact">
          <div class="br-brand">
            <button type="button" id="btn-be-back-map" class="br-btn back-btn">⬅ 离开考场</button>
            <div>
              <h2>📝 ${esc(ex.title)}（静默考场 · 已存 ${savedCount}/${qs.length} 题）</h2>
              <small>模拟学校考试规则：做题时不判对错！全部做完交卷后集中批改订正 → 解锁 3 分钟畅玩局！</small>
            </div>
          </div>
          <div class="br-top-actions">
            ${ex.videoUrl ? `<button type="button" id="btn-be-rewatch" class="br-btn">🎬 English Briefing</button>` : ''}
            <button type="button" id="btn-be-submit-exam" class="br-btn eagle-btn" ${savedCount > 0 ? '' : 'disabled'}>
              📬 ${allSaved ? '全部做完 · 交卷集中批改！' : `提前交卷批改 (${savedCount}/${qs.length})`}
            </button>
          </div>
        </header>

        <div class="be-qnum-bar">
          ${navHtml}
          <span class="be-mode-legend">🔍=完整4步深度题（划重点→说思路→拍算式→填答案）</span>
        </div>

        <main class="be-taking-main">
          <div class="be-q-meta">
            <span class="br-cat-pill">第 ${esc(q.paperNo)} 题 · ${isDeep4 ? '深度 4 步题（全程盲交）' : isPhotoSheet ? '纸面书写题' : isWordPick ? '点选填空题' : '基础直填题'}</span>
            <h3>${esc(q.title)}</h3>
          </div>
          ${bodyHtml}
          <div class="be-footer-nav">
            <button type="button" id="btn-be-prev-q" class="br-btn" ${this.qIdx === 0 ? 'disabled' : ''}>⬅ 上一题</button>
            <button type="button" id="btn-be-save-next" class="br-btn primary be-save-next-btn" ${canSave ? '' : 'disabled'}>
              ${this.qIdx + 1 >= qs.length ? '💾 保存本题 · 检查并交卷 📬' : '💾 保存本题 · 进入下一题 ▶'}
            </button>
          </div>
        </main>
      </div>
    `;

    this.bindTakingEvents(q, draft, noKb);
  }

  canSaveQuestion(q, draft) {
    if (!q || !draft) return false;
    const mode = q.mode || 'quick';
    if (mode === 'photo_sheet') {
      return Array.isArray(draft.photos) && draft.photos.length > 0;
    }
    if (mode === 'word_pick') {
      return (q.fields || []).every((f) => String(draft.answers?.[f.key] ?? '').trim() !== '');
    }
    if (mode === 'deep4') {
      const hasTrap = draft.hlStart >= 0 && draft.hlEnd >= 0;
      const hasSpeech = String(draft.spokenText || '').trim().length >= 2;
      const hasPhoto = Array.isArray(draft.photos) && draft.photos.length > 0;
      const hasAns =
        !Array.isArray(q.fields) || q.fields.length === 0
          ? true
          : q.fields.every((f) => String(draft.answers?.[f.key] ?? '').trim() !== '');
      return hasTrap && hasSpeech && hasPhoto && hasAns;
    }
    return (q.fields || []).every((f) => String(draft.answers?.[f.key] ?? '').trim() !== '');
  }

  renderQuickMathBodyHtml(q, draft, imgHtml) {
    const fieldsHtml = (q.fields || [])
      .map((f) => {
        const val = String(draft.answers?.[f.key] ?? '');
        const active = this.activeFieldKey === f.key || (!this.activeFieldKey && f === q.fields[0]);
        return `
          <label class="be-field-item ${active ? 'is-focus' : ''}" data-be-field-wrap="${esc(f.key)}">
            <span>${esc(f.label)}</span>
            <input
              type="text"
              inputmode="decimal"
              class="be-field-input"
              data-be-field="${esc(f.key)}"
              value="${esc(val)}"
              placeholder="填答案"
            />
            ${f.unit ? `<em>${esc(f.unit)}</em>` : ''}
          </label>
        `;
      })
      .join('');
    return `
      <div class="be-card">
        <p class="be-prompt-pre">${esc(q.storyPrompt)}</p>
        ${imgHtml}
        <div class="be-fields-grid">${fieldsHtml}</div>
        <div class="be-optional-photo">
          <small>📎 可选：也可以拍下你的草稿计算过程留给爸爸看（不强制）</small>
          ${this.renderPhotoUploaderHtml(q, draft, '📷 附草稿纸照片（可选）', true)}
        </div>
      </div>
    `;
  }

  renderWordPickBodyHtml(q, draft) {
    const fieldsHtml = (q.fields || [])
      .map((f) => {
        const opts = Array.isArray(f.choices) ? f.choices : Array.isArray(q.pickBank) ? q.pickBank : [];
        const picked = String(draft.answers?.[f.key] ?? '');
        return `
          <div class="be-pick-row">
            <span class="be-pick-label">${esc(f.label)}</span>
            <div class="be-pick-btns">
              ${opts
                .map(
                  (opt) => `<button type="button" class="be-pick-chip ${picked === opt ? 'is-picked' : ''}" data-be-pick-key="${esc(f.key)}" data-be-pick-val="${esc(opt)}">${esc(opt)}</button>`
                )
                .join('')}
            </div>
          </div>
        `;
      })
      .join('');
    return `
      <div class="be-card">
        <p class="be-prompt-pre">${esc(q.storyPrompt)}</p>
        <div class="be-pick-list">${fieldsHtml}</div>
      </div>
    `;
  }

  renderDeep4BodyHtml(q, draft, noKb) {
    const chars = Array.from(String(q.storyPrompt || ''));
    const hasHl = draft.hlStart >= 0 && draft.hlEnd >= 0;
    const lo = hasHl ? Math.min(draft.hlStart, draft.hlEnd) : -1;
    const hi = hasHl ? Math.max(draft.hlStart, draft.hlEnd) : -1;
    const hasSpeech = String(draft.spokenText || '').trim().length >= 2;
    const hasPhoto = Array.isArray(draft.photos) && draft.photos.length > 0;
    const hasFields = Array.isArray(q.fields) && q.fields.length > 0;
    const maxStep = hasFields ? 4 : 3;
    if (this.deepStep > maxStep) this.deepStep = maxStep;

    const tabs = [
      { n: 1, label: '① 划重点', done: hasHl },
      { n: 2, label: '② 说思路', done: hasSpeech },
      { n: 3, label: hasFields ? '③ 拍算式' : '③ 拍答卷', done: hasPhoto }
    ];
    if (hasFields) {
      tabs.push({
        n: 4,
        label: '④ 填答案',
        done: q.fields.every((f) => String(draft.answers?.[f.key] ?? '').trim() !== '')
      });
    }

    const tabsHtml = tabs
      .map((t) => {
        const locked =
          (t.n === 2 && !hasHl) ||
          (t.n === 3 && (!hasHl || !hasSpeech)) ||
          (t.n === 4 && (!hasHl || !hasSpeech || !hasPhoto));
        return `<button type="button" class="be-dstep-tab ${this.deepStep === t.n ? 'is-active' : ''} ${t.done ? 'is-done' : ''}" data-be-dstep="${t.n}" ${locked ? 'disabled' : ''}>${t.done ? '✅ ' : ''}${t.label}</button>`;
      })
      .join('');

    const imgHtml = q.image
      ? `<div class="be-q-img-wrap"><img src="${esc(q.image)}" alt="${esc(q.title)}" class="be-q-img" /></div>`
      : '';

    const promptInteractive = chars
      .map((ch, i) => {
        const cls = ['br-hl-ch'];
        if (hasHl && i >= lo && i <= hi) {
          cls.push('is-hl');
          if (i === lo) cls.push('is-hl-start');
          if (i === hi) cls.push('is-hl-end');
        }
        if (this.hlTapAnchor === i) cls.push('is-hl-anchor');
        return `<span class="${cls.join(' ')}" data-ch-idx="${i}">${esc(ch === '\n' ? '\n' : ch)}</span>`;
      })
      .join('');

    let stepPanel = '';
    if (this.deepStep === 1) {
      stepPanel = `
        <div class="be-card is-highlight">
          <div class="be-card-head">
            <span class="be-step-badge">第 1 步</span>
            <strong>🖍️ 按住拖动（或点头尾两字）划出题干里的关键信息（考场不判对错）</strong>
          </div>
          <p id="be-story-hl" class="br-story-text is-interactive be-hl-pre">${promptInteractive}</p>
          ${imgHtml}
          <div class="br-hl-action-bar">
            <div id="be-hl-preview" class="br-hl-preview">
              ${hasHl ? `🖍️ 已暂存重点：<strong>「${esc(chars.slice(lo, hi + 1).join('').trim())}」</strong>` : '请用手指或手写笔在上面题干直接划出关键点！'}
            </div>
            <div class="br-hl-btns">
              <button type="button" id="btn-be-hl-clear" class="br-hl-clear-btn" ${hasHl || this.hlTapAnchor >= 0 ? '' : 'disabled'}>🧹 重划</button>
              <button type="button" id="btn-be-step-next" class="br-hl-confirm-btn" ${hasHl ? '' : 'disabled'}>下一步：🎙️ 说思路 ▶</button>
            </div>
          </div>
        </div>
      `;
    } else if (this.deepStep === 2) {
      stepPanel = `
        <div class="be-card">
          <div class="be-card-head">
            <span class="be-step-badge">第 2 步</span>
            <strong>🎙️ 说说你的解题思路（只记录留档，不判断对错！）</strong>
          </div>
          <p class="be-mini-stem">${esc(q.storyPrompt)}</p>
          ${imgHtml}
          <div class="be-voice-row">
            <button type="button" id="btn-be-voice-rec" class="br-voice-mic-btn ${this.isRecording ? 'is-rec' : ''}">
              ${this.isRecording ? '⏹ 说完点我停止录音' : draft.spokenText ? '🎙️ 再补充说一段' : '🎙️ 点我大声说出答题思路'}
            </button>
            <button type="button" id="btn-be-step-next" class="br-hl-confirm-btn" ${hasSpeech ? '' : 'disabled'}>下一步：📷 拍算式 ▶</button>
          </div>
          ${
            noKb
              ? `<div class="be-spoken-preview">${hasSpeech ? `✅ 已记录你的语音思路（已隐去字形防泄字，共 ${draft.spokenText.length} 字）` : '🔒 语文题目已隐藏打字框与候选字形，请直接开口说！'}</div>`
              : `<textarea id="be-spoken-ta" class="br-voice-textarea" rows="3" maxlength="360" placeholder="这里会显示你的语音思路（也可手动补充一两句）…">${esc(draft.spokenText)}</textarea>`
          }
        </div>
      `;
    } else if (this.deepStep === 3) {
      stepPanel = `
        <div class="be-card">
          <div class="be-card-head">
            <span class="be-step-badge">第 3 步</span>
            <strong>📷 ${hasFields ? '在草稿本写出关键算式，拍照提交（支持多张！）' : '在纸上完成本题全部小题，拍照提交（支持多张！）'}</strong>
          </div>
          <p class="be-mini-stem">${esc(q.storyPrompt)}</p>
          ${imgHtml}
          ${this.renderPhotoUploaderHtml(q, draft, '📷 拍照或从相册多选（支持连拍多张）')}
          <div style="margin-top:10px;display:flex;justify-content:flex-end;">
            ${
              hasFields
                ? `<button type="button" id="btn-be-step-next" class="br-hl-confirm-btn" ${hasPhoto ? '' : 'disabled'}>下一步：✍️ 填最终答案 ▶</button>`
                : ''
            }
          </div>
        </div>
      `;
    } else {
      const fieldsHtml = (q.fields || [])
        .map((f) => {
          const val = String(draft.answers?.[f.key] ?? '');
          return `
            <label class="be-field-item">
              <span>${esc(f.label)}</span>
              <input
                type="text"
                inputmode="decimal"
                class="be-field-input"
                data-be-field="${esc(f.key)}"
                value="${esc(val)}"
                placeholder="填答案"
              />
              ${f.unit ? `<em>${esc(f.unit)}</em>` : ''}
            </label>
          `;
        })
        .join('');
      stepPanel = `
        <div class="be-card">
          <div class="be-card-head">
            <span class="be-step-badge">第 4 步</span>
            <strong>🧮 填写最终答案（提交后静默进下一题，交卷后统一批改！）</strong>
          </div>
          <p class="be-mini-stem">${esc(q.storyPrompt)}</p>
          ${imgHtml}
          <div class="be-fields-grid">${fieldsHtml}</div>
          <div class="be-summary-strip">
            <span>✅ 已划重点</span>
            <span>✅ 已说思路</span>
            <span>✅ 已拍 ${draft.photos.length} 张算式照</span>
          </div>
        </div>
      `;
    }

    return `
      <div class="be-deep-steps-bar">${tabsHtml}</div>
      ${stepPanel}
    `;
  }

  renderPhotoUploaderHtml(q, draft, btnLabel, optional = false) {
    const thumbsHtml = (draft.photos || [])
      .map(
        (ph, idx) => `
          <div class="be-photo-thumb">
            <img src="${ph.dataUrl}" alt="手写照片 ${idx + 1}" />
            <button type="button" class="be-photo-del" data-be-del-photo="${idx}" title="删除此张">✕</button>
            <span class="be-photo-sync">${ph.mediaItem?.chunkCount > 0 ? '☁️已传' : '📱本机'}</span>
          </div>
        `
      )
      .join('');

    return `
      <div class="be-photo-box ${optional ? 'is-opt' : ''}">
        <div class="be-photo-actions">
          <label class="be-photo-btn">
            ${this.isUploadingPhoto ? '⏳ 正在压缩去彩格…' : btnLabel}
            <input id="be-photo-cam-input" type="file" accept="image/*" capture="environment" multiple hidden />
          </label>
          <label class="be-photo-btn is-alt">
            🖼️ 相册多选
            <input id="be-photo-gal-input" type="file" accept="image/*" multiple hidden />
          </label>
          <span class="be-photo-cnt">已附 <strong>${(draft.photos || []).length}</strong> 张</span>
        </div>
        ${thumbsHtml ? `<div class="be-photo-grid">${thumbsHtml}</div>` : ''}
      </div>
    `;
  }

  bindTakingEvents(q, draft, noKb) {
    document.getElementById('btn-be-back-map')?.addEventListener('click', () => {
      this.commitElapsed(q);
      this.destroy();
      this.onExitToMap?.();
    });
    document.getElementById('btn-be-rewatch')?.addEventListener('click', () => {
      this.commitElapsed(q);
      this.stopVoice();
      this.phase = 'intro_video';
      this.render();
    });
    document.getElementById('btn-be-submit-exam')?.addEventListener('click', () => {
      this.commitElapsed(q);
      this.submitFullExam();
    });

    this.overlayEl.querySelectorAll('[data-be-qidx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextIdx = parseInt(btn.getAttribute('data-be-qidx') || '0', 10);
        this.commitElapsed(q);
        this.stopVoice();
        this.hlTapAnchor = -1;
        this.activeFieldKey = '';
        this.qIdx = Math.max(0, Math.min(this.exam.questions.length - 1, nextIdx));
        this.deepStep = 1;
        this.touchQuestionStart(this.exam.questions[this.qIdx]);
        this.render();
      });
    });

    document.getElementById('btn-be-prev-q')?.addEventListener('click', () => {
      if (this.qIdx <= 0) return;
      this.commitElapsed(q);
      this.stopVoice();
      this.hlTapAnchor = -1;
      this.activeFieldKey = '';
      this.qIdx -= 1;
      this.deepStep = 1;
      this.touchQuestionStart(this.exam.questions[this.qIdx]);
      this.render();
    });

    document.getElementById('btn-be-save-next')?.addEventListener('click', () => {
      if (!this.canSaveQuestion(q, draft)) return;
      this.commitElapsed(q);
      this.stopVoice();
      draft.saved = true;
      playSfx(ASSET_PATHS.sfx.snap, this.getSettings?.().sfxEnabled !== false);
      if (this.qIdx + 1 >= this.exam.questions.length) {
        this.submitFullExam();
      } else {
        this.qIdx += 1;
        this.deepStep = 1;
        this.hlTapAnchor = -1;
        this.activeFieldKey = '';
        this.touchQuestionStart(this.exam.questions[this.qIdx]);
        this.render();
      }
    });

    this.overlayEl.querySelectorAll('[data-be-dstep]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.stopVoice();
        this.deepStep = parseInt(btn.getAttribute('data-be-dstep') || '1', 10);
        this.render();
      });
    });

    document.getElementById('btn-be-step-next')?.addEventListener('click', () => {
      this.stopVoice();
      playSfx(ASSET_PATHS.sfx.snap, this.getSettings?.().sfxEnabled !== false);
      this.deepStep += 1;
      this.render();
    });

    // 划重点双模式指针交互（盲交不判对错）
    const hlEl = document.getElementById('be-story-hl');
    if (hlEl) {
      this.bindHighlightPointer(hlEl, q, draft, '#be-hl-preview', '#btn-be-hl-clear', '#btn-be-step-next');
    }
    document.getElementById('btn-be-hl-clear')?.addEventListener('click', () => {
      draft.hlStart = -1;
      draft.hlEnd = -1;
      this.hlTapAnchor = -1;
      this.syncHlDom(q, draft, '#be-story-hl', '#be-hl-preview', '#btn-be-hl-clear', '#btn-be-step-next');
    });

    // 语音说思路
    document.getElementById('btn-be-voice-rec')?.addEventListener('click', () => {
      this.toggleSpeechRecord(q, draft);
    });
    document.getElementById('be-spoken-ta')?.addEventListener('input', (e) => {
      draft.spokenText = String(e.target.value || '');
      const nextBtn = document.getElementById('btn-be-step-next');
      if (nextBtn) nextBtn.disabled = draft.spokenText.trim().length < 2;
    });

    // 点选词卡/多音字
    this.overlayEl.querySelectorAll('[data-be-pick-key]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = btn.getAttribute('data-be-pick-key');
        const v = btn.getAttribute('data-be-pick-val');
        if (!k) return;
        draft.answers[k] = v;
        playSfx(ASSET_PATHS.sfx.snap, this.getSettings?.().sfxEnabled !== false);
        this.render();
      });
    });

    // 填空输入框
    this.overlayEl.querySelectorAll('[data-be-field]').forEach((inp) => {
      inp.addEventListener('focus', () => {
        this.activeFieldKey = inp.getAttribute('data-be-field') || '';
      });
      inp.addEventListener('input', () => {
        const k = inp.getAttribute('data-be-field');
        if (!k) return;
        draft.answers[k] = inp.value;
        const saveBtn = document.getElementById('btn-be-save-next');
        if (saveBtn) saveBtn.disabled = !this.canSaveQuestion(q, draft);
      });
    });

    // 多张拍照与相册多选
    const handleFiles = async (fileList) => {
      const files = Array.from(fileList || []).filter((f) => f && /^image\//.test(f.type || 'image/jpeg'));
      if (!files.length) return;
      this.isUploadingPhoto = true;
      this.render();
      for (const file of files.slice(0, 6)) {
        try {
          const dataUrl = await compressExamPhoto(file, true);
          const photoObj = {
            id: `ep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            dataUrl,
            mediaItem: null,
            ocrText: ''
          };
          draft.photos.push(photoObj);
          // 异步静默同步到腾讯云现有媒体分片存储，绝不卡死做题！
          uploadHomeworkMediaToCloudBase(dataUrl, {
            kind: 'image',
            settings: this.getSettings()
          })
            .then((res) => {
              if (res && res.mediaId) {
                photoObj.mediaItem = {
                  mediaId: res.mediaId,
                  chunkCount: Number(res.chunkCount || 0),
                  mimeType: res.mimeType || 'image/jpeg'
                };
                if (this.phase === 'taking' && this.exam?.questions?.[this.qIdx]?.id === q.id) {
                  this.render();
                }
              }
            })
            .catch(() => {});
        } catch (_e) {}
      }
      this.isUploadingPhoto = false;
      playSfx(ASSET_PATHS.sfx.snap, this.getSettings?.().sfxEnabled !== false);
      this.onToast?.(`📷 已保存 ${draft.photos.length} 张手写照片！`, 1500);
      this.render();
    };
    document.getElementById('be-photo-cam-input')?.addEventListener('change', (e) => handleFiles(e.target.files));
    document.getElementById('be-photo-gal-input')?.addEventListener('change', (e) => handleFiles(e.target.files));
    this.overlayEl.querySelectorAll('[data-be-del-photo]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.getAttribute('data-be-del-photo') || '-1', 10);
        if (idx >= 0) draft.photos.splice(idx, 1);
        this.render();
      });
    });

    if (noKb && this.deepStep === 2) {
      // 语文绝不聚焦任何输入法
    }
  }

  findCharIdx(storyEl, clientX, clientY) {
    const direct = document.elementFromPoint(clientX, clientY)?.closest?.('.br-hl-ch');
    if (direct && storyEl.contains(direct)) {
      const n = parseInt(direct.getAttribute('data-ch-idx') || '-1', 10);
      if (n >= 0) return n;
    }
    const spans = storyEl.querySelectorAll('.br-hl-ch');
    let bestRow = -1;
    let bestRowD = Infinity;
    let bestAny = -1;
    let bestAnyD = Infinity;
    for (let i = 0; i < spans.length; i++) {
      const r = spans[i].getBoundingClientRect();
      if (!r.width && !r.height) continue;
      const cx = (r.left + r.right) / 2;
      const cy = (r.top + r.bottom) / 2;
      const dx = Math.abs(clientX - cx);
      const dy = Math.abs(clientY - cy);
      if (clientY >= r.top - 10 && clientY <= r.bottom + 10 && dx < bestRowD) {
        bestRowD = dx;
        bestRow = parseInt(spans[i].getAttribute('data-ch-idx') || '-1', 10);
      }
      const d = Math.hypot(dx, dy);
      if (d < bestAnyD) {
        bestAnyD = d;
        bestAny = parseInt(spans[i].getAttribute('data-ch-idx') || '-1', 10);
      }
    }
    return bestRow >= 0 ? bestRow : bestAnyD <= 36 ? bestAny : -1;
  }

  syncHlDom(q, draft, storySel, previewSel, clearSel, nextSel) {
    const storyEl = this.overlayEl.querySelector(storySel);
    if (!storyEl) return;
    const chars = Array.from(String(q.storyPrompt || ''));
    const hasHl = draft.hlStart >= 0 && draft.hlEnd >= 0;
    const lo = hasHl ? Math.min(draft.hlStart, draft.hlEnd) : -1;
    const hi = hasHl ? Math.max(draft.hlStart, draft.hlEnd) : -1;
    storyEl.querySelectorAll('.br-hl-ch').forEach((el) => {
      const i = parseInt(el.getAttribute('data-ch-idx') || '-1', 10);
      const inHl = hasHl && i >= lo && i <= hi;
      el.classList.toggle('is-hl', inHl);
      el.classList.toggle('is-hl-start', inHl && i === lo);
      el.classList.toggle('is-hl-end', inHl && i === hi);
      el.classList.toggle('is-hl-anchor', this.hlTapAnchor === i);
    });
    const pv = this.overlayEl.querySelector(previewSel);
    if (pv) {
      if (hasHl) {
        pv.innerHTML = `🖍️ 已暂存重点：<strong>「${esc(chars.slice(lo, hi + 1).join('').trim())}」</strong>`;
      } else if (this.hlTapAnchor >= 0) {
        pv.innerHTML = `🖍️ 已点起点「<strong>${esc(chars[this.hlTapAnchor] || '')}</strong>」，拖动或再点结尾字！`;
      } else {
        pv.textContent = '请用手指或手写笔在上面题干直接划出关键点！';
      }
    }
    const clr = this.overlayEl.querySelector(clearSel);
    if (clr) clr.disabled = !(hasHl || this.hlTapAnchor >= 0);
    const nxt = this.overlayEl.querySelector(nextSel);
    if (nxt) {
      let coreCnt = 0;
      if (hasHl) {
        for (let i = lo; i <= hi; i++) {
          if (isCoreHighlightChar(chars[i])) coreCnt += 1;
        }
      }
      nxt.disabled = !hasHl || coreCnt < 1;
    }
  }

  bindHighlightPointer(storyEl, q, draft, previewSel, clearSel, nextSel) {
    let dragging = false;
    let startIdx = -1;
    let moved = false;
    const storySel = `#${storyEl.id}`;
    storyEl.addEventListener('pointerdown', (e) => {
      if (isLikelyPalmTouch(e)) return;
      const idx = this.findCharIdx(storyEl, e.clientX, e.clientY);
      if (idx < 0) return;
      e.preventDefault();
      dragging = true;
      startIdx = idx;
      moved = false;
      try { storyEl.setPointerCapture(e.pointerId); } catch (_e) {}
      if (this.hlTapAnchor < 0) {
        draft.hlStart = idx;
        draft.hlEnd = idx;
        this.syncHlDom(q, draft, storySel, previewSel, clearSel, nextSel);
      }
    });
    storyEl.addEventListener('pointermove', (e) => {
      if (!dragging || isLikelyPalmTouch(e)) return;
      const idx = this.findCharIdx(storyEl, e.clientX, e.clientY);
      if (idx < 0 || idx === startIdx) return;
      moved = true;
      this.hlTapAnchor = -1;
      draft.hlStart = Math.min(startIdx, idx);
      draft.hlEnd = Math.max(startIdx, idx);
      this.syncHlDom(q, draft, storySel, previewSel, clearSel, nextSel);
    });
    const endPtr = (e) => {
      if (!dragging) return;
      dragging = false;
      try { storyEl.releasePointerCapture(e.pointerId); } catch (_e) {}
      if (!moved) {
        if (this.hlTapAnchor < 0) {
          this.hlTapAnchor = startIdx;
          draft.hlStart = -1;
          draft.hlEnd = -1;
        } else {
          draft.hlStart = Math.min(this.hlTapAnchor, startIdx);
          draft.hlEnd = Math.max(this.hlTapAnchor, startIdx);
          this.hlTapAnchor = -1;
          playSfx(ASSET_PATHS.sfx.snap, this.getSettings?.().sfxEnabled !== false);
        }
      } else {
        playSfx(ASSET_PATHS.sfx.snap, this.getSettings?.().sfxEnabled !== false);
      }
      this.syncHlDom(q, draft, storySel, previewSel, clearSel, nextSel);
    };
    storyEl.addEventListener('pointerup', endPtr);
    storyEl.addEventListener('pointercancel', endPtr);
  }

  async toggleSpeechRecord(q, draft) {
    if (this.isRecording) {
      this.stopVoice();
      this.render();
      return;
    }
    stopVoice();
    this.isRecording = true;
    this.render();
    if (this.iseRecorder && typeof this.iseRecorder.startStoryRecording === 'function') {
      try {
        await this.iseRecorder.startStoryRecording({
          settings: this.getSettings(),
          lang: 'zh_cn',
          onTranscript: (txt) => {
            if (!txt) return;
            draft.spokenText = String(txt).trim();
            const ta = document.getElementById('be-spoken-ta');
            if (ta) ta.value = draft.spokenText;
          },
          onComplete: ({ transcript }) => {
            this.isRecording = false;
            if (transcript) draft.spokenText = String(transcript).trim();
            if (this.phase === 'taking') this.render();
          }
        });
        return;
      } catch (_e) {}
    }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      this.isRecording = false;
      this.onToast?.('当前浏览器暂不支持麦克风识别，可直接点击补充说明！', 2200);
      this.render();
      return;
    }
    try {
      const rec = new SR();
      rec.lang = 'zh-CN';
      rec.interimResults = true;
      rec.continuous = false;
      this.browserRec = rec;
      rec.onresult = (ev) => {
        let m = '';
        for (let i = 0; i < ev.results.length; i++) m += ev.results[i][0]?.transcript || '';
        if (m.trim()) draft.spokenText = m.trim();
      };
      rec.onend = () => {
        this.isRecording = false;
        this.browserRec = null;
        if (this.phase === 'taking') this.render();
      };
      rec.onerror = () => {
        this.isRecording = false;
        this.browserRec = null;
        if (this.phase === 'taking') this.render();
      };
      rec.start();
    } catch (_e) {
      this.isRecording = false;
      this.render();
    }
  }

  // --------------------------------------------------------------------------
  // 阶段 2：交卷秒判 + 四象限集中批改订正台 + 爸爸看图不泄答案点拨
  // --------------------------------------------------------------------------
  submitFullExam() {
    this.stopVoice();
    this.grades = {};
    this.fixedMap = {};
    const nowIso = new Date().toISOString();
    const qs = this.exam.questions || [];

    for (const q of qs) {
      const d = this.drafts[q.id];
      const g = gradeExamQuestion(q, d);
      this.grades[q.id] = g;
      if (g.quadrant === 'both_ok') this.fixedMap[q.id] = true;

      // 将首次交卷全过程快照永久记录至家长端学情档案！
      const archive = {
        examId: this.exam.id,
        examTitle: this.exam.title,
        subject: q.subject || this.exam.subject,
        questTitle: q.title,
        storyPrompt: q.storyPrompt,
        image: q.image || '',
        mode: q.mode || 'quick',
        submittedAt: nowIso,
        updatedAt: nowIso,
        elapsedSec: Number(d.elapsedSec || 0),
        initialTrapPicked: g.pickedTrapText || '',
        initialKeywordOk: Boolean(g.keywordOk),
        spokenText: String(d.spokenText || ''),
        initialAnswers: { ...(d.answers || {}) },
        initialAnswerOk: Boolean(g.answerOk),
        quadrant: g.quadrant,
        photoMediaItems: (d.photos || []).map((ph) => ({
          id: ph.id,
          mediaId: ph.mediaItem?.mediaId || '',
          chunkCount: Number(ph.mediaItem?.chunkCount || 0),
          mimeType: ph.mediaItem?.mimeType || 'image/jpeg'
        })),
        dadTips: [],
        revisions: []
      };
      this.onArchiveUpdate?.({
        exam: this.exam,
        quest: q,
        archive,
        isInitialSubmit: true,
        isCorrect: g.quadrant === 'both_ok',
        wrongDetail:
          g.quadrant === 'both_ok'
            ? ''
            : g.quadrant === 'ans_ok_kw_bad'
            ? `初作答对但关键字误划「${g.pickedTrapText}」`
            : g.quadrant === 'ans_bad_kw_ok'
            ? `关键字划对但答案有误`
            : `答案与关键字均需订正（误划「${g.pickedTrapText}」）`
      });
    }

    const firstNeedFix = qs.findIndex((it) => !this.fixedMap[it.id]);
    this.reviewIdx = firstNeedFix >= 0 ? firstNeedFix : 0;
    this.phase = 'review';
    this.dadPanelOpen = false;
    playSfx(ASSET_PATHS.sfx.ding, this.getSettings?.().sfxEnabled !== false);
    this.render();
  }

  renderReviewView() {
    const ex = this.exam;
    const qs = ex.questions || [];
    const total = qs.length;
    const fixedCnt = qs.filter((q) => this.fixedMap[q.id]).length;
    const firstTryPerfectCnt = qs.filter((q) => this.grades[q.id]?.quadrant === 'both_ok').length;
    const allCleared = fixedCnt >= total;
    const q = qs[this.reviewIdx] || qs[0];
    const g = this.grades[q.id] || {};
    const d = this.drafts[q.id] || {};
    const isFixed = Boolean(this.fixedMap[q.id]);

    const chipsHtml = qs
      .map((it, i) => {
        const gr = this.grades[it.id];
        const fx = Boolean(this.fixedMap[it.id]);
        const cls = fx ? 'is-ok' : gr?.quadrant === 'ans_ok_kw_bad' ? 'is-warn' : 'is-bad';
        return `<button type="button" class="be-rev-chip ${cls} ${i === this.reviewIdx ? 'is-cur' : ''}" data-be-ridx="${i}">
          ${fx ? '✅' : gr?.quadrant === 'ans_ok_kw_bad' ? '🖍️' : '❌'}${esc(it.paperNo || String(i + 1))}
        </button>`;
      })
      .join('');

    const quadBanner = isFixed
      ? `<div class="be-quad-banner is-ok">🏆 本题已完美过关！（首次${g.quadrant === 'both_ok' ? '全对' : '经订正掌握'}）</div>`
      : g.quadrant === 'ans_ok_kw_bad'
      ? `<div class="be-quad-banner is-warn">🎉 <strong>题目算对啦！</strong>但是你刚才划的关键字没选对哦（你划了「${esc(g.pickedTrapText)}」），请在下面重新划出真正的重点！</div>`
      : g.quadrant === 'ans_bad_kw_ok'
      ? `<div class="be-quad-banner is-mid">👏 <strong>火眼金睛，关键字抓得很准！</strong>只是算式或计算出了小岔子，请检查草稿重新算一次！</div>`
      : `<div class="be-quad-banner is-bad">💡 <strong>答案和关键字都偏啦！</strong>我已用绿金高亮标出真正的关键字，请你带着重点重新思考再做一次！</div>`;

    let fixBodyHtml = '';
    if (isFixed) {
      fixBodyHtml = `
        <div class="be-fixed-card">
          <p class="be-prompt-pre">${this.buildSolvedPromptHtml(q)}</p>
          ${q.image ? `<div class="be-q-img-wrap"><img src="${esc(q.image)}" class="be-q-img" /></div>` : ''}
          <div class="be-explain-box">✅ <strong>标准答案与解析：</strong>${esc(q.refAnswer || (q.fields || []).map((f) => `${f.label} ${f.answer}${f.unit || ''}`).join('；'))}<br/>${esc(q.explanation || '')}</div>
        </div>
      `;
    } else if (g.isPhotoOnly) {
      const photosHtml = (d.photos || [])
        .map((ph) => `<img src="${ph.dataUrl}" class="be-rev-photo" alt="实拍作业" />`)
        .join('');
      fixBodyHtml = `
        <div class="be-card">
          <p class="be-prompt-pre">${this.buildSolvedPromptHtml(q)}</p>
          ${q.image ? `<div class="be-q-img-wrap"><img src="${esc(q.image)}" class="be-q-img" /></div>` : ''}
          <div class="be-rev-photo-row">${photosHtml || '<span>（未拍照片）</span>'}</div>
          <div class="be-explain-box">📖 <strong>对照参考答案自检：</strong>${esc(q.refAnswer || '')}<br/><small>${esc(q.explanation || '')}</small></div>
          <button type="button" id="btn-be-confirm-photo-fix" class="br-btn primary" style="margin-top:10px;">✅ 我已认真对照核对订正完！</button>
        </div>
      `;
    } else if (g.quadrant === 'ans_ok_kw_bad') {
      const chars = Array.from(String(q.storyPrompt || ''));
      const hasHl = d.hlStart >= 0 && d.hlEnd >= 0;
      const lo = hasHl ? Math.min(d.hlStart, d.hlEnd) : -1;
      const hi = hasHl ? Math.max(d.hlStart, d.hlEnd) : -1;
      const spansHtml = chars
        .map((ch, i) => {
          const cls = ['br-hl-ch'];
          if (hasHl && i >= lo && i <= hi) cls.push('is-hl');
          return `<span class="${cls.join(' ')}" data-ch-idx="${i}">${esc(ch)}</span>`;
        })
        .join('');
      fixBodyHtml = `
        <div class="be-card is-highlight">
          <p id="be-rev-hl" class="br-story-text is-interactive be-hl-pre">${spansHtml}</p>
          <div class="br-hl-action-bar">
            <div id="be-rev-hl-pv" class="br-hl-preview">重新划出题干里最容易算错的关键点！</div>
            <div class="br-hl-btns">
              <button type="button" id="btn-be-rev-hl-clr" class="br-hl-clear-btn">🧹 重划</button>
              <button type="button" id="btn-be-rev-hl-ok" class="br-hl-confirm-btn">🔍 确认重划</button>
            </div>
          </div>
        </div>
      `;
    } else {
      // ans_bad_kw_ok 或 both_bad（both_bad 已高亮真正关键字！）
      const fieldsHtml = (q.fields || [])
        .map((f) => {
          const val = String(d.answers?.[f.key] ?? '');
          const isFieldOk = g.fieldResults?.[f.key];
          if (Array.isArray(f.choices) || Array.isArray(q.pickBank)) {
            const opts = Array.isArray(f.choices) ? f.choices : q.pickBank;
            return `
              <div class="be-pick-row ${isFieldOk ? 'is-ok-field' : 'is-bad-field'}">
                <span class="be-pick-label">${isFieldOk ? '✅' : '❌'} ${esc(f.label)}</span>
                <div class="be-pick-btns">
                  ${opts
                    .map(
                      (opt) => `<button type="button" class="be-pick-chip ${val === opt ? 'is-picked' : ''}" data-be-rev-pick-k="${esc(f.key)}" data-be-rev-pick-v="${esc(opt)}">${esc(opt)}</button>`
                    )
                    .join('')}
                </div>
              </div>
            `;
          }
          return `
            <label class="be-field-item ${isFieldOk ? 'is-ok-field' : 'is-bad-field'}">
              <span>${isFieldOk ? '✅' : '❌'} ${esc(f.label)}</span>
              <input type="text" inputmode="decimal" class="be-field-input" data-be-rev-field="${esc(f.key)}" value="${esc(val)}" />
              ${f.unit ? `<em>${esc(f.unit)}</em>` : ''}
            </label>
          `;
        })
        .join('');

      fixBodyHtml = `
        <div class="be-card">
          <p class="be-prompt-pre">${g.quadrant === 'both_bad' ? this.buildSolvedPromptHtml(q) : esc(q.storyPrompt)}</p>
          ${q.image ? `<div class="be-q-img-wrap"><img src="${esc(q.image)}" class="be-q-img" /></div>` : ''}
          ${d.photos?.length ? `<div class="be-rev-photo-row">${d.photos.map((p) => `<img src="${p.dataUrl}" class="be-rev-photo" alt="我的算式" />`).join('')}</div>` : ''}
          <div class="be-fields-grid">${fieldsHtml}</div>
          <div style="margin-top:10px;display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap;">
            <button type="button" id="btn-be-rev-submit" class="br-btn primary">🔄 重新提交订正！</button>
          </div>
        </div>
      `;
    }

    const dadTipsHtml = (this.dadReplyMap[q.id] || [])
      .map(
        (tip) => `
          <div class="be-dad-bubble">
            <strong>👨‍👦 爸爸思路点拨（绝不说答案）：</strong>
            <p>${esc(tip.text)}</p>
          </div>
        `
      )
      .join('');

    this.overlayEl.innerHTML = `
      <div class="br-shell be-exam-shell">
        <header class="br-topbar compact">
          <div class="br-brand">
            <button type="button" id="btn-be-back-map" class="br-btn back-btn">⬅ 返回关卡</button>
            <div>
              <h2>📊 集中批改与订正台 · ${esc(ex.title)}（已过 ${fixedCnt}/${total} · 首次全对 ${firstTryPerfectCnt}/${total}）</h2>
              <small>全过程与手写照片已同步至家长端！全部订正清零，立刻解锁 3 分钟愤怒的小鸟 + 蛋仔畅玩局！</small>
            </div>
          </div>
          <div class="br-top-actions">
            ${
              allCleared
                ? `<button type="button" id="btn-be-go-reward" class="br-btn eagle-btn">🎉 解锁 3 分钟畅玩局 ▶</button>`
                : ''
            }
          </div>
        </header>

        <div class="be-qnum-bar">${chipsHtml}</div>

        <main class="be-taking-main">
          ${allCleared ? `<div class="be-all-clear-cta">🏆 全部订正清零！首次全对 <strong>${firstTryPerfectCnt}/${total}</strong> 题！<button type="button" id="btn-be-go-reward-2" class="br-btn primary">🚀 立刻开玩 3 分钟小鸟 + 蛋仔大轰炸！▶</button></div>` : ''}
          ${quadBanner}
          ${fixBodyHtml}

          <div class="be-dad-section">
            <button type="button" id="btn-be-ask-dad" class="be-dad-avatar-btn" ${this.dadBusy ? 'disabled' : ''}>
              <img src="assets/img/mayor_call.webp" alt="爸爸头像" />
              <span>${this.dadBusy ? '👨‍👦 爸爸正在看你的算式照片思考…' : '👨‍👦 还是不会做？点爸爸头像讲思路（只讲步骤不说答案！）'}</span>
            </button>
            ${dadTipsHtml}
          </div>
        </main>
      </div>
    `;

    this.bindReviewEvents(q, g, d);
  }

  buildSolvedPromptHtml(q) {
    let html = esc(q.storyPrompt || '');
    if (q.trapWord) {
      for (const part of String(q.trapWord).split('……')) {
        if (!part) continue;
        html = html.replace(esc(part), `<mark class="br-trap-mark">🔍 ${esc(part)}</mark>`);
      }
    }
    return html;
  }

  bindReviewEvents(q, g, d) {
    document.getElementById('btn-be-back-map')?.addEventListener('click', () => {
      this.destroy();
      this.onExitToMap?.();
    });
    const goReward = () => {
      this.destroy();
      const qs = this.exam.questions || [];
      const firstPerfect = qs.filter((it) => this.grades[it.id]?.quadrant === 'both_ok').length;
      const map = loadExamProgressMap();
      map[this.exam.id] = {
        cleared: true,
        firstPerfect,
        total: qs.length,
        clearedAt: Date.now()
      };
      saveExamProgressMap(map);
      this.onExamRewardReady?.({
        exam: this.exam,
        firstPerfect,
        total: qs.length,
        rate: qs.length ? firstPerfect / qs.length : 1
      });
    };
    document.getElementById('btn-be-go-reward')?.addEventListener('click', goReward);
    document.getElementById('btn-be-go-reward-2')?.addEventListener('click', goReward);

    this.overlayEl.querySelectorAll('[data-be-ridx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.reviewIdx = parseInt(btn.getAttribute('data-be-ridx') || '0', 10);
        this.hlTapAnchor = -1;
        this.render();
      });
    });

    document.getElementById('btn-be-confirm-photo-fix')?.addEventListener('click', () => {
      this.fixedMap[q.id] = true;
      this.recordRevision(q, '核对纸写参考答案并确认订正', true);
      playSfx(ASSET_PATHS.sfx.ding, this.getSettings?.().sfxEnabled !== false);
      this.advanceToNextUnfixed();
      this.render();
    });

    // 仅关键字错：重新划重点
    const revHlEl = document.getElementById('be-rev-hl');
    if (revHlEl) {
      this.bindHighlightPointer(revHlEl, q, d, '#be-rev-hl-pv', '#btn-be-rev-hl-clr', '#btn-be-rev-hl-ok');
    }
    document.getElementById('btn-be-rev-hl-clr')?.addEventListener('click', () => {
      d.hlStart = -1;
      d.hlEnd = -1;
      this.hlTapAnchor = -1;
      this.syncHlDom(q, d, '#be-rev-hl', '#be-rev-hl-pv', '#btn-be-rev-hl-clr', '#btn-be-rev-hl-ok');
    });
    document.getElementById('btn-be-rev-hl-ok')?.addEventListener('click', () => {
      if (d.hlStart < 0 || d.hlEnd < 0) return;
      const res = evaluateTrapHighlight(q, d.hlStart, d.hlEnd);
      if (res.status === 'match') {
        this.fixedMap[q.id] = true;
        this.recordRevision(q, `重划关键字成功：「${res.pickedText}」`, true);
        playSfx(ASSET_PATHS.sfx.ding, this.getSettings?.().sfxEnabled !== false);
        this.onToast?.('🎯 关键字划准啦！本题过关！', 1800);
        this.advanceToNextUnfixed();
      } else {
        this.recordRevision(q, `重划关键字仍偏：「${res.pickedText}」`, false);
        playSfx(ASSET_PATHS.sfx.bounce, this.getSettings?.().sfxEnabled !== false);
        this.onToast?.(res.message || '再找找最容易算错的条件哦！', 2200);
      }
      this.render();
    });

    // 答案订正输入框/词卡
    this.overlayEl.querySelectorAll('[data-be-rev-field]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const k = inp.getAttribute('data-be-rev-field');
        if (k) d.answers[k] = inp.value;
      });
    });
    this.overlayEl.querySelectorAll('[data-be-rev-pick-k]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const k = btn.getAttribute('data-be-rev-pick-k');
        const v = btn.getAttribute('data-be-rev-pick-v');
        if (k) d.answers[k] = v;
        this.render();
      });
    });
    document.getElementById('btn-be-rev-submit')?.addEventListener('click', () => {
      const nextG = gradeExamQuestion(q, d);
      g.answerOk = nextG.answerOk;
      g.fieldResults = nextG.fieldResults;
      const ansSummary = (q.fields || []).map((f) => `${f.label}=${d.answers?.[f.key] ?? ''}`).join('，');
      if (nextG.answerOk) {
        this.fixedMap[q.id] = true;
        this.recordRevision(q, `订正答对：${ansSummary}`, true);
        playSfx(ASSET_PATHS.sfx.ding, this.getSettings?.().sfxEnabled !== false);
        this.onToast?.('🎉 订正成功！太棒啦！', 1800);
        this.advanceToNextUnfixed();
      } else {
        this.recordRevision(q, `订正仍错：${ansSummary}`, false);
        playSfx(ASSET_PATHS.sfx.bounce, this.getSettings?.().sfxEnabled !== false);
        this.onToast?.('还有一点小偏差哦，不会可以点下方爸爸头像讲主要步骤！', 2400);
      }
      this.render();
    });

    // 爸爸头像：读取算式照片 + 严格禁泄答案思路引导
    document.getElementById('btn-be-ask-dad')?.addEventListener('click', () => {
      this.askDadNoSpoiler(q, d, g);
    });
  }

  advanceToNextUnfixed() {
    const qs = this.exam.questions || [];
    const nextIdx = qs.findIndex((it, i) => i > this.reviewIdx && !this.fixedMap[it.id]);
    if (nextIdx >= 0) {
      this.reviewIdx = nextIdx;
      return;
    }
    const anyIdx = qs.findIndex((it) => !this.fixedMap[it.id]);
    if (anyIdx >= 0) this.reviewIdx = anyIdx;
  }

  recordRevision(q, note, ok) {
    this.onArchiveUpdate?.({
      exam: this.exam,
      quest: q,
      revision: {
        ts: new Date().toISOString(),
        note,
        ok: Boolean(ok),
        usedDadTip: Boolean((this.dadReplyMap[q.id] || []).length > 0)
      }
    });
  }

  async askDadNoSpoiler(q, d, g) {
    if (this.dadBusy) return;
    this.dadBusy = true;
    this.render();

    // 若孩子拍了算式/手写照片，先 OCR 提取他写的步骤给爸爸针对性点拨
    let ocrSnippet = '';
    if (Array.isArray(d.photos) && d.photos.length > 0) {
      const firstPh = d.photos[0];
      if (firstPh.ocrText) {
        ocrSnippet = firstPh.ocrText;
      } else {
        try {
          const ocrRes = await recognizePassageWithDeepSeek({
            dataUrl: firstPh.dataUrl,
            settings: this.getSettings()
          });
          if (ocrRes && ocrRes.text) {
            ocrSnippet = String(ocrRes.text).slice(0, 220);
            firstPh.ocrText = ocrSnippet;
          }
        } catch (_e) {}
      }
    }

    let replyText = q.dadHint || '先把题目慢声读一遍，找出两个最关键的数量条件，再一步步列算式哦！';
    try {
      const aiRes = await chatWithStudyTutor({
        quest: q,
        stage: { shortTag: this.exam.badge, title: this.exam.title },
        wrongHistory: [{ answer: g.pickedTrapText || JSON.stringify(d.answers || {}) }],
        userText: `【考场防泄答案严格模式】孩子刚做了这道题还没做对。${
          ocrSnippet ? `孩子手写照片识别内容：「${ocrSnippet}」。` : ''
        }${
          d.spokenText ? `孩子口述思路：「${d.spokenText}」。` : ''
        }请你以温柔爸爸口吻用 2~3 条简短步骤提示告诉他主要解题思路，如果手写算式有明显方向偏差请轻声点出。**绝对禁止说出最终得数或目标汉字！**`,
        standardAnswer: '',
        scaffoldStep: 2,
        settings: this.getSettings()
      });
      if (aiRes && aiRes.reply) {
        // 二次兜底防泄密：若返回意外包含精确数值/目标汉字，则回退至本地精心编写的 dadHint
        const rawReply = String(aiRes.reply).trim();
        const secretWords = Array.isArray(q.secretWords) ? q.secretWords : [];
        const leakedCn = secretWords.some((sw) => sw && rawReply.includes(sw));
        const leakedMath =
          q.subject === 'math' &&
          (q.fields || []).some((f) => {
            const ans = String(f.answer || '');
            return ans.length >= 2 && new RegExp(`(=|等于|答案是|结果是)\\s*${ans}`).test(rawReply);
          });
        replyText = leakedCn || leakedMath ? (q.dadHint || replyText) : rawReply;
      }
    } catch (_e) {}

    if (!this.dadReplyMap[q.id]) this.dadReplyMap[q.id] = [];
    const tipEntry = { ts: new Date().toISOString(), text: replyText, ocrSnippet };
    this.dadReplyMap[q.id].push(tipEntry);
    this.onArchiveUpdate?.({ exam: this.exam, quest: q, dadTip: tipEntry });
    this.dadBusy = false;
    playSfx(ASSET_PATHS.sfx.snap, this.getSettings?.().sfxEnabled !== false);
    this.render();
  }
}
