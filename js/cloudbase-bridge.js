// ============================================================================
// cloudbase-bridge.js — 腾讯云开发 CloudBase AI+（资源点免 Key 多模型）与
// 跨设备原子状态同步适配层（家长手机 + 孩子平板分离读写 + 多端进度无损合并）
// ============================================================================

import { mergeProgressSafe } from './config.js?v=v43';
import { mergeAnalyticsSafe } from './analytics-manager.js?v=v43';

let cbAppInstance = null;
let cbAuthReady = false;
let lastCloudBaseError = '';
let dbDirectReadVerified = false;
let dbDirectReadBlocked = false;
let lastPullChannel = '';

export function getCloudReadMode() {
  return { dbDirectReadVerified, dbDirectReadBlocked, lastPullChannel };
}

export const PARENT_CONTROL_KEYS = [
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
  'dailyPoemEnabled',
  'mathReadCheckMode',
  'dailyHomework',
  'homeworkParentConfirmedDate'
];

export function getLastCloudBaseError() {
  return lastCloudBaseError;
}

/**
 * 提取允许写入云端的家长控制白名单字段（不含任何本地 API Key 或隐私密钥）
 */
export function extractParentControlFields(settings = {}) {
  const defaultFitness = [
    'dance_knee_lock',
    'dance_squat_clap',
    'dance_side_balance',
    'dance_palm_lock',
    'badminton_spin',
    'badminton_lift',
    'long_jump',
    'sit_ups',
    'rocket_jacks_eye'
  ];
  const unlocked = Array.isArray(settings.unlockedStages) && settings.unlockedStages.length > 0
    ? settings.unlockedStages
    : ['stage1'];
  const target = Array.isArray(settings.missionTargetStageIds) && settings.missionTargetStageIds.length > 0
    ? settings.missionTargetStageIds
    : unlocked;

  return {
    playAllowed: Boolean(settings.playAllowed),
    gameFrozen: Boolean(settings.gameFrozen),
    frozenAt: Number(settings.frozenAt || 0),
    frozenNote: String(settings.frozenNote || ''),
    unlockedStages: unlocked,
    missionTargetStageIds: target,
    replayApprovedStageId: String(settings.replayApprovedStageId || ''),
    missionAuthToken: String(settings.missionAuthToken || ''),
    missionOrderNote: String(settings.missionOrderNote || ''),
    missionDurationMin: Number(settings.missionDurationMin || 0),
    missionGrantedAt: Number(settings.missionGrantedAt || 0),
    parentPin: String(settings.parentPin || '9805'),
    minigameTrigger: String(settings.minigameTrigger || 'mid_and_boss'),
    cinemaSkipRule: String(settings.cinemaSkipRule || 'after_45s'),
    fitnessBreakMode: String(settings.fitnessBreakMode || 'every_room'),
    fitnessDurationSec: Number(settings.fitnessDurationSec || 18),
    fitnessEnabledIds: Array.isArray(settings.fitnessEnabledIds) && settings.fitnessEnabledIds.length > 0
      ? settings.fitnessEnabledIds
      : defaultFitness,
    tutorPersona: ['roxy', 'teacher', 'dad', 'mom'].includes(settings.tutorPersona)
      ? settings.tutorPersona
      : 'dad',
    tutorCustomName: String(settings.tutorCustomName || '').trim().slice(0, 12),
    tutorVoiceEnabled: settings.tutorVoiceEnabled !== false,
    dailyPoemEnabled: settings.dailyPoemEnabled !== false,
    mathReadCheckMode: settings.mathReadCheckMode === 'volume' ? 'volume' : 'iat',
    dailyHomework:
      settings.dailyHomework && typeof settings.dailyHomework === 'object'
        ? {
            date: String(settings.dailyHomework.date || ''),
            updatedAt: Number(settings.dailyHomework.updatedAt || 0),
            items: Array.isArray(settings.dailyHomework.items) ? settings.dailyHomework.items.slice(0, 12) : []
          }
        : { date: '', updatedAt: 0, items: [] },
    homeworkParentConfirmedDate: String(settings.homeworkParentConfirmedDate || '')
  };
}

function normalizeGetDoc(res) {
  if (!res || !res.data) return null;
  if (Array.isArray(res.data)) {
    return res.data.length > 0 && res.data[0] && typeof res.data[0] === 'object' ? res.data[0] : null;
  }
  if (typeof res.data === 'object' && Object.keys(res.data).length > 0) {
    return res.data;
  }
  return null;
}

