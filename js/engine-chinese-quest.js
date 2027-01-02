// ============================================================================
// engine-chinese-quest.js — 二年级语文闯关引擎（v34 全面升级）
// - ise_poem              : 古诗朗读（界面纯净无技术徽章）
// - story_picture         : 极简看图说话（大图 + 提示语 + 必用词 + 语音转写 + AI 把关）
// - word_dictation        : 看拼音写词语（3–4 词写在一张本子上一次拍完交卷 + 逐词核对）
// - reading_comprehension : 短文阅读理解（左文右题：3 选择 + 第 4 题开口说 AI 把关）
// - picture_writing       : 压轴看图写话（极简大图 + 提示语 + 必用词 + 拍照批改把关）
// - order_cards / splice_sentence / choice_card : 句式、排序与基础辨析
// ============================================================================

import { playVoice, stopVoice, playSfx, cleanQuestDisplayTitle } from './asset-manager.js?v=v59';
import {
  recognizePassageWithDeepSeek,
  reviewWritingWithAI,
  evaluateOralExpressionWithAI,
  matchPromptWordUsed
} from './api-deepseek.js?v=v56';
import { renderStoryIllustrationSvg, bindStoryArtZoom } from './story-illustrations.js?v=v56';
import { renderWritingIllustrationSvg } from './writing-illustrations.js?v=v56';
import { renderIntelAndScaffoldHtml, bindScaffoldToggle } from './engine-upgrade-mode.js?v=v56';
import { openCameraCaptureModal, preprocessPhotoForOcr, renderWritingReviewCardHtml } from './engine-writing-photo.js?v=v59';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const CIRC_SENT_NUMS = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩'];

/**
 * 将中文口语转写按标点温柔切分为可单独重说的句子数组
 */
export function splitChineseSentences(rawText) {
  const clean = String(rawText || '').trim();
  if (!clean) return [];
  const primary = clean.match(/[^。！？!?；;\n]+[。！？!?；;]?/g) || [clean];
  const out = [];
  for (const seg of primary) {
    const t = seg.trim();
    if (!t) continue;
    const cnLen = (t.match(/[\u4e00-\u9fa5]/g) || []).length;
    if (cnLen > 26 && /[，,]/.test(t)) {
      const subs = t.match(/[^，,]+[，,]?/g) || [t];
      for (const s of subs) {
        const st = s.trim();
        if (st) out.push(st);
      }
    } else {
      out.push(t);
    }
  }
  return out;
}

export function joinChineseSentences(list) {
  if (!Array.isArray(list)) return '';
  return list.map((s) => String(s || '').trim()).filter(Boolean).join('');
}

