// ============================================================================
// curriculum-stages.js — 严格按沪教版（五四制）二年级上册数学 7 个单元为主线，
// 一对一构建大都会 7 大关卡（搭配 Little Fox 原版 7 位独立 3D 反派），
// 每关同步融入同期学习的【高思数学 + 语文(含看图故事与口头表达) + 英语(含同主题课外拓展)】：
//   第1关 = 数学一单元：100以内加减法（+3进阶） + 语文U1+双口头表达 + 英语U1–2+课外词 [Weatherman]
//   第2关 = 数学二单元：欢乐购物街（+3进阶）    + 语文U2+双口头表达 + 英语U3–4+课外词 [Bonnie Bones]
//   第3关 = 数学三单元：表内乘法（+7高难进阶）  + 语文U3–4+双表达   + 英语U5–6+课外词 [Dr. Odd]
//   第4关 = 数学四单元：我的学校我的家（+2进阶）+ 语文U5+双口头表达 + 英语U7–8+热带水果 [Thunderhawk]
//   第5关 = 数学五单元：分类（+2进阶）          + 语文U6–7上+双表达 + 英语U8+浆果水果  [Bubbles]
//   第6关 = 数学六单元：数学广场（+3进阶）      + 语文U7中+双表达   + 英语U9+感官进阶  [Professor Ditto]
//   第7关 = 数学七单元：期末总复习（+2压轴）    + 语文U7下+压轴演讲 + 英语U9–10+谜语  [Freddie Freeze]
// ============================================================================

export const SOURCE_DATA_FILES = {
  zone1: 'data/zone1_math_u5.json',
  zone2: 'data/zone2_cn_u7.json',
  zone3: 'data/zone3_math_u1_u3.json',
  zone4: 'data/zone4_math_u2.json',
  zone5: 'data/zone5_math_u4.json',
  zone6: 'data/zone6_cn_u1_u6.json',
  zone7: 'data/zone7_english_u1_u9.json',
  math_u6_u7: 'data/math_u6_u7_extra.json',
  math_challenge: 'data/math_challenge_extra.json',
  cn_story: 'data/cn_story_picture.json',
  en_vocab: 'data/en_vocab_expand.json',
  en_challenge: 'data/en_challenge_pack.json',
  cn_dictation: 'data/cn_dictation_pack.json',
  cn_reading: 'data/cn_reading_pack.json',
  cn_writing: 'data/writing/cn_writing_workshop.json'
};

