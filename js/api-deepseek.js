// ============================================================================
// api-deepseek.js — AI 启发提示 / 讲故事点评 / 学情诊断 / DeepSeek OCR 识别
// 优先级：CloudBase AI+（部署在 WorkBuddy 上直扣资源点、免 API Key）→ 可选外部 API → 本地引擎
// ============================================================================

import { callCloudBaseTextAI, callCloudBaseOcrProxy } from './cloudbase-bridge.js?v=v14';

export async function fetchHeuristicHint({ quest, wrongAnswer, settings }) {
  const fallback =
    (quest && quest.local_hint) ||
    'Keep going! 先仔细读清题目要求，一步一步检查关键条件哦！';

  const questionSummary = [
    quest.title || '',
    quest.promptEn || '',
    quest.promptCn || quest.storyPrompt || quest.storyCn || quest.expression || quest.questionText || ''
  ]
    .filter(Boolean)
    .join(' | ');

  const sysPrompt =
    '你是Rocket Girl超英小学二年级辅导助手。请针对孩子的错题给出不超过40字的启发式引导：必须以简短英文鼓励开头（如You got this!），接中文关键解题思路，绝对不能直接说出最终答案。';
  const usrPrompt = `二年级题目：${questionSummary}\n孩子刚才的错误尝试：${wrongAnswer || '答错了3次'}\n请给出40字以内的启发提示：`;

  // 1. 优先走 CloudBase AI+（扣资源点，家人免配置 API Key）
  const cbRes = await callCloudBaseTextAI({
    systemPrompt: sysPrompt,
    userPrompt: usrPrompt,
    settings,
    maxTokens: 80
  });
  if (cbRes.ok && cbRes.text) {
    return { text: cbRes.text.slice(0, 48), source: cbRes.source };
  }

  // 2. 备用：家长配置的自定义 OpenAI 兼容接口（如 DeepSeek）
  const apiKey = settings && settings.dsApiKey ? settings.dsApiKey.trim() : '';
  if (!apiKey || window.__CANVAS_PREVIEW__) {
    return { text: fallback, source: 'local' };
  }

  const rawBase = ((settings && settings.dsBaseUrl) || 'https://api.deepseek.com').replace(/\/+$/, '');
  const endpointUrl = rawBase.startsWith('http')
    ? `${rawBase}/chat/completions`
    : `https://${rawBase}/chat/completions`;
  const model = (settings && settings.dsModel) || 'deepseek-chat';

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 5500);

  try {
    const response = await fetch(endpointUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        temperature: 0.4,
        max_tokens: 80,
        messages: [
          { role: 'system', content: sysPrompt },
          { role: 'user', content: usrPrompt }
        ]
      }),
      signal: controller.signal
    });
    clearTimeout(timer);

    if (!response.ok) {
      return { text: fallback, source: 'local_fallback' };
    }
    const data = await response.json();
    const content =
      data &&
      data.choices &&
      data.choices[0] &&
      data.choices[0].message &&
      data.choices[0].message.content
        ? data.choices[0].message.content.trim()
        : '';

    if (!content) return { text: fallback, source: 'local_fallback' };
    return { text: content.slice(0, 48), source: 'deepseek' };
  } catch (_err) {
    clearTimeout(timer);
    return { text: fallback, source: 'local_fallback' };
  }
}

/**
 * DeepSeek OCR / 兼容 OpenAI Vision 多模态接口手写汉字识别（带二年级儿童高容错判定）
 * - 支持独立配置 dsOcrApiKey / dsOcrBaseUrl / dsOcrModel，留空自动复用 dsApiKey / dsBaseUrl / dsModel
 * - 容错规则：Top-3 候选命中目标字，或模型判定结构基本正确仅略有歪斜连笔即算通过
 * - 未配置密钥或接口不支持 image_url 时，自动降级为本地笔迹覆盖率+笔画数容错评估，绝不卡死
 */
