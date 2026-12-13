import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { useAuth } from '../../contexts/AuthContext';
import { useI18n } from '../../contexts/I18nContext';
import { db } from '../../lib/firebase';
import { formatCoins, formatTimestamp } from '../../lib/utils';
import { EmptyState } from '../../components/EmptyState';
import { CardSkeleton } from '../../components/Skeletons';
import type { TaskSubmission } from '../../types/models';

export const SubmissionsPage: React.FC = () => {
  const { profile } = useAuth();
  const { t } = useI18n();
  const [items, setItems] = useState<TaskSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');

  useEffect(() => {
    if (!profile?.uid) return;
    const q = query(
      collection(db, 'submissions'),
      where('userId', '==', profile.uid),
      orderBy('createdAt', 'desc')
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setItems(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TaskSubmission, 'id'>) })));
        setLoading(false);
      },
      () => setLoading(false)
    );
    return () => unsub();
  }, [profile?.uid]);

  const filtered = items.filter((i) => filter === 'all' || i.status === filter);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
          {t('submissionHistory')}
        </h1>
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          {(['all', 'pending', 'approved', 'rejected'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setFilter(status)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition ${
                filter === status
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {status === 'all' ? t('filterAll') : t(status)}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <CardSkeleton rows={3} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No proof submissions yet"
          description="Complete a task and upload your screenshot proof to see verification status here."
          action={
            <Link
              to="/tasks"
              className="inline-flex items-center rounded-xl bg-[#003893] text-white px-5 py-2.5 text-sm font-semibold"
            >
              Browse Tasks
            </Link>
          }
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex items-start gap-4"
            >
              <a
                href={item.screenshotUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0"
              >
                <img
                  src={item.thumbUrl || item.screenshotUrl}
                  alt={item.taskTitle}
                  referrerPolicy="no-referrer"
                  className="w-16 h-16 rounded-xl object-cover border border-slate-200 dark:border-slate-700"
                />
              </a>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {item.taskTitle}
                  </h3>
                  <span
                    className={`text-xs font-bold capitalize shrink-0 ${
                      item.status === 'approved'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : item.status === 'rejected'
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {t(item.status)}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                  +{formatCoins(item.rewardCoins)} coins · {formatTimestamp(item.createdAt)}
                </p>
                {item.status === 'rejected' && item.rejectionReason && (
                  <p className="mt-2 rounded-lg bg-rose-50 dark:bg-rose-950/40 px-3 py-1.5 text-xs text-rose-700 dark:text-rose-300">
                    Reason: {item.rejectionReason}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
