// ============================================================================
// analytics-manager.js — 家长端全维度学情记录、标准答案提取与掌握度分析中心
// - 实时记录每题作答次数、错题历史、单题专注耗时、是否触发提示/揭晓答案
// - 覆盖全站 100% 题型的标准答案与解题讲解提取（用于连错5次讲解 & 家长端查阅）
// - 多维度分析：三科掌握率、7关热力进度、薄弱项/耗时项诊断、每日学习时长
// ============================================================================

export const ANALYTICS_STORAGE_KEY = 'rg_metro_academy_analytics_v1';

function isSandboxAnalytics() {
  try {
    return new URLSearchParams(window.location.search || '').get('sandbox') === 'parent';
  } catch (_err) {
    return false;
  }
}

function getAnalyticsStore() {
  return isSandboxAnalytics() ? window.sessionStorage : window.localStorage;
}

function getAnalyticsKey() {
  return isSandboxAnalytics() ? 'rg_psbx_analytics_v1' : ANALYTICS_STORAGE_KEY;
}

export function loadAnalytics() {
  const empty = () => ({
    quests: {},
    dailyTime: {},
    writingLogs: [],
    tutorLogs: [],
    bugReports: [],
    enWordbook: [],
    cnHardChars: [],
    homeworkWrongWords: []
  });
  try {
    const raw = getAnalyticsStore().getItem(getAnalyticsKey());
    if (!raw) return empty();
    const parsed = JSON.parse(raw);
    return {
      quests: parsed.quests && typeof parsed.quests === 'object' ? parsed.quests : {},
      dailyTime: parsed.dailyTime && typeof parsed.dailyTime === 'object' ? parsed.dailyTime : {},
      writingLogs: Array.isArray(parsed.writingLogs) ? parsed.writingLogs : [],
      tutorLogs: Array.isArray(parsed.tutorLogs) ? parsed.tutorLogs : [],
      bugReports: Array.isArray(parsed.bugReports) ? parsed.bugReports : [],
      enWordbook: Array.isArray(parsed.enWordbook) ? parsed.enWordbook : [],
      cnHardChars: Array.isArray(parsed.cnHardChars) ? parsed.cnHardChars : [],
      homeworkWrongWords: Array.isArray(parsed.homeworkWrongWords) ? parsed.homeworkWrongWords : []
    };
  } catch (_err) {
    return empty();
  }
}

export function saveAnalytics(data) {
  try {
    getAnalyticsStore().setItem(getAnalyticsKey(), JSON.stringify(data));
  } catch (_err) {
    // 忽略存储限额异常
  }
  return data;
}

export function resetAnalytics() {
  const empty = {
    quests: {},
    dailyTime: {},
    writingLogs: [],
    tutorLogs: [],
    bugReports: [],
    enWordbook: [],
    cnHardChars: [],
    homeworkWrongWords: []
  };
  saveAnalytics(empty);
  return empty;
}

function ensureQuestRecord(analytics, stage, quest, nowIso = new Date().toISOString()) {
  const qid = quest.id;
  if (!analytics.quests[qid]) {
    analytics.quests[qid] = {
      questId: qid,
      stageId: stage ? stage.id : '',
      stageTag: stage ? stage.shortTag : '',
      stageTitle: stage ? stage.title : '',
      subject: quest._subject || 'math',
      engine: quest._engine || '',
      questType: quest.type || quest._engine || '',
      title: quest.title || quest.char || qid,
      attempts: 0,
      wrongCount: 0,
      solved: false,
      firstTrySolved: false,
      usedHint: false,
      revealedAnswer: false,
      totalTimeSec: 0,
      lastDurationSec: 0,
      firstActionSec: 0,
      tutorCount: 0,
      tutorAssisted: false,
      dadFullExplained: false,
      independentStar: false,
      earlyTutorClicks: 0,
      skipCount: 0,
      wrongHistory: [],
      events: [],
      lastAttemptAt: nowIso,
      solvedAt: null
    };
  }
  const rec = analytics.quests[qid];
  if (!Array.isArray(rec.events)) rec.events = [];
  if (typeof rec.firstActionSec !== 'number') rec.firstActionSec = 0;
  if (typeof rec.tutorCount !== 'number') rec.tutorCount = 0;
  if (typeof rec.tutorAssisted !== 'boolean') rec.tutorAssisted = false;
  if (typeof rec.dadFullExplained !== 'boolean') rec.dadFullExplained = false;
  if (typeof rec.independentStar !== 'boolean') rec.independentStar = false;
  if (typeof rec.earlyTutorClicks !== 'number') rec.earlyTutorClicks = 0;
  if (typeof rec.skipCount !== 'number') rec.skipCount = 0;
  if (stage) {
    rec.stageId = stage.id;
    rec.stageTag = stage.shortTag;
    rec.stageTitle = stage.title;
  }
  return rec;
}

/**
 * 隐形做题行为时间线记录（完全后台静默，不弹出任何提示，不占麦不拍照）
 * type: 'enter' | 'first_input' | 'wrong' | 'hint' | 'reveal' | 'tutor' | 'skip' | 'solve'
 */
export function recordQuestTimelineEvent(analytics, { stage, quest, type, elapsedSec = 0, detail = '' }) {
  if (!analytics || !quest || !quest.id || !type) return analytics;
  const nowIso = new Date().toISOString();
  const rec = ensureQuestRecord(analytics, stage, quest, nowIso);
  const safeElapsed = Math.max(0, Math.min(3600, Math.round(elapsedSec || 0)));

  if (type === 'first_input' && safeElapsed > 0) {
    if (!rec.firstActionSec || safeElapsed < rec.firstActionSec) {
      rec.firstActionSec = safeElapsed;
    }
  } else if (type === 'tutor') {
    rec.tutorCount = (rec.tutorCount || 0) + 1;
  } else if (type === 'tutor_full') {
    rec.tutorAssisted = true;
    rec.dadFullExplained = true;
    rec.tutorCount = (rec.tutorCount || 0) + 1;
  } else if (type === 'tutor_early') {
    rec.earlyTutorClicks = (rec.earlyTutorClicks || 0) + 1;
  } else if (type === 'skip') {
    rec.skipCount = (rec.skipCount || 0) + 1;
  }

  rec.events.push({
    t: String(type).slice(0, 16),
    at: nowIso,
    d: safeElapsed,
    v: String(detail || '').slice(0, 80)
  });
  if (rec.events.length > 12) {
    rec.events = rec.events.slice(-12);
  }
  saveAnalytics(analytics);
  return analytics;
}

/**
 * 记录一条孩子与学习辅导者的对话存档（最多保留 40 条）
 */
