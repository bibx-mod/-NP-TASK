import React, { useEffect, useMemo, useState } from 'react';
import { Check, ExternalLink, X, ZoomIn } from 'lucide-react';
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { useSettings } from '../../contexts/SettingsContext';
import { useToast } from '../../contexts/ToastContext';
import { approvePaymentProof, rejectPaymentProof } from '../../services/firestoreService';
import { formatRs, formatTimestamp } from '../../lib/utils';
import { EmptyState } from '../../components/EmptyState';
import { CardSkeleton } from '../../components/Skeletons';
import type { PaymentProof, SubmissionStatus } from '../../types/models';

export const AdminPaymentsPage: React.FC = () => {
  const { firebaseUser } = useAuth();
  const { economy } = useSettings();
  const { showToast } = useToast();

  const [payments, setPayments] = useState<PaymentProof[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | SubmissionStatus>('pending');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [zoomUrl, setZoomUrl] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<PaymentProof | null>(null);
  const [reason, setReason] = useState('Transaction ID or amount could not be verified.');

  useEffect(() => {
    const q = query(collection(db, 'payments'), orderBy('createdAt', 'desc'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setPayments(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PaymentProof, 'id'>) })));
        setLoading(false);
      },
      () => setLoading(false)
    );
    return () => unsub();
  }, []);

  const filtered = useMemo(() => {
    if (filter === 'all') return payments;
    return payments.filter((p) => p.status === filter);
  }, [payments, filter]);

  const handleApprove = async (p: PaymentProof) => {
    if (!firebaseUser?.uid || !firebaseUser?.email) return;
    setBusyId(p.id);
    try {
      await approvePaymentProof({
        paymentId: p.id,
        adminUid: firebaseUser.uid,
        adminEmail: firebaseUser.email,
        economy,
      });
      showToast(
        p.purpose === 'user_task'
          ? `Verified Rs ${p.amountRs} and activated promoted task.`
          : `Verified Rs ${p.amountRs} and credited user's Separate Promote Wallet.`,
        'success'
      );
    } catch (err: any) {
      showToast(err?.message || 'Verification failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const confirmReject = async () => {
    if (!rejectTarget || !firebaseUser?.uid || !firebaseUser?.email) return;
    setBusyId(rejectTarget.id);
    try {
      await rejectPaymentProof({
        paymentId: rejectTarget.id,
        reason,
        adminUid: firebaseUser.uid,
        adminEmail: firebaseUser.email,
      });
      setRejectTarget(null);
      showToast('Payment proof rejected.', 'info');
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
          Deposit &amp; Payment Verification
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Verify incoming eSewa &amp; Khalti receipts to credit users&apos; Promote Wallets or activate promoted tasks.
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
          title="No payment proofs in this view"
          description="Submitted eSewa payment screenshots will appear here."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((p) => (
            <div
              key={p.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div className="flex items-start gap-4 min-w-0">
                <button
                  type="button"
                  onClick={() => setZoomUrl(p.screenshotUrl)}
                  className="relative group w-20 h-20 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 shrink-0 bg-slate-100 dark:bg-slate-800"
                >
                  <img
                    src={p.thumbUrl || p.screenshotUrl}
                    alt="Payment receipt"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-white">
                    <ZoomIn className="w-5 h-5" />
                  </span>
                </button>

                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`font-bold capitalize ${
                        p.status === 'approved'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : p.status === 'rejected'
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {p.status}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span
                      className={`font-extrabold px-2 py-0.5 rounded-md ${
                        p.paymentMethod === 'khalti'
                          ? 'bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300'
                          : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      }`}
                    >
                      {p.paymentMethod === 'khalti' ? 'Khalti' : 'eSewa'}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      {p.purpose === 'user_task' ? 'Promoted Task' : 'Promote Wallet Deposit'}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="font-mono-num font-extrabold text-emerald-600 dark:text-emerald-400">
                      {formatRs(p.amountRs)}
                    </span>
                  </div>

                  <p className="text-sm font-bold text-slate-900 dark:text-white font-mono-num">
                    {p.paymentMethod === 'khalti' ? 'Khalti' : 'eSewa'} Txn ID: {p.transactionId}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {p.userName} ({p.userEmail}) · {formatTimestamp(p.createdAt)}
                  </p>
                  {p.note && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">{p.note}</p>
                  )}
                  {p.rejectionReason && (
                    <p className="text-xs text-rose-600 dark:text-rose-400">
                      Rejected: {p.rejectionReason}
                    </p>
                  )}
                </div>
              </div>

              {p.status === 'pending' && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyId === p.id}
                    onClick={() => void handleApprove(p)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-xs font-bold min-h-[40px] disabled:opacity-60"
                  >
                    <Check className="w-4 h-4" />
                    Verify &amp; Approve
                  </button>
                  <button
                    type="button"
                    disabled={busyId === p.id}
                    onClick={() => setRejectTarget(p)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 px-4 py-2 text-xs font-bold min-h-[40px] disabled:opacity-60"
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

      {zoomUrl && (
        <div
          className="fixed inset-0 z-[95] bg-black/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setZoomUrl(null)}
        >
          <div
            className="max-w-3xl w-full bg-slate-900 rounded-2xl overflow-hidden border border-slate-700"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 text-white text-xs">
              <span>Payment Receipt Preview</span>
              <div className="flex items-center gap-3">
                <a
                  href={zoomUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-blue-400 hover:underline"
                >
                  Open original <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <button type="button" onClick={() => setZoomUrl(null)} className="p-1">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 flex justify-center max-h-[80vh] overflow-auto">
              <img
                src={zoomUrl}
                alt="eSewa proof"
                referrerPolicy="no-referrer"
                className="max-w-full max-h-[72vh] rounded-lg object-contain"
              />
            </div>
          </div>
        </div>
      )}

      {rejectTarget && (
        <div className="fixed inset-0 z-[95] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h2 className="text-lg font-bold">Reject Payment Proof</h2>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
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
                className="rounded-xl bg-rose-600 text-white px-4 py-2 text-xs font-bold"
              >
                Confirm Rejection
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
