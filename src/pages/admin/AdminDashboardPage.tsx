import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  CheckSquare,
  ClipboardCheck,
  Coins,
  Megaphone,
  Users,
  Wallet,
} from 'lucide-react';
import { collection, onSnapshot } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { getNepalDayIndex } from '../../lib/nepalTime';
import { useSettings } from '../../contexts/SettingsContext';
import { coinsToRs, formatCoins, formatRs } from '../../lib/utils';
import { CardSkeleton } from '../../components/Skeletons';
import type {
  AdItem,
  LedgerEntry,
  TaskItem,
  TaskSubmission,
  UserProfile,
  WithdrawalRequest,
} from '../../types/models';

export const AdminDashboardPage: React.FC = () => {
  const { economy } = useSettings();
  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [ads, setAds] = useState<AdItem[]>([]);
  const [submissions, setSubmissions] = useState<TaskSubmission[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);

  useEffect(() => {
    let loaded = 0;
    const markDone = () => {
      loaded += 1;
      if (loaded >= 4) setLoading(false);
    };

    const u1 = onSnapshot(
      collection(db, 'users'),
      (snap) => {
        setUsers(snap.docs.map((d) => d.data() as UserProfile));
        markDone();
      },
      markDone
    );
    const u2 = onSnapshot(
      collection(db, 'submissions'),
      (snap) => {
        setSubmissions(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TaskSubmission, 'id'>) })));
        markDone();
      },
      markDone
    );
    const u3 = onSnapshot(
      collection(db, 'withdrawals'),
      (snap) => {
        setWithdrawals(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WithdrawalRequest, 'id'>) })));
        markDone();
      },
      markDone
    );
    const u4 = onSnapshot(
      collection(db, 'tasks'),
      (snap) => {
        setTasks(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TaskItem, 'id'>) })));
        markDone();
      },
      markDone
    );
    const u5 = onSnapshot(
      collection(db, 'ledger'),
      (snap) => {
        setLedger(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LedgerEntry, 'id'>) })));
      },
      () => setLedger([])
    );
    const u6 = onSnapshot(
      collection(db, 'ads'),
      (snap) => {
        setAds(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdItem, 'id'>) })));
      },
      () => setAds([])
    );

    return () => {
      u1();
      u2();
      u3();
      u4();
      u5();
      u6();
    };
  }, []);

  const stats = useMemo(() => {
    const todayIndex = getNepalDayIndex();
    const activeToday = users.filter((u) => Number(u.lastCheckinDay || 0) === todayIndex).length;
    const pendingProofs = submissions.filter((s) => s.status === 'pending').length;
    const approvedProofs = submissions.filter((s) => s.status === 'approved').length;
    const rejectedProofs = submissions.filter((s) => s.status === 'rejected').length;

    const pendingWithdrawals = withdrawals.filter((w) => w.status === 'pending').length;

    const totalCoinsIssued = ledger
      .filter(
        (l) =>
          l.amountCoins > 0 &&
          [
            'task_reward',
            'checkin',
            'referral_bonus',
            'ad_reward',
            'tap_reward',
            'shortlink_reward',
            'leaderboard_reward',
            'admin_adjustment',
          ].includes(l.type)
      )
      .reduce((sum, l) => sum + Number(l.amountCoins || 0), 0);

    const totalPaidOutRs = withdrawals
      .filter((w) => w.status === 'approved')
      .reduce((sum, w) => sum + Number(w.netRs ?? w.amountRs ?? 0), 0);

    return {
      totalUsers: users.length,
      totalTasks: tasks.length,
      activeTasks: tasks.filter((t) => t.status === 'active').length,
      totalWithdrawals: withdrawals.length,
      totalAds: ads.length,
      activeAds: ads.filter((a) => a.active).length,
      activeToday,
      pendingProofs,
      approvedProofs,
      rejectedProofs,
      pendingWithdrawals,
      totalCoinsIssued,
      totalPaidOutRs,
    };
  }, [users, tasks, ads, submissions, withdrawals, ledger]);

  const queueCards = [
    {
      label: 'Pending Task Proofs',
      count: stats.pendingProofs,
      to: '/admin/proofs',
      icon: ClipboardCheck,
      accent: 'text-[#DC143C]',
    },
    {
      label: 'Pending Withdrawals',
      count: stats.pendingWithdrawals,
      to: '/admin/withdrawals',
      icon: Wallet,
      accent: 'text-emerald-600 dark:text-emerald-400',
    },
    {
      label: 'Active Tasks',
      count: stats.activeTasks,
      to: '/admin/tasks',
      icon: CheckSquare,
      accent: 'text-[#003893] dark:text-blue-400',
    },
    {
      label: 'Active Ads',
      count: stats.activeAds,
      to: '/admin/ads',
      icon: Megaphone,
      accent: 'text-amber-600 dark:text-amber-400',
    },
  ];

  const proofBreakdown = [
    { label: 'Pending', count: stats.pendingProofs, color: '#F5B301' },
    { label: 'Approved', count: stats.approvedProofs, color: '#10B981' },
    { label: 'Rejected', count: stats.rejectedProofs, color: '#DC143C' },
  ];
  const maxProofBar = Math.max(1, ...proofBreakdown.map((b) => b.count));

  if (loading) return <CardSkeleton rows={4} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
          Operations Overview
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Live earning platform metrics, verification queues, and payout status.
        </p>
      </div>

      {/* Primary KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Total Users</span>
            <Users className="w-4 h-4 text-[#003893] dark:text-blue-400" />
          </div>
          <p className="mt-2 text-2xl font-extrabold font-mono-num text-slate-900 dark:text-white">
            {formatCoins(stats.totalUsers)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono-num">
            {formatCoins(stats.activeToday)} checked in today (NPT)
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Tasks Catalog</span>
            <CheckSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="mt-2 text-2xl font-extrabold font-mono-num text-slate-900 dark:text-white">
            {formatCoins(stats.totalTasks)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono-num">
            {formatCoins(stats.activeTasks)} currently active
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Withdrawals</span>
            <Wallet className="w-4 h-4 text-[#DC143C]" />
          </div>
          <p className="mt-2 text-2xl font-extrabold font-mono-num text-slate-900 dark:text-white">
            {formatCoins(stats.totalWithdrawals)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono-num">
            Paid out: {formatRs(stats.totalPaidOutRs)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span>Sponsored Ads</span>
            <Megaphone className="w-4 h-4 text-[#F5B301]" />
          </div>
          <p className="mt-2 text-2xl font-extrabold font-mono-num text-slate-900 dark:text-white">
            {formatCoins(stats.totalAds)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono-num">
            {formatCoins(stats.activeAds)} currently active
          </p>
        </div>
      </div>

      {/* Economy Summary Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex items-center justify-between shadow-2xs">
          <div>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Coins Issued</p>
            <p className="mt-1 text-xl font-extrabold font-mono-num text-slate-900 dark:text-white">
              {formatCoins(stats.totalCoinsIssued)}
            </p>
            <p className="text-[11px] text-slate-500 font-mono-num">
              ≈ {formatRs(coinsToRs(stats.totalCoinsIssued, economy.coinsPerRupee))}
            </p>
          </div>
          <Coins className="w-6 h-6 text-[#F5B301]" />
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex items-center justify-between shadow-2xs">
          <div>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Total Paid Out</p>
            <p className="mt-1 text-xl font-extrabold font-mono-num text-emerald-600 dark:text-emerald-400">
              {formatRs(stats.totalPaidOutRs)}
            </p>
            <p className="text-[11px] text-slate-500">Approved eSewa &amp; Khalti payouts</p>
          </div>
          <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400" />
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex items-center justify-between shadow-2xs">
          <div>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">Verified Proofs</p>
            <p className="mt-1 text-xl font-extrabold font-mono-num text-[#003893] dark:text-blue-400">
              {formatCoins(stats.approvedProofs)}
            </p>
            <p className="text-[11px] text-slate-500">Approved task completions</p>
          </div>
          <ClipboardCheck className="w-6 h-6 text-[#003893] dark:text-blue-400" />
        </div>
      </div>

      {/* Action Queues */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {queueCards.map((q) => {
          const Icon = q.icon;
          return (
            <Link
              key={q.to}
              to={q.to}
              className="group rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-[#003893] transition flex flex-col justify-between shadow-2xs"
            >
              <div className="flex items-center justify-between">
                <Icon className={`w-5 h-5 ${q.accent}`} />
                <ArrowRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition" />
              </div>
              <div className="mt-4">
                <p className="text-2xl font-extrabold font-mono-num text-slate-900 dark:text-white">
                  {formatCoins(q.count)}
                </p>
                <p className="mt-0.5 text-xs font-semibold text-slate-600 dark:text-slate-400">
                  {q.label}
                </p>
              </div>
            </Link>
          );
        })}
      </div>

      {/* Proof Review Distribution */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xs">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Proof Review Distribution
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Total submissions received:{' '}
              <span className="font-mono-num font-semibold">{formatCoins(submissions.length)}</span>
            </p>
          </div>
          <Link
            to="/admin/proofs"
            className="text-xs font-semibold text-[#003893] dark:text-blue-400 hover:underline"
          >
            Review Queue
          </Link>
        </div>

        <div className="mt-5 space-y-4">
          {proofBreakdown.map((item) => {
            const pct =
              submissions.length > 0 ? Math.round((item.count / submissions.length) * 100) : 0;
            const barWidth = Math.round((item.count / maxProofBar) * 100);
            return (
              <div key={item.label} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="text-slate-700 dark:text-slate-300">{item.label}</span>
                  <span className="font-mono-num text-slate-900 dark:text-white">
                    {formatCoins(item.count)} ({pct}%)
                  </span>
                </div>
                <div className="h-3 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <svg className="w-full h-full" preserveAspectRatio="none">
                    <rect
                      x="0"
                      y="0"
                      width={`${barWidth}%`}
                      height="100%"
                      rx="6"
                      fill={item.color}
                    />
                  </svg>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