export function recordTutorLog(analytics, entry = {}) {
  if (!analytics) return analytics;
  if (!Array.isArray(analytics.tutorLogs)) analytics.tutorLogs = [];
  const log = {
    id: `tl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    questId: String(entry.questId || ''),
    stageTag: String(entry.stageTag || ''),
    questTitle: String(entry.questTitle || '').slice(0, 60),
    personaId: String(entry.personaId || 'roxy'),
    personaName: String(entry.personaName || 'Roxy').slice(0, 16),
    mood: String(entry.mood || 'calm'),
    userText: String(entry.userText || '').slice(0, 260),
    reply: String(entry.reply || '').slice(0, 320),
    isBug: Boolean(entry.isBug),
    elapsedSec: Math.max(0, Math.round(Number(entry.elapsedSec || 0))),
    scaffoldStep: Math.max(0, Math.round(Number(entry.scaffoldStep || 0))),
    earlyGuard: Boolean(entry.earlyGuard),
    source: String(entry.source || ''),
    kind: String(entry.kind || 'tutor'),
    mailStatus: String(entry.mailStatus || ''),
    accuracyPct:
      entry.accuracyPct !== undefined && entry.accuracyPct !== null && Number.isFinite(Number(entry.accuracyPct))
        ? Math.round(Number(entry.accuracyPct))
        : null,
    createdAt: new Date().toISOString()
  };
  analytics.tutorLogs.unshift(log);
  if (analytics.tutorLogs.length > 40) analytics.tutorLogs = analytics.tutorLogs.slice(0, 40);
  saveAnalytics(analytics);
  return analytics;
}

/**
 * 记录一条孩子在辅导对话中反馈的 Bug / 卡顿报告（最多保留 30 条）
 */
export function recordBugReport(analytics, entry = {}) {
  if (!analytics) return analytics;
  if (!Array.isArray(analytics.bugReports)) analytics.bugReports = [];
  const report = {
    id: `bg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    questId: String(entry.questId || ''),
    stageId: String(entry.stageId || ''),
    stageTag: String(entry.stageTag || ''),
    questTitle: String(entry.questTitle || '').slice(0, 60),
    category: String(entry.category || '交互卡顿').slice(0, 24),
    summary: String(entry.summary || entry.userText || '').slice(0, 120),
    userText: String(entry.userText || '').slice(0, 260),
    runtimeErrors: Array.isArray(entry.runtimeErrors)
      ? entry.runtimeErrors.slice(-3).map((s) => String(s).slice(0, 140))
      : [],
    resolved: false,
    createdAt: new Date().toISOString()
  };
  analytics.bugReports.unshift(report);
  if (analytics.bugReports.length > 30) analytics.bugReports = analytics.bugReports.slice(0, 30);
  saveAnalytics(analytics);
  return analytics;
}

export function toggleBugReportResolved(analytics, bugId) {
  if (!analytics || !Array.isArray(analytics.bugReports)) return analytics;
  const hit = analytics.bugReports.find((b) => b && b.id === bugId);
  if (hit) {
    hit.resolved = !hit.resolved;
    saveAnalytics(analytics);
  }
  return analytics;
}

/**
 * 收录一条英语生词本查询记录（按小写 word 去重，递增 lookupCount，保留 mastered 状态）
 */
