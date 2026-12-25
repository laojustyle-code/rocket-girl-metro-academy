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
  const app = cloudbase.init({ env: cloudbase.SYMBOL_CURRENT_ENV });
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
  } catch (_err) {
    return null;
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
      if (existing) {
        await col.doc(docId).update(updateData);
      } else {
        await col.doc(docId).set({
          ...updateData,
          progress: {},
          analytics: {}
        });
      }
      return formatResponse(event, 200, {
        ok: true,
        action,
        docId,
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
      if (existing) {
        await col.doc(docId).update(updateData);
      } else {
        await col.doc(docId).set({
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
      }
      return formatResponse(event, 200, {
        ok: true,
        action,
        docId,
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
      if (existing) {
        await col.doc(docId).update(resetData);
      } else {
        await col.doc(docId).set({
          playAllowed: false,
          gameFrozen: false,
          commandSeq: 0,
          settingsUpdatedAt: nowMs,
          ...resetData
        });
      }
      return formatResponse(event, 200, {
        ok: true,
        action,
        docId,
        serverTime: nowMs,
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
