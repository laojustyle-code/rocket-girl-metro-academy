// ============================================================================
// eggy-guest-stage.js — 3D 超时空蛋仔客串彩蛋与逐关优异解锁系统 (v47)
// - 复用本地蛋仔引擎 window.EggyAcademy.Eggy3DStage 与 SFX（零改动源目录）
// - 仅在弹窗打开时创建 WebGL 实例，关闭时务必调用 stage.destroy() 彻底释放
// - 解锁状态复用 progress.holidayGiftClaimed['eggy_' + skinId]，零云函数改动即可多端同步
// ============================================================================

export const EGGY_UNLOCK_MAP = [
  {
    stageId: 'stage2',
    stageLabel: '第 2 关 · 欢乐购物街',
    skin: 'yellow',
    name: '蛋小黄',
    emoji: '💛',
    tag: '元气开心果',
    ruleText: '第 2 关一次独立正确率 ≥ 75% 且清完复仇题'
  },
  {
    stageId: 'stage4',
    stageLabel: '第 4 关 · 我的学校我的家',
    skin: 'blue',
    name: '蛋小蓝',
    emoji: '💙',
    tag: '高冷大侦探',
    ruleText: '第 4 关一次独立正确率 ≥ 75% 且清完复仇题'
  },
  {
    stageId: 'stage5',
    stageLabel: '第 5 关 · 分类',
    skin: 'pink',
    name: '蛋小粉',
    emoji: '🩷',
    tag: '星光啦啦队',
    ruleText: '第 5 关一次独立正确率 ≥ 75% 且清完复仇题'
  },
  {
    stageId: 'stage6',
    stageLabel: '第 6 关 · 数学广场',
    skin: 'green',
    name: '蛋小绿',
    emoji: '🟢',
    tag: '隐藏幸运星',
    ruleText: '第 6 关一次独立正确率 ≥ 75% 且清完复仇题'
  },
  {
    stageId: 'stage7',
    stageLabel: '第 7 关 · 期末总复习',
    skin: 'black',
    name: '蛋小黑',
    emoji: '🖤',
    tag: '酷炫眼罩侠',
    ruleText: '第 7 关一次独立正确率 ≥ 75% 且清完复仇题'
  },
  {
    stageId: '__secret__',
    stageLabel: '隐藏终极款',
    skin: 'red',
    name: '蛋小红',
    emoji: '❤️',
    tag: '热血冲锋王',
    ruleText: '集齐上面 5 只蛋仔，或任一升级关一次正确率 ≥ 95%'
  }
];

export function findEggyMetaByStage(stageId) {
  return EGGY_UNLOCK_MAP.find((item) => item.stageId === stageId) || null;
}

export function findEggyMetaBySkin(skin) {
  return EGGY_UNLOCK_MAP.find((item) => item.skin === skin) || EGGY_UNLOCK_MAP[0];
}

export function getUnlockedEggySkins(progress = {}) {
  const bag = (progress && progress.holidayGiftClaimed && typeof progress.holidayGiftClaimed === 'object')
    ? progress.holidayGiftClaimed
    : {};
  return EGGY_UNLOCK_MAP
    .filter((item) => Boolean(bag[`eggy_${item.skin}`]))
    .map((item) => item.skin);
}

/**
 * 结算某关结束时是否达标解锁蛋仔彩蛋
 * @returns {{ eligibleMeta, unlockedNew: boolean, secretUnlockedNew: boolean, firstTryRate: number, totalTracked: number, cleanCount: number, reason: string }}
 */
