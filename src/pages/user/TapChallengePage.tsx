import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  CalendarCheck,
  CheckCircle2,
  ExternalLink,
  Hand,
  Lock,
  Megaphone,
  Sparkles,
  Zap,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useI18n } from '../../contexts/I18nContext';
import { useSettings } from '../../contexts/SettingsContext';
import { useToast } from '../../contexts/ToastContext';
import { getNepalDayIndex } from '../../lib/nepalTime';
import { DIRECT_LINKS, openDirectLinkNow } from '../../lib/directAds';
import { formatCoins } from '../../lib/utils';
import { claimTapChallengeReward } from '../../services/firestoreService';
import { BannerAdWidget } from '../../components/BannerAdWidget';
import { CoinIcon } from '../../components/Illustrations';

interface TapBurst {
  id: number;
  dx: number;
  dy: number;
  rotate: number;
  accent: 'gold' | 'crimson' | 'blue';
}

const BURST_TRAJECTORIES: Array<{ dx: number; dy: number; rotate: number }> = [
  { dx: -56, dy: -88, rotate: -14 },
  { dx: 54, dy: -94, rotate: 16 },
  { dx: -82, dy: -46, rotate: -20 },
  { dx: 84, dy: -52, rotate: 18 },
  { dx: 0, dy: -108, rotate: 0 },
  { dx: -36, dy: -102, rotate: -8 },
  { dx: 38, dy: -100, rotate: 10 },
];

