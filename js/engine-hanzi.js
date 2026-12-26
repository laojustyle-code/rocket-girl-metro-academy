// ============================================================================
// engine-hanzi.js — 二年级汉字田字格笔顺与 DeepSeek OCR 自由手写高容错引擎
// - 模式 1：✍️ 笔顺描红（HanziWriter 高容错 leniency=1.55 + 防偏滑兜底）
// - 模式 2：🔒 默写封印（隐藏轮廓高容错默写 + 错 2 次自动提示下一笔）
// - 模式 3：📷 自由手写（DeepSeek OCR 识别：纯净白底粗黑字图 + Top-3 候选容错 + 2次尝试人工确认兜底）
// ============================================================================

import { playSfx, isLikelyPalmTouch } from './asset-manager.js?v=v33';
import { recognizeHandwritingWithDeepSeek } from './api-deepseek.js?v=v33';
import { hasCloudOcrProxy } from './cloudbase-bridge.js?v=v33';
import { openCameraCaptureModal, preprocessPhotoForOcr } from './engine-writing-photo.js?v=v33';

export class HanziSealEngine {
  constructor({ stageEl, fx, getSettings, onAutoComplete, onWrongStroke }) {
    this.stageEl = stageEl;
    this.fx = fx;
    this.getSettings = getSettings;
    this.onAutoComplete = onAutoComplete;
    this.onWrongStroke = onWrongStroke;

    this.quest = null;
    this.mode = 'trace'; // 'trace' | 'dictation' | 'ocr' | 'photo'
    this.writer = null;
    this.completedQuiz = false;
    this.fallbackStrokeCount = 0;
    this.mistakeTotal = 0;
    this.ocrStrokes = []; // 每笔点阵数组，用于撤销与白底纯净导出
    this.ocrAttempts = 0;
    this.ocrBusy = false;
    this.ocrLastResult = null;
    this.photoPreviewUrl = '';
  }

  loadQuest(quest) {
    this.quest = quest;
    this.mode = 'trace';
    this.completedQuiz = false;
    this.fallbackStrokeCount = 0;
    this.mistakeTotal = 0;
    this.ocrStrokes = [];
    this.ocrAttempts = 0;
    this.ocrBusy = false;
    this.ocrLastResult = null;
    this.photoPreviewUrl = '';
    this.render();
  }

  render() {
    if (!this.quest) return;
    const q = this.quest;
    const maskedWord = q.word.replace(q.char, '【 ？ 】');
    const settings = this.getSettings();
    const hasCloudOcr = hasCloudOcrProxy(settings);
    const hasLocalOcrKey = Boolean((settings.dsOcrApiKey || settings.dsApiKey || '').trim());
    const ocrBtnLabel = hasCloudOcr
      ? 'DeepSeek OCR 云端识别'
      : hasLocalOcrKey
      ? 'DeepSeek OCR 识别'
      : '手写容错识别';

    this.stageEl.innerHTML = `
      <div class="quest-card-panel">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
          <div class="quest-headline is-primary-question" style="margin:0;">
            ${
              this.mode === 'dictation'
                ? `默写汉字：${q.pinyin} · ${maskedWord}`
                : this.mode === 'ocr'
                ? `自由手写：“${q.char}”（${q.pinyin} · ${q.word}）`
                : this.mode === 'photo'
                ? `写字本拍单字：“${q.char}”（${q.pinyin} · ${q.word}）`
                : `书写汉字：“${q.char}”（${q.pinyin} · ${q.word}）`
            }
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" id="btn-hz-photo" class="tool-btn ${this.mode === 'photo' ? 'primary-fire-btn' : ''}">📸 拍本子</button>
            <button type="button" id="btn-hz-trace" class="tool-btn ${this.mode === 'trace' ? 'primary-fire-btn' : ''}">✍️ 描红</button>
            <button type="button" id="btn-hz-dictate" class="tool-btn ${this.mode === 'dictation' ? 'primary-fire-btn' : ''}">🔒 默写</button>
            <button type="button" id="btn-hz-ocr" class="tool-btn ${this.mode === 'ocr' ? 'primary-fire-btn' : ''}">🖊️ 手写OCR</button>
            ${this.mode !== 'ocr' && this.mode !== 'photo' ? '<button type="button" id="btn-hz-anim" class="tool-btn">▶️ 演示</button>' : this.mode === 'ocr' ? '<button type="button" id="btn-hz-undo-stroke" class="tool-btn">↩ 撤回</button>' : ''}
            <button type="button" id="btn-hz-rewrite" class="tool-btn">🗑️ 重写</button>
          </div>
        </div>
      </div>

      <div class="quest-card-panel" style="display:grid;grid-template-columns:284px 1fr;gap:24px;align-items:center;flex:1;">
        <!-- 田字格书写区（含离线/慢网楷体字模水印兜底，绝不空白！） -->
        <div style="display:flex;flex-direction:column;align-items:center;gap:10px;">
          <div style="position:relative;width:264px;height:264px;background:#fffef8;border:4px solid #ef5350;border-radius:14px;box-shadow:0 10px 24px rgba(0,0,0,0.45);overflow:hidden;">
            <svg viewBox="0 0 264 264" width="264" height="264" style="position:absolute;inset:0;pointer-events:none;">
              <line x1="0" y1="132" x2="264" y2="132" stroke="#ef9a9a" stroke-dasharray="6 5" stroke-width="1.5"/>
              <line x1="132" y1="0" x2="132" y2="264" stroke="#ef9a9a" stroke-dasharray="6 5" stroke-width="1.5"/>
              <line x1="0" y1="0" x2="264" y2="264" stroke="#ffcdd2" stroke-dasharray="4 6" stroke-width="1"/>
              <line x1="264" y1="0" x2="0" y2="264" stroke="#ffcdd2" stroke-dasharray="4 6" stroke-width="1"/>
            </svg>
            ${
              this.mode === 'trace'
                ? `<div id="hanzi-watermark-fallback" style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:190px;line-height:1;color:rgba(16,37,74,0.2);font-family:'KaiTi','STKaiti','Microsoft YaHei',serif;pointer-events:none;z-index:1;">${q.char}</div>`
                : ''
            }
            <div id="hanzi-writer-target" class="hanzi-target-box" style="position:relative;width:264px;height:264px;z-index:2;"></div>
          </div>

