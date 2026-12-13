import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckSquare,
  ExternalLink,
  Search,
  Square,
  X,
  ZoomIn,
} from 'lucide-react';
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { approveSubmission, rejectSubmission } from '../../services/firestoreService';
import { formatCoins, formatTimestamp } from '../../lib/utils';
import { EmptyState } from '../../components/EmptyState';
import { CardSkeleton } from '../../components/Skeletons';
import type { SubmissionStatus, TaskSubmission, UserProfile } from '../../types/models';

export const AdminProofsPage: React.FC = () => {
  const { firebaseUser } = useAuth();
  const { showToast } = useToast();

  const [submissions, setSubmissions] = useState<TaskSubmission[]>([]);
  const [usersMap, setUsersMap] = useState<Record<string, UserProfile>>({});
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | SubmissionStatus>('pending');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [zoomUrl, setZoomUrl] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<TaskSubmission[] | null>(null);
  const [rejectReason, setRejectReason] = useState('Screenshot is unclear or does not prove completion.');

  useEffect(() => {
    const q = query(collection(db, 'submissions'), orderBy('createdAt', 'desc'));
    const unsub1 = onSnapshot(
      q,
      (snap) => {
        setSubmissions(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TaskSubmission, 'id'>) })));
        setLoading(false);
      },
      () => setLoading(false)
    );

    const unsub2 = onSnapshot(collection(db, 'users'), (snap) => {
      const map: Record<string, UserProfile> = {};
      snap.docs.forEach((d) => {
        const u = d.data() as UserProfile;
        map[u.uid] = u;
      });
      setUsersMap(map);
    });

    return () => {
      unsub1();
      unsub2();
    };
  }, []);

  // Anti-fraud duplicate screenshot URL counter
  const screenshotCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    submissions.forEach((s) => {
      if (s.screenshotUrl) {
        counts[s.screenshotUrl] = (counts[s.screenshotUrl] || 0) + 1;
      }
    });
    return counts;
  }, [submissions]);

  const filtered = useMemo(() => {
    return submissions.filter((s) => {
      const matchesStatus = filter === 'all' || s.status === filter;
      const q = search.trim().toLowerCase();
      const matchesSearch =
        !q ||
        s.taskTitle.toLowerCase().includes(q) ||
        s.userName.toLowerCase().includes(q) ||
        s.userEmail.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [submissions, filter, search]);

  const pendingVisible = useMemo(
    () => filtered.filter((s) => s.status === 'pending'),
    [filtered]
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAllPending = () => {
    if (selectedIds.length === pendingVisible.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(pendingVisible.map((s) => s.id));
    }
  };

  const handleApproveOne = async (sub: TaskSubmission) => {
    if (!firebaseUser?.uid || !firebaseUser?.email) return;
    setBusyId(sub.id);
    try {
      await approveSubmission({
        submission: sub,
        adminUid: firebaseUser.uid,
        adminEmail: firebaseUser.email,
      });
      setSelectedIds((prev) => prev.filter((id) => id !== sub.id));
      showToast(`Approved +${sub.rewardCoins} coins for ${sub.userName}.`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Approval failed.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleBulkApprove = async () => {
    if (!firebaseUser?.uid || !firebaseUser?.email || selectedIds.length === 0) return;
    const targets = pendingVisible.filter((s) => selectedIds.includes(s.id));
    setBusyId('bulk');
    let ok = 0;
    for (const sub of targets) {
      try {
        await approveSubmission({
          submission: sub,
          adminUid: firebaseUser.uid,
          adminEmail: firebaseUser.email,
        });
        ok += 1;
      } catch {
        // continue remaining
      }
    }
    setSelectedIds([]);
    setBusyId(null);
    showToast(`Bulk approved ${ok} of ${targets.length} proofs.`, 'success');
  };

  const confirmReject = async () => {
    if (!firebaseUser?.uid || !firebaseUser?.email || !rejectTarget?.length) return;
    setBusyId('reject');
    let ok = 0;
    for (const sub of rejectTarget) {
      try {
        await rejectSubmission({
          submission: sub,
          reason: rejectReason,
          adminUid: firebaseUser.uid,
          adminEmail: firebaseUser.email,
        });
        ok += 1;
      } catch {
        // continue
      }
    }
    setSelectedIds((prev) => prev.filter((id) => !rejectTarget.some((r) => r.id === id)));
    setRejectTarget(null);
    setBusyId(null);
    showToast(`Rejected ${ok} submission(s).`, 'info');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            Task Proofs Queue
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Inspect screenshots, verify anti-fraud signals, and credit coins atomically.
          </p>
        </div>

        {selectedIds.length > 0 && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={busyId === 'bulk'}
              onClick={() => void handleBulkApprove()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-xs font-bold whitespace-nowrap disabled:opacity-60"
            >
              <Check className="w-4 h-4" />
              Approve Selected ({selectedIds.length})
            </button>
            <button
              type="button"
              disabled={busyId === 'bulk'}
              onClick={() => setRejectTarget(pendingVisible.filter((s) => selectedIds.includes(s.id)))}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 text-xs font-bold whitespace-nowrap disabled:opacity-60"
            >
              <X className="w-4 h-4" />
              Reject Selected
            </button>
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by task, user name, or email..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#003893]"
          />
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
          {(['pending', 'approved', 'rejected', 'all'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setFilter(tab);
                setSelectedIds([]);
              }}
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
      </div>

      {filter === 'pending' && pendingVisible.length > 0 && (
        <button
          type="button"
          onClick={toggleSelectAllPending}
          className="inline-flex items-center gap-2 text-xs font-semibold text-[#003893] dark:text-blue-400 hover:underline"
        >
          {selectedIds.length === pendingVisible.length ? (
            <CheckSquare className="w-4 h-4" />
          ) : (
            <Square className="w-4 h-4" />
          )}
          {selectedIds.length === pendingVisible.length ? 'Deselect all visible' : 'Select all pending'}
        </button>
      )}

      {loading ? (
        <CardSkeleton rows={4} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No task submissions found"
          description="Submitted screenshot proofs matching this filter will appear here."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((sub) => {
            const userObj = usersMap[sub.userId];
            const isDupImage = (screenshotCounts[sub.screenshotUrl] || 0) > 1;
            const repeatOffender = Number(userObj?.rejectedCount || 0) >= 2;
            const isSelected = selectedIds.includes(sub.id);

            return (
              <div
                key={sub.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 flex flex-col md:flex-row gap-4 justify-between"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  {sub.status === 'pending' && (
                    <button
                      type="button"
                      onClick={() => toggleSelect(sub.id)}
                      aria-label="Select submission"
                      className="mt-1 text-slate-500 hover:text-[#003893] shrink-0"
                    >
                      {isSelected ? (
                        <CheckSquare className="w-5 h-5 text-[#003893] dark:text-blue-400" />
                      ) : (
                        <Square className="w-5 h-5" />
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setZoomUrl(sub.screenshotUrl)}
                    className="relative group w-20 h-20 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 shrink-0 bg-slate-100 dark:bg-slate-800"
                  >
                    <img
                      src={sub.thumbUrl || sub.screenshotUrl}
                      alt={sub.taskTitle}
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
                          sub.status === 'approved'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : sub.status === 'rejected'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {sub.status}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="uppercase text-slate-500 dark:text-slate-400 font-semibold">
                        {sub.taskSource}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="font-mono-num font-bold text-amber-600 dark:text-amber-400">
                        +{formatCoins(sub.rewardCoins)} coins
                      </span>
                    </div>

                    <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
                      {sub.taskTitle}
                    </h2>

                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      {sub.userName} ({sub.userEmail}) · {formatTimestamp(sub.createdAt)}
                    </p>

                    {sub.note && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 italic">
                        Note: &ldquo;{sub.note}&rdquo;
                      </p>
                    )}

                    {(isDupImage || repeatOffender) && (
                      <div className="pt-1 flex flex-wrap items-center gap-3 text-xs font-semibold text-rose-600 dark:text-rose-400">
                        {isDupImage && (
                          <span className="inline-flex items-center gap-1">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Duplicate screenshot URL detected
                          </span>
                        )}
                        {repeatOffender && (
                          <span className="inline-flex items-center gap-1">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Repeat rejected user ({userObj?.rejectedCount} prior rejections)
                          </span>
                        )}
                      </div>
                    )}

                    {sub.rejectionReason && (
                      <p className="text-xs text-rose-600 dark:text-rose-400">
                        Rejected: {sub.rejectionReason}
                      </p>
                    )}
                  </div>
                </div>

                {sub.status === 'pending' && (
                  <div className="flex sm:flex-row md:flex-col items-stretch sm:items-center md:items-end justify-end gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyId === sub.id}
                      onClick={() => void handleApproveOne(sub)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-xs font-bold min-h-[40px] disabled:opacity-60"
                    >
                      <Check className="w-4 h-4" />
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={busyId === sub.id}
                      onClick={() => setRejectTarget([sub])}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 px-4 py-2 text-xs font-bold min-h-[40px] disabled:opacity-60"
                    >
                      <X className="w-4 h-4" />
                      Reject
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Zoom Modal */}
      {zoomUrl && (
        <div
          className="fixed inset-0 z-[95] bg-black/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setZoomUrl(null)}
        >
          <div
            className="relative max-w-3xl w-full bg-slate-900 rounded-2xl overflow-hidden border border-slate-700"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 text-white text-xs">
              <span>Screenshot Proof Preview</span>
              <div className="flex items-center gap-3">
                <a
                  href={zoomUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-blue-400 hover:underline"
                >
                  Open original <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <button
                  type="button"
                  onClick={() => setZoomUrl(null)}
                  className="p-1 rounded-lg hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 flex items-center justify-center max-h-[80vh] overflow-auto">
              <img
                src={zoomUrl}
                alt="Proof full view"
                referrerPolicy="no-referrer"
                className="max-w-full max-h-[72vh] rounded-lg object-contain"
              />
            </div>
          </div>
        </div>
      )}

      {/* Reject Reason Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-[95] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Reject {rejectTarget.length} Proof{rejectTarget.length > 1 ? 's' : ''}
            </h2>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1.5">
                Rejection Reason (visible to user)
              </label>
              <textarea
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#DC143C]"
              />
            </div>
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
                disabled={busyId === 'reject'}
                onClick={() => void confirmReject()}
                className="rounded-xl bg-rose-600 text-white px-4 py-2 text-xs font-bold disabled:opacity-60"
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
