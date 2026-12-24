// ============================================================================
// engine-episode-cinema.js — 2 分钟 3D 动态英文故事剧场引擎
// - 7 位反派各 1 集独立背景故事（无先后顺序依赖，对应夺回 7 颗大都会能量宝石）
// - 3D 电影场景 Ken Burns 平滑推拉运镜 + 实时 Canvas 7 种灾变特效 + 3D 角色动态演戏
// - 高燃剧情反转：Roxy 单挑遇险跌红血 → 亲口大喊呼唤 Haley → 3D Super Haley 从天而降接单！
// - 支持纯英字幕 / 无字幕盲听 / 中英双语切换、单句复听、首播满 45 秒解锁跳过
// ============================================================================

import { ASSET_PATHS } from './config.js?v=v21';
import { EPISODE_STORIES, getGemByStageId } from './episodes-story.js?v=v21';
import { playSfx, stopVoice } from './asset-manager.js?v=v21';

export class EpisodeCinemaEngine {
  constructor({ overlayEl, getSettings, getProgress, onMarkWatched }) {
    this.overlayEl = overlayEl;
    this.getSettings = getSettings;
    this.getProgress = getProgress;
    this.onMarkWatched = onMarkWatched;

    this.active = false;
    this.paused = false;
    this.subtitleMode = 'en'; // 'en' | 'off' | 'bi'
    this.beatIdx = 0;
    this.watchedSec = 0;
    this.playToken = 0;
    this.audio = null;
    this.advanceTimer = null;
    this.watchTickTimer = null;
    this.fxRafId = null;
    this.particles = [];
    this.onFinishCb = null;
  }

  /**
   * 播放某一关的独立 2 分钟英文背景故事短片
   * @returns {Promise<{ finished: boolean }>}
   */
  play(stageId, { forceFullWatch = false } = {}) {
    return new Promise((resolve) => {
      if (!this.overlayEl) {
        resolve({ finished: true });
        return;
      }
      this.stop();

      const ep = EPISODE_STORIES[stageId] || EPISODE_STORIES.stage1;
      const gem = getGemByStageId(stageId);
      const settings = this.getSettings ? this.getSettings() : {};
      const prog = this.getProgress ? this.getProgress() : {};
      const alreadyWatched = Array.isArray(prog.watchedEpisodes) && prog.watchedEpisodes.includes(stageId);

      this.ep = ep;
      this.gem = gem;
      this.stageId = stageId;
      this.settings = settings;
      this.alreadyWatched = alreadyWatched && !forceFullWatch;
      this.active = true;
      this.paused = false;
      this.beatIdx = 0;
      this.watchedSec = 0;
      this.onFinishCb = resolve;

      this.renderShell();
      this.overlayEl.classList.remove('hidden');
      this.startAmbientFxCanvas(gem.fxType);
      this.startWatchTimer();
      this.playBeat(0);
    });
  }

  getSkipUnlockThresholdSec() {
    if (this.alreadyWatched) return 0;
    const rule = (this.settings && this.settings.cinemaSkipRule) || 'after_45s';
    if (rule === 'always') return 0;
    if (rule === 'must_watch') return 9999;
    return 45;
  }

