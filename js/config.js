// ============================================================================
// config.js — Asset Path Contract, Fallback Reuse Rules, Zone Registry &
// Safe localStorage Persistence (Zero hardcoded API keys)
// ============================================================================

export const STORAGE_KEYS = {
  SETTINGS: 'rg_metro_academy_settings_v1',
  PROGRESS: 'rg_metro_academy_progress_v1'
};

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
    villain_master: 'villain_master'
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
    rgVictory: 'rg_victory.mp3'
  },
  sfx: {
    laser: 'sfx_laser.mp3',
    snap: 'sfx_snap.mp3',
    bounce: 'sfx_bounce.mp3',
    ding: 'sfx_ding.mp3',
    alarm: 'sfx_alarm.mp3',
    rain: 'sfx_rain.mp3',
    wind: 'sfx_wind.mp3'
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
  villain_robot: {
    file: 'villain_fog.webp',
    poseClass: 'villain-theme-volt',
    isVillain: true
  },
  villain_master: {
    file: 'villain_fog.webp',
    poseClass: 'villain-theme-master',
    isVillain: true
  },
  mayor_call: {
    file: 'mayor_call.webp',
    poseClass: 'mayor-avatar-hd',
    fallbackSvgOnly: true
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

export const MAYOR_NAME = 'Mayor Bloom';

export const ZONES_META = [
  {
    id: 'zone1',
    code: 'ZONE 1 · PRIORITY',
    title: 'Foggy Logistics Hub',
    subject: 'MATH U5',
    subjectClass: 'subj-math',
    desc: '4-Stage Classification, Re-sorting, 2-Level Tree & 正 Tally Pad',
    dataFile: 'data/zone1_math_u5.json',
    priority: true,
    requiresTakeoff: true
  },
  {
    id: 'zone2',
    code: 'ZONE 2 · PRIORITY',
    title: 'Frozen Tower',
    subject: 'CHINESE U7',
    subjectClass: 'subj-cn',
    desc: 'Ancient Eastern Code: 3 Sonic Poems, Mist/Snow Logic & 12 Hanzi Seals',
    dataFile: 'data/zone2_cn_u7.json',
    priority: true,
    requiresTakeoff: true
  },
  {
    id: 'zone3',
    code: 'ZONE 3 · CORE',
    title: 'Multiplication Power Plant',
    subject: 'MATH U3 + U1',
    subjectClass: 'subj-math',
    desc: '9×9 Matrix, Multiply-Add/Sub, Tens Borrow & SVG Segment Diagrams',
    dataFile: 'data/zone3_math_u1_u3.json',
    priority: true,
    requiresTakeoff: true
  },
  {
    id: 'zone4',
    code: 'ZONE 4 · CORE',
    title: 'Metro Market',
    subject: 'MATH U2 + EN U8',
    subjectClass: 'subj-math',
    desc: 'RMB 元角分 Conversion, Dual-Way Exact Payment & Change Check',
    dataFile: 'data/zone4_math_u2.json',
    priority: false,
    requiresTakeoff: true
  },
  {
    id: 'zone5',
    code: 'ZONE 5 · CORE',
    title: 'Sky & Compass HQ',
    subject: 'MATH U4 + EN U5/6',
    subjectClass: 'subj-math',
    desc: 'N/S/E/W Campus SVG Grid Flight Tracking & Facing Rotations',
    dataFile: 'data/zone5_math_u4.json',
    priority: false,
    requiresTakeoff: true
  },
  {
    id: 'zone6',
    code: 'ZONE 6 · VAULT',
    title: 'Eastern Code Vault',
    subject: 'CHINESE U1–U6',
    subjectClass: 'subj-cn',
    desc: '5 Classic Poems, Polyphones, Radical Lookup, Measure Words & Fables',
    dataFile: 'data/zone6_cn_u1_u6.json',
    priority: false,
    requiresTakeoff: true
  },
  {
    id: 'zone7',
    code: 'ZONE 7 · SIGNAL',
    title: 'Metro Signal Tower',
    subject: 'ENGLISH U1–U10',
    subjectClass: 'subj-en',
    desc: 'Five Senses, Morning & Sports, Room Prepositions & Fruit Plate Orders',
    dataFile: 'data/zone7_english_u1_u9.json',
    priority: true,
    requiresTakeoff: false
  }
];

export const DEFAULT_SETTINGS = {
  xfAppId: '',
  xfApiKey: '',
  xfApiSecret: '',
  passScore: 75,
  dsApiKey: '',
  dsBaseUrl: 'https://api.deepseek.com',
  dsModel: 'deepseek-chat',
  mockSpeechMode: 'auto_high',
  enableTakeoff: true,
  sfxEnabled: true
};

export const DEFAULT_PROGRESS = {
  energy: 120,
  completedQuests: {},
  clearedZones: [],
  takeoffUnlockedSession: {}
};

export function loadSettings() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.SETTINGS);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch (_err) {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(nextSettings) {
  const merged = { ...DEFAULT_SETTINGS, ...nextSettings };
  try {
    window.localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(merged));
  } catch (_err) {
    // Ignore storage quota errors in restricted WebViews
  }
  return merged;
}

export function loadProgress() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.PROGRESS);
    if (!raw) return structuredCloneSafe(DEFAULT_PROGRESS);
    const parsed = JSON.parse(raw);
    return {
      ...structuredCloneSafe(DEFAULT_PROGRESS),
      ...parsed,
      completedQuests: parsed.completedQuests || {}
    };
  } catch (_err) {
    return structuredCloneSafe(DEFAULT_PROGRESS);
  }
}

export function saveProgress(progress) {
  try {
    window.localStorage.setItem(STORAGE_KEYS.PROGRESS, JSON.stringify(progress));
  } catch (_err) {
    // Ignore storage errors
  }
  return progress;
}

export function resetAllProgress() {
  const fresh = structuredCloneSafe(DEFAULT_PROGRESS);
  saveProgress(fresh);
  return fresh;
}

function structuredCloneSafe(obj) {
  return JSON.parse(JSON.stringify(obj));
}