function sleepMs(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

/**
 * 尝试初始化 CloudBase SDK（兼容新版 signInAnonymously 与旧版 anonymousAuthProvider）
 */
async function ensureCloudBaseApp(settings = {}, forceRelogin = false) {
  const envId = (settings.cloudbaseEnvId || window.__CLOUDBASE_ENV_ID__ || '').trim();
  if (!envId || typeof window.cloudbase === 'undefined') {
    return null;
  }
  try {
    if (!cbAppInstance) {
      cbAppInstance = window.cloudbase.init({ env: envId });
    }
    if (forceRelogin) {
      cbAuthReady = false;
    }
    if (!cbAuthReady && cbAppInstance.auth) {
      const auth = cbAppInstance.auth({ persistence: 'local' });
      const hasState = !forceRelogin && typeof auth.hasLoginState === 'function' ? await auth.hasLoginState() : false;
      if (!hasState) {
        if (typeof auth.signInAnonymously === 'function') {
          await auth.signInAnonymously();
        } else if (typeof auth.anonymousAuthProvider === 'function') {
          await auth.anonymousAuthProvider().signIn();
        }
      }
      cbAuthReady = true;
    }
    lastCloudBaseError = '';
    return cbAppInstance;
  } catch (err) {
    cbAuthReady = false;
    lastCloudBaseError = String((err && err.message) || err || 'CloudBase 初始化失败');
    return null;
  }
}

function getFamilyDocId(settings = {}) {
  return (settings.cloudbaseFamilyId || 'default_family').trim() || 'default_family';
}

function readLocalEnvConfigured(settings = {}) {
  const envId = (settings?.cloudbaseEnvId || window.__CLOUDBASE_ENV_ID__ || '').trim();
  return Boolean(envId && typeof window.cloudbase !== 'undefined');
}

/**
 * 通过 CloudBase AI+ 调用内置多模型（混元 / DeepSeek / GLM，直扣 CloudBase 资源点，无需 API Key）
 * @returns {Promise<{ ok: boolean, text: string, source: string }>}
 */
export async function callCloudBaseTextAI({ systemPrompt, userPrompt, settings = {}, maxTokens = 260 }) {
  const modelName = (settings.cloudbaseAiModel || 'hy4-flash').trim();

  // 通道 1：原生 CloudBase JS SDK (ai.createModel("cloudbase"))
  const app = await ensureCloudBaseApp(settings);
  if (app && typeof app.ai === 'function') {
    try {
      const ai = app.ai();
      const model = ai.createModel('cloudbase');
      const res = await model.generateText({
        model: modelName,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ]
      });
      const text = (res && (res.text || res.content || res?.choices?.[0]?.message?.content)) || '';
      if (text && String(text).trim()) {
        return { ok: true, text: String(text).trim(), source: `cloudbase:${modelName}` };
      }
    } catch (_err) {
      // 降级到下一通道
    }
  }

  // 通道 2：WorkBuddy / CloudBase 同源或自定义云函数代理端点（如 /api/ai）
  const endpoint = (settings.cloudbaseAiEndpoint || '').trim();
  if (endpoint) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8500);
    try {
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: modelName,
          max_tokens: maxTokens,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt }
          ]
        }),
        signal: controller.signal
      });
      clearTimeout(timer);
      if (resp.ok) {
        const data = await resp.json();
        const text =
          data?.text ||
          data?.content ||
          data?.choices?.[0]?.message?.content ||
          '';
        if (text && String(text).trim()) {
          return { ok: true, text: String(text).trim(), source: `cloudbase_http:${modelName}` };
        }
      }
    } catch (_err) {
      clearTimeout(timer);
    }
  }

  return { ok: false, text: '', source: 'unavailable' };
}

/**
 * 家长端专用：仅原子更新白名单家长控制字段（发射/冻结/选关/限时/密码/运动）
 * - 优先调用管理员权限云函数 rg-state-sync（彻底免疫跨设备匿名 UID 隔离）
 * - 降级直连数据库时只 update 家长字段，绝不触碰或清空孩子平板的 progress/analytics
 */
export async function syncParentControlToCloudBase(settings = {}) {
  if (!readLocalEnvConfigured(settings)) {
    return { ok: true, mode: 'local_only', channel: 'local', serverUpdatedAt: Date.now(), commandSeq: 0, error: '' };
  }
  const app = await ensureCloudBaseApp(settings);
  if (!app) {
    return {
      ok: false,
      mode: 'error',
      channel: 'unavailable',
      serverUpdatedAt: 0,
      commandSeq: 0,
      error: lastCloudBaseError || 'CloudBase 连接未就绪，请检查网络后重试'
    };
  }
  const docId = getFamilyDocId(settings);
  const patch = extractParentControlFields(settings);

  // 通道 1：管理员云函数 rg-state-sync（推荐，免疫跨匿名 UID 权限；失败自动重试 1 次防冷启动超时）
  let fnError = '';
  if (typeof app.callFunction === 'function') {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const fnRes = await app.callFunction({
          name: 'rg-state-sync',
          data: { action: 'patch_parent', docId, patch }
        });
        const data = fnRes && fnRes.result ? fnRes.result : null;
        if (data && data.ok) {
          return {
            ok: true,
            mode: 'cloudbase',
            channel: 'fn:rg-state-sync',
            serverUpdatedAt: Number(data.serverUpdatedAt || Date.now()),
            commandSeq: Number(data.commandSeq || 0),
            error: ''
          };
        }
        fnError = String((data && data.error) || 'rg-state-sync 未返回 ok');
      } catch (err) {
        fnError = String((err && err.message) || err || 'rg-state-sync 调用异常');
      }
      if (attempt === 0) await sleepMs(400);
    }
  }

  // 通道 2：直连数据库（仅 update 白名单家长字段，绝不传 progress/analytics；异常自动重登重试 1 次）
  if (typeof app.database !== 'function') {
    return {
      ok: false,
      mode: 'error',
      channel: 'unavailable',
      serverUpdatedAt: 0,
      commandSeq: 0,
      fnFallbackReason: fnError,
      error: fnError || '云数据库接口不可用'
    };
  }
  const writeDirect = async (activeApp) => {
    const db = activeApp.database();
    const col = db.collection('rg_academy_state');
    const nowMs = Date.now();
    const updatePayload = {
      ...patch,
      settingsUpdatedAt: nowMs,
      updatedAt: new Date(nowMs).toISOString()
    };
    const existingDoc = normalizeGetDoc(await col.doc(docId).get());
    if (existingDoc) {
      try {
        await col.doc(docId).update(updatePayload);
      } catch (_updErr) {
        const merged = { ...existingDoc, ...updatePayload };
        delete merged._id;
        delete merged._openid;
        await col.doc(docId).set(merged);
      }
    } else {
      await col.doc(docId).set({
        ...updatePayload,
        commandSeq: 1,
        progress: {},
        analytics: {}
      });
    }
    return {
      ok: true,
      mode: 'cloudbase',
      channel: 'db_direct',
      fnFallbackReason: fnError,
      serverUpdatedAt: nowMs,
      commandSeq: Number(((existingDoc && existingDoc.commandSeq) || 0) + 1),
      error: ''
    };
  };
  try {
    return await writeDirect(app);
  } catch (err1) {
    const reApp = await ensureCloudBaseApp(settings, true);
    if (reApp && typeof reApp.database === 'function') {
      try {
        return await writeDirect(reApp);
      } catch (err2) {
        return {
          ok: false,
          mode: 'error',
          channel: 'db_direct',
          fnFallbackReason: fnError,
          serverUpdatedAt: 0,
          commandSeq: 0,
          error: String((err2 && err2.message) || err2 || '云端写入失败')
        };
      }
    }
    return {
      ok: false,
      mode: 'error',
      channel: 'db_direct',
      fnFallbackReason: fnError,
      serverUpdatedAt: 0,
      commandSeq: 0,
      error: String((err1 && err1.message) || err1 || '云端写入失败')
    };
  }
}

