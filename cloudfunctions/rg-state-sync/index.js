'use strict';

/**
 * CloudBase 云函数：rg-state-sync
 * 用途：以服务端管理员权限对集合 rg_academy_state 进行跨设备原子读写，
 *       彻底解决「家长手机 + 孩子平板」两台设备因不同匿名 UID 导致权限隔离、
 *       全量覆盖互踩（学生刷掉家长冻结/家长清空学生进度）以及设备时钟偏差问题。
 *
 * 支持 action：
 *   - pull          : 拉取最新家庭文档 + serverTime
 *   - patch_parent  : 仅更新白名单家长控制字段（递增 commandSeq + 服务端时间戳），绝不碰 progress/analytics
 *   - patch_student : 仅更新 progress / analytics / 在线心跳，绝不碰家长控制字段
 *   - reset_student : 仅清空 progress / analytics
 */

const COLLECTION_NAME = 'rg_academy_state';

const PARENT_WHITELIST_KEYS = [
  'playAllowed',
  'gameFrozen',
  'frozenAt',
  'frozenNote',
  'unlockedStages',
  'missionTargetStageIds',
  'replayApprovedStageId',
  'missionAuthToken',
  'missionOrderNote',
  'missionDurationMin',
  'missionGrantedAt',
  'parentPin',
  'minigameTrigger',
  'cinemaSkipRule',
  'fitnessBreakMode',
  'fitnessDurationSec',
  'fitnessEnabledIds',
  'tutorPersona',
  'tutorCustomName',
  'tutorVoiceEnabled',
  'dailyPoemEnabled'
];

let cachedDb = null;

function getDb() {
  if (cachedDb) return cachedDb;
  const cloudbase = require('@cloudbase/node-sdk');
  const envId = process.env.TCB_ENV || process.env.SCF_NAMESPACE || cloudbase.SYMBOL_CURRENT_ENV;
  const app = cloudbase.init({ env: envId });
  cachedDb = app.database();
  return cachedDb;
}

function isHttpTrigger(event) {
  return Boolean(event && (event.httpMethod || (event.requestContext && event.requestContext.http)));
}

function parseEventBody(event) {
  if (!event) return {};
  if (typeof event.body === 'string') {
    try {
      return JSON.parse(event.body);
    } catch (_e) {
      return {};
    }
  }
  if (event.body && typeof event.body === 'object') return event.body;
  return event;
}

function formatResponse(event, statusCode, bodyObj) {
  if (!isHttpTrigger(event)) return bodyObj;
  return {
    isBase64Encoded: false,
    statusCode,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    },
    body: JSON.stringify(bodyObj)
  };
}

function sanitizeParentPatch(rawPatch = {}) {
  const out = {};
  if (!rawPatch || typeof rawPatch !== 'object') return out;
  for (const key of PARENT_WHITELIST_KEYS) {
    if (Object.prototype.hasOwnProperty.call(rawPatch, key) && rawPatch[key] !== undefined) {
      out[key] = rawPatch[key];
    }
  }
  return out;
}

function normalizeDocId(rawId) {
  const cleaned = String(rawId || 'default_family').trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  return cleaned.slice(0, 64) || 'default_family';
}

function uniqStrList(a, b, mustInclude = []) {
  const out = [];
  const seen = new Set();
  for (const list of [mustInclude, a, b]) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const s = String(item || '').trim();
      if (s && !seen.has(s)) {
        seen.add(s);
        out.push(s);
      }
    }
  }
  return out;
}

function mergeStageArrayMap(mapA, mapB) {
  const out = {};
  const a = mapA && typeof mapA === 'object' ? mapA : {};
  const b = mapB && typeof mapB === 'object' ? mapB : {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    out[k] = uniqStrList(a[k], b[k]);
  }
  return out;
}

