// ============================================================================
// engine-chinese-quest.js — Chinese U7 & U1–U6 Comprehensive Quest Engine
// - ise_poem: iFlytek ISE Chinese Poem Recitation + Tricky Pinyin Highlights
// - order_cards: Story / Dictionary Lookup Sequence Drag & Tap Builder
// - splice_sentence: Word Block Sentence Pattern Splicer ("无论……还是……都……")
// - choice_card: Polyphones, Measure Words, Idioms, Rhetorical Qs & Fables
// ============================================================================

import { playVoice, playSfx } from './asset-manager.js';

export class ChineseQuestEngine {
  constructor({ stageEl, fx, iseRecorder, getSettings, onAutoPass, onWrongAttempt }) {
    this.stageEl = stageEl;
    this.fx = fx;
    this.iseRecorder = iseRecorder;
    this.getSettings = getSettings;
    this.onAutoPass = onAutoPass;
    this.onWrongAttempt = onWrongAttempt;

    this.quest = null;
    this.selectedChoice = null;
    this.orderedIds = [];
    this.iseScoreResult = null;
    this.isRecording = false;
  }

  destroy() {
    if (this.iseRecorder) this.iseRecorder.stop();
    this.isRecording = false;
  }

  loadQuest(quest) {
    this.destroy();
    this.quest = quest;
    this.selectedChoice = null;
    this.orderedIds = [];
    this.iseScoreResult = null;
    this.render();
  }

  render() {
    if (!this.quest) return;
    switch (this.quest.type) {
      case 'ise_poem':
        this.renderIsePoem(this.quest);
        break;
      case 'order_cards':
        this.renderOrderCards(this.quest);
        break;
      case 'splice_sentence':
        this.renderSpliceSentence(this.quest);
        break;
      case 'choice_card':
        this.renderChoiceCard(this.quest);
        break;
      default:
        this.stageEl.innerHTML = `<div class="quest-card-panel">Unknown Chinese quest: ${this.quest.type}</div>`;
    }
  }

