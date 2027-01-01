// ============================================================================
// engine-holiday-egg.js — 特殊节日 8 秒开屏彩蛋引擎
// - 内置圣诞节（12.23–12.27，含今天 2026-12-25！）Roxy & Super Haley 8 秒 3D 圣诞街舞短片
// - 预留元旦、春节（2026–2028 精确公历区间）、元宵节、六一儿童节槽位与 Canvas 粒子庆祝动画兜底
// - 支持 URL ?holiday=<id> 调试预览；每日首次自动弹出 1 次，顶部徽章随时可重看
// ============================================================================

export const HOLIDAY_CALENDAR = [
  {
    id: 'christmas',
    icon: '🎄',
    nameCn: '圣诞节',
    badgeLabel: '🎄 圣诞彩蛋',
    headline: '🎄 圣诞快乐！Roxy & Super Haley 圣诞街舞惊喜秀！',
    enLine: "Merry Christmas! Let's save Metro City together!",
    videoUrl: 'assets/video/holidays/egg_christmas.mp4',
    particleType: 'snow',
    giftEnergy: 50,
    durationSec: 8,
    accentGrad: 'linear-gradient(135deg, #c62828, #2e7d32)',
    windows: [{ start: '12-23', end: '12-27' }]
  },
  {
    id: 'year_end_concert',
    icon: '🎻',
    nameCn: '年终音乐会',
    badgeLabel: '🎻 年终音乐会',
    headline: '🎻 2026 大都会年终超英音乐会开演啦！',
    enLine: 'Bravo, Super Haley! Enjoy the Year-End Concert!',
    videoUrl: '',
    particleType: 'firework',
    giftEnergy: 80,
    durationSec: 8,
    hasConcertHall: true,
    defaultConcertShowId: 'year_end',
    accentGrad: 'linear-gradient(135deg, #6a1b9a, #c62828, #ff8f00)',
    windows: [{ start: '12-31', end: '12-31' }]
  },
  {
    id: 'new_year',
    icon: '🎆',
    nameCn: '新春音乐会',
    badgeLabel: '🎆 新春音乐会',
    headline: '🎆 2027 新年快乐！大都会新春交响音乐会！',
    enLine: 'Happy New Year, Haley! New adventures await in Metro City!',
    videoUrl: '',
    particleType: 'firework',
    giftEnergy: 80,
    durationSec: 8,
    hasConcertHall: true,
    defaultConcertShowId: 'new_year',
    minClearedStages: 1,
    requiredStages: ['stage3', 'stage2'],
    accentGrad: 'linear-gradient(135deg, #ff6f00, #d500f9)',
    windows: [{ start: '01-01', end: '01-03' }]
  },
  {
    id: 'spring_festival',
    icon: '🧧',
    nameCn: '春节',
    badgeLabel: '🧧 春节彩蛋',
    headline: '🧧 新春大吉！Super Haley 恭喜发财能量红包！',
    enLine: 'Happy Lunar New Year, Haley! Wishing you courage and wisdom!',
    videoUrl: '',
    particleType: 'lantern',
    giftEnergy: 66,
    durationSec: 8,
    accentGrad: 'linear-gradient(135deg, #d50000, #ffab00)',
    exactRanges: [
      { start: '2026-02-16', end: '2026-02-22' },
      { start: '2027-02-05', end: '2027-02-11' },
      { start: '2028-01-25', end: '2028-01-31' }
    ]
  },
  {
    id: 'lantern_festival',
    icon: '🏮',
    nameCn: '元宵节',
    badgeLabel: '🏮 元宵彩蛋',
    headline: '🏮 元宵喜乐！大都会星光灯会谜语之夜！',
    enLine: 'Happy Lantern Festival, Haley! Shine bright like a star!',
    videoUrl: '',
    particleType: 'lantern',
    giftEnergy: 50,
    durationSec: 8,
    accentGrad: 'linear-gradient(135deg, #ff6d00, #ff1744)',
    exactRanges: [
      { start: '2026-03-02', end: '2026-03-04' },
      { start: '2027-02-19', end: '2027-02-21' },
      { start: '2028-02-09', end: '2028-02-11' }
    ]
  },
  {
    id: 'childrens_day',
    icon: '🎈',
    nameCn: '六一儿童节',
    badgeLabel: '🎈 六一彩蛋',
    headline: '🎈 儿童节快乐！Super Haley 专属欢乐气球派对！',
    enLine: "Happy Children's Day, Super Haley! Keep smiling and dreaming big!",
    videoUrl: '',
    particleType: 'confetti',
    giftEnergy: 61,
    durationSec: 8,
    accentGrad: 'linear-gradient(135deg, #00b0ff, #ff4081)',
    windows: [{ start: '05-31', end: '06-02' }]
  }
];

