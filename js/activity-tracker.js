// ============================================================================
// activity-tracker.js — 学生端全平台页面停留时长 & 主要操作行为轨迹统计
// - 自动感知当前活跃页面 / 浮层（排除家长端弹窗），防虚算计时（切后台/无操作>180s暂停）
// - 全部静默存放在 progress.takeoffUnlockedSession.{_pageStats,_actionLog,_livePage}
// - 零云函数改动，配合 mergeProgressSafe 实现多端无损合并
// ============================================================================

export const PAGE_META_MAP = {
  lock_screen: { label: '🔒 锁屏等待放行', cat: 'system' },
  homework: { label: '📋 今日学校作业', cat: 'study' },
  concert: { label: '🎻 跨年音乐会剧场', cat: 'fun' },
  eggy: { label: '🥚 超时空蛋仔探班', cat: 'fun' },
  wish: { label: '🌟 Roxy 超英许愿池', cat: 'tutor' },
  whats_new: { label: '🎬 新变化短片', cat: 'fun' },
  holiday_egg: { label: '🎄 节日彩蛋', cat: 'fun' },
  poem: { label: '🏮 百首诗画馆', cat: 'study' },
  writing: { label: '✍️ 看图写话工坊', cat: 'study' },
  fitness: { label: '⚡ 体能护眼充能', cat: 'fun' },
  hero_base: { label: '⚔️ 英雄武器基地', cat: 'fun' },
  battle: { label: '🎮 手操 Boss 激战', cat: 'fun' },
  cinema: { label: '🎬 英文动画剧场', cat: 'study' },
  dungeon: { label: '🧭 反派基地迷宫', cat: 'nav' },
  dispatch: { label: '📡 市长任务简报', cat: 'nav' },
  victory: { label: '🏆 关卡通关结算', cat: 'nav' },
  replay_gate: { label: '👑 升级版重开热身', cat: 'study' },
  dad_tutor: { label: '👨 爸爸辅导 / 悄悄话', cat: 'tutor' },
  quest_math: { label: '📐 做题 · 数学', cat: 'study' },
  quest_cn: { label: '📖 做题 · 语文', cat: 'study' },
  quest_en: { label: '🔤 做题 · 英语', cat: 'study' },
  map: { label: '🗺️ 大都会互动地图', cat: 'nav' },
  role_home: { label: '🏠 首页身份选择', cat: 'nav' }
};

function getLocalDateKey(dateObj = new Date()) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isElVisible(id) {
  const el = document.getElementById(id);
  if (!el) return false;
  if (el.classList.contains('hidden')) return false;
  return true;
}

export class StudentActivityTracker {
  constructor({
    getProgress,
    saveProgressFn,
    getCurrentStage = () => null,
    getCurrentQuest = () => null,
    onUrgentFlush = null
  }) {
    this.getProgress = getProgress;
    this.saveProgressFn = saveProgressFn;
    this.getCurrentStage = getCurrentStage;
    this.getCurrentQuest = getCurrentQuest;
    this.onUrgentFlush = onUrgentFlush;

    this.currentPage = '';
    this.currentLabel = '';
    this.currentEnteredAt = 0;
    this.lastTickAt = 0;
    this.lastInteractAt = Date.now();
    this.unsavedSec = 0;
    this.lastActionDedupKey = '';
    this.lastActionDedupTs = 0;
    this.tickTimer = null;
    this.started = false;
    this.idlePauseLogged = false;
  }

  ensureBag() {
    const prog = this.getProgress();
    if (!prog || typeof prog !== 'object') return null;
    if (!prog.takeoffUnlockedSession || typeof prog.takeoffUnlockedSession !== 'object') {
      prog.takeoffUnlockedSession = {};
    }
    const bag = prog.takeoffUnlockedSession;
    if (!bag._pageStats || typeof bag._pageStats !== 'object') {
      bag._pageStats = {};
    }
    if (!Array.isArray(bag._actionLog)) {
      bag._actionLog = [];
    }
    return { prog, bag };
  }