export async function recognizeHandwritingWithDeepSeek({
  imageDataUrl,
  expectedChar,
  expectedWord = '',
  strokeCount = 0,
  inkRatio = 0,
  settings = {}
}) {
  const apiKey = (settings.dsOcrApiKey || settings.dsApiKey || '').trim();
  const rawBase = (settings.dsOcrBaseUrl || settings.dsBaseUrl || 'https://api.deepseek.com').replace(/\/+$/, '');
  const endpointUrl = rawBase.startsWith('http')
    ? `${rawBase}/chat/completions`
    : `https://${rawBase}/chat/completions`;
  const model = (settings.dsOcrModel || settings.dsModel || 'deepseek-chat').trim();

  // 基础笔迹有效性检查（防完全空白交卷）
  if (strokeCount < 1 || inkRatio < 0.004) {
    return {
      ok: false,
      source: 'empty_check',
      recognized: '',
      candidates: [],
      message: `田字格还是空的呢，请先用触控笔写出“${expectedChar}”字吧！`
    };
  }

  // 本地高容错降级评估（当无 Key 或当前模型不支持图片输入时启用）
  const localTolerantFallback = (notePrefix = '') => {
    const minStrokes = expectedChar.length > 0 ? Math.min(3, Math.max(2, strokeCount)) : 2;
    const looksWritten = strokeCount >= minStrokes && inkRatio >= 0.012;
    if (looksWritten) {
      return {
        ok: true,
        source: 'local_tolerance',
        recognized: expectedChar,
        candidates: [expectedChar],
        message: `${notePrefix}笔迹工整有力！“${expectedChar}”（${expectedWord}）手写容错通关！`
      };
    }
    return {
      ok: false,
      source: 'local_tolerance',
      recognized: '',
      candidates: [],
      message: `${notePrefix}笔画好像还没写完整哦，再补齐“${expectedChar}”字的笔画试试吧！`
    };
  };

  if (window.__CANVAS_PREVIEW__) {
    return localTolerantFallback('本地手写识别：');
  }

  // 1. 优先走 CloudBase 云函数代理（rg-ocr-proxy，密钥严格存在云端环境变量）
  const cloudOcr = await callCloudBaseOcrProxy({
    imageDataUrl,
    expectedChar,
    expectedWord,
    settings
  });
  if (cloudOcr && cloudOcr.invoked) {
    const candidates = Array.isArray(cloudOcr.candidates) ? cloudOcr.candidates : [];
    const recognized = cloudOcr.recognized || candidates[0] || '';
    const pass =
      Boolean(cloudOcr.pass) ||
      recognized.includes(expectedChar) ||
      candidates.some((c) => c.includes(expectedChar));
    const reason =
      cloudOcr.reason ||
      (pass
        ? `云端 DeepSeek OCR 认出“${expectedChar}”啦，写得真不错！`
        : `云端识别更像“${recognized || '别的字'}”，对照字形再写一遍哦！`);
    return {
      ok: pass,
      source: cloudOcr.source || 'cloudbase_ocr',
      recognized,
      candidates,
      message: reason
    };
  }

  // 2. 备用：家长本地配置的 DeepSeek OCR 密钥直连
  if (!apiKey) {
    return localTolerantFallback('本地手写识别：');
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 9000);

  try {
    const response = await fetch(endpointUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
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
      }),
      signal: controller.signal
    });
    clearTimeout(timer);

    if (!response.ok) {
      return localTolerantFallback('OCR 接口暂不支持识图，已启用本地容错：');
    }

    const data = await response.json();
    const rawContent =
      data &&
      data.choices &&
      data.choices[0] &&
      data.choices[0].message &&
      data.choices[0].message.content
        ? data.choices[0].message.content.trim()
        : '';

    if (!rawContent) {
      return localTolerantFallback('OCR 暂未返回结果，已启用本地容错：');
    }

    // 兼容提取 JSON 块
    let parsed = null;
    const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        parsed = JSON.parse(jsonMatch[0]);
      } catch (_e) {
        parsed = null;
      }
    }

    if (!parsed) {
      // 纯文本兜底：如果返回文本直接包含目标字即判容错通过
      const hitInText = rawContent.includes(expectedChar);
      return {
        ok: hitInText,
        source: 'deepseek_ocr',
        recognized: hitInText ? expectedChar : rawContent.slice(0, 6),
        candidates: hitInText ? [expectedChar] : [],
        message: hitInText
          ? `DeepSeek OCR 识别成功：“${expectedChar}”写得真棒！`
          : `DeepSeek OCR 看着不太像“${expectedChar}”，对照字形再写一遍试试！`
      };
    }

    const recognized = String(parsed.recognized || '').trim();
    const candidates = Array.isArray(parsed.candidates)
      ? parsed.candidates.map((x) => String(x || '').trim()).filter(Boolean)
      : [];
    const reason = String(parsed.reason || '').trim();

    // 双重儿童容错：模型判 pass=true，或识别主字/Top-3 候选中包含目标字，均判定过关！
    const top3Hit =
      recognized.includes(expectedChar) || candidates.some((c) => c.includes(expectedChar));
    const passed = Boolean(parsed.pass) || top3Hit;

    return {
      ok: passed,
      source: 'deepseek_ocr',
      recognized: recognized || (candidates[0] || ''),
      candidates,
      message: passed
        ? `DeepSeek OCR 识别通过（识别为“${recognized || expectedChar}”）！${reason || '字形清晰，继续加油！'}`
        : `DeepSeek OCR 识别为“${recognized || '？'}”${candidates.length ? `（候选：${candidates.join('/')}）` : ''}。${reason || `再对照“${expectedChar}”的偏旁写一遍吧！`}`
    };
  } catch (_err) {
    clearTimeout(timer);
    return localTolerantFallback('OCR 网络繁忙，已切换本地容错：');
  }
}

