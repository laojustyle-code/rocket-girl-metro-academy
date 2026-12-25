// ============================================================================
// engine-battle-minigame.js — 20–30 秒全屏手操「Super Haley × Roxy」激战反派
// - 7 大 Boss 截然不同的专属机制与平板触控玩法（雷云导电球 / 化石骨盾+回旋骨 /
//   分裂魔方+金色核心 / 俯冲红线极限闪避 / 手指点戳彩虹泡泡 / 3分身镜面换位 /
//   极寒钻石冰墙+狂点3下破冰）
// - 保留 4 种可升级激光武器、2 位 3D 客串英雄合体必杀、零死亡挫败设计
// ============================================================================

import { ASSET_PATHS } from './config.js?v=v31';
import { playSfx, playVoice } from './asset-manager.js?v=v31';
import { syncAllFullscreenButtons } from './fullscreen-helper.js?v=v31';

export const WEAPON_CATALOG = [
  {
    id: 'red_heat',
    name: '赤红热射线',
    enName: 'HEAT VISION',
    cost: 0,
    desc: '经典双束炽热红光，射速极快，百发百中！',
    coreColor: '#ffffff',
    midColor: '#ff5252',
    outerColor: '#ff1744',
    beamWidth: 9,
    damage: 14,
    rainbow: false,
    lightning: false
  },
  {
    id: 'volt_chain',
    name: '雷电连锁光束',
    enName: 'VOLT CHAIN',
    cost: 180,
    desc: '高压紫青锯齿电弧双光束，击中爆出连锁电火花！',
    coreColor: '#e0f7fa',
    midColor: '#00e5ff',
    outerColor: '#7c4dff',
    beamWidth: 11,
    damage: 18,
    rainbow: false,
    lightning: true
  },
  {
    id: 'solar_cannon',
    name: '黄金卫星离子炮',
    enName: 'SOLAR CANNON',
    cost: 360,
    desc: '超粗金白高能离子炮束，威力惊人、满屏金光！',
    coreColor: '#fffde7',
    midColor: '#ffd740',
    outerColor: '#ff6d00',
    beamWidth: 15,
    damage: 23,
    rainbow: false,
    lightning: false
  },
  {
    id: 'rainbow_prism',
    name: '星际彩虹终极射线',
    enName: 'PRISM NOVA',
    cost: 600,
    desc: '传说级七彩光棱双射线，附带漫天星爆与超快充能！',
    coreColor: '#ffffff',
    midColor: '#ff4081',
    outerColor: '#00e5ff',
    beamWidth: 17,
    damage: 28,
    rainbow: true,
    lightning: true
  }
];

export const ALLY_CATALOG = [
  {
    id: 'wukong',
    name: '齐天大圣 · 孙悟空',
    enName: 'MONKEY KING',
    icon: '🐒',
    cost: 0,
    unlockClearedCount: 0,
    asset: 'assets/img/hero_wukong.webp',
    summonVoice: 'wukong_summon.mp3',
    ultType: 'golden_staff',
    ultTitle: 'GIANT GOLDEN STAFF!!',
    ultCn: '如意金箍棒 · 定海神砸',
    desc: '脚踏筋斗云齐天降临！如意金箍棒瞬间暴涨横贯全屏，重重砸下爆出金色震地光波！',
    beamMain: '#ffd600',
    beamEdge: '#ff3d00',
    beamCore: '#fffde7'
  },
  {
    id: 'ultra_nova',
    name: '星耀光之巨人',
    enName: 'ULTRA NOVA',
    icon: '✨',
    cost: 0,
    unlockClearedCount: 0,
    asset: 'assets/img/hero_ultra_light.webp',
    summonVoice: 'ultra_summon.mp3',
    ultType: 'cross_beam',
    ultTitle: 'ULTRA CROSS BEAM!!',
    ultCn: '十字星光 · 两段蓄能炮',
    desc: '经典红银光之巨人！胸口星核先聚光蓄力 0.7 秒，再爆发蓝白十字星光束横扫全场！',
    beamMain: '#00e5ff',
    beamEdge: '#2979ff',
    beamCore: '#ffffff'
  },
  {
    id: 'nezha',
    name: '莲花战神 · 哪吒',
    enName: 'LOTUS NEZHA',
    icon: '🔥',
    cost: 160,
    unlockClearedCount: 1,
    asset: 'assets/img/hero_nezha.webp',
    summonVoice: 'nezha_summon.mp3',
    ultType: 'fire_wheels',
    ultTitle: 'FIRE WHEELS & RIBBON!!',
    ultCn: '风火轮疾冲 · 混天绫火环',
    desc: '脚踩风火轮 Z 字高速穿梭全屏！炽红混天绫化作翻飞火环缠绕 Boss，火尖枪烈焰直刺！',
    beamMain: '#ff5252',
    beamEdge: '#ff9100',
    beamCore: '#fff59d'
  },
  {
    id: 'blaze_ultra',
    name: '烈焰双镖巨人',
    enName: 'BLAZE TWIN-BLADE',
    icon: '⚔️',
    cost: 220,
    unlockClearedCount: 2,
    asset: 'assets/img/hero_blaze_ultra.webp',
    summonVoice: 'blaze_summon.mp3',
    ultType: 'twin_slugger',
    ultTitle: 'TWIN BOOMERANG SLASH!!',
    ultCn: '双头回旋光镖 · ∞字连斩',
    desc: '不发直线激光！头顶甩出两把高速回旋光镖沿“∞”字横扫，连续 4 次 X 字刀光劈砍 Boss！',
    beamMain: '#00e5ff',
    beamEdge: '#ff1744',
    beamCore: '#ffffff'
  },
  {
    id: 'prime_bot',
    name: '红蓝重卡战神',
    enName: 'MECHA LEADER',
    icon: '🚛',
    cost: 260,
    unlockClearedCount: 3,
    asset: 'assets/img/hero_prime_bot.webp',
    summonVoice: 'prime_summon.mp3',
    ultType: 'axe_missiles',
    ultTitle: 'ENERGY AXE & MISSILES!!',
    ultCn: '能量光斧 · 十连追踪导弹雨',
    desc: '高举橙金能量光斧劈出巨型月牙光波，双肩齐射 10 枚弧线追踪导弹连环轰炸！',
    beamMain: '#ff9100',
    beamEdge: '#2979ff',
    beamCore: '#fff8e1'
  },
  {
    id: 'mecha_rex',
    name: '重装机甲霸王龙',
    enName: 'MECHA REX',
    icon: '🦖',
    cost: 300,
    unlockClearedCount: 4,
    asset: 'assets/img/hero_mecha_rex.webp',
    summonVoice: 'mecha_summon.mp3',
    ultType: 'plasma_meteors',
    ultTitle: 'PLASMA ROAR & METEORS!!',
    ultCn: '熔岩龙吼 · 8连陨石天降',
    desc: '放出震耳欲聋的红色咆哮冲击波，召唤 8 颗燃烧的金色熔岩陨石斜坠砸爆 Boss！',
    beamMain: '#ff6d00',
    beamEdge: '#d50000',
    beamCore: '#fff9c4'
  }
];

export const BOSS_MECHANICS = {
  stage1: {
    cnName: '暴风天气怪',
    tagCn: '⚡ 雷云天劫战',
    tipCn: '躲开红色落雷柱（开盾可吸收回能）· 射爆空中「⚡导电球」引天雷反劈晕Boss享2倍暴击！',
    accentColor: '#40c4ff',
    summaryCn: '反引雷电劈晕 Boss'
  },
  stage2: {
    cnName: '骨头怪盗',
    tagCn: '🦴 化石骨盾战',
    tipCn: '先击碎 3 块旋转骨盾触发 2.5 倍破防暴击 · 用「🛡️ 护盾弹反」回旋骨可秒碎 1 块骨盾！',
    accentColor: '#ffd54f',
    summaryCn: '碎骨盾弹反破防'
  },
  stage3: {
    cnName: '奇异博士',
    tagCn: '🎲 魔方连锁战',
    tipCn: '普通紫魔方打爆会 1 裂 2 · 精准射爆闪烁的「🌟金色核心魔方」触发全排连锁轰炸！',
    accentColor: '#ea80fc',
    summaryCn: '狙击金魔方连锁爆'
  },
  stage4: {
    cnName: '雷霆飞鹰',
    tagCn: '🪶 俯冲闪避战',
    tipCn: '小心扇形铁羽 · 红线锁定俯冲时上下闪避，成功极限闪避奖 +25% 怒气并让飞鹰喘气吃 2 倍伤！',
    accentColor: '#ffab40',
    summaryCn: '极限闪避飞鹰俯冲'
  },
  stage5: {
    cnName: '泡泡捣蛋鬼',
    tagCn: '🫧 指尖戳泡战',
    tipCn: '用手指直接戳爆屏幕泡泡！戳爆或射爆「🌈彩虹金泡」自动放出 3 枚追踪星星飞弹炸 Boss！',
    accentColor: '#ff80ab',
    summaryCn: '戳爆彩虹金泡放星弹'
  },
  stage6: {
    cnName: '克隆教授',
    tagCn: '🪞 分身真假战',
    tipCn: '场上出现 3 个分身并周期换位 · 瞄准不透明、带翡翠光环的「真身」可触发 3 倍弱点暴击！',
    accentColor: '#69f0ae',
    summaryCn: '辨真身 3 倍暴击'
  },
  stage7: {
    cnName: '冰霜怪人',
    tagCn: '❄️ 破冰融墙战',
    tipCn: '热射线持续融穿「💎钻石冰墙」引发破冰灼烧 · 若被冻结射线冻住，狂点屏幕 3 下立即破冰！',
    accentColor: '#80deea',
    summaryCn: '融穿冰墙 & 破冰反击'
  }
};

const VILLAIN_PROJECTILE_STYLE = {
  stage1: { icon: '⚡', color: '#ffd54f', glow: '#40c4ff', label: '雷云闪电球', radius: 20 },
  stage2: { icon: '🦴', color: '#f5f5f5', glow: '#ce93d8', label: '荧光回旋骨', radius: 21 },
  stage3: { icon: '🎲', color: '#ff8a80', glow: '#ffeb3b', label: '怪奇魔方弹', radius: 20 },
  stage4: { icon: '🪶', color: '#ffab40', glow: '#ff3d00', label: '音爆铁羽镖', radius: 19 },
  stage5: { icon: '🫧', color: '#80d8ff', glow: '#ff80ab', label: '巨型陷阱泡泡', radius: 24 },
  stage6: { icon: '🪞', color: '#b388ff', glow: '#00e5ff', label: '幻影分身波', radius: 20 },
  stage7: { icon: '❄️', color: '#80deea', glow: '#29b6f6', label: '极寒冰锥弹', radius: 21 }
};

export function getWeaponById(id) {
  return WEAPON_CATALOG.find((w) => w.id === id) || WEAPON_CATALOG[0];
}

export function getAllyById(id) {
  return ALLY_CATALOG.find((a) => a.id === id) || ALLY_CATALOG[0];
}

export class BattleMinigameEngine {
  constructor({ overlayEl, getProgress, onComplete }) {
    this.overlayEl = overlayEl;
    this.getProgress = getProgress;
    this.onComplete = onComplete;

    this.canvas = null;
    this.ctx = null;
    this.running = false;
    this.rafId = null;
    this.lastTs = 0;

    this.imgCache = {};
    this.keyHandler = null;
    this.resizeHandler = null;
    this.lastSummonedAllyId = '';
  }

  preloadImage(src) {
    if (!src) return null;
    if (this.imgCache[src]) return this.imgCache[src];
    const img = new Image();
    img.src = src;
    this.imgCache[src] = img;
    return img;
  }

