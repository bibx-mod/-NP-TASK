import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { CheckCircle2, Download, Gift, ShieldCheck, Sparkles, Users, Wallet } from 'lucide-react';
import { PATAN_TEMPLE_IMAGE, SWAYAMBHU_TEMPLE_IMAGE } from '../config/constants';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../contexts/I18nContext';
import { useSettings } from '../contexts/SettingsContext';
import { useToast } from '../contexts/ToastContext';
import { triggerInstallGuide, usePWAInstall } from '../hooks/usePWAInstall';
import { BrandMark } from '../components/BrandMark';
import { PWAInstallBanner } from '../components/PWAInstallBanner';

export const LoginPage: React.FC = () => {
  const { signInWithGoogle, pendingRefCode, updatePendingRefCode } = useAuth();
  const { t, lang, setLang } = useI18n();
  const { app, economy } = useSettings();
  const { showToast } = useToast();
  const { isInstalled, install } = usePWAInstall();
  const [loading, setLoading] = useState(false);
  const [refInput, setRefInput] = useState(() => pendingRefCode || '');

  useEffect(() => {
    if (pendingRefCode && !refInput) {
      setRefInput(pendingRefCode);
    }
  }, [pendingRefCode, refInput]);

  const joinBonus = Number(economy.referralJoinBonusCoins ?? 200);
  const refPct = Number(economy.referralCommissionPercent ?? 5);

  const handleInstallClick = async () => {
    const outcome = await install();
    if (outcome === 'accepted') {
      showToast(
        lang === 'ne' ? 'एप होम स्क्रिनमा इन्स्टल हुँदैछ!' : 'Installing app to your home screen!',
        'success'
      );
    } else if (outcome === 'unavailable') {
      triggerInstallGuide(true);
    }
  };

  const handleRefChange = (raw: string) => {
    const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 24);
    setRefInput(cleaned);
    updatePendingRefCode(cleaned);
  };

  const handleLogin = async () => {
    if (refInput.trim()) {
      updatePendingRefCode(refInput.trim());
    }
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err: any) {
      showToast(err?.message || 'Google sign-in was cancelled or failed.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const appTitle = app.appName || 'Np Task';

  return (
    <div className="min-h-screen bg-[#f5f7fb] dark:bg-slate-950 flex flex-col">
      <PWAInstallBanner />

      <div className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          className="max-w-5xl w-full grid grid-cols-1 lg:grid-cols-2 rounded-3xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl items-stretch"
        >
          {/* Left Cultural Heritage Showcase Panel */}
          <div className="relative bg-[#071434] text-white p-6 sm:p-9 flex flex-col justify-between min-h-[340px] lg:min-h-[600px] overflow-hidden">
            <img
              src={SWAYAMBHU_TEMPLE_IMAGE}
              alt="Swayambhunath Stupa and traditional Nepali pagoda temples at golden hour"
              className="absolute inset-0 w-full h-full object-cover opacity-70"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#071434] via-[#071434]/65 to-[#071434]/45" />

            <div className="relative z-10 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <BrandMark size={48} className="rounded-full ring-2 ring-amber-400/60 shadow-lg" />
                <div>
                  <span className="font-display text-xl font-extrabold tracking-tight block leading-none">
                    {appTitle}
                  </span>
                  <span className="text-[11px] text-amber-300 font-semibold mt-1 block">
                    {lang === 'ne' ? 'नेपालको कार्य-कमाई एप' : 'Nepal Rewards & Task Platform'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLang(lang === 'en' ? 'ne' : 'en')}
                className="rounded-xl bg-black/35 border border-white/20 backdrop-blur-sm px-3 py-1.5 text-xs font-bold hover:bg-black/50 transition min-h-[38px]"
              >
                {lang === 'en' ? 'नेपाली' : 'English'}
              </button>
            </div>

            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 mt-8 space-y-5"
            >
              <div>
                <h1 className="font-display text-2xl sm:text-3xl font-extrabold leading-tight [text-wrap:balance] drop-shadow-sm">
                  {lang === 'ne'
                    ? 'सरल कार्य पूरा गर्नुहोस् र सिक्का कमाउनुहोस्'
                    : 'Complete Simple Tasks & Earn Coins Daily'}
                </h1>
                <p className="mt-2.5 text-sm text-slate-100/90 leading-relaxed max-w-md">
                  {lang === 'ne'
                    ? 'eSewa मार्फत छिटो निकासी पाउनुहोस् (Khalti चाँडै आउँदैछ)।'
                    : 'Withdraw verified earnings directly to eSewa (Khalti coming soon) with transparent rules.'}
                </p>
              </div>

              <div className="rounded-2xl overflow-hidden border border-white/20 bg-black/35 backdrop-blur-sm p-2.5 flex items-center gap-3.5">
                <img
                  src={PATAN_TEMPLE_IMAGE}
                  alt="Patan Durbar Square Nepalese pagoda temples bathed in warm sunlight"
                  className="w-20 h-14 sm:w-24 sm:h-16 rounded-xl object-cover shrink-0 border border-white/15"
                />
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-amber-300 uppercase tracking-wider">
                    Built for Nepal
                  </p>
                  <p className="text-xs text-slate-200 mt-0.5 leading-snug">
                    Fast NPR payouts via eSewa Wallet (Khalti Coming Soon)
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5 text-xs">
                <div className="rounded-2xl bg-black/35 backdrop-blur-sm p-3 border border-white/15">
                  <Sparkles className="w-4 h-4 text-[#F5B301] mb-1.5" />
                  <p className="font-bold">
                    {lang === 'ne' ? 'दैनिक कार्य' : 'Daily Tasks'}
                  </p>
                </div>
                <div className="rounded-2xl bg-black/35 backdrop-blur-sm p-3 border border-white/15">
                  <Wallet className="w-4 h-4 text-[#F5B301] mb-1.5" />
                  <p className="font-bold">
                    {lang === 'ne' ? 'eSewa निकासी' : 'eSewa Payout'}
                  </p>
                </div>
                <div className="rounded-2xl bg-black/35 backdrop-blur-sm p-3 border border-white/15">
                  <Users className="w-4 h-4 text-[#F5B301] mb-1.5" />
                  <p className="font-bold">
                    {lang === 'ne'
                      ? `+${joinBonus} र ${refPct}% रेफरल`
                      : `+${joinBonus} & ${refPct}% Ref`}
                  </p>
                </div>
              </div>
            </motion.div>
          </div>

          {/* Right Auth Panel */}
          <div className="p-7 sm:p-10 flex flex-col justify-between bg-white dark:bg-slate-900">
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
            >
              <div className="dhaka-strip w-24 rounded-full mb-6" />
              <h2 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                {lang === 'ne' ? `${appTitle} मा साइन इन गर्नुहोस्` : `Sign in to ${appTitle}`}
              </h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {lang === 'ne'
                  ? 'सिक्का कमाउन, स्क्रिनसट प्रमाण पठाउन र eSewa वा Khalti मा पैसा निकाल्न आफ्नो Google खाता प्रयोग गर्नुहोस्।'
                  : 'Sign in with your Google account to complete verified tasks, watch ads, and withdraw to eSewa or Khalti.'}
              </p>

              {/* Optional Referral Code Box for Instant Join Bonus */}
              <div className="mt-5 rounded-2xl border border-amber-200/80 dark:border-amber-800/60 bg-amber-50/50 dark:bg-amber-950/20 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="login-ref-code"
                    className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-800 dark:text-slate-200"
                  >
                    <Gift className="w-3.5 h-3.5 text-[#FF7A00]" />
                    {lang === 'ne' ? 'रेफरल कोड छ? (ऐच्छिक)' : 'Have a referral code? (Optional)'}
                  </label>
                  <span className="font-mono-num text-[11px] font-extrabold text-emerald-700 dark:text-emerald-400">
                    +{joinBonus} {t('coins')}
                  </span>
                </div>
                <input
                  id="login-ref-code"
                  type="text"
                  value={refInput}
                  onChange={(e) => handleRefChange(e.target.value)}
                  placeholder={lang === 'ne' ? 'उदाहरण: NPTASK24' : 'Enter code (e.g. NPTASK24)'}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm font-mono-num uppercase tracking-wider text-slate-900 dark:text-white placeholder:normal-case placeholder:tracking-normal"
                />
                {pendingRefCode ? (
                  <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {lang === 'ne'
                        ? `कोड ${pendingRefCode} बाट साइन इन गर्ने बित्तिकै तुरुन्तै +${joinBonus} सिक्का पाइन्छ!`
                        : `Code ${pendingRefCode} will credit +${joinBonus} Coins immediately on new signup!`}
                    </span>
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                    {lang === 'ne'
                      ? `क्रिएटर वा साथीको कोड हालेर भित्र जाने बित्तिकै तुरुन्तै +${joinBonus} सिक्का पाउनुहोस्।`
                      : `Join with a friend or creator code to get +${joinBonus} Coins immediately.`}
                  </p>
                )}
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={() => void handleLogin()}
                className="mt-6 w-full flex items-center justify-center gap-3 rounded-2xl bg-gradient-to-r from-[#FF7A00] to-[#F97316] hover:brightness-105 active:scale-[0.99] text-white py-3.5 px-5 text-sm font-extrabold shadow-lg shadow-orange-500/20 transition min-h-[52px] disabled:opacity-60 cursor-pointer"
              >
                <span className="w-6 h-6 rounded-full bg-white flex items-center justify-center shrink-0">
                  <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.8-5.5 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"
                    />
                  </svg>
                </span>
                <span>{loading ? t('signingIn') : t('continueGoogle')}</span>
              </button>

              <div className="mt-5 flex items-start gap-2.5 text-xs text-slate-500 dark:text-slate-400">
                <ShieldCheck className="w-4 h-4 text-[#003893] dark:text-blue-400 shrink-0 mt-0.5" />
                <span>
                  {lang === 'ne'
                    ? 'Firebase Authentication द्वारा सुरक्षित। नक्कली खाता रोक्न Google लगइन मात्र उपलब्ध छ।'
                    : 'Protected by Firebase Authentication. Only verified Google accounts are permitted to keep payouts fair.'}
                </span>
              </div>
            </motion.div>

            <div className="mt-8 pt-6 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-bold text-slate-600 dark:text-slate-300">{appTitle}</span>
              {!isInstalled ? (
                <button
                  type="button"
                  onClick={() => void handleInstallClick()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 px-3 py-1.5 text-xs font-extrabold text-[#DC143C] dark:text-rose-400 transition cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{lang === 'ne' ? 'मोबाइल एप इन्स्टल गर्नुहोस्' : 'Install Mobile App'}</span>
                </button>
              ) : (
                <span className="text-xs font-medium text-slate-400">Nepal · NPR Rewards</span>
              )}
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
};
