// ============================================================================
// engine-english-mini.js — Streamlined English Review & Takeoff Unlock Engine
// - Pre-Flight Takeoff Check (1 Listening Drag + 1 iFlytek English Speech)
// - Zone 7 (4 Submodules):
//     1) Unit 9 Five Senses Wiring & Environmental Sound Speech
//     2) Unit 1 Morning "and then" Order & Unit 4 "can / should" Sports Safety
//     3) Unit 2 Room (on / in / under) Placement, Unit 3 Transport, Unit 5/6 Sky vs Sea
//     4) Unit 7 Seasons Pairing & Unit 8 Fruit Plate Listening Orders
// ============================================================================

import { renderItemSvg, playVoice, stopVoice, playSfx, isLikelyPalmTouch, getSpeechModeBadgeHtml } from './asset-manager.js?v=v32';
import { renderIntelAndScaffoldHtml, bindScaffoldToggle } from './engine-upgrade-mode.js?v=v32';

export class EnglishMiniEngine {
  constructor({ stageEl, subNavEl, fx, iseRecorder, getSettings, onAutoPass, onWrongAttempt, onAutoMistake }) {
    this.stageEl = stageEl;
    this.subNavEl = subNavEl;
    this.fx = fx;
    this.iseRecorder = iseRecorder;
    this.getSettings = getSettings;
    this.onAutoPass = onAutoPass;
    this.onWrongAttempt = onWrongAttempt;
    this.onAutoMistake = onAutoMistake;

    this.zoneData = null;
    this.activeModuleIdx = 0;
    this.quest = null;

    // Quest state
    this.selectedLeft = null;
    this.matchedPairs = {}; // leftId -> rightId
    this.placements = {}; // itemId -> targetId
    this.orderedIds = [];
    this.choiceValue = null;
    this.plateCounts = {}; // fruitType -> count
    this.iseResult = null;
    this.isRecording = false;
    this.voiceAttempts = 0;
    this.autoCheckTimer = null;
    this.solvedTriggered = false;
    this.selectedDragId = null;
    this.scaffoldOpen = false;
  }

  destroy() {
    if (this.autoCheckTimer) {
      clearTimeout(this.autoCheckTimer);
      this.autoCheckTimer = null;
    }
    this.solvedTriggered = false;
    this.selectedDragId = null;
    document.querySelectorAll('.drag-ghost-floating').forEach((g) => g.remove());
    if (this.iseRecorder) this.iseRecorder.stop();
    this.isRecording = false;
    if (this.subNavEl) this.subNavEl.innerHTML = '';
  }