  renderShell() {
    const ep = this.ep;
    const gem = this.gem;
    this.overlayEl.innerHTML = `
      <div class="cinema-stage">
        <!-- 电影级 16:9 3D 背景 + Ken Burns 运镜 -->
        <div id="cinema-bg-img" class="cinema-bg-img" style="background-image:url('${gem.sceneImg}')"></div>
        <div class="cinema-vignette"></div>
        <canvas id="cinema-fx-canvas" class="cinema-fx-canvas"></canvas>
        <div id="cinema-red-alert" class="cinema-red-alert hidden"></div>

        <!-- 顶部电影标题与磨耳朵控制栏 -->
        <header class="cinema-topbar">
          <div class="cinema-ep-meta">
            <span class="cinema-gem-badge" style="background:${gem.grad};">${gem.icon} ${gem.nameCn} · ${gem.nameEn}</span>
            <strong class="cinema-ep-title">🎬 ${ep.titleEn}</strong>
            <span class="cinema-ep-sub">${ep.titleCn}</span>
          </div>
          <div class="cinema-top-controls">
            <button id="btn-cinema-prev-line" type="button" class="cinema-ctrl-btn" title="回听上一句">◀</button>
            <button id="btn-cinema-replay-line" type="button" class="cinema-ctrl-btn">↺ 重听</button>
            <button id="btn-cinema-next-line" type="button" class="cinema-ctrl-btn" title="跳到下一句">▶</button>
            <button id="btn-cinema-sub" type="button" class="cinema-ctrl-btn">字幕：纯英文</button>
            <button id="btn-cinema-pause" type="button" class="cinema-ctrl-btn">⏸ 暂停</button>
            <button id="btn-cinema-skip" type="button" class="cinema-ctrl-btn skip-btn" disabled>🎧 磨耳朵中...</button>
          </div>
        </header>

        <!-- 中央动态 3D 角色演戏舞台 -->
        <div id="cinema-actors-layer" class="cinema-actors-layer">
          <!-- 被盗能量宝石悬浮特效 -->
          <div id="cinema-gem-orb" class="cinema-gem-orb" style="--gem-color:${gem.color};--gem-glow:${gem.glow};">
            <span>${gem.icon}</span>
          </div>

          <!-- 布鲁姆市长紧急连线窗口 -->
          <div id="cinema-mayor-pip" class="cinema-mayor-pip hidden">
            <img src="assets/img/mayor_call.webp" alt="Mayor Bloom" />
            <span>📡 MAYOR BLOOM</span>
          </div>

          <!-- Rocket Girl (Roxy) -->
          <div id="cinema-actor-roxy" class="cinema-actor actor-roxy hidden">
            <img src="assets/img/rg_idle.webp" alt="Rocket Girl" />
            <div class="cinema-hp-mini"><div id="cinema-roxy-hp" class="cinema-hp-fill" style="width:100%;"></div></div>
            <span class="cinema-actor-tag">🚀 ROXY</span>
          </div>

          <!-- Super Haley (3D 真人特征专属英雄！) -->
          <div id="cinema-actor-haley" class="cinema-actor actor-haley hidden">
            <img id="cinema-haley-img" src="assets/img/hero_haley_idle.webp" alt="Super Haley" />
            <span class="cinema-actor-tag haley-tag">🦸‍♂️ SUPER HALEY</span>
          </div>

          <!-- 当关独立 3D 反派 -->
          <div id="cinema-actor-villain" class="cinema-actor actor-villain hidden">
            <img src="${ep.villainImg}" alt="${ep.villainName}" />
            <span class="cinema-actor-tag villain-tag">👾 ${ep.villainName.toUpperCase()}</span>
          </div>

          <!-- 激光交锋视觉光束 -->
          <div id="cinema-laser-clash" class="cinema-laser-clash hidden"></div>
        </div>

        <!-- 底部电影字幕与角色台词框 -->
        <footer class="cinema-subtitle-dock">
          <div class="cinema-progress-bar">
            <div id="cinema-progress-fill" class="cinema-progress-fill" style="width:8%;"></div>
          </div>
          <div class="cinema-dialogue-card">
            <div class="cinema-speaker-row">
              <span id="cinema-speaker-pill" class="cinema-speaker-pill">MAYOR BLOOM</span>
              <span id="cinema-beat-counter" class="cinema-beat-counter">1 / ${ep.beats.length}</span>
            </div>
            <p id="cinema-text-en" class="cinema-text-en"></p>
            <p id="cinema-text-cn" class="cinema-text-cn hidden"></p>
            <div id="cinema-cta-row" class="cinema-cta-row hidden">
              <button id="btn-cinema-enter-maze" type="button" class="tool-btn cinema-hero-cta">
                🦸‍♂️ 我是 Super Haley！冲进迷宫攒 4 件神装救 Roxy！
              </button>
              <button id="btn-cinema-rewatch" type="button" class="tool-btn clear-btn" style="min-height:50px;">
                🔁 再看一遍磨耳朵
              </button>
            </div>
          </div>
        </footer>
      </div>
    `;

    this.bindControls();
    this.syncSkipButton();
  }