  detectActivePage() {
    // 家长端弹出时暂停统计，绝不把家长操作算成孩子停留
    if (isElVisible('parent-modal') || isElVisible('parent-pin-modal')) {
      return null;
    }

    const orderedOverlays = [
      ['student-lock-overlay', 'lock_screen'],
      ['daily-homework-overlay', 'homework'],
      ['concert-hall-overlay', 'concert'],
      ['eggy-guest-overlay', 'eggy'],
      ['roxy-wish-overlay', 'wish'],
      ['whats-new-video-overlay', 'whats_new'],
      ['holiday-egg-overlay', 'holiday_egg'],
      ['daily-poem-overlay', 'poem'],
      ['writing-workshop-overlay', 'writing'],
      ['fitness-break-overlay', 'fitness'],
      ['hero-base-modal', 'hero_base'],
      ['battle-minigame-overlay', 'battle'],
      ['episode-cinema-overlay', 'cinema'],
      ['dungeon-map-overlay', 'dungeon'],
      ['mayor-dispatch-overlay', 'dispatch'],
      ['mayor-call-overlay', 'dispatch'],
      ['victory-modal', 'victory'],
      ['replay-gate-overlay', 'replay_gate'],
      ['study-tutor-drawer', 'dad_tutor']
    ];

    for (const [domId, key] of orderedOverlays) {
      if (isElVisible(domId)) {
        return key;
      }
    }

    if (isElVisible('combat-view')) {
      const q = this.getCurrentQuest();
      const subj = q && q._subject ? String(q._subject) : '';
      if (subj === 'cn') return 'quest_cn';
      if (subj === 'en') return 'quest_en';
      return 'quest_math';
    }
    if (isElVisible('map-view')) return 'map';
    if (isElVisible('role-select-view')) return 'role_home';
    return null;
  }

  buildLabel(pageKey) {
    const meta = PAGE_META_MAP[pageKey] || { label: pageKey || '未知页面', cat: 'nav' };
    const st = this.getCurrentStage();
    if ((pageKey === 'quest_math' || pageKey === 'quest_cn' || pageKey === 'quest_en' || pageKey === 'dungeon') && st?.shortTag) {
      return `${meta.label}（${st.shortTag}）`;
    }
    return meta.label;
  }

  prunePageStats(pageStats) {
    const keys = Object.keys(pageStats)
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort();
    if (keys.length > 14) {
      for (const oldKey of keys.slice(0, keys.length - 14)) {
        delete pageStats[oldKey];
      }
    }
  }

  addPageSeconds(pageKey, sec, addVisit = false, nowMs = Date.now()) {
    const wrapped = this.ensureBag();
    if (!wrapped || !pageKey) return;
    const { bag } = wrapped;
    const dayKey = getLocalDateKey(new Date(nowMs));
    if (!bag._pageStats[dayKey] || typeof bag._pageStats[dayKey] !== 'object') {
      bag._pageStats[dayKey] = {};
    }
    const meta = PAGE_META_MAP[pageKey] || { label: pageKey, cat: 'nav' };
    const prev = bag._pageStats[dayKey][pageKey] || { label: meta.label, sec: 0, visits: 0 };
    const safeSec = Math.max(0, Math.min(300, Math.round(sec || 0)));
    prev.label = meta.label;
    prev.sec = Math.max(0, Number(prev.sec || 0)) + safeSec;
    prev.visits = Math.max(0, Number(prev.visits || 0)) + (addVisit ? 1 : 0);
    bag._pageStats[dayKey][pageKey] = prev;
    this.prunePageStats(bag._pageStats);
  }

  updateLivePage(pageKey, label, { enteredAt = 0, lastAction = undefined, nowMs = Date.now() } = {}) {
    const wrapped = this.ensureBag();
    if (!wrapped) return;
    const { bag } = wrapped;
    const prev = bag._livePage && typeof bag._livePage === 'object' ? bag._livePage : {};
    bag._livePage = {
      page: pageKey || prev.page || '',
      label: label || prev.label || '',
      enteredAt: enteredAt || prev.enteredAt || nowMs,
      updatedAt: nowMs,
      lastAction: lastAction !== undefined ? String(lastAction || '').slice(0, 80) : String(prev.lastAction || '').slice(0, 80)
    };
  }