  // --------------------------------------------------------------------------
  // 1. Sonic Icebreaker / Poem Recitation (iFlytek Chinese ISE)
  // --------------------------------------------------------------------------
  renderIsePoem(q) {
    const passScore = this.getSettings().passScore || 75;
    const highlightMap = new Map((q.highlights || []).map((h) => [h.char, h]));

    const formatLine = (line) =>
      Array.from(line)
        .map((ch) => {
          if (highlightMap.has(ch)) {
            const h = highlightMap.get(ch);
            return `<span style="display:inline-flex;flex-direction:column;align-items:center;margin:0 3px;padding:2px 6px;border-radius:8px;background:rgba(255,46,85,0.24);border:1.5px solid #ffd54f;">
              <small style="font-size:0.74rem;color:#ffea00;font-weight:900;line-height:1;">${h.pinyin}</small>
              <strong style="color:#fff;">${ch}</strong>
            </span>`;
          }
          return ch;
        })
        .join('');

    const res = this.iseScoreResult;
    const passed = res && res.totalScore >= passScore;

    this.stageEl.innerHTML = `
      <div class="quest-card-panel" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;">
        <div>
          <span class="zone-pill gold">ANCIENT EASTERN CODE · 讯飞声波破冰评测</span>
          <div class="quest-headline" style="margin-top:4px;">${q.title} <small style="color:#80d8ff;">(${q.author})</small></div>
        </div>
        <div style="display:flex;gap:10px;">
          <button type="button" id="btn-poem-model" class="tool-btn">🔊 听标准范读</button>
          <button type="button" id="btn-poem-rec" class="tool-btn primary-fire-btn">
            ${this.isRecording ? '⏹ 完成录音并评分' : '🎙️ 开始声波背诵'}
          </button>
        </div>
      </div>

      <div class="quest-card-panel" style="display:grid;grid-template-columns:1.2fr 1fr;gap:18px;align-items:center;">
        <div style="padding:14px 18px;border-radius:14px;background:rgba(8,18,38,0.78);border:1.5px solid rgba(128,216,255,0.35);text-align:center;">
          ${q.lines
            .map((line) => `<div style="font-size:1.38rem;font-weight:800;line-height:2.1;letter-spacing:0.06em;">${formatLine(line)}</div>`)
            .join('')}
        </div>

        <div style="display:flex;flex-direction:column;gap:12px;">
          <div style="padding:12px 14px;border-radius:12px;background:rgba(255,213,79,0.13);border:1.5px solid rgba(255,213,79,0.45);">
            <div style="font-size:0.78rem;font-weight:900;color:#ffd54f;margin-bottom:6px;">⚠️ 易错字音重点提示</div>
            ${(q.highlights || [])
              .map((h) => `<div style="font-size:0.88rem;margin-bottom:4px;"><strong>【${h.char} ${h.pinyin}】</strong>：${h.note}</div>`)
              .join('')}
          </div>

          <div id="poem-ise-status" style="padding:12px 14px;border-radius:12px;background:rgba(18,37,72,0.9);border:1.5px solid #29b6f6;font-weight:800;font-size:0.9rem;color:#80d8ff;">
            ${
              res
                ? `🎯 评测总分：<strong style="font-size:1.25rem;color:${passed ? '#00e676' : '#ff8a80'};">${res.totalScore}</strong> / 100 (过关线 ${passScore})<br/>
                   字音准确度：${res.phoneScore} · 流畅度：${res.fluencyScore} · 声波攻击力：⚡${res.sonicAttack} ${res.isMock ? '(Mock)' : ''}`
                : 'Tap "🎙️ 开始声波背诵" above to unleash your Sonic Beam!'
            }
          </div>
        </div>
      </div>
    `;

    document.getElementById('btn-poem-model')?.addEventListener('click', () => {
      playVoice(null, q.iseText, 'zh-CN', this.getSettings().sfxEnabled);
    });

    document.getElementById('btn-poem-rec')?.addEventListener('click', () => {
      const statusEl = document.getElementById('poem-ise-status');
      if (this.isRecording) {
        this.isRecording = false;
        this.iseRecorder.finishRecording((msg) => {
          if (statusEl) statusEl.textContent = msg;
        });
        return;
      }

      this.isRecording = true;
      this.render();
      this.iseRecorder.startEvaluation({
        text: q.iseText,
        lang: 'cn',
        category: 'read_chapter',
        settings: this.getSettings(),
        onStatus: (msg) => {
          const el = document.getElementById('poem-ise-status');
          if (el) el.textContent = msg;
        },
        onResult: (result) => {
          this.isRecording = false;
          this.iseScoreResult = result;
          this.render();
          const passLine = this.getSettings().passScore || 75;
          if (result.totalScore >= passLine) {
            playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
            if (this.onAutoPass) this.onAutoPass(result);
          } else {
            playSfx('sfx_bounce.mp3', this.getSettings().sfxEnabled);
            if (this.onWrongAttempt) this.onWrongAttempt(`Speech score ${result.totalScore} < ${passLine}`);
          }
        }
      });
    });
  }

  // --------------------------------------------------------------------------
  // 2. Story / Dictionary Sequence Ordering (Supports Tap & Pointer Drag)
  // --------------------------------------------------------------------------
  shuffledPool(items) {
    // Deterministic non-sorted display order so cards are never pre-solved
    const arr = [...items];
    if (arr.length >= 4) {
      return [arr[2], arr[0], arr[3], arr[1], ...arr.slice(4)];
    }
    return arr.reverse();
  }