function pad2(n) {
  return String(n).padStart(2, '0');
}

function getDateKeys(now = new Date()) {
  const y = now.getFullYear();
  const m = pad2(now.getMonth() + 1);
  const d = pad2(now.getDate());
  return { year: y, md: `${m}-${d}`, ymd: `${y}-${m}-${d}` };
}

/**
 * 判断当前是否命中特殊节日窗口（支持 URL ?holiday=<id> 调试覆盖）
 */
export function getActiveHoliday(now = new Date()) {
  try {
    const params = new URLSearchParams(window.location.search || '');
    const forced = (params.get('holiday') || '').trim().toLowerCase();
    if (forced) {
      const hit = HOLIDAY_CALENDAR.find((h) => h.id === forced);
      if (hit) return hit;
    }
  } catch (_e) {
    // ignore
  }

  const { md, ymd } = getDateKeys(now);
  for (const h of HOLIDAY_CALENDAR) {
    if (Array.isArray(h.windows)) {
      for (const w of h.windows) {
        if (md >= w.start && md <= w.end) return h;
      }
    }
    if (Array.isArray(h.exactRanges)) {
      for (const r of h.exactRanges) {
        if (ymd >= r.start && ymd <= r.end) return h;
      }
    }
  }
  return null;
}

/**
 * 统一判定学生端节日彩蛋 / 新春音乐会解锁门槛：
 * - 所有彩蛋至少完成 1 个单元任务（minClearedStages >= 1）
 * - 指定单元彩蛋（如 2027 新春音乐会 requiredStages: ['stage3', 'stage2']）须全部完成才解锁
 */
export function evaluateHolidayEggUnlock(holiday, progress = {}) {
  const clearedZones = Array.isArray(progress?.clearedZones) ? progress.clearedZones : [];
  const clearedSet = new Set(clearedZones.filter((id) => /^stage\d+$/.test(String(id || ''))));
  const clearedCount = clearedSet.size;
  const minClearedStages = Math.max(1, Number(holiday?.minClearedStages || 1));
  const reqList = Array.isArray(holiday?.requiredStages)
    ? holiday.requiredStages.map((s) => String(s || '').trim()).filter(Boolean)
    : [];

  if (reqList.length > 0) {
    const missingStageIds = reqList.filter((sid) => !clearedSet.has(sid));
    const unlocked = clearedCount >= minClearedStages && missingStageIds.length === 0;
    return {
      unlocked,
      isSpecialStageRule: true,
      requiredStageIds: reqList,
      missingStageIds,
      clearedCount,
      minClearedStages
    };
  }

  return {
    unlocked: clearedCount >= minClearedStages,
    isSpecialStageRule: false,
    requiredStageIds: [],
    missingStageIds: [],
    clearedCount,
    minClearedStages
  };
}

export class HolidayEggPlayer {
  constructor({ overlayEl, onClaimGift, onEnterConcert, onClosed } = {}) {
    this.overlayEl = overlayEl;
    this.onClaimGift = onClaimGift;
    this.onEnterConcert = onEnterConcert;
    this.onClosed = onClosed;
    this.rafId = null;
    this.timerId = null;
    this.startTs = 0;
    this.activeHoliday = null;
  }

  getGiftKey(holiday, now = new Date()) {
    return `${holiday.id}_${now.getFullYear()}`;
  }

  getSeenStorageKey(holiday, now = new Date()) {
    const { ymd } = getDateKeys(now);
    return `rg_holiday_egg_seen_${holiday.id}_${ymd}`;
  }

