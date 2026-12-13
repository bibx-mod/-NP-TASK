import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BadgeCheck,
  CalendarCheck,
  CheckCircle2,
  CheckSquare,
  ChevronRight,
  ExternalLink,
  Hand,
  Link2,
  ListChecks,
  Megaphone,
  MessageCircle,
  Play,
  PlusCircle,
  Trophy,
  Users,
} from 'lucide-react';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import {
  buildSystemTikTokTask,
  FIXED_TIKTOK_REWARD_COINS,
  SYSTEM_TIKTOK_TASK_ID,
} from '../../config/constants';
import { useAuth } from '../../contexts/AuthContext';
import { useI18n } from '../../contexts/I18nContext';
import { useSettings } from '../../contexts/SettingsContext';
import { db } from '../../lib/firebase';
import { getNepalDayIndex } from '../../lib/nepalTime';
import {
  formatCoins,
  formatRemainingTime,
  formatTimestamp,
  isSafeAssetUrl,
  isSafeHttpUrl,
} from '../../lib/utils';
import { AdCarousel } from '../../components/AdCarousel';
import { BannerAdWidget } from '../../components/BannerAdWidget';
import { triggerVideoAdNow } from '../../components/AutoVideoAds';
import { CoinIcon } from '../../components/Illustrations';
import type { TaskItem, TaskSubmission, UserTask } from '../../types/models';

type HomeTaskTab = 'available' | 'completed';

function getTsMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof (ts as any).toMillis === 'function') return (ts as any).toMillis();
  if (typeof (ts as any).seconds === 'number') return (ts as any).seconds * 1000;
  return 0;
}