export class ChineseQuestEngine {
  constructor({ stageEl, fx, iseRecorder, getSettings, onAutoPass, onWrongAttempt, onAutoMistake, onWritingLogged, onActiveSubQuestChange }) {
    this.stageEl = stageEl;
    this.fx = fx;
    this.iseRecorder = iseRecorder;
    this.getSettings = getSettings;
    this.onAutoPass = onAutoPass;
    this.onWrongAttempt = onWrongAttempt;
    this.onAutoMistake = onAutoMistake;
    this.onWritingLogged = onWritingLogged;
    this.onActiveSubQuestChange = onActiveSubQuestChange || null;

    this.quest = null;
    this.selectedChoice = null;
    this.orderedIds = [];
    this.iseScoreResult = null;
    this.isRecording = false;
    this.voiceAttempts = 0;

    // 极简看图说话状态（含实时字幕 + 按句选句重说）
    this.storyRecording = false;
    this.storyDone = false;
    this.storyAudioUrl = null;
    this.storyTranscript = '';
    this.storySentences = [];
    this.storySelectedIdx = -1;
    this.storyRecordMode = 'full'; // 'full' | 'replace' | 'append'
    this.storyLivePartial = '';
    this.storyManualEdit = false;
    this.storyErrorHint = '';
    this.storyLastDuration = 0;
    this.storyStatusText = '';
    this.storyEvalBusy = false;
    this.storyEvalResult = null;
    this.storyAttempts = 0;

    // 看拼音写词语（3–4 词一次拍）状态
    this.dictPhotoUrl = '';
    this.dictPhotoUrls = [];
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
    this.readOralSentences = [];
    this.readOralSelectedIdx = -1;
    this.readOralRecordMode = 'full'; // 'full' | 'replace' | 'append'
    this.readOralLivePartial = '';
    this.readOralManualEdit = false;
    this.readOralErrorHint = '';
    this.readOralDuration = 0;
    this.readOralAudioUrl = null;
    this.readOralStatus = '';
    this.readOralBusy = false;
    this.readOralResult = null;
    this.readOralAttempts = 0;
    this.readFeedback = '';

    // 压轴看图写话状态
    this.pwPhotoUrl = '';
    this.pwPhotoUrls = [];
    this.pwText = '';
    this.pwOcrBusy = false;
    this.pwOcrStatus = '';
    this.pwReviewBusy = false;
    this.pwReviewResult = null;
    this.pwDone = false;
    this.pwAttempts = 0;
    this.pwShowSample = false;

    // v42 防蒙猜填空状态（choice_card.fillSpec 与 reading_comprehension.fill）
    this.cnFillValues = [];
    this.cnFillFocusIdx = 0;
    this.cnFillFeedback = '';
    this.cnFillErr = false;
    this.readFillValues = {};
    this.readFillFocusIdx = {};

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
    this.storySentences = [];
    this.storySelectedIdx = -1;
    this.storyRecordMode = 'full';
    this.storyLivePartial = '';
    this.storyManualEdit = false;
    this.storyErrorHint = '';
    this.storyLastDuration = 0;
    this.storyStatusText = '';
    this.storyEvalBusy = false;
    this.storyEvalResult = null;
    this.storyAttempts = 0;

    this.dictPhotoUrl = '';
    this.dictPhotoUrls = [];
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
    this.readOralSentences = [];
    this.readOralSelectedIdx = -1;
    this.readOralRecordMode = 'full';
    this.readOralLivePartial = '';
    this.readOralManualEdit = false;
    this.readOralErrorHint = '';
    this.readOralDuration = 0;
    this.readOralStatus = '';
    this.readOralBusy = false;
    this.readOralResult = null;
    this.readOralAttempts = 0;
    this.readFeedback = '';

    this.pwPhotoUrl = '';
    this.pwPhotoUrls = [];
    this.pwText = '';
    this.pwOcrBusy = false;
    this.pwOcrStatus = '';
    this.pwReviewBusy = false;
    this.pwReviewResult = null;
    this.pwDone = false;
    this.pwAttempts = 0;
    this.pwShowSample = false;

    this.cnFillValues = (quest && quest.fillSpec && Array.isArray(quest.fillSpec.blanks))
      ? quest.fillSpec.blanks.map(() => '')
      : [];
    this.cnFillFocusIdx = 0;
    this.cnFillFeedback = '';
    this.cnFillErr = false;
    this.readFillValues = {};
    this.readFillFocusIdx = {};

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
  getOralLiveCombinedText(prefix) {
    const sents = prefix === 'story' ? this.storySentences : this.readOralSentences;
    const mode = prefix === 'story' ? this.storyRecordMode : this.readOralRecordMode;
    const selIdx = prefix === 'story' ? this.storySelectedIdx : this.readOralSelectedIdx;
    const live = (prefix === 'story' ? this.storyLivePartial : this.readOralLivePartial) || '';
    const recording = prefix === 'story' ? this.storyRecording : this.readOralRecording;

    if (!recording) {
      return joinChineseSentences(sents) || (prefix === 'story' ? this.storyTranscript : this.readOralTranscript) || '';
    }
    if (mode === 'replace' && selIdx >= 0 && selIdx < sents.length) {
      const next = [...sents];
      next[selIdx] = live || next[selIdx];
      return joinChineseSentences(next);
    }
    if (mode === 'append') {
      return joinChineseSentences([...sents, live]);
    }
    return live || joinChineseSentences(sents);
  }

  updateStoryWordBadgesLive(words, fullText) {
    const evalRes = this.storyEvalResult;
    this.stageEl.querySelectorAll('[data-story-word]').forEach((el) => {
      const w = el.getAttribute('data-story-word') || '';
      const liveHit = matchPromptWordUsed(fullText, w);
      const evalHit = evalRes && Array.isArray(evalRes.usedWords) && evalRes.usedWords.includes(w);
      const miss = evalRes && !evalRes.pass && !liveHit && Array.isArray(evalRes.missingWords) && evalRes.missingWords.includes(w);
      el.classList.toggle('is-hit', Boolean(liveHit || evalHit));
      el.classList.toggle('is-miss', Boolean(miss));
      el.textContent = `${liveHit || evalHit ? '✅ ' : ''}${w}`;
    });
  }

  renderOralSentenceListHtml({ prefix, sentences, selectedIdx, recording, recordMode, livePartial }) {
    if (!Array.isArray(sentences) || sentences.length === 0) return '';
    return `
      <div class="cn-sent-list" id="${prefix}-sent-list">
        ${sentences
          .map((s, idx) => {
            const isSel = selectedIdx === idx;
            const isRecTarget = recording && recordMode === 'replace' && selectedIdx === idx;
            const numLabel = CIRC_SENT_NUMS[idx] || `${idx + 1}.`;
            const bodyTxt = isRecTarget
              ? (livePartial ? `${escapeHtml(livePartial)}` : '<em class="cn-sent-listening">🔴 正在听你重说这一句…</em>')
              : escapeHtml(s);
            return `
              <div class="cn-sent-item ${isSel ? 'is-selected' : ''} ${isRecTarget ? 'is-recording-target' : ''}" data-${prefix}-sel="${idx}" role="button" tabindex="0">
                <span class="cn-sent-num">${numLabel}</span>
                <span class="cn-sent-text" id="${prefix}-sent-text-${idx}">${bodyTxt}</span>
                ${
                  recording
                    ? (isRecTarget ? `<span class="cn-sent-rec-dot" aria-hidden="true"></span>` : '')
                    : `<span class="cn-sent-acts">
                        <button type="button" class="cn-sent-mini-btn" data-${prefix}-rerec="${idx}" title="重说第 ${idx + 1} 句">🎙️ 重说</button>
                        <button type="button" class="cn-sent-mini-btn is-del" data-${prefix}-del="${idx}" title="删掉这一句" aria-label="删除第 ${idx + 1} 句">✕</button>
                      </span>`
                }
              </div>
            `;
          })
          .join('')}
      </div>
    `;
  }

  renderStoryPicture(q) {
    const words = Array.isArray(q.wordBank) ? q.wordBank : [];
    const evalRes = this.storyEvalResult;
    const intelHtml = renderIntelAndScaffoldHtml(q, this.scaffoldOpen);
    const displayPrompt = String(q.promptCn || '').replace(
      /[，,][^，。！？]*(?:先抓四要素|四要素|选好词|再大声讲)[^。！？]*[。！？]?/g,
      '，请尽量用上下面这些词语，大声把故事说一说！'
    );
    const hasSents = this.storySentences.length > 0;
    const hasSel = hasSents && this.storySelectedIdx >= 0 && this.storySelectedIdx < this.storySentences.length;
    const liveFullText = this.getOralLiveCombinedText('story');
    const showTextarea = !hasSents || this.storyManualEdit;
    const recBtnLabel = this.storyRecording
      ? (this.storyRecordMode === 'replace' && hasSel
          ? `⏹ 说完第 ${this.storySelectedIdx + 1} 句`
          : this.storyRecordMode === 'append'
          ? '⏹ 加完这句啦'
          : '⏹ 说完啦，交给老师听')
      : (hasSel
          ? `🎙️ 重说第 ${this.storySelectedIdx + 1} 句`
          : hasSents
          ? '➕ 接着再说一句'
          : '🎙️ 看图说一说');

    this.stageEl.innerHTML = `
      <div class="quest-card-panel story-header-compact">
        <div class="quest-headline is-primary-question" style="margin:0;">🗣️ ${cleanQuestDisplayTitle(q.title, false)}</div>
        <button type="button" id="btn-story-sample" class="tool-btn" style="flex-shrink:0;min-height:40px;">🔊 听范例</button>
      </div>
      ${intelHtml ? `<div class="quest-card-panel">${intelHtml}</div>` : ''}

      <div class="quest-card-panel cn-simple-split">
        <div class="cn-simple-art">
          <div class="story-illustration-frame" role="button" tabindex="0" aria-label="点击放大查看插图">${renderStoryIllustrationSvg(q.sceneKey)}</div>
          ${this.renderOralFeedbackHtml(evalRes)}
        </div>

        <div class="cn-simple-work">
          <div class="cn-simple-prompt">${escapeHtml(displayPrompt)}</div>

          <div class="cn-word-chips-box">
            <span class="cn-word-box-lbl">要用上的词语：</span>
            <div class="cn-word-chips-row">
              ${words
                .map((w) => {
                  const used = matchPromptWordUsed(liveFullText, w) || (evalRes && Array.isArray(evalRes.usedWords) && evalRes.usedWords.includes(w));
                  const miss = evalRes && !evalRes.pass && !used && Array.isArray(evalRes.missingWords) && evalRes.missingWords.includes(w);
                  return `<span class="cn-static-word ${used ? 'is-hit' : miss ? 'is-miss' : ''}" data-story-word="${escapeHtml(w)}">${used ? '✅ ' : ''}${escapeHtml(w)}</span>`;
                })
                .join('')}
            </div>
          </div>

          <div class="cn-oral-actions">
            <button type="button" id="btn-story-rec" class="tool-btn primary-fire-btn cn-big-action ${this.storyRecording ? 'is-live-rec' : ''}" ${this.storyEvalBusy ? 'disabled' : ''}>
              ${recBtnLabel}
            </button>
            ${
              !this.storyRecording && hasSel
                ? `<button type="button" id="btn-story-append" class="tool-btn cn-sub-action">➕ 接着再说一句</button>
                   <button type="button" id="btn-story-desel" class="tool-btn cn-sub-action">取消选中</button>`
                : !this.storyRecording && hasSents
                ? `<button type="button" id="btn-story-rerec-all" class="tool-btn cn-sub-action">🔄 全部重说</button>`
                : ''
            }
            ${
              !this.storyRecording && this.storyAudioUrl
                ? `<button type="button" id="btn-story-play-mine" class="tool-btn cn-sub-action">▶️ 回放</button>`
                : ''
            }
            <button type="button" id="btn-story-eval" class="tool-btn primary-fire-btn cn-sub-action" ${this.storyEvalBusy || this.storyRecording ? 'disabled' : ''}>
              ${this.storyEvalBusy ? '正在认真听…' : '✨ 请老师评一评'}
            </button>
            ${
              this.storyAttempts >= 2 && !this.storyDone
                ? `<button type="button" id="btn-story-parent-ok" class="tool-btn cn-sub-action" style="border-color:#00e676;color:#b9f6ca;">👨‍👩‍👦 家人已听完</button>`
                : ''
            }
          </div>

          <div class="cn-transcript-card">
            <div class="cn-transcript-head">
              <span>${hasSents ? '💬 我说的话（点任意一句就能重说哦）：' : '💬 我刚才说的话（同步显示在这里）：'}</span>
              <div class="cn-head-right">
                ${this.storyStatusText ? `<span class="cn-live-tip">${escapeHtml(this.storyStatusText)}</span>` : ''}
                ${hasSents && !this.storyRecording ? `<button type="button" id="btn-story-edit-toggle" class="cn-edit-toggle-btn">${this.storyManualEdit ? '✓ 完成改字' : '✏️ 改字'}</button>` : ''}
              </div>
            </div>

            ${
              this.storyRecording && this.storyRecordMode !== 'replace'
                ? `<div class="cn-live-caption" id="story-live-box">
                    <span class="cn-live-dot" aria-hidden="true"></span>
                    <span id="story-live-text">${this.storyLivePartial ? escapeHtml(this.storyLivePartial) : '正在听你说，说出来的字会立刻出现在这里…'}</span>
                  </div>`
                : ''
            }

            ${
              hasSents && !this.storyManualEdit
                ? this.renderOralSentenceListHtml({
                    prefix: 'story',
                    sentences: this.storySentences,
                    selectedIdx: this.storySelectedIdx,
                    recording: this.storyRecording,
                    recordMode: this.storyRecordMode,
                    livePartial: this.storyLivePartial
                  })
                : ''
            }

            ${
              showTextarea && !this.storyRecording
                ? `<textarea id="story-transcript-ta" class="ww-textarea cn-oral-ta" rows="2" placeholder="点击上方「看图说一说」大声说出你的故事，文字会同步出现在这里…">${escapeHtml(this.storyTranscript)}</textarea>`
                : ''
            }
          </div>
        </div>
      </div>
    `;

    document.getElementById('btn-story-sample')?.addEventListener('click', () => {
      playVoice(null, q.sampleStory, 'zh-CN', this.getSettings().sfxEnabled);
    });

    bindStoryArtZoom(this.stageEl, cleanQuestDisplayTitle(q.title, false));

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
      this.updateStoryWordBadgesLive(words, ta.value);
    });