  start({
    stageId = 'stage1',
    villainName = 'WEATHERMAN',
    villainSrc = 'assets/img/villain_weatherman.webp',
    bgSrc = 'assets/img/bg_zone_fog.webp',
    durationSec = 20,
    practiceMode = false,
    earnedGears = [],
    previewAllyId = null,
    startFullRage = false,
    bonusRage = 0
  }) {
    if (!this.overlayEl) return;
    this.stop();

    const progress = this.getProgress ? this.getProgress() : {};
    const weapon = getWeaponById(progress.equippedWeapon || 'red_heat');
    const unlockedIds =
      Array.isArray(progress.unlockedAllies) && progress.unlockedAllies.length > 0
        ? progress.unlockedAllies
        : ['wukong', 'ultra_nova'];
    let chosenAllyId = previewAllyId || progress.equippedAlly || unlockedIds[0];
    // 随机超英盲盒轮换：开启盲盒且未指定试放时，从已解锁英雄中尽量挑一位与上次不重复的搭档
    const blindBoxOn = progress.allyBlindBox !== false;
    if (!previewAllyId && blindBoxOn && unlockedIds.length >= 2) {
      const pool = unlockedIds.filter((id) => id !== this.lastSummonedAllyId);
      const pickList = pool.length > 0 ? pool : unlockedIds;
      chosenAllyId = pickList[Math.floor(Math.random() * pickList.length)];
    }
    const ally = getAllyById(chosenAllyId);
    const projStyle = VILLAIN_PROJECTILE_STYLE[stageId] || VILLAIN_PROJECTILE_STYLE.stage1;
    const mech = BOSS_MECHANICS[stageId] || BOSS_MECHANICS.stage1;

    const gearIds = new Set((earnedGears || []).map((g) => (typeof g === 'string' ? g : g.id)));
    const hasLaserGear = gearIds.has('gear_laser');
    const hasShieldGear = gearIds.has('gear_shield');
    const hasBeaconGear = gearIds.has('gear_beacon');
    const hasReactorGear = gearIds.has('gear_reactor');
    const finalDuration = !practiceMode && hasReactorGear ? Math.max(durationSec, 30) : durationSec;

    this.state = {
      stageId,
      villainName,
      mech,
      practiceMode,
      weapon,
      ally,
      projStyle,
      earnedGears: earnedGears || [],
      hasLaserGear,
      hasShieldGear,
      hasBeaconGear,
      hasReactorGear,
      duration: finalDuration,
      timeLeft: finalDuration,
      heroY: 0.52,
      heroTargetY: 0.52,
      heroShieldTimer: 0,
      heroShieldCd: 0,
      heroHitFlash: 0,
      villainX: 0.76,
      villainY: 0.48,
      villainDir: 1,
      villainHitFlash: 0,
      villainHp: 1000,
      villainMaxHp: 1000,
      fireCooldown: 0,
      enemyFireTimer: 0.9,
      rage: startFullRage ? 100 : Math.min(100, (hasBeaconGear ? 90 : 35) + Number(bonusRage || 0)),
      ultimateTimer: 0,
      ultDuration: 3.4,
      activeUltType: ally.ultType || 'cross_beam',
      allySummonedCount: 0,
      blindBoxMode: blindBoxOn && !previewAllyId,
      ultMissiles: [],
      ultMeteors: [],
      ultImpactFired: 0,
      screenShake: 0,
      // 通用实体数组
      heroBeams: [],
      enemyShots: [],
      reflectedShots: [],
      particles: [],
      popups: [],
      // 专属机制实体与计时器
      stunTimer: 0,
      // stage1 暴风雷击 & 导电球
      lightningPillars: [],
      lightningSpawnTimer: 1.6,
      orbSpawnTimer: 1.2,
      conductorOrbs: [],
      reverseBoltTimer: 0,
      // stage2 骨盾 & 回旋骨
      boneShields: stageId === 'stage2' ? this.createBoneShields() : [],
      armorBrokenTimer: 0,
      boneAngle: 0,
      // stage3 魔方矩阵
      cubes: [],
      cubeWaveTimer: 1.1,
      cubeChainFx: null,
      // stage4 飞鹰俯冲
      divePhase: 'idle', // 'idle' | 'lock' | 'dash' | 'return'
      diveTimer: 2.6,
      diveY: 0.5,
      diveDodgedChecked: false,
      tiredTimer: 0,
      featherWaveCount: 0,
      // stage5 泡泡 & 追踪星星弹
      bubbles: [],
      bubbleSpawnTimer: 0.4,
      homingStars: [],
      bubblesPopped: 0,
      // stage6 克隆三分身
      cloneSlots: [0.25, 0.5, 0.74],
      realSlotIdx: stageId === 'stage6' ? Math.floor(Math.random() * 3) : 1,
      swapTimer: 3.8,
      swapFlashTimer: 0,
      realRevealTimer: 0,
      realHits: 0,
      // stage7 钻石冰墙 & 冻结射线
      iceWallHp: stageId === 'stage7' ? 180 : 0,
      iceWallMaxHp: 180,
      iceWallRespawnTimer: 0,
      burnTimer: 0,
      freezeBeamState: 'idle', // 'idle' | 'warn' | 'fire'
      freezeBeamTimer: 3.6,
      freezeBeamY: 0.5,
      freezeBeamHitChecked: false,
      frozenTapsLeft: 0,
      iceWallsBroken: 0,
      // 战绩统计
      totalDamage: 0,
      hits: 0,
      reflects: 0,
      ultimatesUsed: 0,
      specialTriggers: 0,
      combo: 0,
      maxCombo: 0,
      dragging: false
    };

    // 预开局铺垫一点专属特色物体，第一帧就能看出机制不同！
    if (stageId === 'stage1') {
      this.state.conductorOrbs.push({ x: 0.5, y: 0.42, vy: 0.14, r: 24 });
    } else if (stageId === 'stage3') {
      this.spawnCubeWave();
    } else if (stageId === 'stage5') {
      for (let i = 0; i < 4; i++) {
        this.spawnBubble(i === 0);
      }
    }

    this.haleyImg = this.preloadImage('assets/img/hero_haley_fly.webp?v=v31');
    this.heroImg = this.preloadImage('assets/img/rg_idle.webp');
    this.villainImg = this.preloadImage(villainSrc);
    this.allyImg = this.preloadImage(ally.asset);
    this.bgImg = this.preloadImage(bgSrc);

    this.overlayEl.classList.remove('hidden');
    this.renderShell();
    this.resizeCanvas();
    syncAllFullscreenButtons();

    playSfx(ASSET_PATHS.sfx.alarm, true);
    playVoice(ASSET_PATHS.voices.rgMinigameGo, "Energy full! Take control! Let's blast the villain together!", 'en-US', true);

    this.running = true;
    this.lastTs = performance.now();
    this.loop(this.lastTs);
  }

  createBoneShields() {
    return [0, 1, 2].map((i) => ({
      angleOffset: (i * Math.PI * 2) / 3,
      hp: 45,
      maxHp: 45,
      alive: true,
      hitFlash: 0
    }));
  }

  spawnCubeWave() {
    const s = this.state;
    const ys = [0.24, 0.41, 0.58, 0.75];
    const goldIdx = Math.floor(Math.random() * ys.length);
    s.cubes = ys.map((y, idx) => ({
      id: `${Date.now()}_${idx}`,
      x: 0.52,
      y,
      baseY: y,
      isGold: idx === goldIdx,
      alive: true,
      vx: -0.045,
      hp: 1
    }));
  }

  spawnBubble(forceRainbow = false) {
    const s = this.state;
    if (s.bubbles.length >= 7) return;
    const isRainbow = forceRainbow || Math.random() < 0.38;
    s.bubbles.push({
      x: 0.34 + Math.random() * 0.30,
      y: 0.22 + Math.random() * 0.56,
      vx: (Math.random() < 0.5 ? -1 : 1) * (0.06 + Math.random() * 0.05),
      vy: (Math.random() < 0.5 ? -1 : 1) * (0.10 + Math.random() * 0.09),
      r: isRainbow ? 34 : 28 + Math.random() * 8,
      isRainbow
    });
  }

