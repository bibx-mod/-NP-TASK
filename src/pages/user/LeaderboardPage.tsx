import React, { useEffect, useState } from 'react';
import { Clock, Trophy } from 'lucide-react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { useAuth } from '../../contexts/AuthContext';
import { useI18n } from '../../contexts/I18nContext';
import { useSettings } from '../../contexts/SettingsContext';
import { db } from '../../lib/firebase';
import { formatCoins } from '../../lib/utils';
import { EmptyState } from '../../components/EmptyState';
import { CoinIcon, MedalSvg } from '../../components/Illustrations';
import { CardSkeleton } from '../../components/Skeletons';
import type { LeaderboardEntry } from '../../types/models';

export const LeaderboardPage: React.FC = () => {
  const { profile } = useAuth();
  const { t, lang } = useI18n();
  const { economy } = useSettings();
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [pageLimit, setPageLimit] = useState(50);

  useEffect(() => {
    const q = query(
      collection(db, 'leaderboard'),
      orderBy('lifetimeCoins', 'desc'),
      limit(pageLimit)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setEntries(snap.docs.map((d) => d.data() as LeaderboardEntry));
        setLoading(false);
      },
      () => setLoading(false)
    );
    return () => unsub();
  }, [pageLimit]);

  const top3 = entries.slice(0, 3);
  const rest = entries.slice(3);
  const myIndex = entries.findIndex((e) => e.uid === profile?.uid);

  const r1 = Number(economy.leaderboardFirstRewardCoins ?? 100);
  const r2 = Number(economy.leaderboardSecondRewardCoins ?? 50);
  const r3 = Number(economy.leaderboardThirdRewardCoins ?? 25);
  const cycleDays = Number(economy.leaderboardCycleDays ?? 30);

  const cycleEndsMs = Number(economy.leaderboardCycleEndsAtMs || 0);
  const daysLeft =
    cycleEndsMs > Date.now()
      ? Math.max(1, Math.ceil((cycleEndsMs - Date.now()) / (24 * 3600 * 1000)))
      : cycleDays;

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
          {t('leaderboardTitle')}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {t('leaderboardSub')}
        </p>
      </div>

      {/* Top 3 Prize Pool & Cycle Timer */}
      <div className="rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-gradient-to-r from-amber-50 via-white to-white dark:from-amber-950/30 dark:via-slate-900 dark:to-slate-900 p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <p className="text-xs sm:text-sm font-extrabold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
            <Trophy className="w-4 h-4" />
            {lang === 'ne' ? 'शीर्ष ३ विजेता पुरस्कार' : 'Top 3 Leaderboard Cycle Rewards'}
          </p>
          <span className="inline-flex items-center gap-1 text-xs font-mono-num font-bold text-slate-600 dark:text-slate-300">
            <Clock className="w-3.5 h-3.5 text-[#003893] dark:text-blue-400" />
            {daysLeft} {lang === 'ne' ? 'दिन बाँकी' : 'days left'}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-2.5 text-center">
          <div className="rounded-xl bg-white dark:bg-slate-950/60 border border-amber-200 dark:border-amber-800/50 p-2.5">
            <p className="text-[11px] font-bold text-slate-500">#1 Prize</p>
            <p className="font-mono-num text-sm font-extrabold text-amber-600 dark:text-amber-400">
              +{formatCoins(r1)}
            </p>
          </div>
          <div className="rounded-xl bg-white dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-2.5">
            <p className="text-[11px] font-bold text-slate-500">#2 Prize</p>
            <p className="font-mono-num text-sm font-extrabold text-slate-700 dark:text-slate-200">
              +{formatCoins(r2)}
            </p>
          </div>
          <div className="rounded-xl bg-white dark:bg-slate-950/60 border border-orange-200 dark:border-orange-900/50 p-2.5">
            <p className="text-[11px] font-bold text-slate-500">#3 Prize</p>
            <p className="font-mono-num text-sm font-extrabold text-orange-600 dark:text-orange-400">
              +{formatCoins(r3)}
            </p>
          </div>
        </div>
      </div>

      {/* Current User Highlight */}
      {profile && (
        <div className="rounded-2xl border border-[#003893]/30 bg-blue-50/60 dark:bg-blue-950/25 p-4 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[#003893] dark:text-blue-300">
              {t('yourRank')}
            </p>
            <p className="text-lg font-extrabold text-slate-900 dark:text-white font-mono-num">
              {myIndex >= 0 ? `#${myIndex + 1}` : `Outside Top ${pageLimit}`} · {profile.displayName}
            </p>
          </div>
          <div className="inline-flex items-center gap-1.5 font-mono-num text-base font-extrabold text-amber-700 dark:text-amber-300">
            <CoinIcon className="w-5 h-5" />
            {formatCoins(profile.lifetimeCoins || 0)}
          </div>
        </div>
      )}

      {loading ? (
        <CardSkeleton rows={5} />
      ) : entries.length === 0 ? (
        <EmptyState
          title="No earners ranked yet"
          description="Complete tasks or claim daily check-ins to appear on the real-time leaderboard."
        />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {top3.map((entry, idx) => {
              const rank = (idx + 1) as 1 | 2 | 3;
              const isMe = entry.uid === profile?.uid;
              const rankReward = rank === 1 ? r1 : rank === 2 ? r2 : r3;
              return (
                <div
                  key={entry.uid}
                  className={`rounded-2xl border p-5 text-center flex flex-col items-center gap-2 ${
                    rank === 1
                      ? 'border-amber-300 dark:border-amber-700 bg-amber-50/50 dark:bg-amber-950/20 sm:order-2'
                      : rank === 2
                      ? 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 sm:order-1'
                      : 'border-orange-200 dark:border-orange-900 bg-white dark:bg-slate-900 sm:order-3'
                  } ${isMe ? 'ring-2 ring-[#003893]' : ''}`}
                >
                  <MedalSvg rank={rank} className="w-12 h-12" />
                  <p className="text-sm font-bold text-slate-900 dark:text-white truncate max-w-full">
                    {entry.maskedName || entry.displayName}
                  </p>
                  <div className="inline-flex items-center gap-1.5 font-mono-num text-base font-extrabold text-amber-600 dark:text-amber-400">
                    <CoinIcon className="w-4 h-4" />
                    {formatCoins(entry.lifetimeCoins)}
                  </div>
                  <p className="text-[11px] font-mono-num text-emerald-600 dark:text-emerald-400 font-semibold">
                    Prize: +{formatCoins(rankReward)} {t('coins')}
                  </p>
                </div>
              );
            })}
          </div>

          {rest.length > 0 && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
              {rest.map((entry, idx) => {
                const rank = idx + 4;
                const isMe = entry.uid === profile?.uid;
                return (
                  <div
                    key={entry.uid}
                    className={`px-4 py-3.5 flex items-center justify-between gap-4 ${
                      isMe ? 'bg-blue-50/60 dark:bg-blue-950/25' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-8 text-sm font-bold font-mono-num text-slate-500">
                        #{rank}
                      </span>
                      <div className="w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden shrink-0 flex items-center justify-center text-xs font-bold">
                        {entry.photoURL ? (
                          <img
                            src={entry.photoURL}
                            alt={entry.maskedName}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          entry.maskedName.charAt(0).toUpperCase()
                        )}
                      </div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {entry.maskedName || entry.displayName}
                        {isMe ? ' (You)' : ''}
                      </p>
                    </div>
                    <div className="inline-flex items-center gap-1.5 font-mono-num text-sm font-bold text-amber-600 dark:text-amber-400 shrink-0">
                      <CoinIcon className="w-4 h-4" />
                      {formatCoins(entry.lifetimeCoins)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {entries.length >= pageLimit && (
            <div className="text-center">
              <button
                type="button"
                onClick={() => setPageLimit((n) => n + 50)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-5 py-2 text-xs font-semibold"
              >
                Load More
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};
