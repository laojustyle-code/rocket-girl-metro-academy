// ============================================================================
// engine-dungeon-map.js — 反派基地「🗺️ 走迷宫 · 攒 4 件实战神装」引擎
// - 把每一关的 16–30 道现有题无缝拆分为 4 个迷宫房间（前 3 房间自由选岔路 + 第 4 房间核心密室）
// - 每攻克 1 个房间，Super Haley 沿发光路径飞入并开启宝箱获得 1 件真实增强最终 Boss 战的神装！
// - 集齐 4 件神装后开启终极 Boss 决战大门（Super Haley + Roxy + 光之巨人 30 秒满装合体战！）
// ============================================================================

import { ASSET_PATHS } from './config.js?v=v24';
import { getGemByStageId } from './episodes-story.js?v=v24';
import { playSfx, playVoice } from './asset-manager.js?v=v24';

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
 * 将当前关卡的完整 questList（16-30 题）智能拆分成 4 个迷宫房间（零丢题、零重复）
 * - room1（数学基础密码门）→ 掉落 🔥 激光增幅核心
 * - room2（语文机关图书馆）→ 掉落 🛡️ 反射护盾矩阵
 * - room3（英语加密信号塔）→ 掉落 🌟 英雄召唤信标
 * - room4（反派压轴核心密室：数学进阶挑战 + 语文看图讲故事/压轴）→ 掉落 ⚡ 超级暴走反应堆
 */
