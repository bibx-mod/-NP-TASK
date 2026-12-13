import { allowNextAppPopup } from './adNetworkLoader';

export const DIRECT_LINKS = [
  'https://uplcm.com/4/12059624',
  'https://uplcm.com/4/10478128',
  'https://uplcm.com/4/12059626',
  'https://arwf.org/4/000b23e5e0b8c1b696e61d3d3e4dce82',
];

/**
 * Opens a sponsored direct link ONLY when the user explicitly clicks
 * a dedicated Ad / Partner Offer / Tap Challenge Direct Link button.
 */
export function openDirectLinkNow(specificUrl?: string) {
  try {
    allowNextAppPopup(1500);
    const url =
      specificUrl || DIRECT_LINKS[Math.floor(Math.random() * DIRECT_LINKS.length)];
    const win = window.open(url, '_blank', 'noopener,noreferrer');
    if (win) {
      win.blur();
      window.focus();
    }
  } catch {
    // Ignore popup blockers
  }
}

export const triggerDirectLinkAd = (force = false) => {
  if (!force) return;
  openDirectLinkNow();
};

/**
 * Global click hijacking has been intentionally disabled so regular navigation,
 * forms, and buttons never trigger unwanted redirects.
 */
export function attachDirectAdsListener(): () => void {
  return () => {};
}
