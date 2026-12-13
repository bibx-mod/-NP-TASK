import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useSettings } from '../../contexts/SettingsContext';
import { useToast } from '../../contexts/ToastContext';
import { saveSettingsSection } from '../../services/firestoreService';

export const AdminCheckinPage: React.FC = () => {
  const { firebaseUser } = useAuth();
  const { checkin } = useSettings();
  const { showToast } = useToast();

  const [enabled, setEnabled] = useState(checkin.enabled);
  const [cycleLength, setCycleLength] = useState(checkin.cycleLength || 7);
  const [rewards, setRewards] = useState<number[]>(checkin.rewardsByDay || [10, 15, 20, 30, 40, 60, 100]);
  const [adGateEnabled, setAdGateEnabled] = useState(checkin.adGateEnabled ?? true);
  const [adDurationSec, setAdDurationSec] = useState(checkin.adDurationSec ?? 30);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setEnabled(checkin.enabled);
    setCycleLength(checkin.cycleLength || 7);
    setRewards(checkin.rewardsByDay || [10, 15, 20, 30, 40, 60, 100]);
    setAdGateEnabled(checkin.adGateEnabled ?? true);
    setAdDurationSec(checkin.adDurationSec ?? 30);
  }, [checkin]);

  const handleCycleChange = (len: number) => {
    const clamped = Math.max(1, Math.min(30, len));
    setCycleLength(clamped);
    setRewards((prev) => {
      const next = [...prev];
      while (next.length < clamped) {
        next.push((next[next.length - 1] || 10) + 10);
      }
      return next.slice(0, clamped);
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser?.uid || !firebaseUser?.email) return;
    setSaving(true);
    try {
      await saveSettingsSection(
        'checkin',
        {
          enabled,
          cycleLength,
          rewardsByDay: rewards.map((r) => Math.max(1, Math.round(Number(r || 1)))),
          adGateEnabled,
          adDurationSec: Math.max(15, Math.min(120, Math.round(Number(adDurationSec || 30)))),
        },
        firebaseUser.uid,
        firebaseUser.email
      );
      showToast('Daily check-in rules updated.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not save check-in rules.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
          Daily Check-in Rules
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Configure Nepal Time (UTC+5:45) daily streak cycle, ad verification gate, and coin rewards.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5"
      >
        <label className="flex items-center justify-between gap-4 cursor-pointer">
          <div>
            <p className="text-sm font-bold text-slate-900 dark:text-white">
              Enable Daily Check-in
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Allow verified users to claim daily streak coins once per Nepal day.
            </p>
          </div>
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => setEnabled(e.target.checked)}
            className="h-5 w-5 rounded border-slate-300 text-[#003893]"
          />
        </label>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                Require Ad View Before Claiming Check-in
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                User must watch an Admin Video Ad or Sponsor Ad timer before coins are credited.
              </p>
            </div>
            <input
              type="checkbox"
              checked={adGateEnabled}
              onChange={(e) => setAdGateEnabled(e.target.checked)}
              className="h-5 w-5 rounded border-slate-300 text-[#003893]"
            />
          </label>

          {adGateEnabled && (
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                Default Check-in Ad Duration
              </label>
              <select
                value={adDurationSec}
                onChange={(e) => setAdDurationSec(Number(e.target.value))}
                className="w-56 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm font-mono-num"
              >
                <option value={30}>30 Seconds (Sponsor Ad)</option>
                <option value={60}>60 Seconds (1-Min Video Ad)</option>
              </select>
            </div>
          )}
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
          <label className="block text-xs font-semibold text-slate-500 mb-1">
            Streak Cycle Length (Days, 1–30)
          </label>
          <input
            type="number"
            min={1}
            max={30}
            value={cycleLength}
            onChange={(e) => handleCycleChange(Number(e.target.value))}
            className="w-40 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm font-mono-num"
          />
        </div>

        <div className="space-y-2.5">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
            Coin Rewards by Day
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {rewards.map((amt, idx) => (
              <div key={idx}>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  Day {idx + 1}
                </label>
                <input
                  type="number"
                  min={1}
                  max={50000}
                  value={amt}
                  onChange={(e) => {
                    const copy = [...rewards];
                    copy[idx] = Number(e.target.value);
                    setRewards(copy);
                  }}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono-num"
                />
              </div>
            ))}
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-xl bg-[#003893] text-white px-5 py-2.5 text-sm font-bold min-h-[44px] disabled:opacity-60"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Saving...' : 'Save Check-in Rules'}
        </button>
      </form>
    </div>
  );
};
