// ============================================================================
// parent-entry.js — 独立家长端页面 (/parent.html) 密码鉴权、学情加载与配置主控
// - 初始密码：9805（可在后台随时修改并同步）
// - 支持数字小键盘与物理键盘输入，会话期内免重复输入
// ============================================================================

import {
  loadSettings,
  saveSettings,
  loadProgress,
  saveProgress,
  resetAllProgress,
  mergeProgressSafe,
  normalizeParentPin
} from './config.js?v=v56';
import { SOURCE_DATA_FILES } from './curriculum-stages.js?v=v56';
import {
  loadAnalytics,
  saveAnalytics,
  resetAnalytics,
  mergeAnalyticsSafe,
  toggleBugReportResolved,
  toggleEnWordMastered
} from './analytics-manager.js?v=v56';
import { ParentDashboard } from './parent-dashboard.js?v=v56';
import {
  syncParentControlToCloudBase,
  syncStudentProgressToCloudBase,
  resetStudentProgressInCloudBase,
  pullStateFromCloudBase,
  getCloudBaseStatusText,
  getCloudReadMode
} from './cloudbase-bridge.js?v=v56';
import { initFullscreenSystem } from './fullscreen-helper.js?v=v56';
import {
  FITNESS_EXERCISES,
  DEFAULT_FITNESS_IDS,
  saveFitnessDemoVideo,
  deleteFitnessDemoVideo,
  listSavedFitnessDemoMeta
} from './engine-fitness-break.js?v=v56';
import {
  CONCERT_SHOWS,
  parseBilibiliInput,
  normalizeConcertConfig
} from './concert-hall-data.js?v=v56';

const SESSION_AUTH_KEY = 'rg_parent_unlocked_session_v1';

class StandaloneParentApp {
  constructor() {
    this.settings = loadSettings();
    this.progress = loadProgress();
    this.analytics = loadAnalytics();
    this.sourceCache = {};
    this.pinInput = '';
    this.resetConfirmPending = false;
    this.pendingSyncPromise = null;
    this.remotePollTimer = null;
    this.remotePollPaused = false;
    this.lastParentInteractionAt = Date.now();
    this.lastLocalParentWriteAt = 0;
    this.studentLastSeenAt = 0;
    this.studentLastStage = '';
    this.syncChannel = '';
    this.dbReadBlocked = false;
    this.initialCloudSynced = false;
    this.cloudBootstrapPromise = null;

    this.dashboard = new ParentDashboard({
      getSettings: () => this.settings,
      getDeviceStatus: () => ({
        isCloudConfigured: Boolean((this.settings.cloudbaseEnvId || window.__CLOUDBASE_ENV_ID__ || '').trim() && typeof window.cloudbase !== 'undefined'),
        syncChannel: this.syncChannel,
        studentLastSeenAt: this.studentLastSeenAt,
        studentLastStage: this.studentLastStage,
        dbReadBlocked: Boolean(this.dbReadBlocked)
      }),
      saveSettingsAndApply: async (patch) => {
        const stampedPatch = { ...patch, settingsUpdatedAt: Date.now() };
        this.settings = saveSettings({ ...this.settings, ...stampedPatch });
        this.lastLocalParentWriteAt = Date.now();
        const syncTask = syncParentControlToCloudBase(this.settings);
        this.pendingSyncPromise = syncTask;
        const result = await syncTask;
        if (result && result.channel) this.syncChannel = result.channel;
        if (this.pendingSyncPromise === syncTask) {
          this.pendingSyncPromise = null;
        }
        return result;
      },
      onQuickLaunchStudent: async () => {
        await this.waitPendingSync();
        window.location.href = 'index.html?role=student';
      },
      getProgress: () => this.progress,
      getAnalytics: () => this.analytics,
      onToggleBugResolved: (bugId) => {
        this.analytics = toggleBugReportResolved(this.analytics, bugId);
        return this.analytics;
      },
      onToggleWordMastered: (word) => {
        this.analytics = toggleEnWordMastered(this.analytics, word);
        syncStudentProgressToCloudBase({ settings: this.settings, analytics: this.analytics }).catch(() => {});
        return this.analytics;
      },
      fetchAllSources: () => this.fetchAllSources(),
      getSourceCache: () => this.sourceCache,
      onToast: (m) => this.showToast(m)
    });
  }

  async waitPendingSync(maxMs = 2500) {
    if (!this.pendingSyncPromise) return;
    try {
      await Promise.race([
        this.pendingSyncPromise,
        new Promise((resolve) => window.setTimeout(resolve, maxMs))
      ]);
    } catch (_err) {
      // 超时不阻塞跳转，本地 localStorage 已落盘
    }
  }

