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

import { playSfx } from './asset-manager.js?v=v59';
import { syncAllFullscreenButtons } from './fullscreen-helper.js?v=v56';
import { recognizePassageWithDeepSeek, reviewWritingWithAI } from './api-deepseek.js?v=v56';
import { renderWritingIllustrationSvg } from './writing-illustrations.js?v=v56';
import { bindStoryArtZoom } from './story-illustrations.js?v=v56';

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
 * 分通道局部光照白平衡 + 自动去绿/红/蓝田字格滤镜 + 铅笔笔迹柔和加深
 * - 完全在浏览器本地 <canvas> 内运行，零额外 API 调用与费用
 * - 遇到大面积彩色画作/蜡笔（色偏像素占比 > 42%）自动保护退回普通阴影均衡，避免误洗
 */
function enhancePaperImageData(d, w, h, { removeGrid = true } = {}) {
  // 1. 分通道局部纸底白度估算（16×32 网格，格内步长抽样 85% 分位，避开笔画与阴影干扰）
  const gh = Math.max(8, Math.min(18, Math.round(h / 24)));
  const gw = Math.max(8, Math.min(32, Math.round(w / 24)));
  const bgR = new Float32Array(gw * gh);
  const bgG = new Float32Array(gw * gh);
  const bgB = new Float32Array(gw * gh);

  for (let gy = 0; gy < gh; gy++) {
    const r0 = Math.floor((gy * h) / gh);
    const r1 = Math.max(r0 + 1, Math.floor(((gy + 1) * h) / gh));
    const stepY = Math.max(1, Math.floor((r1 - r0) / 10));
    for (let gx = 0; gx < gw; gx++) {
      const c0 = Math.floor((gx * w) / gw);
      const c1 = Math.max(c0 + 1, Math.floor(((gx + 1) * w) / gw));
      const stepX = Math.max(1, Math.floor((c1 - c0) / 10));
      const rs = [];
      const gs = [];
      const bs = [];
      for (let y = r0; y < r1; y += stepY) {
        const rowOff = y * w;
        for (let x = c0; x < c1; x += stepX) {
          const i = (rowOff + x) * 4;
          rs.push(d[i]);
          gs.push(d[i + 1]);
          bs.push(d[i + 2]);
        }
      }
      rs.sort((a, b) => a - b);
      gs.sort((a, b) => a - b);
      bs.sort((a, b) => a - b);
      const qIdx = Math.min(rs.length - 1, Math.floor(rs.length * 0.85));
      const gi = gy * gw + gx;
      bgR[gi] = Math.max(60, rs[qIdx] || 220);
      bgG[gi] = Math.max(60, gs[qIdx] || 220);
      bgB[gi] = Math.max(60, bs[qIdx] || 220);
    }
  }

  // 双线性采样局部背景参考色（按原图坐标平滑插值，无网格接缝）
  const sampleBg = (x, y, arr) => {
    const fx = ((x + 0.5) / w) * gw - 0.5;
    const fy = ((y + 0.5) / h) * gh - 0.5;
    const x0 = Math.max(0, Math.min(gw - 1, Math.floor(fx)));
    const y0 = Math.max(0, Math.min(gh - 1, Math.floor(fy)));
    const x1 = Math.min(gw - 1, x0 + 1);
    const y1 = Math.min(gh - 1, y0 + 1);
    const tx = Math.max(0, Math.min(1, fx - x0));
    const ty = Math.max(0, Math.min(1, fy - y0));
    const v00 = arr[y0 * gw + x0];
    const v10 = arr[y0 * gw + x1];
    const v01 = arr[y1 * gw + x0];
    const v11 = arr[y1 * gw + x1];
    return (v00 * (1 - tx) + v10 * tx) * (1 - ty) + (v01 * (1 - tx) + v11 * tx) * ty;
  };

  // 2. 抽样检测本页的主彩格色（绿/红/蓝）
  let gridMode = 'none';
  if (removeGrid) {
    let gCnt = 0;
    let rCnt = 0;
    let bCnt = 0;
    let total = 0;
    const syStep = Math.max(2, Math.floor(h / 120));
    const sxStep = Math.max(2, Math.floor(w / 120));
    for (let y = 0; y < h; y += syStep) {
      const rowOff = y * w;
      for (let x = 0; x < w; x += sxStep) {
        const i = (rowOff + x) * 4;
        const rn = Math.min(255, (d[i] / sampleBg(x, y, bgR)) * 250);
        const gn = Math.min(255, (d[i + 1] / sampleBg(x, y, bgG)) * 250);
        const bn = Math.min(255, (d[i + 2] / sampleBg(x, y, bgB)) * 250);
        total += 1;
        if (gn - Math.max(rn, bn) >= 14 && gn < 246) gCnt += 1;
        if (rn - Math.max(gn, bn) >= 16 && rn < 246) rCnt += 1;
        if (bn - Math.max(rn, gn) >= 16 && bn < 246) bCnt += 1;
      }
    }
    const gRatio = total ? gCnt / total : 0;
    const rRatio = total ? rCnt / total : 0;
    const bRatio = total ? bCnt / total : 0;
    const candidates = [
      { mode: 'green', ratio: gRatio },
      { mode: 'red', ratio: rRatio },
      { mode: 'blue', ratio: bRatio }
    ]
      .filter((c) => c.ratio >= 0.004 && c.ratio <= 0.42)
      .sort((a, b) => b.ratio - a.ratio);
    if (candidates.length > 0) gridMode = candidates[0].mode;
  }

  // 3. 逐像素执行白平衡归一化 + 彩格软滤除（暗部笔迹交叉点严格保留！）+ 铅笔加深
  const clamp01 = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : v);
  for (let y = 0; y < h; y++) {
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      const i = (rowOff + x) * 4;
      const rn = Math.min(255, (d[i] / sampleBg(x, y, bgR)) * 250);
      const gn = Math.min(255, (d[i + 1] / sampleBg(x, y, bgG)) * 250);
      const bn = Math.min(255, (d[i + 2] / sampleBg(x, y, bgB)) * 250);

      let base;
      if (gridMode === 'green') {
        const gAdv = gn - Math.max(rn, bn);
        base = 0.08 * rn + 0.84 * gn + 0.08 * bn;
        const lift = clamp01((gAdv - 9) / 28) * clamp01((gn - 108) / 36);
        base = base + (255 - base) * lift * 0.98;
      } else if (gridMode === 'red') {
        const rAdv = rn - Math.max(gn, bn);
        base = 0.84 * rn + 0.08 * gn + 0.08 * bn;
        const lift = clamp01((rAdv - 10) / 28) * clamp01((rn - 108) / 36);
        base = base + (255 - base) * lift * 0.98;
      } else if (gridMode === 'blue') {
        const bAdv = bn - Math.max(rn, gn);
        base = 0.08 * rn + 0.08 * gn + 0.84 * bn;
        const lift = clamp01((bAdv - 10) / 28) * clamp01((bn - 108) / 36);
        base = base + (255 - base) * lift * 0.98;
      } else {
        base = 0.299 * rn + 0.587 * gn + 0.114 * bn;
      }

      // 柔和压白与浅铅笔字加深（不暴力二值化，保留笔画边缘层次）
      let v;
      if (base >= 224) {
        v = 255;
      } else {
        const norm = clamp01((base - 45) / (224 - 45));
        v = Math.round(Math.pow(norm, 1.38) * 255);
      }
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
    }
  }
  return gridMode;
}

