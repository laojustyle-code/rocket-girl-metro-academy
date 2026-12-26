// ============================================================================
// engine-chinese-quest.js — Chinese U7 & U1–U6 Comprehensive Quest Engine
// - ise_poem: iFlytek ISE Chinese Poem Recitation + Tricky Pinyin Highlights
// - order_cards: Story / Dictionary Lookup Sequence Drag & Tap Builder
// - splice_sentence: Word Block Sentence Pattern Splicer ("无论……还是……都……")
// - choice_card: Polyphones, Measure Words, Idioms, Rhetorical Qs & Fables
// ============================================================================

import { playVoice, stopVoice, playSfx, getSpeechModeBadgeHtml, cleanQuestDisplayTitle } from './asset-manager.js?v=v32';
import { praiseStoryWithDeepSeek, recognizePassageWithDeepSeek, reviewWritingWithAI } from './api-deepseek.js?v=v32';
import { renderStoryIllustrationSvg } from './story-illustrations.js?v=v32';
import { renderIntelAndScaffoldHtml, bindScaffoldToggle } from './engine-upgrade-mode.js?v=v32';
import { openCameraCaptureModal, preprocessPhotoForOcr, renderWritingReviewCardHtml } from './engine-writing-photo.js?v=v32';

export class ChineseQuestEngine {
  constructor({ stageEl, fx, iseRecorder, getSettings, onAutoPass, onWrongAttempt, onAutoMistake }) {
    this.stageEl = stageEl;
    this.fx = fx;
    this.iseRecorder = iseRecorder;
    this.getSettings = getSettings;
    this.onAutoPass = onAutoPass;
    this.onWrongAttempt = onWrongAttempt;
    this.onAutoMistake = onAutoMistake;

    this.quest = null;
    this.selectedChoice = null;
    this.orderedIds = [];
    this.iseScoreResult = null;
    this.isRecording = false;
    this.voiceAttempts = 0;
    // 看图说话 & 讲故事状态
    this.storyElementChoice = null;
    this.storyPickedWords = [];
    this.storyRecording = false;
    this.storyDone = false;
    this.storyAudioUrl = null;
    this.storyPraise = '';
    this.storyStatusText = '';
    this.storyAnswerMode = 'voice'; // 'voice' | 'photo'
    this.storyPhotoUrl = '';
    this.storyWrittenText = '';
    this.storyOcrBusy = false;
    this.storyOcrStatus = '';
    this.storyReviewBusy = false;
    this.storyReviewResult = null;
    this.autoCheckTimer = null;
    this.solvedTriggered = false;
    this.scaffoldOpen = false;
  }

  destroy() {
    if (this.autoCheckTimer) {
      clearTimeout(this.autoCheckTimer);
      this.autoCheckTimer = null;
    }
    this.solvedTriggered = false;
    if (this.storyAudioUrl) {
      try {
        URL.revokeObjectURL(this.storyAudioUrl);
      } catch (_e) {}
      this.storyAudioUrl = null;
    }
    if (this.iseRecorder) this.iseRecorder.stop();
    this.isRecording = false;
    this.storyRecording = false;
  }

