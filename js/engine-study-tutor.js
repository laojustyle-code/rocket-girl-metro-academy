// ============================================================================
// engine-study-tutor.js — v43 爸爸原题指认 + 分科 4 阶精准引导 + 紧凑底角气泡
// - 通用入口：不遮挡原答题页，多题/多词/多小题页先亮呼吸金框让孩子用手指点哪题不会
// - 数学 4 阶：彩色逐句带读（讯飞 IAT 核对数字与字眼，可降级本地声波）→ 荧光圈关键词 → 分步骨架 → 完整讲透
// - 语文写字 4 阶：语境组词（绝不露字）→ 拆偏旁避坑 → 3 秒记忆闪卡 → 笔顺示范
// - 语文看图说话/写话 4 阶：四要素逐问 → 3 节句式小火车 → 好词他景造句 → 半句接龙/听范例复述
// - 语文阅读理解：原文句子原地荧光高亮定位
// ============================================================================

import {
  resolveTutorPersona,
  chatWithStudyTutor,
  maskSecretTextForStudent,
  extractSecretWordTokens
} from './api-deepseek.js?v=v61';
import { stopVoice } from './asset-manager.js?v=v56';
import {
  detectTutorTrack,
  collectPickableTargets,
  verifyMathReadingMatch,
  buildColoredSegmentsHtml,
  buildKeywordHighlightHtml,
  buildColoredMathExprHtml,
  buildSentenceTrainData,
  buildFourElementQuestions,
  getOtherSceneExample,
  findBestPassageSentenceIndices,
  findBestEnglishPassageSentenceIndices,
  runLocalVolumeReadCheck,
  buildCnWriteHintCopy,
  buildCnBasicHintCopy,
  explainMathFullWithDad
} from './engine-tutor-guided.js?v=v56';

const DEFAULT_THINK_GUARD_SEC = 15;

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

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

function isSecretWordQuest(quest = {}) {
  const { zhTokens, enTokens } = extractSecretWordTokens(quest);
  return zhTokens.length > 0 || enTokens.length > 0;
}

