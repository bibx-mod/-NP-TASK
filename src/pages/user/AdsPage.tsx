import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  Play,
  RefreshCw,
  ServerCrash,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useAuth } from '../../contexts/AuthContext';
import { useI18n } from '../../contexts/I18nContext';
import { useSettings } from '../../contexts/SettingsContext';
import { useToast } from '../../contexts/ToastContext';
import { db } from '../../lib/firebase';
import { getNepalDayIndex, getSyncedNowMs } from '../../lib/nepalTime';
import { DIRECT_LINKS, openDirectLinkNow } from '../../lib/directAds';
import { setAdModalActive } from '../../lib/adNetworkLoader';
import {
  VAST_SPOTS,
  fireTrackingUrls,
  resolveVastCandidates,
  verifyPlayableVideoUrl,
  type ParsedVastAd,
} from '../../lib/vastParser';
import { formatCoins, isSafeHttpUrl } from '../../lib/utils';
import { claimWatchAdReward } from '../../services/firestoreService';
import { AdCarousel } from '../../components/AdCarousel';
import { BannerAdWidget } from '../../components/BannerAdWidget';
import { AdsIllustration, CoinIcon } from '../../components/Illustrations';
import type { AdItem } from '../../types/models';

type WatchModalStatus = 'loading' | 'playing' | 'unavailable';

