// ============================================================================
// parent-dashboard.js — 家长端 4 标签页全维度学情后台、逐题标准答案库与关卡开放中心
// ============================================================================

import { evaluatePlayAccess, getActiveAssignedStageId } from './config.js?v=v42';
import {
  formatDuration,
  formatStandardAnswer,
  computeLearningReport
} from './analytics-manager.js?v=v42';
import { generateDeepSeekLearningAnalysis } from './api-deepseek.js?v=v42';
import { CURRICULUM_STAGES, buildStageQuestList } from './curriculum-stages.js?v=v42';
import { getGemByStageId } from './episodes-story.js?v=v42';
import { cleanQuestDisplayTitle } from './asset-manager.js?v=v42';

const SUBJECT_CN = { math: '数学', cn: '语文', en: '英语' };

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class ParentDashboard {
  constructor({
    getSettings,
    getDeviceStatus,
    saveSettingsAndApply,
    onQuickLaunchStudent,
    getProgress,
    getAnalytics,
    onToggleBugResolved,
    fetchAllSources,
    getSourceCache,
    onToast
  }) {
    this.getSettings = getSettings;
    this.getDeviceStatus = getDeviceStatus;
    this.saveSettingsAndApply = saveSettingsAndApply;
    this.onQuickLaunchStudent = onQuickLaunchStudent;
    this.getProgress = getProgress;
    this.getAnalytics = getAnalytics;
    this.onToggleBugResolved = onToggleBugResolved || null;
    this.fetchAllSources = fetchAllSources;
    this.getSourceCache = getSourceCache;
    this.onToast = onToast;

    this.activeTab = 'launch';
    this.filterStage = 'all';
    this.filterSubject = 'all';
    this.filterOnlyWrong = false;
    this.filterKeyword = '';
    this.aiReportText = '';
    this.aiLoading = false;
    this.catalogCache = [];
    this.lastSyncState = 'idle'; // 'idle' | 'syncing' | 'cloud_ok' | 'local_ok' | 'error'
    this.lastSyncError = '';
    this.selectedStageId = '';
    this.pagerOrder = ['launch', 'overview', 'details', 'basic', 'advanced'];
    this.pagerScrollTimer = null;
  }

  getPagerTrack() {
    return document.getElementById('parent-pager-track');
  }

  scrollToTab(tabName, smooth = true) {
    const track = this.getPagerTrack();
    if (!track) return;
    const idx = this.pagerOrder.indexOf(tabName);
    if (idx < 0) return;
    const targetLeft = idx * track.clientWidth;
    track.scrollTo({ left: targetLeft, behavior: smooth ? 'smooth' : 'auto' });
  }

  updatePagerIndicators() {
    const idx = Math.max(0, this.pagerOrder.indexOf(this.activeTab));
    const total = this.pagerOrder.length;
    document.querySelectorAll('[data-pp-dot]').forEach((dot) => {
      dot.classList.toggle('active', Number(dot.getAttribute('data-pp-dot')) === idx);
    });
    const label = document.getElementById('pp-page-label');
    if (label) label.textContent = `${idx + 1} / ${total} · 左右滑动切页`;
    const prevBtn = document.getElementById('btn-pp-prev');
    const nextBtn = document.getElementById('btn-pp-next');
    if (prevBtn) prevBtn.disabled = idx <= 0;
    if (nextBtn) nextBtn.disabled = idx >= total - 1;
  }

  activateTab(tabName, { fromScroll = false, smooth = true } = {}) {
    if (!tabName) return;
    this.activeTab = tabName;
    this.syncTabUI({ skipScroll: fromScroll, smooth });
    if (this.activeTab === 'launch') this.renderPlayGateBanner();
    else if (this.activeTab === 'overview') this.renderOverviewTab();
    else if (this.activeTab === 'details') this.renderDetailsTab();
    else if (this.activeTab === 'stages') this.renderStageLocksTab();
    this.updatePagerIndicators();
  }

  bindTabs() {
    document.querySelectorAll('[data-parent-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTab = btn.getAttribute('data-parent-tab');
        this.activateTab(nextTab, { fromScroll: false, smooth: true });
        if (!this.getPagerTrack()) window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    const track = this.getPagerTrack();
    if (track) {
      // 监听横向 scroll-snap 滑动，同步页签与底部指示点
      track.addEventListener(
        'scroll',
        () => {
          if (this.pagerScrollTimer) window.clearTimeout(this.pagerScrollTimer);
          this.pagerScrollTimer = window.setTimeout(() => {
            const w = track.clientWidth || 1;
            const idx = Math.min(this.pagerOrder.length - 1, Math.max(0, Math.round(track.scrollLeft / w)));
            const tab = this.pagerOrder[idx];
            if (tab && tab !== this.activeTab) {
              this.activateTab(tab, { fromScroll: true });
            } else {
              this.updatePagerIndicators();
            }
          }, 90);
        },
        { passive: true }
      );

      document.querySelectorAll('[data-pp-dot]').forEach((dot) => {
        dot.addEventListener('click', () => {
          const idx = Number(dot.getAttribute('data-pp-dot') || 0);
          const tab = this.pagerOrder[idx];
          if (tab) this.activateTab(tab, { fromScroll: false, smooth: true });
        });
      });

      document.getElementById('btn-pp-prev')?.addEventListener('click', () => {
        const idx = Math.max(0, this.pagerOrder.indexOf(this.activeTab) - 1);
        this.activateTab(this.pagerOrder[idx], { fromScroll: false, smooth: true });
      });

      document.getElementById('btn-pp-next')?.addEventListener('click', () => {
        const idx = Math.min(this.pagerOrder.length - 1, this.pagerOrder.indexOf(this.activeTab) + 1);
        this.activateTab(this.pagerOrder[idx], { fromScroll: false, smooth: true });
      });

      // 防止明细大表格横向拖拽时触发外层翻页
      track.addEventListener(
        'touchstart',
        (ev) => {
          if (ev.target && ev.target.closest && ev.target.closest('.parent-table-wrap')) {
            ev.stopPropagation();
          }
        },
        { passive: true }
      );
      track.addEventListener(
        'touchmove',
        (ev) => {
          if (ev.target && ev.target.closest && ev.target.closest('.parent-table-wrap')) {
            ev.stopPropagation();
          }
        },
        { passive: true }
      );
    }
  }

  syncTabUI({ skipScroll = false, smooth = false } = {}) {
    document.querySelectorAll('[data-parent-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-parent-tab') === this.activeTab);
    });
    const track = this.getPagerTrack();
    if (track) {
      if (!skipScroll) this.scrollToTab(this.activeTab, smooth);
      this.updatePagerIndicators();
      return;
    }
    ['launch', 'overview', 'details', 'stages', 'basic', 'advanced', 'settings'].forEach((t) => {
      const pane = document.getElementById(`parent-pane-${t}`);
      if (pane) pane.classList.toggle('hidden', this.activeTab !== t);
    });
  }

  async open(defaultTab = 'launch') {
    this.activeTab = defaultTab;
    this.syncTabUI({ skipScroll: false, smooth: false });
    this.renderPlayGateBanner();
    await this.ensureCatalogLoaded();
    this.renderOverviewTab();
    this.renderDetailsTab();
    this.renderStageLocksTab();
    this.updatePagerIndicators();
  }

  getRecommendedStageId(settings, progress) {
    const completedMap = (progress && progress.completedQuests) || {};
    const clearedSet = new Set((progress && progress.clearedZones) || []);
    const isStageCleared = (st) => clearedSet.has(st.id);

    const assignedId = getActiveAssignedStageId(settings);
    const assignedObj = CURRICULUM_STAGES.find((st) => st.id === assignedId);
    if (assignedObj && !isStageCleared(assignedObj)) {
      return assignedObj.id;
    }
    const firstUncleared = CURRICULUM_STAGES.find((st) => !isStageCleared(st));
    return firstUncleared ? firstUncleared.id : assignedId || 'stage1';
  }

  renderSyncStatusHtml(isAllowed = false, isFrozen = false) {
    if (this.lastSyncState === 'syncing') {
      return `<div id="pg-sync-status" class="pg-sync-strip syncing">⏳ 正在同步指令到云端...</div>`;
    }
    if (this.lastSyncState === 'cloud_ok') {
      return `<div id="pg-sync-status" class="pg-sync-strip ok">${
        isFrozen
          ? '☁️ 已云端紧急冻结！孩子平板 3–5 秒内立刻冰封锁定'
          : isAllowed
          ? '☁️ 已同步至云端！孩子平板 3 秒内自动解锁出发'
          : '☁️ 已同步至云端！孩子平板已立即收队锁定'
      }</div>`;
    }
    if (this.lastSyncState === 'local_ok') {
      return `<div id="pg-sync-status" class="pg-sync-strip local">${
        isFrozen
          ? '💻 本机已立即紧急冻结生效！孩子当前无法继续玩'
          : isAllowed
          ? '💻 本机已立即解锁生效！（当前未接入跨设备云端）'
          : '💻 本机已立即锁定生效！（当前未接入跨设备云端）'
      }</div>`;
    }
    if (this.lastSyncState === 'error') {
      return `
        <div id="pg-sync-status" class="pg-sync-strip err">
          <span>⚠️ 云端同步失败，本机已生效（${escapeHtml(this.lastSyncError || '请检查网络')}）</span>
          <button type="button" id="btn-pg-retry-sync" class="pg-mini-btn">🔄 重试云同步</button>
        </div>
      `;
    }
    return `<div id="pg-sync-status" class="pg-sync-strip idle">💡 提示：点击下方绿色按钮或任意一颗宝石卡片，1 秒直接放行出发！</div>`;
  }

  async runSaveWithSyncFeedback(patch, successToastMsg = '') {
    this.lastSyncState = 'syncing';
    this.lastSyncError = '';
    this.renderPlayGateBanner();

    let syncRes = null;
    try {
      syncRes = await this.saveSettingsAndApply(patch);
    } catch (err) {
      syncRes = { ok: false, mode: 'error', error: String((err && err.message) || err) };
    }

    if (syncRes && syncRes.mode === 'error') {
      this.lastSyncState = 'error';
      this.lastSyncError = syncRes.error || '云端写入异常';
    } else if (syncRes && syncRes.mode === 'cloudbase') {
      this.lastSyncState = 'cloud_ok';
    } else {
      this.lastSyncState = 'local_ok';
    }

    this.renderPlayGateBanner();
    if (this.activeTab === 'stages') {
      this.renderStageLocksTab();
    }
    if (this.onToast && successToastMsg) {
      this.onToast(
        this.lastSyncState === 'error'
          ? `${successToastMsg}（⚠️ 云端暂未同步，本机已生效）`
          : successToastMsg
      );
    }
  }

  /**
   * 极简第 1 屏「🚀 发射」：独立 Sliding 模式一屏只放【选关】+【超大发射按钮】+【1行回执】
   */
  renderPlayGateBanner() {
    const host =
      document.getElementById('parent-pane-launch') ||
      document.getElementById('parent-play-gate-banner');
    if (!host) return;
    const isPagerMode = Boolean(this.getPagerTrack());
    const s = this.getSettings();
    const status = evaluatePlayAccess(s);
    const curNote =
      s.missionOrderNote || '学校作业和每日练习全部出色完成！布鲁姆市长正式批准开启大都会超英行动！';
    let draftDur = Number(s.missionDurationMin || 0);
    const prog = this.getProgress ? this.getProgress() : {};
    const completedMap = prog.completedQuests || {};
    const clearedSet = new Set(prog.clearedZones || []);
    const masteryMap = prog.stageMasteryCount || {};
    const assignedStageId = getActiveAssignedStageId(s);
    const recommendedStageId = this.getRecommendedStageId(s, prog);

    if (!this.selectedStageId || !CURRICULUM_STAGES.some((st) => st.id === this.selectedStageId)) {
      this.selectedStageId = status.allowed ? assignedStageId : recommendedStageId;
    }

    const selectedObj =
      CURRICULUM_STAGES.find((st) => st.id === this.selectedStageId) || CURRICULUM_STAGES[0];
    const selectedGem = getGemByStageId(selectedObj.id);
    const selectedDoneCnt = (completedMap[selectedObj.id] || []).length;
    const selectedIsCleared = clearedSet.has(selectedObj.id);
    const isSelectedCurrentlyOpen = status.allowed && selectedObj.id === assignedStageId;
    const durLabel = draftDur > 0 ? `限时 ${draftDur} 分钟` : '不限时长';

    if (isPagerMode) {
      const stageCardsHtml = CURRICULUM_STAGES.map((st, idx) => {
        const gem = getGemByStageId(st.id);
        const doneCnt = (completedMap[st.id] || []).length;
        const totalCnt = st.items.length;
        const isCleared = clearedSet.has(st.id);
        const isCrown = Number(masteryMap[st.id] || 0) >= 2;
        const isSelected = st.id === selectedObj.id;
        const isNowOpen = status.allowed && st.id === assignedStageId;
        const badge = isNowOpen
          ? isCleared
            ? '👑 升级版已放行'
            : '🟢 已放行'
          : isCrown
          ? '👑 皇冠通关'
          : isCleared
          ? '💎 已通关'
          : doneCnt > 0
          ? `⭐ ${doneCnt}/${totalCnt}`
          : '未探索';
        return `
          <button
            type="button"
            class="pl-stage-card ${isSelected ? 'is-selected' : ''} ${isNowOpen ? 'is-open' : ''} ${isCleared ? 'is-cleared' : ''}"
            data-pl-select-stage="${st.id}"
          >
            <div class="pl-sc-top">
              <span class="pl-sc-gem">${gem.icon} ${escapeHtml(gem.nameCn)}</span>
              <span class="pl-sc-badge">${badge}</span>
            </div>
            <div class="pl-sc-title">${idx + 1}. ${escapeHtml(st.title)}</div>
          </button>
        `;
      }).join('');

      const dev = this.getDeviceStatus ? this.getDeviceStatus() : { isCloudConfigured: false, syncChannel: '', studentLastSeenAt: 0, dbReadBlocked: false };
      const agoSec = dev.studentLastSeenAt > 0 ? Math.max(0, Math.round((Date.now() - dev.studentLastSeenAt) / 1000)) : 9999;
      const isTabletOnline = dev.studentLastSeenAt > 0 && agoSec <= 180;
      const onlineLabel = !isTabletOnline
        ? '⚪ 等待平板连线'
        : agoSec <= 20
        ? '🟢 平板在线（刚刚）'
        : `🟢 平板在线（${agoSec}秒前）`;
      const channelLabel =
        dev.syncChannel === 'db_direct'
          ? '☁️ 低耗直读同步'
          : dev.syncChannel === 'fn:rg-state-sync'
          ? '☁️ 原子同步'
          : '☁️ 云端连线';
      const costTipHtml =
        dev.isCloudConfigured && dev.dbReadBlocked
          ? `<div class="pl-sync-line idle" id="pg-cost-saving-tip" style="font-size:0.8rem;line-height:1.45;color:#ffd54f;border:1px solid rgba(255,213,79,0.28);background:rgba(255,213,79,0.08);border-radius:10px;padding:6px 10px;">💡 省资源点建议：在腾讯云 CloudBase 数据库把 <code>rg_academy_state</code> 设为“所有用户可读、仅管理端可写”可省 90%+ 云函数点数</div>`
          : '';
      const deviceBannerHtml = dev.isCloudConfigured
        ? `<div class="pl-device-line online">
            <span>📱 遥控平板 · ${channelLabel}</span>
            <span class="pl-dev-badge ${isTabletOnline ? 'is-live' : ''}">${onlineLabel}</span>
          </div>${costTipHtml}`
        : `<div class="pl-device-line local">
            <span>💻 当前为单机本地模式（打开线上正式网址即可手机远程遥控平板）</span>
          </div>`;

      const syncHtml =
        this.lastSyncState === 'syncing'
          ? `<div class="pl-sync-line syncing">⏳ 正在推送指令到云端...</div>`
          : this.lastSyncState === 'cloud_ok'
          ? `<div class="pl-sync-line ok">${
              dev.syncChannel === 'fn:rg-state-sync' || dev.syncChannel === 'db_direct'
                ? status.frozen
                  ? '☁️ 指令已送达云端 · 孩子平板数秒内自动冰封锁屏'
                  : '☁️ 指令已送达云端 · 孩子平板数秒内自动生效'
                : status.frozen
                ? '☁️ 冻结指令已送达云端（建议部署 rg-state-sync 开启最强跨设备同步）'
                : '☁️ 指令已送达云端（建议部署 rg-state-sync 开启最强跨设备同步）'
            }</div>`
          : this.lastSyncState === 'local_ok'
          ? `<div class="pl-sync-line local">${
              status.frozen
                ? '💻 本机已立即冻结生效（跨设备请使用线上正式网址）'
                : '💻 本机已生效（跨设备请使用线上正式网址）'
            }</div>`
          : this.lastSyncState === 'error'
          ? `<div class="pl-sync-line err">⚠️ 云端同步失败，本机已生效 <button type="button" id="btn-pg-retry-sync" class="pg-mini-btn">重试</button></div>`
          : `<div class="pl-sync-line idle">⏱️ 当前规则：${durLabel}（左滑第 4 页改限时/运动）</div>`;

      host.innerHTML = `
        <div class="pl-ultra-simple">
          ${deviceBannerHtml}
          <div class="pl-status-pill ${status.frozen ? 'frozen' : status.allowed ? 'open' : 'locked'}">
            <span class="lsh-dot ${status.frozen ? 'frozen' : status.allowed ? 'open' : 'locked'}"></span>
            <span>${
              status.frozen
                ? '❄️ 游戏已紧急冻结 · 孩子平板已锁定，点下方发射即可解冻'
                : status.allowed
                ? `已远程放行 · ${status.unlimited ? '手动冻结前有效' : `剩约 ${status.remainingMin} 分钟`}`
                : status.expired
                ? '时间已到 · 已自动锁定'
                : '当前已锁定 · 选好关卡点击发射'
            }</span>
          </div>

          <div class="pl-section-label">第一步：点选今日唯一关卡（7 选 1）</div>
          <div class="pl-stage-grid">
            ${stageCardsHtml}
          </div>

          <div class="pl-section-label">第二步：远程发射 / 一键冻结孩子平板</div>
          <button
            type="button"
            id="btn-pl-fire-launch"
            class="pl-mega-launch-btn ${isSelectedCurrentlyOpen ? 'is-live' : ''}"
          >
            ${
              status.frozen
                ? `🔥 一键解冻并远程发射 ·【${selectedGem.icon} ${escapeHtml(selectedGem.nameCn)} · ${escapeHtml(selectedObj.title)}】`
                : isSelectedCurrentlyOpen
                ? `📡 已远程放行【${selectedGem.icon} ${escapeHtml(selectedGem.nameCn)}】· 再推一次指令给平板`
                : selectedIsCleared
                ? `👑 远程批准升级版 ·【${selectedGem.icon} ${escapeHtml(selectedGem.nameCn)} · ${escapeHtml(selectedObj.title)}】`
                : `🚀 远程批准发射 · 解锁平板【${selectedGem.icon} ${escapeHtml(selectedGem.nameCn)} · ${escapeHtml(selectedObj.title)}】`
            }
          </button>

          <button
            type="button"
            id="btn-pl-freeze-game"
            class="pl-freeze-btn ${status.frozen ? 'is-frozen' : ''}"
          >
            ${
              status.frozen
                ? '❄️ 游戏已紧急冻结中（再点一次刷新冻结指令）'
                : '❄️ 一键冻结游戏（孩子平板几秒内立刻锁屏）'
            }
          </button>

          ${syncHtml}
          <a href="index.html?role=student" class="pl-same-device-link">同机临时体验：切换本机学生端 →</a>
        </div>
      `;

      const launchStage = async (stageId, isRepush = false) => {
        const stObj = CURRICULUM_STAGES.find((st) => st.id === stageId) || CURRICULUM_STAGES[0];
        const gObj = getGemByStageId(stObj.id);
        const stDoneCnt = (completedMap[stObj.id] || []).length;
        const stCleared = clearedSet.has(stObj.id);
        await this.runSaveWithSyncFeedback(
          {
            playAllowed: true,
            gameFrozen: false,
            frozenAt: 0,
            unlockedStages: [stageId],
            missionTargetStageIds: [stageId],
            replayApprovedStageId: stCleared ? stageId : '',
            missionAuthToken: `mission_${Date.now()}`,
            missionOrderNote: curNote,
            missionDurationMin: draftDur,
            missionGrantedAt: Date.now()
          },
          isRepush
            ? `☁️ 已再次通知孩子平板解锁【${gObj.icon} ${gObj.nameCn}】，4 秒内自动生效！`
            : stCleared
            ? `👑 已解冻并远程批准升级版！【${gObj.icon} ${gObj.nameCn} · ${stObj.title}】`
            : `🚀 已远程批准发射！平板将解锁【${gObj.icon} ${gObj.nameCn} · ${stObj.title}】`
        );
      };

      host.querySelectorAll('[data-pl-select-stage]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.selectedStageId = btn.getAttribute('data-pl-select-stage') || 'stage1';
          this.renderPlayGateBanner();
        });
      });

      document.getElementById('btn-pl-fire-launch')?.addEventListener('click', async () => {
        // 家长手机端点击「已远程放行」只重推指令，绝不误把手机跳进学生端！
        await launchStage(selectedObj.id, isSelectedCurrentlyOpen);
      });

      document.getElementById('btn-pl-freeze-game')?.addEventListener('click', async () => {
        await this.runSaveWithSyncFeedback(
          {
            playAllowed: false,
            gameFrozen: true,
            frozenAt: Date.now(),
            replayApprovedStageId: '',
            missionGrantedAt: 0
          },
          '❄️ 已一键冻结游戏！孩子平板几秒内自动冰封锁定，先休息眼睛啦！'
        );
      });

      document.getElementById('btn-pg-retry-sync')?.addEventListener('click', async () => {
        await this.runSaveWithSyncFeedback(
          { settingsUpdatedAt: Date.now() },
          '🔄 已重新同步当前指令！'
        );
      });
      return;
    }

    const activeStageId = status.allowed ? assignedStageId : recommendedStageId;
    const activeStageObj = CURRICULUM_STAGES.find((st) => st.id === activeStageId) || CURRICULUM_STAGES[0];
    const activeGem = getGemByStageId(activeStageObj.id);

    const statusCardHtml = status.frozen
      ? `
        <div class="launch-status-hero is-frozen">
          <div class="lsh-left">
            <span class="lsh-dot frozen"></span>
            <div>
              <div class="lsh-title">❄️ 游戏已紧急冻结 · 孩子平板已被锁定不能玩</div>
              <div class="lsh-sub">随时点击右侧绿色按钮即可一键解冻并发射【<strong>${activeGem.icon} ${escapeHtml(activeGem.nameCn)} · ${escapeHtml(activeStageObj.title)}</strong>】</div>
            </div>
          </div>
          <div class="lsh-btn-group">
            <button type="button" id="btn-pg-grant-hero" class="tool-btn pg-grant-btn pg-hero-unlock-btn">
              🔥 一键解冻并发射
            </button>
            <button type="button" id="btn-pl-freeze-game" class="tool-btn pl-freeze-btn-inline is-frozen">
              ❄️ 保持冻结刷新
            </button>
          </div>
        </div>
      `
      : status.allowed
      ? `
        <div class="launch-status-hero is-open">
          <div class="lsh-left">
            <span class="lsh-dot open"></span>
            <div>
              <div class="lsh-title">🟢 已允许出发 · Super Haley 正在执行任务</div>
              <div class="lsh-sub">今日宝石：<strong>${activeGem.icon} ${escapeHtml(activeGem.nameCn)} · ${escapeHtml(activeStageObj.title)}</strong> · ${
                status.unlimited ? '手动关闭前一直开放' : `剩余约 ${status.remainingMin} 分钟`
              }</div>
            </div>
          </div>
          <div class="lsh-btn-group">
            <button type="button" id="btn-pg-go-student" class="tool-btn pg-go-student-btn">
              🦸‍♂️ 立即进入学生端出发 ▶
            </button>
            <button type="button" id="btn-pl-freeze-game" class="tool-btn pl-freeze-btn-inline">
              ❄️ 一键冻结游戏
            </button>
          </div>
        </div>
      `
      : `
        <div class="launch-status-hero is-locked">
          <div class="lsh-left">
            <span class="lsh-dot locked"></span>
            <div>
              <div class="lsh-title">${
                status.expired ? '⏰ 本次游玩时间已到 · 已自动锁定' : '🔴 当前已锁定 · 点一下立即放行出发'
              }</div>
              <div class="lsh-sub">推荐目标：<strong>${activeGem.icon} ${escapeHtml(activeGem.nameCn)} · ${escapeHtml(activeStageObj.title)}</strong>（${durLabel}）</div>
            </div>
          </div>
          <div class="lsh-btn-group">
            <button type="button" id="btn-pg-grant-hero" class="tool-btn pg-grant-btn pg-hero-unlock-btn">
              🚀 一键解锁出发 · 夺回【${activeGem.icon} ${escapeHtml(activeGem.nameCn)}】
            </button>
            <button type="button" id="btn-pl-freeze-game" class="tool-btn pl-freeze-btn-inline">
              ❄️ 一键冻结游戏
            </button>
          </div>
        </div>
      `;

    const stageChipsHtml = CURRICULUM_STAGES.map((st) => {
      const gem = getGemByStageId(st.id);
      const doneCnt = (completedMap[st.id] || []).length;
      const totalCnt = st.items.length;
      const isCleared = clearedSet.has(st.id) || (totalCnt > 0 && doneCnt >= totalCnt);
      const isNowAllowed = status.allowed && st.id === assignedStageId;
      const isRecommended = !status.allowed && st.id === recommendedStageId;
      const stateTag = isCleared
        ? '💎 已夺回'
        : doneCnt > 0
        ? `⭐ ${doneCnt}/${totalCnt}`
        : '🆕 未探索';
      const actionFoot = isNowAllowed
        ? '✅ 当前已放行'
        : isRecommended
        ? '🚀 推荐 · 点此解锁'
        : '🚀 点此直接解锁出发';
      return `
        <button
          type="button"
          class="pg-stage-chip pg-instant-chip ${isNowAllowed ? 'selected' : ''} ${isRecommended ? 'recommended' : ''} ${isCleared ? 'chip-cleared' : doneCnt > 0 ? 'chip-partial' : ''}"
          data-pg-launch-stage="${st.id}"
        >
          <span class="pg-stage-num">${gem.icon} ${escapeHtml(gem.nameCn)} · ${stateTag}</span>
          <span class="pg-stage-name">${escapeHtml(st.title)}</span>
          <span class="pg-chip-cta">${actionFoot}</span>
        </button>
      `;
    }).join('');

    const durOptions = [
      { val: 0, label: '不限时长', sub: '手动锁定' },
      { val: 20, label: '20 分钟', sub: '到点自动锁' },
      { val: 30, label: '30 分钟', sub: '到点自动锁' },
      { val: 45, label: '45 分钟', sub: '到点自动锁' }
    ];

    host.innerHTML = `
      <div class="launch-clean-stack">
        ${statusCardHtml}
        ${this.renderSyncStatusHtml(status.allowed, status.frozen)}

        <!-- 选哪颗宝石就点哪张：一步直出放行！ -->
        <div class="launch-step-card">
          <div class="launch-step-head">
            <span class="launch-step-num">💎</span>
            <div>
              <strong>选哪颗宝石就点哪张（点击卡片直接解锁出发！）</strong>
              <span class="launch-step-tip">（每次仅开放 1 颗，孩子平板无需手动挑关）</span>
            </div>
          </div>
          <div id="pg-stage-chips" class="pg-stage-chips-grid pg-stage-chips-compact">
            ${stageChipsHtml}
          </div>
        </div>

        <!-- 低频选项折叠区：默认收起，不占首屏 -->
        <details class="launch-advanced-fold">
          <summary class="launch-fold-summary">
            <span>⚙️ 可选设置：限时防沉迷（当前：<strong>${durLabel}</strong>）&amp; 自定义市长夸奖语</span>
            <span class="launch-fold-arrow">展开修改 ▾</span>
          </summary>
          <div class="launch-fold-body">
            <div>
              <div class="launch-fold-label">本次允许时长（到点自动退回锁屏）</div>
              <div class="pg-dur-pills">
                ${durOptions
                  .map(
                    (o) => `
                    <button type="button" class="pg-dur-pill ${draftDur === o.val ? 'active' : ''}" data-pg-dur="${o.val}">
                      <strong>${o.label}</strong>
                      <span>${o.sub}</span>
                    </button>
                  `
                  )
                  .join('')}
              </div>
            </div>
            <div>
              <div class="launch-fold-label">市长来电表扬语（展示在孩子接听画面）</div>
              <input id="pg-order-note" class="pg-note-input" type="text" value="${escapeHtml(curNote)}" placeholder="输入给孩子的夸奖，将显示在布鲁姆市长来电屏幕上..." />
              <div class="pg-quick-chips" style="margin-top:8px;">
                <button type="button" class="pg-chip-btn" data-pg-preset="学校作业和每日练习全部出色完成！布鲁姆市长正式批准开启大都会超英行动！">✅ 作业全完成</button>
                <button type="button" class="pg-chip-btn" data-pg-preset="今天写字工整、效率超高！布鲁姆市长特批你和光之巨人联合出动！">⭐ 写字超认真</button>
                <button type="button" class="pg-chip-btn" data-pg-preset="家庭任务和学校作业双双满分！大都会警报拉响，火箭女孩立即起飞！">🔥 速度又快又好</button>
              </div>
            </div>
            <button type="button" id="btn-pg-save-extras" class="tool-btn primary-fire-btn" style="width:100%;min-height:46px;">
              💾 更新限时与夸奖语
            </button>
          </div>
        </details>
      </div>
    `;

    const buildLaunchPatch = (stageId, durOverride = null) => {
      const note =
        (document.getElementById('pg-order-note')?.value || '').trim() || curNote;
      const finalDur = durOverride !== null ? durOverride : draftDur;
      return {
        playAllowed: true,
        gameFrozen: false,
        frozenAt: 0,
        unlockedStages: [stageId],
        missionTargetStageIds: [stageId],
        missionAuthToken: `mission_${Date.now()}`,
        missionOrderNote: note,
        missionDurationMin: finalDur,
        missionGrantedAt: Date.now()
      };
    };

    const launchStage = async (stageId) => {
      const stObj = CURRICULUM_STAGES.find((st) => st.id === stageId) || CURRICULUM_STAGES[0];
      const gObj = getGemByStageId(stObj.id);
      await this.runSaveWithSyncFeedback(
        buildLaunchPatch(stageId),
        `🚀 已一键解锁出发！开放【${gObj.icon} ${gObj.nameCn} · ${stObj.title}】`
      );
    };

    document.getElementById('btn-pg-grant-hero')?.addEventListener('click', () => {
      launchStage(recommendedStageId);
    });

    host.querySelectorAll('[data-pg-launch-stage]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sid = btn.getAttribute('data-pg-launch-stage') || 'stage1';
        launchStage(sid);
      });
    });

    document.getElementById('btn-pg-go-student')?.addEventListener('click', async () => {
      if (this.onQuickLaunchStudent) {
        await this.onQuickLaunchStudent();
      } else {
        window.location.href = 'index.html?role=student';
      }
    });

    document.getElementById('btn-pl-freeze-game')?.addEventListener('click', async () => {
      await this.runSaveWithSyncFeedback(
        {
          playAllowed: false,
          gameFrozen: true,
          frozenAt: Date.now(),
          replayApprovedStageId: '',
          missionGrantedAt: 0
        },
        '❄️ 已一键冻结游戏！孩子平板几秒内自动冰封锁定，先休息眼睛啦！'
      );
    });

    document.getElementById('btn-pg-lock-quick')?.addEventListener('click', async () => {
      await this.runSaveWithSyncFeedback(
        { playAllowed: false, missionGrantedAt: 0 },
        '🔒 已一键收队锁定！孩子需等下次批准后才能进入。'
      );
    });

    document.getElementById('btn-pg-retry-sync')?.addEventListener('click', async () => {
      await this.runSaveWithSyncFeedback(
        { settingsUpdatedAt: Date.now() },
        '🔄 已重新同步当前指令！'
      );
    });

    host.querySelectorAll('[data-pg-dur]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        draftDur = parseInt(btn.getAttribute('data-pg-dur') || '0', 10) || 0;
        host.querySelectorAll('[data-pg-dur]').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        if (status.allowed) {
          await this.runSaveWithSyncFeedback(
            { missionDurationMin: draftDur, missionGrantedAt: Date.now() },
            `⏱️ 已更新限时为：${draftDur > 0 ? `${draftDur} 分钟` : '不限时长'}`
          );
        }
      });
    });

    host.querySelectorAll('[data-pg-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const inp = document.getElementById('pg-order-note');
        if (inp) inp.value = btn.getAttribute('data-pg-preset') || '';
      });
    });

    document.getElementById('btn-pg-save-extras')?.addEventListener('click', async () => {
      const note =
        (document.getElementById('pg-order-note')?.value || '').trim() ||
        '学校作业和每日练习全部出色完成！布鲁姆市长正式批准开启大都会超英行动！';
      const patch = {
        missionDurationMin: draftDur,
        missionOrderNote: note
      };
      if (status.allowed) {
        patch.missionGrantedAt = Date.now();
      }
      await this.runSaveWithSyncFeedback(patch, '✅ 已更新限时时长与市长夸奖语！');
    });
  }

  async ensureCatalogLoaded() {
    await this.fetchAllSources();
    const cache = this.getSourceCache();
    const catalog = [];
    for (const st of CURRICULUM_STAGES) {
      const list = buildStageQuestList(st, cache);
      list.forEach((q, idx) => {
        catalog.push({
          stageId: st.id,
          stageTag: st.shortTag,
          stageTitle: st.title,
          indexInStage: idx + 1,
          subject: q._subject || 'math',
          quest: q,
          stdAnswer: formatStandardAnswer(q)
        });
      });
    }
    this.catalogCache = catalog;
    return catalog;
  }

  // --------------------------------------------------------------------------
  // 标签页 1：📊 学情总览与掌握分析
  // --------------------------------------------------------------------------
  renderOverviewTab() {
    const pane = document.getElementById('parent-pane-overview');
    if (!pane) return;

    const analytics = this.getAnalytics();
    const progress = this.getProgress();
    const report = computeLearningReport(analytics, progress, CURRICULUM_STAGES, this.catalogCache);

    const subjCardsHtml = ['math', 'cn', 'en']
      .map((k) => {
        const s = report.subjStats[k];
        const donePct = Math.round((s.solved / Math.max(1, s.total)) * 100);
        const accPct = s.attempted > 0 ? Math.round((s.firstTry / s.attempted) * 100) : 0;
        const avgSec = s.attempted > 0 ? Math.round(s.timeSec / s.attempted) : 0;
        const level =
          s.attempted === 0
            ? '未开始'
            : accPct >= 85
            ? '🌟 掌握扎实'
            : accPct >= 65
            ? '👍 稳步提升'
            : '⚠️ 建议巩固';
        return `
          <div class="parent-subj-card">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <strong style="font-size:1rem;color:#fff;">${s.label}</strong>
              <span class="zone-pill ${accPct >= 85 ? 'gold' : ''}">${level}</span>
            </div>
            <div style="font-size:0.82rem;color:#c2d6f8;">
              完成度：<strong>${s.solved} / ${s.total}</strong>（${donePct}%） · 一次答对率：<strong>${accPct}%</strong>
            </div>
            <div class="zone-progress-bar"><div class="zone-progress-fill" style="width:${donePct}%"></div></div>
            <div style="font-size:0.78rem;color:#90caf9;">
              累计耗时 ${formatDuration(s.timeSec)} · 均题 ${formatDuration(avgSec)} · 错答 ${s.wrongSum} 次
            </div>
          </div>
        `;
      })
      .join('');

    const weakHtml =
      report.weakQuests.length === 0
        ? '<div style="color:#b9f6ca;font-size:0.86rem;padding:8px 0;">目前还没有高频错题或超长耗时题，表现很棒！</div>'
        : report.weakQuests
            .map(
              (w) => `
            <div style="display:flex;justify-content:space-between;gap:10px;padding:7px 10px;border-radius:10px;background:rgba(255,46,85,0.12);border:1px solid rgba(255,46,85,0.34);font-size:0.82rem;">
              <div>
                <span class="zone-pill">${w.stageTag}·${SUBJECT_CN[w.subject] || ''}</span>
                <strong style="margin-left:6px;color:#fff;">${escapeHtml(cleanQuestDisplayTitle(w.quest.title || w.quest.char || w.quest.id, w.subject === 'en'))}</strong>
                <div style="color:#ffd180;margin-top:3px;">标准答案：${escapeHtml(w.stdAnswer.shortAnswer)}</div>
              </div>
              <div style="text-align:right;white-space:nowrap;color:#ff8a9d;font-weight:800;">
                错 ${w.rec.wrongCount} 次 · ${formatDuration(w.rec.totalTimeSec)}
                ${w.rec.revealedAnswer ? '<div style="color:#ffd54f;">已看答案</div>' : w.rec.usedHint ? '<div style="color:#80d8ff;">已看提示</div>' : ''}
              </div>
            </div>`
            )
            .join('');

    const stageRowsHtml = report.stageSummaries
      .map(
        (st) => `
        <div style="display:grid;grid-template-columns:130px 1fr 78px 90px;align-items:center;gap:10px;font-size:0.82rem;">
          <strong style="color:#fff;">${st.shortTag}·${escapeHtml(st.title)}</strong>
          <div class="zone-progress-bar" style="height:8px;"><div class="zone-progress-fill" style="width:${st.pct}%"></div></div>
          <span style="color:#ffd54f;font-weight:800;">${st.done}/${st.total}</span>
          <span style="color:#90caf9;text-align:right;">${formatDuration(st.timeSec)}</span>
        </div>`
      )
      .join('');

    pane.innerHTML = `
      <div class="parent-kpi-grid">
        <div class="parent-kpi-card"><small>总完成进度</small><strong>${report.totalSolved} / ${report.totalCatalog}</strong></div>
        <div class="parent-kpi-card"><small>一次答对率</small><strong>${report.firstTryRate}%</strong></div>
        <div class="parent-kpi-card"><small>⭐ 独立解题率</small><strong>${report.independentRate}%</strong><div style="font-size:0.7rem;color:#90caf9;margin-top:2px;">独立 ${report.independentSolvedCount} · 爸爸助攻 ${report.tutorAssistedSolvedCount}</div></div>
        <div class="parent-kpi-card"><small>今日学习时长</small><strong>${formatDuration(report.todayTimeSec)}</strong></div>
        <div class="parent-kpi-card"><small>累计总耗时</small><strong>${formatDuration(report.totalTimeSec)}</strong></div>
        <div class="parent-kpi-card"><small>单题平均耗时</small><strong>${formatDuration(report.avgSecPerQuest)}</strong></div>
        <div class="parent-kpi-card"><small>触发提示 / 看答案</small><strong>${report.totalHints} / ${report.totalReveals}</strong></div>
      </div>

      <div class="parent-subj-grid">${subjCardsHtml}</div>

      <div style="display:grid;grid-template-columns:1.1fr 1fr;gap:14px;margin-bottom:14px;">
        <div class="settings-panel" style="gap:8px;">
          <h3>📈 7 大单元进度与用时分布</h3>
          ${stageRowsHtml}
        </div>
        <div class="settings-panel" style="gap:8px;">
          <h3>⚠️ 重点关注薄弱题（按错次/耗时排序）</h3>
          <div style="display:flex;flex-direction:column;gap:7px;max-height:220px;overflow-y:auto;">
            ${weakHtml}
          </div>
        </div>
      </div>

      <div class="settings-panel" style="gap:10px;margin-bottom:14px;">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
          <h3>🏮 单元古诗背诵档案（每单元 4 首 · 共 24 首山水画盲背）</h3>
          <span class="zone-pill gold">已背 ${new Set(Array.isArray(this.getProgress().poemMasteredIds) ? this.getProgress().poemMasteredIds : []).size} / 24 首</span>
        </div>
        ${
          !(Array.isArray(this.getProgress().poemHistory) && this.getProgress().poemHistory.length > 0)
            ? `<div style="color:#90caf9;font-size:0.86rem;">孩子进入未通关迷宫房前完成「看画背古诗」（每单元 4 首）后，这里会自动记录背过的诗名、日期与提示次数。</div>`
            : `<div style="display:flex;flex-wrap:wrap;gap:8px;">
                ${(this.getProgress().poemHistory || []).slice(0, 24).map((ph) =>
                  `<span class="zone-pill" style="border-color:#ffd54f;color:#ffe082;">《${escapeHtml(ph.title || ph.poemId)}》· ${escapeHtml(ph.date || '')}${Number(ph.hintLevel || 0) === 0 ? ' ⭐无提示' : ` · 提示${ph.hintLevel}次`}</span>`
                ).join('')}
              </div>`
        }
      </div>

      <div class="settings-panel" style="gap:10px;margin-bottom:14px;">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
          <h3>✍️ Haley 看图写话作品集（纸本拍照纯文字存档）</h3>
          <span class="zone-pill gold">${((this.getAnalytics().writingLogs || []).length)} 篇作品</span>
        </div>
        ${
          (this.getAnalytics().writingLogs || []).length === 0
            ? `<div style="color:#90caf9;font-size:0.86rem;">暂无写话作品存档。孩子在「✍️ 写话工坊」或看图题里拍照提交并批改后，纯文字句子与 AI 评语会自动同步到这里（不存照片）。</div>`
            : `<div class="parent-writing-list">
                ${(this.getAnalytics().writingLogs || [])
                  .slice(0, 12)
                  .map(
                    (wl) => `
                    <article class="parent-writing-card">
                      <div class="pwc-head">
                        <div>
                          <span class="zone-pill ${wl.level === 'essay' ? 'gold' : ''}">${wl.level === 'essay' ? '📝 小作文' : '✏️ 写句子'}</span>
                          <strong style="margin-left:6px;color:#fff;">${escapeHtml(wl.title || wl.questId)}</strong>
                        </div>
                        <span class="pwc-score">${wl.pass ? '🏆' : '💡'} ${wl.score || 0} 分 · ${escapeHtml((wl.createdAt || '').slice(0, 10))}</span>
                      </div>
                      <blockquote class="pwc-text">${escapeHtml(wl.studentText || '')}</blockquote>
                      <div class="pwc-praise">🌟 ${escapeHtml(wl.praise || '')}</div>
                      ${wl.polishedSentence ? `<div class="pwc-polish">✨ 示范润色：${escapeHtml(wl.polishedSentence)}</div>` : ''}
                    </article>`
                  )
                  .join('')}
              </div>`
        }
      </div>

      <div class="settings-panel" style="gap:10px;margin-bottom:14px;">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
          <h3>💬 孩子与学习辅导者的对话记录</h3>
          <span class="zone-pill gold">${((this.getAnalytics().tutorLogs || []).length)} 条对话</span>
        </div>
        ${
          (this.getAnalytics().tutorLogs || []).length === 0
            ? `<div style="color:#90caf9;font-size:0.86rem;">暂无辅导对话。孩子做题卡壳、有情绪或遇到问题时，点开右下角辅导头像即可开口求助，全程会静默同步到这里。</div>`
            : `<div class="parent-writing-list">
                ${(this.getAnalytics().tutorLogs || [])
                  .slice(0, 20)
                  .map((tl) => {
                    const moodMap = {
                      calm: ['🙂 平静求助', ''],
                      confused: ['🤔 没想明白', ''],
                      frustrated: ['😢 有点着急/恼怒', 'danger-pill'],
                      bug: ['🐞 报小故障', 'gold']
                    };
                    const [moodLabel, moodCls] = moodMap[tl.mood] || moodMap.calm;
                    const stepBadge = !tl.isBug && Number(tl.scaffoldStep || 0) > 0
                      ? `<span class="zone-pill" style="margin-left:4px;">第 ${Number(tl.scaffoldStep)} 阶</span>`
                      : '';
                    const elapSec = Number(tl.elapsedSec || 0);
                    const elapBadge = elapSec > 0
                      ? `<span class="zone-pill ${elapSec < 15 ? 'danger-pill' : ''}" style="margin-left:4px;">进题 +${elapSec}s ${elapSec < 15 ? '急着求助' : '思考后求助'}</span>`
                      : '';
                    return `
                      <article class="parent-writing-card">
                        <div class="pwc-head">
                          <div>
                            <span class="zone-pill ${moodCls}">${moodLabel}</span>${stepBadge}${elapBadge}
                            <strong style="margin-left:6px;color:#fff;">${escapeHtml(tl.stageTag || '')} · ${escapeHtml(cleanQuestDisplayTitle(tl.questTitle || tl.questId, false))}</strong>
                          </div>
                          <span class="pwc-score">${escapeHtml(tl.personaName || '导师')} · ${escapeHtml((tl.createdAt || '').replace('T', ' ').slice(5, 16))}</span>
                        </div>
                        <blockquote class="pwc-text">🧒 孩子说：${escapeHtml(tl.userText || '')}</blockquote>
                        <div class="pwc-praise">🧑‍🏫 ${escapeHtml(tl.personaName || '导师')}回复：${escapeHtml(tl.reply || '')}</div>
                      </article>`;
                  })
                  .join('')}
              </div>`
        }
      </div>

      <div class="settings-panel" style="gap:10px;margin-bottom:14px;">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
          <h3>🐞 孩子报告的系统 Bug / 卡顿清单</h3>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
            <span class="zone-pill ${(this.getAnalytics().bugReports || []).some((b) => !b.resolved) ? 'danger-pill' : ''}">
              未处理 ${(this.getAnalytics().bugReports || []).filter((b) => !b.resolved).length} 条
            </span>
            <button type="button" id="btn-parent-copy-bugs" class="tool-btn" style="min-height:34px;padding:4px 10px;font-size:0.78rem;">📋 复制未处理 Bug 给开发者</button>
          </div>
        </div>
        ${
          (this.getAnalytics().bugReports || []).length === 0
            ? `<div style="color:#90caf9;font-size:0.86rem;">暂无系统 Bug 反馈，体验很顺畅！</div>`
            : `<div class="parent-writing-list">
                ${(this.getAnalytics().bugReports || [])
                  .slice(0, 20)
                  .map(
                    (bg) => `
                    <article class="parent-writing-card ${bg.resolved ? 'is-bug-resolved' : ''}">
                      <div class="pwc-head">
                        <div>
                          <span class="zone-pill ${bg.resolved ? '' : 'danger-pill'}">${bg.resolved ? '✅ 已处理' : `🐞 ${escapeHtml(bg.category || '卡顿')}`}</span>
                          <strong style="margin-left:6px;color:#fff;">${escapeHtml(bg.stageTag || '')} · ${escapeHtml(cleanQuestDisplayTitle(bg.questTitle || bg.questId, false))}</strong>
                        </div>
                        <button type="button" class="tool-btn" data-toggle-bug="${escapeHtml(bg.id)}" style="min-height:30px;padding:2px 10px;font-size:0.75rem;">
                          ${bg.resolved ? '恢复未处理' : '标记已处理'}
                        </button>
                      </div>
                      <blockquote class="pwc-text">${escapeHtml(bg.summary || bg.userText || '')}</blockquote>
                      ${bg.userText && bg.userText !== bg.summary ? `<div class="pwc-polish">孩子原话：${escapeHtml(bg.userText)}</div>` : ''}
                      ${Array.isArray(bg.runtimeErrors) && bg.runtimeErrors.length > 0 ? `<div class="pwc-polish" style="color:#ffab91;">附带报错：${escapeHtml(bg.runtimeErrors.join(' | '))}</div>` : ''}
                      <div style="font-size:0.72rem;color:#90caf9;margin-top:4px;">题号：${escapeHtml(bg.questId || '')} · ${escapeHtml((bg.createdAt || '').replace('T', ' ').slice(0, 16))}</div>
                    </article>`
                  )
                  .join('')}
              </div>`
        }
      </div>

      <div class="settings-panel" style="gap:10px;">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
          <h3>🧠 掌握情况综合分析与辅导建议</h3>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" id="btn-parent-ai-report" class="tool-btn primary-fire-btn" style="min-height:40px;" ${this.aiLoading ? 'disabled' : ''}>
              ${this.aiLoading ? '⏳ 正在生成分析...' : '🧠 生成 AI 深度学情诊断'}
            </button>
            <button type="button" id="btn-parent-export-md" class="tool-btn" style="min-height:40px;">⬇️ 导出学情周报</button>
          </div>
        </div>
        <div class="parent-ai-box">${escapeHtml(
          this.aiReportText || report.adviceLines.map((l, i) => `${i + 1}. ${l}`).join('\n')
        )}</div>
      </div>
    `;

    document.getElementById('btn-parent-copy-bugs')?.addEventListener('click', async () => {
      const openBugs = (this.getAnalytics().bugReports || []).filter((b) => !b.resolved);
      if (openBugs.length === 0) {
        if (this.onToast) this.onToast('✅ 当前没有未处理的 Bug 反馈！');
        return;
      }
      const txt = openBugs
        .map(
          (b, idx) =>
            `${idx + 1}. [${b.category}] ${b.stageTag} ${b.questTitle} (ID: ${b.questId})\n   孩子原话：${b.userText}\n   时间：${b.createdAt}${
              Array.isArray(b.runtimeErrors) && b.runtimeErrors.length > 0 ? `\n   运行报错：${b.runtimeErrors.join(' | ')}` : ''
            }`
        )
        .join('\n\n');
      try {
        await navigator.clipboard.writeText(txt);
        if (this.onToast) this.onToast(`📋 已复制 ${openBugs.length} 条未处理 Bug 清单！`);
      } catch (_err) {
        if (this.onToast) this.onToast('⚠️ 浏览器限制剪贴板，请长按文本复制。');
      }
    });

    pane.querySelectorAll('[data-toggle-bug]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const bid = btn.getAttribute('data-toggle-bug');
        if (bid && this.onToggleBugResolved) {
          this.onToggleBugResolved(bid);
          this.renderOverviewTab();
        }
      });
    });

    document.getElementById('btn-parent-ai-report')?.addEventListener('click', async () => {
      if (this.aiLoading) return;
      this.aiLoading = true;
      this.renderOverviewTab();
      const res = await generateDeepSeekLearningAnalysis({ report, settings: this.getSettings() });
      this.aiLoading = false;
      this.aiReportText = res.text;
      this.renderOverviewTab();
      if (this.onToast) {
        this.onToast(
          res.source && res.source.startsWith('cloudbase')
            ? `✅ 已通过 CloudBase AI+（${res.source}）生成深度学情诊断！`
            : res.source === 'deepseek'
            ? '✅ 已通过外部模型生成深度学情报告！'
            : '✅ 已生成本地综合学情诊断报告！'
        );
      }
    });

    document.getElementById('btn-parent-export-md')?.addEventListener('click', () => {
      this.exportMarkdownReport(report);
    });
  }

  exportMarkdownReport(report) {
    const lines = [
      `# 火箭女孩大都会学院 · 家庭学情周报`,
      `- 生成时间：${new Date().toLocaleString('zh-CN')}`,
      `- 总完成题数：${report.totalSolved} / ${report.totalCatalog} 题`,
      `- 一次答对率：${report.firstTryRate}%`,
      `- 今日学习时长：${formatDuration(report.todayTimeSec)} | 累计总耗时：${formatDuration(report.totalTimeSec)} | 均题耗时：${formatDuration(report.avgSecPerQuest)}`,
      `- 触发 3 错提示：${report.totalHints} 次 | 触发 5 错看答案：${report.totalReveals} 次`,
      ``,
      `## 三科掌握分析`,
      ...['math', 'cn', 'en'].map((k) => {
        const s = report.subjStats[k];
        const acc = s.attempted > 0 ? Math.round((s.firstTry / s.attempted) * 100) : 0;
        return `- **${s.label}**：完成 ${s.solved}/${s.total}，一次答对率 ${acc}%，错答 ${s.wrongSum} 次，累计耗时 ${formatDuration(s.timeSec)}`;
      }),
      ``,
      `## 重点薄弱题清单`,
      ...(report.weakQuests.length === 0
        ? ['- 暂无高频错题。']
        : report.weakQuests.map(
            (w) =>
              `- [${w.stageTag}·${SUBJECT_CN[w.subject]}] ${w.quest.title || w.quest.id}（错 ${w.rec.wrongCount} 次，耗时 ${formatDuration(
                w.rec.totalTimeSec
              )}）｜标准答案：${w.stdAnswer.shortAnswer}`
          )),
      ``,
      `## 辅导建议`,
      this.aiReportText || report.adviceLines.map((l, i) => `${i + 1}. ${l}`).join('\n')
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rocket-girl-learning-report-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (this.onToast) this.onToast('✅ 学情周报已下载保存！');
  }

  // --------------------------------------------------------------------------
  // 标签页 2：📝 逐题做题记录与全站标准答案查阅
  // --------------------------------------------------------------------------
  renderDetailsTab() {
    const pane = document.getElementById('parent-pane-details');
    if (!pane) return;

    const analytics = this.getAnalytics();
    const progress = this.getProgress();
    const qRecords = analytics.quests || {};
    const completedSet = new Set();
    Object.values(progress.completedQuests || {}).forEach((arr) => (arr || []).forEach((id) => completedSet.add(id)));

    const kw = this.filterKeyword.trim().toLowerCase();
    const filtered = this.catalogCache.filter((item) => {
      if (this.filterStage !== 'all' && item.stageId !== this.filterStage) return false;
      if (this.filterSubject !== 'all' && item.subject !== this.filterSubject) return false;
      const rec = qRecords[item.quest.id];
      if (this.filterOnlyWrong && (!rec || (rec.wrongCount || 0) === 0)) return false;
      if (kw) {
        const hay = `${item.stageTitle} ${item.quest.title || ''} ${item.quest.char || ''} ${item.stdAnswer.shortAnswer}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });

    const rowsHtml = filtered
      .map((item) => {
        const rec = qRecords[item.quest.id];
        const solved = completedSet.has(item.quest.id) || Boolean(rec && rec.solved);
        const statusBadge = solved
          ? rec && rec.tutorAssisted && rec.independentStar
            ? '<span class="zone-pill gold">⭐ 复盘赢回金星</span>'
            : rec && rec.tutorAssisted && !rec.independentStar
            ? '<span class="zone-pill" style="border-color:#ffd54f;color:#ffe082;">🤝 爸爸助攻</span>'
            : rec && rec.firstTrySolved
            ? '<span class="zone-pill gold">⭐ 独立一次全对</span>'
            : '<span class="zone-pill" style="border-color:#00e676;color:#b9f6ca;">⭐ 独立金星</span>'
          : rec && rec.attempts > 0
          ? '<span class="zone-pill danger-pill">⏳ 挑战中</span>'
          : '<span style="color:#78909c;">未开始</span>';

        const wrongText =
          rec && rec.wrongHistory && rec.wrongHistory.length > 0
            ? rec.wrongHistory
                .slice(-3)
                .map((h) => escapeHtml(h.answer))
                .join('；')
            : '—';

        const evs = rec && Array.isArray(rec.events) ? rec.events : [];
        const evLabel = {
          enter: '进题',
          first_input: '首思落笔',
          wrong: '错答',
          hint: '提示',
          reveal: '讲解',
          tutor: '问导师',
          tutor_early: '15秒内点爸爸',
          skip: '切走',
          solve: '过关'
        };
        const timelineHtml = evs.length > 0
          ? `<details class="pd-timeline-box">
               <summary>🔍 行为时间线（${evs.length} 步）</summary>
               <ol class="pd-timeline-list">
                 ${evs
                   .map(
                     (ev) =>
                       `<li><span class="pd-tl-time">+${Number(ev.d || 0)}s</span> <strong>${evLabel[ev.t] || escapeHtml(ev.t)}</strong>${
                         ev.v ? `：${escapeHtml(ev.v)}` : ''
                       }</li>`
                   )
                   .join('')}
               </ol>
             </details>`
          : '';

        return `
          <tr>
            <td style="white-space:nowrap;"><strong>${item.stageTag}</strong><br/><small style="color:#90caf9;">${SUBJECT_CN[item.subject]} #${item.indexInStage}</small></td>
            <td>
              <strong style="color:#fff;">${escapeHtml(cleanQuestDisplayTitle(item.quest.title || item.quest.char || item.quest.id, item.subject === 'en'))}</strong>
              ${item.quest.challenge ? ' <span class="challenge-pill" style="font-size:0.65rem;padding:1px 6px;">进阶</span>' : ''}
              <div style="color:#90caf9;font-size:0.75rem;margin-top:2px;">${escapeHtml(item.quest.storyPrompt || item.quest.promptCn || item.quest.promptEn || '')}</div>
            </td>
            <td style="white-space:nowrap;">${statusBadge}</td>
            <td style="white-space:nowrap;">
              尝试 ${rec ? rec.attempts : 0} / 错 <strong style="color:${rec && rec.wrongCount > 0 ? '#ff8a80' : '#b9f6ca'};">${rec ? rec.wrongCount : 0}</strong><br/>
              <small style="color:#90caf9;">耗时 ${formatDuration(rec ? rec.totalTimeSec : 0)}</small>
              ${rec && rec.firstActionSec > 0 ? `<br/><small style="color:#80d8ff;">首思 ${rec.firstActionSec}秒</small>` : ''}
              ${rec && rec.tutorCount > 0 ? `<br/><small style="color:#ffd54f;">💬 问导师 ${rec.tutorCount} 次</small>` : ''}
              ${rec && rec.skipCount > 0 ? `<br/><small style="color:#ffab91;">⏭ 跳过 ${rec.skipCount} 次</small>` : ''}
              ${rec && rec.revealedAnswer ? '<br/><small style="color:#ffd54f;">已看答案</small>' : rec && rec.usedHint ? '<br/><small style="color:#80d8ff;">已看提示</small>' : ''}
            </td>
            <td style="color:#ffcdd2;min-width:215px;max-width:280px;">
              <div>${wrongText}</div>
              ${timelineHtml}
            </td>
            <td style="color:#b9f6ca;max-width:260px;">
              <strong>${escapeHtml(item.stdAnswer.shortAnswer)}</strong>
              ${item.stdAnswer.explanation ? `<div style="color:#90caf9;font-size:0.74rem;margin-top:2px;">${escapeHtml(item.stdAnswer.explanation)}</div>` : ''}
            </td>
          </tr>
        `;
      })
      .join('');

    pane.innerHTML = `
      <div class="parent-filter-row">
        <select id="flt-stage">
          <option value="all">全部 7 个关卡</option>
          ${CURRICULUM_STAGES.map(
            (st) => `<option value="${st.id}" ${this.filterStage === st.id ? 'selected' : ''}>${st.shortTag} · ${st.title}</option>`
          ).join('')}
        </select>
        <select id="flt-subj">
          <option value="all" ${this.filterSubject === 'all' ? 'selected' : ''}>全部三科</option>
          <option value="math" ${this.filterSubject === 'math' ? 'selected' : ''}>📐 数学</option>
          <option value="cn" ${this.filterSubject === 'cn' ? 'selected' : ''}>📖 语文</option>
          <option value="en" ${this.filterSubject === 'en' ? 'selected' : ''}>🔤 英语</option>
        </select>
        <label style="display:inline-flex;align-items:center;gap:6px;font-size:0.84rem;color:#ffd54f;cursor:pointer;">
          <input type="checkbox" id="flt-wrong-only" ${this.filterOnlyWrong ? 'checked' : ''} style="width:18px;height:18px;"/>
          仅看有错题记录
        </label>
        <input type="search" id="flt-keyword" value="${escapeHtml(this.filterKeyword)}" placeholder="搜索题名或答案关键词..." style="flex:1;min-width:160px;" />
        <span style="font-size:0.8rem;color:#90caf9;">当前显示 <strong>${filtered.length}</strong> / ${this.catalogCache.length} 题</span>
      </div>

      <div class="pp-table-swipe-tip">👈 手机端可左右滑动表格，查看标准答案、错题记录与耗时</div>
      <div class="parent-table-wrap">
        <table class="parent-detail-table">
          <thead>
            <tr>
              <th>关卡/科目</th>
              <th>题目内容</th>
              <th>状态</th>
              <th>作答/耗时</th>
              <th>近期错答记录</th>
              <th>✅ 标准答案与解析</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml || '<tr><td colspan="6" style="text-align:center;padding:24px;color:#90caf9;">当前筛选条件下暂无题目。</td></tr>'}
          </tbody>
        </table>
      </div>
    `;

    document.getElementById('flt-stage')?.addEventListener('change', (e) => {
      this.filterStage = e.target.value;
      this.renderDetailsTab();
    });
    document.getElementById('flt-subj')?.addEventListener('change', (e) => {
      this.filterSubject = e.target.value;
      this.renderDetailsTab();
    });
    document.getElementById('flt-wrong-only')?.addEventListener('change', (e) => {
      this.filterOnlyWrong = e.target.checked;
      this.renderDetailsTab();
    });
    document.getElementById('flt-keyword')?.addEventListener('input', (e) => {
      this.filterKeyword = e.target.value;
      this.renderDetailsTab();
    });
  }

  // --------------------------------------------------------------------------
  // 标签页 3：🔓 关卡开放控制（严格单选模式：每次仅开放 1 关，杜绝孩子乱选）
  // --------------------------------------------------------------------------
  renderStageLocksTab() {
    const pane = document.getElementById('parent-pane-stages');
    if (!pane) return;

    const settings = this.getSettings();
    const activeStageId = getActiveAssignedStageId(settings);
    const prog = this.getProgress ? this.getProgress() : {};
    const completedMap = prog.completedQuests || {};
    const clearedSet = new Set(prog.clearedZones || []);

    const cardsHtml = CURRICULUM_STAGES.map((st) => {
      const isOpen = st.id === activeStageId;
      const doneCnt = (completedMap[st.id] || []).length;
      const totalCnt = st.items.length;
      const isCleared = clearedSet.has(st.id) || (totalCnt > 0 && doneCnt >= totalCnt);
      const stateStr = isCleared
        ? `🏆 已通关 (${doneCnt}/${totalCnt})`
        : doneCnt > 0
        ? `⭐ 已玩过 (${doneCnt}/${totalCnt})`
        : `🆕 未玩过 (0/${totalCnt})`;
      return `
        <div class="stage-lock-card ${isOpen ? 'is-open' : ''}">
          <div>
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              <span class="zone-pill ${isOpen ? 'gold' : ''}">${st.shortTag}</span>
              <strong style="color:#fff;font-size:0.95rem;">${st.title}</strong>
            </div>
            <div style="font-size:0.76rem;color:#90caf9;margin-top:4px;">反派：${st.villainName} · ${stateStr}</div>
          </div>
          <label style="display:inline-flex;align-items:center;gap:8px;cursor:pointer;font-size:0.84rem;font-weight:800;color:${isOpen ? '#69f0ae' : '#90a4ae'};">
            <input type="radio" name="active-stage-radio" class="stage-lock-radio" data-stage-lock="${st.id}" ${isOpen ? 'checked' : ''} style="width:20px;height:20px;"/>
            ${isOpen ? '🎯 当前唯一开放' : '设为今日关卡'}
          </label>
        </div>
      `;
    }).join('');

    pane.innerHTML = `
      <div class="settings-panel" style="margin-bottom:14px;">
        <div>
          <h3>🔓 单关精准指派（每次仅开放 1 关）</h3>
          <p class="settings-note">为保证学习专注度，地图上每次只开放 1 个家长指定的关卡，孩子不能随意切换其他未指派关卡；玩过与没玩过的关卡会在地图上以不同颜色区分展示。</p>
        </div>
      </div>

      <div class="stage-lock-grid">${cardsHtml}</div>
    `;

    pane.querySelectorAll('.stage-lock-radio').forEach((radio) => {
      radio.addEventListener('change', () => {
        if (!radio.checked) return;
        const sid = radio.getAttribute('data-stage-lock');
        this.saveSettingsAndApply({ unlockedStages: [sid], missionTargetStageIds: [sid] });
        this.renderStageLocksTab();
        this.renderPlayGateBanner();
        const stObj = CURRICULUM_STAGES.find((s) => s.id === sid);
        if (this.onToast) this.onToast(`✅ 已将今日唯一开放关卡切换为【${stObj ? stObj.shortTag : sid}】！`);
      });
    });
  }
}
