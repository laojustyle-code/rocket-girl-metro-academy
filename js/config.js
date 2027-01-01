// ============================================================================
// config.js — Asset Path Contract, Fallback Reuse Rules, Zone Registry &
// Safe localStorage Persistence (Zero hardcoded API keys)
// ============================================================================

import { normalizeConcertConfig } from './concert-hall-data.js?v=v56';

export const STORAGE_KEYS = {
  SETTINGS: 'rg_metro_academy_settings_v1',
  PROGRESS: 'rg_metro_academy_progress_v1',
  RESUME_POINT: 'rg_last_resume_point_v1'
};

export function isParentSandboxMode() {
  try {
    return new URLSearchParams(window.location.search || '').get('sandbox') === 'parent';
  } catch (_err) {
    return false;
  }
}

export function getPersistenceStore() {
  return isParentSandboxMode() ? window.sessionStorage : window.localStorage;
}

export function getStorageKey(logicalKey) {
  if (!isParentSandboxMode()) return logicalKey;
  if (logicalKey === STORAGE_KEYS.SETTINGS) return 'rg_psbx_settings_v1';
  if (logicalKey === STORAGE_KEYS.PROGRESS) return 'rg_psbx_progress_v1';
  if (logicalKey === STORAGE_KEYS.RESUME_POINT) return 'rg_psbx_resume_v1';
  return `rg_psbx_${logicalKey}`;
}

export function normalizeParentPin(raw) {
  const cleaned = String(raw ?? '').trim();
  return /^\d{4,8}$/.test(cleaned) ? cleaned : '9805';
}

export function normalizeDailyHomework(rawHw) {
  const hw = rawHw && typeof rawHw === 'object' ? rawHw : {};
  return {
    date: String(hw.date || ''),
    updatedAt: Number(hw.updatedAt || 0),
    items: Array.isArray(hw.items) ? hw.items : [],
    gateEnabled: Boolean(hw.gateEnabled === true),
    concertConfig: normalizeConcertConfig(hw.concertConfig)
  };
}

export function normalizeResumePoint(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const stageId = String(raw.stageId || '').trim();
  const roomKey = String(raw.roomKey || '').trim();
  const questId = String(raw.questId || '').trim();
  if (!stageId) return null;
  return {
    stageId,
    roomKey,
    questId,
    mode: raw.mode === 'upgrade' ? 'upgrade' : 'normal',
    updatedAt: Number(raw.updatedAt || 0)
  };
}

export function loadLocalResumePoint() {
  try {
    const raw = getPersistenceStore().getItem(getStorageKey(STORAGE_KEYS.RESUME_POINT));
    if (!raw) return null;
    return normalizeResumePoint(JSON.parse(raw));
  } catch (_err) {
    return null;
  }
}

export function saveLocalResumePoint(point) {
  const norm = normalizeResumePoint(point);
  try {
    const store = getPersistenceStore();
    const key = getStorageKey(STORAGE_KEYS.RESUME_POINT);
    if (!norm) {
      store.removeItem(key);
    } else {
      store.setItem(key, JSON.stringify(norm));
    }
  } catch (_err) {
    // Ignore storage quota errors
  }
  return norm;
}

export const ASSET_PATHS = {
  imgDir: 'assets/img/',
  videoDir: 'assets/video/',
  voiceDir: 'assets/audio/voice/',
  sfxDir: 'assets/audio/sfx/',
  images: {
    map_metro_city: 'map_metro_city',
    bg_zone_fog: 'bg_zone_fog',
    bg_zone_city: 'bg_zone_city',
    rg_idle: 'rg_idle',
    rg_flying: 'rg_flying',
    rg_laser: 'rg_laser',
    rg_happy: 'rg_happy',
    mayor_call: 'mayor_call',
    villain_fog: 'villain_fog',
    villain_robot: 'villain_robot',
    villain_master: 'villain_master',
    villain_weatherman: 'villain_weatherman',
    villain_bonnie: 'villain_bonnie',
    villain_drodd: 'villain_drodd',
    villain_thunderhawk: 'villain_thunderhawk',
    villain_bubbles: 'villain_bubbles',
    villain_ditto: 'villain_ditto',
    hero_ultra_light: 'hero_ultra_light',
    hero_mecha_rex: 'hero_mecha_rex',
    hero_wukong: 'hero_wukong',
    hero_nezha: 'hero_nezha',
    hero_prime_bot: 'hero_prime_bot',
    hero_blaze_ultra: 'hero_blaze_ultra',
    hero_haley_idle: 'hero_haley_idle',
    hero_haley_fly: 'hero_haley_fly',
    ep_scene_stage1: 'ep_scene_stage1',
    ep_scene_stage2: 'ep_scene_stage2',
    ep_scene_stage3: 'ep_scene_stage3',
    ep_scene_stage4: 'ep_scene_stage4',
    ep_scene_stage5: 'ep_scene_stage5',
    ep_scene_stage6: 'ep_scene_stage6',
    ep_scene_stage7: 'ep_scene_stage7',
    tutor_dad_3d: 'tutor_dad_3d'
  },
  videos: {
    laserCut: 'fx_laser_cut.mp4',
    takeoff: 'fx_takeoff.mp4',
    iceShatter: 'fx_laser_cut.mp4',
    victory: 'fx_victory.mp4'
  },
  voices: {
    mayorIntro: 'mayor_intro.mp3',
    rgReady: 'rg_ready.mp3',
    rgLaserGo: 'rg_laser_go.mp3',
    rgCorrect1: 'rg_correct_1.mp3',
    rgCorrect2: 'rg_correct_2.mp3',
    rgTryAgain: 'rg_try_again.mp3',
    rgThink1: 'rg_think_1.mp3',
    rgThink2: 'rg_think_2.mp3',
    rgThink3: 'rg_think_3.mp3',
    rgThink4: 'rg_think_4.mp3',
    rgIdleCheer: 'rg_idle_cheer.mp3',
    rgVictory: 'rg_victory.mp3',
    ultraSummon: 'ultra_summon.mp3',
    mechaSummon: 'mecha_summon.mp3',
    wukongSummon: 'wukong_summon.mp3',
    nezhaSummon: 'nezha_summon.mp3',
    primeSummon: 'prime_summon.mp3',
    blazeSummon: 'blaze_summon.mp3',
    rgMinigameGo: 'rg_minigame_go.mp3',
    rgCombo3: 'rg_combo_3.mp3',
    rgCombo5: 'rg_combo_5.mp3',
    mayorMissionApproved: 'mayor_mission_approved.mp3',
    mayorMissionLocked: 'mayor_mission_locked.mp3',
    haleyGear1: 'haley_gear_1.mp3',
    haleyGear2: 'haley_gear_2.mp3',
    haleyGear3: 'haley_gear_3.mp3',
    haleyGear4: 'haley_gear_4.mp3',
    haleyUltTogether: 'haley_ult_together.mp3',
    haleyGemVictory: 'haley_gem_victory.mp3'
  },
  sfx: {
    laser: 'sfx_laser.mp3',
    snap: 'sfx_snap.mp3',
    bounce: 'sfx_bounce.mp3',
    ding: 'sfx_ding.mp3',
    alarm: 'sfx_alarm.mp3',
    rain: 'sfx_rain.mp3',
    wind: 'sfx_wind.mp3',
    shield: 'sfx_shield.mp3',
    ultimate: 'sfx_ultimate.mp3'
  }
};

