// ============================================================================
// engine-battle-minigame.js — 20 秒全屏手操 Roxy 激战反派 + 召唤光之巨人/机甲霸王龙
// - 专为 11 寸平板横屏双指/单指手操设计（左侧拖动控制飞行，右侧三键连射/弹反/终极召唤）
// - 7 位反派各有专属弹幕视觉；4 种可升级激光武器；2 位 3D 客串英雄合体必杀技
// - 零死亡挫败设计：被擦中仅护盾闪烁，20 秒必胜结算，激励孩子迅速做对下一组题再次充能！
// ============================================================================

import { ASSET_PATHS } from './config.js?v=v24';
import { playSfx, playVoice } from './asset-manager.js?v=v24';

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
    id: 'ultra_nova',
    name: '光之巨人 · 星耀战士',
    enName: 'ULTRA NOVA',
    cost: 0,
    asset: 'assets/img/hero_ultra_light.webp',
    summonVoice: 'ultra_summon.mp3',
    ultTitle: 'ULTRA CROSS BEAM!!',
    ultCn: '斯派修姆十字星光束',
    desc: '来自星耀星云的红银光之巨人！双臂交叉发射横贯全屏的蓝白十字星光束！',
    beamMain: '#00e5ff',
    beamEdge: '#2979ff',
    beamCore: '#ffffff'
  },
  {
    id: 'mecha_rex',
    name: '重装机甲霸王龙',
    enName: 'MECHA REX',
    cost: 260,
    asset: 'assets/img/hero_mecha_rex.webp',
    summonVoice: 'mecha_summon.mp3',
    ultTitle: 'MECHA PLASMA ROAR!!',
    ultCn: '熔岩等离子龙息炮',
    desc: '大都会秘密研制的超重装机甲暴龙！张口蓄能喷出毁天灭地的金红等离子龙息炮！',
    beamMain: '#ff9100',
    beamEdge: '#ff1744',
    beamCore: '#fff9c4'
  }
];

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

    // 图像缓存
    this.imgCache = {};
    this.keyHandler = null;
    this.resizeHandler = null;
  }

  preloadImage(src) {
    if (!src) return null;
    if (this.imgCache[src]) return this.imgCache[src];
    const img = new Image();
    img.src = src;
    this.imgCache[src] = img;
    return img;
  }

  /**
   * 启动一场 20–30 秒全屏亲手操作「Super Haley + Roxy 双人并肩打反派」激战（真实吃满迷宫 4 件神装 Buff！）
   */
  start({ stageId = 'stage1', villainName = 'WEATHERMAN', villainSrc = 'assets/img/villain_weatherman.webp', bgSrc = 'assets/img/bg_zone_fog.webp', durationSec = 20, practiceMode = false, earnedGears = [] }) {
    if (!this.overlayEl) return;
    this.stop();

    const progress = this.getProgress ? this.getProgress() : {};
    const weapon = getWeaponById(progress.equippedWeapon || 'red_heat');
    const ally = getAllyById(progress.equippedAlly || 'ultra_nova');
    const projStyle = VILLAIN_PROJECTILE_STYLE[stageId] || VILLAIN_PROJECTILE_STYLE.stage1;

    const gearIds = new Set((earnedGears || []).map((g) => (typeof g === 'string' ? g : g.id)));
    const hasLaserGear = gearIds.has('gear_laser');
    const hasShieldGear = gearIds.has('gear_shield');
    const hasBeaconGear = gearIds.has('gear_beacon');
    const hasReactorGear = gearIds.has('gear_reactor');
    const finalDuration = !practiceMode && hasReactorGear ? Math.max(durationSec, 30) : durationSec;

    this.state = {
      stageId,
      villainName,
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
      // 坐标均以归一化比例 (0~1) 计算，自动完美适配任何平板/电脑分辨率
      heroY: 0.52,
      heroTargetY: 0.52,
      heroShieldTimer: 0,
      heroShieldCd: 0,
      heroHitFlash: 0,
      villainY: 0.45,
      villainDir: 1,
      villainHitFlash: 0,
      villainHp: 1000,
      villainMaxHp: 1000,
      fireCooldown: 0,
      enemyFireTimer: 0.9,
      rage: hasBeaconGear ? 90 : 35, // 拿了召唤信标开局直接 90% 怒气，秒招光之巨人！
      ultimateTimer: 0, // >0 时处于 3.1s 三英雄合体必杀无敌演出
      screenShake: 0,
      // 实体数组
      heroBeams: [],
      enemyShots: [],
      reflectedShots: [],
      particles: [],
      popups: [],
      // 战绩统计
      totalDamage: 0,
      hits: 0,
      reflects: 0,
      ultimatesUsed: 0,
      combo: 0,
      maxCombo: 0,
      dragging: false
    };

    // 预加载 5 张高清精灵图（新增 3D Super Haley 飞行姿态！）
    this.haleyImg = this.preloadImage('assets/img/hero_haley_fly.webp');
    this.heroImg = this.preloadImage('assets/img/rg_idle.webp');
    this.villainImg = this.preloadImage(villainSrc);
    this.allyImg = this.preloadImage(ally.asset);
    this.bgImg = this.preloadImage(bgSrc);

    // 必须先显示全屏容器再初始化 Canvas 尺寸，否则 hidden 状态下 getBoundingClientRect() 返回 0x0 导致整场黑屏条纹！
    this.overlayEl.classList.remove('hidden');
    this.renderShell();
    this.resizeCanvas();

    playSfx(ASSET_PATHS.sfx.alarm, true);
    playVoice(ASSET_PATHS.voices.rgMinigameGo, "Energy full! Take control! Let's blast the villain together!", 'en-US', true);

    this.running = true;
    this.lastTs = performance.now();
    this.loop(this.lastTs);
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
            <span class="bm-timer-label">${s.practiceMode ? '训练试射' : s.hasReactorGear ? '满装决战' : '双人激战'}</span>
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

          <button id="bm-btn-skip" type="button" class="tool-btn clear-btn bm-skip-btn">⏭ 结束</button>
        </header>

        <!-- 左侧隐形触控飞行指示 -->
        <div class="bm-move-hint" id="bm-move-hint">
          <span>👆 上下滑动操控 Super Haley &amp; Roxy 并肩飞行躲避弹幕！</span>
        </div>

        <!-- 终极合体大招震撼横幅 -->
        <div id="bm-ult-banner" class="bm-ult-banner hidden">
          <div class="bm-ult-en">HALEY × ROXY × ${s.ally.enName}!!</div>
          <div class="bm-ult-cn">✨ 三英雄终极合体 · ${s.ally.ultCn}！</div>
        </div>

        <!-- 底部怒气充能条 -->
        <div class="bm-rage-bar-wrap">
          <div class="bm-rage-label">
            <span>🌟 召唤能量（${s.ally.name}）</span>
            <strong id="bm-rage-pct">${Math.round(s.rage)}%</strong>
          </div>
          <div class="bm-rage-track">
            <div id="bm-rage-fill" class="bm-rage-fill" style="width:${s.rage}%;"></div>
          </div>
        </div>

        <!-- 右侧中部三大触控战斗按钮（完美避开右下角防误触区，平板右手大拇指自然按压） -->
        <div class="bm-action-dock">
          <button id="bm-btn-ult" type="button" class="bm-skill-btn bm-skill-ult" disabled>
            <span class="bm-skill-ico">${s.ally.id === 'mecha_rex' ? '🦖' : '✨'}</span>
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
            <span class="bm-skill-sub">猛点连发!</span>
          </button>
        </div>

        <!-- 结算战绩浮层 -->
        <div id="bm-result-modal" class="bm-result-modal hidden"></div>
      </div>
    `;

    this.canvas = document.getElementById('bm-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.resizeCanvas();

    this.resizeHandler = () => this.resizeCanvas();
    window.addEventListener('resize', this.resizeHandler);

    // 绑定左侧拖动飞行（同时支持触控与鼠标）
    const updateHeroTargetFromEvent = (e) => {
      if (!this.canvas || !this.running) return;
      const rect = this.canvas.getBoundingClientRect();
      const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
      // 仅左侧 68% 区域控制飞行，避免和右侧大招键冲突
      if (relX > 0.68 && !this.state.dragging) return;
      const relY = (e.clientY - rect.top) / Math.max(1, rect.height);
      this.state.heroTargetY = Math.max(0.18, Math.min(0.80, relY));
      document.getElementById('bm-move-hint')?.classList.add('fade-out');
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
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

    // 右侧三键绑定（pointerdown 零延迟触发，非常适合平板狂点连射！）
    const laserBtn = document.getElementById('bm-btn-laser');
    const shieldBtn = document.getElementById('bm-btn-shield');
    const ultBtn = document.getElementById('bm-btn-ult');

    laserBtn?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.triggerLaserFire();
    });
    shieldBtn?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.triggerShield();
    });
    ultBtn?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.triggerUltimate();
    });

    document.getElementById('bm-btn-skip')?.addEventListener('click', () => {
      this.finishBattle();
    });

    // 电脑端键盘兼容（方便家长电脑试玩）
    this.keyHandler = (e) => {
      if (!this.running) return;
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        this.state.heroTargetY = Math.max(0.18, this.state.heroTargetY - 0.12);
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        this.state.heroTargetY = Math.min(0.80, this.state.heroTargetY + 0.12);
      } else if (e.key === ' ' || e.key === 'j' || e.key === 'J') {
        e.preventDefault();
        this.triggerLaserFire();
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

  triggerLaserFire() {
    const s = this.state;
    if (!this.running || s.fireCooldown > 0) return;
    s.fireCooldown = s.hasLaserGear ? 0.10 : 0.13;
    playSfx(ASSET_PATHS.sfx.laser, true);

    const w = s.weapon;
    const dmgBoost = s.hasLaserGear ? 1.4 : 1.0;
    const boostedWeapon = s.hasLaserGear
      ? { ...w, beamWidth: w.beamWidth + 4, damage: Math.round(w.damage * dmgBoost) }
      : w;

    // 1. Super Haley 蓝色能量拳炮（上方主火力）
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
    // 2. Roxy 双眼热射线（下方并肩齐射！）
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
    playSfx(ASSET_PATHS.sfx.shield, true);
    this.addPopup(
      0.22 * this.viewW,
      (s.heroY - 0.14) * this.viewH,
      s.hasShieldGear ? 'SUPER SHIELD MATRIX!' : 'SHIELD UP!',
      '#40c4ff'
    );
  }

  triggerUltimate() {
    const s = this.state;
    if (!this.running || s.rage < 100 || s.ultimateTimer > 0) return;
    s.rage = 0;
    s.ultimateTimer = 3.2;
    s.ultimatesUsed += 1;
    s.screenShake = 1.0;

    playSfx(ASSET_PATHS.sfx.ultimate, true);
    playVoice(ASSET_PATHS.voices.haleyUltTogether, 'Ready, Haley? Together with our giant hero — maximum power, fire!', 'en-US', true);

    // 清空场上所有敌方弹幕并转为金色爆炸火花
    for (const shot of s.enemyShots) {
      this.spawnParticles(shot.x * this.viewW, shot.y * this.viewH, '#ffd740', 10);
    }
    s.enemyShots = [];

    // 巨额三英雄合体必杀伤害
    const ultDmg = s.hasReactorGear ? 300 : 220;
    this.dealBossDamage(ultDmg, true);
    this.addPopup(0.60 * this.viewW, 0.28 * this.viewH, `HALEY × ${s.ally.ultTitle}`, '#ffd740', 1.45);

    const banner = document.getElementById('bm-ult-banner');
    if (banner) {
      banner.classList.remove('hidden');
      window.setTimeout(() => banner.classList.add('hidden'), 2700);
    }
  }

  dealBossDamage(dmg, isCrit = false) {
    const s = this.state;
    s.totalDamage += dmg;
    s.villainHp = Math.max(0, s.villainHp - dmg);
    s.villainHitFlash = 0.24;
    s.screenShake = Math.max(s.screenShake, isCrit ? 0.75 : 0.32);

    // 如果打空血条，触发狂喜“OVERKILL!”并立刻刷新满血 Boss 继续爽打！
    if (s.villainHp <= 0) {
      s.villainMaxHp += 400;
      s.villainHp = s.villainMaxHp;
      playSfx(ASSET_PATHS.sfx.ding, true);
      this.addPopup(0.70 * this.viewW, 0.25 * this.viewH, 'BOSS BROKEN!! +BONUS!', '#00e676', 1.4);
      this.spawnParticles(0.75 * this.viewW, s.villainY * this.viewH, '#ffd740', 26);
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
      life: 0.9,
      maxLife: 0.9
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

  update(dt) {
    const s = this.state;
    s.timeLeft = Math.max(0, s.timeLeft - dt);
    s.fireCooldown = Math.max(0, s.fireCooldown - dt);
    s.heroShieldTimer = Math.max(0, s.heroShieldTimer - dt);
    s.heroShieldCd = Math.max(0, s.heroShieldCd - dt);
    s.heroHitFlash = Math.max(0, s.heroHitFlash - dt);
    s.villainHitFlash = Math.max(0, s.villainHitFlash - dt);
    s.screenShake = Math.max(0, s.screenShake - dt * 2.4);

    // 主角丝滑跟随手指目标高度
    s.heroY += (s.heroTargetY - s.heroY) * Math.min(1, dt * 15);

    // 反派上下巡航（大招轰炸期间僵直震颤）
    if (s.ultimateTimer > 0) {
      s.ultimateTimer = Math.max(0, s.ultimateTimer - dt);
      s.villainHitFlash = 0.2;
      s.screenShake = Math.max(s.screenShake, 0.45);
      if (Math.random() < 0.65) {
        this.spawnParticles(
          0.74 * this.viewW + (Math.random() - 0.5) * 90,
          s.villainY * this.viewH + (Math.random() - 0.5) * 90,
          s.ally.beamMain,
          4
        );
      }
    } else {
      s.villainY += s.villainDir * 0.24 * dt;
      if (s.villainY > 0.72) {
        s.villainY = 0.72;
        s.villainDir = -1;
      } else if (s.villainY < 0.22) {
        s.villainY = 0.22;
        s.villainDir = 1;
      }

      // 反派发射专属弹幕
      s.enemyFireTimer -= dt;
      if (s.enemyFireTimer <= 0) {
        s.enemyFireTimer = 0.92 + Math.random() * 0.45;
        const aimBias = (s.heroY - s.villainY) * 0.35;
        s.enemyShots.push({
          x: 0.70,
          y: s.villainY,
          vx: -(0.38 + Math.random() * 0.14),
          vy: aimBias,
          rot: 0
        });
      }
    }

    // 更新主角激光束
    const nextBeams = [];
    for (const b of s.heroBeams) {
      b.x += b.vx * dt;
      let hit = false;

      // 先检测是否打爆敌方弹幕（拦截加分！）
      for (let i = s.enemyShots.length - 1; i >= 0; i--) {
        const es = s.enemyShots[i];
        if (Math.abs(b.x - es.x) < 0.065 && Math.abs(b.y - es.y) < 0.08) {
          s.enemyShots.splice(i, 1);
          s.hits += 1;
          s.combo += 1;
          s.maxCombo = Math.max(s.maxCombo, s.combo);
          s.rage = Math.min(100, s.rage + 9);
          this.spawnParticles(es.x * this.viewW, es.y * this.viewH, s.projStyle.glow, 12);
          this.addPopup(es.x * this.viewW, es.y * this.viewH - 12, 'SHOT DOWN! +9⚡', '#80d8ff', 0.92);
          hit = true;
          break;
        }
      }

      // 再检测是否命中反派本体
      if (!hit && b.x >= 0.67 && b.x <= 0.85 && Math.abs(b.y - s.villainY) < 0.19) {
        hit = true;
        s.hits += 1;
        s.combo += 1;
        s.maxCombo = Math.max(s.maxCombo, s.combo);
        const crit = s.combo > 0 && s.combo % 5 === 0;
        const dmg = crit ? Math.round(b.damage * 1.8) : b.damage;
        s.rage = Math.min(100, s.rage + (b.weapon.rainbow ? 10 : 7.5));
        this.dealBossDamage(dmg, crit);
        this.spawnParticles(0.73 * this.viewW, b.y * this.viewH, b.weapon.midColor, crit ? 16 : 9);
        const words = crit ? ['SUPER CRIT!', 'MEGA ZAP!', 'BOOM!!'] : ['ZAP!', 'POW!', 'HIT!'];
        this.addPopup(
          0.71 * this.viewW + (Math.random() - 0.5) * 40,
          b.y * this.viewH - 18,
          `${words[Math.floor(Math.random() * words.length)]} -${dmg}`,
          crit ? '#ffd740' : '#ff8a80',
          crit ? 1.25 : 0.95
        );
      }

      if (!hit && b.x < 0.98) {
        nextBeams.push(b);
      }
    }
    s.heroBeams = nextBeams;

    // 更新反派弹幕（检测护盾完美弹反 & 主角擦碰）
    const nextEnemyShots = [];
    for (const es of s.enemyShots) {
      es.x += es.vx * dt;
      es.y += es.vy * dt;
      es.rot += dt * 7;

      const nearHero = Math.abs(es.x - 0.18) < 0.085 && Math.abs(es.y - s.heroY) < 0.14;
      if (nearHero) {
        if (s.heroShieldTimer > 0) {
          // 完美护盾弹反！加倍速度砸回反派
          s.reflects += 1;
          s.combo += 2;
          s.maxCombo = Math.max(s.maxCombo, s.combo);
          s.rage = Math.min(100, s.rage + 24);
          playSfx(ASSET_PATHS.sfx.shield, true);
          s.reflectedShots.push({
            x: es.x + 0.03,
            y: es.y,
            vx: 1.15,
            vy: (s.villainY - es.y) * 1.6
          });
          this.spawnParticles(0.22 * this.viewW, es.y * this.viewH, '#00e5ff', 16);
          this.addPopup(0.24 * this.viewW, (es.y - 0.06) * this.viewH, 'PERFECT REFLECT! +24⚡', '#00e5ff', 1.2);
          continue;
        } else {
          // 零死亡温和擦碰：护盾闪一下，不扣血不失败
          s.heroHitFlash = 0.35;
          s.combo = 0;
          playSfx(ASSET_PATHS.sfx.bounce, true);
          this.spawnParticles(0.18 * this.viewW, s.heroY * this.viewH, '#ff80ab', 10);
          this.addPopup(0.20 * this.viewW, (s.heroY - 0.1) * this.viewH, 'DODGE!', '#ffab40', 0.9);
          continue;
        }
      }

      if (es.x > 0.02 && es.y > 0.06 && es.y < 0.94) {
        nextEnemyShots.push(es);
      }
    }
    s.enemyShots = nextEnemyShots;

    // 更新反弹回反派的超级弹幕
    const nextReflected = [];
    for (const rs of s.reflectedShots) {
      rs.x += rs.vx * dt;
      rs.y += rs.vy * dt;
      if (rs.x >= 0.67 && rs.x <= 0.85 && Math.abs(rs.y - s.villainY) < 0.22) {
        const refDmg = s.hasShieldGear ? 150 : 75;
        this.dealBossDamage(refDmg, true);
        playSfx(ASSET_PATHS.sfx.ding, true);
        this.spawnParticles(0.73 * this.viewW, rs.y * this.viewH, '#00e5ff', 22);
        this.addPopup(0.68 * this.viewW, rs.y * this.viewH - 20, `COUNTER SMASH!! -${refDmg}`, '#00e5ff', 1.35);
      } else if (rs.x < 0.96) {
        nextReflected.push(rs);
      }
    }
    s.reflectedShots = nextReflected;

    // 更新火花粒子与飘字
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
    // 屏幕震动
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

    // 速度线 / 星空粒子营造飞行感
    ctx.save();
    ctx.strokeStyle = s.ultimateTimer > 0 ? 'rgba(0,229,255,0.45)' : 'rgba(130,177,255,0.18)';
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

    // 2. 终极必杀期间：召唤客串 3D 英雄（光之巨人 / 机甲霸王龙）+ 横贯全屏超级光束！
    const heroX = W * 0.17;
    const heroY = H * s.heroY;
    const vilX = W * 0.76;
    const vilY = H * s.villainY;

    if (s.ultimateTimer > 0) {
      // 星空召唤光柱
      const colGrad = ctx.createLinearGradient(0, 0, 0, H);
      colGrad.addColorStop(0, `${s.ally.beamMain}88`);
      colGrad.addColorStop(0.5, `${s.ally.beamEdge}44`);
      colGrad.addColorStop(1, 'transparent');
      ctx.fillStyle = colGrad;
      ctx.fillRect(W * 0.04, 0, W * 0.24, H);

      // 客串英雄炫酷悬停在 Roxy 左后方
      if (this.allyImg && this.allyImg.complete && this.allyImg.naturalWidth > 0) {
        const allyH = Math.min(H * 0.56, 360);
        const allyW = allyH * (this.allyImg.naturalWidth / this.allyImg.naturalHeight);
        const ax = W * 0.03;
        const ay = H * 0.50 - allyH * 0.52 + Math.sin(tSec * 12) * 5;
        ctx.save();
        ctx.shadowColor = s.ally.beamMain;
        ctx.shadowBlur = 32;
        ctx.drawImage(this.allyImg, ax, ay, allyW, allyH);
        ctx.restore();
      }

      // 横贯全屏的超级十字光线 / 熔岩龙息炮！
      const beamStartX = W * 0.21;
      const beamStartY = H * 0.46;
      const pulse = 1 + 0.18 * Math.sin(tSec * 42);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.shadowColor = s.ally.beamMain;
      ctx.shadowBlur = 38;
      // 外层光晕
      ctx.strokeStyle = s.ally.beamEdge;
      ctx.lineWidth = 76 * pulse;
      ctx.beginPath();
      ctx.moveTo(beamStartX, beamStartY);
      ctx.lineTo(vilX, vilY);
      ctx.stroke();
      // 中层主光束
      ctx.strokeStyle = s.ally.beamMain;
      ctx.lineWidth = 44 * pulse;
      ctx.beginPath();
      ctx.moveTo(beamStartX, beamStartY);
      ctx.lineTo(vilX, vilY);
      ctx.stroke();
      // 核心炽白光柱
      ctx.strokeStyle = s.ally.beamCore;
      ctx.lineWidth = 18 * pulse;
      ctx.beginPath();
      ctx.moveTo(beamStartX, beamStartY);
      ctx.lineTo(vilX, vilY);
      ctx.stroke();

      // 光之巨人专属：十字星光爆裂纹
      if (s.ally.id === 'ultra_nova') {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(beamStartX - 28, beamStartY);
        ctx.lineTo(beamStartX + 28, beamStartY);
        ctx.moveTo(beamStartX, beamStartY - 38);
        ctx.lineTo(beamStartX, beamStartY + 38);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. 双主角编队：Super Haley 领衔冲锋 + Roxy 紧随护航 + 联合能量护盾！
    ctx.save();
    // 3A. Rocket Girl（左下方错落护航，不与 Super Haley 重叠）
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

    // 3B. Super Haley（正前方领衔冲锋！）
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

    // 蓝光双人联合能量弹反护盾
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
    ctx.restore();

    // 4. 反派 Boss 立绘
    if (this.villainImg && this.villainImg.complete && this.villainImg.naturalWidth > 0) {
      const vh = Math.min(H * 0.36, 235);
      const vw = vh * (this.villainImg.naturalWidth / this.villainImg.naturalHeight);
      ctx.save();
      const jitterX = s.villainHitFlash > 0 ? (Math.random() - 0.5) * 16 : 0;
      ctx.translate(vilX + jitterX, vilY + Math.sin(tSec * 4) * 6);
      ctx.shadowColor = s.villainHitFlash > 0 ? '#ff1744' : '#ff4081';
      ctx.shadowBlur = s.villainHitFlash > 0 ? 34 : 18;
      if (s.villainHitFlash > 0) {
        ctx.filter = 'brightness(1.45) saturate(1.4)';
      }
      ctx.drawImage(this.villainImg, -vw / 2, -vh / 2, vw, vh);
      ctx.restore();
    }

    // 5. 绘制主角双束热射线激光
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
        if (w.lightning) {
          ctx.lineTo(bx - len * 0.5, by + dy + (Math.random() - 0.5) * 14);
        }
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

    // 6. 绘制反派弹幕 & 弹反超级球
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

    // 7. 粒子 & 美漫拟声飘字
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
      ctx.font = `900 ${Math.round(22 * pop.scale)}px "Arial Black", "Microsoft YaHei", sans-serif`;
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
      : Math.min(90, Math.max(25, Math.round(s.totalDamage / 18) + s.reflects * 10 + s.ultimatesUsed * 15));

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
          <span class="zone-pill gold">🏆 SUPER HALEY × ROXY 并肩大捷！</span>
          <h2 class="bm-result-title">${s.villainName} 被彻底击飞！</h2>
          <div class="bm-stat-grid">
            <div class="bm-stat-box"><span>💥 总伤害</span><strong>${s.totalDamage}</strong></div>
            <div class="bm-stat-box"><span>🎯 激光命中</span><strong>${s.hits} 次</strong></div>
            <div class="bm-stat-box"><span>🛡️ 护盾弹反</span><strong>${s.reflects} 次</strong></div>
            <div class="bm-stat-box"><span>🌟 召唤必杀</span><strong>${s.ultimatesUsed} 次</strong></div>
          </div>
          <div class="bm-reward-pill">
            ${
              s.practiceMode
                ? '🎯 武器试射训练完成！回关卡答对 5 题即可开启正式激战赢能量！'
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