function countTotalSolvedItems(prog) {
  let n = 0;
  for (const m of [prog.completedQuests, prog.upgradedCompletedQuests]) {
    if (!m || typeof m !== 'object') continue;
    for (const arr of Object.values(m)) {
      if (Array.isArray(arr)) n += arr.length;
    }
  }
  return n;
}

function mergeProgressSafe(existingProg = {}, incomingProg = {}) {
  const a = existingProg && typeof existingProg === 'object' ? existingProg : {};
  const b = incomingProg && typeof incomingProg === 'object' ? incomingProg : {};
  const aHas = Object.keys(a).length > 0;
  const bHas = Object.keys(b).length > 0;
  const aTs = Number(a.updatedAt || 0);
  const bTs = Number(b.updatedAt || 0);

  const clearedZones = uniqStrList(a.clearedZones, b.clearedZones);
  const watchedEpisodes = uniqStrList(a.watchedEpisodes, b.watchedEpisodes);
  const writingCompleted = uniqStrList(a.writingCompleted, b.writingCompleted);
  const poemMasteredIds = uniqStrList(a.poemMasteredIds, b.poemMasteredIds);
  const poemRoomCompleted = {};
  const prA = a.poemRoomCompleted && typeof a.poemRoomCompleted === 'object' ? a.poemRoomCompleted : {};
  const prB = b.poemRoomCompleted && typeof b.poemRoomCompleted === 'object' ? b.poemRoomCompleted : {};
  for (const k of new Set([...Object.keys(prA), ...Object.keys(prB)])) {
    const va = typeof prA[k] === 'string' ? prA[k].trim() : '';
    const vb = typeof prB[k] === 'string' ? prB[k].trim() : '';
    if (va || vb) poemRoomCompleted[k] = va || vb;
  }
  const pDateA = typeof a.poemDailyCompletedDate === 'string' ? a.poemDailyCompletedDate : '';
  const pDateB = typeof b.poemDailyCompletedDate === 'string' ? b.poemDailyCompletedDate : '';
  const poemDailyCompletedDate = pDateA >= pDateB ? pDateA : pDateB;
  const poemHistMap = new Map();
  for (const item of [...(Array.isArray(a.poemHistory) ? a.poemHistory : []), ...(Array.isArray(b.poemHistory) ? b.poemHistory : [])]) {
    if (!item || typeof item !== 'object') continue;
    const key = `${item.date || ''}|${item.poemId || ''}|${item.roomSlotKey || ''}`;
    if (!poemHistMap.has(key)) poemHistMap.set(key, item);
  }
  const poemHistory = [...poemHistMap.values()]
    .sort((x, y) => String(y.date || '').localeCompare(String(x.date || '')))
    .slice(0, 40);
  const unlockedWeapons = uniqStrList(a.unlockedWeapons, b.unlockedWeapons, ['red_heat']);
  const unlockedAllies = uniqStrList(a.unlockedAllies, b.unlockedAllies, ['ultra_nova', 'wukong']);
  const completedQuests = mergeStageArrayMap(a.completedQuests, b.completedQuests);
  const upgradedCompletedQuests = mergeStageArrayMap(a.upgradedCompletedQuests, b.upgradedCompletedQuests);

  const stageMasteryCount = {};
  const mcA = a.stageMasteryCount && typeof a.stageMasteryCount === 'object' ? a.stageMasteryCount : {};
  const mcB = b.stageMasteryCount && typeof b.stageMasteryCount === 'object' ? b.stageMasteryCount : {};
  for (const k of new Set([...Object.keys(mcA), ...Object.keys(mcB)])) {
    stageMasteryCount[k] = Math.max(Number(mcA[k] || 0), Number(mcB[k] || 0));
  }

  const holidayGiftClaimed = {};
  const hgA = a.holidayGiftClaimed && typeof a.holidayGiftClaimed === 'object' ? a.holidayGiftClaimed : {};
  const hgB = b.holidayGiftClaimed && typeof b.holidayGiftClaimed === 'object' ? b.holidayGiftClaimed : {};
  for (const k of new Set([...Object.keys(hgA), ...Object.keys(hgB)])) {
    holidayGiftClaimed[k] = Boolean(hgA[k] || hgB[k]);
  }

  const takeoffUnlockedSession = {
    ...(a.takeoffUnlockedSession && typeof a.takeoffUnlockedSession === 'object' ? a.takeoffUnlockedSession : {}),
    ...(b.takeoffUnlockedSession && typeof b.takeoffUnlockedSession === 'object' ? b.takeoffUnlockedSession : {})
  };

  const aEnergy = aHas ? Number(a.energy ?? 120) : 0;
  const bEnergy = bHas ? Number(b.energy ?? 120) : 0;
  let energy = Math.max(aEnergy, bEnergy, aHas || bHas ? 0 : 120);
  if (aHas && bHas) {
    const aUnlockCnt = uniqStrList(a.unlockedWeapons, [], ['red_heat']).length + uniqStrList(a.unlockedAllies, [], ['ultra_nova', 'wukong']).length;
    const bUnlockCnt = uniqStrList(b.unlockedWeapons, [], ['red_heat']).length + uniqStrList(b.unlockedAllies, [], ['ultra_nova', 'wukong']).length;
    const aSolvedCnt = countTotalSolvedItems(a);
    const bSolvedCnt = countTotalSolvedItems(b);
    if (bUnlockCnt > aUnlockCnt && bTs >= aTs && bSolvedCnt >= aSolvedCnt) {
      energy = bEnergy;
    } else if (aUnlockCnt > bUnlockCnt && aTs >= bTs && aSolvedCnt >= bSolvedCnt) {
      energy = aEnergy;
    }
  }

  const newer = bTs > aTs ? b : a;
  const older = bTs > aTs ? a : b;
  const rawEqW = newer.equippedWeapon || older.equippedWeapon || 'red_heat';
  const equippedWeapon = unlockedWeapons.includes(rawEqW) ? rawEqW : 'red_heat';
  const rawEqA = newer.equippedAlly || older.equippedAlly || 'wukong';
  const equippedAlly = unlockedAllies.includes(rawEqA) ? rawEqA : unlockedAllies[0] || 'wukong';
  const allyBlindBox = typeof newer.allyBlindBox === 'boolean'
    ? newer.allyBlindBox
    : typeof older.allyBlindBox === 'boolean'
    ? older.allyBlindBox
    : true;

  return {
    energy,
    completedQuests,
    clearedZones,
    watchedEpisodes,
    takeoffUnlockedSession,
    unlockedWeapons,
    equippedWeapon,
    unlockedAllies,
    equippedAlly,
    allyBlindBox,
    stageMasteryCount,
    upgradedCompletedQuests,
    holidayGiftClaimed,
    writingCompleted,
    poemDailyCompletedDate,
    poemMasteredIds,
    poemRoomCompleted,
    poemHistory,
    resetSeq: Math.max(Number(a.resetSeq || 0), Number(b.resetSeq || 0)),
    updatedAt: Math.max(aTs, bTs)
  };
}