          ${
            this.mode === 'photo'
              ? `<div style="width:264px;display:flex;flex-direction:column;gap:8px;">
                  <button type="button" id="btn-hz-open-cam" class="tool-btn primary-fire-btn" style="width:100%;" ${this.ocrBusy ? 'disabled' : ''}>
                    ${this.ocrBusy ? '🔍 DeepSeek OCR 识别中...' : '📸 对准本子拍这个字'}
                  </button>
                  <label class="tool-btn ww-upload-lbl" style="width:100%;">
                    🖼️ 从相机 / 相册选图
                    <input id="input-hz-file" type="file" accept="image/*" capture="environment" style="display:none;" />
                  </label>
                </div>`
              : this.mode === 'ocr'
              ? `<button type="button" id="btn-hz-ocr-submit" class="tool-btn primary-fire-btn" style="width:100%;" ${this.ocrBusy ? 'disabled' : ''}>
                  ${this.ocrBusy ? '🔍 正在调用 DeepSeek OCR 识别...' : `🔍 写好啦 · ${ocrBtnLabel}`}
                </button>`
              : ''
          }

          <span id="hanzi-quiz-status" style="font-size:0.84rem;font-weight:800;color:#80d8ff;text-align:center;">
            ${
              this.mode === 'photo'
                ? '在纸质田字格本子上用铅笔写好“' + q.char + '”，对准红色方框拍一下，识别更准更护手！'
                : this.mode === 'ocr'
                ? '用触控笔在田字格内自由写出整个汉字（允许轻度歪斜连笔），写完点击上方按钮识别！'
                : '已开启二年级高容错笔顺识别，请用触控笔按正确方向书写！'
            }
          </span>
        </div>

        <!-- 汉字属性、易错提示与高容错兜底区 -->
        <div style="display:flex;flex-direction:column;gap:12px;">
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <span class="zone-pill">拼音：${q.pinyin}</span>
            <span class="zone-pill">组词：${this.mode === 'dictation' ? maskedWord : q.word}</span>
            <span class="zone-pill gold">部首：${q.radical}</span>
            <span class="zone-pill">结构：${q.structure}</span>
            <span class="zone-pill" style="border-color:#00e676;color:#b9f6ca;">🛡️ 儿童高容错已开</span>
          </div>