export const AdsPage: React.FC = () => {
  const { profile } = useAuth();
  const { t, lang } = useI18n();
  const { economy } = useSettings();
  const { showToast } = useToast();

  const [ads, setAds] = useState<AdItem[]>([]);
  const [nowMs, setNowMs] = useState(() => getSyncedNowMs());

  // Watch Ad Modal State
  const [activeSlot, setActiveSlot] = useState<number | null>(null);
  const [modalStatus, setModalStatus] = useState<WatchModalStatus>('loading');
  const [modalVast, setModalVast] = useState<ParsedVastAd | null>(null);
  const [modalAdminAd, setModalAdminAd] = useState<AdItem | null>(null);
  const [countdown, setCountdown] = useState(30);
  const [totalDuration, setTotalDuration] = useState(30);
  const [muted, setMuted] = useState(true);
  const [claiming, setClaiming] = useState(false);
  const [videoReady, setVideoReady] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const requestIdRef = useRef(0);

  const pickFirstPlayable = useCallback(
    async <T,>(items: T[], getUrl: (item: T) => string | null | undefined): Promise<T | null> => {
      const valid = items.filter((item) => Boolean(getUrl(item)));
      if (valid.length === 0) return null;
      return new Promise((resolve) => {
        let pending = valid.length;
        let settled = false;
        valid.forEach((item) => {
          const url = getUrl(item)!;
          void verifyPlayableVideoUrl(url, 4500)
            .then((ok) => {
              if (!settled && ok) {
                settled = true;
                resolve(item);
                return;
              }
              pending -= 1;
              if (!settled && pending === 0) {
                resolve(null);
              }
            })
            .catch(() => {
              pending -= 1;
              if (!settled && pending === 0) {
                resolve(null);
              }
            });
        });
      });
    },
    []
  );

  useEffect(() => {
    const q = query(collection(db, 'ads'), where('active', '==', true));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setAds(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdItem, 'id'>) })));
      },
      () => setAds([])
    );
    return () => unsub();
  }, []);

  // Tick every second to keep cooldown timer & slot readiness live
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(getSyncedNowMs());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (activeSlot === null) return undefined;
    setAdModalActive(true);
    return () => setAdModalActive(false);
  }, [activeSlot]);

  const dailySlots = Math.max(1, Math.round(Number(economy.watchAdDailySlots ?? 5)));
  const rewardCoins = Math.max(1, Math.round(Number(economy.watchAdRewardCoins ?? 10)));
  const cooldownSec = Math.max(10, Math.round(Number(economy.watchAdCooldownSec ?? 60)));
  const defaultDurationSec = Math.max(10, Math.round(Number(economy.watchAdDurationSec ?? 30)));

  const todayIndex = getNepalDayIndex(nowMs);
  const watchedToday =
    Number(profile?.watchAdsDayIndex || 0) === todayIndex
      ? Math.max(0, Math.trunc(Number(profile?.watchAdsTodayCount || 0)))
      : 0;

  const lastWatchMs = Number(profile?.lastWatchAdAtMs || 0);
  const remainingCooldownSec =
    lastWatchMs > 0 ? Math.max(0, Math.ceil((lastWatchMs + cooldownSec * 1000 - nowMs) / 1000)) : 0;

  const watchPool = useMemo(() => {
    return ads.filter((a) => !a.placement || a.placement === 'all' || a.placement === 'watch');
  }, [ads]);

  const startWatchSlot = useCallback(
    async (slotNum: number) => {
      if (!profile?.uid) return;
      if (watchedToday >= dailySlots) {
        showToast(
          lang === 'ne'
            ? `आजको ${dailySlots} विज्ञापन सीमा पूरा भयो।`
            : `Daily Watch Ad limit (${dailySlots}/${dailySlots}) reached.`,
          'info'
        );
        return;
      }
      if (remainingCooldownSec > 0) {
        showToast(
          lang === 'ne'
            ? `कृपया ${remainingCooldownSec} सेकेन्ड पर्खनुहोस्।`
            : `Please wait ${remainingCooldownSec}s before watching the next ad.`,
          'info'
        );
        return;
      }

      const myReqId = ++requestIdRef.current;
      setActiveSlot(slotNum);
      setModalStatus('loading');
      setVideoReady(false);
      setModalVast(null);
      setModalAdminAd(null);

      let resolvedVast: ParsedVastAd | null = null;
      let resolvedAdmin: AdItem | null = null;
      let watchSec = defaultDurationSec;

      // 1) Request real video ad across all VAST spots & verify playability in parallel
      try {
        const vastList = await resolveVastCandidates((slotNum - 1) % VAST_SPOTS.length);
        if (requestIdRef.current !== myReqId) return;
        const firstVast = await pickFirstPlayable(vastList, (v) => v.mediaUrl);
        if (requestIdRef.current !== myReqId) return;
        if (firstVast) {
          resolvedVast = firstVast;
          watchSec = Math.max(
            defaultDurationSec,
            Math.min(60, firstVast.durationSeconds || defaultDurationSec)
          );
          fireTrackingUrls(firstVast.impressionUrls);
        }
      } catch {
        // Proceed to check Admin-uploaded video ads
      }

      // 2) If VAST network returned no playable video, check active Admin video ads in parallel
      if (!resolvedVast) {
        const videoAds = watchPool.filter(
          (a) => a.type === 'video' && isSafeHttpUrl(a.mediaUrl)
        );
        if (videoAds.length > 0) {
          const rotated = videoAds.map(
            (_, idx) => videoAds[(slotNum - 1 + idx) % videoAds.length]
          );
          const firstAdmin = await pickFirstPlayable(rotated, (a) =>
            isSafeHttpUrl(a.mediaUrl) ? a.mediaUrl : null
          );
          if (requestIdRef.current !== myReqId) return;
          if (firstAdmin) {
            resolvedAdmin = firstAdmin;
            watchSec = firstAdmin.durationSec
              ? Math.max(15, Math.min(120, firstAdmin.durationSec))
              : defaultDurationSec;
          }
        }
      }

      if (requestIdRef.current !== myReqId) return;

      if (!resolvedVast && !resolvedAdmin) {
        // Strict rule: never show a static card or award coins if no playable video ad arrived
        setModalStatus('unavailable');
        return;
      }

      setModalVast(resolvedVast);
      setModalAdminAd(resolvedAdmin);
      setTotalDuration(watchSec);
      setCountdown(watchSec);
      setModalStatus('playing');
    },
    [
      dailySlots,
      defaultDurationSec,
      lang,
      pickFirstPlayable,
      profile?.uid,
      remainingCooldownSec,
      showToast,
      watchPool,
      watchedToday,
    ]
  );

  // Countdown inside Watch Ad Modal (only while video is actively playing)
  useEffect(() => {
    if (activeSlot === null || modalStatus !== 'playing') return undefined;
    const id = window.setInterval(() => {
      setCountdown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeSlot, modalStatus]);

  const activeVideoUrl =
    modalStatus === 'playing' && modalVast?.mediaUrl
      ? modalVast.mediaUrl
      : modalStatus === 'playing' &&
        modalAdminAd?.type === 'video' &&
        isSafeHttpUrl(modalAdminAd.mediaUrl)
      ? modalAdminAd.mediaUrl
      : null;

  const startSafeVideoPlay = useCallback(
    async (el: HTMLVideoElement | null) => {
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
    },
    [muted]
  );

  // Safe video lifecycle via ref (no raw autoPlay)
  useEffect(() => {
    const el = videoRef.current;
    if (!el || activeSlot === null || modalStatus !== 'playing' || !activeVideoUrl) {
      return undefined;
    }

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
  }, [activeSlot, modalStatus, activeVideoUrl, muted, startSafeVideoPlay]);

  useEffect(() => {
    if (activeSlot === null || modalStatus !== 'playing' || !activeVideoUrl || videoReady) {
      return undefined;
    }
    const stallTimer = window.setTimeout(() => {
      setModalStatus('unavailable');
    }, 7000);
    return () => window.clearTimeout(stallTimer);
  }, [activeSlot, modalStatus, activeVideoUrl, videoReady]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.muted = muted;
  }, [muted]);

  const closeModal = () => {
    requestIdRef.current += 1;
    if (videoRef.current) {
      try {
        videoRef.current.pause();
      } catch {
        // ignore
      }
    }
    setActiveSlot(null);
    setModalStatus('loading');
    setModalVast(null);
    setModalAdminAd(null);
  };

  const handleClaimReward = async () => {
    if (
      !profile?.uid ||
      activeSlot === null ||
      modalStatus !== 'playing' ||
      countdown > 0 ||
      claiming
    ) {
      return;
    }
    setClaiming(true);
    try {
      const res = await claimWatchAdReward({
        uid: profile.uid,
        slotNumber: activeSlot,
        economy,
      });
      showToast(
        lang === 'ne'
          ? `+${res.rewardCoins} सिक्का खातामा थपियो! (${res.todayCount}/${dailySlots})`
          : `+${res.rewardCoins} coins added! (${res.todayCount}/${dailySlots} today)`,
        'success'
      );
      closeModal();
    } catch (err: any) {
      showToast(err?.message || 'Unable to credit ad reward.', 'error');
    } finally {
      setClaiming(false);
    }
  };

  const elapsedPct =
    modalStatus !== 'playing'
      ? 0
      : totalDuration > 0
      ? Math.min(100, Math.round(((totalDuration - countdown) / totalDuration) * 100))
      : 100;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <AdsIllustration className="w-11 h-11 shrink-0" />
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
              {t('navAds')}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {lang === 'ne'
                ? `स्वैच्छिक रूपमा भिडियो विज्ञापन हेरेर प्रति विज्ञापन +${rewardCoins} सिक्का कमाउनुहोस् (${cooldownSec} सेकेन्ड कुलिङ टाइम)।`
                : `Watch optional video ads intentionally to earn +${rewardCoins} coins each (${cooldownSec}s cooldown between ads).`}
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/30 px-4 py-2.5 flex items-center gap-3 shrink-0">
          <CoinIcon className="w-5 h-5" />
          <div>
            <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
              {lang === 'ne' ? 'आज हेरेको' : 'Today Watched'}
            </p>
            <p className="font-mono-num text-base font-extrabold text-slate-900 dark:text-white">
              {watchedToday} / {dailySlots}
            </p>
          </div>
        </div>
      </div>

      {/* Cooldown Banner */}
      {remainingCooldownSec > 0 && watchedToday < dailySlots && (
        <div className="rounded-2xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm text-blue-900 dark:text-blue-200">
          <div className="flex items-center gap-2 font-semibold">
            <Clock className="w-4 h-4 animate-spin motion-reduce:animate-none shrink-0" />
            <span>
              {lang === 'ne'
                ? 'अर्को विज्ञापन हेर्न १ मिनेट पर्खनुहोस्:'
                : 'Cooldown before next Watch Ad:'}
            </span>
          </div>
          <span className="font-mono-num font-extrabold text-base">{remainingCooldownSec}s</span>
        </div>
      )}

      {/* 5 Watch Ad Slots */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {Array.from({ length: dailySlots }).map((_, idx) => {
          const slotNum = idx + 1;
          const isCompleted = idx < watchedToday;
          const isNextUnlocked = idx === watchedToday && remainingCooldownSec === 0;
          const isCooldownBlocked = idx === watchedToday && remainingCooldownSec > 0;
          const isFutureLocked = idx > watchedToday;

          return (
            <div
              key={slotNum}
              className={`rounded-2xl border p-5 flex flex-col justify-between gap-4 transition ${
                isCompleted
                  ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20'
                  : isNextUnlocked
                  ? 'border-[#003893] bg-white dark:bg-slate-900 shadow-sm ring-1 ring-[#003893]/20'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 opacity-85'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {lang === 'ne' ? `भिडियो विज्ञापन #${slotNum}` : `Watch Ad #${slotNum}`}
                  </p>
                  <p className="mt-1 text-lg font-extrabold font-mono-num text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                    <CoinIcon className="w-5 h-5" />+{formatCoins(rewardCoins)} {t('coins')}
                  </p>
                </div>
                {isCompleted ? (
                  <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : (
                  <span className="text-xs font-mono-num font-semibold text-slate-500 dark:text-slate-400">
                    {defaultDurationSec}s
                  </span>
                )}
              </div>

              <button
                type="button"
                data-no-direct-ad="true"
                disabled={isCompleted || isCooldownBlocked || isFutureLocked}
                onClick={() => void startWatchSlot(slotNum)}
                className={`w-full inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-bold min-h-[44px] transition whitespace-nowrap ${
                  isCompleted
                    ? 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 cursor-default'
                    : isNextUnlocked
                    ? 'bg-[#003893] hover:bg-[#002c75] text-white cursor-pointer'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-not-allowed'
                }`}
              >
                {isCompleted ? (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    {lang === 'ne' ? 'कमाइ भइसक्यो' : 'Claimed'}
                  </>
                ) : isCooldownBlocked ? (
                  <>
                    <Clock className="w-4 h-4" />
                    <span className="font-mono-num">
                      {lang === 'ne'
                        ? `${remainingCooldownSec}s पर्खनुहोस्`
                        : `Wait ${remainingCooldownSec}s`}
                    </span>
                  </>
                ) : isFutureLocked ? (
                  <span>
                    {lang === 'ne' ? `पहिले #${slotNum - 1} हेर्नुहोस्` : `Unlock after #${slotNum - 1}`}
                  </span>
                ) : (
                  <>
                    <Play className="w-4 h-4 fill-current" />
                    {lang === 'ne' ? 'भिडियो हेर्नुहोस्' : 'Watch Video'}
                  </>
                )}
              </button>
            </div>
          );
        })}
      </div>

      {/* Explicit Direct Partner Offer */}
      <div className="rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-gradient-to-r from-[#DC143C] to-[#9b0b28] text-white p-5 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wider text-amber-200 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            {lang === 'ne' ? 'प्रायोजित डाइरेक्ट अफर' : 'Sponsored Partner Offer'}
          </p>
          <p className="mt-1 text-base font-extrabold truncate">
            {lang === 'ne' ? 'विशेष पार्टनर अफर हेर्नुहोस्' : 'Explore Featured Partner Offers'}
          </p>
        </div>
        <button
          type="button"
          data-no-direct-ad="true"
          onClick={() => openDirectLinkNow()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-white text-[#DC143C] px-4 py-2.5 text-xs font-extrabold min-h-[44px] shrink-0 whitespace-nowrap"
        >
          <span>{t('openLink')}</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Bicea & Admin Watch Placements */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto] gap-4 items-start">
        <div className="space-y-4">
          <BannerAdWidget size="banner" />
          <BannerAdWidget size="320x50" />
          <AdCarousel placement="watch" limitCount={20} />
        </div>
        <div className="flex justify-center">
          <BannerAdWidget size="160x600" />
        </div>
      </div>

      {/* Interactive Watch Ad Fullscreen Modal */}
      {activeSlot !== null && (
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
                {lang === 'ne'
                  ? `Watch Ad #${activeSlot} (+${rewardCoins} सिक्का)`
                  : `Watch Ad #${activeSlot} (+${rewardCoins} Coins)`}
              </p>
              <p className="text-[11px] text-slate-300 truncate">
                {modalStatus === 'loading'
                  ? lang === 'ne'
                    ? 'भिडियो विज्ञापन अनुरोध गरिँदैछ...'
                    : 'Requesting video ad...'
                  : modalStatus === 'unavailable'
                  ? lang === 'ne'
                    ? 'अहिले भिडियो विज्ञापन उपलब्ध छैन'
                    : 'Video ad unavailable right now'
                  : countdown > 0
                  ? lang === 'ne'
                    ? `${countdown} सेकेन्ड पूरा हेर्नुहोस्, त्यसपछि सिक्का दाबी गर्नुहोस्`
                    : `Watch ${countdown}s remaining to claim +${rewardCoins} coins`
                  : lang === 'ne'
                  ? 'पूरा भयो! अब तल सिक्का दाबी गर्नुहोस्'
                  : 'Complete! Claim your reward below'}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {activeVideoUrl && (
                <button
                  type="button"
                  data-no-direct-ad="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMuted((m) => !m);
                  }}
                  className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 min-h-[44px] min-w-[44px] flex items-center justify-center"
                  title={muted ? 'Unmute' : 'Mute'}
                >
                  {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
              )}

              {modalStatus === 'playing' && countdown === 0 ? (
                <button
                  type="button"
                  data-no-direct-ad="true"
                  disabled={claiming}
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleClaimReward();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 px-4 py-2 text-xs sm:text-sm font-extrabold min-h-[44px] whitespace-nowrap"
                >
                  <CoinIcon className="w-4 h-4" />
                  {claiming
                    ? t('loading')
                    : lang === 'ne'
                    ? `+${rewardCoins} सिक्का लिनुहोस्`
                    : `Claim +${rewardCoins} Coins`}
                </button>
              ) : (
                <button
                  type="button"
                  data-no-direct-ad="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    closeModal();
                  }}
                  className="inline-flex items-center gap-1 rounded-xl bg-white/10 hover:bg-white/20 px-3 py-2 text-xs font-semibold min-h-[44px] whitespace-nowrap"
                >
                  <X className="w-4 h-4" />
                  {modalStatus === 'playing' ? (
                    <span className="font-mono-num">{countdown}s</span>
                  ) : (
                    <span>{lang === 'ne' ? 'बन्द' : 'Close'}</span>
                  )}
                </button>
              )}
            </div>
          </div>

          <div className="relative flex-1 min-h-0 bg-black flex items-center justify-center p-4">
            {modalStatus === 'loading' ? (
              <div className="flex flex-col items-center gap-3 text-slate-300 text-center">
                <Loader2 className="w-9 h-9 animate-spin motion-reduce:animate-none text-amber-400" />
                <p className="text-sm font-semibold">
                  {lang === 'ne'
                    ? 'विज्ञापन नेटवर्कबाट भिडियो लोड हुँदैछ...'
                    : 'Requesting video ad from ad network...'}
                </p>
              </div>
            ) : modalStatus === 'playing' && activeVideoUrl ? (
              <div className="relative w-full h-full flex items-center justify-center">
                {!videoReady && (
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/80 text-slate-300 z-10">
                    <Loader2 className="w-8 h-8 animate-spin motion-reduce:animate-none text-amber-400" />
                    <span className="text-xs font-semibold">
                      {lang === 'ne' ? 'भिडियो प्ले हुँदैछ...' : 'Buffering video...'}
                    </span>
                  </div>
                )}
                <video
                  ref={videoRef}
                  key={activeVideoUrl}
                  preload="auto"
                  playsInline
                  loop
                  muted={muted}
                  src={activeVideoUrl}
                  onLoadedMetadata={() => void startSafeVideoPlay(videoRef.current)}
                  onCanPlay={() => {
                    setVideoReady(true);
                    void startSafeVideoPlay(videoRef.current);
                  }}
                  onLoadedData={() => setVideoReady(true)}
                  onPlaying={() => setVideoReady(true)}
                  onError={() => setModalStatus('unavailable')}
                  onClick={() =>
                    openDirectLinkNow(
                      modalVast?.clickThroughUrl ||
                        modalAdminAd?.ctaUrl ||
                        DIRECT_LINKS[activeSlot % DIRECT_LINKS.length]
                    )
                  }
                  className="w-full h-full object-contain bg-black cursor-pointer"
                />
              </div>
            ) : (
              <div className="max-w-md w-full rounded-3xl border border-white/10 bg-slate-900/90 p-7 text-center space-y-5 shadow-2xl">
                <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-400/30 text-amber-300 flex items-center justify-center mx-auto">
                  <ServerCrash className="w-8 h-8" />
                </div>
                <div className="space-y-2">
                  <h2 className="text-lg font-extrabold text-white">
                    {lang === 'ne'
                      ? 'सर्भर व्यस्त छ, कृपया एकछिन पछि पुनः प्रयास गर्नुहोस्'
                      : 'Server busy, please try again later'}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                    {lang === 'ne'
                      ? 'अहिले विज्ञापन नेटवर्कबाट भिडियो प्राप्त हुन सकेन। तपाईंको कुनै कुलिङ टाइम काटिएको छैन।'
                      : 'No video ad is currently available from the ad server. Your slot and cooldown remain unaffected.'}
                  </p>
                </div>
                <div className="flex items-center justify-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => void startWatchSlot(activeSlot)}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#F5B301] hover:bg-amber-400 text-slate-950 px-5 py-2.5 text-xs sm:text-sm font-extrabold min-h-[44px] whitespace-nowrap transition"
                  >
                    <RefreshCw className="w-4 h-4" />
                    {lang === 'ne' ? 'पुनः प्रयास गर्नुहोस्' : 'Try Again'}
                  </button>
                  <button
                    type="button"
                    onClick={closeModal}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-white/10 hover:bg-white/20 text-white px-5 py-2.5 text-xs sm:text-sm font-bold min-h-[44px] whitespace-nowrap transition"
                  >
                    {lang === 'ne' ? 'बन्द गर्नुहोस्' : 'Close'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
