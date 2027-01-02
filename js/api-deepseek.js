// ============================================================================
// api-deepseek.js — AI 启发提示 / 讲故事点评 / 学情诊断 / DeepSeek OCR 识别
// 优先级：CloudBase AI+（部署在 WorkBuddy 上直扣资源点、免 API Key）→ 可选外部 API → 本地引擎
// ============================================================================

import { callCloudBaseTextAI, callCloudBaseOcrProxy, callCloudBaseDeepSeekTutor } from './cloudbase-bridge.js?v=v56';

// ============================================================================
// v39：多角色学习辅导者（DeepSeek 极度耐心温柔启发 + Bug 自动识别归纳）
// ============================================================================

export const TUTOR_PERSONA_PROFILES = {
  roxy: {
    id: 'roxy',
    defaultName: 'Roxy',
    roleTitle: '火箭女孩搭档',
    avatar: 'assets/img/rg_idle.webp?mv=m1',
    icon: '🦸‍♀️',
    toneHint: "你是火箭女孩 Roxy，Super Haley 最亲密、最耐心的超英好朋友，说话轻快温暖，偶尔加一句超简短亲切英文鼓励（如 It's okay!），从不催促。"
  },
  teacher: {
    id: 'teacher',
    defaultName: '老师',
    roleTitle: '学校温柔老师',
    avatar: '',
    icon: '👩‍🏫',
    toneHint: '你是小学二年级特别温和耐心、从不发脾气的学校老师，声音柔柔的，习惯先表扬孩子敢提问，再把题目拆成最小一步带他看清条件。'
  },
  dad: {
    id: 'dad',
    defaultName: '爸爸',
    roleTitle: '陪学好爸爸',
    avatar: 'assets/img/tutor_dad_3d.webp?mv=m1',
    icon: '👨',
    toneHint: '你是超级耐心、爱表扬孩子的陪学好爸爸，多肯定孩子的努力和思考（如“你愿意认真想已经很棒啦”“爸爸为你点赞”），语气温柔轻松、不急不躁，绝不催促或责怪。'
  },
  mom: {
    id: 'mom',
    defaultName: '妈妈',
    roleTitle: '温柔好妈妈',
    avatar: '',
    icon: '👩',
    toneHint: '你是极其温柔细腻、特别会接住孩子委屈和着急情绪的妈妈，先轻声安抚让他放松下来，再一步步陪他找到答案线索。'
  }
};

export function resolveTutorPersona(settings = {}) {
  const pid = TUTOR_PERSONA_PROFILES[settings && settings.tutorPersona] ? settings.tutorPersona : 'dad';
  const base = TUTOR_PERSONA_PROFILES[pid];
  const custom = String((settings && settings.tutorCustomName) || '').trim().slice(0, 12);
  return {
    ...base,
    displayName: custom || base.defaultName
  };
}

function detectLocalBugIntent(text = '', quickIntent = '') {
  if (quickIntent === 'report_bug') return true;
  return /(bug|卡住|卡死|点不了|没反应|没声音|播不了|打不开|黑屏|白屏|乱码|识别不到|麦克风|听不到|题目错|答案错|坏掉|闪退|出错|报错)/i.test(String(text || ''));
}

function detectLocalMood(text = '', isBug = false) {
  if (isBug) return 'bug';
  if (/(好难|烦|生气|气死|不想做|放弃|讨厌|不会|哭|着急|太难|笨|糟|崩溃)/.test(String(text || ''))) {
    return 'frustrated';
  }
  if (/(不懂|啥意思|什么意思|怎么|为什么|不明白|提示|\?)/.test(String(text || ''))) {
    return 'confused';
  }
  return 'calm';
}