export const HomePage: React.FC = () => {
  const { profile } = useAuth();
  const { lang } = useI18n();
  const { app, economy, checkin } = useSettings();

  const [activeTab, setActiveTab] = useState<HomeTaskTab>('available');
  const [tiktokTaskDoc, setTiktokTaskDoc] = useState<TaskItem | null>(null);
  const [adminTasks, setAdminTasks] = useState<TaskItem[]>([]);
  const [userTasks, setUserTasks] = useState<UserTask[]>([]);
  const [submissions, setSubmissions] = useState<TaskSubmission[]>([]);

  useEffect(() => {
    const unsubSys = onSnapshot(
      doc(db, 'tasks', SYSTEM_TIKTOK_TASK_ID),
      (snap) => {
        if (snap.exists()) {
          setTiktokTaskDoc({ id: snap.id, ...(snap.data() as Omit<TaskItem, 'id'>) });
        } else {
          setTiktokTaskDoc(null);
        }
      },
      () => setTiktokTaskDoc(null)
    );

    const q1 = query(collection(db, 'tasks'), where('status', '==', 'active'));
    const unsub1 = onSnapshot(
      q1,
      (snap) => {
        const rows = snap.docs
          .filter((d) => d.id !== SYSTEM_TIKTOK_TASK_ID)
          .map((d) => ({ id: d.id, ...(d.data() as Omit<TaskItem, 'id'>) }))
          .sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0));
        setAdminTasks(rows);
      },
      () => setAdminTasks([])
    );

    const q2 = query(collection(db, 'userTasks'), where('status', '==', 'active'));
    const unsub2 = onSnapshot(
      q2,
      (snap) => {
        const now = Date.now();
        const rows = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<UserTask, 'id'>) }))
          .filter((u) => !u.expiresAtMs || u.expiresAtMs > now);
        setUserTasks(rows);
      },
      () => setUserTasks([])
    );

    return () => {
      unsubSys();
      unsub1();
      unsub2();
    };
  }, []);

  useEffect(() => {
    if (!profile?.uid) return undefined;
    const q = query(collection(db, 'submissions'), where('userId', '==', profile.uid));
    const unsub = onSnapshot(q, (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<TaskSubmission, 'id'>) }))
        .sort((a, b) => getTsMillis(b.createdAt) - getTsMillis(a.createdAt));
      setSubmissions(list);
    });
    return () => unsub();
  }, [profile?.uid]);

  const { pendingTaskIds, approvedTaskIds, approvedSubs } = useMemo(() => {
    const pSet = new Set<string>();
    const aSet = new Set<string>();
    const aList: TaskSubmission[] = [];
    for (const sub of submissions) {
      if (sub.status === 'pending') pSet.add(sub.taskId);
      if (sub.status === 'approved') {
        aSet.add(sub.taskId);
        aList.push(sub);
      }
    }
    return { pendingTaskIds: pSet, approvedTaskIds: aSet, approvedSubs: aList };
  }, [submissions]);

  const fallbackTiktok = buildSystemTikTokTask();
  const activeTiktok =
    tiktokTaskDoc && tiktokTaskDoc.status !== 'active'
      ? null
      : {
          ...fallbackTiktok,
          ...(tiktokTaskDoc || {}),
          rewardCoins: FIXED_TIKTOK_REWARD_COINS,
          iconUrl:
            tiktokTaskDoc?.iconUrl && isSafeAssetUrl(tiktokTaskDoc.iconUrl)
              ? tiktokTaskDoc.iconUrl
              : '',
        };

  const showActiveTiktok =
    activeTiktok &&
    !pendingTaskIds.has(activeTiktok.id) &&
    (Boolean(activeTiktok.repeatable) || !approvedTaskIds.has(activeTiktok.id));

  const visibleAdminTasks = adminTasks.filter(
    (item) =>
      !pendingTaskIds.has(item.id) &&
      (item.repeatable || !approvedTaskIds.has(item.id))
  );

  const visibleUserTasks = userTasks.filter(
    (item) =>
      item.completedCount < item.maxCompletions &&
      !pendingTaskIds.has(item.id) &&
      !approvedTaskIds.has(item.id)
  );

  const combinedOfficialTasks = [
    ...(showActiveTiktok && activeTiktok ? [activeTiktok] : []),
    ...visibleAdminTasks,
  ].sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0));

  const availableFeed = [
    ...combinedOfficialTasks.map((item) => ({
      id: item.id,
      title: item.title,
      summary: item.description || item.instructions.split('\n')[0] || 'Click start task',
      rewardCoins: item.id === SYSTEM_TIKTOK_TASK_ID ? FIXED_TIKTOK_REWARD_COINS : item.rewardCoins,
      category: item.category,
      iconUrl: item.iconUrl,
      expiresAtMs: undefined as number | undefined,
    })),
    ...visibleUserTasks.map((item) => ({
      id: `ut_${item.id}`,
      title: item.title,
      summary: item.instructions.split('\n')[0] || 'Create a new account and follow instructions',
      rewardCoins: item.rewardCoins,
      category: item.category,
      iconUrl: undefined as string | undefined,
      expiresAtMs: item.expiresAtMs,
    })),
  ];

  const whatsappUrl = (app.whatsappUrl || '').trim();
  const hasWhatsapp = Boolean(whatsappUrl && isSafeHttpUrl(whatsappUrl));

  const checkedToday = (profile?.lastCheckinDay || 0) >= getNepalDayIndex();
  const streak = profile?.streakCount || 0;
  const todayReward =
    checkin.rewardsByDay?.[streak % (checkin.rewardsByDay?.length || 7)] || 10;
  const watchAdReward = Number(economy.watchAdRewardCoins ?? 10);
  const watchAdSlots = Number(economy.watchAdDailySlots ?? 5);
  const tapReward = Number(economy.tapChallengeRewardCoins ?? 25);
  const tapTarget = Number(economy.tapChallengeTargetTaps ?? 50);

  return (
    <div className="space-y-5">
      {/* 1. Official WhatsApp Channel Green Card */}
      <section className="rounded-3xl border-2 border-[#25D366]/80 bg-white dark:bg-slate-900 p-4 sm:p-5 flex items-center justify-between gap-3.5 shadow-xs">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-12 h-12 rounded-full bg-[#25D366] text-white flex items-center justify-center shrink-0 shadow-sm">
            <MessageCircle className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-extrabold text-[#16A34A] dark:text-emerald-400">
                Official
              </span>
              <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                WhatsApp Channel
              </h2>
              <BadgeCheck className="w-4 h-4 text-[#25D366] shrink-0" />
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-snug line-clamp-2">
              Join immediately for daily new tasks, promo codes &amp; payment proofs!
            </p>
          </div>
        </div>

        {hasWhatsapp ? (
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0 inline-flex items-center gap-1.5 rounded-2xl bg-[#25D366] hover:bg-emerald-600 text-white px-4 py-2.5 text-xs sm:text-sm font-extrabold shadow-xs transition min-h-[42px] whitespace-nowrap"
          >
            <span>Join</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        ) : (
          <Link
            to="/messages"
            className="shrink-0 inline-flex items-center gap-1.5 rounded-2xl bg-[#25D366] hover:bg-emerald-600 text-white px-4 py-2.5 text-xs sm:text-sm font-extrabold shadow-xs transition min-h-[42px] whitespace-nowrap"
          >
            <span>Support</span>
            <ChevronRight className="w-4 h-4" />
          </Link>
        )}
      </section>

      {/* 2. Segmented Tabs: Available Tasks | Completed Tasks */}
      <div
        role="tablist"
        aria-label="Task dashboard switcher"
        className="grid grid-cols-2 gap-1.5 p-1.5 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'available'}
          onClick={() => setActiveTab('available')}
          className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs sm:text-sm font-extrabold transition min-h-[46px] cursor-pointer ${
            activeTab === 'available'
              ? 'bg-white dark:bg-slate-800 text-[#FF7A00] dark:text-amber-400 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <ListChecks className="w-4 h-4 shrink-0" />
          <span className="truncate">Available Tasks</span>
          <span
            className={`font-mono-num text-[11px] px-2 py-0.5 rounded-full ${
              activeTab === 'available'
                ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
            }`}
          >
            {availableFeed.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'completed'}
          onClick={() => setActiveTab('completed')}
          className={`flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs sm:text-sm font-extrabold transition min-h-[46px] cursor-pointer ${
            activeTab === 'completed'
              ? 'bg-white dark:bg-slate-800 text-emerald-600 dark:text-emerald-400 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span className="truncate">Completed Tasks</span>
          <span
            className={`font-mono-num text-[11px] px-2 py-0.5 rounded-full ${
              activeTab === 'completed'
                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
            }`}
          >
            {approvedSubs.length}
          </span>
        </button>
      </div>

      {/* 3. Active Tasks Feed or Completed Tasks View */}
      {activeTab === 'available' ? (
        availableFeed.length === 0 ? (
          <div className="rounded-3xl border-2 border-dashed border-amber-200 dark:border-amber-800/60 bg-white dark:bg-slate-900 p-7 text-center space-y-3 shadow-xs">
            <p className="text-base font-extrabold text-slate-900 dark:text-white">
              No available tasks right now
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
              You have completed current tasks. Check Pending proofs or earn via Watch Ads, Complete Links, and Tap Challenge below.
            </p>
            <div className="flex items-center justify-center gap-2 pt-1">
              <Link
                to="/tasks?tab=pending"
                className="rounded-xl bg-slate-100 dark:bg-slate-800 px-4 py-2 text-xs font-extrabold text-slate-700 dark:text-slate-200"
              >
                Pending Proofs ({pendingTaskIds.size})
              </Link>
              <Link
                to="/ads"
                className="rounded-xl bg-gradient-to-r from-[#FF7A00] to-[#F97316] text-white px-4 py-2 text-xs font-extrabold"
              >
                Watch Ads
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {availableFeed.slice(0, 8).map((item) => {
              const timeLeft = formatRemainingTime(item.expiresAtMs, lang);
              return (
                <Link
                  key={item.id}
                  to={`/tasks/${item.id}`}
                  className="np-card-hover block rounded-3xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs hover:border-amber-400 dark:hover:border-amber-600"
                >
                  <div className="flex items-center justify-between gap-3.5">
                    <div className="flex items-center gap-3.5 min-w-0">
                      {item.iconUrl && isSafeAssetUrl(item.iconUrl) ? (
                        <img
                          src={item.iconUrl}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="w-14 h-14 rounded-2xl object-cover shrink-0 border border-slate-200 dark:border-slate-700 shadow-2xs"
                        />
                      ) : (
                        <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#071434] to-[#003893] text-amber-300 flex items-center justify-center shrink-0 shadow-2xs">
                          <CheckSquare className="w-6 h-6" />
                        </div>
                      )}

                      <div className="min-w-0">
                        <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                          {item.title}
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-snug">
                          {item.summary}
                        </p>
                        {timeLeft && (
                          <p className="mt-1 text-[11px] font-mono-num font-bold text-amber-700 dark:text-amber-300">
                            {timeLeft}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="shrink-0 flex flex-col items-end gap-2">
                      <span className="inline-flex items-center gap-1 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/90 dark:border-amber-800/60 px-2.5 py-1 font-mono-num text-xs font-extrabold text-amber-700 dark:text-amber-300">
                        <CoinIcon className="w-3.5 h-3.5" />
                        +{formatCoins(item.rewardCoins)}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-[#FF7A00] to-[#F97316] text-white px-3.5 py-1.5 text-xs font-extrabold shadow-xs whitespace-nowrap">
                        Start
                        <ChevronRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}

            {availableFeed.length > 8 && (
              <div className="text-center pt-1">
                <Link
                  to="/tasks"
                  className="inline-flex items-center gap-1 text-xs font-extrabold text-[#FF7A00] hover:underline"
                >
                  View all {availableFeed.length} tasks
                  <ChevronRight className="w-4 h-4" />
                </Link>
              </div>
            )}
          </div>
        )
      ) : approvedSubs.length === 0 ? (
        <div className="rounded-3xl border-2 border-dashed border-amber-200 dark:border-amber-800/60 bg-white dark:bg-slate-900 p-8 text-center space-y-3 shadow-xs">
          <div className="w-12 h-12 rounded-full bg-[#10B981] text-white flex items-center justify-center mx-auto shadow-sm">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
            You haven&apos;t completed any tasks yet!
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Go to Available Tasks to complete new tasks and earn coins.
          </p>
          <button
            type="button"
            onClick={() => setActiveTab('available')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FF7A00] to-[#F97316] text-white px-5 py-2.5 text-xs font-extrabold min-h-[42px]"
          >
            Browse Available Tasks
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {approvedSubs.map((sub) => (
            <div
              key={sub.id}
              className="rounded-3xl border border-emerald-200/80 dark:border-emerald-900/60 bg-white dark:bg-slate-900 p-4 flex items-center justify-between gap-3.5 shadow-xs"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <a
                  href={sub.screenshotUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0"
                >
                  <img
                    src={sub.thumbUrl || sub.screenshotUrl}
                    alt={sub.taskTitle}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-2xl object-cover border border-slate-200 dark:border-slate-700"
                  />
                </a>
                <div className="min-w-0">
                  <p className="text-[11px] font-extrabold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Coins Credited · {formatTimestamp(sub.reviewedAt || sub.createdAt)}
                  </p>
                  <h3 className="mt-0.5 text-sm font-extrabold text-slate-900 dark:text-white truncate">
                    {sub.taskTitle}
                  </h3>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 font-mono-num text-xs font-extrabold text-emerald-700 dark:text-emerald-300 shrink-0">
                +{formatCoins(sub.rewardCoins)}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* 4. Earn More & Quick Activities Grid */}
      <section className="space-y-3 pt-1">
        <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          More Ways to Earn &amp; Promote
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <Link
            to="/checkin"
            className="np-card-hover rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex items-center gap-3 shadow-xs"
          >
            <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-[#FF7A00] flex items-center justify-center shrink-0">
              <CalendarCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white truncate">
                Daily Check-in
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num truncate">
                {checkedToday ? 'Claimed today' : `+${todayReward} Coins · ${streak}d`}
              </p>
            </div>
          </Link>

          <Link
            to="/ads"
            className="np-card-hover rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex items-center gap-3 shadow-xs"
          >
            <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-[#003893] dark:text-blue-400 flex items-center justify-center shrink-0">
              <Megaphone className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white truncate">
                Watch Ads
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num truncate">
                {watchAdSlots}x +{watchAdReward} Coins
              </p>
            </div>
          </Link>

          <Link
            to="/tap-challenge"
            className="np-card-hover rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex items-center gap-3 shadow-xs"
          >
            <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-[#DC143C] flex items-center justify-center shrink-0">
              <Hand className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white truncate">
                Tap Challenge
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num truncate">
                {tapTarget} taps · +{tapReward}
              </p>
            </div>
          </Link>

          <Link
            to="/complete-links"
            className="np-card-hover rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex items-center gap-3 shadow-xs"
          >
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 flex items-center justify-center shrink-0">
              <Link2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white truncate">
                Complete Links
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Verify key &amp; claim
              </p>
            </div>
          </Link>

          <Link
            to="/create-task"
            className="np-card-hover rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex items-center gap-3 shadow-xs"
          >
            <div className="w-10 h-10 rounded-xl bg-orange-50 dark:bg-orange-950/50 text-[#FF7A00] flex items-center justify-center shrink-0">
              <PlusCircle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white truncate">
                Promote Task
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Boost your links
              </p>
            </div>
          </Link>

          <Link
            to="/wallet?tab=deposit"
            className="np-card-hover rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-white dark:bg-slate-900 p-4 flex items-center gap-3 shadow-xs"
          >
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 flex items-center justify-center shrink-0">
              <PlusCircle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white truncate">
                Deposit Wallet
              </p>
              <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-mono-num font-bold truncate">
                Rs {Number(profile?.promoteBalanceRs || 0).toFixed(0)} · eSewa/Khalti
              </p>
            </div>
          </Link>

          <Link
            to="/referrals"
            className="np-card-hover rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex items-center gap-3 shadow-xs"
          >
            <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white truncate">
                Invite &amp; Earn
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {economy.referralCommissionPercent}% lifetime
              </p>
            </div>
          </Link>
        </div>
      </section>

      {/* 5. Sponsored Highlights */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Sponsored Highlights
          </h2>
          <Link
            to="/leaderboard"
            className="inline-flex items-center gap-1 text-xs font-extrabold text-[#FF7A00] hover:underline"
          >
            <Trophy className="w-3.5 h-3.5" />
            Leaderboard
          </Link>
        </div>
        <AdCarousel limitCount={2} />
      </section>

      {/* 6. Auto Sponsor Preview & Banner */}
      <section className="space-y-3">
        <button
          type="button"
          data-no-direct-ad="true"
          onClick={() => triggerVideoAdNow()}
          className="w-full text-left rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-gradient-to-r from-[#071434] to-[#003893] text-white p-4 shadow-sm hover:opacity-95 transition flex items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <p className="text-sm font-extrabold truncate">
              Sponsored Video Ad (20s · 0 Coins)
            </p>
            <p className="text-xs text-slate-300 truncate">
              Visit Watch Ads to earn +{watchAdReward} coins per video ad
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#F5B301] text-slate-950 px-3.5 py-2 text-xs font-extrabold shrink-0">
            <Play className="w-3.5 h-3.5 fill-current" />
            Play
          </span>
        </button>
        <BannerAdWidget size="banner" />
      </section>
    </div>
  );
};
