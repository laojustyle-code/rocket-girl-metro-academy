// ============================================================================
// engine-hanzi.js — Chinese Unit 7 Hanzi Stroke Order & Dictation Seal Engine
// - Integrates CDN Hanzi Writer (v3.5.0) inside a crisp Tianzige (田字格) SVG
// - Supports both Stroke Tracing (描红笔顺) & Outline-Hidden Dictation (默写封印)
// - Includes Offline Stylus Canvas Tianzige Fallback if CDN is unreachable
// ============================================================================

import { playSfx } from './asset-manager.js';

export class HanziSealEngine {
  constructor({ stageEl, fx, getSettings, onAutoComplete, onWrongStroke }) {
    this.stageEl = stageEl;
    this.fx = fx;
    this.getSettings = getSettings;
    this.onAutoComplete = onAutoComplete;
    this.onWrongStroke = onWrongStroke;

    this.quest = null;
    this.mode = 'trace'; // 'trace' | 'dictation'
    this.writer = null;
    this.completedQuiz = false;
    this.fallbackStrokeCount = 0;
  }

  loadQuest(quest) {
    this.quest = quest;
    this.mode = 'trace';
    this.completedQuiz = false;
    this.fallbackStrokeCount = 0;
    this.render();
  }

  render() {
    if (!this.quest) return;
    const q = this.quest;
    const maskedWord = q.word.replace(q.char, '【 ？ 】');

    this.stageEl.innerHTML = `
      <div class="quest-card-panel">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
          <div>
            <span class="zone-pill gold">HANZI SEAL · 田字格笔顺与默写封印</span>
            <div class="quest-headline" style="margin-top:4px;">
              ${this.mode === 'dictation' ? `默写挑战：${q.pinyin} · ${maskedWord}` : `笔顺描红：“${q.char}” (${q.pinyin} · ${q.word})`}
            </div>
          </div>
          <div style="display:flex;gap:8px;">
            <button type="button" id="btn-hz-trace" class="tool-btn ${this.mode === 'trace' ? 'primary-fire-btn' : ''}">✍️ 笔顺描红</button>
            <button type="button" id="btn-hz-dictate" class="tool-btn ${this.mode === 'dictation' ? 'primary-fire-btn' : ''}">🔒 默写封印</button>
            <button type="button" id="btn-hz-anim" class="tool-btn">▶️ 演示笔顺</button>
          </div>
        </div>
      </div>

      <div class="quest-card-panel" style="display:grid;grid-template-columns:260px 1fr;gap:22px;align-items:center;">
        <!-- Tianzige Box -->
        <div style="display:flex;flex-direction:column;align-items:center;gap:8px;">
          <div style="position:relative;width:240px;height:240px;background:#fffef8;border:4px solid #ef5350;border-radius:14px;box-shadow:0 10px 24px rgba(0,0,0,0.45);">
            <svg viewBox="0 0 240 240" width="240" height="240" style="position:absolute;inset:0;pointer-events:none;">
              <line x1="0" y1="120" x2="240" y2="120" stroke="#ef9a9a" stroke-dasharray="6 5" stroke-width="1.5"/>
              <line x1="120" y1="0" x2="120" y2="240" stroke="#ef9a9a" stroke-dasharray="6 5" stroke-width="1.5"/>
              <line x1="0" y1="0" x2="240" y2="240" stroke="#ffcdd2" stroke-dasharray="4 6" stroke-width="1"/>
              <line x1="240" y1="0" x2="0" y2="240" stroke="#ffcdd2" stroke-dasharray="4 6" stroke-width="1"/>
            </svg>
            <div id="hanzi-writer-target" class="hanzi-target-box" style="position:relative;width:240px;height:240px;"></div>
          </div>
          <span id="hanzi-quiz-status" style="font-size:0.84rem;font-weight:800;color:#80d8ff;">
            Use your stylus to write inside the Tianzige!
          </span>
        </div>

        <!-- Character Metadata & Pitfall Warning -->
        <div style="display:flex;flex-direction:column;gap:12px;">
          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <span class="zone-pill">拼音：${q.pinyin}</span>
            <span class="zone-pill">组词：${this.mode === 'dictation' ? maskedWord : q.word}</span>
            <span class="zone-pill gold">部首：${q.radical}</span>
            <span class="zone-pill">结构：${q.structure}</span>
          </div>

          <div style="padding:14px 16px;border-radius:12px;background:rgba(255,213,79,0.14);border:1.5px solid rgba(255,213,79,0.5);">
            <div style="font-size:0.78rem;font-weight:900;color:#ffd54f;margin-bottom:4px;">⚡ 二年级易错笔画重点提醒</div>
            <p style="font-size:1rem;font-weight:700;color:#ffffff;line-height:1.45;">${q.tip}</p>
          </div>

          <div id="hanzi-seal-badge" class="${this.completedQuiz ? '' : 'hidden'}" style="padding:12px 16px;border-radius:12px;background:rgba(0,230,118,0.2);border:2px solid #00e676;color:#b9f6ca;font-weight:900;">
            ✅ SEAL ENGRAVED! Tap "FIRE LASER (CHECK)" above to lock in energy!
          </div>
        </div>
      </div>
    `;

    document.getElementById('btn-hz-trace')?.addEventListener('click', () => {
      this.mode = 'trace';
      this.completedQuiz = false;
      this.render();
    });

    document.getElementById('btn-hz-dictate')?.addEventListener('click', () => {
      this.mode = 'dictation';
      this.completedQuiz = false;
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

    this.mountHanziInstance();
  }

  mountHanziInstance() {
    const target = document.getElementById('hanzi-writer-target');
    const statusEl = document.getElementById('hanzi-quiz-status');
    if (!target || !this.quest) return;

    if (typeof window.HanziWriter !== 'undefined') {
      try {
        this.writer = window.HanziWriter.create(target, this.quest.char, {
          width: 232,
          height: 232,
          padding: 12,
          showCharacter: false,
          showOutline: this.mode === 'trace',
          strokeColor: '#10254a',
          outlineColor: '#cfd8dc',
          drawingColor: '#ff2e55',
          drawingWidth: 18,
          highlightColor: '#00bcd4',
          showHintAfterMisses: 2
        });
        this.startWriterQuiz();
        return;
      } catch (_e) {
        // Fall through to offline stylus canvas
      }
    }

    // Offline Canvas Stylus Tianzige Fallback
    this.mountOfflineCanvasFallback(target, statusEl);
  }

  startWriterQuiz() {
    if (!this.writer) return;
    const statusEl = document.getElementById('hanzi-quiz-status');
    this.writer.quiz({
      onCorrectStroke: (strokeData) => {
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        if (statusEl) {
          statusEl.style.color = '#80d8ff';
          statusEl.textContent = `Great stroke! (${strokeData.strokeNum + 1} completed, ${strokeData.strokesRemaining} left)`;
        }
      },
      onMistake: (strokeData) => {
        playSfx('sfx_bounce.mp3', this.getSettings().sfxEnabled);
        if (statusEl) {
          statusEl.style.color = '#ff8a80';
          statusEl.textContent = `Check stroke order/direction! (Mistakes on this stroke: ${strokeData.mistakesOnStroke})`;
        }
        if (strokeData.totalMistakes >= 3 && this.onWrongStroke) {
          this.onWrongStroke(`Stroke order mistake on ${this.quest.char}`);
        }
      },
      onComplete: () => {
        this.completedQuiz = true;
        playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
        const rect = this.stageEl.getBoundingClientRect();
        this.fx.burstSparks(rect.left + 140, rect.top + 180, 30);
        if (statusEl) {
          statusEl.style.color = '#00e676';
          statusEl.textContent = `🎉 Perfect! “${this.quest.char}” Seal Completed!`;
        }
        document.getElementById('hanzi-seal-badge')?.classList.remove('hidden');
        if (this.onAutoComplete) this.onAutoComplete();
      }
    });
  }

  mountOfflineCanvasFallback(target, statusEl) {
    target.innerHTML = `
      ${
        this.mode === 'trace'
          ? `<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:168px;color:rgba(16,37,74,0.18);font-family:'KaiTi','STKaiti',serif;pointer-events:none;">${this.quest.char}</div>`
          : ''
      }
      <canvas id="offline-hanzi-cvs" width="232" height="232" style="position:relative;width:232px;height:232px;cursor:crosshair;"></canvas>
    `;
    if (statusEl) {
      statusEl.textContent = 'Offline Tianzige Pad Active — Write character strokes with stylus!';
    }
    const cvs = document.getElementById('offline-hanzi-cvs');
    if (!cvs) return;
    const ctx = cvs.getContext('2d');
    ctx.strokeStyle = '#10254a';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    let drawing = false;

    cvs.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      cvs.setPointerCapture(e.pointerId);
      drawing = true;
      const r = cvs.getBoundingClientRect();
      ctx.beginPath();
      ctx.moveTo(e.clientX - r.left, e.clientY - r.top);
    });
    cvs.addEventListener('pointermove', (e) => {
      if (!drawing) return;
      const r = cvs.getBoundingClientRect();
      ctx.lineTo(e.clientX - r.left, e.clientY - r.top);
      ctx.stroke();
    });
    cvs.addEventListener('pointerup', () => {
      if (!drawing) return;
      drawing = false;
      this.fallbackStrokeCount += 1;
      if (this.fallbackStrokeCount >= 3) {
        this.completedQuiz = true;
        document.getElementById('hanzi-seal-badge')?.classList.remove('hidden');
      }
    });
  }

  validate() {
    if (this.completedQuiz) {
      return { ok: true, message: `⚡ Hanzi Seal “${this.quest.char}” (${this.quest.word}) Mastered!` };
    }
    return {
      ok: false,
      wrongAnswer: `Incomplete strokes for ${this.quest.char}`,
      message: `Finish tracing all strokes of “${this.quest.char}” inside the Tianzige first!`
    };
  }
}