export const CURRICULUM_STAGES = [
  {
    id: 'stage1',
    shortTag: '第1关',
    weeks: '第一单元',
    code: '第1关 · 数学一单元（同步语U1 / 英U1–2）',
    title: '100以内加减法',
    desc: '数学U1退位减+3道进阶 · 语文U1看图故事+小水珠口头表达 · 英语U1–2+卧室拓展词',
    subjectTags: [
      { key: 'math', label: '数 U1+进阶', cls: 'subj-math' },
      { key: 'cn', label: '语 U1+口语', cls: 'subj-cn' },
      { key: 'en', label: '英 U1–2+拼写口语', cls: 'subj-en' }
    ],
    bgClass: 'zone-bg-sky',
    villainName: 'Weatherman',
    villainAsset: 'villain_weatherman',
    briefAudio: 'brief_stage1.mp3',
    briefText:
      'Rocket Girl, this is Mayor Bloom! Weatherman summoned a storm over Metro Square! Crack 100-range subtraction & smart word problems, unlock Chinese Unit 1 codes & storytelling, and tidy up your morning & room in English!',
    pinX: 60,
    pinY: 18,
    priority: false,
    sources: ['zone3', 'math_challenge', 'zone6', 'cn_story', 'cn_dictation', 'cn_reading', 'cn_writing', 'zone7', 'en_vocab', 'en_challenge'],
    items: [
      // 数学 一单元：基础 + 3道思维进阶（共14题）
      { src: 'zone3', id: 'z3_q15', subject: 'math', engine: 'math_pad' },
      { src: 'zone3', id: 'z3_q16', subject: 'math', engine: 'math_pad' },
      { src: 'math_challenge', id: 'mc_u1_01', subject: 'math', engine: 'math_pad' },
      { src: 'zone3', id: 'z3_q17', subject: 'math', engine: 'math_pad' },
      { src: 'zone3', id: 'z3_q18', subject: 'math', engine: 'math_pad' },
      { src: 'zone3', id: 'z3_q19', subject: 'math', engine: 'math_pad' },
      { src: 'zone3', id: 'z3_q20', subject: 'math', engine: 'math_pad' },
      { src: 'math_challenge', id: 'mc_u1_03', subject: 'math', engine: 'math_pad' },
      { src: 'zone3', id: 'z3_q21', subject: 'math', engine: 'math_pad' },
      { src: 'zone3', id: 'z3_q22', subject: 'math', engine: 'math_pad' },
      { src: 'zone3', id: 'z3_q23', subject: 'math', engine: 'math_pad' },
      { src: 'zone3', id: 'z3_q24', subject: 'math', engine: 'math_pad' },
      { src: 'zone3', id: 'z3_q25', subject: 'math', engine: 'math_pad' },
      { src: 'math_challenge', id: 'mc_u1_02', subject: 'math', engine: 'math_pad' },
      // 语文 一单元：听写2组 + 阅读理解1篇 + 看图说话 + 压轴看图写话 + 古诗/课文/多音字（共14题）
      { src: 'cn_dictation', id: 'dict_s1_1', subject: 'cn', engine: 'chinese' },
      { src: 'cn_dictation', id: 'dict_s1_2', subject: 'cn', engine: 'chinese' },
      { src: 'cn_reading', id: 'read_s1', subject: 'cn', engine: 'chinese' },
      { src: 'cn_story', id: 'story_s1_pond', subject: 'cn', engine: 'chinese' },
      { src: 'cn_story', id: 'oral_s1_water', subject: 'cn', engine: 'chinese' },
      { src: 'cn_writing', id: 'wr_s1_essay', subject: 'cn', engine: 'chinese', forceType: 'picture_writing', minCharsOverride: 30 },
      { src: 'zone6', id: 'z6_poem_01', subject: 'cn', engine: 'chinese' },
      { src: 'zone6', id: 'z6_text_17', subject: 'cn', engine: 'chinese' },
      { src: 'zone6', id: 'z6_text_18', subject: 'cn', engine: 'chinese' },
      { src: 'zone6', id: 'z6_text_19', subject: 'cn', engine: 'chinese' },
      { src: 'zone6', id: 'z6_text_20', subject: 'cn', engine: 'chinese' },
      { src: 'zone6', id: 'z6_word_01', subject: 'cn', engine: 'chinese' },
      { src: 'zone6', id: 'z6_word_02', subject: 'cn', engine: 'chinese' },
      { src: 'zone6', id: 'z6_word_04', subject: 'cn', engine: 'chinese' },
      // 英语 U1–U2 + 课外卧室词汇拓展 + 拼写与口语造句（共7题）
      { src: 'zone7', id: 'z7_q07', subject: 'en', engine: 'english' },
      { src: 'zone7', id: 'z7_q08', subject: 'en', engine: 'english' },
      { src: 'zone7', id: 'z7_q11', subject: 'en', engine: 'english' },
      { src: 'zone7', id: 'z7_q12', subject: 'en', engine: 'english' },
      { src: 'en_vocab', id: 'ev_s1_room', subject: 'en', engine: 'english' },
      { src: 'en_challenge', id: 'ec_s1_spell', subject: 'en', engine: 'english' },
      { src: 'en_challenge', id: 'ec_s1_speak', subject: 'en', engine: 'english' }
    ]
  },
  {
    id: 'stage2',
    shortTag: '第2关',
    weeks: '第二单元',
    code: '第2关 · 数学二单元（同步语U2 / 英U3–4）',
    title: '欢乐购物街',
    desc: '数学U2人民币+3道购物满减进阶 · 语文U2落叶故事+介绍心爱玩具 · 英语U3–4+酷炫交通词',
    subjectTags: [
      { key: 'math', label: '数 U2+进阶', cls: 'subj-math' },
      { key: 'cn', label: '语 U2+口语', cls: 'subj-cn' },
      { key: 'en', label: '英 U3–4+拼写口语', cls: 'subj-en' }
    ],
    bgClass: 'zone-bg-market',
    villainName: 'Bonnie Bones',
    villainAsset: 'villain_bonnie',
    briefAudio: 'brief_stage2.mp3',
    briefText:
      'Rocket Girl, this is Mayor Bloom! Pirate Bonnie Bones is scrambling prices on Shopping Street! Master Yuan, Jiao, and Fen challenges, solve Chinese dictionary puzzles & picture stories, and pass the English transport & sports check!',
    pinX: 57,
    pinY: 75,
    priority: false,
    sources: ['zone4', 'math_challenge', 'zone6', 'cn_story', 'cn_dictation', 'cn_reading', 'cn_writing', 'zone7', 'en_vocab', 'en_challenge'],
    items: [
      // 数学 二单元：欢乐购物街 + 3道思维进阶（共15题）
      { src: 'zone4', id: 'z4_q01', subject: 'math', engine: 'math_pad' },
      { src: 'zone4', id: 'z4_q02', subject: 'math', engine: 'math_pad' },
      { src: 'math_challenge', id: 'mc_u2_01', subject: 'math', engine: 'math_pad' },
      { src: 'zone4', id: 'z4_q03', subject: 'math', engine: 'math_pad' },
      { src: 'zone4', id: 'z4_q04', subject: 'math', engine: 'math_pad' },
      { src: 'zone4', id: 'z4_q05', subject: 'math', engine: 'math_pad' },
      { src: 'zone4', id: 'z4_q06', subject: 'math', engine: 'math_pad' },
      { src: 'math_challenge', id: 'mc_u2_03', subject: 'math', engine: 'math_pad' },
      { src: 'zone4', id: 'z4_q07', subject: 'math', engine: 'math_pad' },
      { src: 'zone4', id: 'z4_q08', subject: 'math', engine: 'math_pad' },
      { src: 'zone4', id: 'z4_q09', subject: 'math', engine: 'math_pad' },
      { src: 'zone4', id: 'z4_q10', subject: 'math', engine: 'math_pad' },
      { src: 'zone4', id: 'z4_q11', subject: 'math', engine: 'math_pad' },
      { src: 'zone4', id: 'z4_q12', subject: 'math', engine: 'math_pad' },
      { src: 'math_challenge', id: 'mc_u2_02', subject: 'math', engine: 'math_pad' },
      // 语文 二单元：听写2组 + 阅读理解1篇 + 看图说话 + 压轴看图写话 + 量词/查字典（共13题）
      { src: 'cn_dictation', id: 'dict_s2_1', subject: 'cn', engine: 'chinese' },
      { src: 'cn_dictation', id: 'dict_s2_2', subject: 'cn', engine: 'chinese' },
      { src: 'cn_reading', id: 'read_s2', subject: 'cn', engine: 'chinese' },
      { src: 'cn_story', id: 'story_s2_leaves', subject: 'cn', engine: 'chinese' },
      { src: 'cn_story', id: 'oral_s2_toy', subject: 'cn', engine: 'chinese' },
      { src: 'cn_writing', id: 'wr_s2_essay', subject: 'cn', engine: 'chinese', forceType: 'picture_writing', minCharsOverride: 30 },
      { src: 'zone6', id: 'z6_mw_11', subject: 'cn', engine: 'chinese' },
      { src: 'zone6', id: 'z6_mw_12', subject: 'cn', engine: 'chinese' },
      { src: 'zone6', id: 'z6_mw_13', subject: 'cn', engine: 'chinese' },
      { src: 'zone6', id: 'z6_dict_10', subject: 'cn', engine: 'chinese' },
      { src: 'zone6', id: 'z6_dict_07', subject: 'cn', engine: 'chinese' },
      { src: 'zone6', id: 'z6_dict_08', subject: 'cn', engine: 'chinese' },
      { src: 'zone6', id: 'z6_dict_09', subject: 'cn', engine: 'chinese' },
      // 英语 U3–U4 + 酷炫交通工具拓展 + 拼写与口语造句（共6题）
      { src: 'zone7', id: 'z7_q13', subject: 'en', engine: 'english' },
      { src: 'en_vocab', id: 'ev_s2_transport', subject: 'en', engine: 'english' },
      { src: 'zone7', id: 'z7_q09', subject: 'en', engine: 'english' },
      { src: 'zone7', id: 'z7_q10', subject: 'en', engine: 'english' },
      { src: 'en_challenge', id: 'ec_s2_spell', subject: 'en', engine: 'english' },
      { src: 'en_challenge', id: 'ec_s2_speak', subject: 'en', engine: 'english' }
    ]
  },
  {
    id: 'stage3',
    shortTag: '第3关',
    weeks: '第三单元',
    code: '第3关 · 数学三单元（同步语U3–4 / 英U5–6）',
    title: '表内乘法',
    desc: '数学U3乘法+7道高难思维进阶（最大填几/巧算/爬楼梯/盈亏） · 语文瀑布故事+风景小导游 · 英语深海奇观',
    subjectTags: [
      { key: 'math', label: '数 U3+7进阶', cls: 'subj-math' },
      { key: 'cn', label: '语 U3–4+口语', cls: 'subj-cn' },
      { key: 'en', label: '英 U5–6+拼写口语', cls: 'subj-en' }
    ],
    bgClass: 'zone-bg-reactor',
    villainName: 'Dr. Odd',
    villainAsset: 'villain_drodd',
    briefAudio: 'brief_stage3.mp3',
    briefText:
      'Rocket Girl, this is Mayor Bloom! Mad scientist Dr. Odd hacked the Multiplication Power Plant! Crack the multiplication matrix & brain-teaser puzzles, recite classic poems, tell a picture story, and scan the Sky and Sea radar!',
    pinX: 49,
    pinY: 45,
    priority: true,
    sources: ['zone3', 'math_challenge', 'zone6', 'cn_story', 'cn_dictation', 'cn_reading', 'cn_writing', 'zone7', 'en_vocab', 'en_challenge'],
    items: [
      // 数学 三单元：基础乘法 + 7道深度思维进阶穿插排布（共21题）
      { src: 'zone3', id: 'z3_q01', subject: 'math', engine: 'math_pad' },
      { src: 'math_challenge', id: 'mc_u3_01', subject: 'math', engine: 'math_pad' },
      { src: 'zone3', id: 'z3_q02', subject: 'math', engine: 'math_pad' },
      { src: 'math_challenge', id: 'mc_u3_03', subject: 'math', engine: 'math_pad' },
      { src: 'zone3', id: 'z3_q03', subject: 'math', engine: 'math_pad' },
      { src: 'math_challenge', id: 'mc_u3_04', subject: 'math', engine: 'math_pad' },
      { src: 'zone3', id: 'z3_q04', subject: 'math', engine: 'math_pad' },
      { src: 'math_challenge', id: 'mc_u3_06', subject: 'math', engine: 'math_pad' },
      { src: 'zone3', id: 'z3_q05', subject: 'math', engine: 'math_pad' },
      { src: 'zone3', id: 'z3_q06', subject: 'math', engine: 'math_pad' },
      { src: 'math_challenge', id: 'mc_u3_02', subject: 'math', engine: 'math_pad' },
      { src: 'zone3', id: 'z3_q07', subject: 'math', engine: 'math_pad' },
      { src: 'zone3', id: 'z3_q08', subject: 'math', engine: 'math_pad' },
      { src: 'zone3', id: 'z3_q09', subject: 'math', engine: 'math_pad' },
      { src: 'math_challenge', id: 'mc_u3_07', subject: 'math', engine: 'math_pad' },
      { src: 'zone3', id: 'z3_q10', subject: 'math', engine: 'math_pad' },
      { src: 'zone3', id: 'z3_q11', subject: 'math', engine: 'math_pad' },
      { src: 'zone3', id: 'z3_q12', subject: 'math', engine: 'math_pad' },
      { src: 'zone3', id: 'z3_q13', subject: 'math', engine: 'math_pad' },
      { src: 'zone3', id: 'z3_q14', subject: 'math', engine: 'math_pad' },
      { src: 'math_challenge', id: 'mc_u3_05', subject: 'math', engine: 'math_pad' },
      // 语文 三、四单元：听写2组 + 阅读理解1篇 + 看图说话 + 压轴看图写话 + 古诗3首（共10题）
      { src: 'cn_dictation', id: 'dict_s3_1', subject: 'cn', engine: 'chinese' },
      { src: 'cn_dictation', id: 'dict_s3_2', subject: 'cn', engine: 'chinese' },
      { src: 'cn_reading', id: 'read_s3', subject: 'cn', engine: 'chinese' },
      { src: 'cn_story', id: 'story_s3_waterfall', subject: 'cn', engine: 'chinese' },
      { src: 'cn_story', id: 'oral_s3_guide', subject: 'cn', engine: 'chinese' },
      { src: 'cn_writing', id: 'wr_s3_essay', subject: 'cn', engine: 'chinese', forceType: 'picture_writing', minCharsOverride: 30 },
      { src: 'zone6', id: 'z6_poem_04', subject: 'cn', engine: 'chinese' },
      { src: 'zone6', id: 'z6_poem_02', subject: 'cn', engine: 'chinese' },
      { src: 'zone6', id: 'z6_poem_03', subject: 'cn', engine: 'chinese' },
      { src: 'zone6', id: 'z6_word_03', subject: 'cn', engine: 'chinese' },
      // 英语 U5–U6 + 天空深海无剧透分类 + 拼写与口语造句（共5题）
      { src: 'zone7', id: 'z7_q14', subject: 'en', engine: 'english' },
      { src: 'en_vocab', id: 'ev_s3_nature', subject: 'en', engine: 'english' },
      { src: 'zone7', id: 'z7_q15', subject: 'en', engine: 'english' },
      { src: 'en_challenge', id: 'ec_s3_spell', subject: 'en', engine: 'english' },
      { src: 'en_challenge', id: 'ec_s3_speak', subject: 'en', engine: 'english' }
    ]
  },
  {
    id: 'stage4',
    shortTag: '第4关',
    weeks: '第四单元',
    code: '第4关 · 数学四单元（同步语U5 / 英U7–8上）',
    title: '我的学校我的家',
    desc: '数学U4东南西北+转向/方阵拔高 · 语文U5续编青蛙+劝说寒号鸟 · 英语U7–8+热带水果拓展',
    subjectTags: [
      { key: 'math', label: '数 U4+进阶', cls: 'subj-math' },
      { key: 'cn', label: '语 U5+口语', cls: 'subj-cn' },
      { key: 'en', label: '英 U7–8+拼写口语', cls: 'subj-en' }
    ],
    bgClass: 'zone-bg-signal',
    villainName: 'Thunderhawk',
    villainAsset: 'villain_thunderhawk',
    briefAudio: 'brief_stage4.mp3',
    briefText:
      'Rocket Girl, this is Mayor Bloom! Thunderhawk is swooping across Metro City skies! Track North, South, East, and West flight routes, unlock Chinese fable wisdom & storytelling, and match the four seasons & fruit orders!',
    pinX: 84,
    pinY: 62,
    priority: false,
    sources: ['zone5', 'math_challenge', 'zone6', 'cn_story', 'cn_dictation', 'cn_reading', 'cn_writing', 'zone7', 'en_vocab', 'en_challenge'],
    items: [
      // 数学 四单元：东南西北 + 2道空间推理进阶（共12题）
      { src: 'zone5', id: 'z5_q01', subject: 'math', engine: 'math_pad' },
      { src: 'zone5', id: 'z5_q02', subject: 'math', engine: 'math_pad' },
      { src: 'zone5', id: 'z5_q03', subject: 'math', engine: 'math_pad' },
      { src: 'math_challenge', id: 'mc_u4_01', subject: 'math', engine: 'math_pad' },
      { src: 'zone5', id: 'z5_q04', subject: 'math', engine: 'math_pad' },
      { src: 'zone5', id: 'z5_q05', subject: 'math', engine: 'math_pad' },
      { src: 'zone5', id: 'z5_q06', subject: 'math', engine: 'math_pad' },
      { src: 'zone5', id: 'z5_q07', subject: 'math', engine: 'math_pad' },
      { src: 'zone5', id: 'z5_q08', subject: 'math', engine: 'math_pad' },
      { src: 'zone5', id: 'z5_q09', subject: 'math', engine: 'math_pad' },
      { src: 'zone5', id: 'z5_q10', subject: 'math', engine: 'math_pad' },
      { src: 'math_challenge', id: 'mc_u4_02', subject: 'math', engine: 'math_pad' },
      // 语文 五单元：听写2组 + 阅读理解1篇 + 看图说话 + 压轴看图写话 + 寓言/成语/反问句（共17题）
      { src: 'cn_dictation', id: 'dict_s4_1', subject: 'cn', engine: 'chinese' },
      { src: 'cn_dictation', id: 'dict_s4_2', subject: 'cn', engine: 'chinese' },
      { src: 'cn_reading', id: 'read_s4', subject: 'cn', engine: 'chinese' },
      { src: 'cn_story', id: 'story_s4_frog_sky', subject: 'cn', engine: 'chinese' },
      { src: 'cn_story', id: 'oral_s4_persuade', subject: 'cn', engine: 'chinese' },
      { src: 'cn_writing', id: 'wr_s4_essay', subject: 'cn', engine: 'chinese', forceType: 'picture_writing', minCharsOverride: 45 },
      { src: 'zone6', id: 'z6_word_05', subject: 'cn', engine: 'chinese' },
      { src: 'zone6', id: 'z6_word_06', subject: 'cn', engine: 'chinese' },
      { src: 'zone6', id: 'z6_idiom_14', subject: 'cn', engine: 'chinese' },
      { src: 'zone6', id: 'z6_idiom_15', subject: 'cn', engine: 'chinese' },
      { src: 'zone6', id: 'z6_idiom_16', subject: 'cn', engine: 'chinese' },
      { src: 'zone6', id: 'z6_sent_21', subject: 'cn', engine: 'chinese' },
      { src: 'zone6', id: 'z6_sent_22', subject: 'cn', engine: 'chinese' },
      { src: 'zone6', id: 'z6_sent_23', subject: 'cn', engine: 'chinese' },
      { src: 'zone6', id: 'z6_fable_24', subject: 'cn', engine: 'chinese' },
      { src: 'zone6', id: 'z6_fable_25', subject: 'cn', engine: 'chinese' },
      { src: 'zone6', id: 'z6_fable_26', subject: 'cn', engine: 'chinese' },
      // 英语 U7–U8上 + 热带水果大拼盘拓展 + 拼写与口语造句（共5题）
      { src: 'zone7', id: 'z7_q16', subject: 'en', engine: 'english' },
      { src: 'zone7', id: 'z7_q17', subject: 'en', engine: 'english' },
      { src: 'en_vocab', id: 'ev_s4_tropical_fruits', subject: 'en', engine: 'english' },
      { src: 'en_challenge', id: 'ec_s4_spell', subject: 'en', engine: 'english' },
      { src: 'en_challenge', id: 'ec_s4_speak', subject: 'en', engine: 'english' }
    ]
  },
  {
    id: 'stage5',
    shortTag: '第5关',
    weeks: '第五单元',
    code: '第5关 · 数学五单元（同步语U6–7上 / 英U8下）',
    title: '分类',
    desc: '数学U5四套分类树+正字/交集拔高 · 语文晨雾故事+气象小主播 · 英语U8+浆果/奇异果拓展',
    subjectTags: [
      { key: 'math', label: '数 U5+进阶', cls: 'subj-math' },
      { key: 'cn', label: '语 U6–7+口语', cls: 'subj-cn' },
      { key: 'en', label: '英 U8+拼写口语', cls: 'subj-en' }
    ],
    bgClass: 'zone-bg-frost',
    villainName: 'Bubbles',
    villainAsset: 'villain_bubbles',
    briefAudio: 'brief_stage5.mp3',
    briefText:
      'Rocket Girl, this is Mayor Bloom! Bubbles trapped the Logistics Hub in giant rainbow bubbles! Complete all 4 Classification & Zheng Tally missions, rebuild the Mist sentences & tell a story, and finish Grandma’s fruit order!',
    pinX: 16,
    pinY: 74,
    priority: true,
    sources: ['zone1', 'math_challenge', 'zone6', 'zone2', 'cn_story', 'cn_dictation', 'cn_reading', 'cn_writing', 'zone7', 'en_vocab', 'en_challenge'],
    items: [
      // 数学 五单元：4套完整分类树 + 2道统计与容斥思维进阶（共6题）
      { src: 'zone1', id: 'u5_m1_stationery', subject: 'math', engine: 'drag_tree' },
      { src: 'zone1', id: 'u5_m2_toys', subject: 'math', engine: 'drag_tree' },
      { src: 'math_challenge', id: 'mc_u5_01', subject: 'math', engine: 'math_pad' },
      { src: 'zone1', id: 'u5_m3_schoolbag', subject: 'math', engine: 'drag_tree' },
      { src: 'zone1', id: 'u5_m4_badges', subject: 'math', engine: 'drag_tree' },
      { src: 'math_challenge', id: 'mc_u5_02', subject: 'math', engine: 'math_pad' },
      // 语文 U6–U7上：听写2组 + 阅读理解1篇 + 看图说话 + 压轴看图写话 + 古诗与《雾在哪里》（共11题）
      { src: 'cn_dictation', id: 'dict_s5_1', subject: 'cn', engine: 'chinese' },
      { src: 'cn_dictation', id: 'dict_s5_2', subject: 'cn', engine: 'chinese' },
      { src: 'cn_reading', id: 'read_s5', subject: 'cn', engine: 'chinese' },
      { src: 'cn_story', id: 'story_s5_fog_bridge', subject: 'cn', engine: 'chinese' },
      { src: 'cn_story', id: 'oral_s5_weather', subject: 'cn', engine: 'chinese' },
      { src: 'cn_writing', id: 'wr_s5_essay', subject: 'cn', engine: 'chinese', forceType: 'picture_writing', minCharsOverride: 45 },
      { src: 'zone6', id: 'z6_poem_05', subject: 'cn', engine: 'chinese' },
      { src: 'zone2', id: 'z2_poem_2', subject: 'cn', engine: 'chinese' },
      { src: 'zone2', id: 'z2_logic_3', subject: 'cn', engine: 'chinese' },
      { src: 'zone2', id: 'z2_logic_4', subject: 'cn', engine: 'chinese' },
      { src: 'zone2', id: 'z2_logic_5', subject: 'cn', engine: 'chinese' },
      // 英语 U8下 + 浆果与奇异果订单拓展 + 拼写与口语造句（共5题）
      { src: 'zone7', id: 'z7_q18', subject: 'en', engine: 'english' },
      { src: 'en_vocab', id: 'ev_s5_berry_fruits', subject: 'en', engine: 'english' },
      { src: 'zone7', id: 'z7_q19', subject: 'en', engine: 'english' },
      { src: 'en_challenge', id: 'ec_s5_spell', subject: 'en', engine: 'english' },
      { src: 'en_challenge', id: 'ec_s5_speak', subject: 'en', engine: 'english' }
    ]
  },
  {
    id: 'stage6',
    shortTag: '第6关',
    weeks: '第六单元',
    code: '第6关 · 数学六单元（同步语U7中 / 英U9上）',
    title: '数学广场',
    desc: '数学U6幻方/锯木头/代换/彩灯周期 · 语文雪地故事+礼貌借书+6字OCR · 英语五感进阶形容词',
    subjectTags: [
      { key: 'math', label: '数 U6+3进阶', cls: 'subj-math' },
      { key: 'cn', label: '语 U7中+口语', cls: 'subj-cn' },
      { key: 'en', label: '英 U9+拼写口语', cls: 'subj-en' }
    ],
    bgClass: 'zone-bg-vault',
    villainName: 'Professor Ditto',
    villainAsset: 'villain_ditto',
    briefAudio: 'brief_stage6.mp3',
    briefText:
      'Rocket Girl, this is Mayor Bloom! Professor Ditto locked the Math Plaza Vault with Magic Squares and Number Patterns! Solve the 3x3 puzzles, write six Hanzi seals, tell the snow story, and activate your Five Senses!',
    pinX: 81,
    pinY: 28,
    priority: true,
    sources: ['math_u6_u7', 'math_challenge', 'zone2', 'cn_story', 'cn_dictation', 'cn_reading', 'cn_writing', 'zone7', 'en_vocab', 'en_challenge'],
    items: [
      // 数学 六单元：数学广场6题 + 3道思维进阶（锯木头/图形代换/周期彩灯，共9题）
      { src: 'math_u6_u7', id: 'u6_ms_01', subject: 'math', engine: 'math_pad' },
      { src: 'math_u6_u7', id: 'u6_ms_02', subject: 'math', engine: 'math_pad' },
      { src: 'math_challenge', id: 'mc_u6_01', subject: 'math', engine: 'math_pad' },
      { src: 'math_u6_u7', id: 'u6_pat_01', subject: 'math', engine: 'math_pad' },
      { src: 'math_u6_u7', id: 'u6_pat_02', subject: 'math', engine: 'math_pad' },
      { src: 'math_challenge', id: 'mc_u6_02', subject: 'math', engine: 'math_pad' },
      { src: 'math_u6_u7', id: 'u6_dot_01', subject: 'math', engine: 'math_pad' },
      { src: 'math_u6_u7', id: 'u6_dot_02', subject: 'math', engine: 'math_pad' },
      { src: 'math_challenge', id: 'mc_u6_03', subject: 'math', engine: 'math_pad' },
      // 语文 七单元中：听写2组 + 阅读理解1篇 + 看图说话 + 压轴看图写话 + 古诗与6字（共15题）
      { src: 'cn_dictation', id: 'dict_s6_1', subject: 'cn', engine: 'chinese' },
      { src: 'cn_dictation', id: 'dict_s6_2', subject: 'cn', engine: 'chinese' },
      { src: 'cn_reading', id: 'read_s6', subject: 'cn', engine: 'chinese' },
      { src: 'cn_story', id: 'story_s6_snowman', subject: 'cn', engine: 'chinese' },
      { src: 'cn_story', id: 'oral_s6_polite', subject: 'cn', engine: 'chinese' },
      { src: 'cn_writing', id: 'wr_s6_essay', subject: 'cn', engine: 'chinese', forceType: 'picture_writing', minCharsOverride: 45 },
      { src: 'zone2', id: 'z2_poem_3', subject: 'cn', engine: 'chinese' },
      { src: 'zone2', id: 'z2_logic_1', subject: 'cn', engine: 'chinese' },
      { src: 'zone2', id: 'z2_logic_2', subject: 'cn', engine: 'chinese' },
      { src: 'zone2', id: 'z2_hanzi_01', subject: 'cn', engine: 'hanzi' },
      { src: 'zone2', id: 'z2_hanzi_02', subject: 'cn', engine: 'hanzi' },
      { src: 'zone2', id: 'z2_hanzi_03', subject: 'cn', engine: 'hanzi' },
      { src: 'zone2', id: 'z2_hanzi_04', subject: 'cn', engine: 'hanzi' },
      { src: 'zone2', id: 'z2_hanzi_05', subject: 'cn', engine: 'hanzi' },
      { src: 'zone2', id: 'z2_hanzi_06', subject: 'cn', engine: 'hanzi' },
      // 英语 U9上 + 五感高级形容词拓展 + 拼写与口语造句（共6题）
      { src: 'zone7', id: 'z7_q01', subject: 'en', engine: 'english' },
      { src: 'en_vocab', id: 'ev_s6_senses_adj', subject: 'en', engine: 'english' },
      { src: 'zone7', id: 'z7_q02', subject: 'en', engine: 'english' },
      { src: 'zone7', id: 'z7_q03', subject: 'en', engine: 'english' },
      { src: 'en_challenge', id: 'ec_s6_spell', subject: 'en', engine: 'english' },
      { src: 'en_challenge', id: 'ec_s6_speak', subject: 'en', engine: 'english' }
    ]
  },
  {
    id: 'stage7',
    shortTag: '第7关',
    weeks: '第七单元',
    code: '第7关 · 数学七单元（同步语U7下 / 英U9下–10）',
    title: '期末总复习',
    desc: '数学U7全册压轴+倒推+鸡兔同笼 · 语文救小猫+超英演讲+6字OCR · 英语U9–10+水果猜谜',
    subjectTags: [
      { key: 'math', label: '数 U7压轴', cls: 'subj-math' },
      { key: 'cn', label: '语 U7下+演讲', cls: 'subj-cn' },
      { key: 'en', label: '英 U9–10+拼写演讲', cls: 'subj-en' }
    ],
    bgClass: 'zone-bg-glacier',
    villainName: 'Freddie Freeze',
    villainAsset: 'villain_fog',
    briefAudio: 'brief_stage7.mp3',
    briefText:
      'Rocket Girl, this is Mayor Bloom! Final showdown at the Frozen Tower! Defeat Freddie Freeze with your all-unit Math combo, final Hanzi seals, heroic story, and your Unit 10 Superhero Finale!',
    pinX: 25,
    pinY: 31,
    priority: true,
    sources: ['math_u6_u7', 'math_challenge', 'zone2', 'cn_story', 'cn_dictation', 'cn_reading', 'cn_writing', 'zone7', 'en_vocab', 'en_challenge'],
    items: [
      // 数学 七单元：期末总复习6题 + 2道压轴思维神题（倒推还原 + 鸡兔同笼，共8题）
      { src: 'math_u6_u7', id: 'u7_rev_01', subject: 'math', engine: 'math_pad' },
      { src: 'math_u6_u7', id: 'u7_rev_02', subject: 'math', engine: 'math_pad' },
      { src: 'math_u6_u7', id: 'u7_rev_03', subject: 'math', engine: 'math_pad' },
      { src: 'math_u6_u7', id: 'u7_rev_04', subject: 'math', engine: 'math_pad' },
      { src: 'math_u6_u7', id: 'u7_rev_05', subject: 'math', engine: 'math_pad' },
      { src: 'math_u6_u7', id: 'u7_rev_06', subject: 'math', engine: 'math_pad' },
      { src: 'math_challenge', id: 'mc_u7_01', subject: 'math', engine: 'math_pad' },
      { src: 'math_challenge', id: 'mc_u7_02', subject: 'math', engine: 'math_pad' },
      // 语文 七单元下：听写2组 + 阅读理解1篇 + 看图说话 + 压轴看图写话 + 古诗与6字（共13题）
      { src: 'cn_dictation', id: 'dict_s7_1', subject: 'cn', engine: 'chinese' },
      { src: 'cn_dictation', id: 'dict_s7_2', subject: 'cn', engine: 'chinese' },
      { src: 'cn_reading', id: 'read_s7', subject: 'cn', engine: 'chinese' },
      { src: 'cn_story', id: 'story_s7_hero_rescue', subject: 'cn', engine: 'chinese' },
      { src: 'cn_story', id: 'oral_s7_superpower', subject: 'cn', engine: 'chinese' },
      { src: 'cn_writing', id: 'wr_s7_essay', subject: 'cn', engine: 'chinese', forceType: 'picture_writing', minCharsOverride: 45 },
      { src: 'zone2', id: 'z2_poem_1', subject: 'cn', engine: 'chinese' },
      { src: 'zone2', id: 'z2_hanzi_07', subject: 'cn', engine: 'hanzi' },
      { src: 'zone2', id: 'z2_hanzi_08', subject: 'cn', engine: 'hanzi' },
      { src: 'zone2', id: 'z2_hanzi_09', subject: 'cn', engine: 'hanzi' },
      { src: 'zone2', id: 'z2_hanzi_10', subject: 'cn', engine: 'hanzi' },
      { src: 'zone2', id: 'z2_hanzi_11', subject: 'cn', engine: 'hanzi' },
      { src: 'zone2', id: 'z2_hanzi_12', subject: 'cn', engine: 'hanzi' },
      // 英语 U9下–U10 + 压轴水果英文猜谜 + 拼写与压轴英文演讲（共7题）
      { src: 'zone7', id: 'z7_q04', subject: 'en', engine: 'english' },
      { src: 'zone7', id: 'z7_q05', subject: 'en', engine: 'english' },
      { src: 'zone7', id: 'z7_q06', subject: 'en', engine: 'english' },
      { src: 'en_vocab', id: 'ev_s7_fruit_riddle', subject: 'en', engine: 'english' },
      { src: 'zone7', id: 'z7_q20', subject: 'en', engine: 'english' },
      { src: 'en_challenge', id: 'ec_s7_spell', subject: 'en', engine: 'english' },
      { src: 'en_challenge', id: 'ec_s7_speak', subject: 'en', engine: 'english' }
    ]
  }
];

