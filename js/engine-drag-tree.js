// ============================================================================
// engine-drag-tree.js — Math Unit 5 Classification & Hierarchical Tree Engine
// Complete 4-Stage Progressive Gameplay:
//   Stage 1: Single Unified Criterion Drag-and-Drop (bounce back on rule mix)
//   Stage 2: Same Items Shuffled -> Switch to 2nd Criterion ("标准不同，结果不同")
//   Stage 3: 2-Level Hierarchical Classification Tree (Pool -> L1 -> L2 Pods)
//   Stage 4: Statistical Table with Stylus "正" Tally Pad + Numeric Verification
// ============================================================================

import { renderItemSvg, playSfx, isLikelyPalmTouch, cleanQuestDisplayTitle } from './asset-manager.js?v=v32';

export class DragTreeEngine {
  constructor({ stageEl, subNavEl, fx, getSettings, onStageAdvance, onMissionComplete, onWrongAttempt, onAutoSolve, onAutoMistake }) {
    this.stageEl = stageEl;
    this.subNavEl = subNavEl;
    this.fx = fx;
    this.getSettings = getSettings;
    this.onStageAdvance = onStageAdvance;
    this.onMissionComplete = onMissionComplete;
    this.onWrongAttempt = onWrongAttempt;
    this.onAutoSolve = onAutoSolve;
    this.onAutoMistake = onAutoMistake;

    this.mission = null;
    this.currentStage = 1; // 1..4
    this.placements = {}; // itemId -> binId
    this.treeL1Confirmed = {}; // itemId -> l1BranchId
    this.tallyCounts = {}; // rowId -> stroke count
    this.numberInputs = {}; // rowId -> string
    this.focusedRowId = null;
    this.selectedDragItemId = null;
    this.cleanupFns = [];
    this.autoCheckTimer = null;
    this.solvedTriggered = false;
    this.overwriteFocusedOnNextDigit = false;
  }

  destroy() {
    if (this.autoCheckTimer) {
      clearTimeout(this.autoCheckTimer);
      this.autoCheckTimer = null;
    }
    this.solvedTriggered = false;
    this.selectedDragItemId = null;
    document.querySelectorAll('.drag-ghost-floating').forEach((g) => g.remove());
    this.cleanupFns.forEach((fn) => fn());
    this.cleanupFns = [];
    if (this.subNavEl) this.subNavEl.innerHTML = '';
  }

  loadMission(mission, initialStage = 1) {
    this.destroy();
    this.mission = mission;
    this.currentStage = initialStage;
    this.resetStageState();
    this.render();
  }

  resetStageState() {
    this.placements = {};
    this.treeL1Confirmed = {};
    this.tallyCounts = {};
    this.numberInputs = {};
    if (this.mission && this.mission.stage4) {
      this.mission.stage4.rows.forEach((r, idx) => {
        this.tallyCounts[r.id] = 0;
        this.numberInputs[r.id] = '';
        if (idx === 0) this.focusedRowId = r.id;
      });
    }
  }

