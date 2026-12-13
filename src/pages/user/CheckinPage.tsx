import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  Flame,
  Loader2,
  Play,
  Sparkles,
  Volume2,
  VolumeX,
  X,
  AlertTriangle,
} from 'lucide-react';
import { collection, getDocs, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { useAuth } from '../../contexts/AuthContext';
import { useI18n } from '../../contexts/I18nContext';
import { useSettings } from '../../contexts/SettingsContext';
import { useToast } from '../../contexts/ToastContext';
import { db } from '../../lib/firebase';
import {
  formatCountdown,
  getNepalDayIndex,
  getSyncedNowMs,
  msUntilNepalMidnight,
} from '../../lib/nepalTime';
import { DIRECT_LINKS, openDirectLinkNow } from '../../lib/directAds';
import { setAdModalActive } from '../../lib/adNetworkLoader';
import { VAST_SPOTS, fireTrackingUrls, resolveVastCandidates, type ParsedVastAd } from '../../lib/vastParser';
import { formatCoins, formatUserFacingError, isSafeHttpUrl } from '../../lib/utils';
import { claimDailyCheckin, syncFirestoreClock } from '../../services/firestoreService';
import { CheckinIllustration, CoinIcon } from '../../components/Illustrations';
import type { AdItem, CheckinClaim } from '../../types/models';

export const CheckinPage: React.FC = () => {
  const { profile } = useAuth();
  const { t, lang } = useI18n();
  const { checkin } = useSettings();
  const { showToast } = useToast();

  const [claims, setClaims] = useState<CheckinClaim[]>([]);
  const [nowMs, setNowMs] = useState(() => getSyncedNowMs());
  const [countdown, setCountdown] = useState(() => formatCountdown(msUntilNepalMidnight()));
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState('');
  const [claimedReward, setClaimedReward] = useState<number | null>(null);

  // Check-in Ad Gate State
  const [adModalOpen, setAdModalOpen] = useState(false);
  const [adLoading, setAdLoading] = useState(false);
  const [adVast, setAdVast] = useState<ParsedVastAd | null>(null);
  const [adFallback, setAdFallback] = useState<AdItem | null>(null);
  const [adVideoFailed, setAdVideoFailed] = useState(false);
  const [adVideoReady, setAdVideoReady] = useState(false);
  const [adCountdown, setAdCountdown] = useState(30);
  const [adTotalSec, setAdTotalSec] = useState(30);
  const [muted, setMuted] = useState(true);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (!profile?.uid) return;
    void syncFirestoreClock(profile.uid).then((ms) => setNowMs(ms));
  }, [profile?.uid]);

  useEffect(() => {
    const timer = setInterval(() => {
      const synced = getSyncedNowMs();
      setNowMs(synced);
      setCountdown(formatCountdown(msUntilNepalMidnight(synced)));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!adModalOpen) return undefined;
    setAdModalActive(true);
    return () => setAdModalActive(false);
  }, [adModalOpen]);

  useEffect(() => {
    if (!profile?.uid) return;
    const q = query(
      collection(db, 'checkins'),
      where('userId', '==', profile.uid),
      orderBy('nepalDayIndex', 'desc')
    );
    const unsub = onSnapshot(q, (snap) => {
      setClaims(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CheckinClaim, 'id'>) })));
    });
    return () => unsub();
  }, [profile?.uid]);

  const todayIndex = getNepalDayIndex(nowMs);
  const alreadyClaimedToday = (profile?.lastCheckinDay || 0) >= todayIndex;
  const currentStreak =
    (profile?.lastCheckinDay || 0) >= todayIndex - 1 ? Number(profile?.streakCount || 0) : 0;

  const cycleLen = Math.max(1, checkin.cycleLength || 7);
  const rewards = checkin.rewardsByDay?.length ? checkin.rewardsByDay : [10, 15, 20, 30, 40, 60, 100];
  const activeStepInCycle = alreadyClaimedToday
    ? (Math.max(1, currentStreak) - 1) % cycleLen
    : currentStreak % cycleLen;

  const executeCheckinClaim = async (): Promise<boolean> => {
    if (!profile?.uid) return false;
    setClaiming(true);
    setClaimError('');
    try {
      const res = await claimDailyCheckin(profile.uid, checkin);
      setNowMs(getSyncedNowMs());
      setClaimedReward(res.rewardCoins);
      showToast(
        lang === 'ne'
          ? `+${res.rewardCoins} सिक्का दाबी भयो! (दिन ${res.streakDay} स्ट्रिक)`
          : `Claimed +${res.rewardCoins} coins! Day ${res.streakDay} streak.`,
        'success'
      );
      return true;
    } catch (err: unknown) {
      const msg = formatUserFacingError(
        err,
        lang === 'ne'
          ? 'दैनिक चेक-इन दाबी गर्न समस्या भयो।'
          : 'Unable to claim check-in.',
        lang
      );
      setClaimError(msg);
      showToast(msg, 'error');
      return false;
    } finally {
      setClaiming(false);
    }
  };

  const handleStartCheckin = async () => {
    if (!profile?.uid || alreadyClaimedToday || claiming) return;
    if (checkin.adGateEnabled === false) {
      await executeCheckinClaim();
      return;
    }

    setAdModalOpen(true);
    setAdLoading(true);
    setAdVideoFailed(false);
    setAdVideoReady(false);
    setAdVast(null);
    setAdFallback(null);

    const targetSec = Math.max(15, Math.round(Number(checkin.adDurationSec || 30)));
    let resolvedSec = targetSec;

    try {
      const snap = await getDocs(query(collection(db, 'ads'), where('active', '==', true)));
      const allAds = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdItem, 'id'>) }));
      const checkinPool = allAds.filter(
        (a) => !a.placement || a.placement === 'all' || a.placement === 'checkin'
      );
      const videoAds = checkinPool.filter((a) => a.type === 'video' && isSafeHttpUrl(a.mediaUrl));

      if (videoAds.length > 0) {
        const picked = videoAds[Math.floor(Math.random() * videoAds.length)];
        setAdFallback(picked);
        resolvedSec = Math.max(15, Math.min(120, Number(picked.durationSec || targetSec)));
      } else {
        const vastList = await resolveVastCandidates(todayIndex % VAST_SPOTS.length);
        const vast = vastList.find((v) => Boolean(v.mediaUrl)) || null;
        if (vast?.mediaUrl) {
          setAdVast(vast);
          resolvedSec = Math.max(targetSec, Math.min(60, vast.durationSeconds || targetSec));
          fireTrackingUrls(vast.impressionUrls);
        } else {
          fireTrackingUrls([VAST_SPOTS[todayIndex % VAST_SPOTS.length]]);
          if (checkinPool.length > 0) {
            setAdFallback(checkinPool[Math.floor(Math.random() * checkinPool.length)]);
          }
        }
      }
    } catch {
      fireTrackingUrls([VAST_SPOTS[todayIndex % VAST_SPOTS.length]]);
    } finally {
      setAdTotalSec(resolvedSec);
      setAdCountdown(resolvedSec);
      setAdLoading(false);
    }
  };

  useEffect(() => {
    if (!adModalOpen || adLoading) return;
    const id = window.setInterval(() => {
      setAdCountdown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [adModalOpen, adLoading]);

  const activeMediaUrl =
    !adVideoFailed && adFallback?.type === 'video' && isSafeHttpUrl(adFallback.mediaUrl)
      ? adFallback.mediaUrl
      : !adVideoFailed && adVast?.mediaUrl
      ? adVast.mediaUrl
      : null;

  const startSafeVideoPlay = async (el: HTMLVideoElement | null) => {
    if (!el || !el.isConnected) return;
    el.muted = muted;
    try {
      await el.play();
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      if (!el.muted) {
        el.muted = true;
        try {
          await el.play();
        } catch {
          // ignore
        }
      }
    }
  };

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !adModalOpen || adLoading || !activeMediaUrl) return undefined;
    let cancelled = false;
    el.muted = muted;

    const run = async () => {
      if (cancelled) return;
      await startSafeVideoPlay(el);
    };
    void run();

    return () => {
      cancelled = true;
      try {
        el.pause();
      } catch {
        // ignore
      }
    };
  }, [adModalOpen, adLoading, activeMediaUrl]);

  useEffect(() => {
    if (!adModalOpen || adLoading || !activeMediaUrl || adVideoReady) return undefined;
    const stallTimer = window.setTimeout(() => {
      setAdVideoFailed(true);
    }, 6000);
    return () => window.clearTimeout(stallTimer);
  }, [adModalOpen, adLoading, activeMediaUrl, adVideoReady]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.muted = muted;
  }, [muted]);

  const closeAdModal = () => {
    if (videoRef.current) {
      try {
        videoRef.current.pause();
      } catch {
        // ignore
      }
    }
    setAdModalOpen(false);
    setClaimError('');
  };

  const handleFinishAdAndClaim = async () => {
    if (adCountdown > 0 || claiming) return;
    const ok = await executeCheckinClaim();
    if (ok) {
      closeAdModal();
    }
  };

  const elapsedPct =
    adTotalSec > 0 ? Math.min(100, Math.round(((adTotalSec - adCountdown) / adTotalSec) * 100)) : 100;

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div className="flex items-start gap-4">
          <CheckinIllustration className="w-14 h-14 shrink-0" />
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
              {t('checkinTitle')}
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {t('checkinSub')}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-4 text-xs font-semibold">
              <span className="inline-flex items-center gap-1.5 text-[#DC143C]">
                <Flame className="w-4 h-4" />
                {t('currentStreak')}: <span className="font-mono-num">{currentStreak}</span> {t('days')}
              </span>
              <span className="text-slate-500 dark:text-slate-400 font-mono-num">
                {t('nextResetIn')}: {countdown}
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          data-no-direct-ad="true"
          disabled={!checkin.enabled || alreadyClaimedToday || claiming}
          onClick={() => void handleStartCheckin()}
          className="rounded-2xl bg-[#003893] hover:bg-[#002c75] text-white px-6 py-3.5 text-sm font-bold transition min-h-[50px] disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {!checkin.enabled
            ? 'Check-in Paused'
            : alreadyClaimedToday
            ? t('claimedToday')
            : claiming
            ? t('loading')
            : checkin.adGateEnabled !== false
            ? lang === 'ne'
              ? 'विज्ञापन हेरेर बोनस लिनुहोस्'
              : 'Watch Ad & Claim Today'
            : t('claimToday')}
        </button>
      </div>

      {claimedReward !== null && (
        <motion.div
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          className="rounded-2xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 p-4 flex items-center justify-center gap-3 text-amber-900 dark:text-amber-200 font-bold"
        >
          <Sparkles className="w-5 h-5 text-[#F5B301]" />
          <span>+{claimedReward} coins added to your wallet!</span>
        </motion.div>
      )}

      {/* Cycle Reward Grid */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <h2 className="text-base font-bold text-slate-900 dark:text-white mb-4">
          {cycleLen}-Day Streak Rewards
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          {Array.from({ length: cycleLen }).map((_, idx) => {
            const reward = rewards[idx % rewards.length] || 10;
            const isPastDone = alreadyClaimedToday
              ? idx <= activeStepInCycle
              : idx < activeStepInCycle;
            const isTodayTarget = !alreadyClaimedToday && idx === activeStepInCycle;

            return (
              <div
                key={idx}
                className={`rounded-2xl border p-3.5 text-center flex flex-col items-center gap-2 transition ${
                  isTodayTarget
                    ? 'border-[#DC143C] bg-rose-50/60 dark:bg-rose-950/20 ring-2 ring-[#DC143C]/20'
                    : isPastDone
                    ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/20'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40'
                }`}
              >
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Day {idx + 1}
                </span>
                {isPastDone ? (
                  <CheckCircle2 className="w-7 h-7 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <CoinIcon className="w-7 h-7" />
                )}
                <span className="font-mono-num text-sm font-extrabold text-slate-900 dark:text-white">
                  +{formatCoins(reward)}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Claim History */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <div className="flex items-center gap-2 mb-4">
          <Calendar className="w-4 h-4 text-[#003893] dark:text-blue-400" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Checked Days Calendar
          </h2>
        </div>

        {claims.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            No check-ins recorded yet. Claim Day 1 above!
          </p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {claims.slice(0, 28).map((c) => (
              <div
                key={c.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 flex items-center justify-between text-xs"
              >
                <span className="font-mono-num text-slate-700 dark:text-slate-300">
                  {c.nepalDate}
                </span>
                <span className="font-mono-num font-bold text-emerald-600 dark:text-emerald-400">
                  +{c.rewardCoins}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Check-in Ad Gate Verification Modal */}
      {adModalOpen && (
        <div
          data-no-direct-ad="true"
          className="fixed inset-0 z-[96] w-screen h-[100dvh] bg-slate-950 text-white flex flex-col overflow-hidden"
        >
          <progress
            value={elapsedPct}
            max={100}
            className="block w-full h-1.5 shrink-0 appearance-none bg-slate-800 [&::-webkit-progress-bar]:bg-slate-800 [&::-webkit-progress-value]:bg-gradient-to-r [&::-webkit-progress-value]:from-[#F5B301] [&::-webkit-progress-value]:to-emerald-400"
          />

          <div className="px-4 py-3 sm:px-6 bg-slate-900 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <p className="text-sm font-extrabold truncate">
                {lang === 'ne' ? 'चेक-इन विज्ञापन प्रमाणीकरण' : 'Daily Check-in Ad Verification'}
              </p>
              <p className="text-[11px] text-slate-300 truncate">
                {adCountdown > 0
                  ? lang === 'ne'
                    ? `बोनस पाउन ${adCountdown} सेकेन्ड पूरा हेर्नुहोस्`
                    : `Watch ${adCountdown}s to unlock your daily check-in reward`
                  : lang === 'ne'
                  ? 'पूरा भयो! अब आजको बोनस लिनुहोस्'
                  : 'Complete! Tap Claim Bonus'}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {activeMediaUrl && (
                <button
                  type="button"
                  data-no-direct-ad="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMuted((m) => !m);
                  }}
                  className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 min-h-[44px] min-w-[44px] flex items-center justify-center"
                >
                  {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
              )}

              {adCountdown === 0 ? (
                <button
                  type="button"
                  data-no-direct-ad="true"
                  disabled={claiming}
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleFinishAdAndClaim();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 px-4 py-2 text-xs sm:text-sm font-extrabold min-h-[44px]"
                >
                  <CoinIcon className="w-4 h-4" />
                  {claiming ? t('loading') : t('claimToday')}
                </button>
              ) : (
                <button
                  type="button"
                  data-no-direct-ad="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeAdModal();
                  }}
                  className="inline-flex items-center gap-1 rounded-xl bg-white/10 hover:bg-white/20 px-3 py-2 text-xs font-semibold min-h-[44px]"
                >
                  <X className="w-4 h-4" />
                  <span className="font-mono-num">
                    <Clock className="w-3 h-3 inline mr-1" />
                    {adCountdown}s
                  </span>
                </button>
              )}
            </div>
          </div>

          <div className="relative flex-1 min-h-0 bg-black flex items-center justify-center p-4">
            {adLoading ? (
              <Loader2 className="w-8 h-8 animate-spin text-amber-400" />
            ) : activeMediaUrl ? (
              <div className="relative w-full h-full flex items-center justify-center">
                {!adVideoReady && (
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/80 text-slate-300 z-10">
                    <Loader2 className="w-8 h-8 animate-spin motion-reduce:animate-none text-amber-400" />
                    <span className="text-xs font-semibold">
                      {lang === 'ne' ? 'भिडियो लोड हुँदैछ...' : 'Loading video ad...'}
                    </span>
                  </div>
                )}
                <video
                  ref={videoRef}
                  key={activeMediaUrl}
                  preload="auto"
                  playsInline
                  loop
                  muted={muted}
                  src={activeMediaUrl}
                  onLoadedMetadata={() => void startSafeVideoPlay(videoRef.current)}
                  onCanPlay={() => {
                    setAdVideoReady(true);
                    void startSafeVideoPlay(videoRef.current);
                  }}
                  onLoadedData={() => setAdVideoReady(true)}
                  onPlaying={() => setAdVideoReady(true)}
                  onError={() => setAdVideoFailed(true)}
                  className="w-full h-full object-contain bg-black"
                />
              </div>
            ) : (
              <div className="max-w-md text-center space-y-4">
                <div className="w-16 h-16 rounded-2xl bg-amber-400/15 border border-amber-400/30 text-amber-300 flex items-center justify-center mx-auto">
                  <Play className="w-8 h-8 fill-current" />
                </div>
                <p className="text-lg font-extrabold">
                  {adFallback?.title ||
                    (lang === 'ne' ? 'प्रायोजित चेक-इन विज्ञापन' : 'Sponsored Check-in Partner')}
                </p>
                <p className="text-xs sm:text-sm text-slate-300">
                  {adFallback?.description ||
                    (lang === 'ne'
                      ? 'विज्ञापन टाइमर सकिएपछि आजको दैनिक बोनस स्वतः सक्रिय हुन्छ।'
                      : 'Once the countdown finishes, claim your Nepal Time daily streak coins.')}
                </p>
                <button
                  type="button"
                  onClick={() =>
                    openDirectLinkNow(
                      adFallback?.ctaUrl ||
                        adVast?.clickThroughUrl ||
                        DIRECT_LINKS[todayIndex % DIRECT_LINKS.length]
                    )
                  }
                  className="inline-flex items-center gap-2 rounded-xl bg-[#F5B301] text-slate-950 px-5 py-2.5 text-xs font-extrabold min-h-[44px]"
                >
                  {lang === 'ne' ? 'प्रायोजक हेर्नुहोस्' : 'Visit Partner'}
                  <ExternalLink className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {!adLoading && (adCountdown === 0 || Boolean(claimError)) && (
            <div className="px-4 py-3.5 sm:px-6 bg-slate-900 border-t border-white/15 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
              {claimError ? (
                <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-rose-300">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{claimError}</span>
                </div>
              ) : (
                <p className="text-xs sm:text-sm font-bold text-emerald-300">
                  {lang === 'ne'
                    ? 'विज्ञापन पूरा भयो! अब तल क्लिक गरी आजको चेक-इन बोनस लिनुहोस्।'
                    : 'Verification complete! Tap below to claim today’s check-in bonus.'}
                </p>
              )}

              <button
                type="button"
                data-no-direct-ad="true"
                disabled={claiming}
                onClick={() => void handleFinishAdAndClaim()}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-6 py-3 text-sm font-extrabold min-h-[48px] shadow-lg shadow-emerald-500/25 disabled:opacity-60 transition whitespace-nowrap"
              >
                <CoinIcon className="w-5 h-5" />
                {claiming ? t('loading') : t('claimToday')}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
