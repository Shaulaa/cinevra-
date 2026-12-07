/* =========================================================
   CINEVRA - js/pwa.js
   Daftarin Service Worker (./sw.js) biar app bisa di-install
   sebagai PWA dan tetap jalan mulus waktu offline, plus banner
   install ringan saat browser memicu beforeinstallprompt.
   ========================================================= */
(function () {
  if (typeof location === 'undefined' || location.protocol === 'file:') return;

  if ('serviceWorker' in navigator) {
    function registerServiceWorker() {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // mode private ketat atau browser memblokir SW, lanjut normal aja
      });
    }

    if (document.readyState === 'complete') {
      registerServiceWorker();
    } else {
      window.addEventListener('load', registerServiceWorker, { once: true });
    }
  }

  // Banner install ringan (muncul cuma kalau browser mendukung & belum ditutup di sesi ini)
  const DISMISS_KEY = 'cinevra_install_dismissed';
  let deferredPrompt = null;
  let bannerEl = null;

  function isStandalone() {
    return (
      (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches) ||
      navigator.standalone === true
    );
  }

  function isDismissed() {
    try { return sessionStorage.getItem(DISMISS_KEY) === '1'; } catch { return false; }
  }

  function markDismissed() {
    try { sessionStorage.setItem(DISMISS_KEY, '1'); } catch {}
  }

  function removeBanner() {
    if (bannerEl) {
      bannerEl.remove();
      bannerEl = null;
    }
  }

  function showInstallBanner() {
    if (!deferredPrompt || bannerEl || isStandalone() || isDismissed() || !document.body) return;

    const banner = document.createElement('aside');
    banner.className = 'pwa-install-banner';
    banner.setAttribute('role', 'region');
    banner.setAttribute('aria-label', 'Install Cinevra app');

    const icon = document.createElement('img');
    icon.src = 'assets/images/icon-192.png';
    icon.alt = '';
    icon.width = 32;
    icon.height = 32;
    icon.className = 'pwa-install-banner__icon';

    const text = document.createElement('span');
    text.className = 'pwa-install-banner__text';
    text.textContent = 'Install Cinevra for faster access & offline lists';

    const installBtn = document.createElement('button');
    installBtn.type = 'button';
    installBtn.className = 'btn btn--primary pwa-install-banner__btn';
    installBtn.textContent = 'Install';
    installBtn.addEventListener('click', async () => {
      if (!deferredPrompt) return;
      const promptEvent = deferredPrompt;
      deferredPrompt = null;
      removeBanner();
      try {
        await promptEvent.prompt();
        await promptEvent.userChoice;
      } catch {
        // user membatalkan atau browser menolak prompt
      }
    });

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'pwa-install-banner__close';
    closeBtn.setAttribute('aria-label', 'Dismiss install prompt');
    closeBtn.innerHTML =
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
    closeBtn.addEventListener('click', () => {
      markDismissed();
      deferredPrompt = null;
      removeBanner();
    });

    banner.append(icon, text, installBtn, closeBtn);
    document.body.appendChild(banner);
    bannerEl = banner;
  }

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event;
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', showInstallBanner, { once: true });
    } else {
      showInstallBanner();
    }
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    removeBanner();
  });
})();