export const TapChallengePage: React.FC = () => {
  const { profile } = useAuth();
  const { t, lang } = useI18n();
  const { economy } = useSettings();
  const { showToast } = useToast();
  const prefersReducedMotion = useReducedMotion();

  const targetTaps = Math.max(10, Math.round(Number(economy.tapChallengeTargetTaps ?? 50)));
  const rewardCoins = Math.max(1, Math.round(Number(economy.tapChallengeRewardCoins ?? 25)));
  const interval = Math.max(2, Math.round(Number(economy.tapChallengeLinkInterval ?? 10)));
  const dailyLimit = Math.max(1, Math.round(Number(economy.tapChallengeDailyLimit ?? 5)));
  const primaryDirectUrl = (economy.tapChallengeDirectUrl || 'https://uplcm.com/4/12059626').trim();

  const [taps, setTaps] = useState(0);
  const [clearedCheckpoint, setClearedCheckpoint] = useState(0);
  const [claiming, setClaiming] = useState(false);
  const [bursts, setBursts] = useState<TapBurst[]>([]);
  const [rippleKey, setRippleKey] = useState(0);

  const burstIdRef = useRef(0);
  const cleanupTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());

  useEffect(() => {
    const timers = cleanupTimersRef.current;
    return () => {
      timers.forEach((timerId) => clearTimeout(timerId));
      timers.clear();
    };
  }, []);

  const todayIndex = getNepalDayIndex();
  const todayClaims =
    Number(profile?.lastTapDayIndex || 0) === todayIndex
      ? Math.max(0, Math.trunc(Number(profile?.tapClaimsTodayCount || 0)))
      : 0;

  const isDailyLimitReached = todayClaims >= dailyLimit;
  const isCheckpointLocked =
    !isDailyLimitReached &&
    taps > 0 &&
    taps < targetTaps &&
    taps % interval === 0 &&
    clearedCheckpoint < taps;
  const isCompleted = !isDailyLimitReached && taps >= targetTaps;

  const handleTap = () => {
    if (isDailyLimitReached || isCompleted || isCheckpointLocked || claiming) return;

    setTaps((prev) => Math.min(targetTaps, prev + 1));
    setRippleKey((k) => k + 1);

    if (!prefersReducedMotion) {
      const id = ++burstIdRef.current;
      const traj = BURST_TRAJECTORIES[id % BURST_TRAJECTORIES.length];
      const accents: Array<TapBurst['accent']> = ['gold', 'crimson', 'blue'];
      const newBurst: TapBurst = {
        id,
        dx: traj.dx,
        dy: traj.dy,
        rotate: traj.rotate,
        accent: accents[id % accents.length],
      };

      setBursts((prev) => [...prev.slice(-9), newBurst]);

      const timer = setTimeout(() => {
        cleanupTimersRef.current.delete(timer);
        setBursts((prev) => prev.filter((item) => item.id !== id));
      }, 720);
      cleanupTimersRef.current.add(timer);
    }
  };

  const handleOpenDirectAd = () => {
    if (isDailyLimitReached) return;
    const checkpointIdx = Math.max(0, Math.floor(taps / interval) - 1);
    const chosenUrl =
      checkpointIdx === 0 || !DIRECT_LINKS.length
        ? primaryDirectUrl
        : checkpointIdx % 2 === 0
        ? primaryDirectUrl
        : DIRECT_LINKS[checkpointIdx % DIRECT_LINKS.length];

    openDirectLinkNow(chosenUrl || primaryDirectUrl);
    setClearedCheckpoint(taps);
    showToast(
      lang === 'ne'
        ? `विज्ञापन खुल्यो! अब अर्को ${interval} ट्याप जारी राख्नुहोस्।`
        : `Ad opened! You can now tap the next ${interval} times.`,
      'info'
    );
  };

  const handleClaim = async () => {
    if (!profile?.uid || isDailyLimitReached || !isCompleted || claiming) return;
    setClaiming(true);
    try {
      const res = await claimTapChallengeReward({ uid: profile.uid, economy });
      showToast(
        lang === 'ne'
          ? `बधाई छ! +${res.rewardCoins} सिक्का खातामा थपियो (${res.todayCount}/${dailyLimit})।`
          : `Awesome! +${res.rewardCoins} coins added (${res.todayCount}/${dailyLimit} today)!`,
        'success'
      );
      setTaps(0);
      setClearedCheckpoint(0);
      setBursts([]);
    } catch (err: any) {
      showToast(err?.message || 'Unable to claim reward.', 'error');
    } finally {
      setClaiming(false);
    }
  };

  const pct = isDailyLimitReached ? 100 : Math.min(100, Math.round((taps / targetTaps) * 100));
  const nextCheckpointLeft = interval - (taps % interval);

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="rounded-3xl bg-gradient-to-br from-[#003893] via-[#091B44] to-slate-950 text-white p-6 sm:p-7 shadow-md space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              {t('navTapChallenge')}
            </p>
            <h1 className="mt-1 text-2xl font-extrabold">
              {lang === 'ne'
                ? `${targetTaps} ट्याप पूरा गरी +${rewardCoins} सिक्का जित्नुहोस्`
                : `Tap ${targetTaps} Times & Win +${rewardCoins} Coins`}
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-300">
              {lang === 'ne'
                ? `दैनिक अधिकतम ${dailyLimit} पटक खेल्न मिल्छ · हरेक ${interval} ट्यापपछि डाइरेक्ट विज्ञापन खोल्नुहोस्।`
                : `Limit ${dailyLimit} times per day · Open the sponsor link every ${interval} taps.`}
            </p>
          </div>
          <div className="rounded-2xl bg-white/10 border border-white/15 px-3.5 py-2.5 text-center shrink-0">
            <p className="text-[11px] text-slate-300">
              {lang === 'ne' ? 'आजको सीमा' : 'Today'}
            </p>
            <p className="font-mono-num text-lg font-extrabold text-amber-300">
              {Math.min(todayClaims, dailyLimit)} / {dailyLimit}
            </p>
          </div>
        </div>

        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="font-mono-num">
              {isDailyLimitReached
                ? lang === 'ne'
                  ? 'आजको ५/५ पूरा भयो'
                  : `Daily limit complete (${dailyLimit}/${dailyLimit})`
                : `${taps} / ${targetTaps} ${lang === 'ne' ? 'ट्याप' : 'taps'}`}
            </span>
            <span className="font-mono-num text-amber-300">{pct}%</span>
          </div>
          <progress
            value={isDailyLimitReached ? targetTaps : taps}
            max={targetTaps}
            className="block w-full h-3 rounded-full overflow-hidden appearance-none bg-white/15 [&::-webkit-progress-bar]:bg-white/15 [&::-webkit-progress-value]:bg-gradient-to-r [&::-webkit-progress-value]:from-[#F5B301] [&::-webkit-progress-value]:to-[#DC143C] [&::-moz-progress-bar]:bg-[#F5B301]"
          />
        </div>
      </div>

      {/* Interactive Tap Stage */}
      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-10 flex flex-col items-center text-center space-y-6 overflow-hidden relative">
        {isDailyLimitReached ? (
          <>
            <div className="w-20 h-20 rounded-full bg-emerald-100 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <CalendarCheck className="w-10 h-10" />
            </div>
            <div className="space-y-2 max-w-md">
              <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
                {lang === 'ne'
                  ? `आजको ${dailyLimit}/${dailyLimit} ट्याप च्यालेन्ज पूरा भयो!`
                  : `Daily Limit Reached (${dailyLimit}/${dailyLimit})`}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {lang === 'ne'
                  ? `तपाईंले आजका सबै ${dailyLimit} पटक ट्याप पुरस्कार लिनुभयो। भोलि मध्यरात १२ बजे (नेपाली समय) पछि फेरि खेल्न सक्नुहुनेछ।`
                  : `You have completed all ${dailyLimit} Tap Tap Challenges for today. Your quota resets at midnight Nepal time.`}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <Link
                to="/ads"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#003893] hover:bg-[#002c75] text-white px-5 py-2.5 text-xs sm:text-sm font-bold min-h-[44px] whitespace-nowrap transition"
              >
                <Megaphone className="w-4 h-4" />
                {t('navAds')}
              </Link>
              <Link
                to="/tasks"
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 px-5 py-2.5 text-xs sm:text-sm font-bold min-h-[44px] whitespace-nowrap transition"
              >
                {t('navTasks')}
              </Link>
            </div>
          </>
        ) : isCheckpointLocked ? (
          <>
            <div className="w-20 h-20 rounded-full bg-amber-100 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <Lock className="w-9 h-9" />
            </div>
            <div className="space-y-1.5 max-w-md">
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                {lang === 'ne'
                  ? `${taps} ट्याप चेकप्वाइन्ट पुग्यो!`
                  : `Checkpoint Reached (${taps}/${targetTaps})`}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                {lang === 'ne'
                  ? `अर्को ${interval} ट्याप खोल्न तलको डाइरेक्ट विज्ञापन बटनमा क्लिक गर्नुहोस्।`
                  : `Click the direct sponsor link below to unlock your next ${interval} taps.`}
              </p>
            </div>
            <button
              type="button"
              data-no-direct-ad="true"
              onClick={handleOpenDirectAd}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#DC143C] hover:bg-rose-700 text-white px-6 py-3.5 text-sm font-extrabold shadow-lg min-h-[52px] transition whitespace-nowrap"
            >
              <ExternalLink className="w-4 h-4" />
              {lang === 'ne' ? 'विज्ञापन खोलेर जारी राख्नुहोस्' : 'Open Direct Ad to Continue'}
            </button>
          </>
        ) : isCompleted ? (
          <>
            <div className="w-20 h-20 rounded-full bg-emerald-100 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <CheckCircle2 className="w-10 h-10" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-xl font-extrabold text-slate-900 dark:text-white">
                {lang === 'ne'
                  ? `${targetTaps}/${targetTaps} ट्याप पूरा भयो!`
                  : `${targetTaps}/${targetTaps} Taps Complete!`}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                {lang === 'ne'
                  ? 'तपाईंको सिक्का पुरस्कार लिन तल क्लिक गर्नुहोस्।'
                  : 'Claim your coin reward below.'}
              </p>
            </div>
            <button
              type="button"
              disabled={claiming}
              onClick={() => void handleClaim()}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white px-7 py-3.5 text-sm font-extrabold shadow-lg min-h-[52px] disabled:opacity-60 transition whitespace-nowrap"
            >
              <CoinIcon className="w-5 h-5" />
              {claiming
                ? t('loading')
                : lang === 'ne'
                ? `+${formatCoins(rewardCoins)} सिक्का दाबी गर्नुहोस्`
                : `Claim +${formatCoins(rewardCoins)} Coins`}
            </button>
          </>
        ) : (
          <>
            <div className="relative flex items-center justify-center py-6">
              {/* Outer expanding shockwave rings on each tap */}
              {!prefersReducedMotion && rippleKey > 0 && (
                <AnimatePresence mode="popLayout">
                  <motion.span
                    key={`ring-outer-${rippleKey}`}
                    initial={{ scale: 0.92, opacity: 0.75 }}
                    animate={{ scale: 1.7, opacity: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.52, ease: 'easeOut' }}
                    className="pointer-events-none absolute w-44 h-44 rounded-full border-4 border-amber-400/70 dark:border-amber-300/60"
                  />
                  <motion.span
                    key={`ring-inner-${rippleKey}`}
                    initial={{ scale: 0.96, opacity: 0.65 }}
                    animate={{ scale: 1.42, opacity: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.38, ease: 'easeOut' }}
                    className="pointer-events-none absolute w-44 h-44 rounded-full border-2 border-[#DC143C]/70"
                  />
                </AnimatePresence>
              )}

              {/* Floating +1 Spark Particles */}
              <AnimatePresence>
                {bursts.map((b) => (
                  <motion.div
                    key={b.id}
                    initial={{ x: 0, y: -12, scale: 0.7, opacity: 1, rotate: 0 }}
                    animate={{ x: b.dx, y: b.dy, scale: 1.15, opacity: 0, rotate: b.rotate }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.65, ease: 'easeOut' }}
                    className={`pointer-events-none absolute z-20 flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-extrabold shadow-md ${
                      b.accent === 'gold'
                        ? 'bg-amber-400 text-slate-950'
                        : b.accent === 'crimson'
                        ? 'bg-[#DC143C] text-white'
                        : 'bg-[#003893] text-white'
                    }`}
                  >
                    <Zap className="w-3 h-3 fill-current" />
                    <span>+1</span>
                  </motion.div>
                ))}
              </AnimatePresence>

              {/* Main Interactive TAP ME Button */}
              <motion.button
                type="button"
                whileHover={prefersReducedMotion ? undefined : { scale: 1.03 }}
                whileTap={prefersReducedMotion ? undefined : { scale: 0.9 }}
                transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                onClick={handleTap}
                className="relative z-10 w-44 h-44 rounded-full bg-gradient-to-br from-[#F5B301] via-amber-500 to-[#DC143C] text-white shadow-2xl shadow-amber-500/30 ring-4 ring-amber-300/40 dark:ring-amber-500/25 flex flex-col items-center justify-center gap-1 select-none cursor-pointer focus:outline-none focus:ring-4 focus:ring-amber-400"
              >
                <span className="absolute inset-2 rounded-full border border-white/30 pointer-events-none" />
                <Hand className="w-9 h-9 drop-shadow-sm" />
                <span className="text-2xl font-black tracking-wide drop-shadow-sm">
                  TAP ME
                </span>
                {lang === 'ne' && (
                  <span className="text-[11px] font-bold text-amber-100 leading-none">
                    मलाई ट्याप गर्नुहोस्
                  </span>
                )}
                <motion.span
                  key={taps}
                  initial={prefersReducedMotion ? false : { scale: 1.25 }}
                  animate={{ scale: 1 }}
                  transition={{ duration: 0.16 }}
                  className="mt-1 font-mono-num text-xs font-extrabold bg-black/25 px-3 py-0.5 rounded-full"
                >
                  {taps} / {targetTaps}
                </motion.span>
              </motion.button>
            </div>

            <div className="space-y-1">
              <p className="text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300">
                {lang === 'ne'
                  ? `अर्को डाइरेक्ट लिङ्क ${nextCheckpointLeft} ट्याप पछि आउँछ।`
                  : `Next direct ad checkpoint in ${nextCheckpointLeft} taps.`}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {lang === 'ne'
                  ? `प्रत्येक ${interval} ट्यापमा डाइरेक्ट लिङ्क · ५० ट्यापमा +${rewardCoins} सिक्का · आज बाँकी: ${dailyLimit - todayClaims} पटक`
                  : `Direct link every ${interval} taps · +${rewardCoins} coins at ${targetTaps} · Remaining today: ${dailyLimit - todayClaims}/${dailyLimit}`}
              </p>
            </div>
          </>
        )}
      </div>

      <BannerAdWidget size="320x50" />
      <BannerAdWidget size="banner" />
    </div>
  );
};
