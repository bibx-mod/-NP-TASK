import React, { useEffect, useState } from 'react';
import { Check, Copy, Share2 } from 'lucide-react';
import { collection, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { useAuth } from '../../contexts/AuthContext';
import { useI18n } from '../../contexts/I18nContext';
import { useSettings } from '../../contexts/SettingsContext';
import { useToast } from '../../contexts/ToastContext';
import { db } from '../../lib/firebase';
import {
  buildReferralInviteLink,
  formatCoins,
  formatTimestamp,
  formatUserFacingError,
  getAutoHostedBaseUrl,
} from '../../lib/utils';
import { applyReferralCode } from '../../services/firestoreService';
import { EmptyState } from '../../components/EmptyState';
import { ReferralIllustration } from '../../components/Illustrations';
import type { ReferralRecord } from '../../types/models';

export const ReferralsPage: React.FC = () => {
  const { profile, pendingRefCode, clearPendingRefCode } = useAuth();
  const { t } = useI18n();
  const { app, economy } = useSettings();
  const { showToast } = useToast();

  const [referrals, setReferrals] = useState<ReferralRecord[]>([]);
  const [copied, setCopied] = useState(false);
  const [codeInput, setCodeInput] = useState(() => pendingRefCode || '');
  const [applying, setApplying] = useState(false);

  useEffect(() => {
    if (!profile?.referredBy && pendingRefCode && !codeInput) {
      setCodeInput(pendingRefCode);
    }
  }, [profile?.referredBy, pendingRefCode, codeInput]);

  useEffect(() => {
    if (!profile?.uid) return;
    const q = query(
      collection(db, 'referrals'),
      where('referrerId', '==', profile.uid),
      orderBy('createdAt', 'desc')
    );
    const unsub = onSnapshot(q, (snap) => {
      setReferrals(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReferralRecord, 'id'>) })));
    });
    return () => unsub();
  }, [profile?.uid]);

  const inviteLink = buildReferralInviteLink(
    profile?.referralCode || '',
    app.customReferralUrl,
    app.customReferralMode
  );
  const totalCommission = referrals.reduce(
    (sum, item) => sum + Number(item.totalCommissionCoins || 0),
    0
  );

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      showToast(t('copied'), 'success');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast('Copy failed. Please select and copy manually.', 'error');
    }
  };

  const handleNativeShare = async () => {
    const shareText = `Join ${app.appName || 'Np Task'} to earn coins completing tasks and withdraw NPR to eSewa! Use my referral code ${profile?.referralCode}: ${inviteLink}`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: app.appName || 'Np Task',
          text: shareText,
          url: inviteLink,
        });
      } catch {
        // cancelled
      }
    } else {
      await handleCopy(inviteLink);
    }
  };

  const handleApplyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setApplying(true);
    try {
      await applyReferralCode(profile, codeInput);
      clearPendingRefCode();
      showToast('Referral code linked successfully!', 'success');
      setCodeInput('');
    } catch (err: unknown) {
      showToast(formatUserFacingError(err, 'Failed to apply code.'), 'error');
    } finally {
      setApplying(false);
    }
  };

  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(
    `Join ${app.appName || 'Np Task'} & earn NPR via eSewa! Use my invite link: ${inviteLink}`
  )}`;
  const facebookShareUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(inviteLink)}`;

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex items-start gap-4">
        <ReferralIllustration className="w-14 h-14 shrink-0" />
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            {t('referralTitle')}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t('referralSub')} ({economy.referralCommissionPercent}% lifetime bonus on every approved withdrawal)
          </p>
        </div>
      </div>

      {/* Code & Share Card */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-4">
            <p className="text-xs text-slate-500">{t('yourReferralCode')}</p>
            <div className="mt-1 flex items-center justify-between gap-2">
              <span className="text-xl font-extrabold font-mono-num tracking-wider text-[#003893] dark:text-blue-400">
                {profile?.referralCode || '—'}
              </span>
              <button
                type="button"
                onClick={() => void handleCopy(profile?.referralCode || '')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? t('copied') : t('copy')}
              </button>
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-4">
            <p className="text-xs text-slate-500">{t('yourReferralLink')}</p>
            <div className="mt-1 flex items-center justify-between gap-2">
              <span className="text-xs font-mono-num text-slate-700 dark:text-slate-300 truncate">
                {inviteLink}
              </span>
              <button
                type="button"
                onClick={() => void handleCopy(inviteLink)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold shrink-0"
              >
                <Copy className="w-3.5 h-3.5" />
                {t('copy')}
              </button>
            </div>
            {!app.customReferralUrl && (
              <p className="mt-1.5 text-[11px] text-emerald-700 dark:text-emerald-400 truncate">
                Auto-configured for {getAutoHostedBaseUrl() || 'this site'}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <a
            href={whatsappShareUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#25D366] text-white px-4 py-2.5 text-xs font-bold min-h-[42px]"
          >
            Share on WhatsApp
          </a>
          <a
            href={facebookShareUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1877F2] text-white px-4 py-2.5 text-xs font-bold min-h-[42px]"
          >
            Share on Facebook
          </a>
          <button
            type="button"
            onClick={() => void handleNativeShare()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-4 py-2.5 text-xs font-bold min-h-[42px]"
          >
            <Share2 className="w-3.5 h-3.5" />
            {t('share')}
          </button>
        </div>
      </div>

      {/* Apply Referral Code (if not already referred) */}
      {!profile?.referredBy ? (
        <form
          onSubmit={handleApplyCode}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col sm:flex-row sm:items-center gap-3"
        >
          <div className="flex-1">
            <label className="block text-xs font-semibold text-slate-500 mb-1">
              {t('haveReferralCode')}
            </label>
            <input
              type="text"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
              placeholder="Enter friend's referral code"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm font-mono-num uppercase"
            />
          </div>
          <button
            type="submit"
            disabled={applying || !codeInput.trim()}
            className="sm:mt-5 rounded-xl bg-[#003893] text-white px-5 py-2.5 text-sm font-semibold min-h-[42px] disabled:opacity-50"
          >
            {applying ? t('loading') : t('applyCode')}
          </button>
        </form>
      ) : (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-3.5 text-xs text-slate-600 dark:text-slate-400">
          Referred by code: <strong className="font-mono-num text-slate-900 dark:text-white">{profile.referredByCode}</strong>
        </div>
      )}

      {/* Real Stats */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">{t('totalReferred')}</p>
          <p className="mt-1 text-2xl font-extrabold font-mono-num">{referrals.length}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">{t('commissionEarned')}</p>
          <p className="mt-1 text-2xl font-extrabold font-mono-num text-emerald-600 dark:text-emerald-400">
            {formatCoins(Math.max(totalCommission, profile?.referralEarningsCoins || 0))} coins
          </p>
        </div>
      </div>

      {/* Referred Friends List */}
      <div className="space-y-3">
        <h2 className="text-base font-bold text-slate-900 dark:text-white">
          {t('referredUsersList')}
        </h2>
        {referrals.length === 0 ? (
          <EmptyState
            title="No referrals yet"
            description="Share your referral link with friends in Nepal. Every time they withdraw to eSewa, you earn 10% for life."
          />
        ) : (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
            {referrals.map((r) => (
              <div key={r.id} className="p-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {r.referredUserName}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Joined {formatTimestamp(r.createdAt)}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-mono-num text-sm font-bold text-emerald-600 dark:text-emerald-400">
                    +{formatCoins(r.totalCommissionCoins)} coins
                  </p>
                  <p className="text-[11px] text-slate-400">Commission earned</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