/**
 * 缺省高清图片降级复用规则（零裂图、零404请求、零代码色块占位）
 * - 角色缺省姿态复用 rg_idle.webp + CSS 姿态动效类
 * - 城区缺省背景复用 bg_zone_fog.webp + 城区氛围滤镜
 * - 反派缺省立绘复用 villain_fog.webp + 反派色调滤镜
 */
export const IMAGE_FALLBACK_RULES = {
  map_metro_city: {
    file: 'map_metro_city.webp',
    poseClass: 'scene-map-hd'
  },
  bg_zone_fog: {
    file: 'bg_zone_fog.webp',
    poseClass: 'bg-theme-fog'
  },
  bg_zone_city: {
    file: 'bg_zone_fog.webp',
    poseClass: 'bg-theme-city'
  },
  rg_idle: {
    file: 'rg_idle.webp',
    poseClass: 'rg-pose-idle',
    isHero: true
  },
  rg_flying: {
    file: 'rg_idle.webp',
    poseClass: 'rg-pose-flying',
    isHero: true
  },
  rg_laser: {
    file: 'rg_idle.webp',
    poseClass: 'rg-pose-laser',
    isHero: true
  },
  rg_happy: {
    file: 'rg_idle.webp',
    poseClass: 'rg-pose-happy',
    isHero: true
  },
  villain_fog: {
    file: 'villain_fog.webp',
    poseClass: 'villain-theme-freeze',
    isVillain: true
  },
  villain_weatherman: {
    file: 'villain_weatherman.webp',
    poseClass: 'villain-theme-original',
    isVillain: true
  },
  villain_bonnie: {
    file: 'villain_bonnie.webp',
    poseClass: 'villain-theme-original',
    isVillain: true
  },
  villain_drodd: {
    file: 'villain_drodd.webp',
    poseClass: 'villain-theme-original',
    isVillain: true
  },
  villain_thunderhawk: {
    file: 'villain_thunderhawk.webp',
    poseClass: 'villain-theme-original',
    isVillain: true
  },
  villain_bubbles: {
    file: 'villain_bubbles.webp',
    poseClass: 'villain-theme-original',
    isVillain: true
  },
  villain_ditto: {
    file: 'villain_ditto.webp',
    poseClass: 'villain-theme-original',
    isVillain: true
  },
  villain_robot: {
    file: 'villain_drodd.webp',
    poseClass: 'villain-theme-original',
    isVillain: true
  },
  villain_master: {
    file: 'villain_ditto.webp',
    poseClass: 'villain-theme-original',
    isVillain: true
  },
  mayor_call: {
    file: 'mayor_call.webp',
    poseClass: 'mayor-avatar-hd',
    fallbackSvgOnly: false
  },
  tutor_dad_3d: {
    file: 'tutor_dad_3d.webp',
    poseClass: ''
  }
};

/**
 * 各城区视觉氛围与原版角色名统一配置
 * Zone 1/2 反派统一为原版 Freddie Freeze，全市长统一为 Mayor Bloom
 */
export const ZONE_STAGE_THEMES = {
  zone1: {
    bgClass: 'zone-bg-frost',
    villainName: 'Freddie Freeze',
    villainAsset: 'villain_fog',
    villainTitle: 'FREEZE BLASTER BOSS',
    pinX: 16,
    pinY: 74
  },
  zone2: {
    bgClass: 'zone-bg-glacier',
    villainName: 'Freddie Freeze',
    villainAsset: 'villain_fog',
    villainTitle: 'ICE TOWER MASTER',
    pinX: 25,
    pinY: 31
  },
  zone3: {
    bgClass: 'zone-bg-reactor',
    villainName: 'Volt Crusher',
    villainAsset: 'villain_robot',
    villainTitle: 'POWER PLANT RAIDER',
    pinX: 49,
    pinY: 45
  },
  zone4: {
    bgClass: 'zone-bg-market',
    villainName: 'Coin Snatcher',
    villainAsset: 'villain_robot',
    villainTitle: 'MARKET MISCHIEF BOT',
    pinX: 57,
    pinY: 75
  },
  zone5: {
    bgClass: 'zone-bg-sky',
    villainName: 'Shadow Navigator',
    villainAsset: 'villain_master',
    villainTitle: 'COMPASS PHANTOM',
    pinX: 84,
    pinY: 62
  },
  zone6: {
    bgClass: 'zone-bg-vault',
    villainName: 'Master Mind',
    villainAsset: 'villain_master',
    villainTitle: 'EASTERN CODE KEEPER',
    pinX: 81,
    pinY: 28
  },
  zone7: {
    bgClass: 'zone-bg-signal',
    villainName: 'Static Jammer',
    villainAsset: 'villain_robot',
    villainTitle: 'SIGNAL TOWER HACKER',
    pinX: 60,
    pinY: 18
  }
};

export const MAYOR_NAME = '布鲁姆市长 (Mayor Bloom)';

