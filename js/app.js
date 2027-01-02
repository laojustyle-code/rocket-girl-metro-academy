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
  mergeProgressSafe,
  hasProgressMeaningfulDiff,
  evaluatePlayAccess,
  getActiveAssignedStageId,
  getActiveAssignedStageIds,
  getLocalDateKey,
  evaluateHomeworkGate,
  normalizeParentPin,
  normalizeResumePoint,
  loadLocalResumePoint,
  saveLocalResumePoint,
  isParentSandboxMode
} from './config.js?v=v56';
import {
  SOURCE_DATA_FILES,
  CURRICULUM_STAGES,
  buildStageQuestList
} from './curriculum-stages.js?v=v56';
import {
  mountSmartImage,
  releaseSceneImages,
  playVoice,
  stopVoice,
  playSfx
} from './asset-manager.js?v=v59';
import { LaserFxEngine } from './engine-fx-laser.js?v=v56';
import { XunfeiIseRecorder } from './api-xunfei-ise.js?v=v56';
import { fetchHeuristicHint } from './api-deepseek.js?v=v61';
import { DragTreeEngine } from './engine-drag-tree.js?v=v56';
import { MathPadEngine, getMathQuestBatchLimit } from './engine-math-pad.js?v=v56';
import { HanziSealEngine } from './engine-hanzi.js?v=v56';
import { ChineseQuestEngine } from './engine-chinese-quest.js?v=v60';
import { EnglishMiniEngine } from './engine-english-mini.js?v=v61';
import {
  loadAnalytics,
  saveAnalytics,
  resetAnalytics,
  mergeAnalyticsSafe,
  recordQuestEvent,
  recordQuestTimelineEvent,
  recordWritingLog,
  recordTutorLog,
  recordBugReport,
  recordEnWordLookup,
  recordCnHardChar,
  recordHomeworkWrongWords,
  formatStandardAnswer,
  getTodayKey
} from './analytics-manager.js?v=v68';
import { StudyTutorDrawer } from './engine-study-tutor.js?v=v68';
import { DailyPoemModal } from './engine-daily-poem.js?v=v56';
import { DailyHomeworkModal } from './engine-daily-homework.js?v=v60';
import { ParentDashboard } from './parent-dashboard.js?v=v68';
import {
  syncStudentProgressToCloudBase,
  syncParentControlToCloudBase,
  resetStudentProgressInCloudBase,
  pullStateFromCloudBase,
  getCloudBaseStatusText,
  getCloudReadMode
} from './cloudbase-bridge.js?v=v56';
import { initFullscreenSystem, tryAutoEnterFullscreen } from './fullscreen-helper.js?v=v56';
import { BattleMinigameEngine, getWeaponById, ALLY_CATALOG } from './engine-battle-minigame.js?v=v56';
import { HeroBaseModal } from './hero-base-ui.js?v=v56';
import { EpisodeCinemaEngine } from './engine-episode-cinema.js?v=v56';
import { FitnessBreakEngine } from './engine-fitness-break.js?v=v56';
import { DungeonMapView, buildDungeonRooms, computeEarnedGears } from './engine-dungeon-map.js?v=v56';
import { getGemByStageId } from './episodes-story.js?v=v56';
import { loadStageUpgradeBank, buildReplayGateQuests, ReplayGateModal } from './engine-upgrade-mode.js?v=v56';
import { getActiveHoliday, HolidayEggPlayer, evaluateHolidayEggUnlock } from './engine-holiday-egg.js?v=v56';
import { ConcertHallEngine } from './engine-concert-hall.js?v=v67';
import { getDefaultConcertShowId, normalizeConcertConfig } from './concert-hall-data.js?v=v58';
import { BirdRescueEngine, getBirdRescueSolvedSet } from './engine-bird-rescue.js?v=v68';
import { RoxyWishModal, sendFamilyMailNotification } from './engine-mailbox.js?v=v56';
import { StudentActivityTracker } from './activity-tracker.js?v=v56';
import { initPwaInstallHelper } from './pwa-install-helper.js?v=v56';
import { WritingWorkshopModal } from './engine-writing-photo.js?v=v60';
import {
  EggyGuestModal,
  getUnlockedEggySkins,
  evaluateEggyUnlockForStage
} from './eggy-guest-stage.js?v=v56';
import {
  isStrictAntiGuessQuest,
  buildRetestVariantQuest
} from './retest-variant.js?v=v56';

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
    this.currentMathBatch = [];
    this.questWrongStreaks = {};
    this.wrongStreak = 0;
    this.correctCombo = 0;
    this.battleCharge = 0;
    this.questStartTs = 0;
    this.playGatePollTimer = null;
    this.activeWatchdogTimer = null;
    this.lastLocalParentModalWriteAt = 0;
    this.lastHeartbeatSentAt = 0;
    this.lastUserInteractionAt = Date.now();
    this.lockScreenEnteredAt = 0;
    this.lockSleepPaused = false;
    this.remoteCheckInFlight = false;
    this.lastAutoDiffPushAt = 0;
    this.progressPushDebounceTimer = null;
    this.progressPushPendingStageId = '';
    this.userActivityBound = false;
    this.questFirstInputCaptured = false;
    this.questStageInputBound = false;
    this.lastActiveQuestRef = null;
    this.lastActiveQuestSolved = false;
    this.recentRuntimeErrors = [];

    window.addEventListener('error', (e) => {
      const msg = String(e?.message || 'runtime error').slice(0, 140);
      this.recentRuntimeErrors.push(msg);
      if (this.recentRuntimeErrors.length > 5) this.recentRuntimeErrors = this.recentRuntimeErrors.slice(-5);
    });
    window.addEventListener('unhandledrejection', (e) => {
      const msg = String(e?.reason?.message || e?.reason || 'unhandled promise').slice(0, 140);
      this.recentRuntimeErrors.push(msg);
      if (this.recentRuntimeErrors.length > 5) this.recentRuntimeErrors = this.recentRuntimeErrors.slice(-5);
    });
    this.lastWrongDetail = '';
    this.resetConfirmPending = false;
    this.isAnimatingAttack = false;
    this.introAbortController = null;
    this.comicWordIdx = 0;
    this.roxyThinkIdx = 0;
    this.roxyQuestMissCount = 0;
    this.roxyBubbleTimer = null;
    this.idleCheerTimer = null;
    this.patrolTimer = null;
    this.lastRoxyRemindTs = 0;
    this.fitnessBonusRage = 0;
    this.stagePlayMode = 'normal'; // 'normal' | 'upgrade'
    this.inReplayGateMode = false;
    this.replayGateSolvedIds = new Set();
    this.currentUpgradeBank = null;
    this.pendingReplayStageCfg = null;
    this.pendingReplayUpgradeBank = null;
    this.activeHoliday = getActiveHoliday();
    // v47 防试错 + 房末换数变式复仇 + 蛋仔解锁统计
    this.roomRetestQueue = [];
    this.roomLockedIds = new Set();
    this.roomOrigQuestList = [];
    this.inRoomRetestMode = false;
    this.stagePerfStats = {};
    this.lastEggyEval = null;
    this.activeSessionId = '';
    this.roxyBriefTimer = null;
    this.victoryPopupTimer = null;

    this.activityTracker = new StudentActivityTracker({
      getProgress: () => this.progress,
      saveProgressFn: (p) => saveProgress(p),
      getCurrentStage: () => this.currentStage,
      getCurrentQuest: () => this.currentQuest?.() || null,
      onUrgentFlush: () => {
        this.pushStudentProgressMerged(this.currentStage?.id || '').catch(() => {});
      }
    });

    this.fx = new LaserFxEngine();
    this.iseRecorder = new XunfeiIseRecorder();

    this.eggyGuestModal = new EggyGuestModal({
      overlayEl: document.getElementById('eggy-guest-overlay'),
      getProgress: () => this.progress,
      onToast: (msg, dur) => this.showToast(msg, dur)
    });

    this.roxyWishModal = new RoxyWishModal({
      overlayEl: document.getElementById('roxy-wish-overlay'),
      iseRecorder: this.iseRecorder,
      getSettings: () => this.settings,
      onToast: (msg, dur) => this.showToast(msg, dur),
      onSubmitWish: async ({ text, stageTitle, accuracyPct }) => {
        const mailRes = await sendFamilyMailNotification({
          kind: 'wish',
          content: text,
          stageTitle,
          accuracyPct,
          settings: this.settings
        });
        recordTutorLog(this.analytics, {
          questId: this.currentStage?.id || '',
          stageTag: this.currentStage?.shortTag || '',
          questTitle: `${stageTitle || this.currentStage?.title || ''} · 通关许愿`,
          personaId: 'roxy_wish',
          personaName: 'Roxy 许愿池',
          mood: 'happy',
          userText: text,
          reply: 'Roxy 已经收到愿望并悄悄寄给爸爸咯！',
          isBug: false,
          kind: 'wish',
          mailStatus: mailRes.mailStatus || 'saved_only',
          accuracyPct
        });
        saveAnalytics(this.analytics);
        this.activityTracker?.logAction({
          act: 'roxy_wish',
          cat: 'tutor',
          text: `向 Roxy 许愿（${stageTitle || this.currentStage?.shortTag || '通关'}）`
        });
        this.pushStudentProgressMerged(this.currentStage?.id || '');
      }
    });

    const handleHolidayGiftClaim = (holiday, giftKey) => {
      if (!this.progress.holidayGiftClaimed) this.progress.holidayGiftClaimed = {};
      if (!this.progress.holidayGiftClaimed[giftKey]) {
        this.progress.holidayGiftClaimed[giftKey] = true;
        this.progress.energy = (this.progress.energy || 0) + Number(holiday.giftEnergy || 50);
        saveProgress(this.progress);
        this.scheduleStudentProgressPush(this.currentStage?.id || '');
        const energyEl = document.getElementById('hud-total-energy');
        if (energyEl) energyEl.textContent = String(this.progress.energy || 0);
        playSfx(ASSET_PATHS.sfx.ding, this.settings.sfxEnabled);
        this.showToast(`🎁 拆开${holiday.nameCn}彩蛋礼物成功！获得 +${holiday.giftEnergy || 50} 太阳能量！`, 3600);
      } else {
        this.showToast(`✨ 今年${holiday.nameCn}礼物已收进仓库啦，尽情欣赏吧！`, 2600);
      }
    };

    this.concertHall = new ConcertHallEngine({
      overlayEl: document.getElementById('concert-hall-overlay'),
      getSettings: () => this.settings,
      getProgress: () => this.progress,
      onClaimGift: handleHolidayGiftClaim,
      onOpenEggyEncore: () => {
        this.eggyGuestModal?.open({ progress: this.progress });
      },
      onOpenPoemById: (poemId) => {
        this.dailyPoemModal?.openForToday({ forceOpen: true, specificPoemId: poemId });
      },
      onPoetEncoreCleared: ({ poet }) => {
        if (!poet?.id) return;
        if (!this.progress.holidayGiftClaimed || typeof this.progress.holidayGiftClaimed !== 'object') {
          this.progress.holidayGiftClaimed = {};
        }
        const key = `tangsong_poet_${poet.id}`;
        if (!this.progress.holidayGiftClaimed[key]) {
          this.progress.holidayGiftClaimed[key] = true;
          this.progress.energy = (this.progress.energy || 0) + 30;
          saveProgress(this.progress);
          this.scheduleStudentProgressPush('tangsong_concert');
          const energyEl = document.getElementById('hud-total-energy');
          if (energyEl) energyEl.textContent = String(this.progress.energy || 0);
        }
      },
      onGoBirdRescue: () => {
        this.birdRescue?.open();
      },
      onToast: (msg, dur) => this.showToast(msg, dur)
    });

    this.birdRescue = new BirdRescueEngine({
      overlayEl: document.getElementById('bird-rescue-overlay'),
      iseRecorder: this.iseRecorder,
      getSettings: () => this.settings,
      getProgress: () => this.progress,
      onVoiceExplainLogged: (entry) => {
        if (!entry) return;
        recordTutorLog(this.analytics, {
          questId: entry.questId || '',
          stageTag: '小鸟世界',
          questTitle: `${entry.questTitle || '应用题'} · 语音说题`,
          personaId: 'bird_voice_explain',
          personaName: 'Roxy 破案说题',
          mood: 'happy',
          userText: entry.spokenText || '',
          reply: entry.praise || '',
          isBug: false,
          kind: 'bird_voice_explain'
        });
        saveAnalytics(this.analytics);
        this.activityTracker?.logAction({
          act: 'bird_voice_explain',
          cat: 'study',
          page: 'bird_rescue',
          text: `小鸟世界语音说题（${entry.questTitle || ''}）`
        });
      },
      onQuestMistake: ({ quest, wrongAnswer }) => {
        if (!quest?.id) return;
        recordQuestEvent(this.analytics, {
          stage: { id: 'bird_rescue', shortTag: '🐦小鸟世界', title: '八大必考应用题30题（原卷版）' },
          quest: { ...quest, _subject: 'math' },
          outcome: 'wrong',
          wrongDetail: wrongAnswer || '',
          elapsedSec: 12
        });
        saveAnalytics(this.analytics);
      },
      onQuestSolved: ({ quest }) => {
        if (!quest?.id) return;
        recordQuestEvent(this.analytics, {
          stage: { id: 'bird_rescue', shortTag: '🐦小鸟世界', title: '八大必考应用题30题（原卷版）' },
          quest: { ...quest, _subject: 'math' },
          outcome: 'solve',
          elapsedSec: 20
        });
        saveAnalytics(this.analytics);
        if (!this.progress.completedQuests || typeof this.progress.completedQuests !== 'object') {
          this.progress.completedQuests = {};
        }
        if (!Array.isArray(this.progress.completedQuests.bird_rescue)) {
          this.progress.completedQuests.bird_rescue = [];
        }
        if (!this.progress.completedQuests.bird_rescue.includes(quest.id)) {
          this.progress.completedQuests.bird_rescue.push(quest.id);
          this.progress.energy = (this.progress.energy || 0) + 20;
          saveProgress(this.progress);
          this.scheduleStudentProgressPush('bird_rescue');
          const energyEl = document.getElementById('hud-total-energy');
          if (energyEl) energyEl.textContent = String(this.progress.energy || 0);
          this.updateBirdRescuePortalBadge();
        }
      },
      onIslandCleared: ({ island }) => {
        if (!island?.id) return;
        if (!this.progress.holidayGiftClaimed || typeof this.progress.holidayGiftClaimed !== 'object') {
          this.progress.holidayGiftClaimed = {};
        }
        const key = `bird_${island.id}`;
        if (!this.progress.holidayGiftClaimed[key]) {
          this.progress.holidayGiftClaimed[key] = true;
          this.progress.energy = (this.progress.energy || 0) + 60;
          saveProgress(this.progress);
          this.scheduleStudentProgressPush('bird_rescue');
          const energyEl = document.getElementById('hud-total-energy');
          if (energyEl) energyEl.textContent = String(this.progress.energy || 0);
        }
      },
      onExamArchiveUpdate: ({ exam, quest, archive, isInitialSubmit, isCorrect, wrongDetail, dadTip, revision } = {}) => {
        if (!quest?.id) return;
        if (!this.analytics.quests || typeof this.analytics.quests !== 'object') {
          this.analytics.quests = {};
        }
        if (isInitialSubmit) {
          recordQuestEvent(this.analytics, {
            stage: { id: exam?.id || 'bird_exam_s2', shortTag: exam?.badge || '期末特攻', title: exam?.title || '期末考场' },
            quest: { ...quest, _subject: quest.subject || exam?.subject || 'math' },
            outcome: isCorrect ? 'solve' : 'wrong',
            wrongDetail: wrongDetail || '',
            elapsedSec: Math.max(1, Number(archive?.elapsedSec || 1))
          });
        }
        const rec = this.analytics.quests[quest.id] || {
          questId: quest.id,
          attempts: 0,
          wrongCount: 0,
          solved: false,
          wrongHistory: [],
          events: []
        };
        if (archive) {
          rec.examArchive = archive;
        }
        if (rec.examArchive) {
          rec.examArchive.updatedAt = new Date().toISOString();
          if (dadTip) {
            if (!Array.isArray(rec.examArchive.dadTips)) rec.examArchive.dadTips = [];
            rec.examArchive.dadTips.push(dadTip);
            rec.tutorAssisted = true;
            rec.tutorCount = Number(rec.tutorCount || 0) + 1;
          }
          if (revision) {
            if (!Array.isArray(rec.examArchive.revisions)) rec.examArchive.revisions = [];
            rec.examArchive.revisions.push(revision);
            if (revision.ok) rec.solved = true;
          }
        }
        this.analytics.quests[quest.id] = rec;
        saveAnalytics(this.analytics);
        this.scheduleStudentProgressPush('bird_exam_s2');
      },
      onOpenEggyEncore: () => {
        this.eggyGuestModal?.open({ progress: this.progress });
      },
      onOpenTangSongConcert: ({ unlockedIsland = null, fromBirdRescue = true } = {}) => {
        const firstPoetId = Array.isArray(unlockedIsland?.concertRewardPoetIds)
          ? unlockedIsland.concertRewardPoetIds[0] || ''
          : '';
        this.openConcertHall({
          showId: 'tang_song',
          holiday: this.activeHoliday,
          initialPoetId: firstPoetId,
          fromBirdRescue
        });
      },
      onReplayTeaser: () => {
        this.openBirdPortalTeaserModal({ manualReplay: true });
      },
      onToast: (msg, dur) => this.showToast(msg, dur)
    });

    this.holidayEgg = new HolidayEggPlayer({
      overlayEl: document.getElementById('holiday-egg-overlay'),
      onClaimGift: handleHolidayGiftClaim,
      onEnterConcert: (holiday) => {
        this.openConcertHall({ showId: holiday?.defaultConcertShowId, holiday });
      }
    });

    this.replayGateModal = new ReplayGateModal({
      overlayEl: document.getElementById('replay-gate-overlay'),
      onParentApprove: () => {
        if (!this.pendingReplayStageCfg || !this.pendingReplayUpgradeBank) return;
        this.openParentPinGate('replay_approve');
      },
      onStartChildChallenge: () => {
        if (!this.pendingReplayStageCfg || !this.pendingReplayGatePlan || !this.pendingReplayUpgradeBank) return;
        this.startReplayGateChallenge(
          this.pendingReplayStageCfg,
          this.pendingReplayGatePlan,
          this.pendingReplayUpgradeBank
        );
      },
      onCancel: () => {
        this.pendingReplayStageCfg = null;
        this.pendingReplayUpgradeBank = null;
        this.pendingReplayGatePlan = null;
      }
    });

    this.fitnessBreak = new FitnessBreakEngine({
      overlayEl: document.getElementById('fitness-break-overlay'),
      getSettings: () => this.settings,
      onToast: (m) => this.showToast(m)
    });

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
          this.scheduleStudentProgressPush(this.currentStage?.id || '');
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
          this.dungeonMap.open(this.currentStage, this.fullStageQuestList, {
            isUpgradeMode: this.stagePlayMode === 'upgrade',
            upgradeMeta: this.currentUpgradeBank
          });
        }
      },
      onOpenFitnessBreak: async () => {
        await this.triggerFitnessRecharge({ isMidterm: false, roomClearedCount: 0, allowMidGameFollowup: false });
      },
      onOpenWriting: (stageId) => {
        this.writingWorkshop.open({ stageId });
      },
      onSaveProgress: () => {
        this.saveStudentProgressNow();
      },
      onAfterLootClosed: async ({ clearedCount, earnedGears }) => {
        await this.handleAfterDungeonLoot({ clearedCount, earnedGears });
      },
      onBackToMap: () => this.renderMapView()
    });

    this.writingWorkshop = new WritingWorkshopModal({
      overlayEl: document.getElementById('writing-workshop-overlay'),
      getSettings: () => this.settings,
      getProgress: () => this.progress,
      onQuestPassed: ({ quest, studentText, review, rewardEnergy }) => {
        if (!Array.isArray(this.progress.writingCompleted)) this.progress.writingCompleted = [];
        const firstTime = !this.progress.writingCompleted.includes(quest.id);
        if (firstTime) {
          this.progress.writingCompleted.push(quest.id);
          this.progress.energy = (this.progress.energy || 0) + rewardEnergy;
          this.progress = saveProgress(this.progress);
          const eEl = document.getElementById('hud-total-energy');
          if (eEl) eEl.textContent = String(this.progress.energy);
          this.showToast(`🎉 写话过关！奖励 +${rewardEnergy} 太阳能！`);
        } else {
          this.showToast(`✨ 又完成一次写话打磨，越来越像小作家啦！`);
        }
        this.analytics = recordWritingLog(this.analytics, {
          questId: quest.id,
          stageTag: quest.stageTag,
          title: quest.title,
          level: quest.writingLevel,
          studentText,
          score: review.score,
          pass: review.pass,
          cnCount: review.cnCount,
          elements: review.elements,
          praise: review.praise,
          fixes: review.fixes,
          polishedSentence: review.polishedSentence,
          source: review.source
        });
        this.scheduleStudentProgressPush(this.currentStage?.id || '');
      },
      onToast: (m) => this.showToast(m)
    });

    this.heroBaseModal = new HeroBaseModal({
      modalEl: document.getElementById('hero-base-modal'),
      getProgress: () => this.progress,
      saveProgressAndSync: (nextProg) => {
        this.progress = saveProgress(nextProg);
        this.updateMapHudStats?.();
        const energyEl = document.getElementById('hud-total-energy');
        if (energyEl) energyEl.textContent = String(this.progress.energy || 0);
        this.scheduleStudentProgressPush(this.currentStage?.id || '');
      },
      onPracticeLaunch: (stageId = 'stage1', opts = {}) => {
        const stCfg = CURRICULUM_STAGES.find((s) => s.id === stageId) || CURRICULUM_STAGES[0];
        const gem = getGemByStageId(stCfg.id);
        const villainFile = `${stCfg.villainAsset || 'villain_fog'}.webp`;
        const isAllyPreview = Boolean(opts && opts.previewAllyId);
        this.battleMinigame.onComplete = () => {
          this.heroBaseModal.open(isAllyPreview ? 'allies' : 'prison');
        };
        this.battleMinigame.start({
          stageId: stCfg.id,
          villainName: `${stCfg.villainName} (${isAllyPreview ? '大招试玩' : '机制试玩'})`,
          villainSrc: `assets/img/${villainFile}`,
          bgSrc: gem.sceneImg || 'assets/img/bg_zone_fog.webp',
          durationSec: 15,
          practiceMode: true,
          previewAllyId: opts.previewAllyId || null,
          startFullRage: Boolean(opts.startFullRage)
        });
      },
      onToast: (msg) => this.showToast(msg)
    });

    this.stageEl = document.getElementById('quest-stage');
    this.subNavEl = document.getElementById('sub-navigation-pills');
    this.subNavBar = document.getElementById('sub-navigation-bar');

    this.studyTutor = new StudyTutorDrawer({
      fabEl: document.getElementById('btn-open-study-tutor'),
      drawerEl: document.getElementById('study-tutor-drawer'),
      iseRecorder: this.iseRecorder,
      getSettings: () => this.settings,
      getRuntimeErrors: () => this.recentRuntimeErrors.slice(-3),
      onTutorExchange: ({ stage, quest, persona, userText, result, elapsedSec = 0, scaffoldStep = 1 }) => {
        const isBugRes = Boolean(result?.isBug);
        const safeElapsed = Number.isFinite(Number(elapsedSec))
          ? Math.max(0, Math.round(Number(elapsedSec)))
          : (this.questStartTs ? Math.round((Date.now() - this.questStartTs) / 1000) : 0);
        if (quest && quest.id && !isBugRes) {
          recordQuestTimelineEvent(this.analytics, {
            stage: stage || this.currentStage,
            quest,
            type: 'tutor',
            elapsedSec: safeElapsed,
            detail: `第${scaffoldStep || 1}阶·${userText.slice(0, 30)}`
          });
          this.activityTracker?.logAction({
            act: 'dad_tutor',
            cat: 'tutor',
            text: `向${persona?.displayName || '爸爸'}求助（第${scaffoldStep || 1}阶）`
          });
        }
        recordTutorLog(this.analytics, {
          questId: quest?.id || '',
          stageTag: stage?.shortTag || this.currentStage?.shortTag || '',
          questTitle: quest?.title || quest?.char || quest?.id || '',
          personaId: persona?.id || 'dad',
          personaName: persona?.displayName || '爸爸',
          mood: result?.mood || 'calm',
          userText,
          reply: result?.reply || '',
          isBug: isBugRes,
          elapsedSec: safeElapsed,
          scaffoldStep: isBugRes ? 0 : (scaffoldStep || 1),
          earlyGuard: false,
          source: result?.source || ''
        });
        this.scheduleStudentProgressPush(stage?.id || this.currentStage?.id || '');
      },
      onEarlyGuardTap: ({ stage, quest, elapsedSec = 0 }) => {
        if (quest && quest.id) {
          recordQuestTimelineEvent(this.analytics, {
            stage: stage || this.currentStage,
            quest,
            type: 'tutor_early',
            elapsedSec: Math.max(0, Math.round(Number(elapsedSec || 0))),
            detail: '15秒内先找爸爸'
          });
          this.scheduleStudentProgressPush(stage?.id || this.currentStage?.id || '');
        }
      },
      onBugReported: ({ stage, quest, category, summary, userText, runtimeErrors }) => {
        recordBugReport(this.analytics, {
          questId: quest?.id || '',
          stageId: stage?.id || this.currentStage?.id || '',
          stageTag: stage?.shortTag || this.currentStage?.shortTag || '',
          questTitle: quest?.title || quest?.char || quest?.id || '',
          category,
          summary,
          userText,
          runtimeErrors
        });
        this.scheduleStudentProgressPush(stage?.id || this.currentStage?.id || '');
      },
      onPickTarget: (hit) => {
        if (!hit) return;
        if (hit.kind === 'math_batch' && this.mathPadEngine?.batchMode) {
          this.mathPadEngine.focusBatchCardByIndex(hit.index);
        } else if (hit.kind === 'cn_read_sub') {
          this.chineseEngine.readSubIdx = hit.index;
          this.chineseEngine.render();
        } else if (hit.kind === 'en_read_sub' && this.englishEngine) {
          this.englishEngine.enReadSubIdx = hit.index;
          this.englishEngine.enReadFeedback = '';
          this.englishEngine.enReadFillVal = '';
          this.englishEngine.render();
        }
      },
      onHardCharRecorded: (item) => {
        recordCnHardChar(this.analytics, item);
        this.scheduleStudentProgressPush(this.currentStage?.id || '');
      },
      onMathFullExplained: ({ stage, quest }) => {
        if (quest && quest.id) {
          recordQuestTimelineEvent(this.analytics, {
            stage: stage || this.currentStage,
            quest,
            type: 'tutor_full',
            elapsedSec: this.questStartTs ? Math.round((Date.now() - this.questStartTs) / 1000) : 0,
            detail: '爸爸第4阶完整讲透'
          });
          if (isStrictAntiGuessQuest(quest)) {
            this.recordStagePerfFlag(stage?.id || this.currentStage?.id, quest, { dadRevealed: true });
            this.enqueueRetestQuest(quest, 'dad_full_explain');
          }
          this.scheduleStudentProgressPush(stage?.id || this.currentStage?.id || '');
        }
      },
      onInsertTrainDraft: ({ quest, draftText }) => {
        if (!draftText) return;
        if (quest?.type === 'story_picture') {
          const parts = draftText.split(/[。！？]/).map((s) => s.trim()).filter(Boolean);
          this.chineseEngine.storySentences = parts.length > 0 ? parts : [draftText];
          this.chineseEngine.storyTranscript = draftText;
          this.chineseEngine.render();
          this.showToast('✨ 句式小火车已填入草稿！');
        } else if (quest?.type === 'picture_writing') {
          this.chineseEngine.pwText = draftText;
          this.chineseEngine.render();
          this.showToast('✨ 句式小火车已填入草稿！');
        } else if (quest?.type === 'writing_photo') {
          this.studyTutor?.speakGentle?.(draftText);
          this.showToast('🔊 爸爸念给你听，照着自己说的写到本子上吧！');
        }
      },
      onSwitchReadMode: (mode) => {
        const nextMode = mode === 'volume' ? 'volume' : 'iat';
        this.settings = saveSettings({ ...this.settings, mathReadCheckMode: nextMode });
        this.showToast(nextMode === 'volume' ? '已切换为本地声波检测读题！' : '已切换为讯飞语音转文字核对读题！');
      },
      onDadCasualChat: async ({ stage, quest, text }) => {
        const mailRes = await sendFamilyMailNotification({
          kind: 'dad_chat',
          content: text,
          stageTitle: stage?.title || this.currentStage?.title || '',
          questTitle: quest?.title || quest?.char || quest?.id || '',
          settings: this.settings
        });
        const reply = mailRes.sent
          ? '哈哈，爸爸都听到啦！已经立刻发邮件告诉真爸爸咯～继续加油！'
          : '哈哈，爸爸都听到啦！已经把你的想法放进爸爸信箱并准备发邮件咯～继续加油！';
        recordTutorLog(this.analytics, {
          questId: quest?.id || '',
          stageTag: stage?.shortTag || this.currentStage?.shortTag || '',
          questTitle: quest?.title || quest?.char || quest?.id || '跟爸爸说闲话',
          personaId: 'dad_chat',
          personaName: '爸爸悄悄话',
          mood: 'happy',
          userText: text,
          reply,
          isBug: false,
          kind: 'dad_chat',
          mailStatus: mailRes.mailStatus || 'saved_only'
        });
        saveAnalytics(this.analytics);
        this.activityTracker?.logAction({
          act: 'dad_casual',
          cat: 'tutor',
          text: `跟爸爸说了悄悄话（${mailRes.sent ? '已发邮件' : '已存信箱'}）`
        });
        this.pushStudentProgressMerged(stage?.id || this.currentStage?.id || '');
        return { ok: true, reply, mailStatus: mailRes.mailStatus };
      }
    });

    this.dailyHomeworkModal = new DailyHomeworkModal({
      overlayEl: document.getElementById('daily-homework-overlay'),
      getSettings: () => this.settings,
      getProgress: () => this.progress,
      onItemDone: (todayKey, item, record) => {
        if (!this.progress.homeworkProgress || typeof this.progress.homeworkProgress !== 'object') {
          this.progress.homeworkProgress = {};
        }
        if (!this.progress.homeworkProgress[todayKey]) this.progress.homeworkProgress[todayKey] = {};
        const prev = this.progress.homeworkProgress[todayKey][item.id] || {};
        this.progress.homeworkProgress[todayKey][item.id] = { ...prev, ...record };
        if (record.done && !prev.done) {
          this.progress.energy = Number(this.progress.energy || 0) + 40;
          this.showToast(`🎉 完成「${item.title || '今日作业'}」+40 太阳能！`, 3000);
          this.activityTracker?.logAction({
            act: 'homework_done',
            cat: 'study',
            page: 'homework',
            text: `完成今日作业【${item.title || '作业项'}】`
          });
        }
        this.progress = saveProgress(this.progress);
        this.updateHomeworkHudBadge();
        this.scheduleStudentProgressPush(this.currentStage?.id || '');
      },
      onAllDone: async () => {
        this.updateHomeworkHudBadge();
        const acc = evaluatePlayAccess(this.settings);
        if (acc.allowed) {
          this.showToast('🚀 今日学校作业全部完成！发射井已自动解锁！', 3600);
          window.setTimeout(() => {
            this.dailyHomeworkModal?.close();
            this.enterStudentModeWithGate(false);
          }, 900);
        } else {
          this.showToast('✅ 今日学校作业全部完成！等家长开启发射就能出发啦！', 3600);
        }
      },
      onWrongWords: (wrongItems) => {
        recordHomeworkWrongWords(this.analytics, wrongItems);
        this.scheduleStudentProgressPush(this.currentStage?.id || '');
      },
      onWritingLogged: (entry) => {
        recordWritingLog(this.analytics, entry);
        this.scheduleStudentProgressPush(this.currentStage?.id || '');
      },
      onToast: (m) => this.showToast(m)
    });

    if (this.stageEl && !this.questStageInputBound) {
      this.questStageInputBound = true;
      const onFirstInput = () => {
        if (this.questFirstInputCaptured) return;
        const q = this.currentQuest();
        if (!q || !q.id || !this.questStartTs) return;
        const inCombat = !document.getElementById('combat-view')?.classList.contains('hidden');
        if (!inCombat) return;
        this.questFirstInputCaptured = true;
        const elapsed = Math.max(1, Math.round((Date.now() - this.questStartTs) / 1000));
        recordQuestTimelineEvent(this.analytics, {
          stage: this.currentStage,
          quest: q,
          type: 'first_input',
          elapsedSec: elapsed,
          detail: `首思 ${elapsed}s`
        });
      };
      this.stageEl.addEventListener('pointerdown', onFirstInput, { passive: true });
      this.stageEl.addEventListener('keydown', onFirstInput, { passive: true });
      this.stageEl.addEventListener('input', onFirstInput, { passive: true });
    }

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
      onAutoMistake: (res) => this.handleAutoMistake(res),
      onWritingLogged: (entry) => {
        recordWritingLog(this.analytics, entry);
        this.scheduleStudentProgressPush(this.currentStage?.id || '');
      },
      onActiveSubQuestChange: ({ quest, subContextText, standardAnswer, anchorSelector }) => {
        this.studyTutor?.updateActiveSubQuest({ quest, subContextText, standardAnswer, anchorSelector });
      }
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
      onAutoMistake: (res) => this.handleAutoMistake(res),
      onActiveSubQuestChange: ({ quest, subContextText, standardAnswer, anchorSelector }) => {
        this.studyTutor?.updateActiveSubQuest({ quest, subContextText, standardAnswer, anchorSelector });
      },
      onWritingLogged: (entry) => {
        recordWritingLog(this.analytics, entry);
        this.scheduleStudentProgressPush(this.currentStage?.id || '');
      },
      onWordLookup: (card) => {
        recordEnWordLookup(this.analytics, card);
        this.scheduleStudentProgressPush(this.currentStage?.id || '');
      },
      onSubTwoStrikes: (questObj) => {
        if (questObj && !this.inRoomRetestMode && !this.inReplayGateMode) {
          this.recordStagePerfFlag(this.currentStage?.id, questObj, { wrongInc: 2, needsRetest: true });
          this.enqueueRetestQuest(questObj, 'en_reading_two_strikes');
        }
      }
    });

    this.dailyPoemModal = new DailyPoemModal({
      overlayEl: document.getElementById('daily-poem-overlay'),
      iseRecorder: this.iseRecorder,
      getSettings: () => this.settings,
      getProgress: () => this.progress,
      onPoemCompleted: ({ poem, date, method, hintLevel, rewardEnergy, isWorkshopMaster, stageId, roomKey, roomSlotKey }) => {
        if (!poem || !poem.id) return;
        this.progress.poemDailyCompletedDate = date;
        if (!Array.isArray(this.progress.poemMasteredIds)) this.progress.poemMasteredIds = [];
        if (!this.progress.poemMasteredIds.includes(poem.id)) {
          this.progress.poemMasteredIds.push(poem.id);
        }
        if (roomSlotKey) {
          if (!this.progress.poemRoomCompleted || typeof this.progress.poemRoomCompleted !== 'object') {
            this.progress.poemRoomCompleted = {};
          }
          this.progress.poemRoomCompleted[roomSlotKey] = poem.id;
        }
        if (!Array.isArray(this.progress.poemHistory)) this.progress.poemHistory = [];
        this.progress.poemHistory.unshift({
          poemId: poem.id,
          title: poem.title,
          date,
          stageId: stageId || '',
          roomKey: roomKey || '',
          roomSlotKey: roomSlotKey || '',
          method,
          hintLevel,
          masterStamp: Boolean(isWorkshopMaster)
        });
        if (this.progress.poemHistory.length > 100) {
          this.progress.poemHistory = this.progress.poemHistory.slice(0, 100);
        }
        this.progress.energy = (this.progress.energy || 0) + Number(rewardEnergy || 30);
        this.progress = saveProgress(this.progress);
        const eEl = document.getElementById('hud-total-energy');
        if (eEl) eEl.textContent = String(this.progress.energy);
        this.updateDailyPoemBadge();
        this.updateHomeworkHudBadge();
        this.activityTracker?.logAction({
          act: 'poem_done',
          cat: 'study',
          page: 'poem',
          text: `背诵古诗《${poem.title || poem.id}》过关`
        });
        this.scheduleStudentProgressPush(this.currentStage?.id || '');
      }
    });

    this.isParentSandbox = isParentSandboxMode();
    if (this.isParentSandbox) {
      const allIds = CURRICULUM_STAGES.map((s) => s.id);
      this.settings = {
        ...this.settings,
        playAllowed: true,
        gameFrozen: false,
        frozenAt: 0,
        missionDurationMin: 0,
        missionGrantedAt: Date.now(),
        unlockedStages: allIds,
        missionTargetStageIds: allIds,
        dailyPoemEnabled: false,
        dailyHomework: {
          ...(this.settings.dailyHomework || {}),
          gateEnabled: false
        }
      };
    }
    this.mysteryHintShownOnce = false;
    this.lastEggUnlockedBeforeVictory = false;

    this.parentDashboard = new ParentDashboard({
      getSettings: () => this.settings,
      saveSettingsAndApply: async (patch) => {
        const stampedPatch = { ...patch, settingsUpdatedAt: Date.now() };
        this.settings = saveSettings({ ...this.settings, ...stampedPatch });
        this.lastLocalParentModalWriteAt = Date.now();
        if (!document.getElementById('map-view')?.classList.contains('hidden')) {
          this.renderMapView();
        }
        return await syncParentControlToCloudBase(this.settings);
      },
      onQuickLaunchStudent: () => {
        document.getElementById('parent-modal')?.classList.add('hidden');
        this.enterStudentModeWithGate(false);
      },
      getProgress: () => this.progress,
      getAnalytics: () => this.analytics,
      fetchAllSources: () => Promise.all(Object.keys(SOURCE_DATA_FILES).map((k) => this.fetchSourceJson(k))),
      getSourceCache: () => this.sourceCache,
      onToast: (m) => this.showToast(m)
    });
  }

  async init() {
    initFullscreenSystem({ onToast: (m) => this.showToast(m, 4200) });
    this.bindGlobalControls();
    this.bindRoleSelectControls();
    this.bindPlayGateControls();
    this.bindLongPressParentTriggers();
    this.bindParentPinGate();
    this.bindParentModalControls();
    this.bindHolidayEggBadges();
    this.bindWhatsNewBadges();
    this.parentDashboard.bindTabs();
    const params = new URLSearchParams(window.location.search || '');

    if (this.isParentSandbox) {
      await this.initParentSandboxMode(params);
      return;
    }

    initPwaInstallHelper({
      onToast: (msg, dur) => this.showToast(msg, dur),
      onInstalled: () => {
        this.activityTracker?.logAction({
          act: 'pwa_install',
          cat: 'system',
          page: 'role_home',
          text: '把 Super Haley 安装到平板桌面'
        });
      }
    });
    this.activityTracker?.start();

    // 立刻先渲染本地身份启动页，绝不让云端慢网导致首屏白屏或卡死
    if (params.get('role') !== 'student') {
      this.renderRoleSelectView();
    }

    // 若已绑定 CloudBase 云开发，带 3.2s 超时熔断同步家长端远程配置与进度
    await this.syncSettingsFromCloud({ timeoutMs: 3200 });
    this.refreshHolidayEggBadges();

    const eggStatus = this.getActiveEggUnlockStatus();
    const forcedConcert = (params.get('concert') || '').trim().toLowerCase();
    const isPreviewBypass = params.get('preview') === '1';
    const needDirectConcert = forcedConcert === 'year_end' || forcedConcert === 'new_year';
    const needHolidayEgg =
      !needDirectConcert &&
      Boolean(
        this.activeHoliday &&
        (isPreviewBypass || eggStatus.unlocked) &&
        this.holidayEgg.shouldAutoPlayToday(this.activeHoliday)
      );

    const proceedToLanding = async () => {
      if (params.get('role') === 'student') {
        await this.enterStudentModeWithGate();
      } else {
        this.renderRoleSelectView();
      }
      this.maybeShowMysteryEggHint();
    };

    if (needDirectConcert) {
      if (isPreviewBypass || eggStatus.unlocked) {
        this.renderRoleSelectView();
        this.openConcertHall({ showId: forcedConcert, holiday: this.activeHoliday });
      } else {
        this.renderRoleSelectView();
        this.openMysteryEggLockModal(eggStatus);
      }
    } else if (needHolidayEgg) {
      if (params.get('role') !== 'student') {
        this.renderRoleSelectView();
      }
      const gKey = this.holidayEgg.getGiftKey(this.activeHoliday);
      const claimed = Boolean(this.progress.holidayGiftClaimed && this.progress.holidayGiftClaimed[gKey]);
      this.holidayEgg.play(this.activeHoliday, {
        manualReplay: false,
        giftAlreadyClaimed: claimed,
        onClosed: () => {
          if (params.get('role') === 'student') {
            this.enterStudentModeWithGate();
          }
        }
      });
    } else {
      await proceedToLanding();
    }

    // 后台预加载英语题库，保证起飞热身池（若家长开启）随时就绪
    await this.fetchSourceJson('zone7');
  }

  openConcertHall({ showId = '', holiday = null, initialPoetId = '', fromBirdRescue = false } = {}) {
    const resolvedShowId =
      showId === 'year_end' || showId === 'new_year' || showId === 'tang_song'
        ? showId
        : getDefaultConcertShowId();
    const label =
      resolvedShowId === 'tang_song'
        ? '新春专场·唐宋好声音'
        : resolvedShowId === 'new_year'
        ? '新年交响场'
        : '年终超英场';
    this.activityTracker?.logAction({
      act: 'concert_play',
      cat: 'fun',
      page: 'concert',
      text: `打开音乐会剧场（${label}）`
    });
    this.concertHall?.open({
      showId: resolvedShowId,
      holiday: holiday || this.activeHoliday,
      initialPoetId,
      fromBirdRescue
    });
  }

  updateBirdRescuePortalBadge() {
    const txtEl = document.getElementById('bird-portal-progress-txt');
    if (!txtEl) return;
    const doneCnt = getBirdRescueSolvedSet(this.progress).size;
    txtEl.textContent =
      doneCnt >= 30
        ? '🎉 30/30 全通！重玩弹射 & 听《唐宋好声音》'
        : `先做数学 ${doneCnt}/30（每2题弹射）→ 听唐宋好声音`;
  }

  /**
   * 播放「第三单元最后一题通关自动弹出」的跨界传送门引导短片，并一键直通小鸟世界！
   */
  openBirdPortalTeaserModal({ onLater = null, manualReplay = false } = {}) {
    const overlay = document.getElementById('bird-portal-teaser-overlay');
    if (!overlay) {
      if (typeof onLater === 'function') onLater();
      return;
    }
    stopVoice();
    playSfx(ASSET_PATHS.sfx.alarm, this.settings.sfxEnabled);

    if (!manualReplay) {
      if (!this.progress.holidayGiftClaimed || typeof this.progress.holidayGiftClaimed !== 'object') {
        this.progress.holidayGiftClaimed = {};
      }
      this.progress.holidayGiftClaimed.stage3_bird_teaser_seen = true;
      saveProgress(this.progress);
      this.scheduleStudentProgressPush('stage3');
    }

    overlay.innerHTML = `
      <div class="bt-shell">
        <div class="bt-header">
          <span class="zone-pill gold">🚨 第三单元最后一题完成 · 异世界紧急传送门开启！</span>
          <button type="button" id="btn-bt-close" class="tool-btn clear-btn" style="min-height:38px;">✕ 稍后再去</button>
        </div>

        <div class="bt-stage-box">
          <video
            id="bt-teaser-video"
            class="bt-video"
            src="assets/video/episodes/bird_portal_teaser.mp4?v=v57"
            playsinline
            autoplay
            controls
          ></video>
          <div id="bt-fallback-banner" class="bt-fallback-banner hidden">
            <div class="bt-fb-heroes">
              <img src="assets/img/hero_haley_idle.webp" alt="Super Haley" />
              <span class="bt-fb-portal">🌀🐦</span>
              <img src="assets/img/rg_idle.webp" alt="Roxy" />
            </div>
            <h3>异世界时空裂缝打开啦！小鸟世界请求 Super Haley & Roxy 立刻增援！</h3>
            <p>先用怒鸟红爽射开路，遇上硬核机械堡垒就破案放出更多特种小鸟，做完还能直通《唐宋好声音》新春专场！</p>
          </div>
        </div>

        <div class="bt-actions">
          <button type="button" id="btn-bt-enter-bird" class="tool-btn primary-fire-btn bt-enter-btn">
            🏝️ 立刻穿越传送门！进入《小鸟世界》拉弹弓！▶
          </button>
          <button type="button" id="btn-bt-later" class="tool-btn clear-btn" style="min-height:50px;">
            💎 先完成第三单元收尾
          </button>
        </div>
      </div>
    `;

    overlay.classList.remove('hidden');

    const cleanup = () => {
      const v = document.getElementById('bt-teaser-video');
      if (v) {
        try {
          v.pause();
          v.removeAttribute('src');
          v.load();
        } catch (_e) {}
      }
      overlay.classList.add('hidden');
      overlay.innerHTML = '';
    };

    const vid = document.getElementById('bt-teaser-video');
    if (vid) {
      vid.addEventListener('error', () => {
        vid.classList.add('hidden');
        document.getElementById('bt-fallback-banner')?.classList.remove('hidden');
      });
      vid.play().catch(() => {});
    }

    document.getElementById('btn-bt-enter-bird')?.addEventListener('click', () => {
      cleanup();
      playSfx(ASSET_PATHS.sfx.ultimate, this.settings.sfxEnabled);
      this.birdRescue?.open();
    });

    const handleLater = () => {
      cleanup();
      if (typeof onLater === 'function') onLater();
    };
    document.getElementById('btn-bt-later')?.addEventListener('click', handleLater);
    document.getElementById('btn-bt-close')?.addEventListener('click', handleLater);
  }

  getActiveEggUnlockStatus() {
    if (!this.activeHoliday) {
      return { unlocked: false, isSpecialStageRule: false, requiredStageIds: [], missingStageIds: [], clearedCount: 0, minClearedStages: 1 };
    }
    return evaluateHolidayEggUnlock(this.activeHoliday, this.progress);
  }

  maybeShowMysteryEggHint() {
    if (this.isParentSandbox || this.mysteryHintShownOnce || !this.activeHoliday) return;
    const status = this.getActiveEggUnlockStatus();
    if (status.unlocked) return;
    this.mysteryHintShownOnce = true;
    this.showToast('🤫 神秘信号！基地里藏了一份超赞的神秘大彩蛋（先保密不能说是什么哦），完成任务就能揭晓！', 5500);
  }

  refreshHolidayEggBadges() {
    const badgeHoliday = this.activeHoliday;
    const eggStatus = this.getActiveEggUnlockStatus();
    ['btn-holiday-egg-role', 'btn-holiday-egg-map'].forEach((id) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      if (!badgeHoliday) {
        btn.classList.add('hidden');
        return;
      }
      btn.classList.remove('hidden');
      if (eggStatus.unlocked) {
        btn.textContent = '🎁 神秘彩蛋已解锁！';
        btn.classList.remove('is-mystery-locked');
        btn.classList.add('is-mystery-unlocked');
        btn.title = '封印已解开！点击立刻揭晓神秘惊喜！';
      } else {
        btn.textContent = '🎁 神秘彩蛋 · 待解锁';
        btn.classList.add('is-mystery-locked');
        btn.classList.remove('is-mystery-unlocked');
        btn.title = '藏着一份保密的神秘惊喜！点击查看解锁进度';
      }
    });
  }

  openMysteryEggLockModal(eggStatusArg = null) {
    const overlay = document.getElementById('mystery-egg-lock-overlay');
    if (!overlay) return;
    const status = eggStatusArg || this.getActiveEggUnlockStatus();
    if (status.unlocked) {
      if (this.activeHoliday?.hasConcertHall) {
        this.openConcertHall({ showId: this.activeHoliday.defaultConcertShowId, holiday: this.activeHoliday });
      } else if (this.activeHoliday) {
        const gKey = this.holidayEgg.getGiftKey(this.activeHoliday);
        const claimed = Boolean(this.progress.holidayGiftClaimed && this.progress.holidayGiftClaimed[gKey]);
        this.holidayEgg.play(this.activeHoliday, { manualReplay: true, giftAlreadyClaimed: claimed });
      }
      return;
    }

    const clearedSet = new Set((this.progress.clearedZones || []).filter((id) => /^stage\d+$/.test(id)));
    let cardsHtml = '';
    if (status.isSpecialStageRule && status.requiredStageIds.length > 0) {
      cardsHtml = status.requiredStageIds
        .map((sid) => {
          const stCfg = CURRICULUM_STAGES.find((x) => x.id === sid);
          const gem = getGemByStageId(sid);
          const unitNum = sid.replace(/\D/g, '') || '?';
          const title = stCfg ? stCfg.title : sid;
          const validIds = new Set((stCfg?.items || []).map((it) => it.id));
          const doneArr = (this.progress.completedQuests?.[sid] || []).filter((qid) => validIds.has(qid));
          const total = validIds.size || 1;
          const doneCnt = Math.min(total, doneArr.length);
          const isCleared = clearedSet.has(sid);
          const remain = Math.max(0, total - doneCnt);
          const pct = isCleared ? 100 : Math.min(99, Math.round((doneCnt / total) * 100));
          const noteTxt = isCleared
            ? '已完成！'
            : remain <= 3 && doneCnt > 0
            ? `已完成 ${doneCnt} / ${total} 题 · 只差最后 ${remain} 题！`
            : `已完成 ${doneCnt} / ${total} 题 · 继续冲刺！`;
          return `
            <div class="mel-stage-card ${isCleared ? 'is-done' : ''}">
              <div class="mel-sc-top">
                <span class="mel-sc-name">${isCleared ? '✅' : remain <= 3 && doneCnt > 0 ? '🔥' : '⭐'} ${gem.icon} 第 ${unitNum} 单元 · ${title}</span>
                <span class="mel-sc-pct">${pct}%</span>
              </div>
              <div class="mel-bar-track"><div class="mel-bar-fill" style="width:${pct}%"></div></div>
              <div class="mel-sc-note">${noteTxt}</div>
            </div>
          `;
        })
        .join('');
    } else {
      const pct = Math.min(100, Math.round((status.clearedCount / Math.max(1, status.minClearedStages)) * 100));
      cardsHtml = `
        <div class="mel-stage-card">
          <div class="mel-sc-top">
            <span class="mel-sc-name">⭐ 任意完成 ${status.minClearedStages} 个单元任务</span>
            <span class="mel-sc-pct">${status.clearedCount} / ${status.minClearedStages}</span>
          </div>
          <div class="mel-bar-track"><div class="mel-bar-fill" style="width:${pct}%"></div></div>
          <div class="mel-sc-note">完成任意 1 颗超能宝石的单元挑战，封印立刻解开！</div>
        </div>
      `;
    }

    overlay.innerHTML = `
      <div class="mystery-egg-card">
        <div class="mel-chest-icon" aria-hidden="true">🎁<span class="mel-lock-badge">🔒</span></div>
        <h2>🤫 神秘超级彩蛋 · 封印中</h2>
        <p class="mel-subtitle">大都会总部藏了一份超震撼的神秘惊喜（嘘——现在还不能告诉你是什么哦！），完成下面的任务后封印就会自动解开，到时候立刻为你揭晓！</p>
        <div class="mel-cards-list">${cardsHtml}</div>
        <div class="mel-actions">
          <button type="button" id="btn-mel-go-play" class="tool-btn primary-fire-btn mel-go-btn">🚀 立刻去完成任务解锁彩蛋！</button>
          <button type="button" id="btn-mel-close" class="tool-btn clear-btn">先收起</button>
        </div>
      </div>
    `;
    overlay.classList.remove('hidden');

    const closeModal = () => overlay.classList.add('hidden');
    overlay.querySelector('#btn-mel-close')?.addEventListener('click', closeModal);
    overlay.querySelector('#btn-mel-go-play')?.addEventListener('click', () => {
      closeModal();
      const inRoleHome = !document.getElementById('role-select-view')?.classList.contains('hidden');
      if (inRoleHome) {
        this.enterStudentModeWithGate(false);
      }
    });
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeModal();
    }, { once: true });
  }

  mountParentSandboxBar() {
    if (document.getElementById('parent-sandbox-bar')) return;
    const bar = document.createElement('div');
    bar.id = 'parent-sandbox-bar';
    bar.className = 'parent-sandbox-bar';
    bar.innerHTML = `
      <span class="psb-label">🛡️ 家长试做沙盒 · 与孩子进度 100% 隔离</span>
      <button type="button" id="btn-psb-next" class="psb-btn">⏭️ 跳下一题</button>
      <button type="button" id="btn-psb-map" class="psb-btn is-alt">🗺️ 切换关卡地图</button>
    `;
    document.body.appendChild(bar);
    bar.querySelector('#btn-psb-next')?.addEventListener('click', () => {
      const inCombat = !document.getElementById('combat-view')?.classList.contains('hidden');
      if (!inCombat || !Array.isArray(this.questList) || this.questList.length === 0) {
        this.showToast('先点进任意一间房做题，就能点「跳下一题」快速巡检哦！');
        return;
      }
      const step = this.currentMathBatch && this.currentMathBatch.length > 0 ? this.currentMathBatch.length : 1;
      const nextIdx = (this.questIdx + step) % this.questList.length;
      this.questIdx = nextIdx;
      this.loadCurrentQuest();
      this.showToast(`⏭️ 已跳到第 ${this.questIdx + 1} / ${this.questList.length} 题（沙盒预览）`, 1800);
    });
    bar.querySelector('#btn-psb-map')?.addEventListener('click', () => {
      this.renderMapView();
    });
  }

  async initParentSandboxMode(params) {
    document.getElementById('role-select-view')?.classList.add('hidden');
    this.mountParentSandboxBar();
    const stageId = (params.get('stage') || '').trim();
    const mode = params.get('mode') === 'upgrade' ? 'upgrade' : 'normal';
    const questId = (params.get('quest') || '').trim();

    if (!stageId) {
      this.renderMapView();
      if (params.get('bird') === '1') {
        this.birdRescue?.open();
      }
      return;
    }

    const stageCfg = CURRICULUM_STAGES.find((s) => s.id === stageId);
    if (!stageCfg) {
      this.renderMapView();
      return;
    }

    if (mode === 'upgrade') {
      const upBank = await loadStageUpgradeBank(stageId);
      if (upBank && Array.isArray(upBank.quests) && upBank.quests.length > 0) {
        const decorated = upBank.quests.map((q) => ({ ...q, _isUpgrade: true, _sourceData: null }));
        this.stagePlayMode = 'upgrade';
        this.inReplayGateMode = false;
        this.currentStage = stageCfg;
        this.currentUpgradeBank = upBank;
        this.fullStageQuestList = decorated;
        if (questId) {
          const rooms = buildDungeonRooms(stageCfg, decorated, { isUpgradeMode: true });
          const targetRoom = rooms.find((r) => r.quests.some((q) => q.id === questId)) || rooms[0];
          const gem = getGemByStageId(stageCfg.id);
          if (targetRoom) {
            this.activeDungeonRoom = targetRoom;
            this.prepareCombatStage(stageCfg, targetRoom.quests, { room: targetRoom, gem, preferredQuestId: questId });
            return;
          }
        }
        this.startUpgradeStage(stageCfg, upBank);
        return;
      }
    }

    await Promise.all(stageCfg.sources.map((srcKey) => this.fetchSourceJson(srcKey)));
    const baseQuestList = buildStageQuestList(stageCfg, this.sourceCache);
    this.stagePlayMode = 'normal';
    this.inReplayGateMode = false;
    this.currentStage = stageCfg;
    this.currentUpgradeBank = null;
    this.fullStageQuestList = baseQuestList;

    if (questId) {
      const rooms = buildDungeonRooms(stageCfg, baseQuestList, { isUpgradeMode: false });
      const targetRoom = rooms.find((r) => r.quests.some((q) => q.id === questId)) || rooms[0];
      const gem = getGemByStageId(stageCfg.id);
      if (targetRoom) {
        this.activeDungeonRoom = targetRoom;
        this.prepareCombatStage(stageCfg, targetRoom.quests, { room: targetRoom, gem, preferredQuestId: questId });
        return;
      }
    }
    this.dungeonMap.open(stageCfg, baseQuestList, { isUpgradeMode: false });
  }

  bindHolidayEggBadges() {
    this.refreshHolidayEggBadges();
    ['btn-holiday-egg-role', 'btn-holiday-egg-map'].forEach((id) => {
      const btn = document.getElementById(id);
      if (!btn || btn.dataset.eggBound === '1') return;
      btn.dataset.eggBound = '1';
      btn.addEventListener('click', () => {
        const badgeHoliday = this.activeHoliday;
        if (!badgeHoliday) return;
        const status = this.getActiveEggUnlockStatus();
        if (!status.unlocked) {
          this.openMysteryEggLockModal(status);
          return;
        }
        if (badgeHoliday.hasConcertHall) {
          this.openConcertHall({ showId: badgeHoliday.defaultConcertShowId, holiday: badgeHoliday });
          return;
        }
        const gKey = this.holidayEgg.getGiftKey(badgeHoliday);
        const claimed = Boolean(this.progress.holidayGiftClaimed && this.progress.holidayGiftClaimed[gKey]);
        this.holidayEgg.play(badgeHoliday, { manualReplay: true, giftAlreadyClaimed: claimed });
      });
    });
  }

  bindWhatsNewBadges() {
    ['btn-whats-new-role', 'btn-whats-new-map'].forEach((id) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.addEventListener('click', () => {
        playSfx(ASSET_PATHS.sfx.snap, this.settings.sfxEnabled);
        this.openWhatsNewVideo({ autoOpened: false });
      });
    });
  }

  openWhatsNewVideo({ autoOpened = false, onClosed = null } = {}) {
    const overlay = document.getElementById('whats-new-video-overlay');
    if (!overlay) {
      if (typeof onClosed === 'function') onClosed();
      return;
    }
    this._whatsNewOnClosed = typeof onClosed === 'function' ? onClosed : null;
    if (!this.isParentSandbox) {
      try {
        window.localStorage.setItem('rg_seen_whats_new_v51', '1');
      } catch (_e) {}
    }

    overlay.innerHTML = `
      <div class="whats-new-card">
        <div class="whats-new-head">
          <strong>🎬 Super Haley 大都会新变化 &amp; 蛋仔彩蛋揭秘！</strong>
          <div style="display:flex;gap:8px;align-items:center;">
            <button type="button" id="btn-wn-sound" class="tool-btn hidden" style="min-height:36px;padding:4px 12px;font-size:0.84rem;">🔊 开启声音</button>
            <button type="button" id="btn-wn-close" class="tool-btn clear-btn" style="min-height:36px;padding:4px 12px;font-size:0.84rem;">✕ 关闭</button>
          </div>
        </div>
        <div class="whats-new-video-wrap">
          <video id="whats-new-video-el" class="whats-new-video" src="assets/video/updates/super_haley_v51_guide.mp4?v=v56" controls playsinline autoplay preload="metadata"></video>
        </div>
        <div class="whats-new-foot">
          <span class="whats-new-tips">⭐ 1次全对放双眼激光 · 🎙️ 免摄像头念数动起来 · 🥚 冲75%+招蛋仔六小只</span>
          <button type="button" id="btn-wn-go" class="tool-btn primary-fire-btn" style="min-height:42px;padding:6px 20px;font-size:0.96rem;">
            ${autoOpened ? '🚀 看懂啦！出发闯关！' : '✅ 收到，继续玩！'}
          </button>
        </div>
      </div>
    `;
    overlay.classList.remove('hidden');

    const vid = document.getElementById('whats-new-video-el');
    const soundBtn = document.getElementById('btn-wn-sound');
    if (vid) {
      const p = vid.play();
      if (p && typeof p.catch === 'function') {
        p.catch(() => {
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
          soundBtn.textContent = '🔊 开启声音';
        }
      });
    }

    const doClose = () => this.closeWhatsNewVideo();
    document.getElementById('btn-wn-close')?.addEventListener('click', doClose);
    document.getElementById('btn-wn-go')?.addEventListener('click', doClose);
    overlay.onclick = (e) => {
      if (e.target === overlay) doClose();
    };
  }

  closeWhatsNewVideo() {
    const overlay = document.getElementById('whats-new-video-overlay');
    const vid = document.getElementById('whats-new-video-el');
    if (vid) {
      try {
        vid.pause();
        vid.removeAttribute('src');
        vid.load();
      } catch (_e) {}
    }
    if (overlay) {
      overlay.onclick = null;
      overlay.classList.add('hidden');
      overlay.innerHTML = '';
    }
    const cb = this._whatsNewOnClosed;
    this._whatsNewOnClosed = null;
    if (typeof cb === 'function') cb();
  }

  /**
   * 统一多端进度上报（附带 resetSeq 代际保护，并接收云端合并后的权威快照写回本地）
   */
  scheduleStudentProgressPush(currentStageId = '') {
    if (this.isParentSandbox) return;
    this.progressPushPendingStageId = currentStageId || this.currentStage?.id || '';
    if (this.progressPushDebounceTimer) {
      window.clearTimeout(this.progressPushDebounceTimer);
    }
    this.progressPushDebounceTimer = window.setTimeout(() => {
      const sid = this.progressPushPendingStageId;
      this.progressPushDebounceTimer = null;
      this.progressPushPendingStageId = '';
      this.pushStudentProgressMerged(sid).catch(() => {});
    }, 2500);
  }

  flushPendingProgressPush() {
    if (this.isParentSandbox) return;
    if (!this.progressPushDebounceTimer) return;
    const sid = this.progressPushPendingStageId || this.currentStage?.id || '';
    window.clearTimeout(this.progressPushDebounceTimer);
    this.progressPushDebounceTimer = null;
    this.progressPushPendingStageId = '';
    this.pushStudentProgressMerged(sid).catch(() => {});
  }

  async pushStudentProgressMerged(currentStageId = '') {
    if (this.isParentSandbox) return { ok: true, mode: 'sandbox_noop', skipped: true };
    if (this.progressPushDebounceTimer) {
      window.clearTimeout(this.progressPushDebounceTimer);
      this.progressPushDebounceTimer = null;
      this.progressPushPendingStageId = '';
    }
    const res = await syncStudentProgressToCloudBase({
      settings: this.settings,
      progress: this.progress,
      analytics: this.analytics,
      currentStageId: currentStageId || this.currentStage?.id || ''
    });
    if (!res || !res.ok || res.mode !== 'cloudbase') return res;
    this.lastHeartbeatSentAt = Date.now();

    if (res.staleReset) {
      const serverSeq = Number(res.progressResetSeq || 0);
      this.progress = resetAllProgress(serverSeq);
      this.analytics = resetAnalytics();
      if (res.progress && typeof res.progress === 'object' && Object.keys(res.progress).length > 0) {
        const merged = mergeProgressSafe(this.progress, res.progress);
        merged.resetSeq = serverSeq;
        this.progress = saveProgress(merged, { preserveTimestamp: true });
      }
      if (res.analytics && typeof res.analytics === 'object') {
        this.analytics = saveAnalytics(mergeAnalyticsSafe(this.analytics, res.analytics));
      }
      this.refreshProgressViewsIfIdle();
      this.showToast('🔄 家长已重置最新进度，已同步为新起点！');
      return res;
    }

    if (res.progress && typeof res.progress === 'object' && Object.keys(res.progress).length > 0) {
      const merged = mergeProgressSafe(this.progress, res.progress);
      merged.resetSeq = Math.max(Number(this.progress.resetSeq || 0), Number(res.progressResetSeq || 0));
      if (hasProgressMeaningfulDiff(this.progress, merged)) {
        this.progress = saveProgress(merged, { preserveTimestamp: true });
        this.refreshProgressViewsIfIdle();
      } else {
        this.progress.resetSeq = merged.resetSeq;
      }
    }
    if (res.analytics && typeof res.analytics === 'object') {
      this.analytics = saveAnalytics(mergeAnalyticsSafe(this.analytics, res.analytics));
    }
    return res;
  }

  countSavedSolvedQuests() {
    const solvedSet = new Set();
    for (const mapObj of [this.progress?.completedQuests, this.progress?.upgradedCompletedQuests]) {
      if (!mapObj || typeof mapObj !== 'object') continue;
      for (const arr of Object.values(mapObj)) {
        if (Array.isArray(arr)) {
          for (const qid of arr) {
            if (qid) solvedSet.add(String(qid));
          }
        }
      }
    }
    return solvedSet.size;
  }

  /**
   * 学生端「💾 一键保存进度」统一强保存入口（大都会地图 / 迷宫 / 答题舞台三处共用）
   * - 立即同步写盘 localStorage，并绕过 2.5s 防抖立刻强推云端合并
   * - 给出按钮确认态 + 精确到秒的保存结果回执
   */
  async saveStudentProgressNow({ pullFirst = false } = {}) {
    if (this.manualSaveInFlight) return;
    this.manualSaveInFlight = true;
    const btns = Array.from(document.querySelectorAll('.save-progress-btn'));
    const syncIcon = document.getElementById('btn-map-cloud-sync');
    if (syncIcon) syncIcon.classList.add('is-syncing');
    if (this.manualSaveResetTimer) {
      window.clearTimeout(this.manualSaveResetTimer);
      this.manualSaveResetTimer = null;
    }
    btns.forEach((b) => {
      b.classList.remove('is-saved');
      b.classList.add('is-saving');
      b.textContent = '⏳ 保存中…';
      b.disabled = true;
    });

    try {
      // 1) 立即本机落盘（零延迟防丢）
      this.activityTracker?.logAction({
        act: 'manual_save',
        cat: 'system',
        text: '手动点击保存进度'
      });
      this.activityTracker?.flush();
      this.progress = saveProgress(this.progress);
      this.analytics = saveAnalytics(this.analytics);

      // 2) 可选先拉远端合并（地图小云朵复用）
      if (pullFirst) {
        await this.syncSettingsFromCloud({ syncProgress: true, refreshUi: false });
      }

      // 3) 立即强推云端（绕过防抖）
      const res = await this.pushStudentProgressMerged(this.currentStage?.id || '');

      const d = new Date();
      const clock = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
      const solvedCnt = this.countSavedSolvedQuests();
      const clearedCnt = (this.progress.clearedZones || []).filter((id) => id.startsWith('stage')).length;
      const energyVal = Number(this.progress.energy || 0);

      playSfx(ASSET_PATHS.sfx.ding, this.settings.sfxEnabled !== false);
      btns.forEach((b) => {
        b.classList.remove('is-saving');
        b.classList.add('is-saved');
        b.textContent = '✅ 已保存';
        b.disabled = false;
      });

      if (res && res.ok && res.mode === 'cloudbase') {
        this.showToast(`☁️ 进度已保存到云端（${clock}）！已答对 ${solvedCnt} 题 · 💎 ${clearedCnt}/${CURRICULUM_STAGES.length} · ⚡ ${energyVal}`, 3600);
      } else if (res && res.mode === 'local_only') {
        this.showToast(`💾 进度已保存到本机（${clock}）！已答对 ${solvedCnt} 题 · ⚡ ${energyVal}`, 3400);
      } else {
        this.showToast(`💾 已保存到本机（${clock}），云端同步暂失败请稍后再试`, 3800);
      }

      if (pullFirst) this.renderMapView();

      this.manualSaveResetTimer = window.setTimeout(() => {
        this.manualSaveResetTimer = null;
        document.querySelectorAll('.save-progress-btn').forEach((b) => {
          b.classList.remove('is-saved');
          const orig = b.getAttribute('data-default-label') || '💾 保存进度';
          b.textContent = orig;
        });
      }, 2600);
    } finally {
      this.manualSaveInFlight = false;
      if (syncIcon) syncIcon.classList.remove('is-syncing');
      document.querySelectorAll('.save-progress-btn.is-saving').forEach((b) => {
        b.classList.remove('is-saving');
        b.disabled = false;
        b.textContent = b.getAttribute('data-default-label') || '💾 保存进度';
      });
    }
  }

  refreshProgressViewsIfIdle() {
    const energyEl = document.getElementById('hud-total-energy');
    if (energyEl) energyEl.textContent = String(this.progress.energy || 0);
    const inMapView = !document.getElementById('map-view')?.classList.contains('hidden');
    const inDungeon = !document.getElementById('dungeon-map-overlay')?.classList.contains('hidden');
    const inCombat = !document.getElementById('combat-view')?.classList.contains('hidden');
    if (inMapView && !inDungeon && !inCombat) {
      this.renderMapView();
    } else if (inDungeon && !inCombat && this.currentStage && this.fullStageQuestList.length > 0) {
      this.dungeonMap?.open(this.currentStage, this.fullStageQuestList, {
        isUpgradeMode: this.stagePlayMode === 'upgrade',
        upgradeMeta: this.currentUpgradeBank
      });
    }
  }

  /**
   * 合并云端拉取的 progress & analytics（含 resetSeq 重置代际保护与离线差异补推）
   */
  applyRemoteProgressAndAnalytics(cloudDoc, { refreshUi = true, pushLocalDiff = true } = {}) {
    if (!cloudDoc || typeof cloudDoc !== 'object') return { changed: false, pushed: false };
    const cloudResetSeq = Number(cloudDoc.progressResetSeq ?? cloudDoc.progress?.resetSeq ?? 0);
    const localResetSeq = Number(this.progress.resetSeq || 0);
    const cloudProg = cloudDoc.progress && typeof cloudDoc.progress === 'object' ? cloudDoc.progress : {};
    const cloudAna = cloudDoc.analytics && typeof cloudDoc.analytics === 'object' ? cloudDoc.analytics : {};

    if (cloudResetSeq > localResetSeq) {
      this.progress = resetAllProgress(cloudResetSeq);
      this.analytics = resetAnalytics();
      if (Object.keys(cloudProg).length > 0) {
        const afterReset = mergeProgressSafe(this.progress, cloudProg);
        afterReset.resetSeq = cloudResetSeq;
        this.progress = saveProgress(afterReset, { preserveTimestamp: true });
      }
      if (Object.keys(cloudAna).length > 0) {
        this.analytics = saveAnalytics(mergeAnalyticsSafe(this.analytics, cloudAna));
      }
      if (refreshUi) this.refreshProgressViewsIfIdle();
      return { changed: true, pushed: false, resetApplied: true };
    }

    const beforeProg = this.progress;
    const mergedProg = mergeProgressSafe(beforeProg, cloudProg);
    mergedProg.resetSeq = Math.max(localResetSeq, cloudResetSeq);
    const mergedAna = mergeAnalyticsSafe(this.analytics, cloudAna);

    const localNeedsUpdate = hasProgressMeaningfulDiff(beforeProg, mergedProg);
    const cloudNeedsUpdate = Object.keys(beforeProg || {}).length > 0 && hasProgressMeaningfulDiff(cloudProg, mergedProg);

    if (localNeedsUpdate) {
      this.progress = saveProgress(mergedProg, { preserveTimestamp: true });
      this.analytics = saveAnalytics(mergedAna);
      if (refreshUi) {
        this.refreshProgressViewsIfIdle();
        this.showToast('☁️ 已同步其他设备的最新闯关进度！');
      }
    } else if (Object.keys(cloudAna).length > 0) {
      this.analytics = saveAnalytics(mergedAna);
    }

    if (pushLocalDiff && cloudNeedsUpdate && Date.now() - (this.lastAutoDiffPushAt || 0) >= 15000) {
      this.lastAutoDiffPushAt = Date.now();
      this.pushStudentProgressMerged(this.currentStage?.id || '').catch(() => {});
    }
    return { changed: localNeedsUpdate, pushed: cloudNeedsUpdate, resetApplied: false };
  }

  async syncSettingsFromCloud({ syncProgress = true, refreshUi = true, timeoutMs = 4500 } = {}) {
    this.settings = loadSettings();
    const cloudDoc = await pullStateFromCloudBase(this.settings, { timeoutMs });
    if (!cloudDoc) return false;

    if (syncProgress) {
      this.applyRemoteProgressAndAnalytics(cloudDoc, { refreshUi, pushLocalDiff: true });
    }

    const cloudTs = Number(cloudDoc.settingsUpdatedAt || 0);
    const cloudSeq = Number(cloudDoc.commandSeq || 0);
    const localSeq = Number(this.settings.commandSeq || 0);
    // 仅在同设备家长弹窗刚点保存的 5 秒内、且云端 seq 未领先时防回滚；其余所有情况无条件以云端家长指令为唯一权威，彻底免疫手机/平板时钟偏差！
    if (
      this.lastLocalParentModalWriteAt > 0 &&
      Date.now() - this.lastLocalParentModalWriteAt < 5000 &&
      cloudSeq <= localSeq &&
      cloudTs > 0 &&
      cloudTs < this.lastLocalParentModalWriteAt
    ) {
      return true;
    }

    const patch = {};
    if (Array.isArray(cloudDoc.unlockedStages) && cloudDoc.unlockedStages.length > 0) {
      patch.unlockedStages = cloudDoc.unlockedStages;
    }
    if (cloudDoc.parentPin) patch.parentPin = normalizeParentPin(cloudDoc.parentPin);
    if (typeof cloudDoc.playAllowed === 'boolean') patch.playAllowed = cloudDoc.playAllowed;
    if (typeof cloudDoc.gameFrozen === 'boolean') patch.gameFrozen = cloudDoc.gameFrozen;
    if (typeof cloudDoc.frozenAt === 'number') patch.frozenAt = cloudDoc.frozenAt;
    if (typeof cloudDoc.frozenNote === 'string') patch.frozenNote = cloudDoc.frozenNote;
    if (typeof cloudDoc.replayApprovedStageId === 'string') patch.replayApprovedStageId = cloudDoc.replayApprovedStageId;
    if (typeof cloudDoc.missionAuthToken === 'string') patch.missionAuthToken = cloudDoc.missionAuthToken;
    if (typeof cloudDoc.missionOrderNote === 'string') patch.missionOrderNote = cloudDoc.missionOrderNote;
    if (typeof cloudDoc.missionDurationMin === 'number') patch.missionDurationMin = cloudDoc.missionDurationMin;
    if (typeof cloudDoc.missionGrantedAt === 'number') patch.missionGrantedAt = cloudDoc.missionGrantedAt;
    if (Array.isArray(cloudDoc.missionTargetStageIds) && cloudDoc.missionTargetStageIds.length > 0) {
      patch.missionTargetStageIds = cloudDoc.missionTargetStageIds;
    }
    if (cloudDoc.minigameTrigger) patch.minigameTrigger = cloudDoc.minigameTrigger;
    if (cloudDoc.cinemaSkipRule) patch.cinemaSkipRule = cloudDoc.cinemaSkipRule;
    if (cloudDoc.fitnessBreakMode) patch.fitnessBreakMode = cloudDoc.fitnessBreakMode;
    if (typeof cloudDoc.fitnessDurationSec === 'number') patch.fitnessDurationSec = cloudDoc.fitnessDurationSec;
    if (Array.isArray(cloudDoc.fitnessEnabledIds) && cloudDoc.fitnessEnabledIds.length > 0) {
      patch.fitnessEnabledIds = cloudDoc.fitnessEnabledIds;
    }
    if (['roxy', 'teacher', 'dad', 'mom'].includes(cloudDoc.tutorPersona)) {
      patch.tutorPersona = cloudDoc.tutorPersona;
    }
    if (typeof cloudDoc.tutorCustomName === 'string') patch.tutorCustomName = cloudDoc.tutorCustomName;
    if (typeof cloudDoc.tutorVoiceEnabled === 'boolean') patch.tutorVoiceEnabled = cloudDoc.tutorVoiceEnabled;
    if (typeof cloudDoc.dailyPoemEnabled === 'boolean') patch.dailyPoemEnabled = cloudDoc.dailyPoemEnabled;
    if (cloudDoc.mathReadCheckMode === 'volume' || cloudDoc.mathReadCheckMode === 'iat') {
      patch.mathReadCheckMode = cloudDoc.mathReadCheckMode;
    }
    if (cloudDoc.dailyHomework && typeof cloudDoc.dailyHomework === 'object') {
      patch.dailyHomework = {
        date: String(cloudDoc.dailyHomework.date || ''),
        updatedAt: Number(cloudDoc.dailyHomework.updatedAt || 0),
        items: Array.isArray(cloudDoc.dailyHomework.items) ? cloudDoc.dailyHomework.items : [],
        gateEnabled: Boolean(cloudDoc.dailyHomework.gateEnabled === true),
        concertConfig: normalizeConcertConfig(cloudDoc.dailyHomework.concertConfig)
      };
    }
    if (typeof cloudDoc.homeworkParentConfirmedDate === 'string') {
      patch.homeworkParentConfirmedDate = cloudDoc.homeworkParentConfirmedDate;
    }
    if (cloudTs > 0) patch.settingsUpdatedAt = cloudTs;
    if (cloudSeq > 0) patch.commandSeq = cloudSeq;
    if (Object.keys(patch).length > 0) {
      this.settings = saveSettings({ ...this.settings, ...patch });
      this.studyTutor?.refreshPersona();
    }
    return true;
  }

  recordStudentLoginSession(stageId = '') {
    const now = Date.now();
    if (!this.progress.takeoffUnlockedSession || typeof this.progress.takeoffUnlockedSession !== 'object') {
      this.progress.takeoffUnlockedSession = {};
    }
    const bag = this.progress.takeoffUnlockedSession;
    const list = Array.isArray(bag._sessions) ? bag._sessions : [];
    let cur = this.activeSessionId ? list.find((s) => s && s.sid === this.activeSessionId) : null;
    if (!cur || now - Number(cur.lastActiveAt || 0) > 30 * 60 * 1000) {
      this.activeSessionId = `ses_${now}_${Math.random().toString(36).slice(2, 6)}`;
      cur = {
        sid: this.activeSessionId,
        loginAt: now,
        lastActiveAt: now,
        firstAnswerAt: 0,
        lastAnswerAt: 0,
        answeredCount: 0,
        stageId: String(stageId || this.currentStage?.id || '')
      };
      list.push(cur);
      this.activityTracker?.logAction({
        act: 'login',
        cat: 'system',
        page: 'role_home',
        text: '进入学生端开始冒险'
      });
    } else {
      cur.lastActiveAt = now;
      if (stageId) cur.stageId = String(stageId);
    }
    bag._sessions = list.slice(-15);
    bag._lastLoginAt = Number(cur.loginAt || now);
    saveProgress(this.progress);
  }

  touchStudentAnswerSession(stageId = '') {
    const now = Date.now();
    if (!this.activeSessionId) {
      this.recordStudentLoginSession(stageId);
    }
    const bag = this.progress.takeoffUnlockedSession;
    if (!bag || !Array.isArray(bag._sessions)) return;
    const cur = bag._sessions.find((s) => s && s.sid === this.activeSessionId);
    if (!cur) return;
    cur.lastActiveAt = now;
    if (!cur.firstAnswerAt) cur.firstAnswerAt = now;
    cur.lastAnswerAt = now;
    cur.answeredCount = Number(cur.answeredCount || 0) + 1;
    if (stageId) cur.stageId = String(stageId);
    saveProgress(this.progress);
  }

  showRoxyRoomBrief() {
    // 安静专注模式：仅当天首次进房间静默闪一条 2.4 秒小提示，不再每关弹窗念长语音
    const todayKey = new Date().toISOString().slice(0, 10);
    if (this._roxyBriefShownDay === todayKey) return;
    this._roxyBriefShownDay = todayKey;

    const el = document.getElementById('roxy-room-brief-toast');
    if (!el) return;
    if (this.roxyBriefTimer) {
      window.clearTimeout(this.roxyBriefTimer);
      this.roxyBriefTimer = null;
    }
    el.innerHTML = `
      <img src="assets/img/rg_idle.webp" alt="Roxy" class="rrb-avatar" />
      <div class="rrb-body">
        <strong>Roxy 小提示</strong>
        <span>想清楚再填哦～卡住了随时点右下角<strong>爸爸头像</strong>！</span>
      </div>
      <button type="button" id="btn-rrb-ok" class="rrb-ok-btn">👌</button>
    `;
    el.classList.remove('hidden');
    document.getElementById('btn-rrb-ok')?.addEventListener('click', () => {
      el.classList.add('hidden');
      if (this.roxyBriefTimer) {
        window.clearTimeout(this.roxyBriefTimer);
        this.roxyBriefTimer = null;
      }
    });
    this.roxyBriefTimer = window.setTimeout(() => {
      el.classList.add('hidden');
      this.roxyBriefTimer = null;
    }, 2400);
  }

  sendStudentHeartbeat(force = false) {
    if (this.isParentSandbox) return;
    if (document.hidden && !force) return;
    const inLockOverlay = !document.getElementById('student-lock-overlay')?.classList.contains('hidden');
    if (inLockOverlay && this.lockSleepPaused && !force) return;
    const now = Date.now();
    if (!inLockOverlay && !force && now - (this.lastUserInteractionAt || 0) > 15 * 60 * 1000) return;
    const minGapMs = inLockOverlay ? 120000 : 75000;
    if (!force && now - (this.lastHeartbeatSentAt || 0) < minGapMs) return;
    this.lastHeartbeatSentAt = now;
    this.activityTracker?.flush();
    if (this.activeSessionId && this.progress.takeoffUnlockedSession?._sessions) {
      const cur = this.progress.takeoffUnlockedSession._sessions.find((s) => s && s.sid === this.activeSessionId);
      if (cur) {
        cur.lastActiveAt = now;
        saveProgress(this.progress);
      }
    }
    syncStudentProgressToCloudBase({
      settings: this.settings,
      progress: this.progress,
      currentStageId: this.currentStage?.id || ''
    }).catch(() => {});
  }

  showRemoteStageSwitchBanner(stageId, access) {
    document.getElementById('remote-stage-switch-banner')?.remove();
    const stCfg = CURRICULUM_STAGES.find((st) => st.id === stageId);
    const gem = getGemByStageId(stageId);
    if (!stCfg) return;
    const bar = document.createElement('div');
    bar.id = 'remote-stage-switch-banner';
    bar.className = 'remote-stage-switch-banner';
    bar.setAttribute('role', 'alert');
    bar.innerHTML = `
      <span>📡 家长在手机端指定了新关卡：<strong>${gem.icon} ${stCfg.shortTag} · ${stCfg.title}</strong></span>
      <button type="button" id="btn-remote-switch-go" class="remote-switch-go-btn">🚀 立刻前往</button>
      <button type="button" id="btn-remote-switch-close" class="remote-switch-close-btn" aria-label="关闭">✕</button>
    `;
    document.body.appendChild(bar);
    document.getElementById('btn-remote-switch-close')?.addEventListener('click', () => bar.remove());
    document.getElementById('btn-remote-switch-go')?.addEventListener('click', () => {
      bar.remove();
      stopVoice();
      this.episodeCinema?.stop();
      this.dungeonMap?.close();
      this.battleMinigame?.stop();
      this.heroBaseModal?.close();
      this.writingWorkshop?.close();
      try {
        this.fitnessBreak?.close({ action: 'cancel', completed: false, exerciseId: '' });
      } catch (_e) {}
      this.renderMapView();
      const nextToken = String(this.settings.missionAuthToken || '');
      if (nextToken && !this.isParentSandbox) {
        window.localStorage.setItem('rg_seen_mission_token_v1', nextToken);
      }
      this.showMayorDispatchCeremony(access || evaluatePlayAccess(this.settings));
    });
  }

  async runImmediateRemoteCheck() {
    if (this.isParentSandbox) return;
    if (document.hidden || this.remoteCheckInFlight) return;
    const now = Date.now();
    if (now - (this.lastRemoteCheckAt || 0) < 800) return;
    this.lastRemoteCheckAt = now;

    const inRoleHome = !document.getElementById('role-select-view')?.classList.contains('hidden');
    const inParentModal = !document.getElementById('parent-modal')?.classList.contains('hidden');
    const inLockOverlay = !document.getElementById('student-lock-overlay')?.classList.contains('hidden');
    if (inParentModal) return;

    this.remoteCheckInFlight = true;
    try {
      if (inLockOverlay) {
        await this.syncSettingsFromCloud();
        const acc = evaluatePlayAccess(this.settings);
        const hwGate = evaluateHomeworkGate(this.settings, this.progress);
        if (acc.allowed && hwGate.cleared) {
          await this.enterStudentModeWithGate(false, { autoOpenHomework: false });
        } else {
          this.showStudentLockScreen(acc.expired, false, acc.frozen, hwGate);
          this.sendStudentHeartbeat(false);
        }
        return;
      }

      if (inRoleHome) return;
      if ((this.birdRescue && this.birdRescue.isOpen) || (this.concertHall && this.concertHall.isOpen)) return;

      const prevAssignedIds = getActiveAssignedStageIds(this.settings);
      const prevAssignedKey = prevAssignedIds.join(',');
      const prevToken = String(this.settings.missionAuthToken || '');

      await this.syncSettingsFromCloud();
      const acc = evaluatePlayAccess(this.settings);
      const hwGate = evaluateHomeworkGate(this.settings, this.progress);
      if (!acc.allowed || !hwGate.cleared) {
        document.getElementById('remote-stage-switch-banner')?.remove();
        const hwOpen = Boolean(this.dailyHomeworkModal && this.dailyHomeworkModal.isOpen);
        if (!hwOpen) {
          this.showToast(
            acc.frozen
              ? '❄️ 家长已一键冻结游戏！先放下平板休息眼睛哦！'
              : !hwGate.cleared
              ? '📋 请先完成今日学校作业，再出发闯关哦！'
              : acc.expired
              ? '⏰ 今日超英行动时间到啦，火箭女孩返回基地充电！'
              : '🔒 家长已收队锁定发射井！'
          );
        }
        this.showStudentLockScreen(acc.expired, !hwOpen, acc.frozen, hwGate);
        return;
      }

      const nextAssignedIds = getActiveAssignedStageIds(this.settings);
      const nextAssignedKey = nextAssignedIds.join(',');
      const nextAssigned = nextAssignedIds[0];
      const nextToken = String(this.settings.missionAuthToken || '');
      if (prevAssignedKey !== nextAssignedKey || (nextToken && nextToken !== prevToken)) {
        const inMapView = !document.getElementById('map-view')?.classList.contains('hidden');
        const inWriting = !document.getElementById('writing-workshop-overlay')?.classList.contains('hidden');
        const inHeroBase = !document.getElementById('hero-base-modal')?.classList.contains('hidden');
        const inCinema = !document.getElementById('episode-cinema-overlay')?.classList.contains('hidden');
        const inDungeon = !document.getElementById('dungeon-map-overlay')?.classList.contains('hidden');
        if (inMapView && !inWriting && !inHeroBase && !inCinema && !inDungeon) {
          document.getElementById('remote-stage-switch-banner')?.remove();
          this.renderMapView();
          const seenKey = 'rg_seen_mission_token_v1';
          if (!this.isParentSandbox && nextToken && nextToken !== (window.localStorage.getItem(seenKey) || '')) {
            window.localStorage.setItem(seenKey, nextToken);
            this.showMayorDispatchCeremony(acc);
          }
        } else {
          this.showRemoteStageSwitchBanner(nextAssigned, acc);
        }
      }

      this.sendStudentHeartbeat(false);
    } finally {
      this.remoteCheckInFlight = false;
    }
  }

  stopPlayGateTimers() {
    if (this.playGatePollTimer) {
      window.clearTimeout(this.playGatePollTimer);
      this.playGatePollTimer = null;
    }
    if (this.activeWatchdogTimer) {
      window.clearTimeout(this.activeWatchdogTimer);
      this.activeWatchdogTimer = null;
    }
  }

  getBestResumePoint() {
    const localPt = loadLocalResumePoint();
    const progPt = normalizeResumePoint(
      this.progress && this.progress.takeoffUnlockedSession && this.progress.takeoffUnlockedSession._resume
    );
    if (localPt && progPt) {
      return Number(localPt.updatedAt || 0) >= Number(progPt.updatedAt || 0) ? localPt : progPt;
    }
    return localPt || progPt || null;
  }

  saveResumePoint({ stageId = '', roomKey = '', questId = '', mode = 'normal' } = {}) {
    if (!stageId) return;
    const point = normalizeResumePoint({
      stageId,
      roomKey,
      questId,
      mode: mode === 'upgrade' ? 'upgrade' : 'normal',
      updatedAt: Date.now()
    });
    if (!point) return;
    saveLocalResumePoint(point);
    if (!this.progress.takeoffUnlockedSession || typeof this.progress.takeoffUnlockedSession !== 'object') {
      this.progress.takeoffUnlockedSession = {};
    }
    this.progress.takeoffUnlockedSession._resume = point;
    saveProgress(this.progress);
  }

  findQuestStartIdxForResume(questList, targetQuestId, doneSet) {
    if (!Array.isArray(questList) || questList.length === 0) return 0;
    const rawIdx = targetQuestId ? questList.findIndex((q) => q && q.id === targetQuestId && !doneSet.has(q.id)) : -1;
    const anchorIdx = rawIdx >= 0 ? rawIdx : questList.findIndex((q) => q && !doneSet.has(q.id));
    if (anchorIdx < 0) return 0;
    // 若目标题位于某组连续数学题（4题/2题同页）中，回退到该组起点保证整页排版完整
    const prevList = this.questList;
    this.questList = questList;
    let foundStart = anchorIdx;
    try {
      let idx = 0;
      while (idx < questList.length) {
        const b = this.collectMathBatchStartingAt(idx);
        const span = b.length >= 2 ? b.length : 1;
        if (idx + span > anchorIdx) {
          foundStart = idx;
          break;
        }
        idx += span;
      }
    } finally {
      this.questList = prevList;
    }
    return foundStart;
  }

  async resolveResumeTarget({ allowFreshStage = false } = {}) {
    const assignedStageIds = getActiveAssignedStageIds(this.settings);
    const assignedStageId = assignedStageIds[0];
    const clearedZones = Array.isArray(this.progress.clearedZones) ? this.progress.clearedZones : [];
    const resume = this.getBestResumePoint();

    let stageId = assignedStageId;
    let mode = 'normal';
    if (
      resume &&
      resume.stageId &&
      (assignedStageIds.includes(resume.stageId) || (resume.mode === 'upgrade' && clearedZones.includes(resume.stageId)))
    ) {
      stageId = resume.stageId;
      mode = resume.mode === 'upgrade' && clearedZones.includes(resume.stageId) ? 'upgrade' : 'normal';
    } else if (clearedZones.includes(assignedStageId)) {
      const nextUnclearedAssigned = assignedStageIds.find((id) => !clearedZones.includes(id));
      if (nextUnclearedAssigned) {
        stageId = nextUnclearedAssigned;
        mode = 'normal';
      } else if (this.settings.replayApprovedStageId && assignedStageIds.includes(this.settings.replayApprovedStageId)) {
        stageId = this.settings.replayApprovedStageId;
        mode = 'upgrade';
      } else {
        return null;
      }
    }

    const stageCfg = CURRICULUM_STAGES.find((s) => s.id === stageId);
    if (!stageCfg) return null;

    let fullList = [];
    let upgradeBank = null;
    if (mode === 'upgrade') {
      upgradeBank = await loadStageUpgradeBank(stageId);
      if (!upgradeBank || !Array.isArray(upgradeBank.quests) || upgradeBank.quests.length === 0) {
        return null;
      }
      fullList = upgradeBank.quests.map((q) => ({ ...q, _isUpgrade: true, _sourceData: null }));
    } else {
      const loaded = await Promise.all(stageCfg.sources.map((srcKey) => this.fetchSourceJson(srcKey)));
      if (loaded.some((d) => !d)) return null;
      fullList = buildStageQuestList(stageCfg, this.sourceCache);
    }
    if (fullList.length === 0) return null;

    const doneArrRaw =
      mode === 'upgrade'
        ? (this.progress.upgradedCompletedQuests && this.progress.upgradedCompletedQuests[stageId]) || []
        : this.progress.completedQuests[stageId] || [];
    const fullSet = new Set(fullList.map((q) => q.id));
    const doneIds = doneArrRaw.filter((id) => fullSet.has(id));
    const doneSet = new Set(doneIds);
    const watched = Array.isArray(this.progress.watchedEpisodes) && this.progress.watchedEpisodes.includes(stageId);
    const hasResumeForStage = Boolean(resume && resume.stageId === stageId && resume.mode === mode);

    if (!allowFreshStage && mode === 'normal' && doneIds.length === 0 && !watched && !hasResumeForStage) {
      return null;
    }

    const rooms = buildDungeonRooms(stageCfg, fullList, { isUpgradeMode: mode === 'upgrade' }).map((rm) => {
      const total = rm.quests.length;
      const done = rm.quests.filter((q) => doneSet.has(q.id)).length;
      return { ...rm, total, done, cleared: total === 0 || done >= total };
    });

    const firstThreeDone = rooms.slice(0, 3).every((r) => r.cleared);
    const allFourDone = rooms.every((r) => r.cleared);
    if (allFourDone) {
      return { type: 'boss_ready', stageCfg, fullList, rooms, mode, upgradeBank, stageDoneCount: doneIds.length, stageTotalCount: fullList.length };
    }

    let targetRoom = null;
    if (hasResumeForStage && resume.roomKey) {
      const cand = rooms.find((r) => r.key === resume.roomKey);
      if (cand && !cand.cleared && (cand.key !== 'room4' || firstThreeDone)) {
        targetRoom = cand;
      }
    }
    if (!targetRoom) {
      targetRoom =
        rooms.slice(0, 3).find((r) => r.done > 0 && !r.cleared) ||
        (firstThreeDone ? rooms[3] : rooms.slice(0, 3).find((r) => !r.cleared)) ||
        rooms[3];
    }
    if (!targetRoom || !Array.isArray(targetRoom.quests) || targetRoom.quests.length === 0) return null;

    let targetQuestId = '';
    if (hasResumeForStage && resume.roomKey === targetRoom.key && resume.questId) {
      const hit = targetRoom.quests.find((q) => q.id === resume.questId && !doneSet.has(q.id));
      if (hit) targetQuestId = hit.id;
    }
    if (!targetQuestId) {
      const firstUnsolved = targetRoom.quests.find((q) => !doneSet.has(q.id));
      targetQuestId = firstUnsolved ? firstUnsolved.id : targetRoom.quests[0].id;
    }

    return {
      type: 'quest',
      stageCfg,
      fullList,
      upgradeBank,
      mode,
      room: targetRoom,
      targetQuestId,
      roomDoneCount: targetRoom.done,
      stageDoneCount: doneIds.length,
      stageTotalCount: fullList.length
    };
  }

  async resumeDirectToTarget(target) {
    if (!target || !target.stageCfg) return false;
    this.hideStudentLockScreen();
    this.recordStudentLoginSession(this.currentStage?.id || '');
    this.sendStudentHeartbeat(true);
    this.startActivePlayWatchdog();

    this.stagePlayMode = target.mode === 'upgrade' ? 'upgrade' : 'normal';
    this.inReplayGateMode = false;
    this.currentUpgradeBank = target.upgradeBank || null;
    this.currentStage = target.stageCfg;
    this.fullStageQuestList = target.fullList;

    if (target.type === 'boss_ready') {
      document.getElementById('role-select-view')?.classList.add('hidden');
      document.getElementById('map-view')?.classList.add('hidden');
      document.getElementById('combat-view')?.classList.add('hidden');
      this.dungeonMap.open(target.stageCfg, target.fullList, {
        isUpgradeMode: this.stagePlayMode === 'upgrade',
        upgradeMeta: this.currentUpgradeBank
      });
      this.showToast('🔥 4 件神装已集齐，直接点击 Boss 大门开战！', 3400);
      return true;
    }

    // 仅在全新 0 题未背诗的房间进房前弹古诗；昨天已经进房做过题的直接无缝续做！
    const skipPoemForQa = Boolean(window.__QA_SKIP_DAILY_POEM__);
    const roomSlotKey = `${target.stageCfg.id}:${target.room.key}`;
    const alreadyRecitedRoom = Boolean(
      this.progress.poemRoomCompleted && this.progress.poemRoomCompleted[roomSlotKey]
    );
    if (
      !skipPoemForQa &&
      this.settings.dailyPoemEnabled !== false &&
      target.roomDoneCount === 0 &&
      target.mode !== 'upgrade' &&
      target.stageCfg.id !== 'stage1' &&
      !alreadyRecitedRoom
    ) {
      const m = String(target.room.key || '').match(/\d+/);
      const roomIndex = m ? Number(m[0]) : 1;
      await this.dailyPoemModal?.openForRoom({
        stageId: target.stageCfg.id,
        stageShortTag: target.stageCfg.shortTag,
        roomKey: target.room.key,
        roomIndex,
        roomTitle: target.room.title,
        isNewChallenge: roomIndex === 4
      });
    }

    this.activeDungeonRoom = target.room;
    this.activeRoomWasCleared = false;
    this.roomRetestQueue = [];
    this.roomLockedIds = new Set();
    this.roomOrigQuestList = [...target.room.quests];
    this.inRoomRetestMode = false;
    this.hideRetestBanner();
    document.getElementById('role-select-view')?.classList.add('hidden');
    const gem = getGemByStageId(target.stageCfg.id);
    this.prepareCombatStage(target.stageCfg, target.room.quests, {
      room: target.room,
      gem,
      preferredQuestId: target.targetQuestId
    });
    this.showToast(`⚡ 已直接接着上次进度：【${target.stageCfg.shortTag} · ${target.room.title}】继续闯关！`, 3200);
    return true;
  }

  /**
   * 学生入口总闸门校验：默认关闭作业门禁；有上次进度且无新市长仪式时直达昨天那道题！
   */
  async enterStudentModeWithGate(playLockVoice = true, opts = {}) {
    const autoOpenHomework = opts.autoOpenHomework !== false;
    const autoResume = opts.autoResume !== false;
    await this.syncSettingsFromCloud({ timeoutMs: 3600 });
    const access = evaluatePlayAccess(this.settings);
    const hwGate = evaluateHomeworkGate(this.settings, this.progress);
    this.updateHomeworkHudBadge();
    if (!access.allowed || !hwGate.cleared) {
      const shouldAutoOpenHw =
        autoOpenHomework &&
        !hwGate.cleared &&
        hwGate.reason === 'pending_homework' &&
        !this.dailyHomeworkModal?.isOpen;
      this.showStudentLockScreen(
        access.expired,
        shouldAutoOpenHw ? false : playLockVoice,
        access.frozen,
        hwGate
      );
      if (shouldAutoOpenHw) {
        this.dailyHomeworkModal?.open();
      }
      return false;
    }

    if (this.dailyHomeworkModal?.isOpen) {
      this.dailyHomeworkModal.close();
    }
    this.hideStudentLockScreen();
    this.recordStudentLoginSession(this.currentStage?.id || '');
    this.sendStudentHeartbeat(true);
    this.startActivePlayWatchdog();

    // 检查是否是家长新下达的市长行动指令（每次新开启演一次震撼的市长来电下达任务！）
    const token = String(this.settings.missionAuthToken || '');
    const seenKey = 'rg_seen_mission_token_v1';
    const seenToken = this.isParentSandbox ? token : (window.localStorage.getItem(seenKey) || '');
    const hasNewMission = !this.isParentSandbox && Boolean(token && token !== seenToken);
    if (hasNewMission) {
      this.renderMapView();
      window.localStorage.setItem(seenKey, token);
      this.showMayorDispatchCeremony(access);
      return true;
    }

    if (autoResume) {
      const target = await this.resolveResumeTarget({ allowFreshStage: false });
      if (target) {
        await this.resumeDirectToTarget(target);
        return true;
      }
    }

    this.renderMapView();
    return true;
  }

  showStudentLockScreen(isExpired = false, speak = true, isFrozen = false, hwGateArg = null) {
    // 冻结或收队前先静默落盘进度，防止丢题
    try {
      saveProgress(this.progress);
    } catch (_e) {}

    const hwGate = hwGateArg || evaluateHomeworkGate(this.settings, this.progress);
    const hwOpen = Boolean(this.dailyHomeworkModal && this.dailyHomeworkModal.isOpen);
    const canDoHw = hwGate.total > 0 && hwGate.pendingItems.length > 0;
    const hwBtn = document.getElementById('btn-lock-go-homework');
    if (hwBtn) {
      hwBtn.classList.toggle('hidden', !canDoHw);
      if (canDoHw) {
        hwBtn.textContent = `📬 去做今日学校作业（还差 ${hwGate.pendingItems.length} 项）`;
      }
    }

    this.stopPlayGateTimers();
    if (!hwOpen) {
      stopVoice();
      this.iseRecorder?.stop();
    }
    this.episodeCinema?.stop();
    this.dungeonMap?.close();
    this.studyTutor?.setVisible(false);
    this.battleMinigame?.stop();
    this.heroBaseModal?.close();
    this.writingWorkshop?.close();
    try {
      this.fitnessBreak?.close({ action: 'cancel', completed: false, exerciseId: '' });
    } catch (_e) {}
    try {
      this.holidayEgg?.stop();
    } catch (_e) {}
    try {
      this.concertHall?.close();
    } catch (_e) {}
    try {
      this.birdRescue?.close();
    } catch (_e) {}
    document.getElementById('bird-portal-teaser-overlay')?.classList.add('hidden');
    try {
      this.replayGateModal?.close();
    } catch (_e) {}
    if (!hwOpen) {
      const camModal = document.getElementById('paper-camera-modal');
      if (camModal) {
        try {
          camModal._forceStopCamera?.();
        } catch (_e) {}
        camModal.remove();
      }
    }
    document.getElementById('mayor-dispatch-overlay')?.classList.add('hidden');
    document.getElementById('takeoff-modal')?.classList.add('hidden');
    document.getElementById('victory-modal')?.classList.add('hidden');
    document.getElementById('cutscene-overlay')?.classList.add('hidden');
    document.getElementById('replay-gate-overlay')?.classList.add('hidden');
    document.getElementById('holiday-egg-overlay')?.classList.add('hidden');
    document.getElementById('combat-view')?.classList.add('hidden');
    document.getElementById('map-view')?.classList.add('hidden');
    document.getElementById('role-select-view')?.classList.remove('hidden');

    const lockEl = document.getElementById('student-lock-overlay');
    if (!lockEl) return;
    lockEl.classList.toggle('is-frozen-mode', Boolean(isFrozen));

    mountSmartImage(document.getElementById('lock-mayor-avatar'), ASSET_PATHS.images.mayor_call, MAYOR_NAME, 'cover');
    mountSmartImage(document.getElementById('lock-roxy-art'), ASSET_PATHS.images.rg_idle, 'Rocket Girl', 'contain');

    const tagEl = document.getElementById('lock-status-tag');
    const titleEl = document.getElementById('lock-title');
    const enEl = document.getElementById('lock-en-line');
    const descEl = document.getElementById('lock-cn-desc');
    const hintEl = document.getElementById('lock-poll-hint');
    if (isFrozen && canDoHw) {
      if (tagEl) tagEl.textContent = '❄️ 游戏主线已冻结 · 📬 今日学校作业不受影响';
      if (titleEl) titleEl.textContent = `先完成今日学校作业（还差 ${hwGate.pendingItems.length} 项），游戏主线暂已冻结！`;
      if (enEl) {
        enEl.textContent =
          '"Game freeze only pauses adventures! You can still finish today\'s school homework anytime, Super Haley!"';
      }
      if (descEl) {
        descEl.innerHTML =
          '家长一键冻结仅暂停大都会闯关游戏，<strong>不影响你先做今日学校作业</strong>！点击上方按钮直接开始听写或听读。';
      }
      if (hintEl) {
        hintEl.textContent = '📬 今日作业不受冻结限制；主线解冻需等爸爸妈妈在家长端批准发射。';
      }
    } else if (isFrozen) {
      const safeNote = String(
        this.settings.frozenNote ||
          '今天玩得很开心啦！Roxy 和 Super Haley 正在基地充电休息，请先放下平板休息眼睛、喝点水哦！'
      )
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      if (tagEl) tagEl.textContent = '❄️ 大都会超英基地 · 家长已一键冻结休眠';
      if (titleEl) titleEl.textContent = '游戏已冻结充电啦，先放下平板休息眼睛哦！';
      if (enEl) {
        enEl.textContent =
          '"Freeze mode activated! Time to rest your eyes and recharge, Super Haley! Rocket Girl will wait for you next time!"';
      }
      if (descEl) {
        descEl.innerHTML = `${safeNote}<br/>等爸爸妈妈在家长端点击<strong>「🚀 批准发射」</strong>解冻后，我们再一起出击！`;
      }
      if (hintEl) {
        hintEl.textContent = '❄️ 已收到家长紧急冻结指令，自动监听解冻信号中（家长一点发射立刻解封）...';
      }
    } else if (!hwGate.cleared) {
      if (hwGate.reason === 'pending_homework') {
        if (tagEl) tagEl.textContent = '📬 每日必做 · 先完成今日学校作业';
        if (titleEl) titleEl.textContent = `请先完成今日学校作业（已完成 ${hwGate.doneCount}/${hwGate.total}），完成后才能进游戏！`;
        if (enEl) enEl.textContent = '"Finish today\'s school homework first, Super Haley! No launch permission needed for homework!"';
        if (descEl) descEl.innerHTML = '点击上方<strong>「📬 去做今日学校作业」</strong>直接开始（加锁和冻结都不拦作业）；如需跳过请找家长在家长端确认解锁！';
        if (hintEl) {
          hintEl.textContent = this.settings.playAllowed
            ? '作业全部完成后将自动放行大都会主线！'
            : '可先完成今日作业，等家长确认跳过或批准发射后再进主线！';
        }
      } else {
        if (tagEl) tagEl.textContent = '📋 每日必做 · 今日家庭作业待家长确认';
        if (titleEl) titleEl.textContent = '请先完成今天的家庭作业，或找家长在家长端确认跳过！';
        if (enEl) enEl.textContent = '"Finish today\'s homework first, or ask Mom or Dad to confirm & unlock in Parent Mode!"';
        if (descEl) descEl.innerHTML = '请爸爸妈妈在手机家长端「📋 作业」页上传今日作业，或在首页点击<strong>「✅ 确认今日作业已完成 / 跳过」</strong>即可放行！';
        if (hintEl) hintEl.textContent = '📡 正在等待今日作业发布或家长确认跳过…';
      }
    } else if (isExpired) {
      if (tagEl) tagEl.textContent = '⏰ 今日超英行动时间已结束 · 发射井自动锁定';
      if (titleEl) titleEl.textContent = '今天的任务时间到啦，英雄休息充电中！';
      if (enEl) {
        enEl.textContent =
          '"Hold on, Rocket Girl! Finish your school homework and parent tasks first, then ask your parents to send the launch order!"';
      }
      if (descEl) {
        descEl.innerHTML =
          '火箭女孩已顺利返回基地充电！如需继续冒险，请爸爸妈妈在家长后台重新下达<strong>「市长行动指令」</strong>哦！';
      }
      if (hintEl) {
        hintEl.textContent = '📡 正在接收大都会总部最新任务指令…';
      }
    } else {
      if (tagEl) tagEl.textContent = '🔒 大都会火箭发射井 · 待命锁定中';
      if (titleEl) titleEl.textContent = '先完成学校与家长任务，发射井即刻解锁！';
      if (enEl) {
        enEl.textContent =
          '"Hold on, Rocket Girl! Finish your school homework and parent tasks first, then ask your parents to send the launch order!"';
      }
      if (descEl) {
        descEl.innerHTML =
          '完成今天的学习任务后，请爸爸妈妈进入家长后台点击<strong>「🚀 一键解锁出发」</strong>，布鲁姆市长就会立刻发来紧急行动指令哦！';
      }
      if (hintEl) {
        hintEl.textContent = '📡 正在接收大都会总部最新任务指令…';
      }
    }

    lockEl.classList.remove('hidden');
    if (speak && !hwOpen) {
      playVoice(
        ASSET_PATHS.voices.mayorMissionLocked,
        isFrozen
          ? 'Freeze mode activated! Time to rest your eyes and recharge, Super Haley!'
          : 'Hold on, Rocket Girl! Finish your school homework and parent tasks first!',
        'en-US',
        this.settings.sfxEnabled
      );
    }

    // 锁屏页立即上报一次上线心跳，让家长手机看到「🟢 平板在线」
    this.lockScreenEnteredAt = Date.now();
    this.lockSleepPaused = false;
    this.sendStudentHeartbeat(true);
    this.scheduleNextLockPoll();
  }

  scheduleNextLockPoll() {
    if (this.playGatePollTimer) {
      window.clearTimeout(this.playGatePollTimer);
      this.playGatePollTimer = null;
    }
    const lockEl = document.getElementById('student-lock-overlay');
    if (!lockEl || lockEl.classList.contains('hidden')) return;

    const now = Date.now();
    const idleMs = now - Math.max(this.lockScreenEnteredAt || 0, this.lastUserInteractionAt || 0);
    let delayMs = 10000;
    if (document.hidden) {
      delayMs = 15000;
    } else if (idleMs > 15 * 60 * 1000) {
      this.lockSleepPaused = true;
      const hintEl = document.getElementById('lock-poll-hint');
      if (hintEl) {
        hintEl.textContent = '🌙 已进入省电休眠模式，轻触屏幕或点击下方按钮即可立即刷新指令！';
      }
      return;
    } else if (idleMs > 5 * 60 * 1000) {
      delayMs = 30000;
    } else {
      delayMs = getCloudReadMode().dbDirectReadVerified ? 4000 : 10000;
    }

    this.playGatePollTimer = window.setTimeout(async () => {
      this.playGatePollTimer = null;
      const el = document.getElementById('student-lock-overlay');
      if (!el || el.classList.contains('hidden')) return;
      if (document.hidden) {
        this.scheduleNextLockPoll();
        return;
      }
      await this.syncSettingsFromCloud();
      const acc = evaluatePlayAccess(this.settings);
      const hwGate = evaluateHomeworkGate(this.settings, this.progress);
      if (acc.allowed && hwGate.cleared) {
        this.enterStudentModeWithGate(false, { autoOpenHomework: false });
        return;
      }
      this.sendStudentHeartbeat(false);
      this.scheduleNextLockPoll();
    }, delayMs);
  }

  hideStudentLockScreen() {
    this.lockSleepPaused = false;
    if (this.playGatePollTimer) {
      window.clearTimeout(this.playGatePollTimer);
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

    const assignedStageIds = getActiveAssignedStageIds(this.settings);
    const assignedStages = assignedStageIds.map((id) => CURRICULUM_STAGES.find((st) => st.id === id)).filter(Boolean);
    const targetStage = assignedStages[0] || CURRICULUM_STAGES[0];
    const targetGem = getGemByStageId(targetStage.id);
    this.pendingSingleTargetStageId = targetStage.id;

    const pillsEl = document.getElementById('dispatch-targets-pills');
    if (pillsEl) {
      pillsEl.innerHTML = assignedStages
        .map((st) => {
          const g = getGemByStageId(st.id);
          return `<span class="dispatch-target-chip">${g.icon} 夺回【${g.nameCn}】· ${st.title}</span>`;
        })
        .join('');
    }

    const mainBtn = document.getElementById('btn-accept-mayor-dispatch');
    const mapBtn = document.getElementById('btn-dispatch-go-map');
    if (mainBtn) {
      mainBtn.textContent = assignedStages.length > 1
        ? `🦸‍♂️ 收到！今天放行 ${assignedStages.length} 颗宝石，先飞【${targetGem.nameCn}】！`
        : `🦸‍♂️ 收到市长指令！Super Haley 直飞夺回【${targetGem.nameCn}】！`;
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
    if (this.isParentSandbox) return;
    if (this.activeWatchdogTimer) {
      window.clearTimeout(this.activeWatchdogTimer);
      this.activeWatchdogTimer = null;
    }
    const scheduleNext = () => {
      const idleMs = Date.now() - (this.lastUserInteractionAt || 0);
      let delayMs = 18000;
      if (document.hidden) {
        delayMs = 15000;
      } else if (idleMs > 15 * 60 * 1000) {
        delayMs = 60000;
      } else {
        delayMs = getCloudReadMode().dbDirectReadVerified ? 8000 : 18000;
      }
      this.activeWatchdogTimer = window.setTimeout(async () => {
        this.activeWatchdogTimer = null;
        if (!document.hidden) {
          await this.runImmediateRemoteCheck();
        }
        const inRoleHome = !document.getElementById('role-select-view')?.classList.contains('hidden');
        const inLockOverlay = !document.getElementById('student-lock-overlay')?.classList.contains('hidden');
        if (!inRoleHome && !inLockOverlay) {
          scheduleNext();
        }
      }, delayMs);
    };
    scheduleNext();
  }

  bindPlayGateControls() {
    if (!this.userActivityBound) {
      this.userActivityBound = true;
      let lastStamp = 0;
      const onInteract = () => {
        const now = Date.now();
        if (now - lastStamp < 3000) return;
        lastStamp = now;
        this.lastUserInteractionAt = now;
        const inLockOverlay = !document.getElementById('student-lock-overlay')?.classList.contains('hidden');
        if (inLockOverlay && this.lockSleepPaused) {
          this.lockScreenEnteredAt = now;
          this.lockSleepPaused = false;
          this.runImmediateRemoteCheck();
          this.scheduleNextLockPoll();
        }
      };
      document.addEventListener('pointerdown', onInteract, { passive: true });
      document.addEventListener('keydown', onInteract, { passive: true });
    }

    // 切前台 / 亮屏 / 网络恢复时 0 延迟核验云端家长远程指令；切后台立即 flush 待上报进度
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.flushPendingProgressPush();
        return;
      }
      const inLockOverlay = !document.getElementById('student-lock-overlay')?.classList.contains('hidden');
      if (inLockOverlay) {
        this.lockScreenEnteredAt = Date.now();
        this.lockSleepPaused = false;
        this.scheduleNextLockPoll();
      }
      this.runImmediateRemoteCheck();
    });
    window.addEventListener('pagehide', () => {
      this.flushPendingProgressPush();
    });
    window.addEventListener('focus', () => {
      if (!document.hidden) {
        const inLockOverlay = !document.getElementById('student-lock-overlay')?.classList.contains('hidden');
        if (inLockOverlay && this.lockSleepPaused) {
          this.lockScreenEnteredAt = Date.now();
          this.lockSleepPaused = false;
          this.scheduleNextLockPoll();
        }
        this.runImmediateRemoteCheck();
      }
    });
    window.addEventListener('online', () => {
      if (!document.hidden) this.runImmediateRemoteCheck();
    });

    // 同浏览器跨标签页秒级联动：家长端一点「一键冻结」/「批准发射」，学生端零延迟响应（不打断进行中的作业）
    window.addEventListener('storage', (e) => {
      if (this.isParentSandbox || (this.birdRescue && this.birdRescue.isOpen) || (this.concertHall && this.concertHall.isOpen)) return;
      if (e.key !== 'rg_metro_academy_settings_v1') return;
      this.settings = loadSettings();
      const acc = evaluatePlayAccess(this.settings);
      const hwGate = evaluateHomeworkGate(this.settings, this.progress);
      const inRoleHome = !document.getElementById('role-select-view')?.classList.contains('hidden');
      const inParentModal = !document.getElementById('parent-modal')?.classList.contains('hidden');
      const inLockOverlay = !document.getElementById('student-lock-overlay')?.classList.contains('hidden');
      const hwOpen = Boolean(this.dailyHomeworkModal && this.dailyHomeworkModal.isOpen);
      if (inParentModal) return;
      if ((!acc.allowed || !hwGate.cleared) && !inRoleHome && !inLockOverlay) {
        if (!hwOpen) {
          this.showToast(
            acc.frozen
              ? '❄️ 家长已一键冻结游戏！先放下平板休息眼睛哦！'
              : !hwGate.cleared
              ? '📋 请先完成今日学校作业，再出发闯关哦！'
              : '🔒 家长已收队锁定发射井！'
          );
        }
        this.showStudentLockScreen(acc.expired, !hwOpen, acc.frozen, hwGate);
      } else if (acc.allowed && hwGate.cleared && inLockOverlay) {
        this.enterStudentModeWithGate(false, { autoOpenHomework: false });
      }
    });

    document.getElementById('btn-lock-go-homework')?.addEventListener('click', () => {
      this.dailyHomeworkModal?.open();
    });

    document.getElementById('btn-lock-check')?.addEventListener('click', async () => {
      playSfx(ASSET_PATHS.sfx.snap, this.settings.sfxEnabled);
      const hint = document.getElementById('lock-poll-hint');
      if (hint) hint.textContent = '📡 正在连线大都会总部核验最新指令...';
      await this.syncSettingsFromCloud();
      const acc = evaluatePlayAccess(this.settings);
      if (acc.allowed) {
        await this.enterStudentModeWithGate(false);
      } else if (acc.frozen) {
        const freezeMsg =
          '❄️ 游戏当前处于家长紧急冻结状态，请先休息眼睛，等爸爸妈妈在家长端点击「批准发射」解冻哦！';
        if (hint) hint.textContent = freezeMsg;
        this.showToast(freezeMsg, 3400);
        playVoice(
          ASSET_PATHS.voices.mayorMissionLocked,
          'Freeze mode is still active! Rest your eyes and wait for your parents to unfreeze.',
          'en-US',
          this.settings.sfxEnabled
        );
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

    document.getElementById('btn-accept-mayor-dispatch')?.addEventListener('click', async () => {
      document.getElementById('mayor-dispatch-overlay')?.classList.add('hidden');
      playSfx(ASSET_PATHS.sfx.ding, this.settings.sfxEnabled);
      playVoice(ASSET_PATHS.voices.rgReady, 'Rocket Girl ready for takeoff!', 'en-US', this.settings.sfxEnabled);
      this.fx.burstSparks(window.innerWidth * 0.5, window.innerHeight * 0.42, 46);
      if (this.pendingSingleTargetStageId) {
        const sid = this.pendingSingleTargetStageId;
        this.pendingSingleTargetStageId = null;
        const target = await this.resolveResumeTarget({ allowFreshStage: false });
        if (target && target.stageCfg.id === sid) {
          await this.resumeDirectToTarget(target);
        } else {
          this.requestEnterStage(sid);
        }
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
    this.studyTutor?.setVisible(false);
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
    mountSmartImage(document.getElementById('role-bird-art'), 'assets/img/bird_squad_cover.webp', '愤怒的小鸟期末特攻队', 'cover');
    mountSmartImage(document.getElementById('role-parent-art'), ASSET_PATHS.images.mayor_call, MAYOR_NAME, 'cover');

    const birdCtaEl = document.querySelector('#btn-enter-bird-world .bird-cta');
    if (birdCtaEl) {
      const done30 = getBirdRescueSolvedSet(this.progress).size;
      birdCtaEl.textContent = done30 > 0 ? `进入特攻队（S1 已破 ${done30}/30 · S2 新卷 6 关）▶` : '进入小鸟特攻队（6 大期末新关）▶';
    }

    const ctaEl = document.querySelector('#btn-enter-student .student-cta');
    if (ctaEl) {
      const hwGate = evaluateHomeworkGate(this.settings, this.progress);
      if (!hwGate.cleared && hwGate.reason === 'pending_homework') {
        ctaEl.textContent = `📬 先做今日作业（剩 ${hwGate.pendingItems.length} 项）▶`;
      } else {
        const assignedId = getActiveAssignedStageId(this.settings);
        const stCfg = CURRICULUM_STAGES.find((s) => s.id === assignedId);
        const validSet = stCfg ? new Set(stCfg.items.map((it) => it.id)) : new Set();
        const doneCnt = stCfg
          ? (this.progress.completedQuests[assignedId] || []).filter((id) => validSet.has(id)).length
          : 0;
        const totalCnt = stCfg ? stCfg.items.length : 0;
        const isCleared = Boolean(stCfg && (this.progress.clearedZones || []).includes(assignedId));
        const resume = this.getBestResumePoint();
        const canResume = Boolean(
          stCfg &&
            !isCleared &&
            (doneCnt > 0 || (resume && resume.stageId === assignedId))
        );
        ctaEl.textContent = canResume
          ? `▶️ 接着上次继续做（${stCfg.shortTag} · ${doneCnt}/${totalCnt}）`
          : '立刻出发救 Roxy ▶';
      }
    }
  }

  bindRoleSelectControls() {
    document.getElementById('btn-enter-student')?.addEventListener('click', () => {
      tryAutoEnterFullscreen();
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

    const mayorCard = document.getElementById('mayor-map-card');
    const toggleBtn = document.getElementById('btn-toggle-mayor-card');
    const toggleMayorCard = () => {
      if (!mayorCard) return;
      const collapsed = mayorCard.classList.toggle('is-collapsed');
      if (toggleBtn) toggleBtn.textContent = collapsed ? '展开' : '收起';
    };
    mayorCard?.addEventListener('click', toggleMayorCard);
    mayorCard?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggleMayorCard();
      }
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
    this.studyTutor?.setVisible(false);
    this.stagePlayMode = 'normal';
    this.inReplayGateMode = false;
    this.currentUpgradeBank = null;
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
    this.refreshHolidayEggBadges();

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
    // 渲染顶部 7 颗超能能量宝石镶嵌底座（无先后顺序；二周目皇冠通关叠加 👑 角标！）
    const gemsRack = document.getElementById('hud-gems-rack');
    const masteryMap = this.progress.stageMasteryCount || {};
    if (gemsRack) {
      gemsRack.innerHTML = CURRICULUM_STAGES.map((st) => {
        const gem = getGemByStageId(st.id);
        const got = clearedStages.includes(st.id);
        const isCrown = Number(masteryMap[st.id] || 0) >= 2;
        return `<span class="gem-slot-dot ${got ? 'lit' : ''} ${isCrown ? 'crowned' : ''}" style="--gem-glow:${gem.glow};background:${got ? gem.grad : 'rgba(255,255,255,0.1)'};" title="${gem.nameCn}（${st.villainName}）${isCrown ? ' · 👑总指挥官皇冠通关' : got ? ' · ✅已夺回（点击重开升级版）' : ' · 待夺回'}">${isCrown ? `<em class="gem-crown-mini">👑</em>` : ''}${got ? gem.icon : '◇'}</span>`;
      }).join('');
    }
    const sfxBtn = document.getElementById('btn-sound-toggle');
    if (sfxBtn) sfxBtn.textContent = this.settings.sfxEnabled ? '🔔 音效：开' : '🔕 音效：关';
    this.updateDailyPoemBadge();
    this.updateHomeworkHudBadge();
    this.updateEggyBlindboxBadge();
    this.updateBirdRescuePortalBadge();

    const grid = document.getElementById('zone-cards-grid');
    if (!grid) return;

    // 支持家长端同时放行多个单元（1–7 颗宝石）
    const assignedStageIds = getActiveAssignedStageIds(this.settings);
    const assignedSet = new Set(assignedStageIds);
    const assignedStageId = assignedStageIds[0];
    const assignedCfg = CURRICULUM_STAGES.find((s) => s.id === assignedStageId) || CURRICULUM_STAGES[0];
    const assignedGem = getGemByStageId(assignedCfg.id);
    const mapTextEl = document.getElementById('mayor-map-text');
    if (mapTextEl && assignedCfg) {
      mapTextEl.textContent =
        assignedStageIds.length > 1
          ? `Super Haley! ${assignedStageIds.length} glowing Power Gem missions are open today! Pick any glowing city beacon and go save Roxy!`
          : `Super Haley! ${assignedCfg.villainName} stole the ${assignedGem.nameEn}! Tap the glowing beacon to watch the story and save Roxy!`;
    }
    const quickResumeBtn = document.getElementById('btn-map-quick-resume');
    if (quickResumeBtn) {
      const validSet = new Set(assignedCfg.items.map((it) => it.id));
      const doneCnt = (this.progress.completedQuests[assignedCfg.id] || []).filter((id) => validSet.has(id)).length;
      const isCleared = clearedStages.includes(assignedCfg.id);
      const resume = this.getBestResumePoint();
      const showQuick =
        (!isCleared && (doneCnt > 0 || (resume && resume.stageId === assignedCfg.id))) ||
        Boolean(resume && resume.mode === 'upgrade' && clearedStages.includes(resume.stageId));
      quickResumeBtn.classList.toggle('hidden', !showQuick);
      if (showQuick) {
        const tagText = resume && resume.mode === 'upgrade' && clearedStages.includes(resume.stageId)
          ? `${(CURRICULUM_STAGES.find((s) => s.id === resume.stageId) || assignedCfg).shortTag} 升级版`
          : `${assignedCfg.shortTag} · ${doneCnt}/${assignedCfg.items.length}`;
        quickResumeBtn.textContent = `▶️ 接着上次那道题继续（${tagText}）`;
      }
    }

    grid.innerHTML = CURRICULUM_STAGES.map((st) => {
      const gem = getGemByStageId(st.id);
      const validSet = new Set(st.items.map((it) => it.id));
      const doneArr = (this.progress.completedQuests[st.id] || []).filter((id) => validSet.has(id));
      const total = st.items.length;
      const pct = Math.min(100, Math.round((doneArr.length / Math.max(1, total)) * 100));
      const cleared = clearedStages.includes(st.id);
      const hasPlayed = cleared || doneArr.length > 0;
      const isAssigned = assignedSet.has(st.id);
      const isCrown = Number(masteryMap[st.id] || 0) >= 2;
      const canClick = isAssigned || cleared;

      let stateClass = 'unplayed-locked-zone';
      let topStatusText = '🔒 未探索';
      let titlePrefix = `${isCrown ? '👑' : gem.icon} `;
      let footAction = '🔒 待市长指派';

      if (isAssigned) {
        stateClass = cleared ? 'active-assigned-zone cleared-zone' : 'active-assigned-zone';
        topStatusText = cleared ? (isCrown ? '👑 皇冠复刷' : '🎯 今日二周目') : '🎯 今日任务';
        titlePrefix = `${isCrown ? '👑' : gem.icon} `;
        footAction = cleared ? '👑 重开升级版 ▶' : '🦸‍♂️ 出发救Roxy ▶';
      } else if (cleared) {
        stateClass = isCrown ? 'played-cleared-zone crowned-zone' : 'played-cleared-zone';
        topStatusText = isCrown ? '👑 皇冠通关' : '💎 已夺回';
        titlePrefix = `${isCrown ? '👑' : gem.icon} `;
        footAction = '👑 重开升级版 ▶';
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
          data-stage-open="${canClick ? '1' : '0'}"
          data-stage-cleared="${cleared ? '1' : '0'}"
          data-stage-state="${isAssigned ? 'assigned' : cleared ? 'cleared' : hasPlayed ? 'partial' : 'unplayed'}"
          style="left:${st.pinX}%;top:${st.pinY}%;"
          title="${gem.nameCn} · ${st.title}（反派 ${st.villainName}）">
          <div class="beacon-head">
            <span class="zone-pill ${isAssigned || isCrown ? 'gold' : cleared ? 'cleared-pill' : ''}">${isCrown ? '👑 ' : ''}${gem.icon} ${gem.nameCn}</span>
            <span class="beacon-weeks-tag ${isAssigned ? 'tag-assigned' : cleared ? 'tag-cleared' : hasPlayed ? 'tag-partial' : 'tag-locked'}">${topStatusText}</span>
          </div>
          <div class="beacon-title">${titlePrefix}${st.title} · <small style="opacity:0.82;">${st.villainName}</small></div>
          <div class="beacon-subjects-row">${subjPills}</div>
          <div class="zone-progress-bar">
            <div class="zone-progress-fill ${cleared ? 'fill-cleared' : hasPlayed ? 'fill-partial' : ''}" style="width:${pct}%"></div>
          </div>
          <div class="beacon-foot">
            <span>${cleared ? (isCrown ? '皇冠荣耀已点亮' : '通关解锁升级版') : `神装进度 ${doneArr.length}/${total}`}</span>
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
    const hwGate = evaluateHomeworkGate(this.settings, this.progress);
    if (!acc.allowed || !hwGate.cleared) {
      this.showStudentLockScreen(acc.expired, true, acc.frozen, hwGate);
      return;
    }

    const stageCfg = CURRICULUM_STAGES.find((s) => s.id === stageId);
    if (!stageCfg) return;
    this.activityTracker?.logAction({
      act: 'stage_enter',
      cat: 'nav',
      page: 'map',
      text: `进入【${stageCfg.shortTag} · ${stageCfg.title}】`
    });

    const assignedStageIds = getActiveAssignedStageIds(this.settings);
    const validIdSet = new Set(stageCfg.items.map((it) => it.id));
    const doneArr = (this.progress.completedQuests[stageId] || []).filter((id) => validIdSet.has(id));
    const isCleared = (this.progress.clearedZones || []).includes(stageId);

    if (!isCleared && !assignedStageIds.includes(stageId)) {
      this.showToast('🔒 该关卡尚未放行哦，请进入今天发光的宝石关卡，或请家长在后台勾选放行！');
      return;
    }

    // 并发加载本关涉及的全部三科原始 JSON（每单元 4 首古诗已改为进每间未通关迷宫房前触发）
    const loaded = await Promise.all(stageCfg.sources.map((srcKey) => this.fetchSourceJson(srcKey)));
    if (loaded.some((d) => !d)) return;

    const baseQuestList = buildStageQuestList(stageCfg, this.sourceCache);
    if (baseQuestList.length === 0) {
      this.showToast('⚠️ 当前阶段题目为空，请检查题库文件。');
      return;
    }

    // 已通关关卡 → 分流进「双通道重开门禁」或家长免门禁直通「👑 总指挥官升级版」
    if (isCleared) {
      const upgradeBank = await loadStageUpgradeBank(stageId);
      if (!upgradeBank || !Array.isArray(upgradeBank.quests) || upgradeBank.quests.length === 0) {
        this.showToast('⚠️ 暂未加载到本关升级题库，先进入普通复刷。');
        this.stagePlayMode = 'normal';
        this.inReplayGateMode = false;
        this.currentStage = stageCfg;
        this.fullStageQuestList = baseQuestList;
        this.activeDungeonRoom = null;
        this.dungeonMap.open(stageCfg, baseQuestList);
        return;
      }

      if (this.settings.replayApprovedStageId === stageId) {
        this.showToast('🔓 家长已批准重开！直接进入【👑 总指挥官升级版】！', 3200);
        this.startUpgradeStage(stageCfg, upgradeBank);
        return;
      }

      const gatePlan = buildReplayGateQuests({
        stageCfg,
        baseQuestList,
        upgradeBank,
        analytics: this.analytics
      });
      this.pendingReplayStageCfg = stageCfg;
      this.pendingReplayUpgradeBank = upgradeBank;
      this.pendingReplayGatePlan = gatePlan;
      this.replayGateModal.open({ stageCfg, upgradeBank, gatePlan });
      return;
    }

    this.stagePlayMode = 'normal';
    this.inReplayGateMode = false;
    this.currentUpgradeBank = null;
    this.currentStage = stageCfg;
    this.fullStageQuestList = baseQuestList;
    this.activeDungeonRoom = null;

    // 第一/二幕：首次进入或零进度时播放专属 3D 英文故事剧；已看过且有做题进度直接进迷宫（顶栏仍可随时重看）
    const alreadyWatched = Array.isArray(this.progress.watchedEpisodes) && this.progress.watchedEpisodes.includes(stageCfg.id);
    if (!alreadyWatched || doneArr.length === 0) {
      await this.episodeCinema.play(stageCfg.id);
    }

    // 第三幕：打开反派基地「走迷宫 · 攒 4 件神装」地图，由 Super Haley 自由挑房间闯关！
    this.dungeonMap.open(stageCfg, baseQuestList);
  }

  startReplayGateChallenge(stageCfg, gatePlan, upgradeBank) {
    this.inReplayGateMode = true;
    this.stagePlayMode = 'normal';
    this.replayGateSolvedIds = new Set();
    this.currentStage = stageCfg;
    this.currentUpgradeBank = upgradeBank;
    this.activeDungeonRoom = null;
    this.fullStageQuestList = gatePlan.quests;
    const gem = getGemByStageId(stageCfg.id);
    this.prepareCombatStage(stageCfg, gatePlan.quests, {
      room: {
        icon: '🔑',
        title: gatePlan.mode === 'perfect_warmup' ? '零错题3题升档热身' : '错题清零热身门禁',
        gear: { icon: '👑', name: '总指挥官通行证' }
      },
      gem
    });
    this.showToast(
      gatePlan.mode === 'perfect_warmup'
        ? '🏆 零错题学霸！独立答对这 3 道升档热身题立刻晋升总指挥官！'
        : `🔑 自主破关挑战！独立答对这 ${gatePlan.quests.length} 道题即可开启升级版！`,
      4000
    );
  }

  startUpgradeStage(stageCfg, upgradeBank) {
    this.inReplayGateMode = false;
    this.stagePlayMode = 'upgrade';
    this.currentStage = stageCfg;
    this.currentUpgradeBank = upgradeBank;
    this.activeDungeonRoom = null;
    const decorated = (upgradeBank.quests || []).map((q) => ({
      ...q,
      _isUpgrade: true,
      _sourceData: null
    }));
    this.fullStageQuestList = decorated;
    this.dungeonMap.open(stageCfg, decorated, {
      isUpgradeMode: true,
      upgradeMeta: upgradeBank
    });
  }

  /**
   * 从迷宫地图点进某个房间（仅加载该房间的 3–7 道题，全屏专注做完即回迷宫开宝箱拿神装！）
   */
  async enterDungeonRoom(room) {
    if (!this.currentStage || !room || !room.quests || room.quests.length === 0) return;
    // 每单元 4 首看画背古诗：进入未通关迷宫房（排除已通关 stage1、二周目升级版与门禁热身）前背 1 首
    const skipPoemForQa = Boolean(window.__QA_SKIP_DAILY_POEM__);
    const roomSlotKey = `${this.currentStage.id}:${room.key}`;
    const alreadyRecitedRoom = Boolean(
      this.progress.poemRoomCompleted && this.progress.poemRoomCompleted[roomSlotKey]
    );
    if (
      !skipPoemForQa &&
      this.settings.dailyPoemEnabled !== false &&
      !room.cleared &&
      !this.inReplayGateMode &&
      this.stagePlayMode !== 'upgrade' &&
      this.currentStage.id !== 'stage1' &&
      !alreadyRecitedRoom
    ) {
      const m = String(room.key || '').match(/\d+/);
      const roomIndex = m ? Number(m[0]) : 1;
      await this.dailyPoemModal?.openForRoom({
        stageId: this.currentStage.id,
        stageShortTag: this.currentStage.shortTag,
        roomKey: room.key,
        roomIndex,
        roomTitle: room.title,
        isNewChallenge: roomIndex === 4
      });
    }
    this.activeDungeonRoom = room;
    this.activeRoomWasCleared = Boolean(room.cleared);
    this.roomRetestQueue = [];
    this.roomLockedIds = new Set();
    this.roomOrigQuestList = [...room.quests];
    this.inRoomRetestMode = false;
    this.hideRetestBanner();
    const gem = getGemByStageId(this.currentStage.id);
    // 一次性准备舞台并只加载一次当前题，避免英语听力题触发双声道叠音
    this.prepareCombatStage(this.currentStage, room.quests, { room, gem });
    this.showRoxyRoomBrief();
  }

  /**
   * 集齐 4 件神装后开启「Super Haley × Roxy × 光之巨人 30 秒满装终极手操决战」→ 胜利夺回能量宝石！
   */
  async launchFullGearBossBattle(earnedGears = []) {
    if (!this.currentStage) return;
    const gem = getGemByStageId(this.currentStage.id);
    const sId = this.currentStage.id;
    const trigMode = this.settings.minigameTrigger || 'mid_and_boss';

    if (trigMode !== 'off') {
      await this.runBattleMinigamePromise(30, earnedGears, gem.sceneImg);
    }

    if (!Array.isArray(this.progress.clearedZones)) this.progress.clearedZones = [];
    if (this.stagePlayMode === 'upgrade') {
      if (!this.progress.stageMasteryCount) this.progress.stageMasteryCount = {};
      this.progress.stageMasteryCount[sId] = Math.max(2, Number(this.progress.stageMasteryCount[sId] || 1) + 1);
      if (this.progress.upgradedCompletedQuests) {
        this.progress.upgradedCompletedQuests[sId] = [];
      }
      saveProgress(this.progress);
      this.pushStudentProgressMerged(this.currentStage?.id || '');
      this.showToast(`👑 总指挥官二周目通关！【${gem.nameCn}】已加冕皇冠徽章！`, 4800);
    } else if (!this.progress.clearedZones.includes(sId)) {
      this.progress.clearedZones.push(sId);
      // 通关夺宝石自动解锁新的全明星客串超英！
      const clearedCount = this.progress.clearedZones.filter((id) => id.startsWith('stage')).length;
      if (!Array.isArray(this.progress.unlockedAllies)) this.progress.unlockedAllies = ['ultra_nova', 'wukong'];
      const newlyUnlockedAllies = [];
      for (const ally of ALLY_CATALOG) {
        if (
          typeof ally.unlockClearedCount === 'number' &&
          ally.unlockClearedCount > 0 &&
          clearedCount >= ally.unlockClearedCount &&
          !this.progress.unlockedAllies.includes(ally.id)
        ) {
          this.progress.unlockedAllies.push(ally.id);
          newlyUnlockedAllies.push(ally.name);
        }
      }
      saveProgress(this.progress);
      this.pushStudentProgressMerged(this.currentStage?.id || '');
      if (newlyUnlockedAllies.length > 0) {
        this.showToast(`🎉 通关喜报！免费解锁新客串超英：${newlyUnlockedAllies.join('、')}！`, 4800);
      }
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
  prepareCombatStage(stageCfg, questList, { room = null, gem = null, preferredQuestId = '' } = {}) {
    this.currentStage = stageCfg;
    this.questList = questList;
    this.questIdx = 0;

    releaseSceneImages(document.getElementById('map-bg-layer'));

    document.getElementById('role-select-view')?.classList.add('hidden');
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
        ? `${gem.icon} ${room.title}`
        : `${stageCfg.shortTag} · ${stageCfg.title}`;
    document.getElementById('combat-villain-name').textContent = `👾 ${stageCfg.villainName.toUpperCase()}`;
    document.getElementById('villain-stage-title').textContent = stageCfg.villainName.toUpperCase();
    document.getElementById('mayor-brief-text').textContent = stageCfg.briefText;

    this.setHeroState('rg_idle', 'READY');

    // 自动跳到当前房间/本关第一道未完成题（门禁热身与二周目各自读独立完成集）
    const activeDoneArr = this.inReplayGateMode
      ? Array.from(this.replayGateSolvedIds || [])
      : this.stagePlayMode === 'upgrade'
      ? (this.progress.upgradedCompletedQuests && this.progress.upgradedCompletedQuests[stageCfg.id]) || []
      : this.progress.completedQuests[stageCfg.id] || [];
    const solved = new Set(activeDoneArr);
    const hasPreferred = Boolean(preferredQuestId && this.questList.some((q) => q && q.id === preferredQuestId && !solved.has(q.id)));
    if (hasPreferred) {
      this.questIdx = this.findQuestStartIdxForResume(this.questList, preferredQuestId, solved);
    } else {
      const firstUnsolved = this.questList.findIndex((q) => !solved.has(q.id));
      this.questIdx = firstUnsolved >= 0 ? firstUnsolved : 0;
    }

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
      hanzi_write: '田字格写字',
      word_dictation: '看拼音写词语',
      reading_comprehension: '短文阅读理解',
      picture_writing: '看图写话',
      ise_poem: '古诗朗读',
      story_picture: '看图说话',
      order_cards: '课文排序',
      splice_sentence: '关联句拼装',
      choice_card: '语文知识选择',
      spell_en: '单词拼写',
      speak_sentence_en: '口语造句'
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
    const doneArr = this.inReplayGateMode
      ? Array.from(this.replayGateSolvedIds || [])
      : this.stagePlayMode === 'upgrade'
      ? (this.progress.upgradedCompletedQuests && this.progress.upgradedCompletedQuests[this.currentStage.id]) || []
      : this.progress.completedQuests[this.currentStage.id] || [];
    const solvedSet = new Set(doneArr);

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
    const fullSet = new Set((this.fullStageQuestList || this.questList || []).map((q) => q.id));
    const rawDoneArr = this.inReplayGateMode
      ? Array.from(this.replayGateSolvedIds || [])
      : this.stagePlayMode === 'upgrade'
      ? (this.progress.upgradedCompletedQuests && this.progress.upgradedCompletedQuests[this.currentStage.id]) || []
      : this.progress.completedQuests[this.currentStage.id] || [];
    const doneArr = this.inReplayGateMode ? rawDoneArr : rawDoneArr.filter((id) => fullSet.has(id));
    const doneCount = doneArr.length;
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

  collectMathBatchStartingAt(startIdx) {
    const first = this.questList[startIdx];
    if (!first || first._engine !== 'math_pad') return [];
    let maxCap = getMathQuestBatchLimit(first);
    if (maxCap <= 1) return [];
    const batch = [first];
    for (let i = startIdx + 1; i < this.questList.length && batch.length < maxCap; i++) {
      const next = this.questList[i];
      if (!next || next._engine !== 'math_pad') break;
      const nextCap = getMathQuestBatchLimit(next);
      if (nextCap <= 1) break;
      // 若后续题容量更小（如从纯口算3题遇上带图应用题2题），收紧整组容量防止卡片挤爆
      const newCap = Math.min(maxCap, nextCap);
      if (batch.length >= newCap) break;
      maxCap = newCap;
      batch.push(next);
    }
    return batch.length >= 2 ? batch : [];
  }

  loadCurrentQuest() {
    // 隐形时间线：若上一题停留 >=5 秒且尚未答对就被切走，静默记录一次 skip
    if (this.lastActiveQuestRef && !this.lastActiveQuestSolved && this.questStartTs > 0) {
      const staySec = Math.round((Date.now() - this.questStartTs) / 1000);
      if (staySec >= 5) {
        recordQuestTimelineEvent(this.analytics, {
          stage: this.currentStage,
          quest: this.lastActiveQuestRef,
          type: 'skip',
          elapsedSec: staySec,
          detail: `停留 ${staySec}s 后切走`
        });
      }
    }

    this.wrongStreak = 0;
    this.questWrongStreaks = {};
    this.currentMathBatch = [];
    this.lastWrongDetail = '';
    this.questStartTs = Date.now();
    this.questFirstInputCaptured = false;
    this.hideFeedback();
    this.hideHintBox();
    this.hideRevealAnswerBox();
    this.hideRoxyBubble();
    this.roxyQuestMissCount = 0;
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
    if (!q || !this.currentStage) {
      this.studyTutor?.setVisible(false);
      this.lastActiveQuestRef = null;
      return;
    }

    const solvedSet = new Set(
      this.stagePlayMode === 'upgrade'
        ? (this.progress.upgradedCompletedQuests && this.progress.upgradedCompletedQuests[this.currentStage.id]) || []
        : this.progress.completedQuests[this.currentStage.id] || []
    );
    if (this.activeDungeonRoom && !this.inReplayGateMode && !this.inRoomRetestMode && !this.activeRoomWasCleared) {
      this.saveResumePoint({
        stageId: this.currentStage.id,
        roomKey: this.activeDungeonRoom.key,
        questId: q.id,
        mode: this.stagePlayMode
      });
    }
    this.lastActiveQuestRef = q;
    this.lastActiveQuestSolved = solvedSet.has(q.id);
    recordQuestTimelineEvent(this.analytics, {
      stage: this.currentStage,
      quest: q,
      type: 'enter',
      elapsedSec: 0,
      detail: '进入题目'
    });
    const stdAns = formatStandardAnswer(q);
    const qRec = this.analytics?.quests?.[q.id];
    this.studyTutor?.setContext({
      stage: this.currentStage,
      quest: q,
      standardAnswer: `${stdAns.shortAnswer || ''} ${stdAns.explanation || ''}`.trim(),
      wrongHistory: qRec?.wrongHistory || []
    });
    this.studyTutor?.setVisible(true);
    const batch = this.collectMathBatchStartingAt(this.questIdx);
    const footerEl = document.getElementById('hud-submit-footer');
    const footerTipEl = document.getElementById('submit-footer-tip');

    if (batch.length >= 2) {
      this.currentMathBatch = batch;
      document.getElementById('quest-progress-label').textContent = `${this.questIdx + 1}–${this.questIdx + batch.length} / ${this.questList.length}`;
      document.getElementById('quest-type-label').textContent = `连续 ${batch.length} 题`;
      if (footerEl) footerEl.classList.add('hidden');
      if (footerTipEl) footerTipEl.textContent = '';

      const scratchBtn = document.getElementById('btn-toggle-scratchpad');
      if (scratchBtn) scratchBtn.classList.add('hidden');
      this.mathPadEngine.toggleScratchpad(false);
      if (this.subNavBar) this.subNavBar.classList.add('hidden');

      this.mathPadEngine.loadBatch(batch, {
        solvedIds: solvedSet,
        onItemSolve: (solvedQ, meta = {}) => {
          const elapsedSec = this.questStartTs ? Math.round((Date.now() - this.questStartTs) / 1000) : 0;
          const assistedByTutor = Boolean(this.studyTutor?.hasAcademicAssistForCurrentQuest());
          this.questStartTs = Date.now();
          this.touchStudentAnswerSession(this.currentStage?.id || '');
          recordQuestEvent(this.analytics, {
            stage: this.currentStage,
            quest: solvedQ,
            eventType: 'solve',
            durationSec: elapsedSec,
            assistedByTutor
          });
          const wc = Number(meta.wrongCount || 0);
          if (this.inRoomRetestMode && solvedQ._origQuestId) {
            this.markQuestSolved(solvedQ._origQuestId);
            this.recordStagePerfFlag(this.currentStage?.id, solvedQ, { retestPassed: true });
          } else {
            this.markQuestSolved(solvedQ.id);
            this.recordStagePerfFlag(this.currentStage?.id, solvedQ, { solved: true, wrongCountOverride: wc });
          }
          this.scheduleStudentProgressPush(this.currentStage?.id || '');
          this.updateCombatMeters();
          this.renderSubjectTabs();
        },
        onItemTwoStrikes: (lockedQ) => {
          if (this.inRoomRetestMode) {
            if (lockedQ._origQuestId) this.markQuestSolved(lockedQ._origQuestId);
            this.recordStagePerfFlag(this.currentStage?.id, lockedQ, { retestPassed: false });
          } else {
            this.roomLockedIds.add(lockedQ.id);
            this.recordStagePerfFlag(this.currentStage?.id, lockedQ, { needsRetest: true, wrongCountOverride: 2 });
            this.enqueueRetestQuest(lockedQ, 'batch_two_strikes');
          }
        },
        onBatchComplete: (solvedList, summary) => {
          if (this.isAnimatingAttack) return;
          this.handleBatchSuccess(solvedList, summary);
        },
        onItemMistake: (mistakeRes) => {
          this.handleAutoMistake(mistakeRes);
        },
        onActiveItemChange: (activeQ, bIdx, meta = {}) => {
          const std = formatStandardAnswer(activeQ);
          this.studyTutor?.updateActiveSubQuest({
            quest: activeQ,
            standardAnswer: `${std.shortAnswer || ''} ${std.explanation || ''}`.trim(),
            subContextText: `本页第 ${bIdx + 1} 题：${activeQ.expression || activeQ.storyPrompt || activeQ.promptCn || activeQ.title || ''}`.slice(0, 120),
            anchorSelector: meta.anchorSelector || `.math-batch-card[data-b-card="${bIdx}"]`
          });
        },
        onAfterRender: () => {
          this.studyTutor?.reapplyDomHighlights();
        }
      });

      this.startIdleCheerTimer(q.id);
      return;
    }

    const solvedBadge = solvedSet.has(q.id) ? ' ✓' : '';
    document.getElementById('quest-progress-label').textContent = `${this.questIdx + 1} / ${this.questList.length}${solvedBadge}`;
    document.getElementById('quest-type-label').textContent = this.getFriendlyQuestLabel(q);
    if (footerEl) {
      footerEl.classList.toggle('hidden', !this.inReplayGateMode);
    }
    if (footerTipEl) {
      footerTipEl.textContent = this.inReplayGateMode
        ? '🔑 自主破关热身中：全部独立答对解锁升级版！'
        : '';
    }

    // 用户已为孩子准备实体草稿本：全局隐藏页面内草稿纸开关并确保收起
    const scratchBtn = document.getElementById('btn-toggle-scratchpad');
    if (scratchBtn) scratchBtn.classList.add('hidden');
    this.mathPadEngine.toggleScratchpad(false);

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

  startIdleCheerTimer(_questId) {
    this.clearIdleCheerTimer();
    return;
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
    this.roxyQuestMissCount = Number(this.roxyQuestMissCount || 0) + 1;
    // 安静专注模式：第 1 次答错安静留给页面自带文字与木鱼音；仅同一题连续答错 ≥ 2 次且距上次提醒 > 25 秒才轻轻鼓励一次
    if (this.roxyQuestMissCount < 2) return;
    const now = Date.now();
    if (now - this.lastRoxyRemindTs < 25000) return;
    const pick = ROXY_THINK_LINES[this.roxyThinkIdx % ROXY_THINK_LINES.length];
    this.roxyThinkIdx += 1;
    this.showRoxyBubble(pick.text, pick.audio, true);
  }

  async handleAutoMistake(result) {
    if (this.isAnimatingAttack || !result) return;
    playSfx(ASSET_PATHS.sfx.bounce, this.settings.sfxEnabled);
    this.showFeedback(false, `⚠️ ${result.message}`);
    const isBatchItem = result.batchWrongCount !== undefined;
    await this.recordWrongAttempt(result.wrongAnswer || result.message, result.questObj || this.currentQuest(), true, {
      skipSingleTwoStrikeModal: isBatchItem
    });
  }

  recordStagePerfFlag(stageId, quest, flags = {}) {
    if (!stageId || !quest || !isStrictAntiGuessQuest(quest)) return;
    if (this.inReplayGateMode || this.stagePlayMode === 'upgrade') return;
    const origId = quest._origQuestId || quest.id;
    if (!origId) return;
    if (!this.stagePerfStats[stageId]) this.stagePerfStats[stageId] = {};
    const cur = this.stagePerfStats[stageId][origId] || {
      firstTryClean: false,
      wrongCount: 0,
      dadRevealed: false,
      needsRetest: false,
      retestPassed: false
    };
    if (flags.wrongInc) cur.wrongCount += Number(flags.wrongInc);
    if (typeof flags.wrongCountOverride === 'number') cur.wrongCount = Math.max(cur.wrongCount, flags.wrongCountOverride);
    if (flags.dadRevealed) {
      cur.dadRevealed = true;
      cur.needsRetest = true;
    }
    if (flags.needsRetest) cur.needsRetest = true;
    if (typeof flags.retestPassed === 'boolean') cur.retestPassed = flags.retestPassed;
    if (flags.solved && !quest._isRetestVariant) {
      cur.firstTryClean = cur.wrongCount === 0 && !cur.dadRevealed;
    }
    this.stagePerfStats[stageId][origId] = cur;
  }

  enqueueRetestQuest(quest, reason = 'two_strikes', wrongWords = []) {
    if (!quest || !isStrictAntiGuessQuest(quest) || this.inRoomRetestMode || this.inReplayGateMode) return;
    const origId = quest._origQuestId || quest.id;
    if (!origId) return;
    if (this.roomRetestQueue.some((it) => (it.quest._origQuestId || it.quest.id) === origId)) return;
    this.roomRetestQueue.push({ quest, reason, wrongWords });
  }

  showRetestBanner(curNum = 1, totalNum = 1) {
    let el = document.getElementById('retest-revenge-banner');
    if (!el) {
      el = document.createElement('div');
      el.id = 'retest-revenge-banner';
      el.className = 'retest-revenge-banner';
      document.body.appendChild(el);
    }
    el.textContent = `🔥 错题变身复仇战（换数重考 ${curNum}/${totalNum}）· 一次独立做对补放双眼激光眼！`;
    el.classList.remove('hidden');
  }

  hideRetestBanner() {
    document.getElementById('retest-revenge-banner')?.classList.add('hidden');
  }

  async playBasicHitAnimation(msg = '✅ 改对啦！') {
    this.showFeedback(true, msg || '✅ 改对啦！下题一次独立做对就能放双眼激光眼哦！');
    playSfx(ASSET_PATHS.sfx.ding, this.settings.sfxEnabled);
    this.triggerVillainHit(false);
    this.spawnComicWord('HIT!');
    await this.sleep(620);
  }

  showTwoStrikeExplainModal(quest, { isRetestFinal = false } = {}) {
    return new Promise((resolve) => {
      document.getElementById('two-strike-explain-overlay')?.remove();
      const std = formatStandardAnswer(quest);
      const wrap = document.createElement('div');
      wrap.id = 'two-strike-explain-overlay';
      wrap.className = 'two-strike-explain-overlay';
      wrap.innerHTML = `
        <div class="two-strike-explain-card">
          <span class="zone-pill gold">${isRetestFinal ? '📝 变式复仇再巩固' : '💡 错满 2 次 · 先听讲解不瞎蒙'}</span>
          <h3>${isRetestFinal ? '这题有点难，已经记进错题本！' : '先看懂思路，房间结束前换数字再战！'}</h3>
          <div class="two-strike-ans-box">标准答案：${std.shortAnswer}</div>
          <div class="two-strike-exp-box">${std.explanation || '仔细核对关键数字和运算顺序，房末换数字一定能独立拿下！'}</div>
          <button type="button" id="btn-two-strike-next" class="tool-btn primary-fire-btn" style="min-height:48px;font-size:1.05rem;">
            ${isRetestFinal ? '记下思路，继续 ▶' : '✅ 看懂啦！下一题（房末换数复仇）▶'}
          </button>
        </div>
      `;
      document.body.appendChild(wrap);
      document.getElementById('btn-two-strike-next')?.addEventListener('click', () => {
        wrap.remove();
        resolve();
      });
    });
  }

  async handleTwoStrikeLock(quest) {
    if (!quest || this.isAnimatingAttack) return;
    this.isAnimatingAttack = true;
    try {
      if (this.inRoomRetestMode) {
        if (quest._origQuestId) this.markQuestSolved(quest._origQuestId);
        this.recordStagePerfFlag(this.currentStage?.id, quest, { retestPassed: false });
        await this.showTwoStrikeExplainModal(quest, { isRetestFinal: true });
        this.roomLockedIds.add(quest.id);
        await this.advanceRoomAfterStep();
      } else {
        this.roomLockedIds.add(quest.id);
        this.recordStagePerfFlag(this.currentStage?.id, quest, { needsRetest: true, wrongCountOverride: 2 });
        this.enqueueRetestQuest(quest, 'two_strikes');
        await this.showTwoStrikeExplainModal(quest, { isRetestFinal: false });
        await this.advanceRoomAfterStep();
      }
    } finally {
      this.isAnimatingAttack = false;
    }
  }

  async advanceRoomAfterStep() {
    if (!this.currentStage) return;
    const sId = this.currentStage.id;
    const doneArr = this.progress.completedQuests[sId] || [];
    const doneSet = new Set(doneArr);

    if (this.inRoomRetestMode) {
      const nextRetest = this.questList.findIndex((it, idx) => idx > this.questIdx && !this.roomLockedIds.has(it.id) && !doneSet.has(it._origQuestId || it.id));
      if (nextRetest >= 0) {
        this.questIdx = nextRetest;
        this.showRetestBanner(nextRetest + 1, this.questList.length);
        this.loadCurrentQuest();
        return;
      }
      this.inRoomRetestMode = false;
      this.roomRetestQueue = [];
      this.roomLockedIds = new Set();
      this.hideRetestBanner();
      const unlockedGear = !this.activeRoomWasCleared && this.activeDungeonRoom ? this.activeDungeonRoom.gear : null;
      if (!this.activeRoomWasCleared && this.currentStage) {
        this.saveResumePoint({ stageId: this.currentStage.id, roomKey: '', questId: '', mode: this.stagePlayMode });
      }
      this.activeDungeonRoom = null;
      this.activeRoomWasCleared = false;
      document.getElementById('combat-view')?.classList.add('hidden');
      this.dungeonMap.open(this.currentStage, this.fullStageQuestList, {
        newlyUnlockedGear: unlockedGear,
        isUpgradeMode: this.stagePlayMode === 'upgrade',
        upgradeMeta: this.currentUpgradeBank
      });
      this.showToast('🔥 房末变式复仇战结束！返回迷宫领取神装吧！', 3400);
      return;
    }

    const isItemDoneOrLocked = (it) => doneSet.has(it.id) || this.roomLockedIds.has(it.id);
    const nextIdx = this.questList.findIndex((it, idx) => idx > this.questIdx && !isItemDoneOrLocked(it));
    const earlierIdx = this.questList.findIndex((it) => !isItemDoneOrLocked(it));
    if (nextIdx >= 0) {
      this.questIdx = nextIdx;
      this.loadCurrentQuest();
      return;
    }
    if (earlierIdx >= 0) {
      this.questIdx = earlierIdx;
      this.loadCurrentQuest();
      return;
    }

    // 本房间普通题已全部走完！若有待复仇错题 → 自动触发「🔥 同考点换数变式复仇战」
    if (this.roomRetestQueue.length > 0) {
      const variants = this.roomRetestQueue.map((entry, idx) =>
        buildRetestVariantQuest(entry.quest, { wrongWords: entry.wrongWords, seed: Date.now() + idx * 31 })
      );
      this.inRoomRetestMode = true;
      this.roomLockedIds = new Set();
      this.questList = variants;
      this.questIdx = 0;
      this.showRetestBanner(1, variants.length);
      this.showToast(`🔥 房末复仇战！${variants.length} 道错题换数字变身重战，独立做对补放激光眼！`, 4000);
      this.loadCurrentQuest();
      return;
    }

    const unlockedGear = !this.activeRoomWasCleared && this.activeDungeonRoom ? this.activeDungeonRoom.gear : null;
    if (!this.activeRoomWasCleared && this.currentStage) {
      this.saveResumePoint({ stageId: this.currentStage.id, roomKey: '', questId: '', mode: this.stagePlayMode });
    }
    this.activeDungeonRoom = null;
    this.activeRoomWasCleared = false;
    document.getElementById('combat-view')?.classList.add('hidden');
    this.dungeonMap.open(this.currentStage, this.fullStageQuestList, {
      newlyUnlockedGear: unlockedGear,
      isUpgradeMode: this.stagePlayMode === 'upgrade',
      upgradeMeta: this.currentUpgradeBank
    });
  }

  updateEggyBlindboxBadge() {
    const el = document.getElementById('eggy-unlock-count');
    if (!el) return;
    const unlocked = getUnlockedEggySkins(this.progress);
    el.textContent = `${unlocked.length}/6`;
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

  async recordWrongAttempt(wrongDetail, questOverride = null, speakRoxyReminder = true, opts = {}) {
    const q = questOverride || this.currentQuest();
    const qKey = q && q.id ? q.id : '__default__';
    this.questWrongStreaks[qKey] = (this.questWrongStreaks[qKey] || 0) + 1;
    const streak = this.questWrongStreaks[qKey];
    this.wrongStreak = streak;
    this.correctCombo = 0;
    this.lastWrongDetail = wrongDetail || '';
    this.setHeroState('rg_idle', 'THINK AGAIN!');

    const elapsedSec = this.questStartTs ? Math.round((Date.now() - this.questStartTs) / 1000) : 0;
    if (q) {
      this.questStartTs = Date.now();
      this.touchStudentAnswerSession(this.currentStage?.id || '');
      recordQuestEvent(this.analytics, {
        stage: this.currentStage,
        quest: q,
        eventType: 'wrong',
        wrongAnswer: this.lastWrongDetail,
        durationSec: elapsedSec
      });
      this.activityTracker?.logAction({
        act: 'quest_wrong',
        cat: 'study',
        text: `答错【${this.currentStage?.shortTag || ''}·${this.getFriendlyQuestLabel(q)}】（第${streak}次）`
      });
      if (!opts.skipSingleTwoStrikeModal && isStrictAntiGuessQuest(q) && !this.inReplayGateMode && this.stagePlayMode !== 'upgrade') {
        this.recordStagePerfFlag(this.currentStage?.id, q, { wrongInc: 1 });
      }
    }
    this.studyTutor?.notifyWrongAttempt(this.lastWrongDetail);

    if (speakRoxyReminder) {
      this.remindRoxyThinkAgain();
    }

    // v47：严格客观题（数/英/语文客观题/听写/阅读填空）最多试错 2 次，第 2 次立刻停止试错、讲解并收进房末换数复仇
    if (
      !opts.skipSingleTwoStrikeModal &&
      q &&
      q.type !== 'en_reading' &&
      isStrictAntiGuessQuest(q) &&
      !this.inReplayGateMode &&
      this.stagePlayMode !== 'upgrade' &&
      streak >= 2
    ) {
      await this.handleTwoStrikeLock(q);
      return;
    }

    // 开放宽松题与门禁热身维持原启发/提示逻辑
    if (streak === 3) {
      if (q && !this.inReplayGateMode) {
        recordQuestEvent(this.analytics, { stage: this.currentStage, quest: q, eventType: 'hint' });
        this.activityTracker?.logAction({
          act: 'quest_hint',
          cat: 'study',
          text: `触发启发提示【${this.currentStage?.shortTag || ''}·${this.getFriendlyQuestLabel(q)}】`
        });
      }
      await this.triggerHeuristicHint(q);
    } else if (streak >= 5) {
      if (this.inReplayGateMode) {
        this.showToast('🔑 自主破关热身不能直接看答案哦！试试打开思维脚手架再想一想，或请家长输密码同意！', 3800);
        return;
      }
      if (q) {
        recordQuestEvent(this.analytics, { stage: this.currentStage, quest: q, eventType: 'reveal' });
        this.activityTracker?.logAction({
          act: 'quest_reveal',
          cat: 'study',
          text: `查看解题讲解【${this.currentStage?.shortTag || ''}·${this.getFriendlyQuestLabel(q)}】`
        });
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
    await this.fx.fireDualEyeLaser(heroArt, villainArt, 1050, null, this.currentStage?.id || 'stage1');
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
      if (this.currentMathBatch && this.currentMathBatch.length >= 2) {
        result = this.mathPadEngine.validateBatch();
      } else {
        result = this.mathPadEngine.validate();
      }
    } else if (q._engine === 'hanzi') {
      result = this.hanziEngine.validate();
    } else if (q._engine === 'chinese') {
      result = this.chineseEngine.validate();
    } else if (q._engine === 'english') {
      result = this.englishEngine.validate();
    }

    if (result.ok) {
      if (result.isBatch) {
        await this.handleBatchSuccess(result.solvedQuests || this.currentMathBatch);
      } else {
        await this.handleQuestSuccess(Boolean(result.isPoemIce), result.message);
      }
    } else {
      playSfx(ASSET_PATHS.sfx.bounce, this.settings.sfxEnabled);
      this.showFeedback(false, `⚠️ ${result.message}`);
      await this.recordWrongAttempt(result.wrongAnswer || result.message, result.questObj || q, true);
    }
  }

  markQuestSolved(questId) {
    if (!this.currentStage) return false;
    const sId = this.currentStage.id;
    if (this.inReplayGateMode) {
      if (!this.replayGateSolvedIds) this.replayGateSolvedIds = new Set();
      this.replayGateSolvedIds.add(questId);
      return true;
    }
    if (this.stagePlayMode === 'upgrade') {
      if (!this.progress.upgradedCompletedQuests) this.progress.upgradedCompletedQuests = {};
      if (!this.progress.upgradedCompletedQuests[sId]) {
        this.progress.upgradedCompletedQuests[sId] = [];
      }
      const uList = this.progress.upgradedCompletedQuests[sId];
      let added = false;
      if (!uList.includes(questId)) {
        uList.push(questId);
        this.progress.energy = (this.progress.energy || 0) + 50; // 二周目双倍太阳能！
        added = true;
      }
      saveProgress(this.progress);
      return added;
    }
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

    saveProgress(this.progress);
    return newlyAdded;
  }

  /**
   * 数学多题同页整组通关：一次性播放 1 次超爽双眼激光眼连射动画，再翻到下一组！
   */
  async handleBatchSuccess(solvedList = [], summary = null) {
    if (this.isAnimatingAttack || !this.currentStage) return;
    const sum = summary || {
      total: solvedList.length,
      solvedCount: solvedList.length,
      firstTryCleanCount: solvedList.length,
      wrongOnceCount: 0,
      lockedCount: 0,
      lockedQuests: []
    };
    const count = Math.max(1, sum.solvedCount || solvedList.length || 1);
    const hasLocked = sum.lockedCount > 0;
    const allCleanFirstTry = !hasLocked && sum.wrongOnceCount === 0;
    this.isAnimatingAttack = true;
    this.clearIdleCheerTimer();
    this.hideRoxyBubble();

    try {
      for (const sq of solvedList) {
        const isLocked = (sum.lockedQuests || []).some((lq) => lq.id === sq.id);
        if (!isLocked) this.markQuestSolved(sq._origQuestId || sq.id);
      }
      if (allCleanFirstTry) {
        this.correctCombo += count;
        this.battleCharge += count;
      } else {
        this.correctCombo = 0;
      }
      this.scheduleStudentProgressPush(this.currentStage?.id || '');
      this.renderSubjectTabs();
      this.updateCombatMeters();

      const hudPanel = document.getElementById('floating-hud-panel');
      if (hasLocked) {
        this.showFeedback(true, `本组完成：答对 ${sum.solvedCount} 题，${sum.lockedCount} 题已收进房末换数复仇！继续加油！`);
        await this.sleep(820);
      } else if (!allCleanFirstTry) {
        await this.playBasicHitAnimation(`✅ 本组 ${sum.solvedCount} 题全部改对！下次一次全对放双眼激光眼哦！`);
      } else {
        this.showFeedback(true, `⚡ 一次全对 ${count} 道数学题！超级激光眼连射轰击反派！太阳能 +${count * 25}！`);
        this.setStageFocusMode(false);
        hudPanel?.classList.add('combat-ducked');

        const heroActor = document.getElementById('rg-stage-actor');
        const heroArt = document.getElementById('rg-state-art');
        const villainArt = document.getElementById('villain-state-art');
        heroActor?.classList.remove('rg-action-patrol', 'rg-action-loop-cheer', 'rg-action-swoop-laser');
        void heroActor?.offsetWidth;
        heroActor?.classList.add('rg-action-swoop-laser');

        const equippedWeapon = getWeaponById(this.progress.equippedWeapon || 'red_heat');
        this.setHeroState('rg_laser', `${count}x ${equippedWeapon.enName}!!`);
        playSfx(ASSET_PATHS.sfx.laser, this.settings.sfxEnabled);

        const laserPromise = this.fx.fireDualEyeLaser(heroArt, villainArt, 1650, equippedWeapon, this.currentStage?.id || 'stage1');
        await this.sleep(160);
        this.triggerStageShake();
        this.triggerVillainHit(true);
        this.spawnComicWord(`${count}x BLAST!!`);

        await this.sleep(640);
        this.triggerStageShake();
        playSfx(ASSET_PATHS.sfx.laser, this.settings.sfxEnabled);
        this.spawnComicWord(`${count}x MEGA ZAP!`);

        await laserPromise;
        heroActor?.classList.remove('rg-action-swoop-laser');

        this.setHeroState('rg_flying', `${count}x COMBO FLY!!`);
        playSfx(ASSET_PATHS.sfx.ding, this.settings.sfxEnabled);
        const voicePick = count >= 3 ? ASSET_PATHS.voices.rgCombo3 : ASSET_PATHS.voices.rgCorrect1;
        playVoice(voicePick, `Awesome! ${count} math quests cleared in a row!`, 'en-US', this.settings.sfxEnabled);

        if (heroActor) {
          heroActor.classList.remove('rg-action-loop-cheer', 'rg-action-patrol');
          void heroActor.offsetWidth;
          heroActor.classList.add('rg-action-loop-cheer');
          this.fx.burstSparks(window.innerWidth * 0.25, window.innerHeight * 0.24, 34);
          await this.sleep(1150);
          heroActor.classList.remove('rg-action-loop-cheer');
        } else {
          await this.sleep(720);
        }
      }

      hudPanel?.classList.remove('combat-ducked');
      const sId = this.currentStage.id;
      const doneArr = this.progress.completedQuests[sId] || [];
      const doneSet = new Set(doneArr);
      const batchSpan = this.currentMathBatch.length || sum.total || count;
      const isDoneOrLocked = (it) => doneSet.has(it.id) || this.roomLockedIds.has(it.id);

      if (this.activeDungeonRoom) {
        const jumpStart = this.questIdx + batchSpan;
        const nextAfter = this.questList.findIndex((item, idx) => idx >= jumpStart && !isDoneOrLocked(item));
        const anyEarlier = this.questList.findIndex((item) => !isDoneOrLocked(item));
        if (!this.activeRoomWasCleared && nextAfter >= 0) {
          this.questIdx = nextAfter;
          this.loadCurrentQuest();
          return;
        }
        if (!this.activeRoomWasCleared && anyEarlier >= 0) {
          this.questIdx = anyEarlier;
          this.loadCurrentQuest();
          return;
        }
        if (this.activeRoomWasCleared && jumpStart < this.questList.length) {
          this.questIdx = jumpStart;
          this.loadCurrentQuest();
          return;
        }
        if (this.roomRetestQueue.length > 0 && !this.inRoomRetestMode) {
          this.isAnimatingAttack = false;
          await this.advanceRoomAfterStep();
          return;
        }
        const roomAllSolved = this.activeDungeonRoom.quests.every((rq) => doneSet.has(rq.id));
        const unlockedGear = roomAllSolved && !this.activeRoomWasCleared ? this.activeDungeonRoom.gear : null;
        if (!this.activeRoomWasCleared && this.currentStage) {
          this.saveResumePoint({ stageId: this.currentStage.id, roomKey: '', questId: '', mode: this.stagePlayMode });
        }
        this.activeDungeonRoom = null;
        this.activeRoomWasCleared = false;
        this.currentMathBatch = [];
        document.getElementById('combat-view')?.classList.add('hidden');
        this.dungeonMap.open(this.currentStage, this.fullStageQuestList, {
          newlyUnlockedGear: unlockedGear,
          isUpgradeMode: this.stagePlayMode === 'upgrade',
          upgradeMeta: this.currentUpgradeBank
        });
        return;
      }

      const fullSet = new Set((this.fullStageQuestList || this.questList).map((q) => q.id));
      const validDone = doneArr.filter((id) => fullSet.has(id));
      if (validDone.length >= fullSet.size) {
        const rooms = buildDungeonRooms(this.currentStage, this.fullStageQuestList || this.questList);
        const gears = computeEarnedGears(rooms, doneArr);
        await this.launchFullGearBossBattle(gears);
        return;
      }
      this.setHeroState('rg_idle', 'READY');
      this.setStageFocusMode(true);
    } finally {
      this.isAnimatingAttack = false;
    }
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

      const rewardPerQ = this.stagePlayMode === 'upgrade' ? 50 : this.inReplayGateMode ? 0 : 25;
      const assistedByTutor = Boolean(this.studyTutor?.hasAcademicAssistForCurrentQuest());
      const qWrongStreak = this.questWrongStreaks[q.id] || 0;
      const strictObj = isStrictAntiGuessQuest(q);
      const isSecondTryBasic = strictObj && !this.inReplayGateMode && qWrongStreak === 1 && !assistedByTutor;
      const isRetestCleanWin = Boolean(q._isRetestVariant && qWrongStreak === 0 && !assistedByTutor);
      const tutorPersonaName = this.studyTutor?.getPersona?.()?.displayName || '爸爸';
      if (!this.inReplayGateMode) {
        this.touchStudentAnswerSession(this.currentStage?.id || '');
        recordQuestEvent(this.analytics, {
          stage: this.currentStage,
          quest: q,
          eventType: 'solve',
          durationSec: elapsedSec,
          assistedByTutor
        });
        this.activityTracker?.logAction({
          act: 'quest_solve',
          cat: 'study',
          text: `答对【${this.currentStage?.shortTag || ''}·${this.getFriendlyQuestLabel(q)}】（${assistedByTutor ? '爸爸助攻' : '独立金星'}${elapsedSec > 0 ? `，${elapsedSec}秒` : ''}）`,
          dur: elapsedSec
        });
        if (q._isRetestVariant) {
          this.recordStagePerfFlag(this.currentStage?.id, q, { retestPassed: true });
        } else {
          this.recordStagePerfFlag(this.currentStage?.id, q, { solved: true, wrongCountOverride: qWrongStreak });
        }
      }

      this.markQuestSolved(q._origQuestId || q.id);
      if (!this.inReplayGateMode) {
        this.scheduleStudentProgressPush(this.currentStage?.id || '');
      }
      this.renderSubjectTabs();
      const hudPanel = document.getElementById('floating-hud-panel');
      if (isSecondTryBasic) {
        this.correctCombo = 0;
        await this.playBasicHitAnimation(`✅ 改对啦！下题一次独立做对就能放双眼激光眼！太阳能 +${rewardPerQ}！`);
        if (this.activeDungeonRoom || this.inRoomRetestMode) {
          this.isAnimatingAttack = false;
          await this.advanceRoomAfterStep();
          return;
        }
      } else {
        const honorBanner = isRetestCleanWin
          ? `🔥 变式复仇成功！换数字也难不倒你，补放双眼激光眼！`
          : assistedByTutor
          ? `🤝 ${tutorPersonaName}助攻通关！一起把难题拿下真棒！太阳能 +${rewardPerQ}！`
          : `⭐ 独立金星！靠自己想出来太棒了！太阳能 +${rewardPerQ}！`;
        this.showFeedback(
          true,
          customMsg ||
            (this.inReplayGateMode
              ? `🔑 门禁热身突破！进度 ${this.replayGateSolvedIds.size} / ${this.questList.length}`
              : honorBanner)
        );
      }

      if (!isSecondTryBasic) {
        // 1. 题目一次独立完成（或语文开放题）：播放完整双眼激光眼大片！
        this.setStageFocusMode(false);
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

      const laserPromise = this.fx.fireDualEyeLaser(heroArt, villainArt, 1600, equippedWeapon, this.currentStage?.id || 'stage1');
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
      }

      // 4. 门禁热身 / 房末复仇 / 迷宫房间破关分流
      const sId = this.currentStage.id;
      if (this.inRoomRetestMode) {
        hudPanel?.classList.remove('combat-ducked');
        this.isAnimatingAttack = false;
        await this.advanceRoomAfterStep();
        return;
      }
      if (this.inReplayGateMode) {
        const allGateCleared = this.questList.every((gq) => this.replayGateSolvedIds.has(gq.id));
        if (allGateCleared) {
          const stCfg = this.currentStage;
          const upBank = this.currentUpgradeBank;
          this.inReplayGateMode = false;
          this.replayGateSolvedIds = new Set();
          hudPanel?.classList.remove('combat-ducked');
          document.getElementById('combat-view')?.classList.add('hidden');
          this.fx.burstSparks(window.innerWidth * 0.5, window.innerHeight * 0.35, 48);
          playSfx(ASSET_PATHS.sfx.ding, this.settings.sfxEnabled);
          this.showToast('🎉 自主破关成功！正式晋升【👑 总指挥官升级版】！', 4200);
          this.startUpgradeStage(stCfg, upBank);
          return;
        }
        hudPanel?.classList.remove('combat-ducked');
        const nextGateIdx = this.questList.findIndex((item) => !this.replayGateSolvedIds.has(item.id));
        if (nextGateIdx >= 0) {
          this.questIdx = nextGateIdx;
          this.loadCurrentQuest();
        }
        return;
      }

      const doneArr =
        this.stagePlayMode === 'upgrade'
          ? (this.progress.upgradedCompletedQuests && this.progress.upgradedCompletedQuests[sId]) || []
          : this.progress.completedQuests[sId] || [];
      const doneSet = new Set(doneArr);
      const trigMode = this.settings.minigameTrigger || 'mid_and_boss';
      const chargeTarget = trigMode === 'every_3' ? 3 : 5;

      if (this.activeDungeonRoom) {
        const roomAllHandled = this.activeDungeonRoom.quests.every((rq) => doneSet.has(rq.id) || this.roomLockedIds.has(rq.id));
        const justClearedNow = roomAllHandled && !this.activeRoomWasCleared;
        const finishedReplayLast = this.activeRoomWasCleared && this.questIdx >= this.questList.length - 1;
        if (justClearedNow || finishedReplayLast) {
          hudPanel?.classList.remove('combat-ducked');
          if (!this.activeRoomWasCleared && this.roomRetestQueue.length > 0) {
            this.isAnimatingAttack = false;
            await this.advanceRoomAfterStep();
            return;
          }
          const unlockedGear = justClearedNow && this.roomLockedIds.size === 0 ? this.activeDungeonRoom.gear : null;
          if (justClearedNow && this.currentStage) {
            this.saveResumePoint({ stageId: this.currentStage.id, roomKey: '', questId: '', mode: this.stagePlayMode });
          }

          // 第三单元最后一题刚完成时，立刻弹出跨界短片动画引导进入《小鸟世界》！
          const stageAllDoneNow =
            this.currentStage?.id === 'stage3' &&
            (this.fullStageQuestList || []).length > 0 &&
            (this.fullStageQuestList || []).every((fq) => doneSet.has(fq.id));
          const teaserAlreadySeen = Boolean(this.progress?.holidayGiftClaimed?.stage3_bird_teaser_seen);

          const openDungeonNow = () => {
            this.activeDungeonRoom = null;
            this.activeRoomWasCleared = false;
            document.getElementById('combat-view')?.classList.add('hidden');
            this.dungeonMap.open(this.currentStage, this.fullStageQuestList, {
              newlyUnlockedGear: unlockedGear,
              isUpgradeMode: this.stagePlayMode === 'upgrade',
              upgradeMeta: this.currentUpgradeBank
            });
            if (!justClearedNow) {
              this.showToast('✅ 本房间复刷练习完成！可选择其他迷宫房间或开启满装 Boss 决战！');
            }
          };

          if (stageAllDoneNow && !teaserAlreadySeen) {
            this.openBirdPortalTeaserModal({ onLater: openDungeonNow });
            return;
          }
          openDungeonNow();
          return;
        }
      } else {
        const fullSet = new Set((this.fullStageQuestList || this.questList).map((x) => x.id));
        const validDone = doneArr.filter((id) => fullSet.has(id));
        if (validDone.length >= fullSet.size) {
          const rooms = buildDungeonRooms(this.currentStage, this.fullStageQuestList || this.questList, {
            isUpgradeMode: this.stagePlayMode === 'upgrade'
          });
          const gears = computeEarnedGears(rooms, doneArr);
          hudPanel?.classList.remove('combat-ducked');
          if (this.currentStage?.id === 'stage3' && !this.progress?.holidayGiftClaimed?.stage3_bird_teaser_seen) {
            this.openBirdPortalTeaserModal({
              onLater: () => this.launchFullGearBossBattle(gears)
            });
            return;
          }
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
    const isUp = this.stagePlayMode === 'upgrade';
    const upGemName = this.currentUpgradeBank?.gemUpgradeName || `皇冠${gem.nameCn}`;
    const artSlot = document.getElementById('victory-hero-art');
    if (artSlot) {
      artSlot.innerHTML = `
        <div class="victory-duo-wrap">
          <img src="assets/img/hero_haley_idle.webp?mv=m1" alt="Super Haley" class="victory-haley-img" />
          <div class="victory-gem-burst" style="background:${gem.grad};box-shadow:0 0 36px ${gem.glow};">${isUp ? '👑' : ''}${gem.icon}</div>
          <img src="assets/img/rg_idle.webp" alt="Rocket Girl" class="victory-roxy-img" />
        </div>
      `;
    }
    document.getElementById('victory-zone-title').textContent = isUp
      ? `👑 总指挥官凯旋！夺回【${upGemName}】！`
      : `${gem.icon} 成功夺回【${gem.nameCn}】！`;
    document.getElementById('victory-subtitle').textContent = isUp
      ? `"Supreme victory, Commander Haley!" 你已征服高阶侦探升级版，击败 ${this.currentStage.villainName} 并加冕皇冠徽章！`
      : `"We did it, Haley! You won back the ${gem.nameEn} and saved Metro City with me!" Super Haley 与 Rocket Girl 联手击败 ${this.currentStage.villainName}，宝石已镶嵌进大都会底座！`;
    document.getElementById('victory-total-energy').textContent = String(this.progress.energy || 0);
    document.getElementById('victory-zones-count').textContent = `${clearedCount} / ${CURRICULUM_STAGES.length} 颗宝石`;

    // v47 + v54：结算蛋仔解锁 / 玻璃罩露脸馋人 / Roxy 优异通关许愿池
    const eggySlot = document.getElementById('victory-eggy-slot');
    const stagePerf = this.stagePerfStats[this.currentStage.id] || {};
    const eggyEval = evaluateEggyUnlockForStage(this.currentStage.id, stagePerf, this.progress);
    this.lastEggyEval = eggyEval;
    if (this.victoryPopupTimer) {
      window.clearTimeout(this.victoryPopupTimer);
      this.victoryPopupTimer = null;
    }
    if (eggyEval.unlockedNew || eggyEval.secretUnlockedNew) {
      saveProgress(this.progress);
      this.scheduleStudentProgressPush(this.currentStage.id);
      this.updateEggyBlindboxBadge();
    }

    this.updateEggyBlindboxBadge();
    this.refreshHolidayEggBadges();
    const afterVictoryEgg = this.getActiveEggUnlockStatus();
    if (afterVictoryEgg.unlocked && this.activeHoliday && !this.isParentSandbox && eggySlot) {
      const unlockBanner = document.createElement('div');
      unlockBanner.className = 'victory-mystery-unlock-strip';
      unlockBanner.innerHTML = `
        <div>🎉 <strong>哇！！隐藏的神秘超级彩蛋已经为你解锁啦！</strong></div>
        <button type="button" id="btn-victory-open-mystery-egg" class="tool-btn primary-fire-btn" style="min-height:42px;margin-top:6px;">🎁 立刻揭晓神秘大彩蛋！</button>
      `;
      window.setTimeout(() => {
        if (!eggySlot.querySelector('#btn-victory-open-mystery-egg')) {
          eggySlot.classList.remove('hidden');
          eggySlot.appendChild(unlockBanner);
          unlockBanner.querySelector('#btn-victory-open-mystery-egg')?.addEventListener('click', () => {
            this.openMysteryEggLockModal(afterVictoryEgg);
          });
        }
      }, 60);
    }
    const perfEntries = Object.values(stagePerf);
    const localRate = perfEntries.length > 0
      ? perfEntries.filter((r) => r && r.firstTryClean).length / perfEntries.length
      : 1;
    const isGoodForWish = Boolean(
      eggyEval.unlockedNew ||
      eggyEval.secretUnlockedNew ||
      (eggyEval.totalTracked > 0 && eggyEval.firstTryRate >= 0.75 && eggyEval.unresolvedRetestCount === 0) ||
      isUp ||
      (!eggyEval.eligibleMeta && localRate >= 0.75)
    );
    const displayRatePct = eggyEval.totalTracked > 0
      ? Math.round(eggyEval.firstTryRate * 100)
      : Math.round(localRate * 100);
    const wishStageTitle = this.currentStage.title;
    const openWishNow = () => {
      this.roxyWishModal?.open({
        stageTitle: wishStageTitle,
        gemName: gem.nameCn,
        accuracyPct: displayRatePct
      });
    };

    const popupDelay = window.__QA_INSTANT_VICTORY_POPUP__ ? 120 : 1100;

    if (eggySlot && eggyEval.eligibleMeta) {
      const pct = Math.round(eggyEval.firstTryRate * 100);
      const em = eggyEval.eligibleMeta;
      eggySlot.classList.remove('hidden');
      if (eggyEval.unlockedNew || eggyEval.secretUnlockedNew || eggyEval.reason === 'already_unlocked') {
        const targetSkin = eggyEval.secretUnlockedNew ? 'red' : em.skin;
        const targetName = eggyEval.secretUnlockedNew ? '隐藏款 · 蛋小红' : em.name;
        eggySlot.innerHTML = `
          <div>🎉 ${eggyEval.unlockedNew || eggyEval.secretUnlockedNew ? `新解锁超时空访客【${targetName}】！` : `老朋友【${em.name}】来基地庆功啦！`}${eggyEval.totalTracked > 0 ? `（一次独立正确率 ${pct}%）` : ''}</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:6px;">
            <button type="button" id="btn-victory-open-eggy" class="tool-btn primary-fire-btn" style="min-height:42px;">🥚 召唤 ${em.emoji} ${em.name} 揉捏互动 ▶</button>
            ${isGoodForWish ? `<button type="button" id="btn-victory-open-wish" class="tool-btn" style="min-height:42px;border-color:#ffd54f;color:#ffe082;">🌟 给 Roxy 许个新愿望！</button>` : ''}
          </div>
        `;
        document.getElementById('btn-victory-open-eggy')?.addEventListener('click', () => {
          this.activityTracker?.logAction({
            act: 'eggy_interact',
            cat: 'fun',
            page: 'eggy',
            text: `召唤 ${em.name} 自由揉捏互动`
          });
          this.eggyGuestModal?.open({
            initialSkin: targetSkin,
            isNewUnlock: Boolean(eggyEval.unlockedNew || eggyEval.secretUnlockedNew),
            stageTitle: this.currentStage.title,
            firstTryRate: eggyEval.firstTryRate,
            progress: this.progress
          });
        });
        document.getElementById('btn-victory-open-wish')?.addEventListener('click', openWishNow);
        if (isGoodForWish) {
          this.victoryPopupTimer = window.setTimeout(() => {
            this.victoryPopupTimer = null;
            openWishNow();
          }, popupDelay);
        }
      } else {
        const openTeaseEggy = () => {
          this.activityTracker?.logAction({
            act: 'eggy_interact',
            cat: 'fun',
            page: 'eggy',
            text: `查看玻璃罩里的 ${em.name}（未解锁）`
          });
          this.eggyGuestModal?.open({
            initialSkin: em.skin,
            teaseLocked: true,
            stageTitle: this.currentStage.title,
            firstTryRate: eggyEval.firstTryRate,
            progress: this.progress
          });
        };
        eggySlot.innerHTML = `
          <div>😜 本关一次独立正确率 <strong>${pct}%</strong> · 还差一点到 75%+，【${em.emoji} ${em.name}】躲进玻璃罩露脸馋馋你！</div>
          <button type="button" id="btn-victory-tease-eggy" class="tool-btn" style="min-height:40px;margin-top:6px;border-color:#ffd54f;color:#ffe082;">👀 再看看玻璃罩里的 ${em.name}</button>
        `;
        document.getElementById('btn-victory-tease-eggy')?.addEventListener('click', openTeaseEggy);
        this.victoryPopupTimer = window.setTimeout(() => {
          this.victoryPopupTimer = null;
          openTeaseEggy();
        }, popupDelay);
      }
    } else if (eggySlot && isGoodForWish) {
      eggySlot.classList.remove('hidden');
      eggySlot.innerHTML = `
        <div>🌟 这关表现超棒！（一次独立正确率 ${displayRatePct}%）Roxy 准备了一个超英许愿池送给你！</div>
        <button type="button" id="btn-victory-open-wish" class="tool-btn primary-fire-btn" style="min-height:42px;margin-top:6px;">🌟 给 Roxy 许个下一关的新愿望！</button>
      `;
      document.getElementById('btn-victory-open-wish')?.addEventListener('click', openWishNow);
      this.victoryPopupTimer = window.setTimeout(() => {
        this.victoryPopupTimer = null;
        openWishNow();
      }, popupDelay);
    } else if (eggySlot) {
      eggySlot.classList.add('hidden');
      eggySlot.innerHTML = '';
    }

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

  async triggerFitnessRecharge({ isMidterm = false, roomClearedCount = 0, earnedGears = [], allowMidGameFollowup = true } = {}) {
    const res = await this.fitnessBreak.open({ isMidterm, roomClearedCount });
    if (res && res.completed) {
      this.progress.energy = (this.progress.energy || 0) + 40;
      this.fitnessBonusRage = Math.min(75, (this.fitnessBonusRage || 0) + 35);
      saveProgress(this.progress);
      this.activityTracker?.logAction({
        act: 'fitness_done',
        cat: 'fun',
        page: 'fitness',
        text: '完成体能护眼充能动作（+40 太阳能）'
      });
      this.scheduleStudentProgressPush(this.currentStage?.id || '');
      this.showToast('⚡ 体能充能成功！+40 太阳能 & 下场 Boss 开局怒气 +35%！', 3400);
    }
    if (res && res.action === 'save_exit') {
      this.dungeonMap.close();
      this.renderMapView();
      this.showToast('💾 今日上半场进度已安全存盘，明天打开继续打下半场！', 4000);
      return;
    }
    const trigMode = this.settings.minigameTrigger || 'mid_and_boss';
    if (allowMidGameFollowup && isMidterm && trigMode === 'mid_and_boss' && this.currentStage) {
      const gem = getGemByStageId(this.currentStage.id);
      this.dungeonMap.close();
      await this.runBattleMinigamePromise(20, earnedGears || [], gem.sceneImg);
      if (this.currentStage && this.fullStageQuestList.length > 0) {
        this.dungeonMap.open(this.currentStage, this.fullStageQuestList, {
          isUpgradeMode: this.stagePlayMode === 'upgrade',
          upgradeMeta: this.currentUpgradeBank
        });
      }
    }
  }

  async handleAfterDungeonLoot({ clearedCount = 0, earnedGears = [] } = {}) {
    const fbMode = this.settings.fitnessBreakMode || 'every_room';
    const isMidterm = clearedCount === 2;
    const shouldBreak =
      (fbMode === 'every_room' && clearedCount >= 1 && clearedCount <= 3) ||
      (fbMode === 'every_2_rooms' && isMidterm);

    if (shouldBreak) {
      await this.triggerFitnessRecharge({
        isMidterm,
        roomClearedCount: clearedCount,
        earnedGears,
        allowMidGameFollowup: true
      });
      return;
    }

    const trigMode = this.settings.minigameTrigger || 'mid_and_boss';
    if (isMidterm && trigMode === 'mid_and_boss' && this.currentStage) {
      const gem = getGemByStageId(this.currentStage.id);
      this.dungeonMap.close();
      await this.runBattleMinigamePromise(20, earnedGears || [], gem.sceneImg);
      if (this.currentStage && this.fullStageQuestList.length > 0) {
        this.dungeonMap.open(this.currentStage, this.fullStageQuestList, {
          isUpgradeMode: this.stagePlayMode === 'upgrade',
          upgradeMeta: this.currentUpgradeBank
        });
      }
    }
  }

  updateBattleChargePill() {
    const pill = document.getElementById('battle-charge-pill');
    const txt = document.getElementById('battle-charge-text');
    if (!pill || !txt) return;
    const mode = this.settings.minigameTrigger || 'mid_and_boss';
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
    if (mode === 'mid_and_boss') {
      txt.textContent = this.fitnessBonusRage > 0 ? `怒气+${this.fitnessBonusRage}%` : '中场&Boss';
      pill.classList.toggle('charge-hot', this.fitnessBonusRage > 0);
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
      const bonusRage = Number(this.fitnessBonusRage || 0);
      this.fitnessBonusRage = 0;
      this.updateBattleChargePill();
      this.battleMinigame.onComplete = (res) => {
        this.activityTracker?.logAction({
          act: 'battle_finish',
          cat: 'fun',
          page: 'battle',
          text: `完成手操打 Boss 激战（${this.currentStage?.shortTag || ''}${res?.bonusEnergy ? ` +${res.bonusEnergy}能量` : ''}）`
        });
        if (res && res.bonusEnergy > 0) {
          this.progress.energy = (this.progress.energy || 0) + res.bonusEnergy;
          saveProgress(this.progress);
          this.scheduleStudentProgressPush(this.currentStage?.id || '');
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
        earnedGears,
        bonusRage
      });
    });
  }

  // --------------------------------------------------------------------------
  // 全局控制按钮与 2 秒长按家长控制台
  // --------------------------------------------------------------------------
  updateHomeworkHudBadge() {
    const btn = document.getElementById('btn-daily-homework-badge');
    if (!btn) return;
    const hwGate = evaluateHomeworkGate(this.settings, this.progress);
    if (!hwGate.enabled && hwGate.total === 0) {
      btn.classList.add('hidden');
      return;
    }
    btn.classList.remove('hidden');
    if (!hwGate.enabled) {
      btn.textContent = `📋 可选作业 ${hwGate.doneCount}/${hwGate.total}`;
    } else if (hwGate.cleared) {
      btn.textContent = hwGate.total > 0 ? `✅ 今日作业 ${hwGate.doneCount}/${hwGate.total}` : '✅ 今日作业已完成';
    } else if (hwGate.total > 0) {
      btn.textContent = `📋 今日作业 ${hwGate.doneCount}/${hwGate.total}`;
    } else {
      btn.textContent = '📋 今日作业';
    }
  }

  updateDailyPoemBadge() {
    const btn = document.getElementById('btn-daily-poem-badge');
    if (!btn) return;
    if (this.settings.dailyPoemEnabled === false) {
      btn.classList.add('hidden');
      return;
    }
    btn.classList.remove('hidden');
    const masteredCount = new Set(Array.isArray(this.progress.poemMasteredIds) ? this.progress.poemMasteredIds : []).size;
    const totalCount = this.dailyPoemModal?.packPoems?.length || 100;
    btn.textContent = `🏮 诗画馆 ${masteredCount}/${totalCount}`;
  }

  bindGlobalControls() {
    document.getElementById('btn-daily-homework-badge')?.addEventListener('click', () => {
      if (this.settings.gameFrozen) {
        this.showStudentLockScreen(false, true, true);
        return;
      }
      this.dailyHomeworkModal?.open();
    });

    document.getElementById('btn-map-quick-resume')?.addEventListener('click', async () => {
      const acc = evaluatePlayAccess(this.settings);
      const hwGate = evaluateHomeworkGate(this.settings, this.progress);
      if (!acc.allowed || !hwGate.cleared) {
        this.showStudentLockScreen(acc.expired, true, acc.frozen, hwGate);
        return;
      }
      playSfx(ASSET_PATHS.sfx.snap, this.settings.sfxEnabled);
      const target = await this.resolveResumeTarget({ allowFreshStage: true });
      if (target) {
        await this.resumeDirectToTarget(target);
      } else {
        this.showToast('当前没有待续做的题目，点击发光城区出发吧！');
      }
    });

    document.getElementById('btn-daily-poem-badge')?.addEventListener('click', () => {
      const acc = evaluatePlayAccess(this.settings);
      if (!acc.allowed) {
        this.showStudentLockScreen(acc.expired, true, acc.frozen);
        return;
      }
      this.dailyPoemModal?.openLibrary();
    });

    const openBirdRescueDirect = () => {
      document.getElementById('student-lock-overlay')?.classList.add('hidden');
      playSfx(ASSET_PATHS.sfx.snap, this.settings.sfxEnabled);
      this.activityTracker?.logAction({
        act: 'bird_rescue_open',
        cat: 'study',
        page: 'bird_rescue',
        text: '进入小鸟世界跨界特殊救援地图'
      });
      this.birdRescue?.open();
    };
    document.getElementById('btn-bird-rescue-portal')?.addEventListener('click', openBirdRescueDirect);
    document.getElementById('btn-map-bird-egg')?.addEventListener('click', openBirdRescueDirect);
    document.getElementById('btn-bird-egg-role')?.addEventListener('click', openBirdRescueDirect);
    document.getElementById('btn-enter-bird-world')?.addEventListener('click', () => {
      tryAutoEnterFullscreen();
      openBirdRescueDirect();
    });

    const openTangSongConcertDirect = () => {
      document.getElementById('student-lock-overlay')?.classList.add('hidden');
      playSfx(ASSET_PATHS.sfx.snap, this.settings.sfxEnabled);
      this.openConcertHall({ showId: 'tang_song', holiday: this.activeHoliday });
    };
    document.getElementById('btn-tangsong-concert-map')?.addEventListener('click', openTangSongConcertDirect);
    document.getElementById('btn-tangsong-egg-role')?.addEventListener('click', openTangSongConcertDirect);

    document.getElementById('btn-hero-base')?.addEventListener('click', () => {
      const acc = evaluatePlayAccess(this.settings);
      if (!acc.allowed) {
        this.showStudentLockScreen(acc.expired, true, acc.frozen);
        return;
      }
      this.activityTracker?.logAction({
        act: 'hero_base',
        cat: 'fun',
        page: 'hero_base',
        text: '打开英雄武器基地'
      });
      this.heroBaseModal.open('allies');
    });

    document.getElementById('btn-eggy-blindbox')?.addEventListener('click', () => {
      const acc = evaluatePlayAccess(this.settings);
      if (!acc.allowed) {
        this.showStudentLockScreen(acc.expired, true, acc.frozen);
        return;
      }
      this.eggyGuestModal?.open({ progress: this.progress });
    });

    document.getElementById('btn-writing-workshop')?.addEventListener('click', () => {
      const acc = evaluatePlayAccess(this.settings);
      if (!acc.allowed) {
        this.showStudentLockScreen(acc.expired, true, acc.frozen);
        return;
      }
      this.writingWorkshop.open({});
    });

    document.getElementById('btn-map-intro-voice')?.addEventListener('click', () => {
      playVoice(
        ASSET_PATHS.voices.mayorIntro,
        'Welcome back, Rocket Girl! This is Mayor Bloom calling from Metro HQ. Tap any zone beacon to launch your mission!',
        'en-US',
        true
      );
    });

    document.getElementById('btn-save-progress-map')?.addEventListener('click', () => {
      this.saveStudentProgressNow();
    });

    document.getElementById('btn-save-progress-combat')?.addEventListener('click', () => {
      this.saveStudentProgressNow();
    });

    document.getElementById('btn-map-cloud-sync')?.addEventListener('click', async () => {
      await this.saveStudentProgressNow({ pullFirst: true });
    });

    document.getElementById('btn-sound-toggle')?.addEventListener('click', () => {
      this.settings.sfxEnabled = !this.settings.sfxEnabled;
      saveSettings(this.settings);
      const btn = document.getElementById('btn-sound-toggle');
      if (btn) btn.textContent = this.settings.sfxEnabled ? '🔔 音效：开' : '🔕 音效：关';
      if (!this.settings.sfxEnabled) stopVoice();
    });

    document.getElementById('btn-back-maze')?.addEventListener('click', () => {
      if (this.inReplayGateMode) {
        stopVoice();
        this.iseRecorder.stop();
        this.inReplayGateMode = false;
        this.renderMapView();
        return;
      }
      if (this.currentStage && this.fullStageQuestList && this.fullStageQuestList.length > 0) {
        stopVoice();
        this.iseRecorder.stop();
        this.studyTutor?.setVisible(false);
        this.lastActiveQuestRef = null;
        document.getElementById('combat-view')?.classList.add('hidden');
        this.dungeonMap.open(this.currentStage, this.fullStageQuestList, {
          isUpgradeMode: this.stagePlayMode === 'upgrade',
          upgradeMeta: this.currentUpgradeBank
        });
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
      if (this.questIdx <= 0) {
        this.questIdx = Math.max(0, this.questList.length - 1);
      } else {
        // 向前精准找到包含上一题的整页 batch 起点（适配 4 题/2 题/1 题混排）
        const targetPos = this.questIdx - 1;
        let idx = 0;
        let foundStart = targetPos;
        while (idx < this.questList.length) {
          const b = this.collectMathBatchStartingAt(idx);
          const span = b.length >= 2 ? b.length : 1;
          if (idx + span > targetPos) {
            foundStart = idx;
            break;
          }
          idx += span;
        }
        this.questIdx = foundStart;
      }
      this.loadCurrentQuest();
    });

    document.getElementById('btn-next-quest')?.addEventListener('click', () => {
      if (this.questList.length === 0 || this.isAnimatingAttack) return;
      const step = this.currentMathBatch && this.currentMathBatch.length >= 2 ? this.currentMathBatch.length : 1;
      this.questIdx = (this.questIdx + step) % this.questList.length;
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
    const targetLen = Math.max(4, normalizeParentPin(this.settings.parentPin).length);
    const row = document.getElementById('pin-dots-row');
    if (!row) return;
    row.innerHTML = Array.from({ length: targetLen }, (_, i) =>
      `<span class="pin-dot ${i < (this.pinInput || '').length ? 'filled' : ''}"></span>`
    ).join('');
  }

  processPinKey(k) {
    const modal = document.getElementById('parent-pin-modal');
    if (!modal || modal.classList.contains('hidden')) return;
    const expected = normalizeParentPin(this.settings.parentPin);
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
        } else if (this.pinTargetMode === 'replay_approve') {
          const stCfg = this.pendingReplayStageCfg;
          const upBank = this.pendingReplayUpgradeBank;
          this.pendingReplayStageCfg = null;
          this.pendingReplayUpgradeBank = null;
          this.pendingReplayGatePlan = null;
          if (stCfg && upBank) {
            this.showToast('🔓 家长已同意！直接开启【👑 总指挥官升级版】！', 3200);
            this.startUpgradeStage(stCfg, upBank);
          }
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
    if (mgEl) mgEl.value = this.settings.minigameTrigger || 'mid_and_boss';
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

    document.getElementById('btn-save-settings')?.addEventListener('click', async () => {
      const nextPin = (document.getElementById('cfg-parent-pin')?.value || '').trim();
      this.settings = saveSettings({
        ...this.settings,
        settingsUpdatedAt: Date.now(),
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
        minigameTrigger: document.getElementById('cfg-minigame-trigger')?.value || 'mid_and_boss',
        cinemaSkipRule: document.getElementById('cfg-cinema-skip')?.value || 'after_45s',
        enableTakeoff: document.getElementById('cfg-takeoff-enabled').checked
      });
      this.lastLocalParentModalWriteAt = Date.now();
      const syncRes = await syncParentControlToCloudBase(this.settings);
      document.getElementById('parent-modal')?.classList.add('hidden');
      this.showToast(
        syncRes.mode === 'error'
          ? `⚠️ 已保存到本机，云端暂未同步：${syncRes.error}`
          : '✅ 家长设置已保存！'
      );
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

    document.getElementById('btn-reset-progress')?.addEventListener('click', async () => {
      const msg = document.getElementById('reset-confirm-msg');
      if (!this.resetConfirmPending) {
        this.resetConfirmPending = true;
        if (msg) msg.textContent = '请再次点击“重置”确认清空所有星星和太阳能记录。';
        return;
      }
      const nextLocalSeq = Number(this.progress.resetSeq || 0) + 1;
      this.progress = resetAllProgress(nextLocalSeq);
      this.analytics = resetAnalytics();
      this.resetConfirmPending = false;
      const res = await resetStudentProgressInCloudBase({ settings: this.settings, progress: this.progress, analytics: this.analytics });
      if (res && Number(res.progressResetSeq || 0) > 0) {
        this.progress.resetSeq = Number(res.progressResetSeq);
        saveProgress(this.progress, { preserveTimestamp: true });
      }
      if (msg) msg.textContent = '✅ 全部学习进度与学情统计已重置！';
      this.parentDashboard.open('overview');
      this.renderMapView();
    });
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const app = new RocketGirlAcademyApp();
  window.__RG_APP__ = app;
  app.init();
});
