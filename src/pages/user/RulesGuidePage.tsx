import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  Coins,
  FileCheck2,
  ShieldAlert,
  Wallet,
} from 'lucide-react';
import { useI18n } from '../../contexts/I18nContext';
import { useSettings } from '../../contexts/SettingsContext';

export const RulesGuidePage: React.FC = () => {
  const { lang } = useI18n();
  const { economy, texts } = useSettings();

  const cards = [
    {
      icon: Coins,
      color: 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400',
      title: '1. Complete Verified Tasks Honestly',
      body: 'Follow every numbered instruction carefully before submitting proof. Upload clear, unedited screenshots showing completion.',
    },
    {
      icon: ShieldAlert,
      color: 'bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400',
      title: '2. Strictly One Account Per User',
      body: 'Multiple accounts, fake screenshots, self-referrals, or automated bots lead to permanent suspension and forfeited balances.',
    },
    {
      icon: Wallet,
      color: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400',
      title: '3. Coin Rate & Payout Window',
      body: `${economy.coinsPerRupee} Coins = 1.00 Rs. Minimum withdrawal is ${economy.minWithdrawRs} Rs (${Math.round(
        economy.minWithdrawRs * economy.coinsPerRupee
      )} Coins). Approved eSewa payouts arrive within 12 to 24 hours (Khalti coming soon).`,
    },
    {
      icon: FileCheck2,
      color: 'bg-blue-50 dark:bg-blue-950/50 text-[#003893] dark:text-blue-400',
      title: '4. Fair Earning & Referral Rewards',
      body: `Earn coins via Tasks, Complete Links, Watch Ads, Tap Challenge, and Daily Check-in. Friends joining with your referral code get +${Number(
        economy.referralJoinBonusCoins ?? 200
      )} Coins immediately, and you earn ${Number(
        economy.referralCommissionPercent ?? 5
      )}% lifetime commission.`,
    },
  ];

  const termsBody = lang === 'ne' ? texts.termsBodyNe : texts.termsBodyEn;

  return (
    <div className="space-y-5 max-w-3xl mx-auto">
      <div className="flex items-center justify-between gap-3">
        <Link
          to="/"
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition min-h-[40px]"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Home
        </Link>
        <span className="text-xs font-extrabold text-amber-600 dark:text-amber-400">
          Rules &amp; Guide
        </span>
      </div>

      <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-2">
        <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
          Np Task Rules &amp; Earning Guide
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Follow these simple platform guidelines to keep your account safe and get fast payouts.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.title}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2.5 shadow-xs"
            >
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${card.color}`}>
                <Icon className="w-5 h-5" />
              </div>
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                {card.title}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {card.body}
              </p>
            </div>
          );
        })}
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3 shadow-xs">
        <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          <span>Full Platform Terms</span>
        </div>
        <div className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 whitespace-pre-line leading-relaxed">
          {termsBody}
        </div>
      </div>
    </div>
  );
};
