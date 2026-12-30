// ============================================================================
// engine-upgrade-mode.js — 二周目「👑 总指挥官 / 危机侦探模式」题库加载、
// 双通道重开门禁（家长同意 / 自主破关热身）与多模态情报卡 & 思维脚手架组件
// ============================================================================

import { ASSET_PATHS } from './config.js?v=v50';
import { playSfx } from './asset-manager.js?v=v50';
import { getGemByStageId } from './episodes-story.js?v=v50';

const UPGRADE_BANK_CACHE = {};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function highlightText(rawText, keywords = [], active = false) {
  let out = escapeHtml(rawText);
  if (!active || !Array.isArray(keywords) || keywords.length === 0) return out;
  const sorted = [...new Set(keywords.filter(Boolean))].sort((a, b) => b.length - a.length);
  for (const kw of sorted) {
    const safeKw = escapeHtml(kw).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    try {
      const re = new RegExp(`(${safeKw})`, 'gi');
      out = out.replace(re, '<mark class="intel-hl">$1</mark>');
    } catch (_e) {
      // ignore invalid pattern
    }
  }
  return out;
}

/**
 * 渲染二周目多模态情报档案盒（intelCard）+ 可展开思维脚手架道具（scaffold）
 * - scaffoldOpen=false 时仅展示道具按钮与纯文本档案，绝不剧透答案
 * - scaffoldOpen=true 时高亮 intelCard.highlightKeywords 并展开分步思考脚手架
 */
export function renderIntelAndScaffoldHtml(quest, scaffoldOpen = false) {
  if (!quest || (!quest.intelCard && !quest.scaffold && !quest.cognitiveTag)) return '';

  const tagHtml = quest.cognitiveTag
    ? `<span class="cog-tag-pill">${escapeHtml(quest.cognitiveTag)}</span>`
    : '';
  const capstoneHtml = quest.capstone
    ? `<span class="cog-capstone-pill">🔗 跨学科闭环战</span>`
    : '';

  let intelHtml = '';
  if (quest.intelCard) {
    const ic = quest.intelCard;
    const theme = ic.theme || 'briefing';
    const lines = Array.isArray(ic.lines) ? ic.lines : [];
    const kws = Array.isArray(ic.highlightKeywords) ? ic.highlightKeywords : [];
    intelHtml = `
      <div class="intel-dossier-card theme-${escapeHtml(theme)} ${scaffoldOpen ? 'is-scanned' : ''}">
        <div class="intel-dossier-head">
          <span class="intel-badge">${escapeHtml(ic.badge || '📂 情报档案')}</span>
          <div class="intel-tags-right">${capstoneHtml}${tagHtml}</div>
        </div>
        <div class="intel-dossier-lines">
          ${lines
            .map((line) => `<div class="intel-line">${highlightText(line, kws, scaffoldOpen)}</div>`)
            .join('')}
        </div>
      </div>
    `;
  }

  let scaffoldHtml = '';
  if (quest.scaffold) {
    const sc = quest.scaffold;
    const toolLabel = sc.tool || '🔍 思维脚手架';
    const steps = Array.isArray(sc.steps) ? sc.steps : [];
    scaffoldHtml = `
      <div class="scaffold-drawer-wrap">
        <button type="button" class="scaffold-toggle-btn ${scaffoldOpen ? 'is-open' : ''}" data-scaffold-toggle="1">
          <span>${scaffoldOpen ? '✨ 收起' : '🛠️ 开启'}${escapeHtml(toolLabel)}（教你怎么想，不直接给答案）</span>
          <span class="scaffold-arrow">${scaffoldOpen ? '▲' : '▼'}</span>
        </button>
        ${
          scaffoldOpen
            ? `<div class="scaffold-steps-panel">
                ${steps.map((s) => `<div class="scaffold-step-line">▸ ${escapeHtml(s)}</div>`).join('')}
              </div>`
            : ''
        }
      </div>
    `;
  }

  return `<div class="upgrade-meta-wrap">${intelHtml}${scaffoldHtml}</div>`;
}

export function bindScaffoldToggle(rootEl, onToggle, getSfxEnabled) {
  if (!rootEl) return;
  const btn = rootEl.querySelector('[data-scaffold-toggle]');
  if (!btn) return;
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    const sfxOn = typeof getSfxEnabled === 'function' ? getSfxEnabled() : true;
    playSfx(ASSET_PATHS.sfx.snap, sfxOn);
    if (onToggle) onToggle();
  });
}

