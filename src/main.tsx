import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

async function clearStaleCachesAndSW(): Promise<void> {
  if ('serviceWorker' in navigator) {
    try {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    } catch {
      // Ignore unregister errors
    }
  }
  if ('caches' in window) {
    try {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((k) => window.caches.delete(k)));
    } catch {
      // Ignore cache delete errors
    }
  }
}

const APP_CACHE_VERSION = 'ksl_v15_firestore_live';

if (import.meta.env.PROD) {
  // Flush any older cached bundle (such as earlier overlay builds) once per browser
  try {
    if (window.localStorage.getItem('ksl_sw_ver') !== APP_CACHE_VERSION) {
      window.localStorage.setItem('ksl_sw_ver', APP_CACHE_VERSION);
      void clearStaleCachesAndSW().finally(() => {
        window.location.reload();
      });
    }
  } catch {
    // Ignore storage errors
  }

  // Register service worker in production so Android Chrome enables app install prompt
  let updateSW: (reloadPage?: boolean) => Promise<void> = async () => {};
  updateSW = registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, reg) {
      if (reg) {
        void reg.update().catch(() => undefined);
      }
    },
    onNeedRefresh() {
      void updateSW(true);
    },
  });
} else {
  // In preview/dev mode, remove any leftover SW so Vite CSS updates never get stale
  void clearStaleCachesAndSW();
}

// Self-healing guard: if a stale SW/cache ever serves HTML without its matching CSS,
// clear SW caches and reload once automatically.
if (typeof window !== 'undefined') {
  const triggerOneShotRecovery = () => {
    try {
      if (window.sessionStorage.getItem('ksl_css_recover')) return;
      window.sessionStorage.setItem('ksl_css_recover', '1');
      void clearStaleCachesAndSW().finally(() => {
        window.location.reload();
      });
    } catch {
      // Ignore recovery check errors
    }
  };

  window.addEventListener(
    'error',
    (event) => {
      const target = event.target as HTMLElement | null;
      if (target && target.tagName === 'LINK') {
        const rel = (target.getAttribute('rel') || '').toLowerCase();
        if (rel === 'stylesheet') {
          triggerOneShotRecovery();
        }
      }
    },
    true
  );

  window.addEventListener('load', () => {
    window.setTimeout(() => {
      try {
        const bg = window.getComputedStyle(document.body).backgroundColor;
        const isUnstyled =
          bg === 'rgba(0, 0, 0, 0)' ||
          bg === 'transparent' ||
          bg === 'rgb(255, 255, 255)';
        if (isUnstyled) {
          triggerOneShotRecovery();
        } else {
          window.sessionStorage.removeItem('ksl_css_recover');
        }
      } catch {
        // Ignore recovery check errors
      }
    }, 350);
  });
}

createRoot(document.getElementById('root')!).render(<App />);