function shouldBlockKeyboardInput(quest = {}, guidedTrack = '') {
  if (!quest || typeof quest !== 'object') return false;
  if (quest.noKeyboardInput === true) return true;
  if (guidedTrack === 'cn_write') return true;
  if (isSecretWordQuest(quest)) return true;
  const t = String(quest.type || '').toLowerCase();
  if (/^(cn_write|cn_dictation|cn_handwrite|cn_writing|dictation|photo_sheet)$/.test(t)) return true;
  if (quest.subject === 'cn' && /(看拼音|写词|听写|默写|同音字|看图写话|组词)/.test(String(quest.title || quest.category || ''))) {
    return true;
  }
  return false;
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

export class StudyTutorDrawer {
  constructor({
    fabEl,
    drawerEl,
    iseRecorder,
    getSettings,
    getRuntimeErrors,
    onTutorExchange,
    onEarlyGuardTap,
    onBugReported,
    onPickTarget,
    onHardCharRecorded,
    onMathFullExplained,
    onInsertTrainDraft,
    onSwitchReadMode,
    onDadCasualChat
  }) {
    this.fabEl = fabEl;
    this.drawerEl = drawerEl;
    this.iseRecorder = iseRecorder;
    this.getSettings = getSettings || (() => ({}));
    this.getRuntimeErrors = getRuntimeErrors || (() => []);
    this.onTutorExchange = onTutorExchange || null;
    this.onEarlyGuardTap = onEarlyGuardTap || null;
    this.onBugReported = onBugReported || null;
    this.onPickTarget = onPickTarget || null;
    this.onHardCharRecorded = onHardCharRecorded || null;
    this.onMathFullExplained = onMathFullExplained || null;
    this.onInsertTrainDraft = onInsertTrainDraft || null;
    this.onSwitchReadMode = onSwitchReadMode || null;
    this.onDadCasualChat = onDadCasualChat || null;

    this.casualChatMode = false;
    this.casualChatRec = false;
    this.casualChatBusy = false;
    this.casualChatReply = '';

    this.currentStage = null;
    this.currentQuest = null;
    this.standardAnswer = '';
    this.subContextText = '';
    this.anchorSelector = '';
    this.wrongHistory = [];
    this.messages = [];
    this.isOpen = false;
    this.isExpanded = false;
    this.isBusy = false;
    this.isRecording = false;
    this.voiceMuted = false;

    this.questOpenedAt = Date.now();
    this.questWrongCount = 0;
    this.guidanceRound = 0;
    this.assistedThisQuest = false;
    this.guardTimer = null;
    this.guardTickTimer = null;
    this._pickingInProgress = false;
    this.userDraggedPos = null;
    this.enStep = 1;
    this.activeSubKey = '';
    this.activeMathQuestId = '';
    this.activeStemOrigText = '';
    this.activeExprOrigText = '';

    // v43 分科 4 阶与指题状态
    this.pickMode = false;
    this.pickedDictIdx = 0;
    this.pickCleanup = null;
    this.guidedStep = 0; // 0 = 未进分科阶梯，1..4 = 当前阶梯
    this.guidedTrack = 'general';
    this.activeStemEl = null;
    this.activeStemOrigHtml = '';
    this.activeExprEl = null;
    this.activeExprOrigHtml = '';
    this.highlightedSentEls = [];
    this.mathReadStatus = '';
    this.mathReadPassed = false;
    this.mathReadFails = 0;
    this.mathReadBusy = false;
    this.mathReadVolPct = 0;
    this.mathStep3Text = '';
    this.mathStep4Text = '';
    this.stopVolumeCheck = null;

    // 写字 3 秒闪卡与笔顺
    this.flashTimer = null;
    this.flashSecLeft = 0;
    this.flashRevealed = false;
    this.flashUsedOnce = false;
    this.strokeWriter = null;
    this.strokeCharIdx = 0;
    this.strokeFallbackTimer = null;
    this.asyncReqSeq = 0;
    this.enReadHlEls = [];

    // 看图说话/写话 4 阶状态
    this.feIdx = 0;
    this.trainItems = [];
    this.trainActiveIdx = 0;
    this.trainRecording = false;
    this.trainWordHint = '';
    this.trainSelectedWord = '';
    this.trainWordBusy = false;
    this.showFullSampleRelay = false;

    this.pointerEl = null;
    this.highlightedEl = null;
    this.repositionBound = () => {
      if (this.isOpen) {
        this.updateSmartDock();
        this.pointAtCurrentAnchor();
      }
    };

    this.ensurePointerElement();
    this.bindFab();
    this.refreshPersona();
  }

  ensurePointerElement() {
    if (typeof document === 'undefined') return null;
    let el = document.getElementById('dad-stage-pointer');
    if (!el) {
      el = document.createElement('div');
      el.id = 'dad-stage-pointer';
      el.className = 'dad-stage-pointer hidden';
      el.setAttribute('aria-hidden', 'true');
      el.innerHTML = `<span class="dad-ptr-ring"></span><span class="dad-ptr-hand">👆</span>`;
      document.body.appendChild(el);
    }
    this.pointerEl = el;
    return el;
  }

  hidePointer() {
    if (this.pointerEl) this.pointerEl.classList.add('hidden');
    if (this.highlightedEl) {
      this.highlightedEl.classList.remove('dad-pointed-target');
      this.highlightedEl = null;
    }
  }

  clearPickMode() {
    this.pickMode = false;
    if (this.pickCleanup) {
      try { this.pickCleanup(); } catch (_e) {}
      this.pickCleanup = null;
    }
    this.drawerEl?.classList.remove('is-pick-bar');
    document.querySelectorAll('.dad-pickable-target').forEach((el) => {
      el.classList.remove('dad-pickable-target');
    });
  }

  clearDomHighlights() {
    if (this.activeStemEl && this.activeStemEl.isConnected && this.activeStemOrigHtml) {
      this.activeStemEl.innerHTML = this.activeStemOrigHtml;
    }
    this.activeStemEl = null;
    this.activeStemOrigHtml = '';
    if (this.activeExprEl && this.activeExprEl.isConnected && this.activeExprOrigHtml) {
      this.activeExprEl.innerHTML = this.activeExprOrigHtml;
    }
    this.activeExprEl = null;
    this.activeExprOrigHtml = '';
    this.highlightedSentEls.forEach((el) => el.classList.remove('tutor-passage-hl'));
    this.highlightedSentEls = [];
    document.querySelectorAll('.story-illustration-frame.dad-art-focus').forEach((el) => {
      el.classList.remove('dad-art-focus');
    });
    if (this.flashTimer) {
      window.clearInterval(this.flashTimer);
      this.flashTimer = null;
    }
    if (this.strokeFallbackTimer) {
      window.clearTimeout(this.strokeFallbackTimer);
      this.strokeFallbackTimer = null;
    }
    if (this.stopVolumeCheck) {
      try { this.stopVolumeCheck(); } catch (_e) {}
      this.stopVolumeCheck = null;
    }
    this.enReadHlEls = [];
  }

  resolveActiveEnglishWordObj(q = {}) {
    if (q && q._activeWordObj && q._activeWordObj.word) return q._activeWordObj;
    const hintWord = String(q?._activeSpellWord || '').toLowerCase();
    const list = q?.type === 'spell_en'
      ? (Array.isArray(q.words) ? q.words : [])
      : (Array.isArray(q.fillBlanks) ? q.fillBlanks : []);
    if (hintWord && list.length > 0) {
      const hit = list.find((w) => String(w?.word || '').toLowerCase() === hintWord);
      if (hit) return hit;
    }
    return list[0] || null;
  }

  clearSubQuestGuidanceCache() {
    this.asyncReqSeq += 1;
    this.mathStep3Text = '';
    this.mathStep4Text = '';
    this.mathReadPassed = false;
    this.mathReadStatus = '';
    this.mathReadFails = 0;
    this.mathReadBusy = false;
    this.mathReadVolPct = 0;
    this.flashRevealed = false;
    this.flashUsedOnce = false;
    this.flashSecLeft = 0;
    this.strokeCharIdx = 0;
    this.enStep = 1;
    this.feIdx = 0;
    this.trainWordHint = '';
    this.trainSelectedWord = '';
    this.trainWordBusy = false;
    this.showFullSampleRelay = false;
    const p = this.getPersona();
    this.messages = [
      {
        role: 'assistant',
        text: `嗨，我是${p.displayName}！点哪里卡住了随时告诉我～`,
        mood: 'calm',
        isBug: false
      }
    ];
  }

  resolveAnchorElement() {
    const activeMathCard =
      (this.anchorSelector && document.querySelector(this.anchorSelector)?.closest?.('.math-batch-card')) ||
      document.querySelector('.math-batch-card.is-active-card');
    if (activeMathCard && this.guidedTrack === 'math') {
      const innerStem = activeMathCard.querySelector('[data-tutor-stem="1"]');
      if (innerStem && innerStem.getBoundingClientRect().width >= 16) return innerStem;
      const innerExpr = activeMathCard.querySelector('[data-tutor-expr="1"]');
      if (innerExpr && innerExpr.getBoundingClientRect().width >= 16) return innerExpr;
      return activeMathCard;
    }

    const candidates = [
      this.anchorSelector,
      '.en-reading-q-prompt',
      '[data-tutor-stem="1"]',
      '.math-expr-box',
      '.story-illustration-frame',
      '.cn-dict-card:not(.is-ok)',
      '.cn-subq-prompt',
      '.cn-question-pane',
      '.en-spell-clue',
      '.en-fill-sentence',
      '.story-word-chip'
    ].filter(Boolean);

    for (const sel of candidates) {
      try {
        const el = document.querySelector(sel);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width >= 16 && rect.height >= 16 && rect.bottom > 0 && rect.right > 0) {
          return el;
        }
      } catch (_err) {}
    }
    return null;
  }

  pointAtCurrentAnchor() {
    if (!this.isOpen || this.pickMode || this.isQuietGuardActive()) {
      this.hidePointer();
      return;
    }
    const target = this.resolveAnchorElement();
    const ptr = this.ensurePointerElement();
    if (!target || !ptr) {
      this.hidePointer();
      return;
    }
    if (this.highlightedEl && this.highlightedEl !== target) {
      this.highlightedEl.classList.remove('dad-pointed-target');
    }
    target.classList.add('dad-pointed-target');
    this.highlightedEl = target;

    const r = target.getBoundingClientRect();
    // 避让数字输入槽、英语线索文字、九宫格地点池与底部键盘
    const isEnSentence = target.classList && (
      target.classList.contains('en-fill-sentence') ||
      target.classList.contains('en-spell-clue') ||
      target.classList.contains('en-reading-q-prompt')
    );
    const isGrid9Clues = Boolean(target.classList && target.classList.contains('grid9-clues-list'));
    const isFillSlot = Boolean(target.classList && target.classList.contains('cn-fill-slot'));
    const kbRect = document.querySelector('.math-batch-keypad-bar, .en-qwerty-wrap')?.getBoundingClientRect();
    const maxY = kbRect && kbRect.top > 120 ? kbRect.top - 52 : window.innerHeight - 52;
    const placeAbove = isEnSentence || isGrid9Clues || r.bottom + 14 > maxY;
    const handX = isEnSentence
      ? Math.max(24, Math.min(window.innerWidth - 40, r.left - 18))
      : isGrid9Clues
      ? Math.max(24, Math.min(window.innerWidth - 40, r.right - 26))
      : isFillSlot
      ? Math.max(24, Math.min(window.innerWidth - 40, r.right + 12))
      : Math.max(24, Math.min(window.innerWidth - 40, r.left + Math.min(36, r.width * 0.2)));
    const handY = isFillSlot
      ? Math.max(58, Math.min(maxY, Math.round(r.top + r.height * 0.2)))
      : placeAbove
      ? Math.max(58, Math.round(r.top - 34))
      : Math.max(66, Math.min(maxY, Math.round(r.bottom + 10)));
    ptr.style.left = `${Math.round(handX)}px`;
    ptr.style.top = `${handY}px`;
    ptr.classList.remove('hidden');
  }

  updateSmartDock() {
    if (!this.drawerEl || !this.isOpen) return;
    if (this.pickMode) {
      this.drawerEl.classList.add('is-pick-bar');
      this.drawerEl.classList.remove('is-compact');
      this.drawerEl.style.left = '';
      this.drawerEl.style.top = '';
      this.drawerEl.style.right = '';
      this.drawerEl.style.bottom = '';
      return;
    }
    this.drawerEl.classList.remove('is-pick-bar');
    if (this.isExpanded) {
      this.drawerEl.classList.remove('is-compact');
      this.drawerEl.style.left = '';
      this.drawerEl.style.top = '';
      this.drawerEl.style.right = '';
      this.drawerEl.style.bottom = '';
      return;
    }
    this.drawerEl.classList.add('is-compact');

    const dRect = this.drawerEl.getBoundingClientRect();
    const estW = Math.max(280, dRect.width || Math.min(324, window.innerWidth * 0.88));
    const estH = Math.max(160, dRect.height || 260);

    if (this.userDraggedPos) {
      const clampedL = Math.max(8, Math.min(window.innerWidth - estW - 8, this.userDraggedPos.left));
      const clampedT = Math.max(54, Math.min(window.innerHeight - estH - 8, this.userDraggedPos.top));
      this.drawerEl.style.left = `${Math.round(clampedL)}px`;
      this.drawerEl.style.top = `${Math.round(clampedT)}px`;
      this.drawerEl.style.right = 'auto';
      this.drawerEl.style.bottom = 'auto';
      return;
    }

    const kbEl = document.querySelector('.math-batch-keypad-bar');
    const enQwertyEl = document.querySelector('.en-qwerty-wrap');
    const kbRect = kbEl && kbEl.offsetParent !== null ? kbEl.getBoundingClientRect() : null;
    const isEnQwertyVisible = Boolean(enQwertyEl && enQwertyEl.offsetParent !== null);
    const safeBottom = kbRect && kbRect.top > 180
      ? Math.max(12, Math.min(180, Math.round(window.innerHeight - kbRect.top + 10)))
      : 12;

    const targetCard =
      (this.anchorSelector && document.querySelector(this.anchorSelector)?.closest?.('.math-batch-card')) ||
      document.querySelector('.math-batch-card.is-active-card') ||
      this.resolveAnchorElement();
    const rightBoard = document.querySelector('.grid9-board, .en-reading-q-col');
    const rightBoardVis = Boolean(rightBoard && rightBoard.offsetParent !== null);
    const grid9BoardEl = document.querySelector('.grid9-board');
    const isGrid9Vis = Boolean(grid9BoardEl && grid9BoardEl.offsetParent !== null);
    this.drawerEl.classList.toggle('is-grid9-dock', !isEnQwertyVisible && isGrid9Vis);

    if (!isEnQwertyVisible && isGrid9Vis) {
      // 九宫格页棋盘与线索均在下半屏，上部右侧有大片纯空白区 -> 紧凑矮横卡停靠在棋盘正上方空白带，0% 遮挡！
      const gTop = Math.min(
        grid9BoardEl.getBoundingClientRect().top || 340,
        document.querySelector('.grid9-clues-list')?.getBoundingClientRect().top || 340
      );
      const topCardBottom = document.querySelector('#quest-stage > .quest-card-panel')?.getBoundingClientRect().bottom || 140;
      const safeTop = Math.max(58, Math.round(topCardBottom + 6));
      const maxCardH = Math.max(150, Math.round(gTop - safeTop - 10));
      this.drawerEl.style.left = 'auto';
      this.drawerEl.style.right = '14px';
      this.drawerEl.style.top = `${safeTop}px`;
      this.drawerEl.style.bottom = 'auto';
      this.drawerEl.style.maxHeight = `${maxCardH}px`;
      return;
    }
    this.drawerEl.style.maxHeight = '';

    let dockLeft = false;
    if (isEnQwertyVisible) {
      dockLeft = false;
    } else if (rightBoardVis) {
      // 右侧是英文阅读选项栏时，自动停靠左下角避开核心作答区
      dockLeft = true;
    } else if (targetCard) {
      const tr = targetCard.getBoundingClientRect();
      const cx = tr.left + tr.width / 2;
      if (cx > window.innerWidth * 0.5) {
        dockLeft = true;
      }
    }

    this.drawerEl.style.top = 'auto';
    this.drawerEl.style.bottom = `${safeBottom}px`;
    if (dockLeft) {
      this.drawerEl.style.left = '12px';
      this.drawerEl.style.right = 'auto';
    } else {
      this.drawerEl.style.right = '12px';
      this.drawerEl.style.left = 'auto';
    }
  }

  clearGuardTimer() {
    if (this.guardTimer) {
      window.clearTimeout(this.guardTimer);
      this.guardTimer = null;
    }
    if (this.guardTickTimer) {
      window.clearInterval(this.guardTickTimer);
      this.guardTickTimer = null;
    }
  }

  startGuardTickIfNeeded() {
    if (this.guardTickTimer) {
      window.clearInterval(this.guardTickTimer);
      this.guardTickTimer = null;
    }
    if (!this.isOpen || !this.isQuietGuardActive()) return;
    this.guardTickTimer = window.setInterval(() => {
      if (!this.isOpen) {
        window.clearInterval(this.guardTickTimer);
        this.guardTickTimer = null;
        return;
      }
      if (!this.isQuietGuardActive()) {
        window.clearInterval(this.guardTickTimer);
        this.guardTickTimer = null;
        this.refreshFabState();
        if (this.guidedStep === 0 && !this.pickMode) {
          this.activateGuidedEntry();
        }
        this.renderDrawer();
        this.updateSmartDock();
        window.setTimeout(() => this.pointAtCurrentAnchor(), 60);
        return;
      }
      const guardSec = getConfiguredGuardSec();
      const left = Math.max(1, guardSec - this.getElapsedSec());
      const pct = Math.min(100, Math.round((this.getElapsedSec() / Math.max(1, guardSec)) * 100));
      const secEl = this.drawerEl?.querySelector('#tg-guard-sec');
      const secTxtEl = this.drawerEl?.querySelector('#tg-guard-sec-txt');
      const fillEl = this.drawerEl?.querySelector('#tg-guard-fill');
      if (secEl) secEl.textContent = String(left);
      if (secTxtEl) secTxtEl.textContent = String(left);
      if (fillEl) fillEl.style.width = `${pct}%`;
    }, 500);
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
      this.pointAtCurrentAnchor();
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
        : `叫${p.displayName}来指给你看`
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
    this.fabVisible = Boolean(visible);
    if (!this.fabEl) return;
    this.fabEl.classList.toggle('hidden', !visible);
    if (!visible) {
      this.clearGuardTimer();
      this.close();
    }
  }

  resetGuidedState() {
    this.clearDomHighlights();
    this.clearPickMode();
    this.guidedStep = 0;
    this.guidedTrack = detectTutorTrack(this.currentQuest || {});
    this.enStep = 1;
    this.activeMathQuestId = '';
    this.activeStemOrigText = '';
    this.activeExprOrigText = '';
    this.mathReadStatus = '';
    this.mathReadPassed = false;
    this.mathReadFails = 0;
    this.mathReadBusy = false;
    this.mathReadVolPct = 0;
    this.mathStep3Text = '';
    this.mathStep4Text = '';
    this.flashSecLeft = 0;
    this.flashRevealed = false;
    this.flashUsedOnce = false;
    this.strokeWriter = null;
    this.feIdx = 0;
    this.trainItems = buildSentenceTrainData(this.currentQuest || {});
    this.trainActiveIdx = 0;
    this.trainRecording = false;
    this.trainWordHint = '';
    this.trainSelectedWord = '';
    this.trainWordBusy = false;
    this.showFullSampleRelay = false;
  }

  resetForQuest({ stage = null, quest = null, standardAnswer = '', wrongHistory = [], subContextText = '', anchorSelector = '' } = {}, keepOpen = false, preserveGuardClock = false) {
    this.stopRecordingIfNeeded();
    this.cancelSpeak();
    if (!preserveGuardClock) this.clearGuardTimer();
    this.currentStage = stage || this.currentStage;
    this.currentQuest = quest;
    this.standardAnswer = String(standardAnswer || '');
    this.subContextText = String(subContextText || '');
    this.anchorSelector = String(anchorSelector || '');
    this.wrongHistory = Array.isArray(wrongHistory) ? [...wrongHistory] : [];
    if (!preserveGuardClock) {
      this.questOpenedAt = Date.now();
      this.questWrongCount = 0;
    }
    this.guidanceRound = 0;
    this.assistedThisQuest = false;
    this.userDraggedPos = null;
    this.activeSubKey = `${quest?.id || ''}|${this.subContextText.slice(0, 28)}`;
    this.asyncReqSeq += 1;
    this.strokeCharIdx = 0;
    this.resetGuidedState();

    const p = this.getPersona();
    this.messages = [
      {
        role: 'assistant',
        text: `嗨，我是${p.displayName}！点哪里卡住了随时告诉我～`,
        mood: 'calm',
        isBug: false
      }
    ];

    if (!keepOpen && this.isOpen) {
      this.close();
    } else if (this.isOpen) {
      this.renderDrawer();
      this.updateSmartDock();
      this.pointAtCurrentAnchor();
    }
    this.refreshPersona();

    if (!preserveGuardClock) {
      const guardSec = getConfiguredGuardSec();
      if (guardSec > 0) {
        this.guardTimer = window.setTimeout(() => {
          this.guardTimer = null;
          this.refreshFabState();
          if (this.isOpen) {
            if (this.guidedStep === 0 && !this.pickMode) {
              this.activateGuidedEntry();
            }
            this.renderDrawer();
            this.updateSmartDock();
            window.setTimeout(() => this.pointAtCurrentAnchor(), 60);
          }
        }, guardSec * 1000 + 80);
      }
    }
  }

  setContext({ stage = null, quest = null, standardAnswer = '', wrongHistory = [] } = {}) {
    this.pickedDictIdx = 0;
    this.casualChatMode = false;
    this.casualChatRec = false;
    this.casualChatBusy = false;
    this.casualChatReply = '';
    this.resetForQuest({ stage, quest, standardAnswer, wrongHistory, subContextText: '', anchorSelector: '' }, false);
  }

  updateActiveSubQuest({ quest = null, standardAnswer = '', subContextText = '', anchorSelector = '' } = {}) {
    const targetQuest = quest || this.currentQuest;
    if (!targetQuest) return;
    // 孩子正在通过顶部指题条手动选卡时，仅静默更新上下文，绝不重置引导状态或冷静期计时器
    if (this._pickingInProgress) {
      this.currentQuest = targetQuest;
      if (standardAnswer) this.standardAnswer = String(standardAnswer);
      this.subContextText = String(subContextText || '');
      this.anchorSelector = String(anchorSelector || '');
      this.activeSubKey = `${targetQuest.id || ''}|${this.subContextText.slice(0, 28)}`;
      return;
    }
    const nextKey = `${targetQuest.id || ''}|${String(subContextText || '').slice(0, 28)}`;
    const prevKey = this.activeSubKey;
    const anchorOnlyChanged = nextKey === prevKey && String(anchorSelector || '') !== this.anchorSelector;
    if (nextKey === prevKey && !anchorOnlyChanged) return;

    if (anchorOnlyChanged) {
      this.anchorSelector = String(anchorSelector || '');
      if (this.isOpen) {
        this.updateSmartDock();
        this.pointAtCurrentAnchor();
      }
      return;
    }

    const qChanged = targetQuest.id !== this.currentQuest?.id;
    const prevSubWasEmpty = !this.subContextText;
    if (!qChanged && prevSubWasEmpty && this.guidanceRound === 0 && !this.assistedThisQuest) {
      this.subContextText = String(subContextText || '');
      this.anchorSelector = String(anchorSelector || '');
      if (standardAnswer) this.standardAnswer = String(standardAnswer);
      this.activeSubKey = nextKey;
      if (this.isOpen) {
        this.updateSmartDock();
        this.pointAtCurrentAnchor();
      }
      return;
    }

    this.resetForQuest(
      {
        stage: this.currentStage,
        quest: targetQuest,
        standardAnswer: standardAnswer || this.standardAnswer,
        wrongHistory: [],
        subContextText,
        anchorSelector
      },
      this.isOpen,
      true
    );
  }

  activateGuidedEntry() {
    this.guidedTrack = detectTutorTrack(this.currentQuest || {});
    const targets = collectPickableTargets(document.getElementById('quest-stage') || document);
    if (targets.length >= 2) {
      this.enterPickTargetMode(targets);
    } else if (this.guidedTrack !== 'general') {
      this.enterGuidedStep(1);
    }
  }

  open() {
    if (!this.drawerEl) return;
    this.isOpen = true;
    this.fabEl?.classList.add('hidden');
    this.drawerEl.classList.remove('hidden');
    window.addEventListener('resize', this.repositionBound);
    document.getElementById('quest-stage')?.addEventListener('scroll', this.repositionBound, { passive: true });
    this.guidedTrack = detectTutorTrack(this.currentQuest || {});

    if (this.isQuietGuardActive()) {
      this.startGuardTickIfNeeded();
    } else if (this.guidedStep === 0 && !this.pickMode) {
      this.activateGuidedEntry();
    } else {
      const targets = collectPickableTargets(document.getElementById('quest-stage') || document);
      const activeStillPickable =
        targets.length >= 2 &&
        this.anchorSelector &&
        targets.some((t) => {
          try {
            const a = document.querySelector(this.anchorSelector);
            return a && t.el.contains(a);
          } catch (_e) {
            return false;
          }
        });
      if (targets.length >= 2 && !activeStillPickable && this.guidedTrack === 'math') {
        this.enterPickTargetMode(targets);
      }
    }
    this.renderDrawer();
    this.updateSmartDock();
    this.scrollToBottom();
    window.setTimeout(() => {
      this.updateSmartDock();
      this.pointAtCurrentAnchor();
    }, 60);
  }

  close() {
    this.stopRecordingIfNeeded();
    this.cancelSpeak();
    this.clearDomHighlights();
    this.clearPickMode();
    this.hidePointer();
    if (this.guardTickTimer) {
      window.clearInterval(this.guardTickTimer);
      this.guardTickTimer = null;
    }
    window.removeEventListener('resize', this.repositionBound);
    document.getElementById('quest-stage')?.removeEventListener('scroll', this.repositionBound);
    this.isOpen = false;
    this.casualChatMode = false;
    this.casualChatRec = false;
    this.casualChatBusy = false;
    this.drawerEl?.classList.remove('is-pick-bar', 'has-reply', 'is-grid9-dock', 'is-casual-chat');
    if (this.drawerEl) this.drawerEl.style.maxHeight = '';
    this.drawerEl?.classList.add('hidden');
    if (this.fabVisible !== false) this.fabEl?.classList.remove('hidden');
  }

  enterPickTargetMode(targets) {
    this.clearDomHighlights();
    this.clearPickMode();
    this.guidedStep = 0;
    this.pickMode = true;
    this.userDraggedPos = null;
    this.hidePointer();
    targets.forEach((t) => t.el.classList.add('dad-pickable-target'));

    const stageRoot = document.getElementById('quest-stage') || document;
    const onCaptureClick = (e) => {
      if (!this.pickMode) return;
      const hit = targets.find((t) => t.el.contains(e.target));
      if (!hit) return;
      e.preventDefault();
      e.stopPropagation();
      this.clearPickMode();
      this.clearSubQuestGuidanceCache();
      this._pickingInProgress = true;
      try {
        if (hit.kind === 'cn_dict') {
          this.pickedDictIdx = hit.index;
          this.anchorSelector = `.cn-dict-card[data-dict-idx="${hit.index}"]`;
          const wList = Array.isArray(this.currentQuest?.words) ? this.currentQuest.words : [];
          const wItem = wList[hit.index];
          if (wItem) {
            this.subContextText = `第 ${hit.index + 1}/${wList.length} 词：${wItem.pinyin || ''}`;
          }
        } else if (this.onPickTarget) {
          this.onPickTarget(hit);
        }
      } finally {
        this._pickingInProgress = false;
      }
      this.enterGuidedStep(1);
      this.renderDrawer();
      this.updateSmartDock();
      window.setTimeout(() => {
        this.updateSmartDock();
        this.pointAtCurrentAnchor();
      }, 80);
    };

    stageRoot.addEventListener('click', onCaptureClick, true);
    this.pickCleanup = () => {
      stageRoot.removeEventListener('click', onCaptureClick, true);
    };
    const p = this.getPersona();
    this.speakGentle(`${p.displayName}来啦！哪一题不会？直接点屏幕上发光的那道题！`);
  }

  applyMathHighlightsToDom(stepNum) {
    const { stemEl, exprEl } = this.findCurrentMathDomTargets();
    if (stemEl && (stemEl.textContent || '').trim().length >= 6) {
      const clueItems = Array.from(stemEl.querySelectorAll('.grid9-clue-item'));
      if (clueItems.length > 0) {
        if (!stemEl.dataset.tutorOrigHtml) {
          stemEl.dataset.tutorOrigHtml = stemEl.innerHTML;
        }
        this.activeStemEl = stemEl;
        this.activeStemOrigHtml = stemEl.dataset.tutorOrigHtml;
        this.activeStemOrigText = stemEl.textContent || '';
        clueItems.forEach((ci) => {
          const raw = ci.dataset.tutorOrigText || ci.textContent || '';
          ci.dataset.tutorOrigText = raw;
          ci.innerHTML = stepNum === 1 ? buildColoredSegmentsHtml(raw) : buildKeywordHighlightHtml(raw);
        });
        return;
      }
      const origText = stemEl.dataset.tutorOrigText || stemEl.textContent || '';
      stemEl.dataset.tutorOrigText = origText;
      if (!stemEl.dataset.tutorOrigHtml) {
        stemEl.dataset.tutorOrigHtml = stemEl.innerHTML;
      }
      this.activeStemEl = stemEl;
      this.activeStemOrigHtml = stemEl.dataset.tutorOrigHtml;
      this.activeStemOrigText = origText;
      if (stepNum === 1) {
        stemEl.innerHTML = buildColoredSegmentsHtml(origText);
      } else {
        stemEl.innerHTML = buildKeywordHighlightHtml(origText);
      }
    } else if (exprEl) {
      const origExpr = exprEl.dataset.tutorOrigText || exprEl.textContent || '';
      exprEl.dataset.tutorOrigText = origExpr;
      if (!exprEl.dataset.tutorOrigHtml) {
        exprEl.dataset.tutorOrigHtml = exprEl.innerHTML;
      }
      this.activeExprEl = exprEl;
      this.activeExprOrigHtml = exprEl.dataset.tutorOrigHtml;
      this.activeExprOrigText = origExpr;
      exprEl.innerHTML = buildColoredMathExprHtml(origExpr);
    }
  }

  reapplyDomHighlights() {
    if (!this.isOpen || this.pickMode || this.guidedTrack !== 'math' || this.guidedStep < 1) return;
    const { stemEl, exprEl } = this.findCurrentMathDomTargets();
    const needsStem = stemEl && !stemEl.querySelector('.tutor-seg, .tutor-hl-num, .tutor-hl-rel, .tutor-hl-ask');
    const needsExpr = !stemEl && exprEl && !exprEl.querySelector('.tutor-op-hl');
    if (needsStem || needsExpr) {
      this.applyMathHighlightsToDom(this.guidedStep);
    }
    this.updateSmartDock();
    this.pointAtCurrentAnchor();
  }

  /**
   * 定位当前目标卡片内的数学题干 / 纯算式 DOM 元素
   */
  findCurrentMathDomTargets() {
    const scope =
      (this.anchorSelector && document.querySelector(this.anchorSelector)?.closest?.('.math-batch-card')) ||
      document.querySelector('.math-batch-card.is-active-card') ||
      document.getElementById('quest-stage');
    if (!scope) return { stemEl: null, exprEl: null };
    return {
      stemEl: scope.querySelector('[data-tutor-stem="1"]'),
      exprEl: scope.querySelector('[data-tutor-expr="1"]')
    };
  }

  getActiveStemText() {
    if (this.activeStemEl && this.activeStemEl.isConnected) {
      return this.activeStemEl.textContent || '';
    }
    const { stemEl } = this.findCurrentMathDomTargets();
    if (stemEl) return stemEl.textContent || '';
    const q = this.currentQuest || {};
    return String(q.storyPrompt || q.storyCn || q.promptCn || '');
  }

  enterGuidedStep(stepNum) {
    const s = Math.max(1, Math.min(4, Number(stepNum) || 1));
    this.clearDomHighlights();
    this.guidedStep = s;
    this.assistedThisQuest = true;
    this.guidanceRound = Math.min(3, s);
    this.clearGuardTimer();
    this.refreshFabState();

    const p = this.getPersona();
    const q = this.currentQuest || {};
    this.guidedTrack = detectTutorTrack(q);

    if (this.guidedTrack === 'math') {
      this.activeMathQuestId = q.id || '';
      const { stemEl, exprEl } = this.findCurrentMathDomTargets();
      this.applyMathHighlightsToDom(s);
      if (stemEl && (stemEl.textContent || '').trim().length >= 6) {
        if (s === 1) {
          this.mathReadStatus = '';
          this.speakGentle('我们先看变色的句子，你大声把题目从头到尾读一遍吧！');
        } else if (s === 2) {
          this.speakGentle('爸爸把数字、关系词和问句都标出来啦！再慢读一遍画颜色的地方。');
        }
      } else if (exprEl) {
        if (s === 1) {
          this.mathReadPassed = true;
          this.speakGentle('先看清楚高亮的运算符号，别把加减乘除看错啦！');
        } else if (s === 2) {
          this.speakGentle('想一想先算哪一步、有没有进位或退位哦！');
        }
      }

      if (s === 3 && !this.mathStep3Text) {
        const reqSeq = ++this.asyncReqSeq;
        const reqQuestId = q.id || '';
        this.mathStep3Text = '正在搭解题骨架…';
        chatWithStudyTutor({
          quest: q,
          stage: this.currentStage,
          wrongHistory: this.wrongHistory,
          userText: '我已经读懂关键信息啦，请告诉我第一步先算什么（不要给得数）',
          quickIntent: 'hint',
          standardAnswer: this.standardAnswer,
          subContextText: this.subContextText,
          scaffoldStep: 3,
          settings: this.getSettings()
        }).then((res) => {
          if (reqSeq !== this.asyncReqSeq || (this.currentQuest?.id || '') !== reqQuestId) return;
          this.mathStep3Text = res?.reply || '先找第一步要算哪两个数，用加、减还是乘？先列式算第一步！';
          if (this.isOpen) this.renderDrawer();
        });
      }
      if (s === 4 && !this.mathStep4Text) {
        const reqSeq = ++this.asyncReqSeq;
        const reqQuestId = q.id || '';
        this.mathStep4Text = `正在请${p.displayName}整理完整步骤…`;
        if (this.onMathFullExplained) {
          this.onMathFullExplained({ stage: this.currentStage, quest: q });
        }
        explainMathFullWithDad({
          quest: q,
          stage: this.currentStage,
          standardAnswer: this.standardAnswer,
          settings: this.getSettings()
        }).then((res) => {
          if (reqSeq !== this.asyncReqSeq || (this.currentQuest?.id || '') !== reqQuestId) return;
          this.mathStep4Text =
            (res?.text && String(res.text).trim()) ||
            `先读清关键条件与单位，列出对应算式后再算出结果：${this.standardAnswer || '按题目一步步验证'}`;
          if (this.isOpen) this.renderDrawer();
          this.speakGentle(this.mathStep4Text);
        });
      }
    } else if (this.guidedTrack === 'cn_write') {
      const activeWord = Array.isArray(q.words) ? (q.words[this.pickedDictIdx] || q.words[0]) : null;
      const info = buildCnWriteHintCopy(q, activeWord, this.strokeCharIdx);
      if (s === 1) {
        this.speakGentle(info.step1);
      } else if (s === 2) {
        this.speakGentle(info.step2);
      } else if (s === 3) {
        this.flashRevealed = false;
        this.flashSecLeft = 0;
        if (this.onHardCharRecorded && info.targetChar) {
          this.onHardCharRecorded({
            char: info.targetChar,
            pinyin: info.pinyin,
            word: info.targetWord,
            tip: info.tip
          });
        }
        this.speakGentle('点一下闪看按钮，看 3 秒记在脑海里再写到本子上！');
      } else if (s === 4) {
        if (this.onHardCharRecorded && info.targetChar) {
          this.onHardCharRecorded({
            char: info.targetChar,
            pinyin: info.pinyin,
            word: info.targetWord,
            tip: info.tip
          });
        }
        window.setTimeout(() => this.mountStrokeDemoInDrawer(info.targetChar), 60);
      }
    } else if (this.guidedTrack === 'cn_basic') {
      const info = buildCnBasicHintCopy(q);
      this.speakGentle(s === 1 ? info.step1 : info.step2);
    } else if (this.guidedTrack === 'cn_picture') {
      document.querySelector('.story-illustration-frame')?.classList.add('dad-art-focus');
      if (s === 1) {
        const qs = buildFourElementQuestions(q);
        this.speakGentle(qs[this.feIdx]?.q || '我们先看看图里的时间和地点吧！');
      } else if (s === 2) {
        if (!this.trainItems.length) this.trainItems = buildSentenceTrainData(q);
        this.speakGentle('我们把故事拆成 3 节小火车，一节一节说出来！');
      } else if (s === 3) {
        this.speakGentle('点一个还没用上的好词，爸爸举一个别的场景给你听听怎么用！');
      } else if (s === 4) {
        this.speakGentle('爸爸先起个头，你接着把后面说出来吧！');
      }
    } else if (this.guidedTrack === 'cn_reading') {
      const subIdx = Number(document.querySelector('.cn-subq-prompt')?.getAttribute('data-subq-idx') || 0);
      const idxs = findBestPassageSentenceIndices(q, subIdx);
      const picked = s === 2 ? idxs.slice(0, 1) : idxs;
      picked.forEach((sid) => {
        const el = document.querySelector(`.cn-passage-sent[data-sent-idx="${sid}"]`);
        if (el) {
          el.classList.add('tutor-passage-hl');
          this.highlightedSentEls.push(el);
        }
      });
      if (this.highlightedSentEls[0]) {
        try { this.highlightedSentEls[0].scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (_e) {}
      }
      if (s === 1) {
        this.speakGentle('爸爸把藏着答案的那几句话涂黄啦，回原文读一读吧！');
      } else if (s === 2) {
        this.speakGentle('再往这一句里的关键词看一眼！');
      }
    } else if (this.guidedTrack === 'english') {
      this.enStep = Math.min(2, s);
      if (q.type === 'en_reading') {
        const subIdx = Number(q._activeEnReadIdx ?? document.querySelector('.en-read-dot.is-cur')?.getAttribute('data-enr-jump') ?? 0);
        const idxs = findBestEnglishPassageSentenceIndices(q, subIdx);
        const picked = s === 2 ? idxs.slice(0, 1) : idxs;
        picked.forEach((sid) => {
          const el = document.querySelector(`.en-passage-sent[data-en-sent="${sid}"]`);
          if (el) {
            el.classList.add('tutor-passage-hl');
            this.highlightedSentEls.push(el);
            this.enReadHlEls.push(el);
          }
        });
        if (this.enReadHlEls[0]) {
          try { this.enReadHlEls[0].scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (_e) {}
        }
        if (s === 1) {
          this.speakGentle('爸爸把左边英文短文里藏着答案的句子涂黄啦，遇到生词直接点单词查读音和例句！');
        } else {
          this.speakGentle('再聚焦看涂黄的这一句吧！');
        }
      } else if (s === 1) {
        this.speakGentle('不认识的英文单词直接点题面上的词，先听读音、看音标和英文例句！');
      }
    }

    if (this.onTutorExchange) {
      this.onTutorExchange({
        stage: this.currentStage,
        quest: q,
        persona: p,
        userText: `进入第${s}阶引导`,
        result: { reply: `分科引导第${s}阶（${this.guidedTrack}）`, mood: 'calm', isBug: false, source: 'guided_step' },
        elapsedSec: this.getElapsedSec(),
        scaffoldStep: s
      });
    }
  }

  mountStrokeDemoInDrawer(targetChar) {
    const box = this.drawerEl?.querySelector('#dad-stroke-box');
    if (!box || !targetChar) return;
    if (this.strokeFallbackTimer) {
      window.clearTimeout(this.strokeFallbackTimer);
      this.strokeFallbackTimer = null;
    }
    // 始终先显示清晰的米字格楷体字（绝不出现纯白空白框），待 HanziWriter 真正载入笔画后再无缝切换
    box.innerHTML = `<div class="tg-stroke-fallback" aria-label="${esc(targetChar)}"><span>${esc(targetChar)}</span></div>`;
    const renderFallbackGrid = () => {
      if (!box.isConnected) return;
      box.innerHTML = `<div class="tg-stroke-fallback" aria-label="${esc(targetChar)}"><span>${esc(targetChar)}</span></div>`;
    };
    this.strokeWriter = null;
    if (typeof window.HanziWriter !== 'undefined') {
      let loadedOk = false;
      const hiddenHost = document.createElement('div');
      hiddenHost.style.cssText = 'position:absolute;left:-9999px;top:-9999px;width:112px;height:112px;';
      document.body.appendChild(hiddenHost);
      const cleanupHidden = () => {
        try { hiddenHost.remove(); } catch (_e) {}
      };
      try {
        const writer = window.HanziWriter.create(hiddenHost, targetChar, {
          width: 112,
          height: 112,
          padding: 8,
          showOutline: true,
          strokeColor: '#10254a',
          radicalColor: '#e53935',
          outlineColor: '#cfd8dc',
          strokeAnimationSpeed: 1,
          delayBetweenStrokes: 260,
          onLoadCharDataSuccess: () => {
            loadedOk = true;
            if (this.strokeFallbackTimer) {
              window.clearTimeout(this.strokeFallbackTimer);
              this.strokeFallbackTimer = null;
            }
            if (!box.isConnected) {
              cleanupHidden();
              return;
            }
            hiddenHost.style.cssText = '';
            box.innerHTML = '';
            box.appendChild(hiddenHost);
            this.strokeWriter = writer;
            writer.animateCharacter();
          },
          onLoadCharDataError: () => {
            cleanupHidden();
            this.strokeWriter = null;
            renderFallbackGrid();
          }
        });
        this.strokeFallbackTimer = window.setTimeout(() => {
          if (!loadedOk) {
            cleanupHidden();
            this.strokeWriter = null;
            renderFallbackGrid();
          }
        }, 2200);
        return;
      } catch (_err) {
        cleanupHidden();
        this.strokeWriter = null;
      }
    }
    renderFallbackGrid();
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
    if (this.voiceMuted || settings.tutorVoiceEnabled === false) return;
    if (!text || !window.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') return;
    try {
      stopVoice();
      window.speechSynthesis.cancel();
      const utt = new SpeechSynthesisUtterance(String(text));
      utt.lang = 'zh-CN';
      utt.rate = 0.96;
      utt.pitch = 1.04;
      window.speechSynthesis.speak(utt);
    } catch (_err) {}
  }

  stopRecordingIfNeeded() {
    if (this.stopVolumeCheck) {
      try { this.stopVolumeCheck(); } catch (_e) {}
      this.stopVolumeCheck = null;
    }
    if (!this.isRecording && !this.mathReadBusy && !this.trainRecording) return;
    this.isRecording = false;
    this.mathReadBusy = false;
    this.trainRecording = false;
    try {
      if (this.iseRecorder && typeof this.iseRecorder.stopStoryRecording === 'function') {
        this.iseRecorder.stopStoryRecording();
      } else if (this.iseRecorder && typeof this.iseRecorder.stop === 'function') {
        this.iseRecorder.stop();
      }
    } catch (_err) {}
  }

  renderGuidedPanelHtml() {
    const q = this.currentQuest || {};
    const p = this.getPersona();
    const quiet = this.isQuietGuardActive();

    if (quiet) {
      const guardSec = Math.max(1, getConfiguredGuardSec());
      const left = Math.max(1, guardSec - this.getElapsedSec());
      const pct = Math.min(100, Math.round((this.getElapsedSec() / guardSec) * 100));
      return `
        <div class="tg-card tg-guard-card">
          <div class="tg-head">
            <span>⏳ 先自己读题试试看</span>
            <span class="tg-dot active" id="tg-guard-sec">${left}</span>
          </div>
          <p class="tg-tip">再动脑想 <strong id="tg-guard-sec-txt">${left}</strong> 秒，${esc(p.displayName)}马上就来指给你看！（画面卡住随时可点下面报问题）</p>
          <div class="tg-guard-bar"><div class="tg-guard-fill" id="tg-guard-fill" style="width:${pct}%"></div></div>
        </div>
      `;
    }

    if (this.pickMode) {
      return `
        <div class="tg-card tg-pick-card">
          <strong>👆 哪一题卡住啦？直接用手指点一下屏幕上的那道题！</strong>
          <small>点好以后，${esc(p.displayName)}一步一步陪你看～</small>
        </div>
      `;
    }

    if (this.guidedTrack === 'english' && this.guidedStep >= 1) {
      if (q.type === 'en_reading') {
        const sub = q._activeEnReadSub || (Array.isArray(q.subQuestions) ? q.subQuestions[0] : null);
        return `
          <div class="tg-card">
            <div class="tg-head">
              <span>📖 英文阅读定位助手</span>
              <span class="tg-dot active">${this.enStep}</span>
            </div>
            <p class="tg-tip">
              ${this.enStep < 2
                ? '已把左边英文短文里藏着答案的句子<strong>涂荧光黄</strong>啦！遇到生词直接点单词查读音和例句。'
                : '已缩到最核心的 <strong>1 句话</strong> 啦！仔细核对主语和动作再选答案吧～'}
            </p>
            <div class="tg-actions">
              <button type="button" id="btn-tg-en-say" class="tg-btn is-primary">🔊 读当前小题</button>
              <button type="button" id="btn-tg-en-say-hl" class="tg-btn">🔊 读高亮原句</button>
              ${this.enStep < 2
                ? `<button type="button" class="tg-btn" data-tg-step="2">再缩到 1 句 →</button>`
                : `<button type="button" class="tg-btn" data-tg-step="1">↺ 回第 1 步</button>`}
            </div>
            ${sub && sub.prompt ? `<div class="tg-status">Focus: ${esc(String(sub.prompt).slice(0, 60))}</div>` : ''}
          </div>
        `;
      }

      const isSpell = q.type === 'spell_en' || (Array.isArray(q.fillBlanks) && q.fillBlanks.length > 0);
      const curWordObj = this.resolveActiveEnglishWordObj(q);
      if (isSpell && curWordObj) {
        const rawW = String(curWordObj.word || '').trim().toLowerCase();
        const wLen = rawW.length;
        const skeleton =
          wLen <= 2
            ? `${rawW[0] || ''}${' _'.repeat(Math.max(0, wLen - 1))}`
            : `${rawW[0]} ${'_ '.repeat(Math.max(0, wLen - 2))}${rawW[wLen - 1]}`;
        const rawSyl = String(curWordObj.syllables || rawW).toLowerCase();
        const sylParts = rawSyl.split(/[-·.\s]+/).filter(Boolean);
        const partialSyl =
          sylParts.length >= 2
            ? sylParts.map((part, idx) => (idx === 1 ? '_'.repeat(Math.max(2, part.length)) : part)).join(' · ')
            : wLen >= 4
            ? `${rawW.slice(0, 2)} ${'_ '.repeat(Math.max(1, wLen - 3))}${rawW[wLen - 1]}`
            : skeleton;
        const step = Math.max(1, Math.min(4, Number(this.enStep) || 1));
        const dotsHtml = [1, 2, 3, 4]
          .map((n) => `<span class="tg-dot ${step === n ? 'active' : step > n ? 'done' : ''}">${n}</span>`)
          .join('');
        let bodyHtml = '';
        if (step === 1) {
          bodyHtml = `
            <p class="tg-tip">先听一遍单词发音（共 <strong>${wLen} 个字母</strong>），试着根据读音写出开头的字母！</p>
            <div class="tg-actions">
              <button type="button" id="btn-tg-en-say" class="tg-btn is-primary">🔊 再听单词</button>
              <button type="button" class="tg-btn" data-tg-en-step="2">给头尾字母 →</button>
            </div>`;
        } else if (step === 2) {
          bodyHtml = `
            <p class="tg-tip">爸爸给你搭个小骨架：<strong>${esc(skeleton)}</strong>（共 ${wLen} 个字母），边读边把中间补上试试！</p>
            <div class="tg-actions">
              <button type="button" id="btn-tg-en-say" class="tg-btn is-primary">🔊 听发音</button>
              <button type="button" class="tg-btn" data-tg-en-step="3">再按音节拆开 →</button>
              <button type="button" class="tg-btn" data-tg-en-step="1">↺</button>
            </div>`;
        } else if (step === 3) {
          bodyHtml = `
            <p class="tg-tip">按音节慢慢拼：<strong>${esc(partialSyl)}</strong>（${sylParts.length >= 2 ? `共 ${sylParts.length} 节` : `共 ${wLen} 个字母`}），差一点就拼出来啦！</p>
            <div class="tg-actions">
              <button type="button" id="btn-tg-en-say" class="tg-btn is-primary">🔊 慢听发音</button>
              <button type="button" class="tg-btn is-warn" data-tg-en-step="4">👀 还是想不起，看一遍跟着拼</button>
              <button type="button" class="tg-btn" data-tg-en-step="2">↺</button>
            </div>`;
        } else {
          bodyHtml = `
            <p class="tg-tip">没关系，复杂单词多写两次就熟啦！<br/>跟着拼：<strong>${esc(rawW)}</strong>${rawSyl !== rawW ? `（${esc(rawSyl.replace(/[-·.\s]+/g, ' · '))}）` : ''}</p>
            <div class="tg-status ok">记住它，亲手用小键盘敲一遍，后面还会再遇到它巩固哦！</div>
            <div class="tg-actions">
              <button type="button" id="btn-tg-en-say" class="tg-btn is-primary">🔊 跟读发音</button>
              <button type="button" class="tg-btn" data-tg-en-step="2">🙈 遮起来自己拼</button>
            </div>`;
        }
        return `
          <div class="tg-card">
            <div class="tg-head">
              <span>🔤 爸爸拼写小阶梯</span>
              <div class="tg-dots">${dotsHtml}</div>
            </div>
            ${bodyHtml}
          </div>
        `;
      }
      return `
        <div class="tg-card">
          <div class="tg-head"><span>🔤 英语小帮手</span></div>
          <p class="tg-tip">遇到不认识的英文单词，<strong>直接用手指点题面上的词</strong>！会先弹出读音、音标和英文例句让你猜，实在不懂再点显示中文。</p>
          <div class="tg-actions">
            <button type="button" id="btn-tg-en-say" class="tg-btn is-primary">🔊 再听一遍题干</button>
          </div>
        </div>
      `;
    }

    if (this.guidedTrack === 'math' && this.guidedStep >= 1) {
      const hasStem = Boolean(this.findCurrentMathDomTargets().stemEl);
      const readMode = this.getSettings().mathReadCheckMode === 'volume' ? 'volume' : 'iat';
      const stepTabs = [1, 2, 3, 4]
        .map((n) => `<span class="tg-dot ${this.guidedStep === n ? 'active' : this.guidedStep > n ? 'done' : ''}">${n}</span>`)
        .join('');

      let body = '';
      if (this.guidedStep === 1) {
        if (!hasStem) {
          body = `
            <p class="tg-tip">先盯紧高亮的<strong>运算符号</strong>，轻声念一遍算式，别把加减乘除看混哦！</p>
            <div class="tg-actions">
              <button type="button" class="tg-btn is-primary" data-tg-step="2">👀 看清了 → 第 2 阶</button>
            </div>
          `;
        } else {
          body = `
            <p class="tg-tip">看着原题<strong>蓝→橙→绿</strong>变色段，大声完整读一遍！</p>
            <div class="tg-actions">
              <button type="button" id="btn-tg-math-read" class="tg-btn is-primary ${this.mathReadBusy ? 'is-rec' : ''}">
                ${this.mathReadBusy
                  ? (readMode === 'volume' ? `⏹ 听到啦 ${this.mathReadVolPct}%` : '⏹ 读完点我核对')
                  : (readMode === 'volume' ? '🔊 开始大声读题' : '🎙️ 大声把题目读一遍')}
              </button>
              ${this.mathReadPassed ? `<button type="button" class="tg-btn is-ok" data-tg-step="2">✅ 读得很棒 → 第 2 阶</button>` : ''}
            </div>
            ${this.mathReadStatus ? `<div class="tg-status ${this.mathReadPassed ? 'ok' : ''}">${esc(this.mathReadStatus)}</div>` : ''}
            ${
              this.mathReadFails >= 1 || !this.mathReadPassed
                ? `<div class="tg-fallback-row">
                    ${readMode === 'iat' ? `<button type="button" id="btn-tg-switch-vol" class="tg-mini-link">换本地声波检测</button>` : ''}
                    <button type="button" class="tg-mini-link" data-tg-step="2">👆 我已逐句大声读完</button>
                  </div>`
                : ''
            }
          `;
        }
      } else if (this.guidedStep === 2) {
        body = `
          <p class="tg-tip">原题已标出 <mark class="tutor-hl-num">数字</mark> <mark class="tutor-hl-rel">关系词</mark> <span class="tutor-hl-ask">问句</span>！再慢读一遍画颜色的地方～</p>
          <div class="tg-actions">
            <button type="button" class="tg-btn" data-tg-step="1">↺ 回第 1 阶</button>
            <button type="button" class="tg-btn is-primary" data-tg-step="3">还是没思路 → 第 3 阶</button>
          </div>
        `;
      } else if (this.guidedStep === 3) {
        body = `
          <p class="tg-tip"><strong>解题骨架：</strong>${esc(this.mathStep3Text || '先算第一步，不急着求最终得数哦。')}</p>
          <div class="tg-actions">
            <button type="button" class="tg-btn" data-tg-step="2">↺ 回第 2 阶</button>
            <button type="button" class="tg-btn is-warn" data-tg-step="4">听爸爸完整讲一遍 →</button>
          </div>
        `;
      } else {
        body = `
          <p class="tg-tip"><strong>完整讲解：</strong>${esc(this.mathStep4Text || this.standardAnswer)}</p>
          <div class="tg-status ok">理解以后亲手把答案填上去，周末爸爸带你再复盘一次！</div>
        `;
      }
      return `<div class="tg-card"><div class="tg-head"><span>📐 数学 4 阶读题辅导</span><div class="tg-dots">${stepTabs}</div></div>${body}</div>`;
    }

    if (this.guidedTrack === 'cn_write' && this.guidedStep >= 1) {
      const activeWord = Array.isArray(q.words) ? (q.words[this.pickedDictIdx] || q.words[0]) : null;
      const info = buildCnWriteHintCopy(q, activeWord, this.strokeCharIdx);
      const stepTabs = [1, 2, 3, 4]
        .map((n) => `<span class="tg-dot ${this.guidedStep === n ? 'active' : this.guidedStep > n ? 'done' : ''}">${n}</span>`)
        .join('');
      let body = '';
      if (this.guidedStep === 1) {
        body = `
          <p class="tg-tip">${esc(info.step1)}</p>
          <div class="tg-actions"><button type="button" class="tg-btn is-primary" data-tg-step="2">想不起来 → 拆偏旁</button></div>
        `;
      } else if (this.guidedStep === 2) {
        body = `
          <p class="tg-tip">${esc(info.step2)}</p>
          <div class="tg-actions">
            <button type="button" class="tg-btn" data-tg-step="1">↺ 组词</button>
            <button type="button" class="tg-btn is-primary" data-tg-step="3">👀 3 秒瞬时闪卡</button>
          </div>
        `;
      } else if (this.guidedStep === 3) {
        body = `
          <div class="tg-flash-wrap">
            ${
              this.flashRevealed
                ? `<div class="tg-flash-char">${esc(info.targetWord)}</div><div class="tg-flash-timer">倒计时 ${this.flashSecLeft} 秒后自动遮住！</div>`
                : `<div class="tg-flash-cover">${this.flashUsedOnce ? '幕布已遮住，凭印象落笔写到本子上吧！' : '准备好就点下面看 3 秒'}</div>`
            }
          </div>
          <div class="tg-actions">
            <button type="button" id="btn-tg-flash" class="tg-btn is-primary">👀 ${this.flashUsedOnce ? '再闪看 3 秒' : '闪看 3 秒记一记'}</button>
            <button type="button" class="tg-btn is-warn" data-tg-step="4">笔顺示范 →</button>
          </div>
        `;
      } else {
        const charTabsHtml =
          Array.isArray(info.chars) && info.chars.length > 1
            ? `<div class="tg-stroke-tabs">${info.chars
                .map(
                  (ch, ci) =>
                    `<button type="button" class="tg-stroke-tab ${ci === info.charIdx ? 'active' : ''}" data-tg-stroke-char="${ci}">${esc(ch)}</button>`
                )
                .join('')}</div>`
            : '';
        body = `
          ${charTabsHtml}
          <div class="tg-stroke-row">
            <div id="dad-stroke-box" class="tg-stroke-box"></div>
            <div class="tg-tip">看完【<strong>${esc(info.targetChar)}</strong>】笔顺后关掉爸爸，在空白处<strong>遮住默写一遍</strong>再拍照交卷！</div>
          </div>
          <div class="tg-actions">
            <button type="button" id="btn-tg-replay-stroke" class="tg-btn">▶️ 再播笔顺</button>
          </div>
        `;
      }
      return `<div class="tg-card"><div class="tg-head"><span>✍️ 写字防抄 4 阶引导</span><div class="tg-dots">${stepTabs}</div></div>${body}</div>`;
    }

    if (this.guidedTrack === 'cn_basic' && this.guidedStep >= 1) {
      const info = buildCnBasicHintCopy(q);
      return `
        <div class="tg-card">
          <div class="tg-head">
            <span>📚 语文审题小助手</span>
            <div class="tg-dots">
              <span class="tg-dot ${this.guidedStep === 1 ? 'active' : 'done'}">1</span>
              <span class="tg-dot ${this.guidedStep >= 2 ? 'active' : ''}">2</span>
            </div>
          </div>
          <p class="tg-tip">${esc(this.guidedStep === 1 ? info.step1 : info.step2)}</p>
          <div class="tg-actions">
            ${this.guidedStep === 1
              ? `<button type="button" class="tg-btn is-primary" data-tg-step="2">再给个小提示 →</button>`
              : `<button type="button" class="tg-btn" data-tg-step="1">↺ 回第 1 步</button>`}
            <button type="button" class="tg-btn" data-tg-quick="hint">问爸爸思路</button>
          </div>
        </div>
      `;
    }

    if (this.guidedTrack === 'cn_picture' && this.guidedStep >= 1) {
      const stepTabs = [1, 2, 3, 4]
        .map((n) => `<span class="tg-dot ${this.guidedStep === n ? 'active' : this.guidedStep > n ? 'done' : ''}">${n}</span>`)
        .join('');
      let body = '';
      if (this.guidedStep === 1) {
        const qs = buildFourElementQuestions(q);
        const curFe = qs[this.feIdx] || qs[0];
        body = `
          <p class="tg-tip"><strong>${esc(curFe.q)}</strong><br/><span style="color:#ffd54f;">小提示：${esc(curFe.hint)}</span></p>
          <div class="tg-actions">
            ${this.feIdx < qs.length - 1
              ? `<button type="button" id="btn-tg-fe-next" class="tg-btn is-primary">说好啦 → 下一问</button>`
              : `<button type="button" class="tg-btn is-primary" data-tg-step="2">搭 3 节句式小火车 →</button>`}
          </div>
        `;
      } else if (this.guidedStep === 2) {
        const curT = this.trainItems[this.trainActiveIdx] || this.trainItems[0];
        const filledAny = this.trainItems.some((t) => String(t.value || '').trim());
        body = `
          <div class="tg-train-tabs">
            ${this.trainItems
              .map((t, i) => `<button type="button" class="tg-train-tab ${i === this.trainActiveIdx ? 'active' : ''} ${t.value ? 'done' : ''}" data-tg-train="${i}">${i + 1}${t.value ? ' ✓' : ''}</button>`)
              .join('')}
          </div>
          <p class="tg-tip"><strong>${esc(curT.label)}：</strong>${esc(curT.cue)}${curT.value ? `<br/><span style="color:#b9f6ca;">已说：${esc(curT.value)}</span>` : ''}</p>
          <div class="tg-actions">
            <button type="button" id="btn-tg-train-rec" class="tg-btn is-primary ${this.trainRecording ? 'is-rec' : ''}">${this.trainRecording ? '⏹ 说完这一节' : '🎙️ 说这一节'}</button>
            ${filledAny && this.onInsertTrainDraft ? `<button type="button" id="btn-tg-train-fill" class="tg-btn is-ok">✨ 填入草稿</button>` : ''}
            <button type="button" class="tg-btn" data-tg-step="3">好词帮忙 →</button>
          </div>
        `;
      } else if (this.guidedStep === 3) {
        const words = Array.isArray(q.wordBank) ? q.wordBank : [];
        body = `
          <p class="tg-tip">点一个不会用的好词，爸爸举一个<strong>别的场景</strong>的短例句：</p>
          <div class="tg-word-row">
            ${words
              .map((w) => `<button type="button" class="tg-word-chip ${this.trainSelectedWord === w ? 'active' : ''}" data-tg-word="${esc(w)}">${esc(w)}</button>`)
              .join('')}
          </div>
          ${this.trainWordBusy ? `<div class="tg-status">正在想别的场景例句…</div>` : this.trainWordHint ? `<div class="tg-status ok">别的场景：${esc(this.trainWordHint)}<br/>试试套回这幅画里怎么说？</div>` : ''}
          <div class="tg-actions"><button type="button" class="tg-btn is-primary" data-tg-step="4">半句接龙 →</button></div>
        `;
      } else {
        const fullSample = String(q.sampleStory || q.sampleWriting || '').trim();
        const firstHalf = fullSample.slice(0, Math.max(8, Math.min(18, Math.floor(fullSample.length * 0.25))));
        body = `
          <p class="tg-tip"><strong>爸爸起个头，你接后面：</strong><br/>“${esc(firstHalf)}……” </p>
          <div class="tg-actions">
            <button type="button" id="btn-tg-listen-sample" class="tg-btn is-primary">🔊 听一遍范例再复述</button>
          </div>
          ${this.showFullSampleRelay ? `<div class="tg-status">听完啦！合起嘴巴想一想，用自己的话讲一遍吧～</div>` : ''}
        `;
      }
      return `<div class="tg-card"><div class="tg-head"><span>🗣️ 看图说话 4 阶引导</span><div class="tg-dots">${stepTabs}</div></div>${body}</div>`;
    }

    if (this.guidedTrack === 'cn_reading' && this.guidedStep >= 1) {
      return `
        <div class="tg-card">
          <div class="tg-head"><span>📖 阅读理解原文定位</span><span class="tg-dot active">${this.guidedStep}</span></div>
          <p class="tg-tip">${this.guidedStep === 1 ? '已把藏着答案的那几句话在左边<strong>涂荧光黄</strong>啦，快回去读一遍！' : '已帮你缩到最核心的那 1 句话啦，圈出关键词填进空里吧！'}</p>
          <div class="tg-actions">
            ${this.guidedStep === 1 ? `<button type="button" class="tg-btn is-primary" data-tg-step="2">再缩到 1 句</button>` : ''}
            <button type="button" class="tg-btn" data-tg-quick="hint">问爸爸思路</button>
          </div>
        </div>
      `;
    }

    return '';
  }

  renderDrawer() {
    if (!this.drawerEl) return;
    const p = this.getPersona();
    const avatarHtml = p.avatar
      ? `<img src="${p.avatar}" alt="${esc(p.displayName)}" class="st-head-avatar" />`
      : `<span class="st-head-emoji" aria-hidden="true">${p.icon}</span>`;

    // 💬 跟爸爸说几句闲话专属暖心卡片（语音后台转文字，屏幕绝不显示识别内容）
    if (this.casualChatMode) {
      this.drawerEl.classList.remove('is-pick-bar', 'is-compact');
      this.drawerEl.classList.add('is-casual-chat');
      const blockKbCasual = shouldBlockKeyboardInput(this.currentQuest, this.guidedTrack);
      this.drawerEl.innerHTML = `
        <header class="st-header is-casual-head">
          <div class="st-head-left">
            ${avatarHtml}
            <div style="min-width:0;">
              <strong>💬 跟${esc(p.displayName)}说几句闲话</strong>
              <small>有关无关的想法都可以说，后台会悄悄发邮件给真爸爸</small>
            </div>
          </div>
          <div class="st-head-actions">
            <button type="button" id="btn-casual-back" class="st-icon-btn" title="回题目辅导">↩</button>
            <button type="button" id="btn-tutor-close" class="st-icon-btn" title="收起">✕</button>
          </div>
        </header>
        <div class="st-casual-body">
          <p class="st-casual-tip">今天学校里发生什么开心事？觉得哪道题好玩还是太难？直接按下面按钮跟我说吧，<strong>你说的话会直接保密寄给真爸爸，不在屏幕上乱跳字哦！</strong></p>
          <button type="button" id="btn-casual-rec" class="st-casual-rec-btn ${this.casualChatRec ? 'is-rec' : ''}" ${this.casualChatBusy ? 'disabled' : ''}>
            ${this.casualChatRec ? '⏹ 说完啦，悄悄寄给爸爸' : this.casualChatBusy ? '📨 正在悄悄寄给爸爸…' : '🎙️ 点我跟爸爸说几句'}
          </button>
          <div id="st-casual-status" class="st-casual-status">${
            this.casualChatRec
              ? '🎙️ 爸爸正在认真听你说…（后台悄悄识别中，屏幕不显示文字）'
              : this.casualChatReply
              ? esc(this.casualChatReply)
              : blockKbCasual
              ? '🔒 语文写字题已关闭打字输入框，防止拼音输入法露字，请用上面语音告诉爸爸～'
              : '也可以打字悄悄发给爸爸：'
          }</div>
          ${
            blockKbCasual
              ? ''
              : `
                <div class="st-input-row">
                  <input id="st-casual-input" type="text" maxlength="400" placeholder="打字也可以，发送后直接保密寄给真爸爸…" ${this.casualChatBusy ? 'disabled' : ''} />
                  <button type="button" id="btn-casual-send" class="st-send-btn" ${this.casualChatBusy ? 'disabled' : ''}>悄悄寄出</button>
                </div>
              `
          }
          <div class="st-casual-foot">
            <button type="button" id="btn-casual-back-2" class="tg-btn">← 回到题目辅导</button>
            <button type="button" id="btn-casual-done" class="tg-btn is-primary">🚀 继续做题</button>
          </div>
        </div>
      `;
      this.drawerEl.querySelector('#btn-tutor-close')?.addEventListener('click', () => this.close());
      this.drawerEl.querySelector('#btn-casual-done')?.addEventListener('click', () => this.close());
      const goBack = () => {
        if (this.casualChatRec) {
          this.casualChatRec = false;
          try { this.iseRecorder?.stopStoryRecording?.(); } catch (_e) {}
        }
        this.casualChatMode = false;
        this.drawerEl?.classList.remove('is-casual-chat');
        this.renderDrawer();
        this.updateSmartDock();
      };
      this.drawerEl.querySelector('#btn-casual-back')?.addEventListener('click', goBack);
      this.drawerEl.querySelector('#btn-casual-back-2')?.addEventListener('click', goBack);
      this.drawerEl.querySelector('#btn-casual-rec')?.addEventListener('click', () => this.toggleCasualChatVoice());
      this.drawerEl.querySelector('#btn-casual-send')?.addEventListener('click', () => {
        const inp = this.drawerEl?.querySelector('#st-casual-input');
        const val = String(inp?.value || '').trim();
        if (!val) return;
        inp.value = '';
        this.submitCasualChat(val);
      });
      this.drawerEl.querySelector('#st-casual-input')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          const val = String(e.target.value || '').trim();
          if (!val) return;
          e.target.value = '';
          this.submitCasualChat(val);
        }
      });
      this.updateSmartDock();
      return;
    }

    this.drawerEl.classList.remove('is-casual-chat');

    // 顶部极简 48px 指题横幅：0% 遮挡任何题卡与键盘
    if (this.pickMode) {
      this.drawerEl.classList.add('is-pick-bar');
      this.drawerEl.classList.remove('is-compact');
      this.drawerEl.style.left = '';
      this.drawerEl.style.top = '';
      this.drawerEl.style.right = '';
      this.drawerEl.style.bottom = '';
      this.drawerEl.innerHTML = `
        <div class="st-pick-bar-inner">
          ${avatarHtml}
          <span class="st-pick-bar-text">👆 哪一题卡住啦？直接用手指点一下发光的那道题！</span>
          <button type="button" id="btn-tutor-casual-chat" class="st-quick-chip is-casual-chip">💬 说闲话</button>
          <button type="button" id="btn-tutor-close" class="st-icon-btn" title="取消">✕</button>
        </div>
      `;
      this.drawerEl.querySelector('#btn-tutor-casual-chat')?.addEventListener('click', () => {
        this.clearPickMode();
        this.casualChatMode = true;
        this.casualChatReply = '';
        this.renderDrawer();
      });
      this.drawerEl.querySelector('#btn-tutor-close')?.addEventListener('click', () => this.close());
      return;
    }

    this.drawerEl.classList.remove('is-pick-bar');
    this.drawerEl.classList.toggle('is-compact', !this.isExpanded);
    this.drawerEl.classList.toggle('has-reply', !this.isExpanded && this.messages.length > 1);

    const guidedHtml = this.renderGuidedPanelHtml();
    const hasCustomExchange = this.messages.length > 1;
    // 有引导卡片时，一旦孩子发过真实提问，最新 1 轮问答必须立刻显示在卡片下方，绝不隐藏！
    const visibleMessages = this.isExpanded
      ? this.messages
      : hasCustomExchange
      ? this.messages.slice(-2)
      : guidedHtml
      ? []
      : this.messages.slice(-1);

    const msgHtml = visibleMessages
      .map((m, idx) => {
        const realIdx = this.messages.length - visibleMessages.length + idx;
        if (m.role === 'user') {
          const shownUserText = m.displayText !== undefined ? m.displayText : maskSecretTextForStudent(m.text, this.currentQuest);
          return `<div class="st-msg is-user"><div class="st-bubble">${esc(shownUserText)}</div></div>`;
        }
        return `
          <div class="st-msg is-tutor ${m.isBug ? 'is-bug' : ''}">
            <div class="st-bubble">
              <div>${esc(m.text)}</div>
              ${m.isBug ? '<div class="st-bug-badge">✅ 已记下告诉爸妈去修</div>' : ''}
            </div>
            <button type="button" class="st-replay-btn" data-st-replay="${realIdx}" title="再听一遍">🔊</button>
          </div>
        `;
      })
      .join('');

    const quiet = this.isQuietGuardActive();
    const canRepick = collectPickableTargets(document.getElementById('quest-stage') || document).length >= 2;
    const shortSub = this.subContextText.length > 22
      ? `${this.subContextText.slice(0, 22)}…`
      : this.subContextText;
    const headSubtitle = quiet
      ? '先自己读题试试，我在旁边加油'
      : this.subContextText
      ? shortSub
      : p.roleTitle;

    const isSecret = isSecretWordQuest(this.currentQuest);
    const blockKb = shouldBlockKeyboardInput(this.currentQuest, this.guidedTrack);

    const quickRowHtml = quiet
      ? `<button type="button" id="btn-tutor-casual-chat" class="st-quick-chip is-casual-chip">💬 跟爸爸说闲话</button>
         <button type="button" class="st-quick-chip is-bug" data-st-quick="report_bug" data-st-text="这里卡住出问题了" ${this.isBusy ? 'disabled' : ''}>🐞 报问题</button>`
      : guidedHtml
      ? `<button type="button" id="btn-tutor-casual-chat" class="st-quick-chip is-casual-chip">💬 跟爸爸说闲话</button>
         ${canRepick ? `<button type="button" id="btn-tutor-repick" class="st-quick-chip is-repick">👆 换一题</button>` : ''}
         <button type="button" class="st-quick-chip is-bug" data-st-quick="report_bug" data-st-text="这里卡住出问题了" ${this.isBusy ? 'disabled' : ''}>🐞 报问题</button>`
      : `<button type="button" id="btn-tutor-casual-chat" class="st-quick-chip is-casual-chip">💬 跟爸爸说闲话</button>
         <button type="button" class="st-quick-chip" data-st-quick="confused" data-st-text="这题没看懂" ${this.isBusy ? 'disabled' : ''}>🤔 没看懂</button>
         <button type="button" class="st-quick-chip" data-st-quick="hint" data-st-text="指个小提示" ${this.isBusy ? 'disabled' : ''}>👆 指一步</button>
         <button type="button" class="st-quick-chip is-bug" data-st-quick="report_bug" data-st-text="这里卡住出问题了" ${this.isBusy ? 'disabled' : ''}>🐞 报问题</button>`;

    this.drawerEl.innerHTML = `
      <header class="st-header" title="可按住拖动位置">
        <div class="st-head-left">
          ${avatarHtml}
          <div style="min-width:0;">
            <strong>${esc(p.displayName)}</strong>
            <small>${esc(headSubtitle)}</small>
          </div>
        </div>
        <div class="st-head-actions">
          <button type="button" id="btn-tutor-expand" class="st-icon-btn" title="${this.isExpanded ? '收起迷你气泡' : '展开全部对话'}">${this.isExpanded ? '⤡' : '⤢'}</button>
          <button type="button" id="btn-tutor-mute" class="st-icon-btn" title="${this.voiceMuted ? '开启朗读' : '静音'}">${this.voiceMuted ? '🔇' : '🔊'}</button>
          <button type="button" id="btn-tutor-close" class="st-icon-btn" title="收起">✕</button>
        </div>
      </header>

      <div id="st-messages" class="st-messages">
        ${guidedHtml}
        ${msgHtml}
        ${this.isBusy ? `<div class="st-thinking">${esc(p.displayName)}正在看这一题…</div>` : ''}
      </div>

      <div class="st-quick-row">
        ${quickRowHtml}
      </div>

      <footer class="st-composer">
        <div id="st-voice-status" class="st-voice-status ${this.isRecording ? '' : 'hidden'}">${blockKb || isSecret ? '🎙️ 正在听你提问…（已隐藏汉字字形）' : '🎙️ 正在听你说，再点一下发送…'}</div>
        ${
          blockKb
            ? `
              <div class="st-voice-only-bar">
                <button type="button" id="btn-tutor-voice" class="st-voice-only-btn ${this.isRecording ? 'is-recording' : ''}" ${this.isBusy ? 'disabled' : ''}>
                  ${this.isRecording ? '⏹ 说完点我发送给爸爸' : '🎙️ 按住或点击开口问爸爸（语文写字防输入法泄字）'}
                </button>
                <div class="st-voice-only-hint">🔒 已关闭文字键盘，避免拼音输入法弹出不会写的字哦</div>
              </div>
            `
            : `
              <div class="st-input-row">
                <button type="button" id="btn-tutor-voice" class="st-voice-btn ${this.isRecording ? 'is-recording' : ''}" title="开口问" ${this.isBusy ? 'disabled' : ''}>
                  ${this.isRecording ? '⏹' : '🎙️'}
                </button>
                <input id="tutor-text-input" type="text" maxlength="200" placeholder="点麦克风或打字问我…" ${this.isBusy ? 'disabled' : ''} />
                <button type="button" id="btn-tutor-send" class="st-send-btn" ${this.isBusy ? 'disabled' : ''}>发送</button>
              </div>
            `
        }
      </footer>
    `;

    this.bindDrawerEvents();
    this.updateSmartDock();
  }

  bindDrawerEvents() {
    this.drawerEl.querySelector('#btn-tutor-close')?.addEventListener('click', () => this.close());
    this.drawerEl.querySelector('#btn-tutor-expand')?.addEventListener('click', () => {
      this.isExpanded = !this.isExpanded;
      this.renderDrawer();
      this.scrollToBottom();
      this.pointAtCurrentAnchor();
    });
    this.drawerEl.querySelector('#btn-tutor-mute')?.addEventListener('click', () => {
      this.voiceMuted = !this.voiceMuted;
      if (this.voiceMuted) this.cancelSpeak();
      this.renderDrawer();
    });
    this.drawerEl.querySelector('#btn-tutor-casual-chat')?.addEventListener('click', () => {
      this.stopRecordingIfNeeded();
      this.casualChatMode = true;
      this.casualChatReply = '';
      this.renderDrawer();
    });
    this.drawerEl.querySelector('#btn-tutor-repick')?.addEventListener('click', () => {
      const targets = collectPickableTargets(document.getElementById('quest-stage') || document);
      if (targets.length >= 2) {
        this.enterPickTargetMode(targets);
        this.renderDrawer();
      }
    });

    // 标题栏可自由拖拽挪位置
    const headEl = this.drawerEl.querySelector('.st-header');
    if (headEl && !this.isExpanded && !this.pickMode) {
      headEl.addEventListener('pointerdown', (e) => {
        if (e.target && e.target.closest && e.target.closest('button')) return;
        const rect = this.drawerEl.getBoundingClientRect();
        const startX = e.clientX;
        const startY = e.clientY;
        const origL = rect.left;
        const origT = rect.top;
        headEl.classList.add('is-dragging');
        const onMove = (ev) => {
          const nextL = Math.max(8, Math.min(window.innerWidth - rect.width - 8, origL + (ev.clientX - startX)));
          const nextT = Math.max(54, Math.min(window.innerHeight - rect.height - 8, origT + (ev.clientY - startY)));
          this.userDraggedPos = { left: nextL, top: nextT };
          this.drawerEl.style.left = `${Math.round(nextL)}px`;
          this.drawerEl.style.top = `${Math.round(nextT)}px`;
          this.drawerEl.style.right = 'auto';
          this.drawerEl.style.bottom = 'auto';
        };
        const onUp = () => {
          headEl.classList.remove('is-dragging');
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      });
    }

    this.drawerEl.querySelectorAll('[data-tg-en-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.enStep = Number(btn.getAttribute('data-tg-en-step') || 1);
        this.renderDrawer();
        this.updateSmartDock();
      });
    });
    this.drawerEl.querySelector('#btn-tg-en-say')?.addEventListener('click', () => {
      const q = this.currentQuest || {};
      const activeObj = this.resolveActiveEnglishWordObj(q);
      const sayWord =
        q.type === 'en_reading'
          ? (q._activeEnReadSub?.prompt || q.passageTitle || (q.paragraphs || [])[0] || '')
          : activeObj?.word
          ? activeObj.word
          : q.ttsText || q.promptEn || q.question || '';
      if (sayWord && window.speechSynthesis && typeof SpeechSynthesisUtterance !== 'undefined') {
        try {
          stopVoice();
          window.speechSynthesis.cancel();
          const u = new SpeechSynthesisUtterance(String(sayWord));
          u.lang = 'en-US';
          u.rate = 0.88;
          window.speechSynthesis.speak(u);
        } catch (_e) {}
      }
    });
    this.drawerEl.querySelector('#btn-tg-en-say-hl')?.addEventListener('click', () => {
      const hlText = this.enReadHlEls.map((el) => (el.textContent || '').trim()).filter(Boolean).join(' ');
      const fallback = (this.currentQuest?.paragraphs || [])[0] || '';
      const speakText = hlText || fallback;
      if (speakText && window.speechSynthesis && typeof SpeechSynthesisUtterance !== 'undefined') {
        try {
          stopVoice();
          window.speechSynthesis.cancel();
          const u = new SpeechSynthesisUtterance(String(speakText));
          u.lang = 'en-US';
          u.rate = 0.86;
          window.speechSynthesis.speak(u);
        } catch (_e) {}
      }
    });

    this.drawerEl.querySelectorAll('[data-tg-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.enterGuidedStep(Number(btn.getAttribute('data-tg-step') || 1));
        this.renderDrawer();
        this.updateSmartDock();
        this.pointAtCurrentAnchor();
      });
    });

    this.drawerEl.querySelectorAll('[data-tg-quick]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.submitMessage('帮我再讲简单一点', btn.getAttribute('data-tg-quick') || 'hint');
      });
    });

    // 数学第 1 阶读题核对（默认讯飞 IAT，可切本地声波）
    this.drawerEl.querySelector('#btn-tg-math-read')?.addEventListener('click', () => {
      this.handleMathReadCheck();
    });
    this.drawerEl.querySelector('#btn-tg-switch-vol')?.addEventListener('click', () => {
      if (this.onSwitchReadMode) this.onSwitchReadMode('volume');
      this.mathReadStatus = '已切换为本地声波检测，点上方按钮大声读题即可！';
      this.renderDrawer();
    });

    // 写字第 3 阶 3 秒瞬时记忆闪卡
    this.drawerEl.querySelector('#btn-tg-flash')?.addEventListener('click', () => {
      if (this.flashTimer) window.clearInterval(this.flashTimer);
      this.flashRevealed = true;
      this.flashUsedOnce = true;
      this.flashSecLeft = 3;
      this.renderDrawer();
      this.flashTimer = window.setInterval(() => {
        this.flashSecLeft -= 1;
        if (this.flashSecLeft <= 0) {
          window.clearInterval(this.flashTimer);
          this.flashTimer = null;
          this.flashRevealed = false;
        }
        if (this.isOpen) this.renderDrawer();
      }, 1000);
    });
    this.drawerEl.querySelector('#btn-tg-replay-stroke')?.addEventListener('click', () => {
      const q = this.currentQuest || {};
      const activeWord = Array.isArray(q.words) ? (q.words[this.pickedDictIdx] || q.words[0]) : null;
      const info = buildCnWriteHintCopy(q, activeWord, this.strokeCharIdx);
      if (this.strokeWriter?.animateCharacter) {
        this.strokeWriter.animateCharacter();
      } else {
        this.mountStrokeDemoInDrawer(info.targetChar);
      }
    });
    this.drawerEl.querySelectorAll('[data-tg-stroke-char]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.strokeCharIdx = Number(btn.getAttribute('data-tg-stroke-char') || 0);
        const q = this.currentQuest || {};
        const activeWord = Array.isArray(q.words) ? (q.words[this.pickedDictIdx] || q.words[0]) : null;
        const info = buildCnWriteHintCopy(q, activeWord, this.strokeCharIdx);
        this.renderDrawer();
        window.setTimeout(() => this.mountStrokeDemoInDrawer(info.targetChar), 40);
      });
    });

    // 看图说话 4 阶互动
    this.drawerEl.querySelector('#btn-tg-fe-next')?.addEventListener('click', () => {
      this.feIdx += 1;
      const qs = buildFourElementQuestions(this.currentQuest || {});
      if (qs[this.feIdx]) this.speakGentle(qs[this.feIdx].q);
      this.renderDrawer();
    });
    this.drawerEl.querySelectorAll('[data-tg-train]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.trainActiveIdx = Number(btn.getAttribute('data-tg-train') || 0);
        this.renderDrawer();
      });
    });
    this.drawerEl.querySelector('#btn-tg-train-rec')?.addEventListener('click', () => {
      this.handleTrainRecord();
    });
    this.drawerEl.querySelector('#btn-tg-train-fill')?.addEventListener('click', () => {
      const merged = this.trainItems.map((t) => String(t.value || '').trim()).filter(Boolean).join(' ');
      if (merged && this.onInsertTrainDraft) {
        this.onInsertTrainDraft({ quest: this.currentQuest, draftText: merged, items: this.trainItems });
      }
    });
    this.drawerEl.querySelectorAll('[data-tg-word]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const w = btn.getAttribute('data-tg-word') || '';
        this.trainSelectedWord = w;
        this.trainWordBusy = true;
        this.trainWordHint = '';
        this.renderDrawer();
        const hint = await getOtherSceneExample(w, this.currentQuest || {}, this.getSettings());
        this.trainWordBusy = false;
        this.trainWordHint = hint;
        if (this.isOpen) this.renderDrawer();
        this.speakGentle(hint);
      });
    });
    this.drawerEl.querySelector('#btn-tg-listen-sample')?.addEventListener('click', () => {
      const fullSample = String(this.currentQuest?.sampleStory || this.currentQuest?.sampleWriting || '').trim();
      if (fullSample) {
        this.showFullSampleRelay = true;
        this.speakGentle(fullSample);
        this.renderDrawer();
      }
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

  async handleMathReadCheck() {
    const stem = this.getActiveStemText();
    const readMode = this.getSettings().mathReadCheckMode === 'volume' ? 'volume' : 'iat';
    if (this.mathReadBusy) {
      if (readMode === 'volume' && this.stopVolumeCheck) {
        this.stopVolumeCheck();
        this.stopVolumeCheck = null;
      } else {
        this.iseRecorder?.stopStoryRecording?.();
      }
      this.mathReadBusy = false;
      this.renderDrawer();
      return;
    }

    stopVoice();
    this.cancelSpeak();
    this.mathReadBusy = true;
    this.mathReadStatus = readMode === 'volume' ? '正在听你大声读题…' : '正在用讯飞核对你读的数字和字眼…';
    this.mathReadVolPct = 0;
    this.renderDrawer();

    if (readMode === 'volume') {
      const targetMs = Math.max(2200, Math.min(5500, stem.length * 110));
      this.stopVolumeCheck = await runLocalVolumeReadCheck({
        targetMs,
        onProgress: (pct) => {
          this.mathReadVolPct = pct;
          const b = this.drawerEl?.querySelector('#btn-tg-math-read');
          if (b) b.textContent = `⏹ 听到啦 ${pct}%`;
        },
        onDone: ({ ok, reason }) => {
          this.mathReadBusy = false;
          this.stopVolumeCheck = null;
          if (ok) {
            this.mathReadPassed = true;
            this.mathReadStatus = reason;
            this.speakGentle(reason);
          } else {
            this.mathReadFails += 1;
            this.mathReadStatus = reason;
          }
          if (this.isOpen) this.renderDrawer();
        }
      });
      return;
    }

    // 默认走讯飞 IAT 实时语音转文字核对数字与字眼
    if (!this.iseRecorder || typeof this.iseRecorder.startStoryRecording !== 'function') {
      this.mathReadBusy = false;
      this.mathReadFails += 1;
      this.mathReadStatus = '讯飞麦克风暂不可用，可切“本地声波检测”或点我已读完。';
      this.renderDrawer();
      return;
    }

    await this.iseRecorder.startStoryRecording({
      settings: this.getSettings(),
      lang: 'zh_cn',
      onStatus: (msg) => {
        if (this.mathReadBusy) {
          this.mathReadStatus = String(msg || '正在听你读题…');
          const el = this.drawerEl?.querySelector('.tg-status');
          if (el) el.textContent = this.mathReadStatus;
        }
      },
      onTranscript: () => {
        // 语音识别全程在后台进行，不在屏幕上回显文字
        if (this.mathReadBusy) {
          this.mathReadStatus = '🎙️ 爸爸正在认真核对你读的题目…';
        }
      },
      onComplete: ({ transcript, error }) => {
        this.mathReadBusy = false;
        const clean = String(transcript || '').trim();
        if (!clean) {
          this.mathReadFails += 1;
          this.mathReadStatus = error ? `识别没成功（${error}），可切换本地声波检测。` : '没听清声音哦，请再大声读一遍或切换本地声波检测。';
          if (this.isOpen) this.renderDrawer();
          return;
        }
        const check = verifyMathReadingMatch(stem, clean);
        this.mathReadPassed = check.pass;
        if (!check.pass) this.mathReadFails += 1;
        this.mathReadStatus = check.feedback;
        this.speakGentle(check.feedback);
        if (this.isOpen) this.renderDrawer();
      }
    });
  }

  async handleTrainRecord() {
    if (this.trainRecording) {
      this.trainRecording = false;
      this.iseRecorder?.stopStoryRecording?.();
      this.renderDrawer();
      return;
    }
    if (!this.iseRecorder || typeof this.iseRecorder.startStoryRecording !== 'function') return;
    stopVoice();
    this.cancelSpeak();
    this.trainRecording = true;
    const idx = this.trainActiveIdx;
    this.renderDrawer();
    await this.iseRecorder.startStoryRecording({
      settings: this.getSettings(),
      lang: 'zh_cn',
      onComplete: ({ transcript }) => {
        this.trainRecording = false;
        const clean = String(transcript || '').trim();
        if (clean && this.trainItems[idx]) {
          this.trainItems[idx].value = clean;
          if (idx < this.trainItems.length - 1) this.trainActiveIdx = idx + 1;
        }
        if (this.isOpen) this.renderDrawer();
      }
    });
  }

  scrollToBottom() {
    const box = this.drawerEl?.querySelector('#st-messages');
    if (box) box.scrollTop = box.scrollHeight;
  }

  async toggleCasualChatVoice() {
    if (this.casualChatBusy) return;
    if (this.casualChatRec) {
      this.casualChatRec = false;
      this.renderDrawer();
      try { this.iseRecorder?.stopStoryRecording?.(); } catch (_e) {}
      return;
    }
    if (!this.iseRecorder || typeof this.iseRecorder.startStoryRecording !== 'function') {
      const st = this.drawerEl?.querySelector('#st-casual-status');
      if (st) st.textContent = '麦克风暂不可用，请在下面输入框打字悄悄发给爸爸哦～';
      return;
    }
    stopVoice();
    this.cancelSpeak();
    this.casualChatRec = true;
    this.casualChatReply = '';
    this.renderDrawer();
    await this.iseRecorder.startStoryRecording({
      settings: this.getSettings(),
      lang: 'zh_cn',
      onStatus: () => {
        const st = this.drawerEl?.querySelector('#st-casual-status');
        if (st && this.casualChatRec) {
          st.textContent = '🎙️ 爸爸正在认真听你说…（后台悄悄识别，屏幕不显示文字）';
        }
      },
      onTranscript: () => {
        // 严格不在屏幕显示语音识别文字
      },
      onComplete: ({ transcript }) => {
        this.casualChatRec = false;
        const clean = String(transcript || '').trim();
        if (clean && this.isOpen && this.casualChatMode) {
          this.submitCasualChat(clean);
        } else if (this.isOpen) {
          this.casualChatReply = '刚才声音太轻没听清，再点一次跟我说说吧～';
          this.renderDrawer();
        }
      }
    });
  }

  async submitCasualChat(rawText) {
    const clean = String(rawText || '').trim();
    if (!clean || this.casualChatBusy) return;
    this.casualChatBusy = true;
    this.renderDrawer();
    let reply = '哈哈，爸爸都听到啦！已经把你的想法悄悄发邮件告诉真爸爸咯～咱们继续加油！';
    if (this.onDadCasualChat) {
      try {
        const res = await this.onDadCasualChat({
          stage: this.currentStage,
          quest: this.currentQuest,
          text: clean
        });
        if (res && res.reply) reply = res.reply;
      } catch (_e) {}
    }
    this.casualChatBusy = false;
    this.casualChatReply = `✅ ${reply}`;
    if (this.isOpen && this.casualChatMode) {
      this.renderDrawer();
    }
    this.speakGentle(reply);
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
        st.textContent = '小麦克风暂不可用，可先打字或点上方按钮哦。';
        st.classList.remove('hidden');
      }
      return;
    }

    stopVoice();
    this.cancelSpeak();
    this.isRecording = true;
    this.renderDrawer();

    const secretMode = isSecretWordQuest(this.currentQuest);

    await this.iseRecorder.startStoryRecording({
      settings: this.getSettings(),
      lang: 'zh_cn',
      onStatus: () => {
        const st = this.drawerEl?.querySelector('#st-voice-status');
        if (st && this.isRecording) {
          st.textContent = '🎙️ 正在认真听你说…（后台识别中，说完点停止）';
          st.classList.remove('hidden');
        }
      },
      onTranscript: () => {
        // 严格不在屏幕上显示任何语音识别文字，仅在后台接收转写结果
      },
      onComplete: ({ transcript }) => {
        this.isRecording = false;
        const clean = String(transcript || '').trim();
        if (clean && this.isOpen) {
          this.submitMessage(clean, '', { fromVoice: true });
        } else {
          this.renderDrawer();
        }
      }
    });
  }

  async submitMessage(rawText, quickIntent = '', opts = {}) {
    if (this.isBusy) return;
    this.stopRecordingIfNeeded();
    const userText = String(rawText || '').trim();
    if (!userText) return;

    const fromVoice = Boolean(opts && opts.fromVoice);
    const p = this.getPersona();
    const elapsedSec = this.getElapsedSec();
    const isBugTap = isBugMessageText(userText, quickIntent);
    const isSpecificAsk = isThoughtfulSpecificQuestion(userText, quickIntent);
    const maskedUserDisplay = fromVoice
      ? '🎙️ 语音已悄悄告诉爸爸'
      : maskSecretTextForStudent(userText, this.currentQuest);

    if (this.isQuietGuardActive() && !isBugTap && !isSpecificAsk) {
      const waitLeft = Math.max(1, getConfiguredGuardSec() - elapsedSec);
      const guardReply = `先自己读题试试呀！再想 ${waitLeft} 秒或试一次，${p.displayName}就来指给你看～`;
      this.messages.push({ role: 'user', text: userText, displayText: maskedUserDisplay });
      this.messages.push({ role: 'assistant', text: guardReply, mood: 'calm', isBug: false, earlyGuard: true });
      if (this.isOpen) {
        this.renderDrawer();
        this.scrollToBottom();
        this.pointAtCurrentAnchor();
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
    if (this.pickMode) this.clearPickMode();
    this.messages.push({ role: 'user', text: userText, displayText: maskedUserDisplay });
    this.isBusy = true;
    this.renderDrawer();
    this.scrollToBottom();
    this.pointAtCurrentAnchor();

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
        subContextText: this.subContextText,
        scaffoldStep: nextStep || 1,
        settings: this.getSettings()
      });
    } catch (_err) {
      result = {
        reply: `别着急，${p.displayName}陪你一起看这一步！`,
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
      window.setTimeout(() => this.scrollToBottom(), 60);
      this.pointAtCurrentAnchor();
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
