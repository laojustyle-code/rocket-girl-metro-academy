// ============================================================================
// engine-tutor-guided.js — v43 爸爸分科 4 阶精准引导引擎（原题指认 + 零遮挡）
// - 数学：彩色逐句带读（默认讯飞 IAT 核对数字与字眼，可降级本地声波）→ 荧光圈关键词 → 分步骨架 → 完整讲透
// - 语文写字：语境组词唤记忆（不露字）→ 偏旁结构拆解 → 3 秒瞬时闪卡（收进易错字）→ 笔顺示范
// - 语文看图说话/写话：四要素逐问 → 3 节句式小火车（语音填入）→ 好词他景造句 → 半句接龙/听范例复述
// - 语文阅读理解：原文句子荧光高亮定位 → 缩小关键词 → 骨架 → 讲透
// ============================================================================

import { generateWordUsageInOtherScene, explainMathFullWithDad } from './api-deepseek.js?v=v50';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const OTHER_SCENE_WORD_HINTS = {
  碧绿的荷叶: '公园小池塘里，雨点在碧绿的荷叶上滚来滚去。',
  小心翼翼: '妈妈端着满满一碗热汤，小心翼翼地走上餐桌。',
  笑眯眯: '外公给我递来一颗大草莓，笑眯眯地点点头。',
  飞流直下: '假山上的小水帘飞流直下，溅起好多亮晶晶的水花。',
  五彩缤纷的彩虹: '夏天的午后雨刚停，天空挂起五彩缤纷的彩虹。',
  欢呼雀跃: '听说周末要去游乐园，同学们都欢呼雀跃！',
  无边无际: '坐飞机往窗外看，白云像一片无边无际的大海。',
  目瞪口呆: '魔术师变出十只小鸽子，大家看得目瞪口呆。',
  热心助人: '同桌忘带橡皮了，我热心助人把自己的借给他。',
  金黄的银杏叶: '秋风一吹，金黄的银杏叶像小扇子一样飘下来。',
  火红的枫叶: '我捡起一片火红的枫叶，夹进最喜欢的书里。',
  白茫茫: '冬天的早晨推开窗，操场上一片白茫茫的雪。',
  鹅毛大雪: '晚上窗外下起鹅毛大雪，路灯下像飞着小棉花。',
  齐心协力: '大扫除时，我们齐心协力把教室打扫得亮晶晶。',
  暖洋洋: '晒着冬日的太阳，浑身都感觉暖洋洋的。',
  兴高采烈: '放假啦，小朋友们兴高采烈地背起书包回家。',
  乌云密布: '天边突然乌云密布，估计马上就要下大雨啦。',
  专心致志: '哥哥在书桌前专心致志地拼乐高城堡。',
  津津有味: '晚饭的红烧肉真香，我吃得津津有味！',
  五颜六色: '花坛里开满了五颜六色的小花，好看极了。'
};

const OTHER_SCENE_CACHE_KEY = 'rg_other_scene_word_cache_v1';

function getOtherSceneCache() {
  try {
    return JSON.parse(window.localStorage.getItem(OTHER_SCENE_CACHE_KEY) || '{}') || {};
  } catch (_e) {
    return {};
  }
}

function setOtherSceneCache(cache) {
  try {
    window.localStorage.setItem(OTHER_SCENE_CACHE_KEY, JSON.stringify(cache));
  } catch (_e) {}
}

/**
 * 判定题目所属的爸爸分科辅导流类型
 */
export function detectTutorTrack(quest = {}) {
  if (!quest || typeof quest !== 'object') return 'general';
  const t = String(quest.type || '');
  const eng = String(quest._engine || '');
  if (t === 'hanzi_write' || t === 'word_dictation' || t === 'hw_dictation') return 'cn_write';
  if (t === 'story_picture' || t === 'picture_writing' || t === 'writing_photo') return 'cn_picture';
  if (t === 'reading_comprehension') return 'cn_reading';
  if (
    eng === 'english' ||
    quest._subject === 'en' ||
    ['spell_en', 'choice_en', 'pair_match', 'bin_sort', 'order_en', 'room_place', 'fruit_plate', 'ise_en', 'speak_sentence_en', 'en_reading'].includes(t)
  ) {
    return 'english';
  }
  if (
    eng === 'math_pad' ||
    eng === 'drag_tree' ||
    ['calc_pad', 'segment_diagram', 'convert_compare', 'dual_pay', 'enough_change', 'route_trace', 'facing_compass', 'matrix_fill', 'chant_equations', 'dot_array', 'magic_square', 'logic_choice', 'order_values', 'grid_map_fill'].includes(t)
  ) {
    return 'math';
  }
  if (
    eng === 'chinese' ||
    quest._subject === 'cn' ||
    ['choice_card', 'order_cards', 'splice_sentence'].includes(t)
  ) {
    return 'cn_basic';
  }
  return 'general';
}

