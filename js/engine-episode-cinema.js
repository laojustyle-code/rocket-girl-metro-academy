// ============================================================================
// engine-episode-cinema.js — 双模 3D 英文动画影院引擎（真 3D 电影模式 + 动态剧场兜底）
// - 若当前集已配备 Google Flow / Veo 3.1 真 3D 动画电影（ep.videoUrl）：
//     全屏 16:9 影院播放原声英文 3D 动画片 + 同步 12 镜外挂可切换字幕（纯英/双语/盲听）
//     + 按幕精准重听（◀ / ↺ / ▶）+ 家长跳过解锁 + 结尾 Super Haley 互动出击
// - 若该集尚未制作 Flow 真视频：自动无缝运行 3D 电影场景 + 7 种 Canvas 特效 + 多角色配音剧场
// ============================================================================

import { ASSET_PATHS } from './config.js?v=v31';
import { EPISODE_STORIES, getGemByStageId } from './episodes-story.js?v=v31';
import { playSfx, stopVoice } from './asset-manager.js?v=v31';
import { syncAllFullscreenButtons } from './fullscreen-helper.js?v=v31';

export class EpisodeCinemaEngine {
  constructor({ overlayEl, getSettings, getProgress, onMarkWatched }) {
    this.overlayEl = overlayEl;
    this.getSettings = getSettings;
    this.getProgress = getProgress;
    this.onMarkWatched = onMarkWatched;

    this.active = false;
    this.paused = false;
    this.movieMode = false;
    this.subtitleMode = 'en'; // 'en' | 'off'（仅纯英文或盲听隐藏，不显示中文翻译）
    this.beatIdx = 0;
    this.watchedSec = 0;
    this.playToken = 0;
    this.audio = null;
    this.videoEl = null;
    this.advanceTimer = null;
    this.watchTickTimer = null;
    this.fxRafId = null;
    this.particles = [];
    this.onFinishCb = null;
  }

