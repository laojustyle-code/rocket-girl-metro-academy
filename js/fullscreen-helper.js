// ============================================================================
// fullscreen-helper.js — 全站统一双模一键全屏系统（v29）
// 1) 原生 Fullscreen API（同步用户手势调用 + 160ms 真实状态核验，不丢 Transient Activation）
// 2) 网页沉浸扩屏兜底（html.immersive-expand，0 延迟撑满浏览器窗口，iPad / 微信同样立竿见影）
// 3) 顶层可视化 PWA 引导卡（z-index: 10050，自动按 iPad Safari / 微信 / 安卓平板分流）
// 4) Android beforeinstallprompt 一键安装桌面全屏 App + 视频原生全屏快捷入口
// - 完全兼容原导出函数签名与无 DOM 的 Node 模块校验环境
// ============================================================================

const SESSION_EXIT_KEY = 'rg_fs_user_exited_v1';
const SESSION_HIDE_GUIDE_KEY = 'rg_fs_hide_guide_v1';

let fsInitialized = false;
let fsToastHandler = null;
let deferredInstallPrompt = null;
let immersiveExpanded = false;
let pendingManualAttempt = false;

function readSessionFlag(key) {
  try {
    return window.sessionStorage.getItem(key) === '1';
  } catch (_err) {
    return false;
  }
}

function writeSessionFlag(key, val) {
  try {
    if (val) window.sessionStorage.setItem(key, '1');
    else window.sessionStorage.removeItem(key);
  } catch (_err) {
    // 某些隐私模式禁用 sessionStorage，静默忽略
  }
}

function detectEnvInfo() {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const platform = typeof navigator !== 'undefined' ? navigator.platform || '' : '';
  const maxTouchPoints = typeof navigator !== 'undefined' ? Number(navigator.maxTouchPoints || 0) : 0;
  const isWechat = /MicroMessenger/i.test(ua);
  const isIOS = /iPad|iPhone|iPod/i.test(ua) || (platform === 'MacIntel' && maxTouchPoints > 1);
  const isAndroid = /Android|HarmonyOS|OpenHarmony/i.test(ua);
  const isSafari = isIOS && /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua);
  return { isWechat, isIOS, isAndroid, isSafari, ua };
}

function findPlayableVideoForNativeFs() {
  if (typeof document === 'undefined') return null;
  const ids = ['cinema-movie-video', 'holiday-egg-video'];
  for (const id of ids) {
    const v = document.getElementById(id);
    if (!v || v.offsetParent === null) continue;
    if (typeof v.webkitEnterFullscreen === 'function' || typeof v.requestFullscreen === 'function') {
      return v;
    }
  }
  return null;
}

export function isFullscreenActive() {
  if (typeof document === 'undefined') return false;
  return Boolean(
    document.fullscreenElement ||
      document.webkitFullscreenElement ||
      document.mozFullScreenElement ||
      document.msFullscreenElement
  );
}

export function isImmersiveExpanded() {
  if (typeof document === 'undefined') return false;
  return Boolean(
    immersiveExpanded ||
      (document.documentElement && document.documentElement.classList.contains('immersive-expand'))
  );
}

export function isExpandedOrFullscreen() {
  return isFullscreenActive() || isImmersiveExpanded();
}

export function isStandalonePwa() {
  if (typeof window === 'undefined') return false;
  try {
    const mediaMatch =
      typeof window.matchMedia === 'function' &&
      (window.matchMedia('(display-mode: standalone)').matches ||
        window.matchMedia('(display-mode: fullscreen)').matches);
    const iosStandalone = Boolean(window.navigator && window.navigator.standalone);
    return Boolean(mediaMatch || iosStandalone);
  } catch (_err) {
    return false;
  }
}

export function canUseFullscreenApi() {
  if (typeof document === 'undefined') return false;
  const el = document.documentElement;
  if (!el) return false;
  const enabled =
    document.fullscreenEnabled !== undefined
      ? Boolean(document.fullscreenEnabled)
      : document.webkitFullscreenEnabled !== undefined
      ? Boolean(document.webkitFullscreenEnabled)
      : true;
  if (!enabled) return false;
  return Boolean(
    el.requestFullscreen ||
      el.webkitRequestFullscreen ||
      el.mozRequestFullScreen ||
      el.msRequestFullscreen
  );
}

