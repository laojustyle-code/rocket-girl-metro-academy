// ============================================================================
// parent-dashboard.js — 家长端 4 标签页全维度学情后台、逐题标准答案库与关卡开放中心
// ============================================================================

import { evaluatePlayAccess, getActiveAssignedStageId, getActiveAssignedStageIds, getLocalDateKey, evaluateHomeworkGate } from './config.js?v=v56';
import {
  formatDuration,
  formatStandardAnswer,
  computeLearningReport,
  computePresenceAndStudySummary,
  computeActivityReport
} from './analytics-manager.js?v=v68';
import { generateDeepSeekLearningAnalysis, recognizePassageWithDeepSeek, generateDictationHintsBatch } from './api-deepseek.js?v=v61';
import { CURRICULUM_STAGES, buildStageQuestList } from './curriculum-stages.js?v=v56';
import { getGemByStageId } from './episodes-story.js?v=v56';
import { buildDungeonRooms } from './engine-dungeon-map.js?v=v56';
import { loadStageUpgradeBank } from './engine-upgrade-mode.js?v=v56';
import { cleanQuestDisplayTitle } from './asset-manager.js?v=v59';
import { parseWordListFromOcrText } from './engine-daily-homework.js?v=v60';
import { preprocessPhotoForOcr } from './engine-writing-photo.js?v=v60';
import { uploadHomeworkMediaToCloudBase, deleteHomeworkMediaFiles, resolveHomeworkMediaUrl } from './cloudbase-bridge.js?v=v56';

const SUBJECT_CN = { math: '数学', cn: '语文', en: '英语' };

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getOptionLabelText(opt, idx) {
  if (opt && typeof opt === 'object') {
    const body = opt.label || opt.text || opt.cn || opt.en || opt.word || opt.value || opt.id || '';
    return String(body).trim();
  }
  return String(opt ?? '').trim();
}

function getOptionIdKey(opt, idx) {
  if (opt && typeof opt === 'object') {
    if (opt.id !== undefined) return String(opt.id);
    if (opt.value !== undefined) return String(opt.value);
    if (opt.label !== undefined) return String(opt.label);
  }
  return String(idx);
}

/**
 * 将孩子错答记录中的原始值（可能是选项 id/数字下标）翻译为家长一眼看懂的中文/原文描述
 */
function translateWrongAnswerText(rawAns, quest = {}) {
  const s = String(rawAns ?? '').trim();
  if (!s) return '（未填/空答）';
  const opts = Array.isArray(quest?.options) ? quest.options : [];
  if (opts.length > 0) {
    for (let i = 0; i < opts.length; i++) {
      const o = opts[i];
      const letter = String.fromCharCode(65 + i);
      const idKey = getOptionIdKey(o, i);
      const label = getOptionLabelText(o, i);
      if (s === idKey || s === String(i) || s.toUpperCase() === letter) {
        return label && label !== s ? `${letter}. ${label}` : s;
      }
    }
  }
  return s;
}

/**
 * 全题型原题全貌还原器：无论是数学计算/应用/表格/方向/小鸟30题、语文阅读/听写/古诗/写话，
 * 还是英语阅读/听力/拼写/选择，全部完整呈现题干、算式、短文与全部选项（并标绿正解、标红孩子错选）！
 */
function buildFullQuestStemHtml(quest = {}, subject = 'math', rec = null, { compact = false } = {}) {
  if (!quest || typeof quest !== 'object') return '';
  const blocks = [];

  // 1. 主干文字（按优先级去重收集）
  const mainTexts = [];
  const pushUnique = (val, prefix = '') => {
    const t = String(val ?? '').trim();
    if (!t) return;
    if (mainTexts.some((x) => x.includes(t) || t.includes(x))) return;
    mainTexts.push(prefix ? `${prefix}${t}` : t);
  };

  pushUnique(quest.storyPrompt);
  pushUnique(quest.scenarioCn);
  pushUnique(quest.promptCn);
  pushUnique(quest.questionText);
  pushUnique(quest.question);
  pushUnique(quest.promptEn);
  pushUnique(quest.displaySentence, '原句：');
  if (!quest.displaySentence) pushUnique(quest.ttsText, '听力原句：');
  if (!quest.displaySentence && !quest.ttsText) pushUnique(quest.iseText, '口语原句：');
  pushUnique(quest.requirements, '要求：');

  if (mainTexts.length > 0) {
    blocks.push(
      `<div class="pd-stem-main">${mainTexts.map((t) => `<p>${escapeHtml(t)}</p>`).join('')}</div>`
    );
  }

  // 2. 数学算式 / 乘法口诀 / 古诗正文 / 句子
  if (quest.expression) {
    blocks.push(`<div class="pd-stem-expr">📐 算式：<strong>${escapeHtml(quest.expression)}</strong></div>`);
  }
  if (quest.chant) {
    blocks.push(`<div class="pd-stem-expr">🎵 口诀：<strong>${escapeHtml(quest.chant)}</strong></div>`);
  }
  if (quest.sentence) {
    blocks.push(`<div class="pd-stem-expr">📝 原句：${escapeHtml(quest.sentence)}</div>`);
  }
  if (Array.isArray(quest.lines) && quest.lines.length > 0) {
    blocks.push(
      `<div class="pd-stem-quote">${quest.lines.map((ln) => `<div>${escapeHtml(ln)}</div>`).join('')}</div>`
    );
  }

  // 3. 汉字书写 / 听写词表 / 英语拼写词表
  if (quest.char) {
    blocks.push(
      `<div class="pd-stem-expr">✍️ 书写汉字：<strong>${escapeHtml(quest.char)}</strong>${
        quest.pinyin ? `（${escapeHtml(quest.pinyin)}）` : ''
      }${quest.word ? ` · 组词：${escapeHtml(quest.word)}` : ''}</div>`
    );
  }
  if (Array.isArray(quest.words) && quest.words.length > 0) {
    const wordList = quest.words
      .map((w) => (typeof w === 'string' ? w : `${w.word || ''}${w.cn || w.hint ? `(${w.cn || w.hint})` : ''}`))
      .filter(Boolean);
    if (wordList.length > 0) {
      blocks.push(
        `<div class="pd-stem-expr">📚 词语/拼写清单：${escapeHtml(wordList.join('、'))}</div>`
      );
    }
  }

  // 4. 填空项（fillBlanks）与小表格（tableRows）
  if (Array.isArray(quest.fillBlanks) && quest.fillBlanks.length > 0) {
    const blanksHtml = quest.fillBlanks
      .map(
        (b, i) =>
          `<div class="pd-stem-blank-line">(${i + 1}) ${escapeHtml(b.prefix || b.prompt || '')} <span class="pd-blank-slot">____</span> ${escapeHtml(b.suffix || '')}</div>`
      )
      .join('');
    blocks.push(`<div class="pd-stem-blanks">${blanksHtml}</div>`);
  }
  if (Array.isArray(quest.tableRows) && quest.tableRows.length > 0) {
    const trs = quest.tableRows
      .slice(0, 6)
      .map((row) => {
        if (Array.isArray(row)) {
          return `<tr>${row.map((c) => `<td>${escapeHtml(typeof c === 'object' ? (c?.text ?? c?.label ?? '?') : c)}</td>`).join('')}</tr>`;
        }
        if (row && typeof row === 'object') {
          return `<tr><td>${escapeHtml(row.item || row.name || row.label || '')}</td><td>${escapeHtml(row.price ?? row.a ?? '')}</td><td>${escapeHtml(row.pay ?? row.b ?? '')}</td><td>${escapeHtml(row.change ?? row.c ?? '?')}</td></tr>`;
        }
        return '';
      })
      .join('');
    if (trs) blocks.push(`<table class="pd-mini-table"><tbody>${trs}</tbody></table>`);
  }

  // 5. 阅读短文（中/英）+ 多小题
  const passageTxt = String(quest.passage || quest.passageEn || quest.article || '').trim();
  if (passageTxt) {
    if (compact || passageTxt.length > 150) {
      blocks.push(
        `<details class="pd-passage-box"><summary>📖 查看原阅读短文（共 ${passageTxt.length} 字）</summary><div class="pd-passage-body">${escapeHtml(passageTxt)}</div></details>`
      );
    } else {
      blocks.push(`<div class="pd-passage-inline">📖 短文：${escapeHtml(passageTxt)}</div>`);
    }
  }
  if (Array.isArray(quest.questions) && quest.questions.length > 0) {
    const qsHtml = quest.questions
      .slice(0, 6)
      .map((sq, si) => {
        const sqText = sq.q || sq.question || sq.prompt || sq.promptCn || sq.promptEn || '';
        const sqOpts = Array.isArray(sq.options)
          ? sq.options.map((o, oi) => `${String.fromCharCode(65 + oi)}. ${getOptionLabelText(o, oi)}`).join('  ')
          : '';
        return `<div class="pd-subq-item"><strong>(${si + 1})</strong> ${escapeHtml(sqText)}${
          sqOpts ? `<div class="pd-subq-opts">${escapeHtml(sqOpts)}</div>` : ''
        }</div>`;
      })
      .join('');
    blocks.push(`<div class="pd-subq-list">${qsHtml}</div>`);
  }

  // 6. 选择题完整选项（自动标绿正确答案、标红孩子错选过的选项！）
  if (Array.isArray(quest.options) && quest.options.length > 0) {
    const wrongSet = new Set(
      (rec && Array.isArray(rec.wrongHistory) ? rec.wrongHistory : []).map((h) => String(h.answer ?? '').trim())
    );
    const ansVal = quest.answer !== undefined ? String(quest.answer) : quest.answerIndex !== undefined ? String(quest.answerIndex) : '';
    const optsHtml = quest.options
      .map((opt, idx) => {
        const letter = String.fromCharCode(65 + idx);
        const label = getOptionLabelText(opt, idx);
        const idKey = getOptionIdKey(opt, idx);
        const isCorrect = Boolean(
          (opt && typeof opt === 'object' && opt.correct === true) ||
          (ansVal !== '' && (ansVal === idKey || ansVal === String(idx) || ansVal === label))
        );
        const isPickedWrong =
          !isCorrect &&
          (wrongSet.has(idKey) || wrongSet.has(label) || wrongSet.has(String(idx)) || wrongSet.has(letter));
        return `<span class="pd-opt-chip ${isCorrect ? 'is-right' : ''} ${isPickedWrong ? 'is-wrong' : ''}">
          <strong>${letter}.</strong> ${escapeHtml(label)}${isCorrect ? ' ✅' : isPickedWrong ? ' ❌曾误选' : ''}
        </span>`;
      })
      .join('');
    blocks.push(`<div class="pd-opts-row">${optsHtml}</div>`);
  }

  // 7. 题目原附注 / 抓坑关键点
  if (quest.note && !compact) {
    blocks.push(`<div class="pd-stem-note">💡 题干提示：${escapeHtml(quest.note)}</div>`);
  }
  if (quest.trapWord) {
    blocks.push(`<div class="pd-stem-note">🔍 本题必抓陷阱词：<strong>「${escapeHtml(quest.trapWord)}」</strong></div>`);
  }

  if (blocks.length === 0) {
    const fallbackTitle = cleanQuestDisplayTitle(quest.title || quest.id || '', subject === 'en');
    return `<div class="pd-stem-main"><p>${escapeHtml(fallbackTitle)}</p></div>`;
  }
  return blocks.join('');
}

/**
 * 完整呈现「孩子是如何错的」（历次错答明细 + 行为时间线胶囊流 + 关联问导师/语音说题原话）
 */
