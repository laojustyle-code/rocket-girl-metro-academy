'use strict';

/**
 * CloudBase 云函数：rg-ocr-proxy (v30 向后兼容升级版)
 * 用途：
 *   1) 单字模式（默认 mode !== 'passage'，100% 兼容旧调用）：识别单个手写汉字，返回 { ok, recognized, candidates, pass, reason, source }
 *   2) 整段写话模式（mode === 'passage'）：识别写字本上的一整句或整段看图写话/小作文，返回 { ok, mode: 'passage', text, recognized, source }
 *
 * 上游调用策略：
 *   - 第一优先：DeepSeek 官方 POST ${rawBase}/v1/tools/ocr (multipart/form-data)
 *   - 第二降级：兼容 OpenAI Vision 的 POST ${rawBase}/chat/completions
 *
 * 安全性：OCR_API_KEY 始终保存在 CloudBase 服务端环境变量中，永不暴露给前端或 GitHub。
 */

const https = require('https');
const http = require('http');

const MAX_IMAGE_DATA_URL_LEN = 2_400_000; // 约 2.4MB Base64，兼容横拍写话本照片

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

function decodeDataUrl(dataUrl) {
  const m = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(String(dataUrl || ''));
  if (!m) return null;
  const mime = m[1].toLowerCase();
  const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
  const buffer = Buffer.from(m[2], 'base64');
  return { mime, ext, buffer };
}

function buildMultipartBody(fileInfo, purpose = 'text_recognition') {
  const boundary = `----RgOcrBoundary${Date.now().toString(16)}${Math.random().toString(16).slice(2, 8)}`;
  const safePurpose = String(purpose || 'text_recognition').trim() || 'text_recognition';
  const purposePart = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="purpose"\r\n\r\n` +
      `${safePurpose}\r\n`,
    'utf8'
  );
  const fileHeader = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="file"; filename="handwriting.${fileInfo.ext}"\r\n` +
      `Content-Type: ${fileInfo.mime}\r\n\r\n`,
    'utf8'
  );
  const footer = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    body: Buffer.concat([purposePart, fileHeader, fileInfo.buffer, footer])
  };
}

function postRaw(urlStr, headers, bodyBuffer, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(urlStr);
    const isHttps = parsed.protocol === 'https:';
    const transport = isHttps ? https : http;

    const req = transport.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || (isHttps ? 443 : 80),
        path: `${parsed.pathname}${parsed.search}`,
        method: 'POST',
        headers: {
          'Content-Length': bodyBuffer.length,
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
    req.write(bodyBuffer);
    req.end();
  });
}

function postJson(urlStr, headers, bodyObj, timeoutMs = 15000) {
  const buf = Buffer.from(JSON.stringify(bodyObj), 'utf8');
  return postRaw(urlStr, { 'Content-Type': 'application/json', ...headers }, buf, timeoutMs);
}