export const ZONES_META = [
  {
    id: 'zone1',
    shortTag: '1区',
    code: '1区 · 重点',
    title: '迷雾物流中心',
    subject: '数学五单元',
    subjectClass: 'subj-math',
    desc: '四阶段分类整理、换标准重分、两层分类树与“正”字统计',
    dataFile: 'data/zone1_math_u5.json',
    priority: true,
    requiresTakeoff: true
  },
  {
    id: 'zone2',
    shortTag: '2区',
    code: '2区 · 重点',
    title: '冰封高塔',
    subject: '语文七单元',
    subjectClass: 'subj-cn',
    desc: '3首古诗声波破冰、雾与雪孩子排序连句及12个生字笔顺',
    dataFile: 'data/zone2_cn_u7.json',
    priority: true,
    requiresTakeoff: true
  },
  {
    id: 'zone3',
    shortTag: '3区',
    code: '3区 · 核心',
    title: '乘法发电厂',
    subject: '数学一/三单元',
    subjectClass: 'subj-math',
    desc: '9×9乘法矩阵、乘加乘减、连续退位减法与线段图应用题',
    dataFile: 'data/zone3_math_u1_u3.json',
    priority: true,
    requiresTakeoff: true
  },
  {
    id: 'zone4',
    shortTag: '4区',
    code: '4区 · 核心',
    title: '大都会集市',
    subject: '数学二单元·钱币',
    subjectClass: 'subj-math',
    desc: '人民币元角分换算比大小、两种付钱方案与购物找零',
    dataFile: 'data/zone4_math_u2.json',
    priority: false,
    requiresTakeoff: true
  },
  {
    id: 'zone5',
    shortTag: '5区',
    code: '5区 · 核心',
    title: '晴空指南针总部',
    subject: '数学四单元·方向',
    subjectClass: 'subj-math',
    desc: '东南西北校园平面图飞行路线与面向方向左右判断',
    dataFile: 'data/zone5_math_u4.json',
    priority: false,
    requiresTakeoff: true
  },
  {
    id: 'zone6',
    shortTag: '6区',
    code: '6区 · 秘库',
    title: '东方密码宝库',
    subject: '语文一至六单元',
    subjectClass: 'subj-cn',
    desc: '5首经典古诗、多音字、部首查字典、量词与寓言智慧',
    dataFile: 'data/zone6_cn_u1_u6.json',
    priority: false,
    requiresTakeoff: true
  },
  {
    id: 'zone7',
    shortTag: '7区',
    code: '7区 · 信号',
    title: '大都会信号塔',
    subject: '英语一至十单元',
    subjectClass: 'subj-en',
    desc: '五官五感、晨间顺序与运动、房间方位与水果拼盘听音点单',
    dataFile: 'data/zone7_english_u1_u9.json',
    priority: true,
    requiresTakeoff: false
  }
];

export const DEFAULT_SETTINGS = {
  parentPin: '9805',
  cloudbaseEnvId: '',
  cloudbaseAiModel: 'hy4-flash',
  cloudbaseAiEndpoint: '',
  cloudbaseFamilyId: 'default_family',
  xunfeiAuthEndpoint: '',
  ocrProxyEndpoint: '',
  xfAppId: '',
  xfApiKey: '',
  xfApiSecret: '',
  passScore: 70,
  speechTolerance: 8,
  dsApiKey: '',
  dsBaseUrl: 'https://api.deepseek.com',
  dsModel: 'deepseek-chat',
  dsOcrApiKey: '',
  dsOcrBaseUrl: '',
  dsOcrModel: '',
  mockSpeechMode: 'auto_smart',
  enableTakeoff: false,
  sfxEnabled: true,
  minigameTrigger: 'mid_and_boss', // 'mid_and_boss' | 'every_5' | 'every_3' | 'boss_only' | 'off'
  cinemaSkipRule: 'after_45s', // 'after_45s' | 'must_watch' | 'always'
  fitnessBreakMode: 'every_room', // 'every_room' | 'every_2_rooms' | 'off'
  fitnessDurationSec: 18, // 独自体感有效运动秒数：15 | 18 | 25 | 35
  fitnessEnabledIds: [
    'dance_knee_lock',
    'dance_squat_clap',
    'dance_side_balance',
    'dance_palm_lock',
    'badminton_spin',
    'badminton_lift',
    'long_jump',
    'sit_ups',
    'rocket_jacks_eye'
  ],
  tutorPersona: 'dad', // 家长指定的唯一学习辅导者：'roxy' | 'teacher' | 'dad' | 'mom'
  tutorCustomName: '', // 家长自定义称呼（如“王老师”“爸爸”）
  tutorVoiceEnabled: true, // 导师回复是否默认温柔语音朗读
  dailyPoemEnabled: true, // 每单元 4 首看画背古诗（进每间未通关迷宫房前背 1 首，共 24 首山水画）
  mathReadCheckMode: 'iat', // 数学第 1 阶读题检测模式：'iat'（讯飞语音转文字核对）| 'volume'（本地声波检测）
  dailyHomework: { date: '', updatedAt: 0, items: [], gateEnabled: false, concertConfig: { customTracks: [], hiddenDefaultIds: [], updatedAt: 0 } }, // 当日学校布置作业（默认关闭门禁，家长可在后台随时开启）
  homeworkParentConfirmedDate: '', // 家长确认今日作业已完成的日期（YYYY-MM-DD，次日自动重置）
  playAllowed: false, // 默认锁定：需完成学校与家长任务后由家长后台点击开启
  gameFrozen: false, // 家长紧急一键冻结游戏总开关（优先级高于 playAllowed 与限时）
  frozenAt: 0,
  frozenNote: '今天玩得很开心啦！Roxy 和 Super Haley 正在基地充电休息，请先放下平板休息眼睛、喝点水哦！',
  replayApprovedStageId: '', // 家长重新选派已通关关卡时赋予的二周目免门禁通行证
  missionAuthToken: '',
  missionOrderNote: '学校作业和每日练习全部出色完成！布鲁姆市长正式批准开启大都会超英行动！',
  missionDurationMin: 0, // 0 = 手动关闭前一直允许；>0 = 限时分钟数
  missionGrantedAt: 0,
  settingsUpdatedAt: 0,
  missionTargetStageIds: ['stage1'], // 家长本次任务唯一指定的开放关卡（严格单关）
  unlockedStages: ['stage1']
};

/**
 * 返回当前允许进入的全部关卡 ID 列表（支持家长端多选同时放行多个单元，去重保序，至少 1 关）
 */
