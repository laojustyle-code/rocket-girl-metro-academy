// ============================================================================
// api-deepseek.js — AI 启发提示 / 讲故事点评 / 学情诊断 / DeepSeek OCR 识别
// 优先级：CloudBase AI+（部署在 WorkBuddy 上直扣资源点、免 API Key）→ 可选外部 API → 本地引擎
// ============================================================================

import { callCloudBaseTextAI, callCloudBaseOcrProxy } from './cloudbase-bridge.js?v=v37';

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
      message: `田字格还是空的呢，先写出“${expectedChar}”字吧！`
    };
  }

  // 本地高容错降级评估（当无 Key 或当前模型不支持图片输入时启用）
  const localTolerantFallback = (_notePrefix = '') => {
    const minStrokes = expectedChar.length > 0 ? Math.min(3, Math.max(2, strokeCount)) : 2;
    const looksWritten = strokeCount >= minStrokes && inkRatio >= 0.012;
    if (looksWritten) {
      return {
        ok: true,
        source: 'local_tolerance',
        recognized: expectedChar,
        candidates: [expectedChar],
        message: `笔迹工整有力！“${expectedChar}”（${expectedWord}）写得真棒！`
      };
    }
    return {
      ok: false,
      source: 'local_tolerance',
      recognized: '',
      candidates: [],
      message: `笔画好像还没写完整哦，再补齐“${expectedChar}”字的笔画试试吧！`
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
        ? `认出“${expectedChar}”啦，写得真不错！`
        : `看着更像“${recognized || '别的字'}”，对照字形再写一遍哦！`);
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
      return localTolerantFallback('');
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
      return localTolerantFallback('');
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
          ? `认出“${expectedChar}”啦，写得真棒！`
          : `看着不太像“${expectedChar}”，对照字形再写一遍试试！`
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
        ? `认出“${recognized || expectedChar}”啦！${reason || '字形清晰，继续加油！'}`
        : `看着更像“${recognized || '别的字'}”${candidates.length ? `（可能是：${candidates.join('/')}）` : ''}。${reason || `再对照“${expectedChar}”的偏旁写一遍吧！`}`
    };
  } catch (_err) {
    clearTimeout(timer);
    return localTolerantFallback('');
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

/**
 * 整段手写句子 / 看图写话作文 OCR 识别（走 rg-ocr-proxy mode='passage'）
 */
export async function recognizePassageWithDeepSeek({ imageDataUrl, maxChars = 600, settings = {} }) {
  if (!imageDataUrl || !String(imageDataUrl).startsWith('data:image/')) {
    return {
      ok: false,
      fallbackManual: true,
      text: '',
      source: 'invalid_image',
      message: '照片格式异常，请重拍或直接在下方核对输入框里补录文字。'
    };
  }

  const cloudRes = await callCloudBaseOcrProxy({
    imageDataUrl,
    mode: 'passage',
    maxChars,
    settings
  });
  if (cloudRes && cloudRes.invoked && String(cloudRes.text || '').trim()) {
    const cleanText = String(cloudRes.text || '').trim();
    return {
      ok: true,
      fallbackManual: false,
      text: cleanText,
      source: cloudRes.source || 'cloudbase_ocr_passage',
      message: '✅ 已经看清你写的字啦！核对一下有没有认错的地方，再交给老师批改。'
    };
  }

  return {
    ok: false,
    fallbackManual: true,
    text: '',
    source: 'fallback_manual',
    message: '照片有点模糊或光线偏暗，可以重拍一张，或在下面输入框补写核对哦！'
  };
}

/**
 * 判断某个提示词是否被孩子用上（支持“有的……有的……”“先……再……最后……”等句型与核心2字词根宽容匹配）
 */
export function matchPromptWordUsed(text = '', word = '') {
  const cleanText = String(text || '').replace(/\s+/g, '');
  const cleanWord = String(word || '').trim();
  if (!cleanText || !cleanWord) return false;
  if (cleanText.includes(cleanWord)) return true;
  if (cleanWord.includes('…') || cleanWord.includes('...')) {
    const parts = cleanWord.split(/…+|\.{2,}/).map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      // 句型如 “有的……有的……” 或 “先……再……最后……”
      if (parts.every((p) => p === parts[0])) {
        return cleanText.split(parts[0]).length - 1 >= 2;
      }
      const hitCnt = parts.filter((p) => cleanText.includes(p)).length;
      return hitCnt >= Math.min(2, parts.length);
    }
  }
  const bare = cleanWord.replace(/[的了地得]/g, '');
  if (cleanWord.length >= 4 && bare.length >= 2) {
    // 四字成语/词组：宽容命中前2字或后2字或核心连续2字
    for (let i = 0; i <= cleanWord.length - 2; i++) {
      const sub = cleanWord.slice(i, i + 2);
      if (!/[的了地得]/.test(sub) && cleanText.includes(sub)) return true;
    }
  } else if (cleanWord.length === 3 && cleanText.includes(cleanWord.slice(0, 2))) {
    return true;
  } else if (cleanWord.length === 3 && cleanText.includes(cleanWord.slice(1, 3))) {
    return true;
  }
  return false;
}

