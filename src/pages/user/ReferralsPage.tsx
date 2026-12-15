import React, { useEffect, useState } from 'react';
import { Check, Copy, Gift, Share2, Sparkles, TrendingUp, Users } from 'lucide-react';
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
import { ReferralIllustration, WhatsAppLogo } from '../../components/Illustrations';
import type { ReferralRecord } from '../../types/models';

export const ReferralsPage: React.FC = () => {
  const { profile, pendingRefCode, clearPendingRefCode } = useAuth();
  const { t, lang } = useI18n();
  const { app, economy } = useSettings();
  const { showToast } = useToast();

  const [referrals, setReferrals] = useState<ReferralRecord[]>([]);
  const [copied, setCopied] = useState(false);
  const [codeInput, setCodeInput] = useState(() => pendingRefCode || '');
  const [applying, setApplying] = useState(false);

  const joinBonus = Number(economy.referralJoinBonusCoins ?? 200);
  const commissionPct = Number(economy.referralCommissionPercent ?? 5);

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
    const shareText = `Join ${app.appName || 'Np Task'} using my code ${profile?.referralCode} to get +${joinBonus} Coins immediately & withdraw NPR to eSewa! ${inviteLink}`;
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
      const res = await applyReferralCode(profile, codeInput);
      clearPendingRefCode();
      showToast(
        lang === 'ne'
          ? `रेफरल कोड लागू भयो! तपाईंको वालेटमा तुरुन्तै +${res.bonusCoins} सिक्का थपियो।`
          : `Referral linked! +${res.bonusCoins} Coins credited to your wallet immediately!`,
        'success'
      );
      setCodeInput('');
    } catch (err: unknown) {
      showToast(formatUserFacingError(err, 'Failed to apply code.'), 'error');
    } finally {
      setApplying(false);
    }
  };

  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(
    `Join ${app.appName || 'Np Task'} using my link & get +${joinBonus} Coins immediately! Withdraw via eSewa: ${inviteLink}`
  )}`;
  const facebookShareUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(inviteLink)}`;

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Hero Banner */}
      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs space-y-5">
        <div className="flex items-start gap-4">
          <ReferralIllustration className="w-14 h-14 shrink-0" />
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white leading-tight">
              {t('referralTitle')}
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {lang === 'ne'
                ? `तपाईंको लिङ्क वा कोडबाट जोडिने हरेक साथीले तुरुन्तै +${joinBonus} सिक्का पाउँछन्, र तपाईंले हरेक साथीबाट आजीवन ${commissionPct}% कमिसन पाइरहनुहुन्छ।`
                : `Every subscriber or friend joining with your code gets +${joinBonus} Coins immediately, and you earn ${commissionPct}% lifetime commission on their withdrawals.`}
            </p>
          </div>
        </div>

        {/* Clean 3-Step Creator & Friend Flow */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <div className="rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 p-3.5 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#003893] dark:text-blue-400 flex items-center justify-center shrink-0">
              <Users className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Step 1</p>
              <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                {lang === 'ne' ? 'लिङ्क वा कोड सेयर' : 'Share Link or Code'}
              </p>
            </div>
          </div>

          <div className="rounded-2xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200/80 dark:border-amber-800/60 p-3.5 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-900/50 text-[#FF7A00] flex items-center justify-center shrink-0">
              <Gift className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                Friend Bonus
              </p>
              <p className="font-mono-num text-xs font-extrabold text-slate-900 dark:text-white truncate">
                +{formatCoins(joinBonus)} {lang === 'ne' ? 'सिक्का तुरुन्तै' : 'Coins Instant'}
              </p>
            </div>
          </div>

          <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/80 dark:border-emerald-800/60 p-3.5 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-900/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                Your Reward
              </p>
              <p className="font-mono-num text-xs font-extrabold text-slate-900 dark:text-white truncate">
                {commissionPct}% {lang === 'ne' ? 'आजीवन कमिसन' : 'Lifetime Forever'}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Code & Share Card */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-4">
            <p className="text-xs font-medium text-slate-500">{t('yourReferralCode')}</p>
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <span className="text-xl font-extrabold font-mono-num tracking-wider text-[#003893] dark:text-blue-400">
                {profile?.referralCode || '—'}
              </span>
              <button
                type="button"
                onClick={() => void handleCopy(profile?.referralCode || '')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? t('copied') : t('copy')}
              </button>
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-4">
            <p className="text-xs font-medium text-slate-500">{t('yourReferralLink')}</p>
            <div className="mt-1.5 flex items-center justify-between gap-2">
              <span className="text-xs font-mono-num text-slate-700 dark:text-slate-300 truncate">
                {inviteLink}
              </span>
              <button
                type="button"
                onClick={() => void handleCopy(inviteLink)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold shrink-0 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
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
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#25D366] hover:bg-emerald-600 text-white px-4 py-2.5 text-xs font-bold min-h-[42px] transition"
          >
            <WhatsAppLogo variant="glyph" className="w-4 h-4 shrink-0" />
            Share on WhatsApp
          </a>
          <a
            href={facebookShareUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1877F2] hover:bg-blue-700 text-white px-4 py-2.5 text-xs font-bold min-h-[42px] transition"
          >
            Share on Facebook
          </a>
          <button
            type="button"
            onClick={() => void handleNativeShare()}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-4 py-2.5 text-xs font-bold min-h-[42px] cursor-pointer"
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
          className="rounded-2xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/40 dark:bg-amber-950/20 p-5 flex flex-col sm:flex-row sm:items-end gap-3 shadow-xs"
        >
          <div className="flex-1">
            <label className="flex items-center justify-between gap-2 text-xs font-extrabold text-slate-700 dark:text-slate-200 mb-1.5">
              <span>{t('haveReferralCode')}</span>
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-mono-num">
                <Sparkles className="w-3.5 h-3.5" />
                +{formatCoins(joinBonus)} {t('coins')}
              </span>
            </label>
            <input
              type="text"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
              placeholder={
                lang === 'ne'
                  ? `कोड हाल्नुहोस् र +${joinBonus} सिक्का पाउनुहोस्`
                  : `Enter referral code to claim +${joinBonus} Coins`
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono-num uppercase"
            />
          </div>
          <button
            type="submit"
            disabled={applying || !codeInput.trim()}
            className="rounded-xl bg-gradient-to-r from-[#FF7A00] to-[#F97316] text-white px-5 py-2.5 text-sm font-extrabold min-h-[44px] disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            {applying ? t('loading') : t('applyCode')}
          </button>
        </form>
      ) : (
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/40 dark:bg-emerald-950/20 px-5 py-3.5 text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center justify-between gap-2 flex-wrap">
          <span>
            {lang === 'ne' ? 'जोडिएको रेफरल कोड:' : 'Joined using referral code:'}{' '}
            <strong className="font-mono-num text-slate-900 dark:text-white">
              {profile.referredByCode}
            </strong>
          </span>
          <span className="font-mono-num font-bold text-emerald-700 dark:text-emerald-400">
            +{formatCoins(joinBonus)} Coins Bonus
          </span>
        </div>
      )}

      {/* Real Stats */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs">
          <p className="text-xs text-slate-500">{t('totalReferred')}</p>
          <p className="mt-1 text-2xl font-extrabold font-mono-num text-slate-900 dark:text-white">
            {referrals.length}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xs">
          <p className="text-xs text-slate-500">{t('commissionEarned')}</p>
          <p className="mt-1 text-2xl font-extrabold font-mono-num text-emerald-600 dark:text-emerald-400">
            {formatCoins(Math.max(totalCommission, profile?.referralEarningsCoins || 0))} coins
          </p>
        </div>
      </div>

      {/* Referred Friends List */}
      <div className="space-y-3">
        <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
          {t('referredUsersList')}
        </h2>
        {referrals.length === 0 ? (
          <EmptyState
            title={lang === 'ne' ? 'अहिलेसम्म कोही रेफर भएको छैन' : 'No referrals yet'}
            description={
              lang === 'ne'
                ? `तपाईंको रेफरल लिङ्क सेयर गर्नुहोस्। लिङ्कबाट जोडिनेले तुरुन्तै +${joinBonus} सिक्का पाउँछन् र तपाईंले आजीवन ${commissionPct}% कमिसन पाइरहनुहुन्छ।`
                : `Share your invite link or code. Subscribers who join receive +${joinBonus} Coins immediately, and you earn ${commissionPct}% lifetime commission on every withdrawal.`
            }
          />
        ) : (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800 shadow-xs">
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
                  <p className="text-[11px] text-slate-400">{commissionPct}% lifetime earned</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
