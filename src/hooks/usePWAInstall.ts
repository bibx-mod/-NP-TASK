import { useCallback, useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __nptaskDeferredPrompt?: BeforeInstallPromptEvent | null;
  }
}

const SNOOZE_KEY = 'nptask_install_snooze_until';
export const INSTALL_SNOOZE_MS = 15 * 60 * 1000;
export const OPEN_INSTALL_GUIDE_EVENT = 'nptask:open-install-guide';

function checkIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export function triggerInstallGuide(showSteps = true) {
  try {
    localStorage.removeItem(SNOOZE_KEY);
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(OPEN_INSTALL_GUIDE_EVENT, { detail: { showSteps } })
    );
  }
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() => {
    if (typeof window === 'undefined') return null;
    return window.__nptaskDeferredPrompt || null;
  });
  const [isInstalled, setIsInstalled] = useState<boolean>(() => checkIsStandalone());
  const [isIOS, setIsIOS] = useState(false);
  const [snoozedUntil, setSnoozedUntil] = useState<number>(() => {
    try {
      return Number(localStorage.getItem(SNOOZE_KEY) || 0);
    } catch {
      return 0;
    }
  });
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    setIsInstalled(checkIsStandalone());

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    // Sync any beforeinstallprompt captured before React mounted
    if (window.__nptaskDeferredPrompt) {
      setDeferredPrompt(window.__nptaskDeferredPrompt);
    }

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      const promptEvent = e as BeforeInstallPromptEvent;
      window.__nptaskDeferredPrompt = promptEvent;
      setDeferredPrompt(promptEvent);
    };

    const handleEarlyPromptReady = () => {
      if (window.__nptaskDeferredPrompt) {
        setDeferredPrompt(window.__nptaskDeferredPrompt);
      }
    };

    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      window.__nptaskDeferredPrompt = null;
      try {
        localStorage.removeItem(SNOOZE_KEY);
      } catch {
        // ignore
      }
    };

    const handleOpenGuide = () => {
      setSnoozedUntil(0);
      setNowMs(Date.now());
    };

    const standaloneMedia = window.matchMedia('(display-mode: standalone)');
    const handleDisplayModeChange = () => {
      setIsInstalled(checkIsStandalone());
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('nptask:pwa-prompt-ready', handleEarlyPromptReady);
    window.addEventListener('appinstalled', handleInstalled);
    window.addEventListener('nptask:pwa-installed', handleInstalled);
    window.addEventListener(OPEN_INSTALL_GUIDE_EVENT, handleOpenGuide);
    standaloneMedia.addEventListener?.('change', handleDisplayModeChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('nptask:pwa-prompt-ready', handleEarlyPromptReady);
      window.removeEventListener('appinstalled', handleInstalled);
      window.removeEventListener('nptask:pwa-installed', handleInstalled);
      window.removeEventListener(OPEN_INSTALL_GUIDE_EVENT, handleOpenGuide);
      standaloneMedia.removeEventListener?.('change', handleDisplayModeChange);
    };
  }, []);

  // Poll every 15 seconds while snoozed so the prompt reappears cleanly after 15 minutes
  useEffect(() => {
    if (isInstalled) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 15000);
    return () => window.clearInterval(timer);
  }, [isInstalled]);

  const install = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    let activePrompt = deferredPrompt || window.__nptaskDeferredPrompt || null;

    // If user tapped Install right at page load while SW/manifest is registering, wait briefly
    if (!activePrompt) {
      await new Promise((r) => setTimeout(r, 350));
      activePrompt = window.__nptaskDeferredPrompt || null;
    }

    if (!activePrompt) {
      return 'unavailable';
    }

    try {
      await activePrompt.prompt();
      const { outcome } = await activePrompt.userChoice;
      window.__nptaskDeferredPrompt = null;
      setDeferredPrompt(null);
      if (outcome === 'accepted') {
        setIsInstalled(true);
        return 'accepted';
      }
      return 'dismissed';
    } catch {
      return 'unavailable';
    }
  }, [deferredPrompt]);

  const snoozeLater = useCallback(() => {
    const nextUntil = Date.now() + INSTALL_SNOOZE_MS;
    setSnoozedUntil(nextUntil);
    setNowMs(Date.now());
    try {
      localStorage.setItem(SNOOZE_KEY, String(nextUntil));
    } catch {
      // ignore
    }
  }, []);

  const clearSnooze = useCallback(() => {
    setSnoozedUntil(0);
    setNowMs(Date.now());
    try {
      localStorage.removeItem(SNOOZE_KEY);
    } catch {
      // ignore
    }
  }, []);

  const isSnoozed = snoozedUntil > nowMs;

  return {
    isInstallable: Boolean(deferredPrompt || (typeof window !== 'undefined' && window.__nptaskDeferredPrompt)),
    isInstalled,
    isIOS,
    isSnoozed,
    install,
    snoozeLater,
    clearSnooze,
  };
}