  scheduleAutoCheck(readyToCheck = false, mistakeDelay = 420) {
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
      }, 260);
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

  loadQuest(quest) {
    this.destroy();
    this.quest = quest;
    this.selectedChoice = null;
    this.orderedIds = [];
    this.iseScoreResult = null;
    this.voiceAttempts = 0;
    this.storyElementChoice = null;
    this.storyPickedWords = [];
    this.storyRecording = false;
    this.storyDone = false;
    this.storyPraise = '';
    this.storyStatusText = '';
    this.storyAnswerMode = 'voice';
    this.storyPhotoUrl = '';
    this.storyWrittenText = '';
    this.storyOcrBusy = false;
    this.storyOcrStatus = '';
    this.storyReviewBusy = false;
    this.storyReviewResult = null;
    this.scaffoldOpen = false;
    this.render();
  }

  render() {
    if (!this.quest) return;
    switch (this.quest.type) {
      case 'ise_poem':
        this.renderIsePoem(this.quest);
        break;
      case 'story_picture':
        this.renderStoryPicture(this.quest);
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
    const passScore = this.getSettings().passScore || 70;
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
    const showTolerancePass = !passed && this.voiceAttempts >= 2 && res && (res.hasVoiceActivity || res.totalScore >= 40);

    this.stageEl.innerHTML = `
      <div class="quest-card-panel" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;">
        <div>
          <div style="margin-bottom:4px;">${getSpeechModeBadgeHtml(this.getSettings())}</div>
          <div class="quest-headline is-primary-question">${cleanQuestDisplayTitle(q.title, false)} <small style="color:#80d8ff;font-size:0.95rem;">(${q.author})</small></div>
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
                ? `🎯 评测总分：<strong style="font-size:1.25rem;color:${passed ? '#00e676' : '#ff8a80'};">${res.totalScore}</strong> / 100（过关线 ${passScore}）${
                    res.toleranceBoosted ? ` <span style="color:#ffd54f;">✨ ${res.toleranceNote}</span>` : ''
                  }<br/>字音准确度：${res.phoneScore} · 流畅度：${res.fluencyScore} · 声波攻击力：⚡${res.sonicAttack} ${res.isMock ? '（模拟评分）' : ''}`
                : '点击上方“🎙️ 开始声波背诵”大声朗读古诗，击碎冰封（已开启童声容错补偿）！'
            }
          </div>

          ${
            showTolerancePass
              ? `<div class="tolerance-pass-banner">
                  <span>🛡️ 已经认真背诵了 ${this.voiceAttempts} 遍啦！如果麦克风杂音影响打分，可一键放行：</span>
                  <button type="button" id="btn-poem-tolerance-pass" class="tool-btn" style="border-color:#00e676;color:#b9f6ca;">🌟 我已背诵完整 · 容错破冰</button>
                </div>`
              : ''
          }
        </div>
      </div>
    `;

    document.getElementById('btn-poem-model')?.addEventListener('click', () => {
      playVoice(null, q.iseText, 'zh-CN', this.getSettings().sfxEnabled);
    });

    document.getElementById('btn-poem-tolerance-pass')?.addEventListener('click', () => {
      this.iseScoreResult = { totalScore: passScore, phoneScore: passScore, fluencyScore: passScore, sonicAttack: Math.round(passScore * 1.2), isMock: false, toleranceBoosted: true };
      playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
      if (this.onAutoPass) {
        this.onAutoPass({
          ok: true,
          isPoemIce: true,
          message: '🌟 坚持大声背诵容错破冰成功！古诗记忆力越来越棒啦！'
        });
      }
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

      // 开始录音前自动静音所有范读与提醒语音，避免平板外放串进麦克风
      stopVoice();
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
          this.voiceAttempts += 1;
          this.iseScoreResult = result;
          this.render();
          const passLine = this.getSettings().passScore || 70;
          if (result.totalScore >= passLine) {
            playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
            if (this.onAutoPass) {
              this.onAutoPass({
                ...result,
                isPoemIce: true,
                message: result.toleranceBoosted
                  ? `⚡ 声波破冰成功！触发${result.toleranceNote}，得分 ${result.totalScore}/100！`
                  : `⚡ 声波破冰成功！古诗朗读得分 ${result.totalScore}/100！`
              });
            }
          } else {
            playSfx('sfx_bounce.mp3', this.getSettings().sfxEnabled);
            if (this.onWrongAttempt) this.onWrongAttempt(`Speech score ${result.totalScore} < ${passLine}`);
          }
        }
      });
    });
  }

  // --------------------------------------------------------------------------
  // 1.5 看图说话 & 讲故事超级小主播（四要素观察 -> 挑好词 -> 开口讲故事）
  // --------------------------------------------------------------------------
  renderStoryPicture(q) {
    const elemOk = this.storyElementChoice === q.elementAnswer;
    const minWords = q.minWords || 2;
    const wordsReady = this.storyPickedWords.length >= minWords;
    const readyToTell = elemOk && wordsReady;
    const intelHtml = renderIntelAndScaffoldHtml(q, this.scaffoldOpen);

    this.stageEl.innerHTML = `
      <div class="quest-card-panel story-header-compact">
        <div style="min-width:0;flex:1;">
          <div class="quest-headline is-sub-label" style="margin:0;">📖 ${cleanQuestDisplayTitle(q.title, false)}</div>
          <div class="quest-prompt-cn is-hero-question story-main-q">${q.promptCn}</div>
        </div>
        <button type="button" id="btn-story-sample" class="tool-btn" style="flex-shrink:0;min-height:38px;">🔊 示范</button>
      </div>
      ${intelHtml ? `<div class="quest-card-panel">${intelHtml}</div>` : ''}

      <div class="quest-card-panel story-pic-layout story-compact-layout">
        <!-- 左侧：高清绘本彩色场景插画 + 故事提示提纲 -->
        <div style="display:flex;flex-direction:column;gap:10px;">
          <div class="story-illustration-frame">
            ${renderStoryIllustrationSvg(q.sceneKey)}
          </div>
          <div class="story-preview-box">
            <div style="font-size:0.78rem;color:#ffd54f;font-weight:900;margin-bottom:4px;">✨ 讲故事小提纲（按顺序大声讲出来最棒）：</div>
            ${(q.storyStarters || []).map((line) => `<div>• ${line}</div>`).join('')}
            ${
              this.storyPickedWords.length > 0
                ? `<div style="margin-top:6px;color:#80d8ff;">🎯 你挑中的好词：<strong>${this.storyPickedWords.join('、')}</strong></div>`
                : ''
            }
          </div>
        </div>

        <!-- 右侧：三步渐进式看图讲故事脚手架 -->
        <div style="display:flex;flex-direction:column;gap:10px;">
          <!-- 第 1 步：抓四要素 -->
          <div class="story-step-card">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <strong style="font-size:0.9rem;color:#80d8ff;">${q.elementQuestion}</strong>
              ${elemOk ? '<span class="zone-pill" style="border-color:#00e676;color:#b9f6ca;">✓ 已找准</span>' : ''}
            </div>
            <div class="choice-list" style="gap:7px;">
              ${q.elementOptions
                .map(
                  (opt) => `
                  <button type="button" class="choice-option-btn ${this.storyElementChoice === opt.id ? 'selected' : ''}" data-story-elem="${opt.id}" style="min-height:50px;padding:8px 12px;font-size:0.88rem;">
                    <span class="zone-pill ${this.storyElementChoice === opt.id ? 'gold' : ''}">${opt.id.toUpperCase()}</span>
                    <span>${opt.text}</span>
                  </button>`
                )
                .join('')}
            </div>
          </div>

          <!-- 第 2 步：好词加油站 -->
          <div class="story-step-card" style="opacity:${elemOk ? 1 : 0.65};">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <strong style="font-size:0.9rem;color:#ffd54f;">第 2 步 · 好词加油站（至少点选 ${minWords} 个词放进故事里）：</strong>
              <span class="zone-pill ${wordsReady ? 'gold' : ''}">${this.storyPickedWords.length} / ${minWords}</span>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:8px;">
              ${q.wordBank
                .map((w) => {
                  const picked = this.storyPickedWords.includes(w);
                  return `<button type="button" class="story-word-chip ${picked ? 'picked' : ''}" data-story-word="${w}">${picked ? '⭐ ' : '+ '}${w}</button>`;
                })
                .join('')}
            </div>
          </div>

          <!-- 第 3 步：双模式（口头讲故事 / 纸本写句子拍照交） -->
          <div class="story-step-card" style="border-color:${readyToTell ? '#ffd54f' : 'rgba(128,216,255,0.28)'};">
            <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;">
              <strong style="font-size:0.9rem;color:#b9f6ca;">第 3 步 · 选一种方式完成创作：</strong>
              <div style="display:flex;gap:6px;">
                <button type="button" id="btn-story-mode-voice" class="mini-tool-btn ${this.storyAnswerMode === 'voice' ? 'active' : ''}">🎙️ 口头讲故事</button>
                <button type="button" id="btn-story-mode-photo" class="mini-tool-btn ${this.storyAnswerMode === 'photo' ? 'active' : ''}">✍️ 纸本写句子拍照交</button>
              </div>
            </div>
            ${
              this.storyAnswerMode === 'photo'
                ? `
                  <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <button type="button" id="btn-story-cam" class="tool-btn primary-fire-btn" style="min-height:40px;font-size:0.84rem;" ${!readyToTell || this.storyOcrBusy ? 'disabled' : ''}>
                      ${this.storyOcrBusy ? '🔍 识别中...' : '📸 对准写字本拍照'}
                    </button>
                    <label class="tool-btn ww-upload-lbl" style="min-height:40px;font-size:0.84rem;">
                      🖼️ 选照片
                      <input id="input-story-file" type="file" accept="image/*" capture="environment" style="display:none;" />
                    </label>
                  </div>
                  ${
                    this.storyPhotoUrl
                      ? `<div class="ww-photo-preview-row">
                          <img src="${this.storyPhotoUrl}" alt="临时预览" class="ww-photo-thumb" style="width:92px;height:60px;" />
                          <div class="ww-photo-meta"><span class="ww-privacy-tag">🔒 临时内存预览</span><span class="ww-ocr-msg">${this.storyOcrStatus}</span></div>
                        </div>`
                      : `<div style="font-size:0.8rem;color:#90caf9;">${this.storyOcrStatus || '先在本子上写出 1–3 句看图句子，再拍给 DeepSeek OCR 识别 + AI 老师批改！'}</div>`
                  }
                  <textarea id="story-write-ta" class="ww-textarea" rows="3" placeholder="拍照后文字会自动出现在这里，核对或微调后点批改……">${this.storyWrittenText}</textarea>
                  <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <button type="button" id="btn-story-ai-review" class="tool-btn primary-fire-btn" style="min-height:40px;" ${this.storyReviewBusy ? 'disabled' : ''}>
                      ${this.storyReviewBusy ? '🤖 AI 老师批改中...' : '⚡ 请 AI 语文老师批改'}
                    </button>
                    ${readyToTell && !this.storyDone ? `<button type="button" id="btn-story-photo-pass" class="tool-btn" style="min-height:40px;border-color:#00e676;color:#b9f6ca;">🛡️ 家长验收纸本通关</button>` : ''}
                  </div>
                  ${renderWritingReviewCardHtml(this.storyReviewResult)}
                `
                : `
                  <div style="display:flex;gap:10px;flex-wrap:wrap;">
                    <button type="button" id="btn-story-rec" class="tool-btn primary-fire-btn" ${!readyToTell ? 'disabled' : ''}>
                      ${this.storyRecording ? '⏹ 讲完啦 · 提交评星' : '🎙️ 开始大声讲故事'}
                    </button>
                    ${
                      this.storyAudioUrl
                        ? `<button type="button" id="btn-story-play-mine" class="tool-btn">▶️ 回放我的故事</button>`
                        : ''
                    }
                    ${
                      readyToTell && !this.storyRecording && !this.storyDone
                        ? `<button type="button" id="btn-story-quick-done" class="tool-btn" style="border-color:#00e676;color:#b9f6ca;">🌟 我已经讲完啦</button>`
                        : ''
                    }
                  </div>
                  <div id="story-live-status" style="font-size:0.86rem;font-weight:700;color:${this.storyPraise ? '#b9f6ca' : '#80d8ff'};line-height:1.45;">
                    ${
                      this.storyPraise
                        ? `🏆 ${this.storyPraise}`
                        : this.storyStatusText ||
                          (readyToTell
                            ? '准备就绪！看着左边的绘本和提纲，大胆把故事讲给 Roxy 听吧（也可切到右上角「纸本写句子拍照交」）！'
                            : '先完成上面第 1 步找线索和第 2 步挑好词，就可以解锁录音或拍照写句子啦！')
                    }
                  </div>
                `
            }
          </div>
        </div>
      </div>
    `;

    document.getElementById('btn-story-sample')?.addEventListener('click', () => {
      playVoice(null, q.sampleStory, 'zh-CN', this.getSettings().sfxEnabled);
    });

    bindScaffoldToggle(
      this.stageEl,
      () => {
        this.scaffoldOpen = !this.scaffoldOpen;
        this.render();
      },
      () => this.getSettings().sfxEnabled
    );

    this.stageEl.querySelectorAll('[data-story-elem]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.getAttribute('data-story-elem');
        this.storyElementChoice = val;
        if (val === q.elementAnswer) {
          playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
        } else {
          playSfx('sfx_bounce.mp3', this.getSettings().sfxEnabled);
          if (this.onWrongAttempt) this.onWrongAttempt(`看图要素选了 ${val}`);
        }
        this.render();
      });
    });

    this.stageEl.querySelectorAll('[data-story-word]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const w = btn.getAttribute('data-story-word');
        if (this.storyPickedWords.includes(w)) {
          this.storyPickedWords = this.storyPickedWords.filter((x) => x !== w);
        } else {
          this.storyPickedWords.push(w);
        }
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
      });
    });

    document.getElementById('btn-story-play-mine')?.addEventListener('click', () => {
      if (this.storyAudioUrl) {
        const a = new Audio(this.storyAudioUrl);
        a.play().catch(() => {});
      }
    });

    const finalizeStoryPass = async (durationSec = 5, audioUrl = null) => {
      this.storyRecording = false;
      this.storyDone = true;
      if (audioUrl) this.storyAudioUrl = audioUrl;
      this.storyStatusText = '✨ 正在请语文老师听你的故事并生成表扬...';
      this.render();

      const chosenElem = q.elementOptions.find((x) => x.id === q.elementAnswer)?.text || '';
      const praise = await praiseStoryWithDeepSeek({
        title: q.title,
        summarySentence: chosenElem,
        pickedWords: this.storyPickedWords,
        durationSec,
        settings: this.getSettings()
      });
      this.storyPraise = praise.text;
      playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
      this.render();
      this.scheduleAutoCheck(false);
    };

    document.getElementById('btn-story-quick-done')?.addEventListener('click', () => {
      if (!readyToTell || this.storyDone) return;
      finalizeStoryPass(6, null);
    });

    document.getElementById('btn-story-mode-voice')?.addEventListener('click', () => {
      this.storyAnswerMode = 'voice';
      this.render();
    });

    document.getElementById('btn-story-mode-photo')?.addEventListener('click', () => {
      this.storyAnswerMode = 'photo';
      this.render();
    });

    const swTa = document.getElementById('story-write-ta');
    swTa?.addEventListener('input', () => {
      this.storyWrittenText = swTa.value;
    });

    const handleStoryPhoto = async (dataUrl) => {
      this.storyPhotoUrl = dataUrl;
      this.storyOcrBusy = true;
      this.storyOcrStatus = '🔍 正在用 DeepSeek OCR 识别你写的句子...';
      this.render();
      const res = await recognizePassageWithDeepSeek({
        imageDataUrl: dataUrl,
        settings: this.getSettings()
      });
      this.storyOcrBusy = false;
      this.storyOcrStatus = res.message || '';
      if (res.ok && res.text) {
        this.storyWrittenText = res.text;
        playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
      }
      this.render();
    };

    document.getElementById('btn-story-cam')?.addEventListener('click', () => {
      openCameraCaptureModal({
        cropMode: 'wide',
        title: `📸 拍摄《${q.title}》手写句子`,
        guideText: '把在本子上写好的看图句子对准红框中间拍清楚！',
        onCaptured: handleStoryPhoto
      });
    });

    document.getElementById('input-story-file')?.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const processed = await preprocessPhotoForOcr(file, { cropMode: 'wide', maxWidth: 1200, enhance: true });
        await handleStoryPhoto(processed.dataUrl);
      } catch (_err) {
        this.storyOcrStatus = '照片读取失败，请重拍重试。';
        this.render();
      }
    });

    document.getElementById('btn-story-ai-review')?.addEventListener('click', async () => {
      this.storyWrittenText = (swTa ? swTa.value : this.storyWrittenText).trim();
      this.storyReviewBusy = true;
      this.render();
      const rev = await reviewWritingWithAI({
        quest: {
          ...q,
          writingLevel: 'sentence',
          minChars: 10,
          sampleWriting: q.sampleStory || ''
        },
        studentText: this.storyWrittenText,
        pickedWords: this.storyPickedWords,
        settings: this.getSettings()
      });
      this.storyReviewBusy = false;
      this.storyReviewResult = rev;
      if (rev.pass) {
        this.storyDone = true;
        this.storyPraise = rev.praise;
        playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
        this.render();
        this.scheduleAutoCheck(false);
        return;
      }
      this.render();
    });

    document.getElementById('btn-story-photo-pass')?.addEventListener('click', () => {
      this.storyDone = true;
      this.storyPraise = '家长已现场验收纸本看图写句，表现真棒！';
      playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
      this.render();
      this.scheduleAutoCheck(false);
    });

    document.getElementById('btn-story-rec')?.addEventListener('click', async () => {
      if (!readyToTell) return;
      if (this.storyRecording) {
        this.iseRecorder.stopStoryRecording((info) => {
          finalizeStoryPass(info.durationSec, info.audioUrl);
        });
        return;
      }
      stopVoice();
      this.storyRecording = true;
      this.storyStatusText = '🎙️ 正在启动故事麦克风...';
      this.render();
      await this.iseRecorder.startStoryRecording({
        onStatus: (msg) => {
          this.storyStatusText = msg;
          const el = document.getElementById('story-live-status');
          if (el) el.textContent = msg;
        },
        onComplete: (info) => {
          finalizeStoryPass(info.durationSec, info.audioUrl);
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
    const intelHtml = renderIntelAndScaffoldHtml(q, this.scaffoldOpen);

    this.stageEl.innerHTML = `
      <div class="quest-card-panel">
        <div class="quest-headline is-sub-label">${cleanQuestDisplayTitle(q.title, false)}</div>
        <div class="quest-prompt-cn is-hero-question">${q.promptCn}</div>
        ${intelHtml}
      </div>

      <!-- Target Sequence Slots -->
      <div class="quest-card-panel">
        <div class="drop-bin-header">
          <span>⚡ 排列顺序槽（按 1 → ${q.cards.length} 依次点击下方卡片）</span>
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
                    <span class="zone-pill gold">第 ${idx + 1} 步</span>
                    <strong style="font-size:1rem;color:${placedCard ? '#fff' : '#78909c'};">
                      ${placedCard ? placedCard.text : '请点击下方对应卡片放入这里...'}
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
        <div class="drop-bin-header"><span>🃏 待排序卡片（按正确顺序点击）</span></div>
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
          this.scheduleAutoCheck(this.orderedIds.length === q.cards.length, 460);
        }
      });
    });

    bindScaffoldToggle(
      this.stageEl,
      () => {
        this.scaffoldOpen = !this.scaffoldOpen;
        this.render();
      },
      () => this.getSettings().sfxEnabled
    );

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
    const intelHtml = renderIntelAndScaffoldHtml(q, this.scaffoldOpen);

    this.stageEl.innerHTML = `
      <div class="quest-card-panel">
        <div class="quest-headline is-sub-label">${cleanQuestDisplayTitle(q.title, false)}</div>
        <div class="quest-prompt-cn is-hero-question">${q.promptCn}</div>
        ${intelHtml}
      </div>

      <div class="quest-card-panel">
        <div class="drop-bin-header">
          <span>📜 拼装完成的句子（点击已放入的词块可撤回）</span>
        </div>
        <div class="drop-bin" style="min-height:84px;display:flex;flex-wrap:wrap;align-items:center;gap:8px;border-style:solid;border-color:#ffd54f;">
          ${
            this.orderedIds.length === 0
              ? '<span style="color:#90a4ae;font-size:0.95rem;">请按顺序点击下方词语积木，拼出通顺的句子...</span>'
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
        <div class="drop-bin-header"><span>🧩 词语积木</span></div>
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
        this.scheduleAutoCheck(this.orderedIds.length === q.blocks.length, 460);
      });
    });

    bindScaffoldToggle(
      this.stageEl,
      () => {
        this.scaffoldOpen = !this.scaffoldOpen;
        this.render();
      },
      () => this.getSettings().sfxEnabled
    );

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
    const intelHtml = renderIntelAndScaffoldHtml(q, this.scaffoldOpen);
    this.stageEl.innerHTML = `
      <div class="quest-card-panel">
        <div class="quest-headline is-sub-label">${cleanQuestDisplayTitle(q.title, false)}</div>
        <div class="quest-prompt-cn is-hero-question" style="margin-top:6px;">${q.promptCn}</div>
        ${intelHtml}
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

    bindScaffoldToggle(
      this.stageEl,
      () => {
        this.scaffoldOpen = !this.scaffoldOpen;
        this.render();
      },
      () => this.getSettings().sfxEnabled
    );

    this.stageEl.querySelectorAll('[data-cn-choice]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedChoice = btn.getAttribute('data-cn-choice');
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
        this.scheduleAutoCheck(true, 340);
      });
    });
  }

  // --------------------------------------------------------------------------
  // Validation
  // --------------------------------------------------------------------------
  validate() {
    const q = this.quest;
    if (!q) return { ok: false, message: '暂无题目。' };

    if (q.type === 'ise_poem') {
      const passScore = this.getSettings().passScore || 70;
      if (this.iseScoreResult && this.iseScoreResult.totalScore >= passScore) {
        return {
          ok: true,
          isPoemIce: true,
          message: `⚡ 声波破冰成功！古诗朗读得分 ${this.iseScoreResult.totalScore}/100！`
        };
      }
      return {
        ok: false,
        wrongAnswer: this.iseScoreResult ? `朗读得分 ${this.iseScoreResult.totalScore}` : '尚未朗读',
        message: `请先点击“🎙️ 开始声波背诵”，得分达到 ${passScore} 分即可击碎冰封！`
      };
    }

    if (q.type === 'story_picture') {
      const elemOk = this.storyElementChoice === q.elementAnswer;
      const wordsOk = this.storyPickedWords.length >= (q.minWords || 2);
      if (elemOk && wordsOk && this.storyDone) {
        return {
          ok: true,
          message: this.storyPraise || `⚡ 看图讲故事太精彩啦！故事小主播能量 +25！`
        };
      }
      if (!elemOk) {
        return { ok: false, wrongAnswer: '未选对四要素', message: '先完成第 1 步：看图选出正确的时间、地点和人物动作哦！' };
      }
      if (!wordsOk) {
        return { ok: false, wrongAnswer: '好词数量不足', message: `再多挑几个好词（至少 ${q.minWords || 2} 个），让故事更生动吧！` };
      }
      return { ok: false, wrongAnswer: '尚未讲故事', message: '点击“🎙️ 开始大声讲故事”（或“🌟 我已经讲完啦”）完成表达吧！' };
    }

    if (q.type === 'order_cards') {
      const exact =
        this.orderedIds.length === q.correctOrder.length &&
        q.correctOrder.every((id, idx) => this.orderedIds[idx] === id);
      if (exact) {
        return { ok: true, message: '⚡ 故事/步骤顺序完全正确！' };
      }
      return {
        ok: false,
        wrongAnswer: `order=${this.orderedIds.join(',')}`,
        message: '顺序还差一点点，按先后顺序从头再检查一遍哦！'
      };
    }

    if (q.type === 'splice_sentence') {
      const match = q.correctOrders.some(
        (validArr) =>
          validArr.length === this.orderedIds.length &&
          validArr.every((id, idx) => this.orderedIds[idx] === id)
      );
      if (match) {
        return { ok: true, message: '⚡ 关联句拼装完美通顺！' };
      }
      return {
        ok: false,
        wrongAnswer: `spliced=${this.orderedIds.join(',')}`,
        message: '大声把拼好的句子读一遍，检查关联词搭配是否顺畅哦！'
      };
    }

    if (q.type === 'choice_card') {
      if (this.selectedChoice === q.answer) {
        return { ok: true, message: '⚡ 东方密码破解成功！' };
      }
      return {
        ok: false,
        wrongAnswer: `picked=${this.selectedChoice || 'none'}`,
        message: '再仔细看看题干中的关键字和语境提示，重新选一次吧！'
      };
    }

    return { ok: false, message: '请再检查一次！' };
  }
}