/**
 * 看图讲故事 AI 温柔夸奖点评（有 DeepSeek Key 时在线点评，无 Key 时秒出定制表扬）
 */
export async function praiseStoryWithDeepSeek({ title, summarySentence, pickedWords = [], durationSec = 4, settings = {} }) {
  const localPraise = `太棒啦小主播！你把《${title}》讲得有条理又生动${
    pickedWords.length ? `，还用上了“${pickedWords.join('、')}”这些好词` : ''
  }，坚持讲了 ${durationSec} 秒，超英表达力 +100！`;

  const sysPrompt =
    '你是温柔热情的小学二年级语文看图说话老师。请用不超过45个字夸奖刚讲完故事的小朋友（肯定他观察到的四要素和用到的好词），并附一句超简单的小鼓励。';
  const usrPrompt = `故事主题：《${title}》\n孩子梳理的故事主干：${summarySentence}\n孩子选用的好词：${pickedWords.join('、')}\n朗读讲述时长：${durationSec}秒`;

  const cbRes = await callCloudBaseTextAI({
    systemPrompt: sysPrompt,
    userPrompt: usrPrompt,
    settings,
    maxTokens: 90
  });
  if (cbRes.ok && cbRes.text) {
    return { text: cbRes.text.slice(0, 68), source: cbRes.source };
  }

  const apiKey = settings && settings.dsApiKey ? settings.dsApiKey.trim() : '';
  if (!apiKey || window.__CANVAS_PREVIEW__) {
    return { text: localPraise, source: 'local' };
  }

  const rawBase = ((settings && settings.dsBaseUrl) || 'https://api.deepseek.com').replace(/\/+$/, '');
  const endpointUrl = rawBase.startsWith('http')
    ? `${rawBase}/chat/completions`
    : `https://${rawBase}/chat/completions`;
  const model = (settings && settings.dsModel) || 'deepseek-chat';

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 5000);

  try {
    const resp = await fetch(endpointUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        temperature: 0.6,
        max_tokens: 90,
        messages: [
          {
            role: 'system',
            content:
              '你是温柔热情的小学二年级语文看图说话老师。请用不超过45个字夸奖刚讲完故事的小朋友（肯定他观察到的四要素和用到的好词），并附一句超简单的小鼓励。'
          },
          {
            role: 'user',
            content: `故事主题：《${title}》\n孩子梳理的故事主干：${summarySentence}\n孩子选用的好词：${pickedWords.join('、')}\n朗读讲述时长：${durationSec}秒`
          }
        ]
      }),
      signal: controller.signal
    });
    clearTimeout(timer);
    if (!resp.ok) return { text: localPraise, source: 'local_fallback' };
    const data = await resp.json();
    const txt = data?.choices?.[0]?.message?.content?.trim();
    return { text: txt ? txt.slice(0, 68) : localPraise, source: txt ? 'deepseek' : 'local_fallback' };
  } catch (_err) {
    clearTimeout(timer);
    return { text: localPraise, source: 'local_fallback' };
  }
}

