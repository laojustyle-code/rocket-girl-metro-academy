// ============================================================================
// cloudbase-bridge.js — 腾讯云开发 CloudBase AI+（资源点免 Key 多模型）与
// 跨设备原子状态同步适配层（家长手机 + 孩子平板分离读写，绝不互相覆盖）
// ============================================================================

let cbAppInstance = null;
let cbAuthReady = false;
let lastCloudBaseError = '';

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
  'fitnessEnabledIds'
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
      : defaultFitness
  };
}

/**
 * 尝试初始化 CloudBase SDK（兼容新版 signInAnonymously 与旧版 anonymousAuthProvider）
 */
async function ensureCloudBaseApp(settings = {}) {
  const envId = (settings.cloudbaseEnvId || window.__CLOUDBASE_ENV_ID__ || '').trim();
  if (!envId || typeof window.cloudbase === 'undefined') {
    return null;
  }
  try {
    if (!cbAppInstance) {
      cbAppInstance = window.cloudbase.init({ env: envId });
    }
    if (!cbAuthReady && cbAppInstance.auth) {
      const auth = cbAppInstance.auth({ persistence: 'local' });
      const hasState = typeof auth.hasLoginState === 'function' ? await auth.hasLoginState() : false;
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

  // 通道 1：管理员云函数 rg-state-sync（推荐，免疫跨匿名 UID 权限）
  if (typeof app.callFunction === 'function') {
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
    } catch (_err) {
      // 云函数未部署时平滑降级直连 pgdoc / 云数据库
    }
  }

  // 通道 2：直连数据库（仅 update 白名单家长字段，绝不传 progress/analytics）
  if (typeof app.database !== 'function') {
    return { ok: false, mode: 'error', channel: 'unavailable', serverUpdatedAt: 0, commandSeq: 0, error: '云数据库接口不可用' };
  }
  try {
    const db = app.database();
    const col = db.collection('rg_academy_state');
    const nowMs = Date.now();
    const updatePayload = {
      ...patch,
      settingsUpdatedAt: nowMs,
      updatedAt: new Date(nowMs).toISOString()
    };
    const existing = await col.doc(docId).get();
    if (existing && existing.data && existing.data.length > 0) {
      await col.doc(docId).update(updatePayload);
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
      serverUpdatedAt: nowMs,
      commandSeq: Number(((existing && existing.data && existing.data[0] && existing.data[0].commandSeq) || 0) + 1),
      error: ''
    };
  } catch (err) {
    return {
      ok: false,
      mode: 'error',
      channel: 'db_direct',
      serverUpdatedAt: 0,
      commandSeq: 0,
      error: String((err && err.message) || err || '云端写入失败')
    };
  }
}

/**
 * 学生端专用：仅上报学习进度、学情统计与在线心跳
 * - 严禁携带 playAllowed / gameFrozen / missionTargetStageIds / settingsUpdatedAt
 * - 彻底杜绝学生平板覆盖家长手机刚刚下发的冻结/发射指令
 */
export async function syncStudentProgressToCloudBase({ settings = {}, progress, analytics, currentStageId = '' }) {
  if (!readLocalEnvConfigured(settings)) {
    return { ok: true, mode: 'local_only', channel: 'local' };
  }
  const app = await ensureCloudBaseApp(settings);
  if (!app) {
    return { ok: false, mode: 'error', channel: 'unavailable', error: lastCloudBaseError };
  }
  const docId = getFamilyDocId(settings);

  // 通道 1：管理员云函数 rg-state-sync
  if (typeof app.callFunction === 'function') {
    try {
      const fnRes = await app.callFunction({
        name: 'rg-state-sync',
        data: {
          action: 'patch_student',
          docId,
          progress,
          analytics,
          currentStageId: String(currentStageId || '')
        }
      });
      const data = fnRes && fnRes.result ? fnRes.result : null;
      if (data && data.ok) {
        return { ok: true, mode: 'cloudbase', channel: 'fn:rg-state-sync' };
      }
    } catch (_err) {
      // 平滑降级直连数据库
    }
  }

  // 通道 2：直连数据库（仅 update progress/analytics/心跳）
  if (typeof app.database !== 'function') {
    return { ok: false, mode: 'error', channel: 'unavailable' };
  }
  try {
    const db = app.database();
    const col = db.collection('rg_academy_state');
    const nowMs = Date.now();
    const studentPatch = {
      studentLastSeenAt: nowMs,
      updatedAt: new Date(nowMs).toISOString()
    };
    if (progress && typeof progress === 'object') studentPatch.progress = progress;
    if (analytics && typeof analytics === 'object') studentPatch.analytics = analytics;
    if (currentStageId) studentPatch.studentLastStage = String(currentStageId);

    const existing = await col.doc(docId).get();
    if (existing && existing.data && existing.data.length > 0) {
      await col.doc(docId).update(studentPatch);
    } else {
      await col.doc(docId).set({
        playAllowed: false,
        gameFrozen: false,
        frozenAt: 0,
        unlockedStages: ['stage1'],
        missionTargetStageIds: ['stage1'],
        settingsUpdatedAt: 0,
        commandSeq: 0,
        ...studentPatch,
        progress: studentPatch.progress || {},
        analytics: studentPatch.analytics || {}
      });
    }
    return { ok: true, mode: 'cloudbase', channel: 'db_direct' };
  } catch (err) {
    return { ok: false, mode: 'error', channel: 'db_direct', error: String((err && err.message) || err) };
  }
}

/**
 * 家长端专用：重置孩子云端学情与进度（不影响家长开关/密码设置）
 */
export async function resetStudentProgressInCloudBase({ settings = {}, progress = {}, analytics = {} }) {
  if (!readLocalEnvConfigured(settings)) {
    return { ok: true, mode: 'local_only', channel: 'local' };
  }
  const app = await ensureCloudBaseApp(settings);
  if (!app) return { ok: false, mode: 'error', channel: 'unavailable' };
  const docId = getFamilyDocId(settings);

  if (typeof app.callFunction === 'function') {
    try {
      const fnRes = await app.callFunction({
        name: 'rg-state-sync',
        data: { action: 'reset_student', docId, progress, analytics }
      });
      const data = fnRes && fnRes.result ? fnRes.result : null;
      if (data && data.ok) {
        return { ok: true, mode: 'cloudbase', channel: 'fn:rg-state-sync' };
      }
    } catch (_err) {}
  }

  if (typeof app.database !== 'function') return { ok: false, mode: 'error', channel: 'unavailable' };
  try {
    const db = app.database();
    const col = db.collection('rg_academy_state');
    const nowIso = new Date().toISOString();
    const existing = await col.doc(docId).get();
    if (existing && existing.data && existing.data.length > 0) {
      await col.doc(docId).update({ progress, analytics, updatedAt: nowIso });
    } else {
      await col.doc(docId).set({ playAllowed: false, gameFrozen: false, progress, analytics, updatedAt: nowIso });
    }
    return { ok: true, mode: 'cloudbase', channel: 'db_direct' };
  } catch (_err) {
    return { ok: false, mode: 'error', channel: 'db_direct' };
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
 * 拉取云端最新家庭文档（优先走管理员云函数 rg-state-sync，降级直连数据库）
 */
export async function pullStateFromCloudBase(settings = {}) {
  if (!readLocalEnvConfigured(settings)) return null;
  const app = await ensureCloudBaseApp(settings);
  if (!app) return null;
  const docId = getFamilyDocId(settings);

  // 通道 1：管理员云函数 rg-state-sync
  if (typeof app.callFunction === 'function') {
    try {
      const fnRes = await app.callFunction({
        name: 'rg-state-sync',
        data: { action: 'pull', docId }
      });
      const data = fnRes && fnRes.result ? fnRes.result : null;
      if (data && data.ok && data.doc && typeof data.doc === 'object') {
        return {
          ...data.doc,
          _syncChannel: 'fn:rg-state-sync',
          _serverTime: Number(data.serverTime || Date.now())
        };
      }
    } catch (_err) {
      // 平滑降级直连数据库
    }
  }

  // 通道 2：直连数据库
  if (typeof app.database !== 'function') return null;
  try {
    const db = app.database();
    const res = await db.collection('rg_academy_state').doc(docId).get();
    if (res && res.data && res.data.length > 0) {
      return { ...res.data[0], _syncChannel: 'db_direct' };
    }
    return null;
  } catch (_err) {
    return null;
  }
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
 * 通过 CloudBase 后端云函数（rg-xunfei-auth）获取有时效性的讯飞 ISE WSS 预签名地址
 * - XUNFEI_API_SECRET 始终保存在服务器端环境变量，永不暴露到前端浏览器或公开 GitHub
 * @returns {Promise<{ ok: boolean, appId: string, wssUrl: string, source: string, reason?: string }>}
 */
export async function fetchXunfeiCloudAuth(settings = {}) {
  // 通道 1：CloudBase JS SDK 原生调用云函数 rg-xunfei-auth
  const app = await ensureCloudBaseApp(settings);
  if (app && typeof app.callFunction === 'function') {
    try {
      const res = await app.callFunction({
        name: 'rg-xunfei-auth',
        data: { action: 'sign' }
      });
      const data = res && res.result ? res.result : null;
      if (data && data.ok && data.wssUrl && data.appId) {
        return {
          ok: true,
          appId: String(data.appId),
          wssUrl: String(data.wssUrl),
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
        body: JSON.stringify({ action: 'sign' }),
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
            source: 'cloudbase_http:xunfei-auth'
          };
        }
      }
    } catch (_err) {
      clearTimeout(timer);
    }
  }

  return { ok: false, appId: '', wssUrl: '', source: 'unavailable' };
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
