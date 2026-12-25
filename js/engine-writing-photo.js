// ============================================================================
// engine-writing-photo.js — 纸本写字/写话拍照预处理 + 红色取景框相机 + 看图写话工坊 (v30)
// - 通用能力：
//   1) preprocessPhotoForOcr(imgSource, { cropMode: 'square' | 'wide', maxWidth })
//      自动居中按取景框裁剪 + 轻度黑白对比度增强 + JPEG 内存压缩（绝不写入本地/云端）
//   2) openCameraCaptureModal({ cropMode, guideText, onCaptured })
//      后置摄像头实时带框预览 + 大号「系统相机/选图」保底入口，100% 兼容 iPad/安卓/桌面
//   3) WritingWorkshopModal：独立 14 题「看图写句子 & 看图写话」工坊全屏弹窗
//      对齐 1–7 关（每关 1 写句子 + 1 小作文），支持筛选、拍照整段 OCR、文本核对、AI 四维批改与范文解锁
// ============================================================================

import { playSfx } from './asset-manager.js?v=v31';
import { syncAllFullscreenButtons } from './fullscreen-helper.js?v=v31';
import { recognizePassageWithDeepSeek, reviewWritingWithAI } from './api-deepseek.js?v=v31';
import { renderWritingIllustrationSvg } from './writing-illustrations.js?v=v31';

export const WRITING_WORKSHOP_URL = 'data/writing/cn_writing_workshop.json';

let cachedWorkshopData = null;

export async function loadWritingWorkshopBank() {
  if (cachedWorkshopData) return cachedWorkshopData;
  const resp = await fetch(WRITING_WORKSHOP_URL);
  if (!resp.ok) throw new Error(`HTTP ${resp.status} loading writing workshop`);
  cachedWorkshopData = await resp.json();
  return cachedWorkshopData;
}

function loadImageElementFromBlobOrUrl(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image load failed'));
    img.src = src;
  });
}

/**
 * 居中裁剪并做轻度纸面对比度增强（方便 DeepSeek OCR 更稳识别铅笔手写字）
 * - cropMode: 'square' (单字田字格 1:1) | 'wide' (写话/句子横幅 16:10)
 */
export async function preprocessPhotoForOcr(source, { cropMode = 'wide', maxWidth = 1200, enhance = true } = {}) {
  let imgEl = null;
  let revokeUrl = null;
  try {
    if (source instanceof Blob || source instanceof File) {
      revokeUrl = URL.createObjectURL(source);
      imgEl = await loadImageElementFromBlobOrUrl(revokeUrl);
    } else if (source instanceof HTMLVideoElement) {
      imgEl = source;
    } else if (source instanceof HTMLImageElement) {
      imgEl = source;
    } else if (typeof source === 'string') {
      imgEl = await loadImageElementFromBlobOrUrl(source);
    } else {
      throw new Error('Unsupported photo source');
    }

    const sw = imgEl.videoWidth || imgEl.naturalWidth || imgEl.width || 0;
    const sh = imgEl.videoHeight || imgEl.naturalHeight || imgEl.height || 0;
    if (!sw || !sh) throw new Error('Empty image dimensions');

    // 取景框裁剪区域
    let sx = 0;
    let sy = 0;
    let cw = sw;
    let ch = sh;
    if (cropMode === 'square') {
      const side = Math.min(sw, sh) * (source instanceof HTMLVideoElement ? 0.66 : 0.92);
      cw = side;
      ch = side;
      sx = (sw - cw) / 2;
      sy = (sh - ch) / 2;
    } else {
      const targetRatio = 16 / 10;
      const curRatio = sw / sh;
      if (source instanceof HTMLVideoElement) {
        if (curRatio > targetRatio) {
          ch = sh * 0.72;
          cw = ch * targetRatio;
        } else {
          cw = sw * 0.86;
          ch = cw / targetRatio;
        }
        sx = (sw - cw) / 2;
        sy = (sh - ch) / 2;
      } else {
        sx = 0;
        sy = 0;
        cw = sw;
        ch = sh;
      }
    }

    const targetW = Math.min(maxWidth, Math.round(cw));
    const targetH = Math.max(120, Math.round((ch / cw) * targetW));
    const cvs = document.createElement('canvas');
    cvs.width = targetW;
    cvs.height = targetH;
    const ctx = cvs.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(imgEl, sx, sy, cw, ch, 0, 0, targetW, targetH);

    // 轻度灰度对比度拉伸：突出铅笔笔迹、压亮偏灰纸底
    if (enhance) {
      try {
        const imgData = ctx.getImageData(0, 0, targetW, targetH);
        const d = imgData.data;
        for (let i = 0; i < d.length; i += 4) {
          const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
          let v = (lum - 135) * 1.48 + 148;
          if (v > 230) v = 255;
          if (v < 0) v = 0;
          d[i] = v;
          d[i + 1] = v;
          d[i + 2] = v;
        }
        ctx.putImageData(imgData, 0, 0);
      } catch (_e) {
        // 忽略受限像素操作异常
      }
    }

    const dataUrl = cvs.toDataURL('image/jpeg', cropMode === 'square' ? 0.88 : 0.82);
    return { dataUrl, width: targetW, height: targetH };
  } finally {
    if (revokeUrl) {
      try {
        URL.revokeObjectURL(revokeUrl);
      } catch (_e) {}
    }
  }
}

