// ============================================================================
// app.js — 课堂进度三科同步关卡主控 · 3D 大都会地图 · 剧集开场导演 ·
// 全屏互动动画舞台 & 五大做题引擎同关动态路由
// ============================================================================

import {
  ASSET_PATHS,
  MAYOR_NAME,
  loadSettings,
  saveSettings,
  loadProgress,
  saveProgress,
  resetAllProgress,
  evaluatePlayAccess,
  getActiveAssignedStageId
} from './config.js?v=v24';
import {
  SOURCE_DATA_FILES,
  CURRICULUM_STAGES,
  buildStageQuestList
} from './curriculum-stages.js?v=v24';
import {
  mountSmartImage,
  releaseSceneImages,
  playVoice,
  stopVoice,
  playSfx
} from './asset-manager.js?v=v24';
import { LaserFxEngine } from './engine-fx-laser.js?v=v24';
import { XunfeiIseRecorder } from './api-xunfei-ise.js?v=v24';
import { fetchHeuristicHint } from './api-deepseek.js?v=v24';
import { DragTreeEngine } from './engine-drag-tree.js?v=v24';
import { MathPadEngine } from './engine-math-pad.js?v=v24';
import { HanziSealEngine } from './engine-hanzi.js?v=v24';
import { ChineseQuestEngine } from './engine-chinese-quest.js?v=v24';
import { EnglishMiniEngine } from './engine-english-mini.js?v=v24';
import {
  loadAnalytics,
  resetAnalytics,
  recordQuestEvent,
  formatStandardAnswer
} from './analytics-manager.js?v=v24';
import { ParentDashboard } from './parent-dashboard.js?v=v24';
import {
  syncStateToCloudBase,
  pullStateFromCloudBase,
  getCloudBaseStatusText
} from './cloudbase-bridge.js?v=v24';
import { BattleMinigameEngine, getWeaponById } from './engine-battle-minigame.js?v=v24';
import { HeroBaseModal } from './hero-base-ui.js?v=v24';
import { EpisodeCinemaEngine } from './engine-episode-cinema.js?v=v24';
import { DungeonMapView, buildDungeonRooms, computeEarnedGears } from './engine-dungeon-map.js?v=v24';
import { getGemByStageId } from './episodes-story.js?v=v24';

const COMIC_SFX_WORDS = [
  { text: 'ZAP!', cls: '' },
  { text: 'BOOM!', cls: '' },
  { text: 'SUPER!', cls: 'variant-cyan' },
  { text: 'POW!', cls: '' },
  { text: 'DIRECT HIT!', cls: 'variant-cyan' }
];

const ROXY_THINK_LINES = [
  { audio: 'rg_think_1.mp3', text: "Hmm, not quite! Think again, you've got this!" },
  { audio: 'rg_think_2.mp3', text: 'Almost there! Take another close look and try again!' },
  { audio: 'rg_think_3.mp3', text: "Oops! Don't worry, check carefully and give it another try!" },
  { audio: 'rg_think_4.mp3', text: "Wait a second! Let's think again together. You can do it!" }
];

const ROXY_IDLE_LINE = {
  audio: 'rg_idle_cheer.mp3',
  text: "Take your time! Think carefully, I'm right here with you!"
};

const SUBJECT_META = {
  math: { icon: '📐', label: '数学', cls: 'subj-math' },
  cn: { icon: '📖', label: '语文', cls: 'subj-cn' },
  en: { icon: '🔤', label: '英语', cls: 'subj-en' }
};

class RocketGirlAcademyApp {
  constructor() {
    this.settings = loadSettings();
    this.progress = loadProgress();
    this.analytics = loadAnalytics();
    this.sourceCache = {};
    this.currentStage = null;
    this.fullStageQuestList = [];
    this.activeDungeonRoom = null;
    this.questList = [];
    this.questIdx = 0;
    this.wrongStreak = 0;
    this.correctCombo = 0;
    this.battleCharge = 0;
    this.questStartTs = 0;
    this.playGatePollTimer = null;
    this.activeWatchdogTimer = null;
    this.lastWrongDetail = '';
    this.resetConfirmPending = false;
    this.isAnimatingAttack = false;
    this.introAbortController = null;
    this.comicWordIdx = 0;
    this.roxyThinkIdx = 0;
    this.roxyBubbleTimer = null;
    this.idleCheerTimer = null;
    this.patrolTimer = null;
    this.lastRoxyRemindTs = 0;

    this.fx = new LaserFxEngine();
    this.iseRecorder = new XunfeiIseRecorder();

    this.battleMinigame = new BattleMinigameEngine({
      overlayEl: document.getElementById('battle-minigame-overlay'),
      getProgress: () => this.progress,
      onComplete: null
    });

    this.episodeCinema = new EpisodeCinemaEngine({
      overlayEl: document.getElementById('episode-cinema-overlay'),
      getSettings: () => this.settings,
      getProgress: () => this.progress,
      onMarkWatched: (stageId) => {
        if (!Array.isArray(this.progress.watchedEpisodes)) this.progress.watchedEpisodes = [];
        if (!this.progress.watchedEpisodes.includes(stageId)) {
          this.progress.watchedEpisodes.push(stageId);
          saveProgress(this.progress);
          syncStateToCloudBase({ settings: this.settings, progress: this.progress, analytics: this.analytics });
        }
      }
    });

    this.dungeonMap = new DungeonMapView({
      overlayEl: document.getElementById('dungeon-map-overlay'),
      getSettings: () => this.settings,
      getProgress: () => this.progress,
      onEnterRoom: (room) => this.enterDungeonRoom(room),
      onStartBossBattle: (earnedGears) => this.launchFullGearBossBattle(earnedGears),
      onRewatchEpisode: async (stageId) => {
        await this.episodeCinema.play(stageId, { forceFullWatch: true });
        if (this.currentStage && this.fullStageQuestList.length > 0) {
          this.dungeonMap.open(this.currentStage, this.fullStageQuestList);
        }
      },
      onBackToMap: () => this.renderMapView()
    });

    this.heroBaseModal = new HeroBaseModal({
      modalEl: document.getElementById('hero-base-modal'),
      getProgress: () => this.progress,
      saveProgressAndSync: (nextProg) => {
        this.progress = saveProgress(nextProg);
        this.updateMapHudStats?.();
        const energyEl = document.getElementById('hud-total-energy');
        if (energyEl) energyEl.textContent = String(this.progress.energy || 0);
        syncStateToCloudBase({ settings: this.settings, progress: this.progress, analytics: this.analytics });
      },
      onPracticeLaunch: () => {
        this.battleMinigame.onComplete = () => {
          this.heroBaseModal.open('allies');
        };
        this.battleMinigame.start({
          stageId: 'stage7',
          villainName: 'FREDDIE FREEZE (训练靶)',
          villainSrc: 'assets/img/villain_fog.webp',
          bgSrc: 'assets/img/bg_zone_fog.webp',
          durationSec: 12,
          practiceMode: true
        });
      },
      onToast: (msg) => this.showToast(msg)
    });

    this.stageEl = document.getElementById('quest-stage');
    this.subNavEl = document.getElementById('sub-navigation-pills');
    this.subNavBar = document.getElementById('sub-navigation-bar');

    this.dragTreeEngine = new DragTreeEngine({
      stageEl: this.stageEl,
      subNavEl: this.subNavEl,
      fx: this.fx,
      getSettings: () => this.settings,
      onStageAdvance: (doneStage, nextStage) => {
        this.hideRoxyBubble();
        this.showFeedback(true, `✨ 第 ${doneStage} 步完成！正在进入第 ${nextStage} / 4 步！`);
        this.triggerMiniLaserHit(`STAGE ${doneStage} CLEAR`);
      },
      onMissionComplete: (missionId) => this.markQuestSolved(missionId),
      onWrongAttempt: (detail, stageCfg) => this.recordWrongAttempt(detail, stageCfg, true),
      onAutoSolve: (res) => {
        if (this.isAnimatingAttack) return false;
        this.handleQuestSuccess(false, res.message);
        return true;
      },
      onAutoMistake: (res) => this.handleAutoMistake(res)
    });

    this.mathPadEngine = new MathPadEngine({
      stageEl: this.stageEl,
      fx: this.fx,
      getSettings: () => this.settings,
      onAutoSolve: (res) => {
        if (this.isAnimatingAttack) return false;
        this.handleQuestSuccess(false, res.message);
        return true;
      },
      onAutoMistake: (res) => this.handleAutoMistake(res)
    });

    this.hanziEngine = new HanziSealEngine({
      stageEl: this.stageEl,
      fx: this.fx,
      getSettings: () => this.settings,
      onAutoComplete: () => {
        this.setHeroState('rg_happy', 'SEAL READY');
        const q = this.currentQuest();
        window.setTimeout(() => {
          if (this.currentQuest() && q && this.currentQuest().id === q.id && !this.isAnimatingAttack) {
            this.handleQuestSuccess(false, `⚡ 汉字封印“${q.char}”（${q.word}）自动通关！`);
          }
        }, 420);
      },
      onWrongStroke: (detail) => this.recordWrongAttempt(detail, this.currentQuest(), true)
    });

    this.chineseEngine = new ChineseQuestEngine({
      stageEl: this.stageEl,
      fx: this.fx,
      iseRecorder: this.iseRecorder,
      getSettings: () => this.settings,
      onAutoPass: (res) => {
        if (this.isAnimatingAttack) return false;
        const isIce = Boolean(res && res.isPoemIce);
        const msg = (res && res.message) || '';
        this.handleQuestSuccess(isIce, msg);
        return true;
      },
      onWrongAttempt: (detail) => this.recordWrongAttempt(detail, this.currentQuest(), true),
      onAutoMistake: (res) => this.handleAutoMistake(res)
    });

    this.englishEngine = new EnglishMiniEngine({
      stageEl: this.stageEl,
      subNavEl: null, // 三科同关顶部统一由 stage-subject-tabs 导航
      fx: this.fx,
      iseRecorder: this.iseRecorder,
      getSettings: () => this.settings,
      onAutoPass: (res) => {
        if (this.isAnimatingAttack) return false;
        const msg = (res && res.message) || '';
        this.handleQuestSuccess(false, msg);
        return true;
      },
      onWrongAttempt: (detail) => this.recordWrongAttempt(detail, this.currentQuest(), true),
      onAutoMistake: (res) => this.handleAutoMistake(res)
    });

    this.parentDashboard = new ParentDashboard({
      getSettings: () => this.settings,
      saveSettingsAndApply: (patch) => {
        this.settings = saveSettings({ ...this.settings, ...patch });
        if (!document.getElementById('map-view')?.classList.contains('hidden')) {
          this.renderMapView();
        }
      },
      getProgress: () => this.progress,
      getAnalytics: () => this.analytics,
      fetchAllSources: () => Promise.all(Object.keys(SOURCE_DATA_FILES).map((k) => this.fetchSourceJson(k))),
      getSourceCache: () => this.sourceCache,
      onToast: (m) => this.showToast(m)
    });
  }

  async init() {
    this.bindGlobalControls();
    this.bindRoleSelectControls();
    this.bindPlayGateControls();
    this.bindLongPressParentTriggers();
    this.bindParentPinGate();
    this.bindParentModalControls();
    this.parentDashboard.bindTabs();

    // 若已绑定 CloudBase 云开发，自动同步家长端远程设置的关卡开关、游戏授权与密码
    await this.syncSettingsFromCloud();

    const params = new URLSearchParams(window.location.search || '');
    if (params.get('role') === 'student') {
      await this.enterStudentModeWithGate();
    } else {
      this.renderRoleSelectView();
    }

    // 后台预加载英语题库，保证起飞热身池（若家长开启）随时就绪
    await this.fetchSourceJson('zone7');
  }

