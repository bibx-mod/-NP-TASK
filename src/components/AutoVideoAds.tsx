import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Clock,
  ExternalLink,
  Loader2,
  Play,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { useI18n } from '../contexts/I18nContext';
import { db } from '../lib/firebase';
import { isSafeHttpUrl } from '../lib/utils';
import { DIRECT_LINKS, openDirectLinkNow } from '../lib/directAds';
import { setAdModalActive } from '../lib/adNetworkLoader';
import {
  VAST_SPOTS,
  fireTrackingUrls,
  resolveVastCandidates,
  type ParsedVastAd,
} from '../lib/vastParser';
import { BannerAdWidget } from './BannerAdWidget';
import type { AdItem } from '../types/models';

const OPEN_VIDEO_AD_EVENT = 'nptask:open-video-ad';
const FIRST_AD_DELAY_MS = 18000; // 12s warmup + 18s = 30s after login, staggered away from scripts
const NEXT_AD_DELAY_MS = 30000;
const PREFETCH_LEAD_MS = 4000;
const DEFAULT_WATCH_SECONDS = 20;

export function triggerVideoAdNow() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OPEN_VIDEO_AD_EVENT));
  }
}

interface VideoCandidate {
  mediaUrl: string;
  clickThroughUrl: string;
  vastAd: ParsedVastAd | null;
  title?: string;
}

interface AdPayload {
  candidates: VideoCandidate[];
  fallbackLinkAd: AdItem | null;
  fallbackClickUrl: string;
  watchSeconds: number;
}

interface AutoVideoAdsProps {
  adsArmed: boolean;
}