export function setImmersiveExpand(enabled) {
  immersiveExpanded = Boolean(enabled);
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.classList.toggle('immersive-expand', immersiveExpanded);
  }
  syncAllFullscreenButtons();
  return immersiveExpanded;
}

export function syncAllFullscreenButtons() {
  if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return;
  const nativeActive = isFullscreenActive();
  const expandActive = !nativeActive && isImmersiveExpanded();
  const active = nativeActive || expandActive;
  document.querySelectorAll('[data-fullscreen-toggle]').forEach((btn) => {
    const enterText = btn.getAttribute('data-fs-enter') || '⛶ 全屏';
    const exitText = btn.getAttribute('data-fs-exit') || '🗗 退出全屏';
    const expandExitText = btn.getAttribute('data-fs-expand-exit') || '🗗 退出扩屏';
    btn.textContent = nativeActive ? exitText : expandActive ? expandExitText : enterText;
    btn.classList.toggle('is-fs-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    btn.setAttribute(
      'title',
      nativeActive
        ? '退出真全屏显示'
        : expandActive
        ? '已开启网页沉浸扩屏（点击退出）'
        : '一键切换全屏/网页沉浸扩屏'
    );
  });
}

function showGuideToast(message, customToast) {
  const fn = customToast || fsToastHandler;
  if (typeof fn === 'function') {
    fn(message);
  }
}

function closePwaGuideModal() {
  document.getElementById('fs-pwa-guide-modal')?.remove();
}

