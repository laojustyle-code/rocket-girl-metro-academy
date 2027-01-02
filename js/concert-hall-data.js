// ============================================================================
// concert-hall-data.js — 大都会跨年双场次音乐会精选曲目库 & B 站链接解析器
// - 12.31 默认开启「2026 大都会年终超英音乐会」
// - 1.1–1.3 默认开启「2027 大都会新年交响音乐会」
// - 支持家长在家长端直接粘贴 B 站链接 / 手机分享文案 / BV 号动态增删与跳高潮
// - 全部 10 首默认 BV 号已通过 B 站官方 API 与外链播放器实测（零付费墙）
// ============================================================================

export const CONCERT_SHOWS = [
  {
    id: 'year_end',
    shortLabel: '🎻 12.31 年终超英场',
    name: '2026 大都会年终超英音乐会',
    subtitle: '多首短曲精选 · 不爱听完随时点「换下一首」· 还能点礼花和叫蛋仔返场！',
    icon: '🎻',
    accentGrad: 'linear-gradient(135deg, #6a1b9a 0%, #c62828 55%, #ff8f00 100%)',
    tracks: [
      {
        id: 'ye_avengers',
        bvid: 'BV1D1421i7cF',
        page: 1,
        startSec: 15,
        title: '《复仇者联盟 & 漫威超英》顶级交响乐团震撼现场',
        durationLabel: '高燃组曲',
        tip: '蓝光大舞台超英集结！想换歌随时点「换下一首」！',
        tag: '超英燃曲'
      },
      {
        id: 'ye_mario',
        bvid: 'BV1n7411Y7yc',
        page: 1,
        startSec: 0,
        title: '《超级马里奥银河》管弦乐团录制现场',
        durationLabel: '2:11',
        tip: '像太空飞船起飞一样的游戏交响乐，轻快又带感！',
        tag: '太空冒险'
      },
      {
        id: 'ye_frozen',
        bvid: 'BV1LNHDzBEGj',
        page: 1,
        startSec: 0,
        title: '《冰雪奇缘》Let It Go 音乐剧高清现场',
        durationLabel: '3:00',
        tip: '一秒变身冰雪魔法大舞台，高能全场沸腾！',
        tag: '魔法音乐剧'
      },
      {
        id: 'ye_tom_bowl',
        bvid: 'BV1VWhEzBEBs',
        page: 1,
        startSec: 22,
        title: '《猫和老鼠：万能指挥家》交响乐大作战',
        durationLabel: '7:23',
        tip: '汤姆和杰瑞抢指挥棒！看累了随时点下一首哦！',
        tag: '爆笑交响'
      },
      {
        id: 'ye_pirates',
        bvid: 'BV1ox411p7pM',
        page: 1,
        startSec: 0,
        title: '《加勒比海盗》700 万播放管弦合奏现场',
        durationLabel: '7:04',
        tip: '大航海冒险史诗旋律，听完高潮段随时切歌！',
        tag: '史诗管弦'
      }
    ]
  },
  {
    id: 'new_year',
    shortLabel: '🎆 1.1 新春交响场',
    name: '2027 大都会新春交响音乐会',
    subtitle: '9 首经典短曲精选（约 20 分钟+ 自由畅听）· 随时切歌 · 鼓掌放烟花 & 蛋仔返场！',
    icon: '🎆',
    accentGrad: 'linear-gradient(135deg, #d84315 0%, #ad1457 52%, #283593 100%)',
    tracks: [
      {
        id: 'ny_spring_overture',
        bvid: 'BV1xf4y1z7Q8',
        page: 1,
        startSec: 0,
        title: '国家大剧院《春节序曲》新春交响现场',
        durationLabel: '4:39',
        tip: '大红喜庆年味开场！跟着锣鼓声一起欢呼迎新年！',
        tag: '新春开场'
      },
      {
        id: 'ny_radetzky',
        bvid: 'BV1Eg4y1r7tC',
        page: 1,
        startSec: 0,
        title: '2024 维也纳新年音乐会《拉德茨基进行曲》金色大厅现场',
        durationLabel: '3:25',
        tip: '全世界最著名的跨年拍手神曲！跟着指挥一起拍手！',
        tag: '维也纳拍手'
      },
      {
        id: 'ny_polka_thunder',
        bvid: 'BV1Bq4y127Xt',
        page: 1,
        startSec: 0,
        title: '小约翰·施特劳斯《雷电波尔卡》交响现场',
        durationLabel: '3:37',
        tip: '大鼓和铙钹模仿闪电雷鸣，超刺激的新年经典！',
        tag: '电闪雷鸣'
      },
      {
        id: 'ny_aquarium',
        bvid: 'BV1MP411K79n',
        page: 1,
        startSec: 0,
        title: '圣-桑《动物狂欢节：水族馆》可爱动画版',
        durationLabel: '2:14',
        tip: '叮叮咚咚像海底泡泡和荧光小鱼在发光游动！',
        tag: '童话动画'
      },
      {
        id: 'ny_sugar_plum',
        bvid: 'BV1nPhv6jEwT',
        page: 1,
        startSec: 0,
        title: '柴可夫斯基《胡桃夹子：糖果仙子舞曲》纯享',
        durationLabel: '1:47',
        tip: '梦幻清脆的钢片琴，不到 2 分钟超精致！',
        tag: '梦幻钢片琴'
      },
      {
        id: 'ny_cancan',
        bvid: 'BV1sr421c7vW',
        page: 1,
        startSec: 0,
        title: '科隆西德广播交响乐团《康康舞曲》欢乐现场',
        durationLabel: '2:43',
        tip: '一响起就想跳起来的超燃快节奏古典神曲！',
        tag: '超燃舞曲'
      },
      {
        id: 'ny_ponyo',
        bvid: 'BV18K4y1V7kg',
        page: 1,
        startSec: 0,
        title: '久石让武道馆《悬崖上的金鱼公主（波妞）》千人现场',
        durationLabel: '3:24',
        tip: '可爱又元气的波妞大合唱，超级欢乐治愈！',
        tag: '宫崎骏现场'
      },
      {
        id: 'ny_totoro',
        bvid: 'BV1gZ4y147HN',
        page: 1,
        startSec: 0,
        title: '久石让武道馆《龙猫：散步》童声合唱现场',
        durationLabel: '5:04',
        tip: '超欢乐的《散步》现场合唱，跟着节奏迈步走！',
        tag: '童声合唱'
      },
      {
        id: 'ny_starwars',
        bvid: 'BV14x411k7xF',
        page: 1,
        startSec: 22,
        title: '维也纳爱乐乐团《星球大战》太空主题曲',
        durationLabel: '5:38',
        tip: '世界顶级乐团奏响宇宙星辰，送给 2027 的小英雄！',
        tag: '宇宙星辰'
      }
    ]
  },
  {
    id: 'tang_song',
    shortLabel: '🎤 唐宋好声音',
    name: '2027 新春专场 ·《唐宋好声音》诗词说唱演唱会',
    subtitle: '做完数学题来听歌学唐诗宋词 · 9 组唐宋大咖依次登台讲人物、赏金句、踩鼓点背名篇！',
    icon: '🎤',
    accentGrad: 'linear-gradient(135deg, #9d174d 0%, #c2410c 52%, #1d4ed8 100%)',
    isPoetryShow: true,
    tracks: [
      {
        id: 'ts_default_full',
        bvid: 'BV1gE1ZzLE8B',
        page: 1,
        startSec: 0,
        title: '六神磊磊《唐宋好声音》完整高清版',
        durationLabel: '11:42',
        tip: '已预置官方原片！点右侧任意诗人自动跳转到他的专属高光片段！',
        tag: '唐宋好声音'
      }
    ]
  }
];