/**
 * 学生端专用：仅上报学习进度、学情统计与在线心跳（支持双向无损合并与重置代际保护）
 * - 严禁携带 playAllowed / gameFrozen / missionTargetStageIds / settingsUpdatedAt
 * - 彻底杜绝学生平板覆盖家长手机刚刚下发的冻结/发射指令
 */
export async function syncStudentProgressToCloudBase({ settings = {}, progress, analytics, currentStageId = '' }) {
  if (!readLocalEnvConfigured(settings)) {
    return {
      ok: true,
      mode: 'local_only',
      channel: 'local',
      staleReset: false,
      progressResetSeq: Number(progress?.resetSeq || 0),
      progress: progress || null,
      analytics: analytics || null
    };
  }
  const app = await ensureCloudBaseApp(settings);
  if (!app) {
    return { ok: false, mode: 'error', channel: 'unavailable', error: lastCloudBaseError };
  }
  const docId = getFamilyDocId(settings);
  const clientResetSeq = Number(progress?.resetSeq || 0);

  // 通道 1：管理员云函数 rg-state-sync
  if (typeof app.callFunction === 'function') {
    try {
      const fnRes = await app.callFunction({
        name: 'rg-state-sync',
        data: {
          action: 'patch_student',
          docId,
          clientResetSeq,
          progress,
          analytics,
          currentStageId: String(currentStageId || '')
        }
      });
      const data = fnRes && fnRes.result ? fnRes.result : null;
      if (data && data.ok) {
        return {
          ok: true,
          mode: 'cloudbase',
          channel: 'fn:rg-state-sync',
          staleReset: Boolean(data.staleReset),
          progressResetSeq: Number(data.progressResetSeq || 0),
          progress: data.progress && typeof data.progress === 'object' ? data.progress : null,
          analytics: data.analytics && typeof data.analytics === 'object' ? data.analytics : null
        };
      }
    } catch (_err) {
      // 平滑降级直连数据库
    }
  }

  // 通道 2：直连数据库（同构检查 progressResetSeq 并做无损并集合并，异常自动重登重试 1 次）
  if (typeof app.database !== 'function') {
    return { ok: false, mode: 'error', channel: 'unavailable' };
  }
  const writeStudentDirect = async (activeApp) => {
    const db = activeApp.database();
    const col = db.collection('rg_academy_state');
    const nowMs = Date.now();
    const existingDoc = normalizeGetDoc(await col.doc(docId).get());
    const serverResetSeq = Number((existingDoc && existingDoc.progressResetSeq) || 0);

    if (existingDoc && serverResetSeq > clientResetSeq) {
      return {
        ok: true,
        mode: 'cloudbase',
        channel: 'db_direct',
        staleReset: true,
        progressResetSeq: serverResetSeq,
        progress: existingDoc.progress || {},
        analytics: existingDoc.analytics || { quests: {}, dailyTime: {}, writingLogs: [], tutorLogs: [], bugReports: [] }
      };
    }

    const studentPatch = {
      studentLastSeenAt: nowMs,
      progressResetSeq: serverResetSeq,
      updatedAt: new Date(nowMs).toISOString()
    };
    let mergedProgress = (existingDoc && existingDoc.progress) || null;
    let mergedAnalytics = (existingDoc && existingDoc.analytics) || null;
    if (progress && typeof progress === 'object') {
      mergedProgress = mergeProgressSafe(existingDoc && existingDoc.progress, progress);
      mergedProgress.resetSeq = serverResetSeq;
      studentPatch.progress = mergedProgress;
    }
    if (analytics && typeof analytics === 'object') {
      mergedAnalytics = mergeAnalyticsSafe(existingDoc && existingDoc.analytics, analytics);
      studentPatch.analytics = mergedAnalytics;
    }
    if (currentStageId) studentPatch.studentLastStage = String(currentStageId);

    if (existingDoc) {
      try {
        await col.doc(docId).update(studentPatch);
      } catch (_updErr) {
        const merged = { ...existingDoc, ...studentPatch };
        delete merged._id;
        delete merged._openid;
        await col.doc(docId).set(merged);
      }
    } else {
      await col.doc(docId).set({
        playAllowed: false,
        gameFrozen: false,
        frozenAt: 0,
        unlockedStages: ['stage1'],
        missionTargetStageIds: ['stage1'],
        settingsUpdatedAt: 0,
        commandSeq: 0,
        progressResetSeq: serverResetSeq,
        ...studentPatch,
        progress: studentPatch.progress || {},
        analytics: studentPatch.analytics || { quests: {}, dailyTime: {}, writingLogs: [], tutorLogs: [], bugReports: [] }
      });
    }
    return {
      ok: true,
      mode: 'cloudbase',
      channel: 'db_direct',
      staleReset: false,
      progressResetSeq: serverResetSeq,
      progress: mergedProgress,
      analytics: mergedAnalytics
    };
  };
  try {
    return await writeStudentDirect(app);
  } catch (err) {
    const reApp = await ensureCloudBaseApp(settings, true);
    if (reApp && typeof reApp.database === 'function') {
      try {
        return await writeStudentDirect(reApp);
      } catch (err2) {
        return { ok: false, mode: 'error', channel: 'db_direct', error: String((err2 && err2.message) || err2) };
      }
    }
    return { ok: false, mode: 'error', channel: 'db_direct', error: String((err && err.message) || err) };
  }
}