export function showFullscreenGuideModal() {
  if (typeof document === 'undefined' || !document.body) return;
  closePwaGuideModal();

  const env = detectEnvInfo();
  const activeVideo = findPlayableVideoForNativeFs();

  let title = '📲 一键变成 100% 零地址栏真全屏 App';
  let badge = '网页沉浸扩屏已开启';
  let stepsHtml = '';

  if (env.isWechat) {
    title = '🌐 先在默认浏览器打开，即可真全屏';
    stepsHtml = `
      <ol class="fs-guide-steps">
        <li><strong>第 1 步：</strong>点击当前屏幕右上角 <strong>「···」</strong> 菜单</li>
        <li><strong>第 2 步：</strong>选择 <strong>「在默认浏览器中打开 / 在 Safari 中打开」</strong>，再点全屏或添加到桌面即可隐藏地址栏！</li>
      </ol>
    `;
  } else if (env.isIOS) {
    title = '🍎 iPad / iPhone 2 步变 100% 真全屏';
    stepsHtml = `
      <ol class="fs-guide-steps">
        <li><strong>第 1 步：</strong>点浏览器右上角或底部的 <strong>「分享 ⬆️」</strong> 图标</li>
        <li><strong>第 2 步：</strong>往下滑点击 <strong>「添加到主屏幕」</strong> → 点右上角「添加」</li>
      </ol>
      <p class="fs-guide-note">以后直接从平板桌面点 <strong>「火箭女孩学院」</strong> 图标打开，<strong>地址栏和标题栏 100% 消失</strong>，就像原生平板 App！</p>
    `;
  } else {
    title = '📱 安卓 / 鸿蒙平板 2 步变 100% 真全屏';
    stepsHtml = `
      <ol class="fs-guide-steps">
        <li><strong>第 1 步：</strong>点浏览器菜单 <strong>「⋮ / ≡」</strong></li>
        <li><strong>第 2 步：</strong>选择 <strong>「添加到主屏幕 / 安装应用」</strong> 或 <strong>「全屏浏览」</strong></li>
      </ol>
      <p class="fs-guide-note">从桌面图标进入即可永久隐藏地址栏；目前浏览器内已为您自动开启<strong>沉浸扩屏模式</strong>，界面更大更清晰！</p>
    `;
  }

  const installBtnHtml = deferredInstallPrompt
    ? `<button id="btn-fs-pwa-install" type="button" class="tool-btn fs-guide-install-btn">📲 立即安装为桌面全屏 App</button>`
    : '';
  const videoBtnHtml = activeVideo
    ? `<button id="btn-fs-video-native" type="button" class="tool-btn fs-guide-video-btn">🎬 当前视频原生全屏播放</button>`
    : '';

  const modal = document.createElement('div');
  modal.id = 'fs-pwa-guide-modal';
  modal.className = 'fs-pwa-guide-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.innerHTML = `
    <div class="fs-guide-card">
      <div class="fs-guide-badge">${badge}</div>
      <h3 class="fs-guide-title">${title}</h3>
      <p class="fs-guide-sub">当前浏览器限制了网页直接隐藏地址栏，但<strong>已立刻为您开启「沉浸扩屏」释放最大画面</strong>。想彻底去掉地址栏，只需操作一次：</p>
      ${stepsHtml}
      <div class="fs-guide-actions">
        ${installBtnHtml}
        ${videoBtnHtml}
        <button id="btn-fs-guide-ok" type="button" class="tool-btn fs-guide-ok-btn">✅ 我知道了，先用扩屏模式玩</button>
      </div>
      <label class="fs-guide-opt">
        <input id="chk-fs-hide-guide" type="checkbox" />
        <span>本次访问不再弹出此提示</span>
      </label>
    </div>
  `;

  document.body.appendChild(modal);

  modal.addEventListener('click', (e) => {
    if (e.target === modal) closePwaGuideModal();
  });

  document.getElementById('btn-fs-guide-ok')?.addEventListener('click', () => {
    const chk = document.getElementById('chk-fs-hide-guide');
    if (chk && chk.checked) {
      writeSessionFlag(SESSION_HIDE_GUIDE_KEY, true);
    }
    closePwaGuideModal();
  });

  document.getElementById('btn-fs-pwa-install')?.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    try {
      await deferredInstallPrompt.prompt();
      deferredInstallPrompt = null;
    } catch (_err) {
      // 用户取消或浏览器拒绝
    }
    closePwaGuideModal();
  });

  document.getElementById('btn-fs-video-native')?.addEventListener('click', () => {
    const vid = findPlayableVideoForNativeFs();
    if (!vid) return;
    try {
      if (typeof vid.webkitEnterFullscreen === 'function') {
        vid.webkitEnterFullscreen();
      } else if (typeof vid.requestFullscreen === 'function') {
        vid.requestFullscreen();
      }
    } catch (_err) {
      // 静默忽略
    }
    closePwaGuideModal();
  });
}

function invokeNativeFullscreenSync() {
  const el = typeof document !== 'undefined' ? document.documentElement : null;
  if (!el || !canUseFullscreenApi()) {
    return { called: false, promise: null };
  }
  try {
    // 严格在同步用户点击栈内只调一次无参 API，避免 options reject 丢失 Transient User Activation
    if (typeof el.requestFullscreen === 'function') {
      return { called: true, promise: el.requestFullscreen() };
    }
    if (typeof el.webkitRequestFullscreen === 'function') {
      return { called: true, promise: el.webkitRequestFullscreen() };
    }
    if (typeof el.mozRequestFullScreen === 'function') {
      return { called: true, promise: el.mozRequestFullScreen() };
    }
    if (typeof el.msRequestFullscreen === 'function') {
      return { called: true, promise: el.msRequestFullscreen() };
    }
  } catch (_err) {
    return { called: false, promise: null };
  }
  return { called: false, promise: null };
}

function lockLandscapeSoft() {
  try {
    if (
      typeof screen !== 'undefined' &&
      screen.orientation &&
      typeof screen.orientation.lock === 'function'
    ) {
      screen.orientation.lock('landscape').catch(() => {});
    }
  } catch (_e) {
    // 静默忽略不支持方向锁定的浏览器
  }
}

function waitMs(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * 在用户点击「我是 Super Haley」等真实手势同步栈内静默尝试原生全屏（失败不弹打扰引导）
 */
export function tryAutoEnterFullscreen() {
  if (typeof document === 'undefined') return false;
  if (isFullscreenActive() || isStandalonePwa()) return true;
  if (readSessionFlag(SESSION_EXIT_KEY)) return false;
  if (!canUseFullscreenApi()) return false;

  const { called, promise } = invokeNativeFullscreenSync();
  if (!called) return false;
  if (promise && typeof promise.then === 'function') {
    promise
      .then(() => {
        if (isFullscreenActive()) {
          setImmersiveExpand(true);
          lockLandscapeSoft();
        }
      })
      .catch(() => {
        // 自动静默尝试失败时不做任何打扰
      });
  }
  return true;
}

export async function toggleFullscreen({ onToast } = {}) {
  if (typeof document === 'undefined') return false;

  // 若当前已处于原生全屏或沉浸扩屏，点击则统一退出
  if (isFullscreenActive() || isImmersiveExpanded()) {
    writeSessionFlag(SESSION_EXIT_KEY, true);
    setImmersiveExpand(false);
    closePwaGuideModal();
    if (isFullscreenActive()) {
      try {
        if (document.exitFullscreen) {
          await document.exitFullscreen();
        } else if (document.webkitExitFullscreen) {
          await document.webkitExitFullscreen();
        } else if (document.msExitFullscreen) {
          await document.msExitFullscreen();
        } else if (document.mozCancelFullScreen) {
          await document.mozCancelFullScreen();
        }
      } catch (_err) {
        // 静默忽略退出异常
      }
    }
    syncAllFullscreenButtons();
    return false;
  }

  // Standalone PWA 已是真全屏无地址栏模式
  if (isStandalonePwa()) {
    setImmersiveExpand(true);
    showGuideToast('✅ 当前已处于无标题栏真全屏应用模式！', onToast);
    return true;
  }

  // 立刻同步开启沉浸扩屏（0 延迟让页面撑满浏览器视口！）
  writeSessionFlag(SESSION_EXIT_KEY, false);
  setImmersiveExpand(true);

  // 同一同步点击栈内调用原生 Fullscreen API
  pendingManualAttempt = true;
  const { called, promise } = invokeNativeFullscreenSync();

  if (called) {
    if (promise && typeof promise.then === 'function') {
      try {
        await promise;
      } catch (_err) {
        // Promise 被拒时继续由下面的 isFullscreenActive() 核验分流
      }
    }
    // 部分 WebKit/安卓浏览器无 Promise 返回，留 160ms 让浏览器完成全屏切换后再核验
    if (!isFullscreenActive()) {
      await waitMs(160);
    }
  }
  pendingManualAttempt = false;

  if (isFullscreenActive()) {
    lockLandscapeSoft();
    syncAllFullscreenButtons();
    showGuideToast('✅ 已进入无地址栏真全屏沉浸模式！', onToast);
    return true;
  }

  // 原生全屏未能生效：保留已生效的沉浸扩屏 + 弹出顶层 2 步隐藏地址栏引导卡
  syncAllFullscreenButtons();
  showGuideToast('✨ 已开启网页沉浸扩屏，按提示 2 步即可隐藏地址栏！', onToast);
  if (!readSessionFlag(SESSION_HIDE_GUIDE_KEY)) {
    showFullscreenGuideModal();
  }
  return true;
}

export function initFullscreenSystem({ onToast } = {}) {
  if (typeof onToast === 'function') {
    fsToastHandler = onToast;
  }
  if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') {
    return;
  }
  if (fsInitialized) {
    syncAllFullscreenButtons();
    return;
  }
  fsInitialized = true;

  if (typeof window !== 'undefined') {
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
    });
    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      closePwaGuideModal();
    });
  }

  document.addEventListener('click', (e) => {
    const target =
      e.target && typeof e.target.closest === 'function'
        ? e.target.closest('[data-fullscreen-toggle]')
        : null;
    if (!target) return;
    e.preventDefault();
    toggleFullscreen();
  });

  ['fullscreenchange', 'webkitfullscreenchange', 'mozfullscreenchange', 'MSFullscreenChange'].forEach(
    (evt) => {
      document.addEventListener(evt, () => {
        if (!isFullscreenActive() && !pendingManualAttempt) {
          // 用户通过系统手势或 ESC 退出原生全屏时，同步退出沉浸扩屏保持状态一致
          immersiveExpanded = false;
          document.documentElement?.classList.remove('immersive-expand');
        }
        syncAllFullscreenButtons();
      });
    }
  );

  syncAllFullscreenButtons();
}
