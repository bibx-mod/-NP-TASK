import React, { createContext, useContext, useEffect, useState } from 'react';
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  buildSystemTikTokTask,
  DEFAULT_APP_SETTINGS,
  DEFAULT_CHECKIN_SETTINGS,
  DEFAULT_ECONOMY_SETTINGS,
  DEFAULT_INTEGRATIONS_SETTINGS,
  DEFAULT_PAYMENT_SETTINGS,
  DEFAULT_PROMOTION_PACKAGES,
  DEFAULT_TEXT_SETTINGS,
  FIXED_TIKTOK_REWARD_COINS,
  SYSTEM_TIKTOK_TASK_ID,
} from '../config/constants';
import { applyFontPreset, DEFAULT_FONT_PRESET } from '../config/fonts';
import { isLegacyDirectLink, TAP_CHALLENGE_DIRECT_LINK } from '../lib/directAds';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { isSafeAssetUrl } from '../lib/utils';
import type {
  AppBrandingSettings,
  CheckinSettings,
  EconomySettings,
  IntegrationsSettings,
  PaymentSettings,
  TextsSettings,
} from '../types/models';

interface SettingsContextValue {
  app: AppBrandingSettings;
  economy: EconomySettings;
  payment: PaymentSettings;
  integrations: IntegrationsSettings;
  texts: TextsSettings;
  checkin: CheckinSettings;
  loading: boolean;
  seedDefaultsIfAdmin: (adminEmail: string) => Promise<void>;
}

const SettingsContext = createContext<SettingsContextValue | undefined>(undefined);

function isLegacyDeletedLogo(url?: string): boolean {
  return url === '/icon.svg' || url === '/icon-maskable.svg' || url === '/np-task-logo.png';
}

