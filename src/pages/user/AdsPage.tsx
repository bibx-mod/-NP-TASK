import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  Play,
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
  type ParsedVastAd,
} from '../../lib/vastParser';
import { formatCoins, formatUserFacingError, isSafeHttpUrl } from '../../lib/utils';
import { claimWatchAdReward, syncFirestoreClock } from '../../services/firestoreService';
import { AdCarousel } from '../../components/AdCarousel';
import { BannerAdWidget } from '../../components/BannerAdWidget';
import { AdsIllustration, CoinIcon } from '../../components/Illustrations';
import type { AdItem } from '../../types/models';

type WatchModalStatus = 'loading' | 'playing';

interface WatchCandidate {
  mediaUrl: string;
  clickThroughUrl: string;
  vastAd: ParsedVastAd | null;
  title?: string;
  description?: string;
  durationSec?: number;
}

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
  const [candidates, setCandidates] = useState<WatchCandidate[]>([]);
  const [candidateIdx, setCandidateIdx] = useState(0);
  const [useCanvasStream, setUseCanvasStream] = useState(false);
  const [fallbackSponsorUrl, setFallbackSponsorUrl] = useState<string>(DIRECT_LINKS[0]);
  const [fallbackSponsorTitle, setFallbackSponsorTitle] = useState<string>('');
  const [fallbackSponsorDesc, setFallbackSponsorDesc] = useState<string>('');
  const [countdown, setCountdown] = useState(30);
  const [totalDuration, setTotalDuration] = useState(30);
  const [muted, setMuted] = useState(true);
  const [claiming, setClaiming] = useState(false);
  const [claimError, setClaimError] = useState('');
  const [videoReady, setVideoReady] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const requestIdRef = useRef(0);
  const countdownRef = useRef(30);
  const totalDurationRef = useRef(30);

  useEffect(() => {
    countdownRef.current = countdown;
  }, [countdown]);

  useEffect(() => {
    totalDurationRef.current = totalDuration;
  }, [totalDuration]);

  useEffect(() => {
    if (!profile?.uid) return;
    void syncFirestoreClock(profile.uid).then((ms) => setNowMs(ms));
  }, [profile?.uid]);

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
      const defaultSponsorUrl = DIRECT_LINKS[(slotNum - 1) % DIRECT_LINKS.length];
      setActiveSlot(slotNum);
      setModalStatus('loading');
      setClaimError('');
      setVideoReady(false);
      setCandidates([]);
      setCandidateIdx(0);
      setUseCanvasStream(false);
      setFallbackSponsorUrl(defaultSponsorUrl);

      const collected: WatchCandidate[] = [];
      const seenUrls = new Set<string>();
      let watchSec = defaultDurationSec;

      // 1) Collect all VAST network video candidates without blocking on strict pre-probe timeouts
      try {
        const vastList = await resolveVastCandidates((slotNum - 1) % VAST_SPOTS.length);
        if (requestIdRef.current !== myReqId) return;
        for (const v of vastList) {
          if (v.mediaUrl && !seenUrls.has(v.mediaUrl)) {
            seenUrls.add(v.mediaUrl);
            collected.push({
              mediaUrl: v.mediaUrl,
              clickThroughUrl: v.clickThroughUrl || defaultSponsorUrl,
              vastAd: v,
              durationSec: v.durationSeconds,
            });
          }
        }
      } catch {
        // Continue to Admin ads & sponsored partner fallback
      }

      // 2) Collect all active Admin video ads in rotated order
      const videoAds = watchPool.filter((a) => a.type === 'video' && isSafeHttpUrl(a.mediaUrl));
      for (let idx = 0; idx < videoAds.length; idx++) {
        const a = videoAds[(slotNum - 1 + idx) % videoAds.length];
        if (!a.mediaUrl || seenUrls.has(a.mediaUrl)) continue;
        seenUrls.add(a.mediaUrl);
        collected.push({
          mediaUrl: a.mediaUrl,
          clickThroughUrl: isSafeHttpUrl(a.ctaUrl) ? a.ctaUrl! : defaultSponsorUrl,
          vastAd: null,
          title: a.title,
          description: a.description,
          durationSec: a.durationSec,
        });
      }

      const linkFallback = watchPool.find((a) => isSafeHttpUrl(a.ctaUrl)) || null;
      if (requestIdRef.current !== myReqId) return;

      if (collected.length > 0) {
        const first = collected[0];
        if (first.vastAd) {
          fireTrackingUrls(first.vastAd.impressionUrls);
          watchSec = Math.max(
            defaultDurationSec,
            Math.min(60, first.durationSec || defaultDurationSec)
          );
        } else if (first.durationSec) {
          watchSec = Math.max(15, Math.min(120, first.durationSec));
        }
      } else {
        fireTrackingUrls([VAST_SPOTS[(slotNum - 1) % VAST_SPOTS.length]]);
      }

      setFallbackSponsorUrl(
        linkFallback?.ctaUrl && isSafeHttpUrl(linkFallback.ctaUrl)
          ? linkFallback.ctaUrl
          : defaultSponsorUrl
      );
      setFallbackSponsorTitle(linkFallback?.title || '');
      setFallbackSponsorDesc(linkFallback?.description || '');
      setCandidates(collected);
      setCandidateIdx(0);
      setUseCanvasStream(collected.length === 0);
      setTotalDuration(watchSec);
      setCountdown(watchSec);
      setModalStatus('playing');
    },
    [
      dailySlots,
      defaultDurationSec,
      lang,
      profile?.uid,
      remainingCooldownSec,
      showToast,
      watchPool,
      watchedToday,
    ]
  );

  // Countdown inside Watch Ad Modal (keeps ticking smoothly across fallbacks)
  useEffect(() => {
    if (activeSlot === null || modalStatus !== 'playing') return undefined;
    const id = window.setInterval(() => {
      setCountdown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeSlot, modalStatus]);

  const activeCandidate =
    modalStatus === 'playing' && !useCanvasStream ? candidates[candidateIdx] || null : null;
  const activeVideoUrl = activeCandidate?.mediaUrl || null;

  const advanceToNextCandidateOrCanvas = useCallback(() => {
    setVideoReady(false);
    const nextIdx = candidateIdx + 1;
    if (nextIdx < candidates.length) {
      const nextCand = candidates[nextIdx];
      if (nextCand?.vastAd) {
        fireTrackingUrls(nextCand.vastAd.impressionUrls);
      }
      setCandidateIdx(nextIdx);
    } else {
      setUseCanvasStream(true);
    }
  }, [candidateIdx, candidates]);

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
    if (!el || activeSlot === null || modalStatus !== 'playing' || !activeVideoUrl || useCanvasStream) {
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
  }, [activeSlot, modalStatus, activeVideoUrl, useCanvasStream, muted, startSafeVideoPlay]);

  // If a remote video stalls for 5.5s, fall back cleanly to next candidate or animated partner video stream
  useEffect(() => {
    if (
      activeSlot === null ||
      modalStatus !== 'playing' ||
      useCanvasStream ||
      !activeVideoUrl ||
      videoReady
    ) {
      return undefined;
    }
    const stallTimer = window.setTimeout(() => {
      advanceToNextCandidateOrCanvas();
    }, 5500);
    return () => window.clearTimeout(stallTimer);
  }, [activeSlot, modalStatus, useCanvasStream, activeVideoUrl, videoReady, advanceToNextCandidateOrCanvas]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.muted = muted;
  }, [muted]);

  // Smooth Animated Sponsored Partner Video Canvas when remote MP4s are unavailable or blocked
  useEffect(() => {
    if (activeSlot === null || modalStatus !== 'playing' || !useCanvasStream) return undefined;

    const canvas = streamCanvasRef.current;
    if (!canvas) return undefined;

    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let rafId = 0;
    const startTs = performance.now();
    const headline = fallbackSponsorTitle || 'Sponsored Partner Spotlight';
    const subline =
      fallbackSponsorDesc ||
      (lang === 'ne'
        ? 'पूरा टाइम हेर्नुहोस् र तलको बटनबाट सिक्का दाबी गर्नुहोस्'
        : 'Watch until timer hits 0s to claim your coin reward below');

    const drawFrame = (now: number) => {
      const elapsedSec = (now - startTs) / 1000;
      const w = canvas.width;
      const h = canvas.height;

      const grad = ctx.createLinearGradient(0, 0, w, h);
      const shift = Math.sin(elapsedSec * 0.7) * 0.14;
      grad.addColorStop(0, '#071434');
      grad.addColorStop(Math.max(0.2, Math.min(0.8, 0.5 + shift)), '#122454');
      grad.addColorStop(1, '#3b0a1a');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      const orbX = w * (0.25 + Math.sin(elapsedSec * 0.8) * 0.16);
      const orbY = h * (0.35 + Math.cos(elapsedSec * 0.6) * 0.14);
      const orbGrad = ctx.createRadialGradient(orbX, orbY, 10, orbX, orbY, w * 0.45);
      orbGrad.addColorStop(0, 'rgba(245, 179, 1, 0.28)');
      orbGrad.addColorStop(1, 'rgba(245, 179, 1, 0)');
      ctx.fillStyle = orbGrad;
      ctx.fillRect(0, 0, w, h);

      const orb2X = w * (0.75 + Math.cos(elapsedSec * 0.7) * 0.14);
      const orb2Y = h * (0.65 + Math.sin(elapsedSec * 0.9) * 0.12);
      const orb2Grad = ctx.createRadialGradient(orb2X, orb2Y, 10, orb2X, orb2Y, w * 0.4);
      orb2Grad.addColorStop(0, 'rgba(220, 20, 60, 0.25)');
      orb2Grad.addColorStop(1, 'rgba(220, 20, 60, 0)');
      ctx.fillStyle = orb2Grad;
      ctx.fillRect(0, 0, w, h);

      const bars = 9;
      const barW = 10;
      const barGap = 8;
      const startX = w / 2 - (bars * barW + (bars - 1) * barGap) / 2;
      for (let i = 0; i < bars; i++) {
        const amp = 14 + Math.abs(Math.sin(elapsedSec * 4.2 + i * 0.6)) * 28;
        ctx.fillStyle = i % 2 === 0 ? '#F5B301' : '#FB7185';
        ctx.beginPath();
        ctx.roundRect(startX + i * (barW + barGap), 110 - amp / 2, barW, amp, 5);
        ctx.fill();
      }

      const canvasFont =
        getComputedStyle(document.documentElement).getPropertyValue('--app-font-family').trim() ||
        '"Plus Jakarta Sans", "Noto Sans Devanagari", system-ui, sans-serif';

      ctx.fillStyle = 'rgba(245, 179, 1, 0.18)';
      ctx.beginPath();
      ctx.roundRect(w / 2 - 125, 154, 250, 34, 17);
      ctx.fill();
      ctx.strokeStyle = 'rgba(245, 179, 1, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#FCD34D';
      ctx.font = `700 14px ${canvasFont}`;
      ctx.textAlign = 'center';
      ctx.fillText('SPONSORED PARTNER VIDEO', w / 2, 176);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 30px ${canvasFont}`;
      ctx.fillText(headline.slice(0, 34), w / 2, 238);

      ctx.fillStyle = '#CBD5E1';
      ctx.font = `500 16px ${canvasFont}`;
      ctx.fillText(subline.slice(0, 56), w / 2, 276);

      const rem = countdownRef.current;
      const tot = Math.max(1, totalDurationRef.current);
      const pct = Math.min(1, Math.max(0, (tot - rem) / tot));

      ctx.fillStyle = rem === 0 ? '#10B981' : '#F5B301';
      ctx.beginPath();
      ctx.roundRect(w / 2 - 135, 326, 270, 48, 14);
      ctx.fill();
      ctx.fillStyle = '#0F172A';
      ctx.font = `800 16px ${canvasFont}`;
      ctx.fillText(rem === 0 ? 'READY TO CLAIM COINS' : `EARNING IN ${rem}s...`, w / 2, 356);

      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.beginPath();
      ctx.roundRect(60, h - 42, w - 120, 8, 4);
      ctx.fill();
      ctx.fillStyle = rem === 0 ? '#10B981' : '#F5B301';
      ctx.beginPath();
      ctx.roundRect(60, h - 42, Math.max(18, (w - 120) * pct), 8, 4);
      ctx.fill();

      rafId = requestAnimationFrame(drawFrame);
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(rafId);
  }, [activeSlot, modalStatus, useCanvasStream, fallbackSponsorTitle, fallbackSponsorDesc, lang]);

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
    setCandidates([]);
    setCandidateIdx(0);
    setUseCanvasStream(false);
    setClaimError('');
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
    setClaimError('');
    try {
      const res = await claimWatchAdReward({
        uid: profile.uid,
        slotNumber: activeSlot,
        economy,
      });
      setNowMs(getSyncedNowMs());
      showToast(
        lang === 'ne'
          ? `+${res.rewardCoins} सिक्का खातामा थपियो! (${res.todayCount}/${dailySlots})`
          : `+${res.rewardCoins} coins added! (${res.todayCount}/${dailySlots} today)`,
        'success'
      );
      closeModal();
    } catch (err: unknown) {
      const msg = formatUserFacingError(
        err,
        lang === 'ne'
          ? 'सिक्का दाबी गर्न समस्या भयो। कृपया पुनः प्रयास गर्नुहोस्।'
          : 'Unable to credit ad reward. Please try again.',
        lang
      );
      setClaimError(msg);
      showToast(msg, 'error');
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

  const clickTargetUrl = activeCandidate?.clickThroughUrl || fallbackSponsorUrl;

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
                ? 'अर्को विज्ञापन हेर्न कुलिङ टाइम बाँकी:'
                : 'Cooldown before next Watch Ad:'}
            </span>
          </div>
          <span className="font-mono-num font-extrabold text-base">{remainingCooldownSec}s</span>
        </div>
      )}

      {/* Watch Ad Slots */}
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

      {/* Banners & Admin Watch Placements */}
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
                    ? 'भिडियो विज्ञापन लोड हुँदैछ...'
                    : 'Requesting video ad...'
                  : countdown > 0
                  ? lang === 'ne'
                    ? `${countdown} सेकेन्ड पूरा हेर्नुहोस्, त्यसपछि सिक्का दाबी गर्नुहोस्`
                    : `Watch ${countdown}s remaining to claim +${rewardCoins} coins`
                  : lang === 'ne'
                  ? 'पूरा भयो! अब तल वा माथि सिक्का दाबी गर्नुहोस्'
                  : 'Complete! Claim your reward below'}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {!useCanvasStream && activeVideoUrl && (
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
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 px-4 py-2 text-xs sm:text-sm font-extrabold min-h-[44px] whitespace-nowrap disabled:opacity-60"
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
                    : 'Loading video ad...'}
                </p>
              </div>
            ) : !useCanvasStream && activeVideoUrl ? (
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
                  onError={advanceToNextCandidateOrCanvas}
                  onClick={() => {
                    if (countdown > 0) {
                      openDirectLinkNow(clickTargetUrl);
                    }
                  }}
                  className={`w-full h-full object-contain bg-black ${
                    countdown > 0 ? 'cursor-pointer' : 'cursor-default'
                  }`}
                />
                {countdown > 0 && (
                  <button
                    type="button"
                    data-no-direct-ad="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      openDirectLinkNow(clickTargetUrl);
                    }}
                    className="absolute bottom-4 right-4 bg-[#DC143C] hover:bg-rose-700 text-white px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xl z-20"
                  >
                    <span>{lang === 'ne' ? 'अफर हेर्नुहोस्' : 'Visit Sponsor'}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center gap-4">
                <div
                  onClick={() => {
                    if (countdown > 0) {
                      openDirectLinkNow(clickTargetUrl);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (countdown > 0 && (e.key === 'Enter' || e.key === ' ')) {
                      openDirectLinkNow(clickTargetUrl);
                    }
                  }}
                  className={`relative w-full max-w-2xl aspect-video rounded-2xl overflow-hidden border border-white/15 shadow-2xl bg-[#071434] ${
                    countdown > 0 ? 'cursor-pointer' : 'cursor-default'
                  }`}
                >
                  <canvas
                    ref={streamCanvasRef}
                    width={800}
                    height={450}
                    className="w-full h-full block object-cover"
                  />
                </div>
                {countdown > 0 && (
                  <button
                    type="button"
                    data-no-direct-ad="true"
                    onClick={() => openDirectLinkNow(clickTargetUrl)}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-white/10 hover:bg-white/20 text-white px-5 py-2.5 text-xs font-bold min-h-[42px]"
                  >
                    <span>{lang === 'ne' ? 'प्रायोजक अफर खोल्नुहोस्' : 'Visit Partner Offer'}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Inline Claim Footer Bar when countdown completes (or shows error on retry) */}
          {(modalStatus === 'playing' && (countdown === 0 || Boolean(claimError))) && (
            <div className="px-4 py-3.5 sm:px-6 bg-slate-900 border-t border-white/15 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
              {claimError ? (
                <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-rose-300">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{claimError}</span>
                </div>
              ) : (
                <p className="text-xs sm:text-sm font-bold text-emerald-300">
                  {lang === 'ne'
                    ? `बधाई छ! +${rewardCoins} सिक्का लिन तलको बटन थिच्नुहोस्।`
                    : `Ad watch complete! Tap below to credit +${rewardCoins} coins.`}
                </p>
              )}

              <div className="flex items-center gap-2.5 w-full sm:w-auto">
                <button
                  type="button"
                  data-no-direct-ad="true"
                  disabled={claiming}
                  onClick={() => void handleClaimReward()}
                  className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-6 py-3 text-sm font-extrabold min-h-[48px] shadow-lg shadow-emerald-500/25 disabled:opacity-60 transition whitespace-nowrap"
                >
                  <CoinIcon className="w-5 h-5" />
                  {claiming
                    ? t('loading')
                    : lang === 'ne'
                    ? `+${rewardCoins} सिक्का दाबी गर्नुहोस्`
                    : `Claim +${rewardCoins} Coins`}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