function parseTutorJsonResponse(rawText = '', userText = '', quickIntent = '') {
  const cleaned = String(rawText || '').trim();
  const match = cleaned.match(/\{[\s\S]*\}/);
  if (match) {
    try {
      const parsed = JSON.parse(match[0]);
      const reply = String(parsed.reply || '').trim();
      if (reply) {
        const isBug = Boolean(parsed.isBug) || detectLocalBugIntent(userText, quickIntent);
        const mood = ['calm', 'confused', 'frustrated', 'bug'].includes(parsed.mood)
          ? parsed.mood
          : detectLocalMood(userText, isBug);
        return {
          reply: reply.slice(0, 220),
          mood,
          isBug,
          bugCategory: isBug ? String(parsed.bugCategory || '交互卡顿').slice(0, 24) : '',
          bugSummary: isBug ? String(parsed.bugSummary || userText || '孩子反馈当前题目存在异常').slice(0, 80) : ''
        };
      }
    } catch (_err) {
      // 忽略 JSON 解析异常，走纯文本兜底
    }
  }
  const isBug = detectLocalBugIntent(userText, quickIntent);
  return {
    reply: cleaned.replace(/^```json|```$/g, '').trim().slice(0, 220),
    mood: detectLocalMood(userText, isBug),
    isBug,
    bugCategory: isBug ? '交互卡顿' : '',
    bugSummary: isBug ? String(userText || '孩子反馈当前题目存在异常').slice(0, 80) : ''
  };
}

