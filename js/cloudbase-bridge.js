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
 * 可选：将做题进度、学情记录与关卡开关同步至 CloudBase 云数据库（供孩子平板 ↔ 家人手机跨设备共享）
 */
export async function syncStateToCloudBase({ settings, progress, analytics }) {
  const app = await ensureCloudBaseApp(settings);
  if (!app || typeof app.database !== 'function') return false;
  try {
    const db = app.database();
    const docId = (settings.cloudbaseFamilyId || 'default_family').trim();
    const payload = {
      updatedAt: new Date().toISOString(),
      unlockedStages: settings.unlockedStages || [],
      parentPin: settings.parentPin || '9805',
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
    return true;
  } catch (_err) {
    return false;
  }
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

export function getCloudBaseStatusText(settings = {}) {
  const envId = (settings.cloudbaseEnvId || window.__CLOUDBASE_ENV_ID__ || '').trim();
  const endpoint = (settings.cloudbaseAiEndpoint || '').trim();
  const model = (settings.cloudbaseAiModel || 'hy4-flash').trim();
  if (envId && typeof window.cloudbase !== 'undefined') {
    return `☁️ 已接入 CloudBase AI+（环境 ${envId} · 模型 ${model} · 扣资源点）`;
  }
  if (endpoint) {
    return `☁️ 已接入 CloudBase 云函数网关（模型 ${model} · 扣资源点）`;
  }
  return '💻 当前为本地运行态（部署至 WorkBuddy / CloudBase 并绑定环境后自动切换资源点 AI）';
}