/**
 * 口头表达 AI 核验（支持「看图说话」与「阅读理解第 4 题开口说」）
 * 宽容但不敷衍：字数太少、跑题或提示词漏太多都会温柔拦截，引导孩子补充完整后再过！
 */
export async function evaluateOralExpressionWithAI({
  mode = 'story',
  title = '',
  promptCn = '',
  passageText = '',
  keyPoints = [],
  wordBank = [],
  transcript = '',
  durationSec = 0,
  settings = {}
}) {
  const cleanText = String(transcript || '').trim();
  const cnCount = (cleanText.match(/[\u4e00-\u9fa5]/g) || []).length;
  const minCn = mode === 'reading_oral' ? 6 : 15;

  if (cnCount < minCn) {
    return {
      ok: true,
      pass: false,
      score: cnCount === 0 ? 0 : 45,
      cnCount,
      usedWords: [],
      missingWords: [...wordBank],
      praise: cnCount === 0 ? '老师还没听清你说的话呢！' : `已经开了个好头（识别到 ${cnCount} 个字），再多说几句会更完整！`,
      suggestion:
        mode === 'reading_oral'
          ? '请贴着麦克风大声回答，至少说一句完整的话哦（比如“因为……”或“我学会了……”）。'
          : `再试一次，看着图把事情说完整，尽量用上 ${wordBank.slice(0, 3).join('、')} 这些词（识别偏了也可以手动改字）！`,
      source: 'length_gate'
    };
  }

  const usedWords = (wordBank || []).filter((w) => matchPromptWordUsed(cleanText, w));
  const missingWords = (wordBank || []).filter((w) => !matchPromptWordUsed(cleanText, w));
  const requiredWords =
    mode === 'story' ? Math.max(1, Math.min(wordBank.length, Math.max(2, wordBank.length - 1))) : 0;

  // 本地语义/要点兜底判定
  let localPass = false;
  let localPraise = '';
  let localSuggestion = '';
  let localScore = 70;
  if (mode === 'story') {
    const hasSubjectOrAction = /我|他|她|它|小|爸爸|妈妈|朋友|老师|女孩|男孩|猫|狗|青蛙|蚂蚁|鸟|雪人|水珠|风|雾|太阳|雨|看|走|跑|飞|跳|笑|说|帮|堆|爬|游|玩|开心|高兴|害怕|着急/.test(cleanText);
    const wordsOk = wordBank.length === 0 || usedWords.length >= requiredWords;
    localPass = cnCount >= 18 && hasSubjectOrAction && wordsOk;
    localScore = Math.min(96, 56 + (hasSubjectOrAction ? 14 : 0) + usedWords.length * 8 + (cnCount >= 28 ? 8 : 0));
    if (!localPass) localScore = Math.min(68, localScore);
    localPraise = usedWords.length > 0
      ? `说得很生动！你已经用上了“${usedWords.join('、')}”。`
      : '声音很响亮，故事有头有尾！';
    if (!wordsOk && missingWords.length > 0) {
      localSuggestion = `还可以把“${missingWords.slice(0, 2).join('、')}”也放进故事里，再说一遍就过关啦！`;
    } else if (cnCount < 18) {
      localSuggestion = '再多加一句“后来怎么样了”或“大家的心情如何”，就更精彩啦！';
    } else {
      localSuggestion = '表达清楚又有画面感，可以进入下一题啦！';
    }
  } else {
    const kpHits = (keyPoints || []).filter((kp) => {
      const bare = String(kp || '').replace(/[的了]/g, '');
      if (cleanText.includes(bare)) return true;
      for (let i = 0; i <= bare.length - 2; i++) {
        if (cleanText.includes(bare.slice(i, i + 2))) return true;
      }
      return false;
    });
    const hasAnswerPattern = /因为|所以|我喜欢|我学会|我明白|我觉得|我会|要注意|不能|应该|帮助|勇敢|准备|下雨|秋天|影子|大雾/.test(cleanText);
    localPass = cnCount >= 8 && (kpHits.length >= 1 || (hasAnswerPattern && cnCount >= 12));
    localScore = localPass ? Math.min(95, 76 + kpHits.length * 7 + (cnCount >= 16 ? 5 : 0)) : 58;
    localPraise = localPass ? '回答得真棒，读懂短文的意思啦！' : '你的声音很清晰，再靠近短文的内容想一想。';
    localSuggestion = localPass
      ? '如果再能结合文里的具体例子说一句就更赞啦！'
      : `可以试着往“${(keyPoints || []).slice(0, 2).join('、')}”这个方向再说一句完整的话哦！`;
  }

  const sysPrompt =
    mode === 'story'
      ? '你是温柔但认真负责的小学二年级语文老师，正在批改孩子口头说的“看图说话”。过关要求（稍微宽容同义口语表达，但绝不敷衍放行）：1) 必须围绕图片主题讲出一件完整的事（有谁、做什么）；2) 尽量用齐给出的提示词（允许最多漏 1 个）；3) 明显跑题、胡言乱语或只有短短几个字必须判 pass:false。只返回严格 JSON：{"pass":true,"score":88,"usedWords":["词1"],"missingWords":["词2"],"praise":"不超过38字的亮点肯定","suggestion":"不超过42字的具体改进建议"}'
      : '你是温柔但认真负责的小学二年级语文老师，正在批改孩子口头回答的“阅读理解问答题”。过关要求（稍宽容二年级口语表达，但不能胡说或只答两三个字）：孩子回答必须紧扣短文内容和提问意思，能说出至少 1 个正确要点或合理感受。只返回严格 JSON：{"pass":true,"score":86,"usedWords":[],"missingWords":[],"praise":"不超过38字的肯定","suggestion":"不超过42字的小建议"}';

  const usrPrompt = JSON.stringify({
    mode,
    title,
    promptCn,
    passageText: passageText ? String(passageText).slice(0, 420) : '',
    keyPoints,
    requiredWordBank: wordBank,
    minRequiredWords: requiredWords,
    studentTranscript: cleanText,
    durationSec
  });

  const cbRes = await callCloudBaseTextAI({
    systemPrompt: sysPrompt,
    userPrompt: usrPrompt,
    settings,
    maxTokens: 260
  });
  if (cbRes.ok && cbRes.text) {
    const match = String(cbRes.text).match(/\{[\s\S]*\}/);
    if (match) {
      try {
        const parsed = JSON.parse(match[0]);
        return {
          ok: true,
          pass: typeof parsed.pass === 'boolean' ? parsed.pass : localPass,
          score: Math.max(30, Math.min(100, Number(parsed.score || localScore))),
          cnCount,
          usedWords: Array.isArray(parsed.usedWords) ? parsed.usedWords.map(String) : usedWords,
          missingWords: Array.isArray(parsed.missingWords) ? parsed.missingWords.map(String) : missingWords,
          praise: String(parsed.praise || localPraise).trim(),
          suggestion: String(parsed.suggestion || localSuggestion).trim(),
          source: cbRes.source || 'cloudbase_ai'
        };
      } catch (_e) {}
    }
  }

  return {
    ok: true,
    pass: localPass,
    score: localScore,
    cnCount,
    usedWords,
    missingWords,
    praise: localPraise,
    suggestion: localSuggestion,
    source: 'local_rubric'
  };
}

