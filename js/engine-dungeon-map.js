// ============================================================================
// engine-dungeon-map.js — 反派基地「🗺️ 走迷宫 · 攒 4 件实战神装」引擎
// - 把每一关的 16–30 道现有题无缝拆分为 4 个迷宫房间（前 3 房间自由选岔路 + 第 4 房间核心密室）
// - 每攻克 1 个房间，Super Haley 沿发光路径飞入并开启宝箱获得 1 件真实增强最终 Boss 战的神装！
// - 集齐 4 件神装后开启终极 Boss 决战大门（Super Haley + Roxy + 光之巨人 30 秒满装合体战！）
// ============================================================================

import { ASSET_PATHS } from './config.js?v=v51';
import { getGemByStageId } from './episodes-story.js?v=v51';
import { playSfx, playVoice } from './asset-manager.js?v=v51';
import { syncAllFullscreenButtons } from './fullscreen-helper.js?v=v51';
import { getMathQuestBatchLimit } from './engine-math-pad.js?v=v51';

export const DUNGEON_GEARS = [
  {
    id: 'gear_laser',
    roomKey: 'room1',
    icon: '🔥',
    name: '激光增幅核心',
    enName: 'LASER BOOSTER',
    buffText: '双人热射线威力 +40% · 光束加粗连射加速！',
    voiceFile: ASSET_PATHS.voices.haleyGear1,
    voiceText: 'Awesome job, Haley! You unlocked the Laser Booster Core! Our heat vision is super charged!'
  },
  {
    id: 'gear_shield',
    roomKey: 'room2',
    icon: '🛡️',
    name: '反射护盾矩阵',
    enName: 'REFLECT SHIELD',
    buffText: '能量护盾时长翻倍、冷却减半、弹反暴击 150！',
    voiceFile: ASSET_PATHS.voices.haleyGear2,
    voiceText: 'Way to go, Haley! You got the Reflect Shield Matrix! Now we can bounce attacks right back!'
  },
  {
    id: 'gear_beacon',
    roomKey: 'room3',
    icon: '🌟',
    name: '英雄召唤信标',
    enName: 'SUMMON BEACON',
    buffText: '终极战开局怒气直冲 90% · 秒招光之巨人/机甲霸王龙！',
    voiceFile: ASSET_PATHS.voices.haleyGear3,
    voiceText: 'Amazing, Haley! You found the Hero Summon Beacon! Ultra Nova and Mecha Rex are ready to join us!'
  },
  {
    id: 'gear_reactor',
    roomKey: 'room4',
    icon: '⚡',
    name: '超级暴走反应堆',
    enName: 'HYPER REACTOR',
    buffText: '终极 Boss 决战延长至 30 秒 + 全屏雷电暴击！',
    voiceFile: ASSET_PATHS.voices.haleyGear4,
    voiceText: 'Unstoppable, Haley! All four Super Gears are online! Open the Boss Gate — let us fight together!'
  }
];

/**
 * 将数学题打包为适合平板横屏一页展示的微批组：
 * - 纯计算题（limit=4）优先集中打包为 4 题一组（2×2 满屏大字），避免被拆成 2+2
 * - 其余可并排数学题（limit=2）按每组 2 题打包
 * - 复杂图示/购物/路线/高阶题（limit=1）独占 1 题大屏
 */
function packMathIntoSmallGroups(mathArr) {
  const simple6 = [];
  const simple4 = [];
  const pair2 = [];
  const solo1 = [];
  for (const q of mathArr) {
    const lim = q._engine === 'math_pad' ? getMathQuestBatchLimit(q) : 1;
    if (lim >= 6) simple6.push(q);
    else if (lim >= 4) simple4.push(q);
    else if (lim >= 2) pair2.push(q);
    else solo1.push(q);
  }
  const groups = [];
  for (let i = 0; i < simple6.length; i += 6) {
    groups.push(simple6.slice(i, i + 6));
  }
  for (let i = 0; i < simple4.length; i += 4) {
    groups.push(simple4.slice(i, i + 4));
  }
  for (let i = 0; i < pair2.length; i += 2) {
    groups.push(pair2.slice(i, i + 2));
  }
  for (const q of solo1) {
    groups.push([q]);
  }
  return groups;
}

/**
 * 房内三科穿插排序：按「1 组数学(1~2题) → 1 题语文 → 1 题英语」交替排布，彻底告别纯分科连做
 */
