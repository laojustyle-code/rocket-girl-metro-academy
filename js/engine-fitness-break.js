// ============================================================================
// engine-fitness-break.js — ⚡ 超英体能 & 护眼充能站 (v27)
// - 含 6 大孩子真实运动项目：街舞 Solo、羽毛球作业①(正手转拍)、羽毛球作业②(正手挑球)、
//   校运会立定跳远、校运会仰卧起坐、火箭开合跳+远眺护眼
// - 支持纯本地 IndexedDB 导入/保存老师示范动作视频（永不上传云端/仓库）
// - 二选一完成模式：
//   1) 👨‍👩‍👦 有大人协助（真人拍摄验收版）：后置/前后切换录制 → 家长回放确认 → 立即彻底销毁临时视频
//   2) 🤖 没有大人协助（真·防偷懒体感充能版）：前置摄像头帧差检测真实运动积满能量条 + 可选临时录屏阅后即焚
// - 无摄像头或拒绝权限时优雅降级为防偷懒专心计时/家长目视确认，绝不卡死做题流程
// ============================================================================

import { ASSET_PATHS } from './config.js?v=v31';
import { playSfx, playVoice } from './asset-manager.js?v=v31';
import { syncAllFullscreenButtons } from './fullscreen-helper.js?v=v31';

export const DANCE_EXERCISE_IDS = [
  'dance_knee_lock',
  'dance_squat_clap',
  'dance_side_balance',
  'dance_palm_lock'
];

export const FITNESS_EXERCISES = [
  {
    id: 'dance_knee_lock',
    icon: '🕺',
    isDance: true,
    category: '街舞动作①',
    name: '高抬膝举臂 + 弓步双拳定格',
    targetBadge: '跟跳 4–5 遍（约 18 秒）',
    beatCue: '1-2 抬膝举臂！3-4 跨步双拳定格 LOCK！',
    builtinDemoUrl: 'assets/video/fitness/haley_dance_1_knee_lock.mp4',
    enCall: 'Move one, Haley! High knee up, then lock those fists!',
    tips: '跟着 Super Haley 大幅抬膝双臂高举，再落地跨步双拳定格，重复跳 4–5 遍！',
    defaultSec: 18,
    demoHint: '已内置 Super Haley 3D 正面全身示范片，无需手动上传。',
    grad: 'linear-gradient(135deg, #7c4dff, #00e5ff)'
  },
  {
    id: 'dance_squat_clap',
    icon: '🕺',
    isDance: true,
    category: '街舞动作②',
    name: '大字宽蹲开臂 + 并脚击掌定格',
    targetBadge: '跟跳 4–5 遍（约 18 秒）',
    beatCue: '1-2 宽蹲开臂！3-4 并脚胸前啪击掌！',
    builtinDemoUrl: 'assets/video/fitness/haley_dance_2_squat_clap.mp4',
    enCall: 'Move two, Haley! Wide squat open, then clap and lock!',
    tips: '双脚大幅跳开宽蹲并张开双臂，然后瞬间并脚在胸前啪地击掌定格，跟跳 4–5 遍！',
    defaultSec: 18,
    demoHint: '已内置 Super Haley 3D 正面全身示范片，无需手动上传。',
    grad: 'linear-gradient(135deg, #651fff, #00b0ff)'
  },
  {
    id: 'dance_side_balance',
    icon: '🕺',
    isDance: true,
    category: '街舞动作③',
    name: '提膝侧踢 + 单脚大字平衡定格',
    targetBadge: '跟跳 4–5 遍（约 18 秒）',
    beatCue: '1-2 提膝发力！3-4 侧踢张臂稳稳定格！',
    builtinDemoUrl: 'assets/video/fitness/haley_dance_3_side_balance.mp4',
    enCall: 'Move three, Haley! Side kick out and hold your balance!',
    tips: '左右脚交替先提膝再侧踢，双臂像翅膀一样平举保持帅气单脚平衡，跟跳 4–5 遍！',
    defaultSec: 18,
    demoHint: '已内置 Super Haley 3D 正面全身示范片，无需手动上传。',
    grad: 'linear-gradient(135deg, #00b0ff, #1de9b6)'
  },
  {
    id: 'dance_palm_lock',
    icon: '🕺',
    isDance: true,
    category: '街舞动作④',
    name: '并膝微蹲 + 双掌前推能量定格',
    targetBadge: '跟跳 4–5 遍（约 18 秒）',
    beatCue: '1-2 并膝蓄力！3-4 双掌前推出波定格！',
    builtinDemoUrl: 'assets/video/fitness/haley_dance_4_palm_lock.mp4',
    enCall: 'Move four, Haley! Squat low, push forward with power!',
    tips: '双膝并拢微微下蹲蓄满能量，随着节奏双掌同时向前有力推出定格，跟跳 4–5 遍！',
    defaultSec: 18,
    demoHint: '已内置 Super Haley 3D 正面全身示范片，无需手动上传。',
    grad: 'linear-gradient(135deg, #ff4081, #7c4dff)'
  },
  {
    id: 'badminton_spin',
    icon: '🏸',
    category: '羽毛球作业①',
    name: '正手握拍转动球拍',
    targetBadge: '25 个 × 1 组（共 3 组轮练）',
    enCall: 'Badminton power! Spin that racket with a strong forehand grip!',
    tips: '保持正手握拍姿势，虎口对准拍框侧面，用手腕和手指轻巧快速转动球拍，连续完成 25 个！',
    defaultSec: 25,
    demoHint: '可导入教练发来的「正手转拍」示范视频，孩子照着节奏练。',
    grad: 'linear-gradient(135deg, #00b0ff, #00e676)'
  },
  {
    id: 'badminton_lift',
    icon: '🏸',
    category: '羽毛球作业②',
    name: '准备动作衔接正手挑球',
    targetBadge: '25 个 × 1 组（共 3 组轮练）',
    enCall: 'Ready stance! Smooth forehand lift — go, Haley!',
    tips: '先屈膝降低重心做标准准备动作，再跨步向前衔接正手挑球挥拍，收拍稳稳回到准备姿势，做 25 个！',
    defaultSec: 30,
    demoHint: '可导入教练发来的「准备动作衔接正手挑球」示范视频。',
    grad: 'linear-gradient(135deg, #00c853, #ffd600)'
  },
  {
    id: 'long_jump',
    icon: '🏃‍♂️',
    category: '校运会项目',
    name: '立定跳远冲刺挑战',
    targetBadge: '5 次标准起跳落地',
    enCall: 'Jump far like a rocket! Five awesome standing long jumps!',
    tips: '双脚分开与肩同宽，摆臂下蹲用力向前上方起跳，落地顺势屈膝缓冲站稳！做前先看清脚下安全无障碍。',
    defaultSec: 25,
    demoHint: '家里可贴一小条胶带当起跳线，量量今天跳得比昨天远几厘米！',
    grad: 'linear-gradient(135deg, #ff6d00, #ffd54f)'
  },
  {
    id: 'sit_ups',
    icon: '💪',
    category: '校运会项目',
    name: '仰卧起坐核心能量',
    targetBadge: '15 个 / 30 秒核心挑战',
    enCall: 'Core power up! Fifteen super sit-ups — you got this!',
    tips: '在瑜伽垫或地毯上仰卧屈膝，双手轻贴耳侧或抱胸，腹部发力稳稳起身再用肘部轻触膝盖，节奏均匀别憋气！',
    defaultSec: 30,
    demoHint: '有大人在旁可帮忙轻压脚背顺便拍小视频验收哦。',
    grad: 'linear-gradient(135deg, #ff1744, #ff9100)'
  },
  {
    id: 'rocket_jacks_eye',
    icon: '🚀',
    category: '护眼 + 热身',
    name: '火箭开合跳 + 远眺护眼',
    targetBadge: '开合跳 15 个 + 远眺 15 秒',
    enCall: 'Rocket jacks and eagle eyes! Jump high, then look far away!',
    tips: '先原地大振幅开合跳 15 个给火箭靴充能，然后走到窗边看向 5 米外最远处的绿树或大楼保持 15 秒放松眼睛！',
    defaultSec: 25,
    demoHint: '最适合刚打完两间房、眼睛有点酸的时候迅速回血。',
    grad: 'linear-gradient(135deg, #2979ff, #ff4081)'
  }
];

