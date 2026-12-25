// ============================================================================
// cloudbase-bridge.js — 腾讯云开发 CloudBase AI+（资源点免 Key 多模型）与
// 云数据库跨设备同步适配层（本地开发自动静默降级，部署至 WorkBuddy 后即刻生效）
// ============================================================================

let cbAppInstance = null;
let cbAuthReady = false;

/**
 * 尝试初始化 CloudBase SDK（当部署到 WorkBuddy / CloudBase 并引入 @cloudbase/js-sdk 时自动启用）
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
      if (!auth.hasLoginState() && auth.signInAnonymously) {
        await auth.signInAnonymously();
      }
      cbAuthReady = true;
    }
    return cbAppInstance;
  } catch (_err) {
    return null;
  }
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
 * 将做题进度、学情记录与关卡开关同步至 CloudBase 云数据库，返回详细结果供家长端展示实时回执
 * @returns {Promise<{ ok: boolean, mode: 'cloudbase' | 'local_only' | 'error', error: string }>}
 */
export async function syncStateToCloudBaseDetailed({ settings, progress, analytics }) {
  const envId = (settings?.cloudbaseEnvId || window.__CLOUDBASE_ENV_ID__ || '').trim();
  if (!envId || typeof window.cloudbase === 'undefined') {
    return { ok: true, mode: 'local_only', error: '' };
  }
  const app = await ensureCloudBaseApp(settings);
  if (!app || typeof app.database !== 'function') {
    return { ok: false, mode: 'error', error: 'CloudBase 连接未就绪，请检查网络后重试' };
  }
  try {
    const db = app.database();
    const docId = (settings.cloudbaseFamilyId || 'default_family').trim();
    const payload = {
      updatedAt: new Date().toISOString(),
      settingsUpdatedAt: Number(settings.settingsUpdatedAt || Date.now()),
      unlockedStages: settings.unlockedStages || [],
      parentPin: settings.parentPin || '9805',
      minigameTrigger: settings.minigameTrigger || 'mid_and_boss',
      cinemaSkipRule: settings.cinemaSkipRule || 'after_45s',
      fitnessBreakMode: settings.fitnessBreakMode || 'every_room',
      fitnessDurationSec: Number(settings.fitnessDurationSec || 18),
      fitnessEnabledIds: Array.isArray(settings.fitnessEnabledIds)
        ? settings.fitnessEnabledIds
        : [
            'dance_knee_lock',
            'dance_squat_clap',
            'dance_side_balance',
            'dance_palm_lock',
            'badminton_spin',
            'badminton_lift',
            'long_jump',
            'sit_ups',
            'rocket_jacks_eye'
          ],
      playAllowed: Boolean(settings.playAllowed),
      gameFrozen: Boolean(settings.gameFrozen),
      frozenAt: Number(settings.frozenAt || 0),
      frozenNote: String(settings.frozenNote || ''),
      replayApprovedStageId: String(settings.replayApprovedStageId || ''),
      missionAuthToken: String(settings.missionAuthToken || ''),
      missionOrderNote: String(settings.missionOrderNote || ''),
      missionDurationMin: Number(settings.missionDurationMin || 0),
      missionGrantedAt: Number(settings.missionGrantedAt || 0),
      missionTargetStageIds: Array.isArray(settings.missionTargetStageIds)
        ? settings.missionTargetStageIds
        : settings.unlockedStages || [],
      progress,
      analytics
    };
    const col = db.collection('rg_academy_state');
    const existing = await col.doc(docId).get();
    if (existing && existing.data && existing.data.length > 0) {
      await col.doc(docId).update(payload);
    } else {
      await col.doc(docId).set(payload);
    }
    return { ok: true, mode: 'cloudbase', error: '' };
  } catch (err) {
    return {
      ok: false,
      mode: 'error',
      error: String((err && err.message) || err || '云端写入失败')
    };
  }
}

/**
 * 兼容旧调用签名：同步至 CloudBase 并返回是否真正写入云端
 */
export async function syncStateToCloudBase({ settings, progress, analytics }) {
  const res = await syncStateToCloudBaseDetailed({ settings, progress, analytics });
  return Boolean(res.ok && res.mode === 'cloudbase');
}

export async function pullStateFromCloudBase(settings) {
  const app = await ensureCloudBaseApp(settings);
  if (!app || typeof app.database !== 'function') return null;
  try {
    const db = app.database();
    const docId = (settings.cloudbaseFamilyId || 'default_family').trim();
    const res = await db.collection('rg_academy_state').doc(docId).get();
    if (res && res.data && res.data.length > 0) {
      return res.data[0];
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