  shouldAutoPlayToday(holiday, now = new Date()) {
    if (!holiday) return false;
    try {
      const params = new URLSearchParams(window.location.search || '');
      if (params.get('sandbox') === 'parent') return false;
      if (params.get('holiday')) return true;
      return window.localStorage.getItem(this.getSeenStorageKey(holiday, now)) !== '1';
    } catch (_e) {
      return false;
    }
  }

  markSeenToday(holiday, now = new Date()) {
    try {
      if (new URLSearchParams(window.location.search || '').get('sandbox') === 'parent') return;
      window.localStorage.setItem(this.getSeenStorageKey(holiday, now), '1');
    } catch (_e) {
      // ignore
    }
  }

  play(holiday, { manualReplay = false, giftAlreadyClaimed = false, onClosed = null } = {}) {
    if (!this.overlayEl || !holiday) return;
    this.stop();
    this.onClosed = typeof onClosed === 'function' ? onClosed : null;
    this.activeHoliday = holiday;
    if (!manualReplay) this.markSeenToday(holiday);

    const hasVideo = Boolean(holiday.videoUrl);
    const giftBtnText = giftAlreadyClaimed
      ? '✨ 今年礼物已领啦（点我收起）'
      : `🎁 拆开${holiday.nameCn}礼物（+${holiday.giftEnergy} 太阳能）`;

    this.overlayEl.innerHTML = `
      <div class="he-stage">
        <canvas id="he-fx-canvas" class="he-fx-canvas" aria-hidden="true"></canvas>

        <div class="he-card">
          <div class="he-head-bar" style="background:${holiday.accentGrad};">
            <span class="he-title">${holiday.headline}</span>
            <div class="he-head-right">
              <button type="button" id="btn-he-sound" class="he-mini-btn hidden">🔊 开启音乐</button>
              <button type="button" id="btn-he-skip" class="he-mini-btn">⏭ 跳过进入学院</button>
            </div>
          </div>

          <div class="he-media-wrap">
            ${
              hasVideo
                ? `<video id="holiday-egg-video" class="he-video" src="${holiday.videoUrl}?mv=m1" playsinline autoplay loop preload="metadata"></video>`
                : ''
            }
            <div id="he-fallback-stage" class="he-fallback-stage ${hasVideo ? 'hidden' : ''}">
              <div class="he-duo-row">
                <img src="assets/img/rg_idle.webp" alt="Roxy" class="he-duo-img bounce-l" />
                <div class="he-big-icon">${holiday.icon}</div>
                <img src="assets/img/hero_haley_idle.webp?mv=m1" alt="Super Haley" class="he-duo-img bounce-r" />
              </div>
              <div class="he-en-quote">“${holiday.enLine}”</div>
            </div>
          </div>

          <div class="he-foot-bar">
            <div class="he-progress-row">
              <span class="he-en-sub">${holiday.enLine}</span>
              <span id="he-countdown-txt" class="he-countdown-txt">${holiday.durationSec}s</span>
            </div>
            <div class="he-progress-track"><div id="he-progress-fill" class="he-progress-fill" style="width:0%;"></div></div>
            <div class="he-actions">
              ${
                holiday.hasConcertHall
                  ? `<button type="button" id="btn-he-enter-concert" class="tool-btn primary-fire-btn he-gift-btn">🎻 进入大都会音乐会剧场（多首精选·随时切歌）</button>
                     <button type="button" id="btn-he-gift" class="tool-btn he-gift-sec-btn">${giftBtnText}</button>`
                  : `<button type="button" id="btn-he-gift" class="tool-btn primary-fire-btn he-gift-btn">${giftBtnText}</button>`
              }
            </div>
          </div>
        </div>
      </div>
    `;

    this.overlayEl.classList.remove('hidden');
    this.startParticles(holiday.particleType || 'snow');

    const vid = document.getElementById('holiday-egg-video');
    const soundBtn = document.getElementById('btn-he-sound');
    const fbStage = document.getElementById('he-fallback-stage');

    if (vid) {
      vid.addEventListener('error', () => {
        vid.classList.add('hidden');
        fbStage?.classList.remove('hidden');
      });
      const tryPlay = vid.play();
      if (tryPlay && typeof tryPlay.catch === 'function') {
        tryPlay.catch(() => {
          vid.muted = true;
          soundBtn?.classList.remove('hidden');
          vid.play().catch(() => {});
        });
      }
      soundBtn?.addEventListener('click', () => {
        vid.muted = !vid.muted;
        if (!vid.muted) {
          vid.play().catch(() => {});
          soundBtn.textContent = '🔇 静音';
        } else {
          soundBtn.textContent = '🔊 开启音乐';
        }
      });
    }

    document.getElementById('btn-he-skip')?.addEventListener('click', () => this.stop());
    document.getElementById('btn-he-enter-concert')?.addEventListener('click', () => {
      const targetHoliday = this.activeHoliday;
      if (this.onClaimGift && targetHoliday) {
        this.onClaimGift(targetHoliday, this.getGiftKey(targetHoliday));
      }
      this.stop({ skipOnClosed: true });
      if (typeof this.onEnterConcert === 'function' && targetHoliday) {
        this.onEnterConcert(targetHoliday);
      }
    });
    document.getElementById('btn-he-gift')?.addEventListener('click', () => {
      if (this.onClaimGift && this.activeHoliday) {
        this.onClaimGift(this.activeHoliday, this.getGiftKey(this.activeHoliday));
      }
      this.stop();
    });

    const durMs = Math.max(4, Number(holiday.durationSec || 8)) * 1000;
    this.startTs = Date.now();
    this.timerId = window.setInterval(() => {
      const elapsed = Date.now() - this.startTs;
      const pct = Math.min(100, (elapsed / durMs) * 100);
      const rem = Math.max(0, Math.ceil((durMs - elapsed) / 1000));
      const fillEl = document.getElementById('he-progress-fill');
      const cntEl = document.getElementById('he-countdown-txt');
      if (fillEl) fillEl.style.width = `${pct}%`;
      if (cntEl) cntEl.textContent = rem > 0 ? `${rem}s` : '🎁';
      if (elapsed >= durMs) {
        window.clearInterval(this.timerId);
        this.timerId = null;
      }
    }, 100);
  }

