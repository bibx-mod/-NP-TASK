import React, { useEffect, useState } from 'react';
import { ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../contexts/ToastContext';
import { addAdminInvite, removeAdminAccess } from '../../services/firestoreService';
import { formatTimestamp, isSuperAdminEmail } from '../../lib/utils';
import { CardSkeleton } from '../../components/Skeletons';
import type { AdminInvite, AdminRecord } from '../../types/models';

export const AdminAdminsPage: React.FC = () => {
  const { firebaseUser, isSuperAdmin } = useAuth();
  const { showToast } = useToast();

  const [admins, setAdmins] = useState<AdminRecord[]>([]);
  const [invites, setInvites] = useState<AdminInvite[]>([]);
  const [loading, setLoading] = useState(true);
  const [inviteEmail, setInviteEmail] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const u1 = onSnapshot(
      collection(db, 'admins'),
      (snap) => {
        setAdmins(snap.docs.map((d) => d.data() as AdminRecord));
        setLoading(false);
      },
      () => setLoading(false)
    );
    const u2 = isSuperAdmin
      ? onSnapshot(
          collection(db, 'adminInvites'),
          (snap) => setInvites(snap.docs.map((d) => d.data() as AdminInvite)),
          () => setInvites([])
        )
      : () => undefined;

    return () => {
      u1();
      u2();
    };
  }, [isSuperAdmin]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser?.uid || !firebaseUser?.email) return;
    setBusy(true);
    try {
      const res = await addAdminInvite(inviteEmail, firebaseUser.uid, firebaseUser.email);
      setInviteEmail('');
      showToast(
        res.promotedExistingUser
          ? 'Admin access granted immediately! The user now has live admin privileges.'
          : 'Admin invite added! They will become admin automatically upon signing in.',
        'success'
      );
    } catch (err: any) {
      showToast(err?.message || 'Failed to add admin.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (targetEmail: string, targetUid?: string) => {
    if (!firebaseUser?.uid || !firebaseUser?.email) return;
    if (isSuperAdminEmail(targetEmail)) {
      showToast('Super admin cannot be removed.', 'error');
      return;
    }
    try {
      await removeAdminAccess({
        targetUid,
        targetEmail,
        adminUid: firebaseUser.uid,
        adminEmail: firebaseUser.email,
      });
      showToast(`Removed admin privileges for ${targetEmail}.`, 'info');
    } catch (err: any) {
      showToast(err?.message || 'Failed to remove admin.', 'error');
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
          Admin Access Control
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Super admins can grant or revoke admin access for trusted Google accounts.
        </p>
      </div>

      {isSuperAdmin && (
        <form
          onSubmit={handleInvite}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
        >
          <label className="block text-sm font-bold text-slate-900 dark:text-white">
            Grant Admin Access by Google Email
          </label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="teammate@gmail.com"
              className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#003893] text-white px-5 py-2.5 text-sm font-bold min-h-[44px] disabled:opacity-60"
            >
              <UserPlus className="w-4 h-4" />
              Add Admin
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <CardSkeleton rows={2} />
      ) : (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
          <div className="px-5 py-4">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Active Admins</h2>
          </div>
          {admins.map((a) => (
            <div key={a.uid} className="px-5 py-4 flex items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#003893] dark:text-blue-400" />
                  <p className="text-sm font-bold text-slate-900 dark:text-white">{a.email}</p>
                </div>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Role: <span className="uppercase font-semibold">{a.role.replace('_', ' ')}</span> · Added {formatTimestamp(a.createdAt)}
                </p>
              </div>
              {isSuperAdmin && a.role !== 'super_admin' && !isSuperAdminEmail(a.email) && (
                <button
                  type="button"
                  onClick={() => void handleRemove(a.email, a.uid)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 px-3 py-1.5 text-xs font-semibold"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Revoke
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {isSuperAdmin && invites.length > 0 && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
          <div className="px-5 py-4">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Invited Emails</h2>
          </div>
          {invites.map((inv) => (
            <div key={inv.email} className="px-5 py-3.5 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">{inv.email}</p>
                <p className="text-xs text-slate-500">Invited by {inv.addedBy}</p>
              </div>
              <button
                type="button"
                onClick={() => void handleRemove(inv.email)}
                className="text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline"
              >
                Remove invite
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
