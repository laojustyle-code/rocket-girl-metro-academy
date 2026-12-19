// ============================================================================
// parent-dashboard.js — 家长端 4 标签页全维度学情后台、逐题标准答案库与关卡开放中心
// ============================================================================

import { evaluatePlayAccess, getActiveAssignedStageId } from './config.js?v=v18';
import {
  formatDuration,
  formatStandardAnswer,
  computeLearningReport
} from './analytics-manager.js?v=v18';
import { generateDeepSeekLearningAnalysis } from './api-deepseek.js?v=v18';
import { CURRICULUM_STAGES, buildStageQuestList } from './curriculum-stages.js?v=v18';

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
    saveSettingsAndApply,
    getProgress,
    getAnalytics,
    fetchAllSources,
    getSourceCache,
    onToast
  }) {
    this.getSettings = getSettings;
    this.saveSettingsAndApply = saveSettingsAndApply;
    this.getProgress = getProgress;
    this.getAnalytics = getAnalytics;
    this.fetchAllSources = fetchAllSources;
    this.getSourceCache = getSourceCache;
    this.onToast = onToast;

    this.activeTab = 'overview';
    this.filterStage = 'all';
    this.filterSubject = 'all';
    this.filterOnlyWrong = false;
    this.filterKeyword = '';
    this.aiReportText = '';
    this.aiLoading = false;
    this.catalogCache = [];
  }

  bindTabs() {
    document.querySelectorAll('[data-parent-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.getAttribute('data-parent-tab');
        this.syncTabUI();
        if (this.activeTab === 'overview') this.renderOverviewTab();
        else if (this.activeTab === 'details') this.renderDetailsTab();
        else if (this.activeTab === 'stages') this.renderStageLocksTab();
      });
    });
  }

  syncTabUI() {
    document.querySelectorAll('[data-parent-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-parent-tab') === this.activeTab);
    });
    ['overview', 'details', 'stages', 'settings'].forEach((t) => {
      const pane = document.getElementById(`parent-pane-${t}`);
      if (pane) pane.classList.toggle('hidden', this.activeTab !== t);
    });
  }

  async open(defaultTab = 'overview') {
    this.activeTab = defaultTab;
    this.syncTabUI();
    this.renderPlayGateBanner();
    await this.ensureCatalogLoaded();
    this.renderOverviewTab();
    this.renderDetailsTab();
    this.renderStageLocksTab();
  }

  /**
   * 置顶渲染「🚦 作业验收与市长任务下达控制面板」
   * 只有家长点击允许开启后，孩子才能进入游戏并触发「布鲁姆市长紧急来电下达任务」仪式！
   */
  renderPlayGateBanner() {
    const host = document.getElementById('parent-play-gate-banner');
    if (!host) return;
    const s = this.getSettings();
    const status = evaluatePlayAccess(s);
    const curNote =
      s.missionOrderNote || '学校作业和每日练习全部出色完成！布鲁姆市长正式批准开启大都会超英行动！';
    const curDur = Number(s.missionDurationMin || 0);
    let draftStageId = getActiveAssignedStageId(s);
    const prog = this.getProgress ? this.getProgress() : {};
    const completedMap = prog.completedQuests || {};
    const clearedSet = new Set(prog.clearedZones || []);

    const statusBadge = status.allowed
      ? `<span class="pg-status-pill pg-open">🟢 已开启允许游戏${
          status.unlimited ? '（手动关闭前一直开放）' : `（剩余约 ${status.remainingMin} 分钟）`
        }</span>`
      : status.expired
      ? `<span class="pg-status-pill pg-locked">⏰ 本次游戏时长已到 · 已自动锁定发射井</span>`
      : `<span class="pg-status-pill pg-locked">🔴 已锁定 · 孩子目前无法进入游戏（等待家长验收作业）</span>`;

    const stageChipsHtml = CURRICULUM_STAGES.map((st, idx) => {
      const doneCnt = (completedMap[st.id] || []).length;
      const totalCnt = st.items.length;
      const isCleared = clearedSet.has(st.id) || (totalCnt > 0 && doneCnt >= totalCnt);
      const isSelected = st.id === draftStageId;
      const stateTag = isCleared
        ? '🏆 已通关'
        : doneCnt > 0
        ? `⭐ 已玩 ${doneCnt}/${totalCnt}`
        : '🆕 未玩过';
      return `
        <button
          type="button"
          class="pg-stage-chip ${isSelected ? 'selected' : ''} ${isCleared ? 'chip-cleared' : doneCnt > 0 ? 'chip-partial' : ''}"
          data-pg-stage="${st.id}"
          title="${escapeHtml(st.title)} · ${escapeHtml(st.subjectSummary)}"
        >
          <span class="pg-stage-num">第${idx + 1}关 · ${stateTag}</span>
          <span class="pg-stage-name">${escapeHtml(st.shortTag.replace(/^第\d+关\s*·\s*/, ''))}</span>
        </button>
      `;
    }).join('');

    const curStageObj = CURRICULUM_STAGES.find((st) => st.id === draftStageId) || CURRICULUM_STAGES[0];

    host.innerHTML = `
      <div class="pg-top-row">
        <div class="pg-title-block">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <strong style="font-size:1.05rem;color:#fff;">🚦 作业验收总闸门 · 布鲁姆市长任务指令台</strong>
            ${statusBadge}
          </div>
          <p class="pg-sub-desc">
            每次只开放家长选定的 <strong>1 个关卡</strong>（不能多关同开），孩子无法随机乱选；地图上已玩过、已通关和未玩过的关卡会清晰区分显示！
          </p>
        </div>
      </div>

      <div class="pg-stage-picker-box">
        <div class="pg-stage-picker-head">
          <span>🎯 选择本次唯一出击关卡（单选）：当前已选 <strong id="pg-selected-name">${escapeHtml(curStageObj.shortTag)} · ${escapeHtml(curStageObj.title)}</strong></span>
        </div>
        <div id="pg-stage-chips" class="pg-stage-chips-grid">
          ${stageChipsHtml}
        </div>
      </div>

      <div class="pg-controls-grid">
        <label class="pg-field">
          <span>⏱️ 本次开放时长</span>
          <select id="pg-duration-select">
            <option value="0" ${curDur === 0 ? 'selected' : ''}>不限时长（家长手动关闭前一直允许）</option>
            <option value="20" ${curDur === 20 ? 'selected' : ''}>限时 20 分钟（到点自动收队锁定）</option>
            <option value="30" ${curDur === 30 ? 'selected' : ''}>限时 30 分钟（到点自动收队锁定）</option>
            <option value="45" ${curDur === 45 ? 'selected' : ''}>限时 45 分钟（到点自动收队锁定）</option>
          </select>
        </label>

        <label class="pg-field pg-field-note">
          <span>📡 市长下达任务表扬语（将展示在市长来电屏幕上）</span>
          <input id="pg-order-note" type="text" value="${escapeHtml(curNote)}" placeholder="例如：今天作业全对且写字工整，市长准许立即出击！" />
        </label>
      </div>

      <div class="pg-quick-chips">
        <span style="font-size:0.78rem;color:#90caf9;">快捷表扬语：</span>
        <button type="button" class="pg-chip-btn" data-pg-preset="学校作业和每日练习全部出色完成！布鲁姆市长正式批准开启大都会超英行动！">✅ 作业全完成，准许出击</button>
        <button type="button" class="pg-chip-btn" data-pg-preset="今天写字工整、效率超高！布鲁姆市长特批你和光之巨人联合出动！">⭐ 写字认真，奖励出动</button>
        <button type="button" class="pg-chip-btn" data-pg-preset="家庭任务和学校作业双双满分！大都会警报拉响，火箭女孩立即起飞！">🔥 速度超快，即刻起飞</button>
      </div>

      <div class="pg-action-row">
        ${
          status.allowed
            ? `
              <button type="button" id="btn-pg-grant" class="tool-btn primary-fire-btn pg-main-btn">
                📡 切换为所选关卡并重新下达市长任务
              </button>
              <button type="button" id="btn-pg-lock" class="tool-btn danger-btn pg-lock-btn">
                🔒 立即关闭游戏权限（锁定发射井）
              </button>
            `
            : `
              <button type="button" id="btn-pg-grant" class="tool-btn pg-grant-btn">
                🚀 同意发射 · 开启【<span id="pg-grant-stage-label">${escapeHtml(curStageObj.shortTag)}</span>】并下达市长任务！
              </button>
            `
        }
      </div>
    `;

    const syncChipDom = () => {
      host.querySelectorAll('[data-pg-stage]').forEach((el) => {
        el.classList.toggle('selected', el.getAttribute('data-pg-stage') === draftStageId);
      });
      const stObj = CURRICULUM_STAGES.find((st) => st.id === draftStageId) || CURRICULUM_STAGES[0];
      const nameEl = document.getElementById('pg-selected-name');
      if (nameEl) nameEl.textContent = `${stObj.shortTag} · ${stObj.title}`;
      const btnLbl = document.getElementById('pg-grant-stage-label');
      if (btnLbl) btnLbl.textContent = stObj.shortTag;
    };

    host.querySelectorAll('[data-pg-stage]').forEach((btn) => {
      btn.addEventListener('click', () => {
        draftStageId = btn.getAttribute('data-pg-stage') || 'stage1';
        syncChipDom();
      });
    });

    host.querySelectorAll('[data-pg-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const inp = document.getElementById('pg-order-note');
        if (inp) inp.value = btn.getAttribute('data-pg-preset') || '';
      });
    });

    document.getElementById('btn-pg-grant')?.addEventListener('click', () => {
      const dur = parseInt(document.getElementById('pg-duration-select')?.value || '0', 10) || 0;
      const note =
        (document.getElementById('pg-order-note')?.value || '').trim() ||
        '学校作业和每日练习全部出色完成！布鲁姆市长正式批准开启大都会超英行动！';
      const token = `mission_${Date.now()}`;
      this.saveSettingsAndApply({
        playAllowed: true,
        unlockedStages: [draftStageId],
        missionTargetStageIds: [draftStageId],
        missionAuthToken: token,
        missionOrderNote: note,
        missionDurationMin: dur,
        missionGrantedAt: Date.now()
      });
      this.renderPlayGateBanner();
      this.renderStageLocksTab();
      const stObj = CURRICULUM_STAGES.find((st) => st.id === draftStageId);
      if (this.onToast) {
        this.onToast(`📡 已同意发射并指定唯一关卡【${stObj ? stObj.shortTag : draftStageId}】！孩子端将立即弹出市长来电！`);
      }
    });

    document.getElementById('btn-pg-lock')?.addEventListener('click', () => {
      this.saveSettingsAndApply({
        playAllowed: false,
        missionGrantedAt: 0
      });
      this.renderPlayGateBanner();
      if (this.onToast) {
        this.onToast('🔒 已关闭游戏权限！孩子端发射井已锁定，待下次验收作业后再开启。');
      }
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
                <strong style="margin-left:6px;color:#fff;">${escapeHtml(w.quest.title || w.quest.char || w.quest.id)}</strong>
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
          ? rec && rec.firstTrySolved
            ? '<span class="zone-pill gold">⭐ 一次全对</span>'
            : '<span class="zone-pill" style="border-color:#00e676;color:#b9f6ca;">✓ 已掌握</span>'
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

        return `
          <tr>
            <td style="white-space:nowrap;"><strong>${item.stageTag}</strong><br/><small style="color:#90caf9;">${SUBJECT_CN[item.subject]} #${item.indexInStage}</small></td>
            <td>
              <strong style="color:#fff;">${escapeHtml(item.quest.title || item.quest.char || item.quest.id)}</strong>
              ${item.quest.challenge ? ' <span class="challenge-pill" style="font-size:0.65rem;padding:1px 6px;">进阶</span>' : ''}
              <div style="color:#90caf9;font-size:0.75rem;margin-top:2px;">${escapeHtml(item.quest.storyPrompt || item.quest.promptCn || item.quest.promptEn || '')}</div>
            </td>
            <td style="white-space:nowrap;">${statusBadge}</td>
            <td style="white-space:nowrap;">
              尝试 ${rec ? rec.attempts : 0} / 错 <strong style="color:${rec && rec.wrongCount > 0 ? '#ff8a80' : '#b9f6ca'};">${rec ? rec.wrongCount : 0}</strong><br/>
              <small style="color:#90caf9;">耗时 ${formatDuration(rec ? rec.totalTimeSec : 0)}</small>
              ${rec && rec.revealedAnswer ? '<br/><small style="color:#ffd54f;">已看答案</small>' : rec && rec.usedHint ? '<br/><small style="color:#80d8ff;">已看提示</small>' : ''}
            </td>
            <td style="color:#ffcdd2;max-width:170px;">${wrongText}</td>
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
