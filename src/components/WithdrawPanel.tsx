import React, { useEffect, useLayoutEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  CreditCard,
  History,
  Inbox,
  Phone,
  Send,
  Wallet,
} from 'lucide-react';
import { collection, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../contexts/I18nContext';
import { useSettings } from '../contexts/SettingsContext';
import { useToast } from '../contexts/ToastContext';
import { db } from '../lib/firebase';
import {
  coinsToRs,
  formatCoins,
  formatRs,
  formatTimestamp,
  formatUserFacingError,
  rsToCoins,
  scrollPageToTop,
} from '../lib/utils';
import { requestWithdrawal } from '../services/firestoreService';
import type { LedgerEntry, LedgerType, WithdrawalRequest } from '../types/models';

export type WalletPanelTab = 'request' | 'history' | 'ledger';

interface WithdrawPanelProps {
  defaultTab?: WalletPanelTab;
  showLedgerTab?: boolean;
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

  const [history, setHistory] = useState<WithdrawalRequest[]>([]);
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
      unsubL();
    };
  }, [profile?.uid, showLedgerTab]);

  const available = Number(profile?.coinBalance || 0);
  const locked = Number(profile?.lockedCoins || 0);
  const balanceRs = coinsToRs(available, economy.coinsPerRupee);

  const safeCoins = Math.max(0, Math.floor(Number(coinsInput) || 0));
  const feeCoins = Math.round(safeCoins * ((economy.withdrawalFeePercent || 0) / 100));
  const netCoins = Math.max(0, safeCoins - feeCoins);
  const netRs = coinsToRs(netCoins, economy.coinsPerRupee);
  const methodLabel = payoutMethod === 'khalti' ? 'Khalti' : 'eSewa';

  const handleOpenConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (payoutMethod === 'khalti') {
      showToast(
        lang === 'ne'
          ? 'Khalti निकासी चाँडै आउँदैछ! अहिले eSewa मात्र प्रयोग गर्नुहोस्।'
          : 'Khalti withdrawals are coming soon! Please withdraw via eSewa for now.',
        'info'
      );
      setPayoutMethod('esewa');
      return;
    }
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

  const filteredLedger = ledger.filter((item) => typeFilter === 'all' || item.type === typeFilter);

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Available Earned Balance Card */}
      <section className="rounded-3xl border-2 border-amber-400/80 dark:border-amber-600/70 bg-white dark:bg-slate-900 p-6 text-center shadow-xs flex flex-col justify-center">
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

      {/* Segmented Switcher */}
      <div
        role="tablist"
        aria-label="Wallet and withdrawal tabs"
        className={`grid gap-1.5 p-1.5 rounded-2xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 ${
          showLedgerTab ? 'grid-cols-3' : 'grid-cols-2'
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
              {/* eSewa Wallet Selector (Active) */}
              <button
                type="button"
                onClick={() => setPayoutMethod('esewa')}
                className="relative rounded-2xl p-4 flex flex-col items-center justify-center gap-2 transition min-h-[98px] cursor-pointer border-2 border-amber-400 bg-amber-50/40 dark:bg-amber-950/20 shadow-xs"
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
                <span className="text-[10px] font-extrabold text-emerald-600 dark:text-emerald-400">
                  {lang === 'ne' ? 'अहिले उपलब्ध' : 'Available Now'}
                </span>
              </button>

              {/* Khalti Wallet Selector (Coming Soon - Disabled) */}
              <button
                type="button"
                disabled
                aria-disabled="true"
                onClick={() =>
                  showToast(
                    lang === 'ne'
                      ? 'Khalti निकासी चाँडै आउँदैछ!'
                      : 'Khalti withdrawal is coming soon!',
                    'info'
                  )
                }
                className="relative rounded-2xl p-4 flex flex-col items-center justify-center gap-2 min-h-[98px] border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-950/70 opacity-75 cursor-not-allowed select-none"
              >
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 grayscale-[35%]">
                  <span className="w-5 h-5 rounded-md bg-[#5C2D91] text-white text-xs font-black flex items-center justify-center">
                    K
                  </span>
                  <span className="text-sm font-extrabold text-[#E11D48]">
                    khalti
                  </span>
                </div>
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  Khalti Wallet
                </span>
                <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider">
                  <Clock className="w-2.5 h-2.5" />
                  {lang === 'ne' ? 'चाँडै आउँदैछ' : 'Coming Soon'}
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
              <option value="task_reward">Task Rewards</option>
              <option value="ad_reward">Watch Ad Rewards</option>
              <option value="tap_reward">Tap Challenge Rewards</option>
              <option value="shortlink_reward">Complete Link Rewards</option>
              <option value="leaderboard_reward">Leaderboard Rewards</option>
              <option value="checkin">Daily Check-ins</option>
              <option value="referral_bonus">Referral Bonuses</option>
              <option value="withdrawal_lock">Withdrawals</option>
            </select>
          </div>

          {filteredLedger.length === 0 ? (
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-2 shadow-xs">
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                No ledger entries yet
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Complete tasks, watch ads, or check in daily to see your coin history.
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