  async syncSettingsFromCloud() {
    this.settings = loadSettings();
    const cloudDoc = await pullStateFromCloudBase(this.settings);
    if (!cloudDoc) return false;
    const patch = {};
    if (Array.isArray(cloudDoc.unlockedStages) && cloudDoc.unlockedStages.length > 0) {
      patch.unlockedStages = cloudDoc.unlockedStages;
    }
    if (cloudDoc.parentPin) patch.parentPin = cloudDoc.parentPin;
    if (typeof cloudDoc.playAllowed === 'boolean') patch.playAllowed = cloudDoc.playAllowed;
    if (typeof cloudDoc.missionAuthToken === 'string') patch.missionAuthToken = cloudDoc.missionAuthToken;
    if (typeof cloudDoc.missionOrderNote === 'string') patch.missionOrderNote = cloudDoc.missionOrderNote;
    if (typeof cloudDoc.missionDurationMin === 'number') patch.missionDurationMin = cloudDoc.missionDurationMin;
    if (typeof cloudDoc.missionGrantedAt === 'number') patch.missionGrantedAt = cloudDoc.missionGrantedAt;
    if (Array.isArray(cloudDoc.missionTargetStageIds)) patch.missionTargetStageIds = cloudDoc.missionTargetStageIds;
    if (cloudDoc.minigameTrigger) patch.minigameTrigger = cloudDoc.minigameTrigger;
    if (cloudDoc.cinemaSkipRule) patch.cinemaSkipRule = cloudDoc.cinemaSkipRule;
    if (Object.keys(patch).length > 0) {
      this.settings = saveSettings({ ...this.settings, ...patch });
    }
    return true;
  }

  stopPlayGateTimers() {
    if (this.playGatePollTimer) {
      window.clearInterval(this.playGatePollTimer);
      this.playGatePollTimer = null;
    }
    if (this.activeWatchdogTimer) {
      window.clearInterval(this.activeWatchdogTimer);
      this.activeWatchdogTimer = null;
    }
  }

  /**
   * 学生入口总闸门校验：未获家长作业验收批准则显示待命锁屏；刚获批准则触发震撼的布鲁姆市长下达任务大片仪式！
   */
  async enterStudentModeWithGate(playLockVoice = true) {
    await this.syncSettingsFromCloud();
    const access = evaluatePlayAccess(this.settings);
    if (!access.allowed) {
      this.showStudentLockScreen(access.expired, playLockVoice);
      return false;
    }

    this.hideStudentLockScreen();
    this.startActivePlayWatchdog();
    this.renderMapView();

    // 检查是否是家长新下达的市长行动指令（每次新开启演一次震撼的市长来电下达任务！）
    const token = String(this.settings.missionAuthToken || '');
    const seenKey = 'rg_seen_mission_token_v1';
    const seenToken = window.localStorage.getItem(seenKey) || '';
    if (token && token !== seenToken) {
      window.localStorage.setItem(seenKey, token);
      this.showMayorDispatchCeremony(access);
    }
    return true;
  }

  showStudentLockScreen(isExpired = false, speak = true) {
    this.stopPlayGateTimers();
    this.episodeCinema?.stop();
    this.dungeonMap?.close();
    this.battleMinigame?.stop();
    this.heroBaseModal?.close();
    document.getElementById('mayor-dispatch-overlay')?.classList.add('hidden');
    document.getElementById('combat-view')?.classList.add('hidden');
    document.getElementById('map-view')?.classList.add('hidden');
    document.getElementById('role-select-view')?.classList.remove('hidden');

    const lockEl = document.getElementById('student-lock-overlay');
    if (!lockEl) return;

    mountSmartImage(document.getElementById('lock-mayor-avatar'), ASSET_PATHS.images.mayor_call, MAYOR_NAME, 'cover');
    mountSmartImage(document.getElementById('lock-roxy-art'), ASSET_PATHS.images.rg_idle, 'Rocket Girl', 'contain');

    const tagEl = document.getElementById('lock-status-tag');
    const titleEl = document.getElementById('lock-title');
    const descEl = document.getElementById('lock-cn-desc');
    if (isExpired) {
      if (tagEl) tagEl.textContent = '⏰ 今日超英行动时间已结束 · 发射井自动锁定';
      if (titleEl) titleEl.textContent = '今天的任务时间到啦，英雄休息充电中！';
      if (descEl) {
        descEl.innerHTML =
          '火箭女孩已顺利返回基地充电！如需继续冒险，请爸爸妈妈在家长后台重新下达<strong>「市长行动指令」</strong>哦！';
      }
    } else {
      if (tagEl) tagEl.textContent = '🔒 大都会火箭发射井 · 待命锁定中';
      if (titleEl) titleEl.textContent = '先完成学校与家长任务，发射井即刻解锁！';
      if (descEl) {
        descEl.innerHTML =
          '完成今天的学习任务后，请爸爸妈妈进入家长后台点击<strong>「🚀 允许游戏并下达市长任务」</strong>，布鲁姆市长就会立刻发来紧急行动指令哦！';
      }
    }

    lockEl.classList.remove('hidden');
    if (speak) {
      playVoice(
        ASSET_PATHS.voices.mayorMissionLocked,
        'Hold on, Rocket Girl! Finish your school homework and parent tasks first!',
        'en-US',
        this.settings.sfxEnabled
      );
    }

    // 每 6 秒自动静默轮询一次（爸爸妈妈在自己手机端一点开启，孩子平板几秒内自动拉响警报弹出市长任务！）
    this.playGatePollTimer = window.setInterval(async () => {
      await this.syncSettingsFromCloud();
      const acc = evaluatePlayAccess(this.settings);
      if (acc.allowed) {
        this.enterStudentModeWithGate(false);
      }
    }, 6000);
  }

  hideStudentLockScreen() {
    if (this.playGatePollTimer) {
      window.clearInterval(this.playGatePollTimer);
      this.playGatePollTimer = null;
    }
    document.getElementById('student-lock-overlay')?.classList.add('hidden');
  }

  showMayorDispatchCeremony(access) {
    const overlay = document.getElementById('mayor-dispatch-overlay');
    if (!overlay) return;

    mountSmartImage(
      document.getElementById('dispatch-mayor-avatar'),
      ASSET_PATHS.images.mayor_call,
      MAYOR_NAME,
      'cover'
    );

    const timePill = document.getElementById('dispatch-time-pill');
    if (timePill) {
      timePill.textContent = access.unlimited
        ? '⏱️ 家长特批 · 畅玩行动'
        : `⏱️ 限时特派行动 · ${access.remainingMin} 分钟`;
    }
    const noteEl = document.getElementById('dispatch-parent-note');
    if (noteEl) {
      noteEl.textContent =
        this.settings.missionOrderNote ||
        '学校作业和每日练习全部出色完成！布鲁姆市长正式批准开启大都会超英行动！';
    }

    const assignedStageId = getActiveAssignedStageId(this.settings);
    const targetStage = CURRICULUM_STAGES.find((st) => st.id === assignedStageId) || CURRICULUM_STAGES[0];
    const targetGem = getGemByStageId(targetStage.id);
    this.pendingSingleTargetStageId = targetStage.id;

    const pillsEl = document.getElementById('dispatch-targets-pills');
    if (pillsEl) {
      pillsEl.innerHTML = `<span class="dispatch-target-chip">${targetGem.icon} 夺回【${targetGem.nameCn}】· ${targetStage.title}（反派 ${targetStage.villainName}）</span>`;
    }

    const mainBtn = document.getElementById('btn-accept-mayor-dispatch');
    const mapBtn = document.getElementById('btn-dispatch-go-map');
    if (mainBtn) {
      mainBtn.textContent = `🦸‍♂️ 收到市长指令！Super Haley 直飞夺回【${targetGem.nameCn}】！`;
    }
    mapBtn?.classList.remove('hidden');

    overlay.classList.remove('hidden');
    playSfx(ASSET_PATHS.sfx.alarm, this.settings.sfxEnabled);
    window.setTimeout(() => {
      playVoice(
        ASSET_PATHS.voices.mayorMissionApproved,
        'Attention Rocket Girl! Fantastic job finishing all your homework! Mayor Bloom hereby authorizes your superhero mission. Launch now!',
        'en-US',
        this.settings.sfxEnabled
      );
    }, 450);
  }

  startActivePlayWatchdog() {
    if (this.activeWatchdogTimer) {
      window.clearInterval(this.activeWatchdogTimer);
    }
    // 游玩期间每 15 秒静默检查一次（支持家长手机远程随时收队，或定时自动锁定）
    this.activeWatchdogTimer = window.setInterval(async () => {
      const inRoleHome = !document.getElementById('role-select-view')?.classList.contains('hidden');
      const inParentModal = !document.getElementById('parent-modal')?.classList.contains('hidden');
      if (inRoleHome || inParentModal) return;
      await this.syncSettingsFromCloud();
      const acc = evaluatePlayAccess(this.settings);
      if (!acc.allowed) {
        this.showToast(acc.expired ? '⏰ 今日超英行动时间到啦，火箭女孩返回基地充电！' : '🔒 家长已收队锁定发射井！');
        this.showStudentLockScreen(acc.expired, true);
      }
    }, 15000);
  }

  bindPlayGateControls() {
    document.getElementById('btn-lock-check')?.addEventListener('click', async () => {
      playSfx(ASSET_PATHS.sfx.snap, this.settings.sfxEnabled);
      const hint = document.getElementById('lock-poll-hint');
      if (hint) hint.textContent = '📡 正在连线大都会总部核验最新指令...';
      await this.syncSettingsFromCloud();
      const acc = evaluatePlayAccess(this.settings);
      if (acc.allowed) {
        await this.enterStudentModeWithGate(false);
      } else {
        if (hint) hint.textContent = '🔒 总部暂未收到家长开启指令，请爸爸妈妈在家长后台点击允许后再试哦！';
        this.showToast('🔒 家长还没点击开启游戏权限哦，完成后请爸爸妈妈在后台批准！');
        playVoice(
          ASSET_PATHS.voices.mayorMissionLocked,
          'Hold on, Rocket Girl! Ask your parents to send the launch order from Metro HQ!',
          'en-US',
          this.settings.sfxEnabled
        );
      }
    });

    document.getElementById('btn-lock-parent-unlock')?.addEventListener('click', () => {
      this.hideStudentLockScreen();
      this.openParentPinGate('standalone');
    });

    document.getElementById('btn-lock-back-home')?.addEventListener('click', () => {
      this.hideStudentLockScreen();
      this.renderRoleSelectView();
    });

    document.getElementById('btn-accept-mayor-dispatch')?.addEventListener('click', () => {
      document.getElementById('mayor-dispatch-overlay')?.classList.add('hidden');
      playSfx(ASSET_PATHS.sfx.ding, this.settings.sfxEnabled);
      playVoice(ASSET_PATHS.voices.rgReady, 'Rocket Girl ready for takeoff!', 'en-US', this.settings.sfxEnabled);
      this.fx.burstSparks(window.innerWidth * 0.5, window.innerHeight * 0.42, 46);
      if (this.pendingSingleTargetStageId) {
        const sid = this.pendingSingleTargetStageId;
        this.pendingSingleTargetStageId = null;
        this.requestEnterStage(sid);
      } else {
        this.showToast('🚀 布鲁姆市长行动指令已接领！点击发光城区地标立即出击！');
      }
    });

    document.getElementById('btn-dispatch-go-map')?.addEventListener('click', () => {
      document.getElementById('mayor-dispatch-overlay')?.classList.add('hidden');
      this.pendingSingleTargetStageId = null;
      playSfx(ASSET_PATHS.sfx.ding, this.settings.sfxEnabled);
      this.showToast('🗺️ 已进入大都会地图，点击已点亮的城区出发吧！');
    });
  }