export const AutoVideoAds: React.FC<AutoVideoAdsProps> = ({ adsArmed }) => {
  const { lang } = useI18n();

  const [isOpen, setIsOpen] = useState(false);
  const [activePayload, setActivePayload] = useState<AdPayload | null>(null);
  const [candidateIdx, setCandidateIdx] = useState(0);
  const [useCanvasStream, setUseCanvasStream] = useState(false);

  const [totalSeconds, setTotalSeconds] = useState(DEFAULT_WATCH_SECONDS);
  const [countdown, setCountdown] = useState(DEFAULT_WATCH_SECONDS);
  const [canClose, setCanClose] = useState(false);
  const [muted, setMuted] = useState(true);
  const [videoReady, setVideoReady] = useState(false);

  const spotIndexRef = useRef(0);
  const adminAdCursorRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openDelayRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const countdownIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isOpenRef = useRef(false);
  const isFetchingRef = useRef(false);
  const canCloseRef = useRef(false);
  const hasPushedSentinelRef = useRef(false);
  const firedQuartilesRef = useRef<Set<string>>(new Set());
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const isMountedRef = useRef(true);
  const adsArmedRef = useRef(adsArmed);
  const countdownRef = useRef(DEFAULT_WATCH_SECONDS);

  useEffect(() => {
    adsArmedRef.current = adsArmed;
  }, [adsArmed]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    canCloseRef.current = canClose;
  }, [canClose]);

  useEffect(() => {
    countdownRef.current = countdown;
  }, [countdown]);

  const clearScheduledTimers = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (openDelayRef.current) {
      clearTimeout(openDelayRef.current);
      openDelayRef.current = null;
    }
  }, []);

  const fetchMandatoryAdPayload = useCallback(async (): Promise<AdPayload> => {
    const startIdx = spotIndexRef.current % VAST_SPOTS.length;
    spotIndexRef.current += 1;
    const defaultClickUrl = DIRECT_LINKS[startIdx % DIRECT_LINKS.length];

    const candidates: VideoCandidate[] = [];
    const seenUrls = new Set<string>();

    // 1) Collect all VAST network video candidates in parallel without blocking on a pre-probe timeout
    try {
      const vastList = await resolveVastCandidates(startIdx);
      for (const parsed of vastList) {
        if (parsed.mediaUrl && !seenUrls.has(parsed.mediaUrl)) {
          seenUrls.add(parsed.mediaUrl);
          candidates.push({
            mediaUrl: parsed.mediaUrl,
            clickThroughUrl: parsed.clickThroughUrl || defaultClickUrl,
            vastAd: parsed,
          });
        }
      }
    } catch {
      // Continue to Firestore ads
    }

    // 2) Collect active Firestore admin video ads & link ads
    let fallbackLinkAd: AdItem | null = null;
    try {
      const snap = await getDocs(query(collection(db, 'ads'), where('active', '==', true)));
      if (!snap.empty) {
        const allAds = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AdItem, 'id'>),
        }));
        const videoAds = allAds.filter((a) => a.type === 'video' && isSafeHttpUrl(a.mediaUrl));
        if (videoAds.length > 0) {
          const offset = adminAdCursorRef.current % videoAds.length;
          adminAdCursorRef.current += 1;
          for (let i = 0; i < videoAds.length; i++) {
            const candidate = videoAds[(offset + i) % videoAds.length];
            const candidateUrl = candidate.mediaUrl;
            if (!candidateUrl || !isSafeHttpUrl(candidateUrl) || seenUrls.has(candidateUrl)) continue;
            seenUrls.add(candidateUrl);
            candidates.push({
              mediaUrl: candidateUrl,
              clickThroughUrl:
                candidate.ctaUrl && isSafeHttpUrl(candidate.ctaUrl)
                  ? candidate.ctaUrl
                  : defaultClickUrl,
              vastAd: null,
              title: candidate.title,
            });
          }
        }

        const linkAds = allAds.filter((a) => a.ctaUrl && isSafeHttpUrl(a.ctaUrl));
        if (linkAds.length > 0) {
          fallbackLinkAd = linkAds[startIdx % linkAds.length];
        }
      }
    } catch {
      // Fall back to direct partner sponsor stream
    }

    if (candidates.length === 0) {
      fireTrackingUrls([VAST_SPOTS[startIdx]]);
    }

    return {
      candidates,
      fallbackLinkAd,
      fallbackClickUrl:
        fallbackLinkAd?.ctaUrl && isSafeHttpUrl(fallbackLinkAd.ctaUrl)
          ? fallbackLinkAd.ctaUrl
          : defaultClickUrl,
      watchSeconds: DEFAULT_WATCH_SECONDS,
    };
  }, []);

  const presentPayload = useCallback((payload: AdPayload, forceImmediate = false) => {
    if (!isMountedRef.current || (!adsArmedRef.current && !forceImmediate) || isOpenRef.current) {
      return;
    }

    isOpenRef.current = true;
    canCloseRef.current = false;
    firedQuartilesRef.current = new Set();

    const first = payload.candidates[0];
    if (first?.vastAd) {
      fireTrackingUrls(first.vastAd.impressionUrls);
    }

    setActivePayload(payload);
    setCandidateIdx(0);
    setVideoReady(false);
    setUseCanvasStream(payload.candidates.length === 0);
    setTotalSeconds(payload.watchSeconds);
    setCountdown(payload.watchSeconds);
    setCanClose(false);
    setIsOpen(true);
  }, []);

  const scheduleCycleRef = useRef<(delayMs?: number) => void>(() => {});

  const prefetchAndOpen = useCallback(
    async (minRemainingWaitMs = 0, forceImmediate = false) => {
      if (!isMountedRef.current || (!adsArmedRef.current && !forceImmediate)) return;
      if (isOpenRef.current || isFetchingRef.current) return;

      if (!forceImmediate && typeof document !== 'undefined' && document.body.dataset.nptaskAdOpen === 'true') {
        scheduleCycleRef.current(NEXT_AD_DELAY_MS);
        return;
      }

      isFetchingRef.current = true;
      const targetShowAt = Date.now() + Math.max(0, minRemainingWaitMs);

      try {
        const payload = await fetchMandatoryAdPayload();
        if (!isMountedRef.current || (!adsArmedRef.current && !forceImmediate) || isOpenRef.current) {
          return;
        }

        const waitLeft = targetShowAt - Date.now();
        if (waitLeft > 50 && !forceImmediate) {
          openDelayRef.current = setTimeout(() => {
            if (typeof document !== 'undefined' && document.body.dataset.nptaskAdOpen === 'true' && !isOpenRef.current) {
              scheduleCycleRef.current(NEXT_AD_DELAY_MS);
              return;
            }
            presentPayload(payload, false);
          }, waitLeft);
        } else if (!forceImmediate && typeof document !== 'undefined' && document.body.dataset.nptaskAdOpen === 'true') {
          scheduleCycleRef.current(NEXT_AD_DELAY_MS);
        } else {
          presentPayload(payload, forceImmediate);
        }
      } finally {
        isFetchingRef.current = false;
      }
    },
    [fetchMandatoryAdPayload, presentPayload]
  );

  const scheduleCycle = useCallback(
    (delayMs = NEXT_AD_DELAY_MS) => {
      clearScheduledTimers();
      if (!adsArmedRef.current) return;

      const leadMs = Math.min(PREFETCH_LEAD_MS, delayMs);
      const triggerAtMs = Math.max(0, delayMs - leadMs);

      timerRef.current = setTimeout(() => {
        void prefetchAndOpen(leadMs);
      }, triggerAtMs);
    },
    [clearScheduledTimers, prefetchAndOpen]
  );

  scheduleCycleRef.current = scheduleCycle;

  useEffect(() => {
    if (!adsArmed) {
      clearScheduledTimers();
      return undefined;
    }
    // Wait until 30s post-login so banners & UI settle before first fullscreen video ad
    scheduleCycle(FIRST_AD_DELAY_MS);
    return () => {
      clearScheduledTimers();
    };
  }, [adsArmed, clearScheduledTimers, scheduleCycle]);

  useEffect(() => {
    if (!isOpen) return undefined;
    setAdModalActive(true);
    return () => setAdModalActive(false);
  }, [isOpen]);

  useEffect(() => {
    const handler = () => {
      void prefetchAndOpen(0, true);
    };
    window.addEventListener(OPEN_VIDEO_AD_EVENT, handler);
    return () => window.removeEventListener(OPEN_VIDEO_AD_EVENT, handler);
  }, [prefetchAndOpen]);

  const closeModalAndScheduleNext = useCallback(() => {
    if (videoRef.current) {
      try {
        videoRef.current.pause();
      } catch {
        // Ignore pause error
      }
    }
    isOpenRef.current = false;
    canCloseRef.current = false;
    setVideoReady(false);
    setIsOpen(false);
    setActivePayload(null);

    if (adsArmedRef.current) {
      scheduleCycle(NEXT_AD_DELAY_MS);
    }
  }, [scheduleCycle]);

  const activeCandidate =
    activePayload && !useCanvasStream
      ? activePayload.candidates[candidateIdx] || null
      : null;

  const handleVideoPlaybackError = useCallback(() => {
    setVideoReady(false);
    if (!activePayload) {
      setUseCanvasStream(true);
      return;
    }
    const nextIdx = candidateIdx + 1;
    if (nextIdx < activePayload.candidates.length) {
      const nextCand = activePayload.candidates[nextIdx];
      if (nextCand?.vastAd) {
        fireTrackingUrls(nextCand.vastAd.impressionUrls);
      }
      firedQuartilesRef.current = new Set();
      setCandidateIdx(nextIdx);
    } else {
      setUseCanvasStream(true);
    }
  }, [activePayload, candidateIdx]);

  // Skip stalled/CORS-blocked MP4 URLs automatically after 5.5s
  useEffect(() => {
    if (!isOpen || useCanvasStream || !activeCandidate || videoReady) return undefined;
    const stallTimer = window.setTimeout(() => {
      handleVideoPlaybackError();
    }, 5500);
    return () => window.clearTimeout(stallTimer);
  }, [isOpen, useCanvasStream, activeCandidate, videoReady, handleVideoPlaybackError]);

  // History popstate sentinel during mandatory countdown
  useEffect(() => {
    if (!isOpen) return undefined;

    if (!hasPushedSentinelRef.current && !(window.history.state as any)?.__nptaskAdModal) {
      window.history.pushState(
        { ...(window.history.state || {}), __nptaskAdModal: true },
        '',
        window.location.href
      );
      hasPushedSentinelRef.current = true;
    }

    const onPopState = () => {
      if (!isOpenRef.current) return;
      if (!canCloseRef.current) {
        window.history.pushState(
          { ...(window.history.state || {}), __nptaskAdModal: true },
          '',
          window.location.href
        );
        hasPushedSentinelRef.current = true;
      } else {
        hasPushedSentinelRef.current = false;
        closeModalAndScheduleNext();
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [isOpen, closeModalAndScheduleNext]);

  // Mandatory 20s countdown timer
  useEffect(() => {
    if (!isOpen || !activePayload) return undefined;

    if (countdownIntervalRef.current) {
      clearInterval(countdownIntervalRef.current);
    }

    countdownIntervalRef.current = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          setCanClose(true);
          canCloseRef.current = true;
          if (countdownIntervalRef.current) {
            clearInterval(countdownIntervalRef.current);
            countdownIntervalRef.current = null;
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (countdownIntervalRef.current) {
        clearInterval(countdownIntervalRef.current);
        countdownIntervalRef.current = null;
      }
    };
  }, [isOpen, activePayload]);

  const handleClose = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (!canClose) return;
    closeModalAndScheduleNext();
    if (hasPushedSentinelRef.current && (window.history.state as any)?.__nptaskAdModal) {
      hasPushedSentinelRef.current = false;
      window.history.back();
    }
  };

  const handleVideoTimeUpdate = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    if (!activeCandidate?.vastAd) return;
    const vid = e.currentTarget;
    if (!vid.duration || Number.isNaN(vid.duration)) return;
    const pct = vid.currentTime / vid.duration;
    const events = activeCandidate.vastAd.trackingEvents;

    const fireOnce = (key: keyof ParsedVastAd['trackingEvents']) => {
      if (!firedQuartilesRef.current.has(key)) {
        firedQuartilesRef.current.add(key);
        fireTrackingUrls(events[key]);
      }
    };

    if (pct >= 0) fireOnce('start');
    if (pct >= 0.25) fireOnce('firstQuartile');
    if (pct >= 0.5) fireOnce('midpoint');
    if (pct >= 0.75) fireOnce('thirdQuartile');
  };

  const handleVideoEnded = () => {
    if (activeCandidate?.vastAd && !firedQuartilesRef.current.has('complete')) {
      firedQuartilesRef.current.add('complete');
      fireTrackingUrls(activeCandidate.vastAd.trackingEvents.complete);
    }
  };

  const startSafeVideoPlay = useCallback(async (el: HTMLVideoElement | null) => {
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
          // Ignore secondary play block
        }
      }
    }
  }, [muted]);

  // Manage real network/admin MP4 playback via ref
  const activeVideoUrl = activeCandidate?.mediaUrl || null;
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !isOpen || !activeVideoUrl || useCanvasStream) return undefined;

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
        // Ignore cleanup pause
      }
    };
  }, [isOpen, activeVideoUrl, useCanvasStream, muted, startSafeVideoPlay]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = muted;
    }
  }, [muted]);

  // Smooth animated partner video canvas whenever VAST/Firestore MP4s are empty or CORS-blocked
  useEffect(() => {
    if (!isOpen || !activePayload || !useCanvasStream) return undefined;

    const canvas = streamCanvasRef.current;
    if (!canvas) return undefined;

    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let rafId = 0;
    const startTs = performance.now();
    const sponsorHeadline =
      activePayload.fallbackLinkAd?.title || 'Featured Partner Offer';
    const sponsorSub =
      activePayload.fallbackLinkAd?.description ||
      'Tap below to explore verified partner rewards & exclusive deals';

    const drawFrame = (now: number) => {
      const elapsedSec = (now - startTs) / 1000;
      const w = canvas.width;
      const h = canvas.height;

      // Smooth animated dark sapphire & crimson cinema backdrop
      const grad = ctx.createLinearGradient(0, 0, w, h);
      const shift = Math.sin(elapsedSec * 0.7) * 0.15;
      grad.addColorStop(0, '#071434');
      grad.addColorStop(Math.max(0.2, Math.min(0.8, 0.5 + shift)), '#122454');
      grad.addColorStop(1, '#3b0a1a');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Floating soft radial spotlight orbs
      const orbX = w * (0.25 + Math.sin(elapsedSec * 0.8) * 0.18);
      const orbY = h * (0.35 + Math.cos(elapsedSec * 0.6) * 0.15);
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

      // Animated equalizer / playback bars at top center
      const bars = 9;
      const barW = 10;
      const barGap = 8;
      const startX = w / 2 - ((bars * barW + (bars - 1) * barGap) / 2);
      for (let i = 0; i < bars; i++) {
        const amp = 14 + Math.abs(Math.sin(elapsedSec * 4.2 + i * 0.6)) * 28;
        ctx.fillStyle = i % 2 === 0 ? '#F5B301' : '#FB7185';
        ctx.beginPath();
        ctx.roundRect(startX + i * (barW + barGap), 110 - amp / 2, barW, amp, 5);
        ctx.fill();
      }

      // Sponsor badge
      ctx.fillStyle = 'rgba(245, 179, 1, 0.18)';
      ctx.beginPath();
      ctx.roundRect(w / 2 - 125, 154, 250, 34, 17);
      ctx.fill();
      ctx.strokeStyle = 'rgba(245, 179, 1, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      const canvasFont =
        getComputedStyle(document.documentElement).getPropertyValue('--app-font-family').trim() ||
        '"Plus Jakarta Sans", "Noto Sans Devanagari", system-ui, sans-serif';

      ctx.fillStyle = '#FCD34D';
      ctx.font = `700 14px ${canvasFont}`;
      ctx.textAlign = 'center';
      ctx.fillText('SPONSORED PARTNER VIDEO', w / 2, 176);

      // Main headline
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 32px ${canvasFont}`;
      ctx.fillText(sponsorHeadline.slice(0, 34), w / 2, 238);

      // Subtitle
      ctx.fillStyle = '#CBD5E1';
      ctx.font = `500 17px ${canvasFont}`;
      ctx.fillText(sponsorSub.slice(0, 56), w / 2, 276);

      // Pulsing play / CTA emblem
      const scale = 1 + Math.sin(elapsedSec * 3) * 0.05;
      ctx.save();
      ctx.translate(w / 2, 355);
      ctx.scale(scale, scale);
      ctx.fillStyle = '#F5B301';
      ctx.beginPath();
      ctx.roundRect(-120, -24, 240, 48, 14);
      ctx.fill();
      ctx.fillStyle = '#0F172A';
      ctx.font = `800 16px ${canvasFont}`;
      ctx.fillText('TAP TO OPEN OFFER  ->', 0, 6);
      ctx.restore();

      // Smooth bottom video scrub bar
      const pct = Math.min(1, Math.max(0, (DEFAULT_WATCH_SECONDS - countdownRef.current) / DEFAULT_WATCH_SECONDS));
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.beginPath();
      ctx.roundRect(60, h - 42, w - 120, 8, 4);
      ctx.fill();
      ctx.fillStyle = '#F5B301';
      ctx.beginPath();
      ctx.roundRect(60, h - 42, Math.max(18, (w - 120) * pct), 8, 4);
      ctx.fill();

      rafId = requestAnimationFrame(drawFrame);
    };

    rafId = requestAnimationFrame(drawFrame);

    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [isOpen, activePayload, useCanvasStream]);

  if (!isOpen || !activePayload) return null;

  const elapsedPct =
    totalSeconds > 0
      ? Math.min(100, Math.round(((totalSeconds - countdown) / totalSeconds) * 100))
      : 100;

  const clickTargetUrl =
    activeCandidate?.clickThroughUrl || activePayload.fallbackClickUrl;

  return (
    <div
      data-no-direct-ad="true"
      className="fixed inset-0 z-[95] w-screen h-[100dvh] bg-slate-950 text-white flex flex-col overflow-hidden select-none"
    >
      <progress
        value={elapsedPct}
        max={100}
        className="block w-full h-1.5 shrink-0 appearance-none bg-slate-800 [&::-webkit-progress-bar]:bg-slate-800 [&::-webkit-progress-value]:bg-gradient-to-r [&::-webkit-progress-value]:from-[#F5B301] [&::-webkit-progress-value]:to-[#DC143C] [&::-moz-progress-bar]:bg-[#DC143C]"
      />

      {/* Top Header Bar */}
      <div className="px-4 py-3 sm:px-6 bg-slate-900/95 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-extrabold tracking-tight truncate">
              {lang === 'ne' ? 'प्रायोजित भिडियो विज्ञापन (२० सेकेन्ड)' : 'Sponsored Video Ad (20s)'}
            </p>
            <p className="text-[11px] text-slate-300 truncate">
              {canClose
                ? lang === 'ne'
                  ? 'विज्ञापन पूरा भयो — अब बन्द गर्न सक्नुहुन्छ'
                  : 'Ad completed — you can close now'
                : lang === 'ne'
                ? `${countdown} सेकेन्ड पूरा हेर्नुहोस्, त्यसपछि मात्र काट्न मिल्नेछ`
                : `Please watch for ${countdown}s before closing`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!useCanvasStream && activeCandidate && (
            <button
              type="button"
              data-no-direct-ad="true"
              onClick={(e) => {
                e.stopPropagation();
                setMuted((m) => !m);
              }}
              className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition min-h-[44px] min-w-[44px] flex items-center justify-center"
              title={muted ? 'Unmute' : 'Mute'}
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          )}

          <button
            type="button"
            data-no-direct-ad="true"
            onClick={handleClose}
            disabled={!canClose}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold transition min-h-[44px] whitespace-nowrap shrink-0 ${
              canClose
                ? 'bg-[#DC143C] hover:bg-rose-700 text-white shadow-lg cursor-pointer'
                : 'bg-white/10 text-amber-300 border border-amber-400/30 cursor-not-allowed'
            }`}
          >
            {canClose ? (
              <>
                <X className="w-4 h-4" />
                <span>{lang === 'ne' ? 'बन्द गर्नुहोस्' : 'Close Ad'}</span>
              </>
            ) : (
              <>
                <Clock className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none" />
                <span className="font-mono-num">
                  {lang === 'ne' ? `${countdown}s बाँकी` : `Wait ${countdown}s`}
                </span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Auto Ad 0-Coin Notice */}
      <div className="px-4 py-2 bg-amber-500/15 border-b border-amber-400/20 text-center text-xs font-semibold text-amber-200 shrink-0">
        {lang === 'ne'
          ? 'यो स्वतः आउने विज्ञापनमा ० सिक्का मिल्छ — सिक्का कमाउन "Watch Ads" सेक्सनबाट विज्ञापन हेर्नुहोस्।'
          : 'Auto-shown video ads award 0 coins — Visit Watch Ads to earn +10 coins per ad.'}
      </div>

      {/* Fullscreen Mandatory Video Stage */}
      <div className="relative flex-1 min-h-0 w-full bg-black flex flex-col items-center justify-center overflow-hidden">
        {!useCanvasStream && activeCandidate ? (
          <>
            {!videoReady && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/80 text-slate-300 z-10">
                <Loader2 className="w-8 h-8 animate-spin motion-reduce:animate-none text-amber-400" />
                <span className="text-xs font-semibold">
                  {lang === 'ne' ? 'भिडियो लोड हुँदैछ...' : 'Loading video ad...'}
                </span>
              </div>
            )}
            <video
              ref={videoRef}
              key={activeCandidate.mediaUrl}
              preload="auto"
              playsInline
              loop={!canClose}
              muted={muted}
              src={activeCandidate.mediaUrl}
              onLoadedMetadata={() => void startSafeVideoPlay(videoRef.current)}
              onCanPlay={() => {
                setVideoReady(true);
                void startSafeVideoPlay(videoRef.current);
              }}
              onPlaying={() => setVideoReady(true)}
              onLoadedData={() => setVideoReady(true)}
              onTimeUpdate={handleVideoTimeUpdate}
              onEnded={handleVideoEnded}
              onError={handleVideoPlaybackError}
              onClick={() => openDirectLinkNow(clickTargetUrl)}
              className="w-full h-full object-contain cursor-pointer bg-black"
            />
            <button
              type="button"
              onClick={() => openDirectLinkNow(clickTargetUrl)}
              className="absolute bottom-5 right-5 bg-[#DC143C] hover:bg-rose-700 text-white px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xl transition min-h-[44px] whitespace-nowrap z-20"
            >
              <span>{lang === 'ne' ? 'अफर हेर्नुहोस्' : 'Visit Sponsor'}</span>
              <ExternalLink className="w-4 h-4" />
            </button>
            <div className="absolute bottom-5 left-5 bg-black/75 backdrop-blur-sm px-3.5 py-2 rounded-xl text-xs font-semibold text-amber-300 flex items-center gap-1.5 z-20">
              <Play className="w-3.5 h-3.5 fill-current" />
              <span className="font-mono-num">
                {canClose ? 'Ad Complete' : `${countdown}s`}
              </span>
            </div>
          </>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-4 sm:p-6 gap-4 bg-slate-950 overflow-y-auto">
            <div
              onClick={() => openDirectLinkNow(clickTargetUrl)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  openDirectLinkNow(clickTargetUrl);
                }
              }}
              className="relative w-full max-w-2xl aspect-video rounded-2xl overflow-hidden border border-white/15 shadow-2xl cursor-pointer bg-[#071434]"
            >
              <canvas
                ref={streamCanvasRef}
                width={800}
                height={450}
                className="w-full h-full block object-cover"
              />
              <div className="absolute bottom-3 left-3 bg-black/75 backdrop-blur-sm px-3 py-1.5 rounded-xl text-xs font-semibold text-amber-300 flex items-center gap-1.5 pointer-events-none">
                <Play className="w-3.5 h-3.5 fill-current" />
                <span className="font-mono-num">
                  {canClose ? 'Video Complete' : `${countdown}s`}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => openDirectLinkNow(clickTargetUrl)}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#F5B301] hover:bg-amber-400 text-slate-950 px-6 py-3 text-sm font-extrabold shadow-xl transition min-h-[48px] whitespace-nowrap"
            >
              <span>{lang === 'ne' ? 'प्रायोजक अफर खोल्नुहोस्' : 'Open Sponsor Offer'}</span>
              <ExternalLink className="w-4 h-4" />
            </button>

            <div className="w-full max-w-md">
              <BannerAdWidget size="320x50" />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
