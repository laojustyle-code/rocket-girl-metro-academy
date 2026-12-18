// ============================================================================
// engine-drag-tree.js — Math Unit 5 Classification & Hierarchical Tree Engine
// Complete 4-Stage Progressive Gameplay:
//   Stage 1: Single Unified Criterion Drag-and-Drop (bounce back on rule mix)
//   Stage 2: Same Items Shuffled -> Switch to 2nd Criterion ("标准不同，结果不同")
//   Stage 3: 2-Level Hierarchical Classification Tree (Pool -> L1 -> L2 Pods)
//   Stage 4: Statistical Table with Stylus "正" Tally Pad + Numeric Verification
// ============================================================================

import { renderItemSvg, playSfx } from './asset-manager.js';

export class DragTreeEngine {
  constructor({ stageEl, subNavEl, fx, getSettings, onStageAdvance, onMissionComplete, onWrongAttempt }) {
    this.stageEl = stageEl;
    this.subNavEl = subNavEl;
    this.fx = fx;
    this.getSettings = getSettings;
    this.onStageAdvance = onStageAdvance;
    this.onMissionComplete = onMissionComplete;
    this.onWrongAttempt = onWrongAttempt;

    this.mission = null;
    this.currentStage = 1; // 1..4
    this.placements = {}; // itemId -> binId
    this.treeL1Confirmed = {}; // itemId -> l1BranchId
    this.tallyCounts = {}; // rowId -> stroke count
    this.numberInputs = {}; // rowId -> string
    this.focusedRowId = null;
    this.cleanupFns = [];
  }