  bindControls() {
    const subBtn = document.getElementById('btn-cinema-sub');
    subBtn?.addEventListener('click', () => {
      if (this.subtitleMode === 'en') {
        this.subtitleMode = 'bi';
        subBtn.textContent = '字幕：中英双语';
      } else if (this.subtitleMode === 'bi') {
        this.subtitleMode = 'off';
        subBtn.textContent = '字幕：盲听隐藏';
      } else {
        this.subtitleMode = 'en';
        subBtn.textContent = '字幕：纯英文';
      }
      this.applySubtitleVisibility();
    });

    document.getElementById('btn-cinema-prev-line')?.addEventListener('click', () => {
      if (!this.active) return;
      this.paused = false;
      const pauseBtn = document.getElementById('btn-cinema-pause');
      if (pauseBtn) pauseBtn.textContent = '⏸ 暂停';
      document.getElementById('cinema-cta-row')?.classList.add('hidden');
      this.playBeat(Math.max(0, this.beatIdx - 1));
    });

    document.getElementById('btn-cinema-next-line')?.addEventListener('click', () => {
      if (!this.active) return;
      this.paused = false;
      const pauseBtn = document.getElementById('btn-cinema-pause');
      if (pauseBtn) pauseBtn.textContent = '⏸ 暂停';
      if (this.beatIdx + 1 < this.ep.beats.length) {
        this.playBeat(this.beatIdx + 1);
      } else {
        this.showEndCta();
      }
    });

    document.getElementById('btn-cinema-replay-line')?.addEventListener('click', () => {
      if (!this.active) return;
      this.paused = false;
      const pauseBtn = document.getElementById('btn-cinema-pause');
      if (pauseBtn) pauseBtn.textContent = '⏸ 暂停';
      this.playBeat(this.beatIdx);
    });

    const pauseBtn = document.getElementById('btn-cinema-pause');
    pauseBtn?.addEventListener('click', () => {
      if (!this.active) return;
      this.paused = !this.paused;
      if (this.paused) {
        pauseBtn.textContent = '▶ 继续播放';
        if (this.audio) this.audio.pause();
        clearTimeout(this.advanceTimer);
      } else {
        pauseBtn.textContent = '⏸ 暂停';
        if (this.audio && this.audio.paused && !this.audio.ended) {
          this.audio.play().catch(() => {});
        } else {
          this.playBeat(this.beatIdx);
        }
      }
    });

    document.getElementById('btn-cinema-skip')?.addEventListener('click', () => {
      this.completeAndClose(true);
    });

    document.getElementById('btn-cinema-enter-maze')?.addEventListener('click', () => {
      playSfx(ASSET_PATHS.sfx.ding, this.settings.sfxEnabled !== false);
      this.completeAndClose(true);
    });

    document.getElementById('btn-cinema-rewatch')?.addEventListener('click', () => {
      document.getElementById('cinema-cta-row')?.classList.add('hidden');
      this.paused = false;
      this.playBeat(0);
    });
  }

  applySubtitleVisibility() {
    const enEl = document.getElementById('cinema-text-en');
    const cnEl = document.getElementById('cinema-text-cn');
    if (!enEl || !cnEl) return;
    if (this.subtitleMode === 'off') {
      enEl.classList.add('hidden');
      cnEl.classList.add('hidden');
    } else if (this.subtitleMode === 'en') {
      enEl.classList.remove('hidden');
      cnEl.classList.add('hidden');
    } else {
      enEl.classList.remove('hidden');
      cnEl.classList.remove('hidden');
    }
  }

  startWatchTimer() {
    clearInterval(this.watchTickTimer);
    this.watchTickTimer = window.setInterval(() => {
      if (!this.active || this.paused) return;
      this.watchedSec += 1;
      this.syncSkipButton();
    }, 1000);
  }

  syncSkipButton() {
    const btn = document.getElementById('btn-cinema-skip');
    if (!btn) return;
    const thresh = this.getSkipUnlockThresholdSec();
    if (thresh >= 9999) {
      btn.disabled = true;
      btn.textContent = '🎧 看完本集解锁闯关';
      return;
    }
    const left = Math.max(0, thresh - this.watchedSec);
    if (left <= 0) {
      btn.disabled = false;
      btn.textContent = '⏭ 进入迷宫闯关 ▶';
      btn.classList.add('unlocked');
    } else {
      btn.disabled = true;
      btn.textContent = `🎧 磨耳朵 (${left}s 后可跳)`;
      btn.classList.remove('unlocked');
    }
  }

