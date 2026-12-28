// ============================================================================
// engine-study-tutor.js — v41 家长指定的唯一学习辅导者悬浮胶囊与侧滑抽屉
// - 15 秒静默思考保护期：刚进题先低调缩小鼓励自主读题试算，报小故障随时放行
// - 三阶梯脚手架：第 1 步拆条件 → 第 2 步举小例子 → 第 3 步陪走前半步留最后一脚
// - 荣誉区分支持：仅记录学业有效求助为「爸爸助攻」，纯报故障不影响独立金星
// - 零主动弹文字气泡打扰，连错 ≥ 2 次仅在头像外加极柔和的暖金呼吸光环
// ============================================================================

import { resolveTutorPersona, chatWithStudyTutor } from './api-deepseek.js?v=v41';
import { stopVoice } from './asset-manager.js?v=v41';

const DEFAULT_THINK_GUARD_SEC = 15;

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

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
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
    this.wrongHistory = [];
    this.messages = [];
    this.isOpen = false;
    this.isBusy = false;
    this.isRecording = false;
    this.voiceMuted = false;

    this.questOpenedAt = Date.now();
    this.questWrongCount = 0;
    this.guidanceRound = 0;
    this.assistedThisQuest = false;
    this.guardTimer = null;

    this.bindFab();
    this.refreshPersona();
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
        : `向${p.displayName}请教思路`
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

  setContext({ stage = null, quest = null, standardAnswer = '', wrongHistory = [] } = {}) {
    this.stopRecordingIfNeeded();
    this.cancelSpeak();
    this.clearGuardTimer();
    this.currentStage = stage;
    this.currentQuest = quest;
    this.standardAnswer = String(standardAnswer || '');
    this.wrongHistory = Array.isArray(wrongHistory) ? [...wrongHistory] : [];
    this.questOpenedAt = Date.now();
    this.questWrongCount = 0;
    this.guidanceRound = 0;
    this.assistedThisQuest = false;

    const p = this.getPersona();
    this.messages = [
      {
        role: 'assistant',
        text: `嗨呀，我是${p.displayName}。先自己把题目读一读、试一试，真卡住了或者有按钮不太顺手，随时跟我说，我就在旁边陪你加油！`,
        mood: 'calm',
        isBug: false
      }
    ];
    if (this.isOpen) {
      this.close();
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

  open() {
    if (!this.drawerEl) return;
    this.isOpen = true;
    this.drawerEl.classList.remove('hidden');
    this.renderDrawer();
    this.scrollToBottom();
  }

  close() {
    this.stopRecordingIfNeeded();
    this.cancelSpeak();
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
      utt.rate = 0.94;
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
    const p = this.getPersona();
    const avatarHtml = p.avatar
      ? `<img src="${p.avatar}" alt="${esc(p.displayName)}" class="st-head-avatar" />`
      : `<span class="st-head-emoji" aria-hidden="true">${p.icon}</span>`;

    const msgHtml = this.messages
      .map((m, idx) => {
        if (m.role === 'user') {
          return `<div class="st-msg is-user"><div class="st-bubble">${esc(m.text)}</div></div>`;
        }
        return `
          <div class="st-msg is-tutor ${m.isBug ? 'is-bug' : ''}">
            <div class="st-bubble">
              <div>${esc(m.text)}</div>
              ${m.isBug ? '<div class="st-bug-badge">✅ 已帮你记下来告诉爸爸妈妈去修啦</div>' : ''}
            </div>
            <button type="button" class="st-replay-btn" data-st-replay="${idx}" title="再听一遍">🔊</button>
          </div>
        `;
      })
      .join('');

    const quiet = this.isQuietGuardActive();
    const stepLabels = ['第 1 步拆题', '第 2 步举小例子', '第 3 步一起迈过坎'];
    const nextStepLabel = stepLabels[Math.min(2, this.guidanceRound)] || stepLabels[0];
    const headSubtitle = quiet
      ? '先自己读题试试看，爸爸在旁边为你加油'
      : `${p.roleTitle} · ${nextStepLabel}`;

    this.drawerEl.innerHTML = `
      <header class="st-header">
        <div class="st-head-left">
          ${avatarHtml}
          <div>
            <strong>${esc(p.displayName)}</strong>
            <small>${esc(quiet ? `先自己读题试试看，${p.displayName}在旁边为你加油` : headSubtitle)}</small>
          </div>
        </div>
        <div class="st-head-actions">
          <button type="button" id="btn-tutor-mute" class="st-icon-btn" title="${this.voiceMuted ? '开启朗读' : '静音'}">${this.voiceMuted ? '🔇' : '🔊'}</button>
          <button type="button" id="btn-tutor-close" class="st-icon-btn" title="收起">✕</button>
        </div>
      </header>

      <div id="st-messages" class="st-messages">
        ${msgHtml}
        ${this.isBusy ? `<div class="st-thinking">${esc(p.displayName)}正在认真想思路，马上来陪你…</div>` : ''}
      </div>

      <div class="st-quick-row">
        <button type="button" class="st-quick-chip ${quiet ? 'is-soft-locked' : ''}" data-st-quick="confused" data-st-text="这道题我没太看懂，可以带我看看吗？" ${this.isBusy ? 'disabled' : ''}>🤔 题目没看懂</button>
        <button type="button" class="st-quick-chip ${quiet ? 'is-soft-locked' : ''}" data-st-quick="hint" data-st-text="可以给我一个小提示吗？" ${this.isBusy ? 'disabled' : ''}>💡 给个小提示</button>
        <button type="button" class="st-quick-chip is-bug" data-st-quick="report_bug" data-st-text="这里好像卡住或者出小问题啦" ${this.isBusy ? 'disabled' : ''}>🐞 卡住/报小问题</button>
      </div>

      <footer class="st-composer">
        <div id="st-voice-status" class="st-voice-status ${this.isRecording ? '' : 'hidden'}">🎙️ 正在听你说，再点一下麦克风发送…</div>
        <div class="st-input-row">
          <button type="button" id="btn-tutor-voice" class="st-voice-btn ${this.isRecording ? 'is-recording' : ''}" title="开口问" ${this.isBusy ? 'disabled' : ''}>
            ${this.isRecording ? '⏹' : '🎙️'}
          </button>
          <input id="tutor-text-input" type="text" maxlength="200" placeholder="想说什么都可以直接打字或点麦克风…" ${this.isBusy ? 'disabled' : ''} />
          <button type="button" id="btn-tutor-send" class="st-send-btn" ${this.isBusy ? 'disabled' : ''}>发送</button>
        </div>
      </footer>
    `;

    this.drawerEl.querySelector('#btn-tutor-close')?.addEventListener('click', () => this.close());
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
        st.textContent = '小麦克风暂不可用，可以先打字或点上方快捷按钮哦。';
        st.classList.remove('hidden');
      }
      return;
    }

    stopVoice();
    this.cancelSpeak();
    this.isRecording = true;
    this.renderDrawer();

    await this.iseRecorder.startStoryRecording({
      settings: this.getSettings(),
      lang: 'zh_cn',
      onStatus: (msg) => {
        const st = this.drawerEl?.querySelector('#st-voice-status');
        if (st && this.isRecording) {
          st.textContent = String(msg || '🎙️ 正在听你说…');
          st.classList.remove('hidden');
        }
      },
      onTranscript: (liveText) => {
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

    // 15 秒静默思考保护：不调用 AI（0 费用），温柔鼓励孩子先自己读题试算，报故障随时放行
    if (this.isQuietGuardActive() && !isBugTap && !isSpecificAsk) {
      const waitLeft = Math.max(1, getConfiguredGuardSec() - elapsedSec);
      const guardReply = `哈哈，${p.displayName}就在旁边给你加油呢！Super Haley 先自己把题目读一遍、在草稿纸上试一试吧，试错也没关系，自己想出来还能赢一颗闪亮的独立金星哦！（再自己想想大约 ${waitLeft} 秒，真卡住了我随时陪你拆题；如果是页面卡住，点右边的“卡住/报小问题”就能立刻告诉我～）`;
      this.messages.push({ role: 'user', text: userText });
      this.messages.push({ role: 'assistant', text: guardReply, mood: 'calm', isBug: false, earlyGuard: true });
      if (this.isOpen) {
        this.renderDrawer();
        this.scrollToBottom();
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
    this.messages.push({ role: 'user', text: userText });
    this.isBusy = true;
    this.renderDrawer();
    this.scrollToBottom();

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
        scaffoldStep: nextStep || 1,
        settings: this.getSettings()
      });
    } catch (_err) {
      result = {
        reply: `别着急呀，${p.displayName}在这儿陪着你呢。我们先一起深呼吸一下，再把题目轻声读一遍，或者先点下一题继续闯关吧。`,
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