          <div style="padding:16px 18px;border-radius:12px;background:rgba(255,213,79,0.14);border:1.5px solid rgba(255,213,79,0.5);">
            <div style="font-size:0.86rem;font-weight:900;color:#ffd54f;margin-bottom:6px;">⚡ 二年级易错笔画重点提醒</div>
            <p style="font-size:1.12rem;font-weight:700;color:#ffffff;line-height:1.5;">${q.tip}</p>
          </div>

          ${
            (this.mode === 'ocr' || this.mode === 'photo') && this.ocrLastResult
              ? `<div style="padding:12px 14px;border-radius:12px;background:rgba(16,36,74,0.88);border:1.5px solid ${
                  this.ocrLastResult.ok ? '#00e676' : '#ffd54f'
                };font-size:0.9rem;font-weight:800;color:${this.ocrLastResult.ok ? '#b9f6ca' : '#ffe082'};">
                  ${this.ocrLastResult.message}
                </div>`
              : ''
          }

          <div id="hanzi-tolerance-pass" class="${this.shouldShowToleranceBypass() ? '' : 'hidden'} tolerance-pass-banner">
            <span>🛡️ 手写识别偶尔会受笔尖偏滑影响，觉得已经写对啦可以直接放行：</span>
            <button type="button" id="btn-hz-manual-pass" class="tool-btn" style="border-color:#00e676;color:#b9f6ca;">✨ 我已经写对啦 · 容错通关</button>
          </div>