function maxIso(a, b) {
  const sa = typeof a === 'string' ? a : '';
  const sb = typeof b === 'string' ? b : '';
  if (!sa) return sb || null;
  if (!sb) return sa;
  return sa >= sb ? sa : sb;
}

function mergeAnalyticsSafe(existingAna = {}, incomingAna = {}) {
  const a = existingAna && typeof existingAna === 'object' ? existingAna : {};
  const b = incomingAna && typeof incomingAna === 'object' ? incomingAna : {};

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
      independentStar: Boolean(rA.independentStar || rB.independentStar),
      earlyTutorClicks: Math.max(Number(rA.earlyTutorClicks || 0), Number(rB.earlyTutorClicks || 0)),
      skipCount: Math.max(Number(rA.skipCount || 0), Number(rB.skipCount || 0)),
      lastAttemptAt: maxIso(rA.lastAttemptAt, rB.lastAttemptAt),
      solvedAt: maxIso(rA.solvedAt, rB.solvedAt),
      wrongHistory,
      events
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

  return { quests, dailyTime, writingLogs, tutorLogs, bugReports };
}

async function readExistingDoc(col, docId) {
  try {
    const res = await col.doc(docId).get();
    if (res && Array.isArray(res.data) && res.data.length > 0) return res.data[0];
    if (res && res.data && !Array.isArray(res.data) && Object.keys(res.data).length > 0) return res.data;
    return null;
  } catch (err) {
    const msg = String((err && err.message) || err || '');
    // 仅将“文档不存在”类错误视为 null；凭据/权限异常必须如实抛出以便及时排查
    if (/not\s*found|does not exist|document.*not.*exist|DATABASE_DOCUMENT_NOT_EXIST/i.test(msg)) {
      return null;
    }
    throw err;
  }
}

