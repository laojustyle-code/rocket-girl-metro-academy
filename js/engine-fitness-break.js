// ============================================================================
// engine-fitness-break.js — ⚡ 超英体能 & 护眼充能站 (v27)
// - 含 6 大孩子真实运动项目：街舞 Solo、羽毛球作业①(正手转拍)、羽毛球作业②(正手挑球)、
//   校运会立定跳远、校运会仰卧起坐、火箭开合跳+远眺护眼
// - 支持纯本地 IndexedDB 导入/保存老师示范动作视频（永不上传云端/仓库）
// - 二选一完成模式：
//   1) 👨‍👩‍👦 有大人协助（真人拍摄验收版）：后置/前后切换录制 → 家长回放确认 → 立即彻底销毁临时视频
//   2) 🎙️ 自己跟着念数做（免摄像头版）：不用开摄像头测动作，大号数字 + 中文语音念数带着动，
//      街舞按节拍报遍数，羽毛球/跳远/仰卧起坐/开合跳按真实数量报数，做完照样满电领奖！
// ============================================================================

import { ASSET_PATHS } from './config.js?v=v53';
import { playSfx, playVoice } from './asset-manager.js?v=v53';
import { syncAllFullscreenButtons } from './fullscreen-helper.js?v=v53';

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
    countPlan: { mode: 'dance', sets: 5, beats: ['一', '二', '三', '四'], beatMs: 900, unitLabel: '遍', prepText: '跟着节拍跳街舞' },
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
    countPlan: { mode: 'dance', sets: 5, beats: ['一', '二', '三', '四'], beatMs: 900, unitLabel: '遍', prepText: '宽蹲开臂再击掌' },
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
    countPlan: { mode: 'dance', sets: 5, beats: ['一', '二', '三', '四'], beatMs: 900, unitLabel: '遍', prepText: '提膝侧踢稳平衡' },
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
    countPlan: { mode: 'dance', sets: 5, beats: ['一', '二', '三', '四'], beatMs: 900, unitLabel: '遍', prepText: '并膝蹲下向前推' },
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
    countPlan: { mode: 'reps', target: 25, intervalMs: 1100, unitLabel: '个', prepText: '正手握拍转起来' },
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
    countPlan: { mode: 'reps', target: 25, intervalMs: 1300, unitLabel: '个', prepText: '准备衔接正手挑球' },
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
    countPlan: { mode: 'reps', target: 5, intervalMs: 3600, unitLabel: '次', prepText: '摆臂起跳立定跳远' },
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
    countPlan: { mode: 'reps', target: 15, intervalMs: 2000, unitLabel: '个', prepText: '仰卧起坐起身啦' },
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
    countPlan: { mode: 'two_phase', target: 15, intervalMs: 1100, restSec: 15, unitLabel: '个', prepText: '火箭开合跳', restLabel: '看窗外远处放松眼睛' },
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

    // 自己做动作免摄像头念数跟做句柄
    this.motionTimerId = null;
    this.countTimerId = null;
    this.countPaused = false;
    this.countSoundOn = true;
    this.countPhase = 'prep'; // 'prep' | 'work' | 'rest' | 'done'
    this.countPrepLeft = 3;
    this.countRepIdx = 0;
    this.countBeatIdx = 0;
    this.countSetsDone = 0;
    this.countRestLeft = 0;
    this.countDoneUnits = 0;
    this.countTotalUnits = 15;
    this.adultFallbackMode = false;
    this.activeSeconds = 0;
    this.targetSeconds = 18;
    this.destroyedNotice = '';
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

  stopCounting() {
    if (this.countTimerId) {
      window.clearTimeout(this.countTimerId);
      this.countTimerId = null;
    }
    try {
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
    } catch (_e) {}
  }

  speakCountText(text, { rate = 1.08, pitch = 1.05 } = {}) {
    if (!this.countSoundOn) return;
    if (typeof window === 'undefined' || !window.speechSynthesis || typeof SpeechSynthesisUtterance === 'undefined') return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(String(text || ''));
      u.lang = 'zh-CN';
      u.rate = rate;
      u.pitch = pitch;
      window.speechSynthesis.speak(u);
    } catch (_e) {}
  }

  cleanupMedia() {
    this.stopRecorderQuietly();
    this.stopCounting();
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
          <div class="fb-pick-title">选一个方式动起来充能吧：</div>
          <button type="button" id="btn-fb-mode-adult" class="fb-mode-card mode-adult">
            <span class="fb-mode-ico">🎥</span>
            <div class="fb-mode-body">
              <strong>请家人帮拍</strong>
              <small>录一段帅气动作，看完就能领满能量！</small>
            </div>
            <span class="fb-mode-arrow">▶</span>
          </button>

          <button type="button" id="btn-fb-mode-solo" class="fb-mode-card mode-solo">
            <span class="fb-mode-ico">🎙️</span>
            <div class="fb-mode-body">
              <strong>自己跟着念数做</strong>
              <small>不用开摄像头！听口令大声跟着做，蓄满能量条！</small>
            </div>
            <span class="fb-mode-arrow">▶</span>
          </button>
          ${this.destroyedNotice ? `<div class="fb-destroyed-badge">${this.destroyedNotice}</div>` : ''}
        </div>
      `;
    }

    if (this.mode === 'adult') {
      if (this.tempClipUrl) {
        return `
          <div class="fb-action-panel">
            <div class="fb-panel-badge">🎬 动作回放</div>
            <video id="fb-review-video" class="fb-cam-video" src="${this.tempClipUrl}" controls playsinline autoplay loop></video>
            <div class="fb-btn-row">
              <button type="button" id="btn-fb-adult-approve" class="tool-btn primary-fire-btn fb-big-btn">
                ✅ 动作太帅啦！收下能量
              </button>
              <button type="button" id="btn-fb-adult-retake" class="tool-btn fb-sec-btn">
                🔁 再拍一段
              </button>
            </div>
            <button type="button" id="btn-fb-back-pick" class="fb-link-btn">← 换个方式</button>
          </div>
        `;
      }
      if (this.adultFallbackMode) {
        return `
          <div class="fb-action-panel">
            <div class="fb-panel-badge warn">⏱️ 计时充能</div>
            <div class="fb-fallback-clock">
              <div id="fb-adult-clock-num" class="fb-big-num">${this.activeSeconds}s</div>
              <p>目标：<strong>${ex.targetBadge}</strong></p>
            </div>
            <div class="fb-btn-row">
              <button type="button" id="btn-fb-adult-fallback-timer" class="tool-btn">⏱️ 开始/暂停计时</button>
              <button type="button" id="btn-fb-adult-approve" class="tool-btn primary-fire-btn fb-big-btn">
                ✅ 完成啦！领奖励
              </button>
            </div>
            <button type="button" id="btn-fb-back-pick" class="fb-link-btn">← 换个方式</button>
          </div>
        `;
      }
      return `
        <div class="fb-action-panel">
          <div class="fb-panel-badge">
            <span>🎥 家人拍摄中</span>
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
          <button type="button" id="btn-fb-back-pick" class="fb-link-btn">← 换个方式</button>
        </div>
      `;
    }

    if (this.mode === 'solo') {
      const plan = this.getCountPlan();
      const pct = Math.min(100, Math.round((this.countDoneUnits / Math.max(1, this.countTotalUnits)) * 100));
      const beatDotsHtml = plan.mode === 'dance'
        ? `<div class="fb-beat-dots" id="fb-beat-dots">${(plan.beats || ['一', '二', '三', '四'])
            .map((lbl, idx) => `<span class="fb-beat-dot ${this.countPhase === 'work' && this.countBeatIdx === idx ? 'is-lit' : ''}" data-beat-dot="${idx}">${idx + 1}</span>`)
            .join('')}</div>`
        : '';
      const initBig = this.countPhase === 'prep'
        ? (this.countPrepLeft > 0 ? String(this.countPrepLeft) : 'GO!')
        : this.countPhase === 'rest'
        ? `远眺 ${this.countRestLeft}s`
        : plan.mode === 'dance'
        ? `第 ${Math.min(plan.sets, this.countSetsDone + 1)}/${plan.sets} 遍`
        : `${this.countRepIdx} / ${plan.target}`;
      const initSub = this.countPhase === 'prep'
        ? `准备！${plan.prepText || ex.name}`
        : this.countPhase === 'rest'
        ? (plan.restLabel || '看窗外远处放松眼睛')
        : plan.mode === 'dance'
        ? (ex.beatCue || '跟着 1-2-3-4 节拍动起来！')
        : `加油！跟着念数做 ${ex.name}`;
      return `
        <div class="fb-action-panel fb-count-stage ${this.countPhase === 'rest' ? 'is-rest-phase' : ''}">
          <div class="fb-panel-badge">
            <span>🎙️ 跟着念数动起来（免开摄像头）</span>
            <button type="button" id="btn-fb-count-sound" class="fb-mini-sound">${this.countSoundOn ? '🔊 念数开' : '🔇 已静音'}</button>
          </div>

          <div class="fb-count-hero">
            <div id="fb-count-tag" class="fb-count-tag">${this.countPhase === 'prep' ? '准备倒数' : this.countPhase === 'rest' ? '护眼远眺' : ex.category}</div>
            <div id="fb-count-big" class="fb-count-big">${initBig}</div>
            ${beatDotsHtml}
            <div id="fb-count-sub" class="fb-count-sub">${initSub}</div>
          </div>

          <div class="fb-charge-wrap">
            <div class="fb-charge-head">
              <span>⚡ 能量充能：<em id="fb-count-prog-txt">${pct}%</em></span>
              <strong id="fb-charge-pct">${pct}%</strong>
            </div>
            <div class="fb-charge-track"><div id="fb-charge-fill" class="fb-charge-fill" style="width:${pct}%"></div></div>
          </div>

          <div class="fb-btn-row">
            <button type="button" id="btn-fb-count-pause" class="tool-btn fb-sec-btn">${this.countPaused ? '▶ 继续念数' : '⏸ 暂停'}</button>
            <button type="button" id="btn-fb-count-restart" class="tool-btn fb-sec-btn">🔁 重头数</button>
          </div>
          <button type="button" id="btn-fb-count-finish" class="tool-btn primary-fire-btn fb-big-btn">
            ✅ 我做完啦！直接领能量
          </button>
          <button type="button" id="btn-fb-back-pick" class="fb-link-btn">← 换个方式</button>
        </div>
      `;
    }

    // mode === 'done'
    return `
      <div class="fb-action-panel is-done">
        <div class="fb-done-hero">
          <img src="assets/img/hero_haley_idle.webp?mv=m1" alt="Super Haley" />
          <div class="fb-done-bolt">⚡</div>
          <img src="assets/img/rg_idle.webp" alt="Rocket Girl" />
        </div>
        <h3>🎉 体能充能 100%！Super Haley 活力满格！</h3>
        <p class="fb-done-reward">已获得奖励：<strong>+40 太阳能</strong> · <strong>下场 Boss 战开局怒气 +35%</strong>！</p>
        ${
          this.tempClipUrl
            ? `
          <div class="fb-temp-review-card">
            <div class="fb-panel-badge">🎬 刚才的帅气动作回放</div>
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
              this.isMidterm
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
      this.destroyedNotice = '准备重新拍一段！';
      this.startAdultMode();
    });

    document.getElementById('btn-fb-adult-approve')?.addEventListener('click', () => {
      this.destroyTempClip();
      this.cleanupMedia();
      this.destroyedNotice = '✅ 动作超级帅，能量已充满！';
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

    // 自己念数模式按钮
    document.getElementById('btn-fb-count-sound')?.addEventListener('click', () => {
      this.countSoundOn = !this.countSoundOn;
      if (!this.countSoundOn) {
        try { window.speechSynthesis?.cancel(); } catch (_e) {}
      }
      const btn = document.getElementById('btn-fb-count-sound');
      if (btn) btn.textContent = this.countSoundOn ? '🔊 念数开' : '🔇 已静音';
    });

    document.getElementById('btn-fb-count-pause')?.addEventListener('click', () => {
      this.countPaused = !this.countPaused;
      const btn = document.getElementById('btn-fb-count-pause');
      if (btn) btn.textContent = this.countPaused ? '▶ 继续念数' : '⏸ 暂停';
      if (this.countPaused) {
        this.stopCounting();
      } else {
        this.scheduleCountTick(250);
      }
    });

    document.getElementById('btn-fb-count-restart')?.addEventListener('click', () => {
      this.startSoloMode();
    });

    document.getElementById('btn-fb-count-finish')?.addEventListener('click', () => {
      this.finishSoloMode();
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

  // ---- 模式 B：孩子自己跟着念数动起来（完全不调用摄像头！） ----
  getCountPlan() {
    const ex = this.exercise || FITNESS_EXERCISES[0];
    if (ex.countPlan && typeof ex.countPlan === 'object') return ex.countPlan;
    const target = Math.max(8, Math.min(30, Number(this.targetSeconds || 18)));
    return { mode: 'reps', target, intervalMs: 1100, unitLabel: '秒', prepText: ex.name || '动起来' };
  }

  startSoloMode() {
    this.cleanupMedia();
    this.mode = 'solo';
    this.countPaused = false;
    this.countPhase = 'prep';
    this.countPrepLeft = 3;
    this.countRepIdx = 0;
    this.countBeatIdx = -1;
    this.countSetsDone = 0;
    this.countRestLeft = 0;
    this.countDoneUnits = 0;
    const plan = this.getCountPlan();
    this.countTotalUnits = plan.mode === 'dance'
      ? Math.max(1, Number(plan.sets || 5) * (plan.beats?.length || 4))
      : plan.mode === 'two_phase'
      ? Math.max(1, Number(plan.target || 15) + Number(plan.restSec || 15))
      : Math.max(1, Number(plan.target || 15));
    this.render();
    this.updateCountUi({ big: '3', tag: '准备倒数', sub: `准备！${plan.prepText || this.exercise.name}`, pulse: true });
    this.speakCountText(`准备，${plan.prepText || this.exercise.name}！三`, { rate: 1.06 });
    this.scheduleCountTick(900);
  }

  updateCountUi({ big, tag, sub, beatLitIdx = -1, pulse = false, isRest = false } = {}) {
    const bigEl = document.getElementById('fb-count-big');
    const tagEl = document.getElementById('fb-count-tag');
    const subEl = document.getElementById('fb-count-sub');
    const stageEl = this.overlayEl?.querySelector('.fb-count-stage');
    if (stageEl) stageEl.classList.toggle('is-rest-phase', Boolean(isRest));
    if (bigEl && big !== undefined) {
      bigEl.textContent = String(big);
      if (pulse) {
        bigEl.classList.remove('is-pop');
        void bigEl.offsetWidth;
        bigEl.classList.add('is-pop');
      }
    }
    if (tagEl && tag !== undefined) tagEl.textContent = String(tag);
    if (subEl && sub !== undefined) subEl.textContent = String(sub);
    if (beatLitIdx >= -1) {
      this.overlayEl?.querySelectorAll('[data-beat-dot]').forEach((dot) => {
        dot.classList.toggle('is-lit', Number(dot.getAttribute('data-beat-dot')) === beatLitIdx);
      });
    }
    const pct = Math.min(100, Math.round((this.countDoneUnits / Math.max(1, this.countTotalUnits)) * 100));
    const fillEl = document.getElementById('fb-charge-fill');
    const pctEl = document.getElementById('fb-charge-pct');
    const progTxt = document.getElementById('fb-count-prog-txt');
    if (fillEl) fillEl.style.width = `${pct}%`;
    if (pctEl) pctEl.textContent = `${pct}%`;
    if (progTxt) progTxt.textContent = `${pct}%`;
  }

  scheduleCountTick(delayMs) {
    if (this.countTimerId) {
      window.clearTimeout(this.countTimerId);
      this.countTimerId = null;
    }
    if (this.mode !== 'solo' || this.countPaused) return;
    this.countTimerId = window.setTimeout(() => {
      this.countTimerId = null;
      this.runCountStep();
    }, delayMs);
  }

  runCountStep() {
    if (this.mode !== 'solo' || this.countPaused) return;
    if (document.hidden) {
      this.scheduleCountTick(600);
      return;
    }
    const plan = this.getCountPlan();
    const sfxOn = this.getSettings?.().sfxEnabled !== false;

    if (this.countPhase === 'prep') {
      this.countPrepLeft -= 1;
      if (this.countPrepLeft === 2) {
        this.updateCountUi({ big: '2', tag: '准备倒数', sub: '站稳啦，听我念数！', pulse: true });
        this.speakCountText('二');
        this.scheduleCountTick(780);
      } else if (this.countPrepLeft === 1) {
        this.updateCountUi({ big: '1', tag: '准备倒数', sub: '深呼吸，马上开始！', pulse: true });
        this.speakCountText('一');
        this.scheduleCountTick(780);
      } else {
        this.countPhase = 'work';
        this.countRepIdx = 0;
        this.countBeatIdx = -1;
        this.countSetsDone = 0;
        this.updateCountUi({ big: 'GO!', tag: '开始啦', sub: '跟着声音一起动起来！', pulse: true });
        this.speakCountText('开始！');
        this.scheduleCountTick(650);
      }
      return;
    }

    if (this.countPhase === 'work') {
      if (plan.mode === 'dance') {
        const beats = plan.beats || ['一', '二', '三', '四'];
        const sets = Number(plan.sets || 5);
        this.countBeatIdx += 1;
        if (this.countBeatIdx >= beats.length) {
          this.countBeatIdx = 0;
        }
        this.countDoneUnits += 1;
        const isSetEnd = this.countBeatIdx === beats.length - 1;
        if (isSetEnd) this.countSetsDone += 1;
        const curSetNum = Math.min(sets, this.countSetsDone + (isSetEnd ? 0 : 1));
        this.updateCountUi({
          big: isSetEnd ? `第 ${curSetNum}/${sets} 遍 ✓` : `${beats[this.countBeatIdx]}！`,
          tag: `街舞跟跳 · 第 ${curSetNum}/${sets} 遍`,
          sub: isSetEnd ? (this.countSetsDone >= sets ? '最后一遍定格！太帅啦！' : `真棒！准备第 ${curSetNum + 1} 遍！`) : (this.exercise.beatCue || '跟着节拍动起来！'),
          beatLitIdx: this.countBeatIdx,
          pulse: true
        });
        if (!this.countSoundOn && sfxOn) playSfx(ASSET_PATHS.sfx.snap, true);
        if (isSetEnd) {
          this.speakCountText(this.countSetsDone >= sets ? `第${this.countSetsDone}遍，太帅啦！` : `第${this.countSetsDone}遍！`);
        } else {
          this.speakCountText(beats[this.countBeatIdx], { rate: 1.15 });
        }
        if (this.countSetsDone >= sets) {
          this.scheduleCountTick(1050);
          this.countPhase = 'finishing';
          return;
        }
        this.scheduleCountTick(isSetEnd ? Number(plan.beatMs || 900) + 250 : Number(plan.beatMs || 900));
        return;
      }

      const target = Number(plan.target || 15);
      this.countRepIdx += 1;
      this.countDoneUnits += 1;
      const isLast = this.countRepIdx >= target;
      this.updateCountUi({
        big: `${this.countRepIdx} / ${target}`,
        tag: `${this.exercise.name}`,
        sub: isLast ? `最后一个！漂亮完成 ${target} ${plan.unitLabel || '个'}！` : `保持节奏，加油第 ${this.countRepIdx} ${plan.unitLabel || '个'}！`,
        pulse: true
      });
      if (!this.countSoundOn && sfxOn) playSfx(ASSET_PATHS.sfx.snap, true);
      this.speakCountText(isLast ? `${this.countRepIdx}，完成！` : String(this.countRepIdx), { rate: 1.08 });

      if (isLast) {
        if (plan.mode === 'two_phase' && Number(plan.restSec || 0) > 0) {
          this.countPhase = 'rest';
          this.countRestLeft = Number(plan.restSec || 15);
          this.scheduleCountTick(1100);
        } else {
          this.countPhase = 'finishing';
          this.scheduleCountTick(900);
        }
        return;
      }
      this.scheduleCountTick(Number(plan.intervalMs || 1100));
      return;
    }

    if (this.countPhase === 'rest') {
      if (this.countRestLeft === Number(plan.restSec || 15)) {
        this.speakCountText('停下来，走到窗边看远处绿树，放松眼睛！');
      } else if (this.countRestLeft === 10 || this.countRestLeft === 5) {
        this.speakCountText(`还有${this.countRestLeft}秒`);
      }
      this.updateCountUi({
        big: `远眺 ${this.countRestLeft}s`,
        tag: '护眼放松',
        sub: plan.restLabel || '看看 5 米外最远处放松眼睛',
        isRest: true,
        pulse: this.countRestLeft <= 5
      });
      this.countDoneUnits = Math.min(this.countTotalUnits, this.countDoneUnits + 1);
      this.countRestLeft -= 1;
      if (this.countRestLeft < 0) {
        this.countPhase = 'finishing';
        this.scheduleCountTick(600);
        return;
      }
      this.scheduleCountTick(1000);
      return;
    }

    this.finishSoloMode();
  }

  finishSoloMode() {
    this.stopCounting();
    if (this.motionTimerId) {
      window.clearInterval(this.motionTimerId);
      this.motionTimerId = null;
    }
    this.mode = 'done';
    this.countPhase = 'done';
    this.destroyedNotice = '✅ 跟着念数完成，能量满格！';
    playSfx(ASSET_PATHS.sfx.ding, this.getSettings?.().sfxEnabled !== false);
    this.speakCountText('太棒啦！全部完成，Super Haley 能量满格！', { rate: 1.05 });
    this.render();
  }
}