function buildLocalWritingReview({ quest, studentText, pickedWords = [] }) {
  const text = String(studentText || '').trim();
  const cnMatches = text.match(/[\u4e00-\u9fa5]/g) || [];
  const cnCount = cnMatches.length;
  const minChars = Number(quest.minChars || (quest.writingLevel === 'essay' ? 40 : 14));
  const minPassChars = Math.max(10, Math.ceil(minChars * 0.85));
  const hasEndPunct = /[。！？!?]/.test(text);
  const bankList = Array.isArray(quest.wordBank) ? quest.wordBank : [];
  const usedGoodWords = bankList.filter((w) => matchPromptWordUsed(text, w));
  const missingGoodWords = bankList.filter((w) => !matchPromptWordUsed(text, w));
  const requiredWordCount = bankList.length > 0 ? Math.max(2, bankList.length - 1) : 0;

  const hasTime = /春|夏|秋|冬|早|上午|中午|下午|傍晚|晚上|夜|清晨|周末|放学|天|下课|午后|晴|雨|雪|风|雾|乌云/.test(text);
  const hasWho = /我|他|她|它|小|爸爸|妈妈|外公|爷爷|奶奶|老师|同学|孩子|男孩|女孩|猫|狗|兔|鸟|青蛙|蚂蚁|雪人|火箭|Haley|Roxy|大家|我们/i.test(text);
  const hasWhere = /在|到|公园|池塘|学校|教室|操场|桥|山|森林|院子|家里|厨房|超市|路|天上|河边|海边|广场|井|树|桌|窗|图书馆|书架|角落|身边|手里|地上/.test(text);
  const hasWhat = cnCount >= Math.min(8, minChars) && /[，。！？!?]|[\u4e00-\u9fa5]{5,}/.test(text);

  const elemScore = (hasTime ? 1 : 0) + (hasWho ? 1 : 0) + (hasWhere ? 1 : 0) + (hasWhat ? 1 : 0);
  const lenOk = cnCount >= minPassChars;
  const wordsOk = bankList.length === 0 || usedGoodWords.length >= requiredWordCount;
  const elemOk = elemScore >= 3 && hasWho && hasWhat;
  // 严格但稍微宽容：字数达标(>=85%目标字数) + 至少3个四要素(含谁/做什么) + 提示词尽量用齐(允许最多漏1个)
  const pass = lenOk && elemOk && wordsOk;

  let score = 52 + elemScore * 7 + (hasEndPunct ? 6 : 0) + Math.min(18, usedGoodWords.length * 4) + (lenOk ? 4 : 0);
  score = Math.max(45, Math.min(98, score));
  if (!pass) score = Math.min(68, score);

  const fixes = [];
  if (!wordsOk && missingGoodWords.length > 0) {
    fixes.push(`提示词还要尽量用齐哦，建议把“${missingGoodWords.join('、')}”也写进句子里，改好再拍一次！`);
  }
  if (!lenOk) {
    fixes.push(`字数还差一点点（现在 ${cnCount} 字，需要写到 ${minPassChars} 字左右），再多写 1–2 句更具体的内容！`);
  }
  if (!hasTime) {
    fixes.push('开头补充一个时间或天气词（如“晴朗的下午”“突然乌云密布”）。');
  }
  if (!hasWhere) {
    fixes.push('写清楚事情发生在哪里（如“在操场上”“在图书馆里”）。');
  }
  if (!hasEndPunct) {
    fixes.push('记得在每句话结尾加上句号（。）或感叹号（！）。');
  }
  if (fixes.length === 0) {
    fixes.push('要素齐全、用词丰富！真是一篇棒极了的二年级佳作！');
  }

  const praiseParts = [`写了 ${cnCount} 个汉字`];
  if (usedGoodWords.length > 0) praiseParts.push(`用上了“${usedGoodWords.slice(0, 4).join('、')}”`);
  if (hasEndPunct) praiseParts.push('标点很规范');
  const praise = pass
    ? `太棒啦小作家！你${praiseParts.join('，')}，画面感满满，成功过关！`
    : `开头很用心！你${praiseParts.join('，')}，再按下面小建议补充修改一下就更好啦！`;

  const sample = String(quest.sampleWriting || quest.sampleStory || '').trim();
  const polishedSentence = sample
    ? sample.split(/[。！？]/).filter(Boolean).slice(0, quest.writingLevel === 'essay' ? 2 : 1).join('。') + '。'
    : '';

  return {
    ok: true,
    source: 'local_rubric',
    score,
    pass,
    cnCount,
    elements: { time: hasTime, who: hasWho, where: hasWhere, what: hasWhat },
    usedGoodWords,
    missingGoodWords,
    praise,
    fixes: fixes.slice(0, 3),
    polishedSentence
  };
}