/**
 * 家长端专用：重置孩子云端学情与进度（递增 progressResetSeq，防旧设备离线进度诈尸覆盖）
 */
export async function resetStudentProgressInCloudBase({ settings = {}, progress = {}, analytics = {} }) {
  if (!readLocalEnvConfigured(settings)) {
    return {
      ok: true,
      mode: 'local_only',
      channel: 'local',
      progressResetSeq: Number(progress?.resetSeq || 0)
    };
  }
  const app = await ensureCloudBaseApp(settings);
  if (!app) return { ok: false, mode: 'error', channel: 'unavailable', progressResetSeq: 0 };
  const docId = getFamilyDocId(settings);

  if (typeof app.callFunction === 'function') {
    try {
      const fnRes = await app.callFunction({
        name: 'rg-state-sync',
        data: { action: 'reset_student', docId, progress, analytics }
      });
      const data = fnRes && fnRes.result ? fnRes.result : null;
      if (data && data.ok) {
        return {
          ok: true,
          mode: 'cloudbase',
          channel: 'fn:rg-state-sync',
          progressResetSeq: Number(data.progressResetSeq || 0)
        };
      }
    } catch (_err) {}
  }

  if (typeof app.database !== 'function') return { ok: false, mode: 'error', channel: 'unavailable', progressResetSeq: 0 };
  try {
    const db = app.database();
    const col = db.collection('rg_academy_state');
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const existingDoc = normalizeGetDoc(await col.doc(docId).get());
    const nextResetSeq = Number((existingDoc && existingDoc.progressResetSeq) || 0) + 1;
    const baseProg = { ...(progress || {}), resetSeq: nextResetSeq, updatedAt: nowMs };
    if (existingDoc) {
      await col.doc(docId).update({ progressResetSeq: nextResetSeq, progress: baseProg, analytics, updatedAt: nowIso });
    } else {
      await col.doc(docId).set({ playAllowed: false, gameFrozen: false, progressResetSeq: nextResetSeq, progress: baseProg, analytics, updatedAt: nowIso });
    }
    return { ok: true, mode: 'cloudbase', channel: 'db_direct', progressResetSeq: nextResetSeq };
  } catch (_err) {
    return { ok: false, mode: 'error', channel: 'db_direct', progressResetSeq: 0 };
  }
}

/**
 * 兼容旧调用签名：默认根据 parentOnly 分流，绝不双边全量互踩
 */
export async function syncStateToCloudBaseDetailed({ settings, progress, analytics, parentOnly = false }) {
  if (parentOnly) {
    return await syncParentControlToCloudBase(settings);
  }
  return await syncStudentProgressToCloudBase({ settings, progress, analytics });
}

export async function syncStateToCloudBase({ settings, progress, analytics }) {
  const res = await syncStudentProgressToCloudBase({ settings, progress, analytics });
  return Boolean(res.ok && res.mode === 'cloudbase');
}

/**
 * 拉取云端最新家庭文档（读写分离省点模式）：
 * - 通道 1（默认优先）：客户端直连数据库 doc.get()（几乎免费，完全不唤醒 1 GB 云函数 V2）
 * - 通道 2（安全回退）：仅在无 database 接口或首次直读返回空/抛错（如安全规则未放开只读）时回退 rg-state-sync
 */
function isValidFamilyStateDoc(doc) {
  return Boolean(
    doc &&
      typeof doc === 'object' &&
      (typeof doc.playAllowed === 'boolean' ||
        doc.commandSeq !== undefined ||
        (doc.progress && typeof doc.progress === 'object'))
  );
}

