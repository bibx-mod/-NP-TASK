import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  CalendarCheck,
  CheckCircle2,
  Clock,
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
import { getNepalDayIndex, getSyncedNowMs } from '../../lib/nepalTime';
import {
  isLegacyDirectLink,
  openDirectLinkNow,
  TAP_CHALLENGE_DIRECT_LINK,
} from '../../lib/directAds';
import { formatCoins, formatUserFacingError } from '../../lib/utils';
import { claimTapChallengeReward, syncFirestoreClock } from '../../services/firestoreService';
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

interface PersistedTapProgress {
  dayIndex: number;
  taps: number;
  clearedCheckpoint: number;
  linkVisitState: 'idle' | 'visiting' | 'early_return';
  earlyReturnSec: number;
  openedAtMs: number | null;
  leftAppAtMs: number | null;
  sawLeave: boolean;
  activeCheckpointTaps: number;
  updatedAtMs: number;
}

function getTapStorageKey(uid: string): string {
  return `nptask_tap_progress_${uid}`;
}

function readTapProgress(uid: string): PersistedTapProgress | null {
  if (!uid || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(getTapStorageKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedTapProgress>;
    if (typeof parsed.dayIndex !== 'number') return null;
    return {
      dayIndex: Math.trunc(parsed.dayIndex),
      taps: Math.max(0, Math.trunc(Number(parsed.taps || 0))),
      clearedCheckpoint: Math.max(0, Math.trunc(Number(parsed.clearedCheckpoint || 0))),
      linkVisitState:
        parsed.linkVisitState === 'visiting' || parsed.linkVisitState === 'early_return'
          ? parsed.linkVisitState
          : 'idle',
      earlyReturnSec: Math.max(0, Math.trunc(Number(parsed.earlyReturnSec || 0))),
      openedAtMs: typeof parsed.openedAtMs === 'number' ? parsed.openedAtMs : null,
      leftAppAtMs: typeof parsed.leftAppAtMs === 'number' ? parsed.leftAppAtMs : null,
      sawLeave: Boolean(parsed.sawLeave),
      activeCheckpointTaps: Math.max(0, Math.trunc(Number(parsed.activeCheckpointTaps || 0))),
      updatedAtMs: typeof parsed.updatedAtMs === 'number' ? parsed.updatedAtMs : Date.now(),
    };
  } catch {
    return null;
  }
}

function writeTapProgress(uid: string, progress: PersistedTapProgress): void {
  if (!uid || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getTapStorageKey(uid), JSON.stringify(progress));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

function clearTapProgress(uid: string): void {
  if (!uid || typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(getTapStorageKey(uid));
  } catch {
    // Ignore storage errors
  }
}

export const TapChallengePage: React.FC = () => {
  const { firebaseUser, profile } = useAuth();
  const { t, lang } = useI18n();
  const { economy } = useSettings();
  const { showToast } = useToast();
  const prefersReducedMotion = useReducedMotion();

  const uid = profile?.uid || firebaseUser?.uid || '';

  const targetTaps = Math.max(10, Math.round(Number(economy.tapChallengeTargetTaps ?? 50)));
  const rewardCoins = Math.max(1, Math.round(Number(economy.tapChallengeRewardCoins ?? 25)));
  const interval = Math.max(2, Math.round(Number(economy.tapChallengeLinkInterval ?? 10)));
  const dailyLimit = Math.max(1, Math.round(Number(economy.tapChallengeDailyLimit ?? 5)));
  const rawAdminDirectUrl = (economy.tapChallengeDirectUrl || '').trim();
  const primaryDirectUrl =
    rawAdminDirectUrl && !isLegacyDirectLink(rawAdminDirectUrl)
      ? rawAdminDirectUrl
      : TAP_CHALLENGE_DIRECT_LINK;

  const REQUIRED_LINK_STAY_SEC = 15;
  const REQUIRED_LINK_STAY_MS = REQUIRED_LINK_STAY_SEC * 1000;

  const [taps, setTaps] = useState(0);
  const [clearedCheckpoint, setClearedCheckpoint] = useState(0);
  const [linkVisitState, setLinkVisitState] = useState<'idle' | 'visiting' | 'early_return'>('idle');
  const [earlyReturnSec, setEarlyReturnSec] = useState(0);
  const [visitingElapsedSec, setVisitingElapsedSec] = useState(0);
  const [claiming, setClaiming] = useState(false);
  const [nowMs, setNowMs] = useState(() => getSyncedNowMs());
  const [bursts, setBursts] = useState<TapBurst[]>([]);
  const [rippleKey, setRippleKey] = useState(0);

  const burstIdRef = useRef(0);
  const cleanupTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const openedAtMsRef = useRef<number | null>(null);
  const leftAppAtMsRef = useRef<number | null>(null);
  const sawLeaveRef = useRef(false);
  const activeCheckpointTapsRef = useRef(0);
  const hydratedKeyRef = useRef('');
  const latestStateRef = useRef<PersistedTapProgress>({
    dayIndex: getNepalDayIndex(nowMs),
    taps: 0,
    clearedCheckpoint: 0,
    linkVisitState: 'idle',
    earlyReturnSec: 0,
    openedAtMs: null,
    leftAppAtMs: null,
    sawLeave: false,
    activeCheckpointTaps: 0,
    updatedAtMs: Date.now(),
  });

  useEffect(() => {
    if (!uid) return;
    void syncFirestoreClock(uid).then((ms) => setNowMs(ms));
  }, [uid]);

  useEffect(() => {
    const timers = cleanupTimersRef.current;
    return () => {
      timers.forEach((timerId) => clearTimeout(timerId));
      timers.clear();
    };
  }, []);

  const todayIndex = getNepalDayIndex(nowMs);
  const todayClaims =
    Number(profile?.lastTapDayIndex || 0) === todayIndex
      ? Math.max(0, Math.trunc(Number(profile?.tapClaimsTodayCount || 0)))
      : 0;

  const isDailyLimitReached = Boolean(profile) && todayClaims >= dailyLimit;
  const isCheckpointLocked =
    !isDailyLimitReached &&
    taps > 0 &&
    taps < targetTaps &&
    taps % interval === 0 &&
    clearedCheckpoint < taps;
  const isCompleted = !isDailyLimitReached && taps >= targetTaps;

  // Hydrate saved Tap Challenge progress once per (uid, todayIndex) so leaving or app restart keeps progress intact
  useEffect(() => {
    if (!uid) return;
    const key = `${uid}_${todayIndex}`;
    if (hydratedKeyRef.current === key) return;
    hydratedKeyRef.current = key;

    const saved = readTapProgress(uid);
    if (!saved) return;

    if (saved.dayIndex !== todayIndex) {
      clearTapProgress(uid);
      setTaps(0);
      setClearedCheckpoint(0);
      setLinkVisitState('idle');
      setEarlyReturnSec(0);
      setVisitingElapsedSec(0);
      openedAtMsRef.current = null;
      leftAppAtMsRef.current = null;
      sawLeaveRef.current = false;
      activeCheckpointTapsRef.current = 0;
      return;
    }

    setTaps(saved.taps);
    setClearedCheckpoint(saved.clearedCheckpoint);

    if (saved.linkVisitState === 'visiting') {
      const startMs = saved.leftAppAtMs ?? saved.openedAtMs;
      const elapsedMs = startMs ? Math.max(0, Date.now() - startMs) : 0;

      if (startMs && elapsedMs >= REQUIRED_LINK_STAY_MS) {
        const unlockAt = Math.max(
          saved.clearedCheckpoint,
          saved.activeCheckpointTaps || saved.taps
        );
        openedAtMsRef.current = null;
        leftAppAtMsRef.current = null;
        sawLeaveRef.current = false;
        activeCheckpointTapsRef.current = 0;
        setClearedCheckpoint(unlockAt);
        setLinkVisitState('idle');
        setEarlyReturnSec(0);
        setVisitingElapsedSec(0);
        const unlockedSnapshot: PersistedTapProgress = {
          dayIndex: todayIndex,
          taps: saved.taps,
          clearedCheckpoint: unlockAt,
          linkVisitState: 'idle',
          earlyReturnSec: 0,
          openedAtMs: null,
          leftAppAtMs: null,
          sawLeave: false,
          activeCheckpointTaps: 0,
          updatedAtMs: Date.now(),
        };
        latestStateRef.current = unlockedSnapshot;
        writeTapProgress(uid, unlockedSnapshot);
        showToast(
          lang === 'ne'
            ? `१५ सेकेन्ड पूरा भयो! अब अर्को ${interval} ट्याप जारी राख्नुहोस्।`
            : `15s verified! Your next ${interval} taps are unlocked.`,
          'success'
        );
      } else {
        const stayedSec = Math.max(0, Math.floor(elapsedMs / 1000));
        openedAtMsRef.current = null;
        leftAppAtMsRef.current = null;
        sawLeaveRef.current = false;
        activeCheckpointTapsRef.current = 0;
        setLinkVisitState('early_return');
        setEarlyReturnSec(stayedSec);
        setVisitingElapsedSec(0);
        const earlySnapshot: PersistedTapProgress = {
          dayIndex: todayIndex,
          taps: saved.taps,
          clearedCheckpoint: saved.clearedCheckpoint,
          linkVisitState: 'early_return',
          earlyReturnSec: stayedSec,
          openedAtMs: null,
          leftAppAtMs: null,
          sawLeave: false,
          activeCheckpointTaps: 0,
          updatedAtMs: Date.now(),
        };
        latestStateRef.current = earlySnapshot;
        writeTapProgress(uid, earlySnapshot);
      }
      return;
    }

    if (saved.linkVisitState === 'early_return') {
      setLinkVisitState('early_return');
      setEarlyReturnSec(saved.earlyReturnSec);
    } else {
      setLinkVisitState('idle');
      setEarlyReturnSec(0);
    }
  }, [uid, todayIndex, REQUIRED_LINK_STAY_MS, interval, lang, showToast]);

  // Clear local progress cleanly once daily quota is completed
  useEffect(() => {
    if (!uid || !profile || !isDailyLimitReached) return;
    clearTapProgress(uid);
    if (taps > 0 || clearedCheckpoint > 0 || linkVisitState !== 'idle') {
      setTaps(0);
      setClearedCheckpoint(0);
      setLinkVisitState('idle');
      setEarlyReturnSec(0);
      setVisitingElapsedSec(0);
      openedAtMsRef.current = null;
      leftAppAtMsRef.current = null;
      sawLeaveRef.current = false;
      activeCheckpointTapsRef.current = 0;
    }
  }, [uid, profile, isDailyLimitReached, taps, clearedCheckpoint, linkVisitState]);

  // Keep latest progress mirrored & persisted after hydration
  useEffect(() => {
    if (!uid) return;
    if (hydratedKeyRef.current !== `${uid}_${todayIndex}`) return;
    if (isDailyLimitReached) return;

    const snapshot: PersistedTapProgress = {
      dayIndex: todayIndex,
      taps,
      clearedCheckpoint,
      linkVisitState,
      earlyReturnSec,
      openedAtMs: openedAtMsRef.current,
      leftAppAtMs: leftAppAtMsRef.current,
      sawLeave: sawLeaveRef.current,
      activeCheckpointTaps: activeCheckpointTapsRef.current,
      updatedAtMs: Date.now(),
    };
    latestStateRef.current = snapshot;
    writeTapProgress(uid, snapshot);
  }, [
    uid,
    todayIndex,
    taps,
    clearedCheckpoint,
    linkVisitState,
    earlyReturnSec,
    isDailyLimitReached,
  ]);

  // Flush synchronously if the OS backgrounds or suspends the PWA tab
  useEffect(() => {
    if (!uid) return undefined;
    const flushNow = () => {
      if (hydratedKeyRef.current !== `${uid}_${todayIndex}`) return;
      if (isDailyLimitReached) return;
      writeTapProgress(uid, {
        ...latestStateRef.current,
        openedAtMs: openedAtMsRef.current,
        leftAppAtMs: leftAppAtMsRef.current,
        sawLeave: sawLeaveRef.current,
        activeCheckpointTaps: activeCheckpointTapsRef.current,
        updatedAtMs: Date.now(),
      });
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushNow();
      }
    };
    window.addEventListener('pagehide', flushNow);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', flushNow);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [uid, todayIndex, isDailyLimitReached]);

  const handleTap = () => {
    if (isDailyLimitReached || isCompleted || isCheckpointLocked || claiming) return;

    const nextTaps = Math.min(targetTaps, taps + 1);
    setTaps(nextTaps);
    if (uid && hydratedKeyRef.current === `${uid}_${todayIndex}`) {
      const nextSnapshot: PersistedTapProgress = {
        ...latestStateRef.current,
        dayIndex: todayIndex,
        taps: nextTaps,
        clearedCheckpoint,
        updatedAtMs: Date.now(),
      };
      latestStateRef.current = nextSnapshot;
      writeTapProgress(uid, nextSnapshot);
    }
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

  useEffect(() => {
    if (linkVisitState !== 'visiting') return undefined;

    const handleLeave = () => {
      if (!sawLeaveRef.current) {
        sawLeaveRef.current = true;
        leftAppAtMsRef.current = Date.now();
        if (uid && hydratedKeyRef.current === `${uid}_${todayIndex}`) {
          writeTapProgress(uid, {
            ...latestStateRef.current,
            linkVisitState: 'visiting',
            openedAtMs: openedAtMsRef.current,
            leftAppAtMs: leftAppAtMsRef.current,
            sawLeave: true,
            activeCheckpointTaps: activeCheckpointTapsRef.current,
            updatedAtMs: Date.now(),
          });
        }
      }
    };

    const handleReturnCheck = () => {
      if (document.visibilityState === 'hidden') {
        handleLeave();
        return;
      }
      if (!sawLeaveRef.current) return;

      const startMs = leftAppAtMsRef.current ?? openedAtMsRef.current ?? Date.now();
      const elapsedMs = Date.now() - startMs;

      if (elapsedMs >= REQUIRED_LINK_STAY_MS) {
        const unlockAt = activeCheckpointTapsRef.current;
        openedAtMsRef.current = null;
        leftAppAtMsRef.current = null;
        sawLeaveRef.current = false;
        setLinkVisitState('idle');
        setEarlyReturnSec(0);
        setVisitingElapsedSec(0);
        setClearedCheckpoint(unlockAt);
        showToast(
          lang === 'ne'
            ? `१५ सेकेन्ड पूरा भयो! अब अर्को ${interval} ट्याप जारी राख्नुहोस्।`
            : `15s verified! Your next ${interval} taps are unlocked.`,
          'success'
        );
      } else {
        const stayedSec = Math.max(0, Math.floor(elapsedMs / 1000));
        openedAtMsRef.current = null;
        leftAppAtMsRef.current = null;
        sawLeaveRef.current = false;
        setVisitingElapsedSec(0);
        setEarlyReturnSec(stayedSec);
        setLinkVisitState('early_return');
        showToast(
          lang === 'ne'
            ? `तपाईं ${stayedSec} सेकेन्डमै ब्याक आउनुभयो! १५ सेकेन्ड पूरा नगरी खोल्न मिल्दैन, फेरि लिङ्क खोल्नुहोस्।`
            : `Returned in ${stayedSec}s! You must stay 15s on the link—please open it again.`,
          'error'
        );
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        handleLeave();
      } else {
        handleReturnCheck();
      }
    };

    const onBlur = () => {
      handleLeave();
    };

    const onFocus = () => {
      handleReturnCheck();
    };

    const tick = window.setInterval(() => {
      const startMs = leftAppAtMsRef.current ?? openedAtMsRef.current;
      if (!startMs) return;
      const elapsedMs = Date.now() - startMs;
      setVisitingElapsedSec(Math.floor(elapsedMs / 1000));

      // If user clicked open link but never left our tab after 2.5s (e.g. blocked popup / closed immediately)
      if (
        !sawLeaveRef.current &&
        !document.hidden &&
        document.hasFocus() &&
        elapsedMs >= 2500
      ) {
        openedAtMsRef.current = null;
        leftAppAtMsRef.current = null;
        setVisitingElapsedSec(0);
        setEarlyReturnSec(0);
        setLinkVisitState('early_return');
        showToast(
          lang === 'ne'
            ? 'लिङ्क खुलेर १५ सेकेन्ड बस्नै पर्छ। कृपया फेरि लिङ्क खोल्नुहोस्।'
            : 'Please make sure the sponsor link opens and stay on it for 15 seconds.',
          'error'
        );
      }
    }, 500);

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    window.addEventListener('pageshow', onFocus);

    return () => {
      window.clearInterval(tick);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('pageshow', onFocus);
    };
  }, [linkVisitState, interval, lang, showToast, REQUIRED_LINK_STAY_MS, uid, todayIndex]);

  const handleOpenDirectAd = () => {
    if (isDailyLimitReached) return;
    const chosenUrl = primaryDirectUrl || TAP_CHALLENGE_DIRECT_LINK;

    const now = Date.now();
    activeCheckpointTapsRef.current = taps;
    openedAtMsRef.current = now;
    leftAppAtMsRef.current = null;
    sawLeaveRef.current = false;
    setVisitingElapsedSec(0);
    setEarlyReturnSec(0);
    setLinkVisitState('visiting');
    if (uid && hydratedKeyRef.current === `${uid}_${todayIndex}`) {
      writeTapProgress(uid, {
        ...latestStateRef.current,
        dayIndex: todayIndex,
        taps,
        clearedCheckpoint,
        linkVisitState: 'visiting',
        earlyReturnSec: 0,
        openedAtMs: now,
        leftAppAtMs: null,
        sawLeave: false,
        activeCheckpointTaps: taps,
        updatedAtMs: now,
      });
    }

    openDirectLinkNow(chosenUrl, true);
    showToast(
      lang === 'ne'
        ? 'लिङ्क खुल्यो! कृपया कम्तीमा १५ सेकेन्ड नबसी ब्याक नआउनुहोस्।'
        : 'Link opened! Stay on that page for at least 15 seconds before returning.',
      'info'
    );
  };

  const handleClaim = async () => {
    if (!profile?.uid || isDailyLimitReached || !isCompleted || claiming) return;
    setClaiming(true);
    try {
      const res = await claimTapChallengeReward({ uid: profile.uid, economy });
      setNowMs(getSyncedNowMs());
      showToast(
        lang === 'ne'
          ? `बधाई छ! +${res.rewardCoins} सिक्का खातामा थपियो (${res.todayCount}/${dailyLimit})।`
          : `Awesome! +${res.rewardCoins} coins added (${res.todayCount}/${dailyLimit} today)!`,
        'success'
      );
      clearTapProgress(profile.uid);
      setTaps(0);
      setClearedCheckpoint(0);
      setLinkVisitState('idle');
      setEarlyReturnSec(0);
      setVisitingElapsedSec(0);
      openedAtMsRef.current = null;
      leftAppAtMsRef.current = null;
      sawLeaveRef.current = false;
      activeCheckpointTapsRef.current = 0;
      setBursts([]);
    } catch (err: unknown) {
      showToast(
        formatUserFacingError(
          err,
          lang === 'ne' ? 'सिक्का दाबी गर्न समस्या भयो।' : 'Unable to claim reward.',
          lang
        ),
        'error'
      );
    } finally {
      setClaiming(false);
    }
  };

  const pct = isDailyLimitReached ? 100 : Math.min(100, Math.round((taps / targetTaps) * 100));
  const nextCheckpointLeft = interval - (taps % interval);

  return (
    <div data-no-direct-ad="true" className="max-w-2xl mx-auto space-y-6">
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
                ? `दैनिक अधिकतम ${dailyLimit} पटक खेल्न मिल्छ · हरेक ${interval} ट्यापपछि डाइरेक्ट लिङ्क खोलेर कम्तीमा १५ सेकेन्ड बस्नुहोस्।`
                : `Limit ${dailyLimit} times per day · Open the sponsor link every ${interval} taps & stay 15s.`}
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
      <div
        data-no-direct-ad="true"
        className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-10 flex flex-col items-center text-center space-y-6 overflow-hidden relative"
      >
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
            <div
              className={`w-20 h-20 rounded-full flex items-center justify-center ${
                linkVisitState === 'early_return'
                  ? 'bg-rose-100 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400'
                  : linkVisitState === 'visiting'
                  ? 'bg-blue-100 dark:bg-blue-950/50 text-[#003893] dark:text-blue-400'
                  : 'bg-amber-100 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400'
              }`}
            >
              {linkVisitState === 'early_return' ? (
                <AlertTriangle className="w-9 h-9" />
              ) : linkVisitState === 'visiting' ? (
                <Clock className="w-9 h-9 animate-pulse" />
              ) : (
                <Lock className="w-9 h-9" />
              )}
            </div>
            <div className="space-y-2 max-w-md">
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                {linkVisitState === 'early_return'
                  ? lang === 'ne'
                    ? '१५ सेकेन्डभन्दा अगाडि ब्याक आउन पाइँदैन!'
                    : 'Returned Too Early! Stay 15s on the Link'
                  : linkVisitState === 'visiting'
                  ? lang === 'ne'
                    ? 'लिङ्क खुलेको छ — कम्तीमा १५ सेकेन्ड बस्नुहोस्...'
                    : 'Link Opened — Stay on Sponsor Page for 15s...'
                  : lang === 'ne'
                  ? `${taps} ट्याप चेकप्वाइन्ट पुग्यो!`
                  : `Checkpoint Reached (${taps}/${targetTaps})`}
              </h2>

              {linkVisitState === 'early_return' ? (
                <div className="rounded-2xl border border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/35 px-4 py-3 text-xs sm:text-sm font-semibold text-rose-700 dark:text-rose-300">
                  {lang === 'ne'
                    ? `तपाईं ${earlyReturnSec} सेकेन्डमै फर्कनुभयो (१५ सेकेन्ड आवश्यक छ)। कृपया फेरि तल थिचेर लिङ्क खोल्नुहोस् र पूरा १५ सेकेन्ड त्यहाँ बस्नुहोस्।`
                    : `You returned after ${earlyReturnSec}s (15s required). Re-open the link below and stay on it for a full 15 seconds before coming back.`}
                </div>
              ) : linkVisitState === 'visiting' ? (
                <div className="rounded-2xl border border-blue-200 dark:border-blue-900/70 bg-blue-50 dark:bg-blue-950/35 px-4 py-3 text-xs sm:text-sm font-semibold text-blue-800 dark:text-blue-200 space-y-1">
                  <p>
                    {lang === 'ne'
                      ? 'खोलिएको लिङ्कमा कम्तीमा १५ सेकेन्ड बसेर मात्र ब्याक आउनुहोस्। १५ सेकेन्ड पूरा भएपछि स्वतः खुल्नेछ।'
                      : 'Keep the opened link open for at least 15 seconds. Once you return after 15s, your next taps unlock automatically.'}
                  </p>
                  <p className="font-mono-num text-xs font-extrabold">
                    {lang === 'ne'
                      ? `बितेको समय: ${visitingElapsedSec} / ${REQUIRED_LINK_STAY_SEC} सेकेन्ड`
                      : `Time elapsed: ${visitingElapsedSec}s / ${REQUIRED_LINK_STAY_SEC}s`}
                  </p>
                </div>
              ) : (
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                  {lang === 'ne'
                    ? `अर्को ${interval} ट्याप खोल्न तलको लिङ्क खोल्नुहोस् र कम्तीमा १५ सेकेन्ड त्यहाँ बसेर मात्र ब्याक आउनुहोस्।`
                    : `Open the sponsor link below and stay on it for at least 15 seconds before returning to unlock your next ${interval} taps.`}
                </p>
              )}
            </div>
            <button
              type="button"
              data-no-direct-ad="true"
              onClick={handleOpenDirectAd}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#DC143C] hover:bg-rose-700 text-white px-6 py-3.5 text-sm font-extrabold shadow-lg min-h-[52px] transition whitespace-nowrap cursor-pointer"
            >
              <ExternalLink className="w-4 h-4" />
              {linkVisitState === 'early_return'
                ? lang === 'ne'
                  ? 'फेरि लिङ्क खोल्नुहोस् (१५ सेकेन्ड बस्नुहोस्)'
                  : 'Re-open Link (Stay 15s)'
                : linkVisitState === 'visiting'
                ? lang === 'ne'
                  ? 'फेरि लिङ्क खोल्नुहोस् (१५ सेकेन्ड)'
                  : 'Open Sponsor Link Again (15s)'
                : lang === 'ne'
                ? 'लिङ्क खोलेर १५ सेकेन्ड बस्नुहोस्'
                : 'Open Direct Ad (Stay 15s)'}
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
