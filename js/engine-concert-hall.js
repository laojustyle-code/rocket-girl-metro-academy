// ============================================================================
// engine-concert-hall.js — 大都会跨年与新春三场次音乐会交互剧场 (v57)
// - 场次 1：12.31「年终超英场」
// - 场次 2：1.1–1.3「新春交响场」
// - 场次 3：🎤「新春专场 ·《唐宋好声音》诗词说唱演唱会」（做完数学题来听歌学诗词！）
//   · 支持粘贴 B 站《唐宋好声音》BV 号/链接或导入本机视频/音频，按诗人精准跳段播放
//   · 9 组唐宋诗人/词人依次登台：讲人物趣事、赏说唱金句、玩听唱彩蛋、踩国风鼓点背名篇
//   · 深度联动百首诗画馆讯飞语音背诵 + 爆灯奖励「🦅 诗仙金鹰羽毛」反哺小鸟世界！
// ============================================================================

import { ASSET_PATHS } from './config.js?v=v56';
import { playSfx, stopVoice } from './asset-manager.js?v=v56';
import {
  CONCERT_SHOWS,
  getConcertShowById,
  getDefaultConcertShowId,
  resolveConcertPlaylist,
  parseBilibiliInput,
  buildBilibiliEmbedUrl,
  buildBilibiliWatchUrl,
  loadTangSongMediaPref,
  saveTangSongMediaPref
} from './concert-hall-data.js?v=v58';

let TANGSONG_PACK_CACHE = null;
const FULL_CONCERT_WATCHED_KEY = 'rg_tangsong_full_watched_v1';

function isFullConcertWatched() {
  try {
    return window.localStorage.getItem(FULL_CONCERT_WATCHED_KEY) === '1';
  } catch (_e) {
    return false;
  }
}

function markFullConcertWatched() {
  try {
    window.localStorage.setItem(FULL_CONCERT_WATCHED_KEY, '1');
  } catch (_e) {}
}

async function loadTangSongPack() {
  if (TANGSONG_PACK_CACHE) return TANGSONG_PACK_CACHE;
  const resp = await fetch('data/tangsong_concert_pack.json?v=v69');
  if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
  TANGSONG_PACK_CACHE = await resp.json();
  return TANGSONG_PACK_CACHE;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// 内置国风 Hip-Hop 说唱节拍器（92 BPM 五声音阶 + 轻快鼓点，陪孩子踩节奏背古诗！）
class GuofengRapBeatPlayer {
  constructor() {
    this.ctx = null;
    this.timerId = null;
    this.step = 0;
    this.playing = false;
  }

  start() {
    if (this.playing) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!this.ctx) this.ctx = new AC();
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      this.playing = true;
      this.step = 0;
      const stepMs = Math.round((60 / 92 / 2) * 1000); // 8分音符步进
      this.tick();
      this.timerId = window.setInterval(() => this.tick(), stepMs);
    } catch (_e) {
      this.playing = false;
    }
  }

  stop() {
    this.playing = false;
    if (this.timerId) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  tick() {
    if (!this.playing || !this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const s = this.step % 8;

    // 踢鼓（Boom）：第 0、3、4 拍
    if (s === 0 || s === 3 || s === 4) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(145, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.12);
      g.gain.setValueAtTime(0.26, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.15);
    }

    // 军鼓（Bap）：第 2、6 拍
    if (s === 2 || s === 6) {
      const len = Math.floor(ctx.sampleRate * 0.1);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const flt = ctx.createBiquadFilter();
      flt.type = 'highpass';
      flt.frequency.value = 1100;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.16, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      src.connect(flt);
      flt.connect(g);
      g.connect(ctx.destination);
      src.start(now);
    }

    // 古筝五声弹拨点缀（宫商角徵羽：D4 E4 F#4 A4 B4）
    const guzhengNotes = [293.66, 0, 329.63, 369.99, 440.0, 0, 493.88, 369.99];
    const freq = guzhengNotes[s];
    if (freq > 0) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(0.075, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.25);
    }

    this.step += 1;
  }
}

export class ConcertHallEngine {
  constructor({
    overlayEl,
    getSettings,
    getProgress,
    onClaimGift,
    onOpenEggyEncore,
    onOpenPoemById,
    onPoetEncoreCleared,
    onGoBirdRescue,
    onToast
  } = {}) {
    this.overlayEl = overlayEl;
    this.getSettings = getSettings;
    this.getProgress = getProgress;
    this.onClaimGift = onClaimGift;
    this.onOpenEggyEncore = onOpenEggyEncore;
    this.onOpenPoemById = onOpenPoemById || null;
    this.onPoetEncoreCleared = onPoetEncoreCleared || null;
    this.onGoBirdRescue = onGoBirdRescue || null;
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

    // 唐宋好声音专场状态
    this.tangSongPack = null;
    this.tangSongMode = 'full'; // 'full' = 最开始完整版全集（11:42）；'poet' = 单人诗人精讲与背诵
    this.fullConcertFallbackBili = false;
    this.fullConcertStartSec = 0;
    this.poetIdx = 0;
    this.tangSongBiliPref = loadTangSongMediaPref();
    this.tangSongPreferFull = false; // true=强制看B站/本机整场原片；false=优先播当前诗人专属精讲视频
    this.poetQuizPicked = {}; // poetId -> idx
    this.blindMaskMap = {}; // workKey -> boolean
    this.parentPreviewUnlocked = false;
    this.beatPlayer = new GuofengRapBeatPlayer();

    // v69 电影级互动「导演注解版」状态
    this.directorAnnotatedMode = true; // 默认开启：完整听完一段再柔焦切镜精讲领读
    this.activeBreak = null;
    this.breakPhase = 'idle'; // 'idle' | 'intro' | 'recite_intro' | 'recite_read' | 'recite_repeat' | 'done'
    this.breakLineIdx = -1;
    this.breakRepeatRemainSec = 0;
    this.triggeredBreaks = new Set();
    this.activeFlyNoteId = '';
    this.annotVoiceAudio = null;
    this.annotBgmAudio = null;
    this.breakTimers = [];
    this._breakFadeRaf = null;
    this._breakProgressTimer = null;
    this._breakRunToken = 0;
    this._annotResumeTargetSec = null;
    this.annotAutoplayBlocked = false;
  }

  getGiftKey() {
    const year = new Date().getFullYear();
    if (this.showId === 'tang_song') return `tang_song_concert_${year}`;
    return this.showId === 'year_end' ? `year_end_concert_${year}` : `new_year_concert_${year}`;
  }

  isGiftClaimed() {
    const p = this.getProgress ? this.getProgress() : {};
    return Boolean(p && p.holidayGiftClaimed && p.holidayGiftClaimed[this.getGiftKey()]);
  }

  isPoetEncoreDone(poetId) {
    const p = this.getProgress ? this.getProgress() : {};
    return Boolean(p && p.holidayGiftClaimed && p.holidayGiftClaimed[`tangsong_poet_${poetId}`]);
  }