/**
 * 二年级「看图写句子 / 看图写话小作文」AI 语文老师四维批改（提示词齐备度 + 四要素 + 字数）
 */
export async function reviewWritingWithAI({ quest, studentText, pickedWords = [], settings = {} }) {
  const cleanText = String(studentText || '').trim();
  const localFallback = buildLocalWritingReview({ quest, studentText: cleanText, pickedWords });
  if (!cleanText || localFallback.cnCount < 3) {
    return {
      ...localFallback,
      score: 40,
      pass: false,
      praise: '先在写字本上写好拍下来，老师再帮你认真看一遍哦！',
      fixes: ['至少需要写出完整的一段话（含汉字与标点）。']
    };
  }

  const sysPrompt =
    '你是温柔但标准清晰的小学二年级语文老师，正在批改孩子纸本手写拍照的“看图写话”。过关规则（稍微宽容同义表达和个别同音错别字，但绝不能敷衍放行）：1) 必须写齐至少 3 个要素（尤其包含“谁”和“做什么”）；2) 必须尽量用齐给出的必用词语（最多允许漏 1 个；漏 2 个及以上必须判 pass:false）；3) 字数需达到目标字数的 85% 以上。不达标时温柔写明漏了哪个词、缺哪个要素，请孩子修改重写后再交！只返回严格 JSON：{"score":88,"pass":true,"elements":{"time":true,"who":true,"where":true,"what":true},"usedGoodWords":["词1"],"missingGoodWords":["词2"],"praise":"不超过42字的肯定评语","fixes":["提醒1","提醒2"],"polishedSentence":"不超过55字的润色示范句"}';

  const usrPrompt = JSON.stringify({
    title: quest.title,
    level: quest.writingLevel === 'essay' ? '看图写话(3-6句)' : '看图写句子(1-2句)',
    minChars: quest.minChars || 30,
    fourElementsHint: quest.fourElements || {},
    requiredGoodWords: quest.wordBank || [],
    studentText: cleanText
  });

  const cbRes = await callCloudBaseTextAI({
    systemPrompt: sysPrompt,
    userPrompt: usrPrompt,
    settings,
    maxTokens: 340
  });

  if (cbRes.ok && cbRes.text) {
    const match = String(cbRes.text).match(/\{[\s\S]*\}/);
    if (match) {
      try {
        const parsed = JSON.parse(match[0]);
        const els = parsed.elements || {};
        return {
          ok: true,
          source: cbRes.source || 'cloudbase_ai',
          score: Math.max(40, Math.min(100, Number(parsed.score || localFallback.score))),
          pass: typeof parsed.pass === 'boolean' ? parsed.pass : localFallback.pass,
          cnCount: localFallback.cnCount,
          elements: {
            time: Boolean(els.time),
            who: Boolean(els.who),
            where: Boolean(els.where),
            what: Boolean(els.what)
          },
          usedGoodWords: Array.isArray(parsed.usedGoodWords) ? parsed.usedGoodWords.map(String) : localFallback.usedGoodWords,
          missingGoodWords: Array.isArray(parsed.missingGoodWords) ? parsed.missingGoodWords.map(String) : localFallback.missingGoodWords,
          praise: String(parsed.praise || localFallback.praise).trim(),
          fixes: Array.isArray(parsed.fixes) && parsed.fixes.length ? parsed.fixes.slice(0, 3).map(String) : localFallback.fixes,
          polishedSentence: String(parsed.polishedSentence || localFallback.polishedSentence).trim()
        };
      } catch (_e) {
        // 解析失败走本地结构化结果
      }
    }
  }

  return localFallback;
}

