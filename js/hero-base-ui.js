// ============================================================================
// hero-base-ui.js — 男孩专属「超英战斗基地」
// - 标签 1：🌟 客串助战英雄（光之巨人 · 星耀战士 / 重装机甲霸王龙 解锁与出战切换）
// - 标签 2：🔫 超级激光武器库（做题激光 + 手操小游戏主武器同步升级特效）
// - 标签 3：🔒 7 大反派激光监狱图鉴（通关抓捕解锁搞笑弱点档案）
// ============================================================================

import { ASSET_PATHS } from './config.js?v=v28';
import { CURRICULUM_STAGES } from './curriculum-stages.js?v=v28';
import { WEAPON_CATALOG, ALLY_CATALOG } from './engine-battle-minigame.js?v=v28';
import { playSfx, playVoice } from './asset-manager.js?v=v28';

const VILLAIN_PROFILES = {
  stage1: {
    cnName: '暴风天气怪',
    power: '★★★★☆',
    skill: '雷云闪电球 · Thunder Cloud',
    weakness: 'Afraid of bright sunny days!（最怕大晴天和按时起床的时钟！）',
    img: 'assets/img/villain_weatherman.webp'
  },
  stage2: {
    cnName: '怪盗骨头博士',
    power: '★★★★☆',
    skill: '荧光回旋骨 · Dino Boomerang',
    weakness: 'Forgets where he hid his own dinosaur bones!（总忘把恐龙骨头藏哪儿了！）',
    img: 'assets/img/villain_bonnie.webp'
  },
  stage3: {
    cnName: '奇异博士奥德',
    power: '★★★★★',
    skill: '怪奇数字魔方 · Odd Cubes',
    weakness: 'Gets dizzy whenever he hears a multiplication table!（一听乘法口诀就头晕！）',
    img: 'assets/img/villain_drodd.webp'
  },
  stage4: {
    cnName: '雷霆飞鹰',
    power: '★★★★★',
    skill: '音爆铁羽镖 · Sonic Feathers',
    weakness: 'Cannot fly straight when someone counts directions right!（碰到辨别方向高手就会飞歪！）',
    img: 'assets/img/villain_thunderhawk.webp'
  },
  stage5: {
    cnName: '泡泡捣蛋鬼',
    power: '★★★★☆',
    skill: '巨型陷阱泡泡 · Mega Bubbles',
    weakness: 'Allergic to neat and sorted shelves!（看到分好类的东西就会打喷嚏！）',
    img: 'assets/img/villain_bubbles.webp'
  },
  stage6: {
    cnName: '克隆教授迪托',
    power: '★★★★★',
    skill: '幻影分身波 · Mirror Clones',
    weakness: 'His clones argue about who is the real boss!（分身太多经常自己吵起来！）',
    img: 'assets/img/villain_ditto.webp'
  },
  stage7: {
    cnName: '冰霜怪人弗雷迪',
    power: '★★★★★',
    skill: '极寒冰锥弹 · Frost Spikes',
    weakness: 'Melts instantly when Rocket Girl fires Heat Vision!（最怕火箭女孩的双眼热射线！）',
    img: 'assets/img/villain_fog.webp'
  }
};

export class HeroBaseModal {
  constructor({ modalEl, getProgress, saveProgressAndSync, onPracticeLaunch, onToast }) {
    this.modalEl = modalEl;
    this.getProgress = getProgress;
    this.saveProgressAndSync = saveProgressAndSync;
    this.onPracticeLaunch = onPracticeLaunch;
    this.onToast = onToast;
    this.activeTab = 'allies';
  }

  ensureProgressFields(prog) {
    if (!Array.isArray(prog.unlockedWeapons) || prog.unlockedWeapons.length === 0) {
      prog.unlockedWeapons = ['red_heat'];
    }
    if (!prog.equippedWeapon) prog.equippedWeapon = 'red_heat';
    if (!Array.isArray(prog.unlockedAllies) || prog.unlockedAllies.length === 0) {
      prog.unlockedAllies = ['ultra_nova'];
    }
    if (!prog.equippedAlly) prog.equippedAlly = 'ultra_nova';
    return prog;
  }

  open(tab = 'allies') {
    this.activeTab = tab;
    this.render();
    this.modalEl?.classList.remove('hidden');
  }

  close() {
    this.modalEl?.classList.add('hidden');
  }