export async function pullStateFromCloudBase(settings = {}) {
  if (!readLocalEnvConfigured(settings)) return null;
  const app = await ensureCloudBaseApp(settings);
  if (!app) return null;
  const docId = getFamilyDocId(settings);

  // 通道 1：客户端直连数据库（低耗优先，不唤醒 1 GB 云函数 V2）
  let dbTriedAndMissed = false;
  if (typeof app.database === 'function' && !dbDirectReadBlocked) {
    try {
      const db = app.database();
      const doc = normalizeGetDoc(await db.collection('rg_academy_state').doc(docId).get());
      if (isValidFamilyStateDoc(doc)) {
        dbDirectReadVerified = true;
        lastPullChannel = 'db_direct';
        return {
          ...doc,
          _syncChannel: 'db_direct',
          _dbReadBlocked: false,
          _serverTime: Date.now()
        };
      }
      if (dbDirectReadVerified) {
        lastPullChannel = 'db_direct';
        return null;
      }
      dbTriedAndMissed = true;
    } catch (_err) {
      const reApp = await ensureCloudBaseApp(settings, true);
      if (reApp && typeof reApp.database === 'function') {
        try {
          const db = reApp.database();
          const doc = normalizeGetDoc(await db.collection('rg_academy_state').doc(docId).get());
          if (isValidFamilyStateDoc(doc)) {
            dbDirectReadVerified = true;
            lastPullChannel = 'db_direct';
            return {
              ...doc,
              _syncChannel: 'db_direct',
              _dbReadBlocked: false,
              _serverTime: Date.now()
            };
          }
          if (dbDirectReadVerified) {
            lastPullChannel = 'db_direct';
            return null;
          }
          dbTriedAndMissed = true;
        } catch (_err2) {
          dbTriedAndMissed = true;
        }
      } else {
        dbTriedAndMissed = true;
      }
    }
  }

  // 通道 2：安全回退至管理员云函数 rg-state-sync
  if (typeof app.callFunction === 'function') {
    try {
      const fnRes = await app.callFunction({
        name: 'rg-state-sync',
        data: { action: 'pull', docId }
      });
      const data = fnRes && fnRes.result ? fnRes.result : null;
      if (data && data.ok && data.doc && typeof data.doc === 'object') {
        if (dbTriedAndMissed) {
          dbDirectReadBlocked = true;
        }
        lastPullChannel = 'fn:rg-state-sync';
        return {
          ...data.doc,
          _syncChannel: 'fn:rg-state-sync',
          _dbReadBlocked: dbDirectReadBlocked,
          _serverTime: Number(data.serverTime || Date.now())
        };
      }
      if (data && data.ok && data.doc === null) {
        lastPullChannel = 'fn:rg-state-sync';
        return null;
      }
    } catch (_err) {
      return null;
    }
  }

  return null;
}

export function hasCloudBaseSdkEnv(settings = {}) {
  const envId = (settings.cloudbaseEnvId || window.__CLOUDBASE_ENV_ID__ || '').trim();
  return Boolean(envId && typeof window.cloudbase !== 'undefined');
}

export function hasCloudXunfeiProxy(settings = {}) {
  const endpoint = (settings.xunfeiAuthEndpoint || window.__XUNFEI_AUTH_ENDPOINT__ || '').trim();
  return Boolean(endpoint || hasCloudBaseSdkEnv(settings));
}

export function hasCloudOcrProxy(settings = {}) {
  const endpoint = (settings.ocrProxyEndpoint || window.__OCR_PROXY_ENDPOINT__ || '').trim();
  return Boolean(endpoint || hasCloudBaseSdkEnv(settings));
}

/**
 * 通过 CloudBase 后端云函数（rg-xunfei-auth）获取有时效性的讯飞 WSS 预签名地址
 * - service = 'ise'（默认）：语音评测 (ise-api.xfyun.cn/v2/open-ise)
 * - service = 'iat'：实时语音听写 (iat-api.xfyun.cn/v2/iat)
 * - XUNFEI_API_SECRET 始终保存在服务器端环境变量，永不暴露到前端浏览器或公开 GitHub
 * @returns {Promise<{ ok: boolean, appId: string, wssUrl: string, service?: string, source: string, reason?: string }>}
 */
export async function fetchXunfeiCloudAuth(settings = {}, service = 'ise') {
  const isIat = String(service || '').toLowerCase() === 'iat';
  const reqPayload = isIat ? { action: 'sign_iat', service: 'iat' } : { action: 'sign' };

  // 通道 1：CloudBase JS SDK 原生调用云函数 rg-xunfei-auth
  const app = await ensureCloudBaseApp(settings);
  if (app && typeof app.callFunction === 'function') {
    try {
      const res = await app.callFunction({
        name: 'rg-xunfei-auth',
        data: reqPayload
      });
      const data = res && res.result ? res.result : null;
      if (data && data.ok && data.wssUrl && data.appId) {
        return {
          ok: true,
          appId: String(data.appId),
          wssUrl: String(data.wssUrl),
          service: data.service || (isIat ? 'iat' : 'ise'),
          source: 'cloudbase_fn:rg-xunfei-auth'
        };
      }
    } catch (_err) {
      // 降级尝试 HTTP 代理
    }
  }

  // 通道 2：自定义或注入的 HTTP 云函数代理端点（如 /api/xunfei-auth）
  const endpoint = (settings.xunfeiAuthEndpoint || window.__XUNFEI_AUTH_ENDPOINT__ || '').trim();
  if (endpoint) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 6500);
    try {
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reqPayload),
        signal: controller.signal
      });
      clearTimeout(timer);
      if (resp.ok) {
        const data = await resp.json();
        if (data && data.ok && data.wssUrl && data.appId) {
          return {
            ok: true,
            appId: String(data.appId),
            wssUrl: String(data.wssUrl),
            service: data.service || (isIat ? 'iat' : 'ise'),
            source: 'cloudbase_http:xunfei-auth'
          };
        }
      }
    } catch (_err) {
      clearTimeout(timer);
    }
  }

  return { ok: false, appId: '', wssUrl: '', service: isIat ? 'iat' : 'ise', source: 'unavailable' };
}

