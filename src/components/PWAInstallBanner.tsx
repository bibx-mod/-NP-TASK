import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Download, PlusSquare, Share, ShieldCheck, Smartphone, Wallet, Zap } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { useSettings } from '../contexts/SettingsContext';
import { OPEN_INSTALL_GUIDE_EVENT, usePWAInstall } from '../hooks/usePWAInstall';
import { BrandMark } from './BrandMark';

export const PWAInstallBanner: React.FC = () => {
  const { app } = useSettings();
  const { t, lang } = useI18n();
  const { isInstallable, isInstalled, isIOS, isSnoozed, install, snoozeLater } = usePWAInstall();
  const [showManualSteps, setShowManualSteps] = useState(false);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<{ showSteps?: boolean }>).detail;
      if (detail?.showSteps !== false) {
        setShowManualSteps(true);
      }
    };
    window.addEventListener(OPEN_INSTALL_GUIDE_EVENT, handler);
    return () => window.removeEventListener(OPEN_INSTALL_GUIDE_EVENT, handler);
  }, []);

  if (isInstalled || isSnoozed) return null;

  const appTitle = app.appName || 'Np Task';

  const handleInstallClick = async () => {
    if (installing) return;
    setInstalling(true);
    try {
      const outcome = await install();
      if (outcome === 'unavailable') {
        setShowManualSteps(true);
      }
    } finally {
      setInstalling(false);
    }
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.25 }}
        className="fixed inset-0 z-[90] flex flex-col justify-between bg-[#071434] text-white px-5 py-7 sm:py-10 overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-label={`Install ${appTitle}`}
      >
        {/* Subtle depth backdrop */}
        <div className="pointer-events-none fixed inset-0 overflow-hidden">
          <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-[#DC143C]/20 blur-3xl" />
          <div className="absolute -bottom-24 -left-24 w-80 h-80 rounded-full bg-[#003893]/40 blur-3xl" />
        </div>

        <div className="relative z-10 w-full max-w-md mx-auto">
          <div className="dhaka-strip w-20 rounded-full mx-auto opacity-90" />
        </div>

        <motion.div
          initial={{ opacity: 0, y: 18, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10 w-full max-w-md mx-auto my-auto py-6 flex flex-col items-center text-center"
        >
          <div className="p-2 rounded-full bg-white/10 border border-amber-400/40 shadow-2xl">
            <BrandMark size={92} className="rounded-full" />
          </div>

          <h2 className="mt-5 text-2xl sm:text-3xl font-extrabold tracking-tight text-white [text-wrap:balance]">
            {lang === 'ne' ? `${appTitle} मोबाइल एप इन्स्टल गर्नुहोस्` : `Install ${appTitle} Mobile App`}
          </h2>
          <p className="mt-2.5 text-sm text-slate-300 leading-relaxed max-w-sm">
            {lang === 'ne'
              ? 'आफ्नो फोनको होम स्क्रिनमा राखेर छिटो कार्य पूरा गर्नुहोस्, दैनिक बोनस लिनुहोस् र eSewa मा पैसा निकाल्नुहोस्।'
              : 'Add to your home screen for one-tap access, instant daily check-in reminders, and smoother eSewa payouts.'}
          </p>

          <div className="mt-6 w-full grid grid-cols-3 gap-2.5 text-left">
            <div className="rounded-2xl bg-white/10 border border-white/10 p-3">
              <Zap className="w-4 h-4 text-[#F5B301] mb-1.5" />
              <p className="text-xs font-bold text-white">
                {lang === 'ne' ? 'छिटो खुल्छ' : 'Instant Open'}
              </p>
              <p className="text-[11px] text-slate-300 mt-0.5">
                {lang === 'ne' ? 'कम डाटामा चल्छ' : 'Low mobile data'}
              </p>
            </div>
            <div className="rounded-2xl bg-white/10 border border-white/10 p-3">
              <Wallet className="w-4 h-4 text-[#F5B301] mb-1.5" />
              <p className="text-xs font-bold text-white">
                {lang === 'ne' ? 'eSewa निकासी' : 'eSewa Payout'}
              </p>
              <p className="text-[11px] text-slate-300 mt-0.5">
                {lang === 'ne' ? 'सीधा बैंक/वालेट' : 'Fast NPR payout'}
              </p>
            </div>
            <div className="rounded-2xl bg-white/10 border border-white/10 p-3">
              <ShieldCheck className="w-4 h-4 text-[#F5B301] mb-1.5" />
              <p className="text-xs font-bold text-white">
                {lang === 'ne' ? 'सुरक्षित एप' : 'Native Feel'}
              </p>
              <p className="text-[11px] text-slate-300 mt-0.5">
                {lang === 'ne' ? 'फुल-स्क्रिन मोड' : 'Full-screen mode'}
              </p>
            </div>
          </div>

          {showManualSteps && (
            <div className="mt-5 w-full rounded-2xl bg-white/10 border border-white/15 p-4 text-left text-xs text-slate-200 space-y-2.5">
              <div className="flex items-center gap-2 font-bold text-white text-sm">
                <Smartphone className="w-4 h-4 text-[#F5B301]" />
                {isIOS
                  ? lang === 'ne'
                    ? 'iPhone / iPad मा इन्स्टल गर्ने तरिका'
                    : 'Install on iPhone / iPad'
                  : lang === 'ne'
                  ? 'Android Chrome मा इन्स्टल गर्ने तरिका'
                  : 'Install on Android Chrome'}
              </div>
              {isIOS ? (
                <ol className="space-y-1.5 pl-1">
                  <li className="flex items-center gap-2">
                    <Share className="w-3.5 h-3.5 text-blue-300 shrink-0" />
                    <span>
                      {lang === 'ne'
                        ? '१. Safari को तल रहेको Share बटन थिच्नुहोस्।'
                        : '1. Tap the Share button in Safari.'}
                    </span>
                  </li>
                  <li className="flex items-center gap-2">
                    <PlusSquare className="w-3.5 h-3.5 text-[#F5B301] shrink-0" />
                    <span>
                      {lang === 'ne'
                        ? '२. Add to Home Screen छान्नुहोस् र Add थिच्नुहोस्।'
                        : '2. Choose "Add to Home Screen", then tap Add.'}
                    </span>
                  </li>
                </ol>
              ) : (
                <ol className="space-y-1 pl-1">
                  <li>
                    {lang === 'ne'
                      ? '१. ब्राउजरको माथि दायाँ ३ थोप्ला (⋮) मेनु खोल्नुहोस्।'
                      : '1. Open the browser menu (three dots ⋮ at top-right).'}
                  </li>
                  <li>
                    {lang === 'ne'
                      ? '२. "Install app" वा "Add to Home screen" मा थिच्नुहोस्।'
                      : '2. Tap "Install app" or "Add to Home screen".'}
                  </li>
                  <li>
                    {lang === 'ne'
                      ? '३. Install पुष्टि गर्नुहोस् — एप तुरुन्तै होम स्क्रिनमा थपिन्छ।'
                      : '3. Confirm Install to add the app to your home screen.'}
                  </li>
                </ol>
              )}
            </div>
          )}

          <div className="mt-7 w-full space-y-3">
            <button
              type="button"
              disabled={installing}
              onClick={() => void handleInstallClick()}
              className="w-full inline-flex items-center justify-center gap-2.5 rounded-2xl bg-[#DC143C] hover:bg-[#c51034] active:scale-[0.99] text-white py-3.5 px-6 text-base font-bold shadow-lg shadow-[#DC143C]/30 transition min-h-[52px] disabled:opacity-70 cursor-pointer"
            >
              <Download className="w-5 h-5" />
              {installing
                ? lang === 'ne'
                  ? 'इन्स्टल हुँदैछ...'
                  : 'Opening Install...'
                : isInstallable
                ? t('installNow')
                : lang === 'ne'
                ? 'होम स्क्रिनमा राख्नुहोस्'
                : 'Add to Home Screen'}
            </button>

            <button
              type="button"
              onClick={snoozeLater}
              className="w-full inline-flex items-center justify-center rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-slate-200 py-3 px-6 text-sm font-semibold transition min-h-[48px] cursor-pointer"
            >
              {t('installLater')}
            </button>
          </div>
        </motion.div>

        <p className="relative z-10 text-center text-[11px] text-slate-400">
          {lang === 'ne'
            ? 'इन्स्टल नगर्दासम्म हरेक १५ मिनेटमा सम्झाइनेछ'
            : 'We will remind you every 15 minutes until installed'}
        </p>
      </motion.div>
    </AnimatePresence>
  );
};