  scheduleAutoCheck(readyToCheck = false, mistakeDelay = 450) {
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
        if (this.onAutoPass) {
          const accepted = this.onAutoPass(res);
          if (accepted === false) this.solvedTriggered = false;
        }
      }, 280);
      return;
    }
    if (readyToCheck) {
      this.autoCheckTimer = window.setTimeout(() => {
        this.autoCheckTimer = null;
        if (this.solvedTriggered) return;
        const latest = this.validate();
        if (!latest.ok && this.onAutoMistake) this.onAutoMistake(latest);
      }, mistakeDelay);
    }
  }

  setZoneData(zoneData, onSelectModule) {
    this.zoneData = zoneData;
    this.onSelectModule = onSelectModule;
  }

  renderModulePills(activeModIdx) {
    this.activeModuleIdx = activeModIdx;
    if (!this.subNavEl || !this.zoneData || !this.zoneData.modules) return;
    const shortLabels = ['M1 五感(U9)', 'M2 晨间与运动', 'M3 房间·天空海洋', 'M4 季节与水果'];
    this.subNavEl.innerHTML = this.zoneData.modules
      .map(
        (m, idx) =>
          `<button type="button" class="sub-pill-btn ${idx === activeModIdx ? 'active' : ''}" data-en-mod="${idx}">${shortLabels[idx] || m.title}</button>`
      )
      .join('');

    this.subNavEl.querySelectorAll('[data-en-mod]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.getAttribute('data-en-mod'), 10);
        if (this.onSelectModule) this.onSelectModule(idx);
      });
    });
  }

  loadQuest(quest) {
    this.destroy();
    this.quest = quest;
    this.selectedLeft = null;
    this.matchedPairs = {};
    this.placements = {};
    this.orderedIds = [];
    this.choiceValue = null;
    this.plateCounts = {};
    this.iseResult = null;
    this.voiceAttempts = 0;
    this.solvedTriggered = false;
    this.scaffoldOpen = false;

    this.render();
    this.playQuestAudio();
  }

  playQuestAudio() {
    if (!this.quest) return;
    const sfxOn = this.getSettings().sfxEnabled;
    if (this.quest.sfx) {
      playSfx(this.quest.sfx, sfxOn);
    }
    if (this.quest.audio || this.quest.ttsText) {
      playVoice(this.quest.audio, this.quest.ttsText, 'en-US', sfxOn);
    }
  }

  render() {
    if (!this.quest) return;
    const q = this.quest;
    switch (q.type) {
      case 'pair_match':
        this.renderPairMatch(q);
        break;
      case 'ise_en':
        this.renderIseEnglish(q);
        break;
      case 'bin_sort':
        this.renderBinSort(q);
        break;
      case 'order_en':
        this.renderOrderEn(q);
        break;
      case 'choice_en':
        this.renderChoiceEn(q);
        break;
      case 'room_place':
        this.renderRoomPlace(q);
        break;
      case 'fruit_plate':
        this.renderFruitPlate(q);
        break;
      default:
        this.stageEl.innerHTML = `<div class="quest-card-panel">Unknown English quest: ${q.type}</div>`;
    }
  }

  audioHeaderHtml(q) {
    const intelHtml = renderIntelAndScaffoldHtml(q, this.scaffoldOpen);
    return `
      <div class="quest-card-panel" style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
        <div style="min-width:0;flex:1;">
          <div class="quest-headline is-sub-label">${q.title}</div>
          <div class="quest-prompt-en is-hero-question" style="margin-top:4px;">${q.promptEn}</div>
        </div>
        <button type="button" id="btn-en-listen" class="tool-btn" style="flex-shrink:0;">🔊 再听一遍</button>
      </div>
      ${intelHtml ? `<div class="quest-card-panel">${intelHtml}</div>` : ''}
    `;
  }

  bindListenBtn() {
    document.getElementById('btn-en-listen')?.addEventListener('click', () => this.playQuestAudio());
    bindScaffoldToggle(
      this.stageEl,
      () => {
        this.scaffoldOpen = !this.scaffoldOpen;
        this.render();
      },
      () => this.getSettings().sfxEnabled
    );
  }

  // --------------------------------------------------------------------------
  // 1. Pair Match (Five Senses / Transport / Four Seasons)
  // --------------------------------------------------------------------------
  renderPairMatch(q) {
    const rightShuffled = [...q.pairs].reverse();

    this.stageEl.innerHTML = `
      ${this.audioHeaderHtml(q)}
      <div class="quest-card-panel" style="display:grid;grid-template-columns:1fr 1fr;gap:20px;">
        <div style="display:flex;flex-direction:column;gap:10px;">
          <span class="zone-pill">1. 点击左侧卡片</span>
          ${q.pairs
            .map((p) => {
              const linked = this.matchedPairs[p.id];
              const active = this.selectedLeft === p.id;
              return `
                <button type="button" class="choice-option-btn ${active ? 'selected' : ''}" data-left-id="${p.id}"
                  style="border-color:${linked ? '#00e676' : active ? '#ffea00' : 'rgba(128,216,255,0.4)'};">
                  <strong>${p.left}</strong>
                  ${linked ? '<span class="zone-pill gold" style="margin-left:auto;">已连线 ⚡</span>' : ''}
                </button>
              `;
            })
            .join('')}
        </div>

        <div style="display:flex;flex-direction:column;gap:10px;">
          <span class="zone-pill gold">2. 点击右侧配对项</span>
          ${rightShuffled
            .map((p) => {
              const ownerLeft = Object.keys(this.matchedPairs).find((k) => this.matchedPairs[k] === p.id);
              const ownerObj = ownerLeft ? q.pairs.find((x) => x.id === ownerLeft) : null;
              return `
                <button type="button" class="choice-option-btn" data-right-id="${p.id}"
                  style="border-color:${ownerObj ? '#00e676' : 'rgba(128,216,255,0.4)'};">
                  <span>${p.right}</span>
                  ${ownerObj ? `<span class="zone-pill" style="margin-left:auto;">↔ ${ownerObj.left}</span>` : ''}
                </button>
              `;
            })
            .join('')}
        </div>
      </div>
    `;

    this.bindListenBtn();

    this.stageEl.querySelectorAll('[data-left-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedLeft = btn.getAttribute('data-left-id');
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
      });
    });

    this.stageEl.querySelectorAll('[data-right-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!this.selectedLeft) return;
        const rightId = btn.getAttribute('data-right-id');
        // Clear any existing link to rightId
        Object.keys(this.matchedPairs).forEach((k) => {
          if (this.matchedPairs[k] === rightId) delete this.matchedPairs[k];
        });
        this.matchedPairs[this.selectedLeft] = rightId;
        this.selectedLeft = null;
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
        this.scheduleAutoCheck(Object.keys(this.matchedPairs).length === q.pairs.length, 460);
      });
    });
  }

  // --------------------------------------------------------------------------
  // 2. English Speech Assessment (Unit 9 Raindrops / Breeze / Orders)
  // --------------------------------------------------------------------------
  renderIseEnglish(q) {
    const passScore = this.getSettings().passScore || 70;
    const res = this.iseResult;
    const passed = res && res.totalScore >= passScore;
    const showTolerancePass = !passed && this.voiceAttempts >= 2 && res && (res.hasVoiceActivity || res.totalScore >= 40);

    this.stageEl.innerHTML = `
      ${this.audioHeaderHtml(q)}
      <div class="quest-card-panel" style="display:flex;flex-direction:column;align-items:center;gap:14px;padding:20px;">
        <div>${getSpeechModeBadgeHtml(this.getSettings())}</div>
        <div style="padding:16px 28px;border-radius:16px;background:rgba(24,255,255,0.12);border:2px solid #18ffff;font-size:1.75rem;font-weight:900;color:#ffffff;text-align:center;">
          “${q.displaySentence}”
        </div>

        <div style="display:flex;gap:12px;flex-wrap:wrap;">
          ${q.sfx ? `<button type="button" id="btn-en-sfx" class="tool-btn">🌧️ 播放环境音效</button>` : ''}
          <button type="button" id="btn-en-rec" class="tool-btn primary-fire-btn" style="min-width:210px;">
            ${this.isRecording ? '⏹ 停止并评分' : '🎙️ 点击开口读英语'}
          </button>
        </div>

        <div id="en-ise-status" style="padding:12px 18px;border-radius:12px;background:#0b1936;border:1.5px solid #29b6f6;font-weight:800;color:#80d8ff;text-align:center;">
          ${
            res
              ? `🎯 得分：<strong style="font-size:1.3rem;color:${passed ? '#00e676' : '#ff8a80'};">${res.totalScore}</strong> / 100（过关线 ${passScore}）${
                  res.toleranceBoosted ? ` <span style="color:#ffd54f;">✨ ${res.toleranceNote}</span>` : ''
                }· 发音：${res.phoneScore} · 流利度：${res.fluencyScore} ${res.isMock ? '（模拟评分）' : ''}`
              : '点击“🎙️ 点击开口读英语”，大声读出上面的英文句子（已开启童声友好容错）！'
          }
        </div>

        ${
          showTolerancePass
            ? `<div class="tolerance-pass-banner" style="width:100%;">
                <span>🛡️ 你已经认真开口读了 ${this.voiceAttempts} 遍啦！如果受麦克风杂音影响，可以直接容错通关：</span>
                <button type="button" id="btn-en-tolerance-pass" class="tool-btn" style="border-color:#00e676;color:#b9f6ca;">🌟 我已大声读对啦 · 容错放行</button>
              </div>`
            : ''
        }
      </div>
    `;

    this.bindListenBtn();
    document.getElementById('btn-en-sfx')?.addEventListener('click', () => {
      playSfx(q.sfx, true);
    });

    document.getElementById('btn-en-tolerance-pass')?.addEventListener('click', () => {
      this.iseResult = { totalScore: passScore, phoneScore: passScore, fluencyScore: passScore, isMock: false, toleranceBoosted: true };
      playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
      if (this.onAutoPass) this.onAutoPass({ ok: true, message: '🌟 坚持大声跟读容错通关！Great effort!' });
    });

    document.getElementById('btn-en-rec')?.addEventListener('click', () => {
      const statusEl = document.getElementById('en-ise-status');
      if (this.isRecording) {
        this.isRecording = false;
        this.iseRecorder.finishRecording((m) => {
          if (statusEl) statusEl.textContent = m;
        });
        return;
      }
      // 开始录音前先静音范读与提醒语音，防止平板外放串音进麦克风
      stopVoice();
      this.isRecording = true;
      this.render();
      this.iseRecorder.startEvaluation({
        text: q.iseText,
        lang: 'en',
        category: 'read_sentence',
        settings: this.getSettings(),
        onStatus: (m) => {
          const el = document.getElementById('en-ise-status');
          if (el) el.textContent = m;
        },
        onResult: (result) => {
          this.isRecording = false;
          this.voiceAttempts += 1;
          this.iseResult = result;
          this.render();
          if (result.totalScore >= passScore) {
            playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
            if (this.onAutoPass) {
              this.onAutoPass({
                ...result,
                message: result.toleranceBoosted
                  ? `⚡ 英语口语太棒了！触发${result.toleranceNote}，顺利过关！`
                  : `⚡ 英语口语太棒了！得分 ${result.totalScore}/100！`
              });
            }
          } else {
            playSfx('sfx_bounce.mp3', this.getSettings().sfxEnabled);
            if (this.onWrongAttempt) this.onWrongAttempt(`English speech score ${result.totalScore}`);
          }
        }
      });
    });
  }

  // --------------------------------------------------------------------------
  // 3. Bin Sort (Sky vs Sea / Five Senses Pods) — Pointer Drag
  // --------------------------------------------------------------------------
  renderBinSort(q) {
    const unplaced = q.items.filter((it) => !this.placements[it.id]);

    this.stageEl.innerHTML = `
      ${this.audioHeaderHtml(q)}
      <div class="quest-card-panel">
        <div class="drop-bin-header"><span>📦 待分类卡片（还剩 ${unplaced.length} 张）</span></div>
        <div class="drop-bin-items">
          ${unplaced
            .map(
              (it) => `
              <div class="drag-item-card" data-en-drag="${it.id}">
                ${renderItemSvg(it.svg)}
                <span class="item-en">${it.label}</span>
              </div>`
            )
            .join('')}
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(${Math.min(4, q.bins.length)}, minmax(0, 1fr));gap:12px;">
        ${q.bins
          .map((b) => {
            const here = q.items.filter((it) => this.placements[it.id] === b.id);
            return `
              <div class="drop-bin" data-en-bin="${b.id}">
                <div class="drop-bin-header">
                  <span>${b.label}</span>
                  <span class="zone-pill">${here.length}</span>
                </div>
                <div class="drop-bin-items">
                  ${here
                    .map(
                      (it) => `
                      <div class="drag-item-card" data-locked="1">
                        ${renderItemSvg(it.svg)}
                        <span class="item-en">${it.label}</span>
                      </div>`
                    )
                    .join('')}
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;

    this.bindListenBtn();
    this.bindPointerDrop(this.stageEl, '[data-en-drag]', '[data-en-bin]', (itemId, binId) => {
      const item = q.items.find((x) => x.id === itemId);
      if (item && item.target === binId) {
        this.placements[itemId] = binId;
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
        this.scheduleAutoCheck(false);
      } else {
        playSfx('sfx_bounce.mp3', this.getSettings().sfxEnabled);
        if (this.onWrongAttempt) this.onWrongAttempt(`${itemId} -> ${binId}`);
      }
    });
  }

  // --------------------------------------------------------------------------
  // 4. Room Preposition Placement (Unit 2: ON / IN / UNDER Interactive Room)
  // --------------------------------------------------------------------------
  renderRoomPlace(q) {
    const unplaced = q.items.filter((it) => !this.placements[it.id]);

    this.stageEl.innerHTML = `
      ${this.audioHeaderHtml(q)}
      <div class="quest-card-panel" style="display:grid;grid-template-columns:190px 1fr;gap:16px;align-items:stretch;">
        <div style="display:flex;flex-direction:column;gap:8px;">
          <span class="zone-pill">拖拽物品到房间对应位置</span>
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            ${unplaced
              .map(
                (it) => `
                <div class="drag-item-card" data-room-drag="${it.id}">
                  ${renderItemSvg(it.svg)}
                  <span class="item-en">${it.label}</span>
                </div>`
              )
              .join('')}
            ${unplaced.length === 0 ? '<div style="color:#00e676;font-weight:900;padding:8px;">全部整理好啦！正在自动发射激光...</div>' : ''}
          </div>
        </div>

        <!-- Illustrated Mini Room SVG + Overlay Drop Zones -->
        <div style="position:relative;min-height:270px;border-radius:16px;background:linear-gradient(180deg,#1a3363 0%,#14284e 70%,#263c66 70%,#1b2c4d 100%);border:2px solid rgba(128,216,255,0.45);overflow:hidden;">
          <svg viewBox="0 0 600 280" width="100%" height="100%" style="position:absolute;inset:0;pointer-events:none;">
            <!-- Wall Shelf -->
            <rect x="40" y="52" width="150" height="10" rx="4" fill="#ffb74d"/>
            <text x="115" y="44" text-anchor="middle" fill="#ffe082" font-size="13" font-weight="800">SHELF</text>
            <!-- Study Desk -->
            <rect x="45" y="135" width="165" height="14" rx="4" fill="#8d6e63"/>
            <rect x="58" y="149" width="12" height="95" fill="#6d4c41"/>
            <rect x="184" y="149" width="12" height="95" fill="#6d4c41"/>
            <text x="126" y="128" text-anchor="middle" fill="#ffe082" font-size="13" font-weight="800">DESK</text>
            <!-- Toy Box -->
            <rect x="255" y="168" width="115" height="76" rx="10" fill="#26a69a" stroke="#80cbc4" stroke-width="3"/>
            <text x="312" y="212" text-anchor="middle" fill="#ffffff" font-size="14" font-weight="900">TOY BOX</text>
            <!-- Cozy Bed -->
            <rect x="410" y="145" width="165" height="48" rx="10" fill="#ef5350"/>
            <rect x="415" y="125" width="46" height="24" rx="8" fill="#fff59d"/>
            <rect x="415" y="193" width="14" height="52" fill="#8d6e63"/>
            <rect x="555" y="193" width="14" height="52" fill="#8d6e63"/>
            <text x="495" y="174" text-anchor="middle" fill="#ffffff" font-size="14" font-weight="900">BED</text>
          </svg>

          ${q.zones
            .map((z) => {
              const placedItem = q.items.find((it) => this.placements[it.id] === z.id);
              return `
                <div class="drop-bin" data-room-zone="${z.id}"
                  style="position:absolute;left:${z.x}%;top:${z.y}%;width:132px;min-height:86px;padding:6px;background:rgba(8,17,36,0.78);display:flex;flex-direction:column;align-items:center;justify-content:center;">
                  <span style="font-size:0.72rem;font-weight:900;color:#ffd54f;">${z.label}</span>
                  ${
                    placedItem
                      ? `<div style="width:36px;height:36px;">${renderItemSvg(placedItem.svg)}</div><small style="font-weight:800;color:#b9f6ca;">${placedItem.label}</small>`
                      : '<small style="color:#90a4ae;font-size:0.7rem;">拖到这里</small>'
                  }
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
    `;

    this.bindListenBtn();
    this.bindPointerDrop(this.stageEl, '[data-room-drag]', '[data-room-zone]', (itemId, zoneId) => {
      const item = q.items.find((x) => x.id === itemId);
      if (item && item.target === zoneId) {
        this.placements[itemId] = zoneId;
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
        this.scheduleAutoCheck(false);
      } else {
        playSfx('sfx_bounce.mp3', this.getSettings().sfxEnabled);
        if (this.onWrongAttempt) this.onWrongAttempt(`${itemId} -> ${zoneId}`);
      }
    });
  }

  // --------------------------------------------------------------------------
  // 5. Morning Order & Choice & Fruit Plate (U1 / U4 / U7 / U8)
  // --------------------------------------------------------------------------
  renderOrderEn(q) {
    const cardMap = new Map(q.cards.map((c) => [c.id, c]));
    const pool = [...q.cards].reverse().filter((c) => !this.orderedIds.includes(c.id));

    this.stageEl.innerHTML = `
      ${this.audioHeaderHtml(q)}
      <div class="quest-card-panel">
        <div class="drop-bin-header"><span>☀️ 晨间顺序清单（点击已放卡片可撤回）</span></div>
        <div style="display:grid;grid-template-columns:repeat(4, 1fr);gap:10px;">
          ${q.cards
            .map((_, idx) => {
              const cid = this.orderedIds[idx];
              const card = cid ? cardMap.get(cid) : null;
              return `
                <div class="drop-bin" style="min-height:112px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;border-style:${card ? 'solid' : 'dashed'};">
                  <span class="zone-pill gold">第 ${idx + 1} 步</span>
                  ${
                    card
                      ? `<div style="width:36px;height:36px;">${renderItemSvg(card.svg)}</div>
                         <strong style="font-size:0.82rem;text-align:center;">${card.label.replace(/^\d+\.\s*/, '')}</strong>
                         <button type="button" class="mini-tool-btn" data-rm-en-ord="${card.id}">✕</button>`
                      : '<small style="color:#78909c;">点下方卡片放入</small>'
                  }
                </div>
              `;
            })
            .join('')}
        </div>
      </div>

      <div class="quest-card-panel">
        <div style="display:flex;flex-wrap:wrap;gap:10px;">
          ${pool
            .map(
              (c) => `
              <button type="button" class="drag-item-card" data-add-en-ord="${c.id}" style="min-width:136px;">
                ${renderItemSvg(c.svg)}
                <span class="item-en">${c.label.replace(/^\d+\.\s*/, '')}</span>
              </button>`
            )
            .join('')}
        </div>
      </div>
    `;

    this.bindListenBtn();
    this.stageEl.querySelectorAll('[data-add-en-ord]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.orderedIds.push(btn.getAttribute('data-add-en-ord'));
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
        this.scheduleAutoCheck(this.orderedIds.length === q.cards.length, 460);
      });
    });
    this.stageEl.querySelectorAll('[data-rm-en-ord]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-rm-en-ord');
        this.orderedIds = this.orderedIds.filter((x) => x !== id);
        this.render();
      });
    });
  }

  renderChoiceEn(q) {
    this.stageEl.innerHTML = `
      ${this.audioHeaderHtml(q)}
      <div class="quest-card-panel">
        <div style="font-size:1.3rem;font-weight:900;color:#ffd54f;margin-bottom:14px;">${q.question}</div>
        <div class="choice-list">
          ${q.options
            .map(
              (opt) => `
              <button type="button" class="choice-option-btn ${this.choiceValue === opt.id ? 'selected' : ''}" data-en-opt="${opt.id}">
                <span class="zone-pill">${opt.id.toUpperCase()}</span>
                <span>${opt.text}</span>
              </button>`
            )
            .join('')}
        </div>
      </div>
    `;
    this.bindListenBtn();
    this.stageEl.querySelectorAll('[data-en-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.choiceValue = btn.getAttribute('data-en-opt');
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
        this.scheduleAutoCheck(true, 340);
      });
    });
  }

  renderFruitPlate(q) {
    const plateItems = [];
    Object.entries(this.plateCounts).forEach(([fruit, cnt]) => {
      for (let i = 0; i < cnt; i++) plateItems.push(fruit);
    });

    this.stageEl.innerHTML = `
      ${this.audioHeaderHtml(q)}
      <div class="quest-card-panel" style="display:grid;grid-template-columns:1fr 1.1fr;gap:18px;align-items:center;">
        <div>
          <div style="font-size:0.84rem;font-weight:800;color:#80d8ff;margin-bottom:10px;">点击水果加入右侧果盘：</div>
          <div style="display:grid;grid-template-columns:repeat(3, 1fr);gap:10px;">
            ${q.availableFruits
              .map(
                (f) => `
                <button type="button" class="drag-item-card" data-add-fruit="${f}">
                  ${renderItemSvg(f)}
                  <span class="item-en">${f}</span>
                  <span class="item-cn">×${this.plateCounts[f] || 0}</span>
                </button>`
              )
              .join('')}
          </div>
        </div>

        <!-- Big Porcelain Fruit Plate -->
        <div class="drop-bin" id="fruit-plate-target" style="border-radius:50%;min-height:240px;max-width:320px;margin:0 auto;width:100%;background:radial-gradient(circle,#fffef8 55%,#dce7f5 100%);border:6px solid #ffd54f;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:20px;">
          <div style="font-size:0.78rem;font-weight:900;color:#10254a;margin-bottom:8px;">🍽️ 奶奶的水果拼盘（点水果可拿走）</div>
          <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:6px;">
            ${
              plateItems.length === 0
                ? '<span style="color:#607d8b;font-weight:700;font-size:0.86rem;">果盘还是空的</span>'
                : plateItems
                    .map(
                      (f) =>
                        `<button type="button" data-rm-fruit="${f}" style="width:48px;height:48px;background:none;border:none;cursor:pointer;">${renderItemSvg(f)}</button>`
                    )
                    .join('')
            }
          </div>
        </div>
      </div>
    `;

    this.bindListenBtn();
    this.stageEl.querySelectorAll('[data-add-fruit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const f = btn.getAttribute('data-add-fruit');
        this.plateCounts[f] = (this.plateCounts[f] || 0) + 1;
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
        const targetTotal = Object.values(q.order || {}).reduce((a, b) => a + b, 0);
        const curTotal = Object.values(this.plateCounts).reduce((a, b) => a + b, 0);
        this.scheduleAutoCheck(curTotal >= targetTotal, 850);
      });
    });

    this.stageEl.querySelectorAll('[data-rm-fruit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const f = btn.getAttribute('data-rm-fruit');
        if (this.plateCounts[f] > 0) this.plateCounts[f] -= 1;
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
        this.scheduleAutoCheck(false);
      });
    });
  }

  /**
   * 11寸平板双模式拖拽（悬浮跟手浮影 + 点选卡片再点目标舱放置）
   */
  bindPointerDrop(rootEl, cardSel, binSel, onDrop) {
    const cards = Array.from(rootEl.querySelectorAll(cardSel));
    const bins = Array.from(rootEl.querySelectorAll(binSel));
    const binAttr = binSel.replace(/^\[|\]$/g, '');
    const cardAttr = cardSel.replace(/^\[|\]$/g, '');
    let selectedId = null;

    const syncSelected = () => {
      cards.forEach((c) => c.classList.toggle('selected-card', c.getAttribute(cardAttr) === selectedId));
      bins.forEach((b) => b.classList.toggle('tap-ready', Boolean(selectedId)));
    };

    bins.forEach((bin) => {
      bin.addEventListener('click', (e) => {
        if (!selectedId) return;
        if (e.target.closest(cardSel)) return;
        const itemId = selectedId;
        selectedId = null;
        syncSelected();
        onDrop(itemId, bin.getAttribute(binAttr));
      });
    });

    cards.forEach((card) => {
      let pointerActive = false;
      let dragging = false;
      let sx = 0;
      let sy = 0;
      let ox = 0;
      let oy = 0;
      let ghost = null;

      const clearGhost = () => {
        if (ghost) {
          ghost.remove();
          ghost = null;
        }
      };

      card.addEventListener('pointerdown', (e) => {
        if (isLikelyPalmTouch(e)) return;
        e.preventDefault();
        pointerActive = true;
        dragging = false;
        card.setPointerCapture(e.pointerId);
        const r = card.getBoundingClientRect();
        sx = e.clientX;
        sy = e.clientY;
        ox = r.left + r.width / 2;
        oy = r.top + r.height / 2;
      });

      card.addEventListener('pointermove', (e) => {
        if (!pointerActive) return;
        if (!dragging && Math.hypot(e.clientX - sx, e.clientY - sy) > 8) {
          dragging = true;
          selectedId = null;
          syncSelected();
          card.classList.add('dragging');
          ghost = card.cloneNode(true);
          ghost.classList.remove('dragging', 'selected-card');
          ghost.classList.add('drag-ghost-floating');
          ghost.style.width = `${card.offsetWidth}px`;
          ghost.style.height = `${card.offsetHeight}px`;
          document.body.appendChild(ghost);
        }
        if (!dragging || !ghost) return;
        ghost.style.left = `${e.clientX}px`;
        ghost.style.top = `${e.clientY}px`;
        this.fx.emitStylusPoint(e.clientX, e.clientY, ox, oy);
        bins.forEach((b) => {
          const r = b.getBoundingClientRect();
          b.classList.toggle('hover-target', e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom);
        });
      });

      const finish = (e) => {
        if (!pointerActive) return;
        pointerActive = false;
        const wasDragging = dragging;
        dragging = false;
        card.classList.remove('dragging');
        clearGhost();
        this.fx.clearTractorBeam();
        bins.forEach((b) => b.classList.remove('hover-target'));

        if (!wasDragging) {
          const cid = card.getAttribute(cardAttr);
          selectedId = selectedId === cid ? null : cid;
          playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
          syncSelected();
          return;
        }

        const hit = bins.find((b) => {
          const r = b.getBoundingClientRect();
          return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
        });
        if (hit) {
          onDrop(card.getAttribute(cardAttr), hit.getAttribute(binAttr));
        }
      };

      card.addEventListener('pointerup', finish);
      card.addEventListener('pointercancel', finish);
    });
  }

  validate() {
    const q = this.quest;
    if (!q) return { ok: false, message: '暂无题目。' };

    if (q.type === 'pair_match') {
      const allMatched = q.pairs.every((p) => this.matchedPairs[p.id] === p.id);
      if (allMatched) return { ok: true, message: '⚡ 英文配对连线全对！' };
      return {
        ok: false,
        wrongAnswer: 'Mismatched pairs',
        message: '还有配对没连上或连错啦，再听一遍语音检查每组搭配！'
      };
    }

    if (q.type === 'ise_en') {
      const pass = this.getSettings().passScore || 70;
      if (this.iseResult && this.iseResult.totalScore >= pass) {
        return { ok: true, message: `⚡ 英语口语太棒了！得分 ${this.iseResult.totalScore}/100！` };
      }
      return {
        ok: false,
        wrongAnswer: 'Speech below pass score',
        message: `请点击“🎙️ 点击开口读英语”朗读并达到 ${pass} 分以上！`
      };
    }

    if (q.type === 'bin_sort' || q.type === 'room_place') {
      const allPlaced = q.items.every((it) => this.placements[it.id] === it.target);
      if (allPlaced) return { ok: true, message: '⚡ 所有英文卡片放置完全正确！' };
      return {
        ok: false,
        wrongAnswer: `Placed ${Object.keys(this.placements).length}/${q.items.length}`,
        message: '请先把剩余的卡片都拖进正确的位置！'
      };
    }

    if (q.type === 'order_en') {
      const ok =
        this.orderedIds.length === q.correctOrder.length &&
        q.correctOrder.every((id, i) => this.orderedIds[i] === id);
      if (ok) return { ok: true, message: '⚡ 晨间英语顺序全部排对！' };
      return { ok: false, wrongAnswer: this.orderedIds.join(','), message: '再听一遍语音，注意 "and then" 的先后顺序哦！' };
    }

    if (q.type === 'choice_en') {
      if (this.choiceValue === q.answer) return { ok: true, message: '⚡ 英语问答完全正确！' };
      return { ok: false, wrongAnswer: this.choiceValue || 'none', message: '再听一遍英文提示，检查句子里的关键词！' };
    }

    if (q.type === 'fruit_plate') {
      const allFruits = q.availableFruits;
      const exact = allFruits.every((f) => (this.plateCounts[f] || 0) === (q.order[f] || 0));
      if (exact) return { ok: true, message: '⚡ 美味的水果拼盘订单完成！' };
      return {
        ok: false,
        wrongAnswer: JSON.stringify(this.plateCounts),
        message: '请核对一下每种水果的数量是否和英文订单一致哦！'
      };
    }

    return { ok: false, message: '再试一次吧！' };
  }

  // ==========================================================================
  // PRE-FLIGHT TAKEOFF UNLOCK MODAL (Before Entering Zone 1–6)
  // ==========================================================================
  openTakeoffModal({ takeoffPool, onUnlocked, onCancel }) {
    const modal = document.getElementById('takeoff-modal');
    const body = document.getElementById('takeoff-body');
    const listenBtn = document.getElementById('btn-takeoff-audio');
    const closeBtn = document.getElementById('btn-takeoff-close');
    if (!modal || !body) {
      onUnlocked();
      return;
    }

    const item = takeoffPool[Math.floor(Math.random() * takeoffPool.length)];
    let step = 1; // 1 = Listening Drag, 2 = Speech ISE
    const dragPlaced = {};

    const playStepAudio = () => {
      const sfxOn = this.getSettings().sfxEnabled;
      if (step === 1) {
        playVoice(item.listenDrag.audio, item.listenDrag.ttsText, 'en-US', sfxOn);
      } else {
        if (item.speech.sfx) playSfx(item.speech.sfx, sfxOn);
        playVoice(item.speech.audio, item.speech.ttsText, 'en-US', sfxOn);
      }
    };

    const renderStep = () => {
      if (step === 1) {
        const unplaced = item.listenDrag.items.filter((x) => !dragPlaced[x.id]);
        body.innerHTML = `
          <div class="quest-card-panel">
            <span class="zone-pill">第 1 关 / 共 2 关 · 听英语拖卡片</span>
            <div class="quest-headline" style="margin-top:6px;">听英文语音，把卡片拖进对应位置：</div>
            <p style="color:#80d8ff;font-size:0.94rem;">“${item.listenDrag.ttsText}”</p>
          </div>
          <div style="display:flex;gap:12px;margin:12px 0;flex-wrap:wrap;">
            ${unplaced
              .map(
                (it) => `
                <div class="drag-item-card" data-tk-drag="${it.id}">
                  ${renderItemSvg(it.svg)}
                  <span class="item-en">${it.label}</span>
                </div>`
              )
              .join('')}
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;">
            ${item.listenDrag.targets
              .map((t) => {
                const here = item.listenDrag.items.filter((x) => dragPlaced[x.id] === t.id);
                return `
                  <div class="drop-bin" data-tk-bin="${t.id}">
                    <div class="drop-bin-header"><span>🎯 ${t.label}</span></div>
                    <div class="drop-bin-items">
                      ${here.map((h) => `<div class="drag-item-card" data-locked="1">${renderItemSvg(h.svg)}<span class="item-en">${h.label}</span></div>`).join('')}
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
        `;

        this.bindPointerDrop(body, '[data-tk-drag]', '[data-tk-bin]', (itemId, binId) => {
          const found = item.listenDrag.items.find((x) => x.id === itemId);
          if (found && found.target === binId) {
            dragPlaced[itemId] = binId;
            playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
            renderStep();
            if (Object.keys(dragPlaced).length === item.listenDrag.items.length) {
              playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
              window.setTimeout(() => {
                step = 2;
                renderStep();
                playStepAudio();
              }, 450);
            }
          } else {
            playSfx('sfx_bounce.mp3', this.getSettings().sfxEnabled);
          }
        });
      } else {
        const passScore = this.getSettings().passScore || 75;
        body.innerHTML = `
          <div class="quest-card-panel" style="text-align:center;display:flex;flex-direction:column;align-items:center;gap:14px;">
            <span class="zone-pill gold">第 2 关 / 共 2 关 · 英语语音起飞口令</span>
            <div class="quest-headline">大声读出下方英文句子解锁火箭起飞：</div>
            <div style="font-size:1.7rem;font-weight:900;color:#18ffff;padding:12px 24px;border-radius:14px;background:rgba(24,255,255,0.12);border:2px solid #18ffff;">
              “${item.speech.iseText}”
            </div>
            <button type="button" id="btn-tk-speak" class="tool-btn primary-fire-btn" style="min-width:220px;">
              🎙️ 点击开口读英语！
            </button>
            <div id="tk-ise-msg" style="font-weight:800;color:#ffd54f;">过关分数线：${passScore} / 100 分</div>
          </div>
        `;

        let recRunning = false;
        const speakBtn = document.getElementById('btn-tk-speak');
        const msgEl = document.getElementById('tk-ise-msg');
        speakBtn?.addEventListener('click', () => {
          if (recRunning) {
            recRunning = false;
            this.iseRecorder.finishRecording((m) => {
              if (msgEl) msgEl.textContent = m;
            });
            return;
          }
          stopVoice();
          recRunning = true;
          speakBtn.textContent = '⏹ 停止并评分';
          this.iseRecorder.startEvaluation({
            text: item.speech.iseText,
            lang: 'en',
            category: 'read_sentence',
            settings: this.getSettings(),
            onStatus: (m) => {
              if (msgEl) msgEl.textContent = m;
            },
            onResult: (res) => {
              recRunning = false;
              speakBtn.textContent = '🎙️ 点击开口读英语！';
              if (res.totalScore >= passScore) {
                if (msgEl) msgEl.textContent = `🚀 得分 ${res.totalScore} 分！火箭女孩准备起飞！`;
                playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
                window.setTimeout(() => {
                  modal.classList.add('hidden');
                  onUnlocked();
                }, 420);
              } else {
                if (msgEl) msgEl.textContent = `得分 ${res.totalScore} 分（需达 ${passScore} 分）。${item.speech.local_hint}`;
                playSfx('sfx_bounce.mp3', this.getSettings().sfxEnabled);
              }
            }
          });
        });
      }
    };

    listenBtn.onclick = () => playStepAudio();
    closeBtn.onclick = () => {
      this.iseRecorder.stop();
      modal.classList.add('hidden');
      if (onCancel) onCancel();
    };

    modal.classList.remove('hidden');
    renderStep();
    playStepAudio();
  }
}