  commitElapsedUpTo(nowMs = Date.now(), { forceSave = false } = {}) {
    if (!this.currentPage || !this.lastTickAt) return 0;
    if (document.hidden) return 0;
    // 无操作超过 180 秒暂停累计，避免平板忘关虚算时长
    if (nowMs - this.lastInteractAt > 180 * 1000) {
      this.lastTickAt = nowMs;
      return 0;
    }
    const rawSec = (nowMs - this.lastTickAt) / 1000;
    if (rawSec <= 0) return 0;
    const clampedSec = Math.min(300, rawSec);
    this.lastTickAt = nowMs;
    this.unsavedSec += clampedSec;
    if (this.unsavedSec >= 25 || forceSave) {
      const whole = Math.floor(this.unsavedSec);
      if (whole > 0) {
        this.addPageSeconds(this.currentPage, whole, false, nowMs);
        this.unsavedSec -= whole;
      }
      this.updateLivePage(this.currentPage, this.currentLabel, { nowMs });
      this.saveProgressFn(this.getProgress());
    }
    return clampedSec;
  }

  switchToPage(nextKey, nowMs = Date.now()) {
    const prevKey = this.currentPage;
    const prevEnteredAt = this.currentEnteredAt;

    if (prevKey) {
      // 结算上一页残留秒数
      const rawSec = this.lastTickAt && !document.hidden && nowMs - this.lastInteractAt <= 180 * 1000
        ? Math.min(300, Math.max(0, (nowMs - this.lastTickAt) / 1000))
        : 0;
      const totalFlushed = Math.floor(this.unsavedSec + rawSec);
      if (totalFlushed > 0) {
        this.addPageSeconds(prevKey, totalFlushed, false, nowMs);
      }
      this.unsavedSec = 0;

      const dwellSec = prevEnteredAt > 0 ? Math.min(3600, Math.round((nowMs - prevEnteredAt) / 1000)) : 0;
      if (dwellSec >= 3 && prevKey !== 'role_home' && prevKey !== nextKey) {
        const prevMeta = PAGE_META_MAP[prevKey] || { label: prevKey, cat: 'nav' };
        this.appendActionRaw({
          act: 'page_switch',
          cat: 'nav',
          page: prevKey,
          pageLabel: prevMeta.label,
          text: `离开【${prevMeta.label}】`,
          dur: dwellSec,
          ts: nowMs
        });
      }
    }

    this.currentPage = nextKey || '';
    this.currentEnteredAt = nextKey ? nowMs : 0;
    this.lastTickAt = nextKey ? nowMs : 0;
    this.unsavedSec = 0;

    if (nextKey) {
      this.currentLabel = this.buildLabel(nextKey);
      this.addPageSeconds(nextKey, 0, true, nowMs);
      this.updateLivePage(nextKey, this.currentLabel, { enteredAt: nowMs, nowMs });
      this.saveProgressFn(this.getProgress());
    } else {
      this.currentLabel = '';
    }
  }

  tick() {
    const nowMs = Date.now();
    if (document.hidden) {
      this.lastTickAt = nowMs;
      return;
    }
    const detected = this.detectActivePage();
    if (!detected) {
      if (this.currentPage) {
        this.flush();
        this.currentPage = '';
        this.currentLabel = '';
        this.currentEnteredAt = 0;
        this.lastTickAt = 0;
      }
      return;
    }
    if (detected !== this.currentPage) {
      this.switchToPage(detected, nowMs);
      return;
    }
    const nextLabel = this.buildLabel(detected);
    if (nextLabel !== this.currentLabel) {
      this.currentLabel = nextLabel;
      this.updateLivePage(detected, nextLabel, { nowMs });
    }
    this.commitElapsedUpTo(nowMs, { forceSave: false });
  }

