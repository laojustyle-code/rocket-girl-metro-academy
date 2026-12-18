// ============================================================================
// app.js — Global State Machine, 3D Metro City Map, Cutscene Director,
// Full-Screen Interactive Anime Stage Controller & Game Juice Combat Feedback
// (Strictly preserves all 7 JSON banks & all 5 interactive learning engines)
// ============================================================================

import {
  ASSET_PATHS,
  ZONES_META,
  ZONE_STAGE_THEMES,
  MAYOR_NAME,
  loadSettings,
  saveSettings,
  loadProgress,
  saveProgress,
  resetAllProgress
} from './config.js';
import {
  mountSmartImage,
  releaseSceneImages,
  playVoice,
  stopVoice,
  playSfx
} from './asset-manager.js';
import { LaserFxEngine } from './engine-fx-laser.js';
import { XunfeiIseRecorder } from './api-xunfei-ise.js';
import { fetchHeuristicHint } from './api-deepseek.js';
import { DragTreeEngine } from './engine-drag-tree.js';
import { MathPadEngine } from './engine-math-pad.js';
import { HanziSealEngine } from './engine-hanzi.js';
import { ChineseQuestEngine } from './engine-chinese-quest.js';
import { EnglishMiniEngine } from './engine-english-mini.js';

const COMIC_SFX_WORDS = [
  { text: 'ZAP!', cls: '' },
  { text: 'BOOM!', cls: '' },
  { text: 'SUPER!', cls: 'variant-cyan' },
  { text: 'POW!', cls: '' },
  { text: 'DIRECT HIT!', cls: 'variant-cyan' }
];

class RocketGirlAcademyApp {
  constructor() {
    this.settings = loadSettings();
    this.progress = loadProgress();
    this.zoneCache = {};
    this.currentZoneMeta = null;
    this.currentZoneData = null;
    this.questList = [];
    this.questIdx = 0;
    this.wrongStreak = 0;
    this.lastWrongDetail = '';
    this.resetConfirmPending = false;
    this.isAnimatingAttack = false;
    this.introAbortController = null;
    this.comicWordIdx = 0;

    this.fx = new LaserFxEngine();
    this.iseRecorder = new XunfeiIseRecorder();

    this.stageEl = document.getElementById('quest-stage');
    this.subNavEl = document.getElementById('sub-navigation-pills');

    this.dragTreeEngine = new DragTreeEngine({
      stageEl: this.stageEl,
      subNavEl: this.subNavEl,
      fx: this.fx,
      getSettings: () => this.settings,
      onStageAdvance: (doneStage, nextStage) => {
        this.showFeedback(true, `✨ Stage ${doneStage} Cleared! Advancing to Stage ${nextStage}/4!`);
        this.triggerMiniLaserHit(`STAGE ${doneStage} CLEAR`);
      },
      onMissionComplete: (missionId) => this.markQuestSolved(missionId),
      onWrongAttempt: (detail, stageCfg) => this.recordWrongAttempt(detail, stageCfg)
    });

    this.mathPadEngine = new MathPadEngine({
      stageEl: this.stageEl,
      fx: this.fx,
      getSettings: () => this.settings
    });

    this.hanziEngine = new HanziSealEngine({
      stageEl: this.stageEl,
      fx: this.fx,
      getSettings: () => this.settings,
      onAutoComplete: () => {
        this.setHeroState('rg_happy', 'SEAL READY');
      },
      onWrongStroke: (detail) => this.recordWrongAttempt(detail, this.currentQuest())
    });

    this.chineseEngine = new ChineseQuestEngine({
      stageEl: this.stageEl,
      fx: this.fx,
      iseRecorder: this.iseRecorder,
      getSettings: () => this.settings,
      onAutoPass: () => {
        this.handleQuestSuccess(true);
      },
      onWrongAttempt: (detail) => this.recordWrongAttempt(detail, this.currentQuest())
    });

    this.englishEngine = new EnglishMiniEngine({
      stageEl: this.stageEl,
      subNavEl: this.subNavEl,
      fx: this.fx,
      iseRecorder: this.iseRecorder,
      getSettings: () => this.settings,
      onAutoPass: () => {
        this.handleQuestSuccess(false);
      },
      onWrongAttempt: (detail) => this.recordWrongAttempt(detail, this.currentQuest())
    });
  }