export function buildDungeonRooms(stageCfg, questList) {
  const mathBasic = [];
  const mathHard = [];
  const cnCore = [];
  const cnStory = [];
  const enAll = [];

  for (const q of questList) {
    if (q._subject === 'math') {
      if (q.challenge) mathHard.push(q);
      else mathBasic.push(q);
    } else if (q._subject === 'cn') {
      if (q.type === 'story_picture') cnStory.push(q);
      else cnCore.push(q);
    } else {
      enAll.push(q);
    }
  }

  // 如果某关数学进阶题少于 2 道，从 mathBasic 尾端拨 2 题到压轴密室保证每间均衡
  if (mathHard.length < 2 && mathBasic.length > 4) {
    mathHard.unshift(...mathBasic.splice(-2));
  }
  // 如果 mathBasic 仍多于 12 题（如第 3 关），匀 3 题给压轴密室保持节奏轻快
  if (mathBasic.length > 11) {
    mathHard.unshift(...mathBasic.splice(-3));
  }

  const room1Quests = mathBasic.length > 0 ? mathBasic : questList.slice(0, 4);
  const room2Quests = cnCore.length > 0 ? cnCore : [];
  const room3Quests = enAll.length > 0 ? enAll : [];
  const room4Quests = [...mathHard, ...cnStory];

  // 安全校验：确保任何题都不会漏掉
  const used = new Set([...room1Quests, ...room2Quests, ...room3Quests, ...room4Quests].map((q) => q.id));
  for (const q of questList) {
    if (!used.has(q.id)) room4Quests.push(q);
  }

  return [
    {
      key: 'room1',
      title: '数学密码门',
      subTitle: '激光能源室',
      icon: '📐',
      gear: DUNGEON_GEARS[0],
      quests: room1Quests,
      branch: 'top'
    },
    {
      key: 'room2',
      title: '语文机关室',
      subTitle: '古书护盾库',
      icon: '📖',
      gear: DUNGEON_GEARS[1],
      quests: room2Quests,
      branch: 'mid'
    },
    {
      key: 'room3',
      title: '英语加密塔',
      subTitle: '星际信号台',
      icon: '🔤',
      gear: DUNGEON_GEARS[2],
      quests: room3Quests,
      branch: 'bot'
    },
    {
      key: 'room4',
      title: '反派核心密室',
      subTitle: '思维挑战 & 讲故事',
      icon: '🔥',
      gear: DUNGEON_GEARS[3],
      quests: room4Quests,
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
  constructor({ overlayEl, getSettings, getProgress, onEnterRoom, onStartBossBattle, onRewatchEpisode, onBackToMap }) {
    this.overlayEl = overlayEl;
    this.getSettings = getSettings;
    this.getProgress = getProgress;
    this.onEnterRoom = onEnterRoom;
    this.onStartBossBattle = onStartBossBattle;
    this.onRewatchEpisode = onRewatchEpisode;
    this.onBackToMap = onBackToMap;

    this.stageCfg = null;
    this.rooms = [];
  }

  open(stageCfg, questList, { newlyUnlockedGear = null } = {}) {
    if (!this.overlayEl) return;
    this.stageCfg = stageCfg;
    this.questList = questList;
    this.rooms = buildDungeonRooms(stageCfg, questList);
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
    const doneIds = (prog.completedQuests && prog.completedQuests[st.id]) || [];
    const doneSet = new Set(doneIds);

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
      return `
        <button type="button"
          class="dm-node-card ${r.cleared ? 'is-cleared' : locked ? 'is-locked' : 'is-available'} ${isHere ? 'has-haley' : ''}"
          data-dm-room="${r.key}"
          ${locked ? 'data-dm-locked="1"' : ''}>
          ${
            isHere
              ? `<div class="dm-haley-marker"><img src="assets/img/hero_haley_idle.webp" alt="Super Haley" /><span>Haley在这</span></div>`
              : ''
          }
          <div class="dm-node-top">
            <span class="dm-node-ico">${r.icon}</span>
            <span class="dm-node-status">${r.cleared ? '✅ 已破关' : locked ? '🔒 需先破前3房' : '⚡ 点击闯关'}</span>
          </div>
          <div class="dm-node-title">${r.title}</div>
          <div class="dm-node-sub">${r.subTitle} · 进度 ${r.done}/${r.total}</div>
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
              <img src="assets/img/hero_haley_idle.webp" alt="Super Haley" class="dm-loot-haley" />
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

    this.overlayEl.innerHTML = `
      <div class="dm-wrap" style="background-image:linear-gradient(180deg, rgba(6,13,34,0.82), rgba(5,11,28,0.94)), url('${gem.sceneImg}');">
        <!-- 顶部基地导航与神装栏 -->
        <header class="dm-topbar">
          <div class="dm-top-left">
            <button id="btn-dm-back-map" type="button" class="tool-btn clear-btn">🗺️ 返回大都会</button>
            <button id="btn-dm-rewatch" type="button" class="tool-btn">🎬 回看本集英语短片</button>
            <div class="dm-title-group">
              <span class="cinema-gem-badge" style="background:${gem.grad};">${gem.icon} 夺回 ${gem.nameCn}</span>
              <h2>🗺️ ${st.villainName} 反派基地迷宫 · Super Haley 攒装行动</h2>
            </div>
          </div>
          <div class="dm-gear-bar">
            ${gearBarHtml}
          </div>
        </header>

        <!-- 中央可视化迷宫路径舞台 -->
        <main class="dm-maze-stage">
          <div class="dm-guide-banner">
            ${
              allFourDone
                ? `🔥 <strong>4 件超能神装全部集齐！</strong>点击最右侧金色 Boss 大门，和 Roxy、光之巨人一起开启 30 秒满装手操决战！`
                : firstThreeDone
                ? `⚡ 前 3 条支线已全部攻克！点击 <strong>🔥 反派核心密室</strong> 拿走最后一件神装！`
                : `🧭 <strong>Super Haley 自由选路：</strong>先从左边 3 个房间任选 1 间闯关攒装备（每间只需 3–7 题，可随时换路）！`
            }
          </div>

          <div class="dm-maze-grid">
            <!-- 列 1：入口（Super Haley & Roxy 营地） -->
            <div class="dm-col dm-col-entry">
              <div class="dm-entry-camp">
                <img src="assets/img/hero_haley_idle.webp" alt="Super Haley" class="dm-camp-haley" />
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

    document.getElementById('btn-dm-close-loot')?.addEventListener('click', () => {
      document.getElementById('dm-loot-modal')?.remove();
      if (allFourDone && this.onStartBossBattle) {
        this.close();
        this.onStartBossBattle(earnedGears);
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