  applyCloudDocSafely(cloudDoc) {
    if (!cloudDoc) return;
    if (cloudDoc._syncChannel) this.syncChannel = cloudDoc._syncChannel;
    if (typeof cloudDoc._dbReadBlocked === 'boolean') this.dbReadBlocked = cloudDoc._dbReadBlocked;
    if (typeof cloudDoc.studentLastSeenAt === 'number') this.studentLastSeenAt = cloudDoc.studentLastSeenAt;
    if (typeof cloudDoc.studentLastStage === 'string') this.studentLastStage = cloudDoc.studentLastStage;

    // 孩子学情与进度：检查重置代际，防旧缓存诈尸；同代际下做无损合并
    const cloudResetSeq = Number(cloudDoc.progressResetSeq ?? cloudDoc.progress?.resetSeq ?? 0);
    const localResetSeq = Number(this.progress.resetSeq || 0);
    if (cloudResetSeq > localResetSeq) {
      this.progress = resetAllProgress(cloudResetSeq);
      this.analytics = resetAnalytics();
      if (cloudDoc.progress && typeof cloudDoc.progress === 'object' && Object.keys(cloudDoc.progress).length > 0) {
        const mergedAfterReset = mergeProgressSafe(this.progress, cloudDoc.progress);
        mergedAfterReset.resetSeq = cloudResetSeq;
        this.progress = saveProgress(mergedAfterReset, { preserveTimestamp: true });
      }
      if (cloudDoc.analytics && typeof cloudDoc.analytics === 'object' && Object.keys(cloudDoc.analytics).length > 0) {
        this.analytics = saveAnalytics(mergeAnalyticsSafe(this.analytics, cloudDoc.analytics));
      }
    } else {
      if (cloudDoc.progress && typeof cloudDoc.progress === 'object' && Object.keys(cloudDoc.progress).length > 0) {
        const mergedProg = mergeProgressSafe(this.progress, cloudDoc.progress);
        mergedProg.resetSeq = Math.max(localResetSeq, cloudResetSeq);
        this.progress = saveProgress(mergedProg, { preserveTimestamp: true });
      }
      if (cloudDoc.analytics && typeof cloudDoc.analytics === 'object' && Object.keys(cloudDoc.analytics).length > 0) {
        this.analytics = saveAnalytics(mergeAnalyticsSafe(this.analytics, cloudDoc.analytics));
      }
    }

      const cloudTs = Number(cloudDoc.settingsUpdatedAt || 0);
      const cloudSeq = Number(cloudDoc.commandSeq || 0);
      const localSeq = Number(this.settings.commandSeq || 0);
      // 仅在本机刚点过保存 5 秒内、且云端 seq 未领先时防旧快照回滚；其余时候采信云端最新家长配置
      if (
        this.lastLocalParentWriteAt > 0 &&
        Date.now() - this.lastLocalParentWriteAt < 5000 &&
        cloudSeq <= localSeq &&
        cloudTs > 0 &&
        cloudTs < this.lastLocalParentWriteAt
      ) {
        return;
      }

    const patch = {};
    if (Array.isArray(cloudDoc.unlockedStages) && cloudDoc.unlockedStages.length > 0) {
      patch.unlockedStages = cloudDoc.unlockedStages;
    }
    if (cloudDoc.parentPin) patch.parentPin = normalizeParentPin(cloudDoc.parentPin);
    if (typeof cloudDoc.playAllowed === 'boolean') patch.playAllowed = cloudDoc.playAllowed;
    if (typeof cloudDoc.gameFrozen === 'boolean') patch.gameFrozen = cloudDoc.gameFrozen;
    if (typeof cloudDoc.frozenAt === 'number') patch.frozenAt = cloudDoc.frozenAt;
    if (typeof cloudDoc.frozenNote === 'string') patch.frozenNote = cloudDoc.frozenNote;
    if (typeof cloudDoc.replayApprovedStageId === 'string') patch.replayApprovedStageId = cloudDoc.replayApprovedStageId;
    if (typeof cloudDoc.missionAuthToken === 'string') patch.missionAuthToken = cloudDoc.missionAuthToken;
    if (typeof cloudDoc.missionOrderNote === 'string') patch.missionOrderNote = cloudDoc.missionOrderNote;
    if (typeof cloudDoc.missionDurationMin === 'number') patch.missionDurationMin = cloudDoc.missionDurationMin;
    if (typeof cloudDoc.missionGrantedAt === 'number') patch.missionGrantedAt = cloudDoc.missionGrantedAt;
    if (Array.isArray(cloudDoc.missionTargetStageIds) && cloudDoc.missionTargetStageIds.length > 0) {
      patch.missionTargetStageIds = cloudDoc.missionTargetStageIds;
    }
    if (cloudDoc.minigameTrigger) patch.minigameTrigger = cloudDoc.minigameTrigger;
    if (cloudDoc.cinemaSkipRule) patch.cinemaSkipRule = cloudDoc.cinemaSkipRule;
    if (cloudDoc.fitnessBreakMode) patch.fitnessBreakMode = cloudDoc.fitnessBreakMode;
    if (typeof cloudDoc.fitnessDurationSec === 'number') patch.fitnessDurationSec = cloudDoc.fitnessDurationSec;
    if (Array.isArray(cloudDoc.fitnessEnabledIds) && cloudDoc.fitnessEnabledIds.length > 0) {
      patch.fitnessEnabledIds = cloudDoc.fitnessEnabledIds;
    }
    if (['roxy', 'teacher', 'dad', 'mom'].includes(cloudDoc.tutorPersona)) {
      patch.tutorPersona = cloudDoc.tutorPersona;
    }
    if (typeof cloudDoc.tutorCustomName === 'string') patch.tutorCustomName = cloudDoc.tutorCustomName;
    if (typeof cloudDoc.tutorVoiceEnabled === 'boolean') patch.tutorVoiceEnabled = cloudDoc.tutorVoiceEnabled;
    if (typeof cloudDoc.dailyPoemEnabled === 'boolean') patch.dailyPoemEnabled = cloudDoc.dailyPoemEnabled;
    if (cloudDoc.mathReadCheckMode === 'volume' || cloudDoc.mathReadCheckMode === 'iat') {
      patch.mathReadCheckMode = cloudDoc.mathReadCheckMode;
    }
    if (cloudDoc.dailyHomework && typeof cloudDoc.dailyHomework === 'object') {
      patch.dailyHomework = {
        date: String(cloudDoc.dailyHomework.date || ''),
        updatedAt: Number(cloudDoc.dailyHomework.updatedAt || 0),
        items: Array.isArray(cloudDoc.dailyHomework.items) ? cloudDoc.dailyHomework.items : [],
        gateEnabled: Boolean(cloudDoc.dailyHomework.gateEnabled === true),
        concertConfig: normalizeConcertConfig(cloudDoc.dailyHomework.concertConfig)
      };
    }
    if (typeof cloudDoc.homeworkParentConfirmedDate === 'string') {
      patch.homeworkParentConfirmedDate = cloudDoc.homeworkParentConfirmedDate;
    }
    if (cloudTs > 0) patch.settingsUpdatedAt = cloudTs;
    if (cloudSeq > 0) patch.commandSeq = cloudSeq;
    if (Object.keys(patch).length > 0) {
      this.settings = saveSettings({ ...this.settings, ...patch });
    }
  }