export const DEFAULT_FITNESS_IDS = FITNESS_EXERCISES.map((x) => x.id);

export function normalizeFitnessEnabledIds(ids) {
  if (!Array.isArray(ids) || ids.length === 0) return [...DEFAULT_FITNESS_IDS];
  const expanded = [];
  for (const id of ids) {
    if (id === 'street_dance') {
      expanded.push(...DANCE_EXERCISE_IDS);
    } else if (id) {
      expanded.push(id);
    }
  }
  const uniq = [...new Set(expanded)].filter((id) => FITNESS_EXERCISES.some((ex) => ex.id === id));
  return uniq.length > 0 ? uniq : [...DEFAULT_FITNESS_IDS];
}

export function getFitnessExerciseById(id) {
  return FITNESS_EXERCISES.find((e) => e.id === id) || FITNESS_EXERCISES[0];
}

// ----------------------------------------------------------------------------
// 纯本地 IndexedDB 示范视频存储（完全留在设备本地浏览器中，不上传云端或仓库）
// ----------------------------------------------------------------------------
const DEMO_DB_NAME = 'rg_fitness_demo_videos_v1';
const DEMO_STORE_NAME = 'demos';

function openDemoDb() {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('当前浏览器不支持 IndexedDB 本地视频库'));
      return;
    }
    const req = window.indexedDB.open(DEMO_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(DEMO_STORE_NAME)) {
        db.createObjectStore(DEMO_STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('打开本地视频库失败'));
  });
}

export async function saveFitnessDemoVideo(exerciseId, fileBlob, fileName = '') {
  const db = await openDemoDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DEMO_STORE_NAME, 'readwrite');
    tx.objectStore(DEMO_STORE_NAME).put({
      id: exerciseId,
      blob: fileBlob,
      fileName: fileName || `${exerciseId}.mp4`,
      size: Number(fileBlob?.size || 0),
      mimeType: fileBlob?.type || 'video/mp4',
      updatedAt: Date.now()
    });
    tx.oncomplete = () => {
      db.close();
      resolve(true);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('保存示范视频失败'));
    };
  });
}

export async function getFitnessDemoVideoMeta(exerciseId) {
  try {
    const db = await openDemoDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(DEMO_STORE_NAME, 'readonly');
      const req = tx.objectStore(DEMO_STORE_NAME).get(exerciseId);
      req.onsuccess = () => {
        const rec = req.result;
        db.close();
        if (!rec || !rec.blob) {
          resolve(null);
          return;
        }
        resolve({
          id: rec.id,
          fileName: rec.fileName || '示范视频',
          size: Number(rec.size || rec.blob.size || 0),
          mimeType: rec.mimeType || rec.blob.type || 'video/mp4',
          updatedAt: rec.updatedAt || 0,
          url: URL.createObjectURL(rec.blob)
        });
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    });
  } catch (_err) {
    return null;
  }
}

export async function deleteFitnessDemoVideo(exerciseId) {
  try {
    const db = await openDemoDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(DEMO_STORE_NAME, 'readwrite');
      tx.objectStore(DEMO_STORE_NAME).delete(exerciseId);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    });
  } catch (_err) {
    return false;
  }
}

export async function listSavedFitnessDemoMeta() {
  try {
    const db = await openDemoDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(DEMO_STORE_NAME, 'readonly');
      const req = tx.objectStore(DEMO_STORE_NAME).getAll();
      req.onsuccess = () => {
        db.close();
        const rows = (req.result || []).map((r) => ({
          id: r.id,
          fileName: r.fileName || '示范视频',
          size: Number(r.size || (r.blob && r.blob.size) || 0),
          updatedAt: r.updatedAt || 0
        }));
        resolve(rows);
      };
      req.onerror = () => {
        db.close();
        resolve([]);
      };
    });
  } catch (_err) {
    return [];
  }
}