function escapeRegExp(str) {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 提取字形保密题型（写字/听写/英语拼写）中绝不可在学生屏幕暴露的目标字词
 */
export function extractSecretWordTokens(quest = {}) {
  const q = quest && typeof quest === 'object' ? quest : {};
  const qType = String(q.type || '');
  const zhTokens = new Set();
  const enTokens = new Set();

  if (qType === 'hanzi_write') {
    const ch = String(q.char || '').trim();
    if (ch && /[\u4e00-\u9fa5]/.test(ch)) zhTokens.add(ch);
    const word = String(q.word || '').trim();
    if (word.length >= 2 && /[\u4e00-\u9fa5]/.test(word)) zhTokens.add(word);
  } else if (qType === 'word_dictation' && Array.isArray(q.words)) {
    for (const item of q.words) {
      const w = String((item && item.word) || '').trim();
      if (!w) continue;
      if (/[\u4e00-\u9fa5]/.test(w)) {
        zhTokens.add(w);
        for (const ch of Array.from(w)) {
          if (/[\u4e00-\u9fa5]/.test(ch)) zhTokens.add(ch);
        }
      }
    }
  } else if (qType === 'spell_en' && Array.isArray(q.words)) {
    for (const item of q.words) {
      const w = String((item && item.word) || '').trim();
      if (/^[A-Za-z]{2,}$/.test(w)) enTokens.add(w);
    }
    if (typeof q._activeSpellWord === 'string' && /^[A-Za-z]{2,}$/.test(q._activeSpellWord.trim())) {
      enTokens.add(q._activeSpellWord.trim());
    }
  } else if (qType === 'choice_en' && Array.isArray(q.fillBlanks)) {
    for (const item of q.fillBlanks) {
      const w = String((item && item.word) || '').trim();
      if (/^[A-Za-z]{2,}$/.test(w)) enTokens.add(w);
    }
    if (typeof q._activeSpellWord === 'string' && /^[A-Za-z]{2,}$/.test(q._activeSpellWord.trim())) {
      enTokens.add(q._activeSpellWord.trim());
    }
  }

  return {
    zhTokens: [...zhTokens].sort((a, b) => b.length - a.length),
    enTokens: [...enTokens].sort((a, b) => b.length - a.length)
  };
}

/**
 * 学生端防泄字遮蔽：语音提问字幕 / 用户气泡 / 展示区隐去目标汉字与目标英语单词
 */
export function maskSecretTextForStudent(rawText, quest = {}) {
  let text = String(rawText || '');
  if (!text) return text;
  const { zhTokens, enTokens } = extractSecretWordTokens(quest);
  for (const tok of zhTokens) {
    if (!tok) continue;
    text = text.split(tok).join('☐'.repeat(tok.length));
  }
  for (const word of enTokens) {
    if (word.length < 2) continue;
    const re = new RegExp(`\\b${escapeRegExp(word)}\\b`, 'gi');
    text = text.replace(re, `${word[0]}${'_'.repeat(word.length - 1)}`);
  }
  return text;
}

/**
 * 代码级防答案泄露兜底（绝不依赖模型自觉）：
 * - 数学计算/应用题：遮蔽最终数字答案（不误伤题干中原本已出现的已知数字）
 * - 英语拼写题：遮蔽完整拼写目标词，仅保留首字母和下划线
 * - 汉字书写/看拼音写词：严禁直接写出目标汉字，替换为「这个字」
 * - 选择题：拦截直接说出选项字母的嘴瓢表述
 */
export function sanitizeTutorReplyForLeak(replyText, { quest = {}, standardAnswer = '' } = {}) {
  let text = String(replyText || '');
  if (!text) return { text, leaked: false };
  let leaked = false;

  const q = quest && typeof quest === 'object' ? quest : {};
  const qType = String(q.type || '');
  const promptText = [
    q.title,
    q.promptCn,
    q.promptEn,
    q.expression,
    q.questionText,
    q.storyPrompt,
    q.note
  ]
    .filter(Boolean)
    .join(' ');

  // 1. 数学纯数字答案拦截
  if (['calc_pad', 'segment_diagram', 'convert_compare', 'enough_change'].includes(qType)) {
    const rawCands = [q.answer, q.step1Answer, q.diffAnswer, q.totalAnswer];
    const numCands = [...new Set(
      rawCands
        .map((v) => (v !== undefined && v !== null ? String(v).trim() : ''))
        .filter((s) => /^\d+(\.\d+)?$/.test(s))
    )].sort((a, b) => b.length - a.length);

    for (const ansStr of numCands) {
      const escAns = escapeRegExp(ansStr);
      const inPrompt = new RegExp(`(?<![0-9.])${escAns}(?![0-9.])`).test(promptText);
      const eqRe = new RegExp(`(=|＝|等于|答案是|结果是|就是|应该是|得)\\s*${escAns}(?![0-9.])`, 'g');
      if (eqRe.test(text)) {
        text = text.replace(eqRe, '$1（留给你亲手算的小秘密）');
        leaked = true;
      }
      if (!inPrompt) {
        const bareRe = new RegExp(`(?<![0-9.])${escAns}(?![0-9.])`, 'g');
        if (bareRe.test(text)) {
          text = text.replace(bareRe, '（小秘密）');
          leaked = true;
        }
      }
    }
  }

  // 2. 汉字书写 / 听写词语目标字形拦截（严禁写出答案汉字本身）
  if (qType === 'hanzi_write' || qType === 'word_dictation') {
    const { zhTokens } = extractSecretWordTokens(q);
    for (const tok of zhTokens) {
      if (tok && text.includes(tok)) {
        text = text.split(tok).join(tok.length >= 2 ? '这个词' : '这个字');
        leaked = true;
      }
    }
  }

  // 3. 英语拼写完整单词拦截
  if (qType === 'spell_en' && Array.isArray(q.words)) {
    const targetWords = q.words
      .map((w) => String((w && w.word) || '').trim())
      .filter((w) => /^[A-Za-z]{3,}$/.test(w))
      .sort((a, b) => b.length - a.length);
    for (const word of targetWords) {
      const re = new RegExp(`\\b${escapeRegExp(word)}\\b`, 'gi');
      if (re.test(text)) {
        const masked = `${word[0]}${'_'.repeat(word.length - 1)}`;
        text = text.replace(re, masked);
        leaked = true;
      }
    }
  }

  // 4. 选择题直接报选项字母拦截
  if (['choice_card', 'choice_en', 'logic_choice'].includes(qType)) {
    const choiceRe = /(选|答案是|正确选项是|应该选|选填)\s*[A-Da-d](?![A-Za-z])/g;
    if (choiceRe.test(text)) {
      text = text.replace(choiceRe, '仔细对比每个选项的关键线索吧');
      leaked = true;
    }
  }

  if (leaked && !/(亲手|小秘密|这个字|这个词)/.test(text.slice(-36))) {
    text = `${text.trim()} 最后这一步留给 Super Haley 亲手算出来最帅啦！`;
  }
  return { text, leaked };
}

function buildScaffoldInstruction(stepNum = 1, quest = {}) {
  const s = Math.max(1, Math.min(3, Math.round(Number(stepNum) || 1)));
  const qType = String((quest && quest.type) || '');
  if (qType === 'hanzi_write' || qType === 'word_dictation') {
    if (s === 1) return '【第1阶】绝不打出目标字本身！只用偏旁部首和结构口头说“上面/左边是什么，下面/右边是什么”。';
    if (s === 2) return '【第2阶】绝不打出目标字！改用生活中常见的相似部件或笔顺口诀提醒怎么写。';
    return '【第3阶】绝不打出目标字！逐笔口头提示关键易错笔画，最后让孩子在本子上亲手写出来。';
  }
  if (qType === 'spell_en' || (Array.isArray(quest.fillBlanks) && quest.fillBlanks.length > 0)) {
    if (s === 1) return '【第1阶】只提示单词长度、读音节奏和生活线索，鼓励孩子先尝试写出开头字母。';
    if (s === 2) return '【第2阶】可以给出首尾字母骨架和元音提示（用小写），引导孩子按自然拼读补出中间字母。';
    return '【第3阶】复杂单词孩子实在卡住时，可以适度按音节分块引导（如 straw·ber·ry），鼓励他亲手拼写出来巩固记忆，语气温柔。';
  }
  if (s === 1) {
    return '【第1阶】只圈出题干里最关键的条件，再问一个5秒就能答的小问题，绝不给算式或答案。';
  }
  if (s === 2) {
    return '【第2阶】绝不算原题！举一个极小数字的同类小例子（英语只给首字母/音节），再引导回原题。';
  }
  return '【第3阶】理清第一步，最后一步留给孩子亲手完成；要答案就笑说“说了宝石归爸爸啦”。';
}

function buildLocalGentleFallback({ persona, quest, userText, quickIntent, scaffoldStep = 1 }) {
  const name = persona.displayName;
  const isBug = detectLocalBugIntent(userText, quickIntent);
  const mood = detectLocalMood(userText, isBug);
  if (isBug) {
    return {
      reply: `别着急呀，${name}抱抱你！这不是你的问题，是小系统调皮啦。我已经帮你记下来交给爸爸妈妈去修，你可以先点右上角的下一题继续玩哦！`,
      mood: 'bug',
      isBug: true,
      bugCategory: /(声音|麦克风|听不到|识别)/.test(userText) ? '语音麦克风' : /(题|答案)/.test(userText) ? '题面疑问' : '交互卡顿',
      bugSummary: String(userText || '孩子点击反馈当前题目卡住/异常').slice(0, 80),
      source: 'local_gentle'
    };
  }
  const rawHint = String((quest && quest.local_hint) || '').trim();
  const cleanHint = rawHint.replace(/^[A-Za-z0-9\s!.,'?-]+(?=\s*[\u4e00-\u9fff])/, '').trim();
  if (mood === 'frustrated') {
    return {
      reply: `先深呼吸一下，${name}为你点赞，遇到难题愿意说出来超勇敢！${cleanHint ? `我们只看一个小线索：${cleanHint}` : '我们先把题目里最关键的两个词圈出来，好吗？'} 你觉得第一步要先看哪里呢？`,
      mood,
      isBug: false,
      bugCategory: '',
      bugSummary: '',
      source: 'local_gentle'
    };
  }
  if (scaffoldStep >= 3) {
    return {
      reply: `你一直坚持想到现在，${name}真心佩服你！哈哈，答案我不能直接说，说了这颗宝石就归${name}不归 Super Haley 啦。我们一起把前半步搭好，最后这一下你亲手算出来最帅！`,
      mood,
      isBug: false,
      bugCategory: '',
      bugSummary: '',
      source: 'local_gentle'
    };
  }
  return {
    reply: `愿意自己动脑筋再来问${name}，真的太棒啦！${cleanHint ? `我们先看一个小线索：${cleanHint}` : '我们放慢一点，把题目里的数字或关键词轻声读一遍，看看它想问我们什么。'} 你愿意先猜第一步试试看吗？`,
    mood,
    isBug: false,
    bugCategory: '',
    bugSummary: '',
    source: 'local_gentle'
  };
}

/**
 * 与家长指定的唯一学习辅导者对话（优先 DeepSeek API + 三阶梯温柔启发提示词 + 代码防剧透）
 * 优先级：① 家长本地 dsApiKey 直调 DeepSeek → ② 现有 rg-ocr-proxy (mode='tutor_chat') → ③ CloudBase AI+ → ④ 本地温柔兜底
 */
export async function chatWithStudyTutor({
  quest = {},
  stage = null,
  wrongHistory = [],
  history = [],
  userText = '',
  quickIntent = '',
  standardAnswer = '',
  subContextText = '',
  scaffoldStep = 1,
  settings = {}
}) {
  const persona = resolveTutorPersona(settings);
  const safeStep = Math.max(1, Math.min(3, Math.round(Number(scaffoldStep) || 1)));
  const safeUserText = String(userText || '').trim() || (
    quickIntent === 'report_bug'
      ? '这里好像卡住了，有点小问题'
      : quickIntent === 'hint'
      ? '给个小提示'
      : '这里没太看懂'
  );

  const qSummary = [
    subContextText ? `【当前正在做的这一小题】${subContextText}` : '',
    stage ? `${stage.shortTag}·${stage.title}` : '',
    quest.title || quest.char || '',
    quest.promptEn || '',
    quest.promptCn || quest.storyPrompt || quest.storyCn || quest.expression || quest.questionText || ''
  ].filter(Boolean).join(' | ').slice(0, 360);

  const wrongText = (Array.isArray(wrongHistory) ? wrongHistory : [])
    .slice(-4)
    .map((h) => (typeof h === 'string' ? h : h?.answer || ''))
    .filter(Boolean)
    .join('、') || '暂无';

  const scaffoldInstruction = buildScaffoldInstruction(safeStep, quest);
  const isSecretZh = quest && (quest.type === 'hanzi_write' || quest.type === 'word_dictation');

  const sysPrompt = [
    `你是“${persona.displayName}”（${persona.roleTitle}）。${persona.toneHint}`,
    '陪二年级孩子做题，严格遵守：',
    '1.【超简短不啰嗦】reply 严格 1～2 句短口语，16～42 个汉字封顶！半句温暖肯定 + 立刻点出当前这一小步，不要客套寒暄、不要 Markdown 或列表。',
    '2.【紧扣当前小题绝不剧透】只针对【当前正在做的这一小题】指导，严禁说出答案数字、完整英文词、选项字母或整句标准答案！' + (isSecretZh ? '严禁在回复中打出目标汉字本身，只能用偏旁/结构口头描述怎么写！' : ''),
    scaffoldInstruction,
    '3.【禁用批评词】绝不说“不对/错了/粗心/快点/很简单”。',
    '4.【识别故障】若说卡住/点不了/没声音/坏了或意图为 report_bug，设 isBug:true 并归类 bugCategory 与 40 字内 bugSummary，reply 简短安抚“不是你的错，已记下交给爸妈修”。',
    '只输出严格 JSON：{"reply":"16-42字温柔短句","mood":"calm|confused|frustrated|bug","isBug":false,"bugCategory":"","bugSummary":""}'
  ].join('\n');

  const ctxMsg = [
    subContextText ? `【当前焦点小题】${subContextText}` : '',
    `【当前题目】${qSummary || '当前闯关题'}`,
    `【当前辅导阶梯】第 ${safeStep} 阶（共 3 阶）`,
    `【孩子刚才的错答】${wrongText}`,
    standardAnswer ? `【仅供内部核验，严禁剧透】${String(standardAnswer).slice(0, 140)}` : '',
    quickIntent ? `【快捷按钮意图】${quickIntent}` : ''
  ].filter(Boolean).join('\n');

  const finalizeTutorResult = (resObj) => {
    if (!resObj || resObj.isBug) return resObj;
    const filtered = sanitizeTutorReplyForLeak(resObj.reply, { quest, standardAnswer });
    return { ...resObj, reply: filtered.text, answerLeakFiltered: filtered.leaked };
  };

  const trimmedHistory = (Array.isArray(history) ? history : [])
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && String(m.content || '').trim())
    .slice(-6)
    .map((m) => ({ role: m.role, content: String(m.content).slice(0, 220) }));

  const messages = [
    { role: 'system', content: sysPrompt },
    { role: 'system', content: ctxMsg },
    ...trimmedHistory,
    { role: 'user', content: safeUserText.slice(0, 260) }
  ];

  // 通道 1：家长本地显式填写的 DeepSeek API Key 直调
  const apiKey = settings && settings.dsApiKey ? settings.dsApiKey.trim() : '';
  if (apiKey && !window.__CANVAS_PREVIEW__) {
    const rawBase = ((settings && settings.dsBaseUrl) || 'https://api.deepseek.com').replace(/\/+$/, '');
    const endpointUrl = rawBase.startsWith('http')
      ? (rawBase.endsWith('/v1') ? `${rawBase}/chat/completions` : `${rawBase}/chat/completions`)
      : `https://${rawBase}/chat/completions`;
    const model = (settings && settings.dsModel) || 'deepseek-chat';
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 11000);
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
          max_tokens: 150,
          messages
        }),
        signal: controller.signal
      });
      clearTimeout(timer);
      if (resp.ok) {
        const data = await resp.json();
        const content = data?.choices?.[0]?.message?.content ? String(data.choices[0].message.content).trim() : '';
        if (content) {
          return finalizeTutorResult({ ...parseTutorJsonResponse(content, safeUserText, quickIntent), source: `deepseek:${model}` });
        }
      }
    } catch (_err) {
      clearTimeout(timer);
    }
  }

  // 通道 2：通过现有 CloudBase 云函数 rg-ocr-proxy (mode='tutor_chat') 复用服务端 DeepSeek Key
  const cbDs = await callCloudBaseDeepSeekTutor({ messages, maxTokens: 150, settings });
  if (cbDs.ok && cbDs.text) {
    return finalizeTutorResult({ ...parseTutorJsonResponse(cbDs.text, safeUserText, quickIntent), source: cbDs.source });
  }

  // 通道 3：优雅降级至 CloudBase AI+（优先 DeepSeek 内置型号，再退回家长所选型号）
  const userPromptWithCtx = `${ctxMsg}\n\n${trimmedHistory.map((m) => `${m.role === 'user' ? '孩子' : persona.displayName}：${m.content}`).join('\n')}\n孩子刚刚说：${safeUserText}`;
  const cbFallbackDs = await callCloudBaseTextAI({
    systemPrompt: sysPrompt,
    userPrompt: userPromptWithCtx,
    settings: { ...settings, cloudbaseAiModel: 'deepseek-v4.1-flash' },
    maxTokens: 260
  });
  if (cbFallbackDs.ok && cbFallbackDs.text) {
    return finalizeTutorResult({ ...parseTutorJsonResponse(cbFallbackDs.text, safeUserText, quickIntent), source: cbFallbackDs.source });
  }
  if (settings && settings.cloudbaseAiModel && settings.cloudbaseAiModel !== 'deepseek-v4.1-flash') {
    const cbFallback = await callCloudBaseTextAI({
      systemPrompt: sysPrompt,
      userPrompt: userPromptWithCtx,
      settings,
      maxTokens: 260
    });
    if (cbFallback.ok && cbFallback.text) {
      return finalizeTutorResult({ ...parseTutorJsonResponse(cbFallback.text, safeUserText, quickIntent), source: cbFallback.source });
    }
  }

  // 通道 4：本地极温柔兜底
  return finalizeTutorResult(buildLocalGentleFallback({ persona, quest, userText: safeUserText, quickIntent, scaffoldStep: safeStep }));
}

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