/**
 * 扫描当前 #quest-stage 是否存在 >= 2 个可让孩子先“手指指认哪题不会”的子目标
 */
export function collectPickableTargets(stageRoot = document) {
  const root = stageRoot || document;
  // 1) 数学同页多题卡（未答对）
  const mathCards = Array.from(root.querySelectorAll('.math-batch-card:not(.is-solved-card)'));
  if (mathCards.length >= 2) {
    return mathCards.map((el) => ({
      el,
      kind: 'math_batch',
      index: Number(el.getAttribute('data-b-card') || 0),
      label: `第 ${Number(el.getAttribute('data-b-card') || 0) + 1} 题`
    }));
  }
  // 2) 语文听写多词卡（未答对）
  const dictCards = Array.from(root.querySelectorAll('.cn-dict-card:not(.is-ok)'));
  if (dictCards.length >= 2) {
    return dictCards.map((el, i) => ({
      el,
      kind: 'cn_dict',
      index: Number(el.getAttribute('data-dict-idx') ?? i),
      label: `第 ${Number(el.getAttribute('data-dict-idx') ?? i) + 1} 个词`
    }));
  }
  // 3) 阅读理解多小题圆点（未做完）
  const readDots = Array.from(root.querySelectorAll('.cn-read-dot:not(.is-done)'));
  if (readDots.length >= 2) {
    return readDots.map((el, i) => ({
      el,
      kind: 'cn_read_sub',
      index: Number(el.getAttribute('data-read-jump') ?? i),
      label: `第 ${Number(el.getAttribute('data-read-jump') ?? i) + 1} 小题`
    }));
  }
  // 4) 纯英文阅读理解多小题圆点（未做完）
  const enReadDots = Array.from(root.querySelectorAll('.en-read-dot:not(.is-done):not(.is-locked)'));
  if (enReadDots.length >= 2) {
    return enReadDots.map((el, i) => ({
      el,
      kind: 'en_read_sub',
      index: Number(el.getAttribute('data-enr-jump') ?? i),
      label: `第 ${Number(el.getAttribute('data-enr-jump') ?? i) + 1} 小题`
    }));
  }
  return [];
}

/**
 * 中文数字转阿拉伯数字字符串（专用于核对孩子口读数学题干里的数字是否漏读/读错）
 */
