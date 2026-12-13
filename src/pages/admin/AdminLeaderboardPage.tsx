import React, { useEffect, useState } from 'react';
import { Award, Clock, Save, Trophy } from 'lucide-react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { useSettings } from '../../contexts/SettingsContext';
import { useToast } from '../../contexts/ToastContext';
import { coinsToRs, formatCoins, formatRs } from '../../lib/utils';
import { distributeLeaderboardRewards, saveSettingsSection } from '../../services/firestoreService';
import { EmptyState } from '../../components/EmptyState';
import { CardSkeleton } from '../../components/Skeletons';
import type { LeaderboardEntry } from '../../types/models';

export const AdminLeaderboardPage: React.FC = () => {
  const { firebaseUser } = useAuth();
  const { economy } = useSettings();
  const { showToast } = useToast();

  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const [firstCoins, setFirstCoins] = useState(Number(economy.leaderboardFirstRewardCoins ?? 100));
  const [secondCoins, setSecondCoins] = useState(Number(economy.leaderboardSecondRewardCoins ?? 50));
  const [thirdCoins, setThirdCoins] = useState(Number(economy.leaderboardThirdRewardCoins ?? 25));
  const [cycleDays, setCycleDays] = useState(Number(economy.leaderboardCycleDays ?? 30));
  const [savingConfig, setSavingConfig] = useState(false);
  const [distributing, setDistributing] = useState(false);

  useEffect(() => {
    setFirstCoins(Number(economy.leaderboardFirstRewardCoins ?? 100));
    setSecondCoins(Number(economy.leaderboardSecondRewardCoins ?? 50));
    setThirdCoins(Number(economy.leaderboardThirdRewardCoins ?? 25));
    setCycleDays(Number(economy.leaderboardCycleDays ?? 30));
  }, [economy]);

  useEffect(() => {
    const q = query(collection(db, 'leaderboard'), orderBy('lifetimeCoins', 'desc'), limit(100));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setEntries(snap.docs.map((d) => d.data() as LeaderboardEntry));
        setLoading(false);
      },
      () => setLoading(false)
    );
    return () => unsub();
  }, []);

  const handleSaveConfig = async (resetCycle = false) => {
    if (!firebaseUser?.uid || !firebaseUser?.email) return;
    setSavingConfig(true);
    try {
      const cleanDays = Math.max(1, Math.min(365, Math.round(Number(cycleDays || 30))));
      const payload: Record<string, any> = {
        leaderboardFirstRewardCoins: Math.max(0, Math.round(Number(firstCoins || 0))),
        leaderboardSecondRewardCoins: Math.max(0, Math.round(Number(secondCoins || 0))),
        leaderboardThirdRewardCoins: Math.max(0, Math.round(Number(thirdCoins || 0))),
        leaderboardCycleDays: cleanDays,
      };
      if (resetCycle || !economy.leaderboardCycleEndsAtMs) {
        payload.leaderboardCycleEndsAtMs = Date.now() + cleanDays * 24 * 3600 * 1000;
      }
      await saveSettingsSection('economy', payload, firebaseUser.uid, firebaseUser.email);
      showToast(resetCycle ? 'Leaderboard rewards & new timer started!' : 'Leaderboard prizes saved.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to save leaderboard rules.', 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleDistribute = async () => {
    if (!firebaseUser?.uid || !firebaseUser?.email || distributing) return;
    setDistributing(true);
    try {
      const count = await distributeLeaderboardRewards({
        adminUid: firebaseUser.uid,
        adminEmail: firebaseUser.email,
        firstCoins,
        secondCoins,
        thirdCoins,
      });
      showToast(`Distributed leaderboard rewards to Top ${count} winners!`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Reward distribution failed.', 'error');
    } finally {
      setDistributing(false);
    }
  };

  const endsMs = Number(economy.leaderboardCycleEndsAtMs || 0);
  const daysRemaining =
    endsMs > Date.now() ? Math.max(1, Math.ceil((endsMs - Date.now()) / (24 * 3600 * 1000))) : cycleDays;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
          Leaderboard Standings &amp; Rewards
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Set Top 3 position coin rewards, cycle timer, and credit winners directly.
        </p>
      </div>

      {/* Rewards & Timer Configuration Card */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Trophy className="w-4 h-4 text-[#F5B301]" />
            Top 3 Prize Coins &amp; Cycle Timer
          </h2>
          <span className="inline-flex items-center gap-1.5 text-xs font-mono-num font-bold text-[#003893] dark:text-blue-400">
            <Clock className="w-3.5 h-3.5" />
            {daysRemaining} days left in current cycle
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">
              1st Place Coins
            </label>
            <input
              type="number"
              min={0}
              value={firstCoins}
              onChange={(e) => setFirstCoins(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">
              2nd Place Coins
            </label>
            <input
              type="number"
              min={0}
              value={secondCoins}
              onChange={(e) => setSecondCoins(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">
              3rd Place Coins
            </label>
            <input
              type="number"
              min={0}
              value={thirdCoins}
              onChange={(e) => setThirdCoins(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono-num"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">
              Cycle Duration (Days)
            </label>
            <input
              type="number"
              min={1}
              max={365}
              value={cycleDays}
              onChange={(e) => setCycleDays(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono-num"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            disabled={savingConfig}
            onClick={() => void handleSaveConfig(false)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#003893] text-white px-4 py-2.5 text-xs font-bold min-h-[42px] disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            Save Prizes &amp; Days
          </button>
          <button
            type="button"
            disabled={savingConfig}
            onClick={() => void handleSaveConfig(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-xs font-bold min-h-[42px]"
          >
            <Clock className="w-3.5 h-3.5" />
            Restart {cycleDays}d Timer
          </button>
          <button
            type="button"
            disabled={distributing || entries.length === 0}
            onClick={() => void handleDistribute()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 text-xs font-bold min-h-[42px] disabled:opacity-50 ml-auto"
          >
            <Award className="w-4 h-4" />
            {distributing ? 'Distributing...' : 'Distribute Top 3 Rewards Now'}
          </button>
        </div>
      </div>

      {loading ? (
        <CardSkeleton rows={4} />
      ) : entries.length === 0 ? (
        <EmptyState
          title="No earners ranked yet"
          description="Users appear on the leaderboard once they sign up and earn coins."
        />
      ) : (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                <th className="py-3.5 px-4">Rank</th>
                <th className="py-3.5 px-4">User</th>
                <th className="py-3.5 px-4">Public Mask</th>
                <th className="py-3.5 px-4 text-right">Lifetime Coins</th>
                <th className="py-3.5 px-4 text-right">NPR Equivalent</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {entries.map((entry, idx) => (
                <tr key={entry.uid}>
                  <td className="py-3.5 px-4 font-mono-num font-bold text-slate-500">
                    #{idx + 1}
                  </td>
                  <td className="py-3.5 px-4 font-semibold text-slate-900 dark:text-white">
                    {entry.displayName}
                  </td>
                  <td className="py-3.5 px-4 text-xs text-slate-500 dark:text-slate-400">
                    {entry.maskedName}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono-num font-bold text-amber-600 dark:text-amber-400">
                    {formatCoins(entry.lifetimeCoins)}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono-num text-xs text-slate-600 dark:text-slate-300">
                    {formatRs(coinsToRs(entry.lifetimeCoins, economy.coinsPerRupee))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