function interleaveBucketQuests(bMathGroups, bCn, bEn) {
  const out = [];
  let mi = 0;
  let ci = 0;
  let ei = 0;
  while (mi < bMathGroups.length || ci < bCn.length || ei < bEn.length) {
    if (mi < bMathGroups.length) {
      out.push(...bMathGroups[mi]);
      mi += 1;
    }
    if (ci < bCn.length) {
      out.push(bCn[ci]);
      ci += 1;
    }
    if (ei < bEn.length) {
      out.push(bEn[ei]);
      ei += 1;
    }
  }
  return out;
}

/**
 * 将当前关卡的完整 questList（16-30 题）重构为「4 间三科混搭短房间」（零丢题、零重复）
 * - 每间约 4–8 题，房内按「数学(1~2题) → 语文(1题) → 英语(1题)」交叉排布
 * - room1（能量前哨站）→ 掉落 🔥 激光增幅核心
 * - room2（极速通道室）→ 掉落 🛡️ 反射护盾矩阵
 * - room3（彩虹信号室）→ 掉落 🌟 英雄召唤信标
 * - room4（反派核心密室：含进阶数学 & 看图讲故事）→ 掉落 ⚡ 超级暴走反应堆
 */
export function buildDungeonRooms(stageCfg, questList, { isUpgradeMode = false } = {}) {
  const countSubj = (list) => ({
    math: list.filter((q) => q._subject === 'math').length,
    cn: list.filter((q) => q._subject === 'cn').length,
    en: list.filter((q) => q._subject === 'en').length
  });

  if (isUpgradeMode) {
    // 二周目「👑 总指挥官」专属编排：Room 4 固定放 3 道跨学科闭环题（英→数→语），其余 9 题三科混搭进前 3 间！
    const capstoneRaw = questList.filter((q) => q.capstone);
    const subjRank = { en: 0, math: 1, cn: 2 };
    const room4Quests = [...capstoneRaw].sort((a, b) => (subjRank[a._subject] ?? 9) - (subjRank[b._subject] ?? 9));
    const capIds = new Set(room4Quests.map((q) => q.id));
    const rest = questList.filter((q) => !capIds.has(q.id));

    const rMath = rest.filter((q) => q._subject === 'math');
    const rCn = rest.filter((q) => q._subject === 'cn');
    const rEn = rest.filter((q) => q._subject === 'en');
    const buckets = [
      { m: [], c: [], e: [] },
      { m: [], c: [], e: [] },
      { m: [], c: [], e: [] }
    ];
    rMath.forEach((q, i) => buckets[i % 3].m.push(q));
    rCn.forEach((q, i) => buckets[i % 3].c.push(q));
    rEn.forEach((q, i) => buckets[i % 3].e.push(q));

    const firstThree = buckets.map((b) => {
      const out = [];
      const maxLen = Math.max(b.m.length, b.c.length, b.e.length);
      for (let i = 0; i < maxLen; i++) {
        if (b.m[i]) out.push(b.m[i]);
        if (b.c[i]) out.push(b.c[i]);
        if (b.e[i]) out.push(b.e[i]);
      }
      return out;
    });

    return [
      {
        key: 'room1',
        title: '故障侦测前哨',
        subTitle: '二周目 · 审错官 + 线索破案',
        icon: '🔍',
        gear: DUNGEON_GEARS[0],
        quests: firstThree[0],
        subjectCounts: countSubj(firstThree[0]),
        branch: 'top'
      },
      {
        key: 'room2',
        title: '逻辑蓝图密道',
        subTitle: '二周目 · 估算快筛 + 因果骨架',
        icon: '📐',
        gear: DUNGEON_GEARS[1],
        quests: firstThree[1],
        subjectCounts: countSubj(firstThree[1]),
        branch: 'mid'
      },
      {
        key: 'room3',
        title: '英文情报高塔',
        subTitle: '二周目 · 指代追踪 + 降噪推理',
        icon: '📡',
        gear: DUNGEON_GEARS[2],
        quests: firstThree[2],
        subjectCounts: countSubj(firstThree[2]),
        branch: 'bot'
      },
      {
        key: 'room4',
        title: '跨学科闭环密室',
        subTitle: '🔗 英规则 → 数调参 → 语简报',
        icon: '🔗',
        gear: DUNGEON_GEARS[3],
        quests: room4Quests,
        subjectCounts: countSubj(room4Quests),
        branch: 'core'
      }
    ];
  }

  const mathBasic = [];
  const mathHard = [];
  const cnCore = [];
  const cnStory = [];
  const cnDictation = [];
  const cnReading = [];
  const cnWriting = [];
  const enAll = [];

  for (const q of questList) {
    if (q._subject === 'math') {
      if (q.challenge) mathHard.push(q);
      else mathBasic.push(q);
    } else if (q._subject === 'cn') {
      if (q.type === 'picture_writing') cnWriting.push(q);
      else if (q.type === 'reading_comprehension') cnReading.push(q);
      else if (q.type === 'word_dictation') cnDictation.push(q);
      else if (q.type === 'story_picture') cnStory.push(q);
      else cnCore.push(q);
    } else {
      enAll.push(q);
    }
  }

  const buckets = [
    { mathGroups: [], cn: [], en: [] },
    { mathGroups: [], cn: [], en: [] },
    { mathGroups: [], cn: [], en: [] },
    { mathGroups: [], cn: [], en: [] }
  ];

  // 计算当前某桶已装总题数，用于均衡分配
  const bucketSize = (idx) => {
    const b = buckets[idx];
    const mCnt = b.mathGroups.reduce((sum, g) => sum + g.length, 0);
    return mCnt + b.cn.length + b.en.length;
  };

  // 1. 固定核心语文板块分布（遵循「字词/说话 → 阅读 → 压轴写话」递进）
  //    - 看图说话放前两间（房间1、房间2）作为写话热身
  cnStory.forEach((q, idx) => {
    buckets[idx % 2].cn.push(q);
  });
  //    - 词语听写 2 组分别放房间 1 与房间 3
  cnDictation.forEach((q, idx) => {
    buckets[idx === 0 ? 0 : 2].cn.push(q);
  });
  //    - 短文阅读理解放房间 2（若有第2篇放房间 3）
  cnReading.forEach((q, idx) => {
    buckets[idx === 0 ? 1 : 2].cn.push(q);
  });

  // 2. 压轴 mathHard 优先放入后两间（偏向 room4 / room3）
  const hardGroups = packMathIntoSmallGroups(mathHard);
  hardGroups.forEach((grp, idx) => {
    const target = idx % 2 === 0 ? 3 : 2;
    buckets[target].mathGroups.push(grp);
  });

  // 3. 英语题轮询放入 0 -> 1 -> 2 -> 3（保证尽量每间都有英语）
  enAll.forEach((q, idx) => {
    buckets[idx % 4].en.push(q);
  });

  // 4. 基础数学微批组优先填补当前题数最少的房间（均衡每间题量）
  const basicGroups = packMathIntoSmallGroups(mathBasic);
  basicGroups.forEach((grp) => {
    let best = 0;
    for (let i = 1; i < 4; i++) {
      if (bucketSize(i) < bucketSize(best)) best = i;
    }
    buckets[best].mathGroups.push(grp);
  });

  // 5. 其余基础语文题优先填补当前语文题数最少的房间
  cnCore.forEach((q) => {
    let best = 0;
    for (let i = 1; i < 4; i++) {
      if (buckets[i].cn.length < buckets[best].cn.length) {
        best = i;
      } else if (buckets[i].cn.length === buckets[best].cn.length && bucketSize(i) < bucketSize(best)) {
        best = i;
      }
    }
    buckets[best].cn.push(q);
  });

  // 6. 房内三科穿插生成题目列表，并把本关压轴「看图写话」强制放在第 4 间（核心密室）最后一题！
  const roomQuests = buckets.map((b) => interleaveBucketQuests(b.mathGroups, b.cn, b.en));
  cnWriting.forEach((q) => {
    roomQuests[3].push(q);
  });

  // 安全校验：确保任何题都不会遗漏或重复
  const seen = new Set();
  for (let i = 0; i < 4; i++) {
    roomQuests[i] = roomQuests[i].filter((q) => {
      if (!q || !q.id || seen.has(q.id)) return false;
      seen.add(q.id);
      return true;
    });
  }
  for (const q of questList) {
    if (!seen.has(q.id)) {
      let minIdx = 0;
      for (let i = 1; i < 4; i++) {
        if (roomQuests[i].length < roomQuests[minIdx].length) minIdx = i;
      }
      roomQuests[minIdx].push(q);
      seen.add(q.id);
    }
  }

  return [
    {
      key: 'room1',
      title: '能量前哨站',
      subTitle: '三科混搭 · 激光能源区',
      icon: '⚡',
      gear: DUNGEON_GEARS[0],
      quests: roomQuests[0],
      subjectCounts: countSubj(roomQuests[0]),
      branch: 'top'
    },
    {
      key: 'room2',
      title: '极速通道室',
      subTitle: '三科混搭 · 护盾矩阵区',
      icon: '🌪️',
      gear: DUNGEON_GEARS[1],
      quests: roomQuests[1],
      subjectCounts: countSubj(roomQuests[1]),
      branch: 'mid'
    },
    {
      key: 'room3',
      title: '彩虹信号室',
      subTitle: '三科混搭 · 英雄信标区',
      icon: '📡',
      gear: DUNGEON_GEARS[2],
      quests: roomQuests[2],
      subjectCounts: countSubj(roomQuests[2]),
      branch: 'bot'
    },
    {
      key: 'room4',
      title: '反派核心密室',
      subTitle: '三科压轴 · 进阶 & 看图写话',
      icon: '🔥',
      gear: DUNGEON_GEARS[3],
      quests: roomQuests[3],
      subjectCounts: countSubj(roomQuests[3]),
      branch: 'core'
    }
  ];
}

