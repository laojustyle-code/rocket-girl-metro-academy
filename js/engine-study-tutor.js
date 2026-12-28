// ============================================================================
// engine-study-tutor.js — v42 爸爸题面手指教鞭 + 紧凑气泡 + 防语音泄字 + 实时切题同步
// - 15 秒静默思考保护期：报小故障随时放行，>=4汉字具体困惑或试错1次即解锁
// - 全链路防泄字：写字/听写/英语拼写题中，语音实时字幕与用户气泡严禁暴露目标字形
// - 多子题实时同步：一页多道数学题/阅读小题/英语拼写切换时，立刻重锚到当前正在做的那一题
// - 模拟爸爸手指教鞭（👆 + 脉冲光圈）直接指到题目关键区域，默认紧凑底角不遮题面
// ============================================================================

import {
  resolveTutorPersona,
  chatWithStudyTutor,
  maskSecretTextForStudent,
  extractSecretWordTokens
} from './api-deepseek.js?v=v42';
import { stopVoice } from './asset-manager.js?v=v42';

const DEFAULT_THINK_GUARD_SEC = 15;

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getConfiguredGuardSec() {
  const override = typeof window !== 'undefined' ? window.__QA_TUTOR_GUARD_SEC__ : undefined;
  if (override !== undefined && override !== null && Number.isFinite(Number(override))) {
    return Math.max(0, Number(override));
  }
  return DEFAULT_THINK_GUARD_SEC;
}

function isBugMessageText(text = '', quickIntent = '') {
  if (quickIntent === 'report_bug') return true;
  return /(卡住|点不动|点不了|没声音|坏了|黑屏|识别不到|麦克风|闪退|出错|bug|白屏|乱码|卡死)/i.test(String(text || ''));
}

function isSecretWordQuest(quest = {}) {
  const { zhTokens, enTokens } = extractSecretWordTokens(quest);
  return zhTokens.length > 0 || enTokens.length > 0;
}

function isThoughtfulSpecificQuestion(text = '', quickIntent = '') {
  if (quickIntent) return false;
  const s = String(text || '').trim();
  if (/(告诉我答案|直接说答案|答案是什么|答案是多少|直接给答案|帮我算|替我写|帮我做)/.test(s)) {
    return false;
  }
  if (/^(不会|不知道|好难|太难了|不想做|提示|给我提示|没看懂|帮帮我|求助)[。！!？?~～]*$/.test(s)) {
    return false;
  }
  const hanziMatches = s.match(/[\u4e00-\u9fa5]/g) || [];
  return hanziMatches.length >= 4;
}

export class StudyTutorDrawer {
  constructor({
    fabEl,
    drawerEl,
    iseRecorder,
    getSettings,
    getRuntimeErrors,
    onTutorExchange,
    onEarlyGuardTap,
    onBugReported
  }) {
    this.fabEl = fabEl;
    this.drawerEl = drawerEl;
    this.iseRecorder = iseRecorder;
    this.getSettings = getSettings || (() => ({}));
    this.getRuntimeErrors = getRuntimeErrors || (() => []);
    this.onTutorExchange = onTutorExchange || null;
    this.onEarlyGuardTap = onEarlyGuardTap || null;
    this.onBugReported = onBugReported || null;

    this.currentStage = null;
    this.currentQuest = null;
    this.standardAnswer = '';
    this.subContextText = '';
    this.anchorSelector = '';
    this.wrongHistory = [];
    this.messages = [];
    this.isOpen = false;
    this.isExpanded = false; // 默认紧凑底角模式，绝不遮挡题面与数字键盘
    this.isBusy = false;
    this.isRecording = false;
    this.voiceMuted = false;

    this.questOpenedAt = Date.now();
    this.questWrongCount = 0;
    this.guidanceRound = 0;
    this.assistedThisQuest = false;
    this.guardTimer = null;
    this.activeSubKey = '';

    this.pointerEl = null;
    this.highlightedEl = null;
    this.repositionBound = () => {
      if (this.isOpen) this.pointAtCurrentAnchor();
    };

    this.ensurePointerElement();
    this.bindFab();
    this.refreshPersona();
  }