  getMathBirdSolvedCount() {
    const p = this.getProgress ? this.getProgress() : {};
    const arr = p?.completedQuests?.bird_rescue;
    return Array.isArray(arr) ? arr.length : 0;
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

  async open({ showId = '', holiday = null, initialPoetId = '', fromBirdRescue = false } = {}) {
    if (!this.overlayEl) return;
    this.stopEffects();
    this.beatPlayer.stop();
    this.revokeLocalMedia();
    this.holiday = holiday || null;
    this.showId =
      showId === 'year_end' || showId === 'new_year' || showId === 'tang_song'
        ? showId
        : getDefaultConcertShowId();
    if (fromBirdRescue) this.parentPreviewUnlocked = true;
    this.tangSongBiliPref = loadTangSongMediaPref();

    if (this.showId === 'tang_song') {
      await this.ensureTangSongLoaded(initialPoetId);
      if (initialPoetId) {
        this.tangSongMode = 'poet';
      } else {
        this.tangSongMode = 'full';
        this.fullConcertFallbackBili = false;
        this.fullConcertStartSec = 0;
      }
    } else {
      this.refreshPlaylist({ resetIdx: true });
    }

    this.isOpen = true;
    this.overlayEl.classList.remove('hidden');
    this.render();
    this.launchFireworkBurst(2);
  }

  async ensureTangSongLoaded(initialPoetId = '') {
    if (!this.tangSongPack) {
      try {
        this.tangSongPack = await loadTangSongPack();
      } catch (_e) {
        this.tangSongPack = { poets: [] };
      }
    }
    const poets = this.tangSongPack?.poets || [];
    if (initialPoetId) {
      const idx = poets.findIndex((p) => p.id === initialPoetId);
      if (idx >= 0) this.poetIdx = idx;
    } else if (this.poetIdx >= poets.length) {
      this.poetIdx = 0;
    }
  }

  close() {
    this.isOpen = false;
    this.stopEffects();
    this.stopDirectorAnnotation({ resetTriggered: true });
    this.beatPlayer.stop();
    try {
      stopVoice();
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    } catch (_e) {}
    const iframe = document.getElementById('ch-bili-iframe');
    if (iframe) {
      try {
        iframe.src = 'about:blank';
      } catch (_e) {}
    }
    ['ch-local-video', 'ch-full-concert-video', 'ch-poet-video'].forEach((vidId) => {
      const vidEl = document.getElementById(vidId);
      if (vidEl) {
        try {
          vidEl.pause();
          vidEl.removeAttribute('src');
          vidEl.load();
        } catch (_e) {}
      }
    });
    this.revokeLocalMedia();
    if (this.overlayEl) {
      this.overlayEl.classList.add('hidden');
      this.overlayEl.innerHTML = '';
    }
  }

  async switchShow(nextShowId) {
    if (!['year_end', 'new_year', 'tang_song'].includes(nextShowId)) return;
    this.stopDirectorAnnotation({ resetTriggered: true });
    this.beatPlayer.stop();
    this.revokeLocalMedia();
    this.showId = nextShowId;
    if (nextShowId === 'tang_song') {
      await this.ensureTangSongLoaded();
      this.tangSongMode = 'full';
      this.fullConcertFallbackBili = false;
      this.fullConcertStartSec = 0;
    } else {
      this.refreshPlaylist({ resetIdx: true });
    }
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

  selectFullConcert() {
    this.stopDirectorAnnotation({ resetTriggered: false });
    this.tangSongMode = 'full';
    this.fullConcertFallbackBili = false;
    this.fullConcertStartSec = 0;
    const sfxOn = this.getSettings?.().sfxEnabled !== false;
    playSfx(ASSET_PATHS.sfx.snap, sfxOn);
    this.render();
  }

  selectPoet(idx) {
    const poets = this.tangSongPack?.poets || [];
    if (!poets.length) return;
    this.stopDirectorAnnotation({ resetTriggered: false });
    this.tangSongMode = 'poet';
    this.tangSongPreferFull = false;
    this.poetIdx = ((idx % poets.length) + poets.length) % poets.length;
    const curPoet = poets[this.poetIdx];
    const sfxOn = this.getSettings?.().sfxEnabled !== false;
    playSfx(ASSET_PATHS.sfx.snap, sfxOn);

    // 若已导入本机视频/音频，平滑定位到该诗人时间戳；否则重绘刷新外链或舞台卡
    const localVid = document.getElementById('ch-local-video');
    if (this.localMediaUrl && localVid && Number.isFinite(curPoet?.startSec)) {
      this.render();
      window.setTimeout(() => {
        const v = document.getElementById('ch-local-video');
        if (v) {
          try {
            v.currentTime = Math.max(0, Number(curPoet.startSec || 0));
            v.play().catch(() => {});
          } catch (_e) {}
        }
      }, 60);
    } else {
      this.render();
    }
  }

  speakChinese(text) {
    try {
      if (!window.speechSynthesis) return;
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(String(text || ''));
      u.lang = 'zh-CN';
      u.rate = 0.94;
      window.speechSynthesis.speak(u);
    } catch (_e) {}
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
    if (this.showId === 'tang_song') {
      this.renderTangSongShow();
      return;
    }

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

  // ==========================================================================
  // 专场 3：2027 新春专场 ·《唐宋好声音》诗词说唱演唱会
  // ==========================================================================
  renderTangSongShow() {
    const show = getConcertShowById('tang_song');
    const pack = this.tangSongPack || { poets: [] };
    const poets = Array.isArray(pack.poets) ? pack.poets : [];
    const curPoet = poets[this.poetIdx] || null;
    const fullInfo = pack.fullConcert || {
      title: '六神磊磊《唐宋好声音》完整高清版（全集 11:42）',
      shortTitle: '完整版全集 · 先从头看一遍！',
      subtitle: '23 位唐宋顶流同台飙歌 · 看完再点下方诗人逐个精讲背古诗',
      durationLabel: '11:42',
      videoUrl: 'assets/video/tangsong/full_concert.mp4',
      bvid: 'BV1gE1ZzLE8B',
      intro: '先从头到尾完整看一遍整场演唱会！',
      chapters: []
    };
    const isFullMode = this.tangSongMode === 'full';
    const fullWatched = isFullConcertWatched();
    const mathSolved = this.getMathBirdSolvedCount();
    const mathReady = mathSolved >= 2;
    const showGateNotice = !mathReady && !this.parentPreviewUnlocked;
    const encoreCount = poets.filter((p) => this.isPoetEncoreDone(p.id)).length;
    const giftClaimed = this.isGiftClaimed();

    // 优先使用家长为 tang_song 场次配置的自定义 BV，或用户在剧场内直接粘贴的 BV
    const customTracks = resolveConcertPlaylist('tang_song', this.getConcertConfig());
    const activeBili = this.tangSongBiliPref || (customTracks.length > 0 ? customTracks[0] : null);

    const showTabsHtml = CONCERT_SHOWS.map(
      (s) => `
        <button type="button" class="ch-show-tab ${s.id === this.showId ? 'active' : ''}" data-ch-show="${s.id}">
          ${escapeHtml(s.shortLabel)}
        </button>
      `
    ).join('');

    // 左侧大银幕（完整版开场模式优先播内置 11:42 流式完整版；单人诗人模式优先播专属精讲微电影）
    const hasPoetVideo = Boolean(curPoet && curPoet.videoUrl);
    const showingPoetVideo = !isFullMode && hasPoetVideo && !this.tangSongPreferFull && !this.localMediaUrl;
    let stageScreenHtml = '';
    if (isFullMode) {
      if (this.localMediaUrl) {
        stageScreenHtml = this.localMediaIsAudio
          ? `<div class="ch-local-audio-box"><div class="ch-local-audio-ico">🎵</div><strong>${escapeHtml(this.localMediaName || '唐宋好声音音频')}</strong><audio id="ch-local-video" src="${this.localMediaUrl}" controls autoplay style="width:92%;"></audio></div>`
          : `<video id="ch-local-video" class="ch-local-video" src="${this.localMediaUrl}" controls playsinline autoplay></video>`;
      } else if (!this.fullConcertFallbackBili && fullInfo.videoUrl) {
        stageScreenHtml = `
          <div class="ts-poet-video-wrap">
            <video id="ch-full-concert-video" class="ch-local-video" src="${escapeHtml(fullInfo.videoUrl)}" controls playsinline autoplay></video>
            <span id="ts-mode-status-pill" class="ts-poet-video-pill is-full ${this.directorAnnotatedMode ? 'is-annot-on' : 'is-pure'}">
              ${this.directorAnnotatedMode ? '✨ 导演注解版 · 唱完一段自动柔焦精讲' : '🎵 纯享原片 · 11:42 一气呵成'}
            </span>
            <div id="ts-fly-note-slot" class="ts-fly-note-slot" aria-live="polite"></div>
            <div id="ts-director-stage" class="ts-director-stage" aria-live="polite"></div>
          </div>
        `;
      } else {
        const fbBvid = activeBili?.bvid || fullInfo.bvid || 'BV1gE1ZzLE8B';
        const embedUrl = buildBilibiliEmbedUrl({
          bvid: fbBvid,
          page: activeBili?.page || 1,
          startSec: Number(this.fullConcertStartSec || 0),
          autoplay: 1
        });
        stageScreenHtml = `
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
            title="${escapeHtml(fullInfo.title || '唐宋好声音完整版')}"
          ></iframe>
        `;
      }
    } else if (showingPoetVideo) {
      stageScreenHtml = `
        <div class="ts-poet-video-wrap">
          <video id="ch-poet-video" class="ch-local-video" src="${escapeHtml(curPoet.videoUrl)}" controls playsinline autoplay></video>
          <span class="ts-poet-video-pill">🎬 ${escapeHtml(curPoet.name)} · 专属精讲微电影</span>
        </div>
      `;
    } else if (this.localMediaUrl) {
      stageScreenHtml = this.localMediaIsAudio
        ? `
          <div class="ts-neon-stage" style="background:${curPoet?.accentGrad || show.accentGrad};">
            <div class="ts-stage-head">
              <span class="ts-stage-pill">${escapeHtml(curPoet?.dynasty || '唐宋')} · ${escapeHtml(curPoet?.stageTag || '说唱现场')}</span>
              <strong>${curPoet?.avatarEmoji || '🎤'} ${escapeHtml(curPoet?.name || '')}</strong>
            </div>
            <blockquote class="ts-rap-quote">${escapeHtml(curPoet?.rapQuote || '')}</blockquote>
            <audio id="ch-local-video" src="${this.localMediaUrl}" controls autoplay style="width:90%;margin-top:10px;"></audio>
          </div>
        `
        : `<video id="ch-local-video" class="ch-local-video" src="${this.localMediaUrl}" controls playsinline autoplay></video>`;
    } else if (activeBili && activeBili.bvid) {
      const embedUrl = buildBilibiliEmbedUrl({
        bvid: activeBili.bvid,
        page: activeBili.page || 1,
        startSec: Number(curPoet?.startSec || 0),
        autoplay: 1
      });
      stageScreenHtml = `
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
          title="${escapeHtml(activeBili.title || '唐宋好声音')}"
        ></iframe>
      `;
    } else if (curPoet) {
      stageScreenHtml = `
        <div class="ts-neon-stage ${this.beatPlayer.playing ? 'is-beating' : ''}" style="background:${curPoet.accentGrad};">
          <div class="ts-stage-glow"></div>
          <div class="ts-stage-head">
            <span class="ts-stage-pill">第 ${curPoet.order} 位登台 · ${escapeHtml(curPoet.dynasty)} · ${escapeHtml(curPoet.stageTag)}</span>
            <span class="ts-stage-pill">六神磊磊《唐宋好声音》互动舞台</span>
          </div>
          <div class="ts-stage-hero-row">
            <div class="ts-poet-badge">${curPoet.avatarEmoji}</div>
            <div>
              <h3>${escapeHtml(curPoet.name)}</h3>
              <p>${escapeHtml(curPoet.title)}</p>
            </div>
          </div>
          <blockquote class="ts-rap-quote">${escapeHtml(curPoet.rapQuote)}</blockquote>
          <div class="ts-rap-source">✨ 典故揭秘：${escapeHtml(curPoet.rapSourceNote)}</div>
          <div class="ts-equalizer" aria-hidden="true">
            <span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span>
          </div>
        </div>
      `;
    }

    // 当前登台诗人的代表作卡片（可遮字盲背、踩鼓点范读、一键进百首诗画馆讯飞测评）
    const worksHtml = (curPoet?.works || [])
      .map((w, wi) => {
        const wKey = `${curPoet.id}_${wi}`;
        const masked = Boolean(this.blindMaskMap[wKey]);
        const linesHtml = (w.rhythmLines || w.lines || [])
          .map((line) => {
            if (!masked) return `<div class="ts-poem-line">${escapeHtml(line)}</div>`;
            const pure = String(line).replace(/\s*\/\s*/g, '');
            const firstTwo = pure.slice(0, 2);
            return `<div class="ts-poem-line is-masked"><strong>${escapeHtml(firstTwo)}</strong><span>＿＿＿＿＿＿</span></div>`;
          })
          .join('');
        return `
          <div class="ts-work-card">
            <div class="ts-work-head">
              <div>
                <strong>📜《${escapeHtml(w.title)}》</strong>
                <small>[${escapeHtml(w.dynasty)}] ${escapeHtml(w.author)} · ${escapeHtml(w.gradeTag || '')}</small>
              </div>
              <div class="ts-work-btns">
                <button type="button" class="ts-mini-btn" data-ts-read-work="${wi}">🔊 范读</button>
                <button type="button" class="ts-mini-btn ${masked ? 'active' : ''}" data-ts-mask-work="${wKey}">
                  ${masked ? '👀 亮出诗句' : '🙈 遮字盲背'}
                </button>
                ${
                  w.poemId
                    ? `<button type="button" class="ts-mini-btn primary" data-ts-open-poem="${escapeHtml(w.poemId)}">🎙️ 进诗画馆语音背诵</button>`
                    : ''
                }
              </div>
            </div>
            <div class="ts-poem-lines">${linesHtml}</div>
            <p class="ts-work-story">📖 ${escapeHtml(w.story || '')}</p>
          </div>
        `;
      })
      .join('');

    // 听唱趣味彩蛋问答
    const q = curPoet?.quiz || null;
    const pickedIdx = curPoet ? this.poetQuizPicked[curPoet.id] : undefined;
    const quizPassed = curPoet && (this.isPoetEncoreDone(curPoet.id) || (q && pickedIdx === q.answerIndex));
    const quizHtml = q
      ? `
        <div class="ts-quiz-box ${quizPassed ? 'is-passed' : ''}">
          <div class="ts-quiz-title">🎯 听唱抓彩蛋（答对给 ${escapeHtml(curPoet.name)} 爆灯，再送小鸟世界 1 根 🦅 诗仙金羽！）</div>
          <p class="ts-quiz-q">${escapeHtml(q.question)}</p>
          <div class="ts-quiz-opts">
            ${(q.options || [])
              .map((opt, oi) => {
                let cls = 'ts-quiz-opt';
                if (quizPassed && oi === q.answerIndex) cls += ' is-right';
                else if (pickedIdx === oi && oi !== q.answerIndex) cls += ' is-wrong';
                return `<button type="button" class="${cls}" data-ts-quiz-opt="${oi}">${escapeHtml(opt)}</button>`;
              })
              .join('')}
          </div>
          ${quizPassed ? `<div class="ts-quiz-fb">🔥 ${escapeHtml(q.feedback)}（已送出 🦅 诗仙金羽！）</div>` : ''}
        </div>
      `
      : '';

    // 唐宋八大家彩蛋速记条（在压轴苏轼页展示）
    const eightHtml = curPoet?.eightMastersBadge
      ? `
        <div class="ts-eight-box">
          <strong>${escapeHtml(curPoet.eightMastersBadge.title)}</strong>
          <p>${escapeHtml(curPoet.eightMastersBadge.formula)}</p>
          <div class="ts-eight-links">
            ${(curPoet.eightMastersBadge.linkedPoems || [])
              .map(
                (lp) =>
                  `<button type="button" class="ts-mini-btn primary" data-ts-open-poem="${escapeHtml(lp.poemId)}">🎙️ 去背 ${escapeHtml(lp.label)}</button>`
              )
              .join('')}
          </div>
        </div>
      `
      : '';

    // 右侧置顶：完整版全集大卡 + 9 位登台诗人节目单
    const fullPinHtml = `
      <button type="button" class="ch-track-card ts-full-pin-item ${isFullMode ? 'is-active' : ''} ${fullWatched ? 'is-encore' : ''}" data-ts-full="1">
        <span class="ch-track-num ts-full-pin-ico">🎬</span>
        <div class="ch-track-body">
          <div class="ch-track-top">
            <span class="ch-track-tag ts-full-pin-tag">🔥 开场必看 · 完整全集</span>
            <span class="ch-track-dur">${escapeHtml(fullInfo.durationLabel || '11:42')}${fullWatched ? ' · ✅已看完' : ''}</span>
          </div>
          <strong class="ch-track-title">《唐宋好声音》完整高清版（全集）</strong>
          <small class="ch-track-tip">先从头到尾看一遍！23 位唐宋顶流同台开唱</small>
        </div>
      </button>
    `;

    const lineupHtml =
      fullPinHtml +
      poets
        .map((p, idx) => {
          const active = !isFullMode && idx === this.poetIdx;
          const done = this.isPoetEncoreDone(p.id);
          return `
          <button type="button" class="ch-track-card ts-poet-item ${active ? 'is-active' : ''} ${done ? 'is-encore' : ''}" data-ts-poet="${idx}">
            <span class="ch-track-num" style="background:${active ? p.accentColor : ''};">${p.avatarEmoji}</span>
            <div class="ch-track-body">
              <div class="ch-track-top">
                <span class="ch-track-tag">${escapeHtml(p.dynasty)} · ${escapeHtml(p.stageTag)}</span>
                <span class="ch-track-dur">${p.videoUrl ? '🎬 精讲' : ''}${done ? ' 🔥已爆灯' : p.videoUrl ? '' : `第 ${p.order} 棒`}</span>
              </div>
              <strong class="ch-track-title">${escapeHtml(p.name)}</strong>
              <small class="ch-track-tip">${escapeHtml(p.title)}</small>
            </div>
          </button>
        `;
        })
        .join('');

    this.overlayEl.innerHTML = `
      <canvas id="ch-fireworks-canvas" class="ch-fireworks-canvas" aria-hidden="true"></canvas>
      <div class="ch-shell ts-concert-shell">
        <header class="ch-topbar" style="background:${show.accentGrad};">
          <div class="ch-brand">
            <span class="ch-brand-ico">${show.icon}</span>
            <div>
              <h2>${escapeHtml(show.name)}</h2>
              <small>先做数学题 → 做完来听六神磊磊《唐宋好声音》，每位诗人登台介绍人物 & 踩鼓点背古诗！</small>
            </div>
          </div>
          <div class="ch-top-actions">
            <div class="ch-show-switch">${showTabsHtml}</div>
            <button type="button" id="btn-ts-beat" class="ch-top-btn ${this.beatPlayer.playing ? 'is-beating-btn' : ''}">
              🥁 ${this.beatPlayer.playing ? '停国风鼓点' : '开说唱鼓点'}
            </button>
            <button type="button" id="btn-ch-confetti" class="ch-top-btn">🎆 放礼花</button>
            <button type="button" id="btn-ch-close" class="ch-top-btn close-btn">✕ 离开</button>
          </div>
        </header>

        ${
          showGateNotice
            ? `
              <div class="ts-math-first-banner">
                <div>
                  <strong>📐 约定好先做数学题再听歌哦！</strong>
                  <span>你现在在小鸟世界已经破案 <strong>${mathSolved} / 30</strong> 题（做完 2 题弹射 1 轮小鸟就立刻解锁 VIP 贵宾听歌席！）</span>
                </div>
                <div class="ts-gate-btns">
                  <button type="button" id="btn-ts-go-math" class="ts-gate-primary">🏝️ 先去小鸟世界做数学题 ▶</button>
                  <button type="button" id="btn-ts-parent-preview" class="ts-gate-ghost">🔓 家长伴学/先配链接</button>
                </div>
              </div>
            `
            : `
              <div class="ts-math-first-banner is-unlocked">
                <div>
                  <strong>🎉 ${mathReady ? `太棒啦！小鸟数学已破案 ${mathSolved}/30 题，VIP 新春诗词演唱席已点亮！` : '👨‍👦 家长伴学模式已开启，可先配好《唐宋好声音》视频链接与节目单！'}</strong>
                  <span>已为 <strong>${encoreCount} / ${poets.length}</strong> 位唐宋诗人爆灯（每爆灯 1 位送小鸟世界 1 根 🦅 诗仙金羽）</span>
                </div>
                <div class="ts-gate-btns">
                  <button type="button" id="btn-ts-go-math" class="ts-gate-primary">🐦 回小鸟世界用金羽打反派 ▶</button>
                </div>
              </div>
            `
        }

        <main class="ch-main-grid ts-main-grid">
          <section class="ch-screen-col ts-left-col">
            <div class="ch-screen-frame ts-stage-frame ${isFullMode ? 'is-full-cinema' : ''}">
              ${stageScreenHtml}
            </div>

            <!-- 模式切换开关 / 一键绑定 B 站《唐宋好声音》链接工具条 -->
            <div class="ts-bili-bar">
              ${
                isFullMode
                  ? `
                    <div class="ts-mode-toggle" role="group" aria-label="播放模式切换">
                      <button type="button" id="btn-ts-mode-annot" class="ts-mode-btn ${this.directorAnnotatedMode ? 'active' : ''}">✨ 导演注解版</button>
                      <button type="button" id="btn-ts-mode-pure" class="ts-mode-btn is-pure ${!this.directorAnnotatedMode ? 'active' : ''}">🎵 纯享原片</button>
                    </div>
                    <button type="button" id="btn-ts-start-first-poet" class="ts-mini-btn primary">⏭ 去看单人诗人馆 ▶</button>
                    <button type="button" id="btn-ts-toggle-full-source" class="ts-mini-btn ${this.fullConcertFallbackBili ? 'gold' : ''}">
                      ${this.fullConcertFallbackBili ? '🎬 切回内置高清完整版' : '📺 B站备用'}
                    </button>
                  `
                  : `
                    <button type="button" id="btn-ts-back-full" class="ts-mini-btn gold">🎬 回看 11:42 完整版</button>
                    ${
                      hasPoetVideo
                        ? `<button type="button" id="btn-ts-toggle-poet-video" class="ts-mini-btn ${showingPoetVideo ? 'primary' : 'gold'}">${
                            showingPoetVideo ? '📺 切看整场/霓虹舞台' : '🎬 播放本诗人专属精讲视频'
                          }</button>`
                        : ''
                    }
                  `
              }
              <input
                type="text"
                id="ts-bili-input"
                class="ts-bili-input"
                placeholder="粘贴 B 站《唐宋好声音》分享文案或 BV 号（自动记住，下次直接播）"
                value="${escapeHtml(activeBili?.bvid || '')}"
              />
              <button type="button" id="btn-ts-save-bili" class="ts-mini-btn primary">🔗 绑定播放</button>
              ${activeBili?.bvid ? `<button type="button" id="btn-ts-clear-bili" class="ts-mini-btn">🎨 切回霓虹舞台</button>` : ''}
              <a class="ts-mini-btn" href="https://search.bilibili.com/all?keyword=%E5%85%AD%E7%A5%9E%E7%A3%8A%E7%A3%8A+%E5%94%90%E5%AE%8B%E5%A5%BD%E5%A3%B0%E9%9F%B3" target="_blank" rel="noopener noreferrer">🔍 去B站搜原片</a>
            </div>

            <!-- 完整版开场导览与 8 回合跳播 / 或单人诗人档案详情 -->
            ${
              isFullMode
                ? `
                  <div class="ts-poet-detail-scroll">
                    <div class="ts-intro-card ts-full-intro-card">
                      <div class="ts-intro-head">
                        <strong>🎤 第一步：先把 11 分 42 秒完整版全部看一遍！${fullWatched ? '（✅ 已看完）' : ''}</strong>
                        <div style="display:flex;gap:6px;flex-wrap:wrap;">
                          <button type="button" id="btn-ch-gift" class="ts-mini-btn ${giftClaimed ? '' : 'gold'}">
                            ${giftClaimed ? '✨ 新春大礼已领' : '🎁 领专场大礼 (+80)'}
                          </button>
                        </div>
                      </div>
                      <p class="ts-intro-text">${escapeHtml(fullInfo.intro || '')}</p>
                    </div>

                    <div class="ts-chapters-box">
                      <div class="ts-chapters-head">🎬 7 大回合 + 尾声大合唱（点卡片听完整一段 · 点「✨ 听精讲」立刻柔焦领读）</div>
                      <div class="ts-chapters-grid">
                        ${(fullInfo.chapters || [])
                          .map((c) => {
                            const doneBreak = c.breakId && this.triggeredBreaks.has(c.breakId);
                            return `
                              <div class="ts-chapter-card ${doneBreak ? 'is-done' : ''}">
                                <button type="button" class="ts-chapter-jump" data-ts-seek-sec="${Number(c.sec || 0)}">
                                  <strong>${escapeHtml(c.label)}</strong>
                                  <small>${escapeHtml(c.sub || '')}</small>
                                </button>
                                ${
                                  c.breakId
                                    ? `<button type="button" class="ts-chapter-note-btn" data-ts-open-break="${escapeHtml(c.breakId)}">${doneBreak ? '🔁 再读' : '✨ 听精讲'}</button>`
                                    : ''
                                }
                              </div>
                            `;
                          })
                          .join('')}
                      </div>
                    </div>

                    <div class="ts-next-poet-tip">
                      <span>✨ 完整版看完后，点右侧任意一位诗人，就能看他的 <strong>1 分钟专属精讲微电影 + 慢速领读背古诗 + 爆灯赚 🦅 诗仙金羽</strong>！</span>
                    </div>
                  </div>
                `
                : curPoet
                ? `
                  <div class="ts-poet-detail-scroll">
                    <div class="ts-intro-card">
                      <div class="ts-intro-head">
                        <strong>${curPoet.avatarEmoji} 认识诗人：${escapeHtml(curPoet.name)}（${escapeHtml(curPoet.dynasty)}）</strong>
                        <div style="display:flex;gap:6px;flex-wrap:wrap;">
                          <button type="button" id="btn-ts-speak-intro" class="ts-mini-btn">🔊 听人物故事</button>
                          <button type="button" id="btn-ts-next-poet" class="ts-mini-btn primary">⏭ 下一位诗人登台</button>
                          <button type="button" id="btn-ch-gift" class="ts-mini-btn ${giftClaimed ? '' : 'gold'}">
                            ${giftClaimed ? '✨ 新春大礼已领' : '🎁 领专场大礼 (+80)'}
                          </button>
                        </div>
                      </div>
                      <p class="ts-intro-text">${escapeHtml(curPoet.introKid)}</p>
                    </div>

                    ${quizHtml}
                    <div class="ts-works-list">${worksHtml}</div>
                    ${eightHtml}
                  </div>
                `
                : ''
            }
          </section>

          <aside class="ch-playlist-col">
            <div class="ch-list-head">
              <strong>🎤 节目单（完整版开场 + ${poets.length} 组诗人精讲）</strong>
              <small>推荐先看第 1 个完整版全集，再逐个听诗人精讲背古诗！</small>
            </div>
            <div class="ch-list-scroll">
              ${lineupHtml}
            </div>
            <label class="ch-local-upload-btn">
              📂 导入本机《唐宋好声音》视频/音频（自动按诗人跳段）
              <input id="ch-local-file-input" type="file" accept="video/*,audio/*" hidden />
            </label>
          </aside>
        </main>
      </div>
    `;

    this.bindTangSongEvents(curPoet, poets);
  }

  bindTangSongEvents(curPoet, poets) {
    this.overlayEl?.querySelectorAll('[data-ch-show]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextId = btn.getAttribute('data-ch-show');
        if (nextId && nextId !== this.showId) this.switchShow(nextId);
      });
    });

    this.overlayEl?.querySelectorAll('[data-ts-full]').forEach((btn) => {
      btn.addEventListener('click', () => this.selectFullConcert());
    });

    document.getElementById('btn-ts-back-full')?.addEventListener('click', () => {
      this.selectFullConcert();
    });

    document.getElementById('btn-ts-start-first-poet')?.addEventListener('click', () => {
      this.selectPoet(0);
    });

    document.getElementById('btn-ts-toggle-full-source')?.addEventListener('click', () => {
      this.stopDirectorAnnotation({ resetTriggered: false });
      this.fullConcertFallbackBili = !this.fullConcertFallbackBili;
      this.render();
    });

    // 双模式一键切换（局部更新状态徽章，绝不打断正在播放的视频！）
    const syncModeUi = () => {
      const btnAnnot = document.getElementById('btn-ts-mode-annot');
      const btnPure = document.getElementById('btn-ts-mode-pure');
      const pill = document.getElementById('ts-mode-status-pill');
      if (btnAnnot) btnAnnot.classList.toggle('active', this.directorAnnotatedMode);
      if (btnPure) btnPure.classList.toggle('active', !this.directorAnnotatedMode);
      if (pill) {
        pill.className = `ts-poet-video-pill is-full ${this.directorAnnotatedMode ? 'is-annot-on' : 'is-pure'}`;
        pill.textContent = this.directorAnnotatedMode
          ? '✨ 导演注解版 · 唱完一段自动柔焦精讲'
          : '🎵 纯享原片 · 11:42 一气呵成';
      }
      if (!this.directorAnnotatedMode) {
        this.clearFlyNoteDom();
        if (this.activeBreak) this.exitDirectorBreak({ resumeVideo: true });
      }
    };

    document.getElementById('btn-ts-mode-annot')?.addEventListener('click', () => {
      this.directorAnnotatedMode = true;
      syncModeUi();
      playSfx(ASSET_PATHS.sfx.snap, this.getSettings?.().sfxEnabled !== false);
      if (this.onToast) this.onToast('✨ 已开启导演注解版：唱歌飘飞花诗签，曲终自动柔焦精讲领读！', 2400);
    });

    document.getElementById('btn-ts-mode-pure')?.addEventListener('click', () => {
      this.directorAnnotatedMode = false;
      syncModeUi();
      playSfx(ASSET_PATHS.sfx.snap, this.getSettings?.().sfxEnabled !== false);
      if (this.onToast) this.onToast('🎵 已切至纯享原片：11 分 42 秒一气呵成零打断！', 2200);
    });

    const fullVid = document.getElementById('ch-full-concert-video');
    fullVid?.addEventListener('error', () => {
      if (!this.fullConcertFallbackBili) {
        this.stopDirectorAnnotation({ resetTriggered: false });
        this.fullConcertFallbackBili = true;
        if (this.onToast) this.onToast('📺 内置完整版加载受阻，已自动切换 B 站原片备用通道！', 2400);
        this.render();
      }
    });
    fullVid?.addEventListener('timeupdate', () => {
      if (!this.isOpen || this.tangSongMode !== 'full' || !this.directorAnnotatedMode) return;
      if (this.activeBreak) return;
      const curT = Number(fullVid.currentTime || 0);
      this.syncFlyNoteByTime(curT);

      const breaks = this.tangSongPack?.fullConcert?.directorBreaks || [];
      for (const b of breaks) {
        if (this.triggeredBreaks.has(b.id)) continue;
        if (curT >= b.pauseSec - 0.18 && curT <= b.pauseSec + 1.8) {
          this.enterDirectorBreak(b, { fromVideo: true });
          break;
        }
      }
    });
    fullVid?.addEventListener('seeked', () => {
      const curT = Number(fullVid.currentTime || 0);
      const breaks = this.tangSongPack?.fullConcert?.directorBreaks || [];
      breaks.forEach((b) => {
        if (b.pauseSec > curT + 1.2) {
          this.triggeredBreaks.delete(b.id);
        }
      });
      if (this.directorAnnotatedMode && !this.activeBreak) {
        this.syncFlyNoteByTime(curT);
      }
    });
    fullVid?.addEventListener('ended', () => {
      this.clearFlyNoteDom();
      markFullConcertWatched();
      playSfx(ASSET_PATHS.sfx.ding, this.getSettings?.().sfxEnabled !== false);
      this.launchFireworkBurst(4);
      if (this.onToast) this.onToast('🎉 太棒啦！《唐宋好声音》11 分 42 秒完整版全部看完啦！现在点下方任意诗人深入探索吧！', 3400);
      this.render();
    });

    // 章节卡片主体：跳转到回合开头完整听歌
    this.overlayEl?.querySelectorAll('[data-ts-seek-sec]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sec = Math.max(0, parseFloat(btn.getAttribute('data-ts-seek-sec') || '0') || 0);
        const breaks = this.tangSongPack?.fullConcert?.directorBreaks || [];
        breaks.forEach((b) => {
          if (b.pauseSec > sec + 1.0) this.triggeredBreaks.delete(b.id);
        });
        if (this.activeBreak) this.stopDirectorAnnotation({ resetTriggered: false });
        const v = document.getElementById('ch-full-concert-video') || document.getElementById('ch-local-video');
        if (v) {
          try {
            v.classList.remove('is-annot-blur');
            v.volume = 1;
            v.currentTime = sec;
            v.play().catch(() => {});
          } catch (_e) {}
          playSfx(ASSET_PATHS.sfx.snap, this.getSettings?.().sfxEnabled !== false);
          if (this.onToast) this.onToast(`⏭ 已跳转：${btn.querySelector('strong')?.textContent?.trim() || ''}`, 1600);
        } else {
          this.fullConcertStartSec = sec;
          this.render();
        }
      });
    });

    // 章节卡片「✨ 听精讲」按钮：立刻在该回合原片画面上触发柔焦精讲与逐句领读
    this.overlayEl?.querySelectorAll('[data-ts-open-break]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const bid = btn.getAttribute('data-ts-open-break');
        const breaks = this.tangSongPack?.fullConcert?.directorBreaks || [];
        const b = breaks.find((item) => item.id === bid);
        if (!b) return;
        if (!document.getElementById('ch-full-concert-video')) {
          this.fullConcertFallbackBili = false;
          this.render();
          window.setTimeout(() => this.enterDirectorBreak(b, { fromVideo: false }), 120);
          return;
        }
        this.enterDirectorBreak(b, { fromVideo: false });
      });
    });

    this.overlayEl?.querySelectorAll('[data-ts-poet]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.getAttribute('data-ts-poet') || '0', 10);
        this.selectPoet(idx);
      });
    });

    document.getElementById('btn-ts-next-poet')?.addEventListener('click', () => {
      this.selectPoet(this.poetIdx + 1);
    });

    document.getElementById('btn-ts-beat')?.addEventListener('click', () => {
      if (this.beatPlayer.playing) {
        this.beatPlayer.stop();
        if (this.onToast) this.onToast('🔇 已暂停国风说唱鼓点伴奏', 1600);
      } else {
        this.beatPlayer.start();
        if (this.onToast) this.onToast('🥁 国风 92 BPM 说唱鼓点已开！踩着节奏大声背古诗吧！', 2600);
      }
      this.render();
    });

    document.getElementById('btn-ch-confetti')?.addEventListener('click', () => {
      playSfx(ASSET_PATHS.sfx.ding, this.getSettings?.().sfxEnabled !== false);
      this.launchFireworkBurst(3);
    });

    document.getElementById('btn-ch-close')?.addEventListener('click', () => this.close());

    document.getElementById('btn-ts-go-math')?.addEventListener('click', () => {
      this.close();
      if (typeof this.onGoBirdRescue === 'function') this.onGoBirdRescue();
    });

    document.getElementById('btn-ts-parent-preview')?.addEventListener('click', () => {
      this.parentPreviewUnlocked = true;
      this.render();
    });

    document.getElementById('btn-ts-save-bili')?.addEventListener('click', () => {
      const inp = document.getElementById('ts-bili-input');
      const parsed = parseBilibiliInput(inp?.value || '');
      if (!parsed) {
        if (this.onToast) this.onToast('请粘贴包含 BV 号（如 BV1xxxxxxxxx）的 B 站链接或分享文案哦！', 2600);
        return;
      }
      this.revokeLocalMedia();
      this.tangSongBiliPref = saveTangSongMediaPref({
        bvid: parsed.bvid,
        page: parsed.page,
        title: parsed.guessedTitle || '《唐宋好声音》六神磊磊说唱专场'
      });
      this.launchFireworkBurst(3);
      if (this.onToast) this.onToast(`✅ 已绑定《唐宋好声音》(${parsed.bvid})，大银幕立刻开播！`, 2600);
      this.render();
    });

    document.getElementById('btn-ts-clear-bili')?.addEventListener('click', () => {
      this.tangSongBiliPref = saveTangSongMediaPref(null);
      this.render();
    });

    document.getElementById('btn-ts-toggle-poet-video')?.addEventListener('click', () => {
      this.tangSongPreferFull = !this.tangSongPreferFull;
      this.render();
    });

    document.getElementById('ch-poet-video')?.addEventListener('error', () => {
      if (!this.tangSongPreferFull) {
        this.tangSongPreferFull = true;
        if (this.onToast) this.onToast('📺 专属精讲片筹备中，已为你自动切换整场原片播放！', 2200);
        this.render();
      }
    });

    document.getElementById('btn-ts-speak-intro')?.addEventListener('click', () => {
      if (!curPoet) return;
      this.speakChinese(`${curPoet.name}，${curPoet.dynasty}代，${curPoet.title}。${curPoet.introKid}`);
    });

    document.getElementById('btn-ch-gift')?.addEventListener('click', () => {
      const giftKey = this.getGiftKey();
      if (this.onClaimGift) {
        this.onClaimGift(
          { ...(this.holiday || {}), id: 'tang_song_concert', nameCn: '唐宋好声音新春专场', giftEnergy: 80 },
          giftKey
        );
      }
      this.launchFireworkBurst(4);
      this.render();
    });

    // 听唱彩蛋问答
    this.overlayEl?.querySelectorAll('[data-ts-quiz-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!curPoet || !curPoet.quiz) return;
        const oi = parseInt(btn.getAttribute('data-ts-quiz-opt') || '-1', 10);
        this.poetQuizPicked[curPoet.id] = oi;
        if (oi === curPoet.quiz.answerIndex) {
          playSfx(ASSET_PATHS.sfx.ding, this.getSettings?.().sfxEnabled !== false);
          this.launchFireworkBurst(3);
          if (typeof this.onPoetEncoreCleared === 'function') {
            this.onPoetEncoreCleared({ poet: curPoet });
          }
          if (this.onToast) this.onToast(`🔥 为 ${curPoet.name} 爆灯成功！获得 1 根 🦅 诗仙金羽！`, 2600);
        } else {
          playSfx(ASSET_PATHS.sfx.bounce, this.getSettings?.().sfxEnabled !== false);
          if (this.onToast) this.onToast('差一点点！再看一眼上面的人物介绍和说唱金句哦！', 2000);
        }
        this.render();
      });
    });

    // 范读、遮字盲背、直连诗画馆讯飞语音背诵
    this.overlayEl?.querySelectorAll('[data-ts-read-work]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const wi = parseInt(btn.getAttribute('data-ts-read-work') || '0', 10);
        const w = (curPoet?.works || [])[wi];
        if (!w) return;
        this.speakChinese(`${w.title}，${w.dynasty}，${w.author}。${(w.lines || []).join('')}`);
      });
    });

    this.overlayEl?.querySelectorAll('[data-ts-mask-work]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-ts-mask-work');
        if (!key) return;
        this.blindMaskMap[key] = !this.blindMaskMap[key];
        playSfx(ASSET_PATHS.sfx.snap, this.getSettings?.().sfxEnabled !== false);
        this.render();
      });
    });

    this.overlayEl?.querySelectorAll('[data-ts-open-poem]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pid = btn.getAttribute('data-ts-open-poem');
        if (pid && typeof this.onOpenPoemById === 'function') {
          this.beatPlayer.stop();
          this.onOpenPoemById(pid);
        }
      });
    });

    document.getElementById('ch-local-file-input')?.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      this.revokeLocalMedia();
      this.localMediaUrl = URL.createObjectURL(file);
      this.localMediaName = file.name || '唐宋好声音本地视频';
      this.localMediaIsAudio = String(file.type || '').startsWith('audio/');
      this.render();
      this.launchFireworkBurst(3);
      if (this.onToast) this.onToast(`🎬 已载入本机视频：${this.localMediaName}，点右侧诗人即可跳段！`, 2600);
    });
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

  // ==========================================================================
  // v69 电影级互动「导演注解版」引擎（飞花诗签 + 柔焦切镜 + 伴奏不断气 + 逐句领读）
  // ==========================================================================
  clearFlyNoteDom() {
    this.activeFlyNoteId = '';
    const slot = document.getElementById('ts-fly-note-slot');
    if (slot) slot.innerHTML = '';
  }

  syncFlyNoteByTime(curSec) {
    const slot = document.getElementById('ts-fly-note-slot');
    if (!slot) return;
    const notes = this.tangSongPack?.fullConcert?.flyNotes || [];
    const hit = notes.find((n) => curSec >= Number(n.startSec) && curSec <= Number(n.endSec)) || null;
    const nextId = hit ? hit.id : '';
    if (nextId === this.activeFlyNoteId) return;
    this.activeFlyNoteId = nextId;
    if (!hit) {
      const oldCard = slot.querySelector('.ts-fly-note-card');
      if (oldCard) {
        oldCard.classList.add('is-fadeout');
        window.setTimeout(() => {
          if (!this.activeFlyNoteId && slot) slot.innerHTML = '';
        }, 320);
      } else {
        slot.innerHTML = '';
      }
      return;
    }
    slot.innerHTML = `
      <div class="ts-fly-note-card" style="--fn-color:${escapeHtml(hit.color || '#fde047')};">
        <div class="ts-fly-note-top">
          <span>✨ ${escapeHtml(hit.tag || '彩蛋出处')}</span>
          <strong>${escapeHtml(hit.source || '')}</strong>
        </div>
        <div class="ts-fly-note-line">${escapeHtml(hit.line || '')}</div>
      </div>
    `;
  }

  clearBreakTimers() {
    if (this._breakFadeRaf) {
      window.cancelAnimationFrame(this._breakFadeRaf);
      this._breakFadeRaf = null;
    }
    if (this._breakProgressTimer) {
      window.clearInterval(this._breakProgressTimer);
      this._breakProgressTimer = null;
    }
    for (const tid of this.breakTimers) window.clearTimeout(tid);
    this.breakTimers = [];
  }

  scheduleBreakTimer(fn, ms) {
    const tid = window.setTimeout(fn, ms);
    this.breakTimers.push(tid);
    return tid;
  }

  fadeMediaVolume(mediaEl, fromVol, toVol, durationMs, onDone) {
    if (!mediaEl) {
      if (onDone) onDone();
      return;
    }
    const start = performance.now();
    const clampedFrom = Math.max(0, Math.min(1, fromVol));
    const clampedTo = Math.max(0, Math.min(1, toVol));
    const step = (now) => {
      const t = Math.min(1, (now - start) / Math.max(60, durationMs));
      const eased = 1 - Math.pow(1 - t, 2);
      try {
        mediaEl.volume = Math.max(0, Math.min(1, clampedFrom + (clampedTo - clampedFrom) * eased));
      } catch (_e) {}
      if (t < 1) {
        this._breakFadeRaf = window.requestAnimationFrame(step);
      } else {
        this._breakFadeRaf = null;
        if (onDone) onDone();
      }
    };
    this._breakFadeRaf = window.requestAnimationFrame(step);
  }

  stopAnnotAudios() {
    if (this.annotVoiceAudio) {
      try {
        this.annotVoiceAudio.onended = null;
        this.annotVoiceAudio.onerror = null;
        this.annotVoiceAudio.pause();
        this.annotVoiceAudio.removeAttribute('src');
      } catch (_e) {}
      this.annotVoiceAudio = null;
    }
    if (this.annotBgmAudio) {
      try {
        this.annotBgmAudio.pause();
        this.annotBgmAudio.removeAttribute('src');
      } catch (_e) {}
      this.annotBgmAudio = null;
    }
  }

  stopDirectorAnnotation({ resetTriggered = false } = {}) {
    this._breakRunToken += 1;
    this.clearBreakTimers();
    this.stopAnnotAudios();
    this.clearFlyNoteDom();
    this.activeBreak = null;
    this.breakPhase = 'idle';
    this.breakLineIdx = -1;
    this.breakRepeatRemainSec = 0;
    this._annotResumeTargetSec = null;
    this.annotAutoplayBlocked = false;
    if (resetTriggered) this.triggeredBreaks.clear();

    const vid = document.getElementById('ch-full-concert-video');
    if (vid) {
      vid.classList.remove('is-annot-blur');
      try {
        vid.volume = 1;
      } catch (_e) {}
    }
    const stage = document.getElementById('ts-director-stage');
    if (stage) {
      stage.classList.remove('is-open');
      stage.innerHTML = '';
    }
  }

  enterDirectorBreak(breakObj, { fromVideo = false } = {}) {
    if (!breakObj) return;
    const vid = document.getElementById('ch-full-concert-video');
    const stage = document.getElementById('ts-director-stage');
    if (!stage) return;

    this._breakRunToken += 1;
    const runToken = this._breakRunToken;
    this.clearBreakTimers();
    this.stopAnnotAudios();
    this.clearFlyNoteDom();
    this.beatPlayer.stop();

    this.triggeredBreaks.add(breakObj.id);
    this.activeBreak = breakObj;
    this.breakPhase = 'intro';
    this.breakLineIdx = -1;
    this.annotAutoplayBlocked = false;
    this._annotResumeTargetSec = Math.max(0, Number(breakObj.pauseSec || 0) + 0.25);

    // 1. 画面柔焦虚化 + 主视频平滑淡出暂停（停在落拍远景帧）
    if (vid) {
      if (!fromVideo && Number.isFinite(breakObj.pauseSec)) {
        try {
          vid.currentTime = Math.max(0, Number(breakObj.pauseSec));
        } catch (_e) {}
      }
      vid.classList.add('is-annot-blur');
      const startVol = Number.isFinite(vid.volume) ? vid.volume : 1;
      if (!vid.paused) {
        this.fadeMediaVolume(vid, startVol, 0, 520, () => {
          if (this._breakRunToken !== runToken) return;
          try {
            vid.pause();
          } catch (_e) {}
        });
      }
    }

    // 2. 启动柔和铺底原曲伴奏循环（伴奏不断气）
    if (breakObj.bgmUrl) {
      const bgm = new Audio(breakObj.bgmUrl);
      bgm.loop = true;
      bgm.volume = 0;
      this.annotBgmAudio = bgm;
      bgm.play()
        .then(() => {
          if (this._breakRunToken !== runToken) return;
          this.fadeMediaVolume(bgm, 0, 0.22, 600);
        })
        .catch(() => {});
    }

    // 3. 渐入双栏电影感注解舞台并开始序列播音
    this.renderDirectorStageDom();
    stage.classList.add('is-open');
    this.runDirectorBreakSequence(runToken, { startAtRecite: false });
  }

  playAnnotVoice(url, runToken, { onEnded, fallbackMs = 3500 } = {}) {
    if (this._breakRunToken !== runToken) return;
    if (!url) {
      this.scheduleBreakTimer(() => onEnded && onEnded(), fallbackMs);
      return;
    }
    if (this.annotVoiceAudio) {
      try {
        this.annotVoiceAudio.onended = null;
        this.annotVoiceAudio.onerror = null;
        this.annotVoiceAudio.pause();
      } catch (_e) {}
    }
    const audio = new Audio(url);
    audio.volume = 1;
    this.annotVoiceAudio = audio;
    audio.onended = () => {
      if (this._breakRunToken !== runToken) return;
      onEnded && onEnded();
    };
    audio.onerror = () => {
      if (this._breakRunToken !== runToken) return;
      this.scheduleBreakTimer(() => onEnded && onEnded(), fallbackMs);
    };
    const p = audio.play();
    if (p && typeof p.catch === 'function') {
      p.catch((err) => {
        if (this._breakRunToken !== runToken) return;
        if (err && err.name === 'NotAllowedError') {
          this.annotAutoplayBlocked = true;
          this.renderDirectorStageDom();
        } else {
          this.scheduleBreakTimer(() => onEnded && onEnded(), fallbackMs);
        }
      });
    }
  }

  runDirectorBreakSequence(runToken, { startAtRecite = false } = {}) {
    const b = this.activeBreak;
    if (!b || this._breakRunToken !== runToken) return;
    this.annotAutoplayBlocked = false;

    const startReciteStep = () => {
      if (this._breakRunToken !== runToken) return;
      this.breakPhase = 'recite_intro';
      this.breakLineIdx = -1;
      this.renderDirectorStageDom();
      this.playAnnotVoice(b.reciteIntroAudioUrl, runToken, {
        fallbackMs: 3000,
        onEnded: () => playLine(0)
      });
    };

    const playLine = (idx) => {
      if (this._breakRunToken !== runToken) return;
      const lines = b.reciteLines || [];
      if (idx >= lines.length) {
        this.breakPhase = 'done';
        this.breakLineIdx = -1;
        this.renderDirectorStageDom();
        this.scheduleBreakTimer(() => {
          if (this._breakRunToken !== runToken) return;
          this.exitDirectorBreak({ resumeVideo: true });
        }, 1250);
        return;
      }
      const line = lines[idx];
      this.breakPhase = 'recite_read';
      this.breakLineIdx = idx;
      this.renderDirectorStageDom();
      this.playAnnotVoice(line.audioUrl, runToken, {
        fallbackMs: 2600,
        onEnded: () => {
          if (this._breakRunToken !== runToken) return;
          this.breakPhase = 'recite_repeat';
          this.breakLineIdx = idx;
          const pauseMs = Math.max(1200, Math.round(Number(line.pauseSec || 1.75) * 1000));
          this.breakRepeatRemainSec = (pauseMs / 1000).toFixed(1);
          this.renderDirectorStageDom();
          const barEl = document.getElementById('ts-ds-progress-fill');
          const t0 = performance.now();
          if (this._breakProgressTimer) window.clearInterval(this._breakProgressTimer);
          this._breakProgressTimer = window.setInterval(() => {
            if (this._breakRunToken !== runToken) {
              window.clearInterval(this._breakProgressTimer);
              this._breakProgressTimer = null;
              return;
            }
            const pct = Math.min(100, ((performance.now() - t0) / pauseMs) * 100);
            if (barEl) barEl.style.width = `${pct.toFixed(1)}%`;
            if (pct >= 100) {
              window.clearInterval(this._breakProgressTimer);
              this._breakProgressTimer = null;
              playLine(idx + 1);
            }
          }, 55);
        }
      });
    };

    if (startAtRecite) {
      startReciteStep();
      return;
    }

    this.breakPhase = 'intro';
    this.breakLineIdx = -1;
    this.renderDirectorStageDom();
    this.playAnnotVoice(b.introAudioUrl, runToken, {
      fallbackMs: 8500,
      onEnded: () => {
        this.scheduleBreakTimer(() => startReciteStep(), 320);
      }
    });
  }

  renderDirectorStageDom() {
    const stage = document.getElementById('ts-director-stage');
    const b = this.activeBreak;
    if (!stage || !b) return;

    const isRecitePhase =
      this.breakPhase === 'recite_intro' ||
      this.breakPhase === 'recite_read' ||
      this.breakPhase === 'recite_repeat' ||
      this.breakPhase === 'done';

    const phaseLabel = this.annotAutoplayBlocked
      ? '🔊 请点下方按钮开启老师配音'
      : this.breakPhase === 'intro'
      ? '🎬 曲终精讲 · 听听刚唱了什么'
      : this.breakPhase === 'recite_intro'
      ? '✨ 领读准备 · 跟着节奏来'
      : this.breakPhase === 'recite_read'
      ? `🎧 老师慢速领读 · 第 ${this.breakLineIdx + 1} 句`
      : this.breakPhase === 'recite_repeat'
      ? `🎤 轮到你啦！大声跟读第 ${this.breakLineIdx + 1} 句`
      : '🎉 太棒啦！准备进入下一回合';

    const rightHtml = !isRecitePhase
      ? `
          <div class="ts-ds-poem-head">
            <h3>${escapeHtml(b.introTitle || b.poemTitle)}</h3>
            <span>${escapeHtml(b.poemAuthor || '')}</span>
          </div>
          <p class="ts-ds-summary">${escapeHtml(b.introSummary || '')}</p>
          <div class="ts-ds-meta-tip">✨ ${escapeHtml(b.introSubtitle || '')}</div>
          <div class="ts-ds-meta-tip">📖 即将领读：<strong>${escapeHtml(b.poemTitle)}</strong>（${escapeHtml(b.poemMeta || '')}）</div>
        `
      : `
          <div class="ts-ds-poem-head">
            <h3>${escapeHtml(b.poemTitle)}</h3>
            <span>${escapeHtml(b.poemAuthor || '')}</span>
          </div>
          <div class="ts-ds-recite-list">
            ${(b.reciteLines || [])
              .map((ln, idx) => {
                let cls = 'ts-ds-recite-line';
                if (idx === this.breakLineIdx && this.breakPhase === 'recite_read') cls += ' is-read';
                if (idx === this.breakLineIdx && this.breakPhase === 'recite_repeat') cls += ' is-repeat';
                const prefix =
                  idx === this.breakLineIdx && this.breakPhase === 'recite_repeat'
                    ? '🎤 '
                    : idx === this.breakLineIdx && this.breakPhase === 'recite_read'
                    ? '★ '
                    : '';
                return `<div class="${cls}">${prefix}${escapeHtml(ln.display || '')}</div>`;
              })
              .join('')}
          </div>
          ${
            this.breakPhase === 'recite_repeat'
              ? `<div class="ts-ds-repeat-bar"><i id="ts-ds-progress-fill"></i></div>`
              : ''
          }
          <div class="ts-ds-cue-text ${this.breakPhase === 'recite_repeat' ? 'is-repeat' : ''}">
            ${
              this.breakPhase === 'recite_repeat'
                ? `轮到你啦！大声跟读第 ${this.breakLineIdx + 1} 句～`
                : this.breakPhase === 'done'
                ? '✨ 读得真棒！1 秒后丝滑续播下一回合！'
                : this.breakPhase === 'recite_read'
                ? `认真听老师慢读第 ${this.breakLineIdx + 1} 句…`
                : escapeHtml(b.poemMeta || '准备好跟着老师慢读一遍哦！')
            }
          </div>
        `;

    stage.style.background = b.themeGrad || 'linear-gradient(140deg, rgba(15,23,42,0.78), rgba(15,23,42,0.9))';
    stage.innerHTML = `
      <div class="ts-ds-top">
        <span class="ts-ds-badge">${escapeHtml(b.roundLabel || '导演注解')}</span>
        <span class="ts-ds-phase-pill ${this.breakPhase === 'recite_repeat' ? 'is-repeat' : ''}">${phaseLabel}</span>
      </div>
      <div class="ts-ds-grid">
        <div class="ts-ds-left">
          <img class="ts-ds-card-img" src="${escapeHtml(b.cardImg || '')}" alt="${escapeHtml(b.roundLabel || '')}" />
          <div class="ts-ds-left-meta">
            <strong>${escapeHtml(b.poemTitle)} · ${escapeHtml(b.poemAuthor)}</strong>
            <small>${escapeHtml(b.poemMeta || '')}</small>
          </div>
        </div>
        <div class="ts-ds-right">${rightHtml}</div>
      </div>
      <div class="ts-ds-controls">
        <div class="ts-ds-btn-group">
          ${
            this.annotAutoplayBlocked
              ? `<button type="button" id="btn-ts-ds-play" class="ts-ds-btn is-gold">🔊 开启老师配音</button>`
              : `<button type="button" id="btn-ts-ds-replay-intro" class="ts-ds-btn">🔊 重听精讲</button>`
          }
          <button type="button" id="btn-ts-ds-replay-recite" class="ts-ds-btn is-primary">🔁 再跟读一遍</button>
          ${
            b.poemId
              ? `<button type="button" id="btn-ts-ds-open-poem" class="ts-ds-btn is-gold">🎙️ 诗画馆测评</button>`
              : ''
          }
        </div>
        <button type="button" id="btn-ts-ds-skip" class="ts-ds-btn is-resume">⏭ 跳过继续听下一回合 ▶</button>
      </div>
    `;

    document.getElementById('btn-ts-ds-play')?.addEventListener('click', () => {
      if (this.annotBgmAudio && this.annotBgmAudio.paused) {
        this.annotBgmAudio.play().then(() => this.fadeMediaVolume(this.annotBgmAudio, 0, 0.22, 400)).catch(() => {});
      }
      this._breakRunToken += 1;
      this.clearBreakTimers();
      this.runDirectorBreakSequence(this._breakRunToken, { startAtRecite: isRecitePhase });
    });
    document.getElementById('btn-ts-ds-replay-intro')?.addEventListener('click', () => {
      this._breakRunToken += 1;
      this.clearBreakTimers();
      this.runDirectorBreakSequence(this._breakRunToken, { startAtRecite: false });
    });
    document.getElementById('btn-ts-ds-replay-recite')?.addEventListener('click', () => {
      this._breakRunToken += 1;
      this.clearBreakTimers();
      this.runDirectorBreakSequence(this._breakRunToken, { startAtRecite: true });
    });
    document.getElementById('btn-ts-ds-open-poem')?.addEventListener('click', () => {
      if (b.poemId && typeof this.onOpenPoemById === 'function') {
        this.stopDirectorAnnotation({ resetTriggered: false });
        this.onOpenPoemById(b.poemId);
      }
    });
    document.getElementById('btn-ts-ds-skip')?.addEventListener('click', () => {
      this.exitDirectorBreak({ resumeVideo: true });
    });
  }

  exitDirectorBreak({ resumeVideo = true } = {}) {
    const targetSec = this._annotResumeTargetSec;
    const vid = document.getElementById('ch-full-concert-video');
    const stage = document.getElementById('ts-director-stage');
    const bgm = this.annotBgmAudio;

    this._breakRunToken += 1;
    this.clearBreakTimers();
    if (this.annotVoiceAudio) {
      try {
        this.annotVoiceAudio.onended = null;
        this.annotVoiceAudio.pause();
      } catch (_e) {}
      this.annotVoiceAudio = null;
    }

    this.activeBreak = null;
    this.breakPhase = 'idle';
    this.breakLineIdx = -1;
    this.annotAutoplayBlocked = false;

    if (stage) {
      stage.classList.remove('is-open');
      window.setTimeout(() => {
        if (!this.activeBreak && stage) stage.innerHTML = '';
      }, 520);
    }

    if (bgm) {
      this.fadeMediaVolume(bgm, Number.isFinite(bgm.volume) ? bgm.volume : 0.22, 0, 420, () => {
        try {
          bgm.pause();
          bgm.removeAttribute('src');
        } catch (_e) {}
      });
      this.annotBgmAudio = null;
    }

    if (vid) {
      vid.classList.remove('is-annot-blur');
      if (resumeVideo) {
        if (Number.isFinite(targetSec) && vid.currentTime < targetSec - 0.1) {
          try {
            vid.currentTime = targetSec;
          } catch (_e) {}
        }
        try {
          vid.volume = 0;
        } catch (_e) {}
        vid.play()
          .then(() => {
            this.fadeMediaVolume(vid, 0, 1, 650);
          })
          .catch(() => {
            try {
              vid.volume = 1;
            } catch (_e) {}
          });
      } else {
        try {
          vid.volume = 1;
        } catch (_e) {}
      }
    }

    // 同步刷新底部章节卡完成高亮（不重建 <video>）
    this.overlayEl?.querySelectorAll('[data-ts-open-break]').forEach((btn) => {
      const bid = btn.getAttribute('data-ts-open-break');
      const done = bid && this.triggeredBreaks.has(bid);
      btn.textContent = done ? '🔁 再读' : '✨ 听精讲';
      btn.closest('.ts-chapter-card')?.classList.toggle('is-done', Boolean(done));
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