/**
 * 计算当前关卡已获得的实战神装数组（与已完成题目实时同步，支持云端断点续传！）
 */
export function computeEarnedGears(rooms, completedQuestIds = []) {
  const doneSet = new Set(completedQuestIds);
  const earned = [];
  for (const rm of rooms) {
    if (rm.quests.length === 0 || rm.quests.every((q) => doneSet.has(q.id))) {
      earned.push(rm.gear);
    }
  }
  return earned;
}

export class DungeonMapView {
  constructor({
    overlayEl,
    getSettings,
    getProgress,
    onEnterRoom,
    onStartBossBattle,
    onRewatchEpisode,
    onBackToMap,
    onOpenFitnessBreak,
    onOpenWriting,
    onSaveProgress,
    onAfterLootClosed
  }) {
    this.overlayEl = overlayEl;
    this.getSettings = getSettings;
    this.getProgress = getProgress;
    this.onEnterRoom = onEnterRoom;
    this.onStartBossBattle = onStartBossBattle;
    this.onRewatchEpisode = onRewatchEpisode;
    this.onBackToMap = onBackToMap;
    this.onOpenFitnessBreak = onOpenFitnessBreak;
    this.onOpenWriting = onOpenWriting;
    this.onSaveProgress = onSaveProgress || null;
    this.onAfterLootClosed = onAfterLootClosed;

    this.stageCfg = null;
    this.rooms = [];
    this.isUpgradeMode = false;
    this.upgradeMeta = null;
  }

