import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Ban, Coins, Search, ShieldCheck } from 'lucide-react';
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { adminAdjustUserCoins, toggleBanUser } from '../../services/firestoreService';
import { formatCoins, formatRs, formatTimestamp } from '../../lib/utils';
import { EmptyState } from '../../components/EmptyState';
import { CardSkeleton } from '../../components/Skeletons';
import type { UserProfile } from '../../types/models';

export const AdminUsersPage: React.FC = () => {
  const { firebaseUser } = useAuth();
  const { showToast } = useToast();

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [adjustTarget, setAdjustTarget] = useState<UserProfile | null>(null);
  const [deltaCoins, setDeltaCoins] = useState(100);
  const [adjustReason, setAdjustReason] = useState('Manual bonus / correction');
  const [banTarget, setBanTarget] = useState<UserProfile | null>(null);
  const [banReason, setBanReason] = useState('Repeated fake screenshots or multi-account abuse.');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const q = query(collection(db, 'users'), orderBy('createdAt', 'desc'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setUsers(snap.docs.map((d) => d.data() as UserProfile));
        setLoading(false);
      },
      () => setLoading(false)
    );
    return () => unsub();
  }, []);

  // Anti-fraud: count duplicate eSewa numbers
  const esewaCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    users.forEach((u) => {
      const num = (u.esewaNumber || '').trim();
      if (num) counts[num] = (counts[num] || 0) + 1;
    });
    return counts;
  }, [users]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.esewaNumber || '').toLowerCase().includes(q) ||
        u.referralCode.toLowerCase().includes(q)
    );
  }, [users, search]);

  const handleAdjustCoins = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget || !firebaseUser?.uid || !firebaseUser?.email) return;
    setBusy(true);
    try {
      await adminAdjustUserCoins({
        targetUid: adjustTarget.uid,
        deltaCoins,
        reason: adjustReason,
        adminUid: firebaseUser.uid,
        adminEmail: firebaseUser.email,
      });
      showToast(`Adjusted coins for ${adjustTarget.displayName}.`, 'success');
      setAdjustTarget(null);
    } catch (err: any) {
      showToast(err?.message || 'Adjustment failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleBan = async () => {
    if (!banTarget || !firebaseUser?.uid || !firebaseUser?.email) return;
    setBusy(true);
    try {
      await toggleBanUser({
        targetUid: banTarget.uid,
        banned: !banTarget.banned,
        reason: banReason,
        adminUid: firebaseUser.uid,
        adminEmail: firebaseUser.email,
      });
      showToast(
        banTarget.banned ? `Unbanned ${banTarget.displayName}.` : `Banned ${banTarget.displayName}.`,
        'info'
      );
      setBanTarget(null);
    } catch (err: any) {
      showToast(err?.message || 'Status update failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
          Users Directory
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Inspect balances, duplicate eSewa numbers, adjust coins, or suspend abusive accounts.
        </p>
      </div>

      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, email, eSewa, referral code..."
          className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#003893]"
        />
      </div>

      {loading ? (
        <CardSkeleton rows={4} />
      ) : filtered.length === 0 ? (
        <EmptyState title="No users found" description="Try adjusting your search query." />
      ) : (
        <div className="space-y-3">
          {filtered.map((u) => {
            const dupEsewa = u.esewaNumber && (esewaCounts[u.esewaNumber.trim()] || 0) > 1;
            return (
              <div
                key={u.uid}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-bold text-slate-900 dark:text-white text-base">
                      {u.displayName}
                    </span>
                    <span className="uppercase font-semibold text-[#003893] dark:text-blue-400">
                      {u.role}
                    </span>
                    {u.banned && (
                      <span className="font-bold text-rose-600 dark:text-rose-400">BANNED</span>
                    )}
                    {dupEsewa && (
                      <span className="inline-flex items-center gap-1 font-semibold text-rose-600 dark:text-rose-400">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Duplicate eSewa ID
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {u.email} · Code: <span className="font-mono-num">{u.referralCode}</span> · Joined {formatTimestamp(u.createdAt)}
                  </p>

                  <div className="pt-1 flex flex-wrap gap-x-5 gap-y-1 text-xs font-mono-num">
                    <span>
                      Balance: <strong>{formatCoins(u.coinBalance)}</strong>
                    </span>
                    <span>
                      Locked: <strong>{formatCoins(u.lockedCoins)}</strong>
                    </span>
                    <span>
                      Lifetime: <strong>{formatCoins(u.lifetimeCoins)}</strong>
                    </span>
                    <span>
                      Paid: <strong>{formatRs(u.totalWithdrawnRs || 0)}</strong>
                    </span>
                    {u.esewaNumber && (
                      <span>
                        eSewa: <strong>{u.esewaNumber}</strong>
                      </span>
                    )}
                    {Number(u.rejectedCount || 0) > 0 && (
                      <span className="text-rose-600 dark:text-rose-400">
                        Rejections: <strong>{u.rejectedCount}</strong>
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setDeltaCoins(100);
                      setAdjustReason('Manual bonus / adjustment');
                      setAdjustTarget(u);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Coins className="w-3.5 h-3.5 text-[#F5B301]" />
                    Adjust Coins
                  </button>

                  {u.role !== 'admin' && (
                    <button
                      type="button"
                      onClick={() => {
                        setBanReason('Repeated policy violation');
                        setBanTarget(u);
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold ${
                        u.banned
                          ? 'bg-emerald-600 text-white'
                          : 'border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {u.banned ? (
                        <>
                          <ShieldCheck className="w-3.5 h-3.5" /> Unban
                        </>
                      ) : (
                        <>
                          <Ban className="w-3.5 h-3.5" /> Ban
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {adjustTarget && (
        <div className="fixed inset-0 z-[95] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleAdjustCoins}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4"
          >
            <h2 className="text-lg font-bold">Adjust Coins — {adjustTarget.displayName}</h2>
            <p className="text-xs text-slate-500 font-mono-num">
              Current balance: {formatCoins(adjustTarget.coinBalance)} coins
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                Coin Delta (positive to add, negative to deduct)
              </label>
              <input
                type="number"
                required
                value={deltaCoins}
                onChange={(e) => setDeltaCoins(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Reason (logged in ledger)</label>
              <input
                type="text"
                required
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-[#003893] text-white px-4 py-2 text-xs font-bold disabled:opacity-60"
              >
                Apply Adjustment
              </button>
            </div>
          </form>
        </div>
      )}

      {banTarget && (
        <div className="fixed inset-0 z-[95] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h2 className="text-lg font-bold">
              {banTarget.banned ? 'Unban User' : 'Suspend User Account'}
            </h2>
            {!banTarget.banned && (
              <textarea
                rows={3}
                value={banReason}
                onChange={(e) => setBanReason(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
              />
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBanTarget(null)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleToggleBan()}
                className={`rounded-xl text-white px-4 py-2 text-xs font-bold ${
                  banTarget.banned ? 'bg-emerald-600' : 'bg-rose-600'
                }`}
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