/**
 * 居中裁剪并做智能纸面去格与光照均衡（方便 DeepSeek/任何视觉 OCR 更稳识别铅笔手写字）
 * - cropMode: 'square' (单字田字格 1:1) | 'wide' (写话/句子横幅 16:10)
 * - removeGrid: 默认 true，自动检测并去除绿/红/蓝田字格及手影阴影
 */
export async function preprocessPhotoForOcr(
  source,
  { cropMode = 'wide', maxWidth = 1280, enhance = true, removeGrid = true } = {}
) {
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

    // 智能去彩格（绿/红/蓝田字格）+ 分通道局部阴影均衡 + 浅铅笔字柔和加深
    let gridRemoved = 'none';
    if (enhance) {
      try {
        const imgData = ctx.getImageData(0, 0, targetW, targetH);
        gridRemoved = enhancePaperImageData(imgData.data, targetW, targetH, { removeGrid });
        ctx.putImageData(imgData, 0, 0);
      } catch (_e) {
        // 忽略受限像素操作异常
      }
    }

    const dataUrl = cvs.toDataURL('image/jpeg', cropMode === 'square' ? 0.9 : 0.84);
    return { dataUrl, width: targetW, height: targetH, gridRemoved };
  } finally {
    if (revokeUrl) {
      try {
        URL.revokeObjectURL(revokeUrl);
      } catch (_e) {}
    }
  }
}