export function getActiveAssignedStageIds(settings = {}) {
  const validIds = new Set(['stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage6', 'stage7']);
  const source =
    settings && Array.isArray(settings.missionTargetStageIds) && settings.missionTargetStageIds.length > 0
      ? settings.missionTargetStageIds
      : settings && Array.isArray(settings.unlockedStages) && settings.unlockedStages.length > 0
      ? settings.unlockedStages
      : [];
  const out = [];
  const seen = new Set();
  for (const id of source) {
    const clean = String(id || '').trim();
    if (clean && validIds.has(clean) && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out.length > 0 ? out : ['stage1'];
}

/**
 * 返回当前放行的首选关卡 ID（保持旧调用方兼容）
 */
export function getActiveAssignedStageId(settings = {}) {
  return getActiveAssignedStageIds(settings)[0];
}

/**
 * 获取当前本地自然日键 YYYY-MM-DD（作业每日必做门禁按本地日期重置）
 */
export function getLocalDateKey(date = new Date()) {
  const d = date instanceof Date ? date : new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * 评估「今日学校作业」必做门禁状态
 * 规则：仅当家长显式开启 dailyHomework.gateEnabled === true 时触发拦截；
 *       默认关闭，让孩子打开学生端可直接接着上次题目闯关。
 */
export function evaluateHomeworkGate(settings = {}, progress = {}, todayKey = getLocalDateKey()) {
  const hw = normalizeDailyHomework(settings && settings.dailyHomework);
  const items = hw.date === todayKey && Array.isArray(hw.items) ? hw.items : [];
  const progDay = (progress && progress.homeworkProgress && progress.homeworkProgress[todayKey]) || {};
  const pendingItems = items.filter((it) => !(progDay[it.id] && progDay[it.id].done));
  const doneCount = items.length - pendingItems.length;

  if (!hw.gateEnabled) {
    return { cleared: true, enabled: false, reason: 'disabled', todayKey, total: items.length, doneCount, pendingItems };
  }
  if (settings && settings.homeworkParentConfirmedDate === todayKey) {
    return { cleared: true, enabled: true, reason: 'parent_confirmed', todayKey, total: items.length, doneCount, pendingItems: [] };
  }
  if (items.length > 0) {
    if (pendingItems.length === 0) {
      return { cleared: true, enabled: true, reason: 'all_done', todayKey, total: items.length, doneCount: items.length, pendingItems: [] };
    }
    return { cleared: false, enabled: true, reason: 'pending_homework', todayKey, total: items.length, doneCount, pendingItems };
  }
  return { cleared: false, enabled: true, reason: 'await_parent_confirm', todayKey, total: 0, doneCount: 0, pendingItems: [] };
}

/**
 * 统一评估当前是否处于「家长已批准游戏」状态（支持手动开关 + 可选倒计时自动收队 + 可选今日作业门禁摘要）
 */
export function evaluatePlayAccess(settings = {}, progress = null) {
  const homeworkGate = progress ? evaluateHomeworkGate(settings, progress) : null;
  if (settings && settings.gameFrozen) {
    return { allowed: false, frozen: true, expired: false, remainingMin: 0, unlimited: false, ...(homeworkGate ? { homeworkGate } : {}) };
  }
  if (!settings || !settings.playAllowed) {
    return { allowed: false, frozen: false, expired: false, remainingMin: 0, unlimited: false, ...(homeworkGate ? { homeworkGate } : {}) };
  }
  const durMin = Number(settings.missionDurationMin || 0);
  const grantedAt = Number(settings.missionGrantedAt || 0);
  if (durMin <= 0 || grantedAt <= 0) {
    return { allowed: true, frozen: false, expired: false, remainingMin: 0, unlimited: true, ...(homeworkGate ? { homeworkGate } : {}) };
  }
  const elapsedMs = Date.now() - grantedAt;
  const totalMs = durMin * 60 * 1000;
  if (elapsedMs >= totalMs) {
    return { allowed: false, frozen: false, expired: true, remainingMin: 0, unlimited: false, ...(homeworkGate ? { homeworkGate } : {}) };
  }
  const remainingMin = Math.max(1, Math.ceil((totalMs - elapsedMs) / 60000));
  return { allowed: true, frozen: false, expired: false, remainingMin, unlimited: false, ...(homeworkGate ? { homeworkGate } : {}) };
}

export const DEFAULT_PROGRESS = {
  energy: 120,
  completedQuests: {},
  clearedZones: [],
  watchedEpisodes: [],
  takeoffUnlockedSession: {},
  unlockedWeapons: ['red_heat'],
  equippedWeapon: 'red_heat',
  unlockedAllies: ['ultra_nova', 'wukong'],
  equippedAlly: 'wukong',
  allyBlindBox: true,
  stageMasteryCount: {},
  upgradedCompletedQuests: {},
  holidayGiftClaimed: {},
  writingCompleted: [],
  poemDailyCompletedDate: '',
  poemMasteredIds: [],
  poemRoomCompleted: {},
  poemHistory: [],
  homeworkProgress: {},
  resetSeq: 0,
  updatedAt: 0
};

function expandLegacyFitnessIds(ids) {
  if (!Array.isArray(ids) || ids.length === 0) return [...DEFAULT_SETTINGS.fitnessEnabledIds];
  const out = [];
  for (const id of ids) {
    if (id === 'street_dance') {
      out.push('dance_knee_lock', 'dance_squat_clap', 'dance_side_balance', 'dance_palm_lock');
    } else if (id) {
      out.push(id);
    }
  }
  const uniq = [...new Set(out)];
  return uniq.length > 0 ? uniq : [...DEFAULT_SETTINGS.fitnessEnabledIds];
}

export function loadSettings() {
  try {
    const raw = getPersistenceStore().getItem(getStorageKey(STORAGE_KEYS.SETTINGS));
    if (!raw) return { ...DEFAULT_SETTINGS, dailyHomework: normalizeDailyHomework(DEFAULT_SETTINGS.dailyHomework) };
    const parsed = JSON.parse(raw);
    const merged = { ...DEFAULT_SETTINGS, ...parsed };
    merged.parentPin = normalizeParentPin(merged.parentPin);
    merged.dailyHomework = normalizeDailyHomework(merged.dailyHomework);
    merged.fitnessEnabledIds = expandLegacyFitnessIds(merged.fitnessEnabledIds);
    return merged;
  } catch (_err) {
    return { ...DEFAULT_SETTINGS, dailyHomework: normalizeDailyHomework(DEFAULT_SETTINGS.dailyHomework) };
  }
}

export function saveSettings(nextSettings) {
  const merged = { ...DEFAULT_SETTINGS, ...nextSettings };
  merged.parentPin = normalizeParentPin(merged.parentPin);
  merged.dailyHomework = normalizeDailyHomework(merged.dailyHomework);
  try {
    getPersistenceStore().setItem(getStorageKey(STORAGE_KEYS.SETTINGS), JSON.stringify(merged));
  } catch (_err) {
    // Ignore storage quota errors in restricted WebViews
  }
  return merged;
}

export function loadProgress() {
  try {
    const raw = getPersistenceStore().getItem(getStorageKey(STORAGE_KEYS.PROGRESS));
    if (!raw) return structuredCloneSafe(DEFAULT_PROGRESS);
    const parsed = JSON.parse(raw);
    return {
      ...structuredCloneSafe(DEFAULT_PROGRESS),
      ...parsed,
      completedQuests: parsed.completedQuests && typeof parsed.completedQuests === 'object' ? parsed.completedQuests : {},
      clearedZones: Array.isArray(parsed.clearedZones) ? parsed.clearedZones : [],
      watchedEpisodes: Array.isArray(parsed.watchedEpisodes) ? parsed.watchedEpisodes : [],
      takeoffUnlockedSession: parsed.takeoffUnlockedSession && typeof parsed.takeoffUnlockedSession === 'object' ? parsed.takeoffUnlockedSession : {},
      unlockedWeapons: Array.isArray(parsed.unlockedWeapons) && parsed.unlockedWeapons.length > 0 ? parsed.unlockedWeapons : ['red_heat'],
      unlockedAllies: Array.isArray(parsed.unlockedAllies) && parsed.unlockedAllies.length > 0 ? parsed.unlockedAllies : ['ultra_nova', 'wukong'],
      stageMasteryCount: parsed.stageMasteryCount && typeof parsed.stageMasteryCount === 'object' ? parsed.stageMasteryCount : {},
      upgradedCompletedQuests: parsed.upgradedCompletedQuests && typeof parsed.upgradedCompletedQuests === 'object' ? parsed.upgradedCompletedQuests : {},
      holidayGiftClaimed: parsed.holidayGiftClaimed && typeof parsed.holidayGiftClaimed === 'object' ? parsed.holidayGiftClaimed : {},
      writingCompleted: Array.isArray(parsed.writingCompleted) ? parsed.writingCompleted : [],
      poemDailyCompletedDate: typeof parsed.poemDailyCompletedDate === 'string' ? parsed.poemDailyCompletedDate : '',
      poemMasteredIds: Array.isArray(parsed.poemMasteredIds) ? parsed.poemMasteredIds : [],
      poemRoomCompleted: parsed.poemRoomCompleted && typeof parsed.poemRoomCompleted === 'object' ? parsed.poemRoomCompleted : {},
      poemHistory: Array.isArray(parsed.poemHistory) ? parsed.poemHistory : [],
      homeworkProgress: parsed.homeworkProgress && typeof parsed.homeworkProgress === 'object' ? parsed.homeworkProgress : {},
      resetSeq: Number(parsed.resetSeq || 0),
      updatedAt: Number(parsed.updatedAt || 0)
    };
  } catch (_err) {
    return structuredCloneSafe(DEFAULT_PROGRESS);
  }
}

export function saveProgress(progress, opts = {}) {
  const next = progress && typeof progress === 'object' ? progress : structuredCloneSafe(DEFAULT_PROGRESS);
  next.resetSeq = Number(next.resetSeq || 0);
  if (!opts || !opts.preserveTimestamp) {
    next.updatedAt = Date.now();
  } else {
    next.updatedAt = Number(next.updatedAt || 0);
  }
  try {
    getPersistenceStore().setItem(getStorageKey(STORAGE_KEYS.PROGRESS), JSON.stringify(next));
  } catch (_err) {
    // Ignore storage errors
  }
  return next;
}

export function resetAllProgress(resetSeq = 0) {
  const fresh = structuredCloneSafe(DEFAULT_PROGRESS);
  fresh.resetSeq = Number(resetSeq || 0);
  fresh.updatedAt = Date.now();
  saveProgress(fresh, { preserveTimestamp: true });
  return fresh;
}

function uniqStrList(a, b, mustInclude = []) {
  const out = [];
  const seen = new Set();
  for (const list of [mustInclude, a, b]) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const s = String(item || '').trim();
      if (s && !seen.has(s)) {
        seen.add(s);
        out.push(s);
      }
    }
  }
  return out;
}

function mergeHomeworkProgressMap(mapA, mapB) {
  const a = mapA && typeof mapA === 'object' ? mapA : {};
  const b = mapB && typeof mapB === 'object' ? mapB : {};
  const dates = [...new Set([...Object.keys(a), ...Object.keys(b)])]
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort()
    .slice(-14);
  const out = {};
  for (const d of dates) {
    const dayA = a[d] && typeof a[d] === 'object' ? a[d] : {};
    const dayB = b[d] && typeof b[d] === 'object' ? b[d] : {};
    const dayOut = {};
    for (const id of new Set([...Object.keys(dayA), ...Object.keys(dayB)])) {
      const rA = dayA[id] && typeof dayA[id] === 'object' ? dayA[id] : null;
      const rB = dayB[id] && typeof dayB[id] === 'object' ? dayB[id] : null;
      if (!rA && !rB) continue;
      if (!rA) { dayOut[id] = { ...rB }; continue; }
      if (!rB) { dayOut[id] = { ...rA }; continue; }
      const newer = Number(rB.doneAt || 0) >= Number(rA.doneAt || 0) ? rB : rA;
      dayOut[id] = {
        ...rA,
        ...rB,
        done: Boolean(rA.done || rB.done),
        doneAt: Math.max(Number(rA.doneAt || 0), Number(rB.doneAt || 0)),
        completedRepeats: Math.max(Number(rA.completedRepeats || 0), Number(rB.completedRepeats || 0)),
        ...(rA.score !== undefined || rB.score !== undefined
          ? { score: Math.max(Number(rA.score || 0), Number(rB.score || 0)) }
          : {}),
        ...(newer.playbackRate !== undefined ? { playbackRate: Number(newer.playbackRate) } : {}),
        ...(newer.wrongWords ? { wrongWords: newer.wrongWords } : {}),
        ...(newer.text ? { text: newer.text } : {})
      };
    }
    if (Object.keys(dayOut).length > 0) out[d] = dayOut;
  }
  return out;
}

function stableHomeworkProgressKey(hp) {
  if (!hp || typeof hp !== 'object') return '';
  return Object.keys(hp)
    .sort()
    .map((d) => {
      const day = hp[d] && typeof hp[d] === 'object' ? hp[d] : {};
      const inner = Object.keys(day)
        .sort()
        .map((id) => {
          const r = day[id] || {};
          return `${id}:${r.done ? 1 : 0}:${Number(r.completedRepeats || 0)}:${Number(r.score || 0)}`;
        })
        .join(',');
      return `${d}={${inner}}`;
    })
    .join(';');
}

function mergeStageArrayMap(mapA, mapB) {
  const out = {};
  const a = mapA && typeof mapA === 'object' ? mapA : {};
  const b = mapB && typeof mapB === 'object' ? mapB : {};
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    out[k] = uniqStrList(a[k], b[k]);
  }
  return out;
}

