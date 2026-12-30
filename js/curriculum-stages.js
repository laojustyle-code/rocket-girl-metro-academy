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
  cn_writing: 'data/writing/cn_writing_workshop.json',
  v47_math: 'data/v47_math_pack.json',
  v47_cn: 'data/v47_cn_pack.json',
  v47_en_read: 'data/v47_en_reading_pack.json'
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
    code: '第2关 · 数学二单元（同步语U2 / 英U3–4 · v47新版）',
    title: '欢乐购物街',
    desc: '数学U2人民币一页6题速算+购物三量表+混合排序 · 语文双阅读+四季字词+精绘看图写话 · 英语零中文阅读',
    subjectTags: [
      { key: 'math', label: '数 U2新版6题', cls: 'subj-math' },
      { key: 'cn', label: '语 双阅读+四季', cls: 'subj-cn' },
      { key: 'en', label: '英 纯英文阅读', cls: 'subj-en' }
    ],
    bgClass: 'zone-bg-market',
    villainName: 'Bonnie Bones',
    villainAsset: 'villain_bonnie',
    briefAudio: 'brief_stage2.mp3',
    briefText:
      'Rocket Girl, this is Mayor Bloom! Pirate Bonnie Bones is scrambling prices on Shopping Street! Crack our new Yuan-Jiao-Fen drills, Chinese double readings, and pure English stories!',
    pinX: 57,
    pinY: 75,
    priority: false,
    sources: ['v47_math', 'v47_cn', 'v47_en_read', 'cn_dictation', 'cn_reading', 'zone7', 'en_challenge'],
    items: [
      // 数学 二单元（12 道纯算 3×2 两页 + 5 道专项 = 17 题，全部全新 ID 使旧 2 题无痛归零！）
      { src: 'v47_math', id: 'v47_m2_c01', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m2_c02', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m2_c03', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m2_c04', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m2_c05', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m2_c06', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m2_c07', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m2_c08', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m2_c09', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m2_c10', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m2_c11', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m2_c12', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m2_ex01', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m2_ex02', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m2_tab01', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m2_tab02', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m2_ord01', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m2_w01', subject: 'math', engine: 'math_pad' },
      // 语文 二单元（听写2组 + 双阅读 + 四季字词3题 + 精绘看图说话/写话 = 9 题）
      { src: 'cn_dictation', id: 'dict_s2_1', subject: 'cn', engine: 'chinese' },
      { src: 'cn_dictation', id: 'dict_s2_2', subject: 'cn', engine: 'chinese' },
      { src: 'cn_reading', id: 'read_s2', subject: 'cn', engine: 'chinese' },
      { src: 'v47_cn', id: 'v47_read_s2', subject: 'cn', engine: 'chinese' },
      { src: 'v47_cn', id: 'v47_c_s2_01', subject: 'cn', engine: 'chinese' },
      { src: 'v47_cn', id: 'v47_c_s2_02', subject: 'cn', engine: 'chinese' },
      { src: 'v47_cn', id: 'v47_c_s2_03', subject: 'cn', engine: 'chinese' },
      { src: 'v47_cn', id: 'v47_st_s2', subject: 'cn', engine: 'chinese' },
      { src: 'v47_cn', id: 'v47_wr_s2', subject: 'cn', engine: 'chinese' },
      // 英语 二单元（2 篇纯英文短文阅读 + 拼写 + 口语 = 4 题）
      { src: 'v47_en_read', id: 'v47_enr_s2_1', subject: 'en', engine: 'english' },
      { src: 'v47_en_read', id: 'v47_enr_s2_2', subject: 'en', engine: 'english' },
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
    code: '第4关 · 数学四单元（同步语U5 / 英U7–8上 · v47新版）',
    title: '我的学校我的家',
    desc: '数学12道含0/括号最值+3×3九宫格推理+东南西北 · 语文双阅读+四季基础+节水与小树苗 · 英语零中文阅读',
    subjectTags: [
      { key: 'math', label: '数 U4新版6题', cls: 'subj-math' },
      { key: 'cn', label: '语 双阅读+四季', cls: 'subj-cn' },
      { key: 'en', label: '英 纯英文阅读', cls: 'subj-en' }
    ],
    bgClass: 'zone-bg-signal',
    villainName: 'Thunderhawk',
    villainAsset: 'villain_thunderhawk',
    briefAudio: 'brief_stage4.mp3',
    briefText:
      'Rocket Girl, this is Mayor Bloom! Thunderhawk is swooping across Metro City skies! Track North, South, East, and West grids, solve Chinese double readings, and read two English stories!',
    pinX: 84,
    pinY: 62,
    priority: false,
    sources: ['v47_math', 'v47_cn', 'v47_en_read', 'zone5', 'cn_dictation', 'cn_reading', 'en_challenge'],
    items: [
      // 数学 四单元（12 道纯算 3×2 两页 + 3×3 九宫格 + 折返行程 + 2 道空间经典题 = 16 题）
      { src: 'v47_math', id: 'v47_m4_c01', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m4_c02', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m4_c03', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m4_c04', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m4_c05', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m4_c06', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m4_c07', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m4_c08', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m4_c09', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m4_c10', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m4_c11', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m4_c12', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m4_g9_01', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m4_w01', subject: 'math', engine: 'math_pad' },
      { src: 'zone5', id: 'z5_q01', subject: 'math', engine: 'math_pad' },
      { src: 'zone5', id: 'z5_q06', subject: 'math', engine: 'math_pad' },
      // 语文 五单元（听写2 + 双阅读 + 四季基础3题 + 精绘节水/三格小树苗 = 9 题）
      { src: 'cn_dictation', id: 'dict_s4_1', subject: 'cn', engine: 'chinese' },
      { src: 'cn_dictation', id: 'dict_s4_2', subject: 'cn', engine: 'chinese' },
      { src: 'cn_reading', id: 'read_s4', subject: 'cn', engine: 'chinese' },
      { src: 'v47_cn', id: 'v47_read_s4', subject: 'cn', engine: 'chinese' },
      { src: 'v47_cn', id: 'v47_c_s4_01', subject: 'cn', engine: 'chinese' },
      { src: 'v47_cn', id: 'v47_c_s4_02', subject: 'cn', engine: 'chinese' },
      { src: 'v47_cn', id: 'v47_c_s4_03', subject: 'cn', engine: 'chinese' },
      { src: 'v47_cn', id: 'v47_st_s4', subject: 'cn', engine: 'chinese' },
      { src: 'v47_cn', id: 'v47_wr_s4', subject: 'cn', engine: 'chinese' },
      // 英语（2 篇纯英文短文阅读 + 拼写 + 口语 = 4 题）
      { src: 'v47_en_read', id: 'v47_enr_s4_1', subject: 'en', engine: 'english' },
      { src: 'v47_en_read', id: 'v47_enr_s4_2', subject: 'en', engine: 'english' },
      { src: 'en_challenge', id: 'ec_s4_spell', subject: 'en', engine: 'english' },
      { src: 'en_challenge', id: 'ec_s4_speak', subject: 'en', engine: 'english' }
    ]
  },
  {
    id: 'stage5',
    shortTag: '第5关',
    weeks: '第五单元',
    code: '第5关 · 数学五单元（同步语U6–7上 / 英U8下 · v47新版）',
    title: '分类',
    desc: '数学12道凑整巧算/退位框最值+统计图+分类树 · 语文双阅读+乌鸦选美+要下雨了与帽子伞 · 英语零中文阅读',
    subjectTags: [
      { key: 'math', label: '数 U5新版6题', cls: 'subj-math' },
      { key: 'cn', label: '语 双阅读+四季', cls: 'subj-cn' },
      { key: 'en', label: '英 纯英文阅读', cls: 'subj-en' }
    ],
    bgClass: 'zone-bg-frost',
    villainName: 'Bubbles',
    villainAsset: 'villain_bubbles',
    briefAudio: 'brief_stage5.mp3',
    briefText:
      'Rocket Girl, this is Mayor Bloom! Bubbles trapped the Logistics Hub in giant rainbow bubbles! Solve our smart calculation grids, tally charts, Chinese fables, and two English readings!',
    pinX: 16,
    pinY: 74,
    priority: true,
    sources: ['v47_math', 'v47_cn', 'v47_en_read', 'zone1', 'cn_dictation', 'cn_reading', 'en_challenge'],
    items: [
      // 数学 五单元（12 道纯算 3×2 两页 + 统计图病假陷阱 + 跳绳超过 + 2 套分类树 = 16 题）
      { src: 'v47_math', id: 'v47_m5_c01', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m5_c02', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m5_c03', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m5_c04', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m5_c05', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m5_c06', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m5_c07', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m5_c08', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m5_c09', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m5_c10', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m5_c11', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m5_c12', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m5_stat01', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m5_w01', subject: 'math', engine: 'math_pad' },
      { src: 'zone1', id: 'u5_m1_stationery', subject: 'math', engine: 'drag_tree' },
      { src: 'zone1', id: 'u5_m2_toys', subject: 'math', engine: 'drag_tree' },
      // 语文（听写2 + 双阅读 + 四季基础3 + 要下雨了/帽子伞 = 9 题）
      { src: 'cn_dictation', id: 'dict_s5_1', subject: 'cn', engine: 'chinese' },
      { src: 'cn_dictation', id: 'dict_s5_2', subject: 'cn', engine: 'chinese' },
      { src: 'cn_reading', id: 'read_s5', subject: 'cn', engine: 'chinese' },
      { src: 'v47_cn', id: 'v47_read_s5', subject: 'cn', engine: 'chinese' },
      { src: 'v47_cn', id: 'v47_c_s5_01', subject: 'cn', engine: 'chinese' },
      { src: 'v47_cn', id: 'v47_c_s5_02', subject: 'cn', engine: 'chinese' },
      { src: 'v47_cn', id: 'v47_c_s5_03', subject: 'cn', engine: 'chinese' },
      { src: 'v47_cn', id: 'v47_st_s5', subject: 'cn', engine: 'chinese' },
      { src: 'v47_cn', id: 'v47_wr_s5', subject: 'cn', engine: 'chinese' },
      // 英语（2 篇纯英文阅读 + 拼写 + 口语 = 4 题）
      { src: 'v47_en_read', id: 'v47_enr_s5_1', subject: 'en', engine: 'english' },
      { src: 'v47_en_read', id: 'v47_enr_s5_2', subject: 'en', engine: 'english' },
      { src: 'en_challenge', id: 'ec_s5_spell', subject: 'en', engine: 'english' },
      { src: 'en_challenge', id: 'ec_s5_speak', subject: 'en', engine: 'english' }
    ]
  },
  {
    id: 'stage6',
    shortTag: '第6关',
    weeks: '第六单元',
    code: '第6关 · 数学六单元（同步语U7中 / 英U9上 · v47新版）',
    title: '数学广场',
    desc: '数学12道凑口诀+除法与余数+正方体12棱框架+图形代换 · 语文双阅读+《草莓》+下围棋与拍照彩蛋 · 英语零中文阅读',
    subjectTags: [
      { key: 'math', label: '数 除法余数框架', cls: 'subj-math' },
      { key: 'cn', label: '语 双阅读+四季', cls: 'subj-cn' },
      { key: 'en', label: '英 纯英文阅读', cls: 'subj-en' }
    ],
    bgClass: 'zone-bg-vault',
    villainName: 'Professor Ditto',
    villainAsset: 'villain_ditto',
    briefAudio: 'brief_stage6.mp3',
    briefText:
      'Rocket Girl, this is Mayor Bloom! Professor Ditto locked the Math Plaza Vault with Remainder Puzzles and 3D Cube Frames! Solve every challenge to unlock the secret vault!',
    pinX: 81,
    pinY: 28,
    priority: true,
    sources: ['v47_math', 'v47_cn', 'v47_en_read', 'math_u6_u7', 'cn_dictation', 'cn_reading', 'en_challenge'],
    items: [
      // 数学 六单元（12 道纯算含凑口诀/除法/余数 + 余数双空 + 正方体框架2题 + 图形代换 + 幻方1题 = 17 题）
      { src: 'v47_math', id: 'v47_m6_c01', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m6_c02', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m6_c03', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m6_c04', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m6_c05', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m6_c06', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m6_c07', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m6_c08', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m6_c09', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m6_c10', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m6_c11', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m6_c12', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m6_rem01', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m6_cube01', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m6_cube02', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m6_tri01', subject: 'math', engine: 'math_pad' },
      { src: 'math_u6_u7', id: 'u6_ms_01', subject: 'math', engine: 'math_pad' },
      // 语文（听写2 + 双阅读 + 四季基础3 + 下围棋/拍照SD卡 = 9 题）
      { src: 'cn_dictation', id: 'dict_s6_1', subject: 'cn', engine: 'chinese' },
      { src: 'cn_dictation', id: 'dict_s6_2', subject: 'cn', engine: 'chinese' },
      { src: 'cn_reading', id: 'read_s6', subject: 'cn', engine: 'chinese' },
      { src: 'v47_cn', id: 'v47_read_s6', subject: 'cn', engine: 'chinese' },
      { src: 'v47_cn', id: 'v47_c_s6_01', subject: 'cn', engine: 'chinese' },
      { src: 'v47_cn', id: 'v47_c_s6_02', subject: 'cn', engine: 'chinese' },
      { src: 'v47_cn', id: 'v47_c_s6_03', subject: 'cn', engine: 'chinese' },
      { src: 'v47_cn', id: 'v47_st_s6', subject: 'cn', engine: 'chinese' },
      { src: 'v47_cn', id: 'v47_wr_s6', subject: 'cn', engine: 'chinese' },
      // 英语（2 篇纯英文阅读 + 拼写 + 口语 = 4 题）
      { src: 'v47_en_read', id: 'v47_enr_s6_1', subject: 'en', engine: 'english' },
      { src: 'v47_en_read', id: 'v47_enr_s6_2', subject: 'en', engine: 'english' },
      { src: 'en_challenge', id: 'ec_s6_spell', subject: 'en', engine: 'english' },
      { src: 'en_challenge', id: 'ec_s6_speak', subject: 'en', engine: 'english' }
    ]
  },
  {
    id: 'stage7',
    shortTag: '第7关',
    weeks: '第七单元',
    code: '第7关 · 数学七单元（同步语U7下 / 英U9下–10 · v47新版）',
    title: '期末总复习',
    desc: '数学全册易错12题+余数进一去尾+倒推+多余条件+数角 · 语文双阅读+让座+四格爱护益鸟 · 英语压轴双阅读',
    subjectTags: [
      { key: 'math', label: '数 期末压轴套题', cls: 'subj-math' },
      { key: 'cn', label: '语 双阅读+四格', cls: 'subj-cn' },
      { key: 'en', label: '英 纯英文阅读', cls: 'subj-en' }
    ],
    bgClass: 'zone-bg-glacier',
    villainName: 'Freddie Freeze',
    villainAsset: 'villain_fog',
    briefAudio: 'brief_stage7.mp3',
    briefText:
      'Rocket Girl, this is Mayor Bloom! Final showdown at the Frozen Tower! Defeat Freddie Freeze with the full-term Math combo, Chinese four-panel story, and English finale!',
    pinX: 25,
    pinY: 31,
    priority: true,
    sources: ['v47_math', 'v47_cn', 'v47_en_read', 'cn_dictation', 'cn_reading', 'en_challenge'],
    items: [
      // 数学 七单元（12 道纯算 + 6 道压轴应用/余数进一去尾/数角 = 18 题）
      { src: 'v47_math', id: 'v47_m7_c01', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m7_c02', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m7_c03', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m7_c04', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m7_c05', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m7_c06', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m7_c07', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m7_c08', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m7_c09', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m7_c10', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m7_c11', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m7_c12', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m7_rem01', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m7_rem02', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m7_w01', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m7_w02', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m7_w03', subject: 'math', engine: 'math_pad' },
      { src: 'v47_math', id: 'v47_m7_geo01', subject: 'math', engine: 'math_pad' },
      // 语文（听写2 + 双阅读 + 四季基础3 + 公交让座/四格爱护益鸟 = 9 题）
      { src: 'cn_dictation', id: 'dict_s7_1', subject: 'cn', engine: 'chinese' },
      { src: 'cn_dictation', id: 'dict_s7_2', subject: 'cn', engine: 'chinese' },
      { src: 'cn_reading', id: 'read_s7', subject: 'cn', engine: 'chinese' },
      { src: 'v47_cn', id: 'v47_read_s7', subject: 'cn', engine: 'chinese' },
      { src: 'v47_cn', id: 'v47_c_s7_01', subject: 'cn', engine: 'chinese' },
      { src: 'v47_cn', id: 'v47_c_s7_02', subject: 'cn', engine: 'chinese' },
      { src: 'v47_cn', id: 'v47_c_s7_03', subject: 'cn', engine: 'chinese' },
      { src: 'v47_cn', id: 'v47_st_s7', subject: 'cn', engine: 'chinese' },
      { src: 'v47_cn', id: 'v47_wr_s7', subject: 'cn', engine: 'chinese' },
      // 英语（2 篇纯英文阅读 + 拼写 + 口语 = 4 题）
      { src: 'v47_en_read', id: 'v47_enr_s7_1', subject: 'en', engine: 'english' },
      { src: 'v47_en_read', id: 'v47_enr_s7_2', subject: 'en', engine: 'english' },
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