/**
 * 通用纸本带框拍照弹窗（实时后置相机 + 系统相机 + 相册多选）
 * - allowMultiple=true 时支持连续拍多张或相册一次多选，预览队列可逐张删除，点「完成上传」统一回调
 * - 拍照后仅回调内存中的 JPEG DataURL（数组），立刻关闭摄像头释放硬件资源
 */
export function openCameraCaptureModal({
  cropMode = 'wide',
  title = '📸 对准写字本拍照',
  guideText = '请把写好的文字对准红框中间，光线充足、拿稳平板拍清楚哦！',
  allowMultiple = false,
  maxPhotos = 9,
  onCaptured,
  onCapturedMany
} = {}) {
  document.getElementById('paper-camera-modal')?.remove();

  const capturedList = [];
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
        <div id="pcam-flash" class="paper-cam-flash hidden" aria-hidden="true"></div>
        <div class="paper-cam-guide ${cropMode === 'square' ? 'is-square' : 'is-wide'}">
          <span>${cropMode === 'square' ? '把 1 个汉字对准红框内' : '把整段句子对准红框内'}</span>
        </div>
        <div id="pcam-fallback-msg" class="paper-cam-fallback hidden">
          <div style="font-size:2.2rem;">📷</div>
          <p>当前环境暂未打开实时相机预览<br/>请点下方按钮用<strong>系统相机拍照</strong>或<strong>从相册一次多选</strong>已拍好的照片！</p>
        </div>
      </div>

      ${
        allowMultiple
          ? `<div id="pcam-queue-wrap" class="paper-cam-queue hidden">
              <div class="paper-cam-queue-head">
                <span id="pcam-queue-count">已添加 0 / ${maxPhotos} 张（可继续连拍或点 × 删除）</span>
                <button id="btn-pcam-clear-queue" type="button" class="paper-cam-mini-clear">清空</button>
              </div>
              <div id="pcam-queue-strip" class="paper-cam-queue-strip"></div>
            </div>`
          : ''
      }

      <div class="paper-cam-tip-row">
        <p id="pcam-tip" class="paper-cam-tip">${guideText}${allowMultiple ? `（支持连拍或相册多选，最多 ${maxPhotos} 张）` : ''}</p>
        <label class="paper-cam-grid-toggle" title="在本地自动去除绿色/红色/蓝色田字格线并拉平手影阴影，让铅笔字更清晰">
          <input id="chk-pcam-degrid" type="checkbox" checked />
          <span>✨ 自动去彩格 &amp; 阴影</span>
        </label>
      </div>

      <div class="paper-cam-actions">
        <button id="btn-pcam-shutter" type="button" class="tool-btn primary-fire-btn" style="flex:1.15;min-height:48px;">
          ${allowMultiple ? '📸 拍一张加入' : '📸 咔嚓拍照识别'}
        </button>
        <label class="tool-btn paper-cam-upload-lbl" style="flex:1;min-height:48px;">
          📷 系统相机
          <input id="input-pcam-cam-file" type="file" accept="image/*" capture="environment" style="display:none;" />
        </label>
        ${
          allowMultiple
            ? `<label class="tool-btn paper-cam-upload-lbl" style="flex:1;min-height:48px;">
                🖼️ 相册多选
                <input id="input-pcam-file" type="file" accept="image/*" multiple style="display:none;" />
              </label>
              <button id="btn-pcam-done" type="button" class="tool-btn paper-cam-done-btn" style="flex:1.15;min-height:48px;" disabled>
                ✅ 完成上传 (0)
              </button>`
            : `<label class="tool-btn paper-cam-upload-lbl" style="flex:1;min-height:48px;">
                🖼️ 相册选图
                <input id="input-pcam-file" type="file" accept="image/*" style="display:none;" />
              </label>`
        }
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  let stream = null;
  const videoEl = overlay.querySelector('#pcam-video');
  const flashEl = overlay.querySelector('#pcam-flash');
  const fallbackEl = overlay.querySelector('#pcam-fallback-msg');
  const shutterBtn = overlay.querySelector('#btn-pcam-shutter');
  const doneBtn = overlay.querySelector('#btn-pcam-done');
  const tipEl = overlay.querySelector('#pcam-tip');
  const degridChk = overlay.querySelector('#chk-pcam-degrid');
  const queueWrap = overlay.querySelector('#pcam-queue-wrap');
  const queueCount = overlay.querySelector('#pcam-queue-count');
  const queueStrip = overlay.querySelector('#pcam-queue-strip');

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

  const emitResults = (list) => {
    if (!Array.isArray(list) || list.length === 0) return;
    cleanup();
    if (typeof onCapturedMany === 'function') {
      onCapturedMany(list);
    } else if (typeof onCaptured === 'function') {
      onCaptured(list[0], list);
    }
  };

  const renderQueue = () => {
    if (!allowMultiple || !queueWrap || !queueStrip || !queueCount || !doneBtn) return;
    const n = capturedList.length;
    queueWrap.classList.toggle('hidden', n === 0);
    queueCount.textContent = `已添加 ${n} / ${maxPhotos} 张（可继续连拍/选图，点 × 删除）`;
    doneBtn.disabled = n === 0;
    doneBtn.textContent = n > 0 ? `✅ 完成上传 (${n} 张)` : '✅ 完成上传 (0)';
    queueStrip.innerHTML = capturedList
      .map(
        (url, idx) => `
        <div class="paper-cam-thumb-item">
          <img src="${url}" alt="第 ${idx + 1} 张照片" />
          <span class="paper-cam-thumb-idx">${idx + 1}</span>
          <button type="button" class="paper-cam-thumb-del" data-pcam-del="${idx}" title="删除这张">×</button>
        </div>`
      )
      .join('');
    queueStrip.querySelectorAll('[data-pcam-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const di = Number(btn.getAttribute('data-pcam-del'));
        if (!Number.isNaN(di)) {
          capturedList.splice(di, 1);
          renderQueue();
          if (tipEl) {
            tipEl.textContent =
              capturedList.length > 0
                ? `已保留 ${capturedList.length} 张照片，可继续添加或点「完成上传」！`
                : `${guideText}（支持连拍或相册多选，最多 ${maxPhotos} 张）`;
          }
        }
      });
    });
  };

  const addProcessedUrl = (dataUrl) => {
    if (!allowMultiple) {
      emitResults([dataUrl]);
      return true;
    }
    if (capturedList.length >= maxPhotos) {
      if (tipEl) tipEl.textContent = `一次最多添加 ${maxPhotos} 张哦，请先点「完成上传」或删除几张！`;
      return false;
    }
    capturedList.push(dataUrl);
    renderQueue();
    if (tipEl) {
      tipEl.textContent = `✅ 已添加第 ${capturedList.length} 张！可继续拍下一页，或点「完成上传 (${capturedList.length} 张)」开始识别。`;
    }
    return true;
  };

  const flashShutter = () => {
    if (!flashEl) return;
    flashEl.classList.remove('hidden');
    window.setTimeout(() => flashEl.classList.add('hidden'), 140);
  };

  overlay.querySelector('#btn-pcam-close')?.addEventListener('click', cleanup);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) cleanup();
  });

  overlay.querySelector('#btn-pcam-clear-queue')?.addEventListener('click', () => {
    capturedList.length = 0;
    renderQueue();
    if (tipEl) tipEl.textContent = `${guideText}（支持连拍或相册多选，最多 ${maxPhotos} 张）`;
  });

  doneBtn?.addEventListener('click', () => emitResults(capturedList.slice()));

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
    if (allowMultiple && capturedList.length >= maxPhotos) {
      if (tipEl) tipEl.textContent = `一次最多添加 ${maxPhotos} 张哦，请先点「完成上传」！`;
      return;
    }
    shutterBtn.disabled = true;
    shutterBtn.textContent = '✨ 正在处理清晰度...';
    try {
      flashShutter();
      const processed = await preprocessPhotoForOcr(videoEl, {
        cropMode,
        maxWidth: cropMode === 'square' ? 768 : 1280,
        enhance: true,
        removeGrid: degridChk ? degridChk.checked : true
      });
      addProcessedUrl(processed.dataUrl);
      if (processed.gridRemoved && processed.gridRemoved !== 'none' && tipEl) {
        const cname = processed.gridRemoved === 'green' ? '绿色' : processed.gridRemoved === 'red' ? '红色' : '蓝色';
        tipEl.textContent = allowMultiple
          ? `✨ 已自动去除${cname}格线并拉平阴影（第 ${capturedList.length} 张）！可继续拍下一页，或点「完成上传」。`
          : `✨ 已自动去除${cname}格线并拉平阴影！`;
      }
    } catch (_err) {
      if (tipEl) tipEl.textContent = '⚠️ 拍照处理失败，请拿稳平板再试一次！';
    } finally {
      if (document.body.contains(overlay)) {
        shutterBtn.disabled = false;
        shutterBtn.textContent = allowMultiple ? '📸 拍一张加入' : '📸 咔嚓拍照识别';
      }
    }
  });

  const handleFileInputChange = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;
    if (tipEl) tipEl.textContent = `✨ 正在处理 ${files.length} 张照片清晰度...`;
    let added = 0;
    for (const file of files) {
      if (allowMultiple && capturedList.length >= maxPhotos) break;
      try {
        const processed = await preprocessPhotoForOcr(file, {
          cropMode,
          maxWidth: cropMode === 'square' ? 768 : 1280,
          enhance: true,
          removeGrid: degridChk ? degridChk.checked : true
        });
        if (addProcessedUrl(processed.dataUrl)) added += 1;
        if (!allowMultiple) break;
      } catch (_err) {
        // 忽略异常照片，继续处理其余照片
      }
    }
    if (allowMultiple && added === 0 && tipEl) {
      tipEl.textContent = '⚠️ 没读出可用照片，请换清晰图片重试！';
    }
  };

  overlay.querySelector('#input-pcam-file')?.addEventListener('change', handleFileInputChange);
  overlay.querySelector('#input-pcam-cam-file')?.addEventListener('change', handleFileInputChange);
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
        <span class="wr-review-meta">共 ${review.cnCount || 0} 个汉字</span>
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
    this.previewPhotoUrls = [];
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
    this.previewPhotoUrls = [];
    this.overlayEl?.classList.add('hidden');
  }

  selectQuest(q) {
    this.activeQuest = q;
    this.pickedWords = [];
    this.previewPhotoUrl = '';
    this.previewPhotoUrls = [];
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
          <span class="ww-tip-inline">💡 在写字本上写好 → 拍下来 → 交卷请老师批改！</span>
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
          </div>
        </header>

        <div class="ww-editor-grid">
          <!-- 左栏：彩色情景图 + 四要素 + 句型魔法棒 + 好词库 + 范文 -->
          <section class="ww-editor-left">
            <div class="ww-scene-frame" role="button" tabindex="0" aria-label="点击放大查看插图">${renderWritingIllustrationSvg(q.sceneKey)}</div>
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
              <div class="ww-step-title">第 2 步 · 📸 拍下写好的照片（支持多张）</div>
              <div class="ww-cam-btn-row">
                <button id="btn-ww-open-cam" type="button" class="tool-btn primary-fire-btn" ${this.ocrBusy ? 'disabled' : ''}>
                  ${this.ocrBusy ? '🔍 正在识别手写...' : this.previewPhotoUrls.length > 0 ? '📸 继续拍/加照片' : '📸 对准本子拍照片'}
                </button>
                <label class="tool-btn ww-upload-lbl">
                  🖼️ 相册多选
                  <input id="input-ww-file" type="file" accept="image/*" multiple style="display:none;" />
                </label>
                ${
                  this.previewPhotoUrls.length > 0
                    ? `<button id="btn-ww-clear-photos" type="button" class="tool-btn clear-btn" style="min-height:42px;">🗑️ 清空重拍</button>`
                    : ''
                }
              </div>
              ${
                this.previewPhotoUrls.length > 0
                  ? `<div class="ww-photo-multi-wrap">
                      <div class="multi-photo-strip">
                        ${this.previewPhotoUrls
                          .map(
                            (url, idx) => `
                            <div class="multi-photo-thumb">
                              <img src="${url}" alt="第 ${idx + 1} 张照片" />
                              <span class="multi-photo-idx">${idx + 1}</span>
                              <button type="button" class="multi-photo-del" data-ww-del-photo="${idx}" title="移除这张">×</button>
                            </div>`
                          )
                          .join('')}
                      </div>
                      <div class="ww-ocr-msg">${this.ocrStatus || `已上传 ${this.previewPhotoUrls.length} 张照片`}</div>
                    </div>`
                  : `<div class="ww-ocr-msg">${this.ocrStatus || '💡 如果写了两页，可以连续拍多张或从相册一次多选，会自动合并识别！'}</div>`
              }
            </div>

            <div class="ww-step-card ww-step-grow">
              <div class="ww-step-title">第 3 步 · ✏️ 核对文字 → 交卷批改</div>
              <textarea
                id="ww-text-area"
                class="ww-textarea"
                rows="${isEssay ? 4 : 3}"
                placeholder="拍完照这里会自动填入识别出的句子；如果有个别字认偏了，点这里改一下（也可以直接打字练习）……"
              >${this.studentText}</textarea>
              <div class="ww-submit-row">
                <button id="btn-ww-review" type="button" class="tool-btn primary-fire-btn" ${this.reviewBusy ? 'disabled' : ''}>
                  ${this.reviewBusy ? '正在认真批改…' : '⚡ 交卷请老师批改'}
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
      this.previewPhotoUrls = [];
      this.render();
    });

    bindStoryArtZoom(this.overlayEl, q.title || '');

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

    const handlePhotosCaptured = async (dataUrls) => {
      const list = Array.isArray(dataUrls) ? dataUrls.filter(Boolean) : [dataUrls].filter(Boolean);
      if (list.length === 0) return;
      this.previewPhotoUrls = [...this.previewPhotoUrls, ...list];
      this.previewPhotoUrl = this.previewPhotoUrls[this.previewPhotoUrls.length - 1] || '';
      this.ocrBusy = true;
      const mergedTexts = [];
      let lastMsg = '';
      for (let i = 0; i < list.length; i += 1) {
        this.ocrStatus = `🔍 正在识别第 ${i + 1} / ${list.length} 张照片的手写字…`;
        this.render();
        const res = await recognizePassageWithDeepSeek({
          imageDataUrl: list[i],
          settings: this.getSettings()
        });
        if (res.ok && res.text && res.text.trim()) mergedTexts.push(res.text.trim());
        if (res.message) lastMsg = res.message;
      }
      this.ocrBusy = false;
      if (mergedTexts.length > 0) {
        const cur = (this.studentText || '').trim();
        this.studentText = cur ? `${cur}\n${mergedTexts.join('\n')}` : mergedTexts.join('\n');
        this.ocrStatus = `✅ 已识别并合并 ${mergedTexts.length} / ${list.length} 张照片文字（共 ${this.previewPhotoUrls.length} 张）！核对错字后即可交卷。`;
        playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
      } else {
        this.ocrStatus = lastMsg || '暂未识别出清晰文字，可补拍清晰照片或直接核对输入！';
      }
      this.render();
    };

    this.overlayEl.querySelector('#btn-ww-clear-photos')?.addEventListener('click', () => {
      this.previewPhotoUrls = [];
      this.previewPhotoUrl = '';
      this.ocrStatus = '已清空照片，请重新拍照或从相册多选！';
      this.render();
    });
    this.overlayEl.querySelectorAll('[data-ww-del-photo]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const di = Number(btn.getAttribute('data-ww-del-photo'));
        if (!Number.isNaN(di)) {
          this.previewPhotoUrls.splice(di, 1);
          this.previewPhotoUrl = this.previewPhotoUrls[this.previewPhotoUrls.length - 1] || '';
          this.ocrStatus = this.previewPhotoUrls.length > 0 ? `当前保留 ${this.previewPhotoUrls.length} 张照片。` : '';
          this.render();
        }
      });
    });

    this.overlayEl.querySelector('#btn-ww-open-cam')?.addEventListener('click', () => {
      openCameraCaptureModal({
        cropMode: 'wide',
        title: `📸 拍摄《${q.title}》纸本写话`,
        guideText: '把你在本子上写好的句子放进红框中，光线明亮拍清楚，写多页可连拍多张！',
        allowMultiple: true,
        onCapturedMany: handlePhotosCaptured
      });
    });

    this.overlayEl.querySelector('#input-ww-file')?.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      if (files.length === 0) return;
      const urls = [];
      for (const file of files) {
        try {
          const processed = await preprocessPhotoForOcr(file, {
            cropMode: 'wide',
            maxWidth: 1200,
            enhance: true
          });
          urls.push(processed.dataUrl);
        } catch (_err) {
          // 跳过读取失败的图片
        }
      }
      if (urls.length > 0) {
        await handlePhotosCaptured(urls);
      } else {
        this.onToast?.('⚠️ 照片读取失败，请换清晰照片重试。');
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