  render() {
    if (!this.modalEl) return;
    const prog = this.ensureProgressFields(this.getProgress());
    const clearedSet = new Set(prog.clearedZones || []);
    const energy = prog.energy || 0;

    this.modalEl.innerHTML = `
      <div class="hero-base-card">
        <div class="hb-header">
          <div>
            <span class="zone-pill gold">⚔️ 大都会超英秘密基地</span>
            <h2 class="hb-title">武器研发室 · 客串英雄召唤 · 反派激光监狱</h2>
          </div>
          <div class="hb-header-right">
            <div class="hb-energy-badge">⚡ 现有能量：<strong>${energy}</strong></div>
            <button id="btn-hb-practice" type="button" class="tool-btn primary-fire-btn">🎯 10秒武器试射训练</button>
            <button id="btn-hb-close" type="button" class="tool-btn clear-btn">✕ 关闭</button>
          </div>
        </div>

        <nav class="hb-tabs">
          <button type="button" class="hb-tab ${this.activeTab === 'allies' ? 'active' : ''}" data-hb-tab="allies">
            🌟 客串助战英雄 (${prog.unlockedAllies.length}/${ALLY_CATALOG.length})
          </button>
          <button type="button" class="hb-tab ${this.activeTab === 'weapons' ? 'active' : ''}" data-hb-tab="weapons">
            🔫 超级激光武器 (${prog.unlockedWeapons.length}/${WEAPON_CATALOG.length})
          </button>
          <button type="button" class="hb-tab ${this.activeTab === 'prison' ? 'active' : ''}" data-hb-tab="prison">
            🔒 反派激光监狱 (${clearedSet.size}/${CURRICULUM_STAGES.length})
          </button>
        </nav>

        <div id="hb-body" class="hb-body">
          ${this.activeTab === 'allies' ? this.renderAlliesHtml(prog) : ''}
          ${this.activeTab === 'weapons' ? this.renderWeaponsHtml(prog) : ''}
          ${this.activeTab === 'prison' ? this.renderPrisonHtml(clearedSet) : ''}
        </div>
      </div>
    `;

    this.bindEvents();
  }