// ============================================================================
// v43 复用现有 rg-ocr-proxy (mode='tutor_chat') 的 4 项轻量智能辅助
// ============================================================================

async function callSharedDeepSeekChat(messages, settings = {}, maxTokens = 240) {
  const apiKey = settings && settings.dsApiKey ? settings.dsApiKey.trim() : '';
  if (apiKey && !window.__CANVAS_PREVIEW__) {
    const rawBase = ((settings && settings.dsBaseUrl) || 'https://api.deepseek.com').replace(/\/+$/, '');
    const endpointUrl = rawBase.startsWith('http')
      ? `${rawBase}/chat/completions`
      : `https://${rawBase}/chat/completions`;
    const model = (settings && settings.dsModel) || 'deepseek-chat';
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 11000);
    try {
      const resp = await fetch(endpointUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ model, temperature: 0.4, max_tokens: maxTokens, messages }),
        signal: controller.signal
      });
      clearTimeout(timer);
      if (resp.ok) {
        const data = await resp.json();
        const text = data?.choices?.[0]?.message?.content ? String(data.choices[0].message.content).trim() : '';
        if (text) return { ok: true, text, source: `deepseek:${model}` };
      }
    } catch (_err) {
      clearTimeout(timer);
    }
  }

  try {
    const proxyRes = await callCloudBaseDeepSeekTutor({ messages, maxTokens, settings });
    if (proxyRes && proxyRes.ok && proxyRes.text) {
      return { ok: true, text: proxyRes.text, source: proxyRes.source || 'cloudbase_deepseek' };
    }
  } catch (_err) {}

  return { ok: false, text: '', source: 'unavailable' };
}