function countTotalSolvedItems(prog) {
  let n = 0;
  for (const m of [prog.completedQuests, prog.upgradedCompletedQuests]) {
    if (!m || typeof m !== 'object') continue;
    for (const arr of Object.values(m)) {
      if (Array.isArray(arr)) n += arr.length;
    }
  }
  return n;
}

/**
 * 多端进度无损合并纯函数（与云函数 rg-state-sync 内实现保持完全同构）
 */
export function mergeProgressSafe(localProg = {}, remoteProg = {}) {
  const base = structuredCloneSafe(DEFAULT_PROGRESS);
  const a = localProg && typeof localProg === 'object' ? localProg : {};
  const b = remoteProg && typeof remoteProg === 'object' ? remoteProg : {};

  const aHas = Object.keys(a).length > 0;
  const bHas = Object.keys(b).length > 0;
  const aTs = Number(a.updatedAt || 0);
  const bTs = Number(b.updatedAt || 0);

  const clearedZones = uniqStrList(a.clearedZones, b.clearedZones);
  const watchedEpisodes = uniqStrList(a.watchedEpisodes, b.watchedEpisodes);
  const writingCompleted = uniqStrList(a.writingCompleted, b.writingCompleted);
  const poemMasteredIds = uniqStrList(a.poemMasteredIds, b.poemMasteredIds);
  const poemRoomCompleted = {};
  const prA = a.poemRoomCompleted && typeof a.poemRoomCompleted === 'object' ? a.poemRoomCompleted : {};
  const prB = b.poemRoomCompleted && typeof b.poemRoomCompleted === 'object' ? b.poemRoomCompleted : {};
  for (const k of new Set([...Object.keys(prA), ...Object.keys(prB)])) {
    const va = typeof prA[k] === 'string' ? prA[k].trim() : '';
    const vb = typeof prB[k] === 'string' ? prB[k].trim() : '';
    if (va || vb) poemRoomCompleted[k] = va || vb;
  }
  const pDateA = typeof a.poemDailyCompletedDate === 'string' ? a.poemDailyCompletedDate : '';
  const pDateB = typeof b.poemDailyCompletedDate === 'string' ? b.poemDailyCompletedDate : '';
  const poemDailyCompletedDate = pDateA >= pDateB ? pDateA : pDateB;
  const poemHistMap = new Map();
  for (const item of [...(Array.isArray(a.poemHistory) ? a.poemHistory : []), ...(Array.isArray(b.poemHistory) ? b.poemHistory : [])]) {
    if (!item || typeof item !== 'object') continue;
    const key = `${item.date || ''}|${item.poemId || ''}|${item.roomSlotKey || ''}`;
    if (!poemHistMap.has(key)) poemHistMap.set(key, item);
  }
  const poemHistory = [...poemHistMap.values()]
    .sort((x, y) => String(y.date || '').localeCompare(String(x.date || '')))
    .slice(0, 40);
  const homeworkProgress = mergeHomeworkProgressMap(a.homeworkProgress, b.homeworkProgress);
  const unlockedWeapons = uniqStrList(a.unlockedWeapons, b.unlockedWeapons, ['red_heat']);
  const unlockedAllies = uniqStrList(a.unlockedAllies, b.unlockedAllies, ['ultra_nova', 'wukong']);
  const completedQuests = mergeStageArrayMap(a.completedQuests, b.completedQuests);
  const upgradedCompletedQuests = mergeStageArrayMap(a.upgradedCompletedQuests, b.upgradedCompletedQuests);

  const stageMasteryCount = {};
  const mcA = a.stageMasteryCount && typeof a.stageMasteryCount === 'object' ? a.stageMasteryCount : {};
  const mcB = b.stageMasteryCount && typeof b.stageMasteryCount === 'object' ? b.stageMasteryCount : {};
  for (const k of new Set([...Object.keys(mcA), ...Object.keys(mcB)])) {
    stageMasteryCount[k] = Math.max(Number(mcA[k] || 0), Number(mcB[k] || 0));
  }

  const holidayGiftClaimed = {};
  const hgA = a.holidayGiftClaimed && typeof a.holidayGiftClaimed === 'object' ? a.holidayGiftClaimed : {};
  const hgB = b.holidayGiftClaimed && typeof b.holidayGiftClaimed === 'object' ? b.holidayGiftClaimed : {};
  for (const k of new Set([...Object.keys(hgA), ...Object.keys(hgB)])) {
    holidayGiftClaimed[k] = Boolean(hgA[k] || hgB[k]);
  }

  const takeoffUnlockedSession = {
    ...(a.takeoffUnlockedSession && typeof a.takeoffUnlockedSession === 'object' ? a.takeoffUnlockedSession : {}),
    ...(b.takeoffUnlockedSession && typeof b.takeoffUnlockedSession === 'object' ? b.takeoffUnlockedSession : {})
  };
  const rawSessA = Array.isArray(a.takeoffUnlockedSession && a.takeoffUnlockedSession._sessions) ? a.takeoffUnlockedSession._sessions : [];
  const rawSessB = Array.isArray(b.takeoffUnlockedSession && b.takeoffUnlockedSession._sessions) ? b.takeoffUnlockedSession._sessions : [];
  const sessMap = new Map();
  for (const s of [...rawSessA, ...rawSessB]) {
    if (!s || typeof s !== 'object' || !s.sid) continue;
    const prev = sessMap.get(s.sid);
    if (!prev) {
      sessMap.set(s.sid, { ...s });
    } else {
      const fA = Number(prev.firstAnswerAt || 0);
      const fB = Number(s.firstAnswerAt || 0);
      sessMap.set(s.sid, {
        ...prev,
        ...s,
        loginAt: Math.min(Number(prev.loginAt || s.loginAt || 0), Number(s.loginAt || prev.loginAt || 0)),
        lastActiveAt: Math.max(Number(prev.lastActiveAt || 0), Number(s.lastActiveAt || 0)),
        firstAnswerAt: fA > 0 && fB > 0 ? Math.min(fA, fB) : Math.max(fA, fB, 0),
        lastAnswerAt: Math.max(Number(prev.lastAnswerAt || 0), Number(s.lastAnswerAt || 0)),
        answeredCount: Math.max(Number(prev.answeredCount || 0), Number(s.answeredCount || 0)),
        stageId: String((Number(s.lastActiveAt || 0) >= Number(prev.lastActiveAt || 0) ? s.stageId : prev.stageId) || '')
      });
    }
  }
  if (sessMap.size > 0) {
    takeoffUnlockedSession._sessions = [...sessMap.values()]
      .sort((x, y) => Number(x.loginAt || 0) - Number(y.loginAt || 0))
      .slice(-15);
  }

  const psA = a.takeoffUnlockedSession && typeof a.takeoffUnlockedSession._pageStats === 'object' ? a.takeoffUnlockedSession._pageStats : {};
  const psB = b.takeoffUnlockedSession && typeof b.takeoffUnlockedSession._pageStats === 'object' ? b.takeoffUnlockedSession._pageStats : {};
  const psDays = [...new Set([...Object.keys(psA), ...Object.keys(psB)])]
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort()
    .slice(-14);
  if (psDays.length > 0) {
    const mergedPs = {};
    for (const d of psDays) {
      const dayA = psA[d] && typeof psA[d] === 'object' ? psA[d] : {};
      const dayB = psB[d] && typeof psB[d] === 'object' ? psB[d] : {};
      const dayOut = {};
      for (const pk of new Set([...Object.keys(dayA), ...Object.keys(dayB)])) {
        const iA = dayA[pk] && typeof dayA[pk] === 'object' ? dayA[pk] : null;
        const iB = dayB[pk] && typeof dayB[pk] === 'object' ? dayB[pk] : null;
        if (!iA && !iB) continue;
        dayOut[pk] = {
          label: String((iB && iB.label) || (iA && iA.label) || pk).slice(0, 40),
          sec: Math.max(Number(iA?.sec || 0), Number(iB?.sec || 0)),
          visits: Math.max(Number(iA?.visits || 0), Number(iB?.visits || 0))
        };
      }
      if (Object.keys(dayOut).length > 0) mergedPs[d] = dayOut;
    }
    takeoffUnlockedSession._pageStats = mergedPs;
  }

  const alA = Array.isArray(a.takeoffUnlockedSession && a.takeoffUnlockedSession._actionLog) ? a.takeoffUnlockedSession._actionLog : [];
  const alB = Array.isArray(b.takeoffUnlockedSession && b.takeoffUnlockedSession._actionLog) ? b.takeoffUnlockedSession._actionLog : [];
  if (alA.length > 0 || alB.length > 0) {
    const actMap = new Map();
    for (const item of [...alA, ...alB]) {
      if (!item || typeof item !== 'object') continue;
      const key = item.id ? String(item.id) : `${item.ts || 0}|${item.act || ''}|${item.text || ''}`;
      if (!actMap.has(key)) actMap.set(key, item);
    }
    takeoffUnlockedSession._actionLog = [...actMap.values()]
      .sort((x, y) => Number(x.ts || 0) - Number(y.ts || 0))
      .slice(-120);
  }

  const lpA = a.takeoffUnlockedSession && typeof a.takeoffUnlockedSession._livePage === 'object' ? a.takeoffUnlockedSession._livePage : null;
  const lpB = b.takeoffUnlockedSession && typeof b.takeoffUnlockedSession._livePage === 'object' ? b.takeoffUnlockedSession._livePage : null;
  if (lpA || lpB) {
    takeoffUnlockedSession._livePage =
      Number(lpB?.updatedAt || 0) >= Number(lpA?.updatedAt || 0) ? (lpB || lpA) : lpA;
  }

  const resA = normalizeResumePoint(a.takeoffUnlockedSession && a.takeoffUnlockedSession._resume);
  const resB = normalizeResumePoint(b.takeoffUnlockedSession && b.takeoffUnlockedSession._resume);
  if (resA || resB) {
    takeoffUnlockedSession._resume =
      (resB && resB.updatedAt || 0) >= (resA && resA.updatedAt || 0) ? (resB || resA) : resA;
  }

  const aEnergy = aHas ? Number(a.energy ?? base.energy) : 0;
  const bEnergy = bHas ? Number(b.energy ?? base.energy) : 0;
  let energy = Math.max(aEnergy, bEnergy, aHas || bHas ? 0 : base.energy);
  if (aHas && bHas) {
    const aUnlockCnt = uniqStrList(a.unlockedWeapons, [], ['red_heat']).length + uniqStrList(a.unlockedAllies, [], ['ultra_nova', 'wukong']).length;
    const bUnlockCnt = uniqStrList(b.unlockedWeapons, [], ['red_heat']).length + uniqStrList(b.unlockedAllies, [], ['ultra_nova', 'wukong']).length;
    const aSolvedCnt = countTotalSolvedItems(a);
    const bSolvedCnt = countTotalSolvedItems(b);
    if (bUnlockCnt > aUnlockCnt && bTs >= aTs && bSolvedCnt >= aSolvedCnt) {
      energy = bEnergy;
    } else if (aUnlockCnt > bUnlockCnt && aTs >= bTs && aSolvedCnt >= bSolvedCnt) {
      energy = aEnergy;
    }
  }

  const newer = bTs > aTs ? b : a;
  const older = bTs > aTs ? a : b;
  const rawEqW = newer.equippedWeapon || older.equippedWeapon || 'red_heat';
  const equippedWeapon = unlockedWeapons.includes(rawEqW) ? rawEqW : 'red_heat';
  const rawEqA = newer.equippedAlly || older.equippedAlly || 'wukong';
  const equippedAlly = unlockedAllies.includes(rawEqA) ? rawEqA : unlockedAllies[0] || 'wukong';
  const allyBlindBox = typeof newer.allyBlindBox === 'boolean'
    ? newer.allyBlindBox
    : typeof older.allyBlindBox === 'boolean'
    ? older.allyBlindBox
    : true;

  return {
    energy,
    completedQuests,
    clearedZones,
    watchedEpisodes,
    takeoffUnlockedSession,
    unlockedWeapons,
    equippedWeapon,
    unlockedAllies,
    equippedAlly,
    allyBlindBox,
    stageMasteryCount,
    upgradedCompletedQuests,
    holidayGiftClaimed,
    writingCompleted,
    poemDailyCompletedDate,
    poemMasteredIds,
    poemRoomCompleted,
    poemHistory,
    homeworkProgress,
    resetSeq: Math.max(Number(a.resetSeq || 0), Number(b.resetSeq || 0)),
    updatedAt: Math.max(aTs, bTs)
  };
}