  /**
   * 播放某一关的独立 1.5–2 分钟英文背景故事动画片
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
      this.movieMode = Boolean(ep.videoUrl);
      this.clipDurationSec = Number(ep.clipDurationSec) || 8;
      this.active = true;
      this.paused = false;
      this.beatIdx = 0;
      this.watchedSec = 0;
      this.onFinishCb = resolve;

      if (this.movieMode) {
        this.renderMovieShell();
        this.overlayEl.classList.remove('hidden');
        this.startMoviePlayback();
      } else {
        this.renderFallbackShell();
        this.overlayEl.classList.remove('hidden');
        this.startAmbientFxCanvas(gem.fxType);
        this.startWatchTimer();
        this.playBeat(0);
      }
    });
  }

  getSkipUnlockThresholdSec() {
    if (this.alreadyWatched) return 0;
    const rule = (this.settings && this.settings.cinemaSkipRule) || 'after_45s';
    if (rule === 'always') return 0;
    if (rule === 'must_watch') return 9999;
    return 45;
  }

  // ==========================================================================
  // 模式 A：Google Flow 真 3D 英文电影影院模式
  // ==========================================================================
  renderMovieShell() {
    const ep = this.ep;
    const gem = this.gem;
    this.overlayEl.innerHTML = `
      <div class="cinema-stage cinema-movie-mode">
        <video
          id="cinema-movie-video"
          class="cinema-movie-video"
          src="${ep.videoUrl}?v=v31"
          poster="${gem.sceneImg}"
          playsinline
          webkit-playsinline
          preload="auto"
        ></video>

        <!-- 浏览器拦截有声自动播放时的大号启动遮罩 -->
        <div id="cinema-play-gate" class="cinema-play-gate hidden">
          <button id="btn-cinema-start-movie" type="button" class="cinema-big-play-btn">
            ▶ 点击播放 3D 英语动画片《${ep.titleCn}》
          </button>
          <p class="cinema-play-tip">原声美式英语 · 12 镜全 3D 动画电影 · 支持纯英字幕 / 盲听隐藏</p>
        </div>

        <!-- 顶部极简半透明悬浮控制条 -->
        <header class="cinema-topbar movie-topbar">
          <div class="cinema-ep-meta">
            <span class="cinema-gem-badge" style="background:${gem.grad};">${gem.icon} ${gem.nameCn}</span>
            <strong class="cinema-ep-title">🎬 ${ep.titleEn}</strong>
            <span class="cinema-movie-pill">✨ 3D 动画电影</span>
          </div>
          <div class="cinema-top-controls">
            <button id="btn-cinema-prev-line" type="button" class="cinema-ctrl-btn" title="回看上一幕">◀</button>
            <button id="btn-cinema-replay-line" type="button" class="cinema-ctrl-btn" title="重听本幕英语">↺ 重听</button>
            <button id="btn-cinema-next-line" type="button" class="cinema-ctrl-btn" title="跳到下一幕">▶</button>
            <button id="btn-cinema-sub" type="button" class="cinema-ctrl-btn">字幕：英文</button>
            <button id="btn-cinema-pause" type="button" class="cinema-ctrl-btn">⏸ 暂停</button>
            <button type="button" class="cinema-ctrl-btn" data-fullscreen-toggle>⛶ 全屏</button>
            <button id="btn-cinema-skip" type="button" class="cinema-ctrl-btn skip-btn" disabled>🎧 磨耳朵中...</button>
          </div>
        </header>

        <!-- 底部电影级半透明外挂字幕条（不遮画面主视觉） -->
        <footer class="cinema-subtitle-dock movie-subtitle-dock">
          <div class="cinema-progress-bar movie-progress-bar" id="cinema-progress-track" title="点击跳转进度">
            <div id="cinema-progress-fill" class="cinema-progress-fill" style="width:0%;"></div>
          </div>
          <div id="cinema-dialogue-card" class="cinema-dialogue-card movie-dialogue-card">
            <div class="cinema-speaker-row">
              <span id="cinema-speaker-pill" class="cinema-speaker-pill">🎩 MAYOR BLOOM</span>
              <span id="cinema-beat-counter" class="cinema-beat-counter">第 1 / ${ep.beats.length} 幕 · 00:00 / 01:36</span>
            </div>
            <p id="cinema-text-en" class="cinema-text-en"></p>
            <p id="cinema-text-cn" class="cinema-text-cn hidden"></p>
            <div id="cinema-cta-row" class="cinema-cta-row hidden">
              <button id="btn-cinema-enter-maze" type="button" class="tool-btn cinema-hero-cta">
                🦸‍♂️ 我是 Super Haley！冲进迷宫攒 4 件神装救 Roxy！
              </button>
              <button id="btn-cinema-rewatch" type="button" class="tool-btn clear-btn" style="min-height:50px;">
                🔁 再看一遍动画片
              </button>
            </div>
          </div>
        </footer>
      </div>
    `;

    this.bindControls();
    syncAllFullscreenButtons();
    this.syncSkipButton();
    this.updateSubtitleForBeat(0, 0, ep.beats.length * this.clipDurationSec);
  }

  startMoviePlayback() {
    const video = document.getElementById('cinema-movie-video');
    if (!video) {
      this.switchToFallbackMode();
      return;
    }
    this.videoEl = video;
    stopVoice();

    // 同步字幕与进度条
    video.addEventListener('timeupdate', () => {
      if (!this.active || !this.movieMode) return;
      const t = video.currentTime || 0;
      const dur = video.duration && Number.isFinite(video.duration)
        ? video.duration
        : this.ep.beats.length * this.clipDurationSec;
      const idx = Math.min(this.ep.beats.length - 1, Math.max(0, Math.floor((t + 0.08) / this.clipDurationSec)));
      this.beatIdx = idx;
      this.updateSubtitleForBeat(idx, t, dur);

      const pct = dur > 0 ? Math.min(100, (t / dur) * 100) : 0;
      const progEl = document.getElementById('cinema-progress-fill');
      if (progEl) progEl.style.width = `${pct.toFixed(1)}%`;

      // 以视频真实播放进度和观看累计时间取较大值，保证磨耳朵计时准确
      if (Math.floor(t) > this.watchedSec) {
        this.watchedSec = Math.floor(t);
        this.syncSkipButton();
      }
    });

    video.addEventListener('ended', () => {
      if (!this.active || !this.movieMode) return;
      this.paused = true;
      const pauseBtn = document.getElementById('btn-cinema-pause');
      if (pauseBtn) pauseBtn.textContent = '▶ 重播';
      this.watchedSec = Math.max(this.watchedSec, 96);
      this.showEndCta();
    });

    video.addEventListener('error', () => {
      if (!this.active || !this.movieMode) return;
      console.warn('[EpisodeCinema] 视频加载失败，自动降级为 3D 动态故事剧场:', this.ep.videoUrl);
      this.switchToFallbackMode();
    });

    // 点击视频画面本身切换暂停/继续
    video.addEventListener('click', () => {
      if (!this.active || !this.movieMode) return;
      const gate = document.getElementById('cinema-play-gate');
      if (gate && !gate.classList.contains('hidden')) return;
      document.getElementById('btn-cinema-pause')?.click();
    });

    // 点击大号播放按钮
    document.getElementById('btn-cinema-start-movie')?.addEventListener('click', () => {
      document.getElementById('cinema-play-gate')?.classList.add('hidden');
      this.paused = false;
      const pauseBtn = document.getElementById('btn-cinema-pause');
      if (pauseBtn) pauseBtn.textContent = '⏸ 暂停';
      video.muted = false;
      video.play().catch(() => {});
    });

    // 进度条点击跳转（已解锁或重看时随时可拖，或允许向前/回看）
    document.getElementById('cinema-progress-track')?.addEventListener('click', (e) => {
      if (!this.active || !this.movieMode || !video.duration) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      video.currentTime = ratio * video.duration;
      document.getElementById('cinema-cta-row')?.classList.add('hidden');
      if (video.paused) {
        this.paused = false;
        const pauseBtn = document.getElementById('btn-cinema-pause');
        if (pauseBtn) pauseBtn.textContent = '⏸ 暂停';
        video.play().catch(() => {});
      }
    });

    this.startWatchTimer();

    // 尝试有声直接开播（若浏览器安全策略拦截则显示大号启动按钮）
    video.muted = false;
    const playPromise = video.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        if (!this.active || !this.movieMode) return;
        this.paused = true;
        const pauseBtn = document.getElementById('btn-cinema-pause');
        if (pauseBtn) pauseBtn.textContent = '▶ 继续播放';
        document.getElementById('cinema-play-gate')?.classList.remove('hidden');
      });
    }
  }

  switchToFallbackMode() {
    this.stopMovieElement();
    this.movieMode = false;
    this.renderFallbackShell();
    this.startAmbientFxCanvas(this.gem.fxType);
    this.startWatchTimer();
    this.playBeat(0);
  }

  formatTime(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const mm = String(Math.floor(s / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  }

  updateSubtitleForBeat(idx, curSec = 0, totalSec = 96) {
    const beats = this.ep.beats;
    const beat = beats[idx] || beats[0];
    if (!beat) return;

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
    if (cntEl) {
      cntEl.textContent = this.movieMode
        ? `第 ${idx + 1} / ${beats.length} 幕 · ${this.formatTime(curSec)} / ${this.formatTime(totalSec)}`
        : `${idx + 1} / ${beats.length}`;
    }

    const enEl = document.getElementById('cinema-text-en');
    const cnEl = document.getElementById('cinema-text-cn');
    if (enEl) enEl.textContent = beat.en;
    if (cnEl) cnEl.textContent = beat.cn;
    this.applySubtitleVisibility();
  }

  seekMovieToBeat(idx) {
    if (!this.videoEl) return;
    const clamped = Math.max(0, Math.min(this.ep.beats.length - 1, idx));
    this.beatIdx = clamped;
    this.videoEl.currentTime = clamped * this.clipDurationSec + 0.02;
    this.paused = false;
    const pauseBtn = document.getElementById('btn-cinema-pause');
    if (pauseBtn) pauseBtn.textContent = '⏸ 暂停';
    document.getElementById('cinema-play-gate')?.classList.add('hidden');
    document.getElementById('cinema-cta-row')?.classList.add('hidden');
    this.updateSubtitleForBeat(
      clamped,
      this.videoEl.currentTime,
      this.videoEl.duration || this.ep.beats.length * this.clipDurationSec
    );
    this.videoEl.play().catch(() => {});
  }

  // ==========================================================================
  // 模式 B：3D 动态场景 + 多角色配音剧场兜底模式（第 2–7 集）
  // ==========================================================================
  renderFallbackShell() {
    const ep = this.ep;
    const gem = this.gem;
    this.overlayEl.innerHTML = `
      <div class="cinema-stage">
        <div id="cinema-bg-img" class="cinema-bg-img" style="background-image:url('${gem.sceneImg}')"></div>
        <div class="cinema-vignette"></div>
        <canvas id="cinema-fx-canvas" class="cinema-fx-canvas"></canvas>
        <div id="cinema-red-alert" class="cinema-red-alert hidden"></div>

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
            <button id="btn-cinema-sub" type="button" class="cinema-ctrl-btn">字幕：英文</button>
            <button id="btn-cinema-pause" type="button" class="cinema-ctrl-btn">⏸ 暂停</button>
            <button type="button" class="cinema-ctrl-btn" data-fullscreen-toggle>⛶ 全屏</button>
            <button id="btn-cinema-skip" type="button" class="cinema-ctrl-btn skip-btn" disabled>🎧 磨耳朵中...</button>
          </div>
        </header>

        <div id="cinema-actors-layer" class="cinema-actors-layer">
          <div id="cinema-gem-orb" class="cinema-gem-orb" style="--gem-color:${gem.color};--gem-glow:${gem.glow};">
            <span>${gem.icon}</span>
          </div>
          <div id="cinema-mayor-pip" class="cinema-mayor-pip hidden">
            <img src="assets/img/mayor_call.webp" alt="Mayor Bloom" />
            <span>📡 MAYOR BLOOM</span>
          </div>
          <div id="cinema-actor-roxy" class="cinema-actor actor-roxy hidden">
            <img src="assets/img/rg_idle.webp" alt="Rocket Girl" />
            <div class="cinema-hp-mini"><div id="cinema-roxy-hp" class="cinema-hp-fill" style="width:100%;"></div></div>
            <span class="cinema-actor-tag">🚀 ROXY</span>
          </div>
          <div id="cinema-actor-haley" class="cinema-actor actor-haley hidden">
            <img id="cinema-haley-img" src="assets/img/hero_haley_idle.webp?v=v31" alt="Super Haley" />
            <span class="cinema-actor-tag haley-tag">🦸‍♂️ SUPER HALEY</span>
          </div>
          <div id="cinema-actor-villain" class="cinema-actor actor-villain hidden">
            <img src="${ep.villainImg}" alt="${ep.villainName}" />
            <span class="cinema-actor-tag villain-tag">👾 ${ep.villainName.toUpperCase()}</span>
          </div>
          <div id="cinema-laser-clash" class="cinema-laser-clash hidden"></div>
        </div>

        <footer class="cinema-subtitle-dock">
          <div class="cinema-progress-bar">
            <div id="cinema-progress-fill" class="cinema-progress-fill" style="width:8%;"></div>
          </div>
          <div id="cinema-dialogue-card" class="cinema-dialogue-card">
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
    syncAllFullscreenButtons();
    this.syncSkipButton();
  }

  bindControls() {
    const subBtn = document.getElementById('btn-cinema-sub');
    subBtn?.addEventListener('click', () => {
      if (this.subtitleMode === 'en') {
        this.subtitleMode = 'off';
        subBtn.textContent = '字幕：盲听隐藏';
      } else {
        this.subtitleMode = 'en';
        subBtn.textContent = '字幕：英文';
      }
      this.applySubtitleVisibility();
    });

    document.getElementById('btn-cinema-prev-line')?.addEventListener('click', () => {
      if (!this.active) return;
      if (this.movieMode) {
        this.seekMovieToBeat(Math.max(0, this.beatIdx - 1));
        return;
      }
      this.paused = false;
      const pauseBtn = document.getElementById('btn-cinema-pause');
      if (pauseBtn) pauseBtn.textContent = '⏸ 暂停';
      document.getElementById('cinema-cta-row')?.classList.add('hidden');
      this.playBeat(Math.max(0, this.beatIdx - 1));
    });

    document.getElementById('btn-cinema-next-line')?.addEventListener('click', () => {
      if (!this.active) return;
      if (this.movieMode) {
        if (this.beatIdx + 1 < this.ep.beats.length) {
          this.seekMovieToBeat(this.beatIdx + 1);
        } else if (this.videoEl) {
          this.videoEl.pause();
          this.showEndCta();
        }
        return;
      }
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
      if (this.movieMode) {
        this.seekMovieToBeat(this.beatIdx);
        return;
      }
      this.paused = false;
      const pauseBtn = document.getElementById('btn-cinema-pause');
      if (pauseBtn) pauseBtn.textContent = '⏸ 暂停';
      this.playBeat(this.beatIdx);
    });

    const pauseBtn = document.getElementById('btn-cinema-pause');
    pauseBtn?.addEventListener('click', () => {
      if (!this.active) return;
      if (this.movieMode && this.videoEl) {
        if (this.videoEl.ended) {
          this.seekMovieToBeat(0);
          return;
        }
        this.paused = !this.paused;
        if (this.paused) {
          pauseBtn.textContent = '▶ 继续播放';
          this.videoEl.pause();
        } else {
          pauseBtn.textContent = '⏸ 暂停';
          document.getElementById('cinema-play-gate')?.classList.add('hidden');
          this.videoEl.play().catch(() => {});
        }
        return;
      }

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
      if (this.movieMode) {
        this.seekMovieToBeat(0);
      } else {
        this.playBeat(0);
      }
    });
  }

  applySubtitleVisibility() {
    const enEl = document.getElementById('cinema-text-en');
    const cnEl = document.getElementById('cinema-text-cn');
    const cardEl = document.getElementById('cinema-dialogue-card');
    if (!enEl) return;
    if (cnEl) cnEl.classList.add('hidden');
    const ctaShown = !document.getElementById('cinema-cta-row')?.classList.contains('hidden');
    if (this.subtitleMode === 'off') {
      enEl.classList.add('hidden');
      if (cardEl && this.movieMode && !ctaShown) {
        cardEl.classList.add('subtitle-blind-compact');
      }
    } else {
      enEl.classList.remove('hidden');
      cardEl?.classList.remove('subtitle-blind-compact');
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
        if (haleyImg) haleyImg.src = 'assets/img/hero_haley_fly.webp?v=v31';
        villain?.classList.remove('hidden');
        if (roxyHp) roxyHp.style.width = '65%';
        break;
      case 'team_ready':
      default:
        roxy?.classList.remove('hidden');
        roxy?.classList.add('is-speaking');
        haley?.classList.remove('hidden');
        if (haleyImg) haleyImg.src = 'assets/img/hero_haley_idle.webp?v=v31';
        villain?.classList.remove('hidden');
        if (roxyHp) roxyHp.style.width = '100%';
        break;
    }
  }

  playBeat(idx) {
    if (!this.active || this.movieMode) return;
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
    this.updateSubtitleForBeat(idx);

    const progEl = document.getElementById('cinema-progress-fill');
    if (progEl) progEl.style.width = `${Math.round(((idx + 1) / beats.length) * 100)}%`;

    if (beat.sfx && ASSET_PATHS.sfx[beat.sfx] && this.settings.sfxEnabled !== false) {
      playSfx(ASSET_PATHS.sfx[beat.sfx], true);
    }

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
    document.getElementById('cinema-dialogue-card')?.classList.remove('subtitle-blind-compact');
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

  stopMovieElement() {
    if (this.videoEl) {
      try {
        this.videoEl.pause();
        this.videoEl.removeAttribute('src');
        this.videoEl.load();
      } catch (_e) {}
      this.videoEl = null;
    }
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
    this.movieMode = false;
    this.playToken += 1;
    this.onFinishCb = null;
    clearTimeout(this.advanceTimer);
    clearInterval(this.watchTickTimer);
    if (this.fxRafId) {
      window.cancelAnimationFrame(this.fxRafId);
      this.fxRafId = null;
    }
    this.stopMovieElement();
    this.stopCurrentAudio();
    if (this.overlayEl) {
      this.overlayEl.classList.add('hidden');
      this.overlayEl.innerHTML = '';
    }
  }
}
