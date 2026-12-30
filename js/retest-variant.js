// ============================================================================
// retest-variant.js — 严格防试错判定与房末「同考点换数变式」生成器 (v47)
// - 杜绝背原题答案：优先使用题目预制的 retestVariant；无预制时走同属性算式换数/选项打乱
// - 语文开放表达题（看图说话、看图写话、古诗背诵）保持宽松友好
// ============================================================================

const LOOSE_OPEN_TYPES = new Set([
  'story_picture',
  'picture_writing',
  'writing_photo',
  'ise_poem'
]);

/**
 * 是否执行「最多错 2 次 + 房末换数复仇」严格防试错策略
 */
export function isStrictAntiGuessQuest(quest = {}) {
  if (!quest || typeof quest !== 'object') return false;
  if (LOOSE_OPEN_TYPES.has(String(quest.type || ''))) return false;
  return true;
}

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function seededShuffle(list, seedNum = 17) {
  const arr = [...list];
  let s = Math.abs(Number(seedNum) || 17) + 1;
  for (let i = arr.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) % 4294967296;
    const j = s % (i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * 兜底通用算式换数器：仅对无预制 retestVariant 的纯 calc_pad 算式生效
 * 尽量保持相同的运算符与考点陷阱（如 ×0、两位数减法、乘加乘减），确保新答案 >= 0 且 ≠ 原答案
 */
function tryGenerateMathCalcVariant(q) {
  const raw = String(q.expression || '').replace(/＝/g, '=').replace(/×/g, '×').replace(/x/gi, '×').replace(/−/g, '-').trim();
  const origAns = Number(q.answer);
  if (!Number.isFinite(origAns)) return null;

  // 1) 含 0 陷阱：a + 0 × b = / a × 0 + b =
  let m = raw.match(/^(\d+)\s*\+\s*0\s*×\s*(\d+)\s*=\s*$/);
  if (m) {
    const a = Math.max(2, Number(m[1]) + 2);
    const b = Math.max(2, Number(m[2]) + 1);
    if (a !== origAns) {
      return { expression: `${a} + 0 × ${b} =`, answer: a, explanation: `先算 0 × ${b} = 0，再算 ${a} + 0 = ${a}` };
    }
  }

  // 2) a × b - c = 或 a × b + c =
  m = raw.match(/^(\d+)\s*×\s*(\d+)\s*([+-])\s*(\d+)\s*=\s*$/);
  if (m) {
    const a = Math.min(9, Math.max(2, Number(m[1]) + (Number(m[1]) >= 8 ? -1 : 1)));
    const b = Math.min(9, Math.max(2, Number(m[2])));
    const op = m[3];
    let c = Number(m[4]);
    let nextAns = op === '+' ? a * b + c : a * b - c;
    if (nextAns < 0 || nextAns === origAns) {
      c = Math.max(1, c + 1);
      nextAns = op === '+' ? a * b + c : a * b - c;
    }
    if (nextAns >= 0 && nextAns !== origAns) {
      const mid = a * b;
      return {
        expression: `${a} × ${b} ${op} ${c} =`,
        answer: nextAns,
        explanation: `先算乘法 ${a} × ${b} = ${mid}，再算 ${mid} ${op} ${c} = ${nextAns}`
      };
    }
  }

  // 3) a × b =
  m = raw.match(/^(\d+)\s*×\s*(\d+)\s*=\s*$/);
  if (m) {
    const a = Number(m[1]) >= 9 ? 8 : Number(m[1]) + 1;
    const b = Number(m[2]) <= 2 ? 3 : Number(m[2]) - 1;
    const nextAns = a * b;
    if (nextAns !== origAns) {
      return { expression: `${a} × ${b} =`, answer: nextAns, explanation: `乘法口诀：${a} × ${b} = ${nextAns}` };
    }
  }

  // 4) a + b =
  m = raw.match(/^(\d+)\s*\+\s*(\d+)\s*=\s*$/);
  if (m) {
    const a = Number(m[1]) + 3;
    const b = Number(m[2]) + (Number(m[2]) > 15 ? -2 : 2);
    const nextAns = a + b;
    if (nextAns !== origAns && nextAns <= 100) {
      return { expression: `${a} + ${b} =`, answer: nextAns, explanation: `${a} + ${b} = ${nextAns}` };
    }
  }

  // 5) a - b =
  m = raw.match(/^(\d+)\s*-\s*(\d+)\s*=\s*$/);
  if (m) {
    let a = Number(m[1]) + 2;
    let b = Number(m[2]) + 1;
    if (a > 100) a = Number(m[1]) - 1;
    if (a > b && a - b !== origAns) {
      return { expression: `${a} - ${b} =`, answer: a - b, explanation: `${a} - ${b} = ${a - b}` };
    }
  }

  return null;
}

/**
 * 构建房末「同考点换数变式」复仇题
 */
export function buildRetestVariantQuest(origQuest, { wrongWords = [], seed = 0 } = {}) {
  if (!origQuest || typeof origQuest !== 'object') return origQuest;
  const origId = origQuest._origQuestId || origQuest.id;
  const salt = (seed || Date.now()) % 997;

  // 保存元信息
  const metaBase = {
    _subject: origQuest._subject,
    _engine: origQuest._engine,
    _sourceKey: origQuest._sourceKey,
    _sourceData: origQuest._sourceData,
    _origQuestId: origId,
    _isRetestVariant: true,
    _retestTag: '🔄 换数变式复仇'
  };

  // 优先级 1：题库预制同考点孪生变式 retestVariant
  if (origQuest.retestVariant && typeof origQuest.retestVariant === 'object') {
    const base = deepClone(origQuest);
    const rv = deepClone(origQuest.retestVariant);
    delete base.retestVariant;
    const merged = {
      ...base,
      ...rv,
      ...metaBase,
      id: `${origId}__retest_${salt.toString(36)}`,
      title: `${String(rv.title || origQuest.title || '变式挑战').replace(/^🔄\s*/, '')}`
    };
    return merged;
  }

  // 优先级 2：纯算式通用换数
  if (origQuest.type === 'calc_pad' && !origQuest.storyPrompt && !origQuest.tableRows && !origQuest.extraSlots) {
    const gen = tryGenerateMathCalcVariant(origQuest);
    if (gen) {
      const cloned = deepClone(origQuest);
      delete cloned.retestVariant;
      return {
        ...cloned,
        ...gen,
        ...metaBase,
        id: `${origId}__retest_${salt.toString(36)}`,
        title: `变式：${String(origQuest.title || '计算题').slice(0, 18)}`
      };
    }
  }

  // 优先级 3：听写仅拎出错词二次报词
  if (origQuest.type === 'word_dictation' && Array.isArray(wrongWords) && wrongWords.length > 0 && Array.isArray(origQuest.words)) {
    const wrongSet = new Set(wrongWords.map((w) => String(w || '').trim()));
    const subset = origQuest.words.filter((w) => wrongSet.has(String(w.word || '').trim()));
    if (subset.length > 0) {
      const cloned = deepClone(origQuest);
      cloned.words = subset;
      return {
        ...cloned,
        ...metaBase,
        _retestTag: '🔄 错词二次听写',
        id: `${origId}__retest_${salt.toString(36)}`,
        title: `听写复仇 · 专攻 ${subset.length} 个易错词`
      };
    }
  }

  // 优先级 4：选择题打乱选项顺序 / 英语拼写打乱词序
  const cloned = deepClone(origQuest);
  delete cloned.retestVariant;
  if (Array.isArray(cloned.options) && cloned.options.length >= 2) {
    cloned.options = seededShuffle(cloned.options, salt + origId.length);
  }
  if (cloned.type === 'spell_en' && Array.isArray(cloned.words) && cloned.words.length >= 2) {
    cloned.words = seededShuffle(cloned.words, salt + origId.length);
  }
  return {
    ...cloned,
    ...metaBase,
    id: `${origId}__retest_${salt.toString(36)}`,
    _retestTag: '🔄 错题重战复仇'
  };
}
