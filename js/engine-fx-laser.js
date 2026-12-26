// ============================================================================
// engine-fx-laser.js — Stylus Laser Beam Trail, Dual-Eye Heat Vision Attack FX,
// Shockwave Sparks & H.264 MP4 Cutscene Director Player
// ============================================================================

import { ASSET_PATHS } from './config.js?v=v33';
import { playSfx } from './asset-manager.js?v=v33';

const missingVideoCache = new Set();

/**
 * 7 大反派平时做题答对受击的专属溅射特效（低成本高辨识度，每关受击完全不同）
 */
export const VILLAIN_HIT_FX = {
  stage1: { icon: '⚡', colors: ['#00e5ff', '#ffd54f', '#ffffff'], gravity: 0.04, label: 'ZAP ARC' },
  stage2: { icon: '🦴', colors: ['#fff8e1', '#ce93d8', '#ffd54f'], gravity: 0.14, label: 'BONE SHATTER' },
  stage3: { icon: '🎲', colors: ['#ea80fc', '#ffd740', '#ff5252'], gravity: 0.08, label: 'CUBE BURST' },
  stage4: { icon: '🪶', colors: ['#ffab40', '#ff3d00', '#ffe082'], gravity: 0.05, label: 'FEATHER BLAST' },
  stage5: { icon: '🫧', colors: ['#80d8ff', '#ff80ab', '#e0f7fa'], gravity: -0.09, label: 'BUBBLE POP' },
  stage6: { icon: '🪞', colors: ['#69f0ae', '#00e5ff', '#b388ff'], gravity: 0.02, label: 'MIRROR GLITCH' },
  stage7: { icon: '❄️', colors: ['#e0f7fa', '#80deea', '#29b6f6'], gravity: 0.11, label: 'ICE CRACK' }
};

export class LaserFxEngine {
  constructor() {
    this.trailCanvas = document.getElementById('laser-trail-canvas');
    this.ctx = this.trailCanvas ? this.trailCanvas.getContext('2d') : null;
    this.particles = [];
    this.hitIcons = []; // 7 大反派专属受击溅射图标粒子
    this.shockwaves = [];
    this.trailPoints = [];
    this.tractorBeam = null;
    this.eyeLaserBeam = null; // Active Rocket Girl dual-eye laser attack animation
    this.rafId = null;
    this.cutsceneRafId = null;
    this.cutsceneResolve = null;

    this.resize = this.resize.bind(this);
    this.loop = this.loop.bind(this);

    if (this.trailCanvas) {
      this.resize();
      window.addEventListener('resize', this.resize);
      this.rafId = requestAnimationFrame(this.loop);
    }

    const skipBtn = document.getElementById('btn-skip-cutscene');
    if (skipBtn) {
      skipBtn.addEventListener('click', () => this.finishCutscene());
    }
  }

  resize() {
    if (!this.trailCanvas) return;
    this.trailCanvas.width = window.innerWidth;
    this.trailCanvas.height = window.innerHeight;
  }