  // --------------------------------------------------------------------------
  // 视图 0：首页身份选择启动屏（选学生直接做题，选家长输入密码进后台）
  // --------------------------------------------------------------------------
  renderRoleSelectView() {
    stopVoice();
    this.stopPlayGateTimers();
    this.hideStudentLockScreen();
    document.getElementById('mayor-dispatch-overlay')?.classList.add('hidden');
    this.cancelActiveIntro();
    this.clearIdleCheerTimer();
    this.stopRoxyPatrolLoop();
    this.hideRoxyBubble();
    this.iseRecorder.stop();
    this.dragTreeEngine.destroy();
    this.mathPadEngine.destroy();
    this.chineseEngine.destroy();
    this.englishEngine.destroy();
    this.mathPadEngine.toggleScratchpad(false);

    document.getElementById('combat-view')?.classList.add('hidden');
    document.getElementById('map-view')?.classList.add('hidden');
    document.getElementById('role-select-view')?.classList.remove('hidden');

    mountSmartImage(document.getElementById('role-bg-layer'), ASSET_PATHS.images.map_metro_city, '大都会3D地图', 'cover');
    mountSmartImage(document.getElementById('role-student-art'), ASSET_PATHS.images.hero_haley_idle, 'Super Haley', 'contain');
    mountSmartImage(document.getElementById('role-parent-art'), ASSET_PATHS.images.mayor_call, MAYOR_NAME, 'cover');
  }

  bindRoleSelectControls() {
    document.getElementById('btn-enter-student')?.addEventListener('click', () => {
      playSfx(ASSET_PATHS.sfx.snap, this.settings.sfxEnabled);
      this.enterStudentModeWithGate(true);
    });

    document.getElementById('btn-enter-parent')?.addEventListener('click', () => {
      playSfx(ASSET_PATHS.sfx.snap, this.settings.sfxEnabled);
      this.openParentPinGate('standalone');
    });

    document.getElementById('btn-switch-role')?.addEventListener('click', () => {
      this.renderRoleSelectView();
    });
  }

  async fetchSourceJson(srcKey) {
    if (this.sourceCache[srcKey]) return this.sourceCache[srcKey];
    if (window.__INLINED_ZONE_DATA__ && window.__INLINED_ZONE_DATA__[srcKey]) {
      this.sourceCache[srcKey] = window.__INLINED_ZONE_DATA__[srcKey];
      return this.sourceCache[srcKey];
    }
    const file = SOURCE_DATA_FILES[srcKey];
    if (!file) return null;
    try {
      const resp = await fetch(file);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      this.sourceCache[srcKey] = data;
      return data;
    } catch (_err) {
      this.showToast(`⚠️ 无法加载题库 ${file}，请确认本地 HTTP 服务正在运行。`);
      return null;
    }
  }