    document.getElementById('btn-story-edit-toggle')?.addEventListener('click', () => {
      if (this.storyManualEdit) {
        const curTa = document.getElementById('story-transcript-ta');
        const nextTxt = (curTa ? curTa.value : this.storyTranscript).trim();
        this.storyTranscript = nextTxt;
        this.storySentences = splitChineseSentences(nextTxt);
        this.storySelectedIdx = -1;
        this.storyManualEdit = false;
      } else {
        this.storyTranscript = joinChineseSentences(this.storySentences) || this.storyTranscript;
        this.storyManualEdit = true;
      }
      this.render();
    });

    document.getElementById('btn-story-play-mine')?.addEventListener('click', () => {
      if (this.storyAudioUrl) new Audio(this.storyAudioUrl).play().catch(() => {});
    });

    document.getElementById('btn-story-desel')?.addEventListener('click', () => {
      this.storySelectedIdx = -1;
      this.render();
    });

    this.stageEl.querySelectorAll('[data-story-sel]').forEach((card) => {
      card.addEventListener('click', (e) => {
        if (this.storyRecording) return;
        if (e.target && e.target.closest('button')) return;
        const idx = Number(card.getAttribute('data-story-sel'));
        this.storySelectedIdx = this.storySelectedIdx === idx ? -1 : idx;
        this.render();
      });
    });