  renderAlliesHtml(prog) {
    const energy = prog.energy || 0;
    const blindBoxOn = prog.allyBlindBox !== false;
    return `
      <div class="hb-blindbox-row" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;padding:10px 14px;border-radius:12px;background:rgba(0,176,255,0.14);border:1.5px solid rgba(128,216,255,0.4);margin-bottom:12px;">
        <span style="font-size:0.86rem;color:#e1f5fe;">
          <strong>🎲 随机超英盲盒轮换：</strong>每场激战限 1 次王牌召唤，自动轮换不重样！通关夺宝石还可<strong>免费解锁</strong>新英雄！
        </span>
        <button id="btn-hb-blindbox" type="button" class="tool-btn ${blindBoxOn ? 'primary-fire-btn' : 'clear-btn'}" style="min-height:38px;padding:5px 14px;font-size:0.84rem;">
          ${blindBoxOn ? '🎲 盲盒轮换：开' : '🎯 固定指定：开'}
        </button>
      </div>
      <div class="hb-grid-2">
        ${ALLY_CATALOG.map((ally) => {
          const unlocked = prog.unlockedAllies.includes(ally.id);
          const equipped = prog.equippedAlly === ally.id;
          const canBuy = energy >= ally.cost;
          const unlockTip = ally.unlockClearedCount > 0 ? `打通 ${ally.unlockClearedCount} 关免费送` : '初始免费';
          return `
            <div class="hb-item-card ${equipped ? 'equipped' : ''}">
              <div class="hb-sprite-stage" style="background:radial-gradient(circle at 50% 60%, ${ally.beamMain}33, rgba(7,15,40,0.92));">
                <img src="${ally.asset}" alt="${ally.name}" class="hb-ally-img ${unlocked ? '' : 'locked-silhouette'}" />
                ${equipped ? '<span class="hb-equipped-tag">✅ 指定出战中</span>' : ''}
              </div>
              <div class="hb-item-info">
                <div class="hb-item-head">
                  <h3>${ally.icon || '🌟'} ${ally.name}</h3>
                  <span class="zone-pill">${unlockTip}</span>
                </div>
                <div class="hb-ult-line">⚡ 专属大招：<strong>${ally.ultCn}</strong></div>
                <p class="hb-item-desc">${ally.desc}</p>
                <div class="hb-item-actions" style="display:flex;gap:8px;">
                  ${
                    unlocked
                      ? `
                        <button type="button" class="tool-btn ${equipped ? '' : 'primary-fire-btn'}" data-equip-ally="${ally.id}" style="flex:1;" ${equipped ? 'disabled' : ''}>
                          ${equipped ? '🌟 已设为主力' : '🚀 设为指定搭档'}
                        </button>
                        <button type="button" class="tool-btn hb-boss-trial-btn" data-preview-ally="${ally.id}" style="flex:1;">
                          🎬 满怒试放大招
                        </button>
                      `
                      : `<button type="button" class="tool-btn ${canBuy ? 'primary-fire-btn' : ''}" data-buy-ally="${ally.id}" ${canBuy ? '' : 'disabled'} style="width:100%;">
                          ${canBuy ? `⚡ 花 ${ally.cost} 能量提前解锁` : `🔒 ${unlockTip}（或攒 ${ally.cost - energy} 能量）`}
                        </button>`
                  }
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  renderWeaponsHtml(prog) {
    const energy = prog.energy || 0;
    return `
      <p class="hb-intro">装备更强的激光武器后，不仅在「20秒手操激战」中威力大增，<strong>平时每答对 1 题时 Roxy 的双眼激光也会同步变炫酷！</strong></p>
      <div class="hb-grid-2">
        ${WEAPON_CATALOG.map((w) => {
          const unlocked = prog.unlockedWeapons.includes(w.id);
          const equipped = prog.equippedWeapon === w.id;
          const canBuy = energy >= w.cost;
          const beamStyle = w.rainbow
            ? 'background:linear-gradient(90deg,#ff1744,#ffd740,#00e676,#00e5ff,#d500f9);box-shadow:0 0 18px #00e5ff;'
            : `background:linear-gradient(90deg,${w.outerColor},${w.midColor},${w.coreColor});box-shadow:0 0 16px ${w.outerColor};`;
          return `
            <div class="hb-item-card ${equipped ? 'equipped' : ''}">
              <div class="hb-weapon-preview">
                <div class="hb-beam-bar" style="height:${Math.min(18, w.beamWidth)}px;${beamStyle}"></div>
                <span class="hb-dmg-chip">💥 攻击力 ${w.damage}</span>
              </div>
              <div class="hb-item-info">
                <div class="hb-item-head">
                  <h3>${w.name}</h3>
                  <span class="zone-pill gold">${w.enName}</span>
                </div>
                <p class="hb-item-desc">${w.desc}</p>
                <div class="hb-item-actions">
                  ${
                    unlocked
                      ? equipped
                        ? `<button type="button" class="tool-btn" disabled style="width:100%;opacity:0.85;">✅ 当前已装备</button>`
                        : `<button type="button" class="tool-btn primary-fire-btn" data-equip-weapon="${w.id}" style="width:100%;">⚡ 立即装备该武器</button>`
                      : `<button type="button" class="tool-btn ${canBuy ? 'primary-fire-btn' : ''}" data-buy-weapon="${w.id}" ${canBuy ? '' : 'disabled'} style="width:100%;">
                          ${canBuy ? `⚡ 花费 ${w.cost} 能量解锁装备！` : `🔒 需要 ${w.cost} 能量（还差 ${w.cost - energy}）`}
                        </button>`
                  }
                </div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  renderPrisonHtml(clearedSet) {
    return `
      <p class="hb-intro">每打通一关，就会把该城区的 3D 大反派关进大都会超级激光牢笼！集齐全部 7 位反派成为大都会传奇队长！</p>
      <div class="hb-prison-grid">
        ${CURRICULUM_STAGES.map((st, idx) => {
          const captured = clearedSet.has(st.id);
          const prof = VILLAIN_PROFILES[st.id] || VILLAIN_PROFILES.stage1;
          return `
            <div class="hb-prison-card ${captured ? 'captured' : 'wanted'}">
              <div class="hb-cell-box">
                <img src="${prof.img}" alt="${st.villainName}" class="hb-villain-img ${captured ? '' : 'wanted-shadow'}" />
                ${captured ? '<div class="hb-laser-bars"><span></span><span></span><span></span><span></span></div>' : ''}
                <span class="hb-status-stamp ${captured ? 'stamp-caught' : 'stamp-wanted'}">
                  ${captured ? '🔒 已抓获' : '🚨 通缉中'}
                </span>
              </div>
              <div class="hb-prison-meta">
                <div class="hb-prison-title">第${idx + 1}关 · ${st.villainName}</div>
                <div class="hb-prison-sub">${prof.cnName} · 战力 ${prof.power}</div>
                <div class="hb-prison-skill">招牌招式：${prof.skill}</div>
                <div class="hb-prison-weak">${captured ? `💡 弱点档案：${prof.weakness}` : '🔐 打通本关后解锁机密弱点档案！'}</div>
                <button type="button" class="tool-btn hb-boss-trial-btn" data-practice-stage="${st.id}" style="width:100%;min-height:38px;margin-top:6px;font-size:0.82rem;">
                  ⚔️ 15秒Boss机制试玩
                </button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  bindEvents() {
    this.modalEl.querySelector('#btn-hb-close')?.addEventListener('click', () => this.close());
    this.modalEl.querySelector('#btn-hb-practice')?.addEventListener('click', () => {
      this.close();
      if (this.onPracticeLaunch) this.onPracticeLaunch('stage1');
    });

    this.modalEl.querySelectorAll('[data-practice-stage]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sid = btn.getAttribute('data-practice-stage') || 'stage1';
        this.close();
        if (this.onPracticeLaunch) this.onPracticeLaunch(sid);
      });
    });

    this.modalEl.querySelectorAll('[data-hb-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.getAttribute('data-hb-tab');
        this.render();
      });
    });

    this.modalEl.querySelector('#btn-hb-blindbox')?.addEventListener('click', () => {
      const prog = this.ensureProgressFields(this.getProgress());
      prog.allyBlindBox = prog.allyBlindBox === false;
      this.saveProgressAndSync(prog);
      playSfx(ASSET_PATHS.sfx.snap, true);
      if (this.onToast) {
        this.onToast(
          prog.allyBlindBox
            ? '🎲 已开启随机超英盲盒轮换！每次大招自动空降不同英雄！'
            : '🎯 已切换为固定出战模式，将召唤你指定的搭档！'
        );
      }
      this.render();
    });

    this.modalEl.querySelectorAll('[data-preview-ally]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const allyId = btn.getAttribute('data-preview-ally');
        this.close();
        if (this.onPracticeLaunch) {
          this.onPracticeLaunch('stage1', { previewAllyId: allyId, startFullRage: true });
        }
      });
    });

    this.modalEl.querySelectorAll('[data-equip-ally]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-equip-ally');
        const prog = this.ensureProgressFields(this.getProgress());
        prog.equippedAlly = id;
        this.saveProgressAndSync(prog);
        const ally = ALLY_CATALOG.find((a) => a.id === id);
        playSfx(ASSET_PATHS.sfx.ding, true);
        if (ally) playVoice(ally.summonVoice, ally.ultTitle, 'en-US', true);
        if (this.onToast) this.onToast(`🌟 已切换出战搭档：${ally ? ally.name : id}！`);
        this.render();
      });
    });

    this.modalEl.querySelectorAll('[data-buy-ally]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-buy-ally');
        const ally = ALLY_CATALOG.find((a) => a.id === id);
        const prog = this.ensureProgressFields(this.getProgress());
        if (!ally || (prog.energy || 0) < ally.cost) return;
        prog.energy -= ally.cost;
        if (!prog.unlockedAllies.includes(id)) prog.unlockedAllies.push(id);
        prog.equippedAlly = id;
        this.saveProgressAndSync(prog);
        playSfx(ASSET_PATHS.sfx.ultimate, true);
        playVoice(ally.summonVoice, ally.ultTitle, 'en-US', true);
        if (this.onToast) this.onToast(`🎉 解锁并出战新客串英雄：${ally.name}！`);
        this.render();
      });
    });

    this.modalEl.querySelectorAll('[data-equip-weapon]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-equip-weapon');
        const prog = this.ensureProgressFields(this.getProgress());
        prog.equippedWeapon = id;
        this.saveProgressAndSync(prog);
        const w = WEAPON_CATALOG.find((x) => x.id === id);
        playSfx(ASSET_PATHS.sfx.laser, true);
        if (this.onToast) this.onToast(`🔫 已装备：${w ? w.name : id}！做题和小游戏激光同步升级！`);
        this.render();
      });
    });

    this.modalEl.querySelectorAll('[data-buy-weapon]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-buy-weapon');
        const w = WEAPON_CATALOG.find((x) => x.id === id);
        const prog = this.ensureProgressFields(this.getProgress());
        if (!w || (prog.energy || 0) < w.cost) return;
        prog.energy -= w.cost;
        if (!prog.unlockedWeapons.includes(id)) prog.unlockedWeapons.push(id);
        prog.equippedWeapon = id;
        this.saveProgressAndSync(prog);
        playSfx(ASSET_PATHS.sfx.ding, true);
        playSfx(ASSET_PATHS.sfx.laser, true);
        if (this.onToast) this.onToast(`⚡ 成功研发并装备「${w.name}」！`);
        this.render();
      });
    });
  }
}
