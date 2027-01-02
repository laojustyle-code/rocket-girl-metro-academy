// ============================================================================
// engine-english-mini.js — Streamlined & Upgraded English Engine (v37)
// - Cleaner UI with larger prompts and zero redundant instructions
// - Supports hideIcons: true on bin_sort & takeoff sorting (no icon spoilers!)
// - New: spell_en (clue + audio + letter tiles + touch QWERTY & keyboard)
// - New: speak_sentence_en (target words + iFlytek IAT en_us + AI grading)
// ============================================================================

import { renderItemSvg, playVoice, stopVoice, playSfx, isLikelyPalmTouch, getSpeechModeBadgeHtml } from './asset-manager.js?v=v56';
import { evaluateEnglishSpeechWithAI, matchEnglishTargetWord } from './api-deepseek.js?v=v56';
import { renderIntelAndScaffoldHtml, bindScaffoldToggle } from './engine-upgrade-mode.js?v=v56';
import { wrapEnglishWordsHtml, bindEnglishWordTapPopover, closeEnglishWordPopover } from './en-wordbook.js?v=v56';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class EnglishMiniEngine {
  constructor({ stageEl, subNavEl, fx, iseRecorder, getSettings, onAutoPass, onWrongAttempt, onAutoMistake, onActiveSubQuestChange, onWordLookup, onSubTwoStrikes }) {
    this.stageEl = stageEl;
    this.subNavEl = subNavEl;
    this.fx = fx;
    this.iseRecorder = iseRecorder;
    this.getSettings = getSettings;
    this.onAutoPass = onAutoPass;
    this.onWrongAttempt = onWrongAttempt;
    this.onAutoMistake = onAutoMistake;
    this.onActiveSubQuestChange = onActiveSubQuestChange || null;
    this.onWordLookup = onWordLookup || null;
    this.onSubTwoStrikes = onSubTwoStrikes || null;

    // 绑定英语单词随时直点即查浮层（stopPropagation 防止误触发外层选项按钮）
    bindEnglishWordTapPopover(this.stageEl, {
      getSettings: () => this.getSettings(),
      getQuestTitle: () => (this.quest ? (this.quest.title || this.quest.promptEn || this.quest.id || '').slice(0, 50) : ''),
      onRecordWord: (card) => {
        if (this.onWordLookup) this.onWordLookup(card);
      }
    });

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

    // spell_en state
    this.spellIdx = 0;
    this.spellTyped = '';
    this.spellSolved = [];
    this.spellWrongAttempts = 0;
    this.spellHintLevel = 0;
    this.spellError = false;
    this.spellFeedback = '';
    this.spellKeyHandler = null;
    this.spellAdvanceTimer = null;
    this.kbdUpperCase = false; // 默认小写更贴合二年级日常英文阅读与拼写

    // speak_sentence_en state
    this.speakRecording = false;
    this.speakLiveText = '';
    this.speakTranscript = '';
    this.speakBusy = false;
    this.speakResult = null;
    this.speakAttempts = 0;
    this.speakStatus = '';
    this.speakDone = false;
    this.speakAudioUrl = null;

    // v42 choice_en -> fillBlanks spelling state
    this.fillBlankIdx = 0;
    this.fillValues = [];
    this.fillWrongAttempts = 0;
    this.fillHintLevel = 0;
    this.fillErr = false;
    this.fillFeedback = '';
    this.fillKeyHandler = null;
  }

  destroy() {
    if (this.autoCheckTimer) {
      clearTimeout(this.autoCheckTimer);
      this.autoCheckTimer = null;
    }
    if (this.spellAdvanceTimer) {
      clearTimeout(this.spellAdvanceTimer);
      this.spellAdvanceTimer = null;
    }
    if (this.spellKeyHandler) {
      document.removeEventListener('keydown', this.spellKeyHandler);
      this.spellKeyHandler = null;
    }
    if (this.fillKeyHandler) {
      document.removeEventListener('keydown', this.fillKeyHandler);
      this.fillKeyHandler = null;
    }
    if (this.speakAudioUrl) {
      try { URL.revokeObjectURL(this.speakAudioUrl); } catch (_e) {}
      this.speakAudioUrl = null;
    }
    this.solvedTriggered = false;
    this.selectedDragId = null;
    this.speakRecording = false;
    closeEnglishWordPopover();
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
    const shortLabels = ['M1 五感', 'M2 晨间与运动', 'M3 房间·天海', 'M4 季节与水果'];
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

    const words = Array.isArray(quest.words) ? quest.words : [];
    this.spellIdx = 0;
    this.spellTyped = '';
    this.spellSolved = words.map(() => false);
    this.spellWrongAttempts = 0;
    this.spellHintLevel = 0;
    this.spellError = false;
    this.spellFeedback = '';

    this.speakRecording = false;
    this.speakLiveText = '';
    this.speakTranscript = '';
    this.speakBusy = false;
    this.speakResult = null;
    this.speakAttempts = 0;
    this.speakStatus = '';
    this.speakDone = false;

    const fbs = Array.isArray(quest.fillBlanks) ? quest.fillBlanks : [];
    this.fillBlankIdx = 0;
    this.fillValues = fbs.map(() => '');
    this.fillWrongAttempts = 0;
    this.fillHintLevel = 0;
    this.fillErr = false;
    this.fillFeedback = '';

    // v47 en_reading state (zero-Chinese short English passage + 3 sub-questions)
    this.enReadSubIdx = 0;
    this.enReadDone = [];
    this.enReadWrongCounts = [];
    this.enReadLocked = [];
    this.enReadFeedback = '';
    this.enReadFillVal = '';

    this.render();
    this.playQuestAudio();
  }

  playQuestAudio() {
    if (!this.quest) return;
    const sfxOn = this.getSettings().sfxEnabled;
    if (this.quest.type === 'spell_en') {
      const cur = (this.quest.words || [])[this.spellIdx];
      if (cur) {
        playVoice(null, `${cur.word}. ${cur.clue}`, 'en-US', sfxOn);
      }
      return;
    }
    if (this.quest.sfx) {
      playSfx(this.quest.sfx, sfxOn);
    }
    if (this.quest.audio || this.quest.ttsText) {
      playVoice(this.quest.audio, this.quest.ttsText, 'en-US', sfxOn);
    } else if (this.quest.type === 'speak_sentence_en' && this.quest.promptEn) {
      playVoice(null, this.quest.promptEn, 'en-US', sfxOn);
    } else if (this.quest.type === 'en_reading' && Array.isArray(this.quest.paragraphs)) {
      playVoice(null, this.quest.paragraphs.join(' '), 'en-US', sfxOn);
    }
  }

  render() {
    if (!this.quest) return;
    const q = this.quest;
    if (this.spellKeyHandler && q.type !== 'spell_en') {
      document.removeEventListener('keydown', this.spellKeyHandler);
      this.spellKeyHandler = null;
    }
    if (this.fillKeyHandler && !(q.type === 'choice_en' && Array.isArray(q.fillBlanks) && q.fillBlanks.length > 0)) {
      document.removeEventListener('keydown', this.fillKeyHandler);
      this.fillKeyHandler = null;
    }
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
      case 'spell_en':
        this.renderSpellEn(q);
        break;
      case 'speak_sentence_en':
        this.renderSpeakSentenceEn(q);
        break;
      case 'en_reading':
        this.renderEnReading(q);
        break;
      default:
        this.stageEl.innerHTML = `<div class="quest-card-panel">Unknown English quest: ${escapeHtml(q.type)}</div>`;
    }
  }

  audioHeaderHtml(q) {
    const intelHtml = renderIntelAndScaffoldHtml(q, this.scaffoldOpen);
    return `
      <div class="quest-card-panel en-hero-header">
        <div class="quest-prompt-en is-hero-question" style="margin:0;flex:1;">${wrapEnglishWordsHtml(q.promptEn)}</div>
        <button type="button" id="btn-en-listen" class="tool-btn" style="flex-shrink:0;">🔊 Listen</button>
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
  // 1. Pair Match
  // --------------------------------------------------------------------------
  renderPairMatch(q) {
    const rightShuffled = [...q.pairs].reverse();

    this.stageEl.innerHTML = `
      ${this.audioHeaderHtml(q)}
      <div class="quest-card-panel en-pair-grid">
        <div class="en-pair-col">
          ${q.pairs
            .map((p) => {
              const linked = this.matchedPairs[p.id];
              const active = this.selectedLeft === p.id;
              return `
                <button type="button" class="choice-option-btn ${active ? 'selected' : ''}" data-left-id="${p.id}"
                  style="border-color:${linked ? '#00e676' : active ? '#ffea00' : 'rgba(128,216,255,0.4)'};">
                  <strong>${wrapEnglishWordsHtml(p.left)}</strong>
                  ${linked ? '<span class="zone-pill gold" style="margin-left:auto;">✓</span>' : ''}
                </button>
              `;
            })
            .join('')}
        </div>

        <div class="en-pair-col">
          ${rightShuffled
            .map((p) => {
              const ownerLeft = Object.keys(this.matchedPairs).find((k) => this.matchedPairs[k] === p.id);
              const ownerObj = ownerLeft ? q.pairs.find((x) => x.id === ownerLeft) : null;
              return `
                <button type="button" class="choice-option-btn" data-right-id="${p.id}"
                  style="border-color:${ownerObj ? '#00e676' : 'rgba(128,216,255,0.4)'};">
                  <span>${wrapEnglishWordsHtml(p.right)}</span>
                  ${ownerObj ? `<span class="zone-pill" style="margin-left:auto;">↔ ${escapeHtml(ownerObj.left)}</span>` : ''}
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
  // 2. English Speech Assessment (Read Aloud)
  // --------------------------------------------------------------------------
  renderIseEnglish(q) {
    const passScore = this.getSettings().passScore || 70;
    const res = this.iseResult;
    const passed = res && res.totalScore >= passScore;
    const showTolerancePass = !passed && this.voiceAttempts >= 2 && res && (res.hasVoiceActivity || res.totalScore >= 40);

    this.stageEl.innerHTML = `
      ${this.audioHeaderHtml(q)}
      <div class="quest-card-panel" style="display:flex;flex-direction:column;align-items:center;gap:16px;padding:24px;">
        ${getSpeechModeBadgeHtml(this.getSettings())}
        <div style="padding:18px 30px;border-radius:16px;background:rgba(24,255,255,0.12);border:2px solid #18ffff;font-size:2rem;font-weight:900;color:#ffffff;text-align:center;">
          “${wrapEnglishWordsHtml(q.displaySentence)}”
        </div>

        <div style="display:flex;gap:12px;flex-wrap:wrap;">
          ${q.sfx ? `<button type="button" id="btn-en-sfx" class="tool-btn">🌧️ Sound</button>` : ''}
          <button type="button" id="btn-en-rec" class="tool-btn primary-fire-btn" style="min-width:210px;">
            ${this.isRecording ? '⏹ Stop & Score' : '🎙️ Speak Aloud'}
          </button>
        </div>

        <div id="en-ise-status" style="padding:12px 18px;border-radius:12px;background:#0b1936;border:1.5px solid #29b6f6;font-weight:800;color:#80d8ff;text-align:center;">
          ${
            res
              ? `Score: <strong style="font-size:1.35rem;color:${passed ? '#00e676' : '#ff8a80'};">${res.totalScore}</strong> / 100 · Pronunciation: ${res.phoneScore} · Fluency: ${res.fluencyScore}`
              : 'Ready to record'
          }
        </div>

        ${
          showTolerancePass
            ? `<div class="tolerance-pass-banner" style="width:100%;">
                <span>Great effort (${this.voiceAttempts} tries)!</span>
                <button type="button" id="btn-en-tolerance-pass" class="tool-btn" style="border-color:#00e676;color:#b9f6ca;">🌟 Continue</button>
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
      if (this.onAutoPass) this.onAutoPass({ ok: true, message: '🌟 Great effort!' });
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
                message: `⚡ Awesome English! ${result.totalScore}/100`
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
  // 3. Bin Sort — supports hideIcons: true (pure text word cards, zero spoiler!)
  // --------------------------------------------------------------------------
  renderBinSort(q) {
    const unplaced = q.items.filter((it) => !this.placements[it.id]);
    const hideIcons = Boolean(q.hideIcons);

    const renderCard = (it, locked = false) => {
      if (hideIcons) {
        return `
          <div class="drag-item-card en-word-only-card" ${locked ? 'data-locked="1"' : `data-en-drag="${it.id}"`}>
            <span class="en-word-text">${wrapEnglishWordsHtml(it.label)}</span>
            ${
              locked
                ? ''
                : `<button type="button" class="en-word-tts-btn" data-en-say="${escapeHtml(it.label)}" aria-label="Read ${escapeHtml(it.label)}">🔊</button>`
            }
          </div>`;
      }
      return `
        <div class="drag-item-card" ${locked ? 'data-locked="1"' : `data-en-drag="${it.id}"`}>
          ${renderItemSvg(it.svg)}
          <span class="item-en">${wrapEnglishWordsHtml(it.label)}</span>
        </div>`;
    };

    this.stageEl.innerHTML = `
      ${this.audioHeaderHtml(q)}
      <div class="quest-card-panel">
        <div class="drop-bin-header"><span>Words (${unplaced.length})</span></div>
        <div class="drop-bin-items ${hideIcons ? 'en-word-pool' : ''}">
          ${unplaced.map((it) => renderCard(it, false)).join('')}
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(${Math.min(4, q.bins.length)}, minmax(0, 1fr));gap:14px;">
        ${q.bins
          .map((b) => {
            const here = q.items.filter((it) => this.placements[it.id] === b.id);
            return `
              <div class="drop-bin en-sort-bin" data-en-bin="${b.id}">
                <div class="drop-bin-header">
                  <span style="font-size:1.1rem;font-weight:900;">${escapeHtml(b.label)}</span>
                  <span class="zone-pill">${here.length}</span>
                </div>
                <div class="drop-bin-items">
                  ${here.map((it) => renderCard(it, true)).join('')}
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;

    this.bindListenBtn();
    this.stageEl.querySelectorAll('[data-en-say]').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => e.stopPropagation());
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        playVoice(null, btn.getAttribute('data-en-say'), 'en-US', this.getSettings().sfxEnabled);
      });
    });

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
  // 4. Room Preposition Placement
  // --------------------------------------------------------------------------
  renderRoomPlace(q) {
    const unplaced = q.items.filter((it) => !this.placements[it.id]);

    this.stageEl.innerHTML = `
      ${this.audioHeaderHtml(q)}
      <div class="quest-card-panel" style="display:grid;grid-template-columns:190px 1fr;gap:16px;align-items:stretch;">
        <div style="display:flex;flex-direction:column;gap:8px;">
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            ${unplaced
              .map(
                (it) => `
                <div class="drag-item-card" data-room-drag="${it.id}">
                  ${renderItemSvg(it.svg)}
                  <span class="item-en">${escapeHtml(it.label)}</span>
                </div>`
              )
              .join('')}
            ${unplaced.length === 0 ? '<div style="color:#00e676;font-weight:900;padding:8px;">✓ Done!</div>' : ''}
          </div>
        </div>

        <div style="position:relative;min-height:270px;border-radius:16px;background:linear-gradient(180deg,#1a3363 0%,#14284e 70%,#263c66 70%,#1b2c4d 100%);border:2px solid rgba(128,216,255,0.45);overflow:hidden;">
          <svg viewBox="0 0 600 280" width="100%" height="100%" style="position:absolute;inset:0;pointer-events:none;">
            <rect x="40" y="52" width="150" height="10" rx="4" fill="#ffb74d"/>
            <text x="115" y="44" text-anchor="middle" fill="#ffe082" font-size="13" font-weight="800">SHELF</text>
            <rect x="45" y="135" width="165" height="14" rx="4" fill="#8d6e63"/>
            <rect x="58" y="149" width="12" height="95" fill="#6d4c41"/>
            <rect x="184" y="149" width="12" height="95" fill="#6d4c41"/>
            <text x="126" y="128" text-anchor="middle" fill="#ffe082" font-size="13" font-weight="800">DESK</text>
            <rect x="255" y="168" width="115" height="76" rx="10" fill="#26a69a" stroke="#80cbc4" stroke-width="3"/>
            <text x="312" y="212" text-anchor="middle" fill="#ffffff" font-size="14" font-weight="900">TOY BOX</text>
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
                  style="position:absolute;left:${z.x}%;top:${z.y}%;width:136px;min-height:86px;padding:6px;background:rgba(8,17,36,0.78);display:flex;flex-direction:column;align-items:center;justify-content:center;">
                  <span style="font-size:0.82rem;font-weight:900;color:#ffd54f;">${escapeHtml(z.label)}</span>
                  ${
                    placedItem
                      ? `<div style="width:36px;height:36px;">${renderItemSvg(placedItem.svg)}</div><small style="font-weight:800;color:#b9f6ca;">${escapeHtml(placedItem.label)}</small>`
                      : ''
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
  // 5. Morning Order & Choice & Fruit Plate
  // --------------------------------------------------------------------------
  renderOrderEn(q) {
    const cardMap = new Map(q.cards.map((c) => [c.id, c]));
    const pool = [...q.cards].reverse().filter((c) => !this.orderedIds.includes(c.id));

    this.stageEl.innerHTML = `
      ${this.audioHeaderHtml(q)}
      <div class="quest-card-panel">
        <div style="display:grid;grid-template-columns:repeat(4, 1fr);gap:10px;">
          ${q.cards
            .map((_, idx) => {
              const cid = this.orderedIds[idx];
              const card = cid ? cardMap.get(cid) : null;
              return `
                <div class="drop-bin" style="min-height:112px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;border-style:${card ? 'solid' : 'dashed'};">
                  <span class="zone-pill gold">${idx + 1}</span>
                  ${
                    card
                      ? `<div style="width:36px;height:36px;">${renderItemSvg(card.svg)}</div>
                         <strong style="font-size:0.95rem;text-align:center;">${escapeHtml(card.label.replace(/^\d+\.\s*/, ''))}</strong>
                         <button type="button" class="mini-tool-btn" data-rm-en-ord="${card.id}">✕</button>`
                      : ''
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
              <button type="button" class="drag-item-card" data-add-en-ord="${c.id}" style="min-width:148px;">
                ${renderItemSvg(c.svg)}
                <span class="item-en">${escapeHtml(c.label.replace(/^\d+\.\s*/, ''))}</span>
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
    if (Array.isArray(q.fillBlanks) && q.fillBlanks.length > 0) {
      const blanks = q.fillBlanks;
      if (!Array.isArray(this.fillValues) || this.fillValues.length !== blanks.length) {
        this.fillValues = blanks.map(() => '');
      }
      const fIdx = Math.max(0, Math.min(blanks.length - 1, this.fillBlankIdx));
      const cur = blanks[fIdx];
      const target = String(cur.word || '').toLowerCase().trim();
      const parts = String(q.fillTemplate || q.question || '').split('___');
      let sentHtml = '';
      for (let i = 0; i < parts.length; i++) {
        sentHtml += wrapEnglishWordsHtml(parts[i]);
        if (i < blanks.length) {
          const rawVal = String(this.fillValues[i] || '');
          const typed = this.kbdUpperCase ? rawVal.toUpperCase() : rawVal.toLowerCase();
          const len = String(blanks[i].word || '').length;
          const display = typed || '_'.repeat(Math.max(3, Math.min(10, len)));
          sentHtml += `<button type="button" class="en-fill-slot ${fIdx === i ? 'is-focused' : ''} ${this.fillErr && typed.toLowerCase() !== String(blanks[i].word || '').toLowerCase() ? 'is-err' : ''}" data-ef-slot="${i}">${escapeHtml(display)}</button>`;
        }
      }
      const rows = this.kbdUpperCase
        ? ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM']
        : ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
      const allFilled = blanks.every((_, i) => String(this.fillValues[i] || '').trim().length > 0);
      const hintLine =
        this.fillHintLevel >= 2
          ? `<div class="en-spell-syllable">Chunks: <strong>${escapeHtml(cur.syllables || target)}</strong> (${target.length} letters)</div>`
          : this.fillHintLevel === 1
          ? `<div class="en-spell-syllable">Starts with: <strong>${target[0].toLowerCase()}</strong> (${target.length} letters)</div>`
          : '';

      this.stageEl.innerHTML = `
        ${this.audioHeaderHtml(q)}
        <div class="quest-card-panel en-spell-board">
          <div class="en-fill-sentence">${sentHtml}</div>
          <div class="en-spell-clue-row">
            <div class="en-spell-clue">Blank ${fIdx + 1}/${blanks.length}: ${wrapEnglishWordsHtml(cur.clue || '')}</div>
            <div class="en-spell-clue-actions">
              <button type="button" id="btn-ef-hint" class="tool-btn">💡 Hint</button>
              <button type="button" id="btn-ef-clear" class="tool-btn">↺ Clear</button>
              <button type="button" id="btn-ef-check" class="tool-btn primary-fire-btn" ${allFilled ? '' : 'disabled'}>✓ Check</button>
            </div>
          </div>
          ${hintLine}
          ${this.fillFeedback ? `<div class="en-spell-fb ${this.fillErr ? 'is-err' : 'is-ok'}">${escapeHtml(this.fillFeedback)}</div>` : ''}
          <div class="en-qwerty-wrap">
            ${rows
              .map(
                (row, rIdx) => `
                <div class="en-qwerty-row">
                  ${rIdx === 2 ? `<button type="button" class="en-key-btn is-case ${this.kbdUpperCase ? 'active' : ''}" data-ef-key="CASE" title="切换大小写">${this.kbdUpperCase ? 'AB' : 'ab'}</button>` : ''}
                  ${Array.from(row)
                    .map((ch) => `<button type="button" class="en-key-btn" data-ef-key="${ch.toLowerCase()}">${ch}</button>`)
                    .join('')}
                  ${rIdx === 2 ? '<button type="button" class="en-key-btn is-del" data-ef-key="DEL">⌫</button><button type="button" class="en-key-btn is-go" data-ef-key="NEXT">↦</button>' : ''}
                </div>`
              )
              .join('')}
          </div>
        </div>
      `;

      this.bindListenBtn();

      if (this.onActiveSubQuestChange && cur) {
        this.onActiveSubQuestChange({
          quest: { ...q, _activeSpellWord: cur.word, _activeWordObj: cur, _activeWordIdx: fIdx },
          subContextText: `英语填空拼写第 ${fIdx + 1}/${blanks.length} 空，提示：“${cur.clue || ''}”（${target.length} 个字母）`,
          standardAnswer: blanks.map((b, bi) => `空${bi + 1}: ${b.word}（${b.syllables || b.word}）`).join('；'),
          anchorSelector: '.en-fill-sentence'
        });
      }

      const checkAll = () => {
        if (this.solvedTriggered) return;
        const ok = blanks.every(
          (b, i) => String(this.fillValues[i] || '').toLowerCase().trim() === String(b.word || '').toLowerCase().trim()
        );
        if (ok) {
          this.fillErr = false;
          this.fillFeedback = `✓ Awesome! ${blanks.map((b) => String(b.word || '').toLowerCase()).join(' / ')}`;
          playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
          this.render();
          this.scheduleAutoCheck(false);
        } else {
          this.fillWrongAttempts += 1;
          this.fillErr = true;
          if (this.fillWrongAttempts >= 2) this.fillHintLevel = 2;
          else if (this.fillWrongAttempts >= 1) this.fillHintLevel = Math.max(this.fillHintLevel, 1);
          this.fillFeedback = 'Check the spelling of each blank and press Check again!';
          playSfx('sfx_bounce.mp3', this.getSettings().sfxEnabled);
          this.render();
          if (this.onWrongAttempt) this.onWrongAttempt(`English fill miss: ${this.fillValues.join('/')}`);
        }
      };

      const handleFillKey = (key) => {
        if (this.solvedTriggered) return;
        if (key === 'CASE') {
          this.kbdUpperCase = !this.kbdUpperCase;
          playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
          this.render();
          return;
        }
        const curVal = String(this.fillValues[fIdx] || '');
        if (key === 'DEL') {
          this.fillValues[fIdx] = curVal.slice(0, -1);
          this.fillErr = false;
          this.fillFeedback = '';
          this.render();
          return;
        }
        if (key === 'NEXT') {
          if (blanks.length > 1) {
            this.fillBlankIdx = (fIdx + 1) % blanks.length;
            this.render();
          } else if (allFilled) {
            checkAll();
          }
          return;
        }
        if (/^[a-z]$/.test(key) && curVal.length < Math.max(12, target.length + 2)) {
          this.fillValues[fIdx] = curVal + key;
          this.fillErr = false;
          this.fillFeedback = '';
          playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
          if (this.fillValues[fIdx].length === target.length && blanks.length > 1) {
            const nextEmpty = this.fillValues.findIndex((v, i) => i !== fIdx && !String(v || '').trim());
            if (nextEmpty >= 0) this.fillBlankIdx = nextEmpty;
          }
          this.render();
        }
      };

      this.stageEl.querySelectorAll('[data-ef-slot]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.fillBlankIdx = Number(btn.getAttribute('data-ef-slot'));
          this.render();
        });
      });
      this.stageEl.querySelectorAll('[data-ef-key]').forEach((btn) => {
        btn.addEventListener('click', () => handleFillKey(btn.getAttribute('data-ef-key')));
      });
      document.getElementById('btn-ef-hint')?.addEventListener('click', () => {
        this.fillHintLevel = Math.min(2, this.fillHintLevel + 1);
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
      });
      document.getElementById('btn-ef-clear')?.addEventListener('click', () => {
        this.fillValues[fIdx] = '';
        this.fillErr = false;
        this.fillFeedback = '';
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
      });
      document.getElementById('btn-ef-check')?.addEventListener('click', checkAll);

      if (this.fillKeyHandler) document.removeEventListener('keydown', this.fillKeyHandler);
      this.fillKeyHandler = (e) => {
        if (!this.quest || this.quest.type !== 'choice_en' || !Array.isArray(this.quest.fillBlanks)) return;
        if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.key === 'Backspace') {
          e.preventDefault();
          handleFillKey('DEL');
        } else if (e.key === 'Enter') {
          e.preventDefault();
          if (blanks.every((_, i) => String(this.fillValues[i] || '').trim().length > 0)) checkAll();
          else handleFillKey('NEXT');
        } else if (e.key === 'Tab') {
          e.preventDefault();
          handleFillKey('NEXT');
        } else if (/^[a-zA-Z]$/.test(e.key)) {
          e.preventDefault();
          handleFillKey(e.key.toLowerCase());
        }
      };
      document.addEventListener('keydown', this.fillKeyHandler);
      return;
    }

    this.stageEl.innerHTML = `
      ${this.audioHeaderHtml(q)}
      <div class="quest-card-panel">
        <div style="font-size:1.58rem;font-weight:900;color:#ffd54f;margin-bottom:14px;line-height:1.4;">${wrapEnglishWordsHtml(q.question)}</div>
        <div class="choice-list">
          ${q.options
            .map(
              (opt) => `
              <button type="button" class="choice-option-btn ${this.choiceValue === opt.id ? 'selected' : ''}" data-en-opt="${opt.id}">
                <span class="zone-pill">${opt.id.toUpperCase()}</span>
                <span>${wrapEnglishWordsHtml(opt.text)}</span>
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
          <div style="display:grid;grid-template-columns:repeat(3, 1fr);gap:10px;">
            ${q.availableFruits
              .map(
                (f) => `
                <button type="button" class="drag-item-card" data-add-fruit="${f}">
                  ${renderItemSvg(f)}
                  <span class="item-en">${escapeHtml(f)}</span>
                  <span class="item-cn">×${this.plateCounts[f] || 0}</span>
                </button>`
              )
              .join('')}
          </div>
        </div>

        <div class="drop-bin" id="fruit-plate-target" style="border-radius:50%;min-height:240px;max-width:320px;margin:0 auto;width:100%;background:radial-gradient(circle,#fffef8 55%,#dce7f5 100%);border:6px solid #ffd54f;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:20px;">
          <div style="font-size:0.9rem;font-weight:900;color:#10254a;margin-bottom:8px;">🍽️ Fruit Plate</div>
          <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:6px;">
            ${
              plateItems.length === 0
                ? '<span style="color:#607d8b;font-weight:700;font-size:0.92rem;">Empty</span>'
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

  // --------------------------------------------------------------------------
  // 6. NEW v37: Spelling Challenge (clue + audio + letter boxes + QWERTY/kbd)
  // --------------------------------------------------------------------------
  renderSpellEn(q) {
    const words = Array.isArray(q.words) ? q.words : [];
    const cur = words[this.spellIdx] || words[0];
    if (!cur) return;
    const target = String(cur.word || '').toLowerCase().trim();
    const len = target.length;
    const rows = this.kbdUpperCase
      ? ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM']
      : ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
    const dotsHtml = words
      .map((_, i) => {
        const cls = this.spellSolved[i] ? 'is-done' : i === this.spellIdx ? 'is-active' : '';
        return `<span class="en-spell-dot ${cls}">${this.spellSolved[i] ? '✓' : i + 1}</span>`;
      })
      .join('');

    const boxesHtml = Array.from({ length: len })
      .map((_, i) => {
        const rawCh = this.spellTyped[i] || '';
        const ch = rawCh ? (this.kbdUpperCase ? rawCh.toUpperCase() : rawCh.toLowerCase()) : '';
        const isCursor = i === this.spellTyped.length && !this.spellSolved[this.spellIdx];
        const hintCh = this.spellHintLevel >= 1 && i === 0 && !ch ? target[0].toLowerCase() : '';
        const errCls = this.spellError && !this.spellSolved[this.spellIdx] ? 'is-err' : '';
        return `<span class="en-spell-box ${ch ? 'is-filled' : ''} ${isCursor ? 'is-cursor' : ''} ${errCls} ${this.spellSolved[this.spellIdx] ? 'is-ok' : ''}">${ch || (hintCh ? `<em class="en-spell-ghost">${hintCh}</em>` : '')}</span>`;
      })
      .join('');

    this.stageEl.innerHTML = `
      <div class="quest-card-panel en-hero-header">
        <div class="quest-prompt-en is-hero-question" style="margin:0;flex:1;">${wrapEnglishWordsHtml(q.promptEn)}</div>
        <div class="en-spell-dots">${dotsHtml}</div>
        <button type="button" id="btn-en-listen" class="tool-btn" style="flex-shrink:0;">🔊 Listen</button>
      </div>

      <div class="quest-card-panel en-spell-board">
        <div class="en-spell-clue-row">
          <div class="en-spell-clue">“${wrapEnglishWordsHtml(cur.clue)}”</div>
          <div class="en-spell-clue-actions">
            <button type="button" id="btn-spell-word-audio" class="tool-btn">🔊 Word</button>
            <button type="button" id="btn-spell-hint" class="tool-btn">💡 Hint</button>
            <button type="button" id="btn-spell-clear" class="tool-btn">↺ Clear</button>
          </div>
        </div>

        ${
          this.spellHintLevel >= 2
            ? `<div class="en-spell-syllable">Chunks: <strong>${escapeHtml(cur.syllables || target)}</strong></div>`
            : this.spellHintLevel === 1
            ? `<div class="en-spell-syllable">Starts with: <strong>${target[0].toLowerCase()}</strong> (${len} letters)</div>`
            : ''
        }

        <div class="en-spell-boxes">${boxesHtml}</div>

        ${this.spellFeedback ? `<div class="en-spell-fb ${this.spellSolved[this.spellIdx] ? 'is-ok' : 'is-err'}">${escapeHtml(this.spellFeedback)}</div>` : ''}

        <div class="en-qwerty-wrap">
          ${rows
            .map(
              (row, rIdx) => `
              <div class="en-qwerty-row">
                ${rIdx === 2 ? `<button type="button" class="en-key-btn is-case ${this.kbdUpperCase ? 'active' : ''}" data-spell-key="CASE" title="切换大小写">${this.kbdUpperCase ? 'AB' : 'ab'}</button>` : ''}
                ${Array.from(row)
                  .map((ch) => `<button type="button" class="en-key-btn" data-spell-key="${ch.toLowerCase()}">${ch}</button>`)
                  .join('')}
                ${rIdx === 2 ? '<button type="button" class="en-key-btn is-del" data-spell-key="DEL">⌫</button><button type="button" class="en-key-btn is-go" data-spell-key="CHECK">✓</button>' : ''}
              </div>`
            )
            .join('')}
        </div>
      </div>
    `;

    this.bindListenBtn();
    document.getElementById('btn-spell-word-audio')?.addEventListener('click', () => {
      playVoice(null, cur.word, 'en-US', this.getSettings().sfxEnabled);
    });
    document.getElementById('btn-spell-hint')?.addEventListener('click', () => {
      this.spellHintLevel = Math.min(2, this.spellHintLevel + 1);
      playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
      this.render();
    });
    document.getElementById('btn-spell-clear')?.addEventListener('click', () => {
      if (this.solvedTriggered || this.spellSolved[this.spellIdx]) return;
      this.spellTyped = '';
      this.spellError = false;
      this.spellFeedback = '';
      playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
      this.render();
    });

    const handleSpellInput = (key) => {
      if (this.solvedTriggered || this.spellSolved[this.spellIdx]) return;
      if (key === 'CASE') {
        this.kbdUpperCase = !this.kbdUpperCase;
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
        return;
      }
      if (key === 'DEL') {
        this.spellTyped = this.spellTyped.slice(0, -1);
        this.spellError = false;
        this.spellFeedback = '';
        this.render();
        return;
      }
      if (key === 'CHECK') {
        if (!this.spellTyped) return;
        if (this.spellTyped.toLowerCase() === target) {
          this.spellSolved[this.spellIdx] = true;
          this.spellError = false;
          this.spellFeedback = `✓ ${String(cur.word || '').toLowerCase()}!`;
          playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
          const allDone = this.spellSolved.every(Boolean);
          this.render();
          if (allDone) {
            this.scheduleAutoCheck(false);
          } else {
            this.spellAdvanceTimer = window.setTimeout(() => {
              this.spellAdvanceTimer = null;
              const nextIdx = this.spellSolved.findIndex((ok) => !ok);
              if (nextIdx >= 0) {
                this.spellIdx = nextIdx;
                this.spellTyped = '';
                this.spellWrongAttempts = 0;
                this.spellHintLevel = 0;
                this.spellError = false;
                this.spellFeedback = '';
                this.render();
                const nw = words[nextIdx];
                if (nw) playVoice(null, `${nw.word}. ${nw.clue}`, 'en-US', this.getSettings().sfxEnabled);
              }
            }, 520);
          }
        } else {
          this.spellWrongAttempts += 1;
          this.spellError = true;
          if (this.spellWrongAttempts >= 2) this.spellHintLevel = 2;
          else if (this.spellWrongAttempts >= 1) this.spellHintLevel = Math.max(this.spellHintLevel, 1);
          this.spellFeedback = 'Check the letters and press ⌫ to fix!';
          playSfx('sfx_bounce.mp3', this.getSettings().sfxEnabled);
          this.render();
          if (this.onWrongAttempt) this.onWrongAttempt(`Spelling miss: ${cur.word}`);
        }
        return;
      }
      if (/^[a-z]$/.test(key) && this.spellTyped.length < len) {
        this.spellTyped += key;
        this.spellError = false;
        this.spellFeedback = '';
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
        if (this.spellTyped.length === len) {
          handleSpellInput('CHECK');
        }
      }
    };

    this.stageEl.querySelectorAll('[data-spell-key]').forEach((btn) => {
      btn.addEventListener('click', () => handleSpellInput(btn.getAttribute('data-spell-key')));
    });

    if (this.onActiveSubQuestChange && cur) {
      this.onActiveSubQuestChange({
        quest: { ...q, _activeSpellWord: cur.word, _activeWordObj: cur, _activeWordIdx: this.spellIdx },
        subContextText: `英语拼写第 ${this.spellIdx + 1}/${words.length} 词，释义：“${cur.clue}”（${len} 个字母）`,
        standardAnswer: `${cur.word}（${cur.syllables || cur.word}）`,
        anchorSelector: '.en-spell-clue'
      });
    }

    if (this.spellKeyHandler) document.removeEventListener('keydown', this.spellKeyHandler);
    this.spellKeyHandler = (e) => {
      if (!this.quest || this.quest.type !== 'spell_en') return;
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Backspace') {
        e.preventDefault();
        handleSpellInput('DEL');
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handleSpellInput('CHECK');
      } else if (/^[a-zA-Z]$/.test(e.key)) {
        e.preventDefault();
        handleSpellInput(e.key.toLowerCase());
      }
    };
    document.addEventListener('keydown', this.spellKeyHandler);
  }

  // --------------------------------------------------------------------------
  // 7. NEW v37: Autonomous English Sentence Speaking (IAT en_us + AI check)
  // --------------------------------------------------------------------------
  renderSpeakSentenceEn(q) {
    const words = Array.isArray(q.targetWords) ? q.targetWords : [];
    const needCnt = Number(q.minRequiredWords || 2);
    const liveCombined = this.speakRecording ? (this.speakLiveText || this.speakTranscript) : this.speakTranscript;
    const res = this.speakResult;

    this.stageEl.innerHTML = `
      ${this.audioHeaderHtml(q)}
      <div class="quest-card-panel en-speak-board">
        <div class="cn-word-chips-box">
          <span class="cn-word-box-lbl">Use ${needCnt}+ words:</span>
          <div class="cn-word-chips-row">
            ${words
              .map((w) => {
                const hit = matchEnglishTargetWord(liveCombined, w) || (res && Array.isArray(res.usedWords) && res.usedWords.some((u) => String(u).toLowerCase() === w.toLowerCase()));
                return `<span class="cn-static-word ${hit ? 'is-hit' : ''}" data-en-target-word="${escapeHtml(w)}">${hit ? '✅ ' : ''}${wrapEnglishWordsHtml(w)}</span>`;
              })
              .join('')}
          </div>
        </div>

        <div class="cn-oral-actions">
          <button type="button" id="btn-en-speak-rec" class="tool-btn primary-fire-btn cn-big-action ${this.speakRecording ? 'is-live-rec' : ''}" ${this.speakBusy ? 'disabled' : ''}>
            ${this.speakRecording ? '⏹ Stop Speaking' : '🎙️ Speak a Sentence'}
          </button>
          ${!this.speakRecording && this.speakAudioUrl ? '<button type="button" id="btn-en-speak-play" class="tool-btn cn-sub-action">▶️ Replay</button>' : ''}
          ${this.speakAttempts >= 1 ? '<button type="button" id="btn-en-speak-ex" class="tool-btn cn-sub-action">🔊 Example</button>' : ''}
          <button type="button" id="btn-en-speak-eval" class="tool-btn primary-fire-btn cn-sub-action" ${this.speakBusy || this.speakRecording ? 'disabled' : ''}>
            ${this.speakBusy ? 'Checking…' : '✨ Check Sentence'}
          </button>
          ${this.speakAttempts >= 2 && !this.speakDone ? '<button type="button" id="btn-en-speak-ok" class="tool-btn cn-sub-action" style="border-color:#00e676;color:#b9f6ca;">👨‍👩‍👦 Family OK</button>' : ''}
        </div>

        ${
          this.speakRecording
            ? `<div class="cn-live-caption" id="en-speak-live-box">
                <span class="cn-live-dot" aria-hidden="true"></span>
                <span id="en-speak-live-text">${this.speakLiveText ? escapeHtml(this.speakLiveText) : 'Listening in English…'}</span>
              </div>`
            : `<textarea id="en-speak-ta" class="ww-textarea en-speak-ta" rows="2" placeholder="Say your English sentence or type it here…">${escapeHtml(this.speakTranscript)}</textarea>`
        }

        ${this.speakStatus ? `<div class="en-speak-status">${escapeHtml(this.speakStatus)}</div>` : ''}

        ${
          res
            ? `<div class="cn-eval-card ${res.pass ? 'is-pass' : 'is-retry'}">
                <div class="cn-eval-head">
                  <strong>${res.pass ? '🎉 Awesome Sentence!' : '💪 Almost there!'}</strong>
                  <span class="cn-eval-score">${res.score} pts</span>
                </div>
                <p class="cn-eval-praise">${escapeHtml(res.praise || '')}</p>
                ${res.suggestion ? `<p class="cn-eval-tip">👉 ${escapeHtml(res.suggestion)}</p>` : ''}
              </div>`
            : ''
        }
      </div>
    `;

    this.bindListenBtn();
    const ta = document.getElementById('en-speak-ta');
    ta?.addEventListener('input', () => {
      this.speakTranscript = ta.value;
      this.stageEl.querySelectorAll('[data-en-target-word]').forEach((el) => {
        const w = el.getAttribute('data-en-target-word') || '';
        const hit = matchEnglishTargetWord(ta.value, w);
        el.classList.toggle('is-hit', hit);
        el.textContent = `${hit ? '✅ ' : ''}${w}`;
      });
    });

    document.getElementById('btn-en-speak-play')?.addEventListener('click', () => {
      if (this.speakAudioUrl) new Audio(this.speakAudioUrl).play().catch(() => {});
    });

    document.getElementById('btn-en-speak-ex')?.addEventListener('click', () => {
      playVoice(null, q.sampleSentence, 'en-US', this.getSettings().sfxEnabled);
    });

    const runEval = async () => {
      const curTa = document.getElementById('en-speak-ta');
      const txt = (curTa ? curTa.value : this.speakTranscript).trim();
      this.speakTranscript = txt;
      this.speakBusy = true;
      this.speakStatus = '';
      this.render();

      const evalRes = await evaluateEnglishSpeechWithAI({
        promptEn: q.promptEn,
        targetWords: words,
        minRequiredWords: needCnt,
        minWordCount: Number(q.minWordCount || 5),
        sampleSentence: q.sampleSentence || '',
        transcript: txt,
        settings: this.getSettings()
      });
      this.speakBusy = false;
      this.speakAttempts += 1;
      this.speakResult = evalRes;
      if (evalRes.pass) {
        this.speakDone = true;
        playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
        this.render();
        this.scheduleAutoCheck(false);
      } else {
        playSfx('sfx_bounce.mp3', this.getSettings().sfxEnabled);
        this.render();
        if (this.onWrongAttempt) this.onWrongAttempt(evalRes.suggestion || 'Sentence needs more detail');
      }
    };

    document.getElementById('btn-en-speak-eval')?.addEventListener('click', runEval);

    document.getElementById('btn-en-speak-ok')?.addEventListener('click', () => {
      this.speakDone = true;
      this.speakResult = {
        pass: true,
        score: 88,
        usedWords: words,
        praise: 'Great speaking effort! Verified by family.',
        suggestion: ''
      };
      playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
      this.render();
      this.scheduleAutoCheck(false);
    });

    document.getElementById('btn-en-speak-rec')?.addEventListener('click', async () => {
      if (this.speakRecording) {
        this.speakRecording = false;
        this.iseRecorder.stopStoryRecording();
        return;
      }
      stopVoice();
      this.speakRecording = true;
      this.speakLiveText = '';
      this.speakResult = null;
      this.speakStatus = 'Listening in English…';
      this.render();

      await this.iseRecorder.startStoryRecording({
        lang: 'en_us',
        settings: this.getSettings(),
        onStatus: (msg) => {
          this.speakStatus = msg;
          const el = this.stageEl.querySelector('.en-speak-status');
          if (el) el.textContent = msg;
        },
        onTranscript: (liveText) => {
          this.speakLiveText = liveText;
          const box = document.getElementById('en-speak-live-text');
          if (box) box.textContent = liveText || 'Listening in English…';
          this.stageEl.querySelectorAll('[data-en-target-word]').forEach((el) => {
            const w = el.getAttribute('data-en-target-word') || '';
            const hit = matchEnglishTargetWord(liveText, w);
            el.classList.toggle('is-hit', hit);
            el.textContent = `${hit ? '✅ ' : ''}${w}`;
          });
        },
        onComplete: (info) => {
          this.speakRecording = false;
          this.speakLiveText = '';
          if (info.audioUrl) this.speakAudioUrl = info.audioUrl;
          const piece = String(info.transcript || '').trim();
          if (!piece) {
            this.speakStatus = info.error || 'No speech caught — try again or type your sentence.';
            this.render();
            return;
          }
          this.speakTranscript = piece;
          this.speakStatus = '';
          runEval();
        }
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
        if (e.target && e.target.closest('[data-en-say]')) return;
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
      if (allMatched) return { ok: true, message: '⚡ All matched!' };
      return {
        ok: false,
        wrongAnswer: 'Mismatched pairs',
        message: 'Check the pairs again!'
      };
    }

    if (q.type === 'ise_en') {
      const pass = this.getSettings().passScore || 70;
      if (this.iseResult && this.iseResult.totalScore >= pass) {
        return { ok: true, message: `⚡ Great reading! ${this.iseResult.totalScore}/100` };
      }
      return {
        ok: false,
        wrongAnswer: 'Speech below pass score',
        message: `Speak aloud to reach ${pass}+!`
      };
    }

    if (q.type === 'bin_sort' || q.type === 'room_place') {
      const allPlaced = q.items.every((it) => this.placements[it.id] === it.target);
      if (allPlaced) return { ok: true, message: '⚡ All sorted!' };
      return {
        ok: false,
        wrongAnswer: `Placed ${Object.keys(this.placements).length}/${q.items.length}`,
        message: 'Sort every card into the right group!'
      };
    }

    if (q.type === 'order_en') {
      const ok =
        this.orderedIds.length === q.correctOrder.length &&
        q.correctOrder.every((id, i) => this.orderedIds[i] === id);
      if (ok) return { ok: true, message: '⚡ Correct order!' };
      return { ok: false, wrongAnswer: this.orderedIds.join(','), message: 'Check the sequence again!' };
    }

    if (q.type === 'choice_en') {
      if (Array.isArray(q.fillBlanks) && q.fillBlanks.length > 0) {
        const allOk = q.fillBlanks.every(
          (b, i) => String(this.fillValues[i] || '').toLowerCase().trim() === String(b.word || '').toLowerCase().trim()
        );
        if (allOk) return { ok: true, message: '⚡ Perfect spelling!' };
        return {
          ok: false,
          wrongAnswer: `fill=${this.fillValues.join('/')}`,
          message: 'Check the spelling of each blank!'
        };
      }
      if (this.choiceValue === q.answer) return { ok: true, message: '⚡ Spot on!' };
      return { ok: false, wrongAnswer: this.choiceValue || 'none', message: 'Try another answer!' };
    }

    if (q.type === 'fruit_plate') {
      const allFruits = q.availableFruits;
      const exact = allFruits.every((f) => (this.plateCounts[f] || 0) === (q.order[f] || 0));
      if (exact) return { ok: true, message: '⚡ Fruit order ready!' };
      return {
        ok: false,
        wrongAnswer: JSON.stringify(this.plateCounts),
        message: 'Check the fruit count!'
      };
    }

    if (q.type === 'spell_en') {
      const words = Array.isArray(q.words) ? q.words : [];
      if (words.length > 0 && this.spellSolved.length === words.length && this.spellSolved.every(Boolean)) {
        return { ok: true, message: '⚡ Spelling master!' };
      }
      return {
        ok: false,
        wrongAnswer: `Spell ${this.spellSolved.filter(Boolean).length}/${words.length}`,
        message: 'Spell all words to pass!'
      };
    }

    if (q.type === 'speak_sentence_en') {
      if (this.speakDone) return { ok: true, message: this.speakResult?.praise || '⚡ Awesome English sentence!' };
      return {
        ok: false,
        wrongAnswer: 'Sentence not passed',
        message: 'Say a full sentence with the target words!'
      };
    }

    if (q.type === 'en_reading') {
      const subs = Array.isArray(q.subQuestions) ? q.subQuestions : [];
      const doneAll = subs.length > 0 && subs.every((_, i) => this.enReadDone[i] || this.enReadLocked[i]);
      if (doneAll) {
        const hadLocked = this.enReadLocked.some(Boolean);
        return {
          ok: true,
          hadLocked,
          message: hadLocked ? 'Reading finished! Missed items saved for retry.' : '⚡ Reading master! Every question nailed!'
        };
      }
      return {
        ok: false,
        wrongAnswer: `Reading ${this.enReadDone.filter(Boolean).length}/${subs.length}`,
        message: 'Answer all 3 questions about the passage!'
      };
    }

    return { ok: false, message: 'Try again!' };
  }

  // --------------------------------------------------------------------------
  // v47: Pure English Short Reading Comprehension (zero Chinese, tap-to-lookup)
  // --------------------------------------------------------------------------
  renderEnReading(q) {
    const subs = Array.isArray(q.subQuestions) ? q.subQuestions : [];
    if (this.enReadDone.length !== subs.length) {
      this.enReadDone = subs.map(() => false);
      this.enReadWrongCounts = subs.map(() => 0);
      this.enReadLocked = subs.map(() => false);
    }
    const idx = Math.max(0, Math.min(subs.length - 1, this.enReadSubIdx || 0));
    this.enReadSubIdx = idx;
    const cur = subs[idx] || {};
    const curDone = Boolean(this.enReadDone[idx]);
    const curLocked = Boolean(this.enReadLocked[idx]);
    const curWrongs = Number(this.enReadWrongCounts[idx] || 0);

    const dotsHtml = subs
      .map((_, i) => {
        const st = this.enReadDone[i] ? 'is-done' : this.enReadLocked[i] ? 'is-locked' : i === idx ? 'is-cur' : '';
        return `<button type="button" class="en-read-dot ${st}" data-enr-jump="${i}">${i + 1}</button>`;
      })
      .join('');

    let bodyHtml = '';
    if (cur.kind === 'choice') {
      bodyHtml = `
        <div class="choice-list en-read-choices">
          ${(cur.options || [])
            .map(
              (opt) => `
              <div role="button" tabindex="0" class="choice-option-btn en-read-opt ${curDone || curLocked ? 'is-disabled' : ''}" data-enr-opt="${opt.id}" ${curDone || curLocked ? 'aria-disabled="true"' : ''}>
                <span class="zone-pill">${String(opt.id).toUpperCase()}</span>
                <span class="en-read-opt-text">${wrapEnglishWordsHtml(opt.text)}</span>
              </div>`
            )
            .join('')}
        </div>
      `;
    } else {
      bodyHtml = `
        <div class="en-read-fill-wrap">
          <div class="en-read-choices-row">
            ${(cur.choices || [])
              .map(
                (ch) => `<button type="button" class="en-read-chip" data-enr-chip="${escapeHtml(ch)}" ${curDone || curLocked ? 'disabled' : ''}>${escapeHtml(ch)}</button>`
              )
              .join('')}
          </div>
          <div class="en-read-input-row">
            <input type="text" id="en-read-fill-input" class="en-read-input" placeholder="Tap a word or type..." value="${escapeHtml(this.enReadFillVal)}" ${curDone || curLocked ? 'disabled' : ''} />
            <button type="button" id="btn-enr-check-fill" class="tool-btn primary-fire-btn" ${curDone || curLocked ? 'disabled' : ''}>Check ✓</button>
          </div>
        </div>
      `;
    }

    this.stageEl.innerHTML = `
      <div class="quest-card-panel en-reading-layout">
        <div class="en-reading-passage-col">
          <div class="en-reading-head">
            <span class="zone-pill gold">📖 English Reading</span>
            ${q._retestTag ? `<span class="retest-pill">${escapeHtml(q._retestTag)}</span>` : ''}
            <button type="button" id="btn-enr-listen" class="tool-btn" style="margin-left:auto;min-height:36px;">🔊 Read Aloud</button>
          </div>
          <h3 class="en-reading-title">${wrapEnglishWordsHtml(q.passageTitle || q.title || '')}</h3>
          <div class="en-reading-paragraphs">
            ${(q.paragraphs || []).map((p, pi) => {
              const sents = String(p || '').match(/[^.!?]+[.!?]?/g) || [String(p || '')];
              return `<p>${sents
                .map((s, si) => {
                  const clean = s.trim();
                  if (!clean) return '';
                  return `<span class="en-passage-sent" data-en-sent="${pi}_${si}">${wrapEnglishWordsHtml(clean)}</span>`;
                })
                .filter(Boolean)
                .join(' ')}</p>`;
            }).join('')}
          </div>
        </div>

        <div class="en-reading-q-col">
          <div class="en-reading-dots-row">
            <span style="font-size:0.86rem;font-weight:800;color:#80d8ff;">Questions</span>
            <div class="en-read-dots">${dotsHtml}</div>
          </div>
          <div class="en-reading-q-prompt">${wrapEnglishWordsHtml(cur.prompt || '')}</div>
          ${bodyHtml}
          ${
            curLocked
              ? `<div class="en-read-explain-box">💡 Answer: <strong>${escapeHtml(cur.kind === 'fill' ? cur.answer : String(cur.answer || '').toUpperCase())}</strong> · ${escapeHtml(cur.explanation || '')}</div>`
              : this.enReadFeedback
              ? `<div class="en-read-feedback ${curDone ? 'ok' : 'err'}">${escapeHtml(this.enReadFeedback)}</div>`
              : curWrongs === 1
              ? `<div class="en-read-feedback err">Try once more! Tap words in the story for help.</div>`
              : ''
          }
          ${
            (curDone || curLocked) && idx < subs.length - 1
              ? `<button type="button" id="btn-enr-next" class="tool-btn primary-fire-btn" style="margin-top:10px;width:100%;">Next Question ▶</button>`
              : ''
          }
        </div>
      </div>
    `;

    if (this.onActiveSubQuestChange) {
      this.onActiveSubQuestChange({
        quest: { ...q, _activeEnReadSub: cur, _activeEnReadIdx: idx },
        subContextText: `英文阅读第 ${idx + 1}/${subs.length} 小题：${cur.prompt || ''}`,
        standardAnswer:
          cur.kind === 'fill'
            ? String(cur.answer || '')
            : `${String(cur.answer || '').toUpperCase()}（${cur.explanation || ''}）`,
        anchorSelector: '.en-reading-q-prompt'
      });
    }

    const advanceOrFinish = () => {
      const nextTodo = subs.findIndex((_, i) => !this.enReadDone[i] && !this.enReadLocked[i]);
      if (nextTodo < 0) {
        this.scheduleAutoCheck(false);
      } else {
        this.enReadSubIdx = nextTodo;
        this.enReadFillVal = '';
        this.render();
      }
    };

    const handleSubAnswer = (ok, wrongDetail) => {
      if (ok) {
        this.enReadDone[idx] = true;
        this.enReadFeedback = `✅ Great! ${cur.explanation || ''}`;
        playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
        this.render();
        const allDone = subs.every((_, i) => this.enReadDone[i] || this.enReadLocked[i]);
        if (allDone) {
          this.scheduleAutoCheck(false);
        } else {
          window.setTimeout(() => {
            if (this.quest && this.quest.id === q.id && this.enReadSubIdx === idx) advanceOrFinish();
          }, 680);
        }
      } else {
        this.enReadWrongCounts[idx] = (this.enReadWrongCounts[idx] || 0) + 1;
        playSfx('sfx_bounce.mp3', this.getSettings().sfxEnabled);
        if (this.enReadWrongCounts[idx] >= 2) {
          this.enReadLocked[idx] = true;
          this.enReadFeedback = '';
          if (this.onSubTwoStrikes) this.onSubTwoStrikes(q, wrongDetail);
          if (this.onWrongAttempt) this.onWrongAttempt(wrongDetail);
          this.render();
          const allDone = subs.every((_, i) => this.enReadDone[i] || this.enReadLocked[i]);
          if (allDone) this.scheduleAutoCheck(false);
        } else {
          this.enReadFeedback = 'Almost! Check the story again (1 try left).';
          if (this.onWrongAttempt) this.onWrongAttempt(wrongDetail);
          this.render();
        }
      }
    };

    document.getElementById('btn-enr-listen')?.addEventListener('click', () => {
      playVoice(null, (q.paragraphs || []).join(' '), 'en-US', this.getSettings().sfxEnabled);
    });
    this.stageEl.querySelectorAll('[data-enr-jump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.enReadSubIdx = parseInt(btn.getAttribute('data-enr-jump'), 10);
        this.enReadFeedback = '';
        this.enReadFillVal = '';
        this.render();
      });
    });
    this.stageEl.querySelectorAll('[data-enr-opt]').forEach((btn) => {
      const fire = () => {
        if (btn.getAttribute('aria-disabled') === 'true') return;
        const picked = btn.getAttribute('data-enr-opt');
        handleSubAnswer(picked === cur.answer, `reading_q${idx + 1}=${picked}`);
      };
      btn.addEventListener('click', (e) => {
        if (e.target.closest('.en-tap-word')) return;
        fire();
      });
      btn.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          fire();
        }
      });
    });
    this.stageEl.querySelectorAll('[data-enr-chip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.enReadFillVal = btn.getAttribute('data-enr-chip') || '';
        const inp = document.getElementById('en-read-fill-input');
        if (inp) inp.value = this.enReadFillVal;
      });
    });
    document.getElementById('en-read-fill-input')?.addEventListener('input', (e) => {
      this.enReadFillVal = e.target.value || '';
    });
    document.getElementById('btn-enr-check-fill')?.addEventListener('click', () => {
      const val = String(this.enReadFillVal || '').trim().toLowerCase();
      if (!val) return;
      const accepts = (Array.isArray(cur.accept) ? cur.accept : [cur.answer]).map((a) => String(a || '').trim().toLowerCase());
      handleSubAnswer(accepts.includes(val), `reading_fill_q${idx + 1}=${val}`);
    });
    document.getElementById('btn-enr-next')?.addEventListener('click', () => {
      this.enReadFeedback = '';
      advanceOrFinish();
    });
  }

  // ==========================================================================
  // PRE-FLIGHT TAKEOFF UNLOCK MODAL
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
    let step = 1;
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
        const hideIcons = Boolean(item.listenDrag.hideIcons);
        const mkCard = (it, locked = false) =>
          hideIcons
            ? `<div class="drag-item-card en-word-only-card" ${locked ? 'data-locked="1"' : `data-tk-drag="${it.id}"`}><span class="en-word-text">${escapeHtml(it.label)}</span></div>`
            : `<div class="drag-item-card" ${locked ? 'data-locked="1"' : `data-tk-drag="${it.id}"`}>${renderItemSvg(it.svg)}<span class="item-en">${escapeHtml(it.label)}</span></div>`;

        body.innerHTML = `
          <div class="quest-card-panel">
            <span class="zone-pill">1 / 2</span>
            <div class="quest-headline is-primary-question" style="margin-top:6px;">${escapeHtml(item.listenDrag.prompt)}</div>
          </div>
          <div style="display:flex;gap:12px;margin:12px 0;flex-wrap:wrap;">
            ${unplaced.map((it) => mkCard(it, false)).join('')}
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;">
            ${item.listenDrag.targets
              .map((t) => {
                const here = item.listenDrag.items.filter((x) => dragPlaced[x.id] === t.id);
                return `
                  <div class="drop-bin" data-tk-bin="${t.id}">
                    <div class="drop-bin-header"><span>${escapeHtml(t.label)}</span></div>
                    <div class="drop-bin-items">
                      ${here.map((h) => mkCard(h, true)).join('')}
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
            <span class="zone-pill gold">2 / 2</span>
            <div style="font-size:1.85rem;font-weight:900;color:#18ffff;padding:12px 24px;border-radius:14px;background:rgba(24,255,255,0.12);border:2px solid #18ffff;">
              “${escapeHtml(item.speech.iseText)}”
            </div>
            <button type="button" id="btn-tk-speak" class="tool-btn primary-fire-btn" style="min-width:220px;">
              🎙️ Speak Aloud
            </button>
            <div id="tk-ise-msg" style="font-weight:800;color:#ffd54f;">Pass: ${passScore}</div>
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
          speakBtn.textContent = '⏹ Stop';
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
              speakBtn.textContent = '🎙️ Speak Aloud';
              if (res.totalScore >= passScore) {
                if (msgEl) msgEl.textContent = `🚀 ${res.totalScore}! Takeoff!`;
                playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
                window.setTimeout(() => {
                  modal.classList.add('hidden');
                  onUnlocked();
                }, 420);
              } else {
                if (msgEl) msgEl.textContent = `${res.totalScore} / ${passScore}. ${item.speech.local_hint}`;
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