function buildWrongDetailProcessHtml(rec, quest = {}, tutorLogs = []) {
  const wrongHist = rec && Array.isArray(rec.wrongHistory) ? rec.wrongHistory : [];
  const evs = rec && Array.isArray(rec.events) ? rec.events : [];
  const relatedLogs = (Array.isArray(tutorLogs) ? tutorLogs : []).filter(
    (l) => l && l.questId && quest.id && l.questId === quest.id && l.userText
  );

  const fmtTime = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };

  let wrongStepsHtml = '';
  if (wrongHist.length > 0) {
    wrongStepsHtml = `
      <div class="pd-wrong-steps-list">
        ${wrongHist
          .map((h, idx) => {
            const readable = translateWrongAnswerText(h.answer, quest);
            const tStr = fmtTime(h.at);
            return `<div class="pd-wrong-step-item">
              <span class="pd-ws-idx">第 ${idx + 1} 次错答</span>
              <strong class="pd-ws-val">${escapeHtml(readable)}</strong>
              ${tStr ? `<small class="pd-ws-time">${escapeHtml(tStr)}</small>` : ''}
            </div>`;
          })
          .join('')}
      </div>
    `;
  } else if (rec && rec.wrongCount > 0) {
    wrongStepsHtml = `<div class="pd-wrong-step-item">共记录错答 <strong>${rec.wrongCount}</strong> 次（当时未上报具体输入值）</div>`;
  } else {
    wrongStepsHtml = `<div class="pd-wrong-empty">暂无错答记录</div>`;
  }

  const evLabel = {
    enter: '进题',
    first_input: '首思落笔',
    wrong: '❌错答',
    hint: '💡看提示',
    reveal: '👀看答案',
    tutor: '💬问导师',
    tutor_full: '👨‍👦爸爸全讲',
    tutor_early: '⚡15秒内点爸爸',
    skip: '⏭切走',
    solve: '✅过关'
  };
  const timelineChipsHtml =
    evs.length > 0
      ? `
        <div class="pd-tl-flow">
          <div class="pd-tl-flow-label">🕒 做题完整过程轨迹（共 ${evs.length} 步）：</div>
          <div class="pd-tl-chips">
            ${evs
              .map((ev) => {
                const isBad = ev.t === 'wrong' || ev.t === 'reveal' || ev.t === 'skip';
                const isGood = ev.t === 'solve';
                const valTxt = ev.v ? `：${translateWrongAnswerText(ev.v, quest)}` : '';
                return `<span class="pd-tl-chip ${isBad ? 'is-bad' : isGood ? 'is-good' : ''}">
                  <em>+${Number(ev.d || 0)}s</em> ${evLabel[ev.t] || escapeHtml(ev.t)}${escapeHtml(valTxt)}
                </span>`;
              })
              .join('<span class="pd-tl-arrow">→</span>')}
          </div>
        </div>
      `
      : '';

  const voiceOrTutorHtml =
    relatedLogs.length > 0
      ? `
        <div class="pd-related-logs">
          ${relatedLogs
            .slice(0, 3)
            .map((lg) => {
              const isVoice = lg.kind === 'bird_voice_explain' || lg.personaId === 'bird_voice_explain';
              return `<div class="pd-rel-log-item">
                <span class="zone-pill ${isVoice ? 'gold' : ''}">${isVoice ? '🎙️ 孩子语音讲思路' : '💬 孩子向导师提问'}</span>
                <p>“${escapeHtml(lg.userText)}”</p>
                ${lg.reply ? `<small>🤖 回复：${escapeHtml(lg.reply)}</small>` : ''}
              </div>`;
            })
            .join('')}
        </div>
      `
      : '';

  return `${wrongStepsHtml}${timelineChipsHtml}${voiceOrTutorHtml}`;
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
    onToggleWordMastered,
    onHomeworkAction,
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
    this.onToggleWordMastered = onToggleWordMastered || null;
    this.onHomeworkAction = onHomeworkAction || null;
    this.fetchAllSources = fetchAllSources;
    this.getSourceCache = getSourceCache;
    this.onToast = onToast;

    this.activeTab = 'launch';
    this.filterStage = 'all';
    this.filterSubject = 'all';
    this.filterOnlyWrong = true;
    this.detailsViewMode = 'wrong_cards'; // 'wrong_cards' | 'table'
    this.filterKeyword = '';
    this.aiReportText = '';
    this.aiLoading = false;
    this.catalogCache = [];
    this.lastSyncState = 'idle'; // 'idle' | 'syncing' | 'cloud_ok' | 'local_ok' | 'error'
    this.lastSyncError = '';
    this.selectedStageId = '';
    this.selectedStageIds = [];
    this.pagerOrder = ['launch', 'homework', 'overview', 'catalog', 'practice', 'details', 'basic', 'advanced'];
    this.pagerScrollTimer = null;
    this.catalogStageId = 'stage1';
    this.catalogMode = 'normal'; // 'normal' | 'upgrade'
    this.catalogSubject = 'all'; // 'all' | 'math' | 'cn' | 'en'
    this.catalogGroupBy = 'room'; // 'room' | 'subject'
    this.catalogUpgradeCache = {};
    this.practiceStageId = 'stage1';
    this.practiceMode = 'normal';
    this.practiceQuestId = '';
    this.practiceNonce = 1;
    this.practiceMounted = false;
    this.practiceExpanded = false;
    this.hwDraftWords = [];
    this.hwDraftDictTitle = '今日复习词语听写';
    this.hwDraftGroupSize = 12;
    this.hwDraftAutoHints = true;
    this.hwDraftBusy = false;
    this.hwDraftStatus = '';
    this.hwAudioFile = null;
    this.hwAudioTitle = '';
    this.hwAudioRepeats = 3;
    this.hwAudioStatus = '';
    this.hwAudioBusy = false;
    this.hwWrFile = null;
    this.hwWrTitle = '今日看图写话';
    this.hwWrPrompt = '';
    this.hwWrWords = '';
    this.hwWrMinChars = 30;
    this.hwWrBusy = false;
    this.hwWrStatus = '';
    this.activityDateFilter = 'today'; // 'today' | '7d' | 'all'
    this.activityCatFilter = 'all'; // 'all' | 'study' | 'nav' | 'tutor' | 'fun'
    this.activityShowAll = false;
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
    else if (this.activeTab === 'homework') this.renderHomeworkTab();
    else if (this.activeTab === 'overview') this.renderOverviewTab();
    else if (this.activeTab === 'catalog') this.renderCatalogTab();
    else if (this.activeTab === 'practice') this.renderPracticeTab();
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

      // 防止明细大表格横向拖拽或沙盒 iframe 内交互时触发外层翻页
      track.addEventListener(
        'touchstart',
        (ev) => {
          if (ev.target && ev.target.closest && (ev.target.closest('.parent-table-wrap') || ev.target.closest('.pp-practice-stage-wrap') || ev.target.closest('.pc-stage-strip'))) {
            ev.stopPropagation();
          }
        },
        { passive: true }
      );
      track.addEventListener(
        'touchmove',
        (ev) => {
          if (ev.target && ev.target.closest && (ev.target.closest('.parent-table-wrap') || ev.target.closest('.pp-practice-stage-wrap') || ev.target.closest('.pc-stage-strip'))) {
            ev.stopPropagation();
          }
        },
        { passive: true }
      );
    }
  }

  syncTabUI({ skipScroll = false, smooth = false } = {}) {
    document.querySelectorAll('[data-parent-tab]').forEach((btn) => {
      const isAct = btn.getAttribute('data-parent-tab') === this.activeTab;
      btn.classList.toggle('active', isAct);
      if (isAct && typeof btn.scrollIntoView === 'function') {
        try {
          btn.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', inline: 'center', block: 'nearest' });
        } catch (_e) {}
      }
    });
    const track = this.getPagerTrack();
    if (track) {
      if (!skipScroll) this.scrollToTab(this.activeTab, smooth);
      this.updatePagerIndicators();
      return;
    }
    ['launch', 'homework', 'overview', 'catalog', 'practice', 'details', 'stages', 'basic', 'advanced', 'settings'].forEach((t) => {
      const pane = document.getElementById(`parent-pane-${t}`);
      if (pane) pane.classList.toggle('hidden', this.activeTab !== t);
    });
  }

  async open(defaultTab = 'launch') {
    this.activeTab = defaultTab;
    this.syncTabUI({ skipScroll: false, smooth: false });
    this.renderPlayGateBanner();
    this.renderHomeworkTab();
    await this.ensureCatalogLoaded();
    this.renderOverviewTab();
    this.renderCatalogTab();
    if (this.activeTab === 'practice') this.renderPracticeTab();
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
    const assignedStageIds = getActiveAssignedStageIds(s);
    const assignedStageId = assignedStageIds[0];
    const assignedSet = new Set(assignedStageIds);
    const recommendedStageId = this.getRecommendedStageId(s, prog);

    if (!Array.isArray(this.selectedStageIds) || this.selectedStageIds.length === 0) {
      this.selectedStageIds = status.allowed ? [...assignedStageIds] : [recommendedStageId];
    } else {
      const validIds = this.selectedStageIds.filter((id) => CURRICULUM_STAGES.some((st) => st.id === id));
      this.selectedStageIds = validIds.length > 0 ? validIds : [recommendedStageId];
    }
    this.selectedStageId = this.selectedStageIds[0];
    const selectedSet = new Set(this.selectedStageIds);
    const selectedObjs = this.selectedStageIds
      .map((id) => CURRICULUM_STAGES.find((st) => st.id === id))
      .filter(Boolean);

    const selectedObj = selectedObjs[0] || CURRICULUM_STAGES[0];
    const selectedGem = getGemByStageId(selectedObj.id);
    const selectedDoneCnt = (completedMap[selectedObj.id] || []).length;
    const selectedIsCleared = clearedSet.has(selectedObj.id);
    const isSelectedCurrentlyOpen =
      status.allowed &&
      selectedObjs.length === assignedStageIds.length &&
      selectedObjs.every((st) => assignedSet.has(st.id));
    const durLabel = draftDur > 0 ? `限时 ${draftDur} 分钟` : '不限时长';

    if (isPagerMode) {
      const fmtClockShort = (ts) => {
        const n = Number(ts || 0);
        if (!n) return '暂无';
        const d = new Date(n);
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const dd = String(d.getDate()).padStart(2, '0');
        const hh = String(d.getHours()).padStart(2, '0');
        const mi = String(d.getMinutes()).padStart(2, '0');
        return `${mm}-${dd} ${hh}:${mi}`;
      };

      const stageCardsHtml = CURRICULUM_STAGES.map((st, idx) => {
        const gem = getGemByStageId(st.id);
        const doneCnt = (completedMap[st.id] || []).length;
        const totalCnt = st.items.length;
        const isCleared = clearedSet.has(st.id);
        const isCrown = Number(masteryMap[st.id] || 0) >= 2;
        const isSelected = selectedSet.has(st.id);
        const isNowOpen = status.allowed && assignedSet.has(st.id);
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
            aria-pressed="${isSelected ? 'true' : 'false'}"
          >
            <div class="pl-sc-top">
              <span class="pl-sc-gem">${isSelected ? '☑️' : '⬜'} ${gem.icon} ${escapeHtml(gem.nameCn)}</span>
              <span class="pl-sc-badge">${badge}</span>
            </div>
            <div class="pl-sc-title">${idx + 1}. ${escapeHtml(st.title)}</div>
          </button>
        `;
      }).join('');

      const dev = this.getDeviceStatus ? this.getDeviceStatus() : { isCloudConfigured: false, syncChannel: '', studentLastSeenAt: 0, dbReadBlocked: false };
      const presence = computePresenceAndStudySummary({
        progress: prog,
        analytics: this.getAnalytics ? this.getAnalytics() : {},
        studentLastSeenAt: dev.studentLastSeenAt
      });
      const agoSec = presence.latestSeenAt > 0 ? Math.max(0, Math.round((Date.now() - presence.latestSeenAt) / 1000)) : 9999;
      const isTabletOnline = presence.isOnline;
      const onlineLabel = !isTabletOnline
        ? presence.latestSeenAt > 0
          ? `⚪ 离线（${fmtClockShort(presence.latestSeenAt)}）`
          : '⚪ 等待平板连线'
        : agoSec <= 20
        ? '🟢 正在登录使用中（刚刚）'
        : `🟢 正在登录使用中（${agoSec}秒前）`;
      const loginInfoStr = presence.lastLoginAt > 0 ? fmtClockShort(presence.lastLoginAt) : '暂无记录';
      const studyRangeStr =
        presence.todayFirstAnswerAt > 0
          ? `${fmtClockShort(presence.todayFirstAnswerAt).slice(6)}–${fmtClockShort(presence.todayLastAnswerAt).slice(6)}（累计 ${formatDuration(presence.todayStudySec)}）`
          : `今日做题 ${formatDuration(presence.todayStudySec)}`;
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
          </div>
          <div class="pl-presence-mini">
            <span>🕒 最近登录：<strong>${escapeHtml(loginInfoStr)}</strong></span>
            <span>⏱️ ${escapeHtml(studyRangeStr)}</span>
            ${presence.livePage && presence.livePage.label ? `<span>📍 当前：<strong>${escapeHtml(presence.livePage.label)}</strong></span>` : ''}
          </div>
          ${costTipHtml}`
        : `<div class="pl-device-line local">
            <span>💻 本地模式</span>
            <span class="pl-dev-badge ${isTabletOnline ? 'is-live' : ''}">${onlineLabel}</span>
          </div>
          <div class="pl-presence-mini">
            <span>🕒 最近登录：<strong>${escapeHtml(loginInfoStr)}</strong></span>
            <span>⏱️ ${escapeHtml(studyRangeStr)}</span>
            ${presence.livePage && presence.livePage.label ? `<span>📍 当前：<strong>${escapeHtml(presence.livePage.label)}</strong></span>` : ''}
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

      const hwGate = evaluateHomeworkGate(s, prog);
      const hwEnabled = Boolean(s.dailyHomework && s.dailyHomework.gateEnabled === true);
      const todayKey = getLocalDateKey();
      const isParentHwConfirmed = s.homeworkParentConfirmedDate === todayKey;
      const hwCardHtml = hwEnabled
        ? `
          <div class="pl-hw-gate-card ${hwGate.cleared ? 'is-ok' : 'is-pending'}">
            <div class="pl-hw-top">
              <div>
                <strong>${hwGate.cleared ? '✅ 今日学校作业已过关' : '📋 今日学校作业待完成（门禁已开启）'}</strong>
                <small>${
                  isParentHwConfirmed
                    ? '家长已手动确认今日作业已完成'
                    : hwGate.total > 0
                    ? `平台作业进度：${hwGate.doneCount} / ${hwGate.total} 项`
                    : '今日未布置平台作业，请线下完成后点此确认放行'
                }</small>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end;">
                <button type="button" id="btn-pl-disable-hw-gate" class="pg-mini-btn">🔕 关门禁</button>
                <button type="button" id="btn-pl-open-hw-tab" class="pg-mini-btn">管理 →</button>
              </div>
            </div>
            <button type="button" id="btn-pl-confirm-hw" class="pl-hw-confirm-btn ${isParentHwConfirmed ? 'is-confirmed' : ''}">
              ${isParentHwConfirmed ? '✅ 已确认今日作业完成 / 跳过（点此撤销）' : '✅ 确认今日作业已完成 / 跳过（放行主线）'}
            </button>
          </div>
        `
        : `
          <div class="pl-hw-gate-card is-disabled">
            <div class="pl-hw-top">
              <div style="min-width:0;flex:1;">
                <strong>📋 学校作业门禁：已关闭（默认）</strong>
                <small>打开学生端直接接着上次题目做</small>
              </div>
              <button type="button" id="btn-pl-open-hw-tab" class="pg-mini-btn" style="white-space:nowrap;flex-shrink:0;">开启 / 布置 →</button>
            </div>
          </div>
        `;

      host.innerHTML = `
        <div class="pl-ultra-simple">
          ${deviceBannerHtml}
          ${hwCardHtml}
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

          <div class="pl-multi-head">
            <div class="pl-section-label">第一步：勾选要放行的单元（可多选，已选 ${selectedObjs.length} 关）</div>
            <div class="pl-multi-btns">
              <button type="button" id="btn-pl-select-all-uncleared" class="pg-mini-btn">全选未通关</button>
              <button type="button" id="btn-pl-select-rec" class="pg-mini-btn">只选推荐</button>
            </div>
          </div>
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
                ? `🔥 一键解冻并放行 ${selectedObjs.length} 关 ·【${selectedObjs.map((st) => getGemByStageId(st.id).icon + st.shortTag).join(' + ')}】`
                : isSelectedCurrentlyOpen
                ? `📡 已放行 ${selectedObjs.length} 关（${selectedObjs.map((st) => st.shortTag).join(' / ')}）· 再推一次指令`
                : selectedObjs.length > 1
                ? `🚀 同时远程放行 ${selectedObjs.length} 个单元 ·【${selectedObjs.map((st) => getGemByStageId(st.id).icon + st.shortTag).join(' + ')}】`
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
                ? '❄️ 游戏主线已紧急冻结中（不影响今日作业 · 再点刷新）'
                : '❄️ 一键冻结游戏（仅锁主线，不影响今日作业）'
            }
          </button>

          ${syncHtml}
          <div class="pg-bird-free-card">
            <div class="pg-bird-free-info">
              <strong>🐦 愤怒小鸟 · 数学应用题彩蛋（免锁常开 · 已破案 ${(Array.isArray(completedMap.bird_rescue) ? completedMap.bird_rescue.length : 0)}/30 题）</strong>
              <span>无需单独解锁：孩子在首页左上角或大都会地图左下角，直接点击「🐦 愤怒小鸟彩蛋 ▶」即可进入（先做 2 道必考数学应用题再拉弹弓，做完可听《唐宋好声音》）。</span>
            </div>
            <a class="pg-bird-free-btn" href="index.html?sandbox=parent&bird=1" target="_blank" rel="noopener noreferrer">🎮 家长试玩小鸟世界 ▶</a>
          </div>
          <a href="index.html?role=student" class="pl-same-device-link">同机临时体验：切换本机学生端 →</a>
        </div>
      `;

      const launchStages = async (stageIds, isRepush = false) => {
        const cleanIds = [...new Set((Array.isArray(stageIds) ? stageIds : [stageIds]).filter((id) => CURRICULUM_STAGES.some((st) => st.id === id)))];
        const targetIds = cleanIds.length > 0 ? cleanIds : ['stage1'];
        const firstClearedId = targetIds.find((id) => clearedSet.has(id)) || '';
        const namesStr = targetIds
          .map((id) => {
            const st = CURRICULUM_STAGES.find((x) => x.id === id);
            const g = getGemByStageId(id);
            return `${g.icon}${st ? st.shortTag : id}`;
          })
          .join(' + ');
        const curHwGate = evaluateHomeworkGate(this.getSettings(), this.getProgress ? this.getProgress() : {});
        const hwHintSuffix = curHwGate.cleared
          ? ''
          : '（孩子需先完成今日作业或由您点上方「确认今日作业已完成」即可进主线）';
        await this.runSaveWithSyncFeedback(
          {
            playAllowed: true,
            gameFrozen: false,
            frozenAt: 0,
            unlockedStages: targetIds,
            missionTargetStageIds: targetIds,
            replayApprovedStageId: firstClearedId,
            missionAuthToken: `mission_${Date.now()}`,
            missionOrderNote: curNote,
            missionDurationMin: draftDur,
            missionGrantedAt: Date.now()
          },
          (isRepush
            ? `☁️ 已再次通知孩子平板解锁【${namesStr}】，4 秒内自动生效！`
            : `🚀 已同时远程放行 ${targetIds.length} 个单元！【${namesStr}】`) + hwHintSuffix
        );
      };

      host.querySelectorAll('[data-pl-select-stage]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const sid = btn.getAttribute('data-pl-select-stage') || 'stage1';
          const cur = Array.isArray(this.selectedStageIds) ? [...this.selectedStageIds] : [];
          const idx = cur.indexOf(sid);
          if (idx >= 0) {
            if (cur.length === 1) {
              this.onToast?.('至少保留 1 个放行单元哦！');
              return;
            }
            cur.splice(idx, 1);
          } else {
            cur.push(sid);
          }
          this.selectedStageIds = cur;
          this.selectedStageId = cur[0];
          this.renderPlayGateBanner();
        });
      });

      document.getElementById('btn-pl-select-all-uncleared')?.addEventListener('click', () => {
        const uncleared = CURRICULUM_STAGES.filter((st) => !clearedSet.has(st.id)).map((st) => st.id);
        this.selectedStageIds = uncleared.length > 0 ? uncleared : [recommendedStageId];
        this.selectedStageId = this.selectedStageIds[0];
        this.renderPlayGateBanner();
      });

      document.getElementById('btn-pl-select-rec')?.addEventListener('click', () => {
        this.selectedStageIds = [recommendedStageId];
        this.selectedStageId = recommendedStageId;
        this.renderPlayGateBanner();
      });

      document.getElementById('btn-pl-fire-launch')?.addEventListener('click', async () => {
        await launchStages(this.selectedStageIds, isSelectedCurrentlyOpen);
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

      document.getElementById('btn-pl-open-hw-tab')?.addEventListener('click', () => {
        this.activateTab('homework', { fromScroll: false, smooth: true });
      });

      document.getElementById('btn-pl-disable-hw-gate')?.addEventListener('click', async () => {
        const curHw = this.getSettings().dailyHomework || { date: '', updatedAt: 0, items: [] };
        await this.runSaveWithSyncFeedback(
          {
            dailyHomework: {
              date: String(curHw.date || ''),
              updatedAt: Date.now(),
              items: Array.isArray(curHw.items) ? curHw.items : [],
              gateEnabled: false
            }
          },
          '🔕 已关闭今日学校作业门禁，孩子可直接接着上次题目闯关！'
        );
      });

      document.getElementById('btn-pl-confirm-hw')?.addEventListener('click', async () => {
        const curToday = getLocalDateKey();
        const currentlyOk = this.getSettings().homeworkParentConfirmedDate === curToday;
        await this.runSaveWithSyncFeedback(
          { homeworkParentConfirmedDate: currentlyOk ? '' : curToday },
          currentlyOk ? '已撤销今日作业确认，孩子需先完成作业才能进入主线。' : '✅ 已确认今日学校作业完成，孩子平板已放行主线！'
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

        <div class="pg-bird-free-card">
          <div class="pg-bird-free-info">
            <strong>🐦 愤怒小鸟 · 数学应用题彩蛋（免锁常开 · 已破案 ${(Array.isArray(completedMap.bird_rescue) ? completedMap.bird_rescue.length : 0)}/30 题）</strong>
            <span>无需单独解锁：孩子在首页左上角或大都会地图左下角，直接点击「🐦 愤怒小鸟彩蛋 ▶」即可进入（先做 2 道必考数学应用题再拉弹弓，做完可听《唐宋好声音》）。</span>
          </div>
          <a class="pg-bird-free-btn" href="index.html?sandbox=parent&bird=1" target="_blank" rel="noopener noreferrer">🎮 家长试玩小鸟世界 ▶</a>
        </div>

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
    const seenIds = new Set();
    for (const st of CURRICULUM_STAGES) {
      const list = buildStageQuestList(st, cache);
      list.forEach((q, idx) => {
        if (q?.id) seenIds.add(q.id);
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

    // 同步载入二周目升级题库，确保升级关错题在家长端也能显示完整原题！
    for (const st of CURRICULUM_STAGES) {
      try {
        const upBank = await loadStageUpgradeBank(st.id);
        const upQuests = Array.isArray(upBank?.quests) ? upBank.quests : [];
        upQuests.forEach((q, idx) => {
          if (!q?.id || seenIds.has(q.id)) return;
          seenIds.add(q.id);
          catalog.push({
            stageId: st.id,
            stageTag: `${st.shortTag}·升级`,
            stageTitle: `${st.title}（高阶升级）`,
            indexInStage: idx + 1,
            subject: q._subject || q.subject || 'math',
            quest: q,
            stdAnswer: formatStandardAnswer(q)
          });
        });
      } catch (_e) {}
    }

    // 同步载入《小鸟世界》30 道八大必考应用题原卷真题！
    try {
      const resp = await fetch('data/bird_rescue_math_30.json?v=v58');
      if (resp.ok) {
        const birdPack = await resp.json();
        const birdQuests = Array.isArray(birdPack?.quests) ? birdPack.quests : [];
        birdQuests.forEach((q, idx) => {
          if (!q?.id || seenIds.has(q.id)) return;
          seenIds.add(q.id);
          catalog.push({
            stageId: 'bird_rescue',
            stageTag: '🐦小鸟世界',
            stageTitle: '八大必考应用题30题（原卷版）',
            indexInStage: idx + 1,
            subject: 'math',
            quest: q,
            stdAnswer: {
              shortAnswer: `${q.answer}${q.unit || ''}`,
              explanation: `${q.trapExplain || ''} ${q.hint ? `思路：${q.hint}` : ''}`.trim()
            }
          });
        });
      }
    } catch (_e) {}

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

    const tutorLogsAll = Array.isArray(analytics.tutorLogs) ? analytics.tutorLogs : [];
    const weakHtml =
      report.weakQuests.length === 0
        ? '<div style="color:#b9f6ca;font-size:0.86rem;padding:8px 0;">目前还没有高频错题或超长耗时题，表现很棒！</div>'
        : report.weakQuests
            .map(
              (w) => `
            <article class="pd-weak-full-card">
              <div class="pd-wf-head">
                <div>
                  <span class="zone-pill">${escapeHtml(w.stageTag)}·${SUBJECT_CN[w.subject] || ''}</span>
                  <strong style="margin-left:6px;color:#fff;">${escapeHtml(cleanQuestDisplayTitle(w.quest.title || w.quest.char || w.quest.id, w.subject === 'en'))}</strong>
                </div>
                <div class="pd-wf-meta">
                  <span style="color:#ff8a9d;font-weight:900;">错 ${w.rec.wrongCount} 次 · ${formatDuration(w.rec.totalTimeSec)}</span>
                  ${w.rec.revealedAnswer ? '<span class="zone-pill gold">已看答案</span>' : w.rec.usedHint ? '<span class="zone-pill">已看提示</span>' : ''}
                  <button type="button" class="pd-jump-wrong-btn" data-jump-wrong-id="${escapeHtml(w.quest.id)}">🔍 错题本精看 ▶</button>
                </div>
              </div>
              <div class="pd-wf-stem">
                <div class="pd-section-tag">📄 原题内容</div>
                ${buildFullQuestStemHtml(w.quest, w.subject, w.rec, { compact: true })}
              </div>
              <div class="pd-wf-wrong">
                <div class="pd-section-tag is-danger">❌ 孩子如何错的</div>
                ${buildWrongDetailProcessHtml(w.rec, w.quest, tutorLogsAll)}
              </div>
              <div class="pd-wf-ans">
                <span>✅ 标准答案：<strong>${escapeHtml(w.stdAnswer.shortAnswer)}</strong></span>
                ${w.stdAnswer.explanation ? `<small>（${escapeHtml(w.stdAnswer.explanation)}）</small>` : ''}
              </div>
            </article>`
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

    const devStatus = this.getDeviceStatus ? this.getDeviceStatus() : { studentLastSeenAt: 0 };
    const presence = computePresenceAndStudySummary({
      progress: this.getProgress ? this.getProgress() : {},
      analytics: this.getAnalytics ? this.getAnalytics() : {},
      studentLastSeenAt: devStatus.studentLastSeenAt
    });
    const fmtFullTime = (ts) => {
      const n = Number(ts || 0);
      if (!n) return '暂无';
      const d = new Date(n);
      const y = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');
      const hh = String(d.getHours()).padStart(2, '0');
      const mi = String(d.getMinutes()).padStart(2, '0');
      const ss = String(d.getSeconds()).padStart(2, '0');
      return `${y}-${mm}-${dd} ${hh}:${mi}:${ss}`;
    };
    const fmtHm = (ts) => {
      const n = Number(ts || 0);
      if (!n) return '--:--';
      const d = new Date(n);
      return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    };
    const sessionRowsHtml = presence.recentSessions.length === 0
      ? `<div style="color:#90caf9;font-size:0.84rem;">孩子下次打开学生端后，这里会精确记录每次登录时间、最后活跃与做题起止时间。</div>`
      : `<div class="parent-table-wrap"><table class="parent-detail-table"><thead><tr><th>登录时间</th><th>最后活跃</th><th>做题时间段</th><th>答题数</th><th>关卡</th></tr></thead><tbody>${presence.recentSessions
          .map((se) => {
            const stObj = CURRICULUM_STAGES.find((x) => x.id === se.stageId);
            const range = se.firstAnswerAt > 0 ? `${fmtHm(se.firstAnswerAt)}–${fmtHm(se.lastAnswerAt)}` : '暂未作答';
            return `<tr><td>${escapeHtml(fmtFullTime(se.loginAt))}</td><td>${escapeHtml(fmtFullTime(se.lastActiveAt))}</td><td>${escapeHtml(range)}</td><td>${se.answeredCount}</td><td>${escapeHtml(stObj ? stObj.shortTag : se.stageId || '-')}</td></tr>`;
          })
          .join('')}</tbody></table></div>`;

    const mailboxHtml = presence.mailboxEntries.length === 0
      ? `<div style="color:#90caf9;font-size:0.84rem;">暂无新来信。孩子通关优异向 Roxy 许愿，或点右下角爸爸头像「💬 跟爸爸说闲话」后，原话会第一时间出现在这里并同步发往 547815581@qq.com。</div>`
      : `<div class="parent-mailbox-list">${presence.mailboxEntries
          .slice(0, 20)
          .map((m) => {
            const isWish = m.kind === 'wish' || m.personaId === 'roxy_wish';
            const mailBadge =
              m.mailStatus === 'sent'
                ? '<span class="zone-pill" style="border-color:#00e676;color:#b9f6ca;">📧 已发邮箱</span>'
                : m.mailStatus === 'pending'
                ? '<span class="zone-pill gold">⏳ 待填授权码发信</span>'
                : '<span class="zone-pill">💾 已存信箱</span>';
            return `
              <article class="parent-mail-card ${isWish ? 'is-wish' : 'is-chat'}">
                <div class="pmc-head">
                  <div>
                    <span class="zone-pill ${isWish ? 'gold' : ''}">${isWish ? '🌟 Roxy 许愿' : '💬 爸爸悄悄话'}</span>
                    <strong style="margin-left:6px;color:#fff;">${escapeHtml(m.stageTag || '')} ${escapeHtml(m.questTitle || '')}</strong>
                  </div>
                  <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                    ${mailBadge}
                    <small style="color:#9fc5f8;">${escapeHtml(m.createdAt ? fmtFullTime(Date.parse(m.createdAt)).slice(0, 16) : '')}</small>
                  </div>
                </div>
                <blockquote class="pmc-body">${escapeHtml(m.userText || '')}</blockquote>
              </article>`;
          })
          .join('')}</div>`;

    const activityDateFilter = this.activityDateFilter || 'today';
    const activityCatFilter = this.activityCatFilter || 'all';
    const activityReport = computeActivityReport(this.getProgress ? this.getProgress() : {}, {
      dateFilter: activityDateFilter
    });
    const catLabelMap = {
      all: '全部',
      study: '📐 答题学习',
      nav: '🔀 页面跳转',
      tutor: '👨 爸爸与许愿',
      fun: '🎮 彩蛋与娱乐'
    };
    const catClassMap = {
      study: 'is-study',
      fun: 'is-fun',
      tutor: 'is-tutor',
      nav: 'is-nav',
      system: 'is-system'
    };
    const pageRowsHtml = activityReport.pageRows.length === 0
      ? `<div style="color:#90caf9;font-size:0.84rem;padding:6px 0;">当前时间范围内暂无页面停留记录。孩子打开学生端切换页面、听歌或做题后，这里会自动汇总每个页面的停留时间与访问次数。</div>`
      : `<div class="pa-bars-list">${activityReport.pageRows
          .map(
            (r) => `
          <div class="pa-bar-row">
            <div class="pa-bar-meta">
              <strong class="pa-bar-label">${escapeHtml(r.label)}</strong>
              <span class="pa-bar-nums">${escapeHtml(formatDuration(r.sec))} · ${r.pct}% · ${r.visits}次</span>
            </div>
            <div class="pa-bar-track">
              <div class="pa-bar-fill ${catClassMap[r.cat] || 'is-nav'}" style="width:${Math.max(r.sec > 0 ? 4 : 2, r.pct)}%"></div>
            </div>
          </div>`
          )
          .join('')}</div>`;

    const filteredActions = activityReport.actionLog.filter((item) => {
      if (activityCatFilter === 'all') return true;
      if (activityCatFilter === 'nav') return item.cat === 'nav' || item.cat === 'system';
      return item.cat === activityCatFilter;
    });
    const visibleActions = this.activityShowAll ? filteredActions : filteredActions.slice(0, 40);
    const actionRowsHtml = filteredActions.length === 0
      ? `<div style="color:#90caf9;font-size:0.84rem;padding:6px 0;">当前筛选下暂无操作记录。</div>`
      : `<div class="pa-action-list">${visibleActions
          .map((item) => {
            const tsStr = fmtFullTime(item.ts).slice(5);
            const durHtml = item.dur > 0 ? `<span class="pa-dur-chip">${escapeHtml(formatDuration(item.dur))}</span>` : '';
            return `
              <div class="pa-action-item ${catClassMap[item.cat] || 'is-nav'}">
                <span class="pa-act-time">${escapeHtml(tsStr)}</span>
                <span class="pa-act-page">${escapeHtml(item.pageLabel || item.page)}</span>
                <span class="pa-act-text">${escapeHtml(item.text)} ${durHtml}</span>
              </div>`;
          })
          .join('')}</div>
        ${filteredActions.length > 40 && !this.activityShowAll ? `<button type="button" id="btn-pa-show-all" class="tool-btn" style="width:100%;margin-top:8px;min-height:38px;">展开全部 ${filteredActions.length} 条记录 ▾</button>` : ''}`;

    const livePageStripHtml = presence.livePage && presence.livePage.label
      ? `<div class="pa-live-strip">
          <span>📍 <strong>${presence.isOnline ? '正在停留' : '上次停留'}：</strong>${escapeHtml(presence.livePage.label)}</span>
          ${presence.livePage.lastAction ? `<span class="pa-live-last">最近动作：${escapeHtml(presence.livePage.lastAction)}</span>` : ''}
        </div>`
      : '';

    pane.innerHTML = `
      <div class="settings-panel" style="gap:10px;margin-bottom:14px;border-color:rgba(64,196,255,0.45);background:rgba(10,28,62,0.68);">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
          <h3>📡 孩子实时在线状态、登录与做题时间</h3>
          <span class="pl-dev-badge ${presence.isOnline ? 'is-live' : ''}">${presence.isOnline ? '🟢 正在登录使用中' : '⚪ 当前未在线'}</span>
        </div>
        ${livePageStripHtml}
        <div class="parent-kpi-grid" style="margin-bottom:6px;">
          <div class="parent-kpi-card"><small>当前状态</small><strong>${presence.isOnline ? '🟢 在线' : '⚪ 离线'}</strong></div>
          <div class="parent-kpi-card"><small>最近登录时间</small><strong style="font-size:0.94rem;">${escapeHtml(presence.lastLoginAt ? fmtFullTime(presence.lastLoginAt) : '暂无')}</strong></div>
          <div class="parent-kpi-card"><small>今日做题时间段</small><strong style="font-size:0.94rem;">${presence.todayFirstAnswerAt ? `${fmtHm(presence.todayFirstAnswerAt)}–${fmtHm(presence.todayLastAnswerAt)}` : '今日未做题'}</strong></div>
          <div class="parent-kpi-card"><small>今日累计做题</small><strong>${formatDuration(presence.todayStudySec)}</strong></div>
        </div>
        ${sessionRowsHtml}
      </div>

      <div class="settings-panel pa-activity-panel" style="gap:12px;margin-bottom:14px;">
        <div class="pa-panel-head">
          <div>
            <h3>🧭 页面停留时长 &amp; 主要操作行为记录</h3>
            <p class="settings-note" style="margin:2px 0 0;">自动感知孩子停留在哪个页面（无操作 3 分钟自动暂停防虚算），记录做题、切关、看音乐会、找爸爸等主要动作。</p>
          </div>
          <div class="pa-date-pills">
            <button type="button" class="pa-pill ${activityDateFilter === 'today' ? 'active' : ''}" data-pa-date="today">今日</button>
            <button type="button" class="pa-pill ${activityDateFilter === '7d' ? 'active' : ''}" data-pa-date="7d">近 7 天</button>
            <button type="button" class="pa-pill ${activityDateFilter === 'all' ? 'active' : ''}" data-pa-date="all">近 14 天</button>
          </div>
        </div>
        <div class="parent-kpi-grid" style="margin-bottom:2px;">
          <div class="parent-kpi-card"><small>累计活跃停留</small><strong>${formatDuration(activityReport.totalActiveSec)}</strong></div>
          <div class="parent-kpi-card"><small>页面进入次数</small><strong>${activityReport.totalVisits} 次</strong></div>
          <div class="parent-kpi-card"><small>主要操作次数</small><strong>${activityReport.totalActions} 次</strong></div>
          <div class="parent-kpi-card"><small>停留最久页面</small><strong style="font-size:0.92rem;">${escapeHtml(activityReport.topPage ? activityReport.topPage.label : '暂无')}</strong></div>
        </div>
        <div class="pa-sub-block">
          <div class="pa-sub-title">📊 各页面停留时长与占比</div>
          ${pageRowsHtml}
        </div>
        <div class="pa-sub-block">
          <div class="pa-sub-head-row">
            <div class="pa-sub-title">🕒 主要操作行为时间线（共 ${filteredActions.length} 条）</div>
            <div class="pa-cat-pills">
              ${Object.entries(catLabelMap)
                .map(
                  ([k, lbl]) =>
                    `<button type="button" class="pa-pill is-small ${activityCatFilter === k ? 'active' : ''}" data-pa-cat="${k}">${lbl}</button>`
                )
                .join('')}
            </div>
          </div>
          ${actionRowsHtml}
        </div>
      </div>

      <div class="settings-panel" style="gap:10px;margin-bottom:14px;border-color:rgba(255,213,79,0.5);background:rgba(46,24,72,0.58);">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
          <h3>💌 孩子心愿 &amp; 给爸爸的悄悄话信箱（547815581@qq.com）</h3>
          <span class="zone-pill gold">共 ${presence.mailboxEntries.length} 封来信</span>
        </div>
        <p class="settings-note" style="margin:0;">孩子说话全程后台识别、不在孩子屏幕显字；已接通 QQ 邮箱实时直发，每次许愿或悄悄话都会同步存进这里并即时送达 <code>547815581@qq.com</code>。</p>
        ${mailboxHtml}
      </div>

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

      <div class="settings-panel" style="gap:10px;border-color:rgba(24,255,255,0.34);background:rgba(10,32,68,0.72);">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
          <h3>📚 英语生词本（孩子点查自动收录 · ${(analytics.enWordbook || []).length} 词）</h3>
          <span class="zone-pill">${(analytics.enWordbook || []).filter((w) => !w.mastered).length} 词待巩固</span>
        </div>
        ${
          !(analytics.enWordbook || []).length
            ? `<p style="color:#90caf9;font-size:0.86rem;margin:0;">孩子在英语题里随时点击任意不认识的单词，音标、读音和例句会原地弹出，并自动汇总到这里方便抽考！</p>`
            : `<div class="wb-grid">
                ${[...(analytics.enWordbook || [])]
                  .sort(
                    (a, b) =>
                      Number(Boolean(a.mastered)) - Number(Boolean(b.mastered)) ||
                      Number(Boolean(b.revealedCn)) - Number(Boolean(a.revealedCn)) ||
                      Number(b.lookupCount || 0) - Number(a.lookupCount || 0) ||
                      Number(b.lastLookedAt || 0) - Number(a.lastLookedAt || 0)
                  )
                  .map(
                    (wb) => `
                    <article class="wb-card ${wb.mastered ? 'is-mastered' : ''} ${!wb.mastered && wb.revealedCn ? 'is-cn-revealed' : ''}">
                      <div class="wb-card-top">
                        <div>
                          <strong class="wb-word">${escapeHtml(wb.word)}</strong>
                          ${wb.phonetic ? `<span class="wb-phonetic">${escapeHtml(wb.phonetic)}</span>` : ''}
                        </div>
                        <span class="zone-pill ${wb.mastered ? '' : 'gold'}">查 ${Number(wb.lookupCount || 1)} 次</span>
                      </div>
                      <div class="wb-badge-row">
                        ${wb.revealedCn ? '<span class="wb-cn-badge">🔴 查过中文</span>' : '<span class="wb-audio-only-badge">👂 仅听读音/例句</span>'}
                      </div>
                      <div class="wb-meaning">${escapeHtml(wb.meaning || '')}</div>
                      ${wb.example ? `<div class="wb-example">${escapeHtml(wb.example)}${wb.exampleCn ? ` · ${escapeHtml(wb.exampleCn)}` : ''}</div>` : ''}
                      <div class="wb-actions">
                        <button type="button" class="mini-tool-btn" data-wb-say="${escapeHtml(wb.word)}">🔊 读一读</button>
                        <button type="button" class="mini-tool-btn" data-wb-master="${escapeHtml(wb.word)}">${wb.mastered ? '↺ 恢复复习' : '✅ 已掌握'}</button>
                      </div>
                    </article>`
                  )
                  .join('')}
              </div>`
        }
      </div>

      ${
        (analytics.cnHardChars || []).length > 0 || (analytics.homeworkWrongWords || []).filter((x) => !x.resolved).length > 0
          ? `<div class="settings-panel" style="gap:10px;border-color:rgba(255,213,79,0.34);background:rgba(46,32,12,0.45);">
              <h3>🧱 语文易错字 &amp; 听写错词本</h3>
              ${
                (analytics.cnHardChars || []).length > 0
                  ? `<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
                      <span style="font-size:0.82rem;color:#ffd54f;font-weight:800;">难字闪卡：</span>
                      ${(analytics.cnHardChars || []).slice(0, 24).map((c) => `<span class="zone-pill gold" title="${escapeHtml(c.tip || '')}">${escapeHtml(c.char)}（${escapeHtml(c.pinyin || '')} · ×${Number(c.count || 1)}）</span>`).join('')}
                    </div>`
                  : ''
              }
              ${
                (analytics.homeworkWrongWords || []).filter((x) => !x.resolved).length > 0
                  ? `<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:4px;">
                      <span style="font-size:0.82rem;color:#ffab91;font-weight:800;">听写待复习词：</span>
                      ${(analytics.homeworkWrongWords || []).filter((x) => !x.resolved).slice(0, 30).map((w) => `<span class="zone-pill" style="border-color:#ff8a80;">${escapeHtml(w.word)} ×${Number(w.count || 1)}</span>`).join('')}
                    </div>`
                  : ''
              }
            </div>`
          : ''
      }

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

    pane.querySelectorAll('[data-pa-date]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activityDateFilter = btn.getAttribute('data-pa-date') || 'today';
        this.activityShowAll = false;
        this.renderOverviewTab();
      });
    });

    pane.querySelectorAll('[data-pa-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activityCatFilter = btn.getAttribute('data-pa-cat') || 'all';
        this.activityShowAll = false;
        this.renderOverviewTab();
      });
    });

    document.getElementById('btn-pa-show-all')?.addEventListener('click', () => {
      this.activityShowAll = true;
      this.renderOverviewTab();
    });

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

    pane.querySelectorAll('[data-wb-say]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const w = btn.getAttribute('data-wb-say') || '';
        if (!w || !window.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') return;
        try {
          window.speechSynthesis.cancel();
          const u = new SpeechSynthesisUtterance(w);
          u.lang = 'en-US';
          u.rate = 0.9;
          window.speechSynthesis.speak(u);
        } catch (_err) {}
      });
    });

    pane.querySelectorAll('[data-wb-master]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const w = btn.getAttribute('data-wb-master') || '';
        if (w && this.onToggleWordMastered) {
          this.onToggleWordMastered(w);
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

    pane.querySelectorAll('[data-jump-wrong-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const qid = btn.getAttribute('data-jump-wrong-id') || '';
        const hit = this.catalogCache.find((x) => x.quest.id === qid);
        this.filterOnlyWrong = true;
        this.detailsViewMode = 'wrong_cards';
        this.filterStage = 'all';
        this.filterSubject = 'all';
        this.filterKeyword = hit ? cleanQuestDisplayTitle(hit.quest.title || hit.quest.id, hit.subject === 'en').slice(0, 12) : '';
        this.activateTab('details', { smooth: true });
      });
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
  // 标签页 1.5：📋 今日学校作业布置与验收
  // --------------------------------------------------------------------------
  renderHomeworkTab() {
    const pane = document.getElementById('parent-pane-homework');
    if (!pane) return;
    const s = this.getSettings();
    const prog = this.getProgress() || {};
    const analytics = this.getAnalytics() || {};
    const todayKey = getLocalDateKey();
    const hwObj = s.dailyHomework && s.dailyHomework.date === todayKey ? s.dailyHomework : { date: todayKey, items: [] };
    const hwEnabled = Boolean(s.dailyHomework && s.dailyHomework.gateEnabled === true);
    const items = Array.isArray(hwObj.items) ? hwObj.items : [];
    const progDay = (prog.homeworkProgress && prog.homeworkProgress[todayKey]) || {};
    const wrongPool = (analytics.homeworkWrongWords || []).filter((w) => w && !w.resolved);

    const existingListHtml = items.length === 0
      ? `<p style="color:#90caf9;font-size:0.86rem;margin:0;">今天还没有布置平台作业。可以在下面 30 秒发布词语听写、英语音频或看图写话！</p>`
      : `<div class="hw-list-wrap">
          ${items.map((it) => {
            const pr = progDay[it.id] || {};
            const done = Boolean(pr.done);
            const ico = it.type === 'cn_dictation' ? '🗣️' : it.type === 'en_audio' ? '🎧' : '✍️';
            const meta = it.type === 'cn_dictation'
              ? `${(it.words || []).length} 词 · 每组 ${it.groupSize || '全部'}${pr.score !== undefined ? ` · 得分 ${pr.score}` : ''}`
              : it.type === 'en_audio'
              ? `目标 ${it.targetRepeats || 3} 遍（自由快进/倍速）· 已完成 ${Number(pr.completedRepeats || 0)} 遍`
              : `最低 ${it.minChars || 30} 字${pr.score !== undefined ? ` · 得分 ${pr.score}` : ''}`;
            return `
              <div class="hw-item-row ${done ? 'is-done' : ''}">
                <div style="min-width:0;flex:1;">
                  <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                    <strong>${ico} ${escapeHtml(it.title || '今日作业')}</strong>
                    <span class="zone-pill ${done ? '' : 'gold'}">${done ? '✅ 已完成' : '待完成'}</span>
                  </div>
                  <small style="color:#9ec5f8;display:block;margin-top:2px;">${escapeHtml(meta)}</small>
                  ${Array.isArray(pr.wrongWords) && pr.wrongWords.length > 0 ? `<small style="color:#ffab91;">错词：${escapeHtml(pr.wrongWords.map((x) => (typeof x === 'string' ? x : x.word)).join('、'))}</small>` : ''}
                </div>
                <button type="button" class="mini-tool-btn" data-hw-del="${escapeHtml(it.id)}">🗑️ 删</button>
              </div>
            `;
          }).join('')}
        </div>`;

    pane.innerHTML = `
      <div class="settings-panel" style="margin-bottom:14px;border-color:${hwEnabled ? 'rgba(0,230,118,0.45)' : 'rgba(144,202,249,0.32)'};background:${hwEnabled ? 'rgba(12,48,54,0.7)' : 'rgba(16,32,62,0.68)'};">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">
          <div>
            <h3 style="margin:0 0 4px;">🚦 每日学校作业门禁开关</h3>
            <small style="color:#c2d6f8;display:block;">${
              hwEnabled
                ? '🟢 当前已开启：孩子须先完成下方作业或家长点确认，才能进入大都会主线闯关。'
                : '⚪ 当前已关闭（推荐日常续做）：孩子打开学生端不拦截，直接接着上次题目继续做！下方布置的作业将以可选入口展示。'
            }</small>
          </div>
          <button type="button" id="btn-hw-toggle-gate" class="tool-btn ${hwEnabled ? 'clear-btn' : 'primary-fire-btn'}" style="min-height:40px;padding:6px 14px;font-size:0.86rem;">
            ${hwEnabled ? '🔕 关闭门禁（直通续做）' : '🟢 开启每日必做门禁'}
          </button>
        </div>
      </div>

      <div class="settings-panel" style="margin-bottom:14px;border-color:rgba(0,230,118,0.36);background:rgba(12,38,62,0.68);">
        <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:6px;">
          <h3>📅 今日已布置作业（${todayKey}）</h3>
          ${
            hwEnabled
              ? `<button type="button" id="btn-hw-tab-confirm" class="tool-btn ${s.homeworkParentConfirmedDate === todayKey ? '' : 'primary-fire-btn'}" style="min-height:36px;padding:4px 12px;font-size:0.82rem;">
                  ${s.homeworkParentConfirmedDate === todayKey ? '✅ 已确认完成 / 跳过（撤销）' : '✅ 确认今日作业已完成 / 跳过'}
                </button>`
              : `<span class="zone-pill">可选练习 · 不拦截闯关</span>`
          }
        </div>
        ${existingListHtml}
      </div>

      <div class="parent-grid" style="margin-bottom:14px;">
        <div class="settings-panel">
          <h3>🗣️ 发布语文词语报词听写</h3>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <label class="tool-btn primary-fire-btn" style="cursor:pointer;min-height:38px;font-size:0.84rem;">
              📷 上传群词语图自动识别
              <input id="inp-hw-dict-img" type="file" accept="image/*" style="display:none;" />
            </label>
            ${wrongPool.length > 0 ? `<button type="button" id="btn-hw-load-wrong" class="tool-btn" style="min-height:38px;font-size:0.84rem;">🔄 载入错词 (${wrongPool.length})</button>` : ''}
          </div>
          <label class="field-row" style="margin-top:8px;">
            <span>作业标题</span>
            <input id="inp-hw-dict-title" type="text" value="${escapeHtml(this.hwDraftDictTitle)}" />
          </label>
          <label class="field-row">
            <span>或直接粘贴词语（空格/换行/逗号分隔）</span>
            <textarea id="inp-hw-dict-paste" class="ww-textarea" rows="2" placeholder="如：拿手 积极 座椅 推拉..."></textarea>
          </label>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <button type="button" id="btn-hw-dict-parse" class="tool-btn" style="min-height:34px;font-size:0.82rem;">拆分成词表</button>
            <select id="sel-hw-dict-grp" style="background:#0a1936;color:#fff;border:1px solid rgba(128,216,255,0.35);border-radius:8px;padding:6px 8px;">
              <option value="0" ${this.hwDraftGroupSize === 0 ? 'selected' : ''}>一次听写全部</option>
              <option value="8" ${this.hwDraftGroupSize === 8 ? 'selected' : ''}>每组 8 词</option>
              <option value="12" ${this.hwDraftGroupSize === 12 ? 'selected' : ''}>每组 12 词（推荐）</option>
            </select>
            <label style="font-size:0.82rem;color:#c2d6f8;display:flex;align-items:center;gap:4px;">
              <input id="chk-hw-dict-hints" type="checkbox" ${this.hwDraftAutoHints ? 'checked' : ''} /> 自动补防歧义提示
            </label>
          </div>
          ${this.hwDraftStatus ? `<div style="font-size:0.82rem;color:#ffd54f;">${escapeHtml(this.hwDraftStatus)}</div>` : ''}
          ${
            this.hwDraftWords.length > 0
              ? `<div class="hw-draft-chips">
                  ${this.hwDraftWords.map((w, i) => `<span class="hw-d-chip">${escapeHtml(w.word)}<button type="button" data-hw-rm-word="${i}">×</button></span>`).join('')}
                </div>`
              : ''
          }
          <button type="button" id="btn-hw-add-dict" class="tool-btn primary-fire-btn" style="width:100%;margin-top:8px;" ${this.hwDraftBusy ? 'disabled' : ''}>
            ${this.hwDraftBusy ? '⏳ 正在识别处理…' : `📤 加入今日听写作业（${this.hwDraftWords.length} 词）`}
          </button>
        </div>

        <div class="settings-panel">
          <h3>🎧 发布英语音频听读（可快进/跳跃/倍速）</h3>
          <label class="tool-btn primary-fire-btn" style="cursor:pointer;min-height:38px;font-size:0.84rem;display:inline-flex;width:fit-content;">
            🎵 选择群里的 MP3 / M4A 音频
            <input id="inp-hw-audio-file" type="file" accept="audio/*,.mp3,.m4a,.wav,.aac" style="display:none;" />
          </label>
          ${this.hwAudioFile ? `<div style="font-size:0.82rem;color:#b9f6ca;">已选：${escapeHtml(this.hwAudioFile.name)}（${(this.hwAudioFile.size / (1024 * 1024)).toFixed(2)} MB）</div>` : ''}
          <label class="field-row" style="margin-top:8px;">
            <span>作业标题</span>
            <input id="inp-hw-audio-title" type="text" value="${escapeHtml(this.hwAudioTitle)}" placeholder="如：2A U10 This is me" />
          </label>
          <label class="field-row">
            <span>参考听读遍数</span>
            <select id="sel-hw-audio-reps">
              <option value="1" ${this.hwAudioRepeats === 1 ? 'selected' : ''}>1 遍</option>
              <option value="2" ${this.hwAudioRepeats === 2 ? 'selected' : ''}>2 遍</option>
              <option value="3" ${this.hwAudioRepeats === 3 ? 'selected' : ''}>3 遍（默认推荐）</option>
              <option value="5" ${this.hwAudioRepeats === 5 ? 'selected' : ''}>5 遍</option>
            </select>
          </label>
          <div id="hw-audio-status-line" style="font-size:0.82rem;color:#ffd54f;min-height:1.1em;">${escapeHtml(this.hwAudioStatus)}</div>
          <button type="button" id="btn-hw-add-audio" class="tool-btn primary-fire-btn" style="width:100%;margin-top:8px;" ${this.hwAudioBusy ? 'disabled' : ''}>
            ${this.hwAudioBusy ? '⏳ 正在上传音频…' : '📤 上传并加入今日英语作业'}
          </button>
          <small style="color:#90caf9;font-size:0.75rem;">云存储音频 7 天后自动清理，节省个人版资源点。</small>
        </div>
      </div>

      <div class="settings-panel">
        <h3>✍️ 发布看图写话 / 纸面拍照作业</h3>
        <div class="parent-grid">
          <label class="field-row">
            <span>作业标题</span>
            <input id="inp-hw-wr-title" type="text" value="${escapeHtml(this.hwWrTitle)}" />
          </label>
          <label class="field-row">
            <span>最低字数</span>
            <input id="inp-hw-wr-min" type="number" min="10" max="200" value="${this.hwWrMinChars}" />
          </label>
        </div>
        <label class="field-row">
          <span>作业要求说明</span>
          <input id="inp-hw-wr-prompt" type="text" value="${escapeHtml(this.hwWrPrompt)}" placeholder="如：看图写 3–5 句完整的话，注意标点符号" />
        </label>
        <label class="field-row">
          <span>必用词语（逗号或空格分隔，可选）</span>
          <input id="inp-hw-wr-words" type="text" value="${escapeHtml(this.hwWrWords)}" placeholder="如：开心 太阳 公交车" />
        </label>
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:6px;">
          <label class="tool-btn" style="cursor:pointer;min-height:38px;font-size:0.84rem;">
            🖼️ 上传作业图片（可选）
            <input id="inp-hw-wr-img" type="file" accept="image/*" style="display:none;" />
          </label>
          ${this.hwWrFile ? `<span style="font-size:0.82rem;color:#b9f6ca;">已选图片：${escapeHtml(this.hwWrFile.name)}</span>` : ''}
          <button type="button" id="btn-hw-add-wr" class="tool-btn primary-fire-btn" ${this.hwWrBusy ? 'disabled' : ''}>
            ${this.hwWrBusy ? '⏳ 上传中…' : '📤 加入今日写话作业'}
          </button>
        </div>
        <div id="hw-wr-status-line" style="font-size:0.82rem;color:#ffd54f;margin-top:6px;min-height:1.1em;">${escapeHtml(this.hwWrStatus)}</div>
      </div>
    `;

    const commitTodayItems = async (nextItems, msg) => {
      const curGateOn = Boolean(this.getSettings()?.dailyHomework?.gateEnabled === true);
      const patch = {
        dailyHomework: {
          date: getLocalDateKey(),
          updatedAt: Date.now(),
          items: nextItems.slice(0, 12),
          gateEnabled: curGateOn
        }
      };
      await this.runSaveWithSyncFeedback(patch, msg);
      this.renderHomeworkTab();
    };

    pane.querySelector('#btn-hw-toggle-gate')?.addEventListener('click', async () => {
      const curHw = this.getSettings().dailyHomework || { date: '', updatedAt: 0, items: [] };
      const nextOn = !Boolean(curHw.gateEnabled === true);
      await this.runSaveWithSyncFeedback(
        {
          dailyHomework: {
            date: String(curHw.date || ''),
            updatedAt: Date.now(),
            items: Array.isArray(curHw.items) ? curHw.items : [],
            gateEnabled: nextOn
          }
        },
        nextOn
          ? '🟢 已开启每日学校作业门禁！孩子须先完成作业或由家长确认才能进主线。'
          : '🔕 已关闭学校作业门禁！孩子打开学生端可直接接着上次题目闯关。'
      );
      this.renderHomeworkTab();
    });

    pane.querySelector('#btn-hw-tab-confirm')?.addEventListener('click', async () => {
      const curToday = getLocalDateKey();
      const currentlyOk = this.getSettings().homeworkParentConfirmedDate === curToday;
      await this.runSaveWithSyncFeedback(
        { homeworkParentConfirmedDate: currentlyOk ? '' : curToday },
        currentlyOk ? '已撤销今日作业确认' : '✅ 已确认今日作业完成，已放行主线！'
      );
      this.renderHomeworkTab();
    });

    pane.querySelectorAll('[data-hw-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-hw-del');
        const target = items.find((x) => x.id === id);
        if (target) await deleteHomeworkMediaFiles(target, this.getSettings());
        const next = items.filter((x) => x.id !== id);
        await commitTodayItems(next, '🗑️ 已删除该条今日作业');
      });
    });

    pane.querySelector('#inp-hw-dict-title')?.addEventListener('input', (e) => { this.hwDraftDictTitle = e.target.value; });
    pane.querySelector('#sel-hw-dict-grp')?.addEventListener('change', (e) => { this.hwDraftGroupSize = Number(e.target.value || 0); });
    pane.querySelector('#chk-hw-dict-hints')?.addEventListener('change', (e) => { this.hwDraftAutoHints = Boolean(e.target.checked); });
    pane.querySelector('#btn-hw-dict-parse')?.addEventListener('click', () => {
      const txt = pane.querySelector('#inp-hw-dict-paste')?.value || '';
      const words = parseWordListFromOcrText(txt);
      this.hwDraftWords = words.map((w) => ({ word: w, hint: '' }));
      this.hwDraftStatus = words.length > 0 ? `✅ 已拆出 ${words.length} 个词语，确认无误后点下方加入今日作业！` : '未识别到有效词语，请用空格或逗号分隔。';
      this.renderHomeworkTab();
    });
    pane.querySelector('#btn-hw-load-wrong')?.addEventListener('click', () => {
      this.hwDraftWords = wrongPool.slice(0, 24).map((w) => ({ word: w.word, hint: w.hint || '' }));
      this.hwDraftDictTitle = '错词巩固报词听写';
      this.hwDraftStatus = `已载入 ${this.hwDraftWords.length} 个待巩固错词！`;
      this.renderHomeworkTab();
    });
    pane.querySelectorAll('[data-hw-rm-word]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-hw-rm-word'));
        this.hwDraftWords.splice(idx, 1);
        this.renderHomeworkTab();
      });
    });
    pane.querySelector('#inp-hw-dict-img')?.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      this.hwDraftBusy = true;
      this.hwDraftStatus = '正在识别图片中的复习词语…';
      this.renderHomeworkTab();
      try {
        const proc = await preprocessPhotoForOcr(file, { cropMode: 'landscape', maxWidth: 1200, enhance: true });
        const ocr = await recognizePassageWithDeepSeek({ imageDataUrl: proc.dataUrl, maxChars: 900, settings: this.getSettings() });
        const words = parseWordListFromOcrText(ocr?.text || '');
        if (words.length > 0) {
          this.hwDraftWords = words.map((w) => ({ word: w, hint: '' }));
          this.hwDraftStatus = `✅ OCR 已拆出 ${words.length} 个词语！如需微调可点 × 删除。`;
        } else {
          this.hwDraftStatus = '⚠️ 未从图片里拆出词语，可改用粘贴文字或换清晰图重试。';
        }
      } catch (_err) {
        this.hwDraftStatus = '⚠️ 图片识别出错，请重试或直接粘贴文字。';
      }
      this.hwDraftBusy = false;
      this.renderHomeworkTab();
    });
    pane.querySelector('#btn-hw-add-dict')?.addEventListener('click', async () => {
      if (this.hwDraftWords.length === 0) {
        const pasteVal = pane.querySelector('#inp-hw-dict-paste')?.value || '';
        const parsed = parseWordListFromOcrText(pasteVal);
        if (parsed.length > 0) this.hwDraftWords = parsed.map((w) => ({ word: w, hint: '' }));
      }
      if (this.hwDraftWords.length === 0) {
        this.hwDraftStatus = '请先上传词语图或粘贴词语！';
        this.renderHomeworkTab();
        return;
      }
      this.hwDraftBusy = true;
      let finalWords = this.hwDraftWords.map((w) => ({ ...w }));
      if (this.hwDraftAutoHints) {
        this.hwDraftStatus = '正在批量生成防同音歧义提示…';
        this.renderHomeworkTab();
        try {
          const hintMap = await generateDictationHintsBatch(finalWords.map((x) => x.word), this.getSettings());
          finalWords = finalWords.map((x) => ({ ...x, hint: x.hint || hintMap[x.word] || '' }));
        } catch (_e) {}
      }
      const newItem = {
        id: `hw_dict_${Date.now()}`,
        type: 'cn_dictation',
        title: (this.hwDraftDictTitle || '今日复习词语听写').trim(),
        words: finalWords,
        groupSize: Number(this.hwDraftGroupSize || 0),
        createdAt: Date.now()
      };
      this.hwDraftBusy = false;
      this.hwDraftWords = [];
      this.hwDraftStatus = '';
      await commitTodayItems([...items, newItem], `✅ 已发布听写作业（${finalWords.length} 词）！`);
    });

    pane.querySelector('#inp-hw-audio-title')?.addEventListener('input', (e) => { this.hwAudioTitle = e.target.value; });
    pane.querySelector('#sel-hw-audio-reps')?.addEventListener('change', (e) => { this.hwAudioRepeats = Number(e.target.value || 3); });
    pane.querySelector('#inp-hw-audio-file')?.addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      this.hwAudioFile = f;
      if (!this.hwAudioTitle) this.hwAudioTitle = String(f.name || '').replace(/\.[^.]+$/, '').slice(0, 40);
      this.hwAudioStatus = '';
      this.renderHomeworkTab();
    });
    pane.querySelector('#btn-hw-add-audio')?.addEventListener('click', async () => {
      if (!this.hwAudioFile) {
        this.hwAudioStatus = '请先选择一个 MP3 / M4A 音频文件！';
        this.renderHomeworkTab();
        return;
      }
      this.hwAudioBusy = true;
      this.hwAudioStatus = '准备上传音频…';
      this.renderHomeworkTab();
      const up = await uploadHomeworkMediaToCloudBase(this.hwAudioFile, {
        kind: 'audio',
        settings: this.getSettings(),
        onProgress: (txt) => {
          this.hwAudioStatus = txt;
          const el = pane.querySelector('#hw-audio-status-line');
          if (el) el.textContent = txt;
        }
      });
      this.hwAudioBusy = false;
      if (!up || !up.ok) {
        this.hwAudioStatus = `⚠️ 上传失败：${up?.error || '未知错误'}`;
        this.renderHomeworkTab();
        return;
      }
      const newItem = {
        id: `hw_aud_${Date.now()}`,
        type: 'en_audio',
        title: (this.hwAudioTitle || '今日英语音频听读').trim(),
        targetRepeats: Number(this.hwAudioRepeats || 3),
        mediaId: up.mediaId || '',
        chunkCount: Number(up.chunkCount || 0),
        mimeType: up.mimeType || 'audio/mpeg',
        localBlobKey: up.localBlobKey || '',
        createdAt: Date.now()
      };
      this.hwAudioFile = null;
      this.hwAudioTitle = '';
      this.hwAudioStatus = '';
      await commitTodayItems([...items, newItem], '✅ 已发布英语音频听读作业！');
    });

    pane.querySelector('#inp-hw-wr-title')?.addEventListener('input', (e) => { this.hwWrTitle = e.target.value; });
    pane.querySelector('#inp-hw-wr-min')?.addEventListener('input', (e) => { this.hwWrMinChars = Math.max(10, Number(e.target.value || 30)); });
    pane.querySelector('#inp-hw-wr-prompt')?.addEventListener('input', (e) => { this.hwWrPrompt = e.target.value; });
    pane.querySelector('#inp-hw-wr-words')?.addEventListener('input', (e) => { this.hwWrWords = e.target.value; });
    pane.querySelector('#inp-hw-wr-img')?.addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      this.hwWrFile = f;
      this.renderHomeworkTab();
    });
    pane.querySelector('#btn-hw-add-wr')?.addEventListener('click', async () => {
      this.hwWrBusy = true;
      let mediaMeta = { mediaId: '', chunkCount: 0, mimeType: 'image/jpeg', localBlobKey: '' };
      if (this.hwWrFile) {
        this.hwWrStatus = '正在压缩并上传作业图…';
        this.renderHomeworkTab();
        try {
          const proc = await preprocessPhotoForOcr(this.hwWrFile, { cropMode: 'landscape', maxWidth: 960, enhance: false });
          const up = await uploadHomeworkMediaToCloudBase(proc.dataUrl, {
            kind: 'image',
            settings: this.getSettings(),
            onProgress: (txt) => {
              this.hwWrStatus = txt;
              const el = pane.querySelector('#hw-wr-status-line');
              if (el) el.textContent = txt;
            }
          });
          if (up && up.ok) {
            mediaMeta = {
              mediaId: up.mediaId || '',
              chunkCount: Number(up.chunkCount || 0),
              mimeType: up.mimeType || 'image/jpeg',
              localBlobKey: up.localBlobKey || ''
            };
          }
        } catch (_e) {}
      }
      const newItem = {
        id: `hw_wr_${Date.now()}`,
        type: 'cn_writing',
        title: (this.hwWrTitle || '今日看图写话').trim(),
        promptCn: (this.hwWrPrompt || '认真观察并写 3–5 句完整的话，拍照交卷批改！').trim(),
        wordBank: parseWordListFromOcrText(this.hwWrWords || ''),
        minChars: Number(this.hwWrMinChars || 30),
        ...mediaMeta,
        createdAt: Date.now()
      };
      this.hwWrBusy = false;
      this.hwWrFile = null;
      this.hwWrPrompt = '';
      this.hwWrWords = '';
      this.hwWrStatus = '';
      await commitTodayItems([...items, newItem], '✅ 已发布今日看图写话作业！');
    });
  }

  // --------------------------------------------------------------------------
  // 标签页 3.5：📚 全单元全部题目一览（基础版 & 升级进阶版）
  // --------------------------------------------------------------------------
  getQuestTypeCnLabel(q) {
    const typeMap = {
      matrix_fill: '乘法能量矩阵',
      chant_equations: '一句口诀两算式',
      dot_array: '点阵看图列式',
      calc_pad: '口算与竖式',
      calc_batch: '口算速算',
      segment_diagram: '线段图应用题',
      convert_compare: '元角分换算',
      dual_pay: '两种付钱法',
      enough_change: '购物与找零',
      money_table: '购物三量表',
      sort_compare: '混合排序比较',
      route_trace: '东南西北路线',
      facing_compass: '面向判方向',
      magic_square: '三阶幻方',
      hanzi_write: '田字格写字',
      word_dictation: '看拼音写词语',
      reading_comprehension: '短文阅读理解',
      picture_writing: '看图写话',
      writing_photo: '看图写句子',
      ise_poem: '古诗朗读',
      story_picture: '看图说话',
      order_cards: '课文排序',
      splice_sentence: '关联句拼装',
      choice_card: '语文选择',
      spell_en: '单词拼写',
      speak_sentence_en: '口语造句',
      en_reading: '纯英文阅读理解',
      vocab_match: '词汇配对',
      classify_en: '英文词汇分类'
    };
    if (!q) return '练习题';
    if (q._engine === 'drag_tree' || q.stage4) return '分类树与统计';
    return typeMap[q.type] || q.type || q._engine || '练习题';
  }

  extractReadableQuestPreview(q) {
    if (!q) return { stemHtml: '', answerExtra: '' };
    const lines = [];
    const extraAns = [];

    const mainPrompt = q.storyPrompt || q.promptCn || q.question || q.prompt || q.promptEn || q.instruction || '';
    if (mainPrompt) lines.push(`<div class="pc-q-stem">${escapeHtml(mainPrompt)}</div>`);

    // 数学算式 / 表达式
    if (q.expr || q.expression) {
      lines.push(`<div class="pc-q-expr">${escapeHtml(q.expr || q.expression)}</div>`);
    }
    if (Array.isArray(q.equations) && q.equations.length > 0) {
      lines.push(`<div class="pc-q-expr">${q.equations.map((e) => escapeHtml(typeof e === 'string' ? e : e.expr || e.text || JSON.stringify(e))).join('　|　')}</div>`);
    }
    if (Array.isArray(q.items) && q.items.length > 0 && q.type !== 'en_reading' && q.type !== 'reading_comprehension') {
      const sample = q.items.slice(0, 8).map((it) => (typeof it === 'string' ? it : it.expr || it.label || it.text || it.prompt || '')).filter(Boolean);
      if (sample.length > 0) {
        lines.push(`<div class="pc-q-chips">${sample.map((s) => `<span class="pc-mini-chip">${escapeHtml(s)}</span>`).join('')}</div>`);
      }
    }
    // 听写词表
    if (q.type === 'word_dictation' && Array.isArray(q.words) && q.words.length > 0) {
      const wList = q.words.map((w) => (typeof w === 'string' ? w : `${w.word || ''}${w.pinyin ? `(${w.pinyin})` : ''}`)).filter(Boolean);
      lines.push(`<div class="pc-q-chips">${wList.map((w) => `<span class="pc-mini-chip is-cn">${escapeHtml(w)}</span>`).join('')}</div>`);
      extraAns.push(q.words.map((w) => (typeof w === 'string' ? w : w.word || '')).filter(Boolean).join('、'));
    }
    // 看图写话/说话：必用词语
    if (Array.isArray(q.wordBank) && q.wordBank.length > 0) {
      lines.push(`<div class="pc-q-meta-line"><strong>必用词语：</strong>${q.wordBank.map((w) => `<span class="pc-mini-chip is-gold">${escapeHtml(w)}</span>`).join(' ')}</div>`);
    }
    // 选择题选项
    if (Array.isArray(q.options) && q.options.length > 0) {
      const opts = q.options.map((o, i) => {
        const lbl = typeof o === 'string' ? o : o.label || o.text || o.word || '';
        return `<span class="pc-mini-chip">${String.fromCharCode(65 + i)}. ${escapeHtml(lbl)}</span>`;
      });
      lines.push(`<div class="pc-q-chips">${opts.join('')}</div>`);
    }
    // 古诗原文
    if (Array.isArray(q.lines) && q.lines.length > 0) {
      lines.push(`<div class="pc-q-passage">${q.lines.map((l) => escapeHtml(typeof l === 'string' ? l : l.text || '')).join('<br/>')}</div>`);
    }
    // 语文/英语阅读理解短文 + 逐小题
    const passageRaw = q.passage || q.passageEn || q.article || q.text || '';
    if ((q.type === 'reading_comprehension' || q.type === 'en_reading') && passageRaw) {
      const pTxt = Array.isArray(passageRaw) ? passageRaw.join('\n') : String(passageRaw);
      lines.push(`<details class="pc-q-passage-fold"><summary>📄 展开阅读短文（${pTxt.length} 字符）</summary><div class="pc-q-passage">${escapeHtml(pTxt).replace(/\n/g, '<br/>')}</div></details>`);
    }
    const subQs = Array.isArray(q.questions) ? q.questions : Array.isArray(q.subQuestions) ? q.subQuestions : [];
    if (subQs.length > 0) {
      lines.push(
        `<ol class="pc-subq-list">${subQs
          .map((sq) => {
            const qt = sq.q || sq.question || sq.prompt || sq.promptCn || sq.promptEn || '';
            let ansTxt = '';
            if (sq.answer !== undefined) ansTxt = String(sq.answer);
            else if (typeof sq.correctIdx === 'number' && Array.isArray(sq.options)) ansTxt = String(sq.options[sq.correctIdx] || '');
            else if (typeof sq.answerIdx === 'number' && Array.isArray(sq.options)) ansTxt = String(sq.options[sq.answerIdx] || '');
            if (ansTxt) extraAns.push(ansTxt);
            return `<li>${escapeHtml(qt)}${ansTxt ? ` <span class="pc-subq-ans">〔答：${escapeHtml(ansTxt)}〕</span>` : ''}</li>`;
          })
          .join('')}</ol>`
      );
    }
    // 拼写 / 口语目标词
    if (q.targetWord || q.word) {
      lines.push(`<div class="pc-q-meta-line"><strong>目标词：</strong><code>${escapeHtml(q.targetWord || q.word)}</code>${q.meaning ? `（${escapeHtml(q.meaning)}）` : ''}</div>`);
    }
    if (q.targetSentence) {
      lines.push(`<div class="pc-q-meta-line"><strong>参考句式：</strong>${escapeHtml(q.targetSentence)}</div>`);
    }
    // 表格/田字格
    if (q.char) {
      lines.push(`<div class="pc-q-meta-line"><strong>书写汉字：</strong><span class="pc-hanzi-big">${escapeHtml(q.char)}</span>${q.pinyin ? `（${escapeHtml(q.pinyin)}）` : ''}</div>`);
    }
    // 二周目情报卡简述
    if (q.intelCard && Array.isArray(q.intelCard.lines) && q.intelCard.lines.length > 0) {
      lines.push(`<div class="pc-q-passage">${q.intelCard.lines.map((l) => escapeHtml(l)).join('<br/>')}</div>`);
    }

    return {
      stemHtml: lines.join('') || `<div class="pc-q-stem" style="color:#90caf9;">（互动操作题 · 可直接点击右侧「试做此题」完整体验）</div>`,
      answerExtra: extraAns.length > 0 ? extraAns.join(' ｜ ') : ''
    };
  }

  async ensureUpgradeBankForCatalog(stageId) {
    if (!stageId) return null;
    if (this.catalogUpgradeCache[stageId]) return this.catalogUpgradeCache[stageId];
    const bank = await loadStageUpgradeBank(stageId);
    if (bank) this.catalogUpgradeCache[stageId] = bank;
    return bank;
  }

  async renderCatalogTab() {
    const pane = document.getElementById('parent-pane-catalog');
    if (!pane) return;

    const progress = this.getProgress ? this.getProgress() : {};
    const analytics = this.getAnalytics ? this.getAnalytics() : {};
    const qRecs = analytics.quests || {};
    const completedMap = progress.completedQuests || {};
    const upgradedMap = progress.upgradedCompletedQuests || {};
    const clearedSet = new Set(progress.clearedZones || []);

    const stageObj = CURRICULUM_STAGES.find((st) => st.id === this.catalogStageId) || CURRICULUM_STAGES[0];
    this.catalogStageId = stageObj.id;

    let questList = [];
    let isUpgradeMode = this.catalogMode === 'upgrade';
    if (isUpgradeMode) {
      const upBank = await this.ensureUpgradeBankForCatalog(stageObj.id);
      if (upBank && Array.isArray(upBank.quests)) {
        questList = upBank.quests.map((q) => ({ ...q, _isUpgrade: true, _subject: q._subject || 'math' }));
      }
    } else {
      await this.ensureCatalogLoaded();
      questList = this.catalogCache
        .filter((it) => it.stageId === stageObj.id)
        .map((it) => it.quest);
    }

    const doneArr = isUpgradeMode ? (upgradedMap[stageObj.id] || []) : (completedMap[stageObj.id] || []);
    const doneSet = new Set(doneArr);

    const stageStripHtml = CURRICULUM_STAGES.map((st, idx) => {
      const gem = getGemByStageId(st.id);
      const validIds = new Set(st.items.map((it) => it.id));
      const dCnt = (completedMap[st.id] || []).filter((id) => validIds.has(id)).length;
      const tot = st.items.length;
      const mCnt = st.items.filter((x) => x.subject === 'math').length;
      const cCnt = st.items.filter((x) => x.subject === 'cn').length;
      const eCnt = st.items.filter((x) => x.subject === 'en').length;
      const isAct = st.id === stageObj.id;
      const isCleared = clearedSet.has(st.id);
      return `
        <button type="button" class="pc-stage-chip ${isAct ? 'active' : ''} ${isCleared ? 'is-cleared' : ''}" data-pc-stage="${st.id}">
          <div class="pc-sc-top">${gem.icon} 第${idx + 1}单元 ${isCleared ? '✅' : ''}</div>
          <div class="pc-sc-title">${escapeHtml(st.title)}</div>
          <div class="pc-sc-stat">已做 ${dCnt}/${tot} · 数${mCnt}/语${cCnt}/英${eCnt}</div>
        </button>
      `;
    }).join('');

    const subjFilter = this.catalogSubject || 'all';
    const filterFn = (q) => subjFilter === 'all' || (q._subject || 'math') === subjFilter;

    const renderCard = (q, orderNum, badgePrefix = '') => {
      const subj = q._subject || 'math';
      const subjLbl = subj === 'cn' ? '📖 语文' : subj === 'en' ? '🔤 英语' : '📐 数学';
      const rec = qRecs[q.id];
      const solved = doneSet.has(q.id) || Boolean(rec && rec.solved && !isUpgradeMode);
      const statusHtml = solved
        ? rec && rec.tutorAssisted && !rec.independentStar
          ? '<span class="zone-pill">🤝 爸爸助攻</span>'
          : '<span class="zone-pill" style="border-color:#00e676;color:#b9f6ca;">✅ 已完成</span>'
        : rec && Number(rec.wrongCount || 0) > 0
        ? `<span class="zone-pill danger-pill">⚠️ 错${rec.wrongCount}次</span>`
        : '<span class="pc-status-idle">⚪ 未做</span>';

      const prev = this.extractReadableQuestPreview(q);
      const std = formatStandardAnswer(q);
      const finalAns = std && std.shortAnswer && std.shortAnswer !== '暂无标准答案'
        ? std.shortAnswer
        : prev.answerExtra || '（开放表达 / 拍照批改 / 跟读通关题）';

      return `
        <article class="pc-quest-card is-${subj}">
          <div class="pc-qc-head">
            <div class="pc-qc-tags">
              <span class="pc-num-badge">#${orderNum}</span>
              ${badgePrefix ? `<span class="pc-room-badge">${escapeHtml(badgePrefix)}</span>` : ''}
              <span class="zone-pill">${subjLbl}</span>
              <span class="pc-type-badge">${escapeHtml(this.getQuestTypeCnLabel(q))}</span>
              ${q.challenge ? '<span class="challenge-pill" style="font-size:0.68rem;padding:1px 6px;">🔥 进阶</span>' : ''}
              ${statusHtml}
            </div>
            <button type="button" class="pc-try-btn" data-pc-try-quest="${escapeHtml(q.id)}">🧪 试做此题</button>
          </div>
          <div class="pc-qc-title">${escapeHtml(cleanQuestDisplayTitle(q.title || q.char || q.id, subj === 'en'))}</div>
          <div class="pc-qc-body">${prev.stemHtml}</div>
          <div class="pc-qc-ans">
            <strong>标准答案：</strong>${escapeHtml(finalAns)}
            ${std && std.explanation ? `<div class="pc-qc-exp">解析：${escapeHtml(std.explanation)}</div>` : ''}
          </div>
        </article>
      `;
    };

    let bodyHtml = '';
    if (questList.length === 0) {
      bodyHtml = `<div class="settings-panel" style="color:#90caf9;">当前单元暂未加载到${isUpgradeMode ? '升级进阶' : '基础'}题库。</div>`;
    } else if (this.catalogGroupBy === 'room') {
      const rooms = buildDungeonRooms(stageObj, questList, { isUpgradeMode });
      bodyHtml = rooms
        .map((rm) => {
          const shown = rm.quests.filter(filterFn);
          if (shown.length === 0) return '';
          return `
            <section class="pc-group-section">
              <div class="pc-group-head">
                <strong>${rm.icon} ${escapeHtml(rm.title)}</strong>
                <span class="zone-pill gold">共 ${shown.length} 题 · 掉落${escapeHtml(rm.gear?.name || '神装')}</span>
              </div>
              <div class="pc-cards-grid">
                ${shown.map((q, i) => renderCard(q, i + 1, rm.title.replace(/^房间\d+·/, ''))).join('')}
              </div>
            </section>
          `;
        })
        .join('');
    } else {
      const groups = [
        { key: 'math', title: '📐 数学', arr: questList.filter((q) => (q._subject || 'math') === 'math') },
        { key: 'cn', title: '📖 语文', arr: questList.filter((q) => q._subject === 'cn') },
        { key: 'en', title: '🔤 英语', arr: questList.filter((q) => q._subject === 'en') }
      ];
      bodyHtml = groups
        .filter((g) => (subjFilter === 'all' || g.key === subjFilter) && g.arr.length > 0)
        .map(
          (g) => `
          <section class="pc-group-section">
            <div class="pc-group-head">
              <strong>${g.title}</strong>
              <span class="zone-pill gold">共 ${g.arr.length} 题</span>
            </div>
            <div class="pc-cards-grid">
              ${g.arr.map((q, i) => renderCard(q, i + 1, '')).join('')}
            </div>
          </section>
        `
        )
        .join('');
    }

    const totalShown = questList.filter(filterFn).length;
    const gem = getGemByStageId(stageObj.id);
    pane.innerHTML = `
      <div class="pc-shell">
        <div class="pc-stage-strip">${stageStripHtml}</div>

        <div class="settings-panel pc-toolbar-card">
          <div class="pc-tb-top">
            <div>
              <h3 style="margin:0;">${gem.icon} ${escapeHtml(stageObj.shortTag)} · ${escapeHtml(stageObj.title)}（当前显示 ${totalShown} / ${questList.length} 题）</h3>
              <small style="color:#9ec5f8;">${escapeHtml(stageObj.desc || '')}</small>
            </div>
            <button type="button" id="btn-pc-try-unit" class="tool-btn primary-fire-btn" style="min-height:42px;white-space:nowrap;">
              🧪 家长亲自试做本单元 ▶
            </button>
          </div>

          <div class="pc-tb-filters">
            <div class="pa-cat-pills">
              <button type="button" class="pa-pill is-small ${!isUpgradeMode ? 'active' : ''}" data-pc-mode="normal">📘 基础闯关题</button>
              <button type="button" class="pa-pill is-small ${isUpgradeMode ? 'active' : ''}" data-pc-mode="upgrade">👑 升级进阶题</button>
            </div>
            <div class="pa-cat-pills">
              <button type="button" class="pa-pill is-small ${subjFilter === 'all' ? 'active' : ''}" data-pc-subj="all">全部学科</button>
              <button type="button" class="pa-pill is-small ${subjFilter === 'math' ? 'active' : ''}" data-pc-subj="math">📐 数学</button>
              <button type="button" class="pa-pill is-small ${subjFilter === 'cn' ? 'active' : ''}" data-pc-subj="cn">📖 语文</button>
              <button type="button" class="pa-pill is-small ${subjFilter === 'en' ? 'active' : ''}" data-pc-subj="en">🔤 英语</button>
            </div>
            <div class="pa-cat-pills">
              <button type="button" class="pa-pill is-small ${this.catalogGroupBy === 'room' ? 'active' : ''}" data-pc-group="room">🧭 按迷宫4间房</button>
              <button type="button" class="pa-pill is-small ${this.catalogGroupBy === 'subject' ? 'active' : ''}" data-pc-group="subject">📚 按三科分组</button>
            </div>
          </div>
        </div>

        <div class="pc-body-wrap">${bodyHtml}</div>
      </div>
    `;

    pane.querySelectorAll('[data-pc-stage]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.catalogStageId = btn.getAttribute('data-pc-stage') || 'stage1';
        this.renderCatalogTab();
      });
    });
    pane.querySelectorAll('[data-pc-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.catalogMode = btn.getAttribute('data-pc-mode') || 'normal';
        this.renderCatalogTab();
      });
    });
    pane.querySelectorAll('[data-pc-subj]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.catalogSubject = btn.getAttribute('data-pc-subj') || 'all';
        this.renderCatalogTab();
      });
    });
    pane.querySelectorAll('[data-pc-group]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.catalogGroupBy = btn.getAttribute('data-pc-group') || 'room';
        this.renderCatalogTab();
      });
    });
    document.getElementById('btn-pc-try-unit')?.addEventListener('click', () => {
      this.openPracticeSandbox({ stageId: stageObj.id, mode: this.catalogMode, questId: '' });
    });
    pane.querySelectorAll('[data-pc-try-quest]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const qid = btn.getAttribute('data-pc-try-quest') || '';
        this.openPracticeSandbox({ stageId: stageObj.id, mode: this.catalogMode, questId: qid });
      });
    });
  }

  // --------------------------------------------------------------------------
  // 标签页 4.5：🧪 家长试做独立沙盒（进度与孩子/云端 100% 物理隔离）
  // --------------------------------------------------------------------------
  buildPracticeSandboxUrl() {
    const qp = new URLSearchParams();
    qp.set('sandbox', 'parent');
    if (this.practiceStageId) qp.set('stage', this.practiceStageId);
    qp.set('mode', this.practiceMode === 'upgrade' ? 'upgrade' : 'normal');
    if (this.practiceQuestId) qp.set('quest', this.practiceQuestId);
    qp.set('n', String(this.practiceNonce || 1));
    qp.set('v', 'v56');
    return `index.html?${qp.toString()}`;
  }

  openPracticeSandbox({ stageId = 'stage1', mode = 'normal', questId = '' } = {}) {
    this.practiceStageId = CURRICULUM_STAGES.some((s) => s.id === stageId) ? stageId : 'stage1';
    this.practiceMode = mode === 'upgrade' ? 'upgrade' : 'normal';
    this.practiceQuestId = String(questId || '').trim();
    this.practiceNonce = (this.practiceNonce || 1) + 1;
    this.practiceMounted = true;
    this.activateTab('practice', { fromScroll: false, smooth: true });
    this.renderPracticeTab({ forceReload: true });
  }

  renderPracticeTab({ forceReload = false } = {}) {
    const pane = document.getElementById('parent-pane-practice');
    if (!pane) return;

    const existingIframe = document.getElementById('parent-sandbox-iframe');
    const targetUrl = this.buildPracticeSandboxUrl();

    if (!forceReload && existingIframe && pane.dataset.practiceReady === '1') {
      // 保留当前试做现场，避免切换选项卡时把家长做到一半的题冲掉
      const selStage = document.getElementById('pp-practice-stage');
      const selMode = document.getElementById('pp-practice-mode');
      if (selStage) selStage.value = this.practiceStageId;
      if (selMode) selMode.value = this.practiceMode;
      return;
    }

    this.practiceMounted = true;
    const stageOptionsHtml = CURRICULUM_STAGES.map((st, idx) => {
      const gem = getGemByStageId(st.id);
      return `<option value="${st.id}" ${st.id === this.practiceStageId ? 'selected' : ''}>${gem.icon} 第${idx + 1}单元 · ${escapeHtml(st.title)}</option>`;
    }).join('');

    pane.dataset.practiceReady = '1';
    pane.innerHTML = `
      <div class="pp-practice-shell ${this.practiceExpanded ? 'pp-practice-fullscreen' : ''}">
        <div class="pp-practice-toolbar">
          <div class="pp-practice-badge">🛡️ 家长试做沙盒 · 与孩子进度/云端 100% 互不影响</div>
          <div class="pp-practice-controls">
            <select id="pp-practice-stage" aria-label="选择试做单元">${stageOptionsHtml}</select>
            <select id="pp-practice-mode" aria-label="选择试做版本">
              <option value="normal" ${this.practiceMode !== 'upgrade' ? 'selected' : ''}>📘 基础闯关版</option>
              <option value="upgrade" ${this.practiceMode === 'upgrade' ? 'selected' : ''}>👑 升级进阶版</option>
            </select>
            <button type="button" id="btn-pp-practice-reset" class="tool-btn" style="min-height:36px;padding:4px 10px;font-size:0.8rem;">🔄 重置试做进度</button>
            <button type="button" id="btn-pp-practice-expand" class="tool-btn primary-fire-btn" style="min-height:36px;padding:4px 12px;font-size:0.8rem;">
              ${this.practiceExpanded ? '🗗 退出全屏试做' : '⛶ 放大全屏试做'}
            </button>
          </div>
        </div>
        <div class="pp-practice-stage-wrap">
          <iframe
            id="parent-sandbox-iframe"
            class="pp-practice-iframe"
            src="${escapeHtml(targetUrl)}"
            title="家长试做独立沙盒"
            allow="microphone; camera; fullscreen"
          ></iframe>
        </div>
      </div>
    `;

    document.getElementById('pp-practice-stage')?.addEventListener('change', (e) => {
      this.practiceStageId = e.target.value || 'stage1';
      this.practiceQuestId = '';
      this.practiceNonce += 1;
      const ifr = document.getElementById('parent-sandbox-iframe');
      if (ifr) ifr.src = this.buildPracticeSandboxUrl();
    });

    document.getElementById('pp-practice-mode')?.addEventListener('change', (e) => {
      this.practiceMode = e.target.value === 'upgrade' ? 'upgrade' : 'normal';
      this.practiceQuestId = '';
      this.practiceNonce += 1;
      const ifr = document.getElementById('parent-sandbox-iframe');
      if (ifr) ifr.src = this.buildPracticeSandboxUrl();
    });

    document.getElementById('btn-pp-practice-reset')?.addEventListener('click', () => {
      try {
        window.sessionStorage.removeItem('rg_psbx_settings_v1');
        window.sessionStorage.removeItem('rg_psbx_progress_v1');
        window.sessionStorage.removeItem('rg_psbx_analytics_v1');
        window.sessionStorage.removeItem('rg_psbx_resume_v1');
      } catch (_e) {}
      this.practiceQuestId = '';
      this.practiceNonce += 1;
      const ifr = document.getElementById('parent-sandbox-iframe');
      if (ifr) ifr.src = this.buildPracticeSandboxUrl();
      if (this.onToast) this.onToast('🔄 已清空沙盒试做进度（孩子真实记录丝毫未动）！');
    });

    document.getElementById('btn-pp-practice-expand')?.addEventListener('click', () => {
      this.practiceExpanded = !this.practiceExpanded;
      const shell = pane.querySelector('.pp-practice-shell');
      const btn = document.getElementById('btn-pp-practice-expand');
      shell?.classList.toggle('pp-practice-fullscreen', this.practiceExpanded);
      if (btn) btn.textContent = this.practiceExpanded ? '🗗 退出全屏试做' : '⛶ 放大全屏试做';
    });
  }

  // --------------------------------------------------------------------------
  // 标签页 2：📝 错题深度回顾（原题全貌 + 如何错的）与全站逐题标准答案
  // --------------------------------------------------------------------------
  renderDetailsTab() {
    const pane = document.getElementById('parent-pane-details');
    if (!pane) return;

    const analytics = this.getAnalytics();
    const progress = this.getProgress();
    const qRecords = analytics.quests || {};
    const tutorLogs = Array.isArray(analytics.tutorLogs) ? analytics.tutorLogs : [];
    const completedSet = new Set();
    Object.values(progress.completedQuests || {}).forEach((arr) => (arr || []).forEach((id) => completedSet.add(id)));

    const totalWrongQuestCount = this.catalogCache.filter((item) => {
      const rec = qRecords[item.quest.id];
      return Boolean(rec && (rec.wrongCount || 0) > 0);
    }).length;

    const kw = this.filterKeyword.trim().toLowerCase();
    const filtered = this.catalogCache.filter((item) => {
      if (this.filterStage !== 'all' && item.stageId !== this.filterStage) return false;
      if (this.filterSubject !== 'all' && item.subject !== this.filterSubject) return false;
      const rec = qRecords[item.quest.id];
      if (this.filterOnlyWrong && (!rec || (rec.wrongCount || 0) === 0)) return false;
      if (kw) {
        const hay = `${item.stageTitle} ${item.quest.title || ''} ${item.quest.storyPrompt || ''} ${item.quest.promptCn || ''} ${item.quest.expression || ''} ${item.quest.char || ''} ${item.stdAnswer.shortAnswer}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });

    // 错题深度回顾模式下，按“错答次数多 + 最近出错”排序，最需要复习的排在最上面！
    const sortedFiltered = this.filterOnlyWrong
      ? [...filtered].sort((a, b) => {
          const rA = qRecords[a.quest.id] || {};
          const rB = qRecords[b.quest.id] || {};
          const wcDiff = (rB.wrongCount || 0) - (rA.wrongCount || 0);
          if (wcDiff !== 0) return wcDiff;
          return String(rB.lastAttemptAt || '').localeCompare(String(rA.lastAttemptAt || ''));
        })
      : filtered;

    const makeStatusBadge = (item, rec) => {
      const solved = completedSet.has(item.quest.id) || Boolean(rec && rec.solved);
      if (!solved) {
        return rec && rec.attempts > 0
          ? '<span class="zone-pill danger-pill">⏳ 挑战中未过</span>'
          : '<span style="color:#78909c;">未开始</span>';
      }
      if (rec && rec.tutorAssisted && rec.independentStar) return '<span class="zone-pill gold">⭐ 复盘赢回金星</span>';
      if (rec && rec.tutorAssisted && !rec.independentStar) return '<span class="zone-pill" style="border-color:#ffd54f;color:#ffe082;">🤝 爸爸助攻过关</span>';
      if (rec && rec.firstTrySolved) return '<span class="zone-pill gold">⭐ 独立一次全对</span>';
      return '<span class="zone-pill" style="border-color:#00e676;color:#b9f6ca;">✅ 已订正过关</span>';
    };

    const wrongCardsHtml = sortedFiltered
      .map((item) => {
        const rec = qRecords[item.quest.id];
        const statusBadge = makeStatusBadge(item, rec);
        const titleStr = cleanQuestDisplayTitle(item.quest.title || item.quest.char || item.quest.id, item.subject === 'en');
        return `
          <article class="pd-wrong-card ${rec && rec.wrongCount >= 3 ? 'is-severe' : ''}">
            <header class="pd-wc-head">
              <div class="pd-wc-title-row">
                <span class="zone-pill">${escapeHtml(item.stageTag)}</span>
                <span class="zone-pill">${SUBJECT_CN[item.subject] || '综合'} #${item.indexInStage}</span>
                ${item.quest.challenge ? '<span class="challenge-pill">进阶</span>' : ''}
                <h4>${escapeHtml(titleStr)}</h4>
              </div>
              <div class="pd-wc-stats">
                ${statusBadge}
                <span class="pd-wc-stat-pill danger">错 <strong>${rec ? rec.wrongCount : 0}</strong> 次 / 试 ${rec ? rec.attempts : 0} 次</span>
                <span class="pd-wc-stat-pill">⏱️ 耗时 ${formatDuration(rec ? rec.totalTimeSec : 0)}${rec && rec.firstActionSec > 0 ? `（首思 ${rec.firstActionSec}s）` : ''}</span>
              </div>
            </header>

            <div class="pd-wc-body">
              <section class="pd-wc-section pd-wc-stem">
                <div class="pd-section-tag">📄 完整原题</div>
                ${buildFullQuestStemHtml(item.quest, item.subject, rec, { compact: false })}
              </section>

              <section class="pd-wc-section pd-wc-process">
                <div class="pd-section-tag is-danger">❌ 孩子是如何错的（历次错答与思考过程）</div>
                ${buildWrongDetailProcessHtml(rec, item.quest, tutorLogs)}
              </section>

              <section class="pd-wc-section pd-wc-answer">
                <div class="pd-section-tag is-ok">✅ 标准答案与家长辅导要点</div>
                <div class="pd-ans-main">${escapeHtml(item.stdAnswer.shortAnswer)}</div>
                ${item.stdAnswer.explanation ? `<p class="pd-ans-exp">${escapeHtml(item.stdAnswer.explanation)}</p>` : ''}
                ${!item.stdAnswer.explanation && item.quest.local_hint ? `<p class="pd-ans-exp">💡 讲解提示：${escapeHtml(item.quest.local_hint)}</p>` : ''}
              </section>
            </div>
          </article>
        `;
      })
      .join('');

    const rowsHtml = sortedFiltered
      .map((item) => {
        const rec = qRecords[item.quest.id];
        const statusBadge = makeStatusBadge(item, rec);
        return `
          <tr>
            <td style="white-space:nowrap;"><strong>${escapeHtml(item.stageTag)}</strong><br/><small style="color:#90caf9;">${SUBJECT_CN[item.subject]} #${item.indexInStage}</small></td>
            <td style="min-width:260px;max-width:420px;">
              <strong style="color:#fff;">${escapeHtml(cleanQuestDisplayTitle(item.quest.title || item.quest.char || item.quest.id, item.subject === 'en'))}</strong>
              ${item.quest.challenge ? ' <span class="challenge-pill" style="font-size:0.65rem;padding:1px 6px;">进阶</span>' : ''}
              <div style="margin-top:4px;">${buildFullQuestStemHtml(item.quest, item.subject, rec, { compact: true })}</div>
            </td>
            <td style="white-space:nowrap;">${statusBadge}</td>
            <td style="white-space:nowrap;">
              尝试 ${rec ? rec.attempts : 0} / 错 <strong style="color:${rec && rec.wrongCount > 0 ? '#ff8a80' : '#b9f6ca'};">${rec ? rec.wrongCount : 0}</strong><br/>
              <small style="color:#90caf9;">耗时 ${formatDuration(rec ? rec.totalTimeSec : 0)}</small>
              ${rec && rec.firstActionSec > 0 ? `<br/><small style="color:#80d8ff;">首思 ${rec.firstActionSec}秒</small>` : ''}
              ${rec && rec.tutorCount > 0 ? `<br/><small style="color:#ffd54f;">💬 问导师 ${rec.tutorCount} 次</small>` : ''}
              ${rec && rec.revealedAnswer ? '<br/><small style="color:#ffd54f;">已看答案</small>' : rec && rec.usedHint ? '<br/><small style="color:#80d8ff;">已看提示</small>' : ''}
            </td>
            <td style="color:#ffcdd2;min-width:240px;max-width:340px;">
              ${buildWrongDetailProcessHtml(rec, item.quest, tutorLogs)}
            </td>
            <td style="color:#b9f6ca;max-width:260px;">
              <strong>${escapeHtml(item.stdAnswer.shortAnswer)}</strong>
              ${item.stdAnswer.explanation ? `<div style="color:#90caf9;font-size:0.74rem;margin-top:2px;">${escapeHtml(item.stdAnswer.explanation)}</div>` : ''}
            </td>
          </tr>
        `;
      })
      .join('');

    const isCardMode = this.detailsViewMode === 'wrong_cards';
    const isExamArchiveMode = this.detailsViewMode === 'exam_archives';

    const examEntries = Object.entries(qRecords)
      .filter(([, r]) => r && r.examArchive && typeof r.examArchive === 'object')
      .map(([qid, r]) => ({ qid, rec: r, ex: r.examArchive }))
      .sort((a, b) => String(b.ex.updatedAt || b.ex.submittedAt || '').localeCompare(String(a.ex.updatedAt || a.ex.submittedAt || '')));

    const quadLabel = (q) => {
      if (q === 'both_ok') return '<span class="zone-pill gold">🏆 初作全对</span>';
      if (q === 'ans_ok_kw_bad') return '<span class="zone-pill" style="border-color:#fbbf24;color:#fde047;">🖍️ 答对字错</span>';
      if (q === 'ans_bad_kw_ok') return '<span class="zone-pill" style="border-color:#38bdf8;color:#bae6fd;">🧮 字对答错</span>';
      return '<span class="zone-pill danger-pill">⚠️ 双错需订正</span>';
    };

    const examCardsHtml = examEntries.length
      ? examEntries
          .map(({ qid, ex }, ei) => {
            const ansTxt = Object.entries(ex.initialAnswers || {})
              .map(([k, v]) => `${k}=${v}`)
              .join('，');
            const photos = Array.isArray(ex.photoMediaItems) ? ex.photoMediaItems : [];
            const dadTips = Array.isArray(ex.dadTips) ? ex.dadTips : [];
            const revs = Array.isArray(ex.revisions) ? ex.revisions : [];
            return `
              <article class="pd-wrong-card pd-exam-arc-card">
                <header class="pd-wc-head">
                  <div class="pd-wc-title-row">
                    <span class="zone-pill">${escapeHtml(ex.examTitle || ex.examId)}</span>
                    <span class="zone-pill">${SUBJECT_CN[ex.subject] || '综合'}</span>
                    <h4>${escapeHtml(ex.questTitle || qid)}</h4>
                  </div>
                  <div class="pd-wc-stats">
                    ${quadLabel(ex.quadrant)}
                    <span class="pd-wc-stat-pill">⏱️ ${formatDuration(ex.elapsedSec || 0)}</span>
                    <span class="pd-wc-stat-pill">📅 ${escapeHtml(String(ex.submittedAt || '').slice(5, 16).replace('T', ' '))}</span>
                  </div>
                </header>
                <div class="pd-wc-body">
                  <section class="pd-wc-section pd-wc-stem">
                    <div class="pd-section-tag">📄 原题与配图</div>
                    <p style="margin:0;white-space:pre-line;font-size:0.86rem;line-height:1.5;">${escapeHtml(ex.storyPrompt || '')}</p>
                    ${ex.image ? `<img src="${escapeHtml(ex.image)}" style="max-width:100%;max-height:160px;border-radius:8px;margin-top:6px;background:#fff;padding:4px;" />` : ''}
                  </section>
                  <section class="pd-wc-section pd-wc-process">
                    <div class="pd-section-tag is-danger">🔍 初作过程（不管对错完整留档）</div>
                    <div style="font-size:0.82rem;line-height:1.55;">
                      <div><strong>划重点：</strong>${ex.mode === 'deep4' ? `${ex.initialKeywordOk ? '✅ 抓准' : '❌ 偏差'}「${escapeHtml(ex.initialTrapPicked || '未划')}」` : '（基础直填题免划）'}</div>
                      ${ex.spokenText ? `<div><strong>🎙️ 口述思路：</strong>“${escapeHtml(ex.spokenText)}”</div>` : ''}
                      <div><strong>初填答案：</strong>${ex.initialAnswerOk ? '✅' : '❌'} ${escapeHtml(ansTxt || '（纸写拍照提交）')}</div>
                      ${
                        photos.length
                          ? `<div class="pd-arc-photos" data-pd-arc-idx="${ei}">
                              <strong style="display:block;margin-top:6px;">📷 手写照片（${photos.length} 张，点击放大）：</strong>
                              <div class="pd-arc-photo-grid" id="pd-arc-pg-${ei}">
                                ${photos.map((_, pi) => `<span class="pd-arc-ph-loading" data-pd-ph-slot="${ei}_${pi}">⏳ 加载照片 ${pi + 1}...</span>`).join('')}
                              </div>
                            </div>`
                          : ''
                      }
                    </div>
                  </section>
                  <section class="pd-wc-section pd-wc-answer">
                    <div class="pd-section-tag is-ok">👨‍👦 爸爸提示与订正轨迹</div>
                    ${
                      dadTips.length
                        ? dadTips
                            .map((t, ti) => `<div class="pd-rel-log-item"><strong>提示 ${ti + 1}：</strong><p>${escapeHtml(t.text || '')}</p>${t.ocrSnippet ? `<small>照片识别：${escapeHtml(t.ocrSnippet)}</small>` : ''}</div>`)
                            .join('')
                        : '<div style="font-size:0.8rem;color:#94a3b8;">未求助爸爸头像</div>'
                    }
                    ${
                      revs.length
                        ? `<div style="margin-top:6px;font-size:0.8rem;">${revs
                            .map((rv, ri) => `<div>${rv.ok ? '✅' : '🔁'} 订正${ri + 1}：${escapeHtml(rv.note || '')}${rv.usedDadTip ? '（听提示后）' : ''}</div>`)
                            .join('')}</div>`
                        : ''
                    }
                  </section>
                </div>
              </article>
            `;
          })
          .join('')
      : '<div class="pd-empty-wrong-state">还没有第 2 赛季期末考卷作答记录哦！孩子交卷后，所有题目的初作关键字、口述思路、多张手写算式照片、爸爸提示和历次订正轨迹都会自动归档到这里！</div>';

    pane.innerHTML = `
      <div class="pd-mode-switch-bar">
        <div class="pd-mode-tabs">
          <button type="button" id="btn-pd-mode-exam" class="pd-mode-tab ${isExamArchiveMode ? 'active' : ''}">
            📝 期末考卷全过程档案（含手写多图 · ${examEntries.length} 题）
          </button>
          <button type="button" id="btn-pd-mode-cards" class="pd-mode-tab ${isCardMode ? 'active' : ''}">
            ❌ 错题全景复盘卡（原题+怎么错的 · 共 ${totalWrongQuestCount} 题）
          </button>
          <button type="button" id="btn-pd-mode-table" class="pd-mode-tab ${!isCardMode && !isExamArchiveMode ? 'active' : ''}">
            📋 全部题库明细表（${this.catalogCache.length} 题）
          </button>
        </div>
        ${
          sortedFiltered.length > 0
            ? `<button type="button" id="btn-pd-copy-wrongs" class="tool-btn" style="min-height:36px;font-size:0.8rem;">📋 复制当前列表（含原题+错因+答案）</button>`
            : ''
        }
      </div>

      ${
        isExamArchiveMode
          ? `<div class="pd-wrong-cards-grid">${examCardsHtml}</div>`
          : `
      <div class="parent-filter-row">
        <select id="flt-stage">
          <option value="all">全部关卡 + 小鸟世界</option>
          ${CURRICULUM_STAGES.map(
            (st) => `<option value="${st.id}" ${this.filterStage === st.id ? 'selected' : ''}>${st.shortTag} · ${st.title}</option>`
          ).join('')}
          <option value="bird_rescue" ${this.filterStage === 'bird_rescue' ? 'selected' : ''}>🐦 小鸟世界 · 八大应用题30题</option>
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
        <input type="search" id="flt-keyword" value="${escapeHtml(this.filterKeyword)}" placeholder="搜索原题文字、题名或答案..." style="flex:1;min-width:160px;" />
        <span style="font-size:0.8rem;color:#90caf9;">当前显示 <strong>${sortedFiltered.length}</strong> / ${this.catalogCache.length} 题</span>
      </div>

      ${
        isCardMode
          ? `
            <div class="pd-wrong-cards-grid">
              ${
                wrongCardsHtml ||
                `<div class="pd-empty-wrong-state">
                  ${
                    this.filterOnlyWrong && totalWrongQuestCount === 0
                      ? '🌟 太棒啦！目前没有任何错题记录！点击上方「📋 全部题库明细表」可随时查阅全站所有原题与标准答案。'
                      : '当前筛选条件下暂无匹配题目，可点清空搜索或切换关卡查看。'
                  }
                </div>`
              }
            </div>
          `
          : `
            <div class="pp-table-swipe-tip">👈 手机端可左右滑动表格，查看完整原题、错因轨迹与标准答案</div>
            <div class="parent-table-wrap">
              <table class="parent-detail-table">
                <thead>
                  <tr>
                    <th>关卡/科目</th>
                    <th>📄 完整原题内容</th>
                    <th>状态</th>
                    <th>作答/耗时</th>
                    <th>❌ 如何错的与过程轨迹</th>
                    <th>✅ 标准答案与解析</th>
                  </tr>
                </thead>
                <tbody>
                  ${rowsHtml || '<tr><td colspan="6" style="text-align:center;padding:24px;color:#90caf9;">当前筛选条件下暂无题目。</td></tr>'}
                </tbody>
              </table>
            </div>
          `
      }
      `
      }
    `;

    document.getElementById('btn-pd-mode-exam')?.addEventListener('click', () => {
      this.detailsViewMode = 'exam_archives';
      this.renderDetailsTab();
    });
    if (isExamArchiveMode && examEntries.length > 0) {
      // 异步跨端加载多张手写照片并支持点击灯箱放大
      examEntries.forEach(({ ex }, ei) => {
        (ex.photoMediaItems || []).forEach(async (item, pi) => {
          const slot = pane.querySelector(`[data-pd-ph-slot="${ei}_${pi}"]`);
          if (!slot) return;
          try {
            const url = await resolveHomeworkMediaUrl(item, this.getSettings());
            if (!url) {
              slot.textContent = '（照片暂未同步）';
              return;
            }
            const img = document.createElement('img');
            img.src = url;
            img.className = 'pd-arc-ph-thumb';
            img.alt = `手写照片 ${pi + 1}`;
            img.addEventListener('click', () => {
              const lb = document.createElement('div');
              lb.className = 'pd-photo-lightbox';
              lb.innerHTML = `<img src="${url}" alt="放大查看" /><span>点击任意位置关闭</span>`;
              lb.addEventListener('click', () => lb.remove());
              document.body.appendChild(lb);
            });
            slot.replaceWith(img);
          } catch (_e) {
            slot.textContent = '（加载失败）';
          }
        });
      });
    }

    document.getElementById('btn-pd-mode-cards')?.addEventListener('click', () => {
      this.detailsViewMode = 'wrong_cards';
      this.filterOnlyWrong = true;
      this.renderDetailsTab();
    });
    document.getElementById('btn-pd-mode-table')?.addEventListener('click', () => {
      this.detailsViewMode = 'table';
      this.filterOnlyWrong = false;
      this.renderDetailsTab();
    });
    document.getElementById('btn-pd-copy-wrongs')?.addEventListener('click', async () => {
      const lines = sortedFiltered.slice(0, 60).map((item, i) => {
        const rec = qRecords[item.quest.id];
        const stem = [item.quest.storyPrompt, item.quest.scenarioCn, item.quest.promptCn, item.quest.expression, item.quest.promptEn]
          .filter(Boolean)
          .join(' | ');
        const wrongList = (rec?.wrongHistory || []).map((h, hi) => `第${hi + 1}次:${translateWrongAnswerText(h.answer, item.quest)}`).join('；') || '无';
        return `${i + 1}. [${item.stageTag}·${SUBJECT_CN[item.subject]}] ${cleanQuestDisplayTitle(item.quest.title || item.quest.id, item.subject === 'en')}\n   原题：${stem || '见题名'}\n   如何错的：错${rec?.wrongCount || 0}次（${wrongList}）\n   标准答案：${item.stdAnswer.shortAnswer}${item.stdAnswer.explanation ? `（${item.stdAnswer.explanation}）` : ''}`;
      });
      try {
        await navigator.clipboard.writeText(lines.join('\n\n'));
        if (this.onToast) this.onToast(`✅ 已复制 ${lines.length} 道错题（含原题+错因+答案），可直接发微信或打印！`);
      } catch (_e) {
        if (this.onToast) this.onToast('⚠️ 浏览器限制剪贴板，请手动长按复制。');
      }
    });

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