  open(stageCfg, questList, { newlyUnlockedGear = null, isUpgradeMode = false, upgradeMeta = null } = {}) {
    if (!this.overlayEl) return;
    this.stageCfg = stageCfg;
    this.questList = questList;
    this.isUpgradeMode = Boolean(isUpgradeMode);
    this.upgradeMeta = upgradeMeta || null;
    this.rooms = buildDungeonRooms(stageCfg, questList, { isUpgradeMode: this.isUpgradeMode });
    this.render(newlyUnlockedGear);
    this.overlayEl.classList.remove('hidden');

    if (newlyUnlockedGear) {
      const sfxOn = this.getSettings ? this.getSettings().sfxEnabled !== false : true;
      playSfx(ASSET_PATHS.sfx.ding, sfxOn);
      playVoice(newlyUnlockedGear.voiceFile, newlyUnlockedGear.voiceText, 'en-US', sfxOn);
    }
  }

  close() {
    this.overlayEl?.classList.add('hidden');
  }

  render(newlyUnlockedGear = null) {
    const st = this.stageCfg;
    const gem = getGemByStageId(st.id);
    const prog = this.getProgress ? this.getProgress() : {};
    const doneBucket = this.isUpgradeMode ? prog.upgradedCompletedQuests : prog.completedQuests;
    const doneIds = (doneBucket && doneBucket[st.id]) || [];
    const doneSet = new Set(doneIds);
    const displayGemName = this.isUpgradeMode
      ? this.upgradeMeta?.gemUpgradeName || `皇冠${gem.nameCn}`
      : gem.nameCn;

    const roomStates = this.rooms.map((rm) => {
      const total = rm.quests.length;
      const done = rm.quests.filter((q) => doneSet.has(q.id)).length;
      const cleared = total === 0 || done >= total;
      return { ...rm, total, done, cleared };
    });

    const firstThreeDone = roomStates.slice(0, 3).every((r) => r.cleared);
    const allFourDone = roomStates.every((r) => r.cleared);
    const earnedGears = roomStates.filter((r) => r.cleared).map((r) => r.gear);

    // 决定 Super Haley 当前站在哪个位置
    let haleySlot = 'entry';
    if (allFourDone) haleySlot = 'boss';
    else if (firstThreeDone) haleySlot = 'room4';
    else {
      const nextOpen = roomStates.slice(0, 3).find((r) => !r.cleared);
      haleySlot = nextOpen ? nextOpen.key : 'room4';
    }

    const gearBarHtml = DUNGEON_GEARS.map((g) => {
      const got = earnedGears.some((e) => e.id === g.id);
      return `
        <div class="dm-gear-slot ${got ? 'unlocked' : ''}" title="${g.name}：${g.buffText}">
          <span class="dm-gear-ico">${g.icon}</span>
          <div class="dm-gear-txt">
            <strong>${g.name}</strong>
            <small>${got ? '✅ 已装配' : '🔒 待收集'}</small>
          </div>
        </div>
      `;
    }).join('');

    const renderRoomNode = (r, locked = false) => {
      const isHere = haleySlot === r.key;
      const pct = r.total > 0 ? Math.round((r.done / r.total) * 100) : 100;
      const sc = r.subjectCounts || { math: 0, cn: 0, en: 0 };
      const subjHtml = `
        <div class="dm-subj-pills">
          ${sc.math > 0 ? `<span class="dm-sp-chip math">📐数${sc.math}</span>` : ''}
          ${sc.cn > 0 ? `<span class="dm-sp-chip cn">📖语${sc.cn}</span>` : ''}
          ${sc.en > 0 ? `<span class="dm-sp-chip en">🔤英${sc.en}</span>` : ''}
          <span class="dm-sp-prog">${r.done}/${r.total}</span>
        </div>
      `;
      const poemRoomDoneMap = prog.poemRoomCompleted && typeof prog.poemRoomCompleted === 'object' ? prog.poemRoomCompleted : {};
      const poemEnabled = this.getSettings ? this.getSettings().dailyPoemEnabled !== false : true;
      const showPoemTag = poemEnabled && !this.isUpgradeMode && st.id !== 'stage1' && !r.cleared;
      const poemRoomOpened = Boolean(poemRoomDoneMap[`${st.id}:${r.key}`]);
      const poemTagHtml = showPoemTag
        ? `<div class="dm-room-poem-pill ${poemRoomOpened ? 'is-open' : ''}">${poemRoomOpened ? '🏮 诗门已开' : '🏮 进房背1首诗'}</div>`
        : '';
      return `
        <button type="button"
          class="dm-node-card ${r.cleared ? 'is-cleared' : locked ? 'is-locked' : 'is-available'} ${isHere ? 'has-haley' : ''}"
          data-dm-room="${r.key}"
          ${locked ? 'data-dm-locked="1"' : ''}>
          ${
            isHere
              ? `<div class="dm-haley-marker"><img src="assets/img/hero_haley_idle.webp?mv=m1" alt="Super Haley" /><span>Haley在这</span></div>`
              : ''
          }
          <div class="dm-node-top">
            <span class="dm-node-ico">${r.icon}</span>
            <span class="dm-node-status">${r.cleared ? '✅ 已破关' : locked ? '🔒 需先破前3房' : '⚡ 点击闯关'}</span>
          </div>
          <div class="dm-node-title">${r.title}</div>
          ${subjHtml}
          ${poemTagHtml}
          <div class="dm-node-bar"><div style="width:${pct}%"></div></div>
          <div class="dm-node-loot">${r.gear.icon} ${r.cleared ? '已获：' : '宝箱：'}${r.gear.name}</div>
        </button>
      `;
    };

    const bossLocked = !allFourDone;
    const rewardPopupHtml = newlyUnlockedGear
      ? `
        <div id="dm-loot-modal" class="dm-loot-modal">
          <div class="dm-loot-card">
            <span class="zone-pill gold">🎁 宝箱开启 · 实战神装已装配！</span>
            <div class="dm-loot-hero-pair">
              <img src="assets/img/hero_haley_idle.webp?mv=m1" alt="Super Haley" class="dm-loot-haley" />
              <div class="dm-loot-orb">${newlyUnlockedGear.icon}</div>
              <img src="assets/img/rg_idle.webp" alt="Rocket Girl" class="dm-loot-roxy" />
            </div>
            <h3>Haley 获得【${newlyUnlockedGear.name}】！</h3>
            <p class="dm-loot-en">"${newlyUnlockedGear.voiceText}"</p>
            <div class="dm-loot-buff">⚡ 终极 Boss 战真实加成：<strong>${newlyUnlockedGear.buffText}</strong></div>
            <button id="btn-dm-close-loot" type="button" class="tool-btn primary-fire-btn" style="width:100%;min-height:50px;">
              ${allFourDone ? '🔥 4件神装齐了！立刻去打大 Boss！' : '🚀 太酷了！继续走迷宫攒下一件神装！'}
            </button>
          </div>
        </div>
      `
      : '';

    const writingDoneList = Array.isArray(prog.writingCompleted) ? prog.writingCompleted : [];
    const stageNumMatch = String(st.id || '').match(/\d+/);
    const stageNum = stageNumMatch ? stageNumMatch[0] : '1';
    const stageWrDone = [`wr_s${stageNum}_sent`, `wr_s${stageNum}_essay`].filter((id) => writingDoneList.includes(id)).length;
    this.overlayEl.innerHTML = `
      <div class="dm-wrap" style="background-image:linear-gradient(180deg, rgba(6,13,34,0.82), rgba(5,11,28,0.94)), url('${gem.sceneImg}');">
        <!-- 顶部基地导航与神装栏 -->
        <header class="dm-topbar">
          <div class="dm-top-left">
            <button id="btn-dm-back-map" type="button" class="tool-btn clear-btn">🗺️ 返回大都会</button>
            <button id="btn-dm-rewatch" type="button" class="tool-btn">🎬 回看本集英语短片</button>
            <button id="btn-dm-fitness" type="button" class="tool-btn dm-fitness-btn">🏃 体能充能站</button>
            <button id="btn-dm-save-progress" type="button" class="tool-btn save-progress-btn" data-default-label="💾 保存进度" title="立即保存当前进度到本机与云端">💾 保存进度</button>
            <div class="dm-title-group">
              <span class="cinema-gem-badge" style="background:${gem.grad};">${this.isUpgradeMode ? '👑 ' : ''}${gem.icon} 夺回 ${displayGemName}</span>
              <h2>${
                this.isUpgradeMode
                  ? `👑 总指挥官升级版 · ${this.upgradeMeta?.commanderTitle || st.title}`
                  : `🗺️ ${st.villainName} 反派基地迷宫 · Super Haley 攒装行动`
              }</h2>
            </div>
          </div>
          <div class="dm-gear-bar">
            ${gearBarHtml}
          </div>
        </header>

        <!-- 中央可视化迷宫路径舞台 -->
        <main class="dm-maze-stage">
          <div class="dm-guide-banner ${this.isUpgradeMode ? 'is-upgrade-banner' : ''}">
            ${
              allFourDone
                ? `🔥 <strong>4 件神装已集齐</strong> · 点击 Boss 大门决战`
                : firstThreeDone
                ? this.isUpgradeMode
                  ? `🔗 点击 <strong>跨学科闭环密室</strong> 拿皇冠宝石`
                  : `⚡ 点击 <strong>反派核心密室</strong> 拿最后一件神装`
                : this.isUpgradeMode
                ? `👑 <strong>总指挥官升级版</strong> · 破前 3 间 → 开启闭环密室`
                : `选一个房间开始闯关`
            }
          </div>

          <div class="dm-maze-grid">
            <!-- 列 1：入口（Super Haley & Roxy 营地） -->
            <div class="dm-col dm-col-entry">
              <div class="dm-entry-camp">
                <img src="assets/img/hero_haley_idle.webp?mv=m1" alt="Super Haley" class="dm-camp-haley" />
                <img src="assets/img/rg_idle.webp" alt="Roxy" class="dm-camp-roxy" />
                <div class="dm-camp-label">🚀 英雄潜入点<br/><small>Haley & Roxy</small></div>
              </div>
            </div>

            <!-- 连接箭头 1 -->
            <div class="dm-arrow-col"><span>➔</span><span>➔</span><span>➔</span></div>

            <!-- 列 2：3 条并行自由分支（数学门 / 语文室 / 英语塔） -->
            <div class="dm-col dm-col-branches">
              ${renderRoomNode(roomStates[0], false)}
              ${renderRoomNode(roomStates[1], false)}
              ${renderRoomNode(roomStates[2], false)}
            </div>

            <!-- 连接箭头 2 -->
            <div class="dm-arrow-col"><span class="${firstThreeDone ? 'lit' : ''}">➔</span></div>

            <!-- 列 3：核心压轴密室 -->
            <div class="dm-col dm-col-core">
              ${renderRoomNode(roomStates[3], !firstThreeDone && !roomStates[3].cleared)}
            </div>

            <!-- 连接箭头 3 -->
            <div class="dm-arrow-col"><span class="${allFourDone ? 'lit' : ''}">➔</span></div>

            <!-- 列 4：终极 Boss 决战台 -->
            <div class="dm-col dm-col-boss">
              <button type="button" id="btn-dm-boss-gate" class="dm-boss-card ${bossLocked ? 'is-locked' : 'is-ready'}">
                <div class="dm-boss-gem" style="background:${gem.grad};">${gem.icon} ${gem.nameCn}</div>
                <img src="assets/img/${st.villainAsset || 'villain_fog'}.webp" alt="${st.villainName}" class="dm-boss-img" />
                <div class="dm-boss-name">👾 ${st.villainName}</div>
                <div class="dm-boss-cta">
                  ${
                    bossLocked
                      ? `🔒 需集齐 4 件神装解锁 (${earnedGears.length}/4)`
                      : '🔥 满装就绪！开启 30 秒双人决战！'
                  }
                </div>
              </button>
            </div>
          </div>
        </main>

        ${rewardPopupHtml}
      </div>
    `;

    this.bindEvents(roomStates, earnedGears, allFourDone);
    syncAllFullscreenButtons();
  }