export function evaluateEggyUnlockForStage(stageId, stagePerf = {}, progress = {}) {
  const eligibleMeta = findEggyMetaByStage(stageId);
  if (!eligibleMeta) {
    return {
      eligibleMeta: null,
      unlockedNew: false,
      secretUnlockedNew: false,
      firstTryRate: 1,
      totalTracked: 0,
      cleanCount: 0,
      reason: 'not_eggy_stage'
    };
  }

  const entries = Object.values(stagePerf && typeof stagePerf === 'object' ? stagePerf : {});
  const totalTracked = entries.length;
  const cleanCount = entries.filter((r) => r && r.firstTryClean).length;
  const unresolvedRetestCount = entries.filter((r) => r && r.needsRetest && !r.retestPassed).length;
  const firstTryRate = totalTracked > 0 ? cleanCount / totalTracked : 0;

  if (!progress.holidayGiftClaimed || typeof progress.holidayGiftClaimed !== 'object') {
    progress.holidayGiftClaimed = {};
  }

  const alreadyHasMain = Boolean(progress.holidayGiftClaimed[`eggy_${eligibleMeta.skin}`]);
  const qualifiesMain = totalTracked > 0 && firstTryRate >= 0.75 && unresolvedRetestCount === 0;
  let unlockedNew = false;
  if (qualifiesMain && !alreadyHasMain) {
    progress.holidayGiftClaimed[`eggy_${eligibleMeta.skin}`] = true;
    unlockedNew = true;
  }

  const mainSkins = ['yellow', 'blue', 'pink', 'green', 'black'];
  const mainCount = mainSkins.filter((sk) => Boolean(progress.holidayGiftClaimed[`eggy_${sk}`])).length;
  const alreadyHasRed = Boolean(progress.holidayGiftClaimed.eggy_red);
  let secretUnlockedNew = false;
  if (!alreadyHasRed && (mainCount >= 5 || (totalTracked > 0 && firstTryRate >= 0.95 && unresolvedRetestCount === 0))) {
    progress.holidayGiftClaimed.eggy_red = true;
    secretUnlockedNew = true;
  }

  let reason = '';
  if (unlockedNew || secretUnlockedNew) {
    reason = 'unlocked';
  } else if (alreadyHasMain) {
    reason = 'already_unlocked';
  } else if (totalTracked === 0) {
    reason = 'no_stats';
  } else if (unresolvedRetestCount > 0) {
    reason = 'unresolved_retest';
  } else {
    reason = 'rate_below_75';
  }

  return {
    eligibleMeta,
    unlockedNew,
    secretUnlockedNew,
    firstTryRate,
    totalTracked,
    cleanCount,
    unresolvedRetestCount,
    reason
  };
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class EggyGuestModal {
  constructor({ overlayEl, getProgress, onToast }) {
    this.overlayEl = overlayEl;
    this.getProgress = getProgress || (() => ({}));
    this.onToast = onToast || (() => {});
    this.stage = null;
    this.activeSkin = 'yellow';
    this.isFrozen = false;
    this.isPhoenix = false;
    this.teaseAnimTimer = null;
    this.onClosed = null;
    this.escHandler = null;
  }

  open({ initialSkin = '', isNewUnlock = false, teaseLocked = false, stageTitle = '', firstTryRate = null, progress = null, onClosed = null } = {}) {
    if (!this.overlayEl) return;
    this.close({ silent: true });

    const prog = progress || this.getProgress() || {};
    const unlocked = getUnlockedEggySkins(prog);
    const unlockedSet = new Set(unlocked);

    let chosenSkin = teaseLocked
      ? (initialSkin || 'yellow')
      : initialSkin && unlockedSet.has(initialSkin)
      ? initialSkin
      : (unlocked[0] || (initialSkin || 'yellow'));
    this.activeSkin = chosenSkin;
    this.isFrozen = false;
    this.isPhoenix = false;
    this.onClosed = typeof onClosed === 'function' ? onClosed : null;

    const previewLocked = !teaseLocked && unlocked.length === 0 && !unlockedSet.has(chosenSkin);
    const activeMeta = findEggyMetaBySkin(chosenSkin);
    const ratePct = typeof firstTryRate === 'number' ? Math.round(firstTryRate * 100) : null;

    const bannerText = teaseLocked
      ? `😜 ${activeMeta.emoji} ${activeMeta.name}出来露个脸馋馋你！${stageTitle ? `（${stageTitle} ` : ''}一次独立正确率 ${ratePct ?? 0}%，还差一点到 75%+，所以被锁进防搓玻璃罩啦——现在不能点也不能揉哦！${stageTitle ? '）' : ''}`
      : isNewUnlock
      ? `🎉 恭喜解锁超时空访客【${activeMeta.emoji} ${activeMeta.name} · ${activeMeta.tag}】！${stageTitle ? `（${stageTitle} 独立正确率 ${ratePct ?? 100}%）` : ''}`
      : previewLocked
      ? '✨ 在第 2、4、5、6、7 关冲到 75%+ 一次独立正确率，就能永久召唤蛋仔五小只来揉捏解压哦！先偷看一眼吧～'
      : `🥚 基地蛋仔盲盒已收集 ${unlocked.length} / 6 只 · 点蛋仔能揉捏凹陷，按按钮玩梗互动！`;

    const chipsHtml = EGGY_UNLOCK_MAP.map((item) => {
      const hasIt = !teaseLocked && unlockedSet.has(item.skin);
      const isCur = item.skin === chosenSkin;
      const lockedTitle = hasIt ? `${item.name} · ${item.tag}` : `🔒 ${item.ruleText}`;
      return `
        <button
          type="button"
          class="eggy-skin-chip ${isCur ? 'active' : ''} ${hasIt ? '' : 'is-locked'}"
          data-eggy-skin="${item.skin}"
          data-eggy-unlocked="${hasIt ? '1' : '0'}"
          ${teaseLocked ? 'disabled' : ''}
          title="${esc(lockedTitle)}"
        >
          <span>${hasIt ? item.emoji : '🔒'}</span>
          <strong>${esc(item.name)}</strong>
        </button>
      `;
    }).join('');

    this.overlayEl.innerHTML = `
      <div class="eggy-guest-card ${teaseLocked ? 'is-tease-card' : ''}">
        <div class="eggy-guest-head">
          <div>
            <span class="zone-pill ${teaseLocked ? '' : 'gold'}">${teaseLocked ? '🔒 隔着玻璃罩偷看' : '🥚 超时空蛋仔来探班'}</span>
            <h3 id="eggy-guest-title">${activeMeta.emoji} ${esc(activeMeta.name)} · <small>${esc(activeMeta.tag)}</small></h3>
          </div>
          <button type="button" id="btn-eggy-close" class="tool-btn clear-btn" style="min-height:38px;padding:6px 14px;">✕ 关闭</button>
        </div>

        <div class="eggy-guest-banner ${isNewUnlock ? 'is-new' : ''} ${teaseLocked ? 'is-tease' : ''}">${esc(bannerText)}</div>

        <div class="eggy-canvas-wrap ${teaseLocked ? 'is-tease-wrap' : ''}">
          <canvas id="eggy-guest-canvas" class="${teaseLocked ? 'is-tease-locked' : ''}" width="420" height="360"></canvas>
          ${
            teaseLocked
              ? `<div id="eggy-tease-shield" class="eggy-tease-shield" role="button" aria-label="防搓揉玻璃罩">
                   <div class="ets-glare"></div>
                   <div class="ets-lock-pill">🔒 玻璃罩保护中 · 不能点不能揉</div>
                   <div id="ets-bubble" class="ets-bubble">😜 隔着玻璃罩搓不到我呀！下把冲 75%+ 再来揉！</div>
                 </div>`
              : `<div class="eggy-drag-hint">👆 手指拖动/戳一戳蛋仔，会软绵绵凹陷弹飞哦！</div>`
          }
        </div>

        <div class="eggy-action-row">
          <button type="button" class="eggy-act-btn ${teaseLocked ? 'is-disabled-lock' : ''}" id="btn-eggy-slap" ${teaseLocked ? 'disabled' : ''}>${teaseLocked ? '🔒' : '🐟'} 咸鱼拍晕</button>
          <button type="button" class="eggy-act-btn ${teaseLocked ? 'is-disabled-lock' : ''}" id="btn-eggy-roll" ${teaseLocked ? 'disabled' : ''}>${teaseLocked ? '🔒' : '🌀'} 滚蛋冲刺</button>
          <button type="button" class="eggy-act-btn ${teaseLocked ? 'is-disabled-lock' : ''}" id="btn-eggy-freeze" ${teaseLocked ? 'disabled' : ''}>${teaseLocked ? '🔒' : '❄️'} 冰冻破冰</button>
          <button type="button" class="eggy-act-btn is-gold ${teaseLocked ? 'is-disabled-lock' : ''}" id="btn-eggy-phoenix" ${teaseLocked ? 'disabled' : ''}>${teaseLocked ? '🔒' : '👑'} 凤凰变身</button>
        </div>

        <div class="eggy-skin-row">${chipsHtml}</div>
        ${
          teaseLocked
            ? `<button type="button" id="btn-eggy-tease-ok" class="tool-btn primary-fire-btn eggy-tease-cta">🔥 哼！下把一定冲到 75%+ 把你抱出来揉！</button>`
            : `<div id="eggy-lock-tip" class="eggy-lock-tip">${previewLocked ? `🔓 试玩预览中 · 通关第 2 关一次正确率 ≥ 75% 永久解锁【蛋小黄】` : `当前收集进度：${unlocked.length} / 6`}</div>`
        }
      </div>
    `;

    this.overlayEl.classList.remove('hidden');

    const canvasEl = document.getElementById('eggy-guest-canvas');
    const api = window.EggyAcademy;
    if (canvasEl && api && typeof api.Eggy3DStage === 'function') {
      try {
        this.stage = new api.Eggy3DStage(canvasEl, {
          skin: chosenSkin,
          lightTheme: false,
          onSquish: () => {
            if (teaseLocked) return;
            try { api.SFX?.play('squish'); } catch (_e) {}
          },
          onIceBreak: () => {
            if (teaseLocked) return;
            this.isFrozen = false;
            try { api.SFX?.play('shatter'); } catch (_e) {}
            const tip = document.getElementById('eggy-lock-tip');
            if (tip) tip.textContent = '💥 咔嚓！冰块破开啦！';
          }
        });
        if (teaseLocked) {
          this.stage.act?.({ skin: chosenSkin, expr: 'happy', anim: 'bounce' });
          this.teaseAnimTimer = window.setInterval(() => {
            if (!this.stage) return;
            this.stage.act?.({ skin: chosenSkin, expr: 'happy', anim: 'bounce' });
          }, 2400);
        } else if (isNewUnlock) {
          try { api.SFX?.play('gacha'); } catch (_e) {}
          this.stage.act?.({ skin: chosenSkin, expr: 'happy', anim: 'bounce' });
        }
      } catch (_err) {
        this.stage = null;
      }
    } else if (canvasEl) {
      const ctx = canvasEl.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffd54f';
        ctx.font = 'bold 20px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`${activeMeta.emoji} ${activeMeta.name}`, canvasEl.width / 2, canvasEl.height / 2);
      }
    }

    this.overlayEl.onclick = (e) => {
      if (e.target === this.overlayEl) this.close();
    };
    document.getElementById('btn-eggy-close')?.addEventListener('click', () => this.close());
    document.getElementById('btn-eggy-tease-ok')?.addEventListener('click', () => this.close());

    const shieldEl = document.getElementById('eggy-tease-shield');
    if (shieldEl) {
      const teaseLines = [
        '😜 玻璃罩锁死啦，戳不到我呀！',
        '😝 差一点到 75%+，下把加油哦！',
        '🔒 不能点也不能揉，快去冲高分吧！'
      ];
      let teaseIdx = 0;
      shieldEl.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        shieldEl.classList.remove('is-shake');
        void shieldEl.offsetWidth;
        shieldEl.classList.add('is-shake');
        const msg = teaseLines[teaseIdx % teaseLines.length];
        teaseIdx += 1;
        const bEl = document.getElementById('ets-bubble');
        if (bEl) bEl.textContent = msg;
        this.onToast(msg, 2000);
      });
    }

    document.getElementById('btn-eggy-slap')?.addEventListener('click', () => {
      if (!this.stage) return;
      try { api?.SFX?.play('slap'); } catch (_e) {}
      this.stage.triggerSlap?.();
    });
    document.getElementById('btn-eggy-roll')?.addEventListener('click', () => {
      if (!this.stage) return;
      try { api?.SFX?.play('roll'); } catch (_e) {}
      this.stage.triggerRoll?.();
    });
    document.getElementById('btn-eggy-freeze')?.addEventListener('click', () => {
      if (!this.stage) return;
      this.isFrozen = !this.isFrozen;
      try { api?.SFX?.play(this.isFrozen ? 'ice' : 'boing'); } catch (_e) {}
      this.stage.toggleFreeze?.();
    });
    document.getElementById('btn-eggy-phoenix')?.addEventListener('click', () => {
      if (!this.stage) return;
      this.isPhoenix = !this.isPhoenix;
      try { api?.SFX?.play('crown'); } catch (_e) {}
      this.stage.togglePhoenix?.();
    });

    this.overlayEl.querySelectorAll('[data-eggy-skin]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sk = btn.getAttribute('data-eggy-skin');
        const hasIt = btn.getAttribute('data-eggy-unlocked') === '1';
        const meta = findEggyMetaBySkin(sk);
        const tipEl = document.getElementById('eggy-lock-tip');
        if (!hasIt) {
          if (tipEl) tipEl.textContent = `🔒 解锁【${meta.name}】条件：${meta.ruleText}`;
          this.onToast(`🔒 ${meta.name} 还没解锁：${meta.ruleText}`, 2800);
          return;
        }
        this.activeSkin = sk;
        this.isFrozen = false;
        this.isPhoenix = false;
        this.overlayEl.querySelectorAll('[data-eggy-skin]').forEach((b) => {
          b.classList.toggle('active', b.getAttribute('data-eggy-skin') === sk);
        });
        const titleEl = document.getElementById('eggy-guest-title');
        if (titleEl) {
          titleEl.innerHTML = `${meta.emoji} ${esc(meta.name)} · <small>${esc(meta.tag)}</small>`;
        }
        if (tipEl) tipEl.textContent = `当前收集进度：${unlocked.length} / 6 · 已切换为 ${meta.name}`;
        try { api?.SFX?.play('eggy'); } catch (_e) {}
        this.stage?.act?.({ skin: sk, expr: 'default', anim: 'bounce' });
      });
    });

    this.escHandler = (e) => {
      if (e.key === 'Escape') this.close();
    };
    document.addEventListener('keydown', this.escHandler);
  }

  close({ silent = false } = {}) {
    if (this.teaseAnimTimer) {
      window.clearInterval(this.teaseAnimTimer);
      this.teaseAnimTimer = null;
    }
    if (this.escHandler) {
      document.removeEventListener('keydown', this.escHandler);
      this.escHandler = null;
    }
    if (this.stage) {
      try {
        if (typeof this.stage.destroy === 'function') this.stage.destroy();
      } catch (_e) {}
      this.stage = null;
    }
    if (this.overlayEl) {
      this.overlayEl.onclick = null;
      this.overlayEl.classList.add('hidden');
      this.overlayEl.innerHTML = '';
    }
    if (!silent && this.onClosed) {
      const fn = this.onClosed;
      this.onClosed = null;
      fn();
    } else if (silent) {
      this.onClosed = null;
    }
  }
}
