import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  CheckSquare,
  ChevronRight,
  Clock,
  ExternalLink,
  Search,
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
import {
  formatCoins,
  formatRemainingTime,
  formatTimestamp,
  isSafeAssetUrl,
} from '../../lib/utils';
import { CoinIcon } from '../../components/Illustrations';
import { EmptyState } from '../../components/EmptyState';
import { CardSkeleton } from '../../components/Skeletons';
import { CompleteLinksPanel } from '../../components/CompleteLinksPanel';
import { BannerAdWidget } from '../../components/BannerAdWidget';
import type { TaskCategory, TaskItem, TaskSubmission, UserTask } from '../../types/models';

type TasksTab = 'all' | 'links' | 'pending' | 'approved';

const CATEGORIES: ('all' | TaskCategory)[] = [
  'all',
  'follow',
  'like',
  'subscribe',
  'install',
  'share',
  'other',
];

function getTimestampMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof (ts as any).toMillis === 'function') return (ts as any).toMillis();
  if (typeof (ts as any).seconds === 'number') return (ts as any).seconds * 1000;
  return 0;
}

export const TasksPage: React.FC = () => {
  const { profile } = useAuth();
  const { t, lang } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTab = searchParams.get('tab');
  const activeTab: TasksTab =
    initialTab === 'links' || initialTab === 'pending' || initialTab === 'approved'
      ? initialTab
      : 'all';

  const setActiveTab = (next: TasksTab) => {
    setSearchParams(next === 'all' ? {} : { tab: next });
  };

  const [tiktokDoc, setTiktokDoc] = useState<TaskItem | null>(null);
  const [adminTasks, setAdminTasks] = useState<TaskItem[]>([]);
  const [userTasks, setUserTasks] = useState<UserTask[]>([]);
  const [activeLinksCount, setActiveLinksCount] = useState(0);
  const [submissions, setSubmissions] = useState<TaskSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [category, setCategory] = useState<'all' | TaskCategory>('all');

  useEffect(() => {
    const unsubSys = onSnapshot(
      doc(db, 'tasks', SYSTEM_TIKTOK_TASK_ID),
      (snap) => {
        if (snap.exists()) {
          setTiktokDoc({ id: snap.id, ...(snap.data() as Omit<TaskItem, 'id'>) });
        } else {
          setTiktokDoc(null);
        }
      },
      () => setTiktokDoc(null)
    );

    const q1 = query(collection(db, 'tasks'), where('status', '==', 'active'));
    const unsub1 = onSnapshot(
      q1,
      (snap) => {
        const list = snap.docs
          .filter((d) => d.id !== SYSTEM_TIKTOK_TASK_ID)
          .map((d) => ({ id: d.id, ...(d.data() as Omit<TaskItem, 'id'>) }))
          .sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0));
        setAdminTasks(list);
        setLoading(false);
      },
      () => setLoading(false)
    );

    const q2 = query(collection(db, 'userTasks'), where('status', '==', 'active'));
    const unsub2 = onSnapshot(
      q2,
      (snap) => {
        const now = Date.now();
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<UserTask, 'id'>) }))
          .filter((u) => !u.expiresAtMs || u.expiresAtMs > now);
        setUserTasks(list);
      },
      () => setUserTasks([])
    );

    const qLinks = query(collection(db, 'shortLinks'), where('active', '==', true));
    const unsubLinks = onSnapshot(
      qLinks,
      (snap) => setActiveLinksCount(snap.size),
      () => setActiveLinksCount(0)
    );

    return () => {
      unsubSys();
      unsub1();
      unsub2();
      unsubLinks();
    };
  }, []);

  useEffect(() => {
    if (!profile?.uid) return undefined;
    const q = query(collection(db, 'submissions'), where('userId', '==', profile.uid));
    const unsub = onSnapshot(q, (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<TaskSubmission, 'id'>) }))
        .sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
      setSubmissions(list);
    });
    return () => unsub();
  }, [profile?.uid]);

  const fallbackTiktok = buildSystemTikTokTask();
  const tiktokTask =
    tiktokDoc && tiktokDoc.status !== 'active'
      ? null
      : {
          ...fallbackTiktok,
          ...(tiktokDoc || {}),
          rewardCoins: FIXED_TIKTOK_REWARD_COINS,
          iconUrl:
            tiktokDoc?.iconUrl && isSafeAssetUrl(tiktokDoc.iconUrl)
              ? tiktokDoc.iconUrl
              : '',
        };

  const allActiveCatalog = useMemo(() => {
    const mergedOfficial = [
      ...(tiktokTask ? [tiktokTask] : []),
      ...adminTasks,
    ].sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0));

    return [
      ...mergedOfficial.map((tItem) => ({
        routeId: tItem.id,
        rawId: tItem.id,
        title: tItem.title,
        summary: tItem.description || tItem.instructions.split('\n')[0] || 'Click and complete',
        category: tItem.category,
        rewardCoins:
          tItem.id === SYSTEM_TIKTOK_TASK_ID ? FIXED_TIKTOK_REWARD_COINS : tItem.rewardCoins,
        completedCount: tItem.completedCount || 0,
        maxCompletions: tItem.maxCompletions || 0,
        repeatable: Boolean(tItem.repeatable),
        sourceLabel: 'Official Task',
        iconUrl: tItem.iconUrl,
        expiresAtMs: undefined as number | undefined,
      })),
      ...userTasks
        .filter((u) => u.completedCount < u.maxCompletions)
        .map((u) => ({
          routeId: `ut_${u.id}`,
          rawId: u.id,
          title: u.title,
          summary: u.instructions.split('\n')[0] || `By ${u.creatorName}`,
          category: u.category,
          rewardCoins: u.rewardCoins,
          completedCount: u.completedCount,
          maxCompletions: u.maxCompletions,
          repeatable: false,
          sourceLabel: `By ${u.creatorName}`,
          iconUrl: undefined as string | undefined,
          expiresAtMs: u.expiresAtMs,
        })),
    ];
  }, [tiktokTask, adminTasks, userTasks]);

  const taskMetaById = useMemo(() => {
    const map = new Map<string, { category: TaskCategory; routeId: string; iconUrl?: string }>();
    allActiveCatalog.forEach((item) => {
      map.set(item.rawId, {
        category: item.category,
        routeId: item.routeId,
        iconUrl: item.iconUrl,
      });
    });
    return map;
  }, [allActiveCatalog]);

  const {
    pendingTaskIds,
    approvedTaskIds,
    rejectedLatestByTaskId,
    pendingSubs,
    approvedSubs,
    rejectedSubsCount,
  } = useMemo(() => {
    const pIds = new Set<string>();
    const aIds = new Set<string>();
    const rejMap = new Map<string, TaskSubmission>();
    const pList: TaskSubmission[] = [];
    const aList: TaskSubmission[] = [];
    let rejCount = 0;

    for (const sub of submissions) {
      if (sub.status === 'pending') {
        pIds.add(sub.taskId);
        pList.push(sub);
      } else if (sub.status === 'approved') {
        aIds.add(sub.taskId);
        aList.push(sub);
      } else if (sub.status === 'rejected') {
        rejCount += 1;
        if (!rejMap.has(sub.taskId)) {
          rejMap.set(sub.taskId, sub);
        }
      }
    }

    return {
      pendingTaskIds: pIds,
      approvedTaskIds: aIds,
      rejectedLatestByTaskId: rejMap,
      pendingSubs: pList,
      approvedSubs: aList,
      rejectedSubsCount: rejCount,
    };
  }, [submissions]);

  const availableTasks = useMemo(() => {
    return allActiveCatalog.filter((item) => {
      if (pendingTaskIds.has(item.rawId)) return false;
      if (!item.repeatable && approvedTaskIds.has(item.rawId)) return false;
      return true;
    });
  }, [allActiveCatalog, pendingTaskIds, approvedTaskIds]);

  const filteredAvailableTasks = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return availableTasks.filter((item) => {
      const matchCat = category === 'all' || item.category === category;
      const matchSearch = !q || item.title.toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
  }, [availableTasks, category, searchTerm]);

  const filteredPendingSubs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return pendingSubs.filter((sub) => {
      const meta = taskMetaById.get(sub.taskId);
      const matchCat = category === 'all' || meta?.category === category;
      const matchSearch = !q || sub.taskTitle.toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
  }, [pendingSubs, taskMetaById, category, searchTerm]);

  const filteredApprovedSubs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return approvedSubs.filter((sub) => {
      const meta = taskMetaById.get(sub.taskId);
      const matchCat = category === 'all' || meta?.category === category;
      const matchSearch = !q || sub.taskTitle.toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
  }, [approvedSubs, taskMetaById, category, searchTerm]);

  useSettings();

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
          Tasks &amp; Shortener Links
        </h1>
        <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
          Choose a task, follow the instructions carefully, and earn verified coins.
        </p>
      </div>

      {/* 4-Section Switcher */}
      <div
        role="tablist"
        aria-label="Tasks tabs"
        className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1.5 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
      >
        {(
          [
            { key: 'all', label: 'All Tasks', count: availableTasks.length },
            { key: 'links', label: 'Complete Links', count: activeLinksCount },
            { key: 'pending', label: 'Pending', count: pendingSubs.length },
            { key: 'approved', label: 'Approved', count: approvedSubs.length },
          ] as { key: TasksTab; label: string; count: number }[]
        ).map((tabItem) => {
          const isActive = activeTab === tabItem.key;
          return (
            <button
              key={tabItem.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tabItem.key)}
              className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs sm:text-sm font-extrabold transition min-h-[44px] cursor-pointer ${
                isActive
                  ? 'bg-white dark:bg-slate-800 text-[#FF7A00] dark:text-amber-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <span className="truncate">{tabItem.label}</span>
              <span
                className={`font-mono-num text-[11px] px-1.5 py-0.5 rounded-full ${
                  isActive
                    ? tabItem.key === 'approved'
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                    : 'bg-slate-200/70 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                }`}
              >
                {tabItem.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search & Category Filter */}
      {activeTab !== 'links' && (
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search tasks..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#FF7A00]"
            />
          </div>
          <select
            aria-label="Filter by category"
            value={category}
            onChange={(e) => setCategory(e.target.value as 'all' | TaskCategory)}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm font-semibold capitalize text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#FF7A00] sm:w-44"
          >
            {CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat === 'all' ? 'All Categories' : cat}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Section Content */}
      {activeTab === 'links' ? (
        <CompleteLinksPanel />
      ) : loading ? (
        <CardSkeleton rows={4} />
      ) : activeTab === 'all' ? (
        filteredAvailableTasks.length === 0 ? (
          <EmptyState
            title="No available tasks right now"
            description="You have completed current tasks or check back soon for new offers."
            action={
              pendingSubs.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setActiveTab('pending')}
                  className="inline-flex items-center justify-center rounded-xl bg-gradient-to-r from-[#FF7A00] to-[#F97316] text-white px-5 py-2.5 text-sm font-bold"
                >
                  Pending Proofs ({pendingSubs.length})
                </button>
              ) : (
                <Link
                  to="/create-task"
                  className="inline-flex items-center justify-center rounded-xl bg-gradient-to-r from-[#FF7A00] to-[#F97316] text-white px-5 py-2.5 text-sm font-bold"
                >
                  Promote a Task
                </Link>
              )
            }
          />
        ) : (
          <div className="space-y-3">
            {filteredAvailableTasks.map((item) => {
              const timeLeft = formatRemainingTime(item.expiresAtMs, lang);
              const prevRejected = rejectedLatestByTaskId.get(item.rawId);
              return (
                <Link
                  key={item.routeId}
                  to={`/tasks/${item.routeId}`}
                  className="np-card-hover block rounded-3xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs hover:border-amber-400 dark:hover:border-amber-600"
                >
                  <div className="flex items-center justify-between gap-3.5">
                    <div className="flex items-center gap-3.5 min-w-0">
                      {item.iconUrl && isSafeAssetUrl(item.iconUrl) ? (
                        <img
                          src={item.iconUrl}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="w-14 h-14 rounded-2xl object-cover shrink-0 border border-slate-200 dark:border-slate-700"
                        />
                      ) : (
                        <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#071434] to-[#003893] text-amber-300 flex items-center justify-center shrink-0">
                          <CheckSquare className="w-6 h-6" />
                        </div>
                      )}

                      <div className="min-w-0">
                        <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="capitalize font-bold text-[#003893] dark:text-blue-400">
                            {item.category}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{item.sourceLabel}</span>
                          {item.maxCompletions > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-num">
                                {item.completedCount}/{item.maxCompletions}
                              </span>
                            </>
                          )}
                          {timeLeft && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-num font-bold text-amber-700 dark:text-amber-300">
                                {timeLeft}
                              </span>
                            </>
                          )}
                          {prevRejected && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-bold text-rose-600 dark:text-rose-400">
                                Rejected · Retry
                              </span>
                            </>
                          )}
                        </div>
                        <h3 className="mt-0.5 text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                          {item.title}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">
                          {item.summary}
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0 flex flex-col items-end gap-2">
                      <span className="inline-flex items-center gap-1 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 px-2.5 py-1 font-mono-num text-xs font-extrabold text-amber-700 dark:text-amber-300">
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
          </div>
        )
      ) : activeTab === 'pending' ? (
        filteredPendingSubs.length === 0 ? (
          <EmptyState
            title="No pending proofs"
            description="When you complete a task and submit proof, it waits here for Admin review."
            action={
              <button
                type="button"
                onClick={() => setActiveTab('all')}
                className="inline-flex items-center justify-center rounded-xl bg-gradient-to-r from-[#FF7A00] to-[#F97316] text-white px-5 py-2.5 text-sm font-bold"
              >
                All Tasks ({availableTasks.length})
              </button>
            }
          />
        ) : (
          <div className="space-y-3">
            {filteredPendingSubs.map((sub) => {
              const meta = taskMetaById.get(sub.taskId);
              return (
                <div
                  key={sub.id}
                  className="rounded-3xl border border-amber-200/80 dark:border-amber-900/60 bg-white dark:bg-slate-900 p-4 flex items-center justify-between gap-4 shadow-xs"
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
                      <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1 font-bold text-amber-600 dark:text-amber-400">
                          <Clock className="w-3.5 h-3.5" />
                          Waiting Admin Review
                        </span>
                        {meta?.category && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="capitalize font-medium">{meta.category}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num">{formatTimestamp(sub.createdAt)}</span>
                      </div>
                      <h3 className="mt-1 text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                        {sub.taskTitle}
                      </h3>
                    </div>
                  </div>

                  <div className="shrink-0 flex items-center gap-2.5">
                    <span className="inline-flex items-center gap-1 rounded-xl bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1 font-mono-num text-xs font-extrabold text-amber-700 dark:text-amber-300">
                      <CoinIcon className="w-3.5 h-3.5" />
                      +{formatCoins(sub.rewardCoins)}
                    </span>
                    <a
                      href={sub.screenshotUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-2 rounded-xl text-slate-400 hover:text-[#FF7A00]"
                      title="Open proof image"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : filteredApprovedSubs.length === 0 ? (
        <EmptyState
          title="No approved tasks yet"
          description="Approved tasks move here automatically once Admin verifies your proof and adds coins."
          action={
            <button
              type="button"
              onClick={() => setActiveTab('all')}
              className="inline-flex items-center justify-center rounded-xl bg-gradient-to-r from-[#FF7A00] to-[#F97316] text-white px-5 py-2.5 text-sm font-bold"
            >
              All Tasks ({availableTasks.length})
            </button>
          }
        />
      ) : (
        <div className="space-y-3">
          {filteredApprovedSubs.map((sub) => {
            const meta = taskMetaById.get(sub.taskId);
            return (
              <div
                key={sub.id}
                className="rounded-3xl border border-emerald-200/80 dark:border-emerald-900/60 bg-white dark:bg-slate-900 p-4 flex items-center justify-between gap-4 shadow-xs"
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
                    <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1 font-bold text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Coins Credited
                      </span>
                      {meta?.category && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="capitalize font-medium">{meta.category}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num">
                        {formatTimestamp(sub.reviewedAt || sub.createdAt)}
                      </span>
                    </div>
                    <h3 className="mt-1 text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                      {sub.taskTitle}
                    </h3>
                  </div>
                </div>

                <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 font-mono-num text-xs font-extrabold text-emerald-700 dark:text-emerald-300 shrink-0">
                  <CoinIcon className="w-3.5 h-3.5" />
                  +{formatCoins(sub.rewardCoins)}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {rejectedSubsCount > 0 && (
        <div className="pt-1 text-center">
          <Link
            to="/submissions"
            className="text-xs font-bold text-slate-500 dark:text-slate-400 hover:text-[#FF7A00] underline"
          >
            View {rejectedSubsCount} rejected proof reason(s) in history
          </Link>
        </div>
      )}

      <BannerAdWidget size="banner" />
      <span className="sr-only">{t('tasksTitle')}</span>
    </div>
  );
};
