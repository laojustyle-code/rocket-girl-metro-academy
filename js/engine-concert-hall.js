// ============================================================================
// engine-concert-hall.js — 大都会跨年双场次音乐会交互剧场（B 站外链直嵌 + 本机视频）
// - 支持 12.31「年终超英场」与 1.1–1.3「新年交响场」自由切换
// - 左侧 16:9 剧院大银幕 + 右侧多首短曲节目单，随时切歌绝不强迫听完
// - 互动：👏 鼓掌放烟花（Canvas 粒子礼花）、🥚 蛋仔返场、🎁 领音乐会大礼
// - 支持放映本机学校音乐会实拍视频（纯本地 ObjectURL，关闭即销毁零流量）
// ============================================================================

import { ASSET_PATHS } from './config.js?v=v56';
import { playSfx } from './asset-manager.js?v=v56';
import {
  CONCERT_SHOWS,
  getConcertShowById,
  getDefaultConcertShowId,
  resolveConcertPlaylist,
  buildBilibiliEmbedUrl,
  buildBilibiliWatchUrl
} from './concert-hall-data.js?v=v56';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class ConcertHallEngine {
  constructor({ overlayEl, getSettings, getProgress, onClaimGift, onOpenEggyEncore, onToast } = {}) {
    this.overlayEl = overlayEl;
    this.getSettings = getSettings;
    this.getProgress = getProgress;
    this.onClaimGift = onClaimGift;
    this.onOpenEggyEncore = onOpenEggyEncore;
    this.onToast = onToast;

    this.showId = 'year_end';
    this.holiday = null;
    this.playlist = [];
    this.currentIdx = 0;
    this.localMediaUrl = '';
    this.localMediaName = '';
    this.localMediaIsAudio = false;
    this.rafId = null;
    this.bursts = [];
    this.isOpen = false;
  }

  getGiftKey() {
    const year = new Date().getFullYear();
    return this.showId === 'year_end' ? `year_end_concert_${year}` : `new_year_concert_${year}`;
  }

  isGiftClaimed() {
    const p = this.getProgress ? this.getProgress() : {};
    return Boolean(p && p.holidayGiftClaimed && p.holidayGiftClaimed[this.getGiftKey()]);
  }

  getConcertConfig() {
    const s = this.getSettings ? this.getSettings() : {};
    return (s && s.dailyHomework && s.dailyHomework.concertConfig) || null;
  }

  refreshPlaylist({ resetIdx = false } = {}) {
    this.playlist = resolveConcertPlaylist(this.showId, this.getConcertConfig());
    if (resetIdx || this.currentIdx >= this.playlist.length) {
      this.currentIdx = 0;
    }
  }

  revokeLocalMedia() {
    if (this.localMediaUrl) {
      try {
        URL.revokeObjectURL(this.localMediaUrl);
      } catch (_e) {}
    }
    this.localMediaUrl = '';
    this.localMediaName = '';
    this.localMediaIsAudio = false;
  }

  open({ showId = '', holiday = null } = {}) {
    if (!this.overlayEl) return;
    this.stopEffects();
    this.revokeLocalMedia();
    this.holiday = holiday || null;
    this.showId = showId === 'year_end' || showId === 'new_year' ? showId : getDefaultConcertShowId();
    this.refreshPlaylist({ resetIdx: true });
    this.isOpen = true;
    this.overlayEl.classList.remove('hidden');
    this.render();
    this.launchFireworkBurst(2);
  }

  close() {
    this.isOpen = false;
    this.stopEffects();
    const iframe = document.getElementById('ch-bili-iframe');
    if (iframe) {
      try {
        iframe.src = 'about:blank';
      } catch (_e) {}
    }
    const localVid = document.getElementById('ch-local-video');
    if (localVid) {
      try {
        localVid.pause();
        localVid.removeAttribute('src');
        localVid.load();
      } catch (_e) {}
    }
    this.revokeLocalMedia();
    if (this.overlayEl) {
      this.overlayEl.classList.add('hidden');
      this.overlayEl.innerHTML = '';
    }
  }

  switchShow(nextShowId) {
    if (nextShowId !== 'year_end' && nextShowId !== 'new_year') return;
    this.revokeLocalMedia();
    this.showId = nextShowId;
    this.refreshPlaylist({ resetIdx: true });
    this.render();
    this.launchFireworkBurst(2);
    const sfxOn = this.getSettings?.().sfxEnabled !== false;
    playSfx(ASSET_PATHS.sfx.snap, sfxOn);
  }

  selectTrack(idx, { autoplay = 0 } = {}) {
    this.revokeLocalMedia();
    if (!this.playlist.length) this.refreshPlaylist({ resetIdx: true });
    const safeIdx = ((idx % this.playlist.length) + this.playlist.length) % this.playlist.length;
    this.currentIdx = safeIdx;
    this._autoplayNext = autoplay ? 1 : 0;
    this.render();
    this._autoplayNext = 0;
    const sfxOn = this.getSettings?.().sfxEnabled !== false;
    playSfx(ASSET_PATHS.sfx.snap, sfxOn);
  }

  renderStageMediaHtml(track) {
    if (this.localMediaUrl) {
      if (this.localMediaIsAudio) {
        return `
          <div class="ch-local-audio-box">
            <div class="ch-local-audio-ico">🎵</div>
            <strong>${escapeHtml(this.localMediaName || '本机音乐')}</strong>
            <audio id="ch-local-video" src="${this.localMediaUrl}" controls autoplay style="width:92%;"></audio>
          </div>
        `;
      }
      return `<video id="ch-local-video" class="ch-local-video" src="${this.localMediaUrl}" controls playsinline autoplay></video>`;
    }
    if (!track) {
      return `<div class="ch-empty-screen">暂时没有曲目，请家长在家长端添加 B 站 BV 号哦！</div>`;
    }
    const embedUrl = buildBilibiliEmbedUrl({
      bvid: track.bvid,
      page: track.page || 1,
      startSec: track.startSec || 0,
      autoplay: 1
    });
    return `
      <iframe
        id="ch-bili-iframe"
        class="ch-bili-iframe"
        src="${embedUrl}"
        sandbox="allow-scripts allow-same-origin allow-forms allow-presentation"
        allowfullscreen="true"
        allow="autoplay; fullscreen; encrypted-media"
        scrolling="no"
        frameborder="0"
        referrerpolicy="no-referrer-when-downgrade"
        title="${escapeHtml(track.title)}"
      ></iframe>
    `;
  }

  render() {
    if (!this.overlayEl || !this.isOpen) return;
    const show = getConcertShowById(this.showId);
    const curTrack = this.playlist[this.currentIdx] || null;
    const giftClaimed = this.isGiftClaimed();
    const watchUrl = curTrack ? buildBilibiliWatchUrl({ bvid: curTrack.bvid, page: curTrack.page || 1 }) : '#';

    const showTabsHtml = CONCERT_SHOWS.map(
      (s) => `
        <button type="button" class="ch-show-tab ${s.id === this.showId ? 'active' : ''}" data-ch-show="${s.id}">
          ${escapeHtml(s.shortLabel)}
        </button>
      `
    ).join('');

    const playlistHtml = this.playlist
      .map((t, i) => {
        const active = !this.localMediaUrl && i === this.currentIdx;
        return `
          <button type="button" class="ch-track-card ${active ? 'is-active' : ''}" data-ch-idx="${i}">
            <span class="ch-track-num">${active ? '▶' : i + 1}</span>
            <div class="ch-track-body">
              <div class="ch-track-top">
                <span class="ch-track-tag ${t.isCustom ? 'is-custom' : ''}">${t.isCustom ? '✨ 家长精选' : escapeHtml(t.tag || '精选')}</span>
                <span class="ch-track-dur">${escapeHtml(t.durationLabel || '短曲')}</span>
              </div>
              <strong class="ch-track-title">${escapeHtml(t.title)}</strong>
              <small class="ch-track-tip">${escapeHtml(t.tip || '')}</small>
            </div>
          </button>
        `;
      })
      .join('');

    this.overlayEl.innerHTML = `
      <canvas id="ch-fireworks-canvas" class="ch-fireworks-canvas" aria-hidden="true"></canvas>
      <div class="ch-shell">
        <header class="ch-topbar" style="background:${show.accentGrad};">
          <div class="ch-brand">
            <span class="ch-brand-ico">${show.icon}</span>
            <div>
              <h2>${escapeHtml(show.name)}</h2>
              <small>${escapeHtml(show.subtitle)}</small>
            </div>
          </div>
          <div class="ch-top-actions">
            <div class="ch-show-switch">${showTabsHtml}</div>
            <button type="button" id="btn-ch-confetti" class="ch-top-btn">🎆 放礼花</button>
            <button type="button" id="btn-ch-eggy" class="ch-top-btn eggy-btn">🥚 蛋仔返场</button>
            <button type="button" id="btn-ch-close" class="ch-top-btn close-btn">✕ 离开</button>
          </div>
        </header>

        <main class="ch-main-grid">
          <section class="ch-screen-col">
            <div class="ch-screen-frame">
              ${this.renderStageMediaHtml(curTrack)}
            </div>

            <div class="ch-now-bar">
              <div class="ch-now-meta">
                <span class="ch-now-pill">${
                  this.localMediaUrl
                    ? '📂 本机实拍'
                    : curTrack
                    ? `第 ${this.currentIdx + 1} / ${this.playlist.length} 首 · ${escapeHtml(curTrack.durationLabel || '')}`
                    : '暂无曲目'
                }</span>
                <strong>${escapeHtml(this.localMediaUrl ? this.localMediaName : curTrack ? curTrack.title : '')}</strong>
                <small>${escapeHtml(
                  this.localMediaUrl
                    ? '纯本地放映 · 不上传云端、不耗流量！'
                    : curTrack
                    ? `${curTrack.tip || ''}（打开自动开播；如果浏览器拦截自动声音，点左下角播放键即可，点画面绝不乱跳广告！）`
                    : ''
                )}</small>
              </div>
              <div class="ch-now-actions">
                <button type="button" id="btn-ch-next" class="tool-btn primary-fire-btn ch-next-btn">⏭ 不听完，换下一首！</button>
                <button type="button" id="btn-ch-clap" class="tool-btn ch-clap-btn">👏 鼓掌放烟花</button>
                <button type="button" id="btn-ch-gift" class="tool-btn ch-gift-btn ${giftClaimed ? 'is-claimed' : ''}">
                  ${giftClaimed ? '✨ 本场礼物已领' : '🎁 领音乐会大礼 (+80)'}
                </button>
                ${
                  !this.localMediaUrl && curTrack
                    ? `<a class="ch-ext-link" href="${watchUrl}" target="_blank" rel="noopener noreferrer">↗ B站原页打开</a>`
                    : ''
                }
              </div>
            </div>
          </section>

          <aside class="ch-playlist-col">
            <div class="ch-list-head">
              <strong>🎼 本场节目单（${this.playlist.length} 首精选${this.showId === 'new_year' ? ' · 畅听 15–20+ 分钟' : ''}）</strong>
              <small>不用从头听到尾，想听哪首点哪首</small>
            </div>
            <div class="ch-list-scroll">
              ${playlistHtml}
            </div>
            <label class="ch-local-upload-btn">
              📂 放映本机视频（学校音乐会实拍）
              <input id="ch-local-file-input" type="file" accept="video/*,audio/*" hidden />
            </label>
          </aside>
        </main>
      </div>
    `;

    this.bindEvents();
  }

  bindEvents() {
    this.overlayEl?.querySelectorAll('[data-ch-show]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextId = btn.getAttribute('data-ch-show');
        if (nextId && nextId !== this.showId) this.switchShow(nextId);
      });
    });

    this.overlayEl?.querySelectorAll('[data-ch-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.getAttribute('data-ch-idx') || '0', 10);
        this.selectTrack(idx, { autoplay: 0 });
      });
    });

    document.getElementById('btn-ch-next')?.addEventListener('click', () => {
      this.selectTrack(this.currentIdx + 1, { autoplay: 0 });
      if (this.onToast) this.onToast('⏭ 已切换下一首！点击播放器即可开始欣赏～', 2000);
    });

    const fireHandler = () => {
      const sfxOn = this.getSettings?.().sfxEnabled !== false;
      playSfx(ASSET_PATHS.sfx.ding, sfxOn);
      this.launchFireworkBurst(3);
      if (this.onToast) this.onToast('👏 啪啪啪！Super Haley 和全场观众一起鼓掌放礼花！', 2200);
    };
    document.getElementById('btn-ch-clap')?.addEventListener('click', fireHandler);
    document.getElementById('btn-ch-confetti')?.addEventListener('click', fireHandler);

    document.getElementById('btn-ch-gift')?.addEventListener('click', () => {
      const giftKey = this.getGiftKey();
      const label = this.showId === 'year_end' ? '年终音乐会' : '新年音乐会';
      if (this.onClaimGift) {
        this.onClaimGift(
          { ...(this.holiday || {}), id: this.showId === 'year_end' ? 'year_end_concert' : 'new_year_concert', nameCn: label, giftEnergy: 80 },
          giftKey
        );
      }
      this.launchFireworkBurst(4);
      const btn = document.getElementById('btn-ch-gift');
      if (btn) {
        btn.textContent = '✨ 本场礼物已领';
        btn.classList.add('is-claimed');
      }
    });

    document.getElementById('btn-ch-eggy')?.addEventListener('click', () => {
      if (typeof this.onOpenEggyEncore === 'function') {
        this.onOpenEggyEncore();
      }
    });

    document.getElementById('btn-ch-close')?.addEventListener('click', () => this.close());

    document.getElementById('ch-local-file-input')?.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      this.revokeLocalMedia();
      this.localMediaUrl = URL.createObjectURL(file);
      this.localMediaName = file.name || '学校音乐会实拍';
      this.localMediaIsAudio = String(file.type || '').startsWith('audio/');
      this.render();
      this.launchFireworkBurst(3);
      if (this.onToast) this.onToast(`🎬 开始本机放映：${this.localMediaName}`, 2600);
    });
  }

  stopEffects() {
    if (this.rafId) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.bursts = [];
  }

  launchFireworkBurst(waveCount = 2) {
    const canvas = document.getElementById('ch-fireworks-canvas');
    if (!canvas) return;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const colors = ['#ffd54f', '#ff4081', '#00e5ff', '#76ff03', '#ff6e40', '#ea80fc'];

    for (let w = 0; w < waveCount; w++) {
      const cx = (0.16 + Math.random() * 0.68) * canvas.width;
      const cy = (0.16 + Math.random() * 0.44) * canvas.height;
      const count = 28;
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.25;
        const spd = 2.4 + Math.random() * 4.8;
        this.bursts.push({
          x: cx,
          y: cy,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 0.6,
          life: 1,
          decay: 0.014 + Math.random() * 0.012,
          r: 2.5 + Math.random() * 3.5,
          color: colors[(i + w) % colors.length]
        });
      }
    }

    if (this.rafId) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const tick = () => {
      if (!this.isOpen || !document.getElementById('ch-fireworks-canvas')) {
        this.rafId = null;
        return;
      }
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      this.bursts = this.bursts.filter((p) => p.life > 0.02);
      for (const p of this.bursts) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.085;
        p.vx *= 0.985;
        p.life -= p.decay;
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      if (this.bursts.length > 0) {
        this.rafId = window.requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        this.rafId = null;
      }
    };
    this.rafId = window.requestAnimationFrame(tick);
  }
}