export function normalizeChineseNumbers(raw = '') {
  let s = String(raw || '').replace(/两/g, '二').replace(/〇/g, '零');
  const dMap = { 零: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  const parseCnChunk = (chunk) => {
    let total = 0;
    let cur = 0;
    for (const ch of chunk) {
      if (ch in dMap) {
        cur = dMap[ch];
      } else if (ch === '十') {
        total += (cur === 0 ? 1 : cur) * 10;
        cur = 0;
      } else if (ch === '百') {
        total += (cur === 0 ? 1 : cur) * 100;
        cur = 0;
      }
    }
    return total + cur;
  };
  // 先替换含十/百的复合中文数字
  s = s.replace(/[一二三四五六七八九]?百(?:零?[一二三四五六七八九]?十?[一二三四五六七八九]?)?|[一二三四五六七八九]?十[一二三四五六七八九]?/g, (m) => {
    if (m.length === 1 && m !== '十') return m;
    return String(parseCnChunk(m));
  });
  // 再替换单个中文数字
  s = s.replace(/[零一二三四五六七八九]/g, (m) => String(dMap[m]));
  return s;
}

/**
 * 核对孩子朗读数学题干的转写文本（纯函数，方便单元测试与 QA 注入）
 */
export function verifyMathReadingMatch(stemText = '', spokenText = '') {
  const cleanStem = String(stemText || '').replace(/\s+/g, '');
  const cleanSpoken = normalizeChineseNumbers(String(spokenText || '').replace(/\s+/g, ''));
  const normStem = normalizeChineseNumbers(cleanStem);

  const reqNums = [...new Set(normStem.match(/\d+(?:\.\d+)?/g) || [])];
  const matchedNums = [];
  const missingNums = [];
  for (const n of reqNums) {
    if (cleanSpoken.includes(n)) matchedNums.push(n);
    else missingNums.push(n);
  }
  const numOk = reqNums.length === 0 || matchedNums.length / reqNums.length >= 0.75;

  const stemHanzi = (cleanStem.match(/[\u4e00-\u9fa5]/g) || []);
  const spokenHanzi = (cleanSpoken.match(/[\u4e00-\u9fa5]/g) || []);
  const uniqStem = [...new Set(stemHanzi)];
  const spokenSet = new Set(spokenHanzi);
  let hitHanzi = 0;
  for (const ch of uniqStem) {
    if (spokenSet.has(ch)) hitHanzi += 1;
  }
  const hanziRate = uniqStem.length > 0 ? hitHanzi / uniqStem.length : 1;
  const lenOk = uniqStem.length === 0 || spokenHanzi.length >= Math.max(2, Math.floor(uniqStem.length * 0.4));
  const pass = numOk && (hanziRate >= 0.45 || (matchedNums.length === reqNums.length && lenOk));

  let feedback = '';
  if (pass) {
    feedback = '读得非常清楚完整！关键数字一个没漏，真棒！';
  } else if (missingNums.length > 0) {
    feedback = `刚才好像漏读了数字【${missingNums.slice(0, 3).join('、')}】哦，再看着彩色字大声念一遍！`;
  } else {
    feedback = '好像还有几句没念出来呢，跟着变色句子再慢读一遍试试～';
  }

  return {
    pass,
    matchedNums,
    missingNums,
    hanziRate: Math.round(hanziRate * 100),
    feedback
  };
}

/**
 * 把数学题干按短句切成 2-4 段并套蓝/橙/绿三色高亮 HTML
 */
export function buildColoredSegmentsHtml(stemText = '') {
  const s = String(stemText || '').trim();
  const parts = s.match(/[^，。！？；,!?;\n]+[，。！？；,!?;\n]?/g) || [s];
  const cleanParts = parts.map((p) => p.trim()).filter(Boolean);
  return cleanParts
    .map((seg, i) => `<span class="tutor-seg tutor-seg-${i % 3}">${esc(seg)}</span>`)
    .join('');
}

/**
 * 在原数学题干上打荧光笔圈画：数字/单位（黄圈）、关系关键词（橙底）、末句问句（绿双下划线）
 */
export function buildKeywordHighlightHtml(stemText = '') {
  const s = String(stemText || '').trim();
  const escaped = esc(s);
  const relPattern = /(一共|总共|合计|比[^，。！？]{1,6}[多少长短高矮重轻]|还差|还剩|剩下|找回|够不够|平均|每[排个行盒组袋次天人瓶支本盘]|买来|卖出|拿走|原来|现在|面向|左转|右转|向后转|东南|东北|西南|西北|朝东|朝南|朝西|朝北)/g;
  const numPattern = /(\d+(?:\.\d+)?(?:元|角|分|个|只|排|行|盒|组|袋|米|厘米|块|颗|支|本|张|人|天|次|辆|名)?)/g;

  // 先识别问句末尾分句（不跨越逗号，避免整句都被包进 tutor-hl-ask）
  const askMatch = escaped.match(/([^，,。！？?!\n]*[？?]|(?:多少|几个|几元|几角|够吗|面向哪|在哪里|是什么)[^，,。！？?!\n]*)$/);
  let bodyPart = escaped;
  let askPart = '';
  if (askMatch && askMatch.index !== undefined && askMatch[0].length >= 2) {
    bodyPart = escaped.slice(0, askMatch.index);
    askPart = askMatch[0];
  }

  const encodeToken = (idx) => {
    // 仅使用私有区字母编码，绝不含 0-9 数字，防止后续数字正则误匹配占位符
    let code = '';
    let n = idx;
    do {
      code = String.fromCharCode(97 + (n % 26)) + code;
      n = Math.floor(n / 26) - 1;
    } while (n >= 0);
    return `\uE000${code}\uE001`;
  };

  const paintInline = (chunk) => {
    const tokens = [];
    let tmp = chunk.replace(relPattern, (m) => {
      const idx = tokens.push(`<mark class="tutor-hl-rel">${m}</mark>`) - 1;
      return encodeToken(idx);
    });
    tmp = tmp.replace(numPattern, (m) => {
      const idx = tokens.push(`<mark class="tutor-hl-num">${m}</mark>`) - 1;
      return encodeToken(idx);
    });
    const tokenMap = new Map(tokens.map((val, i) => [encodeToken(i), val]));
    return tmp.replace(/\uE000[a-z]+\uE001/g, (ph) => tokenMap.get(ph) || '');
  };

  return `${paintInline(bodyPart)}${askPart ? `<span class="tutor-hl-ask">${paintInline(askPart)}</span>` : ''}`;
}

/**
 * 为纯计算算式高对比标色运算符号（防把 + 看成 ×）
 */
export function buildColoredMathExprHtml(exprText = '') {
  return esc(String(exprText || '')).replace(/([+\-×÷=＋－])/g, '<span class="tutor-op-hl">$1</span>');
}

/**
 * 为看图说话/写话构建 3 节「句式小火车」数据
 */
export function buildSentenceTrainData(quest = {}) {
  if (Array.isArray(quest.storyStarters) && quest.storyStarters.length >= 2) {
    return quest.storyStarters.slice(0, 3).map((raw, i) => ({
      label: ['第 1 节 · 开头', '第 2 节 · 经过', '第 3 节 · 结尾'][i] || `第 ${i + 1} 节`,
      cue: String(raw || '').replace(/【[^】]+】/, '').trim(),
      value: ''
    }));
  }
  const tip = String(quest.patternTip || '').trim();
  const fe = quest.fourElements || {};
  return [
    { label: '第 1 节 · 开头', cue: fe.time || fe.where ? `先说什么时候、谁在哪里：${[fe.time, fe.who, fe.where].filter(Boolean).join(' · ')}` : (tip || '什么时候，谁在什么地方……'), value: '' },
    { label: '第 2 节 · 经过', cue: fe.what ? `接着说发生了什么事（提示：${fe.what}）` : '它看见了什么？做了什么动作？', value: '' },
    { label: '第 3 节 · 结尾', cue: '最后结果怎么样？大家心里什么心情？', value: '' }
  ];
}

/**
 * 为看图说话/写话构建第 1 阶四要素逐问短卡
 */
export function buildFourElementQuestions(quest = {}) {
  const fe = quest.fourElements || {};
  const optText = (Array.isArray(quest.elementOptions) && quest.elementOptions[0] && quest.elementOptions[0].text) || '';
  return [
    {
      q: '① 先看画面整体：这是什么时候、在哪里？',
      hint: fe.time || fe.where ? `${fe.time || ''} ${fe.where || ''}`.trim() : (optText.slice(0, 18) || quest.local_hint || '看看天气、背景和季节吧！')
    },
    {
      q: '② 再看图里主角：是谁在干什么动作？',
      hint: fe.who || fe.what ? `${fe.who || ''} ${fe.what || ''}`.trim() : '找一找人物或小动物的手和身体动作！'
    },
    {
      q: '③ 最后看情绪：它们表情或心情怎么样？',
      hint: '是开心笑眯眯、着急、惊讶，还是暖暖的感动？'
    }
  ];
}

/**
 * 获取“好词他景造句”示范句（本地预设优先，否则调 DeepSeek 并缓存）
 */
export async function getOtherSceneExample(word, quest = {}, settings = {}) {
  const clean = String(word || '').trim();
  if (!clean) return '';
  if (OTHER_SCENE_WORD_HINTS[clean]) return OTHER_SCENE_WORD_HINTS[clean];
  const cache = getOtherSceneCache();
  if (cache[clean]) return cache[clean];
  const aiSent = await generateWordUsageInOtherScene(clean, quest.title || quest.promptCn || '', settings);
  if (aiSent) {
    cache[clean] = aiSent;
    setOtherSceneCache(cache);
    return aiSent;
  }
  return `在平时的生活里，我们也可以这样用“${clean}”——比如放学和好朋友玩的时候！你试试放到这幅画里怎么说？`;
}

/**
 * 在阅读理解短文中定位最相关的 1–2 个句子索引
 */
export function findBestPassageSentenceIndices(quest = {}, subIdx = 0) {
  const subs = Array.isArray(quest.subQuestions) ? quest.subQuestions : [];
  const cur = subs[subIdx];
  const paragraphs = Array.isArray(quest.paragraphs) ? quest.paragraphs : [];
  if (!cur || paragraphs.length === 0) return [];

  const promptAndTpl = `${cur.prompt || ''} ${cur.template || ''}`;
  const quotedTerms = [];
  const qRe = /[“"「『《]([^”"」』》]{1,12})[”"」』》]/g;
  let m;
  while ((m = qRe.exec(promptAndTpl)) !== null) {
    const t = String(m[1] || '').trim();
    if (t) quotedTerms.push(t);
  }

  const targetTexts = [];
  if (cur.prompt) targetTexts.push(cur.prompt);
  if (cur.template) targetTexts.push(cur.template);
  if (cur.kind === 'fill' && Array.isArray(cur.blanks)) {
    cur.blanks.forEach((b) => { if (b.answer) targetTexts.push(b.answer); });
  } else if (cur.kind === 'oral') {
    if (Array.isArray(cur.keyPoints)) targetTexts.push(...cur.keyPoints);
    if (cur.sampleAnswer) targetTexts.push(cur.sampleAnswer);
  } else if (cur.answer && Array.isArray(cur.options)) {
    const opt = cur.options.find((o) => o.id === cur.answer);
    if (opt && opt.text) targetTexts.push(opt.text);
  }

  const stopRe = /^(什么|哪一|哪些|怎么|为什|文中|短文|填空|句子|一个|我们|他们|不是|没有|正确|下面|下列|意思|相近|写出|找出|近义|反义|读一|想一|根据)$/;
  const kwRaw = targetTexts.join(' ');
  const bigrams = new Set();
  const hanziChunks = kwRaw.match(/[\u4e00-\u9fa5]{2,}/g) || [];
  hanziChunks.forEach((chunk) => {
    for (let i = 0; i <= chunk.length - 2; i++) {
      const bg = chunk.slice(i, i + 2);
      if (!stopRe.test(bg)) bigrams.add(bg);
    }
  });
  const chars = [...new Set((targetTexts.join('').match(/[\u4e00-\u9fa5]/g) || []))];

  const scored = [];
  let firstFallback = null;
  paragraphs.forEach((p, pi) => {
    const sents = String(p || '').match(/[^。！？；]+[。！？；]?/g) || [String(p || '')];
    sents.forEach((s, si) => {
      const id = `${pi}_${si}`;
      if (!firstFallback) firstFallback = id;
      let score = 0;
      quotedTerms.forEach((qt) => {
        if (s.includes(qt)) score += 8;
        else if (qt.length >= 2 && s.includes(qt.slice(0, 2))) score += 4;
      });
      bigrams.forEach((bg) => { if (s.includes(bg)) score += 3; });
      chars.forEach((ch) => { if (s.includes(ch)) score += 0.5; });
      scored.push({ id, score });
    });
  });
  scored.sort((a, b) => b.score - a.score);
  const top = scored.filter((x) => x.score >= 2).slice(0, 2).map((x) => x.id);
  if (top.length > 0) return top;
  if (scored.length > 0 && scored[0].score > 0) return [scored[0].id];
  return firstFallback ? [firstFallback] : [];
}

/**
 * 在纯英文阅读短文中定位最相关的 1–2 个句子 ID `${pi}_${si}`
 */
export function findBestEnglishPassageSentenceIndices(quest = {}, subIdx = 0) {
  const subs = Array.isArray(quest.subQuestions) ? quest.subQuestions : [];
  const cur = subs[subIdx];
  const paragraphs = Array.isArray(quest.paragraphs) ? quest.paragraphs : [];
  if (!cur || paragraphs.length === 0) return [];

  const stopWords = new Set([
    'the', 'is', 'am', 'are', 'was', 'were', 'a', 'an', 'in', 'on', 'at', 'to', 'of', 'for', 'from',
    'and', 'or', 'but', 'with', 'who', 'what', 'where', 'when', 'why', 'how', 'does', 'did', 'do',
    'her', 'his', 'she', 'he', 'it', 'they', 'them', 'this', 'that', 'these', 'those', 'there',
    'story', 'passage', 'about', 'can', 'will', 'has', 'have', 'had', 'not', 'yes', 'no', 'one'
  ]);

  const rawParts = [String(cur.prompt || '')];
  if (cur.kind === 'choice' && cur.answer && Array.isArray(cur.options)) {
    const opt = cur.options.find((o) => o.id === cur.answer);
    if (opt && opt.text) rawParts.push(opt.text);
  } else if (cur.answer) {
    rawParts.push(String(cur.answer));
  }

  const promptWords = [...new Set(
    (String(cur.prompt || '').toLowerCase().match(/[a-z]{2,}/g) || []).filter((w) => !stopWords.has(w))
  )];
  const ansWords = [...new Set(
    (rawParts.slice(1).join(' ').toLowerCase().match(/[a-z]{2,}/g) || []).filter((w) => !stopWords.has(w))
  )];

  const scored = [];
  let firstFallback = null;
  paragraphs.forEach((p, pi) => {
    const sents = String(p || '').match(/[^.!?]+[.!?]?/g) || [String(p || '')];
    sents.forEach((s, si) => {
      const clean = s.trim();
      if (!clean) return;
      const id = `${pi}_${si}`;
      if (!firstFallback) firstFallback = id;
      const low = clean.toLowerCase();
      let score = 0;
      promptWords.forEach((w) => {
        if (low.includes(w)) score += 3;
        else if (w.length >= 4 && low.includes(w.slice(0, 4))) score += 1.5;
      });
      ansWords.forEach((w) => {
        if (low.includes(w)) score += 4;
      });
      scored.push({ id, score });
    });
  });

  scored.sort((a, b) => b.score - a.score);
  const best = scored.filter((x) => x.score >= 3).slice(0, 2).map((x) => x.id);
  if (best.length > 0) return best;
  if (scored.length > 0 && scored[0].score > 0) return [scored[0].id];
  return firstFallback ? [firstFallback] : [];
}

/**
 * 语文基础选择/填空题 2 阶引导（绝不直接透露答案）
 */
export function buildCnBasicHintCopy(quest = {}) {
  const prompt = String(quest.promptCn || quest.title || '').replace(/<[^>]+>/g, '');
  let focusTip = '先从头到尾慢读一遍题目，圈出问的是“正确”还是“错误”哦！';
  if (/量词/.test(prompt)) {
    focusTip = '把每个词和选项连起来大声读一读，听听哪个量词搭起来最顺口！比如“一棵树、一只船”～';
  } else if (/多音字|读音|拼音/.test(prompt)) {
    focusTip = '看清词语的意思再定读音！同一个字在不同意思下读音可能完全不一样，轻声念出来试试。';
  } else if (/近义词/.test(prompt)) {
    focusTip = '先想想原词是什么意思，把选项代回句子里看看意思有没有变！';
  } else if (/反义词/.test(prompt)) {
    focusTip = '找一对意思刚好相反的词，先把明显不对的排除掉！';
  } else if (/错|不正确|没有/.test(prompt)) {
    focusTip = '⚠️ 小心陷阱！这题找的是【不对】的那一个，先逐个检查！';
  } else if (/全部填对|都正确|正确/.test(prompt)) {
    focusTip = '三个空要【全部】检查完，哪怕只有一个空搭不上也不能选哦！';
  } else if (/排序|顺序/.test(prompt)) {
    focusTip = '先找出“谁先发生、最后怎么收尾”，用句号和连接词串起来读一遍！';
  }

  let rawExtra = String(quest.local_hint || quest.scaffold || quest.tip || '').trim();
  // 防泄底：脱敏可能包含正确答案选项编号的内容
  rawExtra = rawExtra.replace(/(答案是?|选)\s*[A-D]/gi, '再检查一遍');
  const step2 = rawExtra
    ? `排除法小提示：${rawExtra}`
    : '排除法小妙招：一个选项一个选项代进去读，先划掉明显别扭的，再把剩下的对比一次！';
  return { step1: focusTip, step2 };
}

/**
 * 本地麦克风持续音量检测（当 mathReadCheckMode === 'volume' 或讯飞降级时使用）
 */
export async function runLocalVolumeReadCheck({ targetMs = 2800, onProgress, onDone } = {}) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    onDone?.({ ok: false, reason: '当前设备暂不支持麦克风，可直接点“我已大声读完”' });
    return () => {};
  }
  let stream = null;
  let audioCtx = null;
  let rafId = 0;
  let stopped = false;

  const stop = (finish = false, ok = false) => {
    if (stopped) return;
    stopped = true;
    if (rafId) cancelAnimationFrame(rafId);
    try { stream?.getTracks().forEach((t) => t.stop()); } catch (_e) {}
    try { audioCtx?.close(); } catch (_e) {}
    if (finish) onDone?.({ ok, reason: ok ? '听到你大声读题啦，真棒！' : '已停止收音' });
  };

  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const Ctx = window.AudioContext || window.webkitAudioContext;
    audioCtx = new Ctx();
    const src = audioCtx.createMediaStreamSource(stream);
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 512;
    src.connect(analyser);
    const data = new Uint8Array(analyser.frequencyBinCount);
    let voicedMs = 0;
    let lastTs = performance.now();

    const tick = () => {
      if (stopped) return;
      const now = performance.now();
      const dt = Math.min(120, now - lastTs);
      lastTs = now;
      analyser.getByteFrequencyData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) sum += data[i];
      const avg = sum / data.length;
      if (avg >= 12) voicedMs += dt;
      const pct = Math.min(100, Math.round((voicedMs / targetMs) * 100));
      onProgress?.(pct);
      if (voicedMs >= targetMs) {
        stop(true, true);
        return;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  } catch (_err) {
    stop(false, false);
    onDone?.({ ok: false, reason: '未能打开麦克风，可点“我已大声读完”继续' });
  }
  return () => stop(false, false);
}