  bindEvents(roomStates, earnedGears, allFourDone) {
    document.getElementById('btn-dm-back-map')?.addEventListener('click', () => {
      this.close();
      if (this.onBackToMap) this.onBackToMap();
    });

    document.getElementById('btn-dm-rewatch')?.addEventListener('click', () => {
      this.close();
      if (this.onRewatchEpisode) this.onRewatchEpisode(this.stageCfg.id);
    });

    document.getElementById('btn-dm-fitness')?.addEventListener('click', () => {
      if (this.onOpenFitnessBreak) this.onOpenFitnessBreak();
    });

    document.getElementById('btn-dm-save-progress')?.addEventListener('click', (e) => {
      if (this.onSaveProgress) this.onSaveProgress(e.currentTarget);
    });

    document.getElementById('btn-dm-writing')?.addEventListener('click', () => {
      if (this.onOpenWriting && this.stageCfg) this.onOpenWriting(this.stageCfg.id);
    });

    const clearedCount = roomStates.filter((r) => r.cleared).length;
    document.getElementById('btn-dm-close-loot')?.addEventListener('click', () => {
      document.getElementById('dm-loot-modal')?.remove();
      if (allFourDone && this.onStartBossBattle) {
        this.close();
        this.onStartBossBattle(earnedGears);
      } else if (this.onAfterLootClosed) {
        this.onAfterLootClosed({ clearedCount, allFourDone, earnedGears });
      }
    });

    this.overlayEl.querySelectorAll('[data-dm-room]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.getAttribute('data-dm-locked') === '1') {
          playSfx(ASSET_PATHS.sfx.bounce, this.getSettings?.().sfxEnabled !== false);
          return;
        }
        const key = btn.getAttribute('data-dm-room');
        const room = roomStates.find((r) => r.key === key);
        if (!room) return;
        playSfx(ASSET_PATHS.sfx.snap, this.getSettings?.().sfxEnabled !== false);
        this.close();
        if (this.onEnterRoom) this.onEnterRoom(room);
      });
    });

    document.getElementById('btn-dm-boss-gate')?.addEventListener('click', () => {
      if (!allFourDone) {
        playSfx(ASSET_PATHS.sfx.bounce, this.getSettings?.().sfxEnabled !== false);
        return;
      }
      playSfx(ASSET_PATHS.sfx.alarm, this.getSettings?.().sfxEnabled !== false);
      this.close();
      if (this.onStartBossBattle) this.onStartBossBattle(earnedGears);
    });
  }
}
