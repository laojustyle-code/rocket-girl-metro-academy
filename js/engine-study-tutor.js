// ============================================================================
// engine-study-tutor.js — v39 家长指定的唯一学习辅导者悬浮胶囊与侧滑抽屉
// - 角色仅由家长在后台指定（Roxy / 学校老师 / 爸爸 / 妈妈），学生端不开放切换
// - 支持讯飞实时中文语音提问、3 个一键求助/报问题按钮与文字输入
// - 严格互斥释放麦克风、零禁词、极温柔口语语音朗读
// ============================================================================

import { resolveTutorPersona, chatWithStudyTutor } from './api-deepseek.js?v=v40';
import { stopVoice } from './asset-manager.js?v=v40';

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
    onBugReported
  }) {
    this.fabEl = fabEl;
    this.drawerEl = drawerEl;
    this.iseRecorder = iseRecorder;
    this.getSettings = getSettings || (() => ({}));
    this.getRuntimeErrors = getRuntimeErrors || (() => []);
    this.onTutorExchange = onTutorExchange || null;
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

    this.bindFab();
    this.refreshPersona();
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
    if (this.isOpen) {
      this.renderDrawer();
    }
  }

  setVisible(visible) {
    if (!this.fabEl) return;
    this.fabEl.classList.toggle('hidden', !visible);
    if (!visible) {
      this.close();
    }
  }

  setContext({ stage = null, quest = null, standardAnswer = '', wrongHistory = [] } = {}) {
    this.stopRecordingIfNeeded();
    this.cancelSpeak();
    this.currentStage = stage;
    this.currentQuest = quest;
    this.standardAnswer = String(standardAnswer || '');
    this.wrongHistory = Array.isArray(wrongHistory) ? wrongHistory : [];
    const p = this.getPersona();
    this.messages = [
      {
        role: 'assistant',
        text: `嗨呀，我是${p.displayName}。这道题哪里卡住了、或者有按钮不太顺手，随时跟我说，我们慢慢来，一点也不着急。`,
        mood: 'calm',
        isBug: false
      }
    ];
    if (this.isOpen) {
      this.close();
    }
    this.refreshPersona();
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

    this.drawerEl.innerHTML = `
      <header class="st-header">
        <div class="st-head-left">
          ${avatarHtml}
          <div>
            <strong>${esc(p.displayName)}</strong>
            <small>${esc(p.roleTitle)} · 陪你慢慢想</small>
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
        <button type="button" class="st-quick-chip" data-st-quick="confused" data-st-text="这道题我没太看懂，可以带我看看吗？" ${this.isBusy ? 'disabled' : ''}>🤔 题目没看懂</button>
        <button type="button" class="st-quick-chip" data-st-quick="hint" data-st-text="可以给我一个小提示吗？" ${this.isBusy ? 'disabled' : ''}>💡 给个小提示</button>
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
    this.messages.push({
      role: 'assistant',
      text: result.reply,
      mood: result.mood,
      isBug: Boolean(result.isBug)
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
        result
      });
    }
    if (result.isBug && this.onBugReported) {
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