/**
 * 英文自主口语造句匹配（兼容常见复数与词尾变化，如 dolphins -> dolphin）
 */
export function matchEnglishTargetWord(transcript = '', targetWord = '') {
  const cleanText = String(transcript || '').toLowerCase().replace(/[^a-z\s'-]/g, ' ');
  const tw = String(targetWord || '').toLowerCase().trim();
  if (!cleanText || !tw) return false;
  const escaped = tw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`\\b${escaped}(?:s|es|ed|ing)?\\b`, 'i');
  if (re.test(cleanText)) return true;
  if (tw.length >= 5 && tw.endsWith('y')) {
    const stem = tw.slice(0, -1).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${stem}ies\\b`, 'i').test(cleanText)) return true;
  }
  return false;
}

/**
 * 英文自主口语造句 AI 核验（speak_sentence_en）
 * 优先走 CloudBase AI+，本地规则精准兜底（校验总词数 + 目标词命中数）
 */
export async function evaluateEnglishSpeechWithAI({
  promptEn = '',
  targetWords = [],
  minRequiredWords = 2,
  minWordCount = 5,
  sampleSentence = '',
  transcript = '',
  settings = {}
}) {
  const clean = String(transcript || '').trim();
  const tokens = clean.toLowerCase().match(/[a-z]+(?:'[a-z]+)?/g) || [];
  const usedWords = (targetWords || []).filter((w) => matchEnglishTargetWord(clean, w));
  const missingWords = (targetWords || []).filter((w) => !matchEnglishTargetWord(clean, w));
  const needWords = Math.min(minRequiredWords, (targetWords || []).length);

  if (tokens.length < 3) {
    return {
      ok: true,
      pass: false,
      score: tokens.length === 0 ? 0 : 42,
      wordCount: tokens.length,
      usedWords,
      missingWords,
      praise: tokens.length === 0 ? 'I could not hear your English sentence yet.' : `Good start (${tokens.length} words). Say a full sentence!`,
      suggestion: `Include at least ${needWords} target words: ${(targetWords || []).join(', ')}.`,
      source: 'length_gate'
    };
  }

  const lenOk = tokens.length >= minWordCount;
  const wordsOk = usedWords.length >= needWords;
  const localPass = lenOk && wordsOk;
  let localScore = localPass ? Math.min(98, 76 + usedWords.length * 6 + Math.min(10, tokens.length - minWordCount)) : Math.min(68, 48 + usedWords.length * 8 + tokens.length * 2);
  const localPraise = localPass
    ? `Awesome sentence! You used: ${usedWords.join(', ')}.`
    : `Nice try (${tokens.length} words)!`;
  const localSuggestion = !wordsOk
    ? `Try adding: ${missingWords.slice(0, 2).join(', ')}.`
    : !lenOk
    ? `Make it a longer sentence (at least ${minWordCount} words).`
    : `Clear, complete, and natural English!`;

  const sysPrompt =
    'You are an encouraging but thoughtful elementary English teacher evaluating a spoken sentence by an advanced 2nd grader. Pass rules (be supportive for minor speech-to-text slips, never pass gibberish or off-topic lines): 1) Must be a meaningful complete English sentence (subject + verb, >= minWordCount words). 2) Must use at least minRequiredWords from targetWords (inflections ok). Return STRICT JSON only: {"pass":true,"score":90,"usedWords":["w1"],"missingWords":["w2"],"praise":"short warm praise <= 18 words","suggestion":"short tip <= 20 words"}';

  const usrPrompt = JSON.stringify({
    promptEn,
    targetWords,
    minRequiredWords: needWords,
    minWordCount,
    sampleSentence,
    studentTranscript: clean
  });

  const cbRes = await callCloudBaseTextAI({
    systemPrompt: sysPrompt,
    userPrompt: usrPrompt,
    settings,
    maxTokens: 220
  });
  if (cbRes.ok && cbRes.text) {
    const match = String(cbRes.text).match(/\{[\s\S]*\}/);
    if (match) {
      try {
        const parsed = JSON.parse(match[0]);
        return {
          ok: true,
          pass: typeof parsed.pass === 'boolean' ? parsed.pass : localPass,
          score: Math.max(35, Math.min(100, Number(parsed.score || localScore))),
          wordCount: tokens.length,
          usedWords: Array.isArray(parsed.usedWords) ? parsed.usedWords.map(String) : usedWords,
          missingWords: Array.isArray(parsed.missingWords) ? parsed.missingWords.map(String) : missingWords,
          praise: String(parsed.praise || localPraise).trim(),
          suggestion: String(parsed.suggestion || localSuggestion).trim(),
          source: cbRes.source || 'cloudbase_ai'
        };
      } catch (_e) {}
    }
  }

  return {
    ok: true,
    pass: localPass,
    score: localScore,
    wordCount: tokens.length,
    usedWords,
    missingWords,
    praise: localPraise,
    suggestion: localSuggestion,
    source: 'local_rubric'
  };
}