  applyStageChoreography(beat) {
    const mayorPip = document.getElementById('cinema-mayor-pip');
    const roxy = document.getElementById('cinema-actor-roxy');
    const roxyHp = document.getElementById('cinema-roxy-hp');
    const haley = document.getElementById('cinema-actor-haley');
    const haleyImg = document.getElementById('cinema-haley-img');
    const villain = document.getElementById('cinema-actor-villain');
    const clash = document.getElementById('cinema-laser-clash');
    const alertEl = document.getElementById('cinema-red-alert');
    const bgEl = document.getElementById('cinema-bg-img');

    // 切换不同镜头推拉感
    if (bgEl) {
      bgEl.className = `cinema-bg-img cam-${beat.action}`;
    }

    mayorPip?.classList.add('hidden');
    clash?.classList.add('hidden');
    alertEl?.classList.add('hidden');
    roxy?.classList.remove('is-speaking', 'is-down', 'is-calling');
    villain?.classList.remove('is-speaking', 'is-attacking');
    haley?.classList.remove('is-speaking', 'is-arriving');

    switch (beat.action) {
      case 'intro_mayor':
        mayorPip?.classList.remove('hidden');
        villain?.classList.remove('hidden');
        roxy?.classList.add('hidden');
        haley?.classList.add('hidden');
        alertEl?.classList.remove('hidden');
        break;
      case 'villain_boast':
        villain?.classList.remove('hidden');
        villain?.classList.add('is-speaking', 'is-attacking');
        roxy?.classList.add('hidden');
        haley?.classList.add('hidden');
        break;
      case 'roxy_arrive':
        roxy?.classList.remove('hidden');
        roxy?.classList.add('is-speaking');
        villain?.classList.remove('hidden');
        haley?.classList.add('hidden');
        if (roxyHp) roxyHp.style.width = '100%';
        break;
      case 'clash':
        roxy?.classList.remove('hidden');
        villain?.classList.remove('hidden');
        clash?.classList.remove('hidden');
        if (beat.speaker === 'roxy') roxy?.classList.add('is-speaking');
        else villain?.classList.add('is-speaking', 'is-attacking');
        if (roxyHp) roxyHp.style.width = '58%';
        break;
      case 'roxy_down':
        roxy?.classList.remove('hidden');
        roxy?.classList.add('is-down');
        villain?.classList.remove('hidden');
        villain?.classList.add('is-attacking');
        alertEl?.classList.remove('hidden');
        if (roxyHp) roxyHp.style.width = '12%';
        break;
      case 'call_haley':
        roxy?.classList.remove('hidden');
        roxy?.classList.add('is-calling', 'is-speaking');
        villain?.classList.remove('hidden');
        alertEl?.classList.remove('hidden');
        if (roxyHp) roxyHp.style.width = '12%';
        break;
      case 'haley_enter':
        roxy?.classList.remove('hidden');
        haley?.classList.remove('hidden');
        haley?.classList.add('is-arriving', 'is-speaking');
        if (haleyImg) haleyImg.src = 'assets/img/hero_haley_fly.webp';
        villain?.classList.remove('hidden');
        if (roxyHp) roxyHp.style.width = '65%';
        break;
      case 'team_ready':
      default:
        roxy?.classList.remove('hidden');
        roxy?.classList.add('is-speaking');
        haley?.classList.remove('hidden');
        if (haleyImg) haleyImg.src = 'assets/img/hero_haley_idle.webp';
        villain?.classList.remove('hidden');
        if (roxyHp) roxyHp.style.width = '100%';
        break;
    }
  }