  renderShell() {
    const s = this.state;
    this.overlayEl.innerHTML = `
      <div class="bm-stage-wrap">
        <canvas id="bm-canvas" class="bm-canvas"></canvas>

        <!-- 顶部极简战况栏 -->
        <header class="bm-topbar">
          <div class="bm-chip bm-chip-hero">
            <span class="bm-badge-dot"></span>
            <span>🦸‍♂️ HALEY &amp; ROXY · <strong>${s.weapon.name}</strong>${
              s.earnedGears.length > 0 ? ` · 🎒${s.earnedGears.length}神装` : ''
            }</span>
          </div>

          <div class="bm-timer-box">
            <span class="bm-timer-label">${s.practiceMode ? '机制试玩' : s.hasReactorGear ? '满装决战' : '双人激战'}</span>
            <strong id="bm-timer-val" class="bm-timer-val">${s.duration.toFixed(1)}s</strong>
          </div>

          <div class="bm-boss-hp-wrap">
            <div class="bm-boss-meta">
              <span>👾 ${s.villainName}</span>
              <span id="bm-damage-val">伤害 0</span>
            </div>
            <div class="bm-hp-track">
              <div id="bm-hp-fill" class="bm-hp-fill" style="width:100%;"></div>
            </div>
          </div>

          <div class="bm-top-right-btns">
            <button type="button" class="tool-btn bm-fs-btn" data-fullscreen-toggle>⛶ 全屏</button>
            <button id="bm-btn-skip" type="button" class="tool-btn clear-btn bm-skip-btn">⏭ 结束</button>
          </div>
        </header>

        <!-- Boss 专属机制一句话弱点提示条 -->
        <div id="bm-boss-tip" class="bm-boss-tip" style="--boss-accent:${s.mech.accentColor};">
          <span class="bm-tip-tag">${s.mech.tagCn}</span>
          <span class="bm-tip-text">${s.mech.tipCn}</span>
        </div>

        <!-- 冰霜冻结破冰醒目提示 -->
        <div id="bm-freeze-alert" class="bm-freeze-alert hidden">
          ❄️ 被冻住啦！狂点屏幕或按热射线 <strong id="bm-freeze-count">3</strong> 下破冰！
        </div>

        <!-- 左侧隐形触控飞行指示 -->
        <div class="bm-move-hint" id="bm-move-hint">
          <span>${
            s.stageId === 'stage5'
              ? '👆 直接戳爆彩虹泡泡放追踪星弹 · 左侧上下滑动躲避！'
              : '👆 上下滑动操控 Super Haley & Roxy 并肩飞行躲避弹幕！'
          }</span>
        </div>

        <!-- 终极合体大招震撼横幅 -->
        <div id="bm-ult-banner" class="bm-ult-banner hidden">
          <div id="bm-ult-en" class="bm-ult-en">HALEY × ROXY × ${s.ally.enName}!!</div>
          <div id="bm-ult-cn" class="bm-ult-cn">${s.ally.icon || '✨'} 超级救援 · ${s.ally.ultCn}！</div>
        </div>

        <!-- 底部怒气充能条 -->
        <div class="bm-rage-bar-wrap">
          <div class="bm-rage-label">
            <span id="bm-rage-hero-label">${s.blindBoxMode ? '🎲 盲盒超英援助已就绪' : `${s.ally.icon || '🌟'} 召唤能量（${s.ally.name}）`}</span>
            <strong id="bm-rage-pct">${Math.round(s.rage)}%</strong>
          </div>
          <div class="bm-rage-track">
            <div id="bm-rage-fill" class="bm-rage-fill" style="width:${s.rage}%;"></div>
          </div>
        </div>

        <!-- 右侧中部三大触控战斗按钮 -->
        <div class="bm-action-dock">
          <button id="bm-btn-ult" type="button" class="bm-skill-btn bm-skill-ult" disabled>
            <span id="bm-ult-ico" class="bm-skill-ico">${s.blindBoxMode ? '🎲' : s.ally.icon || '✨'}</span>
            <span class="bm-skill-title">召唤必杀</span>
            <span id="bm-ult-sub" class="bm-skill-sub">蓄能中</span>
          </button>

          <button id="bm-btn-shield" type="button" class="bm-skill-btn bm-skill-shield">
            <span class="bm-skill-ico">🛡️</span>
            <span class="bm-skill-title">护盾弹反</span>
            <span id="bm-shield-sub" class="bm-skill-sub">反弹敌弹</span>
          </button>

          <button id="bm-btn-laser" type="button" class="bm-skill-btn bm-skill-laser">
            <span class="bm-skill-ico">🔥</span>
            <span class="bm-skill-title">热射线</span>
            <span id="bm-laser-sub" class="bm-skill-sub">猛点连发!</span>
          </button>
        </div>

        <div id="bm-result-modal" class="bm-result-modal hidden"></div>
      </div>
    `;

    this.canvas = document.getElementById('bm-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.resizeCanvas();

    this.resizeHandler = () => this.resizeCanvas();
    window.addEventListener('resize', this.resizeHandler);

    const updateHeroTargetFromEvent = (e) => {
      if (!this.canvas || !this.running || this.state.frozenTapsLeft > 0) return;
      const rect = this.canvas.getBoundingClientRect();
      const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
      if (relX > 0.68 && !this.state.dragging) return;
      const relY = (e.clientY - rect.top) / Math.max(1, rect.height);
      this.state.heroTargetY = Math.max(0.20, Math.min(0.80, relY));
      document.getElementById('bm-move-hint')?.classList.add('fade-out');
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      if (!this.running) return;
      const rect = this.canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const relX = px / Math.max(1, rect.width);

      // 优先响应 stage7 冰冻破冰狂点
      if (this.state.frozenTapsLeft > 0) {
        this.tapBreakIce();
        return;
      }

      // 优先响应 stage5 指尖直戳泡泡互动
      if (this.state.stageId === 'stage5' && this.tryTapBubble(px, py)) {
        document.getElementById('bm-move-hint')?.classList.add('fade-out');
        return;
      }

      if (relX <= 0.70) {
        this.state.dragging = true;
        this.canvas.setPointerCapture?.(e.pointerId);
        updateHeroTargetFromEvent(e);
      } else {
        this.triggerLaserFire();
      }
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (this.state.dragging) {
        updateHeroTargetFromEvent(e);
      }
    });
    this.canvas.addEventListener('pointerup', () => {
      this.state.dragging = false;
    });
    this.canvas.addEventListener('pointercancel', () => {
      this.state.dragging = false;
    });

    document.getElementById('bm-btn-laser')?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (this.state.frozenTapsLeft > 0) {
        this.tapBreakIce();
        return;
      }
      this.triggerLaserFire();
    });
    document.getElementById('bm-btn-shield')?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.triggerShield();
    });
    document.getElementById('bm-btn-ult')?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.triggerUltimate();
    });
    document.getElementById('bm-btn-skip')?.addEventListener('click', () => {
      this.finishBattle();
    });

    this.keyHandler = (e) => {
      if (!this.running) return;
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        if (this.state.frozenTapsLeft <= 0) {
          this.state.heroTargetY = Math.max(0.20, this.state.heroTargetY - 0.12);
        }
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        if (this.state.frozenTapsLeft <= 0) {
          this.state.heroTargetY = Math.min(0.80, this.state.heroTargetY + 0.12);
        }
      } else if (e.key === ' ' || e.key === 'j' || e.key === 'J') {
        e.preventDefault();
        if (this.state.frozenTapsLeft > 0) this.tapBreakIce();
        else this.triggerLaserFire();
      } else if (e.key === 'e' || e.key === 'E' || e.key === 'k' || e.key === 'K') {
        this.triggerShield();
      } else if (e.key === 'q' || e.key === 'Q' || e.key === 'u' || e.key === 'U') {
        this.triggerUltimate();
      }
    };
    window.addEventListener('keydown', this.keyHandler);
  }

  resizeCanvas() {
    if (!this.canvas) return;
    const rect = this.canvas.parentElement ? this.canvas.parentElement.getBoundingClientRect() : { width: 0, height: 0 };
    const w = rect.width > 100 ? rect.width : window.innerWidth || 1280;
    const h = rect.height > 100 ? rect.height : window.innerHeight || 800;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.viewW = w;
    this.viewH = h;
  }

  tapBreakIce() {
    const s = this.state;
    if (s.frozenTapsLeft <= 0) return;
    s.frozenTapsLeft -= 1;
    s.screenShake = Math.max(s.screenShake, 0.35);
    playSfx(ASSET_PATHS.sfx.snap, true);
    this.spawnParticles(0.18 * this.viewW, s.heroY * this.viewH, '#80deea', 12);
    if (s.frozenTapsLeft <= 0) {
      s.rage = Math.min(100, s.rage + 18);
      s.specialTriggers += 1;
      playSfx(ASSET_PATHS.sfx.ding, true);
      this.spawnParticles(0.18 * this.viewW, s.heroY * this.viewH, '#e0f7fa', 26);
      this.addPopup(0.22 * this.viewW, (s.heroY - 0.14) * this.viewH, 'BREAK FREE!! +18⚡', '#80deea', 1.32);
    } else {
      this.addPopup(0.20 * this.viewW, (s.heroY - 0.10) * this.viewH, `CRACK! 还需 ${s.frozenTapsLeft} 下`, '#e0f7fa', 1.0);
    }
  }

  tryTapBubble(px, py) {
    const s = this.state;
    for (let i = s.bubbles.length - 1; i >= 0; i--) {
      const bb = s.bubbles[i];
      const bx = bb.x * this.viewW;
      const by = bb.y * this.viewH;
      const dist = Math.hypot(px - bx, py - by);
      if (dist <= bb.r + 18) {
        this.popBubbleAt(i);
        return true;
      }
    }
    return false;
  }

  popBubbleAt(idx) {
    const s = this.state;
    const bb = s.bubbles[idx];
    if (!bb) return;
    s.bubbles.splice(idx, 1);
    s.bubblesPopped += 1;
    const bx = bb.x * this.viewW;
    const by = bb.y * this.viewH;

    if (bb.isRainbow) {
      s.specialTriggers += 1;
      s.rage = Math.min(100, s.rage + 16);
      playSfx(ASSET_PATHS.sfx.ding, true);
      this.spawnParticles(bx, by, '#ffd740', 22);
      this.spawnParticles(bx, by, '#ff80ab', 14);
      this.addPopup(bx, by - 14, '🌈 STAR MISSILE x3!!', '#ffd740', 1.24);
      // 发射 3 枚自动拐弯追踪 Boss 的金色星星飞弹
      for (let k = -1; k <= 1; k++) {
        s.homingStars.push({
          x: bb.x,
          y: bb.y,
          vx: 0.18 + Math.abs(k) * 0.04,
          vy: k * 0.42,
          life: 2.6,
          damage: 42
        });
      }
    } else {
      s.rage = Math.min(100, s.rage + 6);
      playSfx(ASSET_PATHS.sfx.snap, true);
      this.spawnParticles(bx, by, '#80d8ff', 12);
      this.addPopup(bx, by - 10, 'POP! +6⚡', '#80d8ff', 0.96);
    }
  }

  triggerLaserFire() {
    const s = this.state;
    if (!this.running || s.fireCooldown > 0) return;
    if (s.frozenTapsLeft > 0) {
      this.tapBreakIce();
      return;
    }
    s.fireCooldown = s.hasLaserGear ? 0.10 : 0.13;
    playSfx(ASSET_PATHS.sfx.laser, true);

    const w = s.weapon;
    const dmgBoost = s.hasLaserGear ? 1.4 : 1.0;
    const boostedWeapon = s.hasLaserGear
      ? { ...w, beamWidth: w.beamWidth + 4, damage: Math.round(w.damage * dmgBoost) }
      : w;

    // 1. Super Haley 蓝色能量拳炮
    s.heroBeams.push({
      x: 0.27,
      y: s.heroY - 0.055,
      vx: 1.62,
      damage: boostedWeapon.damage,
      weapon: {
        ...boostedWeapon,
        outerColor: s.hasLaserGear ? '#00e5ff' : '#2979ff',
        midColor: '#80d8ff'
      },
      life: 1.0
    });
    // 2. Roxy 双眼热射线
    s.heroBeams.push({
      x: 0.21,
      y: s.heroY + 0.055,
      vx: 1.56,
      damage: Math.round(boostedWeapon.damage * 0.65),
      weapon: boostedWeapon,
      life: 1.0
    });
    this.spawnParticles(0.27 * this.viewW, (s.heroY - 0.055) * this.viewH, '#00e5ff', 5);
  }

  triggerShield() {
    const s = this.state;
    if (!this.running || s.heroShieldCd > 0) return;
    s.heroShieldTimer = s.hasShieldGear ? 2.5 : 1.45;
    s.heroShieldCd = s.hasShieldGear ? 1.4 : 2.6;
    if (s.frozenTapsLeft > 0) {
      // 开护盾也可协助震碎冰晶
      s.frozenTapsLeft = 0;
      this.addPopup(0.22 * this.viewW, (s.heroY - 0.14) * this.viewH, 'SHIELD THAW!!', '#00e5ff', 1.25);
    } else {
      this.addPopup(
        0.22 * this.viewW,
        (s.heroY - 0.14) * this.viewH,
        s.hasShieldGear ? 'SUPER SHIELD MATRIX!' : 'SHIELD UP!',
        '#40c4ff'
      );
    }
    playSfx(ASSET_PATHS.sfx.shield, true);
  }

  triggerUltimate() {
    const s = this.state;
    if (!this.running || s.rage < 100 || s.ultimateTimer > 0) return;
    s.rage = 0;
    s.ultDuration = 3.4;
    s.ultimateTimer = s.ultDuration;
    s.ultimatesUsed += 1;
    s.ultImpactFired = 0;
    s.ultMissiles = [];
    s.ultMeteors = [];
    s.screenShake = 1.0;
    s.frozenTapsLeft = 0;

    // 控频设计：每场激战传奇客串英雄最多降临 1 次，保持稀缺王牌感；第 2 次满怒改放双主角「蓝红超频双星螺旋」！
    const useDuoOverdrive = s.allySummonedCount >= 1;
    if (useDuoOverdrive) {
      s.activeUltType = 'duo_nova';
      playSfx(ASSET_PATHS.sfx.ultimate, true);
      playVoice(ASSET_PATHS.voices.haleyUltTogether, 'Haley and Roxy double overdrive! Maximum power, fire!', 'en-US', true);
    } else {
      s.allySummonedCount += 1;
      s.activeUltType = s.ally.ultType || 'cross_beam';
      this.lastSummonedAllyId = s.ally.id;
      playSfx(ASSET_PATHS.sfx.ultimate, true);
      playVoice(s.ally.summonVoice, s.ally.ultTitle, 'en-US', true);
    }

    // 预生成专属导弹雨 / 熔岩陨石雨
    if (s.activeUltType === 'axe_missiles') {
      for (let i = 0; i < 10; i++) {
        const up = i % 2 === 0;
        s.ultMissiles.push({
          x: 0.16,
          y: up ? 0.30 : 0.62,
          vx: 0.22 + Math.random() * 0.14,
          vy: (up ? -1 : 1) * (0.45 + Math.random() * 0.35),
          delay: 0.6 + i * 0.16,
          hit: false,
          trail: []
        });
      }
    } else if (s.activeUltType === 'plasma_meteors') {
      for (let i = 0; i < 8; i++) {
        s.ultMeteors.push({
          x: 0.42 + Math.random() * 0.30,
          y: -0.14,
          vx: 0.36 + Math.random() * 0.16,
          vy: 1.05 + Math.random() * 0.25,
          delay: 0.55 + i * 0.22,
          hit: false,
          r: 22 + Math.random() * 14
        });
      }
    }

    for (const shot of s.enemyShots) {
      this.spawnParticles(shot.x * this.viewW, shot.y * this.viewH, '#ffd740', 10);
    }
    s.enemyShots = [];
    s.lightningPillars = [];
    if (s.stageId === 'stage6') {
      s.villainY = s.cloneSlots[s.realSlotIdx];
      s.realRevealTimer = 2.0;
    }

    const ultDmg = s.hasReactorGear ? 300 : 220;
    this.dealBossDamage(ultDmg, true);
    const titleEn = useDuoOverdrive ? 'HALEY × ROXY DOUBLE NOVA!!' : `HALEY × ${s.ally.ultTitle}`;
    const titleCn = useDuoOverdrive ? '⚡ 双主角超频 · 蓝红双星螺旋！' : `${s.ally.icon || '✨'} ${s.ally.name} · ${s.ally.ultCn}！`;
    this.addPopup(0.56 * this.viewW, 0.28 * this.viewH, useDuoOverdrive ? 'DOUBLE NOVA!!' : s.ally.ultTitle, s.ally.beamMain, 1.38);

    const banner = document.getElementById('bm-ult-banner');
    const enEl = document.getElementById('bm-ult-en');
    const cnEl = document.getElementById('bm-ult-cn');
    if (enEl) enEl.textContent = titleEn;
    if (cnEl) cnEl.textContent = titleCn;
    if (banner) {
      banner.classList.remove('hidden');
      window.setTimeout(() => banner.classList.add('hidden'), 2800);
    }
  }

  getDamageMultiplier() {
    const s = this.state;
    let mul = 1.0;
    if (s.stageId === 'stage1' && s.stunTimer > 0) mul *= 2.0;
    if (s.stageId === 'stage2' && s.armorBrokenTimer > 0) mul *= 2.5;
    if (s.stageId === 'stage4' && s.tiredTimer > 0) mul *= 2.0;
    if (s.stageId === 'stage7' && s.burnTimer > 0) mul *= 2.0;
    return mul;
  }

  dealBossDamage(dmg, isCrit = false) {
    const s = this.state;
    s.totalDamage += dmg;
    s.villainHp = Math.max(0, s.villainHp - dmg);
    s.villainHitFlash = 0.24;
    s.screenShake = Math.max(s.screenShake, isCrit ? 0.75 : 0.32);

    if (s.villainHp <= 0) {
      s.villainMaxHp += 400;
      s.villainHp = s.villainMaxHp;
      playSfx(ASSET_PATHS.sfx.ding, true);
      this.addPopup(0.70 * this.viewW, 0.25 * this.viewH, 'BOSS BROKEN!! +BONUS!', '#00e676', 1.4);
      this.spawnParticles(s.villainX * this.viewW, s.villainY * this.viewH, '#ffd740', 26);
    }
  }

  spawnParticles(x, y, color, count = 10) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 80 + Math.random() * 260;
      this.state.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        r: 2.5 + Math.random() * 4.5,
        color,
        life: 0.4 + Math.random() * 0.35,
        maxLife: 0.75
      });
    }
  }

  addPopup(x, y, text, color = '#ffd54f', scale = 1.0) {
    this.state.popups.push({
      x,
      y,
      text,
      color,
      scale,
      life: 0.95,
      maxLife: 0.95
    });
  }

  loop(now) {
    if (!this.running) return;
    if (!this.viewW || this.viewW < 200 || !this.viewH || this.viewH < 200) {
      this.resizeCanvas();
    }
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTs) / 1000));
    this.lastTs = now;

    this.update(dt);
    this.draw(now / 1000);
    this.syncHudDom();

    if (this.state.timeLeft <= 0) {
      this.finishBattle();
      return;
    }

    this.rafId = window.requestAnimationFrame((t) => this.loop(t));
  }

  // --------------------------------------------------------------------------
  // 7 大 Boss 专属状态机更新
  // --------------------------------------------------------------------------
  updateBossMechanics(dt) {
    const s = this.state;
    if (s.ultimateTimer > 0) return;

    // 通用眩晕/破防/灼烧/喘气倒计时
    if (s.stunTimer > 0) s.stunTimer = Math.max(0, s.stunTimer - dt);
    if (s.armorBrokenTimer > 0) {
      s.armorBrokenTimer = Math.max(0, s.armorBrokenTimer - dt);
      if (s.armorBrokenTimer === 0 && s.stageId === 'stage2') {
        s.boneShields = this.createBoneShields();
        this.addPopup(s.villainX * this.viewW, (s.villainY - 0.16) * this.viewH, '🦴 骨盾重生！', '#ffd54f', 1.05);
      }
    }
    if (s.tiredTimer > 0) s.tiredTimer = Math.max(0, s.tiredTimer - dt);
    if (s.burnTimer > 0) s.burnTimer = Math.max(0, s.burnTimer - dt);
    if (s.reverseBoltTimer > 0) s.reverseBoltTimer = Math.max(0, s.reverseBoltTimer - dt);
    if (s.swapFlashTimer > 0) s.swapFlashTimer = Math.max(0, s.swapFlashTimer - dt);
    if (s.realRevealTimer > 0) s.realRevealTimer = Math.max(0, s.realRevealTimer - dt);

    // 1. stage1：暴风天气怪 — 垂直红柱落雷 + 飘过蓝金导电球
    if (s.stageId === 'stage1') {
      s.lightningSpawnTimer -= dt;
      if (s.lightningSpawnTimer <= 0 && s.stunTimer <= 0) {
        s.lightningSpawnTimer = 3.1;
        s.lightningPillars.push({
          x: 0.13 + Math.random() * 0.21,
          warnTimer: 1.05,
          strikeTimer: 0.36,
          hitChecked: false
        });
      }
      s.orbSpawnTimer -= dt;
      if (s.orbSpawnTimer <= 0 && s.conductorOrbs.length < 2) {
        s.orbSpawnTimer = 3.7;
        s.conductorOrbs.push({
          x: 0.44 + Math.random() * 0.12,
          y: 0.26 + Math.random() * 0.46,
          vy: (Math.random() < 0.5 ? -1 : 1) * 0.15,
          r: 24
        });
      }
      for (const orb of s.conductorOrbs) {
        orb.y += orb.vy * dt;
        if (orb.y < 0.22 || orb.y > 0.78) orb.vy *= -1;
      }
      const nextPillars = [];
      for (const lp of s.lightningPillars) {
        if (lp.warnTimer > 0) {
          lp.warnTimer -= dt;
          nextPillars.push(lp);
        } else {
          lp.strikeTimer -= dt;
          if (!lp.hitChecked) {
            lp.hitChecked = true;
            this.screenFlashLightning = 0.18;
            if (Math.abs(lp.x - 0.18) < 0.085) {
              if (s.heroShieldTimer > 0) {
                s.rage = Math.min(100, s.rage + 20);
                s.specialTriggers += 1;
                playSfx(ASSET_PATHS.sfx.shield, true);
                this.addPopup(0.22 * this.viewW, (s.heroY - 0.14) * this.viewH, '⚡ ABSORB! +20⚡', '#00e5ff', 1.2);
              } else {
                s.heroHitFlash = 0.35;
                s.combo = 0;
                playSfx(ASSET_PATHS.sfx.bounce, true);
                this.addPopup(0.20 * this.viewW, (s.heroY - 0.12) * this.viewH, 'ZAPPED! 闪开雷区!', '#ffd54f', 1.0);
              }
            }
          }
          if (lp.strikeTimer > 0) nextPillars.push(lp);
        }
      }
      s.lightningPillars = nextPillars;
    }

    // 2. stage2：骨头怪盗 — 3 块旋转化石骨盾
    if (s.stageId === 'stage2') {
      s.boneAngle += dt * 1.9;
      for (const bs of s.boneShields) {
        if (bs.hitFlash > 0) bs.hitFlash = Math.max(0, bs.hitFlash - dt);
      }
    }

    // 3. stage3：奇异博士 — 4 颗悬浮魔方矩阵（含 1 颗金色核心）
    if (s.stageId === 'stage3') {
      if (s.cubeChainFx) {
        s.cubeChainFx.life -= dt;
        if (s.cubeChainFx.life <= 0) s.cubeChainFx = null;
      }
      const aliveCubes = s.cubes.filter((c) => c.alive);
      for (const c of aliveCubes) {
        c.x += c.vx * dt;
        if (c.x < 0.08) c.alive = false;
      }
      s.cubes = s.cubes.filter((c) => c.alive);
      s.cubeWaveTimer -= dt;
      if (s.cubeWaveTimer <= 0 || s.cubes.length === 0) {
        s.cubeWaveTimer = 4.4;
        if (s.cubes.length < 2) this.spawnCubeWave();
      }
    }

    // 4. stage4：雷霆飞鹰 — 红线锁敌高速俯冲状态机
    if (s.stageId === 'stage4') {
      if (s.divePhase === 'idle') {
        s.diveTimer -= dt;
        if (s.diveTimer <= 0 && s.tiredTimer <= 0) {
          s.divePhase = 'lock';
          s.diveTimer = 1.15;
          s.diveY = s.heroY;
          s.diveDodgedChecked = false;
          playSfx(ASSET_PATHS.sfx.alarm, true);
          this.addPopup(0.55 * this.viewW, s.diveY * this.viewH - 28, '⚠️ 俯冲锁定！快闪开！', '#ffab40', 1.15);
        }
      } else if (s.divePhase === 'lock') {
        s.villainY += (s.diveY - s.villainY) * Math.min(1, dt * 8);
        s.diveTimer -= dt;
        if (s.diveTimer <= 0) {
          s.divePhase = 'dash';
        }
      } else if (s.divePhase === 'dash') {
        s.villainX -= dt * 1.65;
        if (!s.diveDodgedChecked && s.villainX <= 0.22) {
          s.diveDodgedChecked = true;
          if (Math.abs(s.heroY - s.diveY) > 0.13 || s.heroShieldTimer > 0) {
            s.rage = Math.min(100, s.rage + 25);
            s.specialTriggers += 1;
            playSfx(ASSET_PATHS.sfx.ding, true);
            this.spawnParticles(0.20 * this.viewW, s.heroY * this.viewH, '#ffd740', 16);
            this.addPopup(0.26 * this.viewW, (s.heroY - 0.14) * this.viewH, 'PERFECT DODGE! +25⚡', '#00e676', 1.24);
          } else {
            s.heroHitFlash = 0.4;
            s.combo = 0;
            playSfx(ASSET_PATHS.sfx.bounce, true);
            this.addPopup(0.22 * this.viewW, (s.heroY - 0.10) * this.viewH, 'WHOOSH!', '#ff8a80', 1.0);
          }
        }
        if (s.villainX <= 0.04) {
          s.divePhase = 'return';
          s.villainX = 0.94;
        }
      } else if (s.divePhase === 'return') {
        s.villainX -= dt * 0.55;
        if (s.villainX <= 0.76) {
          s.villainX = 0.76;
          s.divePhase = 'idle';
          s.tiredTimer = 2.4;
          s.diveTimer = 4.6;
          this.addPopup(0.74 * this.viewW, (s.villainY - 0.16) * this.viewH, '😓 喘气中 · 2倍伤害!', '#00e676', 1.12);
        }
      }
    }

    // 5. stage5：泡泡捣蛋鬼 — 满屏弹跳泡泡 + 追踪星星弹
    if (s.stageId === 'stage5') {
      s.bubbleSpawnTimer -= dt;
      if (s.bubbleSpawnTimer <= 0) {
        s.bubbleSpawnTimer = 1.45;
        this.spawnBubble(false);
      }
      for (let i = s.bubbles.length - 1; i >= 0; i--) {
        const bb = s.bubbles[i];
        bb.x += bb.vx * dt;
        bb.y += bb.vy * dt;
        if (bb.x < 0.14 || bb.x > 0.66) bb.vx *= -1;
        if (bb.y < 0.21 || bb.y > 0.79) bb.vy *= -1;
        // 碰到主角温和弹开（不伤血）
        if (Math.abs(bb.x - 0.18) < 0.06 && Math.abs(bb.y - s.heroY) < 0.09) {
          if (bb.isRainbow) {
            this.popBubbleAt(i);
          } else {
            bb.vx = Math.abs(bb.vx) * 1.15;
            this.addPopup(0.20 * this.viewW, (s.heroY - 0.09) * this.viewH, 'BOING!', '#ff80ab', 0.92);
          }
        }
      }
      const nextStars = [];
      for (const st of s.homingStars) {
        const dx = s.villainX - st.x;
        const dy = s.villainY - st.y;
        const len = Math.max(0.01, Math.hypot(dx, dy));
        st.vx += (dx / len) * 2.8 * dt;
        st.vy += (dy / len) * 2.8 * dt;
        const spd = Math.hypot(st.vx, st.vy);
        if (spd > 1.25) {
          st.vx = (st.vx / spd) * 1.25;
          st.vy = (st.vy / spd) * 1.25;
        }
        st.x += st.vx * dt;
        st.y += st.vy * dt;
        st.life -= dt;
        if (len < 0.09) {
          this.dealBossDamage(st.damage, true);
          this.spawnParticles(s.villainX * this.viewW, s.villainY * this.viewH, '#ffd740', 12);
          this.addPopup(s.villainX * this.viewW - 18, s.villainY * this.viewH - 22, `STAR HIT -${st.damage}`, '#ffd740', 1.05);
        } else if (st.life > 0) {
          nextStars.push(st);
        }
      }
      s.homingStars = nextStars;
    }

    // 6. stage6：克隆教授 — 3 分身镜面洗牌换位
    if (s.stageId === 'stage6') {
      s.swapTimer -= dt;
      if (s.swapTimer <= 0) {
        s.swapTimer = 4.2;
        const prev = s.realSlotIdx;
        let next = Math.floor(Math.random() * 3);
        if (next === prev) next = (next + 1) % 3;
        s.realSlotIdx = next;
        s.villainY = s.cloneSlots[next];
        s.swapFlashTimer = 0.45;
        playSfx(ASSET_PATHS.sfx.snap, true);
        this.addPopup(0.74 * this.viewW, 0.19 * this.viewH, 'MIRROR SWAP!', '#69f0ae', 1.15);
      } else {
        s.villainY = s.cloneSlots[s.realSlotIdx];
      }
    }

    // 7. stage7：冰霜怪人 — 钻石冰墙重生 & 宽幅冻结光线
    if (s.stageId === 'stage7') {
      if (s.iceWallHp <= 0 && s.burnTimer <= 0) {
        s.iceWallRespawnTimer -= dt;
        if (s.iceWallRespawnTimer <= 0) {
          s.iceWallHp = s.iceWallMaxHp;
          this.addPopup(0.61 * this.viewW, 0.30 * this.viewH, '💎 钻石冰墙升起！', '#80deea', 1.12);
        }
      }
      if (s.freezeBeamState === 'idle') {
        s.freezeBeamTimer -= dt;
        if (s.freezeBeamTimer <= 0 && s.frozenTapsLeft <= 0) {
          s.freezeBeamState = 'warn';
          s.freezeBeamTimer = 1.05;
          s.freezeBeamY = s.heroY;
          s.freezeBeamHitChecked = false;
          playSfx(ASSET_PATHS.sfx.alarm, true);
        }
      } else if (s.freezeBeamState === 'warn') {
        s.freezeBeamTimer -= dt;
        if (s.freezeBeamTimer <= 0) {
          s.freezeBeamState = 'fire';
          s.freezeBeamTimer = 0.42;
        }
      } else if (s.freezeBeamState === 'fire') {
        s.freezeBeamTimer -= dt;
        if (!s.freezeBeamHitChecked) {
          s.freezeBeamHitChecked = true;
          if (Math.abs(s.heroY - s.freezeBeamY) < 0.115) {
            if (s.heroShieldTimer > 0) {
              s.rage = Math.min(100, s.rage + 20);
              playSfx(ASSET_PATHS.sfx.shield, true);
              this.addPopup(0.24 * this.viewW, (s.heroY - 0.14) * this.viewH, 'FREEZE BLOCKED! +20⚡', '#00e5ff', 1.18);
            } else {
              s.frozenTapsLeft = 3;
              playSfx(ASSET_PATHS.sfx.bounce, true);
              this.addPopup(0.24 * this.viewW, (s.heroY - 0.14) * this.viewH, '❄️ FROZEN! 连点3下破冰!', '#80deea', 1.16);
            }
          }
        }
        if (s.freezeBeamTimer <= 0) {
          s.freezeBeamState = 'idle';
          s.freezeBeamTimer = 5.2;
        }
      }
    }
  }

  update(dt) {
    const s = this.state;
    s.timeLeft = Math.max(0, s.timeLeft - dt);
    s.fireCooldown = Math.max(0, s.fireCooldown - dt);
    s.heroShieldTimer = Math.max(0, s.heroShieldTimer - dt);
    s.heroShieldCd = Math.max(0, s.heroShieldCd - dt);
    s.heroHitFlash = Math.max(0, s.heroHitFlash - dt);
    s.villainHitFlash = Math.max(0, s.villainHitFlash - dt);
    s.screenShake = Math.max(0, s.screenShake - dt * 2.4);

    if (s.frozenTapsLeft <= 0) {
      s.heroY += (s.heroTargetY - s.heroY) * Math.min(1, dt * 15);
    }

    this.updateBossMechanics(dt);

    // 反派巡航 & 弹幕发射
    if (s.ultimateTimer > 0) {
      s.ultimateTimer = Math.max(0, s.ultimateTimer - dt);
      const elapsed = s.ultDuration - s.ultimateTimer;
      s.villainHitFlash = 0.2;
      s.screenShake = Math.max(s.screenShake, 0.45);

      // 更新重卡战神 10 枚追踪导弹
      if (s.activeUltType === 'axe_missiles') {
        for (const m of s.ultMissiles) {
          if (m.hit || elapsed < m.delay) continue;
          const dx = s.villainX - m.x;
          const dy = s.villainY - m.y;
          const len = Math.max(0.01, Math.hypot(dx, dy));
          m.vx += (dx / len) * 3.8 * dt;
          m.vy += (dy / len) * 3.8 * dt;
          const spd = Math.hypot(m.vx, m.vy);
          if (spd > 1.35) {
            m.vx = (m.vx / spd) * 1.35;
            m.vy = (m.vy / spd) * 1.35;
          }
          m.x += m.vx * dt;
          m.y += m.vy * dt;
          m.trail.push({ x: m.x, y: m.y });
          if (m.trail.length > 9) m.trail.shift();
          if (len < 0.09) {
            m.hit = true;
            this.spawnParticles(s.villainX * this.viewW, s.villainY * this.viewH, '#ff9100', 12);
          }
        }
      }

      // 更新机甲霸王龙 8 颗燃烧陨石
      if (s.activeUltType === 'plasma_meteors') {
        for (const mt of s.ultMeteors) {
          if (mt.hit || elapsed < mt.delay) continue;
          mt.x += mt.vx * dt;
          mt.y += mt.vy * dt;
          if (mt.y >= s.villainY - 0.04 || mt.x >= s.villainX + 0.08) {
            mt.hit = true;
            this.spawnParticles(mt.x * this.viewW, mt.y * this.viewH, '#ff6d00', 18);
            s.screenShake = Math.max(s.screenShake, 0.72);
          }
        }
      }

      if (Math.random() < 0.65) {
        this.spawnParticles(
          s.villainX * this.viewW + (Math.random() - 0.5) * 90,
          s.villainY * this.viewH + (Math.random() - 0.5) * 90,
          s.ally.beamMain,
          4
        );
      }
    } else {
      const canPatrol =
        s.stunTimer <= 0 &&
        s.stageId !== 'stage6' &&
        !(s.stageId === 'stage4' && s.divePhase !== 'idle');
      if (canPatrol) {
        s.villainY += s.villainDir * 0.22 * dt;
        if (s.villainY > 0.72) {
          s.villainY = 0.72;
          s.villainDir = -1;
        } else if (s.villainY < 0.24) {
          s.villainY = 0.24;
          s.villainDir = 1;
        }
      }

      const canShoot =
        s.stunTimer <= 0 &&
        s.tiredTimer <= 0 &&
        !(s.stageId === 'stage4' && s.divePhase !== 'idle');
      if (canShoot) {
        s.enemyFireTimer -= dt;
        if (s.enemyFireTimer <= 0) {
          if (s.stageId === 'stage4') {
            // 扇形 3/5 连发铁羽
            s.featherWaveCount += 1;
            const spreadCount = s.timeLeft < s.duration * 0.5 ? 5 : 3;
            s.enemyFireTimer = 1.65;
            const half = Math.floor(spreadCount / 2);
            for (let k = -half; k <= half; k++) {
              s.enemyShots.push({
                x: 0.70,
                y: s.villainY,
                vx: -0.42,
                vy: k * 0.14 + (s.heroY - s.villainY) * 0.18,
                rot: 0,
                kind: 'feather'
              });
            }
          } else if (s.stageId === 'stage2') {
            // 弧线回旋骨（带正弦波与往返折返）
            s.enemyFireTimer = 1.25;
            s.enemyShots.push({
              x: 0.69,
              y: s.villainY,
              vx: -0.44,
              vy: (s.heroY - s.villainY) * 0.28,
              rot: 0,
              kind: 'boomerang',
              age: 0,
              baseY: s.villainY
            });
          } else if (s.stageId === 'stage6') {
            s.enemyFireTimer = 1.15;
            s.enemyShots.push({
              x: 0.69,
              y: s.cloneSlots[s.realSlotIdx],
              vx: -0.40,
              vy: (s.heroY - s.cloneSlots[s.realSlotIdx]) * 0.30,
              rot: 0,
              kind: 'normal'
            });
          } else {
            s.enemyFireTimer = 1.0 + Math.random() * 0.42;
            s.enemyShots.push({
              x: 0.70,
              y: s.villainY,
              vx: -(0.38 + Math.random() * 0.12),
              vy: (s.heroY - s.villainY) * 0.32,
              rot: 0,
              kind: 'normal'
            });
          }
        }
      }
    }

    // 更新主角激光束与各 Boss 专属碰撞
    const nextBeams = [];
    for (const b of s.heroBeams) {
      b.x += b.vx * dt;
      let hit = false;

      // 1) stage1 击爆导电球引反击天雷劈晕 Boss
      if (!hit && s.stageId === 'stage1') {
        for (let i = s.conductorOrbs.length - 1; i >= 0; i--) {
          const orb = s.conductorOrbs[i];
          if (Math.hypot((b.x - orb.x) * 1.1, b.y - orb.y) < 0.068) {
            s.conductorOrbs.splice(i, 1);
            s.stunTimer = 2.4;
            s.reverseBoltTimer = 0.45;
            s.specialTriggers += 1;
            s.rage = Math.min(100, s.rage + 18);
            this.dealBossDamage(140, true);
            playSfx(ASSET_PATHS.sfx.ultimate, true);
            this.spawnParticles(s.villainX * this.viewW, s.villainY * this.viewH, '#00e5ff', 24);
            this.addPopup(s.villainX * this.viewW - 24, s.villainY * this.viewH - 36, '⚡ 反向天雷! 晕2.4s -140', '#00e5ff', 1.28);
            hit = true;
            break;
          }
        }
      }

      // 2) stage3 打爆魔方（紫魔方分裂 / 金色核心全排连锁爆！）
      if (!hit && s.stageId === 'stage3') {
        for (let i = s.cubes.length - 1; i >= 0; i--) {
          const c = s.cubes[i];
          if (!c.alive) continue;
          if (Math.abs(b.x - c.x) < 0.052 && Math.abs(b.y - c.y) < 0.068) {
            hit = true;
            if (c.isGold) {
              const pts = s.cubes.filter((x) => x.alive).map((x) => ({ x: x.x, y: x.y }));
              s.cubeChainFx = { pts, life: 0.45 };
              for (const x of s.cubes) {
                this.spawnParticles(x.x * this.viewW, x.y * this.viewH, '#ffd740', 12);
              }
              s.cubes = [];
              s.specialTriggers += 1;
              s.rage = Math.min(100, s.rage + 28);
              this.dealBossDamage(160, true);
              playSfx(ASSET_PATHS.sfx.ding, true);
              this.addPopup(0.55 * this.viewW, 0.28 * this.viewH, '🌟 MATRIX CHAIN!! -160', '#ffd740', 1.32);
            } else {
              c.alive = false;
              this.spawnParticles(c.x * this.viewW, c.y * this.viewH, '#ea80fc', 10);
              this.addPopup(c.x * this.viewW, c.y * this.viewH - 12, 'SPLIT!', '#ea80fc', 0.92);
              // 普通紫魔方 1 裂 2
              s.enemyShots.push(
                { x: c.x, y: c.y, vx: -0.34, vy: -0.14, rot: 0, kind: 'normal' },
                { x: c.x, y: c.y, vx: -0.34, vy: 0.14, rot: 0, kind: 'normal' }
              );
            }
            break;
          }
        }
      }

      // 3) stage5 射爆弹跳泡泡
      if (!hit && s.stageId === 'stage5') {
        for (let i = s.bubbles.length - 1; i >= 0; i--) {
          const bb = s.bubbles[i];
          if (Math.abs(b.x - bb.x) < 0.055 && Math.abs(b.y - bb.y) < 0.075) {
            this.popBubbleAt(i);
            hit = true;
            break;
          }
        }
      }

      // 4) 拦截常规敌方弹幕
      if (!hit) {
        for (let i = s.enemyShots.length - 1; i >= 0; i--) {
          const es = s.enemyShots[i];
          if (Math.abs(b.x - es.x) < 0.062 && Math.abs(b.y - es.y) < 0.076) {
            s.enemyShots.splice(i, 1);
            s.hits += 1;
            s.combo += 1;
            s.maxCombo = Math.max(s.maxCombo, s.combo);
            s.rage = Math.min(100, s.rage + 8);
            this.spawnParticles(es.x * this.viewW, es.y * this.viewH, s.projStyle.glow, 10);
            this.addPopup(es.x * this.viewW, es.y * this.viewH - 12, 'SHOT DOWN! +8⚡', '#80d8ff', 0.9);
            hit = true;
            break;
          }
        }
      }

      // 5) stage7 钻石冰墙挡伤 & 持续融墙
      if (!hit && s.stageId === 'stage7' && s.iceWallHp > 0 && b.x >= 0.58 && b.x <= 0.65 && b.y >= 0.22 && b.y <= 0.80) {
        hit = true;
        s.iceWallHp = Math.max(0, s.iceWallHp - b.damage);
        s.rage = Math.min(100, s.rage + 5);
        this.spawnParticles(0.61 * this.viewW, b.y * this.viewH, '#e0f7fa', 8);
        if (s.iceWallHp <= 0) {
          s.burnTimer = 3.2;
          s.iceWallRespawnTimer = 6.2;
          s.iceWallsBroken += 1;
          s.specialTriggers += 1;
          this.dealBossDamage(150, true);
          playSfx(ASSET_PATHS.sfx.ultimate, true);
          this.spawnParticles(0.61 * this.viewW, 0.50 * this.viewH, '#80deea', 30);
          this.addPopup(0.62 * this.viewW, 0.30 * this.viewH, '🔥 破冰狂轰! 2x灼烧 -150', '#ffab40', 1.32);
        }
      }

      // 6) stage2 旋转化石骨盾挡伤
      if (!hit && s.stageId === 'stage2' && s.armorBrokenTimer <= 0) {
        const aliveShields = s.boneShields.filter((sh) => sh.alive);
        for (const sh of aliveShields) {
          const ang = s.boneAngle + sh.angleOffset;
          const sx = s.villainX + Math.cos(ang) * 0.095;
          const sy = s.villainY + Math.sin(ang) * 0.16;
          if (Math.abs(b.x - sx) < 0.052 && Math.abs(b.y - sy) < 0.072) {
            hit = true;
            sh.hp -= b.damage;
            sh.hitFlash = 0.16;
            s.rage = Math.min(100, s.rage + 6);
            this.spawnParticles(sx * this.viewW, sy * this.viewH, '#f5f5f5', 10);
            if (sh.hp <= 0) {
              sh.alive = false;
              this.spawnParticles(sx * this.viewW, sy * this.viewH, '#ce93d8', 18);
              this.addPopup(sx * this.viewW, sy * this.viewH - 14, 'CRACK! 骨盾碎裂!', '#ffd54f', 1.1);
              if (s.boneShields.every((x) => !x.alive)) {
                s.armorBrokenTimer = 4.2;
                s.specialTriggers += 1;
                playSfx(ASSET_PATHS.sfx.ding, true);
                this.addPopup(s.villainX * this.viewW, (s.villainY - 0.18) * this.viewH, '💥 ARMOR BROKEN! 2.5x!', '#ff5252', 1.32);
              }
            }
            break;
          }
        }
      }

      // 7) stage6 三分身判定（真身 3 倍暴击 / 假分身 FAKE!）
      if (!hit && s.stageId === 'stage6' && b.x >= 0.67 && b.x <= 0.85) {
        for (let slotIdx = 0; slotIdx < 3; slotIdx++) {
          const sy = s.cloneSlots[slotIdx];
          if (Math.abs(b.y - sy) < 0.12) {
            hit = true;
            s.hits += 1;
            if (slotIdx === s.realSlotIdx) {
              s.realHits += 1;
              s.specialTriggers += 1;
              s.combo += 2;
              s.maxCombo = Math.max(s.maxCombo, s.combo);
              const dmg = Math.round(b.damage * 3);
              s.rage = Math.min(100, s.rage + 14);
              this.dealBossDamage(dmg, true);
              this.spawnParticles(s.villainX * this.viewW, sy * this.viewH, '#69f0ae', 18);
              this.addPopup(s.villainX * this.viewW - 20, sy * this.viewH - 18, `🎯 REAL ONE! 3x -${dmg}`, '#69f0ae', 1.24);
            } else {
              s.realRevealTimer = 0.85;
              this.spawnParticles(s.villainX * this.viewW, sy * this.viewH, '#80d8ff', 8);
              this.addPopup(s.villainX * this.viewW - 14, sy * this.viewH - 12, '🤡 FAKE!', '#b388ff', 1.0);
            }
            break;
          }
        }
      }

      // 8) 常规命中反派本体（stage1/2/3/4/5/7）
      if (!hit && s.stageId !== 'stage6' && b.x >= s.villainX - 0.09 && b.x <= s.villainX + 0.09 && Math.abs(b.y - s.villainY) < 0.19) {
        hit = true;
        s.hits += 1;
        s.combo += 1;
        s.maxCombo = Math.max(s.maxCombo, s.combo);
        const mul = this.getDamageMultiplier();
        const crit = mul > 1.0 || (s.combo > 0 && s.combo % 5 === 0);
        const dmg = Math.round(b.damage * mul * (s.combo > 0 && s.combo % 5 === 0 ? 1.5 : 1.0));
        s.rage = Math.min(100, s.rage + (b.weapon.rainbow ? 10 : 7.5));
        this.dealBossDamage(dmg, crit);
        this.spawnParticles(s.villainX * this.viewW, b.y * this.viewH, b.weapon.midColor, crit ? 15 : 8);
        const label =
          mul >= 2.5
            ? `BROKEN 2.5x -${dmg}`
            : mul >= 2.0
            ? `2x CRIT -${dmg}`
            : `${crit ? 'MEGA ZAP!' : 'ZAP!'} -${dmg}`;
        this.addPopup(
          (s.villainX - 0.04) * this.viewW + (Math.random() - 0.5) * 36,
          b.y * this.viewH - 16,
          label,
          crit ? '#ffd740' : '#ff8a80',
          crit ? 1.2 : 0.94
        );
      }

      if (!hit && b.x < 0.98) {
        nextBeams.push(b);
      }
    }
    s.heroBeams = nextBeams;

    // 更新敌方弹幕
    const nextEnemyShots = [];
    for (const es of s.enemyShots) {
      if (es.kind === 'boomerang') {
        es.age = (es.age || 0) + dt;
        es.x += es.vx * dt;
        es.y = es.baseY + Math.sin(es.age * 4.5) * 0.14;
      } else {
        es.x += es.vx * dt;
        es.y += es.vy * dt;
      }
      es.rot += dt * 7;

      const nearHero = Math.abs(es.x - 0.18) < 0.085 && Math.abs(es.y - s.heroY) < 0.14;
      if (nearHero) {
        if (s.heroShieldTimer > 0) {
          s.reflects += 1;
          s.combo += 2;
          s.maxCombo = Math.max(s.maxCombo, s.combo);
          s.rage = Math.min(100, s.rage + 24);
          playSfx(ASSET_PATHS.sfx.shield, true);
          s.reflectedShots.push({
            x: es.x + 0.03,
            y: es.y,
            vx: 1.22,
            vy: (s.villainY - es.y) * 1.8,
            kind: es.kind
          });
          this.spawnParticles(0.22 * this.viewW, es.y * this.viewH, '#00e5ff', 16);
          this.addPopup(0.24 * this.viewW, (es.y - 0.06) * this.viewH, 'PERFECT REFLECT! +24⚡', '#00e5ff', 1.2);
          continue;
        }
        s.heroHitFlash = 0.35;
        s.combo = 0;
        playSfx(ASSET_PATHS.sfx.bounce, true);
        this.spawnParticles(0.18 * this.viewW, s.heroY * this.viewH, '#ff80ab', 10);
        this.addPopup(0.20 * this.viewW, (s.heroY - 0.1) * this.viewH, 'DODGE!', '#ffab40', 0.9);
        continue;
      }

      if (es.x > 0.02 && es.y > 0.06 && es.y < 0.94) {
        nextEnemyShots.push(es);
      }
    }
    s.enemyShots = nextEnemyShots;

    // 更新反弹超级球（stage2 反弹直接秒碎 1 块骨盾！）
    const nextReflected = [];
    for (const rs of s.reflectedShots) {
      rs.x += rs.vx * dt;
      rs.y += rs.vy * dt;
      if (rs.x >= s.villainX - 0.09 && rs.x <= s.villainX + 0.09 && Math.abs(rs.y - s.villainY) < 0.22) {
        let refDmg = s.hasShieldGear ? 150 : 95;
        if (s.stageId === 'stage2') {
          const aliveOne = s.boneShields.find((sh) => sh.alive);
          if (aliveOne) {
            aliveOne.alive = false;
            aliveOne.hp = 0;
            this.addPopup(s.villainX * this.viewW, (s.villainY - 0.18) * this.viewH, '💥 弹反秒碎骨盾!', '#ffd740', 1.28);
            if (s.boneShields.every((x) => !x.alive)) {
              s.armorBrokenTimer = 4.2;
              s.specialTriggers += 1;
            }
          }
          refDmg = Math.max(refDmg, 130);
        }
        this.dealBossDamage(refDmg, true);
        playSfx(ASSET_PATHS.sfx.ding, true);
        this.spawnParticles(s.villainX * this.viewW, rs.y * this.viewH, '#00e5ff', 22);
        this.addPopup(s.villainX * this.viewW - 22, rs.y * this.viewH - 20, `COUNTER SMASH!! -${refDmg}`, '#00e5ff', 1.3);
      } else if (rs.x < 0.96) {
        nextReflected.push(rs);
      }
    }
    s.reflectedShots = nextReflected;

    // 更新粒子与飘字
    s.particles = s.particles.filter((p) => {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.95;
      p.vy *= 0.95;
      p.life -= dt;
      return p.life > 0;
    });
    s.popups = s.popups.filter((p) => {
      p.y -= 48 * dt;
      p.life -= dt;
      return p.life > 0;
    });
  }

  draw(tSec) {
    const ctx = this.ctx;
    const W = this.viewW;
    const H = this.viewH;
    const s = this.state;

    ctx.save();
    if (s.screenShake > 0.02) {
      const mag = s.screenShake * 11;
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    // 1. 战斗背景
    ctx.fillStyle = '#070f28';
    ctx.fillRect(0, 0, W, H);
    if (this.bgImg && this.bgImg.complete && this.bgImg.naturalWidth > 0) {
      ctx.save();
      ctx.globalAlpha = s.ultimateTimer > 0 ? 0.35 : 0.72;
      const scale = Math.max(W / this.bgImg.naturalWidth, H / this.bgImg.naturalHeight);
      const dw = this.bgImg.naturalWidth * scale;
      const dh = this.bgImg.naturalHeight * scale;
      ctx.drawImage(this.bgImg, (W - dw) / 2, (H - dh) / 2, dw, dh);
      ctx.restore();
    }

    // 速度线
    ctx.save();
    ctx.strokeStyle = s.ultimateTimer > 0 ? 'rgba(0,229,255,0.45)' : 'rgba(130,177,255,0.16)';
    ctx.lineWidth = s.ultimateTimer > 0 ? 2.5 : 1.5;
    for (let i = 0; i < 16; i++) {
      const lx = ((W - ((tSec * (s.ultimateTimer > 0 ? 900 : 320) + i * 197) % (W + 200))) + 100);
      const ly = ((i * 73) % (H - 80)) + 40;
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.lineTo(lx + (s.ultimateTimer > 0 ? 110 : 52), ly);
      ctx.stroke();
    }
    ctx.restore();

    const heroX = W * 0.17;
    const heroY = H * s.heroY;
    const vilX = W * s.villainX;
    const vilY = H * s.villainY;

    // 2. 专属环境层特效
    this.drawBossMechanicsBack(ctx, W, H, tSec);

    // 3. 6 大全明星客串超英异形大招演出（彻底告别机械单一直线！）
    if (s.ultimateTimer > 0) {
      this.drawUltimateChoreography(ctx, W, H, heroX, heroY, vilX, vilY, tSec);
    }

    // 4. 双主角编队：Roxy + Super Haley + 联合护盾 + 冰封冰块
    this.drawHeroes(ctx, W, H, heroX, heroY, tSec);

    // 5. Boss 本体（stage6 为 3 分身镜面绘制）
    this.drawBossActors(ctx, W, H, vilX, vilY, tSec);

    // 6. 前景专属机关特效（导电球、骨盾、魔方、泡泡、冰墙、闪电）
    this.drawBossMechanicsFront(ctx, W, H, tSec);

    // 7. 主角双束热射线激光
    for (const b of s.heroBeams) {
      const bx = b.x * W;
      const by = b.y * H;
      const len = 76;
      const w = b.weapon;
      ctx.save();
      ctx.lineCap = 'round';
      const hue = w.rainbow ? (tSec * 360 + bx * 0.4) % 360 : 0;
      const outerC = w.rainbow ? `hsl(${hue}, 100%, 58%)` : w.outerColor;
      const midC = w.rainbow ? `hsl(${(hue + 60) % 360}, 100%, 66%)` : w.midColor;
      ctx.shadowColor = outerC;
      ctx.shadowBlur = 18;
      for (const dy of [-7, 7]) {
        ctx.strokeStyle = outerC;
        ctx.lineWidth = w.beamWidth;
        ctx.beginPath();
        ctx.moveTo(bx - len, by + dy);
        if (w.lightning) ctx.lineTo(bx - len * 0.5, by + dy + (Math.random() - 0.5) * 14);
        ctx.lineTo(bx, by + dy);
        ctx.stroke();
        ctx.strokeStyle = midC;
        ctx.lineWidth = Math.max(3, w.beamWidth * 0.5);
        ctx.beginPath();
        ctx.moveTo(bx - len, by + dy);
        ctx.lineTo(bx, by + dy);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 8. 敌方弹幕 & 反弹球
    for (const es of s.enemyShots) {
      const ex = es.x * W;
      const ey = es.y * H;
      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(es.rot);
      ctx.shadowColor = s.projStyle.glow;
      ctx.shadowBlur = 16;
      ctx.fillStyle = `${s.projStyle.glow}55`;
      ctx.beginPath();
      ctx.arc(0, 0, s.projStyle.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = '28px "Segoe UI Emoji", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(s.projStyle.icon, 0, 1);
      ctx.restore();
    }

    for (const rs of s.reflectedShots) {
      const rx = rs.x * W;
      const ry = rs.y * H;
      ctx.save();
      ctx.shadowColor = '#00e5ff';
      ctx.shadowBlur = 24;
      ctx.fillStyle = '#00e5ff';
      ctx.beginPath();
      ctx.arc(rx, ry, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(rx, ry, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 9. 粒子 & 拟声飘字
    for (const p of s.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const pop of s.popups) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, pop.life / 0.3);
      ctx.font = `900 ${Math.round(21 * pop.scale)}px "Arial Black", "Microsoft YaHei", sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#070f28';
      ctx.strokeText(pop.text, pop.x, pop.y);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }

    ctx.restore();
  }

  drawHeroes(ctx, W, H, heroX, heroY, tSec) {
    const s = this.state;
    ctx.save();
    const roxyX = heroX - W * 0.058;
    const roxyY = heroY + H * 0.115 + Math.sin(tSec * 7 + 1) * 4;
    if (this.heroImg && this.heroImg.complete && this.heroImg.naturalWidth > 0) {
      const hh = Math.min(H * 0.22, 148);
      const hw = hh * (this.heroImg.naturalWidth / this.heroImg.naturalHeight);
      ctx.save();
      ctx.translate(roxyX, roxyY);
      ctx.rotate(0.14);
      if (s.heroHitFlash > 0) ctx.globalAlpha = 0.65 + 0.35 * Math.sin(tSec * 40);
      ctx.shadowColor = '#ff5252';
      ctx.shadowBlur = 16;
      ctx.drawImage(this.heroImg, -hw / 2, -hh / 2, hw, hh);
      ctx.restore();
    }

    const haleyX = heroX + W * 0.044;
    const haleyY = heroY - H * 0.072 + Math.sin(tSec * 8) * 4;
    const flameLen = 40 + Math.sin(tSec * 36) * 12;
    const fGrad = ctx.createLinearGradient(haleyX - 36, haleyY + 8, haleyX - 36 - flameLen, haleyY + 26);
    fGrad.addColorStop(0, '#e0f7fa');
    fGrad.addColorStop(0.5, '#00e5ff');
    fGrad.addColorStop(1, 'rgba(41,121,255,0)');
    ctx.fillStyle = fGrad;
    ctx.beginPath();
    ctx.moveTo(haleyX - 24, haleyY + 2);
    ctx.lineTo(haleyX - 34 - flameLen, haleyY + 22);
    ctx.lineTo(haleyX - 12, haleyY + 28);
    ctx.closePath();
    ctx.fill();

    if (this.haleyImg && this.haleyImg.complete && this.haleyImg.naturalWidth > 0) {
      const sh = Math.min(H * 0.25, 168);
      const sw = sh * (this.haleyImg.naturalWidth / this.haleyImg.naturalHeight);
      ctx.save();
      ctx.translate(haleyX, haleyY);
      if (s.heroHitFlash > 0) ctx.globalAlpha = 0.65 + 0.35 * Math.sin(tSec * 40);
      ctx.shadowColor = '#00e5ff';
      ctx.shadowBlur = 22;
      ctx.drawImage(this.haleyImg, -sw / 2, -sh / 2, sw, sh);
      ctx.restore();
    }

    if (s.heroShieldTimer > 0) {
      ctx.save();
      ctx.strokeStyle = '#00e5ff';
      ctx.fillStyle = 'rgba(0, 229, 255, 0.18)';
      ctx.lineWidth = s.hasShieldGear ? 6 : 4;
      ctx.shadowColor = '#00e5ff';
      ctx.shadowBlur = 24;
      const rad = Math.min(H * (s.hasShieldGear ? 0.22 : 0.18), 132);
      ctx.beginPath();
      ctx.arc(heroX + 16, heroY, rad, -Math.PI * 0.58, Math.PI * 0.58);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(heroX + 4, heroY, rad * 0.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // stage7 玩家被冰封冰块包裹效果
    if (s.frozenTapsLeft > 0) {
      ctx.save();
      ctx.fillStyle = 'rgba(128, 222, 234, 0.42)';
      ctx.strokeStyle = '#e0f7fa';
      ctx.lineWidth = 4;
      ctx.shadowColor = '#00e5ff';
      ctx.shadowBlur = 22;
      ctx.beginPath();
      ctx.roundRect(heroX - 96, heroY - 125, 198, 236, 18);
      ctx.fill();
      ctx.stroke();
      ctx.font = '900 22px "Microsoft YaHei", sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.fillText(`❄️ 点 ${s.frozenTapsLeft} 下破冰`, heroX + 2, heroY - 134);
      ctx.restore();
    }
    ctx.restore();
  }

  drawBossMechanicsBack(ctx, W, H, tSec) {
    const s = this.state;

    // stage1：顶部乌云 & 红色落雷预警柱
    if (s.stageId === 'stage1') {
      ctx.save();
      for (const cx of [0.18, 0.30]) {
        ctx.font = '56px "Segoe UI Emoji", sans-serif';
        ctx.textAlign = 'center';
        ctx.globalAlpha = 0.85;
        ctx.fillText('⛈️', cx * W + Math.sin(tSec * 2 + cx * 10) * 14, H * 0.19);
      }
      ctx.restore();

      for (const lp of s.lightningPillars) {
        const px = lp.x * W;
        ctx.save();
        if (lp.warnTimer > 0) {
          ctx.fillStyle = `rgba(255, 23, 68, ${0.14 + 0.12 * Math.sin(tSec * 28)})`;
          ctx.strokeStyle = '#ff5252';
          ctx.lineWidth = 2.5;
          ctx.setLineDash([10, 6]);
          ctx.fillRect(px - 34, H * 0.17, 68, H * 0.72);
          ctx.strokeRect(px - 34, H * 0.17, 68, H * 0.72);
          ctx.setLineDash([]);
          ctx.font = '900 24px "Segoe UI Emoji", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#ffea00';
          ctx.fillText('⚡', px, H * 0.28);
        } else {
          ctx.shadowColor = '#00e5ff';
          ctx.shadowBlur = 32;
          ctx.fillStyle = 'rgba(224, 247, 250, 0.92)';
          ctx.fillRect(px - 22, H * 0.16, 44, H * 0.74);
        }
        ctx.restore();
      }
    }

    // stage4：飞鹰俯冲红线预警
    if (s.stageId === 'stage4' && s.divePhase === 'lock') {
      const dy = s.diveY * H;
      ctx.save();
      ctx.fillStyle = `rgba(255, 61, 0, ${0.16 + 0.12 * Math.sin(tSec * 30)})`;
      ctx.fillRect(0, dy - 38, W, 76);
      ctx.strokeStyle = '#ffab40';
      ctx.lineWidth = 3;
      ctx.setLineDash([16, 10]);
      ctx.beginPath();
      ctx.moveTo(0, dy);
      ctx.lineTo(W, dy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = '900 20px "Arial Black", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = '#ffd740';
      ctx.textAlign = 'center';
      ctx.fillText('⚠️ DIVE LOCK! 上下闪开！', W * 0.42, dy - 44);
      ctx.restore();
    }

    // stage7：冻结射线预警与发射
    if (s.stageId === 'stage7' && s.freezeBeamState !== 'idle') {
      const fy = s.freezeBeamY * H;
      ctx.save();
      if (s.freezeBeamState === 'warn') {
        ctx.fillStyle = `rgba(128, 222, 234, ${0.16 + 0.12 * Math.sin(tSec * 26)})`;
        ctx.fillRect(0, fy - 34, vilXSafe(W, s.villainX), 68);
        ctx.strokeStyle = '#80deea';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([12, 8]);
        ctx.strokeRect(0, fy - 34, vilXSafe(W, s.villainX), 68);
        ctx.setLineDash([]);
        ctx.font = '900 19px "Microsoft YaHei", sans-serif';
        ctx.fillStyle = '#e0f7fa';
        ctx.textAlign = 'center';
        ctx.fillText('❄️ 冻结光线预警！上下闪避或开盾！', W * 0.40, fy - 42);
      } else {
        ctx.shadowColor = '#00e5ff';
        ctx.shadowBlur = 32;
        ctx.fillStyle = 'rgba(224, 247, 250, 0.9)';
        ctx.fillRect(0, fy - 24, vilXSafe(W, s.villainX), 48);
      }
      ctx.restore();
    }
  }

  drawBossActors(ctx, W, H, vilX, vilY, tSec) {
    const s = this.state;
    if (!this.villainImg || !this.villainImg.complete || this.villainImg.naturalWidth <= 0) return;

    // stage6：同时绘制 3 个分身（1 个不透明翡翠真身 + 2 个半透明青绿全息假分身）
    if (s.stageId === 'stage6') {
      const vh = Math.min(H * 0.25, 165);
      const vw = vh * (this.villainImg.naturalWidth / this.villainImg.naturalHeight);
      for (let i = 0; i < 3; i++) {
        const sy = s.cloneSlots[i] * H + Math.sin(tSec * 4 + i * 2) * 5;
        const isReal = i === s.realSlotIdx;
        ctx.save();
        const jitterX = isReal && s.villainHitFlash > 0 ? (Math.random() - 0.5) * 14 : 0;
        ctx.translate(vilX + jitterX, sy);
        if (isReal) {
          ctx.globalAlpha = 1.0;
          ctx.shadowColor = s.realRevealTimer > 0 ? '#ffd740' : '#00e676';
          ctx.shadowBlur = s.realRevealTimer > 0 ? 38 : 24;
          // 翡翠真身光环
          ctx.strokeStyle = s.realRevealTimer > 0 ? '#ffd740' : '#69f0ae';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(0, 0, Math.max(vw, vh) * 0.52, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          ctx.globalAlpha = 0.44 + 0.08 * Math.sin(tSec * 14 + i);
          ctx.filter = 'hue-rotate(120deg) saturate(1.6)';
        }
        ctx.drawImage(this.villainImg, -vw / 2, -vh / 2, vw, vh);
        if (!isReal) {
          ctx.strokeStyle = 'rgba(0,229,255,0.45)';
          ctx.lineWidth = 2;
          for (let ly = -vh / 2 + 12; ly < vh / 2; ly += 18) {
            ctx.beginPath();
            ctx.moveTo(-vw / 2, ly);
            ctx.lineTo(vw / 2, ly);
            ctx.stroke();
          }
        }
        ctx.restore();
      }
      if (s.swapFlashTimer > 0) {
        ctx.save();
        ctx.fillStyle = `rgba(105, 240, 174, ${s.swapFlashTimer * 0.7})`;
        ctx.fillRect(W * 0.60, 0, W * 0.40, H);
        ctx.restore();
      }
      return;
    }

    // 常规单 Boss 绘制（含眩晕/破防/灼烧/喘气状态视觉）
    const vh = Math.min(H * 0.35, 230);
    const vw = vh * (this.villainImg.naturalWidth / this.villainImg.naturalHeight);
    ctx.save();
    const jitterX = s.villainHitFlash > 0 || s.stunTimer > 0 ? (Math.random() - 0.5) * 14 : 0;
    ctx.translate(vilX + jitterX, vilY + Math.sin(tSec * 4) * 5);
    ctx.shadowColor =
      s.stunTimer > 0
        ? '#00e5ff'
        : s.armorBrokenTimer > 0 || s.burnTimer > 0
        ? '#ff1744'
        : s.tiredTimer > 0
        ? '#00e676'
        : '#ff4081';
    ctx.shadowBlur = s.villainHitFlash > 0 ? 34 : 20;
    if (s.villainHitFlash > 0) {
      ctx.filter = 'brightness(1.45) saturate(1.4)';
    }
    if (s.stageId === 'stage4' && s.divePhase === 'dash') {
      ctx.rotate(-0.18);
    }
    ctx.drawImage(this.villainImg, -vw / 2, -vh / 2, vw, vh);

    // Boss 异常状态头标
    if (s.stunTimer > 0) {
      ctx.font = '900 22px "Microsoft YaHei", sans-serif';
      ctx.fillStyle = '#00e5ff';
      ctx.textAlign = 'center';
      ctx.fillText(`⚡ 眩晕 2x伤 (${s.stunTimer.toFixed(1)}s)`, 0, -vh / 2 - 12);
    } else if (s.armorBrokenTimer > 0) {
      ctx.font = '900 22px "Microsoft YaHei", sans-serif';
      ctx.fillStyle = '#ff5252';
      ctx.textAlign = 'center';
      ctx.fillText(`💥 破防 2.5x伤 (${s.armorBrokenTimer.toFixed(1)}s)`, 0, -vh / 2 - 12);
    } else if (s.tiredTimer > 0) {
      ctx.font = '900 22px "Microsoft YaHei", sans-serif';
      ctx.fillStyle = '#00e676';
      ctx.textAlign = 'center';
      ctx.fillText(`😓 喘气 2x伤 (${s.tiredTimer.toFixed(1)}s)`, 0, -vh / 2 - 12);
    } else if (s.burnTimer > 0) {
      ctx.font = '900 22px "Microsoft YaHei", sans-serif';
      ctx.fillStyle = '#ffab40';
      ctx.textAlign = 'center';
      ctx.fillText(`🔥 破冰 2x伤 (${s.burnTimer.toFixed(1)}s)`, 0, -vh / 2 - 12);
    }
    ctx.restore();
  }

  drawBossMechanicsFront(ctx, W, H, tSec) {
    const s = this.state;

    // stage1：飘动的蓝金导电球 + 反击天雷
    if (s.stageId === 'stage1') {
      for (const orb of s.conductorOrbs) {
        const ox = orb.x * W;
        const oy = orb.y * H;
        ctx.save();
        ctx.shadowColor = '#00e5ff';
        ctx.shadowBlur = 24;
        const g = ctx.createRadialGradient(ox, oy, 4, ox, oy, orb.r);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.5, '#00e5ff');
        g.addColorStop(1, '#2962ff');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(ox, oy, orb.r + Math.sin(tSec * 12) * 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = '24px "Segoe UI Emoji", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('⚡', ox, oy);
        ctx.font = '800 12px "Microsoft YaHei", sans-serif';
        ctx.fillStyle = '#fff59d';
        ctx.fillText('射爆反劈!', ox, oy - orb.r - 8);
        ctx.restore();
      }
      if (s.reverseBoltTimer > 0) {
        ctx.save();
        ctx.strokeStyle = '#e0f7fa';
        ctx.shadowColor = '#00e5ff';
        ctx.shadowBlur = 32;
        ctx.lineWidth = 18;
        ctx.beginPath();
        ctx.moveTo(s.villainX * W + (Math.random() - 0.5) * 20, 0);
        ctx.lineTo(s.villainX * W + (Math.random() - 0.5) * 30, s.villainY * H * 0.5);
        ctx.lineTo(s.villainX * W, s.villainY * H);
        ctx.stroke();
        ctx.restore();
      }
    }

    // stage2：旋转 3 块化石骨盾
    if (s.stageId === 'stage2') {
      for (const sh of s.boneShields) {
        if (!sh.alive) continue;
        const ang = s.boneAngle + sh.angleOffset;
        const sx = (s.villainX + Math.cos(ang) * 0.095) * W;
        const sy = (s.villainY + Math.sin(ang) * 0.16) * H;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.shadowColor = sh.hitFlash > 0 ? '#ff5252' : '#ffd54f';
        ctx.shadowBlur = 18;
        ctx.fillStyle = sh.hitFlash > 0 ? '#ffcdd2' : 'rgba(255, 248, 225, 0.9)';
        ctx.strokeStyle = '#ce93d8';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.font = '26px "Segoe UI Emoji", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('🦴', 0, 2);
        ctx.restore();
      }
    }

    // stage3：魔方矩阵与金色核心连锁线
    if (s.stageId === 'stage3') {
      for (const c of s.cubes) {
        if (!c.alive) continue;
        const cx = c.x * W;
        const cy = c.y * H;
        const sz = c.isGold ? 48 : 40;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.shadowColor = c.isGold ? '#ffd740' : '#d500f9';
        ctx.shadowBlur = c.isGold ? 28 : 16;
        ctx.fillStyle = c.isGold ? 'rgba(255, 214, 0, 0.92)' : 'rgba(123, 31, 162, 0.88)';
        ctx.strokeStyle = c.isGold ? '#ffffff' : '#ea80fc';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(-sz / 2, -sz / 2, sz, sz, 9);
        ctx.fill();
        ctx.stroke();
        ctx.font = c.isGold ? '26px "Segoe UI Emoji", sans-serif' : '22px "Segoe UI Emoji", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(c.isGold ? '🌟' : '🎲', 0, 1);
        ctx.restore();
      }
      if (s.cubeChainFx && s.cubeChainFx.pts.length > 0) {
        ctx.save();
        ctx.strokeStyle = '#ffd740';
        ctx.shadowColor = '#ffd740';
        ctx.shadowBlur = 24;
        ctx.lineWidth = 8;
        ctx.beginPath();
        const first = s.cubeChainFx.pts[0];
        ctx.moveTo(first.x * W, first.y * H);
        for (const pt of s.cubeChainFx.pts) ctx.lineTo(pt.x * W, pt.y * H);
        ctx.lineTo(s.villainX * W, s.villainY * H);
        ctx.stroke();
        ctx.restore();
      }
    }

    // stage5：弹跳大泡泡与追踪星星飞弹
    if (s.stageId === 'stage5') {
      for (const bb of s.bubbles) {
        const bx = bb.x * W;
        const by = bb.y * H;
        ctx.save();
        ctx.shadowColor = bb.isRainbow ? '#ffd740' : '#80d8ff';
        ctx.shadowBlur = bb.isRainbow ? 26 : 14;
        const g = ctx.createRadialGradient(bx - bb.r * 0.3, by - bb.r * 0.3, 4, bx, by, bb.r);
        if (bb.isRainbow) {
          g.addColorStop(0, '#ffffff');
          g.addColorStop(0.45, '#ff80ab');
          g.addColorStop(0.8, '#ffd740');
          g.addColorStop(1, '#00e5ff');
        } else {
          g.addColorStop(0, 'rgba(255,255,255,0.85)');
          g.addColorStop(0.7, 'rgba(128,216,255,0.35)');
          g.addColorStop(1, 'rgba(255,128,171,0.55)');
        }
        ctx.fillStyle = g;
        ctx.strokeStyle = bb.isRainbow ? '#fff59d' : '#e1f5fe';
        ctx.lineWidth = bb.isRainbow ? 3.5 : 2;
        ctx.beginPath();
        ctx.arc(bx, by, bb.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.font = bb.isRainbow ? '26px "Segoe UI Emoji", sans-serif' : '20px "Segoe UI Emoji", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(bb.isRainbow ? '🌈' : '🫧', bx, by + 1);
        ctx.restore();
      }
      for (const st of s.homingStars) {
        ctx.save();
        ctx.shadowColor = '#ffd740';
        ctx.shadowBlur = 18;
        ctx.font = '26px "Segoe UI Emoji", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('⭐', st.x * W, st.y * H);
        ctx.restore();
      }
    }

    // stage7：带可视化血条的钻石冰墙
    if (s.stageId === 'stage7' && s.iceWallHp > 0) {
      const wx = W * 0.61;
      const topY = H * 0.24;
      const wh = H * 0.54;
      const pct = Math.max(0, s.iceWallHp / s.iceWallMaxHp);
      ctx.save();
      ctx.fillStyle = `rgba(128, 222, 234, ${0.42 + pct * 0.34})`;
      ctx.strokeStyle = '#e0f7fa';
      ctx.lineWidth = 4;
      ctx.shadowColor = '#00e5ff';
      ctx.shadowBlur = 24;
      ctx.beginPath();
      ctx.roundRect(wx - 22, topY, 44, wh, 12);
      ctx.fill();
      ctx.stroke();
      // 冰墙血条
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(wx - 34, topY - 18, 68, 10);
      ctx.fillStyle = '#00e5ff';
      ctx.fillRect(wx - 33, topY - 17, 66 * pct, 8);
      ctx.font = '800 12px "Microsoft YaHei", sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.fillText(`💎 冰墙 ${Math.round(s.iceWallHp)}`, wx, topY - 24);
      ctx.restore();
    }
  }

  drawUltimateChoreography(ctx, W, H, heroX, heroY, vilX, vilY, tSec) {
    const s = this.state;
    const elapsed = Math.max(0, s.ultDuration - s.ultimateTimer);
    const p = Math.min(1, elapsed / s.ultDuration);
    const ut = s.activeUltType || 'cross_beam';

    // 暗幕聚焦气氛
    ctx.save();
    ctx.fillStyle = 'rgba(2, 6, 20, 0.36)';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    // 除双主角连携外，展示客串英雄高清立绘与召唤光柱
    if (ut !== 'duo_nova') {
      const colGrad = ctx.createLinearGradient(0, 0, 0, H);
      colGrad.addColorStop(0, `${s.ally.beamMain}88`);
      colGrad.addColorStop(0.5, `${s.ally.beamEdge}44`);
      colGrad.addColorStop(1, 'transparent');
      ctx.fillStyle = colGrad;
      ctx.fillRect(W * 0.03, 0, W * 0.25, H);

      if (this.allyImg && this.allyImg.complete && this.allyImg.naturalWidth > 0) {
        const allyH = Math.min(H * 0.54, 345);
        const allyW = allyH * (this.allyImg.naturalWidth / this.allyImg.naturalHeight);
        ctx.save();
        ctx.shadowColor = s.ally.beamMain;
        ctx.shadowBlur = 32;
        ctx.drawImage(this.allyImg, W * 0.03, H * 0.50 - allyH * 0.52 + Math.sin(tSec * 12) * 5, allyW, allyH);
        ctx.restore();
      }
    }

    // 1. 齐天大圣 · 如意金箍棒重砸 + 3 波金色震地光环
    if (ut === 'golden_staff') {
      const swingP = Math.min(1, elapsed / 0.9);
      const angle = swingP < 0.65 ? -1.35 + (swingP / 0.65) * 0.2 : -1.15 + ((swingP - 0.65) / 0.35) * 1.18;
      const pivotX = W * 0.20;
      const pivotY = H * 0.52;
      const staffLen = Math.min(W * 0.62, 740) * Math.min(1, 0.35 + elapsed * 1.4);
      ctx.save();
      ctx.translate(pivotX, pivotY);
      ctx.rotate(angle);
      ctx.shadowColor = '#ffd600';
      ctx.shadowBlur = 32;
      // 棒身（红中段 + 两端金箍）
      ctx.fillStyle = '#d50000';
      ctx.fillRect(0, -18, staffLen, 36);
      ctx.fillStyle = '#ffd600';
      ctx.fillRect(0, -24, staffLen * 0.16, 48);
      ctx.fillRect(staffLen * 0.80, -24, staffLen * 0.20, 48);
      ctx.strokeStyle = '#fffde7';
      ctx.lineWidth = 4;
      ctx.strokeRect(0, -18, staffLen, 36);
      ctx.restore();

      if (elapsed >= 0.82) {
        const waveAge = elapsed - 0.82;
        for (let k = 0; k < 3; k++) {
          const r = Math.max(0, (waveAge - k * 0.25) * 260);
          if (r > 10 && r < 420) {
            ctx.save();
            ctx.strokeStyle = k % 2 === 0 ? '#ffd600' : '#ff6d00';
            ctx.globalAlpha = Math.max(0, 1 - r / 420);
            ctx.lineWidth = 10;
            ctx.beginPath();
            ctx.arc(vilX, vilY, r, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }
        }
      }
      return;
    }

    // 2. 哪吒 · 风火轮 Z 字疾冲 + 动态混天绫火环缠绕 Boss
    if (ut === 'fire_wheels') {
      const zPts = [
        { x: W * 0.18, y: H * 0.24 },
        { x: W * 0.56, y: H * 0.22 },
        { x: W * 0.26, y: H * 0.72 },
        { x: vilX, y: vilY }
      ];
      ctx.save();
      ctx.lineCap = 'round';
      ctx.shadowColor = '#ff3d00';
      ctx.shadowBlur = 28;
      // 炽红混天绫翻飞波浪轨迹
      ctx.strokeStyle = '#ff1744';
      ctx.lineWidth = 24;
      ctx.beginPath();
      ctx.moveTo(zPts[0].x, zPts[0].y);
      const segLimit = Math.min(zPts.length - 1, elapsed * 2.4);
      for (let i = 1; i < zPts.length; i++) {
        if (segLimit >= i) {
          ctx.lineTo(zPts[i].x, zPts[i].y);
        } else if (segLimit > i - 1) {
          const f = segLimit - (i - 1);
          ctx.lineTo(zPts[i - 1].x + (zPts[i].x - zPts[i - 1].x) * f, zPts[i - 1].y + (zPts[i].y - zPts[i - 1].y) * f);
        }
      }
      ctx.stroke();
      ctx.strokeStyle = '#ffd600';
      ctx.lineWidth = 7;
      ctx.stroke();

      // 缠绕 Boss 的双层旋转火环
      for (let rIdx = 0; rIdx < 2; rIdx++) {
        ctx.save();
        ctx.translate(vilX, vilY);
        ctx.rotate(tSec * (rIdx === 0 ? 7 : -6));
        ctx.strokeStyle = rIdx === 0 ? '#ff5252' : '#ffd54f';
        ctx.lineWidth = 10;
        ctx.beginPath();
        ctx.ellipse(0, 0, 125 + rIdx * 24, 52, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
      return;
    }

    // 3. 烈焰双镖巨人 · 双半月回旋光镖沿“∞”字轨迹 4 次 X 字连斩（绝非直线激光！）
    if (ut === 'twin_slugger') {
      for (let bIdx = 0; bIdx < 2; bIdx++) {
        const ang = tSec * 7 + bIdx * Math.PI;
        const bx = W * 0.48 + Math.sin(ang) * W * 0.30;
        const by = H * 0.48 + Math.sin(ang * 2) * H * 0.24;
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(tSec * 22);
        ctx.shadowColor = bIdx === 0 ? '#00e5ff' : '#ff1744';
        ctx.shadowBlur = 26;
        ctx.strokeStyle = bIdx === 0 ? '#00e5ff' : '#ff5252';
        ctx.lineWidth = 14;
        ctx.beginPath();
        ctx.arc(0, 0, 38, -0.9, 1.35);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.restore();
      }
      // 连续闪烁的巨型 X 字刀光
      if (Math.sin(elapsed * 14) > 0.1) {
        ctx.save();
        ctx.translate(vilX, vilY);
        ctx.strokeStyle = '#e0f7fa';
        ctx.shadowColor = '#00e5ff';
        ctx.shadowBlur = 30;
        ctx.lineWidth = 12;
        ctx.beginPath();
        ctx.moveTo(-120, -100);
        ctx.lineTo(120, 100);
        ctx.moveTo(120, -100);
        ctx.lineTo(-120, 100);
        ctx.stroke();
        ctx.restore();
      }
      return;
    }

    // 4. 红蓝重卡战神 · 橙金能量月牙光斧 + 10 枚带曲线白烟尾迹的追踪微型导弹
    if (ut === 'axe_missiles') {
      const axeX = W * 0.20 + p * (W * 0.62);
      const axeY = H * 0.48;
      ctx.save();
      ctx.translate(axeX, axeY);
      ctx.shadowColor = '#ff9100';
      ctx.shadowBlur = 34;
      ctx.strokeStyle = '#ff9100';
      ctx.lineWidth = 22;
      ctx.beginPath();
      ctx.arc(-40, 0, 118, -0.95, 0.95);
      ctx.stroke();
      ctx.strokeStyle = '#fff9c4';
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.restore();

      for (const m of s.ultMissiles) {
        if (m.hit || elapsed < m.delay) continue;
        if (m.trail.length > 1) {
          ctx.save();
          ctx.strokeStyle = 'rgba(255,255,255,0.65)';
          ctx.lineWidth = 6;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(m.trail[0].x * W, m.trail[0].y * H);
          for (const tp of m.trail) ctx.lineTo(tp.x * W, tp.y * H);
          ctx.stroke();
          ctx.restore();
        }
        ctx.save();
        ctx.font = '24px "Segoe UI Emoji", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('🚀', m.x * W, m.y * H);
        ctx.restore();
      }
      return;
    }

    // 5. 重装机甲霸王龙 · 红色咆哮冲击波 + 8 颗斜坠燃烧陨石雨
    if (ut === 'plasma_meteors') {
      const roarR = Math.min(340, elapsed * 420);
      ctx.save();
      ctx.strokeStyle = '#ff1744';
      ctx.globalAlpha = Math.max(0, 1 - roarR / 360);
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.arc(W * 0.22, H * 0.44, roarR, -0.8, 0.8);
      ctx.stroke();
      ctx.restore();

      for (const mt of s.ultMeteors) {
        if (mt.hit || elapsed < mt.delay) continue;
        const mx = mt.x * W;
        const my = mt.y * H;
        ctx.save();
        ctx.strokeStyle = '#ff9100';
        ctx.lineWidth = mt.r * 0.9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(mx - 42, my - 72);
        ctx.lineTo(mx, my);
        ctx.stroke();
        ctx.fillStyle = '#fff59d';
        ctx.shadowColor = '#ff3d00';
        ctx.shadowBlur = 24;
        ctx.beginPath();
        ctx.arc(mx, my, mt.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      return;
    }

    // 6. 双主角连携技 duo_nova：蓝红双螺旋超频激光
    if (ut === 'duo_nova') {
      const sx = heroX + 30;
      const sy = heroY;
      ctx.save();
      ctx.lineCap = 'round';
      for (const col of ['#00e5ff', '#ff1744']) {
        const phase = col === '#00e5ff' ? 0 : Math.PI;
        ctx.strokeStyle = col;
        ctx.shadowColor = col;
        ctx.shadowBlur = 26;
        ctx.lineWidth = 18;
        ctx.beginPath();
        for (let i = 0; i <= 26; i++) {
          const f = i / 26;
          const x = sx + (vilX - sx) * f;
          const y = sy + (vilY - sy) * f + Math.sin(f * 14 - tSec * 22 + phase) * 36 * Math.sin(f * Math.PI);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.restore();
      return;
    }

    // 7. 星耀光之巨人 · 两段式演出（前 0.7s 胸前聚星光球蓄力，随后爆发十字星光束）
    const beamStartX = W * 0.21;
    const beamStartY = H * 0.46;
    if (elapsed < 0.7) {
      const chargeR = 16 + (elapsed / 0.7) * 58;
      ctx.save();
      const g = ctx.createRadialGradient(beamStartX, beamStartY, 4, beamStartX, beamStartY, chargeR);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.5, '#00e5ff');
      g.addColorStop(1, 'rgba(41,121,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(beamStartX, beamStartY, chargeR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }
    const pulse = 1 + 0.18 * Math.sin(tSec * 42);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.shadowColor = s.ally.beamMain;
    ctx.shadowBlur = 38;
    ctx.strokeStyle = s.ally.beamEdge;
    ctx.lineWidth = 76 * pulse;
    ctx.beginPath();
    ctx.moveTo(beamStartX, beamStartY);
    ctx.lineTo(vilX, vilY);
    ctx.stroke();
    ctx.strokeStyle = s.ally.beamMain;
    ctx.lineWidth = 44 * pulse;
    ctx.stroke();
    ctx.strokeStyle = s.ally.beamCore;
    ctx.lineWidth = 18 * pulse;
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(beamStartX - 32, beamStartY);
    ctx.lineTo(beamStartX + 32, beamStartY);
    ctx.moveTo(beamStartX, beamStartY - 44);
    ctx.lineTo(beamStartX, beamStartY + 44);
    ctx.stroke();
    ctx.restore();
  }

  syncHudDom() {
    const s = this.state;
    const tEl = document.getElementById('bm-timer-val');
    if (tEl) tEl.textContent = `${s.timeLeft.toFixed(1)}s`;

    const dEl = document.getElementById('bm-damage-val');
    if (dEl) dEl.textContent = `伤害 ${s.totalDamage}`;

    const hpEl = document.getElementById('bm-hp-fill');
    if (hpEl) {
      const pct = Math.max(0, Math.min(100, (s.villainHp / Math.max(1, s.villainMaxHp)) * 100));
      hpEl.style.width = `${pct}%`;
    }

    const rPct = Math.round(s.rage);
    const rFill = document.getElementById('bm-rage-fill');
    if (rFill) rFill.style.width = `${rPct}%`;
    const rTxt = document.getElementById('bm-rage-pct');
    if (rTxt) rTxt.textContent = `${rPct}%`;

    const ultBtn = document.getElementById('bm-btn-ult');
    const ultSub = document.getElementById('bm-ult-sub');
    if (ultBtn) {
      const ready = s.rage >= 100 && s.ultimateTimer <= 0;
      ultBtn.disabled = !ready;
      ultBtn.classList.toggle('ult-ready', ready);
      if (ultSub) ultSub.textContent = ready ? '点击召唤!!' : `${rPct}%`;
    }

    const shBtn = document.getElementById('bm-btn-shield');
    const shSub = document.getElementById('bm-shield-sub');
    if (shBtn) {
      const onCd = s.heroShieldCd > 0;
      shBtn.classList.toggle('is-cd', onCd);
      if (shSub) {
        shSub.textContent = s.heroShieldTimer > 0 ? '护盾开启!' : onCd ? `${s.heroShieldCd.toFixed(1)}s` : '反弹敌弹';
      }
    }

    const frAlert = document.getElementById('bm-freeze-alert');
    const frCount = document.getElementById('bm-freeze-count');
    if (frAlert) {
      frAlert.classList.toggle('hidden', s.frozenTapsLeft <= 0);
      if (frCount) frCount.textContent = String(s.frozenTapsLeft);
    }
    const laserSub = document.getElementById('bm-laser-sub');
    if (laserSub) {
      laserSub.textContent = s.frozenTapsLeft > 0 ? `快点破冰(${s.frozenTapsLeft})` : '猛点连发!';
    }
  }

  finishBattle() {
    if (!this.running) return;
    this.running = false;
    if (this.rafId) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    const s = this.state;
    const bonusEnergy = s.practiceMode
      ? 0
      : Math.min(90, Math.max(25, Math.round(s.totalDamage / 18) + s.reflects * 10 + s.ultimatesUsed * 15 + s.specialTriggers * 6));

    playSfx(ASSET_PATHS.sfx.ding, true);
    playVoice(
      ASSET_PATHS.voices.haleyGemVictory,
      'We did it, Haley! We won back the Power Gem and saved Metro City together!',
      'en-US',
      true
    );

    const modal = document.getElementById('bm-result-modal');
    if (modal) {
      modal.classList.remove('hidden');
      modal.innerHTML = `
        <div class="bm-result-card">
          <span class="zone-pill gold">🏆 SUPER HALEY × ROXY 并肩大捷！ · ${s.mech.tagCn}</span>
          <h2 class="bm-result-title">${s.villainName} 被彻底击飞！</h2>
          <div class="bm-stat-grid">
            <div class="bm-stat-box"><span>💥 总伤害</span><strong>${s.totalDamage}</strong></div>
            <div class="bm-stat-box"><span>🎯 激光命中</span><strong>${s.hits} 次</strong></div>
            <div class="bm-stat-box"><span>⚡ ${s.mech.summaryCn}</span><strong>${s.specialTriggers} 次</strong></div>
            <div class="bm-stat-box"><span>🛡️ 弹反 / 召唤</span><strong>${s.reflects} / ${s.ultimatesUsed}</strong></div>
          </div>
          <div class="bm-reward-pill">
            ${
              s.practiceMode
                ? `🎯 【${s.mech.cnName}】专属机制试玩完成！可在“英雄基地 → 反派激光监狱”继续体验其他 Boss！`
                : `⚡ 战斗嘉奖：获得 <strong>+${bonusEnergy} 太阳能量</strong>（可去“英雄基地”解锁新武器与机甲霸王龙！）`
            }
          </div>
          <button id="bm-btn-continue" type="button" class="tool-btn primary-fire-btn" style="width:100%;min-height:54px;font-size:1.08rem;">
            🚀 ${s.practiceMode ? '返回英雄基地' : '继续闯关，给下一次大招充能！'}
          </button>
        </div>
      `;

      document.getElementById('bm-btn-continue')?.addEventListener('click', () => {
        this.stop();
        if (this.onComplete) {
          this.onComplete({
            bonusEnergy,
            totalDamage: s.totalDamage,
            hits: s.hits,
            reflects: s.reflects,
            ultimatesUsed: s.ultimatesUsed,
            specialTriggers: s.specialTriggers,
            practiceMode: s.practiceMode
          });
        }
      });
    }
  }

  stop() {
    this.running = false;
    if (this.rafId) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.keyHandler) {
      window.removeEventListener('keydown', this.keyHandler);
      this.keyHandler = null;
    }
    if (this.resizeHandler) {
      window.removeEventListener('resize', this.resizeHandler);
      this.resizeHandler = null;
    }
    if (this.overlayEl) {
      this.overlayEl.classList.add('hidden');
      this.overlayEl.innerHTML = '';
    }
  }
}

function vilXSafe(W, vx) {
  return Math.max(0, Math.min(W, W * vx));
}
