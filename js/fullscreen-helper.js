// ============================================================================
// fullscreen-helper.js — 全站统一一键全屏系统（PWA Standalone + Fullscreen API）
// - 使用 document 事件委托，自动覆盖动态渲染的影院、迷宫与 Boss 战顶栏按钮
// - 监听 fullscreenchange / webkitfullscreenchange 实时同步所有按钮文案与样式
// - 防御式兼容无 DOM 的 Node 模块校验环境
// ============================================================================

let fsInitialized = false;
let fsToastHandler = null;

export function isFullscreenActive() {
  if (typeof document === 'undefined') return false;
  return Boolean(
    document.fullscreenElement ||
      document.webkitFullscreenElement ||
      document.mozFullScreenElement ||
      document.msFullscreenElement
  );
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
  return Boolean(
    el.requestFullscreen ||
      el.webkitRequestFullscreen ||
      el.mozRequestFullScreen ||
      el.msRequestFullscreen
  );
}

export function syncAllFullscreenButtons() {
  if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return;
  const active = isFullscreenActive();
  document.querySelectorAll('[data-fullscreen-toggle]').forEach((btn) => {
    const enterText = btn.getAttribute('data-fs-enter') || '⛶ 全屏';
    const exitText = btn.getAttribute('data-fs-exit') || '🗗 退出全屏';
    btn.textContent = active ? exitText : enterText;
    btn.classList.toggle('is-fs-active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    btn.setAttribute('title', active ? '退出全屏显示' : '一键切换无地址栏全屏');
  });
}

function showGuide(message, customToast) {
  const fn = customToast || fsToastHandler;
  if (typeof fn === 'function') {
    fn(message);
  }
}

export async function toggleFullscreen({ onToast } = {}) {
  if (typeof document === 'undefined') return false;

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
      syncAllFullscreenButtons();
      return false;
    } catch (_err) {
      syncAllFullscreenButtons();
      return isFullscreenActive();
    }
  }

  if (isStandalonePwa()) {
    showGuide('✅ 当前已处于无标题栏全屏应用模式！', onToast);
    syncAllFullscreenButtons();
    return true;
  }

  const el = document.documentElement;
  if (!canUseFullscreenApi() || !el) {
    showGuide(
      '📱 当前浏览器不支持网页一键隐藏地址栏：请点浏览器【分享 / ⋮】→【添加到主屏幕】，从桌面图标打开即可 100% 真全屏！',
      onToast
    );
    return false;
  }

  let entered = false;
  try {
    if (el.requestFullscreen) {
      try {
        await el.requestFullscreen({ navigationUI: 'hide' });
      } catch (_optErr) {
        await el.requestFullscreen();
      }
      entered = true;
    } else if (el.webkitRequestFullscreen) {
      await el.webkitRequestFullscreen();
      entered = true;
    } else if (el.mozRequestFullScreen) {
      await el.mozRequestFullScreen();
      entered = true;
    } else if (el.msRequestFullscreen) {
      await el.msRequestFullscreen();
      entered = true;
    }
  } catch (_err) {
    entered = false;
  }

  if (entered) {
    try {
      if (
        typeof screen !== 'undefined' &&
        screen.orientation &&
        typeof screen.orientation.lock === 'function'
      ) {
        screen.orientation.lock('landscape').catch(() => {});
      }
    } catch (_e) {
      // 某些桌面/平板浏览器会拒绝方向锁定，静默忽略
    }
    syncAllFullscreenButtons();
    return true;
  }

  showGuide(
    '📱 当前浏览器不支持网页一键隐藏地址栏：请点浏览器【分享 / ⋮】→【添加到主屏幕】，从桌面图标打开即可 100% 真全屏！',
    onToast
  );
  syncAllFullscreenButtons();
  return false;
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

  document.addEventListener('click', (e) => {
    const target = e.target && typeof e.target.closest === 'function' ? e.target.closest('[data-fullscreen-toggle]') : null;
    if (!target) return;
    e.preventDefault();
    toggleFullscreen();
  });

  ['fullscreenchange', 'webkitfullscreenchange', 'mozfullscreenchange', 'MSFullscreenChange'].forEach((evt) => {
    document.addEventListener(evt, () => {
      syncAllFullscreenButtons();
    });
  });

  syncAllFullscreenButtons();
}