  playBeat(idx) {
    if (!this.active) return;
    const beats = this.ep.beats;
    if (idx >= beats.length) {
      this.showEndCta();
      return;
    }
    this.playToken += 1;
    const myToken = this.playToken;
    clearTimeout(this.advanceTimer);
    this.beatIdx = idx;
    const beat = beats[idx];

    this.applyStageChoreography(beat);

    const spEl = document.getElementById('cinema-speaker-pill');
    if (spEl) {
      spEl.textContent =
        beat.speaker === 'haley'
          ? '🦸‍♂️ SUPER HALEY'
          : beat.speaker === 'roxy'
          ? '🚀 ROCKET GIRL'
          : beat.speaker === 'mayor'
          ? '🎩 MAYOR BLOOM'
          : `👾 ${beat.name.toUpperCase()}`;
      spEl.className = `cinema-speaker-pill sp-${beat.speaker}`;
    }

    const cntEl = document.getElementById('cinema-beat-counter');
    if (cntEl) cntEl.textContent = `${idx + 1} / ${beats.length}`;

    const progEl = document.getElementById('cinema-progress-fill');
    if (progEl) progEl.style.width = `${Math.round(((idx + 1) / beats.length) * 100)}%`;

    const enEl = document.getElementById('cinema-text-en');
    const cnEl = document.getElementById('cinema-text-cn');
    if (enEl) enEl.textContent = beat.en;
    if (cnEl) cnEl.textContent = beat.cn;
    this.applySubtitleVisibility();

    if (beat.sfx && ASSET_PATHS.sfx[beat.sfx] && this.settings.sfxEnabled !== false) {
      playSfx(ASSET_PATHS.sfx[beat.sfx], true);
    }

    // 播放本句专属多角色英文配音（严格绑定 playToken 防止连续点重听/暂停串台）
    this.stopCurrentAudio();
    const audioPath = `assets/audio/episode/${beat.id}.mp3`;
    const scheduleNext = (delayMs = 950) => {
      if (myToken !== this.playToken || !this.active) return;
      clearTimeout(this.advanceTimer);
      this.advanceTimer = window.setTimeout(() => {
        if (myToken !== this.playToken || !this.active || this.paused) return;
        if (idx + 1 < beats.length) {
          this.playBeat(idx + 1);
        } else {
          this.showEndCta();
        }
      }, delayMs);
    };

    if (this.settings.sfxEnabled === false || window.__CANVAS_PREVIEW__) {
      scheduleNext(3600);
      return;
    }

    try {
      const audio = new Audio(audioPath);
      this.audio = audio;
      audio.onended = () => scheduleNext(900);
      audio.onerror = () => scheduleNext(3800);
      const p = audio.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
          scheduleNext(4200);
        });
      }
    } catch (_err) {
      scheduleNext(3800);
    }
  }

  showEndCta() {
    if (this.onMarkWatched) this.onMarkWatched(this.stageId);
    this.alreadyWatched = true;
    this.syncSkipButton();
    document.getElementById('cinema-cta-row')?.classList.remove('hidden');
  }

  startAmbientFxCanvas(fxType) {
    const canvas = document.getElementById('cinema-fx-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const resize = () => {
      canvas.width = window.innerWidth || 1280;
      canvas.height = window.innerHeight || 720;
    };
    resize();

    this.particles = Array.from({ length: 34 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      vx: (Math.random() - 0.5) * 60,
      vy: fxType === 'bubbles' ? -(30 + Math.random() * 55) : 35 + Math.random() * 75,
      r: fxType === 'bubbles' ? 8 + Math.random() * 18 : 2 + Math.random() * 5,
      alpha: 0.28 + Math.random() * 0.52
    }));

    let last = performance.now();
    const tick = (now) => {
      if (!this.active) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      for (const p of this.particles) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.y > canvas.height + 24) { p.y = -20; p.x = Math.random() * canvas.width; }
        if (p.y < -28) { p.y = canvas.height + 20; p.x = Math.random() * canvas.width; }
        if (p.x < -20) p.x = canvas.width + 20;
        if (p.x > canvas.width + 20) p.x = -20;

        ctx.save();
        ctx.globalAlpha = p.alpha;
        if (fxType === 'bubbles') {
          ctx.strokeStyle = '#80d8ff';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.stroke();
        } else if (fxType === 'storm') {
          ctx.strokeStyle = '#40c4ff';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - 6, p.y + 18);
          ctx.stroke();
        } else if (fxType === 'cubes') {
          ctx.strokeStyle = '#ea80fc';
          ctx.lineWidth = 2;
          ctx.strokeRect(p.x, p.y, p.r * 2.5, p.r * 2.5);
        } else if (fxType === 'wind') {
          ctx.strokeStyle = '#ffd54f';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x + 36, p.y - 6);
          ctx.stroke();
        } else if (fxType === 'mirrors') {
          ctx.fillStyle = '#69f0ae';
          ctx.beginPath();
          ctx.moveTo(p.x, p.y - p.r * 2);
          ctx.lineTo(p.x + p.r * 1.4, p.y);
          ctx.lineTo(p.x, p.y + p.r * 2);
          ctx.lineTo(p.x - p.r * 1.4, p.y);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.fillStyle = fxType === 'bones' ? '#ffe082' : '#e0f7fa';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      this.fxRafId = window.requestAnimationFrame(tick);
    };
    this.fxRafId = window.requestAnimationFrame(tick);
  }

  stopCurrentAudio() {
    if (this.audio) {
      try {
        this.audio.onended = null;
        this.audio.onerror = null;
        this.audio.pause();
        this.audio.src = '';
      } catch (_e) {}
      this.audio = null;
    }
    stopVoice();
  }

  completeAndClose(markWatched = true) {
    if (markWatched && this.onMarkWatched && this.watchedSec >= 30) {
      this.onMarkWatched(this.stageId);
    }
    const cb = this.onFinishCb;
    this.stop();
    if (cb) cb({ finished: true });
  }

  stop() {
    this.active = false;
    this.paused = false;
    this.playToken += 1;
    this.onFinishCb = null;
    clearTimeout(this.advanceTimer);
    clearInterval(this.watchTickTimer);
    if (this.fxRafId) {
      window.cancelAnimationFrame(this.fxRafId);
      this.fxRafId = null;
    }
    this.stopCurrentAudio();
    if (this.overlayEl) {
      this.overlayEl.classList.add('hidden');
      this.overlayEl.innerHTML = '';
    }
  }
}