  renderSubNav() {
    if (!this.subNavEl) return;
    const labels = [
      { s: 1, text: '1. 单一标准' },
      { s: 2, text: '2. 换标准重分' },
      { s: 3, text: '3. 两层分类树' },
      { s: 4, text: '4. 正字统计' }
    ];
    this.subNavEl.innerHTML = labels
      .map(
        (l) =>
          `<button type="button" class="sub-pill-btn ${this.currentStage === l.s ? 'active' : ''}" data-stage="${l.s}">${l.text}</button>`
      )
      .join('');

    this.subNavEl.querySelectorAll('.sub-pill-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextStage = parseInt(btn.getAttribute('data-stage'), 10);
        this.currentStage = nextStage;
        this.resetStageState();
        this.render();
      });
    });
  }

  render() {
    this.cleanupFns.forEach((fn) => fn());
    this.cleanupFns = [];
    this.renderSubNav();

    if (!this.mission) return;
    if (this.currentStage === 1 || this.currentStage === 2) {
      this.renderSingleCriterionStage(this.currentStage === 1 ? this.mission.stage1 : this.mission.stage2);
    } else if (this.currentStage === 3) {
      this.renderTreeStage(this.mission.stage3);
    } else {
      this.renderTallyStage(this.mission.stage4);
    }
  }

  shuffledItems() {
    const list = [...this.mission.items];
    // Deterministic shuffle offset for Stage 2 so items visibly reorder
    if (this.currentStage === 2) {
      return list.reverse().map((item, idx, arr) => (idx % 2 === 0 && idx + 1 < arr.length ? arr[idx + 1] : idx % 2 === 1 ? arr[idx - 1] : item));
    }
    return list;
  }

  renderSingleCriterionStage(stageCfg) {
    const unplaced = this.shuffledItems().filter((it) => !this.placements[it.id]);

    this.stageEl.innerHTML = `
      <div class="quest-card-panel">
        <div class="quest-headline is-primary-question">第 ${this.currentStage}/4 步 — ${cleanQuestDisplayTitle(stageCfg.criterionName, false)}</div>
        <div id="u5-live-tip" class="quest-sub-hint" style="margin-top:4px;">
          把下方物品卡片（还剩 ${unplaced.length} 个）<strong>拖进</strong>或<strong>点选后轻点</strong>对应的分类舱！
        </div>
      </div>

      <div class="quest-card-panel" id="u5-supply-pool">
        <div class="drop-bin-header">
          <span>📦 待分类物品池（还剩 ${unplaced.length} 个）</span>
          ${this.currentStage === 2 ? '<span class="zone-pill gold">🔀 同一批物品 · 换新标准！</span>' : '<span class="zone-pill">按统一标准分类</span>'}
        </div>
        <div class="drop-bin-items" id="u5-pool-items">
          ${unplaced.map((it) => this.renderItemCardHtml(it)).join('')}
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(${stageCfg.bins.length}, minmax(0, 1fr));gap:12px;">
        ${stageCfg.bins
          .map((bin) => {
            const placedHere = this.mission.items.filter((it) => this.placements[it.id] === bin.id);
            return `
              <div class="drop-bin" data-bin-id="${bin.id}">
                <div class="drop-bin-header">
                  <span>${bin.labelCn}</span>
                  <span class="zone-pill">${placedHere.length}</span>
                </div>
                <div class="drop-bin-items">
                  ${placedHere.map((it) => this.renderItemCardHtml(it, true)).join('')}
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;

    this.bindPointerDrag((itemId, binId, cardRect) => {
      const item = this.mission.items.find((x) => x.id === itemId);
      if (!item) return;
      const expectedBin = item[stageCfg.attr];
      const sfxOn = this.getSettings().sfxEnabled;

      if (expectedBin === binId) {
        this.placements[itemId] = binId;
        playSfx('sfx_snap.mp3', sfxOn);
        this.fx.burstSparks(cardRect.left + cardRect.width / 2, cardRect.top + cardRect.height / 2, 16);
        this.render();

        if (Object.keys(this.placements).length === this.mission.items.length) {
          this.advanceNextStageAuto();
        }
      } else {
        playSfx('sfx_bounce.mp3', sfxOn);
        const tipEl = document.getElementById('u5-live-tip');
        if (tipEl) {
          tipEl.style.color = '#ff8a80';
          tipEl.textContent = `⚠️ 弹回啦！分类标准必须统一：当前按【${stageCfg.criterionName}】分，请再检查“${item.nameCn}”的属性！`;
        }
        if (this.onWrongAttempt) {
          this.onWrongAttempt(`${item.nameCn} -> wrong pod ${binId}`, stageCfg);
        }
      }
    });
  }

  renderTreeStage(treeCfg) {
    const unplaced = this.mission.items.filter((it) => !this.placements[it.id] && !this.treeL1Confirmed[it.id]);

    this.stageEl.innerHTML = `
      <div class="quest-card-panel" style="padding:10px 16px;">
        <div class="quest-headline is-primary-question">第 3/4 步 — ${cleanQuestDisplayTitle(treeCfg.criterionName, false)}</div>
        <div id="u5-live-tip" class="quest-sub-hint" style="margin:4px 0 0;color:#b9f6ca;">
          先从总库拖到【第 1 层大类】，再继续分到【第 2 层细分舱】！
        </div>
      </div>

      <!-- LEVEL 0: ROOT POOL -->
      <div class="quest-card-panel" style="padding:10px 14px;">
        <div class="drop-bin-header" style="margin-bottom:6px;">
          <span>🌳 总物品库（还剩 ${unplaced.length} 个）</span>
          <span class="zone-pill">总库 → 第1层 → 第2层</span>
        </div>
        <div class="drop-bin-items" style="min-height:88px;">
          ${unplaced.map((it) => this.renderItemCardHtml(it)).join('')}
        </div>
      </div>

      <!-- LEVEL 1 & LEVEL 2 TREE -->
      <div style="display:grid;grid-template-columns:repeat(2, minmax(0, 1fr));gap:14px;">
        ${treeCfg.branches
          .map((branch) => {
            const inL1 = this.mission.items.filter(
              (it) => this.treeL1Confirmed[it.id] === branch.id && !this.placements[it.id]
            );
            return `
              <div style="display:flex;flex-direction:column;gap:8px;background:rgba(10,22,46,0.65);padding:10px;border-radius:14px;border:1.5px solid rgba(41,182,246,0.35);">
                <div class="drop-bin" data-bin-id="L1:${branch.id}" style="min-height:108px;border-color:#29b6f6;">
                  <div class="drop-bin-header">
                    <span>🌿 ${branch.labelCn}</span>
                    <span class="zone-pill">待细分 ${inL1.length}</span>
                  </div>
                  <div class="drop-bin-items" style="min-height:72px;">
                    ${inL1.map((it) => this.renderItemCardHtml(it)).join('')}
                  </div>
                </div>

                <div style="text-align:center;color:#ffd54f;font-size:0.8rem;font-weight:900;">↙ 第 2 层细分舱 ↘</div>

                <div style="display:grid;grid-template-columns:repeat(2, minmax(0, 1fr));gap:8px;">
                  ${branch.children
                    .map((leaf) => {
                      const inLeaf = this.mission.items.filter((it) => this.placements[it.id] === leaf.id);
                      return `
                        <div class="drop-bin" data-bin-id="L2:${branch.id}:${leaf.id}" style="min-height:118px;">
                          <div class="drop-bin-header" style="font-size:0.78rem;">
                            <span>🍃 ${leaf.labelCn}</span>
                            <span class="zone-pill gold">${inLeaf.length}</span>
                          </div>
                          <div class="drop-bin-items" style="min-height:82px;">
                            ${inLeaf.map((it) => this.renderItemCardHtml(it, true)).join('')}
                          </div>
                        </div>
                      `;
                    })
                    .join('')}
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;

    this.bindPointerDrag((itemId, rawTarget, cardRect) => {
      const item = this.mission.items.find((x) => x.id === itemId);
      if (!item) return;
      const sfxOn = this.getSettings().sfxEnabled;

      if (rawTarget.startsWith('L1:')) {
        const branchId = rawTarget.split(':')[1];
        if (item[treeCfg.level1Attr] === branchId) {
          this.treeL1Confirmed[itemId] = branchId;
          playSfx('sfx_snap.mp3', sfxOn);
          this.fx.burstSparks(cardRect.left + 40, cardRect.top + 40, 12);
          this.render();
        } else {
          playSfx('sfx_bounce.mp3', sfxOn);
          this.showTreeError(`⚠️ 第 1 层分类不对哦！“${item.nameCn}”不属于这个大类，请检查标准！`, treeCfg);
        }
      } else if (rawTarget.startsWith('L2:')) {
        const [, branchId, leafId] = rawTarget.split(':');
        if (item[treeCfg.level1Attr] === branchId && item[treeCfg.level2Attr] === leafId) {
          this.treeL1Confirmed[itemId] = branchId;
          this.placements[itemId] = leafId;
          playSfx('sfx_snap.mp3', sfxOn);
          this.fx.burstSparks(cardRect.left + 40, cardRect.top + 40, 18);
          this.render();
          if (Object.keys(this.placements).length === this.mission.items.length) {
            this.advanceNextStageAuto();
          }
        } else {
          playSfx('sfx_bounce.mp3', sfxOn);
          this.showTreeError(`⚠️ 第 2 层分类不对哦！先确认第一层大类，再核对“${item.nameCn}”的细分属性！`, treeCfg);
        }
      }
    });
  }

  showTreeError(msg, cfg) {
    const tipEl = document.getElementById('u5-live-tip');
    if (tipEl) {
      tipEl.style.color = '#ff8a80';
      tipEl.textContent = msg;
    }
    if (this.onWrongAttempt) this.onWrongAttempt(msg, cfg);
  }

  renderTallyStage(s4) {
    this.stageEl.innerHTML = `
      <div class="quest-card-panel">
        <div class="quest-headline">第 4/4 步 — “正”字统计与计数</div>
        <div class="quest-prompt-cn" style="font-size:0.9rem;color:#c2d6f8;">在下方格子中用触控笔画“正”字（或点 +1 笔），再填上对应的数量！</div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;">
          ${this.mission.items
            .map(
              (it) =>
                `<span style="display:inline-flex;align-items:center;gap:4px;padding:4px 8px;border-radius:8px;background:rgba(255,255,255,0.08);font-size:0.78rem;">
                  <span style="width:22px;height:22px;display:inline-block;">${renderItemSvg(it.svgType, it.colorHex)}</span>
                  ${it.nameCn}
                </span>`
            )
            .join('')}
        </div>
      </div>

      <div class="quest-card-panel" style="display:flex;flex-direction:column;gap:12px;">
        ${s4.rows
          .map((row) => {
            const strokes = this.tallyCounts[row.id] || 0;
            const numVal = this.numberInputs[row.id] ?? '';
            const isFocused = this.focusedRowId === row.id;
            return `
              <div style="display:grid;grid-template-columns:170px 1fr 140px;align-items:center;gap:12px;padding:10px 12px;border-radius:12px;background:rgba(8,17,36,0.68);border:1.5px solid rgba(128,216,255,0.3);">
                <div>
                  <strong style="font-size:0.96rem;color:#fff;">${row.labelCn || row.labelEn}</strong>
                  <div class="tally-stroke-count" data-count-row="${row.id}" style="font-size:0.76rem;color:#ffd54f;">已画：${strokes} 笔</div>
                </div>

                <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                  <canvas class="tally-canvas" data-row-id="${row.id}" width="170" height="64"
                    style="background:#0c1a36;border:2px solid #29b6f6;border-radius:10px;cursor:crosshair;"></canvas>
                  <div style="display:flex;align-items:center;gap:6px;">
                    <div class="zheng-svg-holder" data-zheng-row="${row.id}">${this.renderZhengSvg(strokes)}</div>
                    <button type="button" class="mini-tool-btn btn-tally-plus" data-row-id="${row.id}" style="min-height:52px;min-width:64px;">+1笔</button>
                    <button type="button" class="mini-tool-btn btn-tally-clear" data-row-id="${row.id}" style="min-height:52px;">清空</button>
                  </div>
                </div>

                <div style="display:flex;align-items:center;justify-content:flex-end;gap:6px;">
                  <span style="font-size:0.82rem;color:#b7ccf2;">数量：</span>
                  <button type="button" class="math-input-slot ${isFocused ? 'focused' : ''}" data-slot-row="${row.id}">
                    ${numVal === '' ? '?' : numVal}
                  </button>
                </div>
              </div>
            `;
          })
          .join('')}

        <div class="num-keypad" style="margin-top:4px;">
          ${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9]
            .map((n) => `<button type="button" class="num-key-btn" data-key="${n}">${n}</button>`)
            .join('')}
          <button type="button" class="num-key-btn" data-key="DEL" style="min-width:74px;background:#5c1d31;">⌫</button>
        </div>
      </div>
    `;

    // Bind Stylus Freehand Drawing on each 正 Tally Canvas (1 stroke = +1 tally)
    this.stageEl.querySelectorAll('.tally-canvas').forEach((cvs) => {
      const rowId = cvs.getAttribute('data-row-id');
      const ctx = cvs.getContext('2d');
      ctx.strokeStyle = '#ffd54f';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      let drawing = false;
      let moved = false;

      cvs.addEventListener('pointerdown', (e) => {
        if (isLikelyPalmTouch(e)) return;
        e.preventDefault();
        cvs.setPointerCapture(e.pointerId);
        drawing = true;
        moved = false;
        const rect = cvs.getBoundingClientRect();
        ctx.beginPath();
        ctx.moveTo(e.clientX - rect.left, e.clientY - rect.top);
      });

      cvs.addEventListener('pointermove', (e) => {
        if (!drawing) return;
        moved = true;
        const rect = cvs.getBoundingClientRect();
        ctx.lineTo(e.clientX - rect.left, e.clientY - rect.top);
        ctx.stroke();
      });

      cvs.addEventListener('pointerup', () => {
        if (!drawing) return;
        drawing = false;
        if (moved) {
          this.tallyCounts[rowId] = (this.tallyCounts[rowId] || 0) + 1;
          this.numberInputs[rowId] = String(this.tallyCounts[rowId]);
          this.focusedRowId = rowId;
          playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
          this.updateTallyBadgesOnly(rowId);
          this.scheduleStage4Check();
        }
      });
    });

    this.stageEl.querySelectorAll('.btn-tally-plus').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rowId = btn.getAttribute('data-row-id');
        this.tallyCounts[rowId] = (this.tallyCounts[rowId] || 0) + 1;
        this.numberInputs[rowId] = String(this.tallyCounts[rowId]);
        this.focusedRowId = rowId;
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
        this.scheduleStage4Check();
      });
    });

    this.stageEl.querySelectorAll('.btn-tally-clear').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rowId = btn.getAttribute('data-row-id');
        this.tallyCounts[rowId] = 0;
        this.numberInputs[rowId] = '';
        this.render();
      });
    });

    this.stageEl.querySelectorAll('[data-slot-row]').forEach((slot) => {
      slot.addEventListener('click', () => {
        const nextRow = slot.getAttribute('data-slot-row');
        this.focusedRowId = nextRow;
        this.overwriteFocusedOnNextDigit = Boolean(this.numberInputs[nextRow]);
        this.render();
      });
    });

    this.stageEl.querySelectorAll('.num-key-btn').forEach((keyBtn) => {
      keyBtn.addEventListener('click', () => {
        if (!this.focusedRowId) return;
        const k = keyBtn.getAttribute('data-key');
        const cur = this.numberInputs[this.focusedRowId] || '';
        if (k === 'DEL') {
          this.overwriteFocusedOnNextDigit = false;
          this.numberInputs[this.focusedRowId] = cur.slice(0, -1);
        } else {
          const base = this.overwriteFocusedOnNextDigit ? '' : cur;
          this.overwriteFocusedOnNextDigit = false;
          if (base.length < 2) {
            this.numberInputs[this.focusedRowId] = base === '0' ? k : base + k;
          }
        }
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
        this.scheduleStage4Check(k === 'DEL');
      });
    });
  }

  scheduleStage4Check(skipMistake = false) {
    if (this.autoCheckTimer) {
      clearTimeout(this.autoCheckTimer);
      this.autoCheckTimer = null;
    }
    if (this.currentStage !== 4 || !this.mission || this.solvedTriggered) return;

    const rows = this.mission.stage4.rows;
    const allCorrect = rows.every((r) => {
      const entered = parseInt(this.numberInputs[r.id], 10);
      const strokes = this.tallyCounts[r.id] || 0;
      return entered === r.expected && (strokes === 0 || strokes === r.expected);
    });

    if (allCorrect) {
      this.solvedTriggered = true;
      this.autoCheckTimer = window.setTimeout(() => {
        this.autoCheckTimer = null;
        const res = this.validateCurrentStage();
        if (res.ok && !res.stageOnly && this.onAutoSolve) {
          const accepted = this.onAutoSolve(res);
          if (accepted === false) this.solvedTriggered = false;
        }
      }, 280);
      return;
    }

    if (skipMistake) return;
    const allFilled = rows.every((r) => (this.numberInputs[r.id] || '').length >= String(r.expected).length);
    if (allFilled) {
      this.autoCheckTimer = window.setTimeout(() => {
        this.autoCheckTimer = null;
        if (this.solvedTriggered || this.currentStage !== 4) return;
        const res = this.validateCurrentStage();
        if (!res.ok && this.onAutoMistake) {
          this.onAutoMistake(res);
        }
      }, 950);
    }
  }

  updateTallyBadgesOnly(rowId) {
    const strokes = this.tallyCounts[rowId] || 0;
    const slot = this.stageEl.querySelector(`[data-slot-row="${rowId}"]`);
    if (slot) slot.textContent = this.numberInputs[rowId];
    const cntEl = this.stageEl.querySelector(`[data-count-row="${rowId}"]`);
    if (cntEl) cntEl.textContent = `已画：${strokes} 笔`;
    const zhengHolder = this.stageEl.querySelector(`[data-zheng-row="${rowId}"]`);
    if (zhengHolder) zhengHolder.innerHTML = this.renderZhengSvg(strokes);
  }

  /**
   * Renders standard 5-stroke Chinese "正" tally glyphs for count n
   */
  renderZhengSvg(count) {
    if (count <= 0) {
      return `<span style="font-size:0.78rem;color:#78909c;min-width:48px;">(画正字)</span>`;
    }
    const groups = Math.ceil(count / 5);
    const svgs = [];
    for (let g = 0; g < groups; g++) {
      const strokes = Math.min(5, count - g * 5);
      svgs.push(`<svg viewBox="0 0 48 48" width="38" height="38" style="background:rgba(255,213,79,0.1);border-radius:6px;">
        ${strokes >= 1 ? '<line x1="10" y1="10" x2="38" y2="10" stroke="#ffd54f" stroke-width="4" stroke-linecap="round"/>' : ''}
        ${strokes >= 2 ? '<line x1="24" y1="10" x2="24" y2="40" stroke="#ffd54f" stroke-width="4" stroke-linecap="round"/>' : ''}
        ${strokes >= 3 ? '<line x1="24" y1="24" x2="37" y2="24" stroke="#ffd54f" stroke-width="4" stroke-linecap="round"/>' : ''}
        ${strokes >= 4 ? '<line x1="13" y1="22" x2="13" y2="40" stroke="#ffd54f" stroke-width="4" stroke-linecap="round"/>' : ''}
        ${strokes >= 5 ? '<line x1="7" y1="40" x2="41" y2="40" stroke="#ffd54f" stroke-width="4" stroke-linecap="round"/>' : ''}
      </svg>`);
    }
    return `<div style="display:flex;gap:4px;">${svgs.join('')}</div>`;
  }

  renderItemCardHtml(item, locked = false) {
    return `
      <div class="drag-item-card ${locked ? 'placed-card' : ''}" data-item-id="${item.id}" ${locked ? 'data-locked="1"' : ''}>
        ${renderItemSvg(item.svgType, item.colorHex)}
        <span class="item-cn" style="font-size:0.82rem;font-weight:800;color:#ffffff;">${item.nameCn}</span>
      </div>
    `;
  }

  /**
   * 11寸平板双模式拖拽：
   * 1) 按住滑动 >8px：生成脱离滚动容器的悬浮跟手浮影（绝不被裁剪）
   * 2) 轻点卡片选中 + 轻点目标分类舱放置（单手/配笔同样零阻力）
   */
  bindPointerDrag(onDropToBin) {
    const cards = Array.from(this.stageEl.querySelectorAll('.drag-item-card:not([data-locked="1"])'));
    const bins = Array.from(this.stageEl.querySelectorAll('.drop-bin'));

    const syncSelectedVisual = () => {
      cards.forEach((c) => c.classList.toggle('selected-card', c.getAttribute('data-item-id') === this.selectedDragItemId));
      bins.forEach((b) => b.classList.toggle('tap-ready', Boolean(this.selectedDragItemId)));
    };
    syncSelectedVisual();

    bins.forEach((bin) => {
      bin.addEventListener('click', (e) => {
        if (!this.selectedDragItemId) return;
        if (e.target.closest('.drag-item-card:not([data-locked="1"])')) return;
        const itemId = this.selectedDragItemId;
        const binId = bin.getAttribute('data-bin-id');
        this.selectedDragItemId = null;
        syncSelectedVisual();
        onDropToBin(itemId, binId, bin.getBoundingClientRect());
      });
    });

    cards.forEach((card) => {
      let pointerActive = false;
      let isDragging = false;
      let startX = 0;
      let startY = 0;
      let originX = 0;
      let originY = 0;
      let ghost = null;

      const clearGhost = () => {
        if (ghost) {
          ghost.remove();
          ghost = null;
        }
      };

      const onDown = (e) => {
        if (isLikelyPalmTouch(e)) return;
        e.preventDefault();
        pointerActive = true;
        isDragging = false;
        card.setPointerCapture(e.pointerId);
        const rect = card.getBoundingClientRect();
        startX = e.clientX;
        startY = e.clientY;
        originX = rect.left + rect.width / 2;
        originY = rect.top + rect.height / 2;
      };

      const onMove = (e) => {
        if (!pointerActive) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        if (!isDragging && Math.hypot(dx, dy) > 8) {
          isDragging = true;
          this.selectedDragItemId = null;
          syncSelectedVisual();
          card.classList.add('dragging');
          ghost = card.cloneNode(true);
          ghost.classList.remove('dragging', 'selected-card');
          ghost.classList.add('drag-ghost-floating');
          ghost.style.width = `${card.offsetWidth}px`;
          ghost.style.height = `${card.offsetHeight}px`;
          document.body.appendChild(ghost);
        }
        if (!isDragging || !ghost) return;
        ghost.style.left = `${e.clientX}px`;
        ghost.style.top = `${e.clientY}px`;
        this.fx.emitStylusPoint(e.clientX, e.clientY, originX, originY);

        bins.forEach((bin) => {
          const r = bin.getBoundingClientRect();
          const hit = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
          bin.classList.toggle('hover-target', hit);
        });
      };

      const onUp = (e) => {
        if (!pointerActive) return;
        pointerActive = false;
        const wasDragging = isDragging;
        isDragging = false;
        card.classList.remove('dragging');
        clearGhost();
        this.fx.clearTractorBeam();
        bins.forEach((b) => b.classList.remove('hover-target'));

        if (!wasDragging) {
          // 轻点模式：选中/取消选中卡片
          const cid = card.getAttribute('data-item-id');
          this.selectedDragItemId = this.selectedDragItemId === cid ? null : cid;
          playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
          syncSelectedVisual();
          return;
        }

        let hitBin = null;
        for (const bin of bins) {
          const r = bin.getBoundingClientRect();
          if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
            hitBin = bin;
            break;
          }
        }

        if (hitBin) {
          onDropToBin(card.getAttribute('data-item-id'), hitBin.getAttribute('data-bin-id'), hitBin.getBoundingClientRect());
        }
      };

      card.addEventListener('pointerdown', onDown);
      card.addEventListener('pointermove', onMove);
      card.addEventListener('pointerup', onUp);
      card.addEventListener('pointercancel', onUp);
      this.cleanupFns.push(clearGhost);
    });
  }

  advanceNextStageAuto() {
    if (this.currentStage < 4) {
      const completedStage = this.currentStage;
      this.currentStage += 1;
      this.resetStageState();
      if (this.onStageAdvance) this.onStageAdvance(completedStage, this.currentStage);
      window.setTimeout(() => this.render(), 380);
    }
  }

  /**
   * Called when top toolbar "FIRE LASER (CHECK)" button is pressed
   */
  validateCurrentStage() {
    if (!this.mission) return { ok: false, message: 'No mission loaded.' };

    if (this.currentStage <= 3) {
      const doneCount = Object.keys(this.placements).length;
      const total = this.mission.items.length;
      if (doneCount < total) {
        return {
          ok: false,
          partial: true,
          wrongAnswer: `Placed ${doneCount}/${total} items`,
          questObj: this.currentStage === 1 ? this.mission.stage1 : this.currentStage === 2 ? this.mission.stage2 : this.mission.stage3,
          message: `请先把全部 ${total} 个物品拖进对应分类舱！（还剩 ${total - doneCount} 个）`
        };
      }
      this.advanceNextStageAuto();
      return { ok: true, stageOnly: true, message: `第 ${this.currentStage - 1} 步完成！正在进入第 ${this.currentStage} 步！` };
    }

    // Validate Stage 4 Tally & Counts
    const rows = this.mission.stage4.rows;
    for (const row of rows) {
      const entered = parseInt(this.numberInputs[row.id], 10);
      const strokes = this.tallyCounts[row.id] || 0;
      const rowLabel = row.labelCn || row.labelEn;
      if (entered !== row.expected) {
        return {
          ok: false,
          wrongAnswer: `${rowLabel} 填了 ${this.numberInputs[row.id] || '空'}`,
          questObj: this.mission.stage4,
          message: `请重新数一数【${rowLabel}】的数量，并与“正”字笔画核对！`
        };
      }
      if (strokes > 0 && strokes !== row.expected) {
        return {
          ok: false,
          wrongAnswer: `${rowLabel} 笔画=${strokes} 数量=${entered}`,
          questObj: this.mission.stage4,
          message: `【${rowLabel}】的“正”字笔画（${strokes} 笔）和填入的数量（${row.expected}）不一致哦！`
        };
      }
    }

    if (this.onMissionComplete) this.onMissionComplete(this.mission.id);
    return {
      ok: true,
      stageOnly: false,
      message: `🎉 四阶段分类与“正”字统计全部通关！`
    };
  }
}
