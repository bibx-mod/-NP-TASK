import React, { useEffect, useMemo, useState } from 'react';
import { Check, Clock, ExternalLink, RotateCcw, Trash2, X } from 'lucide-react';
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import {
  approveUserTask,
  deleteUserTaskDoc,
  rejectOrRefundUserTask,
} from '../../services/firestoreService';
import {
  formatCoins,
  formatRemainingTime,
  formatRs,
  formatTimestamp,
} from '../../lib/utils';
import { EmptyState } from '../../components/EmptyState';
import { CardSkeleton } from '../../components/Skeletons';
import type { UserTask, UserTaskStatus } from '../../types/models';

export const AdminUserTasksPage: React.FC = () => {
  const { firebaseUser } = useAuth();
  const { showToast } = useToast();

  const [tasks, setTasks] = useState<UserTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | UserTaskStatus>('pending');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<{ task: UserTask; refundOnly: boolean } | null>(null);
  const [reason, setReason] = useState('Link or instructions violate platform safety policy.');

  useEffect(() => {
    const q = query(collection(db, 'userTasks'), orderBy('createdAt', 'desc'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setTasks(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<UserTask, 'id'>) })));
        setLoading(false);
      },
      () => setLoading(false)
    );
    return () => unsub();
  }, []);

  const filtered = useMemo(() => {
    if (filter === 'all') return tasks;
    return tasks.filter((t) => t.status === filter);
  }, [tasks, filter]);

  const handleApprove = async (taskId: string) => {
    if (!firebaseUser?.uid || !firebaseUser?.email) return;
    setBusyId(taskId);
    try {
      await approveUserTask({
        taskId,
        adminUid: firebaseUser.uid,
        adminEmail: firebaseUser.email,
      });
      showToast('User task approved and now live!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Approval failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (taskId: string) => {
    if (!firebaseUser?.uid || !firebaseUser?.email) return;
    setBusyId(taskId);
    try {
      await deleteUserTaskDoc({
        taskId,
        adminUid: firebaseUser.uid,
        adminEmail: firebaseUser.email,
      });
      showToast('Promoted task deleted.', 'info');
    } catch (err: any) {
      showToast(err?.message || 'Delete failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleCleanExpired = async () => {
    if (!firebaseUser?.uid || !firebaseUser?.email) return;
    const now = Date.now();
    const expired = tasks.filter((t) => t.expiresAtMs && t.expiresAtMs <= now);
    if (!expired.length) {
      showToast('No expired promoted tasks to delete.', 'info');
      return;
    }
    for (const item of expired) {
      await deleteUserTaskDoc({
        taskId: item.id,
        adminUid: firebaseUser.uid,
        adminEmail: firebaseUser.email,
      });
    }
    showToast(`Deleted ${expired.length} expired task(s).`, 'success');
  };

  const confirmRejectOrRefund = async () => {
    if (!rejectTarget || !firebaseUser?.uid || !firebaseUser?.email) return;
    setBusyId(rejectTarget.task.id);
    try {
      await rejectOrRefundUserTask({
        taskId: rejectTarget.task.id,
        reason: rejectTarget.refundOnly ? 'Unused coin escrow refunded on cancellation' : reason,
        refundCoins: rejectTarget.task.paymentMethod === 'coins',
        adminUid: firebaseUser.uid,
        adminEmail: firebaseUser.email,
      });
      showToast(
        rejectTarget.refundOnly ? 'Unused coin escrow refunded.' : 'User task rejected.',
        'info'
      );
      setRejectTarget(null);
    } catch (err: any) {
      showToast(err?.message || 'Action failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const expiredCount = tasks.filter((t) => t.expiresAtMs && t.expiresAtMs <= Date.now()).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            User-Created Tasks Queue
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Review promoted tasks, inspect 24h/48h expiries, and delete expired or policy-violating tasks.
          </p>
        </div>
        {expiredCount > 0 && (
          <button
            type="button"
            onClick={() => void handleCleanExpired()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 text-white px-4 py-2.5 text-xs font-bold min-h-[42px] shrink-0"
          >
            <Trash2 className="w-4 h-4" />
            Delete Expired ({expiredCount})
          </button>
        )}
      </div>

      <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto w-fit max-w-full">
        {(['pending', 'active', 'cancelled', 'rejected', 'completed', 'all'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize whitespace-nowrap transition ${
              filter === tab
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {loading ? (
        <CardSkeleton rows={3} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No user tasks in this queue"
          description="Promoted tasks submitted by users will appear here for moderation."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((tItem) => {
            const isExpired = Boolean(tItem.expiresAtMs && tItem.expiresAtMs <= Date.now());
            const timeLeft = formatRemainingTime(tItem.expiresAtMs, 'en');
            return (
              <div
                key={tItem.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`font-bold capitalize ${
                        isExpired
                          ? 'text-rose-600 dark:text-rose-400'
                          : tItem.status === 'active'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : tItem.status === 'rejected'
                          ? 'text-rose-600 dark:text-rose-400'
                          : tItem.status === 'pending'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {isExpired ? 'Expired' : tItem.status}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="capitalize text-slate-500 dark:text-slate-400">{tItem.category}</span>
                    <span className="text-slate-400">·</span>
                    <span className="uppercase font-semibold text-[#003893] dark:text-blue-400">
                      {tItem.paymentMethod === 'esewa'
                        ? `eSewa (${formatRs(tItem.paymentAmountRs || 0)})`
                        : tItem.paymentMethod === 'promote_wallet'
                        ? `Promote Wallet (${formatRs(tItem.paymentAmountRs || 0)})`
                        : `Coins (${formatCoins(tItem.escrowCoins)})`}
                    </span>
                    {tItem.durationHours && (
                      <>
                        <span className="text-slate-400">·</span>
                        <span className="inline-flex items-center gap-1 font-mono-num text-slate-600 dark:text-slate-300">
                          <Clock className="w-3 h-3" />
                          {tItem.durationHours}h
                        </span>
                      </>
                    )}
                    {timeLeft && (
                      <>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono-num font-semibold text-amber-600 dark:text-amber-300">
                          {timeLeft}
                        </span>
                      </>
                    )}
                    <span className="text-slate-400">·</span>
                    <span className="font-mono-num text-slate-500 dark:text-slate-400">
                      {tItem.completedCount}/{tItem.maxCompletions} × {formatCoins(tItem.rewardCoins)} coins
                    </span>
                  </div>

                  <h2 className="text-base font-bold text-slate-900 dark:text-white">{tItem.title}</h2>
                  <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                    {tItem.instructions}
                  </p>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
                    <span>By {tItem.creatorName}</span>
                    <span>·</span>
                    <span>{formatTimestamp(tItem.createdAt)}</span>
                    <a
                      href={tItem.targetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[#003893] dark:text-blue-400 hover:underline"
                    >
                      Inspect link <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {tItem.status === 'pending' && (
                    <>
                      <button
                        type="button"
                        disabled={busyId === tItem.id}
                        onClick={() => void handleApprove(tItem.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-xs font-bold min-h-[40px] disabled:opacity-60"
                      >
                        <Check className="w-4 h-4" />
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={busyId === tItem.id}
                        onClick={() => {
                          setReason('Link or instructions violate platform guidelines.');
                          setRejectTarget({ task: tItem, refundOnly: false });
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 px-4 py-2 text-xs font-bold min-h-[40px] disabled:opacity-60"
                      >
                        <X className="w-4 h-4" />
                        Reject
                      </button>
                    </>
                  )}

                  {tItem.status === 'cancelled' && tItem.paymentMethod === 'coins' && tItem.escrowCoins > 0 && (
                    <button
                      type="button"
                      disabled={busyId === tItem.id}
                      onClick={() => setRejectTarget({ task: tItem, refundOnly: true })}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#003893] text-white px-4 py-2 text-xs font-bold min-h-[40px]"
                    >
                      <RotateCcw className="w-4 h-4" />
                      Refund {formatCoins(tItem.escrowCoins)} Coins
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={busyId === tItem.id}
                    onClick={() => void handleDelete(tItem.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 px-3 py-2 text-xs font-bold min-h-[40px] hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-60"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {rejectTarget && (
        <div className="fixed inset-0 z-[95] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h2 className="text-lg font-bold">
              {rejectTarget.refundOnly ? 'Refund Unused Coin Escrow' : 'Reject Promoted Task'}
            </h2>
            {rejectTarget.refundOnly ? (
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Return <span className="font-mono-num font-bold">{formatCoins(rejectTarget.task.escrowCoins)}</span> unused coins back to {rejectTarget.task.creatorName}?
              </p>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  Reason (if coin-funded, remaining {formatCoins(rejectTarget.task.escrowCoins)} escrow coins will be refunded)
                </label>
                <textarea
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                />
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === rejectTarget.task.id}
                onClick={() => void confirmRejectOrRefund()}
                className="rounded-xl bg-[#DC143C] text-white px-4 py-2 text-xs font-bold disabled:opacity-60"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