function stableSetKey(arr) {
  return [...new Set((Array.isArray(arr) ? arr : []).map((x) => String(x)))].sort().join('|');
}

function stableStageMapKey(mapObj) {
  if (!mapObj || typeof mapObj !== 'object') return '';
  return Object.keys(mapObj)
    .sort()
    .map((k) => `${k}:${stableSetKey(mapObj[k])}`)
    .join(';');
}

function stableNumMapKey(mapObj) {
  if (!mapObj || typeof mapObj !== 'object') return '';
  return Object.keys(mapObj)
    .sort()
    .map((k) => `${k}:${Number(mapObj[k] || 0)}`)
    .join(';');
}

function stableStrMapKey(mapObj) {
  if (!mapObj || typeof mapObj !== 'object') return '';
  return Object.keys(mapObj)
    .sort()
    .map((k) => `${k}:${String(mapObj[k] || '')}`)
    .join(';');
}

/**
 * 判断两份进度在业务意义上是否有实质差异（决定是否刷新 UI 或反向补推云端）
 */
export function hasProgressMeaningfulDiff(beforeProg = {}, afterProg = {}) {
  const a = beforeProg && typeof beforeProg === 'object' ? beforeProg : {};
  const b = afterProg && typeof afterProg === 'object' ? afterProg : {};
  if (Number(a.resetSeq || 0) !== Number(b.resetSeq || 0)) return true;
  if (Number(a.energy ?? 0) !== Number(b.energy ?? 0)) return true;
  if (stableSetKey(a.clearedZones) !== stableSetKey(b.clearedZones)) return true;
  if (stableSetKey(a.watchedEpisodes) !== stableSetKey(b.watchedEpisodes)) return true;
  if (stableSetKey(a.writingCompleted) !== stableSetKey(b.writingCompleted)) return true;
  if (stableSetKey(a.poemMasteredIds) !== stableSetKey(b.poemMasteredIds)) return true;
  if (stableStrMapKey(a.poemRoomCompleted) !== stableStrMapKey(b.poemRoomCompleted)) return true;
  if (stableHomeworkProgressKey(a.homeworkProgress) !== stableHomeworkProgressKey(b.homeworkProgress)) return true;
  if (stableSetKey(a.unlockedWeapons) !== stableSetKey(b.unlockedWeapons)) return true;
  if (stableSetKey(a.unlockedAllies) !== stableSetKey(b.unlockedAllies)) return true;
  if (stableStageMapKey(a.completedQuests) !== stableStageMapKey(b.completedQuests)) return true;
  if (stableStageMapKey(a.upgradedCompletedQuests) !== stableStageMapKey(b.upgradedCompletedQuests)) return true;
  if (stableNumMapKey(a.stageMasteryCount) !== stableNumMapKey(b.stageMasteryCount)) return true;
  const resA = normalizeResumePoint(a.takeoffUnlockedSession && a.takeoffUnlockedSession._resume);
  const resB = normalizeResumePoint(b.takeoffUnlockedSession && b.takeoffUnlockedSession._resume);
  const keyOfRes = (r) => (r ? `${r.stageId}|${r.roomKey}|${r.questId}|${r.mode}|${r.updatedAt}` : '');
  if (keyOfRes(resA) !== keyOfRes(resB)) return true;
  const bagA = a.takeoffUnlockedSession && typeof a.takeoffUnlockedSession === 'object' ? a.takeoffUnlockedSession : {};
  const bagB = b.takeoffUnlockedSession && typeof b.takeoffUnlockedSession === 'object' ? b.takeoffUnlockedSession : {};
  const sumPageSec = (ps) => {
    if (!ps || typeof ps !== 'object') return 0;
    let total = 0;
    for (const dayObj of Object.values(ps)) {
      if (!dayObj || typeof dayObj !== 'object') continue;
      for (const item of Object.values(dayObj)) {
        total += Number(item?.sec || 0);
      }
    }
    return total;
  };
  if (sumPageSec(bagA._pageStats) !== sumPageSec(bagB._pageStats)) return true;
  const alA = Array.isArray(bagA._actionLog) ? bagA._actionLog : [];
  const alB = Array.isArray(bagB._actionLog) ? bagB._actionLog : [];
  if (alA.length !== alB.length) return true;
  if (alA.length > 0 && String(alA[alA.length - 1]?.id || '') !== String(alB[alB.length - 1]?.id || '')) return true;
  if (Number(bagA._livePage?.updatedAt || 0) !== Number(bagB._livePage?.updatedAt || 0)) return true;
  return false;
}

function structuredCloneSafe(obj) {
  return JSON.parse(JSON.stringify(obj));
}