/**
 * 从已加载的原始题库数据中，按数学 7 个单元主线拼装每关三科同步题目列表
 */
export function buildStageQuestList(stageCfg, sourceCache) {
  const indexMap = {};

  for (const srcKey of stageCfg.sources) {
    const raw = sourceCache[srcKey];
    if (!raw) continue;
    const map = new Map();
    if (raw.missions) {
      raw.missions.forEach((m) => map.set(m.id, { quest: m, sourceData: raw }));
    }
    if (raw.quests) {
      raw.quests.forEach((q) => map.set(q.id, { quest: q, sourceData: raw }));
    }
    if (raw.modules) {
      raw.modules.forEach((mod, mIdx) => {
        mod.quests.forEach((q) => {
          map.set(q.id, { quest: { ...q, _moduleIdx: mIdx, _moduleTitle: mod.title }, sourceData: raw });
        });
      });
    }
    indexMap[srcKey] = map;
  }

  const list = [];
  for (const spec of stageCfg.items) {
    const found = indexMap[spec.src] && indexMap[spec.src].get(spec.id);
    if (found) {
      const merged = {
        ...found.quest,
        _subject: spec.subject,
        _engine: spec.engine,
        _sourceKey: spec.src,
        _sourceData: found.sourceData
      };
      if (spec.forceType) merged.type = spec.forceType;
      if (spec.minCharsOverride) merged.minChars = spec.minCharsOverride;
      list.push(merged);
    }
  }
  return list;
}