/**
 * 语义便捷包装：申请讯飞 IAT 实时语音听写预签名 WSS 地址
 */
export async function fetchXunfeiIatCloudAuth(settings = {}) {
  return await fetchXunfeiCloudAuth(settings, 'iat');
}

/**
 * 通过 CloudBase 后端云函数（rg-ocr-proxy）代理调用 DeepSeek 手写 OCR
 * - 同时支持单字模式（mode='char'，默认，100% 兼容旧版）与整段写句子/作文模式（mode='passage'）
 * - OCR_API_KEY 始终保存在服务器端环境变量，永不暴露到前端浏览器或公开 GitHub
 * @returns {Promise<{ invoked: boolean, mode?: string, text?: string, pass?: boolean, recognized?: string, candidates?: string[], reason?: string, source: string }>}
 */
export async function callCloudBaseOcrProxy({
  imageDataUrl,
  expectedChar = '',
  expectedWord = '',
  mode = 'char',
  maxChars = 600,
  settings = {}
}) {
  const payload =
    mode === 'passage'
      ? { mode: 'passage', imageDataUrl, maxChars }
      : { mode: 'char', imageDataUrl, expectedChar, expectedWord };

  // 通道 1：CloudBase JS SDK 原生调用云函数 rg-ocr-proxy
  const app = await ensureCloudBaseApp(settings);
  if (app && typeof app.callFunction === 'function') {
    try {
      const res = await app.callFunction({
        name: 'rg-ocr-proxy',
        data: payload
      });
      const data = res && res.result ? res.result : null;
      if (data && data.ok) {
        const text = String(data.text || data.recognized || '');
        return {
          invoked: true,
          mode: data.mode || mode,
          text,
          pass: Boolean(data.pass),
          recognized: String(data.recognized || text || ''),
          candidates: Array.isArray(data.candidates) ? data.candidates.map(String) : [],
          reason: String(data.reason || ''),
          source: data.source || 'cloudbase_fn:rg-ocr-proxy'
        };
      }
    } catch (_err) {
      // 降级尝试 HTTP 代理
    }
  }

  // 通道 2：自定义或注入的 HTTP 云函数代理端点（如 /api/ocr）
  const endpoint = (settings.ocrProxyEndpoint || window.__OCR_PROXY_ENDPOINT__ || '').trim();
  if (endpoint) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 14000);
    try {
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      clearTimeout(timer);
      if (resp.ok) {
        const data = await resp.json();
        if (data && data.ok) {
          const text = String(data.text || data.recognized || '');
          return {
            invoked: true,
            mode: data.mode || mode,
            text,
            pass: Boolean(data.pass),
            recognized: String(data.recognized || text || ''),
            candidates: Array.isArray(data.candidates) ? data.candidates.map(String) : [],
            reason: String(data.reason || ''),
            source: data.source || 'cloudbase_http:ocr-proxy'
          };
        }
      }
    } catch (_err) {
      clearTimeout(timer);
    }
  }

  return { invoked: false, source: 'unavailable' };
}

/**
 * 通过现有 CloudBase 云函数（rg-ocr-proxy）复用服务器端 DeepSeek Key 发起温柔学习辅导对话
 * - mode = 'tutor_chat'，零前端暴露 Key、零新增环境变量、零新建云函数
 * @returns {Promise<{ ok: boolean, text: string, source: string }>}
 */
export async function callCloudBaseDeepSeekTutor({ messages = [], maxTokens = 260, settings = {} }) {
  const payload = { mode: 'tutor_chat', messages, maxTokens };

  const app = await ensureCloudBaseApp(settings);
  if (app && typeof app.callFunction === 'function') {
    try {
      const res = await app.callFunction({
        name: 'rg-ocr-proxy',
        data: payload
      });
      const data = res && res.result ? res.result : null;
      if (data && data.ok && data.text) {
        return {
          ok: true,
          text: String(data.text).trim(),
          source: String(data.source || 'cloudbase_deepseek:deepseek-chat')
        };
      }
    } catch (_err) {
      // 平滑降级到备用通道
    }
  }

  const endpoint = (settings.ocrProxyEndpoint || window.__OCR_PROXY_ENDPOINT__ || '').trim();
  if (endpoint) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 14000);
    try {
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      clearTimeout(timer);
      if (resp.ok) {
        const data = await resp.json();
        if (data && data.ok && data.text) {
          return {
            ok: true,
            text: String(data.text).trim(),
            source: String(data.source || 'cloudbase_http_deepseek')
          };
        }
      }
    } catch (_err) {
      clearTimeout(timer);
    }
  }

  return { ok: false, text: '', source: 'unavailable' };
}