  flush() {
    const nowMs = Date.now();
    if (!this.currentPage) return;
    if (this.lastTickAt && !document.hidden && nowMs - this.lastInteractAt <= 180 * 1000) {
      this.unsavedSec += Math.min(300, Math.max(0, (nowMs - this.lastTickAt) / 1000));
    }
    this.lastTickAt = nowMs;
    const whole = Math.floor(this.unsavedSec);
    if (whole > 0) {
      this.addPageSeconds(this.currentPage, whole, false, nowMs);
      this.unsavedSec -= whole;
    }
    this.updateLivePage(this.currentPage, this.currentLabel, { nowMs });
    this.saveProgressFn(this.getProgress());
  }

  appendActionRaw({ act = 'op', cat = 'nav', text = '', page = '', pageLabel = '', dur = 0, ts = Date.now() } = {}) {
    const wrapped = this.ensureBag();
    if (!wrapped) return;
    const { bag } = wrapped;
    const resolvedPage = page || this.currentPage || this.detectActivePage() || 'map';
    const meta = PAGE_META_MAP[resolvedPage] || { label: pageLabel || resolvedPage, cat: cat || 'nav' };
    const safeText = String(text || '').trim().slice(0, 120);
    if (!safeText) return;
    const entry = {
      id: `act_${ts}_${Math.random().toString(36).slice(2, 6)}`,
      ts,
      page: resolvedPage,
      pageLabel: String(pageLabel || meta.label).slice(0, 32),
      cat: String(cat || meta.cat || 'nav').slice(0, 12),
      act: String(act || 'op').slice(0, 24),
      text: safeText,
      dur: Math.max(0, Math.min(3600, Math.round(dur || 0)))
    };
    bag._actionLog.push(entry);
    if (bag._actionLog.length > 120) {
      bag._actionLog = bag._actionLog.slice(-120);
    }
    return entry;
  }

  logAction({ act = 'op', cat = '', text = '', page = '', dur = 0 } = {}) {
    try {
      if (new URLSearchParams(window.location.search || '').get('sandbox') === 'parent') return;
    } catch (_err) {}
    const nowMs = Date.now();
    const safeText = String(text || '').trim().slice(0, 120);
    if (!safeText) return;
    const dedupKey = `${act}|${safeText}`;
    if (dedupKey === this.lastActionDedupKey && nowMs - this.lastActionDedupTs < 2000) {
      return;
    }
    this.lastActionDedupKey = dedupKey;
    this.lastActionDedupTs = nowMs;

    const resolvedPage = page || this.currentPage || this.detectActivePage() || 'map';
    const meta = PAGE_META_MAP[resolvedPage] || { label: resolvedPage, cat: 'nav' };
    this.appendActionRaw({
      act,
      cat: cat || meta.cat || 'nav',
      text: safeText,
      page: resolvedPage,
      pageLabel: meta.label,
      dur,
      ts: nowMs
    });
    this.updateLivePage(resolvedPage, this.currentLabel || meta.label, {
      lastAction: safeText,
      nowMs
    });
    this.saveProgressFn(this.getProgress());
  }

  start() {
    if (this.started) return;
    try {
      if (new URLSearchParams(window.location.search || '').get('sandbox') === 'parent') return;
    } catch (_err) {}
    this.started = true;
    const markInteract = () => {
      this.lastInteractAt = Date.now();
    };
    ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => {
      window.addEventListener(ev, markInteract, { passive: true });
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.flush();
        if (typeof this.onUrgentFlush === 'function') this.onUrgentFlush();
      } else {
        this.lastInteractAt = Date.now();
        this.lastTickAt = Date.now();
        this.tick();
      }
    });

    window.addEventListener('pagehide', () => {
      this.flush();
      if (typeof this.onUrgentFlush === 'function') this.onUrgentFlush();
    });

    this.tick();
    this.tickTimer = window.setInterval(() => this.tick(), 2000);
  }
}