  ensurePointerElement() {
    if (typeof document === 'undefined') return null;
    let el = document.getElementById('dad-stage-pointer');
    if (!el) {
      el = document.createElement('div');
      el.id = 'dad-stage-pointer';
      el.className = 'dad-stage-pointer hidden';
      el.setAttribute('aria-hidden', 'true');
      el.innerHTML = `<span class="dad-ptr-ring"></span><span class="dad-ptr-hand">👆</span>`;
      document.body.appendChild(el);
    }
    this.pointerEl = el;
    return el;
  }

  hidePointer() {
    if (this.pointerEl) this.pointerEl.classList.add('hidden');
    if (this.highlightedEl) {
      this.highlightedEl.classList.remove('dad-pointed-target');
      this.highlightedEl = null;
    }
  }

  resolveAnchorElement() {
    const candidates = [
      this.anchorSelector,
      '.math-batch-card.is-active-card .math-batch-slot.focused',
      '.math-batch-card.is-active-card',
      '.math-input-slot.focused',
      '.math-expr-box',
      '.cn-dict-card:not(.is-ok)',
      '.cn-subq-prompt',
      '.cn-question-pane',
      '.en-spell-clue',
      '.en-spell-boxes',
      '.story-word-chip',
      '#quest-stage'
    ].filter(Boolean);

    for (const sel of candidates) {
      try {
        const el = document.querySelector(sel);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width >= 16 && rect.height >= 16 && rect.bottom > 0 && rect.right > 0) {
          return el;
        }
      } catch (_err) {}
    }
    return null;
  }

  pointAtCurrentAnchor() {
    if (!this.isOpen) {
      this.hidePointer();
      return;
    }
    const target = this.resolveAnchorElement();
    const ptr = this.ensurePointerElement();
    if (!target || !ptr) {
      this.hidePointer();
      return;
    }
    if (this.highlightedEl && this.highlightedEl !== target) {
      this.highlightedEl.classList.remove('dad-pointed-target');
    }
    target.classList.add('dad-pointed-target');
    this.highlightedEl = target;

    const r = target.getBoundingClientRect();
    const handX = Math.max(18, Math.min(window.innerWidth - 36, r.left + Math.min(r.width * 0.5, 110)));
    const handY = Math.max(66, Math.min(window.innerHeight - 46, r.bottom + 4));
    ptr.style.left = `${Math.round(handX)}px`;
    ptr.style.top = `${Math.round(handY)}px`;
    ptr.classList.remove('hidden');
  }

  clearGuardTimer() {
    if (this.guardTimer) {
      window.clearTimeout(this.guardTimer);
      this.guardTimer = null;
    }
  }

  getElapsedSec() {
    return Math.max(0, Math.round((Date.now() - (this.questOpenedAt || Date.now())) / 1000));
  }

  isQuietGuardActive() {
    const guardSec = getConfiguredGuardSec();
    return guardSec > 0 && this.getElapsedSec() < guardSec && this.questWrongCount === 0 && !this.assistedThisQuest;
  }

  hasAcademicAssistForCurrentQuest() {
    return Boolean(this.assistedThisQuest);
  }

  notifyWrongAttempt(wrongDetail = '') {
    this.questWrongCount = (this.questWrongCount || 0) + 1;
    if (wrongDetail) {
      this.wrongHistory = [...(Array.isArray(this.wrongHistory) ? this.wrongHistory : []), String(wrongDetail)].slice(-6);
    }
    this.clearGuardTimer();
    this.refreshFabState();
    if (this.isOpen) {
      this.renderDrawer();
      this.pointAtCurrentAnchor();
    }
  }

  refreshFabState() {
    if (!this.fabEl) return;
    const quiet = this.isQuietGuardActive();
    const warmGlow = this.questWrongCount >= 2;
    this.fabEl.classList.toggle('is-quiet', quiet);
    this.fabEl.classList.toggle('is-warm-glow', warmGlow);
    const p = this.getPersona();
    this.fabEl.setAttribute(
      'title',
      quiet
        ? `先自己读题试试看，${p.displayName}就在旁边加油（遇到卡住随时可报小问题）`
        : `叫${p.displayName}来指给你看`
    );
  }

  getPersona() {
    return resolveTutorPersona(this.getSettings());
  }

  bindFab() {
    this.fabEl?.addEventListener('click', () => {
      if (this.isOpen) this.close();
      else this.open();
    });
  }

  refreshPersona() {
    if (!this.fabEl) return;
    const p = this.getPersona();
    const avatarHtml = p.avatar
      ? `<img src="${p.avatar}" alt="${esc(p.displayName)}" class="st-fab-avatar" />`
      : `<span class="st-fab-emoji" aria-hidden="true">${p.icon}</span>`;
    this.fabEl.innerHTML = `${avatarHtml}<span class="st-fab-label">问问${esc(p.displayName)}</span>`;
    this.fabEl.setAttribute('aria-label', `向${p.displayName}求助`);
    this.refreshFabState();
    if (this.isOpen) {
      this.renderDrawer();
    }
  }

  setVisible(visible) {
    if (!this.fabEl) return;
    this.fabEl.classList.toggle('hidden', !visible);
    if (!visible) {
      this.clearGuardTimer();
      this.close();
    }
  }

  resetForQuest({ stage = null, quest = null, standardAnswer = '', wrongHistory = [], subContextText = '', anchorSelector = '' } = {}, keepOpen = false) {
    this.stopRecordingIfNeeded();
    this.cancelSpeak();
    this.clearGuardTimer();
    this.currentStage = stage || this.currentStage;
    this.currentQuest = quest;
    this.standardAnswer = String(standardAnswer || '');
    this.subContextText = String(subContextText || '');
    this.anchorSelector = String(anchorSelector || '');
    this.wrongHistory = Array.isArray(wrongHistory) ? [...wrongHistory] : [];
    this.questOpenedAt = Date.now();
    this.questWrongCount = 0;
    this.guidanceRound = 0;
    this.assistedThisQuest = false;
    this.activeSubKey = `${quest?.id || ''}|${this.subContextText.slice(0, 28)}`;

    const p = this.getPersona();
    this.messages = [
      {
        role: 'assistant',
        text: `嗨，我是${p.displayName}！点哪里卡住了随时告诉我～`,
        mood: 'calm',
        isBug: false
      }
    ];

    if (!keepOpen && this.isOpen) {
      this.close();
    } else if (this.isOpen) {
      this.renderDrawer();
      this.pointAtCurrentAnchor();
    }
    this.refreshPersona();

    const guardSec = getConfiguredGuardSec();
    if (guardSec > 0) {
      this.guardTimer = window.setTimeout(() => {
        this.guardTimer = null;
        this.refreshFabState();
        if (this.isOpen) this.renderDrawer();
      }, guardSec * 1000 + 80);
    }
  }

  setContext({ stage = null, quest = null, standardAnswer = '', wrongHistory = [] } = {}) {
    this.resetForQuest({ stage, quest, standardAnswer, wrongHistory, subContextText: '', anchorSelector: '' }, false);
  }

  /**
   * 同页多道数学题 / 阅读小题 / 英语拼写切换时，实时将爸爸焦点同步到当前小题！
   */
  updateActiveSubQuest({ quest = null, standardAnswer = '', subContextText = '', anchorSelector = '' } = {}) {
    const targetQuest = quest || this.currentQuest;
    if (!targetQuest) return;
    const nextKey = `${targetQuest.id || ''}|${String(subContextText || '').slice(0, 28)}`;
    const prevKey = this.activeSubKey;
    const anchorOnlyChanged = nextKey === prevKey && String(anchorSelector || '') !== this.anchorSelector;
    if (nextKey === prevKey && !anchorOnlyChanged) return;

    if (anchorOnlyChanged) {
      this.anchorSelector = String(anchorSelector || '');
      if (this.isOpen) this.pointAtCurrentAnchor();
      return;
    }

    const qChanged = targetQuest.id !== this.currentQuest?.id;
    const prevSubWasEmpty = !this.subContextText;
    // 初次从整题 load 补全同一题的子题锚点时，保留当前是否打开状态与轮次
    if (!qChanged && prevSubWasEmpty && this.guidanceRound === 0 && !this.assistedThisQuest) {
      this.subContextText = String(subContextText || '');
      this.anchorSelector = String(anchorSelector || '');
      if (standardAnswer) this.standardAnswer = String(standardAnswer);
      this.activeSubKey = nextKey;
      if (this.isOpen) this.pointAtCurrentAnchor();
      return;
    }

    this.resetForQuest(
      {
        stage: this.currentStage,
        quest: targetQuest,
        standardAnswer: standardAnswer || this.standardAnswer,
        wrongHistory: [],
        subContextText,
        anchorSelector
      },
      this.isOpen
    );
  }

  open() {
    if (!this.drawerEl) return;
    this.isOpen = true;
    this.drawerEl.classList.remove('hidden');
    this.drawerEl.classList.toggle('is-compact', !this.isExpanded);
    window.addEventListener('resize', this.repositionBound);
    this.renderDrawer();
    this.scrollToBottom();
    window.setTimeout(() => this.pointAtCurrentAnchor(), 60);
  }

  close() {
    this.stopRecordingIfNeeded();
    this.cancelSpeak();
    this.hidePointer();
    window.removeEventListener('resize', this.repositionBound);
    this.isOpen = false;
    this.drawerEl?.classList.add('hidden');
  }

  cancelSpeak() {
    try {
      if (window.speechSynthesis && typeof window.speechSynthesis.cancel === 'function') {
        window.speechSynthesis.cancel();
      }
    } catch (_err) {}
  }

  speakGentle(text) {
    const settings = this.getSettings();
    if (this.voiceMuted || settings.tutorVoiceEnabled === false || settings.sfxEnabled === false) return;
    if (!text || !window.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') return;
    try {
      stopVoice();
      window.speechSynthesis.cancel();
      const utt = new SpeechSynthesisUtterance(String(text));
      utt.lang = 'zh-CN';
      utt.rate = 0.96;
      utt.pitch = 1.04;
      window.speechSynthesis.speak(utt);
    } catch (_err) {}
  }

  stopRecordingIfNeeded() {
    if (!this.isRecording) return;
    this.isRecording = false;
    try {
      if (this.iseRecorder && typeof this.iseRecorder.stopStoryRecording === 'function') {
        this.iseRecorder.stopStoryRecording();
      } else if (this.iseRecorder && typeof this.iseRecorder.stop === 'function') {
        this.iseRecorder.stop();
      }
    } catch (_err) {}
  }

  renderDrawer() {
    if (!this.drawerEl) return;
    this.drawerEl.classList.toggle('is-compact', !this.isExpanded);
    const p = this.getPersona();
    const avatarHtml = p.avatar
      ? `<img src="${p.avatar}" alt="${esc(p.displayName)}" class="st-head-avatar" />`
      : `<span class="st-head-emoji" aria-hidden="true">${p.icon}</span>`;

    const visibleMessages = this.isExpanded ? this.messages : this.messages.slice(-2);
    const msgHtml = visibleMessages
      .map((m, idx) => {
        const realIdx = this.isExpanded ? idx : this.messages.length - visibleMessages.length + idx;
        if (m.role === 'user') {
          const shownUserText = m.displayText !== undefined ? m.displayText : maskSecretTextForStudent(m.text, this.currentQuest);
          return `<div class="st-msg is-user"><div class="st-bubble">${esc(shownUserText)}</div></div>`;
        }
        return `
          <div class="st-msg is-tutor ${m.isBug ? 'is-bug' : ''}">
            <div class="st-bubble">
              <div>${esc(m.text)}</div>
              ${m.isBug ? '<div class="st-bug-badge">✅ 已记下告诉爸妈去修</div>' : ''}
            </div>
            <button type="button" class="st-replay-btn" data-st-replay="${realIdx}" title="再听一遍">🔊</button>
          </div>
        `;
      })
      .join('');

    const quiet = this.isQuietGuardActive();
    const stepLabels = ['指给你看 · 1', '举个小例子 · 2', '陪你走一步 · 3'];
    const nextStepLabel = stepLabels[Math.min(2, this.guidanceRound)] || stepLabels[0];
    const shortSub = this.subContextText.length > 22
      ? `${this.subContextText.slice(0, 22)}…`
      : this.subContextText;
    const headSubtitle = quiet
      ? '先自己读题试试，我在旁边加油'
      : this.subContextText
      ? `${shortSub} · ${nextStepLabel}`
      : `${p.roleTitle} · ${nextStepLabel}`;

    const isSecret = isSecretWordQuest(this.currentQuest);

    this.drawerEl.innerHTML = `
      <header class="st-header">
        <div class="st-head-left">
          ${avatarHtml}
          <div style="min-width:0;">
            <strong>${esc(p.displayName)}</strong>
            <small>${esc(headSubtitle)}</small>
          </div>
        </div>
        <div class="st-head-actions">
          <button type="button" id="btn-tutor-expand" class="st-icon-btn" title="${this.isExpanded ? '收起迷你气泡' : '展开全部对话'}">${this.isExpanded ? '⤡' : '⤢'}</button>
          <button type="button" id="btn-tutor-mute" class="st-icon-btn" title="${this.voiceMuted ? '开启朗读' : '静音'}">${this.voiceMuted ? '🔇' : '🔊'}</button>
          <button type="button" id="btn-tutor-close" class="st-icon-btn" title="收起">✕</button>
        </div>
      </header>

      <div id="st-messages" class="st-messages">
        ${msgHtml}
        ${this.isBusy ? `<div class="st-thinking">${esc(p.displayName)}正在看这一题…</div>` : ''}
      </div>

      <div class="st-quick-row">
        <button type="button" class="st-quick-chip ${quiet ? 'is-soft-locked' : ''}" data-st-quick="confused" data-st-text="这题没看懂" ${this.isBusy ? 'disabled' : ''}>🤔 没看懂</button>
        <button type="button" class="st-quick-chip ${quiet ? 'is-soft-locked' : ''}" data-st-quick="hint" data-st-text="指个小提示" ${this.isBusy ? 'disabled' : ''}>👆 指一步</button>
        <button type="button" class="st-quick-chip is-bug" data-st-quick="report_bug" data-st-text="这里卡住出问题了" ${this.isBusy ? 'disabled' : ''}>🐞 报问题</button>
      </div>

      <footer class="st-composer">
        <div id="st-voice-status" class="st-voice-status ${this.isRecording ? '' : 'hidden'}">${isSecret ? '🎙️ 正在听你提问…（已隐去字形）' : '🎙️ 正在听你说，再点一下发送…'}</div>
        <div class="st-input-row">
          <button type="button" id="btn-tutor-voice" class="st-voice-btn ${this.isRecording ? 'is-recording' : ''}" title="开口问" ${this.isBusy ? 'disabled' : ''}>
            ${this.isRecording ? '⏹' : '🎙️'}
          </button>
          <input id="tutor-text-input" type="text" maxlength="200" placeholder="${isSecret ? '开口问怎么写（不显示字形）…' : '点麦克风或打字问我…'}" ${this.isBusy ? 'disabled' : ''} />
          <button type="button" id="btn-tutor-send" class="st-send-btn" ${this.isBusy ? 'disabled' : ''}>发送</button>
        </div>
      </footer>
    `;

    this.drawerEl.querySelector('#btn-tutor-close')?.addEventListener('click', () => this.close());
    this.drawerEl.querySelector('#btn-tutor-expand')?.addEventListener('click', () => {
      this.isExpanded = !this.isExpanded;
      this.renderDrawer();
      this.scrollToBottom();
      this.pointAtCurrentAnchor();
    });
    this.drawerEl.querySelector('#btn-tutor-mute')?.addEventListener('click', () => {
      this.voiceMuted = !this.voiceMuted;
      if (this.voiceMuted) this.cancelSpeak();
      this.renderDrawer();
    });

    this.drawerEl.querySelectorAll('[data-st-replay]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-st-replay'));
        const item = this.messages[idx];
        if (item && item.text) this.speakGentle(item.text);
      });
    });

    this.drawerEl.querySelectorAll('[data-st-quick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const intent = btn.getAttribute('data-st-quick') || '';
        const text = btn.getAttribute('data-st-text') || '';
        this.submitMessage(text, intent);
      });
    });

    const inputEl = this.drawerEl.querySelector('#tutor-text-input');
    this.drawerEl.querySelector('#btn-tutor-send')?.addEventListener('click', () => {
      const val = (inputEl?.value || '').trim();
      if (!val) return;
      this.submitMessage(val, '');
    });
    inputEl?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        const val = (inputEl.value || '').trim();
        if (val) this.submitMessage(val, '');
      }
    });

    this.drawerEl.querySelector('#btn-tutor-voice')?.addEventListener('click', () => {
      this.toggleVoiceInput();
    });
  }

  scrollToBottom() {
    const box = this.drawerEl?.querySelector('#st-messages');
    if (box) box.scrollTop = box.scrollHeight;
  }

  async toggleVoiceInput() {
    if (this.isBusy) return;
    if (this.isRecording) {
      this.isRecording = false;
      this.renderDrawer();
      try {
        this.iseRecorder?.stopStoryRecording?.();
      } catch (_err) {}
      return;
    }
    if (!this.iseRecorder || typeof this.iseRecorder.startStoryRecording !== 'function') {
      const st = this.drawerEl?.querySelector('#st-voice-status');
      if (st) {
        st.textContent = '小麦克风暂不可用，可先打字或点上方按钮哦。';
        st.classList.remove('hidden');
      }
      return;
    }

    stopVoice();
    this.cancelSpeak();
    this.isRecording = true;
    this.renderDrawer();

    const secretMode = isSecretWordQuest(this.currentQuest);

    await this.iseRecorder.startStoryRecording({
      settings: this.getSettings(),
      lang: 'zh_cn',
      onStatus: (msg) => {
        const st = this.drawerEl?.querySelector('#st-voice-status');
        if (st && this.isRecording) {
          st.textContent = secretMode
            ? '🎙️ 正在听你提问…（已隐去字形，放心说）'
            : String(msg || '🎙️ 正在听你说…');
          st.classList.remove('hidden');
        }
      },
      onTranscript: (liveText) => {
        // 字形保密题型下严禁把实时转写填入输入框，防止语音把答案字直接打到屏幕上！
        if (secretMode) return;
        const inp = this.drawerEl?.querySelector('#tutor-text-input');
        if (inp && liveText) inp.value = liveText;
      },
      onComplete: ({ transcript }) => {
        this.isRecording = false;
        const clean = String(transcript || '').trim();
        if (clean && this.isOpen) {
          this.submitMessage(clean, '');
        } else {
          this.renderDrawer();
        }
      }
    });
  }

  async submitMessage(rawText, quickIntent = '') {
    if (this.isBusy) return;
    this.stopRecordingIfNeeded();
    const userText = String(rawText || '').trim();
    if (!userText) return;

    const p = this.getPersona();
    const elapsedSec = this.getElapsedSec();
    const isBugTap = isBugMessageText(userText, quickIntent);
    const isSpecificAsk = isThoughtfulSpecificQuestion(userText, quickIntent);
    const maskedUserDisplay = maskSecretTextForStudent(userText, this.currentQuest);

    // 15 秒静默思考保护：0 费用简短提醒，报小问题随时放行
    if (this.isQuietGuardActive() && !isBugTap && !isSpecificAsk) {
      const waitLeft = Math.max(1, getConfiguredGuardSec() - elapsedSec);
      const guardReply = `先自己读题试试呀！再想 ${waitLeft} 秒或试一次，${p.displayName}就来指给你看～`;
      this.messages.push({ role: 'user', text: userText, displayText: maskedUserDisplay });
      this.messages.push({ role: 'assistant', text: guardReply, mood: 'calm', isBug: false, earlyGuard: true });
      if (this.isOpen) {
        this.renderDrawer();
        this.scrollToBottom();
        this.pointAtCurrentAnchor();
      }
      this.speakGentle(guardReply);
      if (this.onEarlyGuardTap) {
        this.onEarlyGuardTap({
          stage: this.currentStage,
          quest: this.currentQuest,
          persona: p,
          userText,
          elapsedSec
        });
      }
      return;
    }

    const nextStep = isBugTap ? 0 : Math.min(3, (this.guidanceRound || 0) + 1);
    this.messages.push({ role: 'user', text: userText, displayText: maskedUserDisplay });
    this.isBusy = true;
    this.renderDrawer();
    this.scrollToBottom();
    this.pointAtCurrentAnchor();

    const historyForApi = this.messages.slice(-8, -1).map((m) => ({
      role: m.role === 'user' ? 'user' : 'assistant',
      content: m.text
    }));

    let result;
    try {
      result = await chatWithStudyTutor({
        quest: this.currentQuest || {},
        stage: this.currentStage,
        wrongHistory: this.wrongHistory,
        history: historyForApi,
        userText,
        quickIntent,
        standardAnswer: this.standardAnswer,
        subContextText: this.subContextText,
        scaffoldStep: nextStep || 1,
        settings: this.getSettings()
      });
    } catch (_err) {
      result = {
        reply: `别着急，${p.displayName}陪你一起看这一步！`,
        mood: quickIntent === 'report_bug' ? 'bug' : 'calm',
        isBug: quickIntent === 'report_bug',
        bugCategory: quickIntent === 'report_bug' ? '交互卡顿' : '',
        bugSummary: quickIntent === 'report_bug' ? userText.slice(0, 80) : '',
        source: 'local_catch'
      };
    }

    this.isBusy = false;
    const isActuallyBug = Boolean(result.isBug);
    const recordedStep = isActuallyBug ? 0 : (nextStep || 1);
    if (!isActuallyBug) {
      this.guidanceRound = recordedStep;
      this.assistedThisQuest = true;
      this.clearGuardTimer();
      this.refreshFabState();
    }

    this.messages.push({
      role: 'assistant',
      text: result.reply,
      mood: result.mood,
      isBug: isActuallyBug
    });
    if (this.isOpen) {
      this.renderDrawer();
      this.scrollToBottom();
      this.pointAtCurrentAnchor();
    }

    this.speakGentle(result.reply);

    if (this.onTutorExchange) {
      this.onTutorExchange({
        stage: this.currentStage,
        quest: this.currentQuest,
        persona: p,
        userText,
        result,
        elapsedSec,
        scaffoldStep: recordedStep
      });
    }
    if (isActuallyBug && this.onBugReported) {
      this.onBugReported({
        stage: this.currentStage,
        quest: this.currentQuest,
        category: result.bugCategory || '交互卡顿',
        summary: result.bugSummary || userText.slice(0, 80),
        userText,
        runtimeErrors: this.getRuntimeErrors()
      });
    }
  }
}