/**
 * 通用纸本带框拍照弹窗（实时后置相机 + 系统相机/相册文件兜底）
 * - 拍照后仅回调内存中的 JPEG DataURL，立刻关闭摄像头释放硬件资源
 */
export function openCameraCaptureModal({
  cropMode = 'wide',
  title = '📸 对准写字本拍照',
  guideText = '请把写好的文字对准红框中间，光线充足、拿稳平板拍清楚哦！',
  onCaptured
} = {}) {
  document.getElementById('paper-camera-modal')?.remove();

  const overlay = document.createElement('div');
  overlay.id = 'paper-camera-modal';
  overlay.className = 'paper-cam-modal';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.innerHTML = `
    <div class="paper-cam-card">
      <header class="paper-cam-head">
        <strong>${title}</strong>
        <button id="btn-pcam-close" type="button" class="tool-btn clear-btn" style="min-height:36px;">✕ 关闭</button>
      </header>

      <div class="paper-cam-stage">
        <video id="pcam-video" class="paper-cam-video" autoplay playsinline muted></video>
        <div class="paper-cam-guide ${cropMode === 'square' ? 'is-square' : 'is-wide'}">
          <span>${cropMode === 'square' ? '把 1 个汉字对准红框内' : '把整段句子对准红框内'}</span>
        </div>
        <div id="pcam-fallback-msg" class="paper-cam-fallback hidden">
          <div style="font-size:2.2rem;">📷</div>
          <p>当前环境暂未打开实时相机预览<br/>请点下方按钮用<strong>系统相机拍照</strong>或选择已拍好的本子照片！</p>
        </div>
      </div>

      <p class="paper-cam-tip">${guideText}</p>
      <p class="paper-cam-privacy">🔒 隐私安心：照片仅在当前页面内存临时传给 OCR 识别，绝不写入浏览器存档或云端相册。</p>

      <div class="paper-cam-actions">
        <button id="btn-pcam-shutter" type="button" class="tool-btn primary-fire-btn" style="flex:1.2;min-height:50px;">📸 咔嚓拍照识别</button>
        <label class="tool-btn paper-cam-upload-lbl" style="flex:1;min-height:50px;">
          🖼️ 系统相机 / 选照片
          <input id="input-pcam-file" type="file" accept="image/*" capture="environment" style="display:none;" />
        </label>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  let stream = null;
  const videoEl = overlay.querySelector('#pcam-video');
  const fallbackEl = overlay.querySelector('#pcam-fallback-msg');
  const shutterBtn = overlay.querySelector('#btn-pcam-shutter');

  const cleanup = () => {
    if (stream) {
      stream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch (_e) {}
      });
      stream = null;
    }
    overlay.remove();
  };
  overlay._forceStopCamera = cleanup;

  overlay.querySelector('#btn-pcam-close')?.addEventListener('click', cleanup);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) cleanup();
  });

  if (navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function') {
    navigator.mediaDevices
      .getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 }
        },
        audio: false
      })
      .then((s) => {
        if (!document.body.contains(overlay)) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        videoEl.srcObject = s;
      })
      .catch(() => {
        fallbackEl?.classList.remove('hidden');
        if (shutterBtn) shutterBtn.disabled = true;
      });
  } else {
    fallbackEl?.classList.remove('hidden');
    if (shutterBtn) shutterBtn.disabled = true;
  }

  shutterBtn?.addEventListener('click', async () => {
    if (!videoEl || !videoEl.videoWidth) return;
    shutterBtn.disabled = true;
    shutterBtn.textContent = '✨ 正在处理清晰度...';
    try {
      const processed = await preprocessPhotoForOcr(videoEl, {
        cropMode,
        maxWidth: cropMode === 'square' ? 768 : 1200,
        enhance: true
      });
      cleanup();
      if (typeof onCaptured === 'function') onCaptured(processed.dataUrl);
    } catch (_err) {
      shutterBtn.disabled = false;
      shutterBtn.textContent = '📸 咔嚓拍照识别';
    }
  });

  overlay.querySelector('#input-pcam-file')?.addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const processed = await preprocessPhotoForOcr(file, {
        cropMode,
        maxWidth: cropMode === 'square' ? 768 : 1200,
        enhance: true
      });
      cleanup();
      if (typeof onCaptured === 'function') onCaptured(processed.dataUrl);
    } catch (_err) {
      // 忽略异常照片
    }
  });
}

/**
 * 渲染通用 AI 语文老师四维批改卡（供写话工坊与现有 7 道 story_picture 共用）
 */
export function renderWritingReviewCardHtml(review) {
  if (!review) return '';
  const els = review.elements || {};
  const badge = (ok, label) =>
    `<span class="wr-el-chip ${ok ? 'is-ok' : 'is-miss'}">${ok ? '✅' : '➕'} ${label}</span>`;
  return `
    <div class="wr-review-card ${review.pass ? 'is-pass' : 'is-retry'}">
      <div class="wr-review-head">
        <strong class="wr-review-score">${review.pass ? '🏆' : '💡'} 评分 ${review.score} 分 ${review.pass ? '· 通关过关！' : '· 再补充一点更棒'}</strong>
        <span class="wr-review-meta">共 ${review.cnCount || 0} 个汉字 · ${review.source === 'local_rubric' ? '智能规则批改' : 'CloudBase AI+ 批改'}</span>
      </div>
      <div class="wr-el-row">
        ${badge(els.time, '时间/天气')}
        ${badge(els.who, '谁')}
        ${badge(els.where, '在哪里')}
        ${badge(els.what, '做什么')}
      </div>
      <p class="wr-review-praise">🌟 ${review.praise}</p>
      <div class="wr-review-fixes">
        ${(review.fixes || []).map((f) => `<div>• ${f}</div>`).join('')}
      </div>
      ${
        review.polishedSentence
          ? `<div class="wr-polished-box"><span>✨ 升级润色示范：</span>${review.polishedSentence}</div>`
          : ''
      }
    </div>
  `;
}

/**
 * 独立全屏弹窗：✍️ 看图写句子 & 看图写话（小作文）工坊（14 题）
 */
export class WritingWorkshopModal {
  constructor({ overlayEl, getSettings, getProgress, onQuestPassed, onToast }) {
    this.overlayEl = overlayEl;
    this.getSettings = getSettings;
    this.getProgress = getProgress;
    this.onQuestPassed = onQuestPassed;
    this.onToast = onToast;

    this.bank = null;
    this.filterMode = 'all'; // 'all' | 'stage' | 'sentence' | 'essay'
    this.focusStageId = '';
    this.activeQuest = null;
    this.pickedWords = [];
    this.previewPhotoUrl = '';
    this.ocrStatus = '';
    this.ocrBusy = false;
    this.studentText = '';
    this.reviewBusy = false;
    this.reviewResult = null;
    this.attempts = 0;
    this.showSample = false;
  }

  async open({ stageId = '', questId = '' } = {}) {
    if (!this.overlayEl) return;
    try {
      this.bank = await loadWritingWorkshopBank();
    } catch (_err) {
      this.onToast?.('⚠️ 写话题库加载失败，请确认网络或本地服务正常。');
      return;
    }

    this.focusStageId = stageId || '';
    this.filterMode = stageId ? 'stage' : 'all';
    if (questId) {
      const target = (this.bank.quests || []).find((q) => q.id === questId);
      if (target) {
        this.selectQuest(target);
      } else {
        this.activeQuest = null;
      }
    } else {
      this.activeQuest = null;
    }

    this.overlayEl.classList.remove('hidden');
    this.render();
    syncAllFullscreenButtons();
  }

  close() {
    this.previewPhotoUrl = '';
    this.overlayEl?.classList.add('hidden');
  }

  selectQuest(q) {
    this.activeQuest = q;
    this.pickedWords = [];
    this.previewPhotoUrl = '';
    this.ocrStatus = '';
    this.ocrBusy = false;
    this.studentText = '';
    this.reviewBusy = false;
    this.reviewResult = null;
    this.attempts = 0;
    this.showSample = false;
  }

  getFilteredQuests() {
    const all = (this.bank && this.bank.quests) || [];
    if (this.filterMode === 'stage' && this.focusStageId) {
      return all.filter((q) => q.stageId === this.focusStageId);
    }
    if (this.filterMode === 'sentence') return all.filter((q) => q.writingLevel === 'sentence');
    if (this.filterMode === 'essay') return all.filter((q) => q.writingLevel === 'essay');
    return all;
  }

  isCompleted(qid) {
    const done = (this.getProgress && this.getProgress().writingCompleted) || [];
    return done.includes(qid);
  }

  render() {
    if (!this.overlayEl || !this.bank) return;
    if (this.activeQuest) {
      this.renderQuestEditor(this.activeQuest);
    } else {
      this.renderList();
    }
    syncAllFullscreenButtons();
  }

  renderList() {
    const all = this.bank.quests || [];
    const doneCount = all.filter((q) => this.isCompleted(q.id)).length;
    const filtered = this.getFilteredQuests();

    this.overlayEl.innerHTML = `
      <div class="ww-shell">
        <header class="ww-topbar">
          <div class="ww-top-left">
            <button id="btn-ww-close" type="button" class="tool-btn clear-btn">← 返回</button>
            <div class="ww-title-box">
              <h2>✍️ 看图写句子 &amp; 看图写话工坊</h2>
              <span class="ww-prog-pill">已完成 ${doneCount} / ${all.length} 篇</span>
            </div>
          </div>
          <div class="ww-top-right">
            <button type="button" class="tool-btn" data-fullscreen-toggle>⛶ 全屏</button>
          </div>
        </header>

        <div class="ww-filter-bar">
          <button type="button" class="ww-filter-btn ${this.filterMode === 'all' ? 'active' : ''}" data-ww-filter="all">全部 14 篇</button>
          ${
            this.focusStageId
              ? `<button type="button" class="ww-filter-btn ${this.filterMode === 'stage' ? 'active' : ''}" data-ww-filter="stage">🎯 本关专属 2 篇</button>`
              : ''
          }
          <button type="button" class="ww-filter-btn ${this.filterMode === 'sentence' ? 'active' : ''}" data-ww-filter="sentence">✏️ 写句子专练 (7)</button>
          <button type="button" class="ww-filter-btn ${this.filterMode === 'essay' ? 'active' : ''}" data-ww-filter="essay">📝 看图小作文 (7)</button>
          <span class="ww-tip-inline">💡 真实纸本铅笔写好 → 自己拍照上传 → DeepSeek 整段识别 + AI 老师四维批改！</span>
        </div>

        <div class="ww-grid">
          ${filtered
            .map((q) => {
              const done = this.isCompleted(q.id);
              const isEssay = q.writingLevel === 'essay';
              return `
                <button type="button" class="ww-card ${done ? 'is-done' : ''}" data-ww-open="${q.id}">
                  <div class="ww-card-thumb">${renderWritingIllustrationSvg(q.sceneKey)}</div>
                  <div class="ww-card-body">
                    <div class="ww-card-tags">
                      <span class="ww-lvl-badge ${isEssay ? 'essay' : 'sent'}">${isEssay ? '📝 小作文 3–5 句' : '✏️ 写句子 1–2 句'}</span>
                      <span class="ww-stage-badge">${q.stageTag}</span>
                      ${done ? '<span class="ww-done-star">⭐ 已过关</span>' : ''}
                    </div>
                    <strong>${q.title}</strong>
                    <p>${q.promptCn}</p>
                  </div>
                </button>
              `;
            })
            .join('')}
        </div>
      </div>
    `;

    this.overlayEl.querySelector('#btn-ww-close')?.addEventListener('click', () => this.close());
    this.overlayEl.querySelectorAll('[data-ww-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.filterMode = btn.getAttribute('data-ww-filter');
        this.render();
      });
    });
    this.overlayEl.querySelectorAll('[data-ww-open]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const qid = btn.getAttribute('data-ww-open');
        const q = all.find((x) => x.id === qid);
        if (q) {
          this.selectQuest(q);
          this.render();
        }
      });
    });
  }

  renderQuestEditor(q) {
    const isEssay = q.writingLevel === 'essay';
    const doneBefore = this.isCompleted(q.id);
    const rewardEnergy = isEssay ? 50 : 30;
    const sampleVisible = this.showSample || (this.reviewResult && this.reviewResult.pass) || doneBefore;

    this.overlayEl.innerHTML = `
      <div class="ww-shell">
        <header class="ww-topbar">
          <div class="ww-top-left">
            <button id="btn-ww-back-list" type="button" class="tool-btn clear-btn">← 返回列表</button>
            <span class="ww-lvl-badge ${isEssay ? 'essay' : 'sent'}">${isEssay ? '📝 看图写话小作文 (3–5句)' : '✏️ 看图写句子 (1–2句)'}</span>
            <h2 style="font-size:1.05rem;">${q.title}</h2>
          </div>
          <div class="ww-top-right">
            <span class="zone-pill gold">⚡ 过关 +${rewardEnergy}</span>
            <button type="button" class="tool-btn" data-fullscreen-toggle>⛶ 全屏</button>
          </div>
        </header>

        <div class="ww-editor-grid">
          <!-- 左栏：彩色情景图 + 四要素 + 句型魔法棒 + 好词库 + 范文 -->
          <section class="ww-editor-left">
            <div class="ww-scene-frame">${renderWritingIllustrationSvg(q.sceneKey)}</div>
            <div class="ww-guide-box">
              <div class="ww-guide-title">🎯 写作小任务：${q.promptCn}</div>
              <div class="ww-pattern-line">🪄 <strong>句型魔法棒：</strong>${q.patternTip}</div>
              <div class="ww-el-hints">
                <span>🕒 ${q.fourElements.time}</span>
                <span>🧑 ${q.fourElements.who}</span>
                <span>📍 ${q.fourElements.where}</span>
                <span>✨ ${q.fourElements.what}</span>
              </div>
            </div>

            <div class="ww-wordbank-box">
              <div class="ww-wb-head">💎 好词加油站（点一下勾选，试着写进你的句子里！）</div>
              <div class="ww-wb-chips">
                ${(q.wordBank || [])
                  .map((w) => {
                    const picked = this.pickedWords.includes(w);
                    return `<button type="button" class="story-word-chip ${picked ? 'picked' : ''}" data-ww-word="${w}">${picked ? '⭐ ' : '+ '}${w}</button>`;
                  })
                  .join('')}
              </div>
            </div>

            <div class="ww-sample-box">
              <div class="ww-sample-head">
                <strong>📖 优秀范文参考</strong>
                ${
                  !sampleVisible
                    ? `<button id="btn-ww-unlock-sample" type="button" class="mini-tool-btn">👀 写完或点此偷看提示</button>`
                    : ''
                }
              </div>
              ${
                sampleVisible
                  ? `<p class="ww-sample-text">${q.sampleWriting}</p>`
                  : `<p class="ww-sample-locked">🔒 先自己动笔写出来批改，解锁后就能对照优秀范文学习好词好句啦！</p>`
              }
            </div>
          </section>

          <!-- 右栏：纸本写字 -> 拍照上传整段 OCR -> 核对文字 -> AI 四维批改 -->
          <section class="ww-editor-right">
            <div class="ww-step-card">
              <div class="ww-step-title">第 1 步 · ✍️ 拿铅笔在写字本上写好</div>
              <p class="ww-step-desc">${q.targetHint}（建议约 <strong>${q.minChars}+ 字</strong>，写完再拍照上传）</p>
            </div>

            <div class="ww-step-card">
              <div class="ww-step-title">第 2 步 · 📸 自己拍照上传，DeepSeek 自动识字</div>
              <div class="ww-cam-btn-row">
                <button id="btn-ww-open-cam" type="button" class="tool-btn primary-fire-btn" ${this.ocrBusy ? 'disabled' : ''}>
                  ${this.ocrBusy ? '🔍 正在识别整段手写...' : '📸 对准本子拍照片'}
                </button>
                <label class="tool-btn ww-upload-lbl">
                  🖼️ 从相机 / 相册选图
                  <input id="input-ww-file" type="file" accept="image/*" capture="environment" style="display:none;" />
                </label>
              </div>
              ${
                this.previewPhotoUrl
                  ? `<div class="ww-photo-preview-row">
                      <img src="${this.previewPhotoUrl}" alt="本次拍摄的临时预览" class="ww-photo-thumb" />
                      <div class="ww-photo-meta">
                        <span class="ww-privacy-tag">🔒 临时内存预览 · 不存云端</span>
                        <span class="ww-ocr-msg">${this.ocrStatus || '照片已准备好'}</span>
                      </div>
                    </div>`
                  : `<div class="ww-ocr-msg">${this.ocrStatus || '💡 拍的时候拿稳平板、光线明亮，让写字本铺满红框更容易一次认准！'}</div>`
              }
            </div>

            <div class="ww-step-card ww-step-grow">
              <div class="ww-step-title">第 3 步 · ✏️ 核对识别文字 → 请 AI 语文老师批改</div>
              <textarea
                id="ww-text-area"
                class="ww-textarea"
                rows="${isEssay ? 4 : 3}"
                placeholder="拍完照这里会自动填入识别出的句子；如果有个别字认偏了，点这里改一下（也可以直接打字练习）……"
              >${this.studentText}</textarea>
              <div class="ww-submit-row">
                <button id="btn-ww-review" type="button" class="tool-btn primary-fire-btn" ${this.reviewBusy ? 'disabled' : ''}>
                  ${this.reviewBusy ? '🤖 AI 老师正在逐句批改...' : '⚡ 请 AI 语文老师批改'}
                </button>
                ${
                  this.attempts >= 1 && (!this.reviewResult || !this.reviewResult.pass)
                    ? `<button id="btn-ww-parent-pass" type="button" class="tool-btn" style="border-color:#00e676;color:#b9f6ca;">🛡️ 家长验收纸本 · 通关</button>`
                    : ''
                }
              </div>
              ${renderWritingReviewCardHtml(this.reviewResult)}
            </div>
          </section>
        </div>
      </div>
    `;

    this.overlayEl.querySelector('#btn-ww-back-list')?.addEventListener('click', () => {
      this.activeQuest = null;
      this.previewPhotoUrl = '';
      this.render();
    });

    this.overlayEl.querySelectorAll('[data-ww-word]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const w = btn.getAttribute('data-ww-word');
        if (this.pickedWords.includes(w)) this.pickedWords = this.pickedWords.filter((x) => x !== w);
        else this.pickedWords.push(w);
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
      });
    });

    this.overlayEl.querySelector('#btn-ww-unlock-sample')?.addEventListener('click', () => {
      this.showSample = true;
      this.render();
    });

    const ta = this.overlayEl.querySelector('#ww-text-area');
    ta?.addEventListener('input', () => {
      this.studentText = ta.value;
    });

    const handlePhotoCaptured = async (dataUrl) => {
      this.previewPhotoUrl = dataUrl;
      this.ocrBusy = true;
      this.ocrStatus = '🔍 正在调用 DeepSeek OCR 识别整段手写文字...';
      this.render();

      const res = await recognizePassageWithDeepSeek({
        imageDataUrl: dataUrl,
        settings: this.getSettings()
      });
      this.ocrBusy = false;
      this.ocrStatus = res.message || '';
      if (res.ok && res.text) {
        this.studentText = res.text;
        playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
      }
      this.render();
    };

    this.overlayEl.querySelector('#btn-ww-open-cam')?.addEventListener('click', () => {
      openCameraCaptureModal({
        cropMode: 'wide',
        title: `📸 拍摄《${q.title}》纸本写话`,
        guideText: '把你在本子上写好的所有句子放进红框中，光线明亮拍清楚，拍完自动识别！',
        onCaptured: handlePhotoCaptured
      });
    });

    this.overlayEl.querySelector('#input-ww-file')?.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const processed = await preprocessPhotoForOcr(file, {
          cropMode: 'wide',
          maxWidth: 1200,
          enhance: true
        });
        await handlePhotoCaptured(processed.dataUrl);
      } catch (_err) {
        this.onToast?.('⚠️ 照片读取失败，请换一张清晰照片重试。');
      }
    });

    const commitPass = (reviewObj) => {
      if (typeof this.onQuestPassed === 'function') {
        this.onQuestPassed({
          quest: q,
          studentText: this.studentText,
          review: reviewObj,
          rewardEnergy
        });
      }
      playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
    };

    this.overlayEl.querySelector('#btn-ww-review')?.addEventListener('click', async () => {
      this.studentText = (ta ? ta.value : this.studentText).trim();
      this.attempts += 1;
      this.reviewBusy = true;
      this.render();

      const rev = await reviewWritingWithAI({
        quest: q,
        studentText: this.studentText,
        pickedWords: this.pickedWords,
        settings: this.getSettings()
      });
      this.reviewBusy = false;
      this.reviewResult = rev;
      if (rev.pass) {
        this.showSample = true;
        commitPass(rev);
      }
      this.render();
    });

    this.overlayEl.querySelector('#btn-ww-parent-pass')?.addEventListener('click', () => {
      const manualRev = {
        ok: true,
        source: 'parent_verified',
        score: 90,
        pass: true,
        cnCount: (this.studentText.match(/[\u4e00-\u9fa5]/g) || []).length,
        elements: { time: true, who: true, where: true, what: true },
        praise: '家长已现场验收纸本书写，写得认真又完整，奖励过关！',
        fixes: ['继续保持规范握笔和标点习惯哦！'],
        polishedSentence: q.sampleWriting
      };
      this.reviewResult = manualRev;
      this.showSample = true;
      commitPass(manualRev);
      this.render();
    });
  }
}