  async init() {
    this.bindGlobalControls();
    this.bindLongPressParentTriggers();
    this.bindParentModalControls();
    this.renderMapView();

    // Preload Zone 7 in background so Takeoff English Pool is always ready
    await this.fetchZoneJson('zone7');
  }

  getCanonicalVillainName(zoneId, zoneData) {
    const theme = ZONE_STAGE_THEMES[zoneId];
    if (theme && theme.villainName) return theme.villainName;
    return (zoneData && zoneData.villainName) || 'Freddie Freeze';
  }

  getCanonicalBriefText(zoneId, zoneData) {
    let txt = (zoneData && zoneData.briefText) || '';
    if (zoneId === 'zone1' || zoneId === 'zone2') {
      txt = txt.replace(/Foggy Bot/g, 'Freddie Freeze').replace(/Frost Cipher/g, 'Freddie Freeze');
    }
    return txt;
  }

  async fetchZoneJson(zoneId) {
    if (this.zoneCache[zoneId]) return this.zoneCache[zoneId];
    if (window.__INLINED_ZONE_DATA__ && window.__INLINED_ZONE_DATA__[zoneId]) {
      this.zoneCache[zoneId] = window.__INLINED_ZONE_DATA__[zoneId];
      return this.zoneCache[zoneId];
    }
    const meta = ZONES_META.find((z) => z.id === zoneId);
    if (!meta) return null;
    try {
      const resp = await fetch(meta.dataFile);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      this.zoneCache[zoneId] = data;
      return data;
    } catch (_err) {
      this.showToast(`⚠️ Could not load ${meta.dataFile}. Make sure a local HTTP server is running.`);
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
  // VIEW 1: FULL-SCREEN 3D METRO CITY INTERACTIVE MAP
  // --------------------------------------------------------------------------
  renderMapView() {
    stopVoice();
    this.cancelActiveIntro();
    this.iseRecorder.stop();
    this.mathPadEngine.toggleScratchpad(false);
    document.getElementById('victory-modal')?.classList.add('hidden');
    document.getElementById('mayor-call-overlay')?.classList.add('hidden');
    document.getElementById('alarm-vignette-overlay')?.classList.add('hidden');

    // Release combat scene bitmaps to protect tablet VRAM
    releaseSceneImages(document.getElementById('combat-bg-layer'));
    releaseSceneImages(document.getElementById('rg-state-art'));
    releaseSceneImages(document.getElementById('villain-state-art'));
    releaseSceneImages(document.getElementById('victory-hero-art'));

    document.getElementById('combat-view')?.classList.add('hidden');
    document.getElementById('map-view')?.classList.remove('hidden');

    mountSmartImage(document.getElementById('map-bg-layer'), ASSET_PATHS.images.map_metro_city, 'Metro City 3D Map', 'cover');
    mountSmartImage(document.getElementById('mayor-map-avatar'), ASSET_PATHS.images.mayor_call, MAYOR_NAME, 'cover');

    document.getElementById('hud-total-energy').textContent = String(this.progress.energy || 0);
    document.getElementById('hud-zones-cleared').textContent = `${(this.progress.clearedZones || []).length} / 7`;
    const sfxBtn = document.getElementById('btn-sound-toggle');
    if (sfxBtn) sfxBtn.textContent = this.settings.sfxEnabled ? '🔔 SFX: ON' : '🔕 SFX: OFF';

    const grid = document.getElementById('zone-cards-grid');
    if (!grid) return;

    grid.innerHTML = ZONES_META.map((z) => {
      const doneArr = this.progress.completedQuests[z.id] || [];
      const totalEst = this.getZoneQuestTotalEstimate(z.id);
      const pct = Math.min(100, Math.round((doneArr.length / totalEst) * 100));
      const cleared = (this.progress.clearedZones || []).includes(z.id);
      const theme = ZONE_STAGE_THEMES[z.id] || { pinX: 50, pinY: 50, villainName: 'Freddie Freeze' };

      return `
        <article class="map-beacon-card ${z.priority ? 'priority-zone' : ''} ${cleared ? 'cleared-zone' : ''}"
          data-open-zone="${z.id}"
          style="left:${theme.pinX}%;top:${theme.pinY}%;"
          title="${z.title} — ${z.desc}">
          <div class="beacon-head">
            <span class="zone-pill ${z.priority ? 'gold' : ''}">${z.id.toUpperCase()}</span>
            <span class="zone-subject-tag ${z.subjectClass}">${z.subject}</span>
          </div>
          <div class="beacon-title">${cleared ? '🏆 ' : ''}${z.title}</div>
          <div class="beacon-villain">👾 ${theme.villainName}</div>
          <div class="zone-progress-bar">
            <div class="zone-progress-fill" style="width:${pct}%"></div>
          </div>
          <div class="beacon-foot">
            <span>${doneArr.length}/${totalEst} (${pct}%)</span>
            <span>🚀 LAUNCH ▶</span>
          </div>
        </article>
      `;
    }).join('');

    grid.querySelectorAll('[data-open-zone]').forEach((card) => {
      card.addEventListener('click', () => {
        const zoneId = card.getAttribute('data-open-zone');
        this.requestEnterZone(zoneId);
      });
    });
  }

  getZoneQuestTotalEstimate(zoneId) {
    const cached = this.zoneCache[zoneId];
    if (cached) {
      if (cached.missions) return cached.missions.length;
      if (cached.quests) return cached.quests.length;
      if (cached.modules) return cached.modules.reduce((acc, m) => acc + m.quests.length, 0);
    }
    const defaults = { zone1: 4, zone2: 20, zone3: 25, zone4: 12, zone5: 10, zone6: 31, zone7: 20 };
    return defaults[zoneId] || 10;
  }

  async requestEnterZone(zoneId) {
    const meta = ZONES_META.find((z) => z.id === zoneId);
    if (!meta) return;
    const zoneData = await this.fetchZoneJson(zoneId);
    if (!zoneData) return;

    // Pre-Flight Takeoff English Check before Zones 1–6 (if enabled in Parent Settings)
    if (meta.requiresTakeoff && this.settings.enableTakeoff) {
      const enData = await this.fetchZoneJson('zone7');
      const pool = (enData && enData.takeoffPool) || [];
      if (pool.length > 0) {
        this.englishEngine.openTakeoffModal({
          takeoffPool: pool,
          onUnlocked: async () => {
            await this.runEpisodeIntroAndEnter(meta, zoneData);
          },
          onCancel: () => {}
        });
        return;
      }
    }

    await this.runEpisodeIntroAndEnter(meta, zoneData);
  }

  // --------------------------------------------------------------------------
  // CUTSCENE DIRECTOR: EPISODE INTRO SEQUENCE
  // Alarm Edge Flash + sfx_alarm.mp3 -> Mayor Bloom Emergency Call + brief_zoneX.mp3
  // (with top-right Skip button) -> fx_takeoff.mp4 -> Actors Fly Into Duel Stage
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

  async runEpisodeIntroAndEnter(meta, zoneData) {
    this.cancelActiveIntro();
    const ctrl = { aborted: false, skippedAll: false, resolveNow: null };
    this.introAbortController = ctrl;

    const villainName = this.getCanonicalVillainName(meta.id, zoneData);
    const briefText = this.getCanonicalBriefText(meta.id, zoneData);

    // Prepare the full-screen battle stage behind overlays so transition is instant
    this.prepareCombatStage(meta, zoneData, false);

    // Step 1: Edge Red Alarm Flash + sfx_alarm.mp3
    const alarmEl = document.getElementById('alarm-vignette-overlay');
    alarmEl?.classList.remove('hidden');
    playSfx(ASSET_PATHS.sfx.alarm, this.settings.sfxEnabled);

    await this.sleep(720);
    if (ctrl.aborted) {
      alarmEl?.classList.add('hidden');
      return;
    }

    // Step 2: Mayor Bloom Emergency Call Popup + Brief Audio (Skip button in top-right)
    const callOverlay = document.getElementById('mayor-call-overlay');
    const skipBtn = document.getElementById('btn-skip-intro');
    const launchBtn = document.getElementById('btn-launch-mission-now');

    mountSmartImage(document.getElementById('mayor-call-avatar-slot'), ASSET_PATHS.images.mayor_call, MAYOR_NAME, 'cover');
    document.getElementById('mayor-call-zone-code').textContent = meta.code;
    document.getElementById('mayor-call-villain-badge').textContent = `TARGET: ${villainName.toUpperCase()}`;
    document.getElementById('mayor-call-zone-title').textContent = zoneData.title;
    document.getElementById('mayor-call-brief-text').textContent = briefText;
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

      // Play Mayor Bloom's zone briefing voice; auto-proceed smoothly after voice finishes (or fallback cap)
      const voicePromise = playVoice(zoneData.briefAudio, briefText, 'en-US', this.settings.sfxEnabled);
      voicePromise.then(() => {
        if (!finished) {
          autoTimer = window.setTimeout(() => finishCall(false), 750);
        }
      });

      // Safety fallback timeout so intro never stalls even if audio autoplay is restricted
      autoTimer = window.setTimeout(() => finishCall(false), 11500);
    });

    if (ctrl.aborted) return;

    // Step 3: Full-Screen H.264 Takeoff Video (fx_takeoff.mp4) unless user tapped Skip
    if (!ctrl.skippedAll) {
      await this.fx.playCutscene(
        ASSET_PATHS.videos.takeoff,
        `🚀 ROCKET GIRL LAUNCHING TO ${zoneData.title.toUpperCase()}!`,
        this.settings.sfxEnabled
      );
    }

    if (ctrl.aborted) return;

    // Step 4: Rocket Girl & Villain Fly-In Duel Entrance
    this.playStageActorsEntrance();
  }