function pickSupportedRecorderMime() {
  if (typeof window === 'undefined' || typeof window.MediaRecorder === 'undefined') return '';
  const candidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
    'video/mp4'
  ];
  for (const m of candidates) {
    try {
      if (window.MediaRecorder.isTypeSupported(m)) return m;
    } catch (_e) {
      // ignore
    }
  }
  return '';
}

function formatSizeMb(bytes) {
  const mb = Number(bytes || 0) / (1024 * 1024);
  return mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.max(1, Math.round(Number(bytes || 0) / 1024))} KB`;
}

// ----------------------------------------------------------------------------
// 超英体能 & 护眼充能站主引擎
// ----------------------------------------------------------------------------
export class FitnessBreakEngine {
  constructor({ overlayEl, getSettings, onToast } = {}) {
    this.overlayEl = overlayEl;
    this.getSettings = getSettings;
    this.onToast = onToast;

    this.mode = 'pick'; // 'pick' | 'adult' | 'solo' | 'done'
    this.exercise = FITNESS_EXERCISES[0];
    this.lastExerciseId = '';
    this.lastDanceIdx = -1;
    this.demoSoundOn = false;
    this.isMidterm = false;
    this.resolveFn = null;
    this.currentDemoUrl = '';
    this.currentDemoMeta = null;

    // 媒体与录制清理句柄
    this.stream = null;
    this.facingMode = 'environment';
    this.recorder = null;
    this.recordedChunks = [];
    this.tempClipUrl = '';
    this.isRecording = false;
    this.recStartTs = 0;
    this.recTimerId = null;

    // 体感运动帧差检测句柄
    this.motionTimerId = null;
    this.prevFrameData = null;
    this.offscreenCanvas = null;
    this.offscreenCtx = null;
    this.activeSeconds = 0;
    this.targetSeconds = 18;
    this.isCameraAvailable = true;
    this.soloFallbackMode = false;
    this.adultFallbackMode = false;
    this.soloRecordOpt = true;
    this.destroyedNotice = '';
    this.lastMovedHintTs = 0;
    this.finishedTempClip = false;
  }

  getEnabledPool() {
    const s = this.getSettings ? this.getSettings() : {};
    const ids = normalizeFitnessEnabledIds(s.fitnessEnabledIds);
    const pool = FITNESS_EXERCISES.filter((e) => ids.includes(e.id));
    return pool.length > 0 ? pool : FITNESS_EXERCISES;
  }

  pickNextDanceExercise() {
    const pool = this.getEnabledPool();
    const dances = pool.filter((e) => e.isDance);
    if (dances.length === 0) return pool[0];
    this.lastDanceIdx = (this.lastDanceIdx + 1) % dances.length;
    const picked = dances[this.lastDanceIdx];
    this.lastExerciseId = picked.id;
    return picked;
  }

  pickNextExercise(forceDifferent = true) {
    const pool = this.getEnabledPool();
    if (pool.length === 1) return pool[0];
    const dances = pool.filter((e) => e.isDance);
    const others = pool.filter((e) => !e.isDance);
    const prev = this.lastExerciseId ? getFitnessExerciseById(this.lastExerciseId) : null;

    let picked = null;
    if (dances.length > 0 && others.length > 0) {
      if (!prev || !prev.isDance) {
        // 上次是非街舞（或首轮），优先轮换一条内置 Super Haley 街舞动作！
        this.lastDanceIdx = (this.lastDanceIdx + 1) % dances.length;
        picked = dances[this.lastDanceIdx];
      } else {
        // 上次跳了街舞，这次交替抽一个非街舞项目（羽毛球/跳远/仰卧起坐/开合跳）
        picked = others[Math.floor(Math.random() * others.length)];
      }
    } else {
      const filtered = forceDifferent ? pool.filter((e) => e.id !== this.lastExerciseId) : pool;
      const list = filtered.length > 0 ? filtered : pool;
      picked = list[Math.floor(Math.random() * list.length)];
    }
    this.lastExerciseId = picked.id;
    return picked;
  }

  /**
   * 打开充能站，返回 Promise<{ action: 'continue' | 'save_exit' | 'cancel', completed: boolean, exerciseId: string }>
   */
  open({ isMidterm = false, exerciseId = null, roomClearedCount = 0 } = {}) {
    if (!this.overlayEl) {
      return Promise.resolve({ action: 'continue', completed: false, exerciseId: '' });
    }
    this.cleanupMedia();
    this.revokeDemoUrl();
    this.isMidterm = Boolean(isMidterm);
    this.roomClearedCount = roomClearedCount;
    this.mode = 'pick';
    this.demoSoundOn = false;
    this.destroyedNotice = '';
    this.finishedTempClip = false;
    this.adultFallbackMode = false;
    this.soloFallbackMode = false;
    this.exercise = exerciseId ? getFitnessExerciseById(exerciseId) : this.pickNextExercise(true);
    const s = this.getSettings ? this.getSettings() : {};
    this.targetSeconds = Math.max(10, Number(s.fitnessDurationSec || 18));

    this.overlayEl.classList.remove('hidden');
    this.loadDemoAndRender();

    const sfxOn = s.sfxEnabled !== false;
    playSfx(ASSET_PATHS.sfx.ding, sfxOn);
    playVoice(ASSET_PATHS.voices.rgIdleCheer, this.exercise.enCall, 'en-US', sfxOn);

    return new Promise((resolve) => {
      this.resolveFn = resolve;
    });
  }

  close(result = { action: 'continue', completed: false, exerciseId: this.exercise?.id || '' }) {
    this.cleanupMedia();
    this.revokeDemoUrl();
    this.overlayEl?.classList.add('hidden');
    if (this.overlayEl) this.overlayEl.innerHTML = '';
    if (this.resolveFn) {
      const fn = this.resolveFn;
      this.resolveFn = null;
      fn(result);
    }
  }

  revokeDemoUrl() {
    if (this.currentDemoUrl) {
      try {
        URL.revokeObjectURL(this.currentDemoUrl);
      } catch (_e) {
        // ignore
      }
      this.currentDemoUrl = '';
    }
    this.currentDemoMeta = null;
  }

  destroyTempClip() {
    let hadClip = false;
    if (this.tempClipUrl) {
      try {
        URL.revokeObjectURL(this.tempClipUrl);
      } catch (_e) {
        // ignore
      }
      this.tempClipUrl = '';
      hadClip = true;
    }
    if (this.recordedChunks.length > 0) {
      this.recordedChunks = [];
      hadClip = true;
    }
    this.finishedTempClip = false;
    return hadClip;
  }

  stopRecorderQuietly() {
    if (this.recTimerId) {
      window.clearInterval(this.recTimerId);
      this.recTimerId = null;
    }
    if (this.recorder && this.recorder.state !== 'inactive') {
      try {
        this.recorder.onstop = null;
        this.recorder.stop();
      } catch (_e) {
        // ignore
      }
    }
    this.recorder = null;
    this.isRecording = false;
  }

  cleanupMedia() {
    this.stopRecorderQuietly();
    if (this.motionTimerId) {
      window.clearInterval(this.motionTimerId);
      this.motionTimerId = null;
    }
    if (this.stream) {
      try {
        this.stream.getTracks().forEach((t) => t.stop());
      } catch (_e) {
        // ignore
      }
      this.stream = null;
    }
    this.prevFrameData = null;
    this.destroyTempClip();
  }

  async loadDemoAndRender() {
    this.revokeDemoUrl();
    const meta = await getFitnessDemoVideoMeta(this.exercise.id);
    if (meta) {
      this.currentDemoMeta = meta;
      this.currentDemoUrl = meta.url;
    }
    this.render();
  }

  renderDemoPanelHtml() {
    const ex = this.exercise;
    if (this.currentDemoUrl) {
      return `
        <div class="fb-demo-box">
          <div class="fb-demo-head">
            <span>🎬 老师示范视频（本机自定义 · ${formatSizeMb(this.currentDemoMeta?.size)}）</span>
            <button type="button" id="btn-fb-del-demo" class="fb-mini-del">🗑️ 移除</button>
          </div>
          <video id="fb-demo-video" class="fb-demo-video" src="${this.currentDemoUrl}" controls playsinline loop muted autoplay></video>
          <div class="fb-demo-actions">
            <label class="fb-upload-btn">
              📹 更换示范视频
              <input id="fb-demo-file-input" type="file" accept="video/*" hidden />
            </label>
          </div>
        </div>
      `;
    }
    if (ex.builtinDemoUrl) {
      return `
        <div class="fb-demo-box fb-demo-builtin">
          <div class="fb-demo-head">
            <span>🎬 Super Haley 3D 示范（跟着跳 4–5 遍！）</span>
            <button type="button" id="btn-fb-demo-sound" class="fb-mini-sound">${this.demoSoundOn ? '🔇 静音' : '🔊 开启示范声音'}</button>
          </div>
          <video id="fb-demo-video" class="fb-demo-video" src="${ex.builtinDemoUrl}" controls playsinline loop ${this.demoSoundOn ? '' : 'muted'} autoplay></video>
          <div class="fb-beat-cue-bar">🎵 节拍口令：<strong>${ex.beatCue || ex.targetBadge}</strong></div>
          <div class="fb-builtin-sub">✨ ${ex.name} · ${ex.tips}</div>
        </div>
      `;
    }
    return `
      <div class="fb-demo-box is-empty" style="background:${ex.grad};">
        <div class="fb-demo-big-ico">${ex.icon}</div>
        <div class="fb-demo-empty-title">${ex.name}</div>
        <div class="fb-demo-empty-badge">${ex.targetBadge}</div>
        <p class="fb-demo-empty-tip">${ex.tips}</p>
        <div class="fb-demo-empty-hint">${ex.demoHint}</div>
      </div>
    `;
  }

  renderRightStageHtml() {
    const ex = this.exercise;
    if (this.mode === 'pick') {
      return `
        <div class="fb-pick-panel">
          <div class="fb-pick-title">选择今天这回合的充能方式：</div>
          <button type="button" id="btn-fb-mode-adult" class="fb-mode-card mode-adult">
            <span class="fb-mode-ico">👨‍👩‍👦</span>
            <div class="fb-mode-body">
              <strong>有大人协助 · 真人拍摄验收版</strong>
              <small>爸爸妈妈拿平板拍小视频验收动作 → 达标点确认后<strong>临时视频立刻彻底销毁</strong>，零残留！</small>
            </div>
            <span class="fb-mode-arrow">▶</span>
          </button>

          <button type="button" id="btn-fb-mode-solo" class="fb-mode-card mode-solo">
            <span class="fb-mode-ico">🤖</span>
            <div class="fb-mode-body">
              <strong>没有大人协助 · 「真·防偷懒」体感充能版</strong>
              <small>前置镜头实时检测真实运动！只有真的跳起来/动起来，能量条才会涨满 ${this.targetSeconds} 秒解锁！（可选阅后即焚临时录屏）</small>
            </div>
            <span class="fb-mode-arrow">▶</span>
          </button>

          <div class="fb-privacy-tip">
            🔒 <strong>隐私安心承诺：</strong>所有拍摄/检测视频仅在当前页面内存中短暂处理，绝不上传云端；点击确认或关闭窗口后立刻彻底销毁。
          </div>
          ${this.destroyedNotice ? `<div class="fb-destroyed-badge">${this.destroyedNotice}</div>` : ''}
        </div>
      `;
    }

    if (this.mode === 'adult') {
      if (this.tempClipUrl) {
        return `
          <div class="fb-action-panel">
            <div class="fb-panel-badge">🎬 真人拍摄回放验收（临时内存文件，未上传）</div>
            <video id="fb-review-video" class="fb-cam-video" src="${this.tempClipUrl}" controls playsinline autoplay loop></video>
            <div class="fb-btn-row">
              <button type="button" id="btn-fb-adult-approve" class="tool-btn primary-fire-btn fb-big-btn">
                ✅ 动作达标！销毁视频并充能
              </button>
              <button type="button" id="btn-fb-adult-retake" class="tool-btn fb-sec-btn">
                🔁 销毁并重拍
              </button>
            </div>
            <button type="button" id="btn-fb-back-pick" class="fb-link-btn">← 返回切换模式</button>
          </div>
        `;
      }
      if (this.adultFallbackMode) {
        return `
          <div class="fb-action-panel">
            <div class="fb-panel-badge warn">👨‍👩‍👦 家长目视计时验收（当前无可用摄像头，已自动降级）</div>
            <div class="fb-fallback-clock">
              <div id="fb-adult-clock-num" class="fb-big-num">${this.activeSeconds}s</div>
              <p>建议完成目标：<strong>${ex.targetBadge}</strong></p>
            </div>
            <div class="fb-btn-row">
              <button type="button" id="btn-fb-adult-fallback-timer" class="tool-btn">⏱️ 开始/暂停计时</button>
              <button type="button" id="btn-fb-adult-approve" class="tool-btn primary-fire-btn fb-big-btn">
                ✅ 家长确认动作完成！领奖励
              </button>
            </div>
            <button type="button" id="btn-fb-back-pick" class="fb-link-btn">← 返回切换模式</button>
          </div>
        `;
      }
      return `
        <div class="fb-action-panel">
          <div class="fb-panel-badge">
            <span>👨‍👩‍👦 大人协助拍摄中</span>
            <span id="fb-rec-pill" class="fb-rec-pill hidden">● REC <em id="fb-rec-sec">0s</em></span>
          </div>
          <div class="fb-cam-wrap">
            <video id="fb-live-video" class="fb-cam-video" autoplay playsinline muted></video>
          </div>
          <div class="fb-btn-row">
            <button type="button" id="btn-fb-flip-cam" class="tool-btn fb-sec-btn">🔄 切换镜头</button>
            <button type="button" id="btn-fb-rec-toggle" class="tool-btn primary-fire-btn fb-big-btn">
              🎥 开始拍摄动作
            </button>
          </div>
          <button type="button" id="btn-fb-back-pick" class="fb-link-btn">← 返回切换模式</button>
        </div>
      `;
    }

    if (this.mode === 'solo') {
      const pct = Math.min(100, Math.round((this.activeSeconds / this.targetSeconds) * 100));
      if (this.soloFallbackMode) {
        return `
          <div class="fb-action-panel">
            <div class="fb-panel-badge warn">⏱️ 防偷懒专心倒计时（无可用摄像头，已自动降级）</div>
            <div class="fb-fallback-clock">
              <div id="fb-solo-clock-num" class="fb-big-num">${Math.max(0, Math.ceil(this.targetSeconds - this.activeSeconds))}s</div>
              <p>切出页面或锁屏会自动暂停计时！快站起来做 <strong>${ex.name}</strong>！</p>
            </div>
            <div class="fb-charge-wrap">
              <div class="fb-charge-head"><span>⚡ 超英体能充能进度</span><strong id="fb-charge-pct">${pct}%</strong></div>
              <div class="fb-charge-track"><div id="fb-charge-fill" class="fb-charge-fill" style="width:${pct}%"></div></div>
            </div>
            <div class="fb-btn-row">
              <button type="button" id="btn-fb-solo-start-fallback" class="tool-btn primary-fire-btn fb-big-btn">
                🚀 站好啦！开始充能
              </button>
            </div>
            <button type="button" id="btn-fb-back-pick" class="fb-link-btn">← 返回切换模式</button>
          </div>
        `;
      }
      return `
        <div class="fb-action-panel">
          <div class="fb-panel-badge">
            <span>🤖 体感防偷懒检测中（动作越到位充能越快！）</span>
            <span id="fb-motion-state" class="fb-motion-chip">准备中...</span>
          </div>
          <div class="fb-cam-wrap">
            <video id="fb-live-video" class="fb-cam-video is-mirror" autoplay playsinline muted></video>
            <div id="fb-motion-overlay-tip" class="fb-motion-overlay-tip">站远一点露出全身/上半身，动起来就开始充能！</div>
          </div>
          <div class="fb-charge-wrap">
            <div class="fb-charge-head">
              <span>⚡ 有效运动：<em id="fb-active-sec">${Math.floor(this.activeSeconds)}</em> / ${this.targetSeconds} 秒</span>
              <strong id="fb-charge-pct">${pct}%</strong>
            </div>
            <div class="fb-charge-track"><div id="fb-charge-fill" class="fb-charge-fill" style="width:${pct}%"></div></div>
          </div>
          <label class="fb-opt-check">
            <input id="fb-solo-rec-opt" type="checkbox" ${this.soloRecordOpt ? 'checked' : ''} />
            <span>同时临时录一小段回看（领奖后立刻彻底销毁，不上传）</span>
          </label>
          <button type="button" id="btn-fb-back-pick" class="fb-link-btn">← 返回切换模式</button>
        </div>
      `;
    }

    // mode === 'done'
    return `
      <div class="fb-action-panel is-done">
        <div class="fb-done-hero">
          <img src="assets/img/hero_haley_idle.webp?v=v31" alt="Super Haley" />
          <div class="fb-done-bolt">⚡</div>
          <img src="assets/img/rg_idle.webp" alt="Rocket Girl" />
        </div>
        <h3>🎉 体能充能 100%！Super Haley 活力满格！</h3>
        <p class="fb-done-reward">已获得奖励：<strong>+40 太阳能</strong> · <strong>下场 Boss 战开局怒气 +35%</strong>！</p>
        ${
          this.tempClipUrl
            ? `
          <div class="fb-temp-review-card">
            <div class="fb-panel-badge">🎬 刚才的临时动作录像（看完点下方按钮立即销毁）</div>
            <video class="fb-cam-video small" src="${this.tempClipUrl}" controls playsinline autoplay loop></video>
          </div>
        `
            : this.destroyedNotice
            ? `<div class="fb-destroyed-badge">${this.destroyedNotice}</div>`
            : ''
        }
        <div class="fb-btn-row vertical">
          <button type="button" id="btn-fb-done-continue" class="tool-btn primary-fire-btn fb-big-btn">
            ${
              this.tempClipUrl
                ? '🗑️ 销毁临时视频，继续闯关！'
                : this.isMidterm
                ? '🔥 充满电，继续战下半场！'
                : '🚀 充满电，回迷宫开战！'
            }
          </button>
          <button type="button" id="btn-fb-one-more-dance" class="tool-btn fb-sec-btn">
            🕺 再跟 Haley 跳 1 个动作
          </button>
          ${
            this.isMidterm
              ? `<button type="button" id="btn-fb-done-save" class="tool-btn fb-sec-btn">💾 今天先存盘休息，明天接着打下半场</button>`
              : ''
          }
        </div>
      </div>
    `;
  }

  render() {
    if (!this.overlayEl) return;
    const ex = this.exercise;
    const headTitle = this.isMidterm
      ? '🏕️ 中场休息 · 超英体能 & 护眼充能站（已完成一半！）'
      : '⚡ 超英体能 & 护眼充能站（站起来动一动！）';

    this.overlayEl.innerHTML = `
      <div class="fb-shell">
        <header class="fb-topbar">
          <div class="fb-top-left">
            <span class="zone-pill gold">${ex.category}</span>
            <h2>${headTitle}</h2>
          </div>
          <div class="fb-top-actions">
            ${this.mode === 'pick' ? `<button type="button" id="btn-fb-swap-ex" class="tool-btn">🎲 换一个运动</button>` : ''}
            <button type="button" class="tool-btn" data-fullscreen-toggle>⛶ 全屏</button>
            <button type="button" id="btn-fb-skip-close" class="tool-btn clear-btn">⏭ 暂先返回</button>
          </div>
        </header>

        <main class="fb-body-grid">
          <section class="fb-col-demo">
            ${this.renderDemoPanelHtml()}
          </section>
          <section class="fb-col-stage">
            ${this.renderRightStageHtml()}
          </section>
        </main>
      </div>
    `;

    this.bindEvents();
    syncAllFullscreenButtons();
  }

  bindEvents() {
    // 顶部操作
    document.getElementById('btn-fb-swap-ex')?.addEventListener('click', () => {
      this.exercise = this.pickNextExercise(true);
      playSfx(ASSET_PATHS.sfx.snap, this.getSettings?.().sfxEnabled !== false);
      this.loadDemoAndRender();
    });

    document.getElementById('btn-fb-skip-close')?.addEventListener('click', () => {
      this.close({ action: 'cancel', completed: false, exerciseId: this.exercise.id });
    });

    document.getElementById('btn-fb-back-pick')?.addEventListener('click', () => {
      this.cleanupMedia();
      this.mode = 'pick';
      this.adultFallbackMode = false;
      this.soloFallbackMode = false;
      this.render();
    });

    // 导入/移除本机示范视频
    document.getElementById('fb-demo-file-input')?.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        await saveFitnessDemoVideo(this.exercise.id, file, file.name);
        if (this.onToast) this.onToast(`✅ 已将「${file.name}」保存到本机示范库！`);
        await this.loadDemoAndRender();
      } catch (err) {
        if (this.onToast) this.onToast(`⚠️ 保存失败：${String(err?.message || err)}`);
      }
    });

    document.getElementById('btn-fb-del-demo')?.addEventListener('click', async () => {
      await deleteFitnessDemoVideo(this.exercise.id);
      if (this.onToast) this.onToast('🗑️ 已移除本地示范视频');
      await this.loadDemoAndRender();
    });

    // 模式选择
    document.getElementById('btn-fb-mode-adult')?.addEventListener('click', () => this.startAdultMode());
    document.getElementById('btn-fb-mode-solo')?.addEventListener('click', () => this.startSoloMode());

    // 大人模式按钮
    document.getElementById('btn-fb-flip-cam')?.addEventListener('click', async () => {
      this.facingMode = this.facingMode === 'environment' ? 'user' : 'environment';
      await this.startAdultCamera();
    });

    document.getElementById('btn-fb-rec-toggle')?.addEventListener('click', () => {
      if (this.isRecording) this.stopAdultRecording();
      else this.startAdultRecording();
    });

    document.getElementById('btn-fb-adult-retake')?.addEventListener('click', () => {
      this.destroyTempClip();
      this.destroyedNotice = '🗑️ 上一段录像已销毁，准备重拍！';
      this.startAdultMode();
    });

    document.getElementById('btn-fb-adult-approve')?.addEventListener('click', () => {
      const hadClip = this.destroyTempClip();
      this.cleanupMedia();
      this.destroyedNotice = hadClip
        ? '🗑️ 临时拍摄视频已彻底销毁，零残留！'
        : '✅ 已完成家长验收，运动达标！';
      this.mode = 'done';
      playSfx(ASSET_PATHS.sfx.ding, this.getSettings?.().sfxEnabled !== false);
      playVoice(ASSET_PATHS.voices.rgCombo3, 'Awesome workout, Haley! Full power!', 'en-US', this.getSettings?.().sfxEnabled !== false);
      this.render();
    });

    // 降级：家长目视计时
    let adultTimerRunning = false;
    document.getElementById('btn-fb-adult-fallback-timer')?.addEventListener('click', () => {
      adultTimerRunning = !adultTimerRunning;
      if (adultTimerRunning) {
        if (this.motionTimerId) window.clearInterval(this.motionTimerId);
        this.motionTimerId = window.setInterval(() => {
          this.activeSeconds += 1;
          const el = document.getElementById('fb-adult-clock-num');
          if (el) el.textContent = `${this.activeSeconds}s`;
        }, 1000);
      } else if (this.motionTimerId) {
        window.clearInterval(this.motionTimerId);
        this.motionTimerId = null;
      }
    });

    // 独自模式选项与降级按钮
    document.getElementById('fb-solo-rec-opt')?.addEventListener('change', (e) => {
      this.soloRecordOpt = Boolean(e.target.checked);
    });

    document.getElementById('btn-fb-solo-start-fallback')?.addEventListener('click', () => {
      this.runSoloFallbackCountdown();
    });

    document.getElementById('btn-fb-demo-sound')?.addEventListener('click', () => {
      this.demoSoundOn = !this.demoSoundOn;
      const vid = document.getElementById('fb-demo-video');
      if (vid) {
        vid.muted = !this.demoSoundOn;
        if (this.demoSoundOn) {
          vid.currentTime = 0;
          vid.play?.().catch(() => {});
        }
      }
      const btn = document.getElementById('btn-fb-demo-sound');
      if (btn) btn.textContent = this.demoSoundOn ? '🔇 静音' : '🔊 开启示范声音';
    });

    document.getElementById('btn-fb-one-more-dance')?.addEventListener('click', () => {
      this.destroyTempClip();
      this.cleanupMedia();
      this.mode = 'pick';
      this.demoSoundOn = false;
      this.activeSeconds = 0;
      this.exercise = this.pickNextDanceExercise();
      playSfx(ASSET_PATHS.sfx.snap, this.getSettings?.().sfxEnabled !== false);
      this.loadDemoAndRender();
    });

    // 完成页按钮
    document.getElementById('btn-fb-done-continue')?.addEventListener('click', () => {
      const hadClip = this.destroyTempClip();
      if (hadClip && this.onToast) this.onToast('🗑️ 临时视频已彻底销毁，零残留！');
      this.close({ action: 'continue', completed: true, exerciseId: this.exercise.id });
    });

    document.getElementById('btn-fb-done-save')?.addEventListener('click', () => {
      const hadClip = this.destroyTempClip();
      if (hadClip && this.onToast) this.onToast('🗑️ 临时视频已彻底销毁，进度已保存！');
      this.close({ action: 'save_exit', completed: true, exerciseId: this.exercise.id });
    });
  }

  // ---- 模式 A：大人协助真人拍摄 ----
  async startAdultMode() {
    this.cleanupMedia();
    this.mode = 'adult';
    this.activeSeconds = 0;
    this.adultFallbackMode = false;
    this.render();
    await this.startAdultCamera();
  }

  async startAdultCamera() {
    this.stopRecorderQuietly();
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.adultFallbackMode = true;
      this.render();
      return;
    }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: this.facingMode }, width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false
      });
      const vid = document.getElementById('fb-live-video');
      if (vid) {
        vid.srcObject = this.stream;
        vid.play?.().catch(() => {});
      }
    } catch (_err) {
      this.adultFallbackMode = true;
      this.render();
    }
  }

  startAdultRecording() {
    if (!this.stream || typeof window.MediaRecorder === 'undefined') {
      this.adultFallbackMode = true;
      this.render();
      return;
    }
    this.destroyTempClip();
    const mime = pickSupportedRecorderMime();
    try {
      this.recorder = mime
        ? new window.MediaRecorder(this.stream, { mimeType: mime })
        : new window.MediaRecorder(this.stream);
    } catch (_err) {
      this.adultFallbackMode = true;
      this.render();
      return;
    }
    this.recordedChunks = [];
    this.recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) this.recordedChunks.push(ev.data);
    };
    this.recorder.onstop = () => {
      if (this.recordedChunks.length > 0) {
        const blob = new Blob(this.recordedChunks, { type: mime || 'video/webm' });
        this.tempClipUrl = URL.createObjectURL(blob);
      }
      if (this.stream) {
        this.stream.getTracks().forEach((t) => t.stop());
        this.stream = null;
      }
      this.render();
    };
    this.recorder.start(500);
    this.isRecording = true;
    this.recStartTs = Date.now();
    document.getElementById('fb-rec-pill')?.classList.remove('hidden');
    const btn = document.getElementById('fb-rec-toggle');
    if (btn) btn.textContent = '⏹ 拍完回放验收';
    if (this.recTimerId) window.clearInterval(this.recTimerId);
    this.recTimerId = window.setInterval(() => {
      const sec = Math.floor((Date.now() - this.recStartTs) / 1000);
      const secEl = document.getElementById('fb-rec-sec');
      if (secEl) secEl.textContent = `${sec}s`;
    }, 500);
  }

  stopAdultRecording() {
    if (this.recTimerId) {
      window.clearInterval(this.recTimerId);
      this.recTimerId = null;
    }
    this.isRecording = false;
    if (this.recorder && this.recorder.state !== 'inactive') {
      try {
        this.recorder.stop();
      } catch (_e) {
        this.render();
      }
    }
  }

  // ---- 模式 B：孩子独自「真·防偷懒」体感充能 ----
  async startSoloMode() {
    this.cleanupMedia();
    this.mode = 'solo';
    this.activeSeconds = 0;
    this.soloFallbackMode = false;
    this.render();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.soloFallbackMode = true;
      this.render();
      return;
    }

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'user' }, width: { ideal: 320 }, height: { ideal: 240 } },
        audio: false
      });
      const vid = document.getElementById('fb-live-video');
      if (vid) {
        vid.srcObject = this.stream;
        await vid.play?.().catch(() => {});
      }
      // 可选：同步临时录制一段，结束后看一眼立即销毁
      if (this.soloRecordOpt && typeof window.MediaRecorder !== 'undefined') {
        const mime = pickSupportedRecorderMime();
        try {
          this.recorder = mime
            ? new window.MediaRecorder(this.stream, { mimeType: mime })
            : new window.MediaRecorder(this.stream);
          this.recordedChunks = [];
          this.recorder.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) this.recordedChunks.push(ev.data);
          };
          this.recorder.start(1000);
        } catch (_e) {
          this.recorder = null;
        }
      }
      this.startMotionDetectionLoop();
    } catch (_err) {
      this.soloFallbackMode = true;
      this.render();
    }
  }

  startMotionDetectionLoop() {
    if (this.motionTimerId) window.clearInterval(this.motionTimerId);
    const W = 160;
    const H = 120;
    this.offscreenCanvas = document.createElement('canvas');
    this.offscreenCanvas.width = W;
    this.offscreenCanvas.height = H;
    this.offscreenCtx = this.offscreenCanvas.getContext('2d', { willReadFrequently: true });
    this.prevFrameData = null;

    this.motionTimerId = window.setInterval(() => {
      const vid = document.getElementById('fb-live-video');
      if (!vid || vid.readyState < 2 || !this.offscreenCtx) return;

      this.offscreenCtx.drawImage(vid, 0, 0, W, H);
      const data = this.offscreenCtx.getImageData(0, 0, W, H).data;
      const totalPx = W * H;
      const gray = new Uint8Array(totalPx);
      let lumaSum = 0;
      for (let i = 0; i < totalPx; i++) {
        const p = i * 4;
        const g = (data[p] * 30 + data[p + 1] * 59 + data[p + 2] * 11) / 100;
        gray[i] = g;
        lumaSum += g;
      }
      const avgLuma = lumaSum / totalPx;
      const stateEl = document.getElementById('fb-motion-state');
      const tipEl = document.getElementById('fb-motion-overlay-tip');

      if (avgLuma < 18) {
        if (stateEl) {
          stateEl.textContent = '🚫 镜头太暗/被遮住';
          stateEl.className = 'fb-motion-chip warn';
        }
        if (tipEl) tipEl.textContent = '别捂住镜头哦，露出来动一动才能充能！';
        this.prevFrameData = gray;
        return;
      }

      if (this.prevFrameData) {
        let diffSum = 0;
        let movingPx = 0;
        for (let i = 0; i < totalPx; i++) {
          const d = Math.abs(gray[i] - this.prevFrameData[i]);
          diffSum += d;
          if (d > 22) movingPx++;
        }
        const mad = diffSum / totalPx;
        const activeRatio = movingPx / totalPx;
        const isMoving = mad > 6.5 || activeRatio > 0.085;

        if (isMoving) {
          this.activeSeconds = Math.min(this.targetSeconds, this.activeSeconds + 0.16);
          if (stateEl) {
            stateEl.textContent = '⚡ 充能飙升中！';
            stateEl.className = 'fb-motion-chip ok';
          }
          if (tipEl) tipEl.textContent = '太帅啦！保持运动节奏！';
          this.lastMovedHintTs = Date.now();
        } else {
          if (stateEl) {
            stateEl.textContent = '⏸ 静止暂停';
            stateEl.className = 'fb-motion-chip warn';
          }
          if (tipEl && Date.now() - this.lastMovedHintTs > 1200) {
            tipEl.textContent = '动起来呀 Super Haley！静止不动充能条会暂停哦～';
          }
        }
      }
      this.prevFrameData = gray;

      const pct = Math.min(100, Math.round((this.activeSeconds / this.targetSeconds) * 100));
      const fillEl = document.getElementById('fb-charge-fill');
      const pctEl = document.getElementById('fb-charge-pct');
      const secEl = document.getElementById('fb-active-sec');
      if (fillEl) fillEl.style.width = `${pct}%`;
      if (pctEl) pctEl.textContent = `${pct}%`;
      if (secEl) secEl.textContent = String(Math.floor(this.activeSeconds));

      if (this.activeSeconds >= this.targetSeconds) {
        this.finishSoloMode();
      }
    }, 120);
  }

  finishSoloMode() {
    if (this.motionTimerId) {
      window.clearInterval(this.motionTimerId);
      this.motionTimerId = null;
    }
    const finalize = () => {
      if (this.stream) {
        this.stream.getTracks().forEach((t) => t.stop());
        this.stream = null;
      }
      this.mode = 'done';
      this.destroyedNotice = this.tempClipUrl ? '' : '✅ 体感运动达标！能量满格！';
      playSfx(ASSET_PATHS.sfx.ding, this.getSettings?.().sfxEnabled !== false);
      playVoice(ASSET_PATHS.voices.rgCombo5, 'Amazing energy, Haley! Motion recharge complete!', 'en-US', this.getSettings?.().sfxEnabled !== false);
      this.render();
    };
    if (this.recorder && this.recorder.state !== 'inactive') {
      const mime = this.recorder.mimeType || 'video/webm';
      this.recorder.onstop = () => {
        if (this.recordedChunks.length > 0) {
          const blob = new Blob(this.recordedChunks, { type: mime });
          this.tempClipUrl = URL.createObjectURL(blob);
        }
        finalize();
      };
      try {
        this.recorder.stop();
        return;
      } catch (_e) {
        // fallback finalize
      }
    }
    finalize();
  }

  runSoloFallbackCountdown() {
    if (this.motionTimerId) window.clearInterval(this.motionTimerId);
    const btn = document.getElementById('btn-fb-solo-start-fallback');
    if (btn) {
      btn.disabled = true;
      btn.textContent = '⚡ 运动充能计时中...';
    }
    this.motionTimerId = window.setInterval(() => {
      if (document.hidden) return; // 切后台自动暂停，防偷懒
      this.activeSeconds = Math.min(this.targetSeconds, this.activeSeconds + 1);
      const pct = Math.min(100, Math.round((this.activeSeconds / this.targetSeconds) * 100));
      const fillEl = document.getElementById('fb-charge-fill');
      const pctEl = document.getElementById('fb-charge-pct');
      const clkEl = document.getElementById('fb-solo-clock-num');
      if (fillEl) fillEl.style.width = `${pct}%`;
      if (pctEl) pctEl.textContent = `${pct}%`;
      if (clkEl) clkEl.textContent = `${Math.max(0, Math.ceil(this.targetSeconds - this.activeSeconds))}s`;
      if (this.activeSeconds >= this.targetSeconds) {
        this.finishSoloMode();
      }
    }, 1000);
  }
}
