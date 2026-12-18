// ============================================================================
// parent-dashboard.js — 家长端 4 标签页全维度学情后台、逐题标准答案库与关卡开放中心
// ============================================================================

import {
  formatDuration,
  formatStandardAnswer,
  computeLearningReport
} from './analytics-manager.js?v=v11';
import { generateDeepSeekLearningAnalysis } from './api-deepseek.js?v=v11';
import { CURRICULUM_STAGES, buildStageQuestList } from './curriculum-stages.js?v=v11';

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
    await this.ensureCatalogLoaded();
    this.renderOverviewTab();
    this.renderDetailsTab();
    this.renderStageLocksTab();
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
  // 标签页 3：🔓 关卡开放控制（开放某一关 / 多关 / 全部开放）
  // --------------------------------------------------------------------------
  renderStageLocksTab() {
    const pane = document.getElementById('parent-pane-stages');
    if (!pane) return;

    const settings = this.getSettings();
    const unlocked = new Set(
      Array.isArray(settings.unlockedStages) && settings.unlockedStages.length > 0
        ? settings.unlockedStages
        : CURRICULUM_STAGES.map((s) => s.id)
    );

    const cardsHtml = CURRICULUM_STAGES.map((st) => {
      const isOpen = unlocked.has(st.id);
      return `
        <div class="stage-lock-card ${isOpen ? 'is-open' : ''}">
          <div>
            <div style="display:flex;align-items:center;gap:6px;">
              <span class="zone-pill ${isOpen ? 'gold' : ''}">${st.shortTag}</span>
              <strong style="color:#fff;font-size:0.95rem;">${st.title}</strong>
            </div>
            <div style="font-size:0.76rem;color:#90caf9;margin-top:4px;">反派：${st.villainName} · 共 ${st.items.length} 题</div>
          </div>
          <label style="display:inline-flex;align-items:center;gap:8px;cursor:pointer;font-size:0.84rem;font-weight:800;color:${isOpen ? '#69f0ae' : '#90a4ae'};">
            <input type="checkbox" class="stage-lock-checkbox" data-stage-lock="${st.id}" ${isOpen ? 'checked' : ''} style="width:22px;height:22px;"/>
            ${isOpen ? '已开放' : '已锁定'}
          </label>
        </div>
      `;
    }).join('');

    pane.innerHTML = `
      <div class="settings-panel" style="margin-bottom:14px;">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
          <div>
            <h3>🔓 自定义关卡开放节奏</h3>
            <p class="settings-note">可以配合学校每周进度，只开放当前正在学的 1 个单元，或随时全部开放（实时生效于大都会地图）。</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" id="btn-unlock-all" class="tool-btn primary-fire-btn" style="min-height:42px;">🌍 全部开放 (1–7关)</button>
            <button type="button" id="btn-unlock-only-1" class="tool-btn" style="min-height:42px;">1️⃣ 仅开放第 1 关</button>
          </div>
        </div>
      </div>

      <div class="stage-lock-grid">${cardsHtml}</div>
    `;

    const applyUnlockedSet = (nextArr) => {
      if (nextArr.length === 0) {
        if (this.onToast) this.onToast('⚠️ 请至少保持 1 个关卡处于开放状态哦！');
        this.renderStageLocksTab();
        return;
      }
      this.saveSettingsAndApply({ unlockedStages: nextArr });
      this.renderStageLocksTab();
      if (this.onToast) this.onToast(`✅ 关卡开放已更新（当前开放 ${nextArr.length} / ${CURRICULUM_STAGES.length} 关）`);
    };

    document.getElementById('btn-unlock-all')?.addEventListener('click', () => {
      applyUnlockedSet(CURRICULUM_STAGES.map((s) => s.id));
    });

    document.getElementById('btn-unlock-only-1')?.addEventListener('click', () => {
      applyUnlockedSet(['stage1']);
    });

    pane.querySelectorAll('.stage-lock-checkbox').forEach((cb) => {
      cb.addEventListener('change', () => {
        const sid = cb.getAttribute('data-stage-lock');
        const nextSet = new Set(unlocked);
        if (cb.checked) nextSet.add(sid);
        else nextSet.delete(sid);
        applyUnlockedSet(CURRICULUM_STAGES.map((s) => s.id).filter((id) => nextSet.has(id)));
      });
    });
  }
}