  startParticles(type) {
    const canvas = document.getElementById('he-fx-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();

    const count = type === 'snow' ? 68 : 42;
    const particles = Array.from({ length: count }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      r: type === 'snow' ? 2 + Math.random() * 4 : 4 + Math.random() * 5,
      vx: (Math.random() - 0.5) * 1.4,
      vy: type === 'lantern' ? -(0.6 + Math.random() * 1.1) : 0.9 + Math.random() * 1.9,
      hue: Math.floor(Math.random() * 360),
      alpha: 0.45 + Math.random() * 0.5
    }));

    const tick = () => {
      if (!this.overlayEl || this.overlayEl.classList.contains('hidden')) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        if (type === 'lantern' && p.y < -16) {
          p.y = canvas.height + 16;
          p.x = Math.random() * canvas.width;
        } else if (type !== 'lantern' && p.y > canvas.height + 16) {
          p.y = -12;
          p.x = Math.random() * canvas.width;
        }
        if (p.x < -16) p.x = canvas.width + 12;
        if (p.x > canvas.width + 16) p.x = -12;

        ctx.save();
        ctx.globalAlpha = p.alpha;
        if (type === 'snow') {
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
        } else if (type === 'lantern') {
          ctx.fillStyle = p.alpha > 0.7 ? '#ff5252' : '#ffd54f';
          ctx.beginPath();
          ctx.ellipse(p.x, p.y, p.r, p.r * 1.25, 0, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = `hsl(${p.hue}, 95%, 65%)`;
          ctx.fillRect(p.x, p.y, p.r * 1.3, p.r * 0.8);
        }
        ctx.restore();
      }
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  stop({ skipOnClosed = false } = {}) {
    if (this.rafId) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.timerId) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    const vid = document.getElementById('holiday-egg-video');
    if (vid) {
      try {
        vid.pause();
        vid.removeAttribute('src');
        vid.load();
      } catch (_e) {
        // ignore
      }
    }
    if (this.overlayEl) {
      this.overlayEl.classList.add('hidden');
      this.overlayEl.innerHTML = '';
    }
    if (this.onClosed) {
      const fn = this.onClosed;
      this.onClosed = null;
      if (!skipOnClosed) fn();
    }
  }
}