  playStageActorsEntrance() {
    const heroActor = document.getElementById('rg-stage-actor');
    const villainActor = document.getElementById('villain-stage-actor');

    this.setHeroState('rg_flying', 'FLYING IN!');
    if (heroActor) {
      heroActor.classList.remove('actor-enter-left');
      void heroActor.offsetWidth;
      heroActor.classList.add('actor-enter-left');
    }
    if (villainActor) {
      villainActor.classList.remove('actor-enter-right', 'villain-defeated');
      void villainActor.offsetWidth;
      villainActor.classList.add('actor-enter-right');
    }

    playVoice(ASSET_PATHS.voices.rgReady, "Rocket Girl is ready! Let's save Metro City!", 'en-US', this.settings.sfxEnabled);

    window.setTimeout(() => {
      heroActor?.classList.remove('actor-enter-left');
      villainActor?.classList.remove('actor-enter-right');
      this.setHeroState('rg_idle', 'READY');
    }, 950);
  }

  // --------------------------------------------------------------------------
  // VIEW 2: FULL-SCREEN INTERACTIVE ANIME STAGE
  // --------------------------------------------------------------------------
  prepareCombatStage(meta, zoneData, autoSpeakBrief = false) {
    this.currentZoneMeta = meta;
    this.currentZoneData = zoneData;
    this.questIdx = 0;

    // Flatten quests list
    if (zoneData.missions) {
      this.questList = zoneData.missions;
    } else if (zoneData.modules) {
      this.questList = [];
      zoneData.modules.forEach((mod, mIdx) => {
        mod.quests.forEach((q) => {
          this.questList.push({ ...q, _moduleIdx: mIdx, _moduleTitle: mod.title });
        });
      });
    } else {
      this.questList = zoneData.quests || [];
    }

    // Release 4K map image while inside combat stage
    releaseSceneImages(document.getElementById('map-bg-layer'));

    document.getElementById('map-view')?.classList.add('hidden');
    document.getElementById('combat-view')?.classList.remove('hidden');
    document.getElementById('floating-hud-panel')?.classList.remove('combat-ducked');

    const theme = ZONE_STAGE_THEMES[meta.id] || {
      bgClass: 'zone-bg-frost',
      villainName: 'Freddie Freeze',
      villainAsset: 'villain_fog'
    };
    const villainName = this.getCanonicalVillainName(meta.id, zoneData);
    const briefText = this.getCanonicalBriefText(meta.id, zoneData);

    mountSmartImage(
      document.getElementById('combat-bg-layer'),
      zoneData.bgAsset || ASSET_PATHS.images.bg_zone_city,
      zoneData.title,
      'cover',
      theme.bgClass
    );
    mountSmartImage(
      document.getElementById('mayor-combat-avatar'),
      ASSET_PATHS.images.mayor_call,
      MAYOR_NAME,
      'cover'
    );
    mountSmartImage(
      document.getElementById('villain-state-art'),
      theme.villainAsset || zoneData.villain || ASSET_PATHS.images.villain_fog,
      villainName,
      'contain'
    );

    const villainActor = document.getElementById('villain-stage-actor');
    villainActor?.classList.remove('villain-defeated', 'villain-hit');

    document.getElementById('combat-zone-tag').textContent = meta.id.toUpperCase();
    document.getElementById('combat-zone-title').textContent = zoneData.title;
    document.getElementById('combat-villain-name').textContent = `👾 ${villainName.toUpperCase()}`;
    document.getElementById('villain-stage-title').textContent = villainName.toUpperCase();
    document.getElementById('mayor-brief-text').textContent = briefText;

    this.setHeroState('rg_idle', 'READY');
    if (autoSpeakBrief) {
      playVoice(zoneData.briefAudio, briefText, 'en-US', this.settings.sfxEnabled);
    }

    if (meta.id === 'zone7') {
      this.englishEngine.setZoneData(zoneData, (modIdx) => {
        const firstIdx = this.questList.findIndex((q) => q._moduleIdx === modIdx);
        if (firstIdx >= 0) {
          this.questIdx = firstIdx;
          this.loadCurrentQuest();
        }
      });
    }

    // Jump to first unsolved quest if available
    const solved = new Set(this.progress.completedQuests[meta.id] || []);
    const firstUnsolved = this.questList.findIndex((q) => !solved.has(q.id));
    this.questIdx = firstUnsolved >= 0 ? firstUnsolved : 0;

    this.loadCurrentQuest();
  }