  showToast(message, ms = 2800) {
    const el = document.getElementById('toast-banner');
    if (!el) return;
    el.textContent = message;
    el.classList.remove('hidden');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => el.classList.add('hidden'), ms);
  }

  sleep(ms) {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
  }

  // --------------------------------------------------------------------------
  // 视图 1：全屏 3D 大都会地图（第 1 关 → 第 7 关按课堂教学周次排布，每关含三科）
  // --------------------------------------------------------------------------
  renderMapView() {
    stopVoice();
    this.cancelActiveIntro();
    this.clearIdleCheerTimer();
    this.stopRoxyPatrolLoop();
    this.hideRoxyBubble();
    this.iseRecorder.stop();
    this.dragTreeEngine.destroy();
    this.mathPadEngine.destroy();
    this.chineseEngine.destroy();
    this.englishEngine.destroy();
    this.mathPadEngine.toggleScratchpad(false);
    this.episodeCinema?.stop();
    this.dungeonMap?.close();
    document.getElementById('victory-modal')?.classList.add('hidden');
    document.getElementById('mayor-call-overlay')?.classList.add('hidden');
    document.getElementById('alarm-vignette-overlay')?.classList.add('hidden');

    releaseSceneImages(document.getElementById('combat-bg-layer'));
    releaseSceneImages(document.getElementById('rg-state-art'));
    releaseSceneImages(document.getElementById('villain-state-art'));
    releaseSceneImages(document.getElementById('victory-hero-art'));

    document.getElementById('role-select-view')?.classList.add('hidden');
    document.getElementById('combat-view')?.classList.add('hidden');
    document.getElementById('map-view')?.classList.remove('hidden');

    mountSmartImage(document.getElementById('map-bg-layer'), ASSET_PATHS.images.map_metro_city, '大都会3D地图', 'cover');
    mountSmartImage(document.getElementById('mayor-map-avatar'), ASSET_PATHS.images.mayor_call, MAYOR_NAME, 'cover');

    document.getElementById('hud-total-energy').textContent = String(this.progress.energy || 0);
    const clearedStages = (this.progress.clearedZones || []).filter((id) => id.startsWith('stage'));
    const playedStagesCount = CURRICULUM_STAGES.filter(
      (st) => clearedStages.includes(st.id) || (this.progress.completedQuests[st.id] || []).length > 0
    ).length;
    const clearedEl = document.getElementById('hud-zones-cleared');
    if (clearedEl) {
      clearedEl.textContent = `${clearedStages.length} / ${CURRICULUM_STAGES.length}`;
      clearedEl.title = `已夺回 ${clearedStages.length} 颗超能宝石，已探索 ${playedStagesCount} 个反派基地`;
    }
    // 渲染顶部 7 颗超能能量宝石镶嵌底座（无先后顺序，夺回哪颗点亮哪颗！）
    const gemsRack = document.getElementById('hud-gems-rack');
    if (gemsRack) {
      gemsRack.innerHTML = CURRICULUM_STAGES.map((st) => {
        const gem = getGemByStageId(st.id);
        const got = clearedStages.includes(st.id);
        return `<span class="gem-slot-dot ${got ? 'lit' : ''}" style="--gem-glow:${gem.glow};background:${got ? gem.grad : 'rgba(255,255,255,0.1)'};" title="${gem.nameCn}（${st.villainName}）${got ? ' · ✅已夺回' : ' · 待夺回'}">${got ? gem.icon : '◇'}</span>`;
      }).join('');
    }
    const sfxBtn = document.getElementById('btn-sound-toggle');
    if (sfxBtn) sfxBtn.textContent = this.settings.sfxEnabled ? '🔔 音效：开' : '🔕 音效：关';

    const grid = document.getElementById('zone-cards-grid');
    if (!grid) return;

    // 严格单关开放：每次只允许进入家长指派的唯一 1 颗宝石任务（不按一二三四顺序，完全以 7 宝石集齐为主线！）
    const assignedStageId = getActiveAssignedStageId(this.settings);
    const assignedCfg = CURRICULUM_STAGES.find((s) => s.id === assignedStageId) || CURRICULUM_STAGES[0];
    const assignedGem = getGemByStageId(assignedCfg.id);
    const mapTextEl = document.getElementById('mayor-map-text');
    if (mapTextEl && assignedCfg) {
      mapTextEl.textContent = `Super Haley! ${assignedCfg.villainName} stole the ${assignedGem.nameEn}! Tap the glowing beacon to watch the story and save Roxy!`;
    }

    grid.innerHTML = CURRICULUM_STAGES.map((st) => {
      const gem = getGemByStageId(st.id);
      const doneArr = this.progress.completedQuests[st.id] || [];
      const total = st.items.length;
      const pct = Math.min(100, Math.round((doneArr.length / Math.max(1, total)) * 100));
      const cleared = clearedStages.includes(st.id) || (total > 0 && doneArr.length >= total);
      const hasPlayed = cleared || doneArr.length > 0;
      const isAssigned = st.id === assignedStageId;

      let stateClass = 'unplayed-locked-zone';
      let topStatusText = '🔒 未探索';
      let titlePrefix = `${gem.icon} `;
      let footAction = '🔒 待市长指派';

      if (isAssigned) {
        stateClass = cleared ? 'active-assigned-zone cleared-zone' : 'active-assigned-zone';
        topStatusText = cleared ? '🎯 今日复刷' : '🎯 今日任务';
        titlePrefix = `${gem.icon} `;
        footAction = cleared ? '🔄 再次出发 ▶' : '🦸‍♂️ 出发救Roxy ▶';
      } else if (cleared) {
        stateClass = 'played-cleared-zone';
        topStatusText = '💎 已夺回';
        titlePrefix = `${gem.icon} `;
        footAction = '🏆 已夺回（非今日）';
      } else if (hasPlayed) {
        stateClass = 'played-partial-zone';
        topStatusText = `⭐ 已玩 ${pct}%`;
        titlePrefix = `${gem.icon} `;
        footAction = '⏸️ 待再次指派';
      }

      const subjPills = st.subjectTags
        .map((t) => `<span class="zone-subject-tag ${t.cls}">${t.label}</span>`)
        .join('');

      return `
        <article class="map-beacon-card ${stateClass}"
          data-open-stage="${st.id}"
          data-stage-open="${isAssigned ? '1' : '0'}"
          data-stage-state="${isAssigned ? 'assigned' : cleared ? 'cleared' : hasPlayed ? 'partial' : 'unplayed'}"
          style="left:${st.pinX}%;top:${st.pinY}%;"
          title="${gem.nameCn} · ${st.title}（反派 ${st.villainName}）">
          <div class="beacon-head">
            <span class="zone-pill ${isAssigned ? 'gold' : cleared ? 'cleared-pill' : ''}">${gem.icon} ${gem.nameCn}</span>
            <span class="beacon-weeks-tag ${isAssigned ? 'tag-assigned' : cleared ? 'tag-cleared' : hasPlayed ? 'tag-partial' : 'tag-locked'}">${topStatusText}</span>
          </div>
          <div class="beacon-title">${titlePrefix}${st.title} · <small style="opacity:0.82;">${st.villainName}</small></div>
          <div class="beacon-subjects-row">${subjPills}</div>
          <div class="zone-progress-bar">
            <div class="zone-progress-fill ${cleared ? 'fill-cleared' : hasPlayed ? 'fill-partial' : ''}" style="width:${pct}%"></div>
          </div>
          <div class="beacon-foot">
            <span>神装进度 ${doneArr.length}/${total}</span>
            <span class="beacon-action-label">${footAction}</span>
          </div>
        </article>
      `;
    }).join('');

    grid.querySelectorAll('[data-open-stage]').forEach((card) => {
      card.addEventListener('click', () => {
        if (card.getAttribute('data-stage-open') !== '1') {
          const stState = card.getAttribute('data-stage-state');
          const msg =
            stState === 'cleared'
              ? `💎 这颗宝石已经成功夺回啦！今天布鲁姆市长指派的是【${assignedGem.icon} ${assignedGem.nameCn} · ${assignedCfg.title}】，快去点击发光城区吧！`
              : `🔒 每次只能执行家长指派的 1 颗宝石任务哦！今天请点击发光的【${assignedGem.icon} ${assignedGem.nameCn}】出发！`;
          this.showToast(msg, 3400);
          return;
        }
        const stageId = card.getAttribute('data-open-stage');
        this.requestEnterStage(stageId);
      });
    });
  }

  async requestEnterStage(stageId) {
    const acc = evaluatePlayAccess(this.settings);
    if (!acc.allowed) {
      this.showStudentLockScreen(acc.expired, true);
      return;
    }
    const assignedStageId = getActiveAssignedStageId(this.settings);
    if (stageId !== assignedStageId) {
      this.showToast('🔒 每次只能进入家长本次指派的那 1 个关卡哦！');
      return;
    }

    const stageCfg = CURRICULUM_STAGES.find((s) => s.id === stageId);
    if (!stageCfg) return;

    // 并发加载本关涉及的全部三科原始 JSON
    const loaded = await Promise.all(stageCfg.sources.map((srcKey) => this.fetchSourceJson(srcKey)));
    if (loaded.some((d) => !d)) return;

    const questList = buildStageQuestList(stageCfg, this.sourceCache);
    if (questList.length === 0) {
      this.showToast('⚠️ 当前阶段题目为空，请检查题库文件。');
      return;
    }

    this.currentStage = stageCfg;
    this.fullStageQuestList = questList;
    this.activeDungeonRoom = null;

    // 第一/二幕：播放本关独立 2 分钟 3D 英文故事剧（反派偷走宝石 → Roxy 遇险呼唤 Haley → Super Haley 降临！）
    await this.episodeCinema.play(stageCfg.id);

    // 第三幕：打开反派基地「走迷宫 · 攒 4 件神装」地图，由 Super Haley 自由挑房间闯关！
    this.dungeonMap.open(stageCfg, questList);
  }

  /**
   * 从迷宫地图点进某个房间（仅加载该房间的 3–7 道题，全屏专注做完即回迷宫开宝箱拿神装！）
   */
  enterDungeonRoom(room) {
    if (!this.currentStage || !room || !room.quests || room.quests.length === 0) return;
    this.activeDungeonRoom = room;
    this.activeRoomWasCleared = Boolean(room.cleared);
    const gem = getGemByStageId(this.currentStage.id);
    // 一次性准备舞台并只加载一次当前题，避免英语听力题触发双声道叠音
    this.prepareCombatStage(this.currentStage, room.quests, { room, gem });
  }

  /**
   * 集齐 4 件神装后开启「Super Haley × Roxy × 光之巨人 30 秒满装终极手操决战」→ 胜利夺回能量宝石！
   */
  async launchFullGearBossBattle(earnedGears = []) {
    if (!this.currentStage) return;
    const gem = getGemByStageId(this.currentStage.id);
    const sId = this.currentStage.id;
    const trigMode = this.settings.minigameTrigger || 'every_5';

    if (trigMode !== 'off') {
      await this.runBattleMinigamePromise(30, earnedGears, gem.sceneImg);
    }

    if (!Array.isArray(this.progress.clearedZones)) this.progress.clearedZones = [];
    if (!this.progress.clearedZones.includes(sId)) {
      this.progress.clearedZones.push(sId);
      saveProgress(this.progress);
      syncStateToCloudBase({ settings: this.settings, progress: this.progress, analytics: this.analytics });
    }

    await this.fx.playCutscene(
      ASSET_PATHS.videos.laserCut,
      `💎 ${gem.nameEn.toUpperCase()} RECLAIMED! SUPER HALEY & ROXY WIN!!`,
      this.settings.sfxEnabled
    );

    this.openVictoryStage();
  }

  // --------------------------------------------------------------------------
  // 剧集开场演出导演（红灯警报 → 布鲁姆市长英文来电 + Skip → 起飞视频 → 角色飞入）
  // --------------------------------------------------------------------------
  cancelActiveIntro() {
    if (this.introAbortController) {
      this.introAbortController.aborted = true;
      if (this.introAbortController.resolveNow) {
        this.introAbortController.resolveNow();
      }
      this.introAbortController = null;
    }
  }

  async runEpisodeIntroAndEnter(stageCfg, questList) {
    this.cancelActiveIntro();
    const ctrl = { aborted: false, skippedAll: false, resolveNow: null };
    this.introAbortController = ctrl;

    this.prepareCombatStage(stageCfg, questList);

    // 步骤 1：边缘红灯警报 + sfx_alarm.mp3
    const alarmEl = document.getElementById('alarm-vignette-overlay');
    alarmEl?.classList.remove('hidden');
    playSfx(ASSET_PATHS.sfx.alarm, this.settings.sfxEnabled);

    await this.sleep(680);
    if (ctrl.aborted) {
      alarmEl?.classList.add('hidden');
      return;
    }

    // 步骤 2：布鲁姆市长紧急来电浮窗（界面中文，对话正文与语音保持英文）
    const callOverlay = document.getElementById('mayor-call-overlay');
    const skipBtn = document.getElementById('btn-skip-intro');
    const launchBtn = document.getElementById('btn-launch-mission-now');

    mountSmartImage(document.getElementById('mayor-call-avatar-slot'), ASSET_PATHS.images.mayor_call, MAYOR_NAME, 'cover');
    document.getElementById('mayor-call-zone-code').textContent = stageCfg.code;
    document.getElementById('mayor-call-villain-badge').textContent = `反派：${stageCfg.villainName.toUpperCase()}`;
    document.getElementById('mayor-call-zone-title').textContent = `${stageCfg.title}（数+语+英同步）`;
    document.getElementById('mayor-call-brief-text').textContent = stageCfg.briefText;
    callOverlay?.classList.remove('hidden');

    await new Promise((resolve) => {
      let finished = false;
      let autoTimer = null;

      const finishCall = (skipEverything = false) => {
        if (finished) return;
        finished = true;
        if (autoTimer) clearTimeout(autoTimer);
        if (skipEverything) ctrl.skippedAll = true;
        stopVoice();
        callOverlay?.classList.add('hidden');
        alarmEl?.classList.add('hidden');
        skipBtn?.removeEventListener('click', onSkipAll);
        launchBtn?.removeEventListener('click', onLaunchNow);
        ctrl.resolveNow = null;
        resolve();
      };

      const onSkipAll = () => finishCall(true);
      const onLaunchNow = () => finishCall(false);
      ctrl.resolveNow = () => finishCall(true);

      skipBtn?.addEventListener('click', onSkipAll);
      launchBtn?.addEventListener('click', onLaunchNow);

      const voicePromise = playVoice(stageCfg.briefAudio, stageCfg.briefText, 'en-US', this.settings.sfxEnabled);
      voicePromise.then(() => {
        if (!finished) {
          autoTimer = window.setTimeout(() => finishCall(false), 750);
        }
      });

      autoTimer = window.setTimeout(() => finishCall(false), 11000);
    });

    if (ctrl.aborted) return;

    // 步骤 3：全屏 H.264 起飞动画（未点跳过时播放）
    if (!ctrl.skippedAll) {
      await this.fx.playCutscene(
        ASSET_PATHS.videos.takeoff,
        `🚀 ROCKET GIRL LAUNCHING TO ${stageCfg.shortTag}!`,
        this.settings.sfxEnabled
      );
    }

    if (ctrl.aborted) return;

    // 步骤 4：角色飞入舞台对峙
    this.playStageActorsEntrance();
  }

  setStageFocusMode(answering) {
    const view = document.getElementById('combat-view');
    if (!view) return;
    view.classList.toggle('stage-focus-answering', answering);
    view.classList.toggle('stage-showtime', !answering);
  }

  playStageActorsEntrance() {
    const heroActor = document.getElementById('rg-stage-actor');
    const villainActor = document.getElementById('villain-stage-actor');

    // 题目开始前开场演出：点亮动态舞台并播放角色飞入对峙
    this.setStageFocusMode(false);
    this.setHeroState('rg_flying', 'FLYING IN!');
    if (heroActor) {
      heroActor.classList.remove('actor-enter-left', 'rg-action-patrol', 'rg-action-swoop-laser', 'rg-action-loop-cheer');
      void heroActor.offsetWidth;
      heroActor.classList.add('actor-enter-left');
    }
    if (villainActor) {
      villainActor.classList.remove('actor-enter-right', 'villain-defeated');
      void villainActor.offsetWidth;
      villainActor.classList.add('actor-enter-right');
    }

    playVoice(ASSET_PATHS.voices.rgReady, "Rocket Girl is ready! Let's save Metro City!", 'en-US', this.settings.sfxEnabled);

    // 角色帅气落地站定后，立刻切入全屏纯净无小人的专注答题模式
    window.setTimeout(() => {
      heroActor?.classList.remove('actor-enter-left');
      villainActor?.classList.remove('actor-enter-right');
      this.setHeroState('rg_idle', 'READY');
      if (!this.isAnimatingAttack) {
        this.setStageFocusMode(true);
      }
    }, 1450);
  }

  // --------------------------------------------------------------------------
  // 视图 2：全屏互动动画舞台（一关内无缝混合 数学 + 语文 + 英语 五大引擎）
  // --------------------------------------------------------------------------
  prepareCombatStage(stageCfg, questList, { room = null, gem = null } = {}) {
    this.currentStage = stageCfg;
    this.questList = questList;
    this.questIdx = 0;

    releaseSceneImages(document.getElementById('map-bg-layer'));

    document.getElementById('map-view')?.classList.add('hidden');
    document.getElementById('combat-view')?.classList.remove('hidden');
    document.getElementById('floating-hud-panel')?.classList.remove('combat-ducked');

    const bgLayer = document.getElementById('combat-bg-layer');
    if (gem && gem.sceneImg && bgLayer) {
      bgLayer.innerHTML = `<img src="${gem.sceneImg}" alt="${gem.nameCn}" class="smart-sprite-img" style="width:100%;height:100%;object-fit:cover;" />`;
    } else {
      mountSmartImage(
        bgLayer,
        ASSET_PATHS.images.bg_zone_fog,
        stageCfg.title,
        'cover',
        stageCfg.bgClass
      );
    }
    mountSmartImage(
      document.getElementById('mayor-combat-avatar'),
      ASSET_PATHS.images.mayor_call,
      MAYOR_NAME,
      'cover'
    );
    mountSmartImage(
      document.getElementById('villain-state-art'),
      stageCfg.villainAsset || ASSET_PATHS.images.villain_fog,
      stageCfg.villainName,
      'contain'
    );

    const villainActor = document.getElementById('villain-stage-actor');
    villainActor?.classList.remove('villain-defeated', 'villain-hit');

    const shortRoomTag = room
      ? `${room.icon} ${room.title.replace(/^数学|^语文|^英语|^反派/, '')}`
      : stageCfg.shortTag;
    document.getElementById('combat-zone-tag').textContent = shortRoomTag;
    document.getElementById('combat-zone-title').textContent =
      room && gem
        ? `${gem.icon} ${gem.nameCn} · ${room.title}（宝箱：${room.gear.icon}${room.gear.name}）`
        : `${stageCfg.shortTag} · ${stageCfg.title}`;
    document.getElementById('combat-villain-name').textContent = `👾 ${stageCfg.villainName.toUpperCase()}`;
    document.getElementById('villain-stage-title').textContent = stageCfg.villainName.toUpperCase();
    document.getElementById('mayor-brief-text').textContent = stageCfg.briefText;

    this.setHeroState('rg_idle', 'READY');

    // 自动跳到当前房间/本关第一道未完成题（若已全部做完则从第 1 题开始复刷）
    const solved = new Set(this.progress.completedQuests[stageCfg.id] || []);
    const firstUnsolved = this.questList.findIndex((q) => !solved.has(q.id));
    this.questIdx = firstUnsolved >= 0 ? firstUnsolved : 0;

    this.loadCurrentQuest();
  }

  currentQuest() {
    return this.questList[this.questIdx] || null;
  }

  getFriendlyQuestLabel(q) {
    if (!q) return '同步任务';
    const typeMap = {
      matrix_fill: '乘法能量矩阵',
      chant_equations: '一句口诀两算式',
      dot_array: '点阵看图列式',
      calc_pad: '口算与竖式',
      segment_diagram: '线段图应用题',
      convert_compare: '元角分换算',
      dual_pay: '两种付钱法',
      enough_change: '购物与找零',
      route_trace: '东南西北路线',
      facing_compass: '面向判方向',
      magic_square: '三阶幻方解密',
      hanzi_write: '田字格手写/OCR',
      ise_poem: '古诗声波破冰',
      story_picture: '看图讲故事',
      order_cards: '课文排序',
      splice_sentence: '关联句拼装',
      choice_card: '语文知识选择'
    };
    if (q.challenge) return '🔥 思维进阶挑战';
    if (q._engine === 'drag_tree') return '分类树与正字统计';
    if (q._subject === 'en' && q.title && q.title.includes(':')) {
      return q.title.split(':').slice(1).join(':').trim();
    }
    if (q.type && typeMap[q.type]) return typeMap[q.type];
    if (q.title && /[\u4e00-\u9fff]/.test(q.title)) {
      return q.title.replace(/^[A-Za-z0-9\s·\-]+:\s*/, '');
    }
    return '同步任务';
  }

  /**
   * 渲染本关顶部【📐 数学 / 📖 语文 / 🔤 英语】三科同步切换胶囊
   */
  renderSubjectTabs() {
    const container = document.getElementById('stage-subject-tabs');
    if (!container || !this.currentStage) return;

    const currentQ = this.currentQuest();
    const activeSubj = currentQ ? currentQ._subject : 'math';
    const solvedSet = new Set(this.progress.completedQuests[this.currentStage.id] || []);

    const order = ['math', 'cn', 'en'];
    container.innerHTML = order
      .map((subj) => {
        const list = this.questList.filter((q) => q._subject === subj);
        if (list.length === 0) return '';
        const done = list.filter((q) => solvedSet.has(q.id)).length;
        const meta = SUBJECT_META[subj];
        const tagInfo = this.currentStage.subjectTags.find((t) => t.key === subj);
        const unitLabel = tagInfo ? tagInfo.label : meta.label;
        const isAllDone = done >= list.length;
        return `
          <button type="button"
            class="subj-tab-btn ${meta.cls} ${activeSubj === subj ? 'active' : ''} ${isAllDone ? 'all-done' : ''}"
            data-jump-subj="${subj}">
            <span>${meta.icon} ${unitLabel}</span>
            <small>${isAllDone ? '✓' : `${done}/${list.length}`}</small>
          </button>
        `;
      })
      .join('');

    container.querySelectorAll('[data-jump-subj]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.isAnimatingAttack) return;
        const subj = btn.getAttribute('data-jump-subj');
        const firstUnsolvedIdx = this.questList.findIndex(
          (q) => q._subject === subj && !solvedSet.has(q.id)
        );
        const firstIdx = this.questList.findIndex((q) => q._subject === subj);
        const targetIdx = firstUnsolvedIdx >= 0 ? firstUnsolvedIdx : firstIdx;
        if (targetIdx >= 0) {
          this.questIdx = targetIdx;
          this.loadCurrentQuest();
        }
      });
    });
  }

  setHeroState(imgKey, caption) {
    mountSmartImage(document.getElementById('rg-state-art'), imgKey, caption, 'contain');
    const capEl = document.getElementById('rg-state-caption');
    if (capEl) capEl.textContent = caption;
  }

  updateCombatMeters() {
    if (!this.currentStage) return;
    // 严格按整关总题数计算 Boss 血条与英雄总充能，防止进入单个迷宫房间时因题数少导致 Boss 血条误判 0 HP
    const fullTotal = Math.max(
      1,
      (this.fullStageQuestList && this.fullStageQuestList.length) || this.questList.length
    );
    const doneCount = (this.progress.completedQuests[this.currentStage.id] || []).length;
    const ratio = Math.min(1, doneCount / fullTotal);
    const energyPct = Math.max(15, Math.round(ratio * 100));
    const villainHp = Math.max(0, Math.round((1 - ratio) * 100));

    document.getElementById('combat-energy-text').textContent = `${energyPct}%`;
    document.getElementById('hero-energy-bar').style.width = `${energyPct}%`;
    document.getElementById('combat-villain-hp-text').textContent = `${villainHp} HP`;
    document.getElementById('villain-hp-bar').style.width = `${villainHp}%`;

    const ghostBar = document.getElementById('villain-hp-ghost');
    if (ghostBar) {
      window.setTimeout(() => {
        ghostBar.style.width = `${villainHp}%`;
      }, 280);
    }
    this.updateBattleChargePill();
  }

  loadCurrentQuest() {
    this.wrongStreak = 0;
    this.lastWrongDetail = '';
    this.questStartTs = Date.now();
    this.hideFeedback();
    this.hideHintBox();
    this.hideRevealAnswerBox();
    this.hideRoxyBubble();
    this.clearIdleCheerTimer();
    this.stopRoxyPatrolLoop();
    // 每次切题强制重置 Roxy 静立姿态 + 开启静谧固定专注背景，杜绝残留动画分心
    this.setHeroState('rg_idle', 'READY');
    this.setStageFocusMode(true);
    this.updateCombatMeters();
    this.renderSubjectTabs();

    this.dragTreeEngine.destroy();
    this.mathPadEngine.destroy();
    this.chineseEngine.destroy();
    this.englishEngine.destroy();

    const q = this.currentQuest();
    if (!q || !this.currentStage) return;

    const solvedSet = new Set(this.progress.completedQuests[this.currentStage.id] || []);
    const solvedBadge = solvedSet.has(q.id) ? ' ✓' : '';
    document.getElementById('quest-progress-label').textContent = `${this.questIdx + 1} / ${this.questList.length}${solvedBadge}`;
    document.getElementById('quest-type-label').textContent = this.getFriendlyQuestLabel(q);

    // 数学题自动显示草稿纸开关，切换至非数学题时自动收起草稿纸
    const scratchBtn = document.getElementById('btn-toggle-scratchpad');
    const isMath = q._subject === 'math';
    if (scratchBtn) {
      scratchBtn.classList.toggle('hidden', !isMath);
    }
    if (!isMath) {
      this.mathPadEngine.toggleScratchpad(false);
    }

    // 仅数学 U5 分类四步任务展示第二行子步骤条
    if (this.subNavBar) {
      this.subNavBar.classList.toggle('hidden', q._engine !== 'drag_tree');
    }

    // 按当前题目所属引擎动态分发，一关内三科五种引擎无缝共存
    switch (q._engine) {
      case 'drag_tree':
        this.dragTreeEngine.loadMission(q, 1);
        break;
      case 'math_pad':
        this.mathPadEngine.loadQuest(q, q._sourceData);
        break;
      case 'hanzi':
        this.hanziEngine.loadQuest(q);
        break;
      case 'chinese':
        this.chineseEngine.loadQuest(q);
        break;
      case 'english':
        this.englishEngine.loadQuest(q);
        break;
      default:
        this.stageEl.innerHTML = '<div class="quest-card-panel">暂不支持该题型。</div>';
    }

    // 开启单题 20 秒温和英文加油提醒（做题期间保持背景与角色完全静止，不主动乱飞）
    this.startIdleCheerTimer(q.id);
  }

  stopRoxyPatrolLoop() {
    if (this.patrolTimer) {
      clearInterval(this.patrolTimer);
      this.patrolTimer = null;
    }
    const heroActor = document.getElementById('rg-stage-actor');
    heroActor?.classList.remove('rg-action-patrol', 'rg-action-swoop-laser', 'rg-action-loop-cheer');
  }

  clearIdleCheerTimer() {
    if (this.idleCheerTimer) {
      clearTimeout(this.idleCheerTimer);
      this.idleCheerTimer = null;
    }
  }

  startIdleCheerTimer(questId) {
    this.clearIdleCheerTimer();
    this.idleCheerTimer = window.setTimeout(() => {
      this.idleCheerTimer = null;
      const cur = this.currentQuest();
      const combatVisible = !document.getElementById('combat-view')?.classList.contains('hidden');
      const modalOpen = ['mayor-call-overlay', 'victory-modal', 'takeoff-modal', 'parent-modal', 'cutscene-overlay'].some(
        (id) => !document.getElementById(id)?.classList.contains('hidden')
      );
      if (!combatVisible || modalOpen || this.isAnimatingAttack || !cur || cur.id !== questId) return;
      this.showRoxyBubble(ROXY_IDLE_LINE.text, ROXY_IDLE_LINE.audio, false);
    }, 20000);
  }

  showRoxyBubble(text, audioFile = null, forceSpeak = true) {
    // 做题全屏无小人模式下，用顶部清爽的 Roxy 英文语音提示条展示（绝不出现晃动小人）
    const focusToast = document.getElementById('roxy-focus-toast');
    const focusText = document.getElementById('roxy-focus-toast-text');
    if (focusText) focusText.textContent = text;
    if (focusToast) focusToast.classList.remove('hidden');

    const now = Date.now();
    if (audioFile && (forceSpeak || now - this.lastRoxyRemindTs > 2600)) {
      this.lastRoxyRemindTs = now;
      playVoice(audioFile, text, 'en-US', this.settings.sfxEnabled);
    }

    if (this.roxyBubbleTimer) clearTimeout(this.roxyBubbleTimer);
    this.roxyBubbleTimer = window.setTimeout(() => {
      focusToast?.classList.add('hidden');
    }, 4200);
  }

  hideRoxyBubble() {
    if (this.roxyBubbleTimer) {
      clearTimeout(this.roxyBubbleTimer);
      this.roxyBubbleTimer = null;
    }
    document.getElementById('roxy-speech-bubble')?.classList.add('hidden');
    document.getElementById('roxy-focus-toast')?.classList.add('hidden');
  }

  remindRoxyThinkAgain() {
    const now = Date.now();
    const pick = ROXY_THINK_LINES[this.roxyThinkIdx % ROXY_THINK_LINES.length];
    this.roxyThinkIdx += 1;
    // 防连点刷屏：2.4 秒内重复报错仅更新气泡文字不打断正在播放的语音
    const canSpeak = now - this.lastRoxyRemindTs > 2400;
    this.showRoxyBubble(pick.text, canSpeak ? pick.audio : null, canSpeak);
  }

  async handleAutoMistake(result) {
    if (this.isAnimatingAttack || !result) return;
    playSfx(ASSET_PATHS.sfx.bounce, this.settings.sfxEnabled);
    this.showFeedback(false, `⚠️ ${result.message}`);
    await this.recordWrongAttempt(result.wrongAnswer || result.message, result.questObj || this.currentQuest(), true);
  }

  showFeedback(isOk, text) {
    const strip = document.getElementById('quest-feedback-strip');
    if (!strip) return;
    strip.className = `quest-feedback-strip ${isOk ? 'ok' : 'err'}`;
    strip.innerHTML = `<span>${text}</span>`;
    strip.classList.remove('hidden');
  }

  hideFeedback() {
    document.getElementById('quest-feedback-strip')?.classList.add('hidden');
  }

  async recordWrongAttempt(wrongDetail, questOverride = null, speakRoxyReminder = true) {
    this.wrongStreak += 1;
    this.correctCombo = 0;
    this.lastWrongDetail = wrongDetail || '';
    this.setHeroState('rg_idle', 'THINK AGAIN!');

    const q = this.currentQuest();
    const elapsedSec = this.questStartTs ? Math.round((Date.now() - this.questStartTs) / 1000) : 0;
    if (q) {
      this.questStartTs = Date.now();
      recordQuestEvent(this.analytics, {
        stage: this.currentStage,
        quest: q,
        eventType: 'wrong',
        wrongAnswer: this.lastWrongDetail,
        durationSec: elapsedSec
      });
    }

    if (speakRoxyReminder) {
      this.remindRoxyThinkAgain();
    }

    // 阶梯式教学机制：连错 3 次自动触发启发提示；连错 5 次直接揭晓标准答案与通俗解析
    if (this.wrongStreak === 3) {
      if (q) {
        recordQuestEvent(this.analytics, { stage: this.currentStage, quest: q, eventType: 'hint' });
      }
      await this.triggerHeuristicHint(questOverride || q);
    } else if (this.wrongStreak >= 5) {
      if (q) {
        recordQuestEvent(this.analytics, { stage: this.currentStage, quest: q, eventType: 'reveal' });
      }
      this.showRevealAnswerBox(q);
    }
  }

  showRevealAnswerBox(quest) {
    const q = quest || this.currentQuest();
    const box = document.getElementById('reveal-answer-box');
    const mainEl = document.getElementById('reveal-answer-main');
    const expEl = document.getElementById('reveal-answer-exp');
    if (!box || !mainEl || !q) return;

    const std = formatStandardAnswer(q);
    mainEl.textContent = `标准答案：${std.shortAnswer}`;
    if (expEl) {
      expEl.textContent = std.explanation ? `解题思路：${std.explanation}` : '照着上面的标准答案再填一遍，就能立刻发射激光过关啦！';
    }
    box.classList.remove('hidden');
  }

  hideRevealAnswerBox() {
    document.getElementById('reveal-answer-box')?.classList.add('hidden');
  }

  async triggerHeuristicHint(targetQuest) {
    const q = targetQuest || this.currentQuest();
    if (!q) return;
    const box = document.getElementById('ai-hint-box');
    const txt = document.getElementById('ai-hint-text');
    if (!box || !txt) return;

    box.classList.remove('hidden');
    txt.textContent = '⚡ 正在生成火箭思维提示...';

    const res = await fetchHeuristicHint({
      quest: q,
      wrongAnswer: this.lastWrongDetail,
      settings: this.settings
    });
    txt.textContent = res.text;
  }

  hideHintBox() {
    document.getElementById('ai-hint-box')?.classList.add('hidden');
  }

  // --------------------------------------------------------------------------
  // 战斗打击反馈：双眼红激光 + 火花爆炸 + 舞台震动 + 反派闪红 + 美漫拟声词
  // --------------------------------------------------------------------------
  spawnComicWord(overrideText = null) {
    const layer = document.getElementById('comic-sfx-layer');
    if (!layer) return;
    const pick = COMIC_SFX_WORDS[this.comicWordIdx % COMIC_SFX_WORDS.length];
    this.comicWordIdx += 1;

    const el = document.createElement('div');
    el.className = `comic-sfx-pop ${pick.cls}`.trim();
    el.textContent = overrideText || pick.text;
    layer.appendChild(el);
    window.setTimeout(() => el.remove(), 1100);
  }

  triggerStageShake() {
    const view = document.getElementById('combat-view');
    if (!view) return;
    view.classList.remove('stage-shake');
    void view.offsetWidth;
    view.classList.add('stage-shake');
    window.setTimeout(() => view.classList.remove('stage-shake'), 520);
  }

  triggerVillainHit(longDuration = false) {
    const v = document.getElementById('villain-stage-actor');
    if (!v) return;
    const cls = longDuration ? 'villain-hit-long' : 'villain-hit';
    v.classList.remove('villain-hit', 'villain-hit-long');
    void v.offsetWidth;
    v.classList.add(cls);
    window.setTimeout(() => v.classList.remove(cls), longDuration ? 1600 : 660);
  }

  async triggerMiniLaserHit(caption = 'ZAP!') {
    const heroActor = document.getElementById('rg-stage-actor');
    const heroArt = document.getElementById('rg-state-art');
    const villainArt = document.getElementById('villain-state-art');
    this.setStageFocusMode(false);
    heroActor?.classList.remove('rg-action-patrol');
    this.setHeroState('rg_laser', caption);
    playSfx(ASSET_PATHS.sfx.laser, this.settings.sfxEnabled);
    this.triggerStageShake();
    this.triggerVillainHit(true);
    this.spawnComicWord('ZAP!');
    await this.fx.fireDualEyeLaser(heroArt, villainArt, 1050);
    this.setHeroState('rg_happy', caption);
    window.setTimeout(() => {
      this.setHeroState('rg_idle', 'READY');
      if (!this.isAnimatingAttack) this.setStageFocusMode(true);
    }, 800);
  }

  async handleSubmitClick() {
    if (this.isAnimatingAttack) return;
    const q = this.currentQuest();
    if (!q || !this.currentStage) return;

    let result = { ok: false, message: '' };
    if (q._engine === 'drag_tree') {
      result = this.dragTreeEngine.validateCurrentStage();
      if (result.ok && result.stageOnly) {
        playSfx(ASSET_PATHS.sfx.ding, this.settings.sfxEnabled);
        this.showFeedback(true, result.message);
        return;
      }
    } else if (q._engine === 'math_pad') {
      result = this.mathPadEngine.validate();
    } else if (q._engine === 'hanzi') {
      result = this.hanziEngine.validate();
    } else if (q._engine === 'chinese') {
      result = this.chineseEngine.validate();
    } else if (q._engine === 'english') {
      result = this.englishEngine.validate();
    }

    if (result.ok) {
      await this.handleQuestSuccess(Boolean(result.isPoemIce), result.message);
    } else {
      playSfx(ASSET_PATHS.sfx.bounce, this.settings.sfxEnabled);
      this.showFeedback(false, `⚠️ ${result.message}`);
      await this.recordWrongAttempt(result.wrongAnswer || result.message, result.questObj || q, true);
    }
  }

  markQuestSolved(questId) {
    if (!this.currentStage) return false;
    const sId = this.currentStage.id;
    if (!this.progress.completedQuests[sId]) {
      this.progress.completedQuests[sId] = [];
    }
    const list = this.progress.completedQuests[sId];
    let newlyAdded = false;
    if (!list.includes(questId)) {
      list.push(questId);
      this.progress.energy = (this.progress.energy || 0) + 25;
      newlyAdded = true;
    }

    const fullTotal =
      (this.fullStageQuestList && this.fullStageQuestList.length) || this.questList.length;
    if (list.length >= fullTotal && !this.progress.clearedZones.includes(sId)) {
      this.progress.clearedZones.push(sId);
    }
    saveProgress(this.progress);
    return newlyAdded;
  }

  async handleQuestSuccess(isPoemIce = false, customMsg = '') {
    if (this.isAnimatingAttack) return;
    const q = this.currentQuest();
    if (!q || !this.currentStage) return;
    this.isAnimatingAttack = true;
    this.clearIdleCheerTimer();
    this.hideRoxyBubble();

    try {
      const elapsedSec = this.questStartTs ? Math.round((Date.now() - this.questStartTs) / 1000) : 0;
      this.questStartTs = Date.now();
      this.correctCombo += 1;

      recordQuestEvent(this.analytics, {
        stage: this.currentStage,
        quest: q,
        eventType: 'solve',
        durationSec: elapsedSec
      });

      this.markQuestSolved(q.id);
      syncStateToCloudBase({ settings: this.settings, progress: this.progress, analytics: this.analytics });
      this.renderSubjectTabs();
      this.showFeedback(true, customMsg || '⚡ 热射线精准命中！太阳能 +25！');

      // 1. 题目完成！立刻切换至大片演出模式（点亮背景、收起答题面板，尽情欣赏激光与 Roxy 飞行动作）
      this.setStageFocusMode(false);
      const hudPanel = document.getElementById('floating-hud-panel');
      hudPanel?.classList.add('combat-ducked');

      // 2. Roxy 俯冲升空 + 翻倍时长（1600ms）双眼热射线持续轰击 + 两段震屏与拟声词
      const heroActor = document.getElementById('rg-stage-actor');
      const heroArt = document.getElementById('rg-state-art');
      const villainArt = document.getElementById('villain-state-art');
      heroActor?.classList.remove('rg-action-patrol', 'rg-action-loop-cheer', 'rg-action-swoop-laser');
      void heroActor?.offsetWidth;
      heroActor?.classList.add('rg-action-swoop-laser');

      const equippedWeapon = getWeaponById(this.progress.equippedWeapon || 'red_heat');
      this.setHeroState('rg_laser', `${equippedWeapon.enName}!!`);
      playSfx(ASSET_PATHS.sfx.laser, this.settings.sfxEnabled);

      const laserPromise = this.fx.fireDualEyeLaser(heroArt, villainArt, 1600, equippedWeapon);
      await this.sleep(160);
      this.triggerStageShake();
      this.triggerVillainHit(true);
      this.spawnComicWord(isPoemIce ? 'SHATTER!' : null);
      this.updateCombatMeters();

      // 翻倍激光中段再爆一次冲击震动与连击拟声词
      await this.sleep(640);
      this.triggerStageShake();
      playSfx(ASSET_PATHS.sfx.laser, this.settings.sfxEnabled);
      this.spawnComicWord(this.correctCombo >= 2 ? `${this.correctCombo}x COMBO!` : 'SUPER ZAP!');

      await laserPromise;
      heroActor?.classList.remove('rg-action-swoop-laser');

      // 3. 胜利欢呼与飞行庆祝：连对3/5题触发专属热血语音 + 空中 360° 螺旋空翻！
      const doLoopCheer = this.correctCombo >= 2 || Boolean(q.challenge);
      this.setHeroState('rg_flying', doLoopCheer ? 'SUPER FLY!!' : 'VICTORY FLY!');
      playSfx(ASSET_PATHS.sfx.ding, this.settings.sfxEnabled);
      let voicePick = Math.random() > 0.5 ? ASSET_PATHS.voices.rgCorrect1 : ASSET_PATHS.voices.rgCorrect2;
      let voiceText = 'Awesome laser shot!';
      if (this.correctCombo === 3) {
        voicePick = ASSET_PATHS.voices.rgCombo3;
        voiceText = 'Triple combo! You are unstoppable!';
      } else if (this.correctCombo > 0 && this.correctCombo % 5 === 0) {
        voicePick = ASSET_PATHS.voices.rgCombo5;
        voiceText = 'Mega combo! Super energy rising!';
      }
      playVoice(voicePick, voiceText, 'en-US', this.settings.sfxEnabled);

      // 同步为 20 秒手操激战与光之巨人召唤充能
      this.battleCharge += 1;
      this.updateBattleChargePill();

      if (heroActor) {
        const flyCls = doLoopCheer ? 'rg-action-loop-cheer' : 'rg-action-patrol';
        heroActor.classList.remove('rg-action-loop-cheer', 'rg-action-patrol');
        void heroActor.offsetWidth;
        heroActor.classList.add(flyCls);
        this.fx.burstSparks(window.innerWidth * 0.25, window.innerHeight * 0.24, doLoopCheer ? 34 : 20);
        await this.sleep(doLoopCheer ? 1280 : 1150);
        heroActor.classList.remove(flyCls);
      } else {
        await this.sleep(820);
      }

      // 4. 检测当前迷宫房间是否已全部破关 → 立即退回迷宫地图开宝箱装配实战神装！
      const sId = this.currentStage.id;
      const doneArr = this.progress.completedQuests[sId] || [];
      const doneSet = new Set(doneArr);
      const trigMode = this.settings.minigameTrigger || 'every_5';
      const chargeTarget = trigMode === 'every_3' ? 3 : 5;

      if (this.activeDungeonRoom) {
        const roomAllSolved = this.activeDungeonRoom.quests.every((rq) => doneSet.has(rq.id));
        const justClearedNow = roomAllSolved && !this.activeRoomWasCleared;
        const finishedReplayLast = this.activeRoomWasCleared && this.questIdx >= this.questList.length - 1;
        if (justClearedNow || finishedReplayLast) {
          const unlockedGear = justClearedNow ? this.activeDungeonRoom.gear : null;
          this.activeDungeonRoom = null;
          this.activeRoomWasCleared = false;
          hudPanel?.classList.remove('combat-ducked');
          document.getElementById('combat-view')?.classList.add('hidden');
          this.dungeonMap.open(this.currentStage, this.fullStageQuestList, {
            newlyUnlockedGear: unlockedGear
          });
          if (!justClearedNow) {
            this.showToast('✅ 本房间复刷练习完成！可选择其他迷宫房间或开启满装 Boss 决战！');
          }
          return;
        }
      } else {
        const fullTotal = (this.fullStageQuestList && this.fullStageQuestList.length) || this.questList.length;
        if (doneArr.length >= fullTotal) {
          const rooms = buildDungeonRooms(this.currentStage, this.fullStageQuestList || this.questList);
          const gears = computeEarnedGears(rooms, doneArr);
          hudPanel?.classList.remove('combat-ducked');
          await this.launchFullGearBossBattle(gears);
          return;
        }
      }

      // 4.5 关卡中途攒满充能槽 → 携带当前已获得的迷宫神装，触发 20 秒双人前哨激战！
      if ((trigMode === 'every_5' || trigMode === 'every_3') && this.battleCharge >= chargeTarget) {
        this.battleCharge = 0;
        this.updateBattleChargePill();
        const rooms = buildDungeonRooms(this.currentStage, this.fullStageQuestList || this.questList);
        const curGears = computeEarnedGears(rooms, doneArr);
        const gem = getGemByStageId(sId);
        await this.runBattleMinigamePromise(20, curGears, gem.sceneImg);
      }

      // 5. 恢复面板并切入房间内下一道未做题（若后面的都做过了，自动回头补前面跳过未做的题！）
      hudPanel?.classList.remove('combat-ducked');
      const nextAfter = this.questList.findIndex((item, idx) => idx > this.questIdx && !doneSet.has(item.id));
      const anyEarlier = this.questList.findIndex((item) => !doneSet.has(item.id));
      if (!this.activeRoomWasCleared && nextAfter >= 0) {
        this.questIdx = nextAfter;
        this.loadCurrentQuest();
      } else if (!this.activeRoomWasCleared && anyEarlier >= 0) {
        this.questIdx = anyEarlier;
        this.loadCurrentQuest();
      } else if (this.questIdx < this.questList.length - 1) {
        this.questIdx += 1;
        this.loadCurrentQuest();
      } else {
        this.setHeroState('rg_idle', 'READY');
        this.setStageFocusMode(true);
      }
    } finally {
      this.isAnimatingAttack = false;
    }
  }

  openVictoryStage() {
    const modal = document.getElementById('victory-modal');
    if (!modal || !this.currentStage) {
      this.renderMapView();
      return;
    }

    const clearedCount = (this.progress.clearedZones || []).filter((id) => id.startsWith('stage')).length;
    const gem = getGemByStageId(this.currentStage.id);
    const artSlot = document.getElementById('victory-hero-art');
    if (artSlot) {
      artSlot.innerHTML = `
        <div class="victory-duo-wrap">
          <img src="assets/img/hero_haley_idle.webp" alt="Super Haley" class="victory-haley-img" />
          <div class="victory-gem-burst" style="background:${gem.grad};box-shadow:0 0 36px ${gem.glow};">${gem.icon}</div>
          <img src="assets/img/rg_idle.webp" alt="Rocket Girl" class="victory-roxy-img" />
        </div>
      `;
    }
    document.getElementById('victory-zone-title').textContent = `${gem.icon} 成功夺回【${gem.nameCn}】！`;
    document.getElementById('victory-subtitle').textContent =
      `"We did it, Haley! You won back the ${gem.nameEn} and saved Metro City with me!" Super Haley 与 Rocket Girl 联手击败 ${this.currentStage.villainName}，宝石已镶嵌进大都会底座！`;
    document.getElementById('victory-total-energy').textContent = String(this.progress.energy || 0);
    document.getElementById('victory-zones-count').textContent = `${clearedCount} / ${CURRICULUM_STAGES.length} 颗宝石`;

    modal.classList.remove('hidden');
    const cx = window.innerWidth * 0.5;
    const cy = window.innerHeight * 0.35;
    this.fx.burstSparks(cx - 120, cy, 32);
    this.fx.burstSparks(cx + 120, cy, 32);
    playVoice(
      ASSET_PATHS.voices.haleyGemVictory,
      'We did it, Haley! We won back the Power Gem and saved Metro City together!',
      'en-US',
      this.settings.sfxEnabled
    );
  }

  updateBattleChargePill() {
    const pill = document.getElementById('battle-charge-pill');
    const txt = document.getElementById('battle-charge-text');
    if (!pill || !txt) return;
    const mode = this.settings.minigameTrigger || 'every_5';
    if (mode === 'off') {
      pill.classList.add('hidden');
      return;
    }
    pill.classList.remove('hidden');
    if (mode === 'boss_only') {
      txt.textContent = 'Boss决战';
      pill.classList.remove('charge-hot');
      return;
    }
    const target = mode === 'every_3' ? 3 : 5;
    const cur = Math.min(target, this.battleCharge || 0);
    txt.textContent = `${cur} / ${target}`;
    pill.classList.toggle('charge-hot', cur >= target - 1);
  }

  runBattleMinigamePromise(durationSec = 20, earnedGears = [], customBgSrc = '') {
    return new Promise((resolve) => {
      if (!this.currentStage) {
        resolve();
        return;
      }
      const villainFile = `${this.currentStage.villainAsset || 'villain_fog'}.webp`;
      const gem = getGemByStageId(this.currentStage.id);
      this.battleMinigame.onComplete = (res) => {
        if (res && res.bonusEnergy > 0) {
          this.progress.energy = (this.progress.energy || 0) + res.bonusEnergy;
          saveProgress(this.progress);
          syncStateToCloudBase({ settings: this.settings, progress: this.progress, analytics: this.analytics });
          this.showToast(`⚡ 激战嘉奖 +${res.bonusEnergy} 太阳能量！可去“英雄基地”解锁新武器与机甲霸王龙！`);
        }
        resolve();
      };
      this.battleMinigame.start({
        stageId: this.currentStage.id,
        villainName: this.currentStage.villainName || 'FREDDIE FREEZE',
        villainSrc: `assets/img/${villainFile}`,
        bgSrc: customBgSrc || gem.sceneImg || 'assets/img/bg_zone_fog.webp',
        durationSec,
        practiceMode: false,
        earnedGears
      });
    });
  }

  // --------------------------------------------------------------------------
  // 全局控制按钮与 2 秒长按家长控制台
  // --------------------------------------------------------------------------
  bindGlobalControls() {
    document.getElementById('btn-hero-base')?.addEventListener('click', () => {
      const acc = evaluatePlayAccess(this.settings);
      if (!acc.allowed) {
        this.showStudentLockScreen(acc.expired, true);
        return;
      }
      this.heroBaseModal.open('allies');
    });

    document.getElementById('btn-map-intro-voice')?.addEventListener('click', () => {
      playVoice(
        ASSET_PATHS.voices.mayorIntro,
        'Welcome back, Rocket Girl! This is Mayor Bloom calling from Metro HQ. Tap any zone beacon to launch your mission!',
        'en-US',
        true
      );
    });

    document.getElementById('btn-sound-toggle')?.addEventListener('click', () => {
      this.settings.sfxEnabled = !this.settings.sfxEnabled;
      saveSettings(this.settings);
      const btn = document.getElementById('btn-sound-toggle');
      if (btn) btn.textContent = this.settings.sfxEnabled ? '🔔 音效：开' : '🔕 音效：关';
      if (!this.settings.sfxEnabled) stopVoice();
    });

    document.getElementById('btn-back-maze')?.addEventListener('click', () => {
      if (this.currentStage && this.fullStageQuestList && this.fullStageQuestList.length > 0) {
        stopVoice();
        this.iseRecorder.stop();
        document.getElementById('combat-view')?.classList.add('hidden');
        this.dungeonMap.open(this.currentStage, this.fullStageQuestList);
      } else {
        this.renderMapView();
      }
    });

    document.getElementById('btn-back-map')?.addEventListener('click', () => {
      this.renderMapView();
    });

    document.getElementById('btn-toggle-brief')?.addEventListener('click', () => {
      document.getElementById('hud-brief-drawer')?.classList.toggle('hidden');
    });

    document.getElementById('btn-replay-voice')?.addEventListener('click', () => {
      const q = this.currentQuest();
      if (!this.currentStage) return;
      if (q && q._engine === 'english') {
        this.englishEngine.playQuestAudio();
      } else if (q && q.type === 'ise_poem' && q.iseText) {
        playVoice(null, q.iseText, 'zh-CN', true);
      } else if (q && q.type === 'story_picture' && q.sampleStory) {
        playVoice(null, q.sampleStory, 'zh-CN', true);
      } else {
        playVoice(this.currentStage.briefAudio, this.currentStage.briefText, 'en-US', true);
      }
    });

    document.getElementById('btn-hint-pulse')?.addEventListener('click', () => {
      this.triggerHeuristicHint(this.currentQuest());
    });

    document.getElementById('btn-prev-quest')?.addEventListener('click', () => {
      if (this.questList.length === 0 || this.isAnimatingAttack) return;
      this.questIdx = (this.questIdx - 1 + this.questList.length) % this.questList.length;
      this.loadCurrentQuest();
    });

    document.getElementById('btn-next-quest')?.addEventListener('click', () => {
      if (this.questList.length === 0 || this.isAnimatingAttack) return;
      this.questIdx = (this.questIdx + 1) % this.questList.length;
      this.loadCurrentQuest();
    });

    document.getElementById('btn-toggle-scratchpad')?.addEventListener('click', () => {
      this.mathPadEngine.toggleScratchpad();
    });

    document.getElementById('btn-reset-quest')?.addEventListener('click', () => {
      this.mathPadEngine.clearScratchpad();
      this.loadCurrentQuest();
    });

    document.getElementById('btn-submit-quest')?.addEventListener('click', () => {
      this.handleSubmitClick();
    });

    document.getElementById('btn-victory-back-map')?.addEventListener('click', () => {
      this.renderMapView();
    });

    document.getElementById('btn-victory-replay-clip')?.addEventListener('click', async () => {
      await this.fx.playCutscene(
        ASSET_PATHS.videos.victory,
        '🏆 ROCKET GIRL VICTORY CELEBRATION!',
        this.settings.sfxEnabled
      );
    });
  }

  bindLongPressParentTriggers() {
    const pairs = [
      { btnId: 'btn-parent-hold-map', ringId: 'hold-ring-map' },
      { btnId: 'btn-parent-hold-combat', ringId: 'hold-ring-combat' }
    ];

    pairs.forEach(({ btnId, ringId }) => {
      const btn = document.getElementById(btnId);
      const ring = document.getElementById(ringId);
      if (!btn) return;

      let holdTimer = null;
      let triggered = false;

      const startHold = (e) => {
        e.preventDefault();
        triggered = false;
        ring?.classList.add('holding');
        holdTimer = window.setTimeout(() => {
          triggered = true;
          ring?.classList.remove('holding');
          this.openParentPinGate();
        }, 2000);
      };

      const cancelHold = () => {
        if (holdTimer) {
          clearTimeout(holdTimer);
          holdTimer = null;
        }
        ring?.classList.remove('holding');
        if (!triggered) {
          this.showToast('🔒 长按左上角 🚀 徽章 2 秒可打开家长设置', 1600);
        }
      };

      btn.addEventListener('pointerdown', startHold);
      btn.addEventListener('pointerup', cancelHold);
      btn.addEventListener('pointerleave', () => {
        if (holdTimer) clearTimeout(holdTimer);
        holdTimer = null;
        ring?.classList.remove('holding');
      });
      btn.addEventListener('pointercancel', cancelHold);
    });
  }

  openParentPinGate(targetMode = 'modal') {
    this.pinInput = '';
    this.pinTargetMode = targetMode;
    const msg = document.getElementById('pin-gate-msg');
    if (msg) {
      msg.style.color = '#90caf9';
      msg.textContent = '学生端无需密码；进入家长学情与答案库需输入密码';
    }
    this.syncPinDots();
    document.getElementById('parent-pin-modal')?.classList.remove('hidden');
  }

  syncPinDots() {
    const targetLen = Math.max(4, String(this.settings.parentPin || '9805').length);
    const row = document.getElementById('pin-dots-row');
    if (!row) return;
    row.innerHTML = Array.from({ length: targetLen }, (_, i) =>
      `<span class="pin-dot ${i < (this.pinInput || '').length ? 'filled' : ''}"></span>`
    ).join('');
  }

  processPinKey(k) {
    const modal = document.getElementById('parent-pin-modal');
    if (!modal || modal.classList.contains('hidden')) return;
    const expected = String(this.settings.parentPin || '9805');
    if (k === 'CLR') {
      this.pinInput = '';
    } else if (k === 'DEL') {
      this.pinInput = (this.pinInput || '').slice(0, -1);
    } else if (/^\d$/.test(k) && (this.pinInput || '').length < expected.length) {
      this.pinInput = (this.pinInput || '') + k;
    }
    this.syncPinDots();
    if ((this.pinInput || '').length === expected.length) {
      if (this.pinInput === expected) {
        modal.classList.add('hidden');
        this.pinInput = '';
        window.sessionStorage.setItem('rg_parent_unlocked_session_v1', '1');
        if (this.pinTargetMode === 'standalone') {
          window.location.href = 'parent.html';
        } else {
          this.openParentModal();
        }
      } else {
        const msg = document.getElementById('pin-gate-msg');
        if (msg) {
          msg.style.color = '#ff8a80';
          msg.textContent = '❌ 密码不对哦，请重新输入！';
        }
        playSfx(ASSET_PATHS.sfx.bounce, this.settings.sfxEnabled);
        this.pinInput = '';
        window.setTimeout(() => this.syncPinDots(), 260);
      }
    }
  }

  bindParentPinGate() {
    const modal = document.getElementById('parent-pin-modal');
    if (!modal) return;
    modal.querySelectorAll('[data-pin-num]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.processPinKey(btn.getAttribute('data-pin-num'));
      });
    });

    // 支持电脑端直接敲数字键盘输入家长密码
    window.addEventListener('keydown', (e) => {
      if (modal.classList.contains('hidden')) return;
      if (/^\d$/.test(e.key)) {
        this.processPinKey(e.key);
      } else if (e.key === 'Backspace') {
        this.processPinKey('DEL');
      } else if (e.key === 'Escape') {
        modal.classList.add('hidden');
        this.pinInput = '';
      }
    });

    document.getElementById('btn-pin-cancel')?.addEventListener('click', () => {
      modal.classList.add('hidden');
      this.pinInput = '';
    });
  }

  openParentModal() {
    this.resetConfirmPending = false;
    const msg = document.getElementById('reset-confirm-msg');
    if (msg) msg.textContent = '';

    const pinEl = document.getElementById('cfg-parent-pin');
    if (pinEl) pinEl.value = this.settings.parentPin || '9805';
    const cbEnv = document.getElementById('cfg-cb-envid');
    if (cbEnv) cbEnv.value = this.settings.cloudbaseEnvId || '';
    const cbModel = document.getElementById('cfg-cb-model');
    if (cbModel) cbModel.value = this.settings.cloudbaseAiModel || 'hy4-flash';
    const cbEp = document.getElementById('cfg-cb-endpoint');
    if (cbEp) cbEp.value = this.settings.cloudbaseAiEndpoint || '';
    const cbNote = document.getElementById('cfg-cb-status-note');
    if (cbNote) cbNote.textContent = getCloudBaseStatusText(this.settings);

    document.getElementById('cfg-xf-appid').value = this.settings.xfAppId || '';
    document.getElementById('cfg-xf-apikey').value = this.settings.xfApiKey || '';
    document.getElementById('cfg-xf-apisecret').value = this.settings.xfApiSecret || '';
    document.getElementById('cfg-xf-passscore').value = String(this.settings.passScore ?? 70);
    document.getElementById('cfg-pass-score-val').textContent = String(this.settings.passScore ?? 70);
    const tolEl = document.getElementById('cfg-xf-tolerance');
    if (tolEl) {
      tolEl.value = String(this.settings.speechTolerance ?? 8);
      document.getElementById('cfg-speech-tol-val').textContent = tolEl.value;
    }
    document.getElementById('cfg-ds-apikey').value = this.settings.dsApiKey || '';
    document.getElementById('cfg-ds-baseurl').value = this.settings.dsBaseUrl || 'https://api.deepseek.com';
    document.getElementById('cfg-ds-model').value = this.settings.dsModel || 'deepseek-chat';
    const ocrModelEl = document.getElementById('cfg-ds-ocr-model');
    if (ocrModelEl) ocrModelEl.value = this.settings.dsOcrModel || '';
    const ocrBaseEl = document.getElementById('cfg-ds-ocr-baseurl');
    if (ocrBaseEl) ocrBaseEl.value = this.settings.dsOcrBaseUrl || '';
    document.getElementById('cfg-mock-speech').value = this.settings.mockSpeechMode || 'auto_smart';
    const mgEl = document.getElementById('cfg-minigame-trigger');
    if (mgEl) mgEl.value = this.settings.minigameTrigger || 'every_5';
    const csEl = document.getElementById('cfg-cinema-skip');
    if (csEl) csEl.value = this.settings.cinemaSkipRule || 'after_45s';
    document.getElementById('cfg-takeoff-enabled').checked = Boolean(this.settings.enableTakeoff);

    document.getElementById('parent-modal')?.classList.remove('hidden');
    this.parentDashboard.open('launch');
  }

  bindParentModalControls() {
    const passSlider = document.getElementById('cfg-xf-passscore');
    passSlider?.addEventListener('input', () => {
      document.getElementById('cfg-pass-score-val').textContent = passSlider.value;
    });

    const tolSlider = document.getElementById('cfg-xf-tolerance');
    tolSlider?.addEventListener('input', () => {
      document.getElementById('cfg-speech-tol-val').textContent = tolSlider.value;
    });

    document.getElementById('btn-save-settings')?.addEventListener('click', () => {
      const nextPin = (document.getElementById('cfg-parent-pin')?.value || '').trim();
      this.settings = saveSettings({
        ...this.settings,
        parentPin: nextPin.length >= 4 ? nextPin : this.settings.parentPin || '9805',
        cloudbaseEnvId: (document.getElementById('cfg-cb-envid')?.value || '').trim(),
        cloudbaseAiModel: document.getElementById('cfg-cb-model')?.value || 'hy4-flash',
        cloudbaseAiEndpoint: (document.getElementById('cfg-cb-endpoint')?.value || '').trim(),
        xfAppId: document.getElementById('cfg-xf-appid').value.trim(),
        xfApiKey: document.getElementById('cfg-xf-apikey').value.trim(),
        xfApiSecret: document.getElementById('cfg-xf-apisecret').value.trim(),
        passScore: parseInt(document.getElementById('cfg-xf-passscore').value, 10) || 70,
        speechTolerance: parseInt(document.getElementById('cfg-xf-tolerance')?.value || '8', 10),
        dsApiKey: document.getElementById('cfg-ds-apikey').value.trim(),
        dsBaseUrl: document.getElementById('cfg-ds-baseurl').value.trim() || 'https://api.deepseek.com',
        dsModel: document.getElementById('cfg-ds-model').value.trim() || 'deepseek-chat',
        dsOcrModel: document.getElementById('cfg-ds-ocr-model')?.value.trim() || '',
        dsOcrBaseUrl: document.getElementById('cfg-ds-ocr-baseurl')?.value.trim() || '',
        mockSpeechMode: document.getElementById('cfg-mock-speech').value,
        minigameTrigger: document.getElementById('cfg-minigame-trigger')?.value || 'every_5',
        cinemaSkipRule: document.getElementById('cfg-cinema-skip')?.value || 'after_45s',
        enableTakeoff: document.getElementById('cfg-takeoff-enabled').checked
      });
      syncStateToCloudBase({ settings: this.settings, progress: this.progress, analytics: this.analytics });
      document.getElementById('parent-modal')?.classList.add('hidden');
      this.showToast('✅ 家长设置已保存到本机！');
      if (!document.getElementById('map-view')?.classList.contains('hidden')) {
        this.renderMapView();
      }
    });

    document.getElementById('btn-close-settings')?.addEventListener('click', () => {
      document.getElementById('parent-modal')?.classList.add('hidden');
      const inRoleHome = !document.getElementById('role-select-view')?.classList.contains('hidden');
      if (!inRoleHome) {
        this.enterStudentModeWithGate(false);
      }
    });

    document.getElementById('btn-reset-progress')?.addEventListener('click', () => {
      const msg = document.getElementById('reset-confirm-msg');
      if (!this.resetConfirmPending) {
        this.resetConfirmPending = true;
        if (msg) msg.textContent = '请再次点击“重置”确认清空所有星星和太阳能记录。';
        return;
      }
      this.progress = resetAllProgress();
      this.analytics = resetAnalytics();
      this.resetConfirmPending = false;
      if (msg) msg.textContent = '✅ 全部学习进度与学情统计已重置！';
      this.parentDashboard.open('overview');
      this.renderMapView();
    });
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const app = new RocketGirlAcademyApp();
  app.init();
});