/**
 * 家长端 DeepSeek 深度学情分析报告生成（无 APIKey 时自动输出结构化本地分析）
 */
export async function generateDeepSeekLearningAnalysis({ report, settings = {} }) {
  const localText = [
    `【总体掌握】已完成 ${report.totalSolved}/${report.totalCatalog} 题，一次答对率 ${report.firstTryRate}%，累计学习 ${Math.round((report.totalTimeSec || 0) / 60)} 分钟。`,
    ...report.adviceLines.map((line, i) => `${i + 1}. ${line}`)
  ].join('\n');

  const summaryPayload = {
    totalSolved: report.totalSolved,
    totalCatalog: report.totalCatalog,
    firstTryRate: `${report.firstTryRate}%`,
    avgSecPerQuest: report.avgSecPerQuest,
    totalTimeMin: Math.round((report.totalTimeSec || 0) / 60),
    subjects: {
      math: report.subjStats.math,
      cn: report.subjStats.cn,
      en: report.subjStats.en
    },
    weakTop5: report.weakQuests.slice(0, 5).map((w) => ({
      title: w.quest.title || w.quest.id,
      subject: w.subject,
      wrongCount: w.rec.wrongCount,
      timeSec: w.rec.totalTimeSec,
      revealedAnswer: w.rec.revealedAnswer
    }))
  };

  const sysPrompt =
    '你是资深的上海沪教版小学二年级全科教学顾问。请根据下面这份孩子做题学情 JSON 数据，给家长写一段220字以内、条理清晰的中文学情诊断与下周家庭辅导建议（分点指出优势、薄弱点、做题专注节奏与具体练习方向）。';

  // 1. 优先调用 CloudBase AI+（直扣资源点，家长零配置免填 API Key）
  const cbRes = await callCloudBaseTextAI({
    systemPrompt: sysPrompt,
    userPrompt: JSON.stringify(summaryPayload),
    settings,
    maxTokens: 360
  });
  if (cbRes.ok && cbRes.text) {
    return { text: cbRes.text, source: cbRes.source };
  }

  // 2. 备用：自定义外部 API
  const apiKey = settings && settings.dsApiKey ? settings.dsApiKey.trim() : '';
  if (!apiKey || window.__CANVAS_PREVIEW__) {
    return { text: localText, source: 'local' };
  }

  const rawBase = ((settings && settings.dsBaseUrl) || 'https://api.deepseek.com').replace(/\/+$/, '');
  const endpointUrl = rawBase.startsWith('http')
    ? `${rawBase}/chat/completions`
    : `https://${rawBase}/chat/completions`;
  const model = (settings && settings.dsModel) || 'deepseek-chat';

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 9000);
  try {
    const resp = await fetch(endpointUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model,
        temperature: 0.45,
        max_tokens: 360,
        messages: [
          { role: 'system', content: sysPrompt },
          { role: 'user', content: JSON.stringify(summaryPayload) }
        ]
      }),
      signal: controller.signal
    });
    clearTimeout(timer);
    if (!resp.ok) return { text: localText, source: 'local_fallback' };
    const data = await resp.json();
    const txt = data?.choices?.[0]?.message?.content?.trim();
    return { text: txt || localText, source: txt ? 'deepseek' : 'local_fallback' };
  } catch (_err) {
    clearTimeout(timer);
    return { text: localText, source: 'local_fallback' };
  }
}