function cleanOcrText(raw, isPassage, maxChars = 600) {
  let s = String(raw || '');
  // 去除 DeepSeek OCR / 版式标签与坐标噪声
  s = s.replace(/<\|ref\|>[\s\S]*?<\|\/ref\|>/g, '');
  s = s.replace(/<\|det\|>[\s\S]*?<\|\/det\|>/g, '');
  s = s.replace(/<\|[^>]+?\|>/g, '');
  s = s.replace(/<[^>]+>/g, '');
  s = s.replace(/```[a-zA-Z]*\n?/g, '').replace(/```/g, '');
  s = s.replace(/^\s*#{1,6}\s+/gm, '');
  s = s.replace(/\r\n/g, '\n');

  if (isPassage) {
    // 保留汉字、英文、数字、常见中文标点与自然换行
    s = s.replace(/[^\u4e00-\u9fa5a-zA-Z0-9，。！？；：“”‘’、（）《》—…,.\-!?'"\s]/g, '');
    s = s
      .split('\n')
      .map((line) => line.replace(/[ \t]+/g, ' ').trim())
      .filter(Boolean)
      .join('\n')
      .trim();
    const limit = Math.max(40, Math.min(1200, Number(maxChars) || 600));
    return s.slice(0, limit);
  }

  // 单字模式：提取中文字符序列
  const hanziOnly = s.match(/[\u4e00-\u9fa5]/g);
  return hanziOnly ? hanziOnly.join('') : s.replace(/\s+/g, '').trim();
}

function extractTextFromToolsOcrResponse(rawRespText) {
  let data = null;
  try {
    data = JSON.parse(rawRespText);
  } catch (_e) {
    return String(rawRespText || '');
  }
  if (!data || typeof data !== 'object') return '';
  if (typeof data.text === 'string' && data.text.trim()) return data.text;
  if (typeof data.content === 'string' && data.content.trim()) return data.content;
  if (typeof data.markdown === 'string' && data.markdown.trim()) return data.markdown;
  if (typeof data.result === 'string' && data.result.trim()) return data.result;
  if (data.data && typeof data.data === 'object') {
    if (typeof data.data.text === 'string') return data.data.text;
    if (typeof data.data.content === 'string') return data.data.content;
    if (typeof data.data.markdown === 'string') return data.data.markdown;
  }
  if (Array.isArray(data.pages)) {
    return data.pages.map((p) => (p && (p.text || p.markdown || p.content)) || '').join('\n');
  }
  return '';
}

function evaluateCharMatch(cleanedHanzi, expectedChar) {
  const chars = Array.from(cleanedHanzi || '');
  const uniq = [];
  for (const ch of chars) {
    if (!uniq.includes(ch)) uniq.push(ch);
  }
  const recognized = uniq[0] || '';
  const candidates = uniq.slice(0, 3);
  const pass = Boolean(expectedChar && (cleanedHanzi.includes(expectedChar) || candidates.includes(expectedChar)));
  return { recognized, candidates, pass };
}

exports.__test = { cleanOcrText, buildMultipartBody, decodeDataUrl, evaluateCharMatch, extractTextFromToolsOcrResponse };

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
  const rawMode = String(body.mode || 'char').trim().toLowerCase();
  const baseUrl = rawBase.startsWith('http') ? rawBase : `https://${rawBase}`;

  // --------------------------------------------------------------------------
  // 模式 0（v39 新增，向后兼容）：学习辅导者温柔启发对话（复用 OCR_API_KEY 调 DeepSeek）
  // --------------------------------------------------------------------------
  if (rawMode === 'tutor_chat') {
    const rawMsgs = Array.isArray(body.messages) ? body.messages : [];
    const safeMsgs = rawMsgs
      .filter((m) => m && typeof m === 'object' && typeof m.content === 'string' && m.content.trim())
      .slice(-12)
      .map((m) => ({
        role: m.role === 'system' || m.role === 'assistant' ? m.role : 'user',
        content: String(m.content).slice(0, 1200)
      }));
    if (safeMsgs.length === 0) {
      return formatResponse(event, 400, { ok: false, mode: 'tutor_chat', reason: 'Empty messages' });
    }
    const chatUrl = baseUrl.endsWith('/v1') ? `${baseUrl}/chat/completions` : `${baseUrl}/chat/completions`;
    const chatModel = (process.env.DEEPSEEK_CHAT_MODEL || 'deepseek-chat').trim();
    const maxTokens = Math.max(80, Math.min(360, Number(body.maxTokens) || 260));
    try {
      const resp = await postJson(
        chatUrl,
        { Authorization: `Bearer ${apiKey}` },
        { model: chatModel, temperature: 0.65, max_tokens: maxTokens, messages: safeMsgs }
      );
      if (resp.status < 200 || resp.status >= 300) {
        return formatResponse(event, 200, {
          ok: false,
          mode: 'tutor_chat',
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
        return formatResponse(event, 200, { ok: false, mode: 'tutor_chat', reason: 'Empty tutor content' });
      }
      return formatResponse(event, 200, {
        ok: true,
        mode: 'tutor_chat',
        text: rawContent,
        source: `cloudbase_deepseek:${chatModel}`
      });
    } catch (err) {
      return formatResponse(event, 200, {
        ok: false,
        mode: 'tutor_chat',
        reason: err && err.message ? err.message : 'Tutor chat proxy failed'
      });
    }
  }

  const mode = rawMode === 'passage' ? 'passage' : 'char';
  const imageDataUrl = String(body.imageDataUrl || '');
  const expectedChar = String(body.expectedChar || '').trim().slice(0, 4);
  const expectedWord = String(body.expectedWord || '').trim().slice(0, 20);
  const maxChars = Math.max(40, Math.min(1200, Number(body.maxChars) || 600));

  if (!imageDataUrl.startsWith('data:image/') || imageDataUrl.length > MAX_IMAGE_DATA_URL_LEN) {
    return formatResponse(event, 400, {
      ok: false,
      reason: 'Invalid or oversized imageDataUrl'
    });
  }
  if (mode === 'char' && !expectedChar) {
    return formatResponse(event, 400, {
      ok: false,
      reason: 'Missing expectedChar for char OCR mode'
    });
  }

  // --------------------------------------------------------------------------
  // 通道 1（首选）：DeepSeek 官方 /v1/tools/ocr multipart 接口
  // --------------------------------------------------------------------------
  const fileInfo = decodeDataUrl(imageDataUrl);
  if (fileInfo && fileInfo.buffer.length > 0) {
    const ocrUrl = baseUrl.endsWith('/v1') ? `${baseUrl}/tools/ocr` : `${baseUrl}/v1/tools/ocr`;
    try {
      const ocrPurpose = (process.env.OCR_PURPOSE || 'text_recognition').trim();
      const mp = buildMultipartBody(fileInfo, ocrPurpose);
      const resp = await postRaw(
        ocrUrl,
        {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': mp.contentType
        },
        mp.body
      );
      if (resp.status >= 200 && resp.status < 300) {
        const rawText = extractTextFromToolsOcrResponse(resp.text);
        const cleaned = cleanOcrText(rawText, mode === 'passage', maxChars);
        if (cleaned) {
          if (mode === 'passage') {
            return formatResponse(event, 200, {
              ok: true,
              mode: 'passage',
              text: cleaned,
              recognized: cleaned,
              source: 'cloudbase_ocr:deepseek-ocr-tools'
            });
          }
          const matched = evaluateCharMatch(cleaned, expectedChar);
          return formatResponse(event, 200, {
            ok: true,
            mode: 'char',
            recognized: matched.recognized,
            candidates: matched.candidates,
            pass: matched.pass,
            reason: matched.pass
              ? `云端 DeepSeek OCR 认出“${expectedChar}”啦，写得真不错！`
              : `云端识别更像“${matched.recognized || '别的字'}”，对照字形再写一遍试试！`,
            source: 'cloudbase_ocr:deepseek-ocr-tools'
          });
        }
      }
    } catch (_toolsErr) {
      // 自动降级尝试通道 2（Vision Chat Completions）
    }
  }

  // --------------------------------------------------------------------------
  // 通道 2（兼容降级）：OpenAI Vision 兼容 /chat/completions
  // --------------------------------------------------------------------------
  const chatUrl = `${baseUrl}/chat/completions`;
  const reqBody =
    mode === 'passage'
      ? {
          model,
          temperature: 0.1,
          max_tokens: 680,
          messages: [
            {
              role: 'system',
              content:
                '你是小学二年级中文手写作文OCR转写助手。请严格按原文顺序、尽量准确地转写图片中纸本上小朋友手写的所有中文句子和标点符号，保留自然换行，不要润色改写，不要添加任何解释或前缀。'
            },
            {
              role: 'user',
              content: [
                { type: 'text', text: '请原样转写图中孩子手写的句子或看图写话全文。' },
                { type: 'image_url', image_url: { url: imageDataUrl } }
              ]
            }
          ]
        }
      : {
          model,
          temperature: 0.1,
          max_tokens: 180,
          messages: [
            {
              role: 'system',
              content:
                '你是小学二年级中文手写体OCR识别与宽容评判老师。小朋友手写允许偏歪、大小不均或轻度连笔。请识别图片中的单个手写汉字，给出最可能的3个候选汉字，并宽容判断是否写出了目标汉字（只要目标字在3个候选中，或主要偏旁结构正确仅不够工整，就判pass为true）。只返回严格JSON：{"recognized":"字","candidates":["字1","字2","字3"],"pass":true,"reason":"不超过26字的儿童温柔评语"}'
            },
            {
              role: 'user',
              content: [
                {
                  type: 'text',
                  text: `目标汉字：“${expectedChar}”（组词：${expectedWord}）。请识别图中二年级小朋友的手写字，按儿童容错标准返回JSON。`
                },
                { type: 'image_url', image_url: { url: imageDataUrl } }
              ]
            }
          ]
        };

  try {
    const resp = await postJson(chatUrl, { Authorization: `Bearer ${apiKey}` }, reqBody);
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

    if (mode === 'passage') {
      const cleaned = cleanOcrText(rawContent, true, maxChars);
      return formatResponse(event, 200, {
        ok: Boolean(cleaned),
        mode: 'passage',
        text: cleaned,
        recognized: cleaned,
        source: `cloudbase_ocr:${model}`
      });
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
      const cleaned = cleanOcrText(rawContent, false);
      const matched = evaluateCharMatch(cleaned, expectedChar);
      return formatResponse(event, 200, {
        ok: true,
        mode: 'char',
        source: `cloudbase_ocr:${model}`,
        recognized: matched.recognized,
        candidates: matched.candidates,
        pass: matched.pass,
        reason: matched.pass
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
      mode: 'char',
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