export function getCloudBaseStatusText(settings = {}) {
  const envId = (settings.cloudbaseEnvId || window.__CLOUDBASE_ENV_ID__ || '').trim();
  const endpoint = (settings.cloudbaseAiEndpoint || '').trim();
  const xfProxy = (settings.xunfeiAuthEndpoint || window.__XUNFEI_AUTH_ENDPOINT__ || '').trim();
  const ocrProxy = (settings.ocrProxyEndpoint || window.__OCR_PROXY_ENDPOINT__ || '').trim();
  const model = (settings.cloudbaseAiModel || 'hy4-flash').trim();
  if (envId && typeof window.cloudbase !== 'undefined') {
    return `☁️ 已接入 CloudBase 全栈环境（${envId} · AI+ ${model} 资源点 · 自动支持云函数免密语音/OCR）`;
  }
  if (endpoint || xfProxy || ocrProxy) {
    return `☁️ 已接入云函数代理网关（${model} · 免暴露前端密钥）`;
  }
  return '💻 当前为本地运行态（部署至 WorkBuddy / CloudBase 后自动启用资源点 AI 与云函数免密代理）';
}

// ============================================================================
// 今日学校作业媒体双通道存储（CloudBase 云存储 + 本地 IndexedDB 兜底）
// ============================================================================

const HW_IDB_NAME = 'rg_homework_media_v1';
const HW_IDB_STORE = 'blobs';

function openHwMediaDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB unavailable'));
    const req = indexedDB.open(HW_IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(HW_IDB_STORE)) {
        db.createObjectStore(HW_IDB_STORE, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
  });
}

export async function saveLocalHomeworkBlob(key, blob) {
  try {
    const db = await openHwMediaDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(HW_IDB_STORE, 'readwrite');
      tx.objectStore(HW_IDB_STORE).put({ key, blob, savedAt: Date.now() });
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error || new Error('IDB put failed'));
    });
  } catch (_err) {
    return false;
  }
}

export async function loadLocalHomeworkBlobUrl(key) {
  if (!key) return '';
  try {
    const db = await openHwMediaDb();
    const row = await new Promise((resolve, reject) => {
      const tx = db.transaction(HW_IDB_STORE, 'readonly');
      const req = tx.objectStore(HW_IDB_STORE).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    if (row && row.blob) return URL.createObjectURL(row.blob);
  } catch (_err) {}
  return '';
}

export async function deleteLocalHomeworkBlob(key) {
  if (!key) return;
  try {
    const db = await openHwMediaDb();
    await new Promise((resolve) => {
      const tx = db.transaction(HW_IDB_STORE, 'readwrite');
      tx.objectStore(HW_IDB_STORE).delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  } catch (_err) {}
}

function blobToBase64Pure(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const str = String(reader.result || '');
      const commaIdx = str.indexOf(',');
      resolve(commaIdx >= 0 ? str.slice(commaIdx + 1) : str);
    };
    reader.onerror = () => reject(reader.error || new Error('Read blob failed'));
    reader.readAsDataURL(blob);
  });
}

function dataUrlToBlob(dataUrl) {
  const m = /^data:([^;]+);base64,(.+)$/.exec(String(dataUrl || ''));
  if (!m) return null;
  const bin = atob(m[2]);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: m[1] });
}

/**
 * 上传学校作业音频或图片：
 * - 通道 1：客户端 CloudBase uploadFile（支持大文件直传，最快）
 * - 通道 2：回退管理端云函数 rg-state-sync upload_homework_media（<= 4.5MB，自动 7 天清理）
 * - 通道 3：无 CloudBase 环境时落盘本机 IndexedDB
 */