  /**
   * Emits red laser trail + golden sparks while stylus drags or writes
   */
  emitStylusPoint(x, y, originX = null, originY = null) {
    this.trailPoints.push({ x, y, life: 1.0 });
    if (this.trailPoints.length > 26) this.trailPoints.shift();

    if (originX !== null && originY !== null) {
      this.tractorBeam = { x1: originX, y1: originY, x2: x, y2: y, life: 1.0 };
    }

    for (let i = 0; i < 2; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.2 + Math.random() * 3.2;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 2 + Math.random() * 2.8,
        color: Math.random() > 0.45 ? '#ffd54f' : '#ff2e55',
        life: 1.0
      });
    }
  }

  clearTractorBeam() {
    this.tractorBeam = null;
  }

  /**
   * Celebratory spark burst at (x, y)
   */
  burstSparks(x, y, count = 28) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.3;
      const speed = 2.2 + Math.random() * 7.5;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.4,
        size: 2.5 + Math.random() * 4.2,
        color: i % 3 === 0 ? '#18ffff' : i % 2 === 0 ? '#ffd54f' : '#ff2e55',
        life: 1.0
      });
    }
  }

  computeEyeAnchors(heroEl, villainEl) {
    const w = window.innerWidth || 1280;
    const h = window.innerHeight || 800;
    const heroImg = heroEl ? heroEl.querySelector('img') || heroEl : null;
    const villainImg = villainEl ? villainEl.querySelector('img') || villainEl : null;

    let leftEye = { x: w * 0.14, y: h * 0.34 };
    let rightEye = { x: w * 0.17, y: h * 0.335 };
    if (heroImg) {
      const r = heroImg.getBoundingClientRect();
      if (r.width > 20 && r.height > 20) {
        const side = Math.min(r.width, r.height);
        const ox = r.left + (r.width - side) * 0.5;
        const oy = r.top + (r.height - side) * 0.5;
        leftEye = { x: ox + side * 0.472, y: oy + side * 0.236 };
        rightEye = { x: ox + side * 0.575, y: oy + side * 0.231 };
      }
    }

    let target = { x: w * 0.84, y: h * 0.34 };
    if (villainImg) {
      const vr = villainImg.getBoundingClientRect();
      if (vr.width > 20 && vr.height > 20) {
        target = {
          x: vr.left + vr.width * 0.52,
          y: vr.top + vr.height * 0.42
        };
      }
    }
    return { leftEye, rightEye, target };
  }

  /**
   * 发射对应反派的专属受击图标粒子（电弧/骨头/魔方/铁羽/彩泡/镜片/冰晶）
   */
  burstVillainHitIcons(x, y, stageId = 'stage1', count = 8) {
    const fx = VILLAIN_HIT_FX[stageId] || VILLAIN_HIT_FX.stage1;
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const spd = 2.6 + Math.random() * 5.8;
      this.hitIcons.push({
        x: x + (Math.random() - 0.5) * 26,
        y: y + (Math.random() - 0.5) * 26,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - (fx.gravity < 0 ? 1.8 : 1.0),
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.22,
        size: 18 + Math.random() * 12,
        icon: fx.icon,
        color: fx.colors[i % fx.colors.length],
        gravity: fx.gravity,
        life: 1.0
      });
    }
    for (let j = 0; j < count * 2; j++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.0 + Math.random() * 6.5;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 0.8,
        size: 2.5 + Math.random() * 3.8,
        color: fx.colors[j % fx.colors.length],
        life: 1.0
      });
    }
  }

  /**
   * 翻倍时长电影级双眼热射线激光动画（实时追踪 Roxy 飞行双眼坐标 + 4 波冲击波 + 7 反派专属受击特效）
   */
  fireDualEyeLaser(heroEl, villainEl, durationMs = 1600, weaponStyle = null, stageId = 'stage1') {
    return new Promise((resolve) => {
      const { leftEye, rightEye, target } = this.computeEyeAnchors(heroEl, villainEl);
      const hitTheme = VILLAIN_HIT_FX[stageId] || VILLAIN_HIT_FX.stage1;

      const startTs = performance.now();
      this.eyeLaserBeam = {
        heroEl,
        villainEl,
        leftEye,
        rightEye,
        target,
        startTs,
        duration: durationMs,
        weaponStyle,
        stageId,
        hitTheme
      };

      const fireImpactWave = (maxR, color, sparkCount, iconCount = 6) => {
        const cur = this.computeEyeAnchors(heroEl, villainEl).target;
        this.shockwaves.push({ x: cur.x, y: cur.y, radius: 12, maxRadius: maxR, life: 1.0, color });
        if (sparkCount > 0) this.burstSparks(cur.x, cur.y, sparkCount);
        if (iconCount > 0) this.burstVillainHitIcons(cur.x, cur.y, stageId, iconCount);
      };

      const c1 = hitTheme.colors[0] || (weaponStyle && weaponStyle.outerColor) || '#ff2e55';
      const c2 = hitTheme.colors[1] || (weaponStyle && weaponStyle.midColor) || '#ffd54f';
      const c3 = hitTheme.colors[2] || '#18ffff';
      // 4 波渐强冲击波环 + 对应反派专属受击图标雨
      fireImpactWave(145, c1, 22, 6);
      window.setTimeout(() => fireImpactWave(185, c2, 30, 8), Math.round(durationMs * 0.18));
      window.setTimeout(() => fireImpactWave(165, c1, 26, 7), Math.round(durationMs * 0.48));
      window.setTimeout(() => fireImpactWave(210, c3, 36, 9), Math.round(durationMs * 0.74));

      window.setTimeout(() => {
        this.eyeLaserBeam = null;
        resolve();
      }, durationMs);
    });
  }

  drawDualEyeLaser(ctx, beam, now) {
    const elapsed = now - beam.startTs;
    const t = Math.min(1, elapsed / beam.duration);
    if (t >= 1) return;

    // 每帧动态追踪 Roxy 俯冲/悬浮中的双眼坐标，确保激光严丝合缝
    if (beam.heroEl || beam.villainEl) {
      const live = this.computeEyeAnchors(beam.heroEl, beam.villainEl);
      beam.leftEye = live.leftEye;
      beam.rightEye = live.rightEye;
      beam.target = live.target;
    }

    // 蓄力迅速伸长 (0 -> 0.10)，超长持续炽热轰击 (0.10 -> 0.84)，干净收束 (0.84 -> 1)
    const reach = Math.min(1, t / 0.1);
    const alpha = t < 0.84 ? 1 : Math.max(0, 1 - (t - 0.84) / 0.16);
    const pulse = 1 + Math.sin(now * 0.045) * 0.22;

    const ws = beam.weaponStyle || null;
    const isRainbow = Boolean(ws && ws.rainbow);
    const isLightning = Boolean(ws && ws.lightning);
    const hue = (now * 0.32) % 360;
    const outerCol = isRainbow ? `hsl(${hue}, 100%, 56%)` : (ws && ws.outerColor) || '#ff1744';
    const midCol = isRainbow ? `hsl(${(hue + 55) % 360}, 100%, 66%)` : (ws && ws.midColor) || '#ff5252';
    const coreCol = (ws && ws.coreColor) || '#fffde7';
    const widthBoost = ws && ws.beamWidth ? ws.beamWidth / 9 : 1;

    const eyes = [beam.leftEye, beam.rightEye];
    eyes.forEach((eye, idx) => {
      const tx = eye.x + (beam.target.x - eye.x) * reach;
      const ty = eye.y + (beam.target.y + (idx === 0 ? -5 : 5) - eye.y) * reach;

      const traceBeamPath = () => {
        ctx.beginPath();
        ctx.moveTo(eye.x, eye.y);
        if (isLightning) {
          const segs = 6;
          for (let s = 1; s < segs; s++) {
            const f = s / segs;
            const jx = eye.x + (tx - eye.x) * f;
            const jy = eye.y + (ty - eye.y) * f + (Math.random() - 0.5) * 18;
            ctx.lineTo(jx, jy);
          }
        }
        ctx.lineTo(tx, ty);
        ctx.stroke();
      };

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha;
      ctx.lineCap = 'round';

      // Outer plasma aura
      ctx.shadowColor = outerCol;
      ctx.shadowBlur = 32;
      ctx.strokeStyle = outerCol;
      ctx.lineWidth = 22 * pulse * widthBoost;
      traceBeamPath();

      // Mid blazing beam
      ctx.shadowBlur = 18;
      ctx.strokeStyle = midCol;
      ctx.lineWidth = 10 * pulse * widthBoost;
      traceBeamPath();

      // Superheated core
      ctx.shadowColor = '#ffea00';
      ctx.shadowBlur = 12;
      ctx.strokeStyle = coreCol;
      ctx.lineWidth = 3.8 * pulse;
      traceBeamPath();

      // Glowing flare at Rocket Girl's eye socket
      const eyeGrad = ctx.createRadialGradient(eye.x, eye.y, 1, eye.x, eye.y, 20 * pulse);
      eyeGrad.addColorStop(0, '#ffffff');
      eyeGrad.addColorStop(0.35, midCol);
      eyeGrad.addColorStop(0.7, outerCol);
      eyeGrad.addColorStop(1, 'rgba(255, 23, 68, 0)');
      ctx.fillStyle = eyeGrad;
      ctx.beginPath();
      ctx.arc(eye.x, eye.y, 20 * pulse, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    });

    // Impact plasma core flare + continuous sparks while beam hits villain
    if (reach >= 0.95) {
      const ix = beam.target.x;
      const iy = beam.target.y;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const hitGrad = ctx.createRadialGradient(ix, iy, 4, ix, iy, 68 * pulse);
      hitGrad.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
      hitGrad.addColorStop(0.28, `rgba(255, 234, 0, ${0.92 * alpha})`);
      hitGrad.addColorStop(0.6, `rgba(255, 46, 85, ${0.7 * alpha})`);
      hitGrad.addColorStop(1, 'rgba(255, 46, 85, 0)');
      ctx.fillStyle = hitGrad;
      ctx.beginPath();
      ctx.arc(ix, iy, 68 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Continuous molten spark shower
      for (let k = 0; k < 4; k++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 2.8 + Math.random() * 8.5;
        this.particles.push({
          x: ix + (Math.random() - 0.5) * 18,
          y: iy + (Math.random() - 0.5) * 18,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 1.5,
          size: 2.2 + Math.random() * 4,
          color: k % 3 === 0 ? '#ffffff' : k % 2 === 0 ? '#ffea00' : '#ff2e55',
          life: 0.95
        });
      }
    }
  }

  loop(now = performance.now()) {
    if (!this.ctx || !this.trailCanvas) return;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.trailCanvas.width, this.trailCanvas.height);

    // Tractor Beam between drag start and current stylus tip
    if (this.tractorBeam && this.tractorBeam.life > 0.05) {
      const b = this.tractorBeam;
      ctx.save();
      ctx.strokeStyle = `rgba(24, 255, 255, ${0.42 * b.life})`;
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();
      ctx.restore();
      b.life -= 0.08;
    }

    // Active Rocket Girl Dual-Eye Heat Vision Beam
    if (this.eyeLaserBeam) {
      this.drawDualEyeLaser(ctx, this.eyeLaserBeam, now);
    }

    // 7 大反派专属受击溅射图标（电弧/骨头/魔方/铁羽/彩泡/镜片/冰渣）
    for (let i = this.hitIcons.length - 1; i >= 0; i--) {
      const hi = this.hitIcons[i];
      hi.x += hi.vx;
      hi.y += hi.vy;
      hi.vy += hi.gravity;
      hi.vx *= 0.985;
      hi.rot += hi.vrot;
      hi.life -= 0.018;
      if (hi.life <= 0) {
        this.hitIcons.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, hi.life * 1.15));
      ctx.translate(hi.x, hi.y);
      ctx.rotate(hi.rot);
      ctx.shadowColor = hi.color;
      ctx.shadowBlur = 12;
      ctx.font = `${Math.round(hi.size)}px "Segoe UI Emoji", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(hi.icon, 0, 0);
      ctx.restore();
    }

    // Expanding Impact Shockwave Rings
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.radius += (sw.maxRadius - sw.radius) * 0.16;
      sw.life -= 0.045;
      if (sw.life <= 0) {
        this.shockwaves.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.strokeStyle = sw.color;
      ctx.globalAlpha = Math.max(0, sw.life * 0.85);
      ctx.lineWidth = 6 * sw.life;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Red-Core Laser Stylus Trail
    if (this.trailPoints.length > 1) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 1; i < this.trailPoints.length; i++) {
        const p0 = this.trailPoints[i - 1];
        const p1 = this.trailPoints[i];
        ctx.strokeStyle = `rgba(255, 46, 85, ${p1.life * 0.72})`;
        ctx.lineWidth = 7 * p1.life;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();

        ctx.strokeStyle = `rgba(255, 234, 0, ${p1.life * 0.9})`;
        ctx.lineWidth = 2.4 * p1.life;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    for (let i = this.trailPoints.length - 1; i >= 0; i--) {
      this.trailPoints[i].life -= 0.07;
      if (this.trailPoints[i].life <= 0) this.trailPoints.splice(i, 1);
    }

    // Molten Sparks
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx;
      pt.y += pt.vy;
      pt.vy += 0.14;
      pt.life -= 0.032;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      ctx.fillStyle = pt.color;
      ctx.globalAlpha = Math.max(0, pt.life);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    this.rafId = requestAnimationFrame(this.loop);
  }

  /**
   * Plays external H.264 MP4 cutscene or falls back to 2.5s 3D Dual-Beam Laser Canvas Cutscene
   */
  playCutscene(videoFilename, caption = 'LASER BEAM ACTIVATED!', sfxEnabled = true) {
    return new Promise((resolve) => {
      this.finishCutscene();
      this.cutsceneResolve = resolve;

      const overlay = document.getElementById('cutscene-overlay');
      const videoEl = document.getElementById('cutscene-video');
      const canvasEl = document.getElementById('cutscene-canvas');
      const captionEl = document.getElementById('cutscene-caption');
      if (!overlay || !canvasEl) {
        resolve();
        return;
      }

      if (captionEl) captionEl.textContent = caption;
      overlay.classList.remove('hidden');

      const runCanvasFallback = () => {
        playSfx('sfx_laser.mp3', sfxEnabled);
        if (videoEl) {
          videoEl.classList.add('hidden');
          videoEl.removeAttribute('src');
        }
        canvasEl.classList.remove('hidden');
        this.start3DLaserCanvas(canvasEl, videoFilename || '');
      };

      if (!videoFilename || window.__CANVAS_PREVIEW__ || missingVideoCache.has(videoFilename)) {
        runCanvasFallback();
        return;
      }

      if (videoEl) {
        canvasEl.classList.add('hidden');
        videoEl.classList.remove('hidden');
        videoEl.muted = !sfxEnabled;
        videoEl.currentTime = 0;
        videoEl.src = `${ASSET_PATHS.videoDir}${videoFilename}`;
        videoEl.onended = () => this.finishCutscene();
        videoEl.onerror = () => {
          missingVideoCache.add(videoFilename);
          runCanvasFallback();
        };
        const p = videoEl.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            // If browser autoplay policy blocks unmuted playback, retry muted once before canvas fallback
            videoEl.muted = true;
            const retry = videoEl.play();
            if (retry && typeof retry.catch === 'function') {
              retry.catch(() => runCanvasFallback());
            }
          });
        }
      } else {
        runCanvasFallback();
      }
    });
  }

  /**
   * 2.5s Full-Screen 3D Perspective Dual-Beam Red Laser Cut + Molten Metal Sparks
   */
  start3DLaserCanvas(canvas, modeFile = '') {
    const w = (canvas.width = window.innerWidth || 1280);
    const h = (canvas.height = window.innerHeight || 800);
    const ctx = canvas.getContext('2d');
    const startTs = performance.now();
    const duration = 2200;
    const isIce = modeFile.includes('ice');
    const isTakeoff = modeFile.includes('takeoff');

    const sparks = [];
    const shards = Array.from({ length: 22 }, (_, i) => ({
      x: w * 0.5 + (Math.random() - 0.5) * 320,
      y: h * 0.48 + (Math.random() - 0.5) * 180,
      vx: (Math.random() - 0.5) * 9,
      vy: (Math.random() - 0.5) * 9,
      r: 14 + Math.random() * 26,
      rot: i * 0.4
    }));

    const renderFrame = (now) => {
      const t = Math.min(1, (now - startTs) / duration);
      ctx.fillStyle = '#050b1a';
      ctx.fillRect(0, 0, w, h);

      const horizonY = h * 0.46;
      ctx.strokeStyle = isIce ? 'rgba(24, 255, 255, 0.26)' : 'rgba(41, 182, 246, 0.24)';
      ctx.lineWidth = 1.5;
      for (let i = -8; i <= 8; i++) {
        ctx.beginPath();
        ctx.moveTo(w * 0.5 + i * 32, horizonY);
        ctx.lineTo(w * 0.5 + i * 190, h);
        ctx.stroke();
      }
      for (let row = 1; row <= 7; row++) {
        const py = horizonY + Math.pow(row / 7, 1.8) * (h - horizonY);
        ctx.beginPath();
        ctx.moveTo(0, py);
        ctx.lineTo(w, py);
        ctx.stroke();
      }

      const cutX = w * 0.25 + w * 0.5 * Math.min(1, t * 1.25);
      const cutY = horizonY + Math.sin(t * Math.PI * 3) * 28;

      ctx.save();
      ctx.fillStyle = isIce ? 'rgba(128, 222, 234, 0.22)' : 'rgba(38, 50, 56, 0.85)';
      ctx.strokeStyle = isIce ? '#84ffff' : '#ffd54f';
      ctx.lineWidth = 3;
      ctx.fillRect(w * 0.22, h * 0.26, w * 0.56, h * 0.4);
      ctx.strokeRect(w * 0.22, h * 0.26, w * 0.56, h * 0.4);

      ctx.shadowColor = '#ff1744';
      ctx.shadowBlur = 24;
      ctx.strokeStyle = '#ffab00';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(w * 0.25, horizonY);
      ctx.lineTo(cutX, cutY);
      ctx.stroke();
      ctx.restore();

      const leftEye = { x: w * 0.12, y: h * 0.86 };
      const rightEye = { x: w * 0.2, y: h * 0.88 };

      [leftEye, rightEye].forEach((eye) => {
        ctx.save();
        ctx.shadowColor = '#ff1744';
        ctx.shadowBlur = 30;
        ctx.strokeStyle = 'rgba(255, 23, 68, 0.9)';
        ctx.lineWidth = isTakeoff ? 18 : 14;
        ctx.beginPath();
        ctx.moveTo(eye.x, eye.y);
        ctx.lineTo(cutX, cutY);
        ctx.stroke();

        ctx.strokeStyle = '#fffde7';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.moveTo(eye.x, eye.y);
        ctx.lineTo(cutX, cutY);
        ctx.stroke();
        ctx.restore();
      });

      for (let k = 0; k < 5; k++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 2.5 + Math.random() * 8;
        sparks.push({
          x: cutX,
          y: cutY,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 1.5,
          life: 1.0,
          color: isIce ? '#84ffff' : Math.random() > 0.4 ? '#ffea00' : '#ff2e55'
        });
      }

      for (let i = sparks.length - 1; i >= 0; i--) {
        const sp = sparks[i];
        sp.x += sp.vx;
        sp.y += sp.vy;
        sp.vy += 0.18;
        sp.life -= 0.04;
        if (sp.life <= 0) {
          sparks.splice(i, 1);
          continue;
        }
        ctx.fillStyle = sp.color;
        ctx.globalAlpha = sp.life;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 3.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      if (t > 0.65) {
        const st = (t - 0.65) / 0.35;
        shards.forEach((sh) => {
          ctx.save();
          ctx.translate(sh.x + sh.vx * st * 22, sh.y + sh.vy * st * 22);
          ctx.rotate(sh.rot + st * 2);
          ctx.fillStyle = isIce ? `rgba(132, 255, 255, ${1 - st})` : `rgba(255, 213, 79, ${1 - st})`;
          ctx.fillRect(-sh.r * 0.5, -sh.r * 0.3, sh.r, sh.r * 0.6);
          ctx.restore();
        });
      }

      if (t < 1) {
        this.cutsceneRafId = requestAnimationFrame(renderFrame);
      } else {
        this.finishCutscene();
      }
    };

    this.cutsceneRafId = requestAnimationFrame(renderFrame);
  }

  finishCutscene() {
    if (this.cutsceneRafId) {
      cancelAnimationFrame(this.cutsceneRafId);
      this.cutsceneRafId = null;
    }
    const videoEl = document.getElementById('cutscene-video');
    if (videoEl) {
      try {
        videoEl.onended = null;
        videoEl.onerror = null;
        videoEl.pause();
        videoEl.removeAttribute('src');
        videoEl.load();
      } catch (_e) {}
    }
    const overlay = document.getElementById('cutscene-overlay');
    if (overlay) overlay.classList.add('hidden');

    if (this.cutsceneResolve) {
      const done = this.cutsceneResolve;
      this.cutsceneResolve = null;
      done();
    }
  }
}