export const SettingsProvider: React.FC<{
  isAuthenticated: boolean;
  children: React.ReactNode;
}> = ({ isAuthenticated, children }) => {
  const [app, setApp] = useState<AppBrandingSettings>(DEFAULT_APP_SETTINGS);
  const [economy, setEconomy] = useState<EconomySettings>(DEFAULT_ECONOMY_SETTINGS);
  const [payment, setPayment] = useState<PaymentSettings>(DEFAULT_PAYMENT_SETTINGS);
  const [integrations, setIntegrations] = useState<IntegrationsSettings>(DEFAULT_INTEGRATIONS_SETTINGS);
  const [texts, setTexts] = useState<TextsSettings>(DEFAULT_TEXT_SETTINGS);
  const [checkin, setCheckin] = useState<CheckinSettings>(DEFAULT_CHECKIN_SETTINGS);
  const [loading, setLoading] = useState(true);

  // Public settings (app, texts, economy) readable pre-login for Splash / Login / Terms / Title
  useEffect(() => {
    const unsubApp = onSnapshot(
      doc(db, 'settings', 'app'),
      (snap) => {
        if (snap.exists()) {
          const incoming = snap.data() as Partial<AppBrandingSettings>;
          const resolvedFont =
            !incoming.fontV2Migrated && (!incoming.fontPreset || incoming.fontPreset === 'plus_jakarta')
              ? DEFAULT_FONT_PRESET
              : incoming.fontPreset || DEFAULT_FONT_PRESET;
          setApp({
            ...DEFAULT_APP_SETTINGS,
            ...incoming,
            fontPreset: resolvedFont,
            logoUrl: isLegacyDeletedLogo(incoming.logoUrl) ? '' : incoming.logoUrl || '',
            developerLogoUrl: '',
          });
        }
        setLoading(false);
      },
      (err) => {
        console.warn('App settings listener fallback:', err.message);
        setLoading(false);
      }
    );

    const unsubTexts = onSnapshot(
      doc(db, 'settings', 'texts'),
      (snap) => {
        if (snap.exists()) {
          setTexts({ ...DEFAULT_TEXT_SETTINGS, ...(snap.data() as Partial<TextsSettings>) });
        }
      },
      (err) => {
        console.warn('Texts settings listener fallback:', err.message);
      }
    );

    const unsubEconomy = onSnapshot(
      doc(db, 'settings', 'economy'),
      (snap) => {
        if (snap.exists()) {
          const incoming = snap.data() as Partial<EconomySettings>;
          const migratedCommission =
            !incoming.referralV2Migrated && incoming.referralCommissionPercent === 10
              ? 5
              : incoming.referralCommissionPercent ?? 5;
          setEconomy({
            ...DEFAULT_ECONOMY_SETTINGS,
            ...incoming,
            referralCommissionPercent: migratedCommission,
            referralJoinBonusCoins: incoming.referralJoinBonusCoins ?? 200,
            tapChallengeDirectUrl:
              !incoming.tapChallengeDirectUrl || isLegacyDirectLink(incoming.tapChallengeDirectUrl)
                ? TAP_CHALLENGE_DIRECT_LINK
                : incoming.tapChallengeDirectUrl,
            promotionPackages: incoming.promotionPackages?.length
              ? incoming.promotionPackages
              : DEFAULT_PROMOTION_PACKAGES,
          });
        }
      },
      (err) => {
        console.warn('Economy settings listener fallback:', err.message);
      }
    );

    return () => {
      unsubApp();
      unsubTexts();
      unsubEconomy();
    };
  }, []);

  // Authenticated settings (payment, integrations, checkin)
  useEffect(() => {
    if (!isAuthenticated) return;

    const unsubPayment = onSnapshot(
      doc(db, 'settings', 'payment'),
      (snap) => {
        if (snap.exists()) {
          setPayment({ ...DEFAULT_PAYMENT_SETTINGS, ...(snap.data() as Partial<PaymentSettings>) });
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'settings/payment')
    );

    const unsubIntegrations = onSnapshot(
      doc(db, 'settings', 'integrations'),
      (snap) => {
        if (snap.exists()) {
          setIntegrations({
            ...DEFAULT_INTEGRATIONS_SETTINGS,
            ...(snap.data() as Partial<IntegrationsSettings>),
          });
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'settings/integrations')
    );

    const unsubCheckin = onSnapshot(
      doc(db, 'settings', 'checkin'),
      (snap) => {
        if (snap.exists()) {
          setCheckin({ ...DEFAULT_CHECKIN_SETTINGS, ...(snap.data() as Partial<CheckinSettings>) });
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'settings/checkin')
    );

    return () => {
      unsubPayment();
      unsubIntegrations();
      unsubCheckin();
    };
  }, [isAuthenticated]);

  // Keep dynamic app name, font family, theme colors, browser icons & installed PWA manifest synced
  useEffect(() => {
    const brand = app.appName || 'Np Task';
    const themeColor = app.secondaryColor || '#003893';
    document.title = `${brand} – Complete Tasks, Earn Coins & Withdraw to eSewa`;
    document.documentElement.style.setProperty('--brand-crimson', app.primaryColor || '#DC143C');
    document.documentElement.style.setProperty('--brand-blue', themeColor);
    document.documentElement.style.setProperty('--brand-gold', app.accentColor || '#F5B301');

    applyFontPreset(app.fontPreset || DEFAULT_FONT_PRESET);

    const appleTitle = document.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-title"]');
    if (appleTitle) appleTitle.content = brand;

    const themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (themeMeta) themeMeta.content = themeColor;

    const customLogo =
      app.logoUrl && !isLegacyDeletedLogo(app.logoUrl) && isSafeAssetUrl(app.logoUrl)
        ? app.logoUrl
        : '';

    const faviconLink = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (faviconLink) faviconLink.href = customLogo || '/favicon.png?v=20261212';

    const appleIconLink = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    if (appleIconLink) appleIconLink.href = customLogo || '/apple-touch-icon.png?v=20261212';
  }, [
    app.appName,
    app.logoUrl,
    app.taglineEn,
    app.primaryColor,
    app.secondaryColor,
    app.accentColor,
    app.fontPreset,
  ]);

  const seedDefaultsIfAdmin = async (adminEmail: string) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return;
    }

    const isOfflineError = (err: unknown): boolean => {
      const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
      return msg.includes('client is offline') || msg.includes('unavailable') || msg.includes('network');
    };

    try {
      const pairs: [string, Record<string, any>][] = [
        ['app', DEFAULT_APP_SETTINGS],
        ['economy', DEFAULT_ECONOMY_SETTINGS],
        ['payment', DEFAULT_PAYMENT_SETTINGS],
        ['integrations', DEFAULT_INTEGRATIONS_SETTINGS],
        ['texts', DEFAULT_TEXT_SETTINGS],
        ['checkin', DEFAULT_CHECKIN_SETTINGS],
      ];

      for (const [id, data] of pairs) {
        const ref = doc(db, 'settings', id);
        let snap;
        try {
          snap = await getDoc(ref);
        } catch (err) {
          if (isOfflineError(err)) {
            await new Promise((r) => setTimeout(r, 800));
            snap = await getDoc(ref);
          } else {
            throw err;
          }
        }
        if (!snap.exists()) {
          await setDoc(ref, {
            ...data,
            updatedBy: adminEmail,
            updatedAt: serverTimestamp(),
          });
        } else if (id === 'app') {
          const existing = snap.data() as Partial<AppBrandingSettings>;
          const updates: Record<string, any> = {};
          if (!existing.appName || existing.appName === 'Bibxop') {
            updates.appName = 'Np Task';
          }
          if (!existing.fontV2Migrated) {
            if (!existing.fontPreset || existing.fontPreset === 'plus_jakarta') {
              updates.fontPreset = DEFAULT_FONT_PRESET;
            }
            updates.fontV2Migrated = true;
          }
          if (isLegacyDeletedLogo(existing.logoUrl)) {
            updates.logoUrl = '';
          }
          if (existing.developerLogoUrl) {
            updates.developerLogoUrl = '';
          }
          if (Object.keys(updates).length > 0) {
            await updateDoc(ref, {
              ...updates,
              updatedBy: adminEmail,
              updatedAt: serverTimestamp(),
            });
          }
        } else if (id === 'economy') {
          const existing = snap.data() as Partial<EconomySettings>;
          const econUpdates: Record<string, any> = {};
          if (!existing.promotionPackages?.length) {
            econUpdates.promotionPackages = DEFAULT_PROMOTION_PACKAGES;
            econUpdates.paymentTiersRs = [10, 20, 50, 100];
          }
          if (!existing.tapChallengeDirectUrl || isLegacyDirectLink(existing.tapChallengeDirectUrl)) {
            econUpdates.tapChallengeDirectUrl = TAP_CHALLENGE_DIRECT_LINK;
          }
          if (!existing.referralV2Migrated) {
            econUpdates.referralJoinBonusCoins = 200;
            econUpdates.referralCommissionPercent = 5;
            econUpdates.referralV2Migrated = true;
          }
          if (Object.keys(econUpdates).length > 0) {
            await updateDoc(ref, {
              ...econUpdates,
              updatedBy: adminEmail,
              updatedAt: serverTimestamp(),
            });
          }
        }
      }

      // Ensure permanent ordinary TikTok task exists with fixed 50 coins & no developer branding
      const tiktokRef = doc(db, 'tasks', SYSTEM_TIKTOK_TASK_ID);
      const tiktokSnap = await getDoc(tiktokRef);
      const defTask = buildSystemTikTokTask();
      if (!tiktokSnap.exists()) {
        await setDoc(tiktokRef, {
          title: defTask.title,
          description: defTask.description,
          instructions: defTask.instructions,
          targetUrl: defTask.targetUrl,
          category: defTask.category,
          rewardCoins: FIXED_TIKTOK_REWARD_COINS,
          iconUrl: '',
          completedCount: 0,
          repeatable: false,
          priority: 0,
          status: 'active',
          createdBy: 'system',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const existingTask = tiktokSnap.data() as any;
        const needsReset =
          existingTask.rewardCoins !== FIXED_TIKTOK_REWARD_COINS ||
          String(existingTask.title || '').toLowerCase().includes('bibx') ||
          String(existingTask.iconUrl || '').includes('file_0000000051648207a24635b5f4acafd7') ||
          existingTask.priority === -9999 ||
          existingTask.status !== 'active';
        if (needsReset) {
          await updateDoc(tiktokRef, {
            title: String(existingTask.title || '').toLowerCase().includes('bibx')
              ? defTask.title
              : existingTask.title || defTask.title,
            description: String(existingTask.description || '').toLowerCase().includes('developer')
              ? defTask.description
              : existingTask.description || defTask.description,
            instructions: String(existingTask.instructions || '').toLowerCase().includes('developer')
              ? defTask.instructions
              : existingTask.instructions || defTask.instructions,
            iconUrl: String(existingTask.iconUrl || '').includes('file_0000000051648207a24635b5f4acafd7')
              ? ''
              : existingTask.iconUrl || '',
            rewardCoins: FIXED_TIKTOK_REWARD_COINS,
            priority: existingTask.priority === -9999 ? 0 : existingTask.priority ?? 0,
            status: 'active',
            updatedAt: serverTimestamp(),
          });
        }
      }
    } catch (err) {
      if (isOfflineError(err)) {
        console.warn('Admin seed deferred while Firestore is offline.');
      } else {
        console.warn('Admin seed warning:', err);
      }
    }
  };

  return (
    <SettingsContext.Provider
      value={{
        app,
        economy,
        payment,
        integrations,
        texts,
        checkin,
        loading,
        seedDefaultsIfAdmin,
      }}
    >
      {children}
    </SettingsContext.Provider>
  );
};

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used within SettingsProvider');
  return ctx;
}