/**
 * 加载某关对应的二周目独立高阶题库（data/upgrade/stageX_upgrade.json）
 */
export async function loadStageUpgradeBank(stageId) {
  if (!stageId) return null;
  if (UPGRADE_BANK_CACHE[stageId]) return UPGRADE_BANK_CACHE[stageId];
  try {
    const resp = await fetch(`data/upgrade/${stageId}_upgrade.json?v=v50`);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    UPGRADE_BANK_CACHE[stageId] = data;
    return data;
  } catch (_err) {
    return null;
  }
}

function decorateUpgradeQuest(q) {
  return {
    ...q,
    _isUpgrade: true,
    _sourceData: null
  };
}

/**
 * 根据孩子一周目历史错题记录，精准构建重开该已通关关卡的「自主破关热身题」：
 * - 分支 A（有历史错题）：抽严重度最高的最多 3 道原错题 + 1 道配套升级题
 * - 分支 B（一周目全对零错题！）：严格抽取本关 warmupPool 全部 3 道「最难 3 道原题再升一档」
 */
export function buildReplayGateQuests({ stageCfg, baseQuestList = [], upgradeBank = null, analytics = {} }) {
  const qRecs = (analytics && analytics.quests) || {};
  const warmupPool = ((upgradeBank && upgradeBank.warmupPool) || []).map(decorateUpgradeQuest);

  // 扫描本关所有历史错题（答错过 / 触发提示 / 揭晓过答案 / 爸爸助攻尚未独立拿金星）
  const wrongCandidates = [];
  for (const q of baseQuestList) {
    if (!q || !q.id) continue;
    const rec = qRecs[q.id];
    if (!rec) continue;
    const needsAssistRetry = Boolean(rec.tutorAssisted && !rec.independentStar);
    const hasMistake = Number(rec.wrongCount || 0) > 0 || Boolean(rec.usedHint) || Boolean(rec.revealedAnswer) || needsAssistRetry;
    if (!hasMistake) continue;
    const severity =
      (rec.revealedAnswer ? 10 : 0) +
      Number(rec.wrongCount || 0) * 3 +
      (rec.usedHint ? 2 : 0) +
      (needsAssistRetry ? 3 : 0);
    wrongCandidates.push({ quest: q, rec, severity, needsAssistRetry });
  }

  wrongCandidates.sort((a, b) => b.severity - a.severity);

  if (wrongCandidates.length > 0) {
    const pickedWrongs = wrongCandidates.slice(0, 3).map((item) => ({
      ...item.quest,
      _isGateWarmup: true,
      _gateOrigin: 'wrong'
    }));
    const firstSubj = pickedWrongs[0]._subject || 'math';
    const matchedUpgrade =
      warmupPool.find((w) => w._subject === firstSubj) ||
      warmupPool[0] ||
      null;
    const finalQuests = matchedUpgrade
      ? [...pickedWrongs, { ...matchedUpgrade, _isGateWarmup: true, _gateOrigin: 'paired_upgrade' }]
      : pickedWrongs;
    return {
      mode: 'wrong_plus_upgrade',
      wrongCount: wrongCandidates.length,
      pickedWrongCount: pickedWrongs.length,
      hasPairedUpgrade: Boolean(matchedUpgrade),
      quests: finalQuests
    };
  }

  // 零错题学霸分支：严格取本关最难 3 道原题升级版热身！
  const perfectThree = warmupPool.slice(0, 3).map((w) => ({
    ...w,
    _isGateWarmup: true,
    _gateOrigin: 'perfect_warmup'
  }));
  return {
    mode: 'perfect_warmup',
    wrongCount: 0,
    pickedWrongCount: 0,
    hasPairedUpgrade: true,
    quests: perfectThree
  };
}

/**
 * 双通道重开门禁弹窗（已通关关卡重开必经入口）
 */
export class ReplayGateModal {
  constructor({ overlayEl, onParentApprove, onStartChildChallenge, onCancel }) {
    this.overlayEl = overlayEl;
    this.onParentApprove = onParentApprove;
    this.onStartChildChallenge = onStartChildChallenge;
    this.onCancel = onCancel;
  }

