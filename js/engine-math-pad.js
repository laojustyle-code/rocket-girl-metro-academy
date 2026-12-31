// ============================================================================
// engine-math-pad.js — Math Units 1–4 Interactive Engine
// - U3: 9×9 Incomplete Matrix, 1 Chant -> 2 Equations, Dot Array "几个几", Multiply-Add/Sub
// - U1: Tens Continuous Borrow Subtraction, Two-Step Add/Sub, SVG Line-Segment Diagrams
// - U2: RMB 元角分 Conversion/Comparison, Dual-Way Payment Enumeration, Enough + Change
// - U4: N/S/E/W Metro City SVG Planar Grid Route Planner & Facing Rotations
// - Toggleable Semi-Transparent Stylus Laser Scratchpad
// ============================================================================

import { renderItemSvg, renderCurrencySvg, playSfx, isLikelyPalmTouch, cleanQuestDisplayTitle, cleanMathSubNote } from './asset-manager.js?v=v52';
import { renderIntelAndScaffoldHtml, bindScaffoldToggle } from './engine-upgrade-mode.js?v=v52';

/**
 * 判定数学题在 11 寸平板横屏一页最多可并排展示几道题
 * - 二周目高阶题 / intelCard / logic_choice / segment_diagram / enough_change / dual_pay / route_trace: 1（独占宽敞大屏）
 * - calc_pad 且无 storyPrompt: 4（纯计算题 2×2 一页 4 题超大字体无留白）
 * - 其余 math_pad 题型: 2（应用题/矩阵/口诀/点阵/换算/方向/幻方，左右 2 题宽敞清晰）
 */
export function getMathQuestBatchLimit(q) {
  if (!q || q._engine !== 'math_pad') return 1;
  if (q._isUpgrade || q.intelCard || q.type === 'logic_choice') return 1;
  if (
    q.type === 'segment_diagram' ||
    q.type === 'enough_change' ||
    q.type === 'dual_pay' ||
    q.type === 'route_trace' ||
    q.type === 'order_values' ||
    q.type === 'grid_map_fill'
  ) {
    return 1;
  }
  if (q.type === 'dot_array' && q.fillEquation) return 2;
  if (q.type === 'facing_compass' && Array.isArray(q.fillBlanks) && q.fillBlanks.length > 0) return 1;
  if (q.type === 'calc_pad') {
    if (q.tableRows || q.svgType || (Array.isArray(q.extraSlots) && q.extraSlots.length > 0)) return 1;
    if (!q.storyPrompt) return 6;
    return 2;
  }
  return 2;
}

export class MathPadEngine {
  constructor({ stageEl, fx, getSettings, onAutoSolve, onAutoMistake }) {
    this.stageEl = stageEl;
    this.fx = fx;
    this.getSettings = getSettings;
    this.onAutoSolve = onAutoSolve;
    this.onAutoMistake = onAutoMistake;

    this.quest = null;
    this.zoneData = null;
    this.slots = {};
    this.focusedSlot = null;
    this.choiceValue = null;
    this.operatorValue = null;
    this.activeTray = 'A';
    this.trayA = [];
    this.trayB = [];
    this.routeSteps = [];
    this.autoCheckTimer = null;
    this.solvedTriggered = false;
    this.overwriteFocusedOnNextDigit = false;
    this.scaffoldOpen = false;

    // 多题同页批量模式状态
    this.batchMode = false;
    this.batchItems = [];
    this.activeBatchIdx = 0;
    this.batchCallbacks = null;
    this.batchMistakeTimers = {};
    this.batchCompleteTimer = null;
    this._lastEmittedBatchKey = '';

    this.initScratchpad();
  }

  destroy() {
    if (this.autoCheckTimer) {
      clearTimeout(this.autoCheckTimer);
      this.autoCheckTimer = null;
    }
    if (this.batchCompleteTimer) {
      clearTimeout(this.batchCompleteTimer);
      this.batchCompleteTimer = null;
    }
    Object.values(this.batchMistakeTimers || {}).forEach((t) => clearTimeout(t));
    this.batchMistakeTimers = {};
    this.batchMode = false;
    this.batchItems = [];
    this.batchCallbacks = null;
    this.solvedTriggered = false;
  }

  initScratchpad() {
    this.scratchLayer = document.getElementById('laser-scratchpad-layer');
    this.scratchCanvas = document.getElementById('scratchpad-canvas');
    this.scratchMode = 'pen';
    if (!this.scratchCanvas) return;

    const ctx = this.scratchCanvas.getContext('2d');
    let drawing = false;

    const syncSize = () => {
      if (!this.scratchCanvas || this.scratchLayer.classList.contains('hidden')) return;
      const rect = this.scratchCanvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0 && (this.scratchCanvas.width !== Math.floor(rect.width) || this.scratchCanvas.height !== Math.floor(rect.height))) {
        this.scratchCanvas.width = Math.floor(rect.width);
        this.scratchCanvas.height = Math.floor(rect.height);
      }
    };
    this.syncScratchSize = syncSize;
    window.addEventListener('resize', syncSize);

    this.scratchCanvas.addEventListener('pointerdown', (e) => {
      if (isLikelyPalmTouch(e)) return;
      e.preventDefault();
      syncSize();
      this.scratchCanvas.setPointerCapture(e.pointerId);
      drawing = true;
      const r = this.scratchCanvas.getBoundingClientRect();
      ctx.beginPath();
      ctx.moveTo(e.clientX - r.left, e.clientY - r.top);
    });

    this.scratchCanvas.addEventListener('pointermove', (e) => {
      if (!drawing || isLikelyPalmTouch(e)) return;
      const r = this.scratchCanvas.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      if (this.scratchMode === 'eraser') {
        ctx.clearRect(x - 18, y - 18, 36, 36);
      } else {
        ctx.strokeStyle = '#ffea00';
        const pressure = e.pointerType === 'pen' && e.pressure > 0 ? Math.max(0.55, Math.min(1.6, e.pressure * 1.4)) : 1;
        ctx.lineWidth = 3.2 * pressure;
        ctx.lineCap = 'round';
        ctx.lineTo(x, y);
        ctx.stroke();
        this.fx.emitStylusPoint(e.clientX, e.clientY);
      }
    });

    const stopDraw = () => {
      drawing = false;
    };
    this.scratchCanvas.addEventListener('pointerup', stopDraw);
    this.scratchCanvas.addEventListener('pointercancel', stopDraw);

    const penBtn = document.getElementById('btn-scratch-pen');
    const eraserBtn = document.getElementById('btn-scratch-eraser');
    const clearBtn = document.getElementById('btn-scratch-clear');
    const closeBtn = document.getElementById('btn-scratch-close');