  currentQuest() {
    return this.questList[this.questIdx] || null;
  }

  setHeroState(imgKey, caption) {
    mountSmartImage(document.getElementById('rg-state-art'), imgKey, caption, 'contain');
    const capEl = document.getElementById('rg-state-caption');
    if (capEl) capEl.textContent = caption;
  }

  updateCombatMeters() {
    if (!this.currentZoneMeta) return;
    const total = Math.max(1, this.questList.length);
    const doneCount = (this.progress.completedQuests[this.currentZoneMeta.id] || []).length;
    const ratio = Math.min(1, doneCount / total);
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
  }

  loadCurrentQuest() {
    this.wrongStreak = 0;
    this.lastWrongDetail = '';
    this.hideFeedback();
    this.hideHintBox();
    this.updateHintButtonGlow();
    this.updateCombatMeters();

    this.dragTreeEngine.destroy();
    this.chineseEngine.destroy();
    this.englishEngine.destroy();

    const q = this.currentQuest();
    if (!q || !this.currentZoneMeta) return;

    const zId = this.currentZoneMeta.id;
    const solvedSet = new Set(this.progress.completedQuests[zId] || []);
    const solvedBadge = solvedSet.has(q.id) ? ' ✓' : '';
    document.getElementById('quest-progress-label').textContent = `${this.questIdx + 1} / ${this.questList.length}${solvedBadge}`;
    document.getElementById('quest-type-label').textContent = (q.title || this.currentZoneMeta.subject).toUpperCase();

    const scratchBtn = document.getElementById('btn-toggle-scratchpad');
    if (scratchBtn) {
      const isMath = ['zone1', 'zone3', 'zone4', 'zone5'].includes(zId);
      scratchBtn.classList.toggle('hidden', !isMath);
    }

    if (zId === 'zone1') {
      this.dragTreeEngine.loadMission(q, 1);
    } else if (zId === 'zone3' || zId === 'zone4' || zId === 'zone5') {
      this.mathPadEngine.loadQuest(q, this.currentZoneData);
    } else if (zId === 'zone2' || zId === 'zone6') {
      if (q.type === 'hanzi_write') {
        this.hanziEngine.loadQuest(q);
      } else {
        this.chineseEngine.loadQuest(q);
      }
    } else if (zId === 'zone7') {
      this.englishEngine.renderModulePills(q._moduleIdx || 0);
      this.englishEngine.loadQuest(q);
    }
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

  async recordWrongAttempt(wrongDetail, questOverride = null) {
    this.wrongStreak += 1;
    this.lastWrongDetail = wrongDetail || '';
    this.setHeroState('rg_idle', 'TRY AGAIN');
    this.updateHintButtonGlow();

    if (this.wrongStreak >= 2) {
      await this.triggerHeuristicHint(questOverride || this.currentQuest());
    }
  }

  updateHintButtonGlow() {
    const btn = document.getElementById('btn-hint-pulse');
    if (!btn) return;
    btn.classList.toggle('pulse-ready', this.wrongStreak >= 2);
  }

  async triggerHeuristicHint(targetQuest) {
    const q = targetQuest || this.currentQuest();
    if (!q) return;
    const box = document.getElementById('ai-hint-box');
    const txt = document.getElementById('ai-hint-text');
    if (!box || !txt) return;

    box.classList.remove('hidden');
    txt.textContent = '⚡ Scanning Rocket Tutor Hint...';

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
  // GAME JUICE: DUAL-EYE LASER ATTACK, SCREEN SHAKE, VILLAIN HIT & COMIC SFX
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

  triggerVillainHit() {
    const v = document.getElementById('villain-stage-actor');
    if (!v) return;
    v.classList.remove('villain-hit');
    void v.offsetWidth;
    v.classList.add('villain-hit');
    window.setTimeout(() => v.classList.remove('villain-hit'), 660);
  }

  async triggerMiniLaserHit(caption = 'ZAP!') {
    const heroArt = document.getElementById('rg-state-art');
    const villainArt = document.getElementById('villain-state-art');
    this.setHeroState('rg_laser', caption);
    playSfx(ASSET_PATHS.sfx.laser, this.settings.sfxEnabled);
    this.triggerStageShake();
    this.triggerVillainHit();
    this.spawnComicWord('ZAP!');
    await this.fx.fireDualEyeLaser(heroArt, villainArt, 520);
    this.setHeroState('rg_happy', caption);
    window.setTimeout(() => this.setHeroState('rg_idle', 'READY'), 650);
  }

  async handleSubmitClick() {
    if (this.isAnimatingAttack) return;
    const q = this.currentQuest();
    if (!q || !this.currentZoneMeta) return;
    const zId = this.currentZoneMeta.id;

    let result = { ok: false, message: '' };
    if (zId === 'zone1') {
      result = this.dragTreeEngine.validateCurrentStage();
      if (result.ok && result.stageOnly) {
        playSfx(ASSET_PATHS.sfx.ding, this.settings.sfxEnabled);
        this.showFeedback(true, result.message);
        return;
      }
    } else if (zId === 'zone3' || zId === 'zone4' || zId === 'zone5') {
      result = this.mathPadEngine.validate();
    } else if (zId === 'zone2' || zId === 'zone6') {
      result = q.type === 'hanzi_write' ? this.hanziEngine.validate() : this.chineseEngine.validate();
    } else if (zId === 'zone7') {
      result = this.englishEngine.validate();
    }

    if (result.ok) {
      await this.handleQuestSuccess(Boolean(result.isPoemIce), result.message);
    } else {
      playSfx(ASSET_PATHS.sfx.bounce, this.settings.sfxEnabled);
      playVoice(ASSET_PATHS.voices.rgTryAgain, 'Almost! Check the rule carefully and try again!', 'en-US', this.settings.sfxEnabled);
      this.showFeedback(false, `⚠️ ${result.message}`);
      await this.recordWrongAttempt(result.wrongAnswer || result.message, result.questObj || q);
    }
  }

  markQuestSolved(questId) {
    if (!this.currentZoneMeta) return false;
    const zId = this.currentZoneMeta.id;
    if (!this.progress.completedQuests[zId]) {
      this.progress.completedQuests[zId] = [];
    }
    const list = this.progress.completedQuests[zId];
    let newlyAdded = false;
    if (!list.includes(questId)) {
      list.push(questId);
      this.progress.energy = (this.progress.energy || 0) + 25;
      newlyAdded = true;
    }

    if (list.length >= this.questList.length && !this.progress.clearedZones.includes(zId)) {
      this.progress.clearedZones.push(zId);
    }
    saveProgress(this.progress);
    return newlyAdded;
  }

  async handleQuestSuccess(isPoemIce = false, customMsg = '') {
    if (this.isAnimatingAttack) return;
    const q = this.currentQuest();
    if (!q || !this.currentZoneMeta) return;
    this.isAnimatingAttack = true;

    try {
      this.markQuestSolved(q.id);
      this.showFeedback(true, customMsg || '⚡ Direct Heat Vision Hit! +25 Solar Energy!');

      // 1. Duck Tactical HUD Panel for 1.2s so the Full-Screen Duel Stage shines!
      const hudPanel = document.getElementById('floating-hud-panel');
      hudPanel?.classList.add('combat-ducked');

      // 2. Rocket Girl Dual-Eye Heat Vision Attack -> Villain Hit + Screen Shake + Comic SFX
      const heroArt = document.getElementById('rg-state-art');
      const villainArt = document.getElementById('villain-state-art');
      this.setHeroState('rg_laser', 'HEAT VISION!');
      playSfx(ASSET_PATHS.sfx.laser, this.settings.sfxEnabled);

      const laserPromise = this.fx.fireDualEyeLaser(heroArt, villainArt, 780);
      await this.sleep(140);
      this.triggerStageShake();
      this.triggerVillainHit();
      this.spawnComicWord(isPoemIce ? 'SHATTER!' : null);
      this.updateCombatMeters();

      await laserPromise;

      // 3. Victory Bounce Pose + Encouraging Voice Line
      this.setHeroState('rg_happy', 'SUPER HIT!');
      playSfx(ASSET_PATHS.sfx.ding, this.settings.sfxEnabled);
      const voicePick = Math.random() > 0.5 ? ASSET_PATHS.voices.rgCorrect1 : ASSET_PATHS.voices.rgCorrect2;
      playVoice(voicePick, 'Awesome laser shot!', 'en-US', this.settings.sfxEnabled);

      await this.sleep(460);

      // Check if Villain HP reached 0 (All quests in zone cleared!)
      const zId = this.currentZoneMeta.id;
      const doneCount = (this.progress.completedQuests[zId] || []).length;
      if (doneCount >= this.questList.length) {
        // Knock villain away -> Play Fullscreen Finisher fx_laser_cut.mp4 -> Victory Stage Modal
        const villainActor = document.getElementById('villain-stage-actor');
        villainActor?.classList.add('villain-defeated');
        this.spawnComicWord('K.O.!!');
        await this.sleep(650);

        await this.fx.playCutscene(
          ASSET_PATHS.videos.laserCut,
          `🔥 HEAT VISION FINISHER! ${this.getCanonicalVillainName(zId, this.currentZoneData).toUpperCase()} DEFEATED!`,
          this.settings.sfxEnabled
        );

        hudPanel?.classList.remove('combat-ducked');
        this.openVictoryStage(zId);
        return;
      }

      // Restore Tactical HUD Panel & Advance to Next Quest
      hudPanel?.classList.remove('combat-ducked');
      if (this.questIdx < this.questList.length - 1) {
        this.questIdx += 1;
        this.loadCurrentQuest();
      } else {
        this.setHeroState('rg_idle', 'READY');
      }
    } finally {
      this.isAnimatingAttack = false;
    }
  }

  openVictoryStage(zoneId) {
    const modal = document.getElementById('victory-modal');
    if (!modal) {
      this.renderMapView();
      return;
    }

    const villainName = this.getCanonicalVillainName(zoneId, this.currentZoneData);
    const title = (this.currentZoneData && this.currentZoneData.title) || 'Metro District';

    mountSmartImage(document.getElementById('victory-hero-art'), ASSET_PATHS.images.rg_happy, 'Rocket Girl Victory', 'contain');
    document.getElementById('victory-zone-title').textContent = `${title.toUpperCase()} SAVED!`;
    document.getElementById('victory-subtitle').textContent = `${villainName} has been defeated! ${MAYOR_NAME} and all of Metro City salute Rocket Girl!`;
    document.getElementById('victory-total-energy').textContent = String(this.progress.energy || 0);
    document.getElementById('victory-zones-count').textContent = `${(this.progress.clearedZones || []).length} / 7`;

    modal.classList.remove('hidden');
    const cx = window.innerWidth * 0.5;
    const cy = window.innerHeight * 0.35;
    this.fx.burstSparks(cx - 120, cy, 32);
    this.fx.burstSparks(cx + 120, cy, 32);
    playVoice(ASSET_PATHS.voices.rgVictory, 'Mission accomplished! Metro City is safe!', 'en-US', this.settings.sfxEnabled);
  }

  // --------------------------------------------------------------------------
  // GLOBAL CONTROLS & 2-SECOND LONG-PRESS PARENT SETTINGS
  // --------------------------------------------------------------------------
  bindGlobalControls() {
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
      if (btn) btn.textContent = this.settings.sfxEnabled ? '🔔 SFX: ON' : '🔕 SFX: OFF';
      if (!this.settings.sfxEnabled) stopVoice();
    });

    document.getElementById('btn-back-map')?.addEventListener('click', () => {
      this.renderMapView();
    });

    document.getElementById('btn-toggle-brief')?.addEventListener('click', () => {
      document.getElementById('hud-brief-drawer')?.classList.toggle('hidden');
    });

    document.getElementById('btn-replay-voice')?.addEventListener('click', () => {
      if (!this.currentZoneMeta) return;
      if (this.currentZoneMeta.id === 'zone7') {
        this.englishEngine.playQuestAudio();
      } else if (this.currentZoneData) {
        const briefText = this.getCanonicalBriefText(this.currentZoneMeta.id, this.currentZoneData);
        playVoice(this.currentZoneData.briefAudio, briefText, 'en-US', true);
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
          this.openParentModal();
        }, 2000);
      };

      const cancelHold = () => {
        if (holdTimer) {
          clearTimeout(holdTimer);
          holdTimer = null;
        }
        ring?.classList.remove('holding');
        if (!triggered) {
          this.showToast('🔒 Hold 🚀 Badge for 2 seconds to open Parent Settings', 1600);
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

  openParentModal() {
    this.resetConfirmPending = false;
    const msg = document.getElementById('reset-confirm-msg');
    if (msg) msg.textContent = '';

    document.getElementById('cfg-xf-appid').value = this.settings.xfAppId || '';
    document.getElementById('cfg-xf-apikey').value = this.settings.xfApiKey || '';
    document.getElementById('cfg-xf-apisecret').value = this.settings.xfApiSecret || '';
    document.getElementById('cfg-xf-passscore').value = String(this.settings.passScore || 75);
    document.getElementById('cfg-pass-score-val').textContent = String(this.settings.passScore || 75);
    document.getElementById('cfg-ds-apikey').value = this.settings.dsApiKey || '';
    document.getElementById('cfg-ds-baseurl').value = this.settings.dsBaseUrl || 'https://api.deepseek.com';
    document.getElementById('cfg-ds-model').value = this.settings.dsModel || 'deepseek-chat';
    document.getElementById('cfg-mock-speech').value = this.settings.mockSpeechMode || 'auto_high';
    document.getElementById('cfg-takeoff-enabled').checked = Boolean(this.settings.enableTakeoff);

    document.getElementById('parent-modal')?.classList.remove('hidden');
  }

  bindParentModalControls() {
    const passSlider = document.getElementById('cfg-xf-passscore');
    passSlider?.addEventListener('input', () => {
      document.getElementById('cfg-pass-score-val').textContent = passSlider.value;
    });

    document.getElementById('btn-save-settings')?.addEventListener('click', () => {
      this.settings = saveSettings({
        ...this.settings,
        xfAppId: document.getElementById('cfg-xf-appid').value.trim(),
        xfApiKey: document.getElementById('cfg-xf-apikey').value.trim(),
        xfApiSecret: document.getElementById('cfg-xf-apisecret').value.trim(),
        passScore: parseInt(document.getElementById('cfg-xf-passscore').value, 10) || 75,
        dsApiKey: document.getElementById('cfg-ds-apikey').value.trim(),
        dsBaseUrl: document.getElementById('cfg-ds-baseurl').value.trim() || 'https://api.deepseek.com',
        dsModel: document.getElementById('cfg-ds-model').value.trim() || 'deepseek-chat',
        mockSpeechMode: document.getElementById('cfg-mock-speech').value,
        enableTakeoff: document.getElementById('cfg-takeoff-enabled').checked
      });
      document.getElementById('parent-modal')?.classList.add('hidden');
      this.showToast('✅ Parent Settings Saved to localStorage!');
      if (!document.getElementById('map-view')?.classList.contains('hidden')) {
        this.renderMapView();
      }
    });

    document.getElementById('btn-close-settings')?.addEventListener('click', () => {
      document.getElementById('parent-modal')?.classList.add('hidden');
    });

    document.getElementById('btn-reset-progress')?.addEventListener('click', () => {
      const msg = document.getElementById('reset-confirm-msg');
      if (!this.resetConfirmPending) {
        this.resetConfirmPending = true;
        if (msg) msg.textContent = 'Tap RESET again to confirm clearing all stars & energy.';
        return;
      }
      this.progress = resetAllProgress();
      this.resetConfirmPending = false;
      if (msg) msg.textContent = '✅ All progress reset!';
      this.renderMapView();
    });
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const app = new RocketGirlAcademyApp();
  app.init();
});