export async function uploadHomeworkMediaToCloudBase(fileOrDataUrl, { kind = 'audio', settings = {}, onProgress } = {}) {
  let blob = null;
  let ext = kind === 'image' ? 'jpg' : 'mp3';
  if (typeof fileOrDataUrl === 'string' && fileOrDataUrl.startsWith('data:')) {
    blob = dataUrlToBlob(fileOrDataUrl);
    if (fileOrDataUrl.startsWith('data:image/png')) ext = 'png';
    else if (fileOrDataUrl.startsWith('data:image/webp')) ext = 'webp';
  } else if (fileOrDataUrl && typeof fileOrDataUrl.size === 'number') {
    blob = fileOrDataUrl;
    const rawName = String(fileOrDataUrl.name || '');
    const m = /\.([a-z0-9]+)$/i.exec(rawName);
    if (m) ext = m[1].toLowerCase();
  }
  if (!blob) {
    return { ok: false, error: '无效的媒体文件' };
  }

  const localBlobKey = `hw_${kind}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  await saveLocalHomeworkBlob(localBlobKey, blob);

  if (!readLocalEnvConfigured(settings)) {
    return {
      ok: true,
      mode: 'local_only',
      fileId: '',
      tempUrl: '',
      tempUrlExpireAt: 0,
      localBlobKey,
      size: blob.size,
      ext
    };
  }

  const app = await ensureCloudBaseApp(settings);
  if (!app) {
    return {
      ok: true,
      mode: 'local_fallback',
      fileId: '',
      tempUrl: '',
      tempUrlExpireAt: 0,
      localBlobKey,
      size: blob.size,
      ext,
      warning: lastCloudBaseError || 'CloudBase 未就绪，已暂存本机'
    };
  }

  const docId = getFamilyDocId(settings);
  const nowMs = Date.now();
  const dayStr = new Date(nowMs).toISOString().slice(0, 10);
  const cloudPath = `homework/${docId}/${kind}/${dayStr}_${nowMs}.${ext}`;

  // 通道 1：客户端直传云存储
  if (typeof app.uploadFile === 'function') {
    try {
      onProgress?.('正在直传云存储…');
      const upFile = blob instanceof File ? blob : new File([blob], `hw_${nowMs}.${ext}`, { type: blob.type || (kind === 'image' ? 'image/jpeg' : 'audio/mpeg') });
      const res = await app.uploadFile({
        cloudPath,
        filePath: upFile,
        onUploadProgress: (ev) => {
          if (ev && ev.total) {
            const pct = Math.min(99, Math.round((ev.loaded / ev.total) * 100));
            onProgress?.(`正在上传 ${pct}%`);
          }
        }
      });
      const fileId = res && (res.fileID || res.fileId);
      if (fileId) {
        let tempUrl = '';
        if (typeof app.getTempFileURL === 'function') {
          try {
            const uRes = await app.getTempFileURL({ fileList: [fileId] });
            const first = uRes && Array.isArray(uRes.fileList) ? uRes.fileList[0] : null;
            if (first && first.tempFileURL) tempUrl = first.tempFileURL;
          } catch (_uErr) {}
        }
        return {
          ok: true,
          mode: 'cloudbase_direct',
          fileId,
          tempUrl,
          tempUrlExpireAt: tempUrl ? nowMs + 2 * 3600 * 1000 : 0,
          localBlobKey,
          size: blob.size,
          ext
        };
      }
    } catch (_directErr) {
      // 客户端权限拒绝或不支持时平滑回退到管理员云函数
    }
  }

  // 通道 2：回退管理端云函数 rg-state-sync（支持 <= 4.5MB）
  if (blob.size <= 4_600_000 && typeof app.callFunction === 'function') {
    try {
      onProgress?.('正在通过云函数安全上传…');
      const base64 = await blobToBase64Pure(blob);
      const fnRes = await app.callFunction({
        name: 'rg-state-sync',
        data: { action: 'upload_homework_media', docId, kind, ext, base64 }
      });
      const data = fnRes && fnRes.result ? fnRes.result : null;
      if (data && data.ok && data.fileId) {
        return {
          ok: true,
          mode: 'cloudbase_fn',
          fileId: data.fileId,
          tempUrl: data.tempUrl || '',
          tempUrlExpireAt: Number(data.tempUrlExpireAt || 0),
          localBlobKey,
          size: blob.size,
          ext
        };
      }
      return {
        ok: false,
        error: String((data && data.error) || '云函数上传返回失败'),
        localBlobKey
      };
    } catch (err) {
      return {
        ok: false,
        error: String((err && err.message) || err || '上传异常'),
        localBlobKey
      };
    }
  }

  return {
    ok: false,
    error: blob.size > 4_600_000 ? '文件超过 4.5 MB，请压缩后重试' : '云存储暂不可用',
    localBlobKey
  };
}

export async function resolveHomeworkMediaUrl(item = {}, settings = {}) {
  if (!item || typeof item !== 'object') return '';
  if (item.tempUrl && Date.now() < Number(item.tempUrlExpireAt || 0) - 5 * 60 * 1000) {
    return item.tempUrl;
  }
  if (item.fileId && readLocalEnvConfigured(settings)) {
    const app = await ensureCloudBaseApp(settings);
    if (app && typeof app.getTempFileURL === 'function') {
      try {
        const uRes = await app.getTempFileURL({ fileList: [item.fileId] });
        const first = uRes && Array.isArray(uRes.fileList) ? uRes.fileList[0] : null;
        if (first && first.tempFileURL) return first.tempFileURL;
      } catch (_err) {}
    }
    if (app && typeof app.callFunction === 'function') {
      try {
        const fnRes = await app.callFunction({
          name: 'rg-state-sync',
          data: { action: 'get_media_url', docId: getFamilyDocId(settings), fileIds: [item.fileId] }
        });
        const data = fnRes && fnRes.result ? fnRes.result : null;
        if (data && data.ok && data.urlMap && data.urlMap[item.fileId]) {
          return data.urlMap[item.fileId];
        }
      } catch (_err) {}
    }
  }
  if (item.localBlobKey) {
    return await loadLocalHomeworkBlobUrl(item.localBlobKey);
  }
  return item.tempUrl || '';
}

export async function deleteHomeworkMediaFiles(item = {}, settings = {}) {
  if (item && item.localBlobKey) {
    await deleteLocalHomeworkBlob(item.localBlobKey);
  }
  if (item && item.fileId && readLocalEnvConfigured(settings)) {
    const app = await ensureCloudBaseApp(settings);
    if (app && typeof app.callFunction === 'function') {
      try {
        await app.callFunction({
          name: 'rg-state-sync',
          data: { action: 'delete_homework_media', docId: getFamilyDocId(settings), fileIds: [item.fileId] }
        });
      } catch (_err) {}
    }
  }
}