    if (penBtn) {
      penBtn.addEventListener('click', () => {
        this.scratchMode = 'pen';
        penBtn.classList.add('active');
        if (eraserBtn) eraserBtn.classList.remove('active');
      });
    }
    if (eraserBtn) {
      eraserBtn.addEventListener('click', () => {
        this.scratchMode = 'eraser';
        eraserBtn.classList.add('active');
        if (penBtn) penBtn.classList.remove('active');
      });
    }
    if (clearBtn) {
      clearBtn.addEventListener('click', () => this.clearScratchpad());
    }
    if (closeBtn) {
      closeBtn.addEventListener('click', () => this.toggleScratchpad(false));
    }
  }

  toggleScratchpad(forceState) {
    if (!this.scratchLayer) return;
    const nextOpen = typeof forceState === 'boolean' ? forceState : this.scratchLayer.classList.contains('hidden');
    this.scratchLayer.classList.toggle('hidden', !nextOpen);
    const toggleBtn = document.getElementById('btn-toggle-scratchpad');
    if (toggleBtn) toggleBtn.classList.toggle('active', nextOpen);
    if (nextOpen && this.syncScratchSize) {
      window.setTimeout(() => this.syncScratchSize(), 30);
    }
  }

  clearScratchpad() {
    if (!this.scratchCanvas) return;
    const ctx = this.scratchCanvas.getContext('2d');
    ctx.clearRect(0, 0, this.scratchCanvas.width, this.scratchCanvas.height);
  }

  loadQuest(quest, zoneData = null) {
    this.destroy();
    this.quest = quest;
    this.zoneData = zoneData;
    this.slots = {};
    this.focusedSlot = null;
    this.choiceValue = null;
    this.operatorValue = null;
    this.activeTray = 'A';
    this.trayA = [];
    this.trayB = [];
    this.routeSteps = [];
    this.orderPicked = [];
    this.gridMapPlacements = {};
    this.gridMapSelectedToken = null;
    this.solvedTriggered = false;
    this.overwriteFocusedOnNextDigit = false;
    this.scaffoldOpen = false;

    // Initialize default focus slot per quest type
    if ((quest.type === 'matrix_fill' || quest.type === 'magic_square') && quest.blanks.length > 0) {
      this.focusedSlot = `cell_${quest.blanks[0].r}_${quest.blanks[0].c}`;
    } else if (quest.type === 'chant_equations') {
      this.focusedSlot = 'eq1_a';
    } else if (quest.type === 'dot_array') {
      this.focusedSlot = quest.fillEquation ? 'eq_a' : 'ans';
    } else if (quest.type === 'calc_pad') {
      this.focusedSlot = Array.isArray(quest.extraSlots) && quest.extraSlots.length > 0 ? quest.extraSlots[0].id : 'ans';
    } else if (quest.type === 'facing_compass' && Array.isArray(quest.fillBlanks) && quest.fillBlanks.length > 0) {
      this.focusedSlot = quest.fillBlanks[0].id;
    } else if (quest.type === 'segment_diagram') {
      this.focusedSlot = 'step1';
    } else if (quest.type === 'convert_compare') {
      this.focusedSlot = 'sub';
    } else if (quest.type === 'enough_change') {
      this.focusedSlot = 'total';
    }

    this.render();
  }

  render() {
    if (!this.quest) return;
    const q = this.quest;
    switch (q.type) {
      case 'matrix_fill':
        this.renderMatrixFill(q);
        break;
      case 'chant_equations':
        this.renderChantEquations(q);
        break;
      case 'dot_array':
        this.renderDotArray(q);
        break;
      case 'calc_pad':
        this.renderCalcPad(q);
        break;
      case 'logic_choice':
        this.renderLogicChoice(q);
        break;
      case 'segment_diagram':
        this.renderSegmentDiagram(q);
        break;
      case 'convert_compare':
        this.renderConvertCompare(q);
        break;
      case 'dual_pay':
        this.renderDualPay(q);
        break;
      case 'enough_change':
        this.renderEnoughChange(q);
        break;
      case 'route_trace':
        this.renderRouteTrace(q);
        break;
      case 'facing_compass':
        this.renderFacingCompass(q);
        break;
      case 'magic_square':
        this.renderMagicSquare(q);
        break;
      case 'order_values':
        this.renderOrderValues(q);
        break;
      case 'grid_map_fill':
        this.renderGridMapFill(q);
        break;
      default:
        this.stageEl.innerHTML = `<div class="quest-card-panel">Unsupported math quest: ${q.type}</div>`;
    }
  }

  renderKeypadHtml(slotOrder = []) {
    return `
      <div class="num-keypad" data-slot-order="${slotOrder.join(',')}">
        ${[1, 2, 3, 4, 5, 6, 7, 8, 9, 0]
          .map((n) => `<button type="button" class="num-key-btn" data-num="${n}">${n}</button>`)
          .join('')}
        <button type="button" class="num-key-btn" data-num="DEL" style="min-width:70px;background:#5c1d31;">⌫</button>
        ${slotOrder.length > 1 ? '<button type="button" class="num-key-btn" data-num="NEXT" style="min-width:96px;background:#0277bd;font-size:0.9rem;">下一格 ▶</button>' : ''}
      </div>
    `;
  }

  bindSlotsAndKeypad(slotOrder = []) {
    this.stageEl.querySelectorAll('[data-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextSlot = btn.getAttribute('data-slot');
        this.focusedSlot = nextSlot;
        this.overwriteFocusedOnNextDigit = Boolean(this.slots[nextSlot]);
        this.render();
      });
    });

    this.stageEl.querySelectorAll('[data-num]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-num');
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        if (key === 'NEXT' && slotOrder.length > 1) {
          const idx = slotOrder.indexOf(this.focusedSlot);
          const nextSlot = slotOrder[(idx + 1) % slotOrder.length];
          this.focusedSlot = nextSlot;
          this.overwriteFocusedOnNextDigit = Boolean(this.slots[nextSlot]);
          this.render();
          return;
        }
        if (!this.focusedSlot) return;
        const cur = this.slots[this.focusedSlot] || '';
        if (key === 'DEL') {
          this.overwriteFocusedOnNextDigit = false;
          this.slots[this.focusedSlot] = cur.slice(0, -1);
          if (this.autoCheckTimer) {
            clearTimeout(this.autoCheckTimer);
            this.autoCheckTimer = null;
          }
        } else {
          // 点选已有数字的格子后再按数字，直接覆写新答案，避免误拼成 3 位数
          const base = this.overwriteFocusedOnNextDigit ? '' : cur;
          this.overwriteFocusedOnNextDigit = false;
          if (base.length < 3) {
            const nextVal = base === '0' ? key : base + key;
            this.slots[this.focusedSlot] = nextVal;
            // 如果该空格位数已达到预期答案位数，自动跳到下一个尚未填满的空格
            if (slotOrder.length > 1) {
              const expLen = this.getExpectedSlotLength(this.focusedSlot);
              if (expLen > 0 && nextVal.length >= expLen) {
                const nextEmpty = slotOrder.find(
                  (sid) => sid !== this.focusedSlot && !(this.slots[sid] && this.slots[sid].length >= this.getExpectedSlotLength(sid))
                );
                if (nextEmpty) {
                  this.focusedSlot = nextEmpty;
                  this.overwriteFocusedOnNextDigit = Boolean(this.slots[nextEmpty]);
                }
              }
            }
          }
        }
        this.render();
        // 即使按 DEL 删改，只要删完后全对也要立刻触发自动发射激光；仅跳过删改中的错题提醒
        this.scheduleAutoEvaluate(false, key === 'DEL');
      });
    });
  }

  getExpectedSlotLength(slotId) {
    const q = this.quest;
    if (!q) return 1;
    if (q.type === 'matrix_fill' || q.type === 'magic_square') {
      const b = q.blanks.find((x) => `cell_${x.r}_${x.c}` === slotId);
      return b ? String(b.answer).length : 1;
    }
    if (q.type === 'chant_equations') {
      if (slotId.endsWith('_p')) return String(q.product).length;
      return 1;
    }
    if (q.type === 'dot_array') {
      if (q.fillEquation && slotId !== 'ans') return 1;
      return String(q.answerNumber).length;
    }
    if (q.type === 'calc_pad') {
      if (Array.isArray(q.extraSlots) && q.extraSlots.length > 0) {
        const es = q.extraSlots.find((s) => s.id === slotId);
        return es ? String(es.answer).length : 1;
      }
      return String(q.answer).length;
    }
    if (q.type === 'segment_diagram') {
      return slotId === 'step1' ? String(q.step1Answer).length : String(q.answer).length;
    }
    if (q.type === 'convert_compare') return String(q.subAnswer).length;
    if (q.type === 'enough_change') {
      return slotId === 'total' ? String(q.totalAnswer).length : String(q.diffAnswer).length;
    }
    return 1;
  }

  isReadyForMistakeCheck() {
    const q = this.quest;
    if (!q) return false;
    const slotDone = (sid) => (this.slots[sid] || '').length >= this.getExpectedSlotLength(sid);

    if (q.type === 'matrix_fill' || q.type === 'magic_square') {
      return q.blanks.every((b) => slotDone(`cell_${b.r}_${b.c}`));
    }
    if (q.type === 'chant_equations') {
      return ['eq1_a', 'eq1_b', 'eq1_p', 'eq2_a', 'eq2_b', 'eq2_p'].every(slotDone);
    }
    if (q.type === 'dot_array') {
      if (q.fillEquation) {
        const ord = this.getSlotOrderForQuest(q);
        return ord.every((sid) => slotDone(sid));
      }
      return Boolean(this.choiceValue) && slotDone('ans');
    }
    if (q.type === 'calc_pad') {
      if (Array.isArray(q.extraSlots) && q.extraSlots.length > 0) {
        return q.extraSlots.every((s) => slotDone(s.id));
      }
      return slotDone('ans');
    }
    if (q.type === 'order_values') {
      return Array.isArray(this.orderPicked) && this.orderPicked.length >= (q.cards || []).length;
    }
    if (q.type === 'grid_map_fill') {
      const keys = Object.keys(q.solution || {});
      return keys.length > 0 && keys.every((k) => Boolean(this.gridMapPlacements && this.gridMapPlacements[k]));
    }
    if (q.type === 'segment_diagram') {
      return slotDone('step1') && slotDone('ans');
    }
    if (q.type === 'convert_compare') {
      return slotDone('sub') && Boolean(this.operatorValue);
    }
    if (q.type === 'dual_pay') {
      const sumA = this.trayA.reduce((a, b) => a + b, 0);
      const sumB = this.trayB.reduce((a, b) => a + b, 0);
      return sumA >= q.targetJiao && sumB >= q.targetJiao;
    }
    if (q.type === 'enough_change') {
      return slotDone('total') && Boolean(this.choiceValue) && slotDone('diff');
    }
    if (q.type === 'route_trace') {
      return this.routeSteps.length >= q.expectedPath.length;
    }
    if (q.type === 'facing_compass') {
      if (Array.isArray(q.fillBlanks) && q.fillBlanks.length > 0) return false;
      return Boolean(this.choiceValue);
    }
    if (q.type === 'logic_choice') {
      return Boolean(this.choiceValue);
    }
    return false;
  }

  scheduleAutoEvaluate(isInstantChoice = false, skipMistake = false) {
    if (this.autoCheckTimer) {
      clearTimeout(this.autoCheckTimer);
      this.autoCheckTimer = null;
    }
    if (!this.quest || this.solvedTriggered) return;

    const res = this.validate();
    if (res.ok) {
      this.solvedTriggered = true;
      this.autoCheckTimer = window.setTimeout(() => {
        this.autoCheckTimer = null;
        if (this.onAutoSolve) {
          const accepted = this.onAutoSolve(res);
          if (accepted === false) {
            this.solvedTriggered = false;
          }
        }
      }, 260);
      return;
    }

    if (!skipMistake && this.isReadyForMistakeCheck()) {
      const delay = isInstantChoice ? 360 : 850;
      this.autoCheckTimer = window.setTimeout(() => {
        this.autoCheckTimer = null;
        if (this.solvedTriggered) return;
        const latest = this.validate();
        if (!latest.ok && this.isReadyForMistakeCheck() && this.onAutoMistake) {
          this.onAutoMistake(latest);
        }
      }, delay);
    }
  }

  slotHtml(id) {
    const val = this.slots[id] ?? '';
    const focused = this.focusedSlot === id ? 'focused' : '';
    return `<button type="button" class="math-input-slot ${focused}" data-slot="${id}">${val === '' ? '?' : val}</button>`;
  }

  // --------------------------------------------------------------------------
  // ZONE 3: U3 Multiplication & U1 Regrouping / Segment Diagrams
  // --------------------------------------------------------------------------
  renderMatrixFill(q) {
    const blankMap = new Map(q.blanks.map((b) => [`${b.r}_${b.c}`, b.answer]));
    const slotOrder = q.blanks.map((b) => `cell_${b.r}_${b.c}`);

    this.stageEl.innerHTML = `
      <div class="quest-card-panel">
        <div class="quest-headline is-primary-question">乘法矩阵填数</div>
      </div>

      <div class="quest-card-panel" style="display:flex;flex-wrap:wrap;gap:22px;align-items:center;">
        <table style="border-collapse:separate;border-spacing:8px;">
          <thead>
            <tr>
              <th style="width:68px;height:56px;background:#ff2e55;border-radius:10px;font-size:1.3rem;">×</th>
              ${q.cols.map((c) => `<th style="width:78px;height:56px;background:#1976d2;border-radius:10px;font-size:1.25rem;">${c}</th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${q.rows
              .map(
                (rVal, rIdx) => `
                <tr>
                  <th style="height:58px;background:#1976d2;border-radius:10px;font-size:1.25rem;">${rVal}</th>
                  ${q.cols
                    .map((cVal, cIdx) => {
                      const key = `${rIdx}_${cIdx}`;
                      if (blankMap.has(key)) {
                        return `<td style="text-align:center;">${this.slotHtml(`cell_${rIdx}_${cIdx}`)}</td>`;
                      }
                      return `<td style="height:58px;background:rgba(255,255,255,0.08);border-radius:10px;text-align:center;font-size:1.22rem;font-weight:800;color:#b9f6ca;">${rVal * cVal}</td>`;
                    })
                    .join('')}
                </tr>
              `
              )
              .join('')}
          </tbody>
        </table>

        <div>
          ${this.renderKeypadHtml(slotOrder)}
        </div>
      </div>
    `;
    this.bindSlotsAndKeypad(slotOrder);
  }

  renderChantEquations(q) {
    const order = ['eq1_a', 'eq1_b', 'eq1_p', 'eq2_a', 'eq2_b', 'eq2_p'];
    this.stageEl.innerHTML = `
      <div class="quest-card-panel">
        <div class="quest-headline is-primary-question">一句口诀 → 两道乘法算式</div>
        <div style="margin-top:8px;display:inline-block;padding:10px 22px;border-radius:14px;background:rgba(255,213,79,0.2);border:2px solid #ffd54f;font-size:1.6rem;font-weight:900;color:#ffd54f;">
          口诀：${q.chant}
        </div>
      </div>

      <div class="quest-card-panel" style="display:flex;flex-direction:column;gap:14px;">
        <div style="display:flex;align-items:center;gap:10px;font-size:1.4rem;font-weight:900;">
          <span class="zone-pill">算式 1</span>
          ${this.slotHtml('eq1_a')} <span>×</span> ${this.slotHtml('eq1_b')} <span>=</span> ${this.slotHtml('eq1_p')}
        </div>
        <div style="display:flex;align-items:center;gap:10px;font-size:1.4rem;font-weight:900;">
          <span class="zone-pill gold">算式 2</span>
          ${this.slotHtml('eq2_a')} <span>×</span> ${this.slotHtml('eq2_b')} <span>=</span> ${this.slotHtml('eq2_p')}
        </div>
        ${this.renderKeypadHtml(order)}
      </div>
    `;
    this.bindSlotsAndKeypad(order);
  }

  renderDotArray(q) {
    const rowsSvg = [];
    const totalRows = q.extra > 0 ? q.groups + 1 : q.groups;
    const svgH = totalRows * 38 + 20;
    const svgW = q.perGroup * 44 + 40;

    for (let r = 0; r < q.groups; r++) {
      for (let c = 0; c < q.perGroup; c++) {
        rowsSvg.push(`<circle cx="${28 + c * 42}" cy="${24 + r * 36}" r="13" fill="#18ffff" stroke="#fff" stroke-width="2"/>`);
      }
    }
    if (q.extra > 0) {
      for (let c = 0; c < q.extra; c++) {
        rowsSvg.push(`<circle cx="${28 + c * 42}" cy="${24 + q.groups * 36}" r="13" fill="#ffd54f" stroke="#fff" stroke-width="2"/>`);
      }
    }

    if (q.fillEquation) {
      const fe = q.fillEquation;
      const ord = this.getSlotOrderForQuest(q);
      const opSign = fe.mode === 'mul_add' ? '+' : fe.mode === 'mul_sub' ? '−' : '';
      this.stageEl.innerHTML = `
      <div class="quest-card-panel">
        <div class="quest-headline is-sub-label">点阵图看图列式（填空防蒙猜）</div>
        <div class="quest-prompt-cn is-hero-question">${q.questionText}</div>
      </div>

      <div class="quest-card-panel" style="display:grid;grid-template-columns:auto 1fr;gap:18px;align-items:center;">
        <svg viewBox="0 0 ${svgW} ${svgH}" width="${Math.min(300, svgW)}" height="${Math.min(220, svgH)}" style="background:#0a1733;border-radius:14px;border:1.5px solid #29b6f6;">
          ${rowsSvg.join('')}
        </svg>

        <div style="display:flex;flex-direction:column;gap:14px;">
          <div style="font-size:0.95rem;font-weight:800;color:#80d8ff;">写出完整算式并算出总数：</div>
          <div class="dot-fill-eq-row">
            ${this.slotHtml('eq_a')}
            <span class="dot-fill-op">×</span>
            ${this.slotHtml('eq_b')}
            ${opSign ? `<span class="dot-fill-op">${opSign}</span>${this.slotHtml('eq_c')}` : ''}
            <span class="dot-fill-op">=</span>
            ${this.slotHtml('ans')}
          </div>
          ${this.renderKeypadHtml(ord)}
        </div>
      </div>
      `;
      this.bindSlotsAndKeypad(ord);
      return;
    }

    this.stageEl.innerHTML = `
      <div class="quest-card-panel">
        <div class="quest-headline">点阵图看图列式</div>
        <div class="quest-prompt-cn">${q.questionText}</div>
      </div>

      <div class="quest-card-panel" style="display:grid;grid-template-columns:auto 1fr;gap:18px;align-items:center;">
        <svg viewBox="0 0 ${svgW} ${svgH}" width="${Math.min(300, svgW)}" height="${Math.min(220, svgH)}" style="background:#0a1733;border-radius:14px;border:1.5px solid #29b6f6;">
          ${rowsSvg.join('')}
        </svg>

        <div style="display:flex;flex-direction:column;gap:10px;">
          <div style="font-size:0.84rem;font-weight:800;color:#80d8ff;">1. 选择对应的算式：</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${q.options
              .map(
                (opt) =>
                  `<button type="button" class="choice-option-btn ${this.choiceValue === opt.id ? 'selected' : ''}" data-opt="${opt.id}" style="min-width:140px;">${opt.label}</button>`
              )
              .join('')}
          </div>
          <div style="display:flex;align-items:center;gap:10px;margin-top:4px;">
            <span style="font-weight:800;">2. 能量球总数 =</span>
            ${this.slotHtml('ans')}
          </div>
          ${this.renderKeypadHtml(['ans'])}
        </div>
      </div>
    `;

    this.stageEl.querySelectorAll('[data-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.choiceValue = btn.getAttribute('data-opt');
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
        this.scheduleAutoEvaluate(false);
      });
    });
    this.bindSlotsAndKeypad(['ans']);
  }

  renderMathSvgIllustration(svgType) {
    if (svgType === 'cube_frame') {
      return `
        <svg viewBox="0 0 260 150" width="240" height="138" class="math-teach-svg" aria-label="正方体12棱8顶点框架">
          <rect x="65" y="45" width="90" height="80" fill="rgba(41,182,246,0.08)" stroke="#18ffff" stroke-width="3"/>
          <rect x="105" y="20" width="90" height="80" fill="rgba(255,213,79,0.06)" stroke="#ffd54f" stroke-width="2.5" stroke-dasharray="5 3"/>
          <line x1="65" y1="45" x2="105" y2="20" stroke="#18ffff" stroke-width="2.5"/>
          <line x1="155" y1="45" x2="195" y2="20" stroke="#18ffff" stroke-width="2.5"/>
          <line x1="65" y1="125" x2="105" y2="100" stroke="#ffd54f" stroke-width="2" stroke-dasharray="4 3"/>
          <line x1="155" y1="125" x2="195" y2="100" stroke="#18ffff" stroke-width="2.5"/>
          ${[[65,45],[155,45],[65,125],[155,125],[105,20],[195,20],[105,100],[195,100]].map(([cx,cy]) => `<circle cx="${cx}" cy="${cy}" r="6" fill="#ff2e55" stroke="#fff" stroke-width="1.5"/>`).join('')}
          <text x="130" y="144" text-anchor="middle" fill="#ffd54f" font-size="12" font-weight="900">1 个正方体 = 12 根棱 + 8 个顶点小球</text>
        </svg>`;
    }
    if (svgType === 'bar_chart_s5') {
      const bars = [
        { label: '香蕉', val: 6, color: '#ffd54f' },
        { label: '芒果', val: 7, color: '#ffab40' },
        { label: '葡萄', val: 14, color: '#b388ff', mystery: true },
        { label: '橙子', val: 4, color: '#4fc3f7' },
        { label: '草莓', val: 12, color: '#ff5252' }
      ];
      return `
        <svg viewBox="0 0 360 138" width="320" height="124" class="math-teach-svg" aria-label="水果人数条形统计图">
          <line x1="36" y1="106" x2="340" y2="106" stroke="#80d8ff" stroke-width="2"/>
          ${bars.map((b, i) => {
            const h = b.mystery ? 54 : Math.round((b.val / 15) * 80);
            const x = 48 + i * 58;
            const y = 106 - h;
            return `<rect x="${x}" y="${y}" width="36" height="${h}" rx="5" fill="${b.color}" ${b.mystery ? 'fill-opacity="0.35" stroke="#ffd54f" stroke-dasharray="4 3" stroke-width="2"' : ''}/>
              <text x="${x+18}" y="${y-5}" text-anchor="middle" fill="#fff" font-size="11" font-weight="900">${b.mystery ? '×2?' : b.val}</text>
              <text x="${x+18}" y="122" text-anchor="middle" fill="#e1f5fe" font-size="12" font-weight="800">${b.label}</text>`;
          }).join('')}
          <text x="190" y="135" text-anchor="middle" fill="#ffd54f" font-size="10" font-weight="800">别忘：小丁丁统计那天病假没到！</text>
        </svg>`;
    }
    if (svgType === 'count_rects') {
      return `
        <svg viewBox="0 0 280 96" width="260" height="88" class="math-teach-svg" aria-label="独立正方形示意图">
          ${[0, 1, 2].map((i) => `<rect x="${20 + i * 74}" y="22" width="52" height="52" fill="rgba(24,255,255,0.12)" stroke="#18ffff" stroke-width="3.5" rx="3"/>`).join('')}
          <text x="252" y="54" fill="#ffd54f" font-size="22" font-weight="900">…</text>
          <text x="140" y="90" text-anchor="middle" fill="#ffd54f" font-size="11" font-weight="900">每个独立正方形 = 4 根小棒</text>
        </svg>`;
    }
    if (svgType === 'count_angles') {
      return `
        <svg viewBox="0 0 240 132" width="220" height="122" class="math-teach-svg" aria-label="数角示意图">
          <line x1="40" y1="108" x2="210" y2="108" stroke="#18ffff" stroke-width="3.5"/>
          <line x1="40" y1="108" x2="180" y2="26" stroke="#18ffff" stroke-width="3.5"/>
          <line x1="40" y1="108" x2="205" y2="66" stroke="#ffd54f" stroke-width="3"/>
          <circle cx="40" cy="108" r="5" fill="#ff2e55"/>
          <path d="M 88 108 A 48 48 0 0 0 86 96" fill="none" stroke="#69f0ae" stroke-width="2.5"/>
          <path d="M 96 93 A 58 58 0 0 0 89 79" fill="none" stroke="#ffab40" stroke-width="2.5"/>
          <text x="122" y="126" text-anchor="middle" fill="#e1f5fe" font-size="11" font-weight="800">小角 + 合起来的大角</text>
        </svg>`;
    }
    return '';
  }

  renderCalcPad(q) {
    const intelHtml = renderIntelAndScaffoldHtml(q, this.scaffoldOpen);
    const cleanTitle = cleanQuestDisplayTitle(q.title, false);
    const hasExtra = Array.isArray(q.extraSlots) && q.extraSlots.length > 0;
    const slotOrder = hasExtra ? q.extraSlots.map((s) => s.id) : ['ans'];
    const tableHtml = q.tableRows && Array.isArray(q.tableRows.headers)
      ? `<table class="math-data-table">
          <thead><tr>${q.tableRows.headers.map((h) => `<th>${h}</th>`).join('')}</tr></thead>
          <tbody>${(q.tableRows.rows || []).map((row) => `<tr>${row.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody>
        </table>`
      : '';
    const svgHtml = q.svgType ? this.renderMathSvgIllustration(q.svgType) : '';

    this.stageEl.innerHTML = `
      <div class="quest-card-panel quest-calc-solo-wrap">
        <div class="quest-calc-solo-top">
          <span class="zone-pill gold">${q.category}</span>
          ${q.challenge ? '<span class="challenge-pill">🔥 进阶</span>' : ''}
          ${q._retestTag ? `<span class="retest-pill">${q._retestTag}</span>` : ''}
          <span class="quest-headline is-sub-label" style="margin:0;">${cleanTitle}</span>
        </div>
        ${intelHtml}
        ${
          q.storyPrompt
            ? `<div class="quest-prompt-cn is-hero-question" data-tutor-stem="1" style="margin-top:6px;">${q.storyPrompt}</div>`
            : ''
        }
        ${(tableHtml || svgHtml) ? `<div class="math-visual-row">${tableHtml}${svgHtml}</div>` : ''}
        <div class="quest-calc-solo-expr">
          ${
            hasExtra
              ? `<span data-tutor-expr="1" class="math-extra-label">${q.expression.replace(/\(\s*\?\s*\)/g, '')}</span>
                 <div class="math-extra-slots-row">
                   ${q.extraSlots.map((s) => `<span class="math-extra-slot-wrap">${this.slotHtml(s.id)}<strong>${s.label || ''}</strong></span>`).join('')}
                 </div>`
              : `<span data-tutor-expr="1" style="font-size:${q.storyPrompt ? '2.05rem' : '2.75rem'};font-weight:900;letter-spacing:0.03em;color:#ffffff;">${q.expression}</span>
                 ${this.slotHtml('ans')}`
          }
        </div>
        ${this.renderKeypadHtml(slotOrder)}
      </div>
    `;

    bindScaffoldToggle(
      this.stageEl,
      () => {
        this.scaffoldOpen = !this.scaffoldOpen;
        this.render();
      },
      () => this.getSettings().sfxEnabled
    );

    const inlineScratch = document.getElementById('btn-inline-scratch');
    if (inlineScratch) {
      inlineScratch.addEventListener('click', () => this.toggleScratchpad());
    }
    this.bindSlotsAndKeypad(slotOrder);
  }

  // --------------------------------------------------------------------------
  // v47 新题型：统一单位排排队（order_values）
  // --------------------------------------------------------------------------
  renderOrderValues(q) {
    const cards = Array.isArray(q.cards) ? q.cards : [];
    const cmap = new Map(cards.map((c) => [c.id, c]));
    const picked = Array.isArray(this.orderPicked) ? this.orderPicked : [];
    const sep = q.comparator || '<';

    this.stageEl.innerHTML = `
      <div class="quest-card-panel">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span class="zone-pill gold">${q.category || '排序挑战'}</span>
          ${q._retestTag ? `<span class="retest-pill">${q._retestTag}</span>` : ''}
          <span class="quest-headline is-sub-label" style="margin:0;">${cleanQuestDisplayTitle(q.title, false)}</span>
        </div>
        <div class="quest-prompt-cn is-hero-question" data-tutor-stem="1" style="margin-top:8px;">${q.promptCn}</div>
      </div>

      <div class="quest-card-panel order-values-panel">
        <div class="ov-section-title">1. 点击卡片依次排入下方槽位（已排 ${picked.length} / ${cards.length}）：</div>
        <div class="ov-pool">
          ${cards
            .filter((c) => !picked.includes(c.id))
            .map((c) => `<button type="button" class="ov-card-btn" data-ov-pick="${c.id}">${c.label}</button>`)
            .join('') || '<span style="color:#69f0ae;font-weight:800;">全部卡片已放入排序槽！点下方卡片可撤回重排。</span>'}
        </div>

        <div class="ov-section-title" style="margin-top:12px;">2. 排序结果（点击已放卡片撤回）：</div>
        <div class="ov-slots-row">
          ${cards.map((_, i) => {
            const cid = picked[i];
            const card = cid ? cmap.get(cid) : null;
            const sepHtml = i < cards.length - 1 ? `<span class="ov-sep">${sep}</span>` : '';
            return `<button type="button" class="ov-slot ${card ? 'filled' : ''}" data-ov-remove="${i}">${card ? card.label : `第${i + 1}`}</button>${sepHtml}`;
          }).join('')}
        </div>

        <div style="margin-top:14px;display:flex;gap:10px;justify-content:center;">
          <button type="button" class="tool-btn clear-btn" id="btn-ov-reset">🔄 重新排序</button>
        </div>
      </div>
    `;

    this.stageEl.querySelectorAll('[data-ov-pick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cid = btn.getAttribute('data-ov-pick');
        if (!this.orderPicked) this.orderPicked = [];
        if (this.orderPicked.includes(cid)) return;
        this.orderPicked.push(cid);
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
        this.scheduleAutoEvaluate(true);
      });
    });

    this.stageEl.querySelectorAll('[data-ov-remove]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.getAttribute('data-ov-remove'), 10);
        if (!Array.isArray(this.orderPicked) || idx >= this.orderPicked.length) return;
        this.orderPicked.splice(idx, 1);
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
      });
    });

    document.getElementById('btn-ov-reset')?.addEventListener('click', () => {
      this.orderPicked = [];
      playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
      this.render();
    });
  }

  // --------------------------------------------------------------------------
  // v47 新题型：3×3 多条件方向九宫格推理（grid_map_fill）
  // --------------------------------------------------------------------------
  renderGridMapFill(q) {
    const fixed = q.fixed || {};
    const tokens = Array.isArray(q.tokens) ? q.tokens : [];
    const tmap = new Map(tokens.map((t) => [t.id, t]));
    const placements = this.gridMapPlacements || {};
    const usedIds = new Set(Object.values(placements));
    const selTok = this.gridMapSelectedToken;

    const cellsHtml = [];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const key = `${r}_${c}`;
        if (fixed[key]) {
          cellsHtml.push(`<div class="grid9-cell is-fixed"><strong>${fixed[key]}</strong><small>起点</small></div>`);
        } else {
          const tid = placements[key];
          const tObj = tid ? tmap.get(tid) : null;
          cellsHtml.push(`<button type="button" class="grid9-cell ${tObj ? 'is-filled' : ''} ${selTok && !tObj ? 'is-target' : ''}" data-g9-cell="${key}">
            ${tObj ? tObj.label : '<span class="grid9-empty">?</span>'}
          </button>`);
        }
      }
    }

    this.stageEl.innerHTML = `
      <div class="quest-card-panel">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span class="zone-pill gold">${q.category || '空间九宫格'}</span>
          ${q._retestTag ? `<span class="retest-pill">${q._retestTag}</span>` : ''}
          <span class="quest-headline is-sub-label" style="margin:0;">${cleanQuestDisplayTitle(q.title, false)}</span>
        </div>
        <div class="quest-prompt-cn" style="font-size:1.08rem;margin-top:4px;">${q.promptCn}</div>
      </div>

      <div class="quest-card-panel grid9-layout">
        <div class="grid9-clues-col">
          <div class="grid9-compass">🧭 上北 ↑ · 下南 ↓ · 左西 ← · 右东 →</div>
          <div class="grid9-clues-list" data-tutor-stem="1">
            ${(q.clues || []).map((cl) => `<div class="grid9-clue-item">${cl}</div>`).join('')}
          </div>
          <div class="grid9-tokens-title">点选地点，再点右侧空格放入：</div>
          <div class="grid9-tokens-pool">
            ${tokens.map((t) => {
              const used = usedIds.has(t.id);
              const isSel = selTok === t.id;
              return `<button type="button" class="grid9-token-btn ${used ? 'used' : ''} ${isSel ? 'selected' : ''}" data-g9-token="${t.id}" ${used ? 'disabled' : ''}>${t.label}</button>`;
            }).join('')}
          </div>
          <button type="button" class="tool-btn clear-btn" id="btn-g9-reset" style="margin-top:8px;">🔄 清空重填</button>
        </div>

        <div class="grid9-board-col">
          <div class="grid9-north-tag">北 ↑</div>
          <div class="grid9-board">${cellsHtml.join('')}</div>
        </div>
      </div>
    `;

    this.stageEl.querySelectorAll('[data-g9-token]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tid = btn.getAttribute('data-g9-token');
        this.gridMapSelectedToken = this.gridMapSelectedToken === tid ? null : tid;
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
      });
    });

    this.stageEl.querySelectorAll('[data-g9-cell]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-g9-cell');
        if (!this.gridMapPlacements) this.gridMapPlacements = {};
        if (this.gridMapSelectedToken) {
          this.gridMapPlacements[key] = this.gridMapSelectedToken;
          this.gridMapSelectedToken = null;
          playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
          this.render();
          this.scheduleAutoEvaluate(true);
        } else if (this.gridMapPlacements[key]) {
          delete this.gridMapPlacements[key];
          playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
          this.render();
        }
      });
    });

    document.getElementById('btn-g9-reset')?.addEventListener('click', () => {
      this.gridMapPlacements = {};
      this.gridMapSelectedToken = null;
      playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
      this.render();
    });
  }

  renderLogicChoice(q) {
    const intelHtml = renderIntelAndScaffoldHtml(q, this.scaffoldOpen);
    this.stageEl.innerHTML = `
      <div class="quest-card-panel">
        <div class="quest-headline is-sub-label">${cleanQuestDisplayTitle(q.title, false)}</div>
        <div class="quest-prompt-cn is-hero-question" style="margin-top:6px;">${q.promptCn}</div>
        ${intelHtml}
      </div>

      <div class="quest-card-panel">
        <div class="choice-list">
          ${(q.options || [])
            .map(
              (opt) => `
              <button type="button" class="choice-option-btn ${this.choiceValue === opt.id ? 'selected' : ''}" data-logic-choice="${opt.id}">
                <span class="zone-pill ${this.choiceValue === opt.id ? 'gold' : ''}">${String(opt.id).toUpperCase()}</span>
                <span>${opt.text}</span>
              </button>`
            )
            .join('')}
        </div>
      </div>
    `;

    bindScaffoldToggle(
      this.stageEl,
      () => {
        this.scaffoldOpen = !this.scaffoldOpen;
        this.render();
      },
      () => this.getSettings().sfxEnabled
    );

    this.stageEl.querySelectorAll('[data-logic-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.choiceValue = btn.getAttribute('data-logic-choice');
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
        this.scheduleAutoEvaluate(true);
      });
    });
  }

  renderSegmentDiagram(q) {
    const d = q.diagram;
    let svgHtml = '';

    if (d.mode === 'compare_sum') {
      const wA = d.barA.widthPct * 3.8;
      const wB = d.barB.widthPct * 3.8;
      svgHtml = `
        <svg viewBox="0 0 540 165" width="100%" style="max-width:540px;background:#0a1630;border-radius:12px;border:1.5px solid rgba(128,216,255,0.35);">
          <text x="16" y="48" fill="#ffffff" font-size="15" font-weight="800">${d.barA.label}</text>
          <rect x="86" y="30" width="${wA}" height="24" rx="6" fill="${d.barA.color}"/>
          <text x="${92 + wA / 2}" y="47" text-anchor="middle" fill="#061226" font-size="14" font-weight="900">${d.barA.valText}</text>

          <text x="16" y="108" fill="#ffffff" font-size="15" font-weight="800">${d.barB.label}</text>
          <rect x="86" y="90" width="${wB}" height="24" rx="6" fill="${d.barB.color}"/>
          <text x="${92 + wB / 2}" y="107" text-anchor="middle" fill="#ffffff" font-size="14" font-weight="900">${d.barB.valText}</text>

          <line x1="${86 + Math.min(wA, wB)}" y1="54" x2="${86 + Math.min(wA, wB)}" y2="128" stroke="#ffd54f" stroke-dasharray="4 3" stroke-width="2"/>
          <line x1="${86 + Math.max(wA, wB)}" y1="54" x2="${86 + Math.max(wA, wB)}" y2="128" stroke="#ffd54f" stroke-dasharray="4 3" stroke-width="2"/>
          <text x="${86 + (wA + wB) / 2}" y="144" text-anchor="middle" fill="#ffd54f" font-size="14" font-weight="900">← ${d.barB.diffText} →</text>

          <path d="M 435 28 Q 452 28 452 72 Q 452 116 435 116" fill="none" stroke="#18ffff" stroke-width="2.5"/>
          <text x="462" y="77" fill="#18ffff" font-size="15" font-weight="900">${d.totalLabel}</text>
        </svg>`;
    } else if (d.mode === 'whole_parts') {
      let curX = 30;
      const segs = d.parts
        .map((p) => {
          const w = p.widthPct * 4.4;
          const el = `<rect x="${curX}" y="62" width="${w}" height="30" fill="${p.color}" stroke="#09152e" stroke-width="2"/>
                      <text x="${curX + w / 2}" y="82" text-anchor="middle" fill="#081226" font-size="13" font-weight="900">${p.label}</text>`;
          curX += w;
          return el;
        })
        .join('');
      svgHtml = `
        <svg viewBox="0 0 520 130" width="100%" style="max-width:520px;background:#0a1630;border-radius:12px;border:1.5px solid rgba(128,216,255,0.35);">
          <text x="250" y="34" text-anchor="middle" fill="#ffd54f" font-size="16" font-weight="900">┌────────── ${d.totalText} ──────────┐</text>
          ${segs}
        </svg>`;
    } else {
      svgHtml = `
        <svg viewBox="0 0 520 120" width="100%" style="max-width:520px;background:#0a1630;border-radius:12px;border:1.5px solid rgba(128,216,255,0.35);">
          <line x1="60" y1="60" x2="460" y2="60" stroke="#18ffff" stroke-width="6"/>
          <circle cx="90" cy="60" r="11" fill="#ff2e55" stroke="#fff" stroke-width="2"/>
          <circle cx="430" cy="60" r="11" fill="#ff2e55" stroke="#fff" stroke-width="2"/>
          <text x="90" y="35" text-anchor="middle" fill="#ffd54f" font-size="15" font-weight="900">第 ${d.startPage} 页 (含)</text>
          <text x="430" y="35" text-anchor="middle" fill="#ffd54f" font-size="15" font-weight="900">第 ${d.endPage} 页 (含)</text>
          <text x="260" y="96" text-anchor="middle" fill="#b9f6ca" font-size="14" font-weight="800">头尾都读：总页数 = 结束页 - 开始页 + 1</text>
        </svg>`;
    }

    const order = ['step1', 'ans'];
    this.stageEl.innerHTML = `
      <div class="quest-card-panel">
        <div class="quest-headline is-primary-question">线段图两步应用题</div>
        <div class="quest-prompt-cn is-hero-question" data-tutor-stem="1" style="margin-top:6px;">${q.storyCn}</div>
      </div>

      <div class="quest-card-panel" style="display:flex;flex-direction:column;gap:14px;">
        ${svgHtml}
        <div style="display:flex;flex-wrap:wrap;gap:18px;align-items:center;">
          <div style="display:flex;align-items:center;gap:8px;font-weight:800;">
            <span>${q.step1Label}</span> ${this.slotHtml('step1')}
          </div>
          <div style="display:flex;align-items:center;gap:8px;font-weight:800;color:#ffd54f;">
            <span>${q.step2Label}</span> ${this.slotHtml('ans')}
          </div>
        </div>
        ${this.renderKeypadHtml(order)}
      </div>
    `;
    this.bindSlotsAndKeypad(order);
  }

  // --------------------------------------------------------------------------
  // ZONE 4: Math Unit 2 RMB Shopping Street
  // --------------------------------------------------------------------------
  renderConvertCompare(q) {
    this.stageEl.innerHTML = `
      <div class="quest-card-panel">
        <div class="quest-headline is-primary-question">${cleanQuestDisplayTitle(q.title, false)}</div>
        <div class="quest-prompt-cn" style="font-size:0.92rem;color:#c2d6f8;">先统一单位（1元 = 10角，1角 = 10分），再选择 &gt;、&lt; 或 = 比大小！</div>
      </div>

      <div class="quest-card-panel" style="display:flex;flex-direction:column;gap:16px;">
        <div style="display:flex;align-items:center;gap:10px;font-size:1.15rem;font-weight:800;">
          <span class="zone-pill">第 1 步 · 统一单位</span>
          <span>${q.subQuestion.replace('( ? )', '')}</span>
          ${this.slotHtml('sub')}
        </div>

        <div style="display:flex;align-items:center;gap:16px;font-size:1.65rem;font-weight:900;">
          <span class="zone-pill gold">第 2 步 · 比较大小</span>
          <span>${q.leftText}</span>
          <span style="display:inline-flex;align-items:center;justify-content:center;width:64px;height:56px;border-radius:12px;border:2.5px solid #ffd54f;background:#081329;color:#ffea00;">
            ${this.operatorValue || '○'}
          </span>
          <span>${q.rightText}</span>
        </div>

        <div style="display:flex;gap:12px;">
          ${['>', '<', '=']
            .map(
              (op) =>
                `<button type="button" class="tool-btn ${this.operatorValue === op ? 'primary-fire-btn' : ''}" data-op="${op}" style="min-width:82px;font-size:1.4rem;">${op}</button>`
            )
            .join('')}
        </div>

        ${this.renderKeypadHtml(['sub'])}
      </div>
    `;

    this.stageEl.querySelectorAll('[data-op]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.operatorValue = btn.getAttribute('data-op');
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
        this.scheduleAutoEvaluate(false);
      });
    });
    this.bindSlotsAndKeypad(['sub']);
  }

  formatJiao(jiao) {
    if (jiao === 0) return '0角';
    const yuan = Math.floor(jiao / 10);
    const rem = jiao % 10;
    if (yuan > 0 && rem > 0) return `${yuan}元${rem}角`;
    if (yuan > 0) return `${yuan}元`;
    return `${rem}角`;
  }

  renderDualPay(q) {
    const sumA = this.trayA.reduce((a, b) => a + b, 0);
    const sumB = this.trayB.reduce((a, b) => a + b, 0);

    this.stageEl.innerHTML = `
      <div class="quest-card-panel" style="display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;">
        <div class="quest-headline is-primary-question">用两种不同付法凑出 ${q.priceDisplay}</div>
        <div style="display:flex;align-items:center;gap:10px;padding:8px 16px;border-radius:14px;background:rgba(255,213,79,0.18);border:2px solid #ffd54f;">
          <div style="width:44px;height:44px;">${renderItemSvg(q.itemSvg)}</div>
          <div>
            <div style="font-size:0.8rem;color:#fff;font-weight:800;">${q.itemName}</div>
            <strong style="font-size:1.3rem;color:#ffea00;">售价：${q.priceDisplay}</strong>
          </div>
        </div>
      </div>

      <!-- RMB Currency Dispenser -->
      <div class="quest-card-panel">
        <div style="font-size:0.9rem;font-weight:800;color:#80d8ff;margin-bottom:8px;">
          当前：${this.activeTray === 'A' ? '付法 A' : '付法 B'}
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;">
          ${q.availableDenoms
            .map(
              (d) =>
                `<button type="button" class="rmb-coin-btn" data-add-denom="${d}" style="background:transparent;border:2px solid rgba(255,255,255,0.25);border-radius:12px;padding:6px;cursor:pointer;min-width:88px;min-height:72px;display:inline-flex;align-items:center;justify-content:center;">
                  ${renderCurrencySvg(d)}
                </button>`
            )
            .join('')}
        </div>
      </div>

      <!-- Two Distinct Payment Trays -->
      <div style="display:grid;grid-template-columns:repeat(2, minmax(0, 1fr));gap:12px;">
        ${['A', 'B']
          .map((trayKey) => {
            const list = trayKey === 'A' ? this.trayA : this.trayB;
            const sum = trayKey === 'A' ? sumA : sumB;
            const active = this.activeTray === trayKey;
            return `
              <div class="drop-bin" data-select-tray="${trayKey}" style="border-style:solid;border-color:${active ? '#ffd54f' : 'rgba(128,216,255,0.38)'};cursor:pointer;">
                <div class="drop-bin-header">
                  <span>💳 付法 ${trayKey}</span>
                  <span class="zone-pill ${sum === q.targetJiao ? 'gold' : ''}">当前：${this.formatJiao(sum)}</span>
                </div>
                <div class="drop-bin-items" style="min-height:84px;">
                  ${
                    list.length === 0
                      ? '<span style="font-size:0.82rem;color:#90a4ae;">点击这里选中付款盘，再点上方纸币/硬币加入（点已放的钱币可拿走）。</span>'
                      : list
                          .map(
                            (d, idx) =>
                              `<button type="button" data-remove-tray="${trayKey}" data-remove-idx="${idx}" style="background:none;border:none;cursor:pointer;padding:2px;" title="点击拿走">${renderCurrencySvg(d)}</button>`
                          )
                          .join('')
                  }
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;

    this.stageEl.querySelectorAll('[data-select-tray]').forEach((box) => {
      box.addEventListener('click', (e) => {
        if (e.target.closest('[data-remove-tray]')) return;
        this.activeTray = box.getAttribute('data-select-tray');
        this.render();
      });
    });

    this.stageEl.querySelectorAll('[data-add-denom]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const d = parseInt(btn.getAttribute('data-add-denom'), 10);
        if (this.activeTray === 'A') {
          this.trayA.push(d);
          // 付法 A 正好凑满目标价且付法 B 仍为空时，自动切换焦点至付法 B
          const sumA = this.trayA.reduce((a, b) => a + b, 0);
          if (sumA === q.targetJiao && this.trayB.length === 0) {
            this.activeTray = 'B';
          }
        } else {
          this.trayB.push(d);
        }
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
        this.scheduleAutoEvaluate(false);
      });
    });

    this.stageEl.querySelectorAll('[data-remove-tray]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const tKey = btn.getAttribute('data-remove-tray');
        const idx = parseInt(btn.getAttribute('data-remove-idx'), 10);
        if (tKey === 'A') this.trayA.splice(idx, 1);
        else this.trayB.splice(idx, 1);
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
        this.scheduleAutoEvaluate(false, true);
      });
    });
  }

  renderEnoughChange(q) {
    const order = ['total', 'diff'];
    this.stageEl.innerHTML = `
      <div class="quest-card-panel">
        <div class="quest-headline is-primary-question">购物结账与找零</div>
        <div style="display:flex;gap:14px;flex-wrap:wrap;margin-top:8px;">
          ${q.items
            .map(
              (it) =>
                `<div style="display:flex;align-items:center;gap:8px;padding:8px 14px;border-radius:12px;background:rgba(255,255,255,0.08);">
                  <div style="width:38px;height:38px;">${renderItemSvg(it.svg)}</div>
                  <div><strong>${it.name}</strong><div style="color:#ffd54f;font-weight:900;">${it.priceText}</div></div>
                </div>`
            )
            .join('')}
          <div style="display:flex;align-items:center;padding:8px 16px;border-radius:12px;background:rgba(0,230,118,0.16);border:1.5px solid #00e676;font-weight:900;">
            👛 ${q.walletText}
          </div>
        </div>
      </div>

      <div class="quest-card-panel" style="display:flex;flex-direction:column;gap:14px;">
        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;font-weight:800;">
          <span>1. ${q.totalLabel}</span>
          ${this.slotHtml('total')}
        </div>

        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;font-weight:800;">
          <span>2. 带的钱够不够？</span>
          <button type="button" class="tool-btn ${this.choiceValue === 'yes' ? 'primary-fire-btn' : ''}" data-enough="yes">✅ 够</button>
          <button type="button" class="tool-btn ${this.choiceValue === 'no' ? 'primary-fire-btn' : ''}" data-enough="no">❌ 不够</button>
        </div>

        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;font-weight:800;">
          <span>3. ${q.diffLabel}</span>
          ${this.slotHtml('diff')}
        </div>

        ${this.renderKeypadHtml(order)}
      </div>
    `;

    this.stageEl.querySelectorAll('[data-enough]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.choiceValue = btn.getAttribute('data-enough');
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
        this.scheduleAutoEvaluate(false);
      });
    });
    this.bindSlotsAndKeypad(order);
  }

  // --------------------------------------------------------------------------
  // ZONE 5: Math Unit 4 Directions (东南西北) SVG Campus Map
  // --------------------------------------------------------------------------
  renderRouteTrace(q) {
    const grid = (this.zoneData && this.zoneData.mapGrid) || [];

    this.stageEl.innerHTML = `
      <div class="quest-card-panel">
        <div class="quest-headline">东南西北飞行路线追踪</div>
        <div class="quest-prompt-cn">${q.promptCn}</div>
      </div>

      <div class="quest-card-panel" style="display:grid;grid-template-columns:1fr 210px;gap:16px;align-items:center;">
        <div style="display:grid;grid-template-columns:repeat(3, 1fr);gap:10px;">
          ${grid
            .flat()
            .map((cell) => {
              const isStart = cell.id === q.startCell;
              const stepIdx = this.routeSteps.indexOf(cell.id);
              const activeBorder = isStart
                ? '3px solid #ff2e55'
                : stepIdx >= 0
                ? '3px solid #ffd54f'
                : '2px solid rgba(128,216,255,0.38)';
              return `
                <button type="button" class="compass-cell-btn" data-cell-id="${cell.id}"
                  style="min-height:94px;padding:8px;border-radius:14px;background:rgba(12,26,54,0.9);border:${activeBorder};color:#fff;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;position:relative;">
                  ${isStart ? '<span class="zone-pill" style="background:#ff2e55;color:#fff;border:none;">🚀 起点</span>' : ''}
                  ${stepIdx >= 0 ? `<span class="zone-pill gold">第 ${stepIdx + 1} 步</span>` : ''}
                  <div style="width:34px;height:34px;">${renderItemSvg(cell.icon, cell.color)}</div>
                  <strong style="font-size:0.84rem;">${cell.nameCn}</strong>
                  <span style="font-size:0.72rem;color:#b7ccf2;">${cell.nameEn}</span>
                </button>
              `;
            })
            .join('')}
        </div>

        <div style="display:flex;flex-direction:column;align-items:center;gap:12px;background:#09152e;padding:14px;border-radius:14px;border:1.5px solid #ffd54f;">
          <div style="font-size:0.82rem;font-weight:900;color:#ffd54f;">平面图方向标</div>
          <svg viewBox="0 0 140 140" width="128" height="128">
            <circle cx="70" cy="70" r="56" fill="#10254a" stroke="#29b6f6" stroke-width="2"/>
            <polygon points="70,18 80,66 60,66" fill="#ff2e55"/>
            <polygon points="70,122 80,74 60,74" fill="#cfd8dc"/>
            <text x="70" y="14" text-anchor="middle" fill="#ffea00" font-size="13" font-weight="900">北 N ↑</text>
            <text x="70" y="137" text-anchor="middle" fill="#b7ccf2" font-size="12" font-weight="800">南 S ↓</text>
            <text x="12" y="74" text-anchor="middle" fill="#b7ccf2" font-size="12" font-weight="800">西W</text>
            <text x="128" y="74" text-anchor="middle" fill="#b7ccf2" font-size="12" font-weight="800">东E</text>
          </svg>
          <div style="font-size:0.8rem;color:#80d8ff;text-align:center;">
            已选步数：<strong>${this.routeSteps.length} / ${q.expectedPath.length}</strong>
          </div>
          <button type="button" id="btn-undo-step" class="tool-btn" style="width:100%;">↩ 撤销一步</button>
        </div>
      </div>
    `;

    this.stageEl.querySelectorAll('.compass-cell-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cid = btn.getAttribute('data-cell-id');
        if (cid === q.startCell && this.routeSteps.length === 0) return;
        this.routeSteps.push(cid);
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
        this.scheduleAutoEvaluate(true);
      });
    });

    const undoBtn = document.getElementById('btn-undo-step');
    if (undoBtn) {
      undoBtn.addEventListener('click', () => {
        this.routeSteps.pop();
        this.render();
        this.scheduleAutoEvaluate(false, true);
      });
    }
  }

  renderFacingCompass(q) {
    const rotMap = { N: 0, E: 90, S: 180, W: 270 };
    const deg = rotMap[q.facing] ?? 0;

    if (Array.isArray(q.fillBlanks) && q.fillBlanks.length > 0) {
      const blanks = q.fillBlanks;
      if (!this.focusedSlot || !blanks.some((b) => b.id === this.focusedSlot)) {
        this.focusedSlot = blanks[0].id;
      }
      const allFilled = blanks.every((b) => Boolean(this.slots[b.id]));
      this.stageEl.innerHTML = `
        <div class="quest-card-panel">
          <div class="quest-headline is-sub-label">面向方向左右判断（方位填空）</div>
          <div class="quest-prompt-cn is-hero-question">${q.scenarioCn}</div>
        </div>

        <div class="quest-card-panel" style="display:grid;grid-template-columns:200px 1fr;gap:20px;align-items:center;">
          <div style="display:flex;flex-direction:column;align-items:center;gap:6px;">
            <svg viewBox="0 0 180 180" width="170" height="170">
              <circle cx="90" cy="90" r="72" fill="#0b1a38" stroke="#29b6f6" stroke-width="2.5"/>
              <text x="90" y="30" text-anchor="middle" fill="#ffd54f" font-size="14" font-weight="900">北 N</text>
              <text x="90" y="158" text-anchor="middle" fill="#ffd54f" font-size="14" font-weight="900">南 S</text>
              <text x="26" y="95" text-anchor="middle" fill="#ffd54f" font-size="14" font-weight="900">西 W</text>
              <text x="154" y="95" text-anchor="middle" fill="#ffd54f" font-size="14" font-weight="900">东 E</text>
              <g transform="translate(90,90) rotate(${deg})">
                <polygon points="0,-42 14,10 -14,10" fill="#ff2e55" stroke="#fff" stroke-width="2"/>
                <circle cx="0" cy="6" r="10" fill="#18ffff"/>
              </g>
            </svg>
            <span style="font-size:0.78rem;color:#80d8ff;font-weight:800;">红色箭头 = 当前面向方向</span>
          </div>

          <div class="math-compass-fill-wrap">
            ${blanks
              .map(
                (b, bi) => `
                <div class="math-compass-fill-row">
                  <span class="zone-pill ${bi === 0 ? '' : 'gold'}">${bi + 1}</span>
                  <span class="mcf-text">${b.prefix}</span>
                  <button type="button" class="cn-fill-slot math-compass-slot ${this.focusedSlot === b.id ? 'is-focused' : ''} ${this.slots[b.id] ? 'is-filled' : ''}" data-cf-slot="${b.id}">${this.slots[b.id] || '？'}</button>
                  <span class="mcf-text">${b.suffix || ''}</span>
                </div>`
              )
              .join('')}
            <div class="math-compass-keys">
              ${['东', '南', '西', '北']
                .map(
                  (d) => `<button type="button" class="tool-btn math-dir-key" data-cf-dir="${d}">${d}</button>`
                )
                .join('')}
              <button type="button" class="tool-btn clear-btn" id="btn-cf-clear">⌫ 清空</button>
            </div>
            <div style="display:flex;align-items:center;gap:10px;margin-top:6px;">
              <button type="button" class="tool-btn primary-fire-btn" id="btn-cf-submit" style="min-height:48px;min-width:168px;" ${allFilled ? '' : 'disabled'}>⚡ 核对方向</button>
              <span style="font-size:0.86rem;color:#90caf9;">${allFilled ? '点击核对两个方向吧！' : '请把两个方向空都填满哦'}</span>
            </div>
          </div>
        </div>
      `;

      this.stageEl.querySelectorAll('[data-cf-slot]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.focusedSlot = btn.getAttribute('data-cf-slot');
          this.render();
        });
      });

      this.stageEl.querySelectorAll('[data-cf-dir]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const dir = btn.getAttribute('data-cf-dir');
          const curId = this.focusedSlot || blanks[0].id;
          this.slots[curId] = dir;
          playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
          const nextEmpty = blanks.find((b) => b.id !== curId && !this.slots[b.id]);
          if (nextEmpty) this.focusedSlot = nextEmpty.id;
          this.render();
        });
      });

      document.getElementById('btn-cf-clear')?.addEventListener('click', () => {
        this.slots = {};
        this.focusedSlot = blanks[0].id;
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
      });

      document.getElementById('btn-cf-submit')?.addEventListener('click', () => {
        if (this.solvedTriggered) return;
        const res = this.validate();
        if (res.ok) {
          this.solvedTriggered = true;
          if (this.onAutoSolve) {
            const accepted = this.onAutoSolve(res);
            if (accepted === false) this.solvedTriggered = false;
          }
        } else if (this.onAutoMistake) {
          this.onAutoMistake(res);
        }
      });
      return;
    }

    this.stageEl.innerHTML = `
      <div class="quest-card-panel">
        <div class="quest-headline">面向方向左右判断</div>
        <div class="quest-prompt-cn">${q.scenarioCn}</div>
      </div>

      <div class="quest-card-panel" style="display:grid;grid-template-columns:200px 1fr;gap:20px;align-items:center;">
        <div style="display:flex;flex-direction:column;align-items:center;gap:6px;">
          <svg viewBox="0 0 180 180" width="170" height="170">
            <circle cx="90" cy="90" r="72" fill="#0b1a38" stroke="#29b6f6" stroke-width="2.5"/>
            <text x="90" y="30" text-anchor="middle" fill="#ffd54f" font-size="14" font-weight="900">北 N</text>
            <text x="90" y="158" text-anchor="middle" fill="#ffd54f" font-size="14" font-weight="900">南 S</text>
            <text x="26" y="95" text-anchor="middle" fill="#ffd54f" font-size="14" font-weight="900">西 W</text>
            <text x="154" y="95" text-anchor="middle" fill="#ffd54f" font-size="14" font-weight="900">东 E</text>
            <g transform="translate(90,90) rotate(${deg})">
              <polygon points="0,-42 14,10 -14,10" fill="#ff2e55" stroke="#fff" stroke-width="2"/>
              <circle cx="0" cy="6" r="10" fill="#18ffff"/>
            </g>
          </svg>
          <span style="font-size:0.78rem;color:#80d8ff;font-weight:800;">红色箭头 = 当前面向方向</span>
        </div>

        <div class="choice-list">
          ${q.options
            .map(
              (opt) =>
                `<button type="button" class="choice-option-btn ${this.choiceValue === opt.id ? 'selected' : ''}" data-facing-opt="${opt.id}">
                  <span class="zone-pill">${opt.id}</span>
                  <span>${opt.label}</span>
                </button>`
            )
            .join('')}
        </div>
      </div>
    `;

    this.stageEl.querySelectorAll('[data-facing-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.choiceValue = btn.getAttribute('data-facing-opt');
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
        this.scheduleAutoEvaluate(true);
      });
    });
  }

  // --------------------------------------------------------------------------
  // UNIT 6 数学广场：三阶幻方九宫格互动填数
  // --------------------------------------------------------------------------
  renderMagicSquare(q) {
    const blankMap = new Map(q.blanks.map((b) => [`${b.r}_${b.c}`, b.answer]));
    const slotOrder = q.blanks.map((b) => `cell_${b.r}_${b.c}`);

    this.stageEl.innerHTML = `
      <div class="quest-card-panel">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
          <div class="quest-headline is-primary-question">${cleanQuestDisplayTitle(q.title, false)}</div>
          <span class="zone-pill gold">每行 · 每列 · 对角线之和 = ${q.magicSum}</span>
        </div>
        <div class="quest-prompt-cn" style="font-size:0.95rem;margin-top:4px;">${q.promptCn}</div>
      </div>

      <div class="quest-card-panel" style="display:flex;flex-wrap:wrap;gap:24px;align-items:center;justify-content:center;">
        <div style="display:grid;grid-template-columns:repeat(3, 82px);gap:10px;padding:12px;border-radius:16px;background:rgba(8,17,36,0.85);border:2px solid #ffd54f;">
          ${q.grid
            .map((row, rIdx) =>
              row
                .map((val, cIdx) => {
                  const key = `${rIdx}_${cIdx}`;
                  if (blankMap.has(key)) {
                    return `<div style="width:82px;height:74px;display:flex;align-items:center;justify-content:center;">${this.slotHtml(`cell_${rIdx}_${cIdx}`)}</div>`;
                  }
                  return `<div style="width:82px;height:74px;border-radius:12px;background:linear-gradient(160deg,#1d3d73,#12274d);border:1.5px solid rgba(128,216,255,0.45);display:flex;align-items:center;justify-content:center;font-size:1.55rem;font-weight:900;color:#b9f6ca;">${val}</div>`;
                })
                .join('')
            )
            .join('')}
        </div>

        <div>
          ${this.renderKeypadHtml(slotOrder)}
        </div>
      </div>
    `;
    this.bindSlotsAndKeypad(slotOrder);
  }

  // --------------------------------------------------------------------------
  // Validation Entry Point
  // --------------------------------------------------------------------------
  validate() {
    const q = this.quest;
    if (!q) return { ok: false, message: '暂无题目。' };

    if (q.type === 'matrix_fill') {
      for (const b of q.blanks) {
        const val = parseInt(this.slots[`cell_${b.r}_${b.c}`], 10);
        if (val !== b.answer) {
          return {
            ok: false,
            wrongAnswer: `${q.rows[b.r]}×${q.cols[b.c]}=${this.slots[`cell_${b.r}_${b.c}`] || '?'}`,
            message: `请再检查一下（${q.rows[b.r]} × ${q.cols[b.c]}）的乘积！`
          };
        }
      }
      return { ok: true, message: '⚡ 乘法能量矩阵修复成功！每一个积都完全正确！' };
    }

    if (q.type === 'chant_equations') {
      const a1 = parseInt(this.slots.eq1_a, 10);
      const b1 = parseInt(this.slots.eq1_b, 10);
      const p1 = parseInt(this.slots.eq1_p, 10);
      const a2 = parseInt(this.slots.eq2_a, 10);
      const b2 = parseInt(this.slots.eq2_b, 10);
      const p2 = parseInt(this.slots.eq2_p, 10);

      const valid1 = p1 === q.product && ((a1 === q.factorA && b1 === q.factorB) || (a1 === q.factorB && b1 === q.factorA));
      const valid2 = p2 === q.product && ((a2 === q.factorA && b2 === q.factorB) || (a2 === q.factorB && b2 === q.factorA));
      const distinct = a1 !== a2;

      if (valid1 && valid2 && distinct) {
        return { ok: true, message: `⚡ 双引擎启动！${q.chant} → ${a1}×${b1}=${p1} 与 ${a2}×${b2}=${p2}！` };
      }
      return {
        ok: false,
        wrongAnswer: `${a1 || '?'}×${b1 || '?'}=${p1 || '?'} and ${a2 || '?'}×${b2 || '?'}=${p2 || '?'}`,
        message: '两条算式都要符合这句口诀，而且两个因数要交换位置哦！'
      };
    }

    if (q.type === 'dot_array') {
      const num = parseInt(this.slots.ans, 10);
      if (q.fillEquation) {
        const fe = q.fillEquation;
        const a = parseInt(this.slots.eq_a, 10);
        const b = parseInt(this.slots.eq_b, 10);
        const c = parseInt(this.slots.eq_c, 10);
        const abMatch = (a === fe.a && b === fe.b) || (a === fe.b && b === fe.a);
        const cNeed = fe.mode === 'mul_add' ? fe.extra : fe.mode === 'mul_sub' ? fe.sub : null;
        const cMatch = cNeed === null || c === cNeed;
        if (abMatch && cMatch && num === q.answerNumber) {
          return { ok: true, message: '⚡ 能量阵列算式与总数全对！' };
        }
        return {
          ok: false,
          wrongAnswer: `${this.slots.eq_a || '?'}×${this.slots.eq_b || '?'}=${this.slots.ans || '?'}`,
          message: fe.mode === 'mul_add'
            ? '先写“每排几个 × 几整排 + 多出几个”，再算总数！'
            : fe.mode === 'mul_sub'
            ? '假设每排都满，“每排几个 × 总排数 − 少几个”，再算总数！'
            : '请检查“每排几个 × 几排”与总数是否正确！'
        };
      }
      if (this.choiceValue === q.answerChoice && num === q.answerNumber) {
        return { ok: true, message: '⚡ 能量阵列破解成功！' };
      }
      return {
        ok: false,
        wrongAnswer: `choice=${this.choiceValue || '?'}, total=${this.slots.ans || '?'}`,
        message: '请同时检查选中的算式和计算出的总数！'
      };
    }

    if (q.type === 'calc_pad') {
      if (Array.isArray(q.extraSlots) && q.extraSlots.length > 0) {
        for (const s of q.extraSlots) {
          const val = parseInt(this.slots[s.id], 10);
          if (val !== s.answer) {
            return {
              ok: false,
              wrongAnswer: q.extraSlots.map((x) => `${this.slots[x.id] || '?'}${x.label || ''}`).join(''),
              message: `再检查一下“${s.label || ''}”这一格的数字哦！`
            };
          }
        }
        return {
          ok: true,
          message: `⚡ 精准命中！${q.extraSlots.map((x) => `${x.answer}${x.label || ''}`).join(' ')}`
        };
      }
      const num = parseInt(this.slots.ans, 10);
      if (num === q.answer) {
        return { ok: true, message: `⚡ 精准命中！${q.expression} ${q.answer}` };
      }
      return {
        ok: false,
        wrongAnswer: `${q.expression} ${this.slots.ans || '?'}`,
        message: '还差一点点！拿出你的草稿纸再算一遍试试哦！'
      };
    }

    if (q.type === 'order_values') {
      const picked = Array.isArray(this.orderPicked) ? this.orderPicked : [];
      const ans = Array.isArray(q.correctOrder) ? q.correctOrder : [];
      if (picked.length === ans.length && ans.every((id, i) => picked[i] === id)) {
        return { ok: true, message: '⚡ 单位换算排排队全部正确！' };
      }
      return {
        ok: false,
        wrongAnswer: picked.join(','),
        message: '先统一换成【分或角】再比大小哦！（注意 1元=10角=100分）'
      };
    }

    if (q.type === 'grid_map_fill') {
      const sol = q.solution || {};
      const pl = this.gridMapPlacements || {};
      const keys = Object.keys(sol);
      const wrongKeys = keys.filter((k) => pl[k] !== sol[k]);
      if (keys.length > 0 && wrongKeys.length === 0) {
        return { ok: true, message: '⚡ 3×3 方向平面图推理完全正确！' };
      }
      return {
        ok: false,
        wrongAnswer: `wrong_cells=${wrongKeys.length}`,
        message: `还有 ${wrongKeys.length} 个方格没放对，对照“上北下南、左西右东”再推一遍！`
      };
    }

    if (q.type === 'segment_diagram') {
      const s1 = parseInt(this.slots.step1, 10);
      const ans = parseInt(this.slots.ans, 10);
      if (s1 === q.step1Answer && ans === q.answer) {
        return { ok: true, message: '⚡ 两步线段图应用题完美解决！' };
      }
      return {
        ok: false,
        wrongAnswer: `step1=${this.slots.step1 || '?'}, final=${this.slots.ans || '?'}`,
        message: '对照线段图再仔细检查一下第 1 步和第 2 步的得数！'
      };
    }

    if (q.type === 'convert_compare') {
      const sub = parseInt(this.slots.sub, 10);
      if (sub === q.subAnswer && this.operatorValue === q.operatorAnswer) {
        return { ok: true, message: `⚡ 单位换算与大小比较全对！（${q.leftText} ${q.operatorAnswer} ${q.rightText}）` };
      }
      return {
        ok: false,
        wrongAnswer: `converted=${this.slots.sub || '?'}, op=${this.operatorValue || '?'}`,
        message: '先在第 1 步把单位换算统一，再在第 2 步选择 >、< 或 = 哦！'
      };
    }

    if (q.type === 'dual_pay') {
      const sumA = this.trayA.reduce((a, b) => a + b, 0);
      const sumB = this.trayB.reduce((a, b) => a + b, 0);
      const sigA = [...this.trayA].sort((a, b) => b - a).join('+');
      const sigB = [...this.trayB].sort((a, b) => b - a).join('+');

      if (sumA !== q.targetJiao || sumB !== q.targetJiao) {
        return {
          ok: false,
          wrongAnswer: `付法A=${this.formatJiao(sumA)}, 付法B=${this.formatJiao(sumB)}`,
          message: `付法 A（当前 ${this.formatJiao(sumA)}）和付法 B（当前 ${this.formatJiao(sumB)}）都要正好等于 ${q.priceDisplay} 哦！`
        };
      }
      if (sigA === sigB) {
        return {
          ok: false,
          wrongAnswer: '付法 A 和付法 B 组合相同',
          message: '付法 A 和付法 B 用了完全一样的钱币组合，请换一种不同的付法给方案 B！'
        };
      }
      return { ok: true, message: `⚡ 太厉害了！成功找出两种不同的 ${q.priceDisplay} 付钱方式！` };
    }

    if (q.type === 'enough_change') {
      const tot = parseInt(this.slots.total, 10);
      const diff = parseInt(this.slots.diff, 10);
      if (tot === q.totalAnswer && this.choiceValue === q.enoughAnswer && diff === q.diffAnswer) {
        return { ok: true, message: '⚡ 购物小达人！总价、够不够和找零全对！' };
      }
      return {
        ok: false,
        wrongAnswer: `total=${this.slots.total || '?'}, enough=${this.choiceValue || '?'}, diff=${this.slots.diff || '?'}`,
        message: '请逐项检查：1) 一共多少钱，2) 够不够，3) 找零或还差多少钱！'
      };
    }

    if (q.type === 'route_trace') {
      const same =
        this.routeSteps.length === q.expectedPath.length &&
        q.expectedPath.every((id, idx) => this.routeSteps[idx] === id);
      if (same) {
        return { ok: true, message: '⚡ 成功拦截反派！东南西北飞行路线完全正确！' };
      }
      return {
        ok: false,
        wrongAnswer: `path=${this.routeSteps.join('->') || 'empty'}`,
        message: '记住平面图口诀：上北下南、左西右东，按顺序点击沿途每一格！'
      };
    }

    if (q.type === 'facing_compass') {
      if (Array.isArray(q.fillBlanks) && q.fillBlanks.length > 0) {
        const allOk = q.fillBlanks.every((b) => String(this.slots[b.id] || '').trim() === b.answer);
        if (allOk) return { ok: true, message: '⚡ 两个方向全部判断精准！' };
        const detail = q.fillBlanks.map((b) => this.slots[b.id] || '?').join(' / ');
        return {
          ok: false,
          wrongAnswer: `compass=${detail}`,
          message: '再站起身面对红色箭头方向，伸出左手和右手确认一遍这两个空哦！'
        };
      }
      if (this.choiceValue === q.answer) {
        return { ok: true, message: '⚡ 方向罗盘锁定成功！' };
      }
      return {
        ok: false,
        wrongAnswer: `picked=${this.choiceValue || 'none'}`,
        message: '想象自己面向红色箭头方向站立，再伸出左手和右手确认一下吧！'
      };
    }

    if (q.type === 'logic_choice') {
      if (this.choiceValue === q.answer) {
        return { ok: true, message: '⚡ 总指挥官推理精准！逻辑陷阱已破解！' };
      }
      return {
        ok: false,
        wrongAnswer: `picked=${this.choiceValue || 'none'}`,
        message: '再仔细对照档案里的线索，或点开「📐 全息蓝图」理清步骤哦！'
      };
    }

    if (q.type === 'magic_square') {
      for (const b of q.blanks) {
        const val = parseInt(this.slots[`cell_${b.r}_${b.c}`], 10);
        if (val !== b.answer) {
          return {
            ok: false,
            wrongAnswer: `第${b.r + 1}行第${b.c + 1}列=${this.slots[`cell_${b.r}_${b.c}`] || '?'}`,
            message: `再检查一下第 ${b.r + 1} 行、第 ${b.c + 1} 列的空格，确保每行每列斜线相加都等于 ${q.magicSum}！`
          };
        }
      }
      return { ok: true, message: `⚡ 幻方封印破解成功！每行每列对角线之和都是 ${q.magicSum}！` };
    }

    return { ok: false, message: '请检查答案再试一次！' };
  }

  // ==========================================================================
  // 多题同页紧凑批量模式（2–3 题并排，做完一整组再统一发射一次激光眼动画！）
  // ==========================================================================
  getSlotOrderForQuest(q) {
    if (!q) return [];
    if ((q.type === 'matrix_fill' || q.type === 'magic_square') && Array.isArray(q.blanks)) {
      return q.blanks.map((b) => `cell_${b.r}_${b.c}`);
    }
    if (q.type === 'chant_equations') {
      return ['eq1_a', 'eq1_b', 'eq1_p', 'eq2_a', 'eq2_b', 'eq2_p'];
    }
    if (q.type === 'dot_array') {
      if (q.fillEquation) {
        return q.fillEquation.mode === 'mul_add' || q.fillEquation.mode === 'mul_sub'
          ? ['eq_a', 'eq_b', 'eq_c', 'ans']
          : ['eq_a', 'eq_b', 'ans'];
      }
      return ['ans'];
    }
    if (q.type === 'calc_pad') {
      if (Array.isArray(q.extraSlots) && q.extraSlots.length > 0) return q.extraSlots.map((s) => s.id);
      return ['ans'];
    }
    if (q.type === 'segment_diagram') return ['step1', 'ans'];
    if (q.type === 'convert_compare') return ['sub'];
    if (q.type === 'enough_change') return ['total', 'diff'];
    return [];
  }

  getExpectedSlotLengthFor(q, slotId) {
    if (!q || !slotId) return 1;
    if (q.type === 'matrix_fill' || q.type === 'magic_square') {
      const b = (q.blanks || []).find((x) => `cell_${x.r}_${x.c}` === slotId);
      return b ? String(b.answer).length : 1;
    }
    if (q.type === 'chant_equations') {
      return slotId.endsWith('_p') ? String(q.product).length : 1;
    }
    if (q.type === 'dot_array') {
      if (q.fillEquation && slotId !== 'ans') return 1;
      return String(q.answerNumber).length;
    }
    if (q.type === 'calc_pad') {
      if (Array.isArray(q.extraSlots) && q.extraSlots.length > 0) {
        const es = q.extraSlots.find((s) => s.id === slotId);
        return es ? String(es.answer).length : 1;
      }
      return String(q.answer).length;
    }
    if (q.type === 'segment_diagram') {
      return slotId === 'step1' ? String(q.step1Answer).length : String(q.answer).length;
    }
    if (q.type === 'convert_compare') return String(q.subAnswer).length;
    if (q.type === 'enough_change') {
      return slotId === 'total' ? String(q.totalAnswer).length : String(q.diffAnswer).length;
    }
    return 1;
  }

  isBatchItemReadyForMistake(item) {
    const q = item.quest;
    const slotDone = (sid) => (item.slots[sid] || '').length >= this.getExpectedSlotLengthFor(q, sid);
    if (q.type === 'matrix_fill' || q.type === 'magic_square') {
      return q.blanks.every((b) => slotDone(`cell_${b.r}_${b.c}`));
    }
    if (q.type === 'chant_equations') {
      return ['eq1_a', 'eq1_b', 'eq1_p', 'eq2_a', 'eq2_b', 'eq2_p'].every(slotDone);
    }
    if (q.type === 'dot_array') {
      if (q.fillEquation) {
        return this.getSlotOrderForQuest(q).every((sid) => slotDone(sid));
      }
      return Boolean(item.choiceValue) && slotDone('ans');
    }
    if (q.type === 'calc_pad') return slotDone('ans');
    if (q.type === 'segment_diagram') return slotDone('step1') && slotDone('ans');
    if (q.type === 'convert_compare') return slotDone('sub') && Boolean(item.operatorValue);
    if (q.type === 'enough_change') return slotDone('total') && Boolean(item.choiceValue) && slotDone('diff');
    if (q.type === 'facing_compass') return Boolean(item.choiceValue);
    return false;
  }

  validateBatchItem(item) {
    const prevQuest = this.quest;
    const prevSlots = this.slots;
    const prevChoice = this.choiceValue;
    const prevOp = this.operatorValue;
    this.quest = item.quest;
    this.slots = item.slots;
    this.choiceValue = item.choiceValue;
    this.operatorValue = item.operatorValue;
    const res = this.validate();
    this.quest = prevQuest;
    this.slots = prevSlots;
    this.choiceValue = prevChoice;
    this.operatorValue = prevOp;
    return res;
  }

  loadBatch(quests, { solvedIds = new Set(), onItemSolve, onBatchComplete, onItemMistake, onItemTwoStrikes, onActiveItemChange, onAfterRender } = {}) {
    this.destroy();
    this.batchMode = true;
    this._lastEmittedBatchKey = '';
    this.batchCallbacks = { onItemSolve, onBatchComplete, onItemMistake, onItemTwoStrikes, onActiveItemChange, onAfterRender };
    const hasUnsolvedInBatch = quests.some((q) => !(solvedIds && solvedIds.has && solvedIds.has(q.id)));
    this.batchItems = quests.map((q) => {
      const order = this.getSlotOrderForQuest(q);
      const isAlreadyDone = solvedIds && solvedIds.has ? solvedIds.has(q.id) : false;
      const preSolved = hasUnsolvedInBatch && isAlreadyDone;
      const preSlots = {};
      if (preSolved && order.length === 1 && q.answer !== undefined && q.answer !== null) {
        preSlots[order[0]] = String(q.answer);
      }
      return {
        quest: q,
        slotOrder: order,
        slots: preSlots,
        focusedSlot: order[0] || null,
        choiceValue: null,
        operatorValue: null,
        solved: preSolved,
        alreadySolved: isAlreadyDone,
        justWrong: false,
        wrongCount: 0,
        lockedAfterTwo: false,
        overwriteOnNext: false
      };
    });
    const firstUnsolvedIdx = this.batchItems.findIndex((it) => !it.solved && it.slotOrder.length > 0);
    const firstAnyUnsolved = this.batchItems.findIndex((it) => !it.solved);
    const firstWithSlots = this.batchItems.findIndex((it) => it.slotOrder.length > 0);
    this.activeBatchIdx = firstUnsolvedIdx >= 0 ? firstUnsolvedIdx : firstAnyUnsolved >= 0 ? firstAnyUnsolved : (firstWithSlots >= 0 ? firstWithSlots : 0);
    this.renderBatch();
  }

  batchSlotHtml(item, itemIdx, slotId) {
    const val = item.slots[slotId] ?? '';
    const done = item.solved || item.lockedAfterTwo;
    const isFocused = !done && this.activeBatchIdx === itemIdx && item.focusedSlot === slotId;
    const display = val !== '' ? val : item.solved ? '✓' : '?';
    return `<button type="button" class="math-input-slot math-batch-slot ${isFocused ? 'focused' : ''}" data-b-idx="${itemIdx}" data-b-slot="${slotId}" ${done ? 'disabled' : ''}>${display}</button>`;
  }

  renderBatchCardBody(item, idx) {
    const q = item.quest;
    const cleanTitle = cleanQuestDisplayTitle(q.title || '', false);
    if (q.type === 'calc_pad') {
      if (!q.storyPrompt) {
        return `
          <div class="mbc-expr-row is-simple-4up">
            <span class="mbc-expr" data-tutor-expr="1">${q.expression}</span>
            ${this.batchSlotHtml(item, idx, 'ans')}
          </div>
        `;
      }
      return `
        <div class="mbc-title">${cleanTitle}</div>
        <div class="mbc-story" data-tutor-stem="1">${q.storyPrompt}</div>
        <div class="mbc-expr-row">
          <span class="mbc-expr" data-tutor-expr="1">${q.expression}</span>
          ${this.batchSlotHtml(item, idx, 'ans')}
        </div>
      `;
    }

    if (q.type === 'matrix_fill') {
      const blankMap = new Map(q.blanks.map((b) => [`${b.r}_${b.c}`, b.answer]));
      return `
        <div class="mbc-title">${cleanTitle || '乘法矩阵填数'}</div>
        <table class="mbc-matrix-table">
          <thead>
            <tr>
              <th class="mx-op">×</th>
              ${q.cols.map((c) => `<th>${c}</th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${q.rows
              .map(
                (rVal, rIdx) => `
                <tr>
                  <th>${rVal}</th>
                  ${q.cols
                    .map((cVal, cIdx) => {
                      const key = `${rIdx}_${cIdx}`;
                      if (blankMap.has(key)) {
                        return `<td>${this.batchSlotHtml(item, idx, `cell_${rIdx}_${cIdx}`)}</td>`;
                      }
                      return `<td class="mx-given">${rVal * cVal}</td>`;
                    })
                    .join('')}
                </tr>
              `
              )
              .join('')}
          </tbody>
        </table>
      `;
    }

    if (q.type === 'chant_equations') {
      return `
        <div class="mbc-title">一句口诀两道算式</div>
        <div class="mbc-chant-pill">口诀：${q.chant}</div>
        <div class="mbc-eq-stack">
          <div class="mbc-eq-line">
            <span class="mbc-mini-tag">1</span>
            ${this.batchSlotHtml(item, idx, 'eq1_a')} × ${this.batchSlotHtml(item, idx, 'eq1_b')} = ${this.batchSlotHtml(item, idx, 'eq1_p')}
          </div>
          <div class="mbc-eq-line">
            <span class="mbc-mini-tag">2</span>
            ${this.batchSlotHtml(item, idx, 'eq2_a')} × ${this.batchSlotHtml(item, idx, 'eq2_b')} = ${this.batchSlotHtml(item, idx, 'eq2_p')}
          </div>
        </div>
      `;
    }

    if (q.type === 'dot_array') {
      const dots = [];
      const totalRows = q.extra > 0 ? q.groups + 1 : q.groups;
      const svgH = totalRows * 28 + 14;
      const svgW = q.perGroup * 30 + 24;
      for (let r = 0; r < q.groups; r++) {
        for (let c = 0; c < q.perGroup; c++) {
          dots.push(`<circle cx="${18 + c * 28}" cy="${16 + r * 26}" r="9" fill="#18ffff" stroke="#fff" stroke-width="1.5"/>`);
        }
      }
      if (q.extra > 0) {
        for (let c = 0; c < q.extra; c++) {
          dots.push(`<circle cx="${18 + c * 28}" cy="${16 + q.groups * 26}" r="9" fill="#ffd54f" stroke="#fff" stroke-width="1.5"/>`);
        }
      }
      if (q.fillEquation) {
        const fe = q.fillEquation;
        const opSign = fe.mode === 'mul_add' ? '+' : fe.mode === 'mul_sub' ? '−' : '';
        return `
        <div class="mbc-title">点阵图看图列式</div>
        <div class="mbc-note">${q.questionText}</div>
        <div class="mbc-dot-row">
          <svg viewBox="0 0 ${svgW} ${svgH}" class="mbc-dot-svg">${dots.join('')}</svg>
          <div class="mbc-dot-controls">
            <div class="dot-fill-eq-row is-compact">
              ${this.batchSlotHtml(item, idx, 'eq_a')}
              <span class="dot-fill-op">×</span>
              ${this.batchSlotHtml(item, idx, 'eq_b')}
              ${opSign ? `<span class="dot-fill-op">${opSign}</span>${this.batchSlotHtml(item, idx, 'eq_c')}` : ''}
              <span class="dot-fill-op">=</span>
              ${this.batchSlotHtml(item, idx, 'ans')}
            </div>
          </div>
        </div>
        `;
      }
      return `
        <div class="mbc-title">点阵图看图列式</div>
        <div class="mbc-note">${q.questionText}</div>
        <div class="mbc-dot-row">
          <svg viewBox="0 0 ${svgW} ${svgH}" class="mbc-dot-svg">${dots.join('')}</svg>
          <div class="mbc-dot-controls">
            <div class="mbc-opts-wrap">
              ${q.options
                .map(
                  (opt) =>
                    `<button type="button" class="choice-option-btn mbc-opt-btn ${item.choiceValue === opt.id ? 'selected' : ''}" data-b-idx="${idx}" data-b-opt="${opt.id}" ${item.solved ? 'disabled' : ''}>${opt.label}</button>`
                )
                .join('')}
            </div>
            <div class="mbc-inline-ans">
              <span>总数 =</span>
              ${this.batchSlotHtml(item, idx, 'ans')}
            </div>
          </div>
        </div>
      `;
    }

    if (q.type === 'segment_diagram') {
      const d = q.diagram;
      let svgHtml = '';
      if (d.mode === 'compare_sum') {
        const wA = d.barA.widthPct * 3.1;
        const wB = d.barB.widthPct * 3.1;
        svgHtml = `
          <svg viewBox="0 0 460 120" class="mbc-seg-svg">
            <text x="10" y="34" fill="#fff" font-size="13" font-weight="800">${d.barA.label}</text>
            <rect x="64" y="19" width="${wA}" height="20" rx="5" fill="${d.barA.color}"/>
            <text x="${64 + wA / 2}" y="34" text-anchor="middle" fill="#061226" font-size="12" font-weight="900">${d.barA.valText}</text>
            <text x="10" y="76" fill="#fff" font-size="13" font-weight="800">${d.barB.label}</text>
            <rect x="64" y="61" width="${wB}" height="20" rx="5" fill="${d.barB.color}"/>
            <text x="${64 + wB / 2}" y="76" text-anchor="middle" fill="#fff" font-size="12" font-weight="900">${d.barB.valText}</text>
            <text x="${64 + (wA + wB) / 2}" y="106" text-anchor="middle" fill="#ffd54f" font-size="12" font-weight="900">← ${d.barB.diffText} →</text>
            <text x="390" y="56" fill="#18ffff" font-size="12" font-weight="900">${d.totalLabel}</text>
          </svg>`;
      } else if (d.mode === 'whole_parts') {
        let curX = 20;
        const segs = d.parts
          .map((p) => {
            const w = p.widthPct * 3.8;
            const el = `<rect x="${curX}" y="44" width="${w}" height="24" fill="${p.color}" stroke="#09152e" stroke-width="1.5"/><text x="${curX + w / 2}" y="60" text-anchor="middle" fill="#081226" font-size="11" font-weight="900">${p.label}</text>`;
            curX += w;
            return el;
          })
          .join('');
        svgHtml = `<svg viewBox="0 0 440 90" class="mbc-seg-svg"><text x="220" y="24" text-anchor="middle" fill="#ffd54f" font-size="13" font-weight="900">${d.totalText}</text>${segs}</svg>`;
      } else {
        svgHtml = `<svg viewBox="0 0 440 82" class="mbc-seg-svg"><line x1="40" y1="42" x2="400" y2="42" stroke="#18ffff" stroke-width="5"/><circle cx="70" cy="42" r="8" fill="#ff2e55"/><circle cx="370" cy="42" r="8" fill="#ff2e55"/><text x="70" y="24" text-anchor="middle" fill="#ffd54f" font-size="12" font-weight="900">第${d.startPage}页</text><text x="370" y="24" text-anchor="middle" fill="#ffd54f" font-size="12" font-weight="900">第${d.endPage}页</text><text x="220" y="70" text-anchor="middle" fill="#b9f6ca" font-size="11" font-weight="800">头尾都算：结束 - 开始 + 1</text></svg>`;
      }
      return `
        <div class="mbc-title">线段图两步应用题</div>
        <div class="mbc-story">${q.storyCn}</div>
        ${svgHtml}
        <div class="mbc-step-rows">
          <div class="mbc-inline-ans"><span>${q.step1Label}</span>${this.batchSlotHtml(item, idx, 'step1')}</div>
          <div class="mbc-inline-ans gold"><span>${q.step2Label}</span>${this.batchSlotHtml(item, idx, 'ans')}</div>
        </div>
      `;
    }

    if (q.type === 'convert_compare') {
      return `
        <div class="mbc-title">${cleanQuestDisplayTitle(q.title || '', false)}</div>
        <div class="mbc-inline-ans">
          <span>① ${q.subQuestion.replace('( ? )', '')}</span>
          ${this.batchSlotHtml(item, idx, 'sub')}
        </div>
        <div class="mbc-cmp-row">
          <span>${q.leftText}</span>
          <span class="mbc-op-box">${item.operatorValue || '○'}</span>
          <span>${q.rightText}</span>
        </div>
        <div class="mbc-opts-wrap">
          ${['>', '<', '=']
            .map(
              (op) =>
                `<button type="button" class="tool-btn mbc-op-btn ${item.operatorValue === op ? 'primary-fire-btn' : ''}" data-b-idx="${idx}" data-b-op="${op}" ${item.solved ? 'disabled' : ''}>${op}</button>`
            )
            .join('')}
        </div>
      `;
    }

    if (q.type === 'enough_change') {
      return `
        <div class="mbc-title">购物结账与找零</div>
        <div class="mbc-shop-row">
          ${q.items.map((it) => `<span class="mbc-shop-chip">${it.name} <strong>${it.priceText}</strong></span>`).join('')}
          <span class="mbc-shop-wallet">👛 ${q.walletText}</span>
        </div>
        <div class="mbc-step-rows">
          <div class="mbc-inline-ans"><span>1. ${q.totalLabel}</span>${this.batchSlotHtml(item, idx, 'total')}</div>
          <div class="mbc-inline-ans">
            <span>2. 够吗？</span>
            <button type="button" class="tool-btn mbc-mini-btn ${item.choiceValue === 'yes' ? 'primary-fire-btn' : ''}" data-b-idx="${idx}" data-b-enough="yes" ${item.solved ? 'disabled' : ''}>✅ 够</button>
            <button type="button" class="tool-btn mbc-mini-btn ${item.choiceValue === 'no' ? 'primary-fire-btn' : ''}" data-b-idx="${idx}" data-b-enough="no" ${item.solved ? 'disabled' : ''}>❌ 不够</button>
          </div>
          <div class="mbc-inline-ans"><span>3. ${q.diffLabel}</span>${this.batchSlotHtml(item, idx, 'diff')}</div>
        </div>
      `;
    }

    if (q.type === 'facing_compass') {
      const rotMap = { N: 0, E: 90, S: 180, W: 270 };
      const deg = rotMap[q.facing] ?? 0;
      return `
        <div class="mbc-title">面向方向左右判断</div>
        <div class="mbc-story">${q.scenarioCn}</div>
        <div class="mbc-compass-row">
          <svg viewBox="0 0 120 120" width="96" height="96">
            <circle cx="60" cy="60" r="48" fill="#0b1a38" stroke="#29b6f6" stroke-width="2"/>
            <text x="60" y="22" text-anchor="middle" fill="#ffd54f" font-size="12" font-weight="900">北</text>
            <text x="60" y="106" text-anchor="middle" fill="#ffd54f" font-size="12" font-weight="900">南</text>
            <text x="18" y="64" text-anchor="middle" fill="#ffd54f" font-size="12" font-weight="900">西</text>
            <text x="102" y="64" text-anchor="middle" fill="#ffd54f" font-size="12" font-weight="900">东</text>
            <g transform="translate(60,60) rotate(${deg})">
              <polygon points="0,-28 10,8 -10,8" fill="#ff2e55" stroke="#fff" stroke-width="1.5"/>
              <circle cx="0" cy="4" r="6" fill="#18ffff"/>
            </g>
          </svg>
          <div class="mbc-choice-col">
            ${q.options
              .map(
                (opt) =>
                  `<button type="button" class="choice-option-btn mbc-opt-btn ${item.choiceValue === opt.id ? 'selected' : ''}" data-b-idx="${idx}" data-b-facing="${opt.id}" ${item.solved ? 'disabled' : ''}>${opt.id}. ${opt.label}</button>`
              )
              .join('')}
          </div>
        </div>
      `;
    }

    if (q.type === 'magic_square') {
      const blankMap = new Map(q.blanks.map((b) => [`${b.r}_${b.c}`, b.answer]));
      return `
        <div class="mbc-title">${cleanQuestDisplayTitle(q.title || '', false)} · <span style="color:#ffd54f;">和=${q.magicSum}</span></div>
        <div class="mbc-note">${q.promptCn}</div>
        <div class="mbc-ms-grid">
          ${q.grid
            .map((row, rIdx) =>
              row
                .map((val, cIdx) => {
                  const key = `${rIdx}_${cIdx}`;
                  if (blankMap.has(key)) {
                    return `<div class="mbc-ms-cell blank">${this.batchSlotHtml(item, idx, `cell_${rIdx}_${cIdx}`)}</div>`;
                  }
                  return `<div class="mbc-ms-cell">${val}</div>`;
                })
                .join('')
            )
            .join('')}
        </div>
      `;
    }

    return `<div class="mbc-title">${cleanQuestDisplayTitle(q.title || '', false) || '数学题'}</div>`;
  }

  renderBatch() {
    if (!this.batchMode) return;
    const total = this.batchItems.length;
    const hasUnsolvedKeypad = this.batchItems.some((it) => !it.solved && !it.lockedAfterTwo && it.slotOrder.length > 0);
    const colsCls = total >= 5 ? 'cols-3x2' : total >= 4 ? 'cols-2x2' : total === 3 ? 'cols-3' : 'cols-2';

    const cardsHtml = this.batchItems
      .map((item, idx) => {
        const done = item.solved || item.lockedAfterTwo;
        const isActive = !done && this.activeBatchIdx === idx;
        const badge = item.solved
          ? (item.alreadySolved && Object.keys(item.slots || {}).length <= 1 ? '✅ 已做' : item.wrongCount > 0 ? '✅ 改对' : '⭐ 全对')
          : item.lockedAfterTwo
          ? '🔄 待复仇'
          : item.justWrong
          ? `❌ 错${item.wrongCount}/2`
          : isActive
          ? '✏️ 作答'
          : '⏳ 待填';
        const isSimpleCalc = item.quest.type === 'calc_pad' && !item.quest.storyPrompt;
        const headSubTitle = isSimpleCalc ? cleanQuestDisplayTitle(item.quest.title || '', false) : '';
        const lockedStrip = item.lockedAfterTwo
          ? `<div class="mbc-locked-strip">💡 答案：<strong>${item.quest.answer}</strong> · 已收进房末换数复仇</div>`
          : '';
        return `
          <article class="math-batch-card ${isSimpleCalc ? 'is-simple-card' : ''} ${isActive ? 'is-active-card' : ''} ${item.solved ? 'is-solved-card' : ''} ${item.lockedAfterTwo ? 'is-locked-card' : ''} ${item.justWrong ? 'is-wrong-card' : ''}" data-b-card="${idx}">
            <div class="mbc-head">
              <span class="mbc-idx-pill">第 ${idx + 1} 题</span>
              ${headSubTitle ? `<span class="mbc-sub-tag">${headSubTitle}</span>` : ''}
              ${item.quest.challenge ? '<span class="mbc-adv-tag">进阶</span>' : ''}
              <span class="mbc-state-pill ${item.solved ? 'ok' : (item.justWrong || item.lockedAfterTwo) ? 'err' : ''}">${badge}</span>
            </div>
            <div class="mbc-body">
              ${this.renderBatchCardBody(item, idx)}
              ${lockedStrip}
            </div>
          </article>
        `;
      })
      .join('');

    this.stageEl.innerHTML = `
      <div class="math-batch-wrap">
        <div class="math-batch-grid ${colsCls}">
          ${cardsHtml}
        </div>

        ${
          hasUnsolvedKeypad
            ? `
            <div class="math-batch-keypad-bar">
              <div class="num-keypad math-batch-keypad">
                ${[1, 2, 3, 4, 5, 6, 7, 8, 9, 0]
                  .map((n) => `<button type="button" class="num-key-btn" data-b-num="${n}">${n}</button>`)
                  .join('')}
                <button type="button" class="num-key-btn" data-b-num="DEL" style="min-width:58px;background:#5c1d31;">⌫</button>
                <button type="button" class="num-key-btn" data-b-num="NEXT" style="min-width:86px;background:#0277bd;font-size:0.84rem;">下一空 ▶</button>
              </div>
            </div>
          `
            : ''
        }
      </div>
    `;

    this.bindBatchEvents();
    this.emitActiveBatchItem();
    if (this.batchCallbacks && typeof this.batchCallbacks.onAfterRender === 'function') {
      this.batchCallbacks.onAfterRender();
    }
  }

  focusNextBatchSlot(fromIdx, afterSlot = null) {
    const total = this.batchItems.length;
    // 1. 先尝试当前题卡的下一个未填满空格
    const cur = this.batchItems[fromIdx];
    if (cur && !cur.solved && !cur.lockedAfterTwo && cur.slotOrder.length > 1) {
      const nextEmpty = cur.slotOrder.find(
        (sid) => sid !== afterSlot && (cur.slots[sid] || '').length < this.getExpectedSlotLengthFor(cur.quest, sid)
      );
      if (nextEmpty) {
        this.activeBatchIdx = fromIdx;
        cur.focusedSlot = nextEmpty;
        cur.overwriteOnNext = Boolean(cur.slots[nextEmpty]);
        return true;
      }
    }
    // 2. 否则自动跳到本页下一道尚未完成且未锁定的题卡
    for (let offset = 1; offset <= total; offset++) {
      const i = (fromIdx + offset) % total;
      const cand = this.batchItems[i];
      if (!cand.solved && !cand.lockedAfterTwo && cand.slotOrder.length > 0) {
        const targetSlot =
          cand.slotOrder.find((sid) => (cand.slots[sid] || '').length < this.getExpectedSlotLengthFor(cand.quest, sid)) ||
          cand.slotOrder[0];
        this.activeBatchIdx = i;
        cand.focusedSlot = targetSlot;
        cand.overwriteOnNext = Boolean(cand.slots[targetSlot]);
        return true;
      }
    }
    return false;
  }

  buildBatchSummary() {
    const solvedItems = this.batchItems.filter((it) => it.solved);
    const lockedItems = this.batchItems.filter((it) => it.lockedAfterTwo);
    return {
      total: this.batchItems.length,
      solvedCount: solvedItems.length,
      firstTryCleanCount: solvedItems.filter((it) => it.wrongCount === 0).length,
      wrongOnceCount: solvedItems.filter((it) => it.wrongCount > 0).length,
      lockedCount: lockedItems.length,
      lockedQuests: lockedItems.map((it) => it.quest),
      allQuests: this.batchItems.map((it) => it.quest)
    };
  }

  checkAndEmitBatchComplete() {
    const allFinished = this.batchItems.every((it) => it.solved || it.lockedAfterTwo);
    if (!allFinished) return false;
    const summary = this.buildBatchSummary();
    this.batchCompleteTimer = window.setTimeout(() => {
      this.batchCompleteTimer = null;
      if (this.batchCallbacks?.onBatchComplete) {
        this.batchCallbacks.onBatchComplete(summary.allQuests, summary);
      }
    }, summary.lockedCount > 0 ? 900 : 380);
    return true;
  }

  evaluateBatchItemAfterChange(idx, isInstantChoice = false, skipMistake = false) {
    const item = this.batchItems[idx];
    if (!item || item.solved || item.lockedAfterTwo) return;
    if (this.batchMistakeTimers[idx]) {
      clearTimeout(this.batchMistakeTimers[idx]);
      delete this.batchMistakeTimers[idx];
    }

    const res = this.validateBatchItem(item);
    if (res.ok) {
      item.solved = true;
      item.justWrong = false;
      playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
      if (this.batchCallbacks?.onItemSolve) {
        this.batchCallbacks.onItemSolve(item.quest, { wrongCount: item.wrongCount });
      }

      if (this.checkAndEmitBatchComplete()) {
        this.renderBatch();
      } else {
        this.focusNextBatchSlot(idx);
        this.renderBatch();
      }
      return;
    }

    if (!skipMistake && this.isBatchItemReadyForMistake(item)) {
      const delay = isInstantChoice ? 340 : 720;
      this.batchMistakeTimers[idx] = window.setTimeout(() => {
        delete this.batchMistakeTimers[idx];
        if (!this.batchMode || item.solved || item.lockedAfterTwo) return;
        const latest = this.validateBatchItem(item);
        if (!latest.ok && this.isBatchItemReadyForMistake(item)) {
          item.wrongCount = (item.wrongCount || 0) + 1;
          item.justWrong = true;
          if (item.wrongCount >= 2) {
            item.lockedAfterTwo = true;
            item.justWrong = false;
            if (this.batchCallbacks?.onItemTwoStrikes) {
              this.batchCallbacks.onItemTwoStrikes(item.quest, latest.wrongAnswer || latest.message);
            }
            if (!this.checkAndEmitBatchComplete()) {
              this.focusNextBatchSlot(idx);
            }
          }
          this.renderBatch();
          if (this.batchCallbacks?.onItemMistake) {
            this.batchCallbacks.onItemMistake({
              ...latest,
              questObj: item.quest,
              batchWrongCount: item.wrongCount,
              lockedAfterTwo: item.lockedAfterTwo
            });
          }
        }
      }, delay);
    }
  }

  focusBatchCardByIndex(idx) {
    if (!this.batchMode) return null;
    const i = Number(idx);
    const item = this.batchItems[i];
    if (!item) return null;
    this.activeBatchIdx = i;
    if (!item.focusedSlot && item.slotOrder && item.slotOrder.length > 0) {
      item.focusedSlot = item.slotOrder[0];
    }
    this._lastEmittedBatchKey = '';
    this.renderBatch();
    return item.quest;
  }

  emitActiveBatchItem() {
    if (!this.batchMode || !this.batchCallbacks || !this.batchCallbacks.onActiveItemChange) return;
    const item = this.batchItems[this.activeBatchIdx];
    if (!item || !item.quest) return;
    const key = `${this.activeBatchIdx}:${item.quest.id}:${item.focusedSlot || ''}`;
    if (key === this._lastEmittedBatchKey) return;
    this._lastEmittedBatchKey = key;
    this.batchCallbacks.onActiveItemChange(item.quest, this.activeBatchIdx, {
      focusedSlot: item.focusedSlot || '',
      anchorSelector: item.focusedSlot
        ? `.math-batch-card[data-b-card="${this.activeBatchIdx}"] .math-batch-slot[data-b-slot="${item.focusedSlot}"]`
        : `.math-batch-card[data-b-card="${this.activeBatchIdx}"]`
    });
  }

  bindBatchEvents() {
    this.stageEl.querySelectorAll('[data-b-card]').forEach((card) => {
      card.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        const idx = parseInt(card.getAttribute('data-b-card'), 10);
        const item = this.batchItems[idx];
        if (!item || item.solved || item.lockedAfterTwo) return;
        this.activeBatchIdx = idx;
        if (!item.focusedSlot && item.slotOrder.length > 0) {
          item.focusedSlot = item.slotOrder[0];
        }
        this.renderBatch();
      });
    });

    this.stageEl.querySelectorAll('[data-b-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.getAttribute('data-b-idx'), 10);
        const sid = btn.getAttribute('data-b-slot');
        const item = this.batchItems[idx];
        if (!item || item.solved || item.lockedAfterTwo) return;
        this.activeBatchIdx = idx;
        item.focusedSlot = sid;
        item.overwriteOnNext = Boolean(item.slots[sid]);
        item.justWrong = false;
        this.renderBatch();
      });
    });

    this.stageEl.querySelectorAll('[data-b-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.getAttribute('data-b-idx'), 10);
        const item = this.batchItems[idx];
        if (!item || item.solved || item.lockedAfterTwo) return;
        this.activeBatchIdx = idx;
        item.choiceValue = btn.getAttribute('data-b-opt');
        item.justWrong = false;
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.renderBatch();
        this.evaluateBatchItemAfterChange(idx, false);
      });
    });

    this.stageEl.querySelectorAll('[data-b-op]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.getAttribute('data-b-idx'), 10);
        const item = this.batchItems[idx];
        if (!item || item.solved || item.lockedAfterTwo) return;
        this.activeBatchIdx = idx;
        item.operatorValue = btn.getAttribute('data-b-op');
        item.justWrong = false;
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.renderBatch();
        this.evaluateBatchItemAfterChange(idx, false);
      });
    });

    this.stageEl.querySelectorAll('[data-b-enough]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.getAttribute('data-b-idx'), 10);
        const item = this.batchItems[idx];
        if (!item || item.solved || item.lockedAfterTwo) return;
        this.activeBatchIdx = idx;
        item.choiceValue = btn.getAttribute('data-b-enough');
        item.justWrong = false;
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.renderBatch();
        this.evaluateBatchItemAfterChange(idx, false);
      });
    });

    this.stageEl.querySelectorAll('[data-b-facing]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.getAttribute('data-b-idx'), 10);
        const item = this.batchItems[idx];
        if (!item || item.solved || item.lockedAfterTwo) return;
        this.activeBatchIdx = idx;
        item.choiceValue = btn.getAttribute('data-b-facing');
        item.justWrong = false;
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.renderBatch();
        this.evaluateBatchItemAfterChange(idx, true);
      });
    });

    this.stageEl.querySelectorAll('[data-b-num]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-b-num');
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        let item = this.batchItems[this.activeBatchIdx];
        if (!item || item.solved || item.lockedAfterTwo || !item.focusedSlot) {
          this.focusNextBatchSlot(this.activeBatchIdx);
          item = this.batchItems[this.activeBatchIdx];
        }
        if (!item || item.solved || item.lockedAfterTwo) return;

        if (key === 'NEXT') {
          this.focusNextBatchSlot(this.activeBatchIdx, item.focusedSlot);
          this.renderBatch();
          return;
        }
        const sid = item.focusedSlot;
        const cur = item.slots[sid] || '';
        item.justWrong = false;
        if (key === 'DEL') {
          item.overwriteOnNext = false;
          item.slots[sid] = cur.slice(0, -1);
          this.renderBatch();
          this.evaluateBatchItemAfterChange(this.activeBatchIdx, false, true);
          return;
        }

        const base = item.overwriteOnNext ? '' : cur;
        item.overwriteOnNext = false;
        if (base.length < 3) {
          const nextVal = base === '0' ? key : base + key;
          item.slots[sid] = nextVal;
          const expLen = this.getExpectedSlotLengthFor(item.quest, sid);
          const beforeIdx = this.activeBatchIdx;
          if (item.slotOrder.length > 1 && expLen > 0 && nextVal.length >= expLen) {
            const nextInCard = item.slotOrder.find(
              (x) => x !== sid && (item.slots[x] || '').length < this.getExpectedSlotLengthFor(item.quest, x)
            );
            if (nextInCard) {
              item.focusedSlot = nextInCard;
              item.overwriteOnNext = Boolean(item.slots[nextInCard]);
            }
          }
          this.renderBatch();
          this.evaluateBatchItemAfterChange(beforeIdx, false, false);
        }
      });
    });

    document.getElementById('btn-batch-scratch')?.addEventListener('click', () => {
      this.toggleScratchpad();
    });
  }

  validateBatch() {
    if (!this.batchMode) return this.validate();
    let firstError = null;
    let firstErrIdx = -1;
    for (let i = 0; i < this.batchItems.length; i++) {
      const item = this.batchItems[i];
      if (item.solved) continue;
      const res = this.validateBatchItem(item);
      if (res.ok) {
        item.solved = true;
        item.justWrong = false;
        if (this.batchCallbacks?.onItemSolve) {
          this.batchCallbacks.onItemSolve(item.quest);
        }
      } else if (!firstError) {
        firstError = { ...res, questObj: item.quest };
        firstErrIdx = i;
        item.justWrong = true;
      }
    }

    if (!firstError) {
      this.renderBatch();
      return {
        ok: true,
        isBatch: true,
        solvedQuests: this.batchItems.map((it) => it.quest),
        message: `⚡ 本页 ${this.batchItems.length} 道数学题全部答对！超级激光眼连发！`
      };
    }

    if (firstErrIdx >= 0) {
      this.activeBatchIdx = firstErrIdx;
    }
    this.renderBatch();
    return {
      ok: false,
      questObj: firstError.questObj,
      wrongAnswer: firstError.wrongAnswer,
      message: `第 ${firstErrIdx + 1} 题：${firstError.message}`
    };
  }
}