async function safeMergeWrite(col, docId, existing, updateData, insertFallback) {
  if (!existing) {
    await col.doc(docId).set(insertFallback);
    return 'set_new';
  }
  try {
    await col.doc(docId).update(updateData);
    return 'update';
  } catch (_updErr) {
    // 兼容 pgdoc 部分场景嵌套对象/字段 update 失败：严格保留原文档另一端字段做 set 合并写入
    const merged = { ...existing, ...updateData };
    delete merged._id;
    delete merged._openid;
    await col.doc(docId).set(merged);
    return 'set_merge';
  }
}

exports.main = async (event) => {
  if (isHttpTrigger(event) && String(event.httpMethod || '').toUpperCase() === 'OPTIONS') {
    return formatResponse(event, 200, { ok: true });
  }

  const input = parseEventBody(event);
  const action = String(input.action || 'pull').trim();
  const docId = normalizeDocId(input.docId);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  try {
    const db = getDb();
    const col = db.collection(COLLECTION_NAME);
    const existing = await readExistingDoc(col, docId);

    if (action === 'pull') {
      const serverResetSeq = Number((existing && existing.progressResetSeq) || 0);
      return formatResponse(event, 200, {
        ok: true,
        docId,
        doc: existing,
        progressResetSeq: serverResetSeq,
        serverTime: nowMs,
        source: 'cloudbase_fn:rg-state-sync'
      });
    }

    if (action === 'patch_parent') {
      const safePatch = sanitizeParentPatch(input.patch);
      const nextSeq = Number((existing && existing.commandSeq) || 0) + 1;
      const updateData = {
        ...safePatch,
        settingsUpdatedAt: nowMs,
        commandSeq: nextSeq,
        updatedAt: nowIso
      };
      const writeMode = await safeMergeWrite(col, docId, existing, updateData, {
        ...updateData,
        progressResetSeq: 0,
        progress: {},
        analytics: {}
      });
      return formatResponse(event, 200, {
        ok: true,
        action,
        docId,
        writeMode,
        serverTime: nowMs,
        serverUpdatedAt: nowMs,
        commandSeq: nextSeq,
        source: 'cloudbase_fn:rg-state-sync'
      });
    }

    if (action === 'patch_student') {
      const serverResetSeq = Number((existing && existing.progressResetSeq) || 0);
      const rawClientSeq = input.clientResetSeq !== undefined && input.clientResetSeq !== null
        ? input.clientResetSeq
        : (input.progress && input.progress.resetSeq);
      const clientResetSeq = Number(rawClientSeq || 0);

      // 重置代际保护：若家长已执行过重置（serverResetSeq > clientResetSeq），严禁旧设备离线缓存反向污染云端
      if (existing && serverResetSeq > clientResetSeq) {
        return formatResponse(event, 200, {
          ok: true,
          action,
          staleReset: true,
          docId,
          progressResetSeq: serverResetSeq,
          progress: existing.progress || {},
          analytics: existing.analytics || { quests: {}, dailyTime: {}, writingLogs: [], tutorLogs: [], bugReports: [] },
          serverTime: nowMs,
          commandSeq: Number(existing.commandSeq || 0),
          source: 'cloudbase_fn:rg-state-sync'
        });
      }

      const updateData = {
        studentLastSeenAt: nowMs,
        progressResetSeq: serverResetSeq,
        updatedAt: nowIso
      };
      let mergedProgress = (existing && existing.progress) || {};
      let mergedAnalytics = (existing && existing.analytics) || { quests: {}, dailyTime: {}, writingLogs: [], tutorLogs: [], bugReports: [] };

      if (input.progress && typeof input.progress === 'object') {
        mergedProgress = mergeProgressSafe(existing && existing.progress, input.progress);
        mergedProgress.resetSeq = serverResetSeq;
        mergedProgress.updatedAt = Math.max(Number(mergedProgress.updatedAt || 0), Number(input.progress.updatedAt || 0));
        updateData.progress = mergedProgress;
      }
      if (input.analytics && typeof input.analytics === 'object') {
        mergedAnalytics = mergeAnalyticsSafe(existing && existing.analytics, input.analytics);
        updateData.analytics = mergedAnalytics;
      }
      if (typeof input.currentStageId === 'string') {
        updateData.studentLastStage = input.currentStageId;
      }
      const writeMode = await safeMergeWrite(col, docId, existing, updateData, {
        playAllowed: false,
        gameFrozen: false,
        frozenAt: 0,
        unlockedStages: ['stage1'],
        missionTargetStageIds: ['stage1'],
        settingsUpdatedAt: 0,
        commandSeq: 0,
        progressResetSeq: serverResetSeq,
        ...updateData,
        progress: updateData.progress || {},
        analytics: updateData.analytics || { quests: {}, dailyTime: {}, writingLogs: [], tutorLogs: [], bugReports: [] }
      });
      return formatResponse(event, 200, {
        ok: true,
        action,
        staleReset: false,
        docId,
        writeMode,
        progressResetSeq: serverResetSeq,
        progress: mergedProgress,
        analytics: mergedAnalytics,
        serverTime: nowMs,
        commandSeq: Number((existing && existing.commandSeq) || 0),
        source: 'cloudbase_fn:rg-state-sync'
      });
    }

    if (action === 'reset_student') {
      const nextResetSeq = Number((existing && existing.progressResetSeq) || 0) + 1;
      const baseProg = input.progress && typeof input.progress === 'object' ? { ...input.progress } : {};
      baseProg.resetSeq = nextResetSeq;
      baseProg.updatedAt = nowMs;
      const baseAna = input.analytics && typeof input.analytics === 'object'
        ? input.analytics
        : { quests: {}, dailyTime: {}, writingLogs: [], tutorLogs: [], bugReports: [] };
      const resetData = {
        progressResetSeq: nextResetSeq,
        progress: baseProg,
        analytics: baseAna,
        updatedAt: nowIso
      };
      const writeMode = await safeMergeWrite(col, docId, existing, resetData, {
        playAllowed: false,
        gameFrozen: false,
        commandSeq: 0,
        settingsUpdatedAt: nowMs,
        ...resetData
      });
      return formatResponse(event, 200, {
        ok: true,
        action,
        docId,
        writeMode,
        progressResetSeq: nextResetSeq,
        progress: baseProg,
        analytics: baseAna,
        serverTime: nowMs,
        commandSeq: Number((existing && existing.commandSeq) || 0),
        source: 'cloudbase_fn:rg-state-sync'
      });
    }

    return formatResponse(event, 400, { ok: false, error: `Unknown action: ${action}` });
  } catch (err) {
    return formatResponse(event, 500, {
      ok: false,
      error: String((err && err.message) || err || 'rg-state-sync error')
    });
  }
};