export function getConcertShowById(showId) {
  return CONCERT_SHOWS.find((s) => s.id === showId) || CONCERT_SHOWS[0];
}

/**
 * 从完整 URL、B 站手机分享带标题文案或纯 BV 号中提取 { bvid, page, guessedTitle }
 */
export function parseBilibiliInput(rawText) {
  const txt = String(rawText || '').trim();
  if (!txt) return null;
  const bvMatch = txt.match(/BV[0-9A-Za-z]{10}/);
  if (!bvMatch) return null;
  const bvid = bvMatch[0];

  const pageMatch = txt.match(/[?&]p=(\d+)/i);
  const page = pageMatch ? Math.max(1, parseInt(pageMatch[1], 10) || 1) : 1;

  // 尽量提取【标题】或链接前的中文标题片段
  let guessedTitle = '';
  const bracketMatch = txt.match(/【([^】]{2,60})】/);
  if (bracketMatch && bracketMatch[1]) {
    guessedTitle = bracketMatch[1].trim();
  } else {
    const beforeUrl = txt.split(/https?:\/\//i)[0].replace(bvid, '').replace(/[|\-—·\s]+$/g, '').trim();
    if (beforeUrl.length >= 2 && beforeUrl.length <= 60) {
      guessedTitle = beforeUrl;
    }
  }
  return { bvid, page, guessedTitle };
}

/**
 * 拼装 B 站官方纯净 HTML5 播放器地址（兼容安卓平板/PC 零 403，默认关弹幕、自动播、支持 t 跳高潮）
 */
export function buildBilibiliEmbedUrl({ bvid, page = 1, startSec = 0, autoplay = 1 } = {}) {
  const safeBv = String(bvid || '').trim();
  const safePage = Math.max(1, parseInt(page, 10) || 1);
  const safeStart = Math.max(0, Math.min(7200, parseInt(startSec, 10) || 0));
  const safeAuto = autoplay ? 1 : 0;
  let url = `https://www.bilibili.com/blackboard/html5mobileplayer.html?bvid=${encodeURIComponent(safeBv)}&p=${safePage}&danmaku=0&autoplay=${safeAuto}`;
  if (safeStart > 0) {
    url += `&t=${safeStart}`;
  }
  return url;
}

export function buildBilibiliWatchUrl({ bvid, page = 1 } = {}) {
  const safeBv = String(bvid || '').trim();
  const safePage = Math.max(1, parseInt(page, 10) || 1);
  return `https://www.bilibili.com/video/${encodeURIComponent(safeBv)}/?p=${safePage}`;
}

/**
 * 返回默认场次 ID：支持 URL ?concert=year_end|new_year 覆盖；
 * 12-31 默认 year_end（年终音乐会），其余默认 new_year（新年音乐会）
 */
export function getDefaultConcertShowId(now = new Date()) {
  try {
    const params = new URLSearchParams(window.location.search || '');
    const forced = (params.get('concert') || '').trim().toLowerCase();
    if (forced === 'year_end' || forced === 'new_year' || forced === 'tang_song') return forced;
  } catch (_e) {
    // ignore
  }
  const d = now instanceof Date ? now : new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  if (`${m}-${day}` === '12-31') return 'year_end';
  return 'new_year';
}

const TANGSONG_MEDIA_PREF_KEY = 'rg_tangsong_media_pref_v1';

export function loadTangSongMediaPref() {
  try {
    const raw = window.localStorage.getItem(TANGSONG_MEDIA_PREF_KEY);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    if (!obj || typeof obj !== 'object') return null;
    const bvid = String(obj.bvid || '').trim();
    if (!/^BV[0-9A-Za-z]{10}$/.test(bvid)) return null;
    return {
      bvid,
      page: Math.max(1, parseInt(obj.page, 10) || 1),
      title: String(obj.title || '《唐宋好声音》B站说唱演唱会').slice(0, 60)
    };
  } catch (_e) {
    return null;
  }
}

export function saveTangSongMediaPref(pref) {
  try {
    if (!pref || !pref.bvid) {
      window.localStorage.removeItem(TANGSONG_MEDIA_PREF_KEY);
      return null;
    }
    const clean = {
      bvid: String(pref.bvid).trim(),
      page: Math.max(1, parseInt(pref.page, 10) || 1),
      title: String(pref.title || '《唐宋好声音》B站说唱演唱会').slice(0, 60)
    };
    window.localStorage.setItem(TANGSONG_MEDIA_PREF_KEY, JSON.stringify(clean));
    return clean;
  } catch (_e) {
    return null;
  }
}

export function normalizeConcertConfig(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const customTracks = [];
  const rawList = Array.isArray(src.customTracks) ? src.customTracks : [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const bvidMatch = String(item.bvid || '').trim().match(/^BV[0-9A-Za-z]{10}$/);
    if (!bvidMatch) continue;
    const showId = item.showId === 'new_year' ? 'new_year' : item.showId === 'tang_song' ? 'tang_song' : 'year_end';
    customTracks.push({
      id: String(item.id || `cu_${bvidMatch[0]}_${customTracks.length}`).slice(0, 48),
      showId,
      bvid: bvidMatch[0],
      page: Math.max(1, parseInt(item.page, 10) || 1),
      startSec: Math.max(0, Math.min(7200, parseInt(item.startSec, 10) || 0)),
      title: String(item.title || bvidMatch[0]).trim().slice(0, 60) || bvidMatch[0],
      durationLabel: String(item.durationLabel || '精选').trim().slice(0, 12) || '精选',
      tip: String(item.tip || '家长特别为你挑选的音乐会曲目！').trim().slice(0, 80),
      tag: String(item.tag || '家长精选').trim().slice(0, 16) || '家长精选',
      isCustom: true
    });
    if (customTracks.length >= 24) break;
  }

  const hiddenDefaultIds = Array.isArray(src.hiddenDefaultIds)
    ? [...new Set(src.hiddenDefaultIds.map((x) => String(x || '').trim()).filter(Boolean))].slice(0, 24)
    : [];

  return {
    customTracks,
    hiddenDefaultIds,
    updatedAt: Number(src.updatedAt || 0)
  };
}

/**
 * 合并家长自定义曲目（置顶）与未隐藏的默认精选曲目；若全部隐藏则兜底返回默认曲目
 */
export function resolveConcertPlaylist(showId, concertConfig) {
  const show = getConcertShowById(showId);
  const cfg = normalizeConcertConfig(concertConfig);
  const custom = cfg.customTracks
    .filter((t) => t.showId === show.id)
    .map((t) => ({ ...t, isCustom: true }));
  const hiddenSet = new Set(cfg.hiddenDefaultIds);
  const visibleDefaults = show.tracks
    .filter((t) => !hiddenSet.has(t.id))
    .map((t) => ({ ...t, showId: show.id, isCustom: false }));
  const merged = [...custom, ...visibleDefaults];
  if (merged.length > 0) return merged;
  return show.tracks.map((t) => ({ ...t, showId: show.id, isCustom: false }));
}
