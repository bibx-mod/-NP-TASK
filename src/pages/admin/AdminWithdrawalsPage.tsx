import React, { useEffect, useMemo, useState } from 'react';
import { Check, X } from 'lucide-react';
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { useSettings } from '../../contexts/SettingsContext';
import { useToast } from '../../contexts/ToastContext';
import { approveWithdrawal, rejectWithdrawal } from '../../services/firestoreService';
import { formatCoins, formatRs, formatTimestamp } from '../../lib/utils';
import { EmptyState } from '../../components/EmptyState';
import { CardSkeleton } from '../../components/Skeletons';
import type { SubmissionStatus, WithdrawalRequest } from '../../types/models';

export const AdminWithdrawalsPage: React.FC = () => {
  const { firebaseUser } = useAuth();
  const { economy } = useSettings();
  const { showToast } = useToast();

  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | SubmissionStatus>('pending');
  const [busyId, setBusyId] = useState<string | null>(null);

  const [approveTarget, setApproveTarget] = useState<WithdrawalRequest | null>(null);
  const [esewaRefId, setEsewaRefId] = useState('');
  const [rejectTarget, setRejectTarget] = useState<WithdrawalRequest | null>(null);
  const [rejectReason, setRejectReason] = useState('Invalid eSewa number or account verification failed.');

  useEffect(() => {
    const q = query(collection(db, 'withdrawals'), orderBy('createdAt', 'desc'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setWithdrawals(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WithdrawalRequest, 'id'>) })));
        setLoading(false);
      },
      () => setLoading(false)
    );
    return () => unsub();
  }, []);

  const filtered = useMemo(() => {
    if (filter === 'all') return withdrawals;
    return withdrawals.filter((w) => w.status === filter);
  }, [withdrawals, filter]);

  const confirmApprove = async () => {
    if (!approveTarget || !firebaseUser?.uid || !firebaseUser?.email) return;
    setBusyId(approveTarget.id);
    try {
      await approveWithdrawal({
        withdrawalId: approveTarget.id,
        esewaRefId: esewaRefId.trim() || 'PAID_MANUAL',
        adminUid: firebaseUser.uid,
        adminEmail: firebaseUser.email,
        economy,
      });
      setApproveTarget(null);
      setEsewaRefId('');
      showToast('Withdrawal marked paid and referral commission processed.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Approval failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const confirmReject = async () => {
    if (!rejectTarget || !firebaseUser?.uid || !firebaseUser?.email) return;
    setBusyId(rejectTarget.id);
    try {
      await rejectWithdrawal({
        withdrawalId: rejectTarget.id,
        reason: rejectReason,
        adminUid: firebaseUser.uid,
        adminEmail: firebaseUser.email,
      });
      setRejectTarget(null);
      showToast('Withdrawal rejected and locked coins returned to user.', 'info');
    } catch (err: any) {
      showToast(err?.message || 'Rejection failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
          eSewa &amp; Khalti Withdrawal Requests
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Approving a payout atomically clears locked coins and credits the referrer&apos;s {economy.referralCommissionPercent}% lifetime commission.
        </p>
      </div>

      <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 w-fit">
        {(['pending', 'approved', 'rejected', 'all'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition ${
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
          title="No withdrawal requests"
          description="User eSewa payout requests will appear here."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((w) => (
            <div
              key={w.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`font-bold capitalize ${
                      w.status === 'approved'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : w.status === 'rejected'
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {w.status}
                  </span>
                  <span className="text-slate-400">·</span>
                  <span className="font-mono-num font-extrabold text-emerald-600 dark:text-emerald-400">
                    Net {formatRs(w.netRs)}
                  </span>
                  <span className="text-slate-400">·</span>
                  <span className="font-mono-num text-slate-500 dark:text-slate-400">
                    {formatCoins(w.amountCoins)} coins
                  </span>
                </div>

                <h2 className="text-base font-bold text-slate-900 dark:text-white font-mono-num">
                  {w.payoutMethod === 'khalti' ? 'Khalti' : 'eSewa'}: {w.esewaNumber} · {w.esewaName}
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {w.userName} ({w.userEmail}) · {formatTimestamp(w.createdAt)}
                </p>
                {w.esewaRefId && (
                  <p className="text-xs text-emerald-600 dark:text-emerald-400 font-mono-num">
                    Paid Ref: {w.esewaRefId}
                  </p>
                )}
                {w.rejectionReason && (
                  <p className="text-xs text-rose-600 dark:text-rose-400">
                    Rejected: {w.rejectionReason}
                  </p>
                )}
              </div>

              {w.status === 'pending' && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyId === w.id}
                    onClick={() => {
                      setEsewaRefId('');
                      setApproveTarget(w);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-xs font-bold min-h-[40px]"
                  >
                    <Check className="w-4 h-4" />
                    Mark Paid
                  </button>
                  <button
                    type="button"
                    disabled={busyId === w.id}
                    onClick={() => setRejectTarget(w)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 px-4 py-2 text-xs font-bold min-h-[40px]"
                  >
                    <X className="w-4 h-4" />
                    Reject
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {approveTarget && (
        <div className="fixed inset-0 z-[95] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h2 className="text-lg font-bold">
              Confirm {approveTarget.payoutMethod === 'khalti' ? 'Khalti' : 'eSewa'} Payout
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Send <span className="font-mono-num font-bold">{formatRs(approveTarget.netRs)}</span> to{' '}
              {approveTarget.payoutMethod === 'khalti' ? 'Khalti' : 'eSewa'}{' '}
              <span className="font-mono-num font-bold">{approveTarget.esewaNumber}</span> ({approveTarget.esewaName}).
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                Transaction / Reference ID (optional)
              </label>
              <input
                type="text"
                value={esewaRefId}
                onChange={(e) => setEsewaRefId(e.target.value)}
                placeholder="e.g. ESW-908123"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono-num"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setApproveTarget(null)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === approveTarget.id}
                onClick={() => void confirmApprove()}
                className="rounded-xl bg-emerald-600 text-white px-4 py-2 text-xs font-bold disabled:opacity-60"
              >
                Confirm Paid
              </button>
            </div>
          </div>
        </div>
      )}

      {rejectTarget && (
        <div className="fixed inset-0 z-[95] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h2 className="text-lg font-bold">Reject Withdrawal &amp; Refund Coins</h2>
            <textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
            />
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
                disabled={busyId === rejectTarget.id}
                onClick={() => void confirmReject()}
                className="rounded-xl bg-rose-600 text-white px-4 py-2 text-xs font-bold disabled:opacity-60"
              >
                Reject &amp; Refund
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
