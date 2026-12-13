import React, { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Clock,
  Coins,
  Info,
  Pause,
  Play,
  PlusCircle,
  QrCode,
  Rocket,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { DEFAULT_PROMOTION_PACKAGES } from '../../config/constants';
import { useAuth } from '../../contexts/AuthContext';
import { useI18n } from '../../contexts/I18nContext';
import { useSettings } from '../../contexts/SettingsContext';
import { useToast } from '../../contexts/ToastContext';
import { db } from '../../lib/firebase';
import type { ImgBBUploadResult } from '../../lib/imgbb';
import {
  formatCoins,
  formatRemainingTime,
  formatRs,
  formatTimestamp,
  isSafeHttpUrl,
  scrollPageToTop,
} from '../../lib/utils';
import {
  createUserTaskWithCoins,
  createUserTaskWithEsewa,
  createUserTaskWithPromoteWallet,
  deleteUserTaskDoc,
} from '../../services/firestoreService';
import { PaymentReceiverCard } from '../../components/PaymentReceiverCard';
import { ProofUploadBox } from '../../components/ProofUploadBox';
import type { TaskCategory, UserTask } from '../../types/models';

type PromotePayMethod = 'promote_wallet' | 'coins' | 'direct';

export const CreateTaskPage: React.FC = () => {
  const { profile } = useAuth();
  const { t, lang } = useI18n();
  const { economy } = useSettings();
  const { showToast } = useToast();

  const packages = useMemo(
    () =>
      economy.promotionPackages?.length
        ? economy.promotionPackages
        : DEFAULT_PROMOTION_PACKAGES,
    [economy.promotionPackages]
  );

  const [selectedPkgId, setSelectedPkgId] = useState<string>(packages[0]?.id || 'boost_24h');
  const selectedPkg =
    packages.find((p) => p.id === selectedPkgId) || packages[0] || DEFAULT_PROMOTION_PACKAGES[0];

  const [payMethod, setPayMethod] = useState<PromotePayMethod>('promote_wallet');
  const [directGateway, setDirectGateway] = useState<'esewa' | 'khalti'>('esewa');
  const [directTxnId, setDirectTxnId] = useState('');
  const [directProof, setDirectProof] = useState<ImgBBUploadResult | null>(null);

  const [title, setTitle] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [category, setCategory] = useState<TaskCategory>('follow');
  const [instructions, setInstructions] = useState('');
  const [rewardCoins, setRewardCoins] = useState(
    Math.max(1, economy.minUserTaskRewardCoins || 10)
  );
  const [submitting, setSubmitting] = useState(false);

  const [myTasks, setMyTasks] = useState<UserTask[]>([]);

  useLayoutEffect(() => {
    scrollPageToTop();
    const raf = window.requestAnimationFrame(() => scrollPageToTop());
    return () => window.cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    if (!profile?.uid) return;
    const q = query(
      collection(db, 'userTasks'),
      where('creatorId', '==', profile.uid),
      orderBy('createdAt', 'desc')
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const now = Date.now();
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<UserTask, 'id'>) }));
        list.forEach((item) => {
          if (item.expiresAtMs && item.expiresAtMs > 0 && item.expiresAtMs <= now) {
            void deleteUserTaskDoc({ taskId: item.id }).catch(() => {});
          }
        });
        setMyTasks(list);
      },
      () => setMyTasks([])
    );
    return () => unsub();
  }, [profile?.uid]);

  const maxCompletions = Math.max(1, selectedPkg.maxClaims || 25);
  const packageCoins = Math.max(1, Math.round(selectedPkg.priceCoins || 10));
  const packageRs = Math.max(1, Number(selectedPkg.priceRs || 10));
  const coinBalance = Number(profile?.coinBalance || 0);
  const promoteBalanceRs = Number(profile?.promoteBalanceRs || 0);

  const insufficientWallet = payMethod === 'promote_wallet' && promoteBalanceRs < packageRs;
  const insufficientCoins = payMethod === 'coins' && coinBalance < packageCoins;
  const incompleteDirect =
    payMethod === 'direct' && (!directTxnId.trim() || directTxnId.trim().length < 2 || !directProof?.url);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (!isSafeHttpUrl(targetUrl)) {
      showToast('Enter a valid https:// link.', 'error');
      return;
    }

    if (payMethod === 'promote_wallet') {
      if (promoteBalanceRs < packageRs) {
        showToast(
          lang === 'ne'
            ? `प्रमोट वालेटमा पैसा अपुग भयो (${formatRs(packageRs)} चाहिन्छ)। पहिले पैसा डिपोजिट गर्नुहोस्।`
            : `Insufficient Promote Wallet balance. Need ${formatRs(packageRs)} — please deposit funds first.`,
          'error'
        );
        return;
      }

      setSubmitting(true);
      try {
        await createUserTaskWithPromoteWallet({
          user: profile,
          title,
          instructions,
          targetUrl,
          category,
          rewardCoins: Math.max(1, Math.round(rewardCoins)),
          maxCompletions,
          packageId: selectedPkg.id,
          durationHours: selectedPkg.durationHours,
          priceRs: packageRs,
        });
        setTitle('');
        setTargetUrl('');
        setInstructions('');
        showToast(
          lang === 'ne'
            ? `तपाईंको कार्य (${formatRs(packageRs)}) तुरुन्तै ${selectedPkg.durationHours} घण्टाको लागि लाइभ भयो!`
            : `Task published instantly via Promote Wallet (${formatRs(packageRs)}) for ${selectedPkg.durationHours}h!`,
          'success'
        );
      } catch (err: any) {
        showToast(err?.message || 'Could not publish task.', 'error');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (payMethod === 'coins') {
      if (coinBalance < packageCoins) {
        showToast(
          lang === 'ne'
            ? `सिक्का अपुग भयो (${formatCoins(packageCoins)} सिक्का चाहिन्छ)।`
            : `Insufficient coins. Need ${formatCoins(packageCoins)} coins.`,
          'error'
        );
        return;
      }

      setSubmitting(true);
      try {
        await createUserTaskWithCoins({
          user: profile,
          title,
          instructions,
          targetUrl,
          category,
          rewardCoins: Math.max(1, Math.round(rewardCoins)),
          maxCompletions,
          economy,
          packageId: selectedPkg.id,
          durationHours: selectedPkg.durationHours,
          planCoinsOverride: packageCoins,
        });
        setTitle('');
        setTargetUrl('');
        setInstructions('');
        showToast(
          lang === 'ne'
            ? `कार्य पठाइयो (${packageCoins} सिक्का)! एडमिनले स्वीकृत गरेपछि ${selectedPkg.durationHours} घण्टा लाइभ हुन्छ।`
            : `Task submitted (${packageCoins} coins)! It will go live for ${selectedPkg.durationHours}h once Admin approves it.`,
          'success'
        );
      } catch (err: any) {
        showToast(err?.message || 'Could not submit task.', 'error');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    // Direct eSewa / Khalti payment
    if (!directTxnId.trim() || directTxnId.trim().length < 2) {
      showToast('Enter a valid Transaction / Reference ID.', 'error');
      return;
    }
    if (!directProof?.url) {
      showToast('Please upload the payment screenshot proof.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      await createUserTaskWithEsewa({
        user: profile,
        title,
        instructions,
        targetUrl,
        category,
        rewardCoins: Math.max(1, Math.round(rewardCoins)),
        maxCompletions,
        amountRs: packageRs,
        paymentMethod: directGateway,
        transactionId: directTxnId.trim(),
        screenshotUrl: directProof.url,
        thumbUrl: directProof.thumbUrl,
        deleteUrl: directProof.deleteUrl,
        packageId: selectedPkg.id,
        durationHours: selectedPkg.durationHours,
      });
      setTitle('');
      setTargetUrl('');
      setInstructions('');
      setDirectTxnId('');
      setDirectProof(null);
      showToast(
        lang === 'ne'
          ? `भुक्तानी र कार्य पठाइयो (${formatRs(packageRs)})! एडमिन जाँच पछि ${selectedPkg.durationHours} घण्टा लाइभ हुन्छ।`
          : `Payment proof & task submitted (${formatRs(packageRs)})! Live for ${selectedPkg.durationHours}h once verified.`,
        'success'
      );
    } catch (err: any) {
      showToast(err?.message || 'Could not submit task payment.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (task: UserTask, nextStatus: 'active' | 'paused' | 'cancelled') => {
    try {
      await updateDoc(doc(db, 'userTasks', task.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      showToast(
        nextStatus === 'cancelled'
          ? 'Task cancelled. Admin will review unused coin escrow.'
          : `Task ${nextStatus}.`,
        'info'
      );
    } catch (err: any) {
      showToast(err?.message || 'Failed to update task.', 'error');
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="flex flex-col gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            {t('navCreateTask')}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {lang === 'ne'
              ? 'प्रमोट वालेट (तुरुन्त लाइभ), कमाएको सिक्का वा सिधै eSewa / Khalti बाट आफ्नो लिङ्क प्रमोट गर्नुहोस्।'
              : 'Promote your task instantly with Deposit Wallet, Earned Coins, or Direct eSewa / Khalti QR.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3.5 py-2 text-xs font-extrabold text-emerald-800 dark:text-emerald-300 font-mono-num">
            <Rocket className="w-4 h-4 text-emerald-600" />
            Promote Wallet: {formatRs(promoteBalanceRs)}
            <Link
              to="/wallet?tab=deposit"
              className="ml-1 inline-flex items-center gap-1 rounded-lg bg-emerald-600 text-white px-2.5 py-1 text-[11px] font-extrabold hover:bg-emerald-700"
            >
              <PlusCircle className="w-3 h-3" />
              Deposit
            </Link>
          </div>

          <div className="inline-flex items-center gap-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-3.5 py-2 text-xs font-bold text-amber-800 dark:text-amber-300 font-mono-num">
            <Coins className="w-4 h-4 text-[#F5B301]" />
            {formatCoins(coinBalance)} {t('coins')}
          </div>
        </div>
      </div>

      <div className="rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 px-4 py-3 flex items-start gap-2.5 text-xs text-blue-900 dark:text-blue-200">
        <Info className="w-4 h-4 shrink-0 mt-0.5" />
        <span>
          {lang === 'ne'
            ? 'डिपोजिट वालेटमा पैसा छ भने तपाईंको कार्य तुरुन्तै लाइभ हुन्छ। सिक्का वा सिधै QR बाट पठाउँदा एडमिन स्वीकृति पछि लाइभ हुन्छ।'
            : 'Paying from your Promote Deposit Wallet activates your campaign immediately. Coin or Direct QR orders go live after quick Admin approval.'}
        </span>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5"
      >
        {/* 1. Package Picker */}
        <div>
          <label className="block text-sm font-bold text-slate-900 dark:text-white mb-2.5">
            {lang === 'ne' ? '१. प्रमोट प्याकेज छान्नुहोस्' : '1. Choose Promotion Package'}
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {packages.map((pkg) => {
              const active = selectedPkg.id === pkg.id;
              return (
                <button
                  key={pkg.id}
                  type="button"
                  onClick={() => setSelectedPkgId(pkg.id)}
                  className={`text-left rounded-2xl border p-4 transition cursor-pointer ${
                    active
                      ? 'border-[#003893] bg-blue-50/70 dark:bg-blue-950/30 ring-1 ring-[#003893]'
                      : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#003893] dark:text-blue-400">
                      <Clock className="w-3.5 h-3.5" />
                      {pkg.durationHours}h
                    </span>
                    <span className="text-xs font-mono-num text-slate-500 dark:text-slate-400">
                      Up to {pkg.maxClaims} claims
                    </span>
                  </div>
                  <p className="mt-1.5 text-base font-extrabold text-slate-900 dark:text-white">
                    {lang === 'ne' ? pkg.labelNe : pkg.labelEn}
                  </p>
                  <div className="mt-1.5 flex items-center gap-2.5 text-xs font-mono-num font-extrabold">
                    <span className="text-emerald-600 dark:text-emerald-400">
                      {formatRs(pkg.priceRs)}
                    </span>
                    <span className="text-slate-400">or</span>
                    <span className="text-amber-600 dark:text-amber-400">
                      {formatCoins(pkg.priceCoins)} {t('coins')}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. Payment Method Selector */}
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <label className="block text-sm font-bold text-slate-900 dark:text-white">
            {lang === 'ne' ? '२. भुक्तानी माध्यम छान्नुहोस्' : '2. Choose Payment Method'}
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => setPayMethod('promote_wallet')}
              className={`rounded-2xl border p-3.5 text-left transition cursor-pointer ${
                payMethod === 'promote_wallet'
                  ? 'border-2 border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/25'
                  : 'border-slate-200 dark:border-slate-700 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-700 dark:text-emerald-400">
                <Rocket className="w-4 h-4" />
                Promote Wallet
              </div>
              <p className="mt-1 text-sm font-extrabold font-mono-num text-slate-900 dark:text-white">
                {formatRs(packageRs)}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Instant Live</p>
            </button>

            <button
              type="button"
              onClick={() => setPayMethod('coins')}
              className={`rounded-2xl border p-3.5 text-left transition cursor-pointer ${
                payMethod === 'coins'
                  ? 'border-2 border-amber-500 bg-amber-50/50 dark:bg-amber-950/25'
                  : 'border-slate-200 dark:border-slate-700 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-700 dark:text-amber-400">
                <Coins className="w-4 h-4" />
                Earned Coins
              </div>
              <p className="mt-1 text-sm font-extrabold font-mono-num text-slate-900 dark:text-white">
                {formatCoins(packageCoins)} Coins
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Admin Approval</p>
            </button>

            <button
              type="button"
              onClick={() => setPayMethod('direct')}
              className={`rounded-2xl border p-3.5 text-left transition cursor-pointer ${
                payMethod === 'direct'
                  ? 'border-2 border-[#003893] bg-blue-50/50 dark:bg-blue-950/25'
                  : 'border-slate-200 dark:border-slate-700 hover:border-slate-300'
              }`}
            >
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#003893] dark:text-blue-400">
                <QrCode className="w-4 h-4" />
                Direct eSewa / Khalti
              </div>
              <p className="mt-1 text-sm font-extrabold font-mono-num text-slate-900 dark:text-white">
                {formatRs(packageRs)}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">Pay via QR Proof</p>
            </button>
          </div>
        </div>

        {/* Direct eSewa / Khalti QR Section when payMethod === 'direct' */}
        {payMethod === 'direct' && (
          <div className="space-y-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4">
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setDirectGateway('esewa')}
                className={`rounded-xl py-2.5 px-3 text-xs font-extrabold transition cursor-pointer ${
                  directGateway === 'esewa'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                Pay with eSewa QR
              </button>
              <button
                type="button"
                onClick={() => setDirectGateway('khalti')}
                className={`rounded-xl py-2.5 px-3 text-xs font-extrabold transition cursor-pointer ${
                  directGateway === 'khalti'
                    ? 'bg-[#5C2D91] text-white shadow-xs'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                Pay with Khalti QR
              </button>
            </div>

            <PaymentReceiverCard method={directGateway} />

            <div>
              <label className="block text-xs font-bold mb-1">
                {directGateway === 'khalti' ? 'Khalti' : 'eSewa'} Transaction / Reference ID
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={directTxnId}
                onChange={(e) => setDirectTxnId(e.target.value)}
                placeholder="Enter payment reference code"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm font-mono-num"
              />
            </div>

            <ProofUploadBox
              label={`Upload ${directGateway === 'khalti' ? 'Khalti' : 'eSewa'} Payment Screenshot`}
              value={directProof}
              onChange={setDirectProof}
            />
          </div>
        )}

        {/* 3. Task Details */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="sm:col-span-2">
            <label className="block text-sm font-semibold mb-1.5">Task Title</label>
            <input
              type="text"
              required
              minLength={4}
              maxLength={140}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Follow my TikTok or Subscribe YouTube"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-sm font-semibold mb-1.5">Target Link (URL)</label>
            <input
              type="url"
              required
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              placeholder="https://..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold mb-1.5">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as TaskCategory)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm"
            >
              <option value="follow">Follow</option>
              <option value="like">Like</option>
              <option value="subscribe">Subscribe</option>
              <option value="install">Install</option>
              <option value="share">Share</option>
              <option value="other">Other</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-semibold mb-1.5">Reward per User (Coins)</label>
            <input
              type="number"
              required
              min={1}
              max={1000}
              value={rewardCoins}
              onChange={(e) => setRewardCoins(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm font-mono-num"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-sm font-semibold mb-1.5">Instructions for Users</label>
            <textarea
              required
              rows={3}
              maxLength={1500}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Explain clearly what action the user must perform and what screenshot to upload."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm"
            />
          </div>
        </div>

        {/* Summary & Insufficient Balance Prompt */}
        <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-4 space-y-2 text-sm">
          <div className="flex justify-between">
            <span className="text-slate-600 dark:text-slate-400">Package Duration</span>
            <span className="font-mono-num font-bold">{selectedPkg.durationHours} Hours</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-600 dark:text-slate-400">Max Claims</span>
            <span className="font-mono-num font-bold">{maxCompletions} Users</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-600 dark:text-slate-400">Total Cost</span>
            <span className="font-mono-num font-bold text-[#DC143C]">
              {payMethod === 'coins' ? `${formatCoins(packageCoins)} Coins` : formatRs(packageRs)}
            </span>
          </div>

          {insufficientWallet && (
            <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-rose-600 dark:text-rose-400">
              <span>
                Your Promote Wallet has {formatRs(promoteBalanceRs)} (need {formatRs(packageRs)}).
              </span>
              <Link
                to="/wallet?tab=deposit"
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 text-white px-3 py-1.5 font-extrabold hover:bg-emerald-700 shrink-0"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                Deposit Money Now
              </Link>
            </div>
          )}

          {insufficientCoins && (
            <p className="text-xs text-rose-600 dark:text-rose-400 pt-1">
              You currently have {formatCoins(coinBalance)} coins. Complete tasks or Watch Ads to earn more.
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={submitting || insufficientWallet || insufficientCoins || incompleteDirect}
          className={`w-full rounded-xl text-white py-3.5 px-5 text-sm font-bold transition min-h-[48px] disabled:opacity-50 cursor-pointer ${
            payMethod === 'promote_wallet'
              ? 'bg-emerald-600 hover:bg-emerald-700'
              : 'bg-[#003893] hover:bg-[#002c75]'
          }`}
        >
          {submitting
            ? t('loading')
            : payMethod === 'promote_wallet'
            ? lang === 'ne'
              ? `${formatRs(packageRs)} मा तुरुन्तै लाइभ गर्नुहोस् (Promote Wallet)`
              : `Publish Live Immediately (${formatRs(packageRs)} from Wallet)`
            : payMethod === 'coins'
            ? lang === 'ne'
              ? `${packageCoins} सिक्कामा कार्य पठाउनुहोस् (Admin Approval)`
              : `Submit Task for Admin Approval (${packageCoins} Coins)`
            : lang === 'ne'
            ? `${formatRs(packageRs)} QR प्रमाणसहित कार्य पठाउनुहोस्`
            : `Submit Task & ${directGateway === 'khalti' ? 'Khalti' : 'eSewa'} Proof (${formatRs(packageRs)})`}
        </button>
      </form>

      {/* User's Submitted Tasks Status */}
      {myTasks.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
            {lang === 'ne' ? 'तपाईंले पठाउनुभएका कार्यहरू' : 'Your Submitted Tasks'}
          </h2>
          <div className="space-y-3">
            {myTasks.map((item) => {
              const pct =
                item.maxCompletions > 0
                  ? Math.min(100, Math.round((item.completedCount / item.maxCompletions) * 100))
                  : 0;
              const timeLeft = formatRemainingTime(item.expiresAtMs, lang);
              const isExpired = Boolean(item.expiresAtMs && item.expiresAtMs <= Date.now());
              return (
                <div
                  key={item.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center flex-wrap gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="capitalize font-bold text-slate-800 dark:text-slate-200">
                          {isExpired
                            ? 'Expired'
                            : item.status === 'pending'
                            ? 'Pending Admin Approval'
                            : item.status}
                        </span>
                        {timeLeft && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-num font-semibold text-amber-600 dark:text-amber-300">
                              {timeLeft}
                            </span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span>{formatTimestamp(item.createdAt)}</span>
                      </div>
                      <h3 className="mt-1 text-base font-bold text-slate-900 dark:text-white truncate">
                        {item.title}
                      </h3>
                    </div>
                    <span className="font-mono-num text-xs sm:text-sm font-bold text-amber-600 dark:text-amber-400 shrink-0">
                      {formatCoins(item.rewardCoins)}/task
                    </span>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400 mb-1">
                      <span>Completions</span>
                      <span className="font-mono-num">
                        {item.completedCount} / {item.maxCompletions} ({pct}%)
                      </span>
                    </div>
                    <progress
                      value={pct}
                      max={100}
                      className="block w-full h-2 rounded-full overflow-hidden appearance-none bg-slate-100 dark:bg-slate-800 [&::-webkit-progress-bar]:bg-slate-100 dark:[&::-webkit-progress-bar]:bg-slate-800 [&::-webkit-progress-value]:bg-[#003893] dark:[&::-webkit-progress-value]:bg-blue-500"
                    />
                  </div>

                  {item.rejectionReason && (
                    <p className="rounded-lg bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
                      Admin note: {item.rejectionReason}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2 pt-1">
                    {!isExpired && (item.status === 'active' || item.status === 'paused') && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            void handleStatusChange(item, item.status === 'active' ? 'paused' : 'active')
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold min-h-[36px]"
                        >
                          {item.status === 'active' ? (
                            <>
                              <Pause className="w-3.5 h-3.5" /> Pause
                            </>
                          ) : (
                            <>
                              <Play className="w-3.5 h-3.5" /> Resume
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleStatusChange(item, 'cancelled')}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-900 px-3 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 min-h-[36px]"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Cancel Task
                        </button>
                      </>
                    )}
                    {isExpired && (
                      <button
                        type="button"
                        onClick={() => void deleteUserTaskDoc({ taskId: item.id })}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-900 px-3 py-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 min-h-[36px]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {t('delete')}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
