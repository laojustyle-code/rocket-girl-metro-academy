// ============================================================================
// engine-mailbox.js — v54 Roxy 许愿池弹窗 & 家庭邮件通知（547815581@qq.com）
// - 独立调用 CloudBase 云函数 rg-mail-notify（未配 SMTP_PASS 时优雅降级为信箱存档）
// - 任何语音识别原话绝不回显在 Roxy/爸爸可见提示干扰中；许愿提交后可安全展示寄出确认
// ============================================================================

import { ASSET_PATHS, isParentSandboxMode } from './config.js?v=v56';
import { playSfx, stopVoice } from './asset-manager.js?v=v56';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function withTimeout(promise, ms = 6000) {
  let timer = null;
  return Promise.race([
    Promise.resolve(promise).finally(() => {
      if (timer !== null) window.clearTimeout(timer);
    }),
    new Promise((_, reject) => {
      timer = window.setTimeout(() => reject(new Error('mail_timeout')), ms);
    })
  ]);
}

let cachedMailApp = null;
let cachedMailAuth = false;

async function ensureCloudAppForMail(settings = {}) {
  const envId = String(settings?.cloudbaseEnvId || window.__CLOUDBASE_ENV_ID__ || '').trim();
  if (!envId || typeof window.cloudbase === 'undefined') return null;
  try {
    if (!cachedMailApp) cachedMailApp = window.cloudbase.init({ env: envId });
    if (!cachedMailAuth && cachedMailApp.auth) {
      const auth = cachedMailApp.auth({ persistence: 'local' });
      const hasState = typeof auth.hasLoginState === 'function'
        ? await withTimeout(auth.hasLoginState(), 3500)
        : false;
      if (!hasState) {
        if (typeof auth.signInAnonymously === 'function') {
          await withTimeout(auth.signInAnonymously(), 3500);
        } else if (typeof auth.anonymousAuthProvider === 'function') {
          await withTimeout(auth.anonymousAuthProvider().signIn(), 3500);
        }
      }
      cachedMailAuth = true;
    }
    return cachedMailApp;
  } catch (_e) {
    cachedMailAuth = false;
    return null;
  }
}

/**
 * 通过独立云函数 rg-mail-notify 向家长邮箱发送许愿 / 悄悄话邮件（永不抛出未捕获异常）
 * @returns {Promise<{ ok: boolean, sent: boolean, mailStatus: 'sent' | 'saved_only' | 'pending', reason?: string }>}
 */
export async function sendFamilyMailNotification({
  kind = 'dad_chat',
  content = '',
  stageTitle = '',
  questTitle = '',
  accuracyPct = null,
  settings = {}
} = {}) {
  if (isParentSandboxMode()) {
    return { ok: true, sent: false, mailStatus: 'saved_only', reason: 'parent_sandbox' };
  }
  const cleanText = String(content || '').trim();
  if (!cleanText) {
    return { ok: false, sent: false, mailStatus: 'saved_only', reason: 'empty_content' };
  }
  const app = await ensureCloudAppForMail(settings);
  if (!app || typeof app.callFunction !== 'function') {
    return { ok: true, sent: false, mailStatus: 'saved_only', reason: 'offline' };
  }
  try {
    const res = await withTimeout(
      app.callFunction({
        name: 'rg-mail-notify',
        data: {
          action: 'send',
          kind: kind === 'wish' ? 'wish' : 'dad_chat',
          content: cleanText,
          stageTitle: String(stageTitle || ''),
          questTitle: String(questTitle || ''),
          accuracyPct: typeof accuracyPct === 'number' ? Math.round(accuracyPct) : null
        }
      }),
      6000
    );
    const payload = (res && res.result) || {};
    if (payload && payload.sent === true) {
      return { ok: true, sent: true, mailStatus: 'sent' };
    }
    if (payload && payload.reason === 'smtp_pass_not_configured') {
      return { ok: true, sent: false, mailStatus: 'pending', reason: 'smtp_pass_not_configured' };
    }
    return { ok: true, sent: false, mailStatus: 'saved_only', reason: String(payload.reason || 'not_sent') };
  } catch (err) {
    return { ok: true, sent: false, mailStatus: 'saved_only', reason: String((err && err.message) || 'error') };
  }
}

