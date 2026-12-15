import React, { useEffect, useState } from 'react';
import { Link2, RotateCcw, Save } from 'lucide-react';
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore';
import { useAuth } from '../../contexts/AuthContext';
import { useSettings } from '../../contexts/SettingsContext';
import { useToast } from '../../contexts/ToastContext';
import { db } from '../../lib/firebase';
import {
  buildReferralInviteLink,
  formatCoins,
  formatTimestamp,
  getAutoHostedBaseUrl,
} from '../../lib/utils';
import { saveSettingsSection } from '../../services/firestoreService';
import { EmptyState } from '../../components/EmptyState';
import { CardSkeleton } from '../../components/Skeletons';
import type { ReferralRecord, UserProfile } from '../../types/models';

export const AdminReferralsPage: React.FC = () => {
  const { firebaseUser } = useAuth();
  const { app, economy } = useSettings();
  const { showToast } = useToast();

  const [referrals, setReferrals] = useState<ReferralRecord[]>([]);
  const [usersMap, setUsersMap] = useState<Record<string, UserProfile>>({});
  const [loading, setLoading] = useState(true);
  const [customUrl, setCustomUrl] = useState(app.customReferralUrl || '');
  const [customMode, setCustomMode] = useState<'append_code' | 'exact'>(
    app.customReferralMode || 'append_code'
  );
  const [savingLink, setSavingLink] = useState(false);

  const joinBonus = Number(economy.referralJoinBonusCoins ?? 200);
  const commissionPct = Number(economy.referralCommissionPercent ?? 5);

  useEffect(() => {
    setCustomUrl(app.customReferralUrl || '');
    setCustomMode(app.customReferralMode || 'append_code');
  }, [app.customReferralUrl, app.customReferralMode]);

  useEffect(() => {
    const q = query(collection(db, 'referrals'), orderBy('createdAt', 'desc'));
    const u1 = onSnapshot(
      q,
      (snap) => {
        setReferrals(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReferralRecord, 'id'>) })));
        setLoading(false);
      },
      () => setLoading(false)
    );
    const u2 = onSnapshot(collection(db, 'users'), (snap) => {
      const map: Record<string, UserProfile> = {};
      snap.docs.forEach((d) => {
        const u = d.data() as UserProfile;
        map[u.uid] = u;
      });
      setUsersMap(map);
    });
    return () => {
      u1();
      u2();
    };
  }, []);

  const handleSaveReferralSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser?.uid || !firebaseUser?.email) return;
    setSavingLink(true);
    try {
      await saveSettingsSection(
        'app',
        {
          ...app,
          customReferralUrl: customUrl.trim(),
          customReferralMode: customMode,
        },
        firebaseUser.uid,
        firebaseUser.email
      );
      showToast('Referral link settings saved!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to save referral link settings.', 'error');
    } finally {
      setSavingLink(false);
    }
  };

  const handleResetDefault = async () => {
    setCustomUrl('');
    setCustomMode('append_code');
    if (!firebaseUser?.uid || !firebaseUser?.email) return;
    setSavingLink(true);
    try {
      await saveSettingsSection(
        'app',
        {
          ...app,
          customReferralUrl: '',
          customReferralMode: 'append_code',
        },
        firebaseUser.uid,
        firebaseUser.email
      );
      showToast('Referral link reset to default app URL.', 'info');
    } catch (err: any) {
      showToast(err?.message || 'Failed to reset.', 'error');
    } finally {
      setSavingLink(false);
    }
  };

  const previewUrl = buildReferralInviteLink('SAMPLE99', customUrl, customMode);

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
            Referral Network &amp; Link Settings
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Customize the invite link shared by users and track verified referral commissions.
          </p>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 px-3.5 py-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400">Join Bonus: </span>
            <strong className="font-mono-num text-amber-700 dark:text-amber-300">
              +{formatCoins(joinBonus)} Coins
            </strong>
          </div>
          <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 px-3.5 py-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400">Lifetime Commission: </span>
            <strong className="font-mono-num text-emerald-700 dark:text-emerald-300">
              {commissionPct}%
            </strong>
          </div>
        </div>
      </div>

      {/* Admin-Editable Referral Link Card */}
      <form
        onSubmit={handleSaveReferralSettings}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Link2 className="w-4 h-4 text-[#003893] dark:text-blue-400" />
            Referral Link Settings
          </h2>
          {customUrl.trim() && (
            <button
              type="button"
              onClick={() => void handleResetDefault()}
              disabled={savingLink}
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Default
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-500 mb-1">
              Custom Referral Base URL (leave empty to auto-use hosted site domain)
            </label>
            <input
              type="url"
              value={customUrl}
              onChange={(e) => setCustomUrl(e.target.value)}
              placeholder={`Auto-detected: ${getAutoHostedBaseUrl()}/?ref={CODE}`}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm min-h-[44px]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">
              Code Behavior
            </label>
            <select
              value={customMode}
              onChange={(e) => setCustomMode(e.target.value as 'append_code' | 'exact')}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-semibold min-h-[44px]"
            >
              <option value="append_code">Append ?ref=CODE</option>
              <option value="exact">Use Exact URL</option>
            </select>
          </div>
        </div>

        <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-xs">
          <span className="font-semibold text-slate-500">Live User Preview: </span>
          <span className="font-mono-num text-[#003893] dark:text-blue-400 break-all">
            {previewUrl}
          </span>
        </div>

        <button
          type="submit"
          disabled={savingLink}
          className="inline-flex items-center gap-2 rounded-xl bg-[#003893] hover:bg-[#002c75] text-white px-5 py-2.5 text-sm font-bold min-h-[44px] disabled:opacity-60"
        >
          <Save className="w-4 h-4" />
          {savingLink ? 'Saving...' : 'Save Referral Link'}
        </button>
      </form>

      {loading ? (
        <CardSkeleton rows={4} />
      ) : referrals.length === 0 ? (
        <EmptyState
          title="No referral relationships yet"
          description="Referrals created via invite links or codes will appear here."
        />
      ) : (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <th className="py-3.5 px-4">Referrer</th>
                <th className="py-3.5 px-4">Referred User</th>
                <th className="py-3.5 px-4">Code</th>
                <th className="py-3.5 px-4">Joined</th>
                <th className="py-3.5 px-4 text-right">Commission Earned</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {referrals.map((r) => {
                const referrer = usersMap[r.referrerId];
                return (
                  <tr key={r.id}>
                    <td className="py-3.5 px-4">
                      <p className="font-semibold text-slate-900 dark:text-white">
                        {referrer?.displayName || r.referrerId}
                      </p>
                      <p className="text-xs text-slate-500">{referrer?.email || ''}</p>
                    </td>
                    <td className="py-3.5 px-4 font-medium text-slate-800 dark:text-slate-200">
                      {r.referredUserName}
                    </td>
                    <td className="py-3.5 px-4 font-mono-num text-xs text-slate-600 dark:text-slate-400">
                      {r.referralCode}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-500 dark:text-slate-400">
                      {formatTimestamp(r.createdAt)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-num font-bold text-emerald-600 dark:text-emerald-400">
                      +{formatCoins(r.totalCommissionCoins)} coins
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
