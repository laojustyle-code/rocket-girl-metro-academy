// ============================================================================
// pwa-install-helper.js — Super Haley 桌面图标一键安装 / iPad & 安卓平板引导
// - 注册零缓存隐患 Service Worker (./sw.js?v=v56)，满足 Chromium PWA 安装条件
// - 已从桌面独立窗口启动时自动隐藏「📲 发送到桌面」按钮
// ============================================================================

let deferredPromptEvent = null;

function isStandaloneMode() {
  try {
    if (window.matchMedia && (window.matchMedia('(display-mode: standalone)').matches || window.matchMedia('(display-mode: fullscreen)').matches)) {
      return true;
    }
    if (window.navigator.standalone === true) return true;
  } catch (_err) {}
  return false;
}

function detectTabletKind() {
  const ua = String(navigator.userAgent || '');
  const isIPad = /iPad/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  const isIOS = isIPad || /iPhone|iPod/i.test(ua);
  if (isIOS) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

function ensureGuideOverlay() {
  let el = document.getElementById('pwa-install-guide-overlay');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'pwa-install-guide-overlay';
  el.className = 'pwa-guide-overlay hidden';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', '把 Super Haley 发送到平板桌面');
  document.body.appendChild(el);
  return el;
}

function openGuideModal({ onToast } = {}) {
  const overlay = ensureGuideOverlay();
  const kind = detectTabletKind();
  const iosActive = kind === 'ios';
  const androidActive = kind === 'android' || kind === 'desktop';

  overlay.innerHTML = `
    <div class="pwa-guide-card">
      <button type="button" id="btn-pwa-guide-close" class="pwa-guide-close" aria-label="关闭">✕</button>
      <div class="pwa-guide-preview">
        <div class="pwa-icon-frame">
          <img src="assets/img/app-icon-512.png?v=v56" alt="Super Haley 桌面图标" class="pwa-preview-img" />
        </div>
        <span class="pwa-icon-caption">Super Haley</span>
      </div>
      <div class="pwa-guide-copy">
        <h2>📲 把 Super Haley 放到平板桌面</h2>
        <p class="pwa-guide-sub">以后不用开浏览器找网址！点桌面上的超英头像直接<strong>全屏无地址栏启动</strong>，像真正 App 一样爽！</p>

        <div class="pwa-steps-grid">
          <div class="pwa-step-box ${androidActive ? 'is-recommended' : ''}">
            <div class="pwa-step-title">🤖 安卓平板（Chrome / Edge / 系统浏览器）${androidActive ? '<span class="zone-pill gold">推荐</span>' : ''}</div>
            <ol>
              <li>点浏览器右上角 <strong>⋮</strong> 或底部 <strong>≡ 菜单</strong></li>
              <li>选 <strong>「安装应用」</strong> 或 <strong>「添加到主屏幕」</strong></li>
              <li>点确认 <strong>「添加」</strong>，回桌面就能看到酷炫头像！</li>
            </ol>
          </div>
          <div class="pwa-step-box ${iosActive ? 'is-recommended' : ''}">
            <div class="pwa-step-title">🍎 iPad（Safari 浏览器）${iosActive ? '<span class="zone-pill gold">当前设备</span>' : ''}</div>
            <ol>
              <li>点右上角 <strong>「分享 ⬆️」</strong> 按钮</li>
              <li>往下滑选 <strong>「添加到主屏幕」</strong></li>
              <li>右上角点 <strong>「添加」</strong> 即可完成！</li>
            </ol>
          </div>
        </div>

        <div class="pwa-guide-actions">
          <button type="button" id="btn-pwa-guide-ok" class="tool-btn primary-fire-btn" style="min-height:46px;padding:8px 24px;">👌 学会啦</button>
        </div>
      </div>
    </div>
  `;

  const close = () => overlay.classList.add('hidden');
  overlay.classList.remove('hidden');
  overlay.querySelector('#btn-pwa-guide-close')?.addEventListener('click', close);
  overlay.querySelector('#btn-pwa-guide-ok')?.addEventListener('click', () => {
    close();
    if (onToast) onToast('✨ 从桌面点开 Super Haley 头像就会全屏启动哦！', 3000);
  });
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close();
  });
}

export function initPwaInstallHelper({ onInstalled = null, onToast = null } = {}) {
  const btn = document.getElementById('btn-pwa-install-role');

  if ('serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
    window.addEventListener(
      'load',
      () => {
        navigator.serviceWorker.register('./sw.js?v=v56').catch(() => {});
      },
      { once: true }
    );
  }

  const syncBtnVisibility = () => {
    if (!btn) return;
    if (isStandaloneMode()) {
      btn.classList.add('hidden');
    } else {
      btn.classList.remove('hidden');
    }
  };
  syncBtnVisibility();

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPromptEvent = e;
    syncBtnVisibility();
  });

  window.addEventListener('appinstalled', () => {
    deferredPromptEvent = null;
    if (btn) btn.classList.add('hidden');
    if (onToast) onToast('🎉 已成功把 Super Haley 放到桌面！回桌面找酷炫头像吧！', 4000);
    if (typeof onInstalled === 'function') onInstalled();
  });

  if (btn && btn.dataset.pwaBound !== '1') {
    btn.dataset.pwaBound = '1';
    btn.addEventListener('click', async () => {
      if (deferredPromptEvent) {
        try {
          await deferredPromptEvent.prompt();
          const choice = await deferredPromptEvent.userChoice;
          if (choice && choice.outcome === 'accepted') {
            deferredPromptEvent = null;
            return;
          }
        } catch (_err) {
          // 回退到图文指引
        }
      }
      openGuideModal({ onToast });
    });
  }
}