          <div id="hanzi-seal-badge" class="${this.completedQuiz ? '' : 'hidden'}" style="padding:12px 16px;border-radius:12px;background:rgba(0,230,118,0.2);border:2px solid #00e676;color:#b9f6ca;font-weight:900;">
            ✅ 汉字封印完成！正在自动发射激光进入下一题...
          </div>
        </div>
      </div>
    `;

    document.getElementById('btn-hz-photo')?.addEventListener('click', () => {
      this.mode = 'photo';
      this.completedQuiz = false;
      this.ocrLastResult = null;
      this.render();
    });

    document.getElementById('btn-hz-trace')?.addEventListener('click', () => {
      this.mode = 'trace';
      this.completedQuiz = false;
      this.mistakeTotal = 0;
      this.render();
    });

    document.getElementById('btn-hz-dictate')?.addEventListener('click', () => {
      this.mode = 'dictation';
      this.completedQuiz = false;
      this.mistakeTotal = 0;
      this.render();
    });

    document.getElementById('btn-hz-ocr')?.addEventListener('click', () => {
      this.mode = 'ocr';
      this.completedQuiz = false;
      this.ocrStrokes = [];
      this.ocrLastResult = null;
      this.render();
    });

    document.getElementById('btn-hz-anim')?.addEventListener('click', () => {
      if (this.writer) {
        this.writer.showOutline();
        this.writer.animateCharacter({
          onComplete: () => {
            if (this.mode === 'dictation') this.writer.hideOutline();
            this.startWriterQuiz();
          }
        });
      }
    });

    document.getElementById('btn-hz-undo-stroke')?.addEventListener('click', () => {
      if (this.ocrStrokes.length > 0) {
        this.ocrStrokes.pop();
        this.redrawOcrCanvas();
      }
    });

    document.getElementById('btn-hz-rewrite')?.addEventListener('click', () => {
      this.completedQuiz = false;
      this.fallbackStrokeCount = 0;
      this.mistakeTotal = 0;
      this.ocrStrokes = [];
      this.ocrLastResult = null;
      this.render();
    });

    document.getElementById('btn-hz-manual-pass')?.addEventListener('click', () => {
      this.completeHanziSuccess(`🌟 认真书写容错通关！“${q.char}”（${q.word}）封印解锁！`);
    });

    if (this.mode === 'photo') {
      this.mountPhotoPreviewInGrid();
      const handleCharPhoto = async (dataUrl) => {
        this.photoPreviewUrl = dataUrl;
        this.ocrBusy = true;
        this.render();
        const res = await recognizeHandwritingWithDeepSeek({
          imageDataUrl: dataUrl,
          expectedChar: q.char,
          expectedWord: q.word,
          strokeCount: 5,
          inkRatio: 0.12,
          settings: this.getSettings()
        });
        this.ocrBusy = false;
        this.ocrLastResult = res;
        if (res.ok) {
          this.render();
          this.completeHanziSuccess(`⚡ ${res.message}`);
        } else {
          this.ocrAttempts += 1;
          playSfx('sfx_bounce.mp3', this.getSettings().sfxEnabled);
          this.render();
          if (this.onWrongStroke) this.onWrongStroke(res.message);
        }
      };
      document.getElementById('btn-hz-open-cam')?.addEventListener('click', () => {
        openCameraCaptureModal({
          cropMode: 'square',
          title: `📸 拍下写字本上的“${q.char}”字`,
          guideText: `把田字格里的“${q.char}”字对准红框中间，光线明亮拍清楚！`,
          onCaptured: handleCharPhoto
        });
      });
      document.getElementById('input-hz-file')?.addEventListener('change', async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        try {
          const processed = await preprocessPhotoForOcr(file, { cropMode: 'square', maxWidth: 768, enhance: true });
          await handleCharPhoto(processed.dataUrl);
        } catch (_err) {}
      });
    } else if (this.mode === 'ocr') {
      this.mountOcrFreehandCanvas();
    } else {
      this.mountHanziInstance();
    }
  }

  mountPhotoPreviewInGrid() {
    const target = document.getElementById('hanzi-writer-target');
    if (!target || !this.quest) return;
    if (this.photoPreviewUrl) {
      target.innerHTML = `<img src="${this.photoPreviewUrl}" alt="临时单字照片" style="width:100%;height:100%;object-fit:contain;border-radius:10px;opacity:0.95;" />`;
    } else {
      target.innerHTML = `<div style="width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;color:#455a64;text-align:center;padding:12px;">
        <span style="font-size:4.8rem;line-height:1;color:#cbd5e1;font-weight:900;">${this.quest.char}</span>
        <span style="font-size:0.76rem;color:#64748b;font-weight:800;">在本子上写好后点下方拍照</span>
      </div>`;
    }
  }

  shouldShowToleranceBypass() {
    if (this.completedQuiz) return false;
    if (this.mode === 'ocr' || this.mode === 'photo') return this.ocrAttempts >= 2;
    return this.mistakeTotal >= 4;
  }

  completeHanziSuccess(customText = null) {
    if (this.completedQuiz) return;
    this.completedQuiz = true;
    playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
    const rect = this.stageEl.getBoundingClientRect();
    this.fx.burstSparks(rect.left + 140, rect.top + 180, 30);
    const statusEl = document.getElementById('hanzi-quiz-status');
    if (statusEl) {
      statusEl.style.color = '#00e676';
      statusEl.textContent = customText || `🎉 太棒了！“${this.quest.char}”字封印完成！`;
    }
    document.getElementById('hanzi-seal-badge')?.classList.remove('hidden');
    document.getElementById('hanzi-tolerance-pass')?.classList.add('hidden');
    if (this.onAutoComplete) this.onAutoComplete();
  }

  // --------------------------------------------------------------------------
  // 模式 1 & 2：HanziWriter 高容错描红 / 默写（leniency: 1.55）
  // --------------------------------------------------------------------------
  mountHanziInstance() {
    const target = document.getElementById('hanzi-writer-target');
    const statusEl = document.getElementById('hanzi-quiz-status');
    if (!target || !this.quest) return;

    if (typeof window.HanziWriter !== 'undefined') {
      let settled = false;
      const fallbackToOffline = () => {
        if (settled || this.mode === 'ocr' || this.mode === 'photo') return;
        settled = true;
        this.writer = null;
        this.mode = 'ocr';
        const wm = document.getElementById('hanzi-watermark-fallback');
        if (wm) wm.remove();
        this.mountOcrFreehandCanvas();
        if (statusEl) {
          statusEl.textContent = '已自动切换为离线描红手写板（字模清晰），写完点识别或切「📸 拍本子」！';
        }
      };
      const loadTimer = window.setTimeout(fallbackToOffline, 2500);
      try {
        this.writer = window.HanziWriter.create(target, this.quest.char, {
          width: 256,
          height: 256,
          padding: 12,
          showCharacter: false,
          showOutline: this.mode === 'trace',
          strokeColor: '#10254a',
          outlineColor: '#cfd8dc',
          drawingColor: '#ff2e55',
          drawingWidth: 18,
          highlightColor: '#00bcd4',
          showHintAfterMisses: 2,
          leniency: 1.55,
          onLoadCharDataSuccess: () => {
            if (settled) return;
            settled = true;
            window.clearTimeout(loadTimer);
            const wm = document.getElementById('hanzi-watermark-fallback');
            if (wm) wm.remove();
            this.startWriterQuiz();
          },
          onLoadCharDataError: () => {
            window.clearTimeout(loadTimer);
            fallbackToOffline();
          }
        });
        return;
      } catch (_e) {
        window.clearTimeout(loadTimer);
        fallbackToOffline();
        return;
      }
    }

    this.mode = 'ocr';
    this.mountOcrFreehandCanvas();
    if (statusEl) {
      statusEl.textContent = '已自动切换为自由田字格手写板，写完点击识别即可！';
    }
  }

  startWriterQuiz() {
    if (!this.writer) return;
    const statusEl = document.getElementById('hanzi-quiz-status');
    this.writer.quiz({
      leniency: 1.55,
      showHintAfterMisses: 2,
      onCorrectStroke: (strokeData) => {
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        if (statusEl) {
          statusEl.style.color = '#80d8ff';
          statusEl.textContent = `笔画漂亮！（已写 ${strokeData.strokeNum + 1} 笔，还剩 ${strokeData.strokesRemaining} 笔）`;
        }
      },
      onMistake: (strokeData) => {
        this.mistakeTotal += 1;
        playSfx('sfx_bounce.mp3', this.getSettings().sfxEnabled);
        if (statusEl) {
          statusEl.style.color = '#ff8a80';
          statusEl.textContent = `没关系，看清蓝色高亮方向再写一笔！（本笔已试 ${strokeData.mistakesOnStroke} 次）`;
        }
        if (this.mistakeTotal >= 4) {
          document.getElementById('hanzi-tolerance-pass')?.classList.remove('hidden');
        }
        if (strokeData.totalMistakes >= 3 && this.onWrongStroke) {
          this.onWrongStroke(`“${this.quest.char}”字笔顺有误`);
        }
      },
      onComplete: () => {
        this.completeHanziSuccess(`🎉 太棒了！“${this.quest.char}”字笔顺封印完成！`);
      }
    });
  }

  // --------------------------------------------------------------------------
  // 模式 3：自由田字格手写 + DeepSeek OCR 识别（白底无网格干净导出 + Top-3 容错）
  // --------------------------------------------------------------------------
  mountOcrFreehandCanvas() {
    const target = document.getElementById('hanzi-writer-target');
    if (!target || !this.quest) return;

    target.innerHTML = `
      <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:184px;color:rgba(16,37,74,0.11);font-family:'KaiTi','STKaiti',serif;pointer-events:none;">${this.quest.char}</div>
      <canvas id="ocr-hanzi-cvs" width="264" height="264" style="position:relative;width:264px;height:264px;cursor:crosshair;touch-action:none;"></canvas>
    `;

    const cvs = document.getElementById('ocr-hanzi-cvs');
    if (!cvs) return;
    let drawing = false;
    let activeStroke = null;

    cvs.addEventListener('pointerdown', (e) => {
      if (isLikelyPalmTouch(e)) return;
      e.preventDefault();
      cvs.setPointerCapture(e.pointerId);
      drawing = true;
      const r = cvs.getBoundingClientRect();
      const x = ((e.clientX - r.left) / Math.max(1, r.width)) * cvs.width;
      const y = ((e.clientY - r.top) / Math.max(1, r.height)) * cvs.height;
      const pressure = e.pointerType === 'pen' && e.pressure > 0 ? Math.max(0.65, Math.min(1.5, e.pressure * 1.4)) : 1;
      activeStroke = [{ x, y, w: 9.5 * pressure }];
      this.ocrStrokes.push(activeStroke);
      this.redrawOcrCanvas();
    });

    cvs.addEventListener('pointermove', (e) => {
      if (!drawing || !activeStroke || isLikelyPalmTouch(e)) return;
      const r = cvs.getBoundingClientRect();
      const x = ((e.clientX - r.left) / Math.max(1, r.width)) * cvs.width;
      const y = ((e.clientY - r.top) / Math.max(1, r.height)) * cvs.height;
      const pressure = e.pointerType === 'pen' && e.pressure > 0 ? Math.max(0.65, Math.min(1.5, e.pressure * 1.4)) : 1;
      activeStroke.push({ x, y, w: 9.5 * pressure });
      this.redrawOcrCanvas();
    });

    const endStroke = () => {
      if (!drawing) return;
      drawing = false;
      activeStroke = null;
      playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
    };
    cvs.addEventListener('pointerup', endStroke);
    cvs.addEventListener('pointercancel', endStroke);

    this.redrawOcrCanvas();

    document.getElementById('btn-hz-ocr-submit')?.addEventListener('click', () => {
      this.submitOcrHandwriting();
    });
  }

  redrawOcrCanvas() {
    const cvs = document.getElementById('ocr-hanzi-cvs');
    if (!cvs) return;
    const ctx = cvs.getContext('2d');
    ctx.clearRect(0, 0, cvs.width, cvs.height);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#10254a';

    for (const stroke of this.ocrStrokes) {
      if (!stroke || stroke.length === 0) continue;
      if (stroke.length === 1) {
        ctx.fillStyle = '#10254a';
        ctx.beginPath();
        ctx.arc(stroke[0].x, stroke[0].y, stroke[0].w / 2, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      for (let i = 1; i < stroke.length; i++) {
        ctx.lineWidth = stroke[i].w || 9.5;
        ctx.beginPath();
        ctx.moveTo(stroke[i - 1].x, stroke[i - 1].y);
        ctx.lineTo(stroke[i].x, stroke[i].y);
        ctx.stroke();
      }
    }
  }

  /**
   * 导出纯净高对比度白底粗黑字 PNG（不含红色田字格和浅灰底字），大幅提高 DeepSeek OCR 准确率
   */
  exportCleanHandwritingImage() {
    const off = document.createElement('canvas');
    off.width = 256;
    off.height = 256;
    const ctx = off.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#000000';
    ctx.fillStyle = '#000000';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (const stroke of this.ocrStrokes) {
      if (!stroke || stroke.length === 0) continue;
      if (stroke.length === 1) {
        ctx.beginPath();
        ctx.arc(stroke[0].x, stroke[0].y, 5.5, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      ctx.lineWidth = 11;
      ctx.beginPath();
      ctx.moveTo(stroke[0].x, stroke[0].y);
      for (let i = 1; i < stroke.length; i++) {
        ctx.lineTo(stroke[i].x, stroke[i].y);
      }
      ctx.stroke();
    }

    // 计算黑墨水像素占比（防白卷）
    const imgData = ctx.getImageData(0, 0, 256, 256).data;
    let darkPx = 0;
    for (let i = 0; i < imgData.length; i += 4) {
      if (imgData[i] < 180) darkPx += 1;
    }
    const inkRatio = darkPx / (256 * 256);
    return { dataUrl: off.toDataURL('image/png'), inkRatio };
  }

  async submitOcrHandwriting() {
    if (this.ocrBusy || !this.quest || this.completedQuiz) return;
    const { dataUrl, inkRatio } = this.exportCleanHandwritingImage();
    this.ocrBusy = true;
    this.render();

    const res = await recognizeHandwritingWithDeepSeek({
      imageDataUrl: dataUrl,
      expectedChar: this.quest.char,
      expectedWord: this.quest.word,
      strokeCount: this.ocrStrokes.length,
      inkRatio,
      settings: this.getSettings()
    });

    this.ocrBusy = false;
    this.ocrLastResult = res;
    if (res.ok) {
      this.render();
      this.completeHanziSuccess(`⚡ ${res.message}`);
    } else {
      if (res.source !== 'empty_check') {
        this.ocrAttempts += 1;
      }
      playSfx('sfx_bounce.mp3', this.getSettings().sfxEnabled);
      this.render();
      if (this.onWrongStroke && res.source !== 'empty_check') {
        this.onWrongStroke(res.message);
      }
    }
  }

  validate() {
    if (this.completedQuiz) {
      return { ok: true, message: `⚡ 汉字封印“${this.quest.char}”（${this.quest.word}）已掌握！` };
    }
    if (this.mode === 'ocr' && this.ocrStrokes.length > 0 && !this.ocrBusy) {
      this.submitOcrHandwriting();
      return { ok: false, wrongAnswer: 'OCR正在识别中', message: '正在用 DeepSeek OCR 识别你写的汉字，请稍等一秒哦！' };
    }
    return {
      ok: false,
      wrongAnswer: `“${this.quest.char}”字尚未写完`,
      message: `请先在田字格内完成“${this.quest.char}”的书写（也可切换 📷 自由手写 OCR 模式）！`
    };
  }
}