export function recordEnWordLookup(analytics, card = {}) {
  if (!analytics) return analytics;
  const rawWord = String(card.word || '').trim();
  const key = rawWord.toLowerCase();
  if (!/^[a-z][a-z'-]{1,28}$/i.test(rawWord)) return analytics;
  if (!Array.isArray(analytics.enWordbook)) analytics.enWordbook = [];
  const nowMs = Date.now();
  const existing = analytics.enWordbook.find((x) => x && String(x.word || '').toLowerCase() === key);
  if (existing) {
    if (card.revealOnlyUpdate) {
      existing.revealedCn = true;
      existing.cnRevealCount = Math.max(1, Number(existing.cnRevealCount || 0) + 1);
      existing.lastLookedAt = nowMs;
    } else {
      existing.lookupCount = Math.max(1, Number(existing.lookupCount || 0) + 1);
      existing.lastLookedAt = nowMs;
      if (card.revealedCn) {
        existing.revealedCn = true;
        existing.cnRevealCount = Math.max(1, Number(existing.cnRevealCount || 0) + 1);
      }
    }
    if (card.phonetic && !existing.phonetic) existing.phonetic = String(card.phonetic).slice(0, 48);
    if (card.meaning && !existing.meaning) existing.meaning = String(card.meaning).slice(0, 80);
    if (card.example && !existing.example) existing.example = String(card.example).slice(0, 140);
    if (card.exampleCn && !existing.exampleCn) existing.exampleCn = String(card.exampleCn).slice(0, 100);
    if (card.sourceTitle) existing.sourceTitle = String(card.sourceTitle).slice(0, 60);
  } else {
    const rev = Boolean(card.revealedCn);
    analytics.enWordbook.unshift({
      word: rawWord.toLowerCase(),
      phonetic: String(card.phonetic || '').slice(0, 48),
      meaning: String(card.meaning || '').slice(0, 80),
      example: String(card.example || '').slice(0, 140),
      exampleCn: String(card.exampleCn || '').slice(0, 100),
      lookupCount: 1,
      revealedCn: rev,
      cnRevealCount: rev ? 1 : 0,
      firstLookedAt: nowMs,
      lastLookedAt: nowMs,
      mastered: false,
      masteredAt: 0,
      sourceTitle: String(card.sourceTitle || '').slice(0, 60)
    });
    if (analytics.enWordbook.length > 150) {
      analytics.enWordbook.sort((a, b) => Number(b.lastLookedAt || 0) - Number(a.lastLookedAt || 0));
      analytics.enWordbook = analytics.enWordbook.slice(0, 150);
    }
  }
  saveAnalytics(analytics);
  return analytics;
}

export function toggleEnWordMastered(analytics, word) {
  if (!analytics || !Array.isArray(analytics.enWordbook)) return analytics;
  const key = String(word || '').trim().toLowerCase();
  const hit = analytics.enWordbook.find((x) => x && String(x.word || '').toLowerCase() === key);
  if (hit) {
    hit.mastered = !hit.mastered;
    hit.masteredAt = Date.now();
    saveAnalytics(analytics);
  }
  return analytics;
}

/**
 * 收录语文写字难字（进入第 3/4 阶闪卡或笔顺示范自动记入家长端易错字清单）
 */
export function recordCnHardChar(analytics, item = {}) {
  if (!analytics) return analytics;
  const ch = String(item.char || '').trim().slice(0, 4);
  if (!ch) return analytics;
  if (!Array.isArray(analytics.cnHardChars)) analytics.cnHardChars = [];
  const nowMs = Date.now();
  const existing = analytics.cnHardChars.find((x) => x && x.char === ch);
  if (existing) {
    existing.count = Math.max(1, Number(existing.count || 0) + 1);
    existing.lastAt = nowMs;
    if (item.tip) existing.tip = String(item.tip).slice(0, 120);
  } else {
    analytics.cnHardChars.unshift({
      char: ch,
      pinyin: String(item.pinyin || '').slice(0, 24),
      word: String(item.word || '').slice(0, 24),
      tip: String(item.tip || '').slice(0, 120),
      count: 1,
      lastAt: nowMs
    });
    if (analytics.cnHardChars.length > 100) analytics.cnHardChars = analytics.cnHardChars.slice(0, 100);
  }
  saveAnalytics(analytics);
  return analytics;
}

/**
 * 收录每日学校听写错词（供家长端一键再次布置复习听写）
 */
export function recordHomeworkWrongWords(analytics, wrongItems = []) {
  if (!analytics || !Array.isArray(wrongItems) || wrongItems.length === 0) return analytics;
  if (!Array.isArray(analytics.homeworkWrongWords)) analytics.homeworkWrongWords = [];
  const nowMs = Date.now();
  for (const it of wrongItems) {
    const word = String((typeof it === 'string' ? it : it && it.word) || '').trim().slice(0, 16);
    if (!word) continue;
    const hint = String((typeof it === 'object' && it && it.hint) || '').slice(0, 60);
    const existing = analytics.homeworkWrongWords.find((x) => x && x.word === word);
    if (existing) {
      existing.count = Math.max(1, Number(existing.count || 0) + 1);
      existing.lastAt = nowMs;
      existing.resolved = false;
      if (hint && !existing.hint) existing.hint = hint;
    } else {
      analytics.homeworkWrongWords.unshift({ word, hint, count: 1, lastAt: nowMs, resolved: false });
    }
  }
  if (analytics.homeworkWrongWords.length > 120) {
    analytics.homeworkWrongWords.sort((a, b) => Number(b.lastAt || 0) - Number(a.lastAt || 0));
    analytics.homeworkWrongWords = analytics.homeworkWrongWords.slice(0, 120);
  }
  saveAnalytics(analytics);
  return analytics;
}

/**
 * 记录一条纯文字看图写话/写句子作品存档（绝不保存照片 DataURL，保护隐私且省空间）
 */
export function recordWritingLog(analytics, entry = {}) {
  if (!analytics) return analytics;
  if (!Array.isArray(analytics.writingLogs)) analytics.writingLogs = [];
  const log = {
    id: `wl_${Date.now()}`,
    questId: String(entry.questId || ''),
    stageTag: String(entry.stageTag || ''),
    title: String(entry.title || ''),
    level: entry.level === 'essay' ? 'essay' : 'sentence',
    studentText: String(entry.studentText || '').slice(0, 600),
    score: Number(entry.score || 0),
    pass: Boolean(entry.pass),
    cnCount: Number(entry.cnCount || 0),
    elements: entry.elements || {},
    praise: String(entry.praise || '').slice(0, 120),
    fixes: Array.isArray(entry.fixes) ? entry.fixes.slice(0, 2).map(String) : [],
    polishedSentence: String(entry.polishedSentence || '').slice(0, 120),
    source: String(entry.source || ''),
    createdAt: new Date().toISOString()
  };
  analytics.writingLogs.unshift(log);
  if (analytics.writingLogs.length > 30) analytics.writingLogs = analytics.writingLogs.slice(0, 30);
  saveAnalytics(analytics);
  return analytics;
}

export function getTodayKey() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatDuration(totalSec) {
  const s = Math.max(0, Math.round(totalSec || 0));
  if (s < 60) return `${s}秒`;
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  if (mins < 60) return rem > 0 ? `${mins}分${rem}秒` : `${mins}分钟`;
  const hrs = Math.floor(mins / 60);
  const remMin = mins % 60;
  return `${hrs}小时${remMin}分`;
}

/**
 * 记录一次做题交互（答错、答对、触发提示、揭晓答案均记录）
 */
export function recordQuestEvent(analytics, payload) {
  const {
    stage,
    quest,
    eventType, // 'wrong' | 'solve' | 'hint' | 'reveal'
    wrongAnswer = '',
    durationSec = 0,
    assistedByTutor = false
  } = payload;

  if (!quest || !quest.id) return analytics;
  const qid = quest.id;
  const nowIso = new Date().toISOString();
  const today = getTodayKey();
  const safeSec = Math.max(0, Math.min(600, Math.round(durationSec || 0)));

  const rec = ensureQuestRecord(analytics, stage, quest, nowIso);
  rec.lastAttemptAt = nowIso;

  if (safeSec > 0) {
    rec.totalTimeSec = (rec.totalTimeSec || 0) + safeSec;
    rec.lastDurationSec = safeSec;
    analytics.dailyTime[today] = (analytics.dailyTime[today] || 0) + safeSec;
  }

  if (eventType === 'wrong') {
    rec.attempts += 1;
    rec.wrongCount += 1;
    if (wrongAnswer) {
      rec.wrongHistory = (rec.wrongHistory || []).slice(-7);
      rec.wrongHistory.push({ answer: String(wrongAnswer).slice(0, 80), ts: nowIso });
    }
    rec.events.push({ t: 'wrong', at: nowIso, d: safeSec, v: String(wrongAnswer || '答错').slice(0, 80) });
  } else if (eventType === 'hint') {
    rec.usedHint = true;
    rec.events.push({ t: 'hint', at: nowIso, d: safeSec, v: '启发提示' });
  } else if (eventType === 'reveal') {
    rec.revealedAnswer = true;
    rec.events.push({ t: 'reveal', at: nowIso, d: safeSec, v: '看讲解' });
  } else if (eventType === 'solve') {
    rec.attempts += 1;
    const isAssisted = Boolean(assistedByTutor);
    const hadAssistBefore = Boolean(rec.tutorAssisted);
    if (isAssisted) {
      rec.tutorAssisted = true;
    }
    if (!rec.solved && rec.wrongCount === 0 && !rec.usedHint && !rec.revealedAnswer && !isAssisted) {
      rec.firstTrySolved = true;
    }
    let solveDetail = '通关';
    if (!isAssisted && !rec.revealedAnswer) {
      rec.independentStar = true;
      solveDetail = hadAssistBefore ? '复盘赢回金星' : '独立金星';
    } else if (isAssisted) {
      solveDetail = '爸爸助攻通关';
    }
    rec.solved = true;
    rec.solvedAt = nowIso;
    rec.events.push({
      t: 'solve',
      at: nowIso,
      d: safeSec,
      v: rec.firstTrySolved ? '独立一次答对' : solveDetail
    });
  }
  if (rec.events.length > 12) {
    rec.events = rec.events.slice(-12);
  }

  saveAnalytics(analytics);
  return analytics;
}

/**
 * 为全站所有 19 种题型生成清晰可读的标准答案与解析（供家长查阅 + 连错 5 次教学讲解）
 */
export function formatStandardAnswer(quest) {
  if (!quest) return { shortAnswer: '暂无标准答案', explanation: '' };
  const q = quest;
  const hint = q.local_hint ? q.local_hint.replace(/^[A-Za-z0-9\s!.,'?-]+(?=\s*[\u4e00-\u9fff])/, '').trim() : '';

  if (q._engine === 'drag_tree' || q.stage4) {
    const s4List = (q.stage4?.rows || []).map((r) => `${r.labelCn || r.labelEn}=${r.expected}`).join('；');
    return {
      shortAnswer: s4List ? `正字统计结果：${s4List}` : '按各步统一标准分类完成',
      explanation: `先按【${q.stage1?.criterionName || '第一标准'}】与【${q.stage2?.criterionName || '第二标准'}】分别整理，再完成两层分类树与正字统计。`
    };
  }

  switch (q.type) {
    case 'matrix_fill': {
      const cells = (q.blanks || [])
        .map((b) => `${q.rows[b.r]}×${q.cols[b.c]}=${b.answer}`)
        .join('，');
      return { shortAnswer: cells, explanation: hint || '横行数字与竖列数字相乘即为对应格子答案。' };
    }
    case 'magic_square': {
      const cells = (q.blanks || [])
        .map((b) => `第${b.r + 1}行第${b.c + 1}列填 ${b.answer}`)
        .join('，');
      return { shortAnswer: cells, explanation: `每行、每列、对角线 3 数之和都等于 ${q.magicSum}。` };
    }
    case 'chant_equations':
      return {
        shortAnswer: `${q.factorA}×${q.factorB}=${q.product} 与 ${q.factorB}×${q.factorA}=${q.product}`,
        explanation: `根据口诀“${q.chant}”，交换两个因数的位置写出两道不同的乘法算式。`
      };
    case 'dot_array': {
      if (q.fillEquation) {
        const fe = q.fillEquation;
        const eqStr = fe.mode === 'mul_add'
          ? `${fe.a}×${fe.b}+${fe.extra}=${fe.answer}`
          : fe.mode === 'mul_sub'
          ? `${fe.a}×${fe.b}-${fe.sub}=${fe.answer}`
          : `${fe.a}×${fe.b}=${fe.answer}`;
        return {
          shortAnswer: eqStr,
          explanation: hint || '看点阵图每排几个、有几整排以及多出/少掉的数量列式计算。'
        };
      }
      const opt = (q.options || []).find((o) => o.id === q.answerChoice);
      return {
        shortAnswer: `算式选【${opt ? opt.label : q.answerChoice}】，总数 = ${q.answerNumber}`,
        explanation: hint || '先数清每行几个、有几整行，再看有没有多出或缺少的点。'
      };
    }
    case 'calc_pad': {
      if (Array.isArray(q.extraSlots) && q.extraSlots.length > 0) {
        return {
          shortAnswer: q.extraSlots.map((s) => `${s.answer}${s.label || ''}`).join('，'),
          explanation: hint || q.note || ''
        };
      }
      return {
        shortAnswer: `${q.answer}`,
        explanation: hint || q.note || ''
      };
    }
    case 'order_values': {
      const cmap = new Map((q.cards || []).map((c) => [c.id, c.label]));
      const sep = ` ${q.comparator || '<'} `;
      return {
        shortAnswer: (q.correctOrder || []).map((id) => cmap.get(id) || id).join(sep),
        explanation: hint || '先统一成相同单位再比大小排列。'
      };
    }
    case 'grid_map_fill': {
      const tmap = new Map((q.tokens || []).map((t) => [t.id, t.label]));
      const solTxt = Object.entries(q.solution || {})
        .map(([k, id]) => `(${k.replace('_', ',')})=${tmap.get(id) || id}`)
        .join('；');
      return {
        shortAnswer: solTxt,
        explanation: hint || '牢记平面图上北下南、左西右东，按线索依次推填。'
      };
    }
    case 'segment_diagram':
      return {
        shortAnswer: `第 1 步 = ${q.step1Answer}，最终答案 = ${q.answer}`,
        explanation: hint || '先对照线段图算出中间量，再算最终问题。'
      };
    case 'convert_compare':
      return {
        shortAnswer: `第 1 步换算 = ${q.subAnswer}，第 2 步比较选【${q.operatorAnswer}】`,
        explanation: `${q.leftText} ${q.operatorAnswer} ${q.rightText}（先统一成相同单位再比大小）。`
      };
    case 'dual_pay':
      return {
        shortAnswer: `付法 A 与付法 B 都正好凑出 ${q.priceDisplay}，且钱币组合不同`,
        explanation: `可将 1 张大面额纸币拆成几张小面额纸币/硬币，例如 1元 = 2个5角 = 10个1角。`
      };
    case 'enough_change':
      return {
        shortAnswer: `总价 ${q.totalAnswer}，${q.enoughAnswer === 'yes' ? '钱够' : '钱不够'}，找零/差额 = ${q.diffAnswer}`,
        explanation: hint || '先求商品总价，再和钱包里的钱比较并求差。'
      };
    case 'route_trace': {
      const cells = (q._sourceData?.mapGrid || []).flat();
      const mapName = new Map(cells.map((c) => [c.id, c.nameCn]));
      const pathText = (q.expectedPath || []).map((id) => mapName.get(id) || id).join(' → ');
      return {
        shortAnswer: `路线：${pathText}`,
        explanation: '平面图方向规则：上北下南、左西右东，按顺序点击沿途每一格。'
      };
    }
    case 'facing_compass': {
      if (Array.isArray(q.fillBlanks) && q.fillBlanks.length > 0) {
        return {
          shortAnswer: q.fillBlanks.map((b, i) => `空${i + 1}：${b.answer}`).join('；'),
          explanation: hint || '面向北方时左西右东，转身时顺时针右转、逆时针左转。'
        };
      }
      const opt = (q.options || []).find((o) => o.id === q.answer);
      return {
        shortAnswer: opt ? opt.label : q.answer,
        explanation: hint || '面向北方时左西右东，转身时顺时针右转、逆时针左转。'
      };
    }
    case 'logic_choice': {
      const opt = (q.options || []).find((o) => o.id === q.answer);
      return {
        shortAnswer: `${String(q.answer || '').toUpperCase()}. ${opt ? opt.text : q.answer}`,
        explanation: hint || '结合档案证据与脚手架步骤推理排除干扰项。'
      };
    }
    case 'hanzi_write':
      return {
        shortAnswer: `汉字“${q.char}”（${q.pinyin} · ${q.word}，部首：${q.radical}）`,
        explanation: q.tip || '注意按正确笔顺在田字格内居中书写。'
      };
    case 'ise_poem':
      return {
        shortAnswer: `完整背诵《${q.title}》：${(q.lines || []).join(' ')}`,
        explanation: (q.highlights || []).map((h) => `${h.char}(${h.pinyin})：${h.note}`).join('；')
      };
    case 'story_picture': {
      return {
        shortAnswer: `必用词：${(q.wordBank || []).join('、')}`,
        explanation: `示范表达：${q.sampleStory || ''}`
      };
    }
    case 'word_dictation': {
      const ws = (q.words || []).map((w) => `${w.word}(${w.pinyin})`).join('、');
      return {
        shortAnswer: `看拼音写词：${ws}`,
        explanation: (q.words || []).map((w) => `${w.word}：${w.tip}`).join('；')
      };
    }
    case 'reading_comprehension': {
      const subs = (q.subQuestions || []).map((sq, idx) => {
        if (sq.kind === 'oral') {
          return `${idx + 1}.(口答) ${sq.sampleAnswer || (sq.keyPoints || []).join('、')}`;
        }
        if (sq.kind === 'fill') {
          const ansText = (sq.blanks || []).map((b) => b.answer).join(' / ');
          return `${idx + 1}.(填空) ${ansText}`;
        }
        const opt = (sq.options || []).find((o) => o.id === sq.answer);
        return `${idx + 1}.${String(sq.answer || '').toUpperCase()}(${opt ? opt.text : ''})`;
      }).join('；');
      const hasFill = (q.subQuestions || []).some((sq) => sq.kind === 'fill');
      return {
        shortAnswer: subs,
        explanation: `《${q.passageTitle || ''}》4 小题（${hasFill ? '3 填空 + 1 开口说' : '3 选择 + 1 开口说'}）`
      };
    }
    case 'picture_writing': {
      return {
        shortAnswer: `必用词：${(q.wordBank || []).join('、')}（约 ${q.minChars || 40}+ 字）`,
        explanation: `优秀范文：${q.sampleWriting || ''}`
      };
    }
    case 'order_cards': {
      const cardMap = new Map((q.cards || []).map((c) => [c.id, c.text]));
      const seq = (q.correctOrder || []).map((id, i) => `${i + 1}. ${cardMap.get(id) || id}`).join(' → ');
      return { shortAnswer: seq, explanation: hint || '按事情发展或查字典先后顺序排列。' };
    }
    case 'splice_sentence': {
      const blockMap = new Map((q.blocks || []).map((b) => [b.id, b.text]));
      const first = (q.correctOrders && q.correctOrders[0]) || [];
      return {
        shortAnswer: first.map((id) => blockMap.get(id) || id).join(''),
        explanation: hint || '按关联词搭配拼成通顺完整的句子。'
      };
    }
    case 'choice_card': {
      if (q.fillSpec && Array.isArray(q.fillSpec.blanks)) {
        return {
          shortAnswer: `填空：${q.fillSpec.blanks.map((b) => b.answer).join(' / ')}`,
          explanation: hint || ''
        };
      }
      const opt = (q.options || []).find((o) => o.id === q.answer);
      return {
        shortAnswer: `${String(q.answer || '').toUpperCase()}. ${opt ? opt.text : ''}`,
        explanation: hint || ''
      };
    }
    case 'en_reading': {
      const subs = (q.subQuestions || []).map((sq, i) => {
        if (sq.kind === 'fill') return `${i + 1}.${sq.answer}`;
        const opt = (sq.options || []).find((o) => o.id === sq.answer);
        return `${i + 1}.${String(sq.answer || '').toUpperCase()}(${opt ? opt.text : ''})`;
      }).join('；');
      return {
        shortAnswer: subs,
        explanation: `Reading: ${q.passageTitle || ''}`
      };
    }
    case 'choice_en': {
      if (Array.isArray(q.fillBlanks) && q.fillBlanks.length > 0) {
        return {
          shortAnswer: `拼写填空：${q.fillBlanks.map((b) => b.word).join(' / ')}`,
          explanation: hint || q.ttsText || ''
        };
      }
      const opt = (q.options || []).find((o) => o.id === q.answer);
      return {
        shortAnswer: `${String(q.answer || '').toUpperCase()}. ${opt ? opt.text : ''}`,
        explanation: hint || q.ttsText || ''
      };
    }
    case 'pair_match': {
      const pairs = (q.pairs || []).map((p) => `${p.left} ↔ ${p.right}`).join('；');
      return { shortAnswer: pairs, explanation: hint || '' };
    }
    case 'ise_en':
      return {
        shortAnswer: `标准英文朗读：“${q.displaySentence || q.iseText}”`,
        explanation: '听清连读与重音，自信大声朗读即可。'
      };
    case 'bin_sort':
    case 'room_place': {
      const binName = new Map(((q.bins || q.zones) || []).map((b) => [b.id, b.label]));
      const pairs = (q.items || []).map((it) => `${it.label} → ${binName.get(it.target) || it.target}`).join('；');
      return { shortAnswer: pairs, explanation: hint || '' };
    }
    case 'order_en': {
      const cardMap = new Map((q.cards || []).map((c) => [c.id, c.label]));
      const seq = (q.correctOrder || []).map((id, i) => `${i + 1}. ${cardMap.get(id) || id}`).join(' → ');
      return { shortAnswer: seq, explanation: hint || '' };
    }
    case 'fruit_plate': {
      const orderText = Object.entries(q.order || {})
        .filter(([, cnt]) => cnt > 0)
        .map(([f, cnt]) => `${f} ×${cnt}`)
        .join('，');
      return { shortAnswer: `果盘清单：${orderText}`, explanation: q.ttsText || '' };
    }
    case 'spell_en': {
      const words = (q.words || []).map((w) => `${w.word}（${w.syllables || w.word}）`).join(' / ');
      return { shortAnswer: `拼写单词：${words}`, explanation: hint || '' };
    }
    case 'speak_sentence_en': {
      const tw = (q.targetWords || []).join(', ');
      return {
        shortAnswer: `参考造句：“${q.sampleSentence || ''}”`,
        explanation: `必用词：${tw}（至少用 ${q.minRequiredWords || 2} 个）`
      };
    }
    default:
      return { shortAnswer: String(q.answer ?? '见题干说明'), explanation: hint };
  }
}

/**
 * 综合计算多维度学情分析报告（三科掌握度、耗时、薄弱项、家长行动建议）
 */
export function computeLearningReport(analytics, progress, stages, allQuestCatalog) {
  const completedSet = new Set();
  Object.values((progress && progress.completedQuests) || {}).forEach((arr) => {
    (arr || []).forEach((id) => completedSet.add(id));
  });

  const qRecords = (analytics && analytics.quests) || {};
  const todayKey = getTodayKey();
  const todayTimeSec = (analytics?.dailyTime && analytics.dailyTime[todayKey]) || 0;
  const totalTimeSec = Object.values(analytics?.dailyTime || {}).reduce((a, b) => a + b, 0);

  const subjStats = {
    math: { label: '数学', total: 0, solved: 0, attempted: 0, firstTry: 0, wrongSum: 0, timeSec: 0, hintCnt: 0, revealCnt: 0 },
    cn: { label: '语文', total: 0, solved: 0, attempted: 0, firstTry: 0, wrongSum: 0, timeSec: 0, hintCnt: 0, revealCnt: 0 },
    en: { label: '英语', total: 0, solved: 0, attempted: 0, firstTry: 0, wrongSum: 0, timeSec: 0, hintCnt: 0, revealCnt: 0 }
  };

  const weakQuests = [];
  const strongQuests = [];
  let totalSolved = 0;
  let totalAttempted = 0;
  let totalFirstTry = 0;
  let totalWrong = 0;
  let totalHints = 0;
  let totalReveals = 0;
  let independentSolvedCount = 0;
  let tutorAssistedSolvedCount = 0;
  let earlyTutorTotal = 0;

  for (const item of allQuestCatalog) {
    const subj = subjStats[item.subject] || subjStats.math;
    subj.total += 1;

    const rec = qRecords[item.quest.id];
    const isSolved = completedSet.has(item.quest.id) || Boolean(rec && rec.solved);
    if (rec && rec.earlyTutorClicks) {
      earlyTutorTotal += Number(rec.earlyTutorClicks || 0);
    }
    if (isSolved) {
      subj.solved += 1;
      totalSolved += 1;
      const isIndep = Boolean(
        rec && rec.independentStar
      ) || Boolean(
        !rec || (!rec.tutorAssisted && !rec.revealedAnswer && !(Number(rec.tutorCount || 0) > 0))
      );
      if (isIndep) {
        independentSolvedCount += 1;
      } else if (rec && rec.tutorAssisted) {
        tutorAssistedSolvedCount += 1;
      }
    }

    if (rec && (rec.attempts > 0 || rec.totalTimeSec > 0 || isSolved)) {
      subj.attempted += 1;
      totalAttempted += 1;
      subj.wrongSum += rec.wrongCount || 0;
      totalWrong += rec.wrongCount || 0;
      subj.timeSec += rec.totalTimeSec || 0;
      if (rec.usedHint) {
        subj.hintCnt += 1;
        totalHints += 1;
      }
      if (rec.revealedAnswer) {
        subj.revealCnt += 1;
        totalReveals += 1;
      }
      if (rec.firstTrySolved) {
        subj.firstTry += 1;
        totalFirstTry += 1;
      }

      if (rec.wrongCount >= 2 || rec.usedHint || rec.revealedAnswer || (rec.totalTimeSec || 0) >= 90) {
        weakQuests.push({
          ...item,
          rec,
          severity: (rec.revealedAnswer ? 10 : 0) + (rec.usedHint ? 4 : 0) + (rec.wrongCount || 0) * 2 + ((rec.totalTimeSec || 0) >= 90 ? 2 : 0)
        });
      } else if (rec.firstTrySolved && (rec.totalTimeSec || 0) <= 45) {
        strongQuests.push({ ...item, rec });
      }
    }
  }

  weakQuests.sort((a, b) => b.severity - a.severity);

  const firstTryRate = totalAttempted > 0 ? Math.round((totalFirstTry / totalAttempted) * 100) : 0;
  const independentRate = totalSolved > 0 ? Math.round((independentSolvedCount / totalSolved) * 100) : 0;
  const avgSecPerQuest = totalAttempted > 0 ? Math.round(totalTimeSec / totalAttempted) : 0;

  // 各关掌握进度
  const stageSummaries = stages.map((st) => {
    const doneArr = (progress?.completedQuests && progress.completedQuests[st.id]) || [];
    const total = st.items.length;
    const pct = Math.min(100, Math.round((doneArr.length / Math.max(1, total)) * 100));
    let stageTime = 0;
    let stageWrongs = 0;
    st.items.forEach((it) => {
      const r = qRecords[it.id];
      if (r) {
        stageTime += r.totalTimeSec || 0;
        stageWrongs += r.wrongCount || 0;
      }
    });
    return {
      id: st.id,
      shortTag: st.shortTag,
      title: st.title,
      done: doneArr.length,
      total,
      pct,
      timeSec: stageTime,
      wrongs: stageWrongs
    };
  });

  // 自动生成本地学情诊断建议
  const adviceLines = [];
  if (totalAttempted === 0) {
    adviceLines.push('孩子还没有开始作答记录，建议先开放第 1 关（或按学校当前进度开放对应单元），陪孩子体验 5–10 分钟后再查看掌握报告！');
  } else {
    if (firstTryRate >= 85) {
      adviceLines.push(`整体掌握非常扎实（一次答对率 ${firstTryRate}%），可以适当重点挑战带有「🔥 思维进阶」标签的数学压轴题和英语课外拓展词。`);
    } else if (firstTryRate >= 65) {
      adviceLines.push(`整体稳步推进（一次答对率 ${firstTryRate}%），建议结合下方薄弱题列表，陪孩子复盘触发过提示或连错的题目。`);
    } else {
      adviceLines.push(`近期遇到的挑战题较多（一次答对率 ${firstTryRate}%），建议放慢节奏、一次只开放 1 个单元，让孩子先练透基础再冲刺进阶。`);
    }
    if (subjStats.cn.attempted > 0 && subjStats.cn.solved < subjStats.cn.total * 0.4) {
      adviceLines.push('语文板块建议多鼓励孩子点开每关开头的【看图讲故事】和【口头表达】，用“时间+地点+人物+好词”大声说满 3 句话。');
    }
    if (totalReveals > 0) {
      adviceLines.push(`共有 ${totalReveals} 道题触发了“连错 5 次直接揭晓答案”，建议周末在「逐题明细」中筛选错题让孩子重新口述一遍思路。`);
    }
    if (avgSecPerQuest > 75) {
      adviceLines.push(`单题平均耗时约 ${formatDuration(avgSecPerQuest)}，部分计算或看图题思考时间偏长，可引导孩子打开“✏️ 竖式草稿纸”画图辅助。`);
    }
  }

  return {
    totalCatalog: allQuestCatalog.length,
    totalSolved,
    totalAttempted,
    totalFirstTry,
    firstTryRate,
    totalWrong,
    totalHints,
    totalReveals,
    independentSolvedCount,
    tutorAssistedSolvedCount,
    independentRate,
    earlyTutorTotal,
    totalTimeSec,
    todayTimeSec,
    avgSecPerQuest,
    subjStats,
    stageSummaries,
    weakQuests: weakQuests.slice(0, 12),
    strongQuests: strongQuests.slice(0, 8),
    adviceLines
  };
}

function maxIsoStr(a, b) {
  const sa = typeof a === 'string' ? a : '';
  const sb = typeof b === 'string' ? b : '';
  if (!sa) return sb || null;
  if (!sb) return sa;
  return sa >= sb ? sa : sb;
}

/**
 * 多端学情无损合并纯函数（与云函数 rg-state-sync 内实现保持完全同构）
 */
export function mergeAnalyticsSafe(localAna = {}, remoteAna = {}) {
  const a = localAna && typeof localAna === 'object' ? localAna : {};
  const b = remoteAna && typeof remoteAna === 'object' ? remoteAna : {};

  const qa = a.quests && typeof a.quests === 'object' ? a.quests : {};
  const qb = b.quests && typeof b.quests === 'object' ? b.quests : {};
  const quests = {};
  for (const qid of new Set([...Object.keys(qa), ...Object.keys(qb)])) {
    const rA = qa[qid];
    const rB = qb[qid];
    if (!rA) { quests[qid] = { ...rB }; continue; }
    if (!rB) { quests[qid] = { ...rA }; continue; }
    const aIso = String(rA.lastAttemptAt || '');
    const bIso = String(rB.lastAttemptAt || '');
    const newer = bIso >= aIso ? rB : rA;
    const whMap = new Map();
    for (const item of [...(Array.isArray(rA.wrongHistory) ? rA.wrongHistory : []), ...(Array.isArray(rB.wrongHistory) ? rB.wrongHistory : [])]) {
      if (!item || typeof item !== 'object') continue;
      const key = `${item.ts || ''}|${item.answer || ''}`;
      if (!whMap.has(key)) whMap.set(key, item);
    }
    const wrongHistory = [...whMap.values()]
      .sort((x, y) => String(x.ts || '').localeCompare(String(y.ts || '')))
      .slice(-8);

    const evMap = new Map();
    for (const ev of [...(Array.isArray(rA.events) ? rA.events : []), ...(Array.isArray(rB.events) ? rB.events : [])]) {
      if (!ev || typeof ev !== 'object') continue;
      const key = `${ev.at || ''}|${ev.t || ''}|${ev.v || ''}`;
      if (!evMap.has(key)) evMap.set(key, ev);
    }
    const events = [...evMap.values()]
      .sort((x, y) => String(x.at || '').localeCompare(String(y.at || '')))
      .slice(-12);

    const faA = Number(rA.firstActionSec || 0);
    const faB = Number(rB.firstActionSec || 0);
    const firstActionSec = faA > 0 && faB > 0 ? Math.min(faA, faB) : Math.max(faA, faB, 0);

    quests[qid] = {
      ...rA,
      ...rB,
      attempts: Math.max(Number(rA.attempts || 0), Number(rB.attempts || 0)),
      wrongCount: Math.max(Number(rA.wrongCount || 0), Number(rB.wrongCount || 0)),
      solved: Boolean(rA.solved || rB.solved),
      firstTrySolved: Boolean(rA.firstTrySolved || rB.firstTrySolved),
      usedHint: Boolean(rA.usedHint || rB.usedHint),
      revealedAnswer: Boolean(rA.revealedAnswer || rB.revealedAnswer),
      totalTimeSec: Math.max(Number(rA.totalTimeSec || 0), Number(rB.totalTimeSec || 0)),
      lastDurationSec: Number(newer.lastDurationSec || 0),
      firstActionSec,
      tutorCount: Math.max(Number(rA.tutorCount || 0), Number(rB.tutorCount || 0)),
      tutorAssisted: Boolean(rA.tutorAssisted || rB.tutorAssisted),
      dadFullExplained: Boolean(rA.dadFullExplained || rB.dadFullExplained),
      independentStar: Boolean(rA.independentStar || rB.independentStar),
      earlyTutorClicks: Math.max(Number(rA.earlyTutorClicks || 0), Number(rB.earlyTutorClicks || 0)),
      skipCount: Math.max(Number(rA.skipCount || 0), Number(rB.skipCount || 0)),
      lastAttemptAt: maxIsoStr(rA.lastAttemptAt, rB.lastAttemptAt),
      solvedAt: maxIsoStr(rA.solvedAt, rB.solvedAt),
      wrongHistory,
      events,
      examArchive: (() => {
        const exA = rA.examArchive && typeof rA.examArchive === 'object' ? rA.examArchive : null;
        const exB = rB.examArchive && typeof rB.examArchive === 'object' ? rB.examArchive : null;
        if (!exA) return exB || undefined;
        if (!exB) return exA;
        const newerEx = String(exB.updatedAt || '') >= String(exA.updatedAt || '') ? exB : exA;
        const olderEx = newerEx === exB ? exA : exB;
        const mergeListByTs = (l1, l2, keyFn) => {
          const m = new Map();
          for (const it of [...(Array.isArray(l1) ? l1 : []), ...(Array.isArray(l2) ? l2 : [])]) {
            if (!it || typeof it !== 'object') continue;
            m.set(keyFn(it), it);
          }
          return [...m.values()];
        };
        return {
          ...olderEx,
          ...newerEx,
          photoMediaItems: mergeListByTs(exA.photoMediaItems, exB.photoMediaItems, (x) => x.id || x.mediaId || JSON.stringify(x)).slice(0, 12),
          dadTips: mergeListByTs(exA.dadTips, exB.dadTips, (x) => x.ts || x.text || ''),
          revisions: mergeListByTs(exA.revisions, exB.revisions, (x) => `${x.ts || ''}|${x.note || ''}`)
        };
      })()
    };
  }

  const dtA = a.dailyTime && typeof a.dailyTime === 'object' ? a.dailyTime : {};
  const dtB = b.dailyTime && typeof b.dailyTime === 'object' ? b.dailyTime : {};
  const dailyTime = {};
  for (const d of new Set([...Object.keys(dtA), ...Object.keys(dtB)])) {
    dailyTime[d] = Math.max(Number(dtA[d] || 0), Number(dtB[d] || 0));
  }

  const logMap = new Map();
  for (const log of [...(Array.isArray(a.writingLogs) ? a.writingLogs : []), ...(Array.isArray(b.writingLogs) ? b.writingLogs : [])]) {
    if (!log || typeof log !== 'object') continue;
    const key = log.id ? String(log.id) : `${log.questId || ''}|${log.createdAt || ''}`;
    if (!logMap.has(key)) logMap.set(key, log);
  }
  const writingLogs = [...logMap.values()]
    .sort((x, y) => String(y.createdAt || '').localeCompare(String(x.createdAt || '')))
    .slice(0, 30);

  const tutorMap = new Map();
  for (const item of [...(Array.isArray(a.tutorLogs) ? a.tutorLogs : []), ...(Array.isArray(b.tutorLogs) ? b.tutorLogs : [])]) {
    if (!item || typeof item !== 'object') continue;
    const key = item.id ? String(item.id) : `${item.questId || ''}|${item.createdAt || ''}`;
    if (!tutorMap.has(key)) tutorMap.set(key, item);
  }
  const tutorLogs = [...tutorMap.values()]
    .sort((x, y) => String(y.createdAt || '').localeCompare(String(x.createdAt || '')))
    .slice(0, 40);

  const bugMap = new Map();
  for (const item of [...(Array.isArray(a.bugReports) ? a.bugReports : []), ...(Array.isArray(b.bugReports) ? b.bugReports : [])]) {
    if (!item || typeof item !== 'object') continue;
    const key = item.id ? String(item.id) : `${item.questId || ''}|${item.createdAt || ''}`;
    if (!bugMap.has(key)) {
      bugMap.set(key, { ...item });
    } else {
      const prev = bugMap.get(key);
      bugMap.set(key, { ...prev, ...item, resolved: Boolean(prev.resolved || item.resolved) });
    }
  }
  const bugReports = [...bugMap.values()]
    .sort((x, y) => String(y.createdAt || '').localeCompare(String(x.createdAt || '')))
    .slice(0, 30);

  // 合并英语生词本（按小写 word 去重，mastered 以 masteredAt 更新者为准）
  const wbMap = new Map();
  for (const w of [...(Array.isArray(a.enWordbook) ? a.enWordbook : []), ...(Array.isArray(b.enWordbook) ? b.enWordbook : [])]) {
    if (!w || !w.word) continue;
    const key = String(w.word).trim().toLowerCase();
    if (!wbMap.has(key)) {
      wbMap.set(key, { ...w, word: key });
    } else {
      const prev = wbMap.get(key);
      const useCurMaster = Number(w.masteredAt || 0) >= Number(prev.masteredAt || 0);
      wbMap.set(key, {
        ...prev,
        ...w,
        word: key,
        phonetic: w.phonetic || prev.phonetic || '',
        meaning: w.meaning || prev.meaning || '',
        example: w.example || prev.example || '',
        exampleCn: w.exampleCn || prev.exampleCn || '',
        lookupCount: Math.max(Number(prev.lookupCount || 0), Number(w.lookupCount || 0)),
        revealedCn: Boolean(prev.revealedCn || w.revealedCn),
        cnRevealCount: Math.max(Number(prev.cnRevealCount || 0), Number(w.cnRevealCount || 0)),
        firstLookedAt: Math.min(Number(prev.firstLookedAt || Date.now()), Number(w.firstLookedAt || Date.now())),
        lastLookedAt: Math.max(Number(prev.lastLookedAt || 0), Number(w.lastLookedAt || 0)),
        mastered: useCurMaster ? Boolean(w.mastered) : Boolean(prev.mastered),
        masteredAt: Math.max(Number(prev.masteredAt || 0), Number(w.masteredAt || 0))
      });
    }
  }
  const enWordbook = [...wbMap.values()]
    .sort((x, y) => Number(y.lastLookedAt || 0) - Number(x.lastLookedAt || 0))
    .slice(0, 150);

  // 合并语文难字
  const hcMap = new Map();
  for (const c of [...(Array.isArray(a.cnHardChars) ? a.cnHardChars : []), ...(Array.isArray(b.cnHardChars) ? b.cnHardChars : [])]) {
    if (!c || !c.char) continue;
    const key = String(c.char).trim();
    if (!hcMap.has(key)) {
      hcMap.set(key, { ...c, char: key });
    } else {
      const prev = hcMap.get(key);
      hcMap.set(key, {
        ...prev,
        ...c,
        char: key,
        count: Math.max(Number(prev.count || 0), Number(c.count || 0)),
        lastAt: Math.max(Number(prev.lastAt || 0), Number(c.lastAt || 0))
      });
    }
  }
  const cnHardChars = [...hcMap.values()]
    .sort((x, y) => Number(y.lastAt || 0) - Number(x.lastAt || 0))
    .slice(0, 100);

  // 合并学校听写错词
  const hwMap = new Map();
  for (const w of [...(Array.isArray(a.homeworkWrongWords) ? a.homeworkWrongWords : []), ...(Array.isArray(b.homeworkWrongWords) ? b.homeworkWrongWords : [])]) {
    if (!w || !w.word) continue;
    const key = String(w.word).trim();
    if (!hwMap.has(key)) {
      hwMap.set(key, { ...w, word: key });
    } else {
      const prev = hwMap.get(key);
      const newer = Number(w.lastAt || 0) >= Number(prev.lastAt || 0) ? w : prev;
      hwMap.set(key, {
        ...prev,
        ...w,
        word: key,
        hint: w.hint || prev.hint || '',
        count: Math.max(Number(prev.count || 0), Number(w.count || 0)),
        lastAt: Math.max(Number(prev.lastAt || 0), Number(w.lastAt || 0)),
        resolved: Boolean(newer.resolved)
      });
    }
  }
  const homeworkWrongWords = [...hwMap.values()]
    .sort((x, y) => Number(y.lastAt || 0) - Number(x.lastAt || 0))
    .slice(0, 120);

  return { quests, dailyTime, writingLogs, tutorLogs, bugReports, enWordbook, cnHardChars, homeworkWrongWords };
}

/**
 * 计算孩子实时在线状态、具体登录时间、今日做题时间段与心愿/悄悄话信箱汇总
 */
export function computePresenceAndStudySummary({
  progress = {},
  analytics = {},
  studentLastSeenAt = 0,
  nowMs = Date.now()
} = {}) {
  const sessionBag =
    progress && progress.takeoffUnlockedSession && typeof progress.takeoffUnlockedSession === 'object'
      ? progress.takeoffUnlockedSession
      : {};
  const rawSessions = Array.isArray(sessionBag._sessions) ? sessionBag._sessions : [];
  const sessions = rawSessions
    .filter((s) => s && typeof s === 'object' && Number(s.loginAt || 0) > 0)
    .map((s) => ({
      sid: String(s.sid || ''),
      loginAt: Number(s.loginAt || 0),
      lastActiveAt: Number(s.lastActiveAt || s.loginAt || 0),
      firstAnswerAt: Number(s.firstAnswerAt || 0),
      lastAnswerAt: Number(s.lastAnswerAt || 0),
      answeredCount: Number(s.answeredCount || 0),
      stageId: String(s.stageId || '')
    }))
    .sort((a, b) => b.loginAt - a.loginAt);

  const latestSession = sessions[0] || null;
  const latestSeenAt = Math.max(Number(studentLastSeenAt || 0), Number(latestSession?.lastActiveAt || 0));
  const isOnline = latestSeenAt > 0 && nowMs - latestSeenAt <= 90 * 1000;
  const lastLoginAt = Number(latestSession?.loginAt || sessionBag._lastLoginAt || 0);

  const todayKey = getTodayKey();
  const dailyTime = analytics && analytics.dailyTime && typeof analytics.dailyTime === 'object' ? analytics.dailyTime : {};
  const todayStudySec = Math.max(0, Number(dailyTime[todayKey] || 0));

  let todayFirstAnswerAt = 0;
  let todayLastAnswerAt = 0;
  const updateBounds = (ts) => {
    const n = Number(ts || 0);
    if (!Number.isFinite(n) || n <= 0) return;
    if (getTodayKey(new Date(n)) !== todayKey) return;
    if (!todayFirstAnswerAt || n < todayFirstAnswerAt) todayFirstAnswerAt = n;
    if (n > todayLastAnswerAt) todayLastAnswerAt = n;
  };
  for (const s of sessions) {
    updateBounds(s.firstAnswerAt);
    updateBounds(s.lastAnswerAt);
  }
  const questMap = analytics && analytics.quests && typeof analytics.quests === 'object' ? analytics.quests : {};
  for (const q of Object.values(questMap)) {
    if (!q || typeof q !== 'object') continue;
    if (q.lastAttemptAt) updateBounds(Date.parse(q.lastAttemptAt));
    if (q.solvedAt) updateBounds(Date.parse(q.solvedAt));
  }

  const allLogs = Array.isArray(analytics?.tutorLogs) ? analytics.tutorLogs : [];
  const mailboxEntries = allLogs.filter((l) => {
    if (!l || typeof l !== 'object') return false;
    return (
      l.kind === 'wish' ||
      l.kind === 'dad_chat' ||
      l.personaId === 'roxy_wish' ||
      l.personaId === 'dad_chat'
    );
  });

  const livePage =
    sessionBag && sessionBag._livePage && typeof sessionBag._livePage === 'object'
      ? {
          page: String(sessionBag._livePage.page || ''),
          label: String(sessionBag._livePage.label || ''),
          enteredAt: Number(sessionBag._livePage.enteredAt || 0),
          updatedAt: Number(sessionBag._livePage.updatedAt || 0),
          lastAction: String(sessionBag._livePage.lastAction || '')
        }
      : null;

  return {
    isOnline,
    latestSeenAt,
    lastLoginAt,
    todayStudySec,
    todayFirstAnswerAt,
    todayLastAnswerAt,
    recentSessions: sessions.slice(0, 10),
    mailboxEntries,
    livePage
  };
}

/**
 * 汇总孩子在全平台的页面停留时长与主要操作行为轨迹
 * dateFilter: 'today' | '7d' | 'all'
 */
export function computeActivityReport(progress = {}, { dateFilter = 'today', nowMs = Date.now() } = {}) {
  const bag =
    progress && progress.takeoffUnlockedSession && typeof progress.takeoffUnlockedSession === 'object'
      ? progress.takeoffUnlockedSession
      : {};
  const pageStats = bag._pageStats && typeof bag._pageStats === 'object' ? bag._pageStats : {};
  const rawActionLog = Array.isArray(bag._actionLog) ? bag._actionLog : [];

  const getDayKeyFromMs = (ms) => {
    const d = new Date(ms);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const todayKey = getDayKeyFromMs(nowMs);
  const min7dKey = getDayKeyFromMs(nowMs - 6 * 24 * 3600 * 1000);

  const matchDay = (dayKey) => {
    if (!dayKey || !/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) return false;
    if (dateFilter === 'today') return dayKey === todayKey;
    if (dateFilter === '7d') return dayKey >= min7dKey;
    return true;
  };

  const pageCatMap = {
    lock_screen: 'system',
    homework: 'study',
    concert: 'fun',
    eggy: 'fun',
    wish: 'tutor',
    whats_new: 'fun',
    holiday_egg: 'fun',
    poem: 'study',
    writing: 'study',
    fitness: 'fun',
    hero_base: 'fun',
    battle: 'fun',
    cinema: 'study',
    dungeon: 'nav',
    dispatch: 'nav',
    victory: 'nav',
    replay_gate: 'study',
    dad_tutor: 'tutor',
    quest_math: 'study',
    quest_cn: 'study',
    quest_en: 'study',
    map: 'nav',
    role_home: 'nav'
  };

  const aggMap = new Map();
  let totalActiveSec = 0;
  let totalVisits = 0;
  for (const [dayKey, dayObj] of Object.entries(pageStats)) {
    if (!matchDay(dayKey) || !dayObj || typeof dayObj !== 'object') continue;
    for (const [pk, info] of Object.entries(dayObj)) {
      if (!info || typeof info !== 'object') continue;
      const sec = Math.max(0, Math.round(Number(info.sec || 0)));
      const visits = Math.max(0, Math.round(Number(info.visits || 0)));
      const prev = aggMap.get(pk) || {
        pageKey: pk,
        label: String(info.label || pk),
        cat: pageCatMap[pk] || 'nav',
        sec: 0,
        visits: 0
      };
      if (info.label) prev.label = String(info.label);
      prev.sec += sec;
      prev.visits += visits;
      aggMap.set(pk, prev);
      totalActiveSec += sec;
      totalVisits += visits;
    }
  }

  const pageRows = [...aggMap.values()]
    .sort((a, b) => b.sec - a.sec || b.visits - a.visits)
    .map((row) => ({
      ...row,
      pct: totalActiveSec > 0 ? Math.max(row.sec > 0 ? 1 : 0, Math.round((row.sec / totalActiveSec) * 100)) : 0
    }));

  const actionLog = rawActionLog
    .filter((item) => {
      if (!item || typeof item !== 'object' || !item.ts) return false;
      return matchDay(getDayKeyFromMs(Number(item.ts)));
    })
    .map((item) => ({
      id: String(item.id || ''),
      ts: Number(item.ts || 0),
      page: String(item.page || ''),
      pageLabel: String(item.pageLabel || item.page || ''),
      cat: String(item.cat || 'nav'),
      act: String(item.act || ''),
      text: String(item.text || ''),
      dur: Math.max(0, Math.round(Number(item.dur || 0)))
    }))
    .sort((a, b) => b.ts - a.ts);

  return {
    dateFilter,
    totalActiveSec,
    totalVisits,
    totalActions: actionLog.length,
    topPage: pageRows.length > 0 && pageRows[0].sec > 0 ? pageRows[0] : (pageRows[0] || null),
    pageRows,
    actionLog
  };
}