  open({ stageCfg, upgradeBank, gatePlan }) {
    if (!this.overlayEl || !stageCfg || !gatePlan) return;
    const gem = getGemByStageId(stageCfg.id);
    const subjLabel = { math: '📐 数学', cn: '📖 语文', en: '🔤 英语' };
    const previewHtml = (gatePlan.quests || [])
      .map((q, idx) => {
        const isUp = q._isUpgrade || q._gateOrigin !== 'wrong';
        const tag = isUp
          ? q._gateOrigin === 'perfect_warmup'
            ? '🔥 原最难题升档'
            : '⚡ 配套升级题'
          : '🔁 历史错题复盘';
        return `
          <div class="rg-preview-item ${isUp ? 'is-up' : 'is-wrong'}">
            <span class="rg-pi-num">${idx + 1}</span>
            <span class="rg-pi-subj">${subjLabel[q._subject] || '📐'}</span>
            <strong class="rg-pi-title">${escapeHtml(q.title || q.char || q.id)}</strong>
            <span class="rg-pi-tag">${tag}</span>
          </div>
        `;
      })
      .join('');

    const childDescHtml =
      gatePlan.mode === 'perfect_warmup'
        ? `🏆 <strong>太牛啦！你一周目全对零错题！</strong>系统抽取了本关最难 3 道原题再升一档热身（数/语/英各 1 道），全部独立答对直接开启总指挥官升级版！`
        : `你上次共有 <strong>${gatePlan.wrongCount}</strong> 道错题，现在独立答对 <strong>${gatePlan.pickedWrongCount} 道错题${gatePlan.hasPairedUpgrade ? ' + 1 道配套升级题' : ''}</strong>，靠自己实力开启总指挥官升级版！`;

    this.overlayEl.innerHTML = `
      <div class="rg-modal-card">
        <div class="rg-modal-head">
          <span class="zone-pill gold">👑 已通关关卡重开 · 解锁【总指挥官升级版】</span>
          <h2>${gem.icon} ${escapeHtml(stageCfg.title)} → ${escapeHtml(upgradeBank?.gemUpgradeName || `皇冠${gem.nameCn}`)}</h2>
          <p class="rg-head-sub">${escapeHtml(upgradeBank?.commanderTitle || '二周目高阶思维模式')} · 通关享<strong>双倍太阳能 (+50/题) + 皇冠宝石徽章</strong>！</p>
        </div>

        <div class="rg-channels-grid">
          <section class="rg-channel-card channel-parent">
            <div class="rg-ch-badge">通道 A · 家长同意直通车</div>
            <h3>🔐 爸爸妈妈批准直接重开</h3>
            <p>现场输入家长密码（或由爸爸妈妈在家长端手机重新选派本关发射），即可跳过热身门禁直接进入二周目升级版！</p>
            <button type="button" id="btn-rg-parent-approve" class="tool-btn rg-btn-parent">
              🔐 家长输密码同意开启
            </button>
          </section>

          <section class="rg-channel-card channel-child">
            <div class="rg-ch-badge gold">通道 B · 孩子自主破关挑战</div>
            <h3>⚔️ ${gatePlan.mode === 'perfect_warmup' ? '零错题学霸 · 3题升档热身' : '错题清零 + 升级挑战'}</h3>
            <p>${childDescHtml}</p>
            <div class="rg-preview-list">${previewHtml}</div>
            <button type="button" id="btn-rg-child-go" class="tool-btn primary-fire-btn rg-btn-child">
              🔥 接受挑战，自主破关！
            </button>
          </section>
        </div>

        <div class="rg-modal-foot">
          <span class="rg-no-reveal-tip">💡 自主破关期间仅允许开启思维脚手架提示，不直接展示标准答案哦！</span>
          <button type="button" id="btn-rg-cancel" class="tool-btn clear-btn">✕ 返回大都会地图</button>
        </div>
      </div>
    `;

    this.overlayEl.classList.remove('hidden');

    document.getElementById('btn-rg-parent-approve')?.addEventListener('click', () => {
      this.close();
      if (this.onParentApprove) this.onParentApprove();
    });
    document.getElementById('btn-rg-child-go')?.addEventListener('click', () => {
      this.close();
      if (this.onStartChildChallenge) this.onStartChildChallenge();
    });
    document.getElementById('btn-rg-cancel')?.addEventListener('click', () => {
      this.close();
      if (this.onCancel) this.onCancel();
    });
  }

  close() {
    this.overlayEl?.classList.add('hidden');
  }
}
