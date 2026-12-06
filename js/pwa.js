/* =========================================================
   CINEVRA - js/pwa.js
   Daftarin Service Worker (./sw.js) biar app bisa di-install
   sebagai PWA dan tetap jalan mulus waktu offline.
   ========================================================= */
(function () {
  if (!('serviceWorker' in navigator)) return;
  if (typeof location === 'undefined' || location.protocol === 'file:') return;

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
})();