  async pullAndRefreshRemote() {
    if (document.getElementById('parent-dashboard-screen')?.classList.contains('hidden')) return;
    const cloudDoc = await pullStateFromCloudBase(this.settings);
    if (!cloudDoc) return;
    this.applyCloudDocSafely(cloudDoc);
    if (this.dashboard.activeTab === 'launch') {
      this.dashboard.renderPlayGateBanner();
    } else if (this.dashboard.activeTab === 'homework') {
      this.dashboard.renderHomeworkTab();
    } else if (this.dashboard.activeTab === 'overview') {
      this.dashboard.renderOverviewTab();
    }
  }

  startRemoteMonitor() {
    if (this.remotePollTimer) {
      window.clearTimeout(this.remotePollTimer);
      this.remotePollTimer = null;
    }
    this.remotePollPaused = false;
    this.lastParentInteractionAt = Date.now();

    const scheduleNext = () => {
      if (this.remotePollTimer) {
        window.clearTimeout(this.remotePollTimer);
        this.remotePollTimer = null;
      }
      if (document.getElementById('parent-dashboard-screen')?.classList.contains('hidden')) return;
      if (Date.now() - (this.lastParentInteractionAt || 0) > 5 * 60 * 1000) {
        this.remotePollPaused = true;
        return;
      }
      const delayMs = getCloudReadMode().dbDirectReadVerified ? 15000 : 25000;
      this.remotePollTimer = window.setTimeout(async () => {
        this.remotePollTimer = null;
        if (document.getElementById('parent-dashboard-screen')?.classList.contains('hidden')) return;
        if (!document.hidden) {
          await this.pullAndRefreshRemote();
        }
        scheduleNext();
      }, delayMs);
    };

    const wakeMonitor = () => {
      this.lastParentInteractionAt = Date.now();
      if (this.remotePollPaused && !document.hidden) {
        this.remotePollPaused = false;
        this.pullAndRefreshRemote();
        scheduleNext();
      } else if (!this.remotePollTimer && !document.hidden) {
        scheduleNext();
      }
    };

    scheduleNext();

    if (!this.remoteFocusBound) {
      this.remoteFocusBound = true;
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) {
          this.lastParentInteractionAt = Date.now();
          this.remotePollPaused = false;
          this.pullAndRefreshRemote();
          scheduleNext();
        }
      });
      window.addEventListener('focus', () => {
        if (!document.hidden) {
          this.lastParentInteractionAt = Date.now();
          this.remotePollPaused = false;
          this.pullAndRefreshRemote();
          scheduleNext();
        }
      });
      let lastStamp = 0;
      const onInteract = () => {
        const now = Date.now();
        if (now - lastStamp < 3000) return;
        lastStamp = now;
        wakeMonitor();
      };
      document.addEventListener('pointerdown', onInteract, { passive: true });
      document.addEventListener('keydown', onInteract, { passive: true });
    }
  }

  showToast(message, ms = 2600) {
    const el = document.getElementById('toast-banner');
    if (!el) return;
    el.textContent = message;
    el.classList.remove('hidden');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => el.classList.add('hidden'), ms);
  }

  async fetchSourceJson(srcKey) {
    if (this.sourceCache[srcKey]) return this.sourceCache[srcKey];
    const file = SOURCE_DATA_FILES[srcKey];
    if (!file) return null;
    try {
      const resp = await fetch(file);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      this.sourceCache[srcKey] = data;
      return data;
    } catch (_err) {
      return null;
    }
  }

  async fetchAllSources() {
    await Promise.all(Object.keys(SOURCE_DATA_FILES).map((k) => this.fetchSourceJson(k)));
  }

  async init() {
    initFullscreenSystem({ onToast: (m) => this.showToast(m, 4200) });

    // 拦截顶栏/登录页“去学生端”跳转链接，确保挂起的云同步写入完成后再跳转，防止旧云快照踢回锁屏
    document.querySelectorAll('a[href="index.html?role=student"]').forEach((link) => {
      link.addEventListener('click', async (e) => {
        if (!this.pendingSyncPromise) return;
        e.preventDefault();
        await this.waitPendingSync();
        window.location.href = 'index.html?role=student';
      });
    });

    // 0ms 同步绑定数字键盘、选项卡与设置表单，绝不让云端网络抖动/超时卡死 9805 登录！
    this.bindPinLogin();
    this.dashboard.bindTabs();
    this.bindDashboardControls();
    this.fillSettingsForm();

    const alreadyAuthed = window.sessionStorage.getItem(SESSION_AUTH_KEY) === '1';
    if (alreadyAuthed) {
      await this.enterDashboard();
    } else {
      this.syncPinDots();
    }

    // 后台非阻塞拉取云端最新配置与学情（内置 4.5s 超时熔断，失败绝不阻塞登录与使用）
    this.bootstrapCloudSyncNonBlocking();
  }

  bootstrapCloudSyncNonBlocking() {
    if (this.cloudBootstrapPromise) return this.cloudBootstrapPromise;
    this.cloudBootstrapPromise = (async () => {
      try {
        const cloudDoc = await pullStateFromCloudBase(this.settings, { timeoutMs: 4500 });
        if (cloudDoc) {
          this.applyCloudDocSafely(cloudDoc);
          this.initialCloudSynced = true;
          this.fillSettingsForm();
          const dashVisible = !document.getElementById('parent-dashboard-screen')?.classList.contains('hidden');
          if (dashVisible) {
            const banner = document.getElementById('standalone-cb-banner');
            if (banner) banner.textContent = getCloudBaseStatusText(this.settings);
            if (this.dashboard.activeTab === 'launch') this.dashboard.renderPlayGateBanner();
            else if (this.dashboard.activeTab === 'homework') this.dashboard.renderHomeworkTab();
            else if (this.dashboard.activeTab === 'overview') this.dashboard.renderOverviewTab();
          } else if (this.pinInput.length === 0) {
            this.syncPinDots();
          }
        }
      } catch (_err) {
        // 离线或代理抖动时静默降级到本机缓存
      } finally {
        this.cloudBootstrapPromise = null;
      }
    })();
    return this.cloudBootstrapPromise;
  }

  syncPinDots() {
    const expectedLen = Math.max(4, normalizeParentPin(this.settings.parentPin).length);
    const row = document.getElementById('standalone-pin-dots');
    if (!row) return;
    row.innerHTML = Array.from({ length: expectedLen }, (_, i) =>
      `<span class="pin-dot ${i < this.pinInput.length ? 'filled' : ''}"></span>`
    ).join('');
  }

  handlePinKey(key) {
    const expected = normalizeParentPin(this.settings.parentPin);
    if (key === 'CLR') {
      this.pinInput = '';
    } else if (key === 'DEL') {
      this.pinInput = this.pinInput.slice(0, -1);
    } else if (/^\d$/.test(key) && this.pinInput.length < expected.length) {
      this.pinInput += key;
    }
    this.syncPinDots();

    if (this.pinInput.length === expected.length) {
      const matched =
        this.pinInput === expected ||
        (!this.initialCloudSynced && this.pinInput === '9805' && expected === '9805');
      if (matched) {
        window.sessionStorage.setItem(SESSION_AUTH_KEY, '1');
        this.pinInput = '';
        this.enterDashboard();
      } else {
        const msg = document.getElementById('standalone-pin-msg');
        if (msg) {
          msg.style.color = '#ff8a80';
          msg.textContent = '❌ 密码不正确，请重新输入！';
        }
        this.pinInput = '';
        window.setTimeout(() => this.syncPinDots(), 260);
      }
    }
  }

  bindPinLogin() {
    document.querySelectorAll('[data-sp-num]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.handlePinKey(btn.getAttribute('data-sp-num'));
      });
    });

    // 支持电脑端直接用数字键盘敲密码登录
    window.addEventListener('keydown', (e) => {
      const loginVisible = !document.getElementById('parent-login-screen')?.classList.contains('hidden');
      if (!loginVisible) return;
      if (/^\d$/.test(e.key)) {
        this.handlePinKey(e.key);
      } else if (e.key === 'Backspace') {
        this.handlePinKey('DEL');
      } else if (e.key === 'Escape') {
        this.handlePinKey('CLR');
      }
    });
  }

  async enterDashboard() {
    document.getElementById('parent-login-screen')?.classList.add('hidden');
    document.getElementById('parent-dashboard-screen')?.classList.remove('hidden');
    const banner = document.getElementById('standalone-cb-banner');
    if (banner) banner.textContent = getCloudBaseStatusText(this.settings);
    this.fillSettingsForm();
    // 默认直接打开第 1 选项卡「🚀 发射」，并启动轻轮询同步孩子平板进度与在线状态
    await this.dashboard.open('launch');
    if (!this.initialCloudSynced) {
      this.pullAndRefreshRemote().catch(() => {});
    }
    this.startRemoteMonitor();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  fillSettingsForm() {
    const s = this.settings;
    const setVal = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.value = v;
    };
    setVal('sp-parent-pin', s.parentPin || '9805');
    setVal('sp-cb-envid', s.cloudbaseEnvId || '');
    setVal('sp-cb-model', s.cloudbaseAiModel || 'hy4-flash');
    setVal('sp-cb-endpoint', s.cloudbaseAiEndpoint || '');
    setVal('sp-xf-proxy', s.xunfeiAuthEndpoint || '');
    setVal('sp-ocr-proxy', s.ocrProxyEndpoint || '');
    setVal('sp-xf-appid', s.xfAppId || '');
    setVal('sp-xf-apikey', s.xfApiKey || '');
    setVal('sp-xf-apisecret', s.xfApiSecret || '');
    setVal('sp-xf-pass', String(s.passScore ?? 70));
    setVal('sp-xf-tol', String(s.speechTolerance ?? 8));
    setVal('sp-mock-speech', s.mockSpeechMode || 'auto_smart');
    setVal('sp-ds-apikey', s.dsApiKey || '');
    setVal('sp-ds-baseurl', s.dsBaseUrl || 'https://api.deepseek.com');
    setVal('sp-ds-model', s.dsModel || 'deepseek-chat');
    setVal('sp-ds-ocr-model', s.dsOcrModel || '');
    setVal('sp-ds-ocr-baseurl', s.dsOcrBaseUrl || '');
    setVal('sp-minigame-trigger', s.minigameTrigger || 'mid_and_boss');
    setVal('sp-cinema-skip', s.cinemaSkipRule || 'after_45s');
    setVal('sp-fitness-mode', s.fitnessBreakMode || 'every_room');
    setVal('sp-fitness-sec', String(s.fitnessDurationSec || 18));
    setVal('sp-tutor-persona', s.tutorPersona || 'dad');
    setVal('sp-tutor-custom-name', s.tutorCustomName || '');
    setVal('sp-math-read-mode', s.mathReadCheckMode === 'volume' ? 'volume' : 'iat');
    const tvEl = document.getElementById('sp-tutor-voice');
    if (tvEl) tvEl.checked = s.tutorVoiceEnabled !== false;
    setVal('sp-mission-duration', String(s.missionDurationMin || 0));
    setVal(
      'sp-order-note',
      s.missionOrderNote || '学校作业和每日练习全部出色完成！布鲁姆市长正式批准开启大都会超英行动！'
    );

    const pv = document.getElementById('sp-pass-val');
    if (pv) pv.textContent = String(s.passScore ?? 70);
    const tv = document.getElementById('sp-tol-val');
    if (tv) tv.textContent = String(s.speechTolerance ?? 8);
    const cbStatus = document.getElementById('sp-cb-status');
    if (cbStatus) cbStatus.textContent = getCloudBaseStatusText(s);
    const dpEl = document.getElementById('sp-daily-poem-enabled');
    if (dpEl) dpEl.checked = s.dailyPoemEnabled !== false;
    const tk = document.getElementById('sp-takeoff-enabled');
    if (tk) tk.checked = Boolean(s.enableTakeoff);

    this.renderConcertSettingsCard();
    this.renderFitnessSettingsList();
  }

  getConcertConfig() {
    return normalizeConcertConfig(this.settings?.dailyHomework?.concertConfig);
  }

  async persistConcertConfig(nextCfg, toastOkText) {
    const clean = normalizeConcertConfig({ ...nextCfg, updatedAt: Date.now() });
    const curHw = this.settings.dailyHomework && typeof this.settings.dailyHomework === 'object'
      ? this.settings.dailyHomework
      : { date: '', updatedAt: 0, items: [], gateEnabled: false };
    this.settings = saveSettings({
      ...this.settings,
      settingsUpdatedAt: Date.now(),
      dailyHomework: {
        ...curHw,
        concertConfig: clean
      }
    });
    this.lastLocalParentWriteAt = Date.now();
    this.renderConcertSettingsCard();
    const syncRes = await syncParentControlToCloudBase(this.settings);
    if (syncRes && syncRes.channel) this.syncChannel = syncRes.channel;
    this.showToast(
      syncRes.mode === 'error'
        ? `⚠️ 已保存到本机，但云同步失败：${syncRes.error}`
        : syncRes.mode === 'cloudbase'
        ? `☁️ ${toastOkText}`
        : `✅ ${toastOkText}`
    );
  }

  renderConcertSettingsCard() {
    const host = document.getElementById('sp-concert-list');
    if (!host) return;
    const cfg = this.getConcertConfig();
    const hiddenSet = new Set(cfg.hiddenDefaultIds);
    const esc = (str) => String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

    host.innerHTML = CONCERT_SHOWS.map((show) => {
      const customRows = cfg.customTracks.filter((t) => t.showId === show.id);
      const customHtml = customRows.map((t) => `
        <div class="sp-concert-row is-custom">
          <div class="sp-cr-meta">
            <strong><span class="sp-cr-badge custom">✨ 家长精选</span> ${esc(t.title)}</strong>
            <small>${esc(t.bvid)} · P${t.page || 1}${t.startSec > 0 ? ` · ${t.startSec}s 起播` : ''} · ${esc(t.durationLabel || '精选')}</small>
          </div>
          <button type="button" class="sp-fit-btn danger" data-concert-del="${esc(t.id)}">删除</button>
        </div>
      `).join('');

      const defaultHtml = show.tracks.map((t) => {
        const isHidden = hiddenSet.has(t.id);
        return `
          <div class="sp-concert-row ${isHidden ? 'is-hidden' : ''}">
            <div class="sp-cr-meta">
              <strong><span class="sp-cr-badge">${isHidden ? '已隐藏' : esc(t.tag)}</span> ${esc(t.title)}</strong>
              <small>${esc(t.bvid)} · ${esc(t.durationLabel)}</small>
            </div>
            <button type="button" class="sp-fit-btn ${isHidden ? '' : 'muted'}" data-concert-toggle-def="${esc(t.id)}">${isHidden ? '恢复' : '隐藏'}</button>
          </div>
        `;
      }).join('');

      return `
        <div class="sp-concert-group">
          <div class="sp-concert-group-title">${esc(show.shortLabel)}（${customRows.length} 自选 + ${show.tracks.filter((x) => !hiddenSet.has(x.id)).length} 默认）</div>
          ${customHtml}${defaultHtml}
        </div>
      `;
    }).join('');

    host.querySelectorAll('[data-concert-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-concert-del');
        if (!id) return;
        const cur = this.getConcertConfig();
        this.persistConcertConfig(
          { ...cur, customTracks: cur.customTracks.filter((t) => t.id !== id) },
          '已移除自定义曲目并同步平板！'
        );
      });
    });

    host.querySelectorAll('[data-concert-toggle-def]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-concert-toggle-def');
        if (!id) return;
        const cur = this.getConcertConfig();
        const set = new Set(cur.hiddenDefaultIds);
        const hiding = !set.has(id);
        if (hiding) set.add(id);
        else set.delete(id);
        this.persistConcertConfig(
          { ...cur, hiddenDefaultIds: [...set] },
          hiding ? '已隐藏该默认曲目并同步！' : '已恢复该默认曲目并同步！'
        );
      });
    });
  }

  async renderFitnessSettingsList() {
    const host = document.getElementById('sp-fitness-list');
    if (!host) return;
    const savedList = await listSavedFitnessDemoMeta();
    const savedMap = new Map(savedList.map((r) => [r.id, r]));
    const enabled = Array.isArray(this.settings.fitnessEnabledIds) && this.settings.fitnessEnabledIds.length > 0
      ? this.settings.fitnessEnabledIds
      : DEFAULT_FITNESS_IDS;

    host.innerHTML = FITNESS_EXERCISES.map((ex) => {
      const checked = enabled.includes(ex.id) ? 'checked' : '';
      const meta = savedMap.get(ex.id);
      const sizeStr = meta
        ? meta.size >= 1024 * 1024
          ? `${(meta.size / (1024 * 1024)).toFixed(1)} MB`
          : `${Math.max(1, Math.round(meta.size / 1024))} KB`
        : '';
      return `
        <div class="sp-fitness-row">
          <label class="sp-fit-check">
            <input type="checkbox" data-fit-enable="${ex.id}" ${checked} />
            <span class="sp-fit-ico">${ex.icon}</span>
            <div class="sp-fit-meta">
              <strong>${ex.name}</strong>
              <small>${ex.category} · ${ex.targetBadge}</small>
            </div>
          </label>
          <div class="sp-fit-video-ctrl">
            ${
              meta
                ? `<span class="sp-fit-vid-tag ok">已导本机 (${sizeStr})</span>`
                : ex.builtinDemoUrl
                ? `<span class="sp-fit-vid-tag ok">✨ 已内置 Super Haley 3D 示范</span>`
                : `<span class="sp-fit-vid-tag">未导示范</span>`
            }
            <label class="sp-fit-btn">
              📹 ${meta ? '替换' : ex.builtinDemoUrl ? '自定义替换' : '导入'}
              <input type="file" accept="video/*" data-fit-upload="${ex.id}" hidden />
            </label>
            ${
              meta
                ? `<button type="button" class="sp-fit-btn danger" data-fit-del="${ex.id}">删</button>`
                : ''
            }
          </div>
        </div>
      `;
    }).join('');

    host.querySelectorAll('[data-fit-upload]').forEach((inp) => {
      inp.addEventListener('change', async (e) => {
        const id = inp.getAttribute('data-fit-upload');
        const file = e.target.files && e.target.files[0];
        if (!id || !file) return;
        try {
          await saveFitnessDemoVideo(id, file, file.name);
          this.showToast(`✅ 已保存示范视频「${file.name}」到本机！`);
          this.renderFitnessSettingsList();
        } catch (err) {
          this.showToast(`⚠️ 保存失败：${String(err?.message || err)}`);
        }
      });
    });

    host.querySelectorAll('[data-fit-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-fit-del');
        if (!id) return;
        await deleteFitnessDemoVideo(id);
        this.showToast('🗑️ 已删除本机示范视频');
        this.renderFitnessSettingsList();
      });
    });
  }

  bindDashboardControls() {
    document.getElementById('sp-xf-pass')?.addEventListener('input', (e) => {
      const pv = document.getElementById('sp-pass-val');
      if (pv) pv.textContent = e.target.value;
    });
    document.getElementById('sp-xf-tol')?.addEventListener('input', (e) => {
      const tv = document.getElementById('sp-tol-val');
      if (tv) tv.textContent = e.target.value;
    });

    document.getElementById('btn-standalone-refresh')?.addEventListener('click', async () => {
      this.settings = loadSettings();
      this.progress = loadProgress();
      this.analytics = loadAnalytics();
      const cloudDoc = await pullStateFromCloudBase(this.settings);
      this.applyCloudDocSafely(cloudDoc);
      await this.dashboard.open(this.dashboard.activeTab);
      this.showToast('✅ 已刷新最新做题学情数据！');
    });

    document.getElementById('btn-standalone-lock')?.addEventListener('click', () => {
      if (this.remotePollTimer) {
        window.clearTimeout(this.remotePollTimer);
        this.remotePollTimer = null;
      }
      window.sessionStorage.removeItem(SESSION_AUTH_KEY);
      this.pinInput = '';
      document.getElementById('parent-dashboard-screen')?.classList.add('hidden');
      document.getElementById('parent-login-screen')?.classList.remove('hidden');
      this.syncPinDots();
    });

    document.getElementById('btn-scroll-up')?.addEventListener('click', () => {
      window.scrollBy({ top: -Math.round(window.innerHeight * 0.65), behavior: 'smooth' });
    });
    document.getElementById('btn-scroll-down')?.addEventListener('click', () => {
      window.scrollBy({ top: Math.round(window.innerHeight * 0.65), behavior: 'smooth' });
    });

    document.querySelectorAll('[data-sp-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const inp = document.getElementById('sp-order-note');
        if (inp) inp.value = btn.getAttribute('data-sp-preset') || '';
      });
    });

    const handleSaveAllSettings = async () => {
      const nextPin = (document.getElementById('sp-parent-pin')?.value || '').trim();
      if (nextPin && !/^\d{4,8}$/.test(nextPin)) {
        this.showToast('⚠️ 家长密码请设置为 4–8 位纯数字哦！');
        return;
      }
      const checkedFitIds = Array.from(document.querySelectorAll('[data-fit-enable]:checked'))
        .map((el) => el.getAttribute('data-fit-enable'))
        .filter(Boolean);
      const nextDur = parseInt(document.getElementById('sp-mission-duration')?.value || '0', 10) || 0;
      const nextNote =
        (document.getElementById('sp-order-note')?.value || '').trim() ||
        '学校作业和每日练习全部出色完成！布鲁姆市长正式批准开启大都会超英行动！';
      const patch = {
        ...this.settings,
        settingsUpdatedAt: Date.now(),
        parentPin: normalizeParentPin(nextPin || this.settings.parentPin),
        cloudbaseEnvId: (document.getElementById('sp-cb-envid')?.value || '').trim(),
        cloudbaseAiModel: document.getElementById('sp-cb-model')?.value || 'hy4-flash',
        cloudbaseAiEndpoint: (document.getElementById('sp-cb-endpoint')?.value || '').trim(),
        xunfeiAuthEndpoint: (document.getElementById('sp-xf-proxy')?.value || '').trim(),
        ocrProxyEndpoint: (document.getElementById('sp-ocr-proxy')?.value || '').trim(),
        xfAppId: (document.getElementById('sp-xf-appid')?.value || '').trim(),
        xfApiKey: (document.getElementById('sp-xf-apikey')?.value || '').trim(),
        xfApiSecret: (document.getElementById('sp-xf-apisecret')?.value || '').trim(),
        passScore: parseInt(document.getElementById('sp-xf-pass')?.value || '70', 10),
        speechTolerance: parseInt(document.getElementById('sp-xf-tol')?.value || '8', 10),
        mockSpeechMode: document.getElementById('sp-mock-speech')?.value || 'auto_smart',
        dsApiKey: (document.getElementById('sp-ds-apikey')?.value || '').trim(),
        dsBaseUrl: (document.getElementById('sp-ds-baseurl')?.value || '').trim() || 'https://api.deepseek.com',
        dsModel: (document.getElementById('sp-ds-model')?.value || '').trim() || 'deepseek-chat',
        dsOcrModel: (document.getElementById('sp-ds-ocr-model')?.value || '').trim(),
        dsOcrBaseUrl: (document.getElementById('sp-ds-ocr-baseurl')?.value || '').trim(),
        minigameTrigger: document.getElementById('sp-minigame-trigger')?.value || 'mid_and_boss',
        cinemaSkipRule: document.getElementById('sp-cinema-skip')?.value || 'after_45s',
        fitnessBreakMode: document.getElementById('sp-fitness-mode')?.value || 'every_room',
        fitnessDurationSec: parseInt(document.getElementById('sp-fitness-sec')?.value || '18', 10) || 18,
        fitnessEnabledIds: checkedFitIds.length > 0 ? checkedFitIds : DEFAULT_FITNESS_IDS,
        tutorPersona: document.getElementById('sp-tutor-persona')?.value || 'dad',
        tutorCustomName: (document.getElementById('sp-tutor-custom-name')?.value || '').trim().slice(0, 12),
        mathReadCheckMode: document.getElementById('sp-math-read-mode')?.value === 'volume' ? 'volume' : 'iat',
        tutorVoiceEnabled: document.getElementById('sp-tutor-voice')
          ? Boolean(document.getElementById('sp-tutor-voice').checked)
          : true,
        missionDurationMin: nextDur,
        missionOrderNote: nextNote,
        dailyPoemEnabled: document.getElementById('sp-daily-poem-enabled')
          ? Boolean(document.getElementById('sp-daily-poem-enabled').checked)
          : true,
        enableTakeoff: Boolean(document.getElementById('sp-takeoff-enabled')?.checked)
      };
      if (patch.playAllowed && patch.missionDurationMin !== this.settings.missionDurationMin) {
        patch.missionGrantedAt = Date.now();
      }
      this.settings = saveSettings(patch);
      this.lastLocalParentWriteAt = Date.now();
      const syncRes = await syncParentControlToCloudBase(this.settings);
      if (syncRes && syncRes.channel) this.syncChannel = syncRes.channel;
      this.fillSettingsForm();
      this.dashboard.renderPlayGateBanner();
      const banner = document.getElementById('standalone-cb-banner');
      if (banner) banner.textContent = getCloudBaseStatusText(this.settings);
      this.showToast(
        syncRes.mode === 'error'
          ? `⚠️ 已保存到本机，但云端同步失败：${syncRes.error}`
          : syncRes.mode === 'cloudbase'
          ? '☁️ 设置已保存并同步至云端！'
          : '✅ 设置已保存到本机！'
      );
    };

    document.getElementById('sp-concert-bili-input')?.addEventListener('input', (e) => {
      const hint = document.getElementById('sp-concert-parse-hint');
      if (!hint) return;
      const val = String(e.target.value || '').trim();
      if (!val) {
        hint.textContent = '等待粘贴（自动识别 BV 号、分 P 与【标题】）';
        hint.className = 'sp-concert-hint';
        return;
      }
      const parsed = parseBilibiliInput(val);
      if (!parsed) {
        hint.textContent = '⚠️ 未识别到有效 BV 号（需要类似 BV11t411U7QM 的 12 位编号）';
        hint.className = 'sp-concert-hint is-err';
        return;
      }
      hint.textContent = `✅ 已识别：${parsed.bvid} · 第 ${parsed.page} P${parsed.guessedTitle ? ` · 标题「${parsed.guessedTitle}」` : ''}`;
      hint.className = 'sp-concert-hint is-ok';
      const titleInp = document.getElementById('sp-concert-title');
      if (titleInp && !titleInp.value.trim() && parsed.guessedTitle) {
        titleInp.value = parsed.guessedTitle;
      }
    });

    document.getElementById('btn-sp-concert-add')?.addEventListener('click', () => {
      const raw = document.getElementById('sp-concert-bili-input')?.value || '';
      const parsed = parseBilibiliInput(raw);
      if (!parsed) {
        this.showToast('⚠️ 请先粘贴有效的 B 站链接、分享文案或 BV 号！');
        return;
      }
      const showId = document.getElementById('sp-concert-show')?.value === 'new_year' ? 'new_year' : 'year_end';
      const title = (document.getElementById('sp-concert-title')?.value || '').trim() || parsed.guessedTitle || `家长精选 ${parsed.bvid}`;
      const durationLabel = (document.getElementById('sp-concert-duration')?.value || '').trim() || '精选';
      const startSec = Math.max(0, Math.min(7200, parseInt(document.getElementById('sp-concert-start')?.value || '0', 10) || 0));
      const tip = (document.getElementById('sp-concert-tip')?.value || '').trim() || '家长特别为你挑选的音乐会曲目，想换歌随时切下一首！';
      const cur = this.getConcertConfig();
      const nextTrack = {
        id: `cu_${Date.now()}_${parsed.bvid}`,
        showId,
        bvid: parsed.bvid,
        page: parsed.page,
        startSec,
        title,
        durationLabel,
        tip,
        tag: '家长精选',
        isCustom: true
      };
      this.persistConcertConfig(
        { ...cur, customTracks: [nextTrack, ...cur.customTracks].slice(0, 24) },
        `已加入「${title}」并同步至平板！`
      );
      ['sp-concert-bili-input', 'sp-concert-title', 'sp-concert-duration', 'sp-concert-tip'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.value = '';
      });
      const stEl = document.getElementById('sp-concert-start');
      if (stEl) stEl.value = '0';
      const hint = document.getElementById('sp-concert-parse-hint');
      if (hint) {
        hint.textContent = '等待粘贴（自动识别 BV 号、分 P 与【标题】）';
        hint.className = 'sp-concert-hint';
      }
    });

    document.getElementById('btn-sp-concert-reset')?.addEventListener('click', () => {
      this.persistConcertConfig(
        { customTracks: [], hiddenDefaultIds: [], updatedAt: Date.now() },
        '已恢复默认 10 首精选节目单！'
      );
    });

    document.getElementById('btn-sp-save')?.addEventListener('click', handleSaveAllSettings);
    document.getElementById('btn-sp-save-basic')?.addEventListener('click', handleSaveAllSettings);

    document.getElementById('btn-sp-reset')?.addEventListener('click', async () => {
      const msg = document.getElementById('sp-reset-msg');
      if (!this.resetConfirmPending) {
        this.resetConfirmPending = true;
        if (msg) msg.textContent = '请再次点击“重置”按钮确认清空全部星星与学情记录。';
        return;
      }
      const nextLocalSeq = Number(this.progress.resetSeq || 0) + 1;
      this.progress = resetAllProgress(nextLocalSeq);
      this.analytics = resetAnalytics();
      this.resetConfirmPending = false;
      const syncTask = resetStudentProgressInCloudBase({
        settings: this.settings,
        progress: this.progress,
        analytics: this.analytics
      });
      this.pendingSyncPromise = syncTask;
      const res = await syncTask;
      if (this.pendingSyncPromise === syncTask) this.pendingSyncPromise = null;
      if (res && Number(res.progressResetSeq || 0) > 0) {
        this.progress.resetSeq = Number(res.progressResetSeq);
        saveProgress(this.progress, { preserveTimestamp: true });
      }
      if (msg) msg.textContent = res && res.mode === 'cloudbase'
        ? '✅ 全部进度与学情统计已清空并同步云端！'
        : '✅ 全部进度与学情统计已清空！';
      this.dashboard.open('overview');
    });
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const app = new StandaloneParentApp();
  app.init();
});
