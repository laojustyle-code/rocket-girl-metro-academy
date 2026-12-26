// ============================================================================
// engine-chinese-quest.js — 二年级语文闯关引擎（v34 全面升级）
// - ise_poem              : 古诗朗读（界面纯净无技术徽章）
// - story_picture         : 极简看图说话（大图 + 提示语 + 必用词 + 语音转写 + AI 把关）
// - word_dictation        : 看拼音写词语（3–4 词写在一张本子上一次拍完交卷 + 逐词核对）
// - reading_comprehension : 短文阅读理解（左文右题：3 选择 + 第 4 题开口说 AI 把关）
// - picture_writing       : 压轴看图写话（极简大图 + 提示语 + 必用词 + 拍照批改把关）
// - order_cards / splice_sentence / choice_card : 句式、排序与基础辨析
// ============================================================================

import { playVoice, stopVoice, playSfx, cleanQuestDisplayTitle } from './asset-manager.js?v=v34';
import {
  recognizePassageWithDeepSeek,
  reviewWritingWithAI,
  evaluateOralExpressionWithAI
} from './api-deepseek.js?v=v34';
import { renderStoryIllustrationSvg } from './story-illustrations.js?v=v34';
import { renderWritingIllustrationSvg } from './writing-illustrations.js?v=v34';
import { renderIntelAndScaffoldHtml, bindScaffoldToggle } from './engine-upgrade-mode.js?v=v34';
import { openCameraCaptureModal, preprocessPhotoForOcr, renderWritingReviewCardHtml } from './engine-writing-photo.js?v=v34';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class ChineseQuestEngine {
  constructor({ stageEl, fx, iseRecorder, getSettings, onAutoPass, onWrongAttempt, onAutoMistake, onWritingLogged }) {
    this.stageEl = stageEl;
    this.fx = fx;
    this.iseRecorder = iseRecorder;
    this.getSettings = getSettings;
    this.onAutoPass = onAutoPass;
    this.onWrongAttempt = onWrongAttempt;
    this.onAutoMistake = onAutoMistake;
    this.onWritingLogged = onWritingLogged;

    this.quest = null;
    this.selectedChoice = null;
    this.orderedIds = [];
    this.iseScoreResult = null;
    this.isRecording = false;
    this.voiceAttempts = 0;

    // 极简看图说话状态
    this.storyRecording = false;
    this.storyDone = false;
    this.storyAudioUrl = null;
    this.storyTranscript = '';
    this.storyLastDuration = 0;
    this.storyStatusText = '';
    this.storyEvalBusy = false;
    this.storyEvalResult = null;
    this.storyAttempts = 0;

    // 看拼音写词语（3–4 词一次拍）状态
    this.dictPhotoUrl = '';
    this.dictText = '';
    this.dictBusy = false;
    this.dictStatus = '';
    this.dictWordResults = null; // [{ word, matched }]
    this.dictDone = false;

    // 短文阅读理解（3 选择 + 1 开口说）状态
    this.readSubIdx = 0;
    this.readAnswers = []; // 每小题已答对 boolean
    this.readSelected = null;
    this.readOralRecording = false;
    this.readOralTranscript = '';
    this.readOralDuration = 0;
    this.readOralAudioUrl = null;
    this.readOralStatus = '';
    this.readOralBusy = false;
    this.readOralResult = null;
    this.readOralAttempts = 0;
    this.readFeedback = '';

    // 压轴看图写话状态
    this.pwPhotoUrl = '';
    this.pwText = '';
    this.pwOcrBusy = false;
    this.pwOcrStatus = '';
    this.pwReviewBusy = false;
    this.pwReviewResult = null;
    this.pwDone = false;
    this.pwAttempts = 0;
    this.pwShowSample = false;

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
      try { URL.revokeObjectURL(this.storyAudioUrl); } catch (_e) {}
      this.storyAudioUrl = null;
    }
    if (this.readOralAudioUrl) {
      try { URL.revokeObjectURL(this.readOralAudioUrl); } catch (_e) {}
      this.readOralAudioUrl = null;
    }
    if (this.iseRecorder) this.iseRecorder.stop();
    this.isRecording = false;
    this.storyRecording = false;
    this.readOralRecording = false;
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

  loadQuest(quest) {
    this.destroy();
    this.quest = quest;
    this.selectedChoice = null;
    this.orderedIds = [];
    this.iseScoreResult = null;
    this.voiceAttempts = 0;

    this.storyRecording = false;
    this.storyDone = false;
    this.storyTranscript = '';
    this.storyLastDuration = 0;
    this.storyStatusText = '';
    this.storyEvalBusy = false;
    this.storyEvalResult = null;
    this.storyAttempts = 0;

    this.dictPhotoUrl = '';
    this.dictText = '';
    this.dictBusy = false;
    this.dictStatus = '';
    this.dictWordResults = null;
    this.dictDone = false;

    this.readSubIdx = 0;
    this.readAnswers = (quest && Array.isArray(quest.subQuestions))
      ? quest.subQuestions.map(() => false)
      : [];
    this.readSelected = null;
    this.readOralRecording = false;
    this.readOralTranscript = '';
    this.readOralDuration = 0;
    this.readOralStatus = '';
    this.readOralBusy = false;
    this.readOralResult = null;
    this.readOralAttempts = 0;
    this.readFeedback = '';

    this.pwPhotoUrl = '';
    this.pwText = '';
    this.pwOcrBusy = false;
    this.pwOcrStatus = '';
    this.pwReviewBusy = false;
    this.pwReviewResult = null;
    this.pwDone = false;
    this.pwAttempts = 0;
    this.pwShowSample = false;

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
      case 'word_dictation':
        this.renderWordDictation(this.quest);
        break;
      case 'reading_comprehension':
        this.renderReadingComprehension(this.quest);
        break;
      case 'picture_writing':
        this.renderPictureWriting(this.quest);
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
        this.stageEl.innerHTML = `<div class="quest-card-panel">暂不支持的语文题型：${escapeHtml(this.quest.type)}</div>`;
    }
  }

  // --------------------------------------------------------------------------
  // 1. 古诗朗读（界面纯净，不向孩子显示技术徽章与模拟/容错词汇）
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
    const showGentlePass = !passed && this.voiceAttempts >= 2 && res && (res.hasVoiceActivity || res.totalScore >= 40);

    this.stageEl.innerHTML = `
      <div class="quest-card-panel" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;">
        <div>
          <div class="quest-headline is-primary-question">${cleanQuestDisplayTitle(q.title, false)} <small style="color:#80d8ff;font-size:0.95rem;">(${q.author})</small></div>
        </div>
        <div style="display:flex;gap:10px;">
          <button type="button" id="btn-poem-model" class="tool-btn">🔊 听范读</button>
          <button type="button" id="btn-poem-rec" class="tool-btn primary-fire-btn">
            ${this.isRecording ? '⏹ 读完啦' : '🎙️ 大声朗读'}
          </button>
        </div>
      </div>

      <div class="quest-card-panel" style="display:grid;grid-template-columns:1.2fr 1fr;gap:18px;align-items:center;">
        <div style="padding:14px 18px;border-radius:14px;background:rgba(8,18,38,0.78);border:1.5px solid rgba(128,216,255,0.35);text-align:center;">
          ${q.lines
            .map((line) => `<div style="font-size:1.45rem;font-weight:800;line-height:2.1;letter-spacing:0.06em;">${formatLine(line)}</div>`)
            .join('')}
        </div>

        <div style="display:flex;flex-direction:column;gap:12px;">
          <div style="padding:12px 14px;border-radius:12px;background:rgba(255,213,79,0.13);border:1.5px solid rgba(255,213,79,0.45);">
            <div style="font-size:0.84rem;font-weight:900;color:#ffd54f;margin-bottom:6px;">⚠️ 易错字音小提醒</div>
            ${(q.highlights || [])
              .map((h) => `<div style="font-size:0.94rem;margin-bottom:4px;"><strong>【${h.char} ${h.pinyin}】</strong>：${h.note}</div>`)
              .join('')}
          </div>

          <div id="poem-ise-status" style="padding:12px 14px;border-radius:12px;background:rgba(18,37,72,0.9);border:1.5px solid #29b6f6;font-weight:800;font-size:0.94rem;color:#80d8ff;">
            ${
              res
                ? `🎯 朗读得分：<strong style="font-size:1.3rem;color:${passed ? '#00e676' : '#ff8a80'};">${res.totalScore}</strong> / 100<br/>字音：${res.phoneScore} · 流畅度：${res.fluencyScore}`
                : '点击“🎙️ 大声朗读”，自信背出整首古诗吧！'
            }
          </div>

          ${
            showGentlePass
              ? `<div class="tolerance-pass-banner">
                  <span>已经认真读了 ${this.voiceAttempts} 遍啦！</span>
                  <button type="button" id="btn-poem-tolerance-pass" class="tool-btn" style="border-color:#00e676;color:#b9f6ca;">🌟 我背熟啦，继续闯关</button>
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
      this.iseScoreResult = { totalScore: passScore, phoneScore: passScore, fluencyScore: passScore, sonicAttack: Math.round(passScore * 1.2) };
      playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
      if (this.onAutoPass) {
        this.onAutoPass({ ok: true, isPoemIce: true, message: '🌟 声音响亮又坚持，古诗背诵过关啦！' });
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
                message: `⚡ 古诗朗读太棒啦，得分 ${result.totalScore}/100！`
              });
            }
          } else {
            playSfx('sfx_bounce.mp3', this.getSettings().sfxEnabled);
            if (this.onWrongAttempt) this.onWrongAttempt(`朗读得分 ${result.totalScore}`);
          }
        }
      });
    });
  }

  // --------------------------------------------------------------------------
  // 1.5 极简看图说话（像学校作业一样清爽：大图 + 提示语 + 必用词 + 开口说 AI 把关）
  // --------------------------------------------------------------------------
  renderStoryPicture(q) {
    const words = Array.isArray(q.wordBank) ? q.wordBank : [];
    const evalRes = this.storyEvalResult;
    const intelHtml = renderIntelAndScaffoldHtml(q, this.scaffoldOpen);
    const displayPrompt = String(q.promptCn || '').replace(
      /[，,][^，。！？]*(?:先抓四要素|四要素|选好词|再大声讲)[^。！？]*[。！？]?/g,
      '，请尽量用上下面这些词语，大声把故事说一说！'
    );

    this.stageEl.innerHTML = `
      <div class="quest-card-panel story-header-compact">
        <div class="quest-headline is-primary-question" style="margin:0;">🗣️ ${cleanQuestDisplayTitle(q.title, false)}</div>
        <button type="button" id="btn-story-sample" class="tool-btn" style="flex-shrink:0;min-height:40px;">🔊 听范例</button>
      </div>
      ${intelHtml ? `<div class="quest-card-panel">${intelHtml}</div>` : ''}

      <div class="quest-card-panel cn-simple-split">
        <div class="cn-simple-art">
          <div class="story-illustration-frame">${renderStoryIllustrationSvg(q.sceneKey)}</div>
          ${this.renderOralFeedbackHtml(evalRes)}
        </div>

        <div class="cn-simple-work">
          <div class="cn-simple-prompt">${escapeHtml(displayPrompt)}</div>

          <div class="cn-word-chips-box">
            <span class="cn-word-box-lbl">要用上的词语：</span>
            <div class="cn-word-chips-row">
              ${words
                .map((w) => {
                  const used = evalRes && Array.isArray(evalRes.usedWords) && evalRes.usedWords.includes(w);
                  const miss = evalRes && !evalRes.pass && Array.isArray(evalRes.missingWords) && evalRes.missingWords.includes(w);
                  return `<span class="cn-static-word ${used ? 'is-hit' : miss ? 'is-miss' : ''}">${used ? '✅ ' : ''}${escapeHtml(w)}</span>`;
                })
                .join('')}
            </div>
          </div>

          <div class="cn-oral-actions">
            <button type="button" id="btn-story-rec" class="tool-btn primary-fire-btn cn-big-action" ${this.storyEvalBusy ? 'disabled' : ''}>
              ${this.storyRecording ? '⏹ 说完啦，交给老师听' : '🎙️ 看图说一说'}
            </button>
            ${
              this.storyAudioUrl
                ? `<button type="button" id="btn-story-play-mine" class="tool-btn" style="min-height:48px;">▶️ 回放</button>`
                : ''
            }
          </div>

          <div class="cn-transcript-card">
            <div class="cn-transcript-head">
              <span>💬 我刚才说的话（如果个别字听偏了可以改一下）：</span>
              ${this.storyStatusText ? `<span class="cn-live-tip">${escapeHtml(this.storyStatusText)}</span>` : ''}
            </div>
            <textarea id="story-transcript-ta" class="ww-textarea cn-oral-ta" rows="2" placeholder="点击上方「看图说一说」大声说出你的故事，文字会自动出现在这里…">${escapeHtml(this.storyTranscript)}</textarea>
            <div class="cn-oral-submit-row">
              <button type="button" id="btn-story-eval" class="tool-btn primary-fire-btn" ${this.storyEvalBusy || this.storyRecording ? 'disabled' : ''}>
                ${this.storyEvalBusy ? '正在认真听…' : '✨ 请老师评一评'}
              </button>
              ${
                this.storyAttempts >= 2 && !this.storyDone
                  ? `<button type="button" id="btn-story-parent-ok" class="tool-btn" style="border-color:#00e676;color:#b9f6ca;">👨‍👩‍👦 家人已听完，过关</button>`
                  : ''
              }
            </div>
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

    const ta = document.getElementById('story-transcript-ta');
    ta?.addEventListener('input', () => {
      this.storyTranscript = ta.value;
    });

    document.getElementById('btn-story-play-mine')?.addEventListener('click', () => {
      if (this.storyAudioUrl) new Audio(this.storyAudioUrl).play().catch(() => {});
    });

    const runOralCheck = async () => {
      const txt = (document.getElementById('story-transcript-ta')?.value ?? this.storyTranscript).trim();
      this.storyTranscript = txt;
      this.storyEvalBusy = true;
      this.storyStatusText = '';
      this.render();

      const res = await evaluateOralExpressionWithAI({
        mode: 'story',
        title: q.title,
        promptCn: q.promptCn,
        wordBank: words,
        transcript: txt,
        durationSec: this.storyLastDuration || 6,
        settings: this.getSettings()
      });
      this.storyEvalBusy = false;
      this.storyAttempts += 1;
      this.storyEvalResult = res;

      if (res.pass) {
        this.storyDone = true;
        playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
        this.render();
        this.scheduleAutoCheck(false);
      } else {
        playSfx('sfx_bounce.mp3', this.getSettings().sfxEnabled);
        this.render();
        if (this.onWrongAttempt) this.onWrongAttempt(res.suggestion || '看图说话还需要再补充一点哦');
      }
    };

    document.getElementById('btn-story-eval')?.addEventListener('click', runOralCheck);

    document.getElementById('btn-story-parent-ok')?.addEventListener('click', () => {
      this.storyDone = true;
      this.storyEvalResult = {
        pass: true,
        score: 85,
        usedWords: words,
        missingWords: [],
        praise: '表达很棒，家人点赞通过！',
        suggestion: '继续加油，下次会说得更精彩！'
      };
      playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
      this.render();
      this.scheduleAutoCheck(false);
    });

    document.getElementById('btn-story-rec')?.addEventListener('click', async () => {
      if (this.storyRecording) {
        this.storyRecording = false;
        this.iseRecorder.stopStoryRecording((info) => {
          this.storyLastDuration = info.durationSec || 0;
          if (info.audioUrl) this.storyAudioUrl = info.audioUrl;
          if (info.transcript) this.storyTranscript = info.transcript;
          this.storyStatusText = '';
          runOralCheck();
        });
        return;
      }
      stopVoice();
      this.storyRecording = true;
      this.storyEvalResult = null;
      this.storyStatusText = '正在听你说话…';
      this.render();
      await this.iseRecorder.startStoryRecording({
        onStatus: (msg) => {
          this.storyStatusText = msg;
          const el = this.stageEl.querySelector('.cn-live-tip');
          if (el) el.textContent = msg;
        },
        onTranscript: (liveText) => {
          this.storyTranscript = liveText;
          const el = document.getElementById('story-transcript-ta');
          if (el) el.value = liveText;
        },
        onComplete: (info) => {
          this.storyRecording = false;
          this.storyLastDuration = info.durationSec || 0;
          if (info.audioUrl) this.storyAudioUrl = info.audioUrl;
          if (info.transcript) this.storyTranscript = info.transcript;
          this.storyStatusText = '';
          runOralCheck();
        }
      });
    });
  }

  renderOralFeedbackHtml(res) {
    if (!res) return '';
    return `
      <div class="cn-eval-card ${res.pass ? 'is-pass' : 'is-retry'}">
        <div class="cn-eval-head">
          <strong>${res.pass ? '🎉 说得真好，过关啦！' : '💪 再补充一点就更棒啦'}</strong>
          <span class="cn-eval-score">${res.score} 分</span>
        </div>
        <p class="cn-eval-praise">${escapeHtml(res.praise || '')}</p>
        ${res.suggestion ? `<p class="cn-eval-tip">👉 ${escapeHtml(res.suggestion)}</p>` : ''}
      </div>
    `;
  }

  // --------------------------------------------------------------------------
  // 1.6 看拼音写词语（3–4 个词写在一张写字本上，一次拍完交卷逐词核对）
  // --------------------------------------------------------------------------
  evaluateDictationWords(text) {
    const clean = String(text || '').replace(/\s+/g, '');
    const words = (this.quest && Array.isArray(this.quest.words)) ? this.quest.words : [];
    const results = words.map((item) => ({
      word: item.word,
      matched: clean.includes(item.word)
    }));
    this.dictWordResults = results;
    const allHit = results.length > 0 && results.every((r) => r.matched);
    this.dictDone = allHit;
    return { results, allHit, missing: results.filter((r) => !r.matched).map((r) => r.word) };
  }

  renderWordDictation(q) {
    const words = Array.isArray(q.words) ? q.words : [];
    const resMap = new Map((this.dictWordResults || []).map((r) => [r.word, r.matched]));

    this.stageEl.innerHTML = `
      <div class="quest-card-panel story-header-compact">
        <div style="min-width:0;flex:1;">
          <div class="quest-headline is-primary-question" style="margin:0;">✏️ ${cleanQuestDisplayTitle(q.title, false)}</div>
          <div class="cn-dict-sub">${escapeHtml(q.promptCn)}</div>
        </div>
        <span class="zone-pill gold">共 ${words.length} 个词</span>
      </div>

      <div class="quest-card-panel cn-dict-grid">
        ${words
          .map((item, idx) => {
            const checked = resMap.has(item.word);
            const ok = resMap.get(item.word) === true;
            return `
              <div class="cn-dict-card ${checked ? (ok ? 'is-ok' : 'is-miss') : ''}">
                <div class="cn-dict-idx">${idx + 1}</div>
                <div class="cn-dict-pinyin">${escapeHtml(item.pinyin)}</div>
                <div class="cn-dict-context">${escapeHtml(item.context)}</div>
                <div class="cn-dict-tip">💡 ${escapeHtml(item.tip)}</div>
                ${
                  checked
                    ? `<div class="cn-dict-badge ${ok ? 'ok' : 'miss'}">${ok ? `✅ ${escapeHtml(item.word)}` : '✏️ 再检查一下'}</div>`
                    : `<div class="cn-dict-blank">（请写在本子上）</div>`
                }
              </div>
            `;
          })
          .join('')}
      </div>

      <div class="quest-card-panel cn-dict-action-bar">
        <div class="cn-dict-btns">
          <button type="button" id="btn-dict-cam" class="tool-btn primary-fire-btn cn-big-action" ${this.dictBusy ? 'disabled' : ''}>
            ${this.dictBusy ? '🔍 正在看你写的字…' : '📸 写好啦，拍本子交卷'}
          </button>
          <label class="tool-btn ww-upload-lbl" style="min-height:48px;">
            🖼️ 选照片
            <input id="input-dict-file" type="file" accept="image/*" capture="environment" style="display:none;" />
          </label>
        </div>

        <div class="cn-dict-check-row">
          ${
            this.dictPhotoUrl
              ? `<img src="${this.dictPhotoUrl}" alt="听写本照片" class="ww-photo-thumb" style="width:110px;height:68px;" />`
              : ''
          }
          <div style="flex:1;min-width:220px;display:flex;flex-direction:column;gap:6px;">
            <div style="font-size:0.86rem;color:#90caf9;font-weight:700;">
              ${escapeHtml(this.dictStatus || `把 ${words.length} 个词语工整写在一张纸上，拍清楚一次核对完！`)}
            </div>
            <div style="display:flex;gap:8px;align-items:center;">
              <input id="dict-manual-input" type="text" class="cn-dict-input" placeholder="拍完这里会显示认出的词语，也可核对修改…" value="${escapeHtml(this.dictText)}" />
              <button type="button" id="btn-dict-check" class="tool-btn" style="min-height:42px;white-space:nowrap;">✓ 核对词语</button>
            </div>
          </div>
        </div>
      </div>
    `;

    const handleDictCheck = () => {
      const val = (document.getElementById('dict-manual-input')?.value ?? this.dictText).trim();
      this.dictText = val;
      if (!val) {
        this.dictStatus = '先拍下写字本，或在右边输入核对的词语哦！';
        this.render();
        return;
      }
      const { allHit, missing } = this.evaluateDictationWords(val);
      if (allHit) {
        this.dictStatus = '太棒啦！全部词语都写对啦！';
        playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
        this.render();
        this.scheduleAutoCheck(false);
      } else {
        this.dictStatus = `还有 ${missing.length} 个词语没对上，对照拼音和提示检查重写，再拍一次吧！`;
        playSfx('sfx_bounce.mp3', this.getSettings().sfxEnabled);
        this.render();
        if (this.onWrongAttempt) this.onWrongAttempt(`漏写或写错词语：${missing.join('、')}`);
      }
    };

    const handleDictPhoto = async (dataUrl) => {
      this.dictPhotoUrl = dataUrl;
      this.dictBusy = true;
      this.dictStatus = '老师正在仔细看你写的词语…';
      this.render();
      const res = await recognizePassageWithDeepSeek({
        imageDataUrl: dataUrl,
        maxChars: 120,
        settings: this.getSettings()
      });
      this.dictBusy = false;
      if (res.ok && res.text) {
        this.dictText = res.text;
        const { allHit, missing } = this.evaluateDictationWords(res.text);
        if (allHit) {
          this.dictStatus = '太棒啦！整页词语全都写对啦！';
          playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
          this.render();
          this.scheduleAutoCheck(false);
        } else {
          this.dictStatus = `看清了大部分字！还有 ${missing.length} 个词请核对修改或重写后再拍！`;
          playSfx('sfx_bounce.mp3', this.getSettings().sfxEnabled);
          this.render();
          if (this.onWrongAttempt) this.onWrongAttempt(`待核对词语：${missing.join('、')}`);
        }
      } else {
        this.dictStatus = res.message || '照片有点模糊，可以重拍一张，或在下面核对输入！';
        this.render();
      }
    };

    document.getElementById('btn-dict-cam')?.addEventListener('click', () => {
      openCameraCaptureModal({
        cropMode: 'wide',
        title: `📸 拍下这 ${words.length} 个词语`,
        guideText: '把写好的整行词语对准红框，光线亮一点拍清楚！',
        onCaptured: handleDictPhoto
      });
    });

    document.getElementById('input-dict-file')?.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const processed = await preprocessPhotoForOcr(file, { cropMode: 'wide', maxWidth: 1200, enhance: true });
        await handleDictPhoto(processed.dataUrl);
      } catch (_err) {
        this.dictStatus = '照片没读出来，请重新拍一张试试！';
        this.render();
      }
    });

    document.getElementById('dict-manual-input')?.addEventListener('input', (e) => {
      this.dictText = e.target.value;
    });
    document.getElementById('btn-dict-check')?.addEventListener('click', handleDictCheck);
  }

  // --------------------------------------------------------------------------
  // 1.7 短文阅读理解（左文右题双栏试卷：3 道选择题 + 第 4 题开口说 AI 把关）
  // --------------------------------------------------------------------------
  renderReadingComprehension(q) {
    const subs = Array.isArray(q.subQuestions) ? q.subQuestions : [];
    const cur = subs[this.readSubIdx] || subs[0];
    const circNums = ['①', '②', '③', '④', '⑤', '⑥'];
    const doneCnt = this.readAnswers.filter(Boolean).length;
    const isOral = cur && cur.kind === 'oral';

    this.stageEl.innerHTML = `
      <div class="quest-card-panel story-header-compact">
        <div class="quest-headline is-primary-question" style="margin:0;">📖 ${cleanQuestDisplayTitle(q.title, false)}</div>
        <div class="cn-read-dots">
          ${subs
            .map((_, idx) => {
              const cls = this.readAnswers[idx] ? 'is-done' : idx === this.readSubIdx ? 'is-active' : '';
              return `<button type="button" class="cn-read-dot ${cls}" data-read-jump="${idx}">${idx + 1}</button>`;
            })
            .join('')}
          <span class="zone-pill gold" style="margin-left:6px;">${doneCnt}/${subs.length}</span>
        </div>
      </div>

      <div class="quest-card-panel cn-reading-layout">
        <article class="cn-passage-pane">
          <h3 class="cn-passage-title">《${escapeHtml(q.passageTitle || '')}》</h3>
          <div class="cn-passage-body">
            ${(q.paragraphs || [])
              .map(
                (p, i) => `<p><span class="cn-para-num">${circNums[i] || `${i + 1}.`}</span>${escapeHtml(p)}</p>`
              )
              .join('')}
          </div>
        </article>

        <section class="cn-question-pane">
          <div class="cn-subq-prompt">${escapeHtml(cur ? cur.prompt : '')}</div>
          ${
            isOral
              ? `
                <div class="cn-oral-actions">
                  <button type="button" id="btn-read-oral-rec" class="tool-btn primary-fire-btn cn-big-action" ${this.readOralBusy ? 'disabled' : ''}>
                    ${this.readOralRecording ? '⏹ 说完啦，请老师听' : '🎙️ 开口回答'}
                  </button>
                  ${
                    this.readOralAudioUrl
                      ? `<button type="button" id="btn-read-oral-play" class="tool-btn" style="min-height:48px;">▶️ 回放</button>`
                      : ''
                  }
                </div>
                <div class="cn-transcript-card">
                  <div class="cn-transcript-head">
                    <span>💬 我的回答（如果听偏个别字可微调）：</span>
                    ${this.readOralStatus ? `<span class="cn-live-tip">${escapeHtml(this.readOralStatus)}</span>` : ''}
                  </div>
                  <textarea id="read-oral-ta" class="ww-textarea cn-oral-ta" rows="2" placeholder="点击「开口回答」大声说出你的想法…">${escapeHtml(this.readOralTranscript)}</textarea>
                  <div class="cn-oral-submit-row">
                    <button type="button" id="btn-read-oral-eval" class="tool-btn primary-fire-btn" ${this.readOralBusy || this.readOralRecording ? 'disabled' : ''}>
                      ${this.readOralBusy ? '正在认真听…' : '✨ 提交回答'}
                    </button>
                    ${
                      this.readOralAttempts >= 2 && !this.readAnswers[this.readSubIdx]
                        ? `<button type="button" id="btn-read-oral-parent-ok" class="tool-btn" style="border-color:#00e676;color:#b9f6ca;">👨‍👩‍👦 家人已听完，过关</button>`
                        : ''
                    }
                  </div>
                </div>
                ${this.renderOralFeedbackHtml(this.readOralResult)}
              `
              : `
                <div class="choice-list cn-read-choices">
                  ${((cur && cur.options) || [])
                    .map(
                      (opt) => `
                        <button type="button" class="choice-option-btn ${this.readSelected === opt.id ? 'selected' : ''}" data-read-opt="${opt.id}">
                          <span class="zone-pill ${this.readSelected === opt.id ? 'gold' : ''}">${opt.id.toUpperCase()}</span>
                          <span>${escapeHtml(opt.text)}</span>
                        </button>
                      `
                    )
                    .join('')}
                </div>
                ${
                  this.readFeedback
                    ? `<div class="cn-read-fb">${escapeHtml(this.readFeedback)}</div>`
                    : ''
                }
              `
          }
        </section>
      </div>
    `;

    this.stageEl.querySelectorAll('[data-read-jump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-read-jump'));
        if (idx >= 0 && idx < subs.length) {
          this.readSubIdx = idx;
          this.readSelected = null;
          this.readFeedback = '';
          this.render();
        }
      });
    });

    if (!isOral && cur) {
      this.stageEl.querySelectorAll('[data-read-opt]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const picked = btn.getAttribute('data-read-opt');
          this.readSelected = picked;
          if (picked === cur.answer) {
            this.readAnswers[this.readSubIdx] = true;
            this.readFeedback = `✅ 答对啦！${cur.explanation || ''}`;
            playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
            const allDone = this.readAnswers.every(Boolean);
            this.render();
            if (allDone) {
              this.scheduleAutoCheck(false);
            } else {
              window.setTimeout(() => {
                const nextIdx = this.readAnswers.findIndex((ok) => !ok);
                if (nextIdx >= 0 && this.quest && this.quest.type === 'reading_comprehension') {
                  this.readSubIdx = nextIdx;
                  this.readSelected = null;
                  this.readFeedback = '';
                  this.render();
                }
              }, 700);
            }
          } else {
            this.readFeedback = '💡 再回左边短文找一找原话，重新选一次吧！';
            playSfx('sfx_bounce.mp3', this.getSettings().sfxEnabled);
            this.render();
            if (this.onWrongAttempt) this.onWrongAttempt(`阅读第 ${this.readSubIdx + 1} 题选了 ${picked}`);
          }
        });
      });
      return;
    }

    // 第 4 题：开口说 AI 把关
    const ta = document.getElementById('read-oral-ta');
    ta?.addEventListener('input', () => {
      this.readOralTranscript = ta.value;
    });

    document.getElementById('btn-read-oral-play')?.addEventListener('click', () => {
      if (this.readOralAudioUrl) new Audio(this.readOralAudioUrl).play().catch(() => {});
    });

    const evalReadOral = async () => {
      const txt = (document.getElementById('read-oral-ta')?.value ?? this.readOralTranscript).trim();
      this.readOralTranscript = txt;
      this.readOralBusy = true;
      this.readOralStatus = '';
      this.render();

      const res = await evaluateOralExpressionWithAI({
        mode: 'reading_oral',
        title: q.passageTitle || q.title,
        promptCn: cur.prompt,
        passageText: (q.paragraphs || []).join('\n'),
        keyPoints: cur.keyPoints || [],
        transcript: txt,
        durationSec: this.readOralDuration || 4,
        settings: this.getSettings()
      });
      this.readOralBusy = false;
      this.readOralAttempts += 1;
      this.readOralResult = res;

      if (res.pass) {
        this.readAnswers[this.readSubIdx] = true;
        playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
        this.render();
        if (this.readAnswers.every(Boolean)) this.scheduleAutoCheck(false);
      } else {
        playSfx('sfx_bounce.mp3', this.getSettings().sfxEnabled);
        this.render();
        if (this.onWrongAttempt) this.onWrongAttempt(res.suggestion || '阅读开口说回答还不够贴合短文');
      }
    };

    document.getElementById('btn-read-oral-eval')?.addEventListener('click', evalReadOral);

    document.getElementById('btn-read-oral-parent-ok')?.addEventListener('click', () => {
      this.readAnswers[this.readSubIdx] = true;
      this.readOralResult = {
        pass: true,
        score: 85,
        praise: '回答得很清楚，家人点赞通过！',
        suggestion: ''
      };
      playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
      this.render();
      if (this.readAnswers.every(Boolean)) this.scheduleAutoCheck(false);
    });

    document.getElementById('btn-read-oral-rec')?.addEventListener('click', async () => {
      if (this.readOralRecording) {
        this.readOralRecording = false;
        this.iseRecorder.stopStoryRecording((info) => {
          this.readOralDuration = info.durationSec || 0;
          if (info.audioUrl) this.readOralAudioUrl = info.audioUrl;
          if (info.transcript) this.readOralTranscript = info.transcript;
          this.readOralStatus = '';
          evalReadOral();
        });
        return;
      }
      stopVoice();
      this.readOralRecording = true;
      this.readOralResult = null;
      this.readOralStatus = '正在听你回答…';
      this.render();
      await this.iseRecorder.startStoryRecording({
        onStatus: (msg) => {
          this.readOralStatus = msg;
          const el = this.stageEl.querySelector('.cn-live-tip');
          if (el) el.textContent = msg;
        },
        onTranscript: (liveText) => {
          this.readOralTranscript = liveText;
          const el = document.getElementById('read-oral-ta');
          if (el) el.value = liveText;
        },
        onComplete: (info) => {
          this.readOralRecording = false;
          this.readOralDuration = info.durationSec || 0;
          if (info.audioUrl) this.readOralAudioUrl = info.audioUrl;
          if (info.transcript) this.readOralTranscript = info.transcript;
          this.readOralStatus = '';
          evalReadOral();
        }
      });
    });
  }

  // --------------------------------------------------------------------------
  // 1.8 压轴看图写话（极简大图 + 提示语 + 必用词语 + 拍照交卷严格 AI 批改）
  // --------------------------------------------------------------------------
  renderPictureWriting(q) {
    const words = Array.isArray(q.wordBank) ? q.wordBank : [];
    const targetChars = Number(q.minChars || 40);
    const rev = this.pwReviewResult;
    const hitSet = new Set((rev && Array.isArray(rev.usedGoodWords)) ? rev.usedGoodWords : []);
    const missSet = new Set((rev && !rev.pass && Array.isArray(rev.missingGoodWords)) ? rev.missingGoodWords : []);
    const showSample = this.pwShowSample || (rev && rev.pass);

    this.stageEl.innerHTML = `
      <div class="quest-card-panel story-header-compact">
        <div class="quest-headline is-primary-question" style="margin:0;">✍️ ${cleanQuestDisplayTitle(q.title, false)}</div>
        <span class="zone-pill gold">约 ${targetChars}+ 字</span>
      </div>

      <div class="quest-card-panel cn-simple-split">
        <div class="cn-simple-art">
          <div class="story-illustration-frame">${renderWritingIllustrationSvg(q.sceneKey)}</div>
          ${rev ? this.renderStrictWritingFeedbackHtml(rev) : ''}
          ${
            showSample
              ? `<div class="cn-sample-card"><strong>📖 范文小参考：</strong>${escapeHtml(q.sampleWriting || '')}</div>`
              : ''
          }
        </div>

        <div class="cn-simple-work">
          <div class="cn-simple-prompt">${escapeHtml(q.promptCn)}</div>

          <div class="cn-word-chips-box">
            <span class="cn-word-box-lbl">尽量用齐这些词：</span>
            <div class="cn-word-chips-row">
              ${words
                .map((w) => {
                  const isHit = hitSet.has(w);
                  const isMiss = missSet.has(w);
                  return `<span class="cn-static-word ${isHit ? 'is-hit' : isMiss ? 'is-miss' : ''}">${isHit ? '✅ ' : isMiss ? '➕ ' : ''}${escapeHtml(w)}</span>`;
                })
                .join('')}
            </div>
          </div>

          <div class="cn-oral-actions">
            <button type="button" id="btn-pw-cam" class="tool-btn primary-fire-btn cn-big-action" ${this.pwOcrBusy ? 'disabled' : ''}>
              ${this.pwOcrBusy ? '🔍 正在看你写的句子…' : '📸 写好啦，拍本子交卷'}
            </button>
            <label class="tool-btn ww-upload-lbl" style="min-height:40px;">
              🖼️ 选照片
              <input id="input-pw-file" type="file" accept="image/*" capture="environment" style="display:none;" />
            </label>
          </div>

          <div class="cn-transcript-card">
            <div class="cn-transcript-head">
              <span>${this.pwPhotoUrl ? '✅ 已拍好！请核对有没有认偏的字：' : '✏️ 写字本拍完，文字会自动出现在这里：'}</span>
              ${this.pwOcrStatus ? `<span class="cn-live-tip">${escapeHtml(this.pwOcrStatus)}</span>` : ''}
            </div>
            <div style="display:flex;gap:10px;align-items:flex-start;">
              ${this.pwPhotoUrl ? `<img src="${this.pwPhotoUrl}" alt="写话本照片" class="ww-photo-thumb" style="width:92px;height:62px;flex-shrink:0;" />` : ''}
              <textarea id="pw-textarea" class="ww-textarea cn-oral-ta" rows="2" placeholder="先用铅笔在写字本上写好拍照片，改错别字后再交卷批改…">${escapeHtml(this.pwText)}</textarea>
            </div>
            <div class="cn-oral-submit-row">
              <button type="button" id="btn-pw-review" class="tool-btn primary-fire-btn" ${this.pwReviewBusy ? 'disabled' : ''}>
                ${this.pwReviewBusy ? '正在认真批改…' : '⚡ 交卷请老师批改'}
              </button>
              ${
                !showSample && this.pwAttempts >= 1
                  ? `<button type="button" id="btn-pw-sample" class="tool-btn" style="min-height:38px;font-size:0.88rem;">👀 看看范文找灵感</button>`
                  : ''
              }
              ${
                this.pwAttempts >= 2 && !this.pwDone
                  ? `<button type="button" id="btn-pw-parent-ok" class="tool-btn" style="border-color:#00e676;color:#b9f6ca;">👨‍👩‍👦 家人已检查，过关</button>`
                  : ''
              }
            </div>
          </div>
        </div>
      </div>
    `;

    document.getElementById('btn-pw-sample')?.addEventListener('click', () => {
      this.pwShowSample = true;
      this.render();
    });

    const ta = document.getElementById('pw-textarea');
    ta?.addEventListener('input', () => {
      this.pwText = ta.value;
    });

    const handlePwPhoto = async (dataUrl) => {
      this.pwPhotoUrl = dataUrl;
      this.pwOcrBusy = true;
      this.pwOcrStatus = '正在看你的字…';
      this.render();
      const res = await recognizePassageWithDeepSeek({
        imageDataUrl: dataUrl,
        maxChars: 600,
        settings: this.getSettings()
      });
      this.pwOcrBusy = false;
      this.pwOcrStatus = res.ok ? '核对一下文字就可以交卷啦' : (res.message || '');
      if (res.ok && res.text) {
        this.pwText = res.text;
        playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
      }
      this.render();
    };

    document.getElementById('btn-pw-cam')?.addEventListener('click', () => {
      openCameraCaptureModal({
        cropMode: 'wide',
        title: `📸 拍下《${q.title}》写话本`,
        guideText: '把整段写话放进红框里，光线亮一点拍清楚！',
        onCaptured: handlePwPhoto
      });
    });

    document.getElementById('input-pw-file')?.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const processed = await preprocessPhotoForOcr(file, { cropMode: 'wide', maxWidth: 1200, enhance: true });
        await handlePwPhoto(processed.dataUrl);
      } catch (_err) {
        this.pwOcrStatus = '照片没读出来，请再拍一张试试！';
        this.render();
      }
    });

    document.getElementById('btn-pw-review')?.addEventListener('click', async () => {
      this.pwText = (document.getElementById('pw-textarea')?.value ?? this.pwText).trim();
      this.pwReviewBusy = true;
      this.render();
      const r = await reviewWritingWithAI({
        quest: q,
        studentText: this.pwText,
        pickedWords: words,
        settings: this.getSettings()
      });
      this.pwReviewBusy = false;
      this.pwAttempts += 1;
      this.pwReviewResult = r;
      if (this.onWritingLogged) {
        this.onWritingLogged({
          questId: q.id,
          stageTag: q.stageTag || q.stageId || '',
          title: q.title,
          level: q.writingLevel || 'essay',
          studentText: this.pwText,
          score: r.score,
          pass: r.pass,
          cnCount: r.cnCount,
          elements: r.elements,
          praise: r.praise,
          fixes: r.fixes,
          polishedSentence: r.polishedSentence,
          source: r.source
        });
      }
      if (r.pass) {
        this.pwDone = true;
        playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
        this.render();
        this.scheduleAutoCheck(false);
      } else {
        playSfx('sfx_bounce.mp3', this.getSettings().sfxEnabled);
        this.render();
        if (this.onWrongAttempt) this.onWrongAttempt('看图写话还需补充修改');
      }
    });

    document.getElementById('btn-pw-parent-ok')?.addEventListener('click', () => {
      this.pwDone = true;
      this.pwReviewResult = {
        pass: true,
        score: 88,
        cnCount: (this.pwText.match(/[\u4e00-\u9fa5]/g) || []).length,
        elements: { time: true, who: true, where: true, what: true },
        usedGoodWords: words,
        missingGoodWords: [],
        praise: '家人已检查本子并点赞过关！',
        fixes: [],
        polishedSentence: ''
      };
      playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
      this.render();
      this.scheduleAutoCheck(false);
    });
  }

  renderStrictWritingFeedbackHtml(review) {
    const html = renderWritingReviewCardHtml(review);
    if (!Array.isArray(review.missingGoodWords) || review.missingGoodWords.length === 0 || review.pass) {
      return html;
    }
    return html.replace(
      '</div>\n      <p class="wr-review-praise">',
      `</div><div class="cn-miss-words-strip">还差这些词语没用上：<strong>${review.missingGoodWords.map(escapeHtml).join('、')}</strong>（补进写字本再拍一次哦！）</div><p class="wr-review-praise">`
    );
  }

  // --------------------------------------------------------------------------
  // 2. Story / Dictionary Sequence Ordering
  // --------------------------------------------------------------------------
  shuffledPool(items) {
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
  // 3. Sentence Pattern Splicing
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
  // 4. Choice Cards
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
        return { ok: true, isPoemIce: true, message: `⚡ 古诗朗读过关，得分 ${this.iseScoreResult.totalScore}/100！` };
      }
      return {
        ok: false,
        wrongAnswer: this.iseScoreResult ? `朗读得分 ${this.iseScoreResult.totalScore}` : '尚未朗读',
        message: '点击“🎙️ 大声朗读”，把古诗读顺畅就能过关哦！'
      };
    }

    if (q.type === 'story_picture') {
      if (this.storyDone) {
        return { ok: true, message: this.storyEvalResult?.praise || '🎉 看图说话太精彩啦！' };
      }
      return { ok: false, wrongAnswer: '看图说话未达标', message: '点击“🎙️ 看图说一说”，尽量用上提示词语再请老师评一评！' };
    }

    if (q.type === 'word_dictation') {
      if (this.dictDone) {
        return { ok: true, message: '🎉 这组词语全部写对啦！' };
      }
      return { ok: false, wrongAnswer: '听写未全部匹配', message: '先把全部词语工整写在本子上，拍清楚交卷核对吧！' };
    }

    if (q.type === 'reading_comprehension') {
      const subs = Array.isArray(q.subQuestions) ? q.subQuestions : [];
      if (subs.length > 0 && this.readAnswers.length === subs.length && this.readAnswers.every(Boolean)) {
        return { ok: true, message: '🎉 短文阅读理解全部答对啦！' };
      }
      const nextIdx = this.readAnswers.findIndex((ok) => !ok);
      return {
        ok: false,
        wrongAnswer: `阅读第${nextIdx + 1}题未完成`,
        message: `还有第 ${nextIdx + 1} 小题没完成呢，回左边短文找找答案吧！`
      };
    }

    if (q.type === 'picture_writing') {
      if (this.pwDone) {
        return { ok: true, message: this.pwReviewResult?.praise || '🎉 看图写话大通关！' };
      }
      return { ok: false, wrongAnswer: '看图写话未达标', message: '把提示词尽量用齐、写满目标字数，拍本子交卷批改通过后再闯关！' };
    }

    if (q.type === 'order_cards') {
      const exact =
        this.orderedIds.length === q.correctOrder.length &&
        q.correctOrder.every((id, idx) => this.orderedIds[idx] === id);
      if (exact) return { ok: true, message: '⚡ 顺序完全正确！' };
      return { ok: false, wrongAnswer: `order=${this.orderedIds.join(',')}`, message: '顺序还差一点点，按先后顺序从头再检查一遍哦！' };
    }

    if (q.type === 'splice_sentence') {
      const match = q.correctOrders.some(
        (validArr) =>
          validArr.length === this.orderedIds.length &&
          validArr.every((id, idx) => this.orderedIds[idx] === id)
      );
      if (match) return { ok: true, message: '⚡ 句子拼装真通顺！' };
      return { ok: false, wrongAnswer: `spliced=${this.orderedIds.join(',')}`, message: '大声读一遍拼好的句子，看看顺不顺畅哦！' };
    }

    if (q.type === 'choice_card') {
      if (this.selectedChoice === q.answer) return { ok: true, message: '⚡ 答对啦！' };
      return { ok: false, wrongAnswer: `picked=${this.selectedChoice || 'none'}`, message: '再仔细读一遍题目要求，重新选一次吧！' };
    }

    return { ok: false, message: '请再检查一次！' };
  }
}
