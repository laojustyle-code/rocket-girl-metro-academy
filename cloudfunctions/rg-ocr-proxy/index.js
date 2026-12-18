'use strict';

/**
 * CloudBase 云函数：rg-ocr-proxy
 * 用途：在服务器端代理调用 DeepSeek OCR / 兼容 OpenAI Vision 多模态接口识别二年级手写汉字
 * 安全性：OCR_API_KEY 始终留在 CloudBase 服务端环境变量中，永不暴露给前端浏览器或 GitHub
 *
 * 需在 CloudBase 控制台 -> 云函数 -> rg-ocr-proxy -> 环境变量 中配置：
 *   - OCR_API_KEY   （必填，DeepSeek 或兼容 OpenAI Vision 的 API Key）
 *   - OCR_BASE_URL  （可选，默认 https://api.deepseek.com）
 *   - OCR_MODEL     （可选，默认 deepseek-ocr，可按实际平台填 deepseek-vl2 / 视觉模型名）
 */

const https = require('https');
const http = require('http');

const MAX_IMAGE_DATA_URL_LEN = 1_500_000; // 约 1.5MB Base64 上限，防滥用

function isHttpTrigger(event) {
  return Boolean(event && (event.httpMethod || (event.requestContext && event.requestContext.http)));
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
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    },
    body: JSON.stringify(bodyObj)
  };
}

function parsePayload(event) {
  if (!event) return {};
  if (typeof event.body === 'string') {
    try {
      const raw = event.isBase64Encoded
        ? Buffer.from(event.body, 'base64').toString('utf8')
        : event.body;
      return JSON.parse(raw);
    } catch (_e) {
      return {};
    }
  }
  if (event.body && typeof event.body === 'object') {
    return event.body;
  }
  return event;
}

function postJson(urlStr, headers, bodyObj, timeoutMs = 12000) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(urlStr);
    const isHttps = parsed.protocol === 'https:';
    const transport = isHttps ? https : http;
    const payload = Buffer.from(JSON.stringify(bodyObj), 'utf8');

    const req = transport.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || (isHttps ? 443 : 80),
        path: `${parsed.pathname}${parsed.search}`,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': payload.length,
          ...headers
        }
      },
      (res) => {
        const chunks = [];
        res.on('data', (d) => chunks.push(d));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          resolve({ status: res.statusCode || 0, text });
        });
      }
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error('Upstream OCR timeout'));
    });
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

exports.main = async (event) => {
  if (isHttpTrigger(event) && String(event.httpMethod).toUpperCase() === 'OPTIONS') {
    return formatResponse(event, 204, { ok: true });
  }

  const apiKey = (process.env.OCR_API_KEY || process.env.DEEPSEEK_API_KEY || '').trim();
  const rawBase = (process.env.OCR_BASE_URL || 'https://api.deepseek.com').trim().replace(/\/+$/, '');
  const model = (process.env.OCR_MODEL || 'deepseek-ocr').trim();

  if (!apiKey) {
    return formatResponse(event, 200, {
      ok: false,
      reason: 'Server env OCR_API_KEY not configured'
    });
  }

  const body = parsePayload(event);
  const imageDataUrl = String(body.imageDataUrl || '');
  const expectedChar = String(body.expectedChar || '').trim().slice(0, 4);
  const expectedWord = String(body.expectedWord || '').trim().slice(0, 20);

  if (!imageDataUrl.startsWith('data:image/') || imageDataUrl.length > MAX_IMAGE_DATA_URL_LEN || !expectedChar) {
    return formatResponse(event, 400, {
      ok: false,
      reason: 'Invalid imageDataUrl or expectedChar'
    });
  }

  const endpointUrl = rawBase.startsWith('http')
    ? `${rawBase}/chat/completions`
    : `https://${rawBase}/chat/completions`;

  const reqBody = {
    model,
    temperature: 0.1,
    max_tokens: 180,
    messages: [
      {
        role: 'system',
        content:
          '你是小学二年级中文手写体OCR识别与宽容评判老师。小朋友用平板触控笔写字，允许字体偏歪、大小不均、轻度连笔或笔画起止略有偏差。请识别图片中的单个手写汉字，给出最可能的3个候选汉字，并宽容判断是否写出了目标汉字（只要目标字在3个候选中，或主要偏旁结构正确仅不够工整，就判pass为true）。只返回严格JSON：{"recognized":"字","candidates":["字1","字2","字3"],"pass":true,"reason":"不超过26字的儿童温柔评语"}'
      },
      {
        role: 'user',
        content: [
          {
            type: 'text',
            text: `目标汉字：“${expectedChar}”（组词：${expectedWord}）。请识别图中二年级小朋友的手写字，按儿童容错标准返回JSON。`
          },
          {
            type: 'image_url',
            image_url: { url: imageDataUrl }
          }
        ]
      }
    ]
  };

  try {
    const resp = await postJson(endpointUrl, { Authorization: `Bearer ${apiKey}` }, reqBody);
    if (resp.status < 200 || resp.status >= 300) {
      return formatResponse(event, 200, {
        ok: false,
        reason: `Upstream HTTP ${resp.status}`
      });
    }

    const data = JSON.parse(resp.text);
    const rawContent =
      data &&
      data.choices &&
      data.choices[0] &&
      data.choices[0].message &&
      data.choices[0].message.content
        ? String(data.choices[0].message.content).trim()
        : '';

    if (!rawContent) {
      return formatResponse(event, 200, { ok: false, reason: 'Empty OCR content' });
    }

    let parsed = null;
    const match = rawContent.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        parsed = JSON.parse(match[0]);
      } catch (_e) {
        parsed = null;
      }
    }

    if (!parsed) {
      const hit = rawContent.includes(expectedChar);
      return formatResponse(event, 200, {
        ok: true,
        source: `cloudbase_ocr:${model}`,
        recognized: hit ? expectedChar : rawContent.slice(0, 6),
        candidates: hit ? [expectedChar] : [],
        pass: hit,
        reason: hit
          ? `云端 DeepSeek OCR 识别成功：“${expectedChar}”写得真棒！`
          : `云端识别看着不太像“${expectedChar}”，对照字形再写一遍试试！`
      });
    }

    const candidates = Array.isArray(parsed.candidates) ? parsed.candidates.map(String) : [];
    const recognized = String(parsed.recognized || candidates[0] || '');
    const pass =
      Boolean(parsed.pass) ||
      recognized.includes(expectedChar) ||
      candidates.some((c) => c.includes(expectedChar));

    return formatResponse(event, 200, {
      ok: true,
      source: `cloudbase_ocr:${model}`,
      recognized,
      candidates,
      pass,
      reason:
        String(parsed.reason || '').trim() ||
        (pass
          ? `云端识别认出“${expectedChar}”啦，写得很认真！`
          : `云端识别更像“${recognized || '别的字'}”，再对照田字格写一遍吧！`)
    });
  } catch (err) {
    return formatResponse(event, 200, {
      ok: false,
      reason: err && err.message ? err.message : 'OCR proxy request failed'
    });
  }
};