    this.stageEl.querySelectorAll('[data-story-del]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.storyRecording) return;
        const idx = Number(btn.getAttribute('data-story-del'));
        this.storySentences.splice(idx, 1);
        this.storyTranscript = joinChineseSentences(this.storySentences);
        if (this.storySelectedIdx === idx) this.storySelectedIdx = -1;
        else if (this.storySelectedIdx > idx) this.storySelectedIdx -= 1;
        this.storyEvalResult = null;
        this.storyStatusText = '';
        this.render();
      });
    });

    const runOralCheck = async () => {
      const taEl = document.getElementById('story-transcript-ta');
      const txt = (taEl ? taEl.value : (joinChineseSentences(this.storySentences) || this.storyTranscript)).trim();
      this.storyTranscript = txt;
      this.storySentences = splitChineseSentences(txt);
      this.storySelectedIdx = -1;
      this.storyManualEdit = false;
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

    const startStoryCapture = async (mode, replaceIdx = -1) => {
      stopVoice();
      this.storyRecordMode = mode;
      if (mode === 'replace') this.storySelectedIdx = replaceIdx;
      this.storyRecording = true;
      this.storyLivePartial = '';
      this.storyManualEdit = false;
      this.storyErrorHint = '';
      if (mode === 'full') this.storyEvalResult = null;
      this.storyStatusText = mode === 'replace'
        ? `正在听你重说第 ${replaceIdx + 1} 句…`
        : mode === 'append'
        ? '正在听你加新的一句…'
        : '正在听你说话…';
      this.render();

      const applyCompleted = (info) => {
        this.storyRecording = false;
        this.storyLivePartial = '';
        this.storyLastDuration = info.durationSec || 0;
        if (info.audioUrl) this.storyAudioUrl = info.audioUrl;
        const piece = String(info.transcript || '').trim();

        if (!piece) {
          this.storyStatusText = info.error || '刚才声音有点轻没听清，再大声说一遍或点“✏️ 改字”输入吧！';
          this.render();
          return;
        }

        if (mode === 'replace' && replaceIdx >= 0 && replaceIdx < this.storySentences.length) {
          this.storySentences[replaceIdx] = piece;
          this.storyTranscript = joinChineseSentences(this.storySentences);
          this.storySelectedIdx = -1;
          this.storyEvalResult = null;
          this.storyStatusText = `✅ 第 ${replaceIdx + 1} 句已更新！满意后点「✨ 请老师评一评」交卷啦！`;
          this.render();
          return;
        }

        if (mode === 'append') {
          const added = splitChineseSentences(piece);
          this.storySentences = [...this.storySentences, ...(added.length ? added : [piece])];
          this.storyTranscript = joinChineseSentences(this.storySentences);
          this.storySelectedIdx = -1;
          this.storyEvalResult = null;
          this.storyStatusText = '✅ 新句子加上啦！可以点任意一句重说，或点「✨ 请老师评一评」交卷！';
          this.render();
          return;
        }

        // full 模式：拆句上屏并自动评一次
        this.storyTranscript = piece;
        this.storySentences = splitChineseSentences(piece);
        this.storySelectedIdx = -1;
        this.storyStatusText = '';
        runOralCheck();
      };

      await this.iseRecorder.startStoryRecording({
        settings: this.getSettings(),
        onStatus: (msg) => {
          this.storyStatusText = msg;
          const el = this.stageEl.querySelector('.cn-live-tip');
          if (el) el.textContent = msg;
        },
        onTranscript: (liveText) => {
          this.storyLivePartial = liveText;
          if (mode === 'replace' && replaceIdx >= 0) {
            const sentEl = document.getElementById(`story-sent-text-${replaceIdx}`);
            if (sentEl) sentEl.textContent = liveText || '正在听你重说这一句…';
          } else {
            const boxEl = document.getElementById('story-live-text');
            if (boxEl) boxEl.textContent = liveText || '正在听你说，说出来的字会立刻出现在这里…';
          }
          const combined = this.getOralLiveCombinedText('story');
          this.updateStoryWordBadgesLive(words, combined);
        },
        onComplete: applyCompleted
      });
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

    this.stageEl.querySelectorAll('[data-story-rerec]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (this.storyRecording || this.storyEvalBusy) return;
        const idx = Number(btn.getAttribute('data-story-rerec'));
        await startStoryCapture('replace', idx);
      });
    });

    document.getElementById('btn-story-append')?.addEventListener('click', async () => {
      if (this.storyRecording || this.storyEvalBusy) return;
      await startStoryCapture('append', -1);
    });

    document.getElementById('btn-story-rerec-all')?.addEventListener('click', async () => {
      if (this.storyRecording || this.storyEvalBusy) return;
      this.storySentences = [];
      this.storyTranscript = '';
      this.storySelectedIdx = -1;
      await startStoryCapture('full', -1);
    });

    document.getElementById('btn-story-rec')?.addEventListener('click', async () => {
      if (this.storyRecording) {
        this.storyRecording = false;
        this.iseRecorder.stopStoryRecording();
        return;
      }
      if (hasSel) {
        await startStoryCapture('replace', this.storySelectedIdx);
      } else if (hasSents) {
        await startStoryCapture('append', -1);
      } else {
        await startStoryCapture('full', -1);
      }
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
              <div class="cn-dict-card ${checked ? (ok ? 'is-ok' : 'is-miss') : ''}" data-dict-idx="${idx}">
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
            ${this.dictBusy ? '🔍 正在看你写的字…' : this.dictPhotoUrls.length > 0 ? '📸 继续拍/加照片' : '📸 写好啦，拍本子交卷'}
          </button>
          <label class="tool-btn ww-upload-lbl" style="min-height:48px;">
            🖼️ 相册多选
            <input id="input-dict-file" type="file" accept="image/*" multiple style="display:none;" />
          </label>
          ${
            this.dictPhotoUrls.length > 0
              ? `<button type="button" id="btn-dict-clear-photos" class="tool-btn clear-btn" style="min-height:48px;">🗑️ 清空</button>`
              : ''
          }
        </div>

        <div class="cn-dict-check-row">
          ${
            this.dictPhotoUrls.length > 0
              ? `<div class="multi-photo-strip" style="max-width:300px;">
                  ${this.dictPhotoUrls
                    .map(
                      (url, idx) => `
                      <div class="multi-photo-thumb">
                        <img src="${url}" alt="听写本第 ${idx + 1} 张" />
                        <span class="multi-photo-idx">${idx + 1}</span>
                        <button type="button" class="multi-photo-del" data-dict-del-photo="${idx}" title="移除这张">×</button>
                      </div>`
                    )
                    .join('')}
                </div>`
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

    const handleDictPhotos = async (dataUrls) => {
      const list = Array.isArray(dataUrls) ? dataUrls.filter(Boolean) : [dataUrls].filter(Boolean);
      if (list.length === 0) return;
      this.dictPhotoUrls = [...this.dictPhotoUrls, ...list];
      this.dictPhotoUrl = this.dictPhotoUrls[this.dictPhotoUrls.length - 1] || '';
      this.dictBusy = true;
      const texts = [];
      let lastMsg = '';
      for (let i = 0; i < list.length; i += 1) {
        this.dictStatus = `老师正在仔细看第 ${i + 1} / ${list.length} 张照片的词语…`;
        this.render();
        const res = await recognizePassageWithDeepSeek({
          imageDataUrl: list[i],
          maxChars: 120,
          settings: this.getSettings()
        });
        if (res.ok && res.text && res.text.trim()) texts.push(res.text.trim());
        if (res.message) lastMsg = res.message;
      }
      this.dictBusy = false;
      if (texts.length > 0) {
        const cur = (this.dictText || '').trim();
        this.dictText = cur ? `${cur} ${texts.join(' ')}` : texts.join(' ');
        const { allHit, missing } = this.evaluateDictationWords(this.dictText);
        if (allHit) {
          this.dictStatus = `太棒啦！${this.dictPhotoUrls.length} 张照片合并后全部词语都写对啦！`;
          playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
          this.render();
          this.scheduleAutoCheck(false);
        } else {
          this.dictStatus = `已合并识别 ${texts.length}/${list.length} 张照片！还有 ${missing.length} 个词可补拍或核对修改！`;
          playSfx('sfx_bounce.mp3', this.getSettings().sfxEnabled);
          this.render();
          if (this.onWrongAttempt) this.onWrongAttempt(`待核对词语：${missing.join('、')}`);
        }
      } else {
        this.dictStatus = lastMsg || '照片有点模糊，可以补拍或重拍，或在下面核对输入！';
        this.render();
      }
    };

    document.getElementById('btn-dict-clear-photos')?.addEventListener('click', () => {
      this.dictPhotoUrls = [];
      this.dictPhotoUrl = '';
      this.dictText = '';
      this.dictStatus = '已清空照片，请重新拍照或从相册多选！';
      this.render();
    });
    document.querySelectorAll('[data-dict-del-photo]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const di = Number(btn.getAttribute('data-dict-del-photo'));
        if (!Number.isNaN(di)) {
          this.dictPhotoUrls.splice(di, 1);
          this.dictPhotoUrl = this.dictPhotoUrls[this.dictPhotoUrls.length - 1] || '';
          this.render();
        }
      });
    });

    document.getElementById('btn-dict-cam')?.addEventListener('click', () => {
      openCameraCaptureModal({
        cropMode: 'wide',
        title: `📸 拍下这 ${words.length} 个词语`,
        guideText: '把写好的词语对准红框，如果分了两页可连拍多张哦！',
        allowMultiple: true,
        onCapturedMany: handleDictPhotos
      });
    });

    document.getElementById('input-dict-file')?.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      if (files.length === 0) return;
      const urls = [];
      for (const file of files) {
        try {
          const processed = await preprocessPhotoForOcr(file, { cropMode: 'wide', maxWidth: 1200, enhance: true });
          urls.push(processed.dataUrl);
        } catch (_err) {}
      }
      if (urls.length > 0) {
        await handleDictPhotos(urls);
      } else {
        this.dictStatus = '照片没读出来，请重新拍一张试试！';
        this.render();
      }
    });

    document.getElementById('dict-manual-input')?.addEventListener('input', (e) => {
      this.dictText = e.target.value;
    });
    document.getElementById('btn-dict-check')?.addEventListener('click', handleDictCheck);
    if (this.onActiveSubQuestChange) {
      const pending = words.filter((w) => resMap.get(w.word) !== true);
      const targetList = pending.length > 0 ? pending : words;
      this.onActiveSubQuestChange({
        quest: q,
        subContextText: `看拼音写词语，当前待核对：${targetList.map((w) => `${w.pinyin}（${w.context || ''}）`).join('；')}`,
        standardAnswer: targetList.map((w) => `${w.word}（${w.tip || ''}）`).join('；'),
        anchorSelector: '.cn-dict-card:not(.is-ok)'
      });
    }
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
    const isReadFill = cur && cur.kind === 'fill';
    if (isReadFill) {
      const blanks = Array.isArray(cur.blanks) ? cur.blanks : [];
      if (!Array.isArray(this.readFillValues[this.readSubIdx]) || this.readFillValues[this.readSubIdx].length !== blanks.length) {
        this.readFillValues[this.readSubIdx] = blanks.map(() => '');
      }
      if (typeof this.readFillFocusIdx[this.readSubIdx] !== 'number') {
        this.readFillFocusIdx[this.readSubIdx] = 0;
      }
    }

    const buildReadFillHtml = () => {
      const blanks = Array.isArray(cur?.blanks) ? cur.blanks : [];
      const vals = this.readFillValues[this.readSubIdx] || blanks.map(() => '');
      const fIdx = Math.max(0, Math.min(blanks.length - 1, Number(this.readFillFocusIdx[this.readSubIdx] || 0)));
      const parts = String(cur?.template || '').split('___');
      let tplHtml = '';
      for (let i = 0; i < parts.length; i++) {
        tplHtml += escapeHtml(parts[i]);
        if (i < blanks.length) {
          const v = vals[i] || '';
          tplHtml += `<button type="button" class="cn-fill-slot ${fIdx === i ? 'is-focused' : ''} ${v ? 'is-filled' : ''}" data-rf-slot="${i}">${v ? escapeHtml(v) : '　　'}</button>`;
        }
      }
      const allFilled = blanks.length > 0 && vals.every((v) => String(v || '').trim().length > 0);
      return `
        <div class="cn-fill-sentence">${tplHtml}</div>
        <div class="cn-fill-input-row">
          <span class="cn-fill-lbl">第 ${fIdx + 1} 空输入：</span>
          <input id="rf-direct-input" type="text" class="cn-fill-input" value="${escapeHtml(vals[fIdx] || '')}" placeholder="可直接打字，或点下方词块" />
          <button type="button" id="btn-rf-clear" class="tool-btn clear-btn" style="min-height:38px;padding:4px 10px;font-size:0.84rem;">↺ 清空</button>
        </div>
        ${
          Array.isArray(cur?.chipPool) && cur.chipPool.length > 0
            ? `<div class="cn-fill-chip-wrap">
                <span class="cn-fill-chip-lbl">词块辅助袋（点选填入第 ${fIdx + 1} 空）：</span>
                <div class="cn-fill-chip-pool">
                  ${cur.chipPool.map((ch) => `<button type="button" class="cn-fill-chip-btn" data-rf-chip="${escapeHtml(ch)}">${escapeHtml(ch)}</button>`).join('')}
                </div>
              </div>`
            : ''
        }
        <div class="cn-oral-submit-row" style="margin-top:8px;">
          <button type="button" id="btn-rf-submit" class="tool-btn primary-fire-btn" style="min-height:46px;min-width:160px;" ${allFilled ? '' : 'disabled'}>⚡ 核对这一题</button>
        </div>
        ${this.readFeedback ? `<div class="cn-read-fb">${escapeHtml(this.readFeedback)}</div>` : ''}
      `;
    };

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
              .map((p, i) => {
                const sents = String(p || '').match(/[^。！？；]+[。！？；]?/g) || [String(p || '')];
                const spans = sents
                  .map((s, si) => `<span class="cn-passage-sent" data-para-idx="${i}" data-sent-idx="${i}_${si}">${escapeHtml(s)}</span>`)
                  .join('');
                return `<p><span class="cn-para-num">${circNums[i] || `${i + 1}.`}</span>${spans}</p>`;
              })
              .join('')}
          </div>
        </article>

        <section class="cn-question-pane">
          <div class="cn-subq-prompt" data-subq-idx="${this.readSubIdx}">${escapeHtml(cur ? cur.prompt : '')}</div>
          ${
            isOral
              ? (() => {
                  const hasReadSents = this.readOralSentences.length > 0;
                  const hasReadSel = hasReadSents && this.readOralSelectedIdx >= 0 && this.readOralSelectedIdx < this.readOralSentences.length;
                  const showReadTa = !hasReadSents || this.readOralManualEdit;
                  const readBtnLbl = this.readOralRecording
                    ? (this.readOralRecordMode === 'replace' && hasReadSel
                        ? `⏹ 说完第 ${this.readOralSelectedIdx + 1} 句`
                        : this.readOralRecordMode === 'append'
                        ? '⏹ 加完这句啦'
                        : '⏹ 说完啦，请老师听')
                    : (hasReadSel
                        ? `🎙️ 重说第 ${this.readOralSelectedIdx + 1} 句`
                        : hasReadSents
                        ? '➕ 接着再说一句'
                        : '🎙️ 开口回答');
                  return `
                    <div class="cn-oral-actions">
                      <button type="button" id="btn-read-oral-rec" class="tool-btn primary-fire-btn cn-big-action ${this.readOralRecording ? 'is-live-rec' : ''}" ${this.readOralBusy ? 'disabled' : ''}>
                        ${readBtnLbl}
                      </button>
                      ${
                        !this.readOralRecording && hasReadSel
                          ? `<button type="button" id="btn-read-oral-append" class="tool-btn cn-sub-action">➕ 接着再说一句</button>
                             <button type="button" id="btn-read-oral-desel" class="tool-btn cn-sub-action">取消选中</button>`
                          : !this.readOralRecording && hasReadSents
                          ? `<button type="button" id="btn-read-oral-rerec-all" class="tool-btn cn-sub-action">🔄 全部重说</button>`
                          : ''
                      }
                      ${
                        !this.readOralRecording && this.readOralAudioUrl
                          ? `<button type="button" id="btn-read-oral-play" class="tool-btn cn-sub-action">▶️ 回放</button>`
                          : ''
                      }
                    </div>
                    <div class="cn-transcript-card">
                      <div class="cn-transcript-head">
                        <span>${hasReadSents ? '💬 我的回答（点任意一句就能重说）：' : '💬 我的回答（同步显示在这里）：'}</span>
                        <div class="cn-head-right">
                          ${this.readOralStatus ? `<span class="cn-live-tip">${escapeHtml(this.readOralStatus)}</span>` : ''}
                          ${hasReadSents && !this.readOralRecording ? `<button type="button" id="btn-read-oral-edit-toggle" class="cn-edit-toggle-btn">${this.readOralManualEdit ? '✓ 完成改字' : '✏️ 改字'}</button>` : ''}
                        </div>
                      </div>
                      ${
                        this.readOralRecording && this.readOralRecordMode !== 'replace'
                          ? `<div class="cn-live-caption" id="read-oral-live-box">
                              <span class="cn-live-dot" aria-hidden="true"></span>
                              <span id="read-oral-live-text">${this.readOralLivePartial ? escapeHtml(this.readOralLivePartial) : '正在听你回答，说出来的字会立刻出现在这里…'}</span>
                            </div>`
                          : ''
                      }
                      ${
                        hasReadSents && !this.readOralManualEdit
                          ? this.renderOralSentenceListHtml({
                              prefix: 'read-oral',
                              sentences: this.readOralSentences,
                              selectedIdx: this.readOralSelectedIdx,
                              recording: this.readOralRecording,
                              recordMode: this.readOralRecordMode,
                              livePartial: this.readOralLivePartial
                            })
                          : ''
                      }
                      ${
                        showReadTa && !this.readOralRecording
                          ? `<textarea id="read-oral-ta" class="ww-textarea cn-oral-ta" rows="2" placeholder="点击「开口回答」大声说出你的想法…">${escapeHtml(this.readOralTranscript)}</textarea>`
                          : ''
                      }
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
                  `;
                })()
              : isReadFill
              ? buildReadFillHtml()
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

    if (this.onActiveSubQuestChange && cur) {
      this.onActiveSubQuestChange({
        quest: q,
        subContextText: `短文阅读第 ${this.readSubIdx + 1}/${subs.length} 小题：${cur.prompt}${cur.template ? ` ${cur.template}` : ''}`,
        standardAnswer: isOral
          ? (cur.sampleAnswer || (cur.keyPoints || []).join('、'))
          : isReadFill
          ? (cur.blanks || []).map((b, bi) => `空${bi + 1}:${b.answer}`).join('、') + (cur.explanation ? `（${cur.explanation}）` : '')
          : `${cur.answer || ''} ${cur.explanation || ''}`,
        anchorSelector: isReadFill ? '.cn-fill-slot.is-focused' : '.cn-subq-prompt'
      });
    }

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

    if (isReadFill && cur) {
      const blanks = Array.isArray(cur.blanks) ? cur.blanks : [];
      const vals = this.readFillValues[this.readSubIdx] || blanks.map(() => '');
      const fIdx = Math.max(0, Math.min(blanks.length - 1, Number(this.readFillFocusIdx[this.readSubIdx] || 0)));
      const normalizeFill = (s) => String(s || '').trim().replace(/\s+/g, '');

      this.stageEl.querySelectorAll('[data-rf-slot]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const idx = Number(btn.getAttribute('data-rf-slot'));
          this.readFillFocusIdx[this.readSubIdx] = idx;
          this.render();
        });
      });

      const directInput = document.getElementById('rf-direct-input');
      directInput?.addEventListener('input', () => {
        vals[fIdx] = directInput.value;
        this.readFillValues[this.readSubIdx] = vals;
        const submitBtn = document.getElementById('btn-rf-submit');
        if (submitBtn) submitBtn.disabled = !vals.every((v) => String(v || '').trim().length > 0);
        const slotEl = this.stageEl.querySelector(`[data-rf-slot="${fIdx}"]`);
        if (slotEl) {
          slotEl.textContent = directInput.value || '　　';
          slotEl.classList.toggle('is-filled', Boolean(directInput.value.trim()));
        }
      });
      directInput?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const nextEmpty = vals.findIndex((v, i) => i !== fIdx && !String(v || '').trim());
          if (nextEmpty >= 0) {
            this.readFillFocusIdx[this.readSubIdx] = nextEmpty;
            this.render();
          } else if (vals.every((v) => String(v || '').trim().length > 0)) {
            document.getElementById('btn-rf-submit')?.click();
          }
        }
      });

      this.stageEl.querySelectorAll('[data-rf-chip]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const chipVal = btn.getAttribute('data-rf-chip') || '';
          vals[fIdx] = chipVal;
          this.readFillValues[this.readSubIdx] = vals;
          playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
          const nextEmpty = vals.findIndex((v, i) => i > fIdx && !String(v || '').trim());
          const anyEmpty = nextEmpty >= 0 ? nextEmpty : vals.findIndex((v) => !String(v || '').trim());
          if (anyEmpty >= 0) this.readFillFocusIdx[this.readSubIdx] = anyEmpty;
          this.render();
        });
      });

      document.getElementById('btn-rf-clear')?.addEventListener('click', () => {
        this.readFillValues[this.readSubIdx] = blanks.map(() => '');
        this.readFillFocusIdx[this.readSubIdx] = 0;
        this.readFeedback = '';
        this.render();
      });

      document.getElementById('btn-rf-submit')?.addEventListener('click', () => {
        const allMatch = blanks.every((b, bi) => {
          const userVal = normalizeFill(vals[bi]);
          const accepted = [b.answer, ...(Array.isArray(b.accept) ? b.accept : [])].map(normalizeFill);
          return Boolean(userVal) && accepted.includes(userVal);
        });
        if (allMatch) {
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
            }, 680);
          }
        } else {
          this.readFeedback = '💡 有空不太贴合原文哦，再读一遍左边短文修改一下再核对吧！';
          playSfx('sfx_bounce.mp3', this.getSettings().sfxEnabled);
          this.render();
          if (this.onWrongAttempt) this.onWrongAttempt(`阅读第 ${this.readSubIdx + 1} 填空未全对`);
        }
      });
      return;
    }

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

    // 第 4 题：开口说（讯飞 IAT 实时字幕 + 选句重说 + AI 把关）
    const ta = document.getElementById('read-oral-ta');
    ta?.addEventListener('input', () => {
      this.readOralTranscript = ta.value;
    });

    document.getElementById('btn-read-oral-edit-toggle')?.addEventListener('click', () => {
      if (this.readOralManualEdit) {
        const curTa = document.getElementById('read-oral-ta');
        const nextTxt = (curTa ? curTa.value : this.readOralTranscript).trim();
        this.readOralTranscript = nextTxt;
        this.readOralSentences = splitChineseSentences(nextTxt);
        this.readOralSelectedIdx = -1;
        this.readOralManualEdit = false;
      } else {
        this.readOralTranscript = joinChineseSentences(this.readOralSentences) || this.readOralTranscript;
        this.readOralManualEdit = true;
      }
      this.render();
    });

    document.getElementById('btn-read-oral-desel')?.addEventListener('click', () => {
      this.readOralSelectedIdx = -1;
      this.render();
    });

    this.stageEl.querySelectorAll('[data-read-oral-sel]').forEach((card) => {
      card.addEventListener('click', (e) => {
        if (this.readOralRecording) return;
        if (e.target && e.target.closest('button')) return;
        const idx = Number(card.getAttribute('data-read-oral-sel'));
        this.readOralSelectedIdx = this.readOralSelectedIdx === idx ? -1 : idx;
        this.render();
      });
    });

    this.stageEl.querySelectorAll('[data-read-oral-del]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.readOralRecording) return;
        const idx = Number(btn.getAttribute('data-read-oral-del'));
        this.readOralSentences.splice(idx, 1);
        this.readOralTranscript = joinChineseSentences(this.readOralSentences);
        if (this.readOralSelectedIdx === idx) this.readOralSelectedIdx = -1;
        else if (this.readOralSelectedIdx > idx) this.readOralSelectedIdx -= 1;
        this.readOralResult = null;
        this.readOralStatus = '';
        this.render();
      });
    });

    document.getElementById('btn-read-oral-play')?.addEventListener('click', () => {
      if (this.readOralAudioUrl) new Audio(this.readOralAudioUrl).play().catch(() => {});
    });

    const evalReadOral = async () => {
      const taEl = document.getElementById('read-oral-ta');
      const txt = (taEl ? taEl.value : (joinChineseSentences(this.readOralSentences) || this.readOralTranscript)).trim();
      this.readOralTranscript = txt;
      this.readOralSentences = splitChineseSentences(txt);
      this.readOralSelectedIdx = -1;
      this.readOralManualEdit = false;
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

    const startReadCapture = async (mode, replaceIdx = -1) => {
      stopVoice();
      this.readOralRecordMode = mode;
      if (mode === 'replace') this.readOralSelectedIdx = replaceIdx;
      this.readOralRecording = true;
      this.readOralLivePartial = '';
      this.readOralManualEdit = false;
      this.readOralErrorHint = '';
      if (mode === 'full') this.readOralResult = null;
      this.readOralStatus = mode === 'replace'
        ? `正在听你重说第 ${replaceIdx + 1} 句…`
        : mode === 'append'
        ? '正在听你补充一句…'
        : '正在听你回答…';
      this.render();

      await this.iseRecorder.startStoryRecording({
        settings: this.getSettings(),
        onStatus: (msg) => {
          this.readOralStatus = msg;
          const el = this.stageEl.querySelector('.cn-live-tip');
          if (el) el.textContent = msg;
        },
        onTranscript: (liveText) => {
          this.readOralLivePartial = liveText;
          if (mode === 'replace' && replaceIdx >= 0) {
            const sentEl = document.getElementById(`read-oral-sent-text-${replaceIdx}`);
            if (sentEl) sentEl.textContent = liveText || '正在听你重说这一句…';
          } else {
            const boxEl = document.getElementById('read-oral-live-text');
            if (boxEl) boxEl.textContent = liveText || '正在听你回答，说出来的字会立刻出现在这里…';
          }
        },
        onComplete: (info) => {
          this.readOralRecording = false;
          this.readOralLivePartial = '';
          this.readOralDuration = info.durationSec || 0;
          if (info.audioUrl) this.readOralAudioUrl = info.audioUrl;
          const piece = String(info.transcript || '').trim();

          if (!piece) {
            this.readOralStatus = info.error || '刚才声音有点轻没听清，再大声说一遍或点“✏️ 改字”输入吧！';
            this.render();
            return;
          }

          if (mode === 'replace' && replaceIdx >= 0 && replaceIdx < this.readOralSentences.length) {
            this.readOralSentences[replaceIdx] = piece;
            this.readOralTranscript = joinChineseSentences(this.readOralSentences);
            this.readOralSelectedIdx = -1;
            this.readOralResult = null;
            this.readOralStatus = `✅ 第 ${replaceIdx + 1} 句已更新！满意后点「✨ 提交回答」！`;
            this.render();
            return;
          }

          if (mode === 'append') {
            const added = splitChineseSentences(piece);
            this.readOralSentences = [...this.readOralSentences, ...(added.length ? added : [piece])];
            this.readOralTranscript = joinChineseSentences(this.readOralSentences);
            this.readOralSelectedIdx = -1;
            this.readOralResult = null;
            this.readOralStatus = '✅ 新句子加上啦！满意后点「✨ 提交回答」！';
            this.render();
            return;
          }

          this.readOralTranscript = piece;
          this.readOralSentences = splitChineseSentences(piece);
          this.readOralSelectedIdx = -1;
          this.readOralStatus = '';
          evalReadOral();
        }
      });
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

    this.stageEl.querySelectorAll('[data-read-oral-rerec]').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (this.readOralRecording || this.readOralBusy) return;
        const idx = Number(btn.getAttribute('data-read-oral-rerec'));
        await startReadCapture('replace', idx);
      });
    });

    document.getElementById('btn-read-oral-append')?.addEventListener('click', async () => {
      if (this.readOralRecording || this.readOralBusy) return;
      await startReadCapture('append', -1);
    });

    document.getElementById('btn-read-oral-rerec-all')?.addEventListener('click', async () => {
      if (this.readOralRecording || this.readOralBusy) return;
      this.readOralSentences = [];
      this.readOralTranscript = '';
      this.readOralSelectedIdx = -1;
      await startReadCapture('full', -1);
    });

    document.getElementById('btn-read-oral-rec')?.addEventListener('click', async () => {
      if (this.readOralRecording) {
        this.readOralRecording = false;
        this.iseRecorder.stopStoryRecording();
        return;
      }
      const hasReadSents = this.readOralSentences.length > 0;
      const hasReadSel = hasReadSents && this.readOralSelectedIdx >= 0 && this.readOralSelectedIdx < this.readOralSentences.length;
      if (hasReadSel) {
        await startReadCapture('replace', this.readOralSelectedIdx);
      } else if (hasReadSents) {
        await startReadCapture('append', -1);
      } else {
        await startReadCapture('full', -1);
      }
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
          <div class="story-illustration-frame" role="button" tabindex="0" aria-label="点击放大查看插图">${renderWritingIllustrationSvg(q.sceneKey)}</div>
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
              ${this.pwOcrBusy ? '🔍 正在看你写的句子…' : this.pwPhotoUrls.length > 0 ? '📸 继续拍/加照片' : '📸 写好啦，拍本子交卷'}
            </button>
            <label class="tool-btn ww-upload-lbl" style="min-height:40px;">
              🖼️ 相册多选
              <input id="input-pw-file" type="file" accept="image/*" multiple style="display:none;" />
            </label>
            ${
              this.pwPhotoUrls.length > 0
                ? `<button type="button" id="btn-pw-clear-photos" class="tool-btn clear-btn" style="min-height:40px;">🗑️ 清空</button>`
                : ''
            }
          </div>

          <div class="cn-transcript-card">
            <div class="cn-transcript-head">
              <span>${this.pwPhotoUrls.length > 0 ? `✅ 已上传 ${this.pwPhotoUrls.length} 张！请核对有没有认偏的字：` : '✏️ 写字本拍完，文字会自动出现在这里（支持多张）：'}</span>
              ${this.pwOcrStatus ? `<span class="cn-live-tip">${escapeHtml(this.pwOcrStatus)}</span>` : ''}
            </div>
            ${
              this.pwPhotoUrls.length > 0
                ? `<div class="multi-photo-strip" style="margin-bottom:6px;">
                    ${this.pwPhotoUrls
                      .map(
                        (url, idx) => `
                        <div class="multi-photo-thumb">
                          <img src="${url}" alt="写话本第 ${idx + 1} 张" />
                          <span class="multi-photo-idx">${idx + 1}</span>
                          <button type="button" class="multi-photo-del" data-pw-del-photo="${idx}" title="移除这张">×</button>
                        </div>`
                      )
                      .join('')}
                  </div>`
                : ''
            }
            <div style="display:flex;gap:10px;align-items:flex-start;">
              <textarea id="pw-textarea" class="ww-textarea cn-oral-ta" rows="2" placeholder="先用铅笔在写字本上写好拍照片（可连拍多页），改错别字后再交卷批改…">${escapeHtml(this.pwText)}</textarea>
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

    bindStoryArtZoom(this.stageEl, cleanQuestDisplayTitle(q.title, false));

    const ta = document.getElementById('pw-textarea');
    ta?.addEventListener('input', () => {
      this.pwText = ta.value;
    });

    const handlePwPhotos = async (dataUrls) => {
      const list = Array.isArray(dataUrls) ? dataUrls.filter(Boolean) : [dataUrls].filter(Boolean);
      if (list.length === 0) return;
      this.pwPhotoUrls = [...this.pwPhotoUrls, ...list];
      this.pwPhotoUrl = this.pwPhotoUrls[this.pwPhotoUrls.length - 1] || '';
      this.pwOcrBusy = true;
      const texts = [];
      let lastMsg = '';
      for (let i = 0; i < list.length; i += 1) {
        this.pwOcrStatus = `正在识别第 ${i + 1} / ${list.length} 张…`;
        this.render();
        const res = await recognizePassageWithDeepSeek({
          imageDataUrl: list[i],
          maxChars: 600,
          settings: this.getSettings()
        });
        if (res.ok && res.text && res.text.trim()) texts.push(res.text.trim());
        if (res.message) lastMsg = res.message;
      }
      this.pwOcrBusy = false;
      if (texts.length > 0) {
        const cur = (this.pwText || '').trim();
        this.pwText = cur ? `${cur}\n${texts.join('\n')}` : texts.join('\n');
        this.pwOcrStatus = `已合并 ${texts.length}/${list.length} 张文字，核对后即可交卷`;
        playSfx('sfx_ding.mp3', this.getSettings().sfxEnabled);
      } else {
        this.pwOcrStatus = lastMsg || '暂未认出文字，可补拍清晰照片';
      }
      this.render();
    };

    document.getElementById('btn-pw-clear-photos')?.addEventListener('click', () => {
      this.pwPhotoUrls = [];
      this.pwPhotoUrl = '';
      this.pwText = '';
      this.pwOcrStatus = '已清空照片，请重新拍照或从相册多选！';
      this.render();
    });
    document.querySelectorAll('[data-pw-del-photo]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const di = Number(btn.getAttribute('data-pw-del-photo'));
        if (!Number.isNaN(di)) {
          this.pwPhotoUrls.splice(di, 1);
          this.pwPhotoUrl = this.pwPhotoUrls[this.pwPhotoUrls.length - 1] || '';
          this.render();
        }
      });
    });

    document.getElementById('btn-pw-cam')?.addEventListener('click', () => {
      openCameraCaptureModal({
        cropMode: 'wide',
        title: `📸 拍下《${q.title}》写话本`,
        guideText: '把写话放进红框里，写多页可以连续拍多张哦！',
        allowMultiple: true,
        onCapturedMany: handlePwPhotos
      });
    });

    document.getElementById('input-pw-file')?.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      if (files.length === 0) return;
      const urls = [];
      for (const file of files) {
        try {
          const processed = await preprocessPhotoForOcr(file, { cropMode: 'wide', maxWidth: 1200, enhance: true });
          urls.push(processed.dataUrl);
        } catch (_err) {}
      }
      if (urls.length > 0) {
        await handlePwPhotos(urls);
      } else {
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
          <span>排列顺序（${this.orderedIds.length} / ${q.cards.length}）</span>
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
                    <strong style="font-size:1.12rem;color:${placedCard ? '#fff' : '#78909c'};">
                      ${placedCard ? placedCard.text : '待填入'}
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
              ? '<span style="color:#90a4ae;font-size:1rem;">（点击下方词语拼句）</span>'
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
    if (q.fillSpec && Array.isArray(q.fillSpec.blanks) && q.fillSpec.blanks.length > 0) {
      const spec = q.fillSpec;
      const blanks = spec.blanks;
      if (!Array.isArray(this.cnFillValues) || this.cnFillValues.length !== blanks.length) {
        this.cnFillValues = blanks.map(() => '');
      }
      const fIdx = Math.max(0, Math.min(blanks.length - 1, this.cnFillFocusIdx));
      const parts = String(spec.template || '').split('___');
      let tplHtml = '';
      for (let i = 0; i < parts.length; i++) {
        tplHtml += escapeHtml(parts[i]);
        if (i < blanks.length) {
          const val = this.cnFillValues[i] || '';
          tplHtml += `<button type="button" class="cn-fill-slot ${fIdx === i ? 'is-focused' : ''} ${val ? 'is-filled' : ''} ${this.cnFillErr && !val ? 'is-err' : ''}" data-cnf-slot="${i}">${val ? escapeHtml(val) : '　　'}</button>`;
        }
      }
      const allFilled = this.cnFillValues.every((v) => String(v || '').trim().length > 0);
      const isToneOnly = spec.mode === 'tone_only';

      this.stageEl.innerHTML = `
        <div class="quest-card-panel">
          <div class="quest-headline is-sub-label">${cleanQuestDisplayTitle(q.title, false)}</div>
          <div class="cn-fill-sentence is-large" style="margin-top:8px;">${tplHtml}</div>
          ${intelHtml}
        </div>

        <div class="quest-card-panel cn-fill-work-panel">
          ${
            isToneOnly
              ? ''
              : `<div class="cn-fill-input-row">
                  <span class="cn-fill-lbl">第 ${fIdx + 1} 空输入：</span>
                  <input id="cnf-direct-input" type="text" class="cn-fill-input" value="${escapeHtml(this.cnFillValues[fIdx] || '')}" placeholder="可直接手打汉字/词语，或点下方词块" />
                </div>`
          }
          <div class="cn-fill-chip-wrap">
            <span class="cn-fill-chip-lbl">${escapeHtml(spec.chipLabel || '点选填入')}（当前聚焦第 ${fIdx + 1} / ${blanks.length} 空）：</span>
            <div class="cn-fill-chip-pool ${isToneOnly ? 'is-tone-grid' : ''}">
              ${(spec.chipPool || [])
                .map((ch) => `<button type="button" class="cn-fill-chip-btn ${isToneOnly ? 'is-tone-btn' : ''}" data-cnf-chip="${escapeHtml(ch)}">${escapeHtml(ch)}</button>`)
                .join('')}
            </div>
          </div>
          <div class="cn-fill-actions">
            <button type="button" id="btn-cnf-submit" class="tool-btn primary-fire-btn" style="min-height:48px;min-width:170px;" ${allFilled ? '' : 'disabled'}>⚡ 核对答案</button>
            <button type="button" id="btn-cnf-clear" class="tool-btn clear-btn" style="min-height:46px;">↺ 清空重填</button>
            ${this.cnFillFeedback ? `<span class="cn-fill-fb ${this.cnFillErr ? 'is-err' : 'is-ok'}">${escapeHtml(this.cnFillFeedback)}</span>` : ''}
          </div>
        </div>
      `;

      if (this.onActiveSubQuestChange) {
        this.onActiveSubQuestChange({
          quest: q,
          subContextText: `语文填空（聚焦第 ${fIdx + 1}/${blanks.length} 空）：${spec.template}`,
          standardAnswer: blanks.map((b, bi) => `空${bi + 1}:${b.answer}`).join('、'),
          anchorSelector: '.cn-fill-slot.is-focused'
        });
      }

      bindScaffoldToggle(
        this.stageEl,
        () => {
          this.scaffoldOpen = !this.scaffoldOpen;
          this.render();
        },
        () => this.getSettings().sfxEnabled
      );

      this.stageEl.querySelectorAll('[data-cnf-slot]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.cnFillFocusIdx = Number(btn.getAttribute('data-cnf-slot'));
          this.cnFillErr = false;
          this.render();
        });
      });

      const directEl = document.getElementById('cnf-direct-input');
      directEl?.addEventListener('input', () => {
        this.cnFillValues[fIdx] = directEl.value;
        this.cnFillErr = false;
        this.cnFillFeedback = '';
        const slotEl = this.stageEl.querySelector(`[data-cnf-slot="${fIdx}"]`);
        if (slotEl) {
          slotEl.textContent = directEl.value || '　　';
          slotEl.classList.toggle('is-filled', Boolean(directEl.value.trim()));
        }
        const subBtn = document.getElementById('btn-cnf-submit');
        if (subBtn) subBtn.disabled = !this.cnFillValues.every((v) => String(v || '').trim().length > 0);
      });
      directEl?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          const nextEmpty = this.cnFillValues.findIndex((v, i) => i !== fIdx && !String(v || '').trim());
          if (nextEmpty >= 0) {
            this.cnFillFocusIdx = nextEmpty;
            this.render();
          } else if (this.cnFillValues.every((v) => String(v || '').trim().length > 0)) {
            document.getElementById('btn-cnf-submit')?.click();
          }
        }
      });

      this.stageEl.querySelectorAll('[data-cnf-chip]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const val = btn.getAttribute('data-cnf-chip') || '';
          this.cnFillValues[fIdx] = val;
          this.cnFillErr = false;
          this.cnFillFeedback = '';
          playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
          const nextEmpty = this.cnFillValues.findIndex((v, i) => i > fIdx && !String(v || '').trim());
          const anyEmpty = nextEmpty >= 0 ? nextEmpty : this.cnFillValues.findIndex((v) => !String(v || '').trim());
          if (anyEmpty >= 0) this.cnFillFocusIdx = anyEmpty;
          this.render();
        });
      });

      document.getElementById('btn-cnf-clear')?.addEventListener('click', () => {
        this.cnFillValues = blanks.map(() => '');
        this.cnFillFocusIdx = 0;
        this.cnFillFeedback = '';
        this.cnFillErr = false;
        playSfx('sfx_snap.mp3', this.getSettings().sfxEnabled);
        this.render();
      });

      document.getElementById('btn-cnf-submit')?.addEventListener('click', () => {
        if (this.solvedTriggered) return;
        const res = this.validate();
        if (res.ok) {
          this.cnFillErr = false;
          this.cnFillFeedback = '🎉 全部填对啦！';
          this.scheduleAutoCheck(false);
        } else {
          this.cnFillErr = true;
          this.cnFillFeedback = res.message || '再仔细读一遍检查哪个空不太对哦！';
          playSfx('sfx_bounce.mp3', this.getSettings().sfxEnabled);
          this.render();
          if (this.onWrongAttempt) this.onWrongAttempt(res.wrongAnswer || '填空未全对');
        }
      });
      return;
    }

    this.stageEl.innerHTML = `
      <div class="quest-card-panel">
        <div class="quest-headline is-sub-label">${cleanQuestDisplayTitle(q.title, false)}</div>
        <div class="quest-prompt-cn is-hero-question" data-tutor-stem="1" style="margin-top:6px;">${q.promptCn}</div>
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

    if (this.onActiveSubQuestChange) {
      this.onActiveSubQuestChange({
        quest: q,
        subContextText: String(q.promptCn || q.title || '').replace(/<[^>]+>/g, '').slice(0, 48),
        standardAnswer: String(q.answer || ''),
        anchorSelector: '.quest-prompt-cn'
      });
    }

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
      if (q.fillSpec && Array.isArray(q.fillSpec.blanks) && q.fillSpec.blanks.length > 0) {
        const norm = (s) => String(s || '').trim().replace(/\s+/g, '');
        const allOk = q.fillSpec.blanks.every((b, bi) => {
          const userVal = norm(this.cnFillValues[bi]);
          const accepted = [b.answer, ...(Array.isArray(b.accept) ? b.accept : [])].map(norm);
          return Boolean(userVal) && accepted.includes(userVal);
        });
        if (allOk) return { ok: true, message: '⚡ 填空全部精准命中！' };
        return {
          ok: false,
          wrongAnswer: `fill=${this.cnFillValues.join('/')}`,
          message: '有空还没填准确哦，再读一遍句子修改试试！'
        };
      }
      if (this.selectedChoice === q.answer) return { ok: true, message: '⚡ 答对啦！' };
      return { ok: false, wrongAnswer: `picked=${this.selectedChoice || 'none'}`, message: '再仔细读一遍题目要求，重新选一次吧！' };
    }

    return { ok: false, message: '请再检查一次！' };
  }
}
