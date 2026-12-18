// ============================================================================
// api-deepseek.js — DeepSeek Heuristic Mistake Tutor (2-Strike Hint Pulse)
// - Triggered when wrongStreak >= 2 on the same Math or Chinese quest
// - Returns <= 40 chars heuristic clue (English cheer + Chinese key thinking tip)
// - Immediate fallback to quest.local_hint if API key is empty or request times out
// ============================================================================

export async function fetchHeuristicHint({ quest, wrongAnswer, settings }) {
  const fallback =
    (quest && quest.local_hint) ||
    'Keep going! 先仔细读清题目要求，一步一步检查关键条件哦！';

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

  const questionSummary = [
    quest.title || '',
    quest.promptEn || '',
    quest.promptCn || quest.storyCn || quest.expression || quest.questionText || ''
  ]
    .filter(Boolean)
    .join(' | ');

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
          {
            role: 'system',
            content:
              '你是Rocket Girl超英小学二年级辅导助手。请针对孩子的错题给出不超过40字的启发式引导：必须以简短英文鼓励开头（如You got this!），接中文关键解题思路，绝对不能直接说出最终答案。'
          },
          {
            role: 'user',
            content: `二年级题目：${questionSummary}\n孩子刚才的错误尝试：${wrongAnswer || '答错了2次'}\n请给出40字以内的启发提示：`
          }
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