/**
 * 英语生词点查（未命中本地小学高频词典时调用一次并缓存）
 */
export async function lookupEnglishWordWithAI(word, settings = {}) {
  const clean = String(word || '').trim().toLowerCase().replace(/[^a-z'-]/g, '');
  if (!clean) return null;
  const sys =
    '你是小学二年级英语老师。请解释给定的英语单词，严格只输出 JSON：{"phonetic":"/音标/","meaning":"简洁小学中文释义(1-2个)","example":"1句5-8词极简生活例句","exampleCn":"例句中文"}。不要输出任何多余解释。';
  const res = await callSharedDeepSeekChat(
    [
      { role: 'system', content: sys },
      { role: 'user', content: clean }
    ],
    settings,
    180
  );
  if (res.ok && res.text) {
    const m = res.text.match(/\{[\s\S]*\}/);
    if (m) {
      try {
        const parsed = JSON.parse(m[0]);
        if (parsed.meaning) {
          return {
            phonetic: String(parsed.phonetic || '').slice(0, 48),
            meaning: String(parsed.meaning || '').slice(0, 80),
            example: String(parsed.example || `I know the word ${clean}.`).slice(0, 140),
            exampleCn: String(parsed.exampleCn || '').slice(0, 100),
            source: res.source
          };
        }
      } catch (_err) {}
    }
  }
  return null;
}

/**
 * 语文看图说话第 3 阶：为未用上的好词生成「别的常见生活场景」短例句（绝不替孩子写本题句子）
 */
export async function generateWordUsageInOtherScene(word, currentSceneHint = '', settings = {}) {
  const clean = String(word || '').trim();
  if (!clean) return '';
  const sys =
    '你是温柔耐心的二年级语文老师。请用给定词语造1句10-18字的小学生生活短例句，必须换一个完全不同的常见生活场景（绝不要使用当前题目里的场景），只输出那一句例句本身，不要引号和多余话。';
  const usr = `词语：${clean}\n请避开当前题目场景：${String(currentSceneHint || '').slice(0, 60)}`;
  const res = await callSharedDeepSeekChat(
    [
      { role: 'system', content: sys },
      { role: 'user', content: usr }
    ],
    settings,
    100
  );
  if (res.ok && res.text) {
    return res.text.replace(/^["“'「]+|["”'」]+$/g, '').trim().slice(0, 60);
  }
  return '';
}

/**
 * 学校作业报词听写：批量生成极短防同音歧义提示（每批 8 词防云函数 maxTokens 截断）
 */
export async function generateDictationHintsBatch(words = [], settings = {}) {
  const list = [...new Set((Array.isArray(words) ? words : []).map((w) => String(w || '').trim()).filter(Boolean))];
  if (list.length === 0) return {};
  const resultMap = {};
  const batchSize = 8;
  for (let i = 0; i < list.length; i += batchSize) {
    const chunk = list.slice(i, i + batchSize);
    const sys =
      '你是小学二年级语文老师。请为每个词语写一句超短口头听写消歧提示（6-12字，说明哪个字，例如“座椅：座位的座，椅子的椅”）。严格只输出 JSON 对象 {"词语":"短提示"}。';
    const res = await callSharedDeepSeekChat(
      [
        { role: 'system', content: sys },
        { role: 'user', content: chunk.join('、') }
      ],
      settings,
      320
    );
    if (res.ok && res.text) {
      const m = res.text.match(/\{[\s\S]*\}/);
      if (m) {
        try {
          const parsed = JSON.parse(m[0]);
          for (const w of chunk) {
            if (parsed[w]) resultMap[w] = String(parsed[w]).trim().slice(0, 28);
          }
        } catch (_err) {}
      }
    }
  }
  return resultMap;
}

/**
 * 数学第 4 阶：完整温柔讲透这道题（仅第 4 阶调用，不经防剧透过滤）
 */
export async function explainMathFullWithDad({ quest = {}, stage = null, standardAnswer = '', settings = {} }) {
  const qText = [
    stage ? `${stage.shortTag}·${stage.title}` : '',
    quest.title || '',
    quest.storyPrompt || quest.promptCn || quest.expression || ''
  ].filter(Boolean).join(' | ').slice(0, 320);

  const sys =
    '你是超级耐心温柔的陪学好爸爸。现在孩子已经认真读题、画过关键词并试过思路但还是卡住了，请你用 3-4 句超清晰口语把这道二年级数学题一步步完整讲透（包含算式与得数），最后鼓励他亲手把答案填上。不超过 120 个汉字。';
  const usr = `题目：${qText}\n参考答案与要点：${String(standardAnswer || '').slice(0, 200)}`;
  const res = await callSharedDeepSeekChat(
    [
      { role: 'system', content: sys },
      { role: 'user', content: usr }
    ],
    settings,
    240
  );
  if (res.ok && res.text) {
    return { ok: true, text: res.text.slice(0, 260), source: res.source };
  }
  return {
    ok: false,
    text: `来，爸爸一步一步讲给你听！${String(standardAnswer || '按刚才标出的数字和关系词列式算一下就可以啦').trim()}。弄懂以后亲手把答案填上，这题就过关啦！`,
    source: 'local_fallback'
  };
}

/**
 * 小鸟世界数学应用题：费曼语音说题 AI 点评（判断孩子是否讲出思考过程，授予小鸟 1.5x 暴击金焰）
 */
export async function evaluateMathVoiceExplain({ quest = {}, spokenText = '', settings = {} } = {}) {
  const clean = String(spokenText || '').trim();
  if (!clean) {
    return {
      ok: false,
      boostGranted: false,
      clarityStars: 1,
      praise: '还没听到你的声音哦，按住话筒用一两句话告诉 Roxy 你是怎么算出来的吧！',
      source: 'empty'
    };
  }

  const sys =
    '你是二年级数学超英搭档 Roxy。孩子刚刚做对了一道小学二年级应用题，并用语音口述了他的解题思路。' +
    '请你严格只输出 JSON：{"boostGranted":true或false,"clarityStars":1到3的整数,"praise":"35-65字极度温暖活泼的口语点评，先具体表扬他说对的关键一步，再祝贺小鸟获得暴击金焰；如果他说得太敷衍/明显在乱说，boostGranted设为false并温柔引导他再说一句第一步怎么算"}。' +
    '注意：二年级小朋友口语难免简单或有少量语音识别同音错字，只要大意能看出他的思考步骤，就果断给 boostGranted=true 和 2-3 星鼓励！';

  const usr = [
    `题目：${quest.title || ''} — ${quest.storyPrompt || ''}`,
    `陷阱要点：${quest.trapExplain || ''}`,
    `参考思路：${quest.hint || ''}（答案：${quest.answer ?? ''}）`,
    `孩子语音口述原话：${clean.slice(0, 260)}`
  ].join('\n');

  const res = await callSharedDeepSeekChat(
    [
      { role: 'system', content: sys },
      { role: 'user', content: usr }
    ],
    settings,
    220
  );

  if (res.ok && res.text) {
    const m = res.text.match(/\{[\s\S]*\}/);
    if (m) {
      try {
        const parsed = JSON.parse(m[0]);
        if (parsed && typeof parsed.praise === 'string' && parsed.praise.trim()) {
          return {
            ok: true,
            boostGranted: Boolean(parsed.boostGranted),
            clarityStars: Math.max(1, Math.min(3, parseInt(parsed.clarityStars, 10) || 2)),
            praise: parsed.praise.trim().slice(0, 140),
            source: res.source
          };
        }
      } catch (_err) {}
    }
  }

  // 本地离线/无密钥高精度降级评估：识别运算词、推理词或关键数字
  const hasLogicWord = /(先|再|然后|因为|所以|一共|还剩|加上|减去|乘|除|加|减|自己|来回|双|间隔|段|层|余|进一|多|少|差|一半|对折|买|付|找回|元|角|颗|人|条|辆)/.test(clean);
  const hasNum = /\d|[一二两三四五六七八九十百]/.test(clean);
  const meaningfulLen = clean.replace(/[\s，。！？,.!?]/g, '').length;
  const boostGranted = meaningfulLen >= 5 && (hasLogicWord || hasNum);

  return {
    ok: true,
    boostGranted,
    clarityStars: boostGranted ? (meaningfulLen >= 14 && hasLogicWord && hasNum ? 3 : 2) : 1,
    praise: boostGranted
      ? `太棒啦小侦探！你把“${clean.slice(0, 18)}${clean.length > 18 ? '…' : ''}”的思路讲得清清楚楚，简直像小老师！小鸟已附魔 🔥 1.5倍暴击金焰！`
      : '你已经迈出第一步啦！试试再多说一句“我先算了什么、再算了什么”，就能点亮 🔥 暴击金焰哦！',
    source: 'local_fallback'
  };
}
