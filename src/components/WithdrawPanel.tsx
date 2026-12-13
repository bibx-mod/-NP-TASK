import React, { useEffect, useLayoutEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  CreditCard,
  History,
  Inbox,
  Phone,
  PlusCircle,
  QrCode,
  Rocket,
  Send,
  Wallet,
} from 'lucide-react';
import { collection, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../contexts/I18nContext';
import { useSettings } from '../contexts/SettingsContext';
import { useToast } from '../contexts/ToastContext';
import { db } from '../lib/firebase';
import type { ImgBBUploadResult } from '../lib/imgbb';
import {
  coinsToRs,
  formatCoins,
  formatRs,
  formatTimestamp,
  formatUserFacingError,
  rsToCoins,
  scrollPageToTop,
} from '../lib/utils';
import { requestWithdrawal, submitStandalonePaymentProof } from '../services/firestoreService';
import { PaymentReceiverCard } from './PaymentReceiverCard';
import { ProofUploadBox } from './ProofUploadBox';
import type { LedgerEntry, LedgerType, PaymentProof, WithdrawalRequest } from '../types/models';

export type WalletPanelTab = 'request' | 'deposit' | 'history' | 'ledger';

interface WithdrawPanelProps {
  defaultTab?: WalletPanelTab;
  showLedgerTab?: boolean;
}

function getTsMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof (ts as any).toMillis === 'function') return (ts as any).toMillis();
  if (typeof (ts as any).seconds === 'number') return (ts as any).seconds * 1000;
  return 0;
}