/**
 * 写字引导第 1/2 阶文案生成（严格绝不出现目标字形本身）
 */
export function buildCnWriteHintCopy(quest = {}, activeWordItem = null, charIdx = 0) {
  const isDict = quest.type === 'word_dictation' || quest.type === 'hw_dictation';
  if (isDict && activeWordItem) {
    const rawWord = String(activeWordItem.word || '').trim();
    const chars = Array.from(rawWord).filter((c) => /[\u4e00-\u9fa5]/.test(c));
    const safeIdx = chars.length > 0 ? Math.max(0, Math.min(chars.length - 1, Number(charIdx) || 0)) : 0;
    const masked = '☐'.repeat(rawWord.length || 2);
    return {
      targetChar: chars[safeIdx] || rawWord[0] || '',
      chars: chars.length > 0 ? chars : (rawWord ? [rawWord[0]] : []),
      charIdx: safeIdx,
      targetWord: rawWord,
      pinyin: activeWordItem.pinyin || '',
      tip: String(activeWordItem.tip || '').split(rawWord).join(masked),
      step1: `先想一想拼音【${activeWordItem.pinyin || ''}】，意思提示：${String(activeWordItem.context || activeWordItem.hint || '常用二年级词语').split(rawWord).join(masked)}。`,
      step2: `拆开记避坑：${String(activeWordItem.tip || '注意左右/上下结构和容易漏的点画哦！').split(rawWord).join(masked)}`
    };
  }
  const ch = String(quest.char || '').trim();
  const maskedWord = String(quest.word || '').split(ch).join('☐');
  const cleanTip = String(quest.tip || '注意部首和关键笔画位置！').split(ch).join('这个字');
  return {
    targetChar: ch,
    chars: ch ? [ch] : [],
    charIdx: 0,
    targetWord: ch,
    pinyin: quest.pinyin || '',
    tip: cleanTip,
    step1: `先唤起记忆：读音【${quest.pinyin || ''}】，熟词【${maskedWord || '常用词'}】，想想平时在哪里见过它？`,
    step2: `拆偏旁结构：【${quest.structure || '注意间架结构'}】，偏旁是【${quest.radical || '部首'}】。避坑口诀：${cleanTip}`
  };
}

export { explainMathFullWithDad };