  destroy() {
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
      { s: 1, text: 'S1: Single Rule' },
      { s: 2, text: 'S2: Re-Sort' },
      { s: 3, text: 'S3: 2-Level Tree' },
      { s: 4, text: 'S4: 正 Tally' }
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
        <div class="quest-headline">${this.mission.title} · Stage ${this.currentStage}/4 — ${stageCfg.criterionName}</div>
        <div class="quest-prompt-en">${stageCfg.ruleReminder}</div>
        <div id="u5-live-tip" class="quest-prompt-cn" style="color:#80d8ff;font-size:0.94rem;">
          Drag each item card (${unplaced.length} left) into the matching pod below!
        </div>
      </div>

      <div class="quest-card-panel" id="u5-supply-pool">
        <div class="drop-bin-header">
          <span>📦 SUPPLY DEPOT POOL (${unplaced.length} remaining)</span>
          ${this.currentStage === 2 ? '<span class="zone-pill gold">🔀 SAME ITEMS · NEW STANDARD!</span>' : '<span class="zone-pill">UNIFIED STANDARD</span>'}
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
                  <span>${bin.labelEn} · ${bin.labelCn}</span>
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
          tipEl.textContent = `⚠️ Bounce Back! 标准必须统一：当前按【${stageCfg.criterionName}】分，请检查 "${item.nameCn}" 的属性！`;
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
        <div class="quest-headline">Stage 3/4 — ${treeCfg.criterionName}</div>
        <div id="u5-live-tip" class="quest-prompt-en" style="margin:0;color:#b9f6ca;">
          ${treeCfg.ruleReminder} (Drag from Total Pool → Level 1 Branch → Level 2 Leaf Pod!)
        </div>
      </div>

      <!-- LEVEL 0: ROOT POOL -->
      <div class="quest-card-panel" style="padding:10px 14px;">
        <div class="drop-bin-header" style="margin-bottom:6px;">
          <span>🌳 ROOT POOL 总库 (${unplaced.length} left)</span>
          <span class="zone-pill">TIER 0 → TIER 1 → TIER 2</span>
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
                    <span>🌿 ${branch.labelEn} (${branch.labelCn})</span>
                    <span class="zone-pill">${inL1.length} waiting</span>
                  </div>
                  <div class="drop-bin-items" style="min-height:72px;">
                    ${inL1.map((it) => this.renderItemCardHtml(it)).join('')}
                  </div>
                </div>

                <div style="text-align:center;color:#ffd54f;font-size:0.8rem;font-weight:900;">↙ LEVEL 2 SUB-BRANCHES ↘</div>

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
          this.showTreeError(`⚠️ Level 1 Mismatch! "${item.nameCn}" 不属于该第一层大类，标准要统一哦！`, treeCfg);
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
          this.showTreeError(`⚠️ Level 2 Mismatch! 先确认第一层大类，再核对 "${item.nameCn}" 的第二层属性！`, treeCfg);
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
        <div class="quest-headline">Stage 4/4 — ${s4.title}</div>
        <div class="quest-prompt-en">${s4.instruction}</div>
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
                  <strong style="font-size:0.96rem;color:#fff;">${row.labelEn}</strong>
                  <div style="font-size:0.76rem;color:#ffd54f;">Strokes: ${strokes} 笔</div>
                </div>

                <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                  <canvas class="tally-canvas" data-row-id="${row.id}" width="170" height="64"
                    style="background:#0c1a36;border:2px solid #29b6f6;border-radius:10px;cursor:crosshair;"></canvas>
                  <div style="display:flex;align-items:center;gap:6px;">
                    ${this.renderZhengSvg(strokes)}
                    <button type="button" class="mini-tool-btn btn-tally-plus" data-row-id="${row.id}" style="min-height:52px;min-width:64px;">+1笔</button>
                    <button type="button" class="mini-tool-btn btn-tally-clear" data-row-id="${row.id}" style="min-height:52px;">清空</button>
                  </div>
                </div>

                <div style="display:flex;align-items:center;justify-content:flex-end;gap:6px;">
                  <span style="font-size:0.82rem;color:#b7ccf2;">Count:</span>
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
        this.focusedRowId = slot.getAttribute('data-slot-row');
        this.render();
      });
    });

    this.stageEl.querySelectorAll('.num-key-btn').forEach((keyBtn) => {
      keyBtn.addEventListener('click', () => {
        if (!this.focusedRowId) return;
        const k = keyBtn.getAttribute('data-key');
        const cur = this.numberInputs[this.focusedRowId] || '';
        if (k === 'DEL') {
          this.numberInputs[this.focusedRowId] = cur.slice(0, -1);
        } else if (cur.length < 2) {
          this.numberInputs[this.focusedRowId] = cur === '0' ? k : cur + k;
        }
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
      });
    });
  }

  updateTallyBadgesOnly(rowId) {
    const slot = this.stageEl.querySelector(`[data-slot-row="${rowId}"]`);
    if (slot) slot.textContent = this.numberInputs[rowId];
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
        <span class="item-en">${item.nameEn}</span>
        <span class="item-cn">${item.nameCn}</span>
      </div>
    `;
  }

  bindPointerDrag(onDropToBin) {
    const cards = this.stageEl.querySelectorAll('.drag-item-card:not([data-locked="1"])');
    const bins = Array.from(this.stageEl.querySelectorAll('.drop-bin'));

    cards.forEach((card) => {
      let dragging = false;
      let startX = 0;
      let startY = 0;
      let originX = 0;
      let originY = 0;

      const onDown = (e) => {
        e.preventDefault();
        dragging = true;
        card.setPointerCapture(e.pointerId);
        const rect = card.getBoundingClientRect();
        startX = e.clientX;
        startY = e.clientY;
        originX = rect.left + rect.width / 2;
        originY = rect.top + rect.height / 2;
        card.classList.add('dragging');
      };

      const onMove = (e) => {
        if (!dragging) return;
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        card.style.transform = `translate(${dx}px, ${dy}px) scale(1.07)`;
        this.fx.emitStylusPoint(e.clientX, e.clientY, originX, originY);

        bins.forEach((bin) => {
          const r = bin.getBoundingClientRect();
          const hit = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
          bin.classList.toggle('hover-target', hit);
        });
      };

      const onUp = (e) => {
        if (!dragging) return;
        dragging = false;
        card.classList.remove('dragging');
        this.fx.clearTractorBeam();
        bins.forEach((b) => b.classList.remove('hover-target'));

        let hitBin = null;
        for (const bin of bins) {
          const r = bin.getBoundingClientRect();
          if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
            hitBin = bin;
            break;
          }
        }

        const cardRect = card.getBoundingClientRect();
        card.style.transform = '';
        if (hitBin) {
          onDropToBin(card.getAttribute('data-item-id'), hitBin.getAttribute('data-bin-id'), cardRect);
        }
      };

      card.addEventListener('pointerdown', onDown);
      card.addEventListener('pointermove', onMove);
      card.addEventListener('pointerup', onUp);
      card.addEventListener('pointercancel', onUp);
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
          message: `Drag all ${total} items into their pods first! (${total - doneCount} remaining)`
        };
      }
      this.advanceNextStageAuto();
      return { ok: true, stageOnly: true, message: `Stage ${this.currentStage - 1} Cleared! Moving to Stage ${this.currentStage}!` };
    }

    // Validate Stage 4 Tally & Counts
    const rows = this.mission.stage4.rows;
    for (const row of rows) {
      const entered = parseInt(this.numberInputs[row.id], 10);
      const strokes = this.tallyCounts[row.id] || 0;
      if (entered !== row.expected) {
        return {
          ok: false,
          wrongAnswer: `${row.labelEn} entered ${this.numberInputs[row.id] || 'blank'}`,
          questObj: this.mission.stage4,
          message: `Check count for ${row.labelEn}! Count carefully and match your 正 strokes.`
        };
      }
      if (strokes > 0 && strokes !== row.expected) {
        return {
          ok: false,
          wrongAnswer: `${row.labelEn} strokes=${strokes} vs count=${entered}`,
          questObj: this.mission.stage4,
          message: `${row.labelEn}: Your 正 tally strokes (${strokes}) don't match the count (${row.expected})!`
        };
      }
    }

    if (this.onMissionComplete) this.onMissionComplete(this.mission.id);
    return {
      ok: true,
      stageOnly: false,
      message: `🎉 All 4 Stages of ${this.mission.title} Complete! Classification & 正 Tally Verified!`
    };
  }
}
