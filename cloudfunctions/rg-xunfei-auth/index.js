'use strict';

/**
 * CloudBase 云函数：rg-xunfei-auth
 * 用途：在服务器端使用环境变量为讯飞语音评测 (ISE) 签发有时效性的 WSS 连接地址
 * 安全性：XUNFEI_API_SECRET 始终留在 CloudBase 服务端环境变量中，永不暴露给前端浏览器或 GitHub
 *
 * 需在 CloudBase 控制台 -> 云函数 -> rg-xunfei-auth -> 环境变量 中配置：
 *   - XUNFEI_APP_ID
 *   - XUNFEI_API_KEY
 *   - XUNFEI_API_SECRET
 */

const crypto = require('crypto');

const ISE_HOST = 'ise-api.xfyun.cn';
const ISE_PATH = '/v2/open-ise';
const IAT_HOST = 'iat-api.xfyun.cn';
const IAT_PATH = '/v2/iat';

function isHttpTrigger(event) {
  return Boolean(event && (event.httpMethod || (event.requestContext && event.requestContext.http)));
}

function parseEventInput(event) {
  if (!event) return {};
  if (typeof event.body === 'string') {
    try {
      return { ...(event.queryStringParameters || {}), ...JSON.parse(event.body) };
    } catch (_e) {
      return { ...(event.queryStringParameters || {}) };
    }
  }
  if (event.body && typeof event.body === 'object') {
    return { ...(event.queryStringParameters || {}), ...event.body };
  }
  return { ...(event.queryStringParameters || {}), ...event };
}

function formatResponse(event, statusCode, bodyObj) {
  if (!isHttpTrigger(event)) {
    return bodyObj;
  }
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

function buildXunfeiSignedWssUrl(apiKey, apiSecret, host = ISE_HOST, path = ISE_PATH) {
  const dateStr = new Date().toUTCString();
  const signatureOrigin = `host: ${host}\ndate: ${dateStr}\nGET ${path} HTTP/1.1`;
  const signature = crypto
    .createHmac('sha256', apiSecret)
    .update(signatureOrigin)
    .digest('base64');

  const authOrigin =
    `api_key="${apiKey}", algorithm="hmac-sha256", headers="host date request-line", signature="${signature}"`;
  const authorization = Buffer.from(authOrigin, 'utf8').toString('base64');

  const params = new URLSearchParams({
    authorization,
    date: dateStr,
    host
  });

  return `wss://${host}${path}?${params.toString()}`;
}

exports.main = async (event) => {
  if (isHttpTrigger(event) && String(event.httpMethod).toUpperCase() === 'OPTIONS') {
    return formatResponse(event, 204, { ok: true });
  }

  const appId = (process.env.XUNFEI_APP_ID || '').trim();
  const apiKey = (process.env.XUNFEI_API_KEY || '').trim();
  const apiSecret = (process.env.XUNFEI_API_SECRET || '').trim();

  if (!appId || !apiKey || !apiSecret) {
    return formatResponse(event, 200, {
      ok: false,
      reason: 'Server env XUNFEI_APP_ID / XUNFEI_API_KEY / XUNFEI_API_SECRET not configured'
    });
  }

  const input = parseEventInput(event);
  const action = String(input.action || '').trim().toLowerCase();
  const service = String(input.service || '').trim().toLowerCase();
  const isIat = action === 'sign_iat' || service === 'iat';
  const targetHost = isIat ? IAT_HOST : ISE_HOST;
  const targetPath = isIat ? IAT_PATH : ISE_PATH;
  const targetService = isIat ? 'iat' : 'ise';

  try {
    const wssUrl = buildXunfeiSignedWssUrl(apiKey, apiSecret, targetHost, targetPath);
    return formatResponse(event, 200, {
      ok: true,
      appId,
      wssUrl,
      service: targetService,
      issuedAt: new Date().toISOString()
    });
  } catch (err) {
    return formatResponse(event, 500, {
      ok: false,
      reason: err && err.message ? err.message : 'Sign failed'
    });
  }
};
