import { allowNextAppPopup } from './adNetworkLoader';

export const TAP_CHALLENGE_DIRECT_LINK =
  'https://asiafilm.org/4/00c12b4fab0d77031585e997c84281cc';
export const RANDOM_DIRECT_LINK =
  'https://auctionr.org/4/967fdca8eb16de195ecb2e3be1fe378b';

export const DIRECT_LINKS = [
  TAP_CHALLENGE_DIRECT_LINK,
  RANDOM_DIRECT_LINK,
];

const LEGACY_DIRECT_HOSTS = ['uplcm.com', 'arwf.org'];

export function isLegacyDirectLink(url?: string): boolean {
  if (!url) return false;
  const lower = url.toLowerCase();
  return LEGACY_DIRECT_HOSTS.some((host) => lower.includes(host));
}

export function getRandomDirectLink(): string {
  return DIRECT_LINKS[Math.floor(Math.random() * DIRECT_LINKS.length)] || RANDOM_DIRECT_LINK;
}

/**
 * Opens a sponsored direct link ONLY when the user explicitly clicks
 * a dedicated Ad / Partner Offer / Tap Challenge Direct Link button,
 * or during a throttled non-intrusive random placement click.
 */
export function openDirectLinkNow(specificUrl?: string, focusNewTab = false) {
  try {
    allowNextAppPopup(1500);
    const chosen =
      specificUrl && !isLegacyDirectLink(specificUrl)
        ? specificUrl
        : getRandomDirectLink();
    const win = window.open(chosen, '_blank', 'noopener,noreferrer');
    if (win) {
      if (focusNewTab) {
        win.focus();
      } else {
        win.blur();
        window.focus();
      }
    }
  } catch {
    // Ignore popup blockers
  }
}

export const triggerDirectLinkAd = (force = false) => {
  if (!force) return;
  openDirectLinkNow(RANDOM_DIRECT_LINK);
};

const RANDOM_CLICK_COOLDOWN_MS = 35000;
let lastRandomAdAt = 0;
let randomClickCount = 0;
let nextClickThreshold = 4;

function shouldSkipRandomAdClick(target: EventTarget | null): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return true;
  if (window.location.pathname === '/tap-challenge') return true;
  if (document.body.dataset.nptaskAdOpen === 'true') return true;
  if (!target || !(target instanceof Element)) return true;

  return Boolean(
    target.closest(
      '[data-no-direct-ad="true"], form, input, textarea, select, option, label, [role="dialog"], header, nav, a[target="_blank"], button[type="submit"], [contenteditable="true"]'
    )
  );
}

/**
 * Attaches a safe, throttled random direct-link trigger across general user clicks
 * (never interrupting forms, modals, headers/navs, video ads, or Tap Challenge 10-tap rules).
 */
export function attachDirectAdsListener(): () => void {
  if (typeof document === 'undefined') return () => {};

  const onDocumentClick = (e: MouseEvent) => {
    if (!e.isTrusted) return;
    if (shouldSkipRandomAdClick(e.target)) return;

    randomClickCount += 1;
    const now = Date.now();
    if (
      randomClickCount >= nextClickThreshold &&
      now - lastRandomAdAt >= RANDOM_CLICK_COOLDOWN_MS
    ) {
      lastRandomAdAt = now;
      randomClickCount = 0;
      nextClickThreshold = 4 + Math.floor(Math.random() * 4);
      openDirectLinkNow(RANDOM_DIRECT_LINK, false);
    }
  };

  document.addEventListener('click', onDocumentClick, true);
  return () => {
    document.removeEventListener('click', onDocumentClick, true);
  };
}