  renderOrderCards(q) {
    const pool = this.shuffledPool(q.cards).filter((c) => !this.orderedIds.includes(c.id));
    const cardMap = new Map(q.cards.map((c) => [c.id, c]));

    this.stageEl.innerHTML = `
      <div class="quest-card-panel">
        <div class="quest-headline">${q.title}</div>
        <div class="quest-prompt-en">${q.promptEn}</div>
        <div class="quest-prompt-cn">${q.promptCn}</div>
      </div>

      <!-- Target Sequence Slots -->
      <div class="quest-card-panel">
        <div class="drop-bin-header">
          <span>⚡ TARGET SEQUENCE SLOTS (Tap or Drag cards in order 1 → ${q.cards.length})</span>
          <span class="zone-pill">${this.orderedIds.length} / ${q.cards.length}</span>
        </div>
        <div style="display:flex;flex-direction:column;gap:8px;">
          ${q.cards
            .map((_, idx) => {
              const placedId = this.orderedIds[idx];
              const placedCard = placedId ? cardMap.get(placedId) : null;
              return `
                <div class="drop-bin order-slot" data-slot-idx="${idx}" style="min-height:56px;padding:8px 14px;display:flex;align-items:center;justify-content:space-between;border-style:${placedCard ? 'solid' : 'dashed'};">
                  <div style="display:flex;align-items:center;gap:12px;">
                    <span class="zone-pill gold">STEP ${idx + 1}</span>
                    <strong style="font-size:1rem;color:${placedCard ? '#fff' : '#78909c'};">
                      ${placedCard ? placedCard.text : 'Tap or drag the next card here...'}
                    </strong>
                  </div>
                  ${
                    placedCard
                      ? `<button type="button" class="mini-tool-btn" data-remove-order="${placedCard.id}">✕ 移出</button>`
                      : ''
                  }
                </div>
              `;
            })
            .join('')}
        </div>
      </div>

      <!-- Unplaced Cards Pool -->
      <div class="quest-card-panel">
        <div class="drop-bin-header"><span>🃏 SCRAMBLED CARDS (Tap or Drag)</span></div>
        <div style="display:flex;flex-wrap:wrap;gap:10px;">
          ${pool
            .map(
              (c) =>
                `<button type="button" class="choice-option-btn draggable-seq-card" data-card-id="${c.id}" style="flex:1 1 240px;min-height:64px;">
                  <span>✦ ${c.text}</span>
                </button>`
            )
            .join('')}
        </div>
      </div>
    `;

    this.stageEl.querySelectorAll('[data-card-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cid = btn.getAttribute('data-card-id');
        if (!this.orderedIds.includes(cid)) {
          this.orderedIds.push(cid);
          playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
          this.render();
        }
      });
    });

    this.stageEl.querySelectorAll('[data-remove-order]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cid = btn.getAttribute('data-remove-order');
        this.orderedIds = this.orderedIds.filter((x) => x !== cid);
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
      });
    });
  }

  // --------------------------------------------------------------------------
  // 3. Sentence Pattern Splicing ("无论……还是……都……")
  // --------------------------------------------------------------------------
  renderSpliceSentence(q) {
    const blockMap = new Map(q.blocks.map((b) => [b.id, b]));
    const pool = this.shuffledPool(q.blocks).filter((b) => !this.orderedIds.includes(b.id));

    this.stageEl.innerHTML = `
      <div class="quest-card-panel">
        <div class="quest-headline">${q.title}</div>
        <div class="quest-prompt-en">${q.promptEn}</div>
        <div class="quest-prompt-cn">${q.promptCn}</div>
      </div>

      <div class="quest-card-panel">
        <div class="drop-bin-header">
          <span>📜 ASSEMBLED SENTENCE BEAM (Tap placed block to remove)</span>
        </div>
        <div class="drop-bin" style="min-height:84px;display:flex;flex-wrap:wrap;align-items:center;gap:8px;border-style:solid;border-color:#ffd54f;">
          ${
            this.orderedIds.length === 0
              ? '<span style="color:#90a4ae;font-size:0.95rem;">Tap the word blocks below in order to build the sentence...</span>'
              : this.orderedIds
                  .map(
                    (id) =>
                      `<button type="button" class="tool-btn primary-fire-btn" data-unpick-block="${id}" style="font-size:1.08rem;">${blockMap.get(id).text}</button>`
                  )
                  .join('')
          }
        </div>
      </div>

      <div class="quest-card-panel">
        <div class="drop-bin-header"><span>🧩 WORD BLOCKS</span></div>
        <div style="display:flex;flex-wrap:wrap;gap:10px;">
          ${pool
            .map(
              (b) =>
                `<button type="button" class="tool-btn" data-pick-block="${b.id}" style="min-height:58px;min-width:96px;font-size:1.08rem;">
                  ${b.text}
                </button>`
            )
            .join('')}
        </div>
      </div>
    `;

    this.stageEl.querySelectorAll('[data-pick-block]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.orderedIds.push(btn.getAttribute('data-pick-block'));
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
      });
    });

    this.stageEl.querySelectorAll('[data-unpick-block]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-unpick-block');
        this.orderedIds = this.orderedIds.filter((x) => x !== id);
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
      });
    });
  }

  // --------------------------------------------------------------------------
  // 4. High-Contrast Choice Cards
  // --------------------------------------------------------------------------
  renderChoiceCard(q) {
    this.stageEl.innerHTML = `
      <div class="quest-card-panel">
        <div class="quest-headline">${q.title}</div>
        <div class="quest-prompt-en">${q.promptEn}</div>
        <div class="quest-prompt-cn" style="font-size:1.18rem;margin-top:6px;">${q.promptCn}</div>
      </div>

      <div class="quest-card-panel">
        <div class="choice-list">
          ${q.options
            .map(
              (opt) =>
                `<button type="button" class="choice-option-btn ${this.selectedChoice === opt.id ? 'selected' : ''}" data-cn-choice="${opt.id}">
                  <span class="zone-pill ${this.selectedChoice === opt.id ? 'gold' : ''}">${opt.id.toUpperCase()}</span>
                  <span>${opt.text}</span>
                </button>`
            )
            .join('')}
        </div>
      </div>
    `;

    this.stageEl.querySelectorAll('[data-cn-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedChoice = btn.getAttribute('data-cn-choice');
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
      });
    });
  }

  // --------------------------------------------------------------------------
  // Validation
  // --------------------------------------------------------------------------
  validate() {
    const q = this.quest;
    if (!q) return { ok: false, message: 'No quest loaded.' };

    if (q.type === 'ise_poem') {
      const passScore = this.getSettings().passScore || 75;
      if (this.iseScoreResult && this.iseScoreResult.totalScore >= passScore) {
        return {
          ok: true,
          isPoemIce: true,
          message: `⚡ Sonic Ice Shattered! Score ${this.iseScoreResult.totalScore}/100!`
        };
      }
      return {
        ok: false,
        wrongAnswer: this.iseScoreResult ? `ISE score ${this.iseScoreResult.totalScore}` : 'Not recited yet',
        message: `Tap "🎙️ 开始声波背诵" and score at least ${passScore} pts to break the ice seal!`
      };
    }

    if (q.type === 'order_cards') {
      const exact =
        this.orderedIds.length === q.correctOrder.length &&
        q.correctOrder.every((id, idx) => this.orderedIds[idx] === id);
      if (exact) {
        return { ok: true, message: '⚡ Sequence Restored in Exact Textbook Order!' };
      }
      return {
        ok: false,
        wrongAnswer: `order=${this.orderedIds.join(',')}`,
        message: 'The order is not quite right yet — check each step from start to finish!'
      };
    }

    if (q.type === 'splice_sentence') {
      const match = q.correctOrders.some(
        (validArr) =>
          validArr.length === this.orderedIds.length &&
          validArr.every((id, idx) => this.orderedIds[idx] === id)
      );
      if (match) {
        return { ok: true, message: '⚡ Perfect Sentence Pattern Assembled!' };
      }
      return {
        ok: false,
        wrongAnswer: `spliced=${this.orderedIds.join(',')}`,
        message: 'Read your assembled sentence aloud to check if the connectors flow smoothly!'
      };
    }

    if (q.type === 'choice_card') {
      if (this.selectedChoice === q.answer) {
        return { ok: true, message: '⚡ Eastern Code Cracked!' };
      }
      return {
        ok: false,
        wrongAnswer: `picked=${this.selectedChoice || 'none'}`,
        message: 'Check the highlighted character / context clue and try again!'
      };
    }

    return { ok: false, message: 'Try again!' };
  }
}
