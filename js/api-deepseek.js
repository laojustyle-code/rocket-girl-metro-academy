// ============================================================================
// api-deepseek.js — AI 启发提示 / 讲故事点评 / 学情诊断 / DeepSeek OCR 识别
// 优先级：CloudBase AI+（部署在 WorkBuddy 上直扣资源点、免 API Key）→ 可选外部 API → 本地引擎
// ============================================================================

import { callCloudBaseTextAI, callCloudBaseOcrProxy } from './cloudbase-bridge.js?v=v31';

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
      message: '✅ 云端 DeepSeek OCR 已识别完成！请核对一下有没有认偏的字，改好就可以提交批改啦！'
    };
  }

  return {
    ok: false,
    fallbackManual: true,
    text: '',
    source: 'fallback_manual',
    message: '云端暂未识别出整段文字（可能是拍照模糊或云函数尚未刷新到 v30），请直接在下方输入框核对或补录后提交 AI 批改！'
  };
}

function buildLocalWritingReview({ quest, studentText, pickedWords = [] }) {
  const text = String(studentText || '').trim();
  const cnMatches = text.match(/[\u4e00-\u9fa5]/g) || [];
  const cnCount = cnMatches.length;
  const minChars = Number(quest.minChars || (quest.writingLevel === 'essay' ? 24 : 10));
  const hasEndPunct = /[。！？!?]/.test(text);
  const usedWords = (pickedWords || []).filter((w) => w && text.includes(w.slice(0, Math.min(2, w.length))));
  const bankHits = (quest.wordBank || []).filter((w) => w && text.includes(w.slice(0, Math.min(2, w.length))));
  const allGoodHits = Array.from(new Set([...usedWords, ...bankHits]));

  const hasTime = /春|夏|秋|冬|早|上午|中午|下午|傍晚|晚上|夜|清晨|周末|放学|天|下课|午后/.test(text);
  const hasWho = /我|他|她|它|小|爸爸|妈妈|外公|爷爷|奶奶|老师|同学|孩子|男孩|女孩|猫|狗|兔|鸟|青蛙|蚂蚁|雪人|火箭|Haley|Roxy/i.test(text);
  const hasWhere = /在|到|公园|池塘|学校|教室|操场|桥|山|森林|院子|家里|厨房|超市|路|天上|河边|海边|广场|井|树|桌|窗/.test(text);
  const hasWhat = cnCount >= Math.min(6, minChars) && /[，。！？!?]|\S{4,}/.test(text);

  const elemScore = (hasTime ? 1 : 0) + (hasWho ? 1 : 0) + (hasWhere ? 1 : 0) + (hasWhat ? 1 : 0);
  const lenOk = cnCount >= minChars;
  const pass = cnCount >= Math.max(6, Math.floor(minChars * 0.72)) && (elemScore >= 2 || allGoodHits.length >= 1);

  let score = 58 + elemScore * 7 + (hasEndPunct ? 6 : 0) + Math.min(8, allGoodHits.length * 4) + (lenOk ? 5 : 0);
  score = Math.max(55, Math.min(98, score));
  if (!pass) score = Math.min(68, score);

  const fixes = [];
  if (!lenOk) {
    fixes.push(`再多写几个字会更完整哦（当前 ${cnCount} 个汉字，目标约 ${minChars}+ 字）。`);
  }
  if (!hasEndPunct) {
    fixes.push('记得在句子结尾加上句号（。）、感叹号（！）或问号（？）。');
  }
  if (!hasTime) {
    fixes.push('开头可以补一个时间或天气词，比如“晴朗的周末”“清晨”或“下课后”。');
  }
  if (!hasWhere) {
    fixes.push('加一个小地点词（如“在公园里”“在教室里”），画面感会更强。');
  }
  if (fixes.length === 0) {
    fixes.push('已经写得很完整啦！下次还可以试着加一句人物的动作、表情或心里话。');
  }

  const praiseParts = [`认真写了 ${cnCount} 个字`];
  if (allGoodHits.length > 0) praiseParts.push(`用上了好词“${allGoodHits.slice(0, 3).join('、')}”`);
  if (hasEndPunct) praiseParts.push('标点符号用得很规范');
  const praise = `太棒啦小作家！你${praiseParts.join('，')}，句子通顺又很有画面感！`;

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
    usedGoodWords: allGoodHits,
    praise,
    fixes: fixes.slice(0, 2),
    polishedSentence
  };
}

/**
 * 二年级「看图写句子 / 看图写话小作文」AI 语文老师四维批改
 * 优先走 CloudBase AI+（直扣资源点，家长免配 Key），不可用时平滑走本地规则批改
 */
export async function reviewWritingWithAI({ quest, studentText, pickedWords = [], settings = {} }) {
  const cleanText = String(studentText || '').trim();
  const localFallback = buildLocalWritingReview({ quest, studentText: cleanText, pickedWords });
  if (!cleanText || localFallback.cnCount < 3) {
    return {
      ...localFallback,
      score: 40,
      pass: false,
      praise: '先拍好纸本照片，或者在核对框里补全你写的句子，AI 老师就能帮你逐句批改啦！',
      fixes: ['至少需要写出 1 句完整的话（含汉字与标点）。']
    };
  }

  const sysPrompt =
    '你是温柔专业的小学二年级语文老师，正在批改孩子在纸本上手写拍照上传的“看图写句子/看图写话”。请先肯定亮点，再指出 1–2 个最容易改进的小问题（四要素时间/谁/在哪/做什么、标点、错别字或通顺度），并给 1 句二年级孩子学得会的润色示范。要求只返回严格 JSON：{"score":88,"pass":true,"elements":{"time":true,"who":true,"where":true,"what":true},"praise":"不超过42字的肯定评语","fixes":["提醒1","提醒2"],"polishedSentence":"不超过48字的润色示范句"}';

  const usrPrompt = JSON.stringify({
    title: quest.title,
    level: quest.writingLevel === 'essay' ? '看图写话小作文(3-5句)' : '看图写句子(1-2句)',
    minChars: quest.minChars || 10,
    fourElementsHint: quest.fourElements || {},
    goodWords: quest.wordBank || [],
    studentText: cleanText
  });

  const cbRes = await callCloudBaseTextAI({
    systemPrompt: sysPrompt,
    userPrompt: usrPrompt,
    settings,
    maxTokens: 320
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
          usedGoodWords: localFallback.usedGoodWords,
          praise: String(parsed.praise || localFallback.praise).trim(),
          fixes: Array.isArray(parsed.fixes) && parsed.fixes.length ? parsed.fixes.slice(0, 2).map(String) : localFallback.fixes,
          polishedSentence: String(parsed.polishedSentence || localFallback.polishedSentence).trim()
        };
      } catch (_e) {
        // 解析失败走本地结构化结果
      }
    }
  }

  return localFallback;
}
