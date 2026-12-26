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
  'fitnessEnabledIds'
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
      return formatResponse(event, 200, {
        ok: true,
        docId,
        doc: existing,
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
      const updateData = {
        studentLastSeenAt: nowMs,
        updatedAt: nowIso
      };
      if (input.progress && typeof input.progress === 'object') {
        updateData.progress = input.progress;
      }
      if (input.analytics && typeof input.analytics === 'object') {
        updateData.analytics = input.analytics;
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
        ...updateData,
        progress: updateData.progress || {},
        analytics: updateData.analytics || {}
      });
      return formatResponse(event, 200, {
        ok: true,
        action,
        docId,
        writeMode,
        serverTime: nowMs,
        commandSeq: Number((existing && existing.commandSeq) || 0),
        source: 'cloudbase_fn:rg-state-sync'
      });
    }

    if (action === 'reset_student') {
      const resetData = {
        progress: input.progress && typeof input.progress === 'object' ? input.progress : {},
        analytics: input.analytics && typeof input.analytics === 'object' ? input.analytics : {},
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