export class RoxyWishModal {
  constructor({ overlayEl, iseRecorder, getSettings, onSubmitWish, onClosed, onToast } = {}) {
    this.overlayEl = overlayEl;
    this.iseRecorder = iseRecorder;
    this.getSettings = getSettings || (() => ({}));
    this.onSubmitWish = onSubmitWish || null;
    this.onClosed = onClosed || null;
    this.onToast = onToast || (() => {});

    this.stageTitle = '';
    this.gemName = '';
    this.accuracyPct = null;
    this.isRecording = false;
    this.hasVoiceText = false;
    this.voiceDraftText = '';
    this.submitting = false;
    this.submitted = false;
    this.autoCloseTimer = null;
  }

  speakWishLine(text) {
    if (this.getSettings?.().sfxEnabled === false) return;
    if (typeof window === 'undefined' || !window.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') return;
    try {
      stopVoice();
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(String(text || ''));
      u.lang = 'zh-CN';
      u.rate = 1.03;
      u.pitch = 1.08;
      window.speechSynthesis.speak(u);
    } catch (_e) {}
  }

  open({ stageTitle = '', gemName = '', accuracyPct = null } = {}) {
    if (!this.overlayEl) return;
    this.close({ silent: true });
    this.stageTitle = String(stageTitle || '');
    this.gemName = String(gemName || '');
    this.accuracyPct = typeof accuracyPct === 'number' ? Math.round(accuracyPct) : null;
    this.isRecording = false;
    this.hasVoiceText = false;
    this.voiceDraftText = '';
    this.submitting = false;
    this.submitted = false;

    this.overlayEl.classList.remove('hidden');
    this.render();
    playSfx(ASSET_PATHS.sfx.ding, this.getSettings?.().sfxEnabled !== false);
    this.speakWishLine('Super Haley！你这一关表现太棒啦！如果你下一关做得同样出色，最想在学院里看到或玩到什么新功能？快对着麦克风告诉 Roxy 吧！');
  }

  render() {
    if (!this.overlayEl) return;
    const rateBadge = this.accuracyPct !== null ? `一次独立正确率 ${this.accuracyPct}%` : '超英优异通关';

    if (this.submitted) {
      this.overlayEl.innerHTML = `
        <div class="roxy-wish-card is-done">
          <div class="rw-hero-row">
            <img src="assets/img/rg_idle.webp" alt="Roxy" class="rw-roxy-avatar" />
            <div class="rw-star-burst">🌟✉️</div>
          </div>
          <h3>收到愿望啦！</h3>
          <p class="rw-desc">Roxy 已经把你的心愿秘密放进超光速信箱，悄悄寄给爸爸咯！下一关继续加油，说不定很快就会实现哦～</p>
          <button type="button" id="btn-rw-done-close" class="tool-btn primary-fire-btn rw-main-btn">🚀 好耶！继续出发！</button>
        </div>
      `;
      document.getElementById('btn-rw-done-close')?.addEventListener('click', () => this.close());
      return;
    }

    this.overlayEl.innerHTML = `
      <div class="roxy-wish-card">
        <div class="rw-head">
          <span class="zone-pill gold">🌟 超英许愿池 · ${esc(rateBadge)}</span>
          <button type="button" id="btn-rw-skip" class="tool-btn rw-close-btn">⏭ 下次再许愿</button>
        </div>
        <div class="rw-hero-row">
          <img src="assets/img/rg_idle.webp" alt="Roxy" class="rw-roxy-avatar" />
          <div class="rw-bubble">
            <strong>Roxy 悄悄问你：</strong>
            <p>“Super Haley，你这一关太出色啦！如果下一关做得同样出色，你<strong>最想看到、玩到什么新功能</strong>呀？说完我悄悄写信告诉爸爸！”</p>
          </div>
        </div>

        <button type="button" id="btn-rw-mic" class="rw-mic-btn ${this.isRecording ? 'is-rec' : ''}" ${this.submitting ? 'disabled' : ''}>
          ${this.isRecording ? '⏹ 说完啦，点我停下来' : this.hasVoiceText ? '🔁 再重新录一遍愿望' : '🎙️ 点我对着 Roxy 说愿望'}
        </button>
        <div id="rw-status" class="rw-status ${this.hasVoiceText ? 'is-ok' : ''}">
          ${
            this.isRecording
              ? '🎙️ Roxy 正在竖起耳朵认真听你许愿…（说完点上面停止）'
              : this.hasVoiceText
              ? '✨ Roxy 已经记下你的声音愿望啦！点下方「寄给爸爸」就发送～'
              : '也可以在下面直接打字写愿望哦：'
          }
        </div>

        <textarea id="rw-text-input" class="rw-textarea" rows="2" maxlength="400" placeholder="比如：想加奥特曼机甲新关卡 / 想给蛋仔买滑板 / 想看新动画……"></textarea>

        <div class="rw-actions">
          <button type="button" id="btn-rw-send" class="tool-btn primary-fire-btn rw-main-btn" ${this.submitting ? 'disabled' : ''}>
            ${this.submitting ? '📨 正在秘密寄信给爸爸…' : '✉️ 把我的愿望寄给爸爸！'}
          </button>
        </div>
      </div>
    `;

    document.getElementById('btn-rw-skip')?.addEventListener('click', () => this.close());
    document.getElementById('btn-rw-mic')?.addEventListener('click', () => this.toggleRecord());
    document.getElementById('btn-rw-send')?.addEventListener('click', () => this.handleSubmit());
  }

  async toggleRecord() {
    if (this.submitting) return;
    if (this.isRecording) {
      this.isRecording = false;
      try { this.iseRecorder?.stopStoryRecording?.(); } catch (_e) {}
      this.render();
      return;
    }
    if (!this.iseRecorder || typeof this.iseRecorder.startStoryRecording !== 'function') {
      const st = document.getElementById('rw-status');
      if (st) st.textContent = '麦克风暂不可用，请在下面输入框打字许愿哦～';
      return;
    }
    stopVoice();
    this.isRecording = true;
    this.render();
    await this.iseRecorder.startStoryRecording({
      settings: this.getSettings(),
      lang: 'zh_cn',
      onStatus: (msg) => {
        const st = document.getElementById('rw-status');
        if (st && this.isRecording) st.textContent = `🎙️ Roxy 正在认真听你许愿…`;
      },
      onTranscript: () => {
        // 语音转文字仅在后台保存，不打断孩子说话
      },
      onComplete: ({ transcript }) => {
        this.isRecording = false;
        const clean = String(transcript || '').trim();
        if (clean) {
          this.voiceDraftText = clean;
          this.hasVoiceText = true;
        }
        if (this.overlayEl && !this.overlayEl.classList.contains('hidden')) {
          this.render();
        }
      }
    });
  }

  async handleSubmit() {
    if (this.submitting) return;
    if (this.isRecording) {
      this.isRecording = false;
      try { this.iseRecorder?.stopStoryRecording?.(); } catch (_e) {}
    }
    const typed = String(document.getElementById('rw-text-input')?.value || '').trim();
    const finalText = typed || this.voiceDraftText;
    if (!finalText) {
      const st = document.getElementById('rw-status');
      if (st) {
        st.textContent = '请先点麦克风说一句，或者在框里写下你的小愿望哦～';
        st.classList.remove('is-ok');
      }
      return;
    }

    this.submitting = true;
    this.render();
    if (this.onSubmitWish) {
      try {
        await this.onSubmitWish({
          text: finalText,
          stageTitle: this.stageTitle,
          gemName: this.gemName,
          accuracyPct: this.accuracyPct
        });
      } catch (_e) {}
    }
    this.submitting = false;
    this.submitted = true;
    this.render();
    playSfx(ASSET_PATHS.sfx.ding, this.getSettings?.().sfxEnabled !== false);
    this.speakWishLine('收到愿望啦！Roxy 已经秘密寄信给爸爸咯！');
    if (this.autoCloseTimer) window.clearTimeout(this.autoCloseTimer);
    this.autoCloseTimer = window.setTimeout(() => {
      if (this.submitted) this.close();
    }, 3200);
  }

  close({ silent = false } = {}) {
    if (this.autoCloseTimer) {
      window.clearTimeout(this.autoCloseTimer);
      this.autoCloseTimer = null;
    }
    if (this.isRecording) {
      this.isRecording = false;
      try { this.iseRecorder?.stopStoryRecording?.(); } catch (_e) {}
    }
    try { window.speechSynthesis?.cancel(); } catch (_e) {}
    if (this.overlayEl) {
      this.overlayEl.classList.add('hidden');
      this.overlayEl.innerHTML = '';
    }
    if (!silent && typeof this.onClosed === 'function') {
      this.onClosed();
    }
  }
}