export const WithdrawPanel: React.FC<WithdrawPanelProps> = ({
  defaultTab = 'request',
  showLedgerTab = false,
}) => {
  const { profile } = useAuth();
  const { t, lang } = useI18n();
  const { economy } = useSettings();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<WalletPanelTab>(defaultTab);
  const [payoutMethod, setPayoutMethod] = useState<'esewa' | 'khalti'>('esewa');
  const minCoins = rsToCoins(economy.minWithdrawRs, economy.coinsPerRupee);

  const [walletNumber, setWalletNumber] = useState(profile?.esewaNumber || '');
  const [walletName, setWalletName] = useState(profile?.esewaName || '');
  const [coinsInput, setCoinsInput] = useState<number>(minCoins);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Deposit / Promote Wallet state
  const presetTiers = economy.paymentTiersRs?.length ? economy.paymentTiersRs : [10, 20, 50, 100];
  const [depositMethod, setDepositMethod] = useState<'esewa' | 'khalti'>('esewa');
  const [depositAmountRs, setDepositAmountRs] = useState<number>(presetTiers[0] || 50);
  const [depositTxnId, setDepositTxnId] = useState('');
  const [depositNote, setDepositNote] = useState('');
  const [depositProof, setDepositProof] = useState<ImgBBUploadResult | null>(null);
  const [depositSubmitting, setDepositSubmitting] = useState(false);

  const [history, setHistory] = useState<WithdrawalRequest[]>([]);
  const [depositHistory, setDepositHistory] = useState<PaymentProof[]>([]);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [typeFilter, setTypeFilter] = useState<'all' | LedgerType>('all');

  useEffect(() => {
    setActiveTab(defaultTab);
  }, [defaultTab]);

  useLayoutEffect(() => {
    scrollPageToTop();
    const raf = window.requestAnimationFrame(() => scrollPageToTop());
    return () => window.cancelAnimationFrame(raf);
  }, [defaultTab]);

  const handleSelectTab = (tab: WalletPanelTab) => {
    setActiveTab(tab);
    scrollPageToTop();
  };

  useEffect(() => {
    if (profile?.esewaNumber && !walletNumber) setWalletNumber(profile.esewaNumber);
    if (profile?.esewaName && !walletName) setWalletName(profile.esewaName);
  }, [profile?.esewaNumber, profile?.esewaName, walletNumber, walletName]);

  useEffect(() => {
    if (!profile?.uid) return undefined;
    const wQ = query(
      collection(db, 'withdrawals'),
      where('userId', '==', profile.uid),
      orderBy('createdAt', 'desc')
    );
    const unsubW = onSnapshot(wQ, (snap) => {
      setHistory(
        snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WithdrawalRequest, 'id'>) }))
      );
    });

    // Listen to user's deposits/payments (sorted client-side to avoid extra composite index requirements)
    const pQ = query(collection(db, 'payments'), where('userId', '==', profile.uid));
    const unsubP = onSnapshot(
      pQ,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<PaymentProof, 'id'>) }))
          .sort((a, b) => getTsMillis(b.createdAt) - getTsMillis(a.createdAt));
        setDepositHistory(list);
      },
      () => setDepositHistory([])
    );

    let unsubL = () => {};
    if (showLedgerTab) {
      const lQ = query(
        collection(db, 'ledger'),
        where('userId', '==', profile.uid),
        orderBy('createdAt', 'desc')
      );
      unsubL = onSnapshot(lQ, (snap) => {
        setLedger(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LedgerEntry, 'id'>) }))
        );
      });
    }

    return () => {
      unsubW();
      unsubP();
      unsubL();
    };
  }, [profile?.uid, showLedgerTab]);

  const available = Number(profile?.coinBalance || 0);
  const locked = Number(profile?.lockedCoins || 0);
  const balanceRs = coinsToRs(available, economy.coinsPerRupee);
  const promoteBalanceRs = Number(profile?.promoteBalanceRs || 0);

  const safeCoins = Math.max(0, Math.floor(Number(coinsInput) || 0));
  const feeCoins = Math.round(safeCoins * ((economy.withdrawalFeePercent || 0) / 100));
  const netCoins = Math.max(0, safeCoins - feeCoins);
  const netRs = coinsToRs(netCoins, economy.coinsPerRupee);
  const methodLabel = payoutMethod === 'khalti' ? 'Khalti' : 'eSewa';
  const depositMethodLabel = depositMethod === 'khalti' ? 'Khalti' : 'eSewa';

  const handleOpenConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!walletNumber.trim() || walletNumber.trim().length < 7) {
      showToast(`Enter a valid ${methodLabel} mobile ID or number.`, 'error');
      return;
    }
    if (!walletName.trim()) {
      showToast(`Enter the ${methodLabel} account holder name.`, 'error');
      return;
    }
    if (safeCoins < minCoins) {
      showToast(
        `Minimum withdrawal is ${formatCoins(minCoins)} coins (${formatRs(economy.minWithdrawRs)}).`,
        'error'
      );
      return;
    }
    if (safeCoins > available) {
      showToast('Amount exceeds your available coin balance.', 'error');
      return;
    }
    setConfirmOpen(true);
  };

  const handleConfirmWithdraw = async () => {
    if (!profile?.uid) return;
    setSubmitting(true);
    try {
      await requestWithdrawal({
        uid: profile.uid,
        payoutMethod,
        esewaNumber: walletNumber,
        esewaName: walletName,
        amountCoins: safeCoins,
        economy,
      });
      setConfirmOpen(false);
      showToast(`${methodLabel} withdrawal submitted! Coins locked until payout.`, 'success');
      setActiveTab('history');
    } catch (err: unknown) {
      showToast(formatUserFacingError(err, 'Could not submit withdrawal.', lang), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;

    const cleanAmount = Math.round(Number(depositAmountRs || 0) * 100) / 100;
    if (cleanAmount < 1 || cleanAmount > 1000000) {
      showToast(
        lang === 'ne' ? 'कृपया मान्य रकम (कम्तिमा Rs 1) छान्नुहोस्।' : 'Enter a valid amount (min Rs 1).',
        'error'
      );
      return;
    }
    if (!depositTxnId.trim() || depositTxnId.trim().length < 2) {
      showToast(
        lang === 'ne'
          ? `${depositMethodLabel} Transaction ID / Reference राख्नुहोस्।`
          : `Enter your ${depositMethodLabel} Transaction ID.`,
        'error'
      );
      return;
    }
    if (!depositProof?.url) {
      showToast(
        lang === 'ne'
          ? 'कृपया भुक्तानी गरेको स्क्रिनसट अपलोड गर्नुहोस्।'
          : 'Please upload your payment receipt screenshot.',
        'error'
      );
      return;
    }

    setDepositSubmitting(true);
    try {
      await submitStandalonePaymentProof({
        user: profile,
        amountRs: cleanAmount,
        paymentMethod: depositMethod,
        transactionId: depositTxnId.trim(),
        screenshotUrl: depositProof.url,
        thumbUrl: depositProof.thumbUrl,
        deleteUrl: depositProof.deleteUrl,
        note: depositNote.trim() || `Promote Wallet Deposit via ${depositMethodLabel}`,
      });
      setDepositTxnId('');
      setDepositNote('');
      setDepositProof(null);
      showToast(
        lang === 'ne'
          ? `Rs ${cleanAmount} डिपोजिट पठाइयो! एडमिनले जाँच गरेपछि प्रमोट वालेटमा थपिनेछ।`
          : `Rs ${cleanAmount} deposit submitted! Funds will appear in your Promote Wallet once Admin verifies.`,
        'success'
      );
    } catch (err: unknown) {
      showToast(formatUserFacingError(err, 'Could not submit deposit proof.', lang), 'error');
    } finally {
      setDepositSubmitting(false);
    }
  };

  const filteredLedger = ledger.filter((item) => typeFilter === 'all' || item.type === typeFilter);

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Dual Wallet Header Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* 1. Gold-bordered Available Earned Balance Card */}
        <section className="rounded-3xl border-2 border-amber-400/80 dark:border-amber-600/70 bg-white dark:bg-slate-900 p-5 sm:p-6 text-center shadow-xs flex flex-col justify-center">
          <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
            AVAILABLE EARNED BALANCE
          </p>
          <p className="mt-1.5 text-3xl sm:text-4xl font-extrabold font-mono-num text-amber-700 dark:text-amber-300 tracking-tight">
            {formatCoins(available)}
          </p>
          <p className="mt-1 text-base font-extrabold font-mono-num text-emerald-600 dark:text-emerald-400">
            {balanceRs.toFixed(2)} Rs
          </p>
          {locked > 0 && (
            <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
              Locked in pending withdraw: {formatCoins(locked)}
            </p>
          )}
        </section>

        {/* 2. Promote / Deposit Wallet Card */}
        <section className="rounded-3xl border-2 border-emerald-400/80 dark:border-emerald-700/70 bg-gradient-to-br from-emerald-50/60 via-white to-white dark:from-emerald-950/30 dark:via-slate-900 dark:to-slate-900 p-5 sm:p-6 flex flex-col justify-between shadow-xs">
          <div className="text-center sm:text-left">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.12em] text-emerald-700 dark:text-emerald-400">
              <Rocket className="w-3.5 h-3.5" />
              PROMOTE / DEPOSIT WALLET
            </div>
            <p className="mt-1.5 text-3xl sm:text-4xl font-extrabold font-mono-num text-slate-900 dark:text-white tracking-tight">
              {formatRs(promoteBalanceRs)}
            </p>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              {lang === 'ne'
                ? 'तुरुन्तै कार्य/लिङ्क प्रमोट गर्न प्रयोग गर्नुहोस्'
                : 'Use directly to publish 24h / 48h promoted tasks'}
            </p>
          </div>

          <div className="mt-4 flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleSelectTab('deposit')}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-2 text-xs font-extrabold min-h-[40px] transition cursor-pointer"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              {lang === 'ne' ? 'पैसा हाल्नुहोस्' : 'Deposit Money'}
            </button>
            <Link
              to="/create-task"
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#003893] hover:bg-[#002c75] text-white px-3 py-2 text-xs font-extrabold min-h-[40px] transition"
            >
              <Rocket className="w-3.5 h-3.5" />
              {lang === 'ne' ? 'प्रमोट गर्नुहोस्' : 'Promote Task'}
            </Link>
          </div>
        </section>
      </div>

      {/* Segmented Switcher */}
      <div
        role="tablist"
        aria-label="Wallet and withdrawal tabs"
        className={`grid gap-1.5 p-1.5 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 ${
          showLedgerTab ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'
        }`}
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'request'}
          onClick={() => handleSelectTab('request')}
          className={`flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-3 text-xs sm:text-sm font-extrabold transition min-h-[46px] cursor-pointer ${
            activeTab === 'request'
              ? 'bg-white dark:bg-slate-800 text-[#FF7A00] dark:text-amber-400 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <Wallet className="w-4 h-4 shrink-0" />
          <span className="truncate">Withdraw</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'deposit'}
          onClick={() => handleSelectTab('deposit')}
          className={`flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-3 text-xs sm:text-sm font-extrabold transition min-h-[46px] cursor-pointer ${
            activeTab === 'deposit'
              ? 'bg-white dark:bg-slate-800 text-emerald-600 dark:text-emerald-400 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <PlusCircle className="w-4 h-4 shrink-0" />
          <span className="truncate">Deposit Money</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'history'}
          onClick={() => handleSelectTab('history')}
          className={`flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-3 text-xs sm:text-sm font-extrabold transition min-h-[46px] cursor-pointer ${
            activeTab === 'history'
              ? 'bg-white dark:bg-slate-800 text-[#FF7A00] dark:text-amber-400 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <History className="w-4 h-4 shrink-0" />
          <span className="truncate">Withdrawals</span>
        </button>

        {showLedgerTab && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'ledger'}
            onClick={() => handleSelectTab('ledger')}
            className={`flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-3 text-xs sm:text-sm font-extrabold transition min-h-[46px] cursor-pointer ${
              activeTab === 'ledger'
                ? 'bg-white dark:bg-slate-800 text-[#FF7A00] dark:text-amber-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <CreditCard className="w-4 h-4 shrink-0" />
            <span className="truncate">Coin Ledger</span>
          </button>
        )}
      </div>

      {/* Request Withdraw Tab */}
      {activeTab === 'request' && (
        <form
          onSubmit={handleOpenConfirm}
          className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5 shadow-xs"
        >
          <div className="space-y-2.5">
            <label className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
              <CreditCard className="w-4 h-4 text-[#F59E0B]" />
              Select Payment Method
            </label>

            <div className="grid grid-cols-2 gap-3">
              {/* eSewa Wallet Selector */}
              <button
                type="button"
                onClick={() => setPayoutMethod('esewa')}
                className={`rounded-2xl p-4 flex flex-col items-center justify-center gap-2 transition min-h-[92px] cursor-pointer ${
                  payoutMethod === 'esewa'
                    ? 'border-2 border-amber-400 bg-amber-50/40 dark:bg-amber-950/20 shadow-xs'
                    : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:border-slate-300'
                }`}
              >
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                  <span className="w-5 h-5 rounded-full bg-[#60BB46] text-white text-xs font-black flex items-center justify-center">
                    e
                  </span>
                  <span className="text-sm font-extrabold text-[#1E293B] dark:text-white">
                    eSewa
                  </span>
                </div>
                <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
                  eSewa Wallet
                </span>
              </button>

              {/* Khalti Wallet Selector */}
              <button
                type="button"
                onClick={() => setPayoutMethod('khalti')}
                className={`rounded-2xl p-4 flex flex-col items-center justify-center gap-2 transition min-h-[92px] cursor-pointer ${
                  payoutMethod === 'khalti'
                    ? 'border-2 border-amber-400 bg-amber-50/40 dark:bg-amber-950/20 shadow-xs'
                    : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:border-slate-300'
                }`}
              >
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                  <span className="w-5 h-5 rounded-md bg-[#5C2D91] text-white text-xs font-black flex items-center justify-center">
                    K
                  </span>
                  <span className="text-sm font-extrabold text-[#E11D48]">
                    khalti
                  </span>
                </div>
                <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
                  Khalti Wallet
                </span>
              </button>
            </div>
          </div>

          {/* Mobile ID & Account Holder Name */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="flex items-center gap-1.5 text-xs sm:text-sm font-extrabold text-slate-800 dark:text-slate-200 mb-1.5">
                <Phone className="w-4 h-4 text-[#F59E0B]" />
                {methodLabel} Mobile ID / Number
              </label>
              <input
                type="text"
                required
                value={walletNumber}
                onChange={(e) => setWalletNumber(e.target.value)}
                placeholder="98XXXXXXXX"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-3 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-[#FF7A00]"
              />
            </div>

            <div>
              <label className="block text-xs sm:text-sm font-extrabold text-slate-800 dark:text-slate-200 mb-1.5">
                {methodLabel} Account Holder Name
              </label>
              <input
                type="text"
                required
                value={walletName}
                onChange={(e) => setWalletName(e.target.value)}
                placeholder={`Full Name on ${methodLabel}`}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#FF7A00]"
              />
            </div>
          </div>

          {/* Coins Input + Live Receive Pill */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs sm:text-sm font-extrabold text-slate-800 dark:text-slate-200">
                Withdraw Coins (Min. {formatCoins(minCoins)} Coins)
              </label>
              <button
                type="button"
                onClick={() => setCoinsInput(available)}
                className="text-xs font-extrabold text-[#FF7A00] hover:underline"
              >
                Use Max
              </button>
            </div>
            <input
              type="number"
              required
              min={minCoins}
              step={100}
              value={coinsInput || ''}
              onChange={(e) => setCoinsInput(Math.max(0, Number(e.target.value)))}
              placeholder={`Minimum ${minCoins}`}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-3 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-[#FF7A00]"
            />
            <div className="inline-flex items-center rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 px-3.5 py-2 text-xs font-extrabold text-emerald-700 dark:text-emerald-300 font-mono-num">
              You will receive: {netRs.toFixed(2)} Rs
              {economy.withdrawalFeePercent > 0 ? ` (after ${economy.withdrawalFeePercent}% fee)` : ''}
            </div>
          </div>

          {/* Payout Time Info Notice */}
          <div className="rounded-2xl bg-amber-50/75 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-800/60 p-4 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
            <Clock className="w-4 h-4 text-[#FF7A00] shrink-0 mt-0.5" />
            <p>
              <strong>Payout Processing Time:</strong> Withdrawal funds are transferred to your{' '}
              {methodLabel} account within <strong>12 to 24 hours</strong> after verification.
            </p>
          </div>

          <button
            type="submit"
            disabled={available < minCoins}
            className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#FF7A00] to-[#F97316] hover:brightness-105 text-white py-3.5 px-5 text-sm font-extrabold shadow-md shadow-orange-500/20 transition min-h-[50px] disabled:opacity-50 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            Submit Withdraw
          </button>

          {available < minCoins && (
            <p className="text-xs text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>
                You need {formatCoins(minCoins - available)} more coins to reach the Rs{' '}
                {economy.minWithdrawRs} minimum.
              </span>
            </p>
          )}
        </form>
      )}

      {/* Deposit Money (Promote Wallet Top-Up) Tab */}
      {activeTab === 'deposit' && (
        <div className="space-y-5">
          <form
            onSubmit={handleSubmitDeposit}
            className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5 shadow-xs"
          >
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <QrCode className="w-5 h-5 text-emerald-600" />
                {lang === 'ne'
                  ? 'प्रमोट वालेटमा पैसा डिपोजिट गर्नुहोस्'
                  : 'Deposit Money to Promote Wallet'}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                {lang === 'ne'
                  ? 'तलको eSewa वा Khalti QR मा रकम पठाउनुहोस्, Transaction ID र स्क्रिनसट अपलोड गर्नुहोस्। एडमिनले जाँच गरेपछि ब्यालेन्स थपिन्छ।'
                  : 'Send NPR to the official Admin eSewa or Khalti QR below, then submit the Transaction ID and receipt screenshot. Once verified, you can instantly publish promoted tasks.'}
              </p>
            </div>

            {/* 1. Payment Method Selector (eSewa / Khalti) */}
            <div className="space-y-2.5">
              <label className="block text-xs sm:text-sm font-extrabold text-slate-800 dark:text-slate-200">
                1. {lang === 'ne' ? 'भुक्तानी माध्यम छान्नुहोस्' : 'Choose Deposit Gateway'}
              </label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setDepositMethod('esewa')}
                  className={`rounded-2xl p-4 flex flex-col items-center justify-center gap-2 transition min-h-[88px] cursor-pointer ${
                    depositMethod === 'esewa'
                      ? 'border-2 border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/25 shadow-xs'
                      : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:border-slate-300'
                  }`}
                >
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                    <span className="w-5 h-5 rounded-full bg-[#60BB46] text-white text-xs font-black flex items-center justify-center">
                      e
                    </span>
                    <span className="text-sm font-extrabold text-[#1E293B] dark:text-white">
                      eSewa
                    </span>
                  </div>
                  <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
                    Deposit via eSewa
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setDepositMethod('khalti')}
                  className={`rounded-2xl p-4 flex flex-col items-center justify-center gap-2 transition min-h-[88px] cursor-pointer ${
                    depositMethod === 'khalti'
                      ? 'border-2 border-purple-500 bg-purple-50/50 dark:bg-purple-950/25 shadow-xs'
                      : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 hover:border-slate-300'
                  }`}
                >
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                    <span className="w-5 h-5 rounded-md bg-[#5C2D91] text-white text-xs font-black flex items-center justify-center">
                      K
                    </span>
                    <span className="text-sm font-extrabold text-[#E11D48]">
                      khalti
                    </span>
                  </div>
                  <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
                    Deposit via Khalti
                  </span>
                </button>
              </div>
            </div>

            {/* 2. Official Admin Receiver QR Card */}
            <PaymentReceiverCard method={depositMethod} />

            {/* 3. Amount Selector (Preset Tiers + Custom Input if enabled) */}
            <div className="space-y-2.5">
              <label className="block text-xs sm:text-sm font-extrabold text-slate-800 dark:text-slate-200">
                2. {lang === 'ne' ? 'कति रकम (NPR) डिपोजिट गर्नुहुन्छ?' : 'Select Deposit Amount (NPR)'}
              </label>

              <div className="flex flex-wrap gap-2">
                {presetTiers.map((tier) => {
                  const selected = Number(depositAmountRs) === tier;
                  return (
                    <button
                      key={tier}
                      type="button"
                      onClick={() => setDepositAmountRs(tier)}
                      className={`rounded-xl px-4 py-2 text-xs sm:text-sm font-extrabold font-mono-num transition min-h-[40px] cursor-pointer ${
                        selected
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      Rs {tier}
                    </button>
                  );
                })}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  {economy.allowCustomPaymentAmount === false
                    ? 'Selected Amount (Rs)'
                    : 'Or Enter Custom Amount (Rs)'}
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  max={1000000}
                  step="any"
                  readOnly={economy.allowCustomPaymentAmount === false}
                  value={depositAmountRs || ''}
                  onChange={(e) => setDepositAmountRs(Math.max(0, Number(e.target.value)))}
                  placeholder="e.g. 50"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-3 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            {/* 4. Transaction ID & Optional Note */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs sm:text-sm font-extrabold text-slate-800 dark:text-slate-200 mb-1.5">
                  3. {depositMethodLabel} Transaction / Reference ID
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={depositTxnId}
                  onChange={(e) => setDepositTxnId(e.target.value)}
                  placeholder={`e.g. ${depositMethod === 'khalti' ? 'KH8923401' : '08AB12CD'}`}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-3 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs sm:text-sm font-extrabold text-slate-800 dark:text-slate-200 mb-1.5">
                  Sender Name / Note (Optional)
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={depositNote}
                  onChange={(e) => setDepositNote(e.target.value)}
                  placeholder="Your eSewa/Khalti name or remark"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            {/* 5. Receipt Screenshot Upload */}
            <ProofUploadBox
              label={
                lang === 'ne'
                  ? `4. ${depositMethodLabel} भुक्तानी स्क्रिनसट अपलोड गर्नुहोस्`
                  : `4. Upload ${depositMethodLabel} Payment Receipt Screenshot`
              }
              value={depositProof}
              onChange={setDepositProof}
            />

            <button
              type="submit"
              disabled={depositSubmitting || !depositProof?.url || !depositTxnId.trim()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-105 text-white py-3.5 px-5 text-sm font-extrabold shadow-md shadow-emerald-600/20 transition min-h-[50px] disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              {depositSubmitting
                ? t('loading')
                : lang === 'ne'
                ? `${formatRs(depositAmountRs || 0)} डिपोजिट पठाउनुहोस्`
                : `Submit ${formatRs(depositAmountRs || 0)} Deposit Proof`}
            </button>
          </form>

          {/* My Deposit History */}
          <section className="space-y-3">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <History className="w-4 h-4 text-emerald-600" />
              {lang === 'ne' ? 'तपाईंको डिपोजिट विवरण' : 'My Deposit & Payment History'}
            </h3>

            {depositHistory.length === 0 ? (
              <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 text-center space-y-2 shadow-xs">
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                  No deposits submitted yet
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Deposit proofs you send via eSewa or Khalti will appear here with live verification status.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {depositHistory.map((item) => {
                  const gwLabel = item.paymentMethod === 'khalti' ? 'Khalti' : 'eSewa';
                  return (
                    <div
                      key={item.id}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex items-center justify-between gap-3.5 shadow-xs"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {item.screenshotUrl && (
                          <a
                            href={item.screenshotUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="shrink-0"
                          >
                            <img
                              src={item.thumbUrl || item.screenshotUrl}
                              alt="Receipt"
                              referrerPolicy="no-referrer"
                              className="w-12 h-12 rounded-xl object-cover border border-slate-200 dark:border-slate-700"
                            />
                          </a>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center flex-wrap gap-1.5">
                            <span className="text-sm font-extrabold font-mono-num text-slate-900 dark:text-white">
                              {formatRs(item.amountRs)}
                            </span>
                            <span
                              className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-md ${
                                item.paymentMethod === 'khalti'
                                  ? 'bg-purple-100 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300'
                                  : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              }`}
                            >
                              {gwLabel}
                            </span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                              {item.purpose === 'user_task' ? 'Direct Task' : 'Wallet Top-up'}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-num truncate mt-0.5">
                            Txn: {item.transactionId} · {formatTimestamp(item.createdAt)}
                          </p>
                          {item.rejectionReason && (
                            <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">
                              Reason: {item.rejectionReason}
                            </p>
                          )}
                        </div>
                      </div>

                      <span
                        className={`text-xs font-extrabold capitalize px-2.5 py-1 rounded-lg shrink-0 ${
                          item.status === 'approved'
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : item.status === 'rejected'
                            ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                            : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                        }`}
                      >
                        {item.status}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Withdraw History Tab */}
      {activeTab === 'history' && (
        <div className="space-y-3">
          {history.length === 0 ? (
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-2.5 shadow-xs">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/40 text-[#F59E0B] flex items-center justify-center mx-auto">
                <Inbox className="w-6 h-6" />
              </div>
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                No withdrawal requests made yet.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Once you submit a payout request, its live status will appear here.
              </p>
            </div>
          ) : (
            history.map((w) => {
              const label = w.payoutMethod === 'khalti' ? 'Khalti' : 'eSewa';
              return (
                <div
                  key={w.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex items-center justify-between gap-4 shadow-xs"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold font-mono-num text-slate-900 dark:text-white">
                      {formatRs(w.netRs)} → {label} {w.esewaNumber}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {w.esewaName} · {formatCoins(w.amountCoins)} coins · {formatTimestamp(w.createdAt)}
                    </p>
                    {w.esewaRefId && (
                      <p className="text-xs text-emerald-600 dark:text-emerald-400 font-mono-num mt-1">
                        Ref ID: {w.esewaRefId}
                      </p>
                    )}
                    {w.rejectionReason && (
                      <p className="text-xs text-rose-600 dark:text-rose-400 mt-1">
                        Reason: {w.rejectionReason}
                      </p>
                    )}
                  </div>
                  <span
                    className={`text-xs font-extrabold capitalize px-2.5 py-1 rounded-lg shrink-0 ${
                      w.status === 'approved'
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                        : w.status === 'rejected'
                        ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                        : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                    }`}
                  >
                    {w.status}
                  </span>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Coin Ledger Tab (on WalletPage) */}
      {showLedgerTab && activeTab === 'ledger' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Wallet &amp; Coin Ledger
            </h2>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | LedgerType)}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold"
            >
              <option value="all">All Transactions</option>
              <option value="promote_topup">Promote Deposits</option>
              <option value="promote_spend">Promote Spend</option>
              <option value="promote_refund">Promote Refunds</option>
              <option value="task_reward">Task Rewards</option>
              <option value="ad_reward">Watch Ad Rewards</option>
              <option value="tap_reward">Tap Challenge Rewards</option>
              <option value="shortlink_reward">Complete Link Rewards</option>
              <option value="leaderboard_reward">Leaderboard Rewards</option>
              <option value="checkin">Daily Check-ins</option>
              <option value="referral_bonus">Referral Bonuses</option>
              <option value="withdrawal_lock">Withdrawals</option>
              <option value="task_escrow">Task Escrow</option>
            </select>
          </div>

          {filteredLedger.length === 0 ? (
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-2 shadow-xs">
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                No ledger entries yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Complete tasks, check in daily, or deposit to your Promote Wallet to see history.
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800 shadow-xs">
              {filteredLedger.map((entry) => (
                <div key={entry.id} className="p-4 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {entry.note}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {entry.type.replace('_', ' ')} · {formatTimestamp(entry.createdAt)}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p
                      className={`font-mono-num text-sm font-extrabold ${
                        entry.amountCoins > 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : entry.amountCoins < 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {entry.amountCoins !== 0
                        ? `${entry.amountCoins > 0 ? '+' : ''}${formatCoins(entry.amountCoins)}`
                        : 'NPR'}
                    </p>
                    <p className="text-[11px] text-slate-400 font-mono-num">
                      Coins: {formatCoins(entry.balanceAfter)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Confirmation Dialog */}
      {confirmOpen && (
        <div
          data-no-direct-ad="true"
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
        >
          <div className="max-w-md w-full rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2 text-emerald-600">
              <CheckCircle2 className="w-5 h-5" />
              <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                Confirm {methodLabel} Withdrawal
              </h3>
            </div>
            <div className="text-sm text-slate-600 dark:text-slate-300 space-y-1.5">
              <p>
                Coins to lock: <strong className="font-mono-num">{formatCoins(safeCoins)}</strong>
              </p>
              <p>
                Net Payout:{' '}
                <strong className="font-mono-num text-emerald-600">{formatRs(netRs)}</strong>
              </p>
              <p>
                {methodLabel} Account: <strong className="font-mono-num">{walletNumber}</strong> ({walletName})
              </p>
            </div>
            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 py-2.5 text-sm font-bold min-h-[44px]"
              >
                {t('cancel')}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleConfirmWithdraw()}
                className="flex-1 rounded-xl bg-gradient-to-r from-[#FF7A00] to-[#F97316] text-white py-2.5 text-sm font-extrabold disabled:opacity-50 min-h-[44px]"
              >
                {submitting ? t('loading') : t('confirm')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
