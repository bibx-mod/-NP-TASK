const SCRIPT_TAG_ID_PREFIX = 'nptask-ad-script-';

// Keep a single primary ClickAd spot (removing 3 duplicate popunder IDs that stacked redirects)
const PRIMARY_ONCLICKA_ID = '472367';
const BICEA_SCRIPT_SRC = 'https://bicea.org/14/f59ab8136a6acd2a03f1c6fd398991c0';

// Stagger script initialization so banners, video ads, and network tags never collide at 30s
const BICEA_STAGGER_MS = 6000;
const ONCLICKA_STAGGER_MS = 45000;
const THIRD_PARTY_POPUP_COOLDOWN_MS = 75000;

let loaded = false;
let allowExplicitPopupUntil = 0;
let lastProtectedInteractionAt = 0;
let lastThirdPartyPopupAt = 0;
let adModalActiveCount = 0;
let originalWindowOpen: typeof window.open | null = null;
let guardCleanup: (() => void) | null = null;

function isAdModalOpen(): boolean {
  if (typeof document === 'undefined') return false;
  return document.body.dataset.nptaskAdOpen === 'true' || adModalActiveCount > 0;
}

/**
 * Marks fullscreen ad modals (30s Auto Video Ad, Watch Ad, Check-in Ad) as active
 * so no third-party overlays, popups, or redirects can appear at the same time.
 */
export function setAdModalActive(active: boolean) {
  if (active) {
    adModalActiveCount += 1;
  } else {
    adModalActiveCount = Math.max(0, adModalActiveCount - 1);
  }
  if (typeof document !== 'undefined') {
    document.body.dataset.nptaskAdOpen = adModalActiveCount > 0 ? 'true' : 'false';
  }
}

/**
 * Temporarily permits window.open for explicit user clicks on Np Task sponsor/task buttons.
 */
export function allowNextAppPopup(windowMs = 1500) {
  allowExplicitPopupUntil = Math.max(allowExplicitPopupUntil, Date.now() + windowMs);
}

function isProtectedTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      '[data-no-direct-ad="true"], button, a[href^="/"], nav, header, form, input, textarea, select, label, [role="tab"], [role="dialog"]'
    )
  );
}

function installRedirectAndClickGuard(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }
  if (guardCleanup) return guardCleanup;

  originalWindowOpen = window.open.bind(window);

  window.open = function guardedWindowOpen(
    url?: string | URL,
    target?: string,
    features?: string
  ): Window | null {
    const now = Date.now();
    const isExplicitAppClick = now <= allowExplicitPopupUntil;

    if (!isExplicitAppClick) {
      // Never pop up anything while the 30s Video Ad / Watch Ad / Check-in Ad is open
      if (isAdModalOpen()) {
        return null;
      }
      // Never redirect when the user clicked Close (X), Nav, Menu, Form, or UI Buttons
      if (now - lastProtectedInteractionAt < 1400) {
        return null;
      }
      // Strictly throttle unsolicited third-party popups so redirects don't spam every click
      if (now - lastThirdPartyPopupAt < THIRD_PARTY_POPUP_COOLDOWN_MS) {
        return null;
      }
      lastThirdPartyPopupAt = now;
    }

    // Force external popups into a new tab (_blank) so current app tab never navigates away
    const safeTarget = !target || target === '_self' || target === '_top' || target === '_parent'
      ? '_blank'
      : target;
    const safeFeatures = features
      ? `${features},noopener,noreferrer`
      : 'noopener,noreferrer';

    try {
      return originalWindowOpen ? originalWindowOpen(url, safeTarget, safeFeatures) : null;
    } catch {
      return null;
    }
  };

  const onCaptureInteraction = (e: Event) => {
    if (isAdModalOpen() || isProtectedTarget(e.target)) {
      lastProtectedInteractionAt = Date.now();
    }
  };

  const onRootBubbleStop = (e: Event) => {
    if (isAdModalOpen() || isProtectedTarget(e.target)) {
      lastProtectedInteractionAt = Date.now();
      // React already handled the click on #root; stop third-party document/window listeners
      e.stopPropagation();
    }
  };

  const rootEl = document.getElementById('root');
  window.addEventListener('pointerdown', onCaptureInteraction, { capture: true, passive: true });
  window.addEventListener('touchstart', onCaptureInteraction, { capture: true, passive: true });
  window.addEventListener('click', onCaptureInteraction, { capture: true, passive: true });
  if (rootEl) {
    rootEl.addEventListener('click', onRootBubbleStop);
    rootEl.addEventListener('touchend', onRootBubbleStop);
  }

  guardCleanup = () => {
    window.removeEventListener('pointerdown', onCaptureInteraction, true);
    window.removeEventListener('touchstart', onCaptureInteraction, true);
    window.removeEventListener('click', onCaptureInteraction, true);
    if (rootEl) {
      rootEl.removeEventListener('click', onRootBubbleStop);
      rootEl.removeEventListener('touchend', onRootBubbleStop);
    }
    if (originalWindowOpen) {
      window.open = originalWindowOpen;
      originalWindowOpen = null;
    }
    guardCleanup = null;
  };

  return guardCleanup;
}

/**
 * Loads staggered external ad network scripts ONLY after login and arms
 * our Redirect & Overlay Guard so closing ads, pressing Back, or tapping UI
 * buttons never redirects or restarts the app.
 */
export function loadUserAdNetworks(): () => void {
  if (typeof document === 'undefined') return () => {};

  const cleanupGuard = installRedirectAndClickGuard();
  const timers: Array<ReturnType<typeof setTimeout>> = [];

  if (!loaded) {
    loaded = true;

    // 1) Stagger Bicea script after initial home interaction
    const tBicea = setTimeout(() => {
      const biceaId = `${SCRIPT_TAG_ID_PREFIX}bicea-main`;
      if (!document.getElementById(biceaId)) {
        const script = document.createElement('script');
        script.id = biceaId;
        script.async = true;
        script.setAttribute('data-cfasync', 'false');
        script.src = BICEA_SCRIPT_SRC;
        document.head.appendChild(script);
      }
    }, BICEA_STAGGER_MS);
    timers.push(tBicea);

    // 2) Stagger single ClickAd script well after the first 30s Video Ad cycle
    const tOnclicka = setTimeout(() => {
      const id = `${SCRIPT_TAG_ID_PREFIX}onclicka-${PRIMARY_ONCLICKA_ID}`;
      if (!document.getElementById(id)) {
        const script = document.createElement('script');
        script.id = id;
        script.async = true;
        script.src = 'https://js.onclckmn.com/static/onclicka.js';
        script.setAttribute('data-admpid', PRIMARY_ONCLICKA_ID);
        document.head.appendChild(script);
      }
    }, ONCLICKA_STAGGER_MS);
    timers.push(tOnclicka);

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/wpushorg-sw.js', { scope: '/ps/' })
        .catch(() => {
          // Ignore registration errors in restricted preview/dev environments
        });
    }
  }

  return () => {
    timers.forEach((t) => clearTimeout(t));
    cleanupGuard();

    const onclickEl = document.getElementById(
      `${SCRIPT_TAG_ID_PREFIX}onclicka-${PRIMARY_ONCLICKA_ID}`
    );
    if (onclickEl) onclickEl.remove();

    const biceaEl = document.getElementById(`${SCRIPT_TAG_ID_PREFIX}bicea-main`);
    if (biceaEl) biceaEl.remove();

    loaded = false;
  };
}
