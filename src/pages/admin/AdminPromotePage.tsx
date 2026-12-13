import React, { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  DollarSign,
  Plus,
  QrCode,
  Save,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Wallet,
} from 'lucide-react';
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore';
import { DEFAULT_PROMOTION_PACKAGES } from '../../config/constants';
import { db } from '../../lib/firebase';
import { uploadScreenshotToImgBB } from '../../lib/imgbb';
import { useAuth } from '../../contexts/AuthContext';
import { useSettings } from '../../contexts/SettingsContext';
import { useToast } from '../../contexts/ToastContext';
import {
  adminAdjustPromoteBalance,
  deleteUserTaskDoc,
  saveSettingsSection,
} from '../../services/firestoreService';
import { formatRemainingTime, formatRs, isSafeHttpUrl } from '../../lib/utils';
import { EmptyState } from '../../components/EmptyState';
import { CardSkeleton } from '../../components/Skeletons';
import type { PromotionPackage, UserProfile, UserTask } from '../../types/models';

type PromoteTab = 'packages' | 'payment' | 'wallets' | 'tasks';

export const AdminPromotePage: React.FC = () => {
  const { firebaseUser } = useAuth();
  const { economy, payment, integrations } = useSettings();
  const { showToast } = useToast();

  const [tab, setTab] = useState<PromoteTab>('packages');
  const [packages, setPackages] = useState<PromotionPackage[]>(
    economy.promotionPackages?.length ? economy.promotionPackages : DEFAULT_PROMOTION_PACKAGES
  );
  const [tiersInput, setTiersInput] = useState(
    (economy.paymentTiersRs || [10, 20, 50, 100]).join(', ')
  );
  const [payForm, setPayForm] = useState(payment);
  const [saving, setSaving] = useState(false);
  const [uploadingQr, setUploadingQr] = useState<'esewa' | 'khalti' | null>(null);

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [adjustTarget, setAdjustTarget] = useState<UserProfile | null>(null);
  const [deltaRs, setDeltaRs] = useState('10');
  const [adjustReason, setAdjustReason] = useState('Approved Promote Wallet deposit');
  const [adjusting, setAdjusting] = useState(false);

  const [userTasks, setUserTasks] = useState<UserTask[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  useEffect(() => {
    setPackages(
      economy.promotionPackages?.length ? economy.promotionPackages : DEFAULT_PROMOTION_PACKAGES
    );
    setTiersInput((economy.paymentTiersRs || [10, 20, 50, 100]).join(', '));
  }, [economy]);

  useEffect(() => {
    setPayForm(payment);
  }, [payment]);

  useEffect(() => {
    const unsubUsers = onSnapshot(
      collection(db, 'users'),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as UserProfile)
          .sort((a, b) => Number(b.promoteBalanceRs || 0) - Number(a.promoteBalanceRs || 0));
        setUsers(list);
        setLoadingData(false);
      },
      () => setLoadingData(false)
    );

    const qTasks = query(collection(db, 'userTasks'), orderBy('createdAt', 'desc'));
    const unsubTasks = onSnapshot(
      qTasks,
      (snap) => {
        setUserTasks(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<UserTask, 'id'>) })));
      },
      () => setUserTasks([])
    );

    return () => {
      unsubUsers();
      unsubTasks();
    };
  }, []);

  const updatePkg = (index: number, patch: Partial<PromotionPackage>) => {
    setPackages((prev) => prev.map((p, i) => (i === index ? { ...p, ...patch } : p)));
  };

  const addPkg = () => {
    setPackages((prev) => [
      ...prev,
      {
        id: `boost_${Date.now()}`,
        labelEn: '72 Hours Boost',
        labelNe: '७२ घण्टा प्रचार',
        durationHours: 72,
        priceRs: 30,
        priceCoins: 30,
        maxClaims: 100,
      },
    ]);
  };

  const removePkg = (index: number) => {
    if (packages.length <= 1) {
      showToast('Keep at least one promotion package.', 'error');
      return;
    }
    setPackages((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSavePackages = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser?.uid || !firebaseUser?.email) return;
    setSaving(true);
    try {
      const parsedTiers = tiersInput
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => !Number.isNaN(n) && n > 0);
      await saveSettingsSection(
        'economy',
        {
          ...economy,
          paymentTiersRs: parsedTiers.length ? parsedTiers : [10, 20, 50, 100],
          promotionPackages: packages.map((p) => ({
            ...p,
            durationHours: Math.max(1, Math.round(Number(p.durationHours || 24))),
            priceRs: Math.max(1, Number(p.priceRs || 10)),
            priceCoins: Math.max(1, Math.round(Number(p.priceCoins || 10))),
            maxClaims: Math.max(1, Math.round(Number(p.maxClaims || 25))),
          })),
        },
        firebaseUser.uid,
        firebaseUser.email
      );
      showToast('Promotion packages saved!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to save packages.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleQrUpload = async (file: File, target: 'esewa' | 'khalti') => {
    setUploadingQr(target);
    try {
      const res = await uploadScreenshotToImgBB(file, {
        apiKey: integrations.imgbbApiKey,
        endpoint: integrations.imgbbEndpoint,
      });
      setPayForm((p) =>
        target === 'khalti' ? { ...p, khaltiQrUrl: res.url } : { ...p, esewaQrUrl: res.url }
      );
      showToast(`${target === 'khalti' ? 'Khalti' : 'eSewa'} QR uploaded! Click Save Payment Details.`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'QR upload failed.', 'error');
    } finally {
      setUploadingQr(null);
    }
  };

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser?.uid || !firebaseUser?.email) return;
    setSaving(true);
    try {
      await saveSettingsSection('payment', payForm, firebaseUser.uid, firebaseUser.email);
      showToast('QR & payment receiver details saved!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to save payment details.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAdjustWallet = async () => {
    if (!adjustTarget || !firebaseUser?.uid || !firebaseUser?.email) return;
    const delta = Number(deltaRs);
    if (Number.isNaN(delta) || delta === 0) {
      showToast('Enter a valid non-zero NPR amount.', 'error');
      return;
    }
    setAdjusting(true);
    try {
      await adminAdjustPromoteBalance({
        targetUid: adjustTarget.uid,
        deltaRs: delta,
        reason: adjustReason,
        adminUid: firebaseUser.uid,
        adminEmail: firebaseUser.email,
      });
      showToast(
        `${delta > 0 ? '+' : ''}Rs ${delta} updated for ${adjustTarget.displayName}.`,
        'success'
      );
      setAdjustTarget(null);
    } catch (err: any) {
      showToast(err?.message || 'Adjustment failed.', 'error');
    } finally {
      setAdjusting(false);
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    if (!firebaseUser?.uid || !firebaseUser?.email) return;
    try {
      await deleteUserTaskDoc({
        taskId,
        adminUid: firebaseUser.uid,
        adminEmail: firebaseUser.email,
      });
      showToast('Promoted task deleted.', 'info');
    } catch (err: any) {
      showToast(err?.message || 'Delete failed.', 'error');
    }
  };

  const handleDeleteAllExpired = async () => {
    if (!firebaseUser?.uid || !firebaseUser?.email) return;
    const now = Date.now();
    const expired = userTasks.filter((t) => t.expiresAtMs && t.expiresAtMs <= now);
    if (!expired.length) {
      showToast('No expired promoted tasks found.', 'info');
      return;
    }
    for (const item of expired) {
      await deleteUserTaskDoc({
        taskId: item.id,
        adminUid: firebaseUser.uid,
        adminEmail: firebaseUser.email,
      });
    }
    showToast(`Deleted ${expired.length} expired promoted task(s).`, 'success');
  };

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.displayName?.toLowerCase().includes(q) ||
        u.email?.toLowerCase().includes(q)
    );
  }, [users, userSearch]);

  const totalPromoteHeldRs = useMemo(
    () => users.reduce((sum, u) => sum + Number(u.promoteBalanceRs || 0), 0),
    [users]
  );

  const expiredCount = userTasks.filter(
    (t) => t.expiresAtMs && t.expiresAtMs <= Date.now()
  ).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <Sparkles className="w-6 h-6 text-[#DC143C]" />
            Promote Settings &amp; Wallets
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Manage 24h/48h promotion prices, payment QR &amp; number, separate user Promote Wallets, and promoted tasks.
          </p>
        </div>
        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 px-4 py-2 text-xs font-bold text-emerald-800 dark:text-emerald-300">
          Total User Promote Wallets: <span className="font-mono-num">{formatRs(totalPromoteHeldRs)}</span>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto w-fit max-w-full">
        {(
          [
            ['packages', 'Packages & Prices', Clock],
            ['payment', 'QR & Payment Number', QrCode],
            ['wallets', 'User Promote Wallets', Wallet],
            ['tasks', `Promoted Tasks (${userTasks.length})`, Trash2],
          ] as [PromoteTab, string, any][]
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
              tab === key
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* Tab 1: Promotion Packages */}
      {tab === 'packages' && (
        <form
          onSubmit={handleSavePackages}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5"
        >
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold">Promotion Duration Packages</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Customize hours, NPR price (Rs 10 / 24h, Rs 20 / 48h), and Coin price.
              </p>
            </div>
            <button
              type="button"
              onClick={addPkg}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-bold"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Package
            </button>
          </div>

          <div className="space-y-4">
            {packages.map((pkg, idx) => (
              <div
                key={pkg.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 bg-slate-50/50 dark:bg-slate-950/40"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#003893] dark:text-blue-400">
                    Package #{idx + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => removePkg(idx)}
                    className="text-xs font-semibold text-rose-600 hover:underline"
                  >
                    Remove
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Label (English)
                    </label>
                    <input
                      type="text"
                      required
                      value={pkg.labelEn}
                      onChange={(e) => updatePkg(idx, { labelEn: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Label (नेपाली)
                    </label>
                    <input
                      type="text"
                      required
                      value={pkg.labelNe}
                      onChange={(e) => updatePkg(idx, { labelNe: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Hours
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={720}
                      required
                      value={pkg.durationHours}
                      onChange={(e) => updatePkg(idx, { durationHours: Number(e.target.value) })}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Price (Rs)
                    </label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={pkg.priceRs}
                      onChange={(e) => updatePkg(idx, { priceRs: Number(e.target.value) })}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Price (Coins)
                    </label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={pkg.priceCoins}
                      onChange={(e) => updatePkg(idx, { priceCoins: Number(e.target.value) })}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Max Claims
                    </label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={pkg.maxClaims}
                      onChange={(e) => updatePkg(idx, { maxClaims: Number(e.target.value) })}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono-num"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">
              Quick Deposit Tiers in Promote Top-up (Rs, comma-separated)
            </label>
            <input
              type="text"
              value={tiersInput}
              onChange={(e) => setTiersInput(e.target.value)}
              placeholder="10, 20, 50, 100"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono-num"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-[#003893] hover:bg-[#002c75] text-white px-5 py-2.5 text-sm font-bold min-h-[44px] disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Packages & Prices'}
          </button>
        </form>
      )}

      {/* Tab 2: QR & Payment Number */}
      {tab === 'payment' && (
        <form
          onSubmit={handleSavePayment}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5"
        >
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-4 space-y-4">
            <h2 className="text-base font-bold text-emerald-900 dark:text-emerald-200">
              eSewa Receiver Number &amp; QR Code
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  eSewa ID / Mobile Number
                </label>
                <input
                  type="text"
                  value={payForm.esewaId}
                  onChange={(e) => setPayForm({ ...payForm, esewaId: e.target.value })}
                  placeholder="98XXXXXXXX"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  eSewa Account Holder Name
                </label>
                <input
                  type="text"
                  value={payForm.esewaAccountName}
                  onChange={(e) => setPayForm({ ...payForm, esewaAccountName: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                eSewa QR Code Image
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={payForm.esewaQrUrl}
                  onChange={(e) => setPayForm({ ...payForm, esewaQrUrl: e.target.value })}
                  placeholder="https://..."
                  className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                />
                <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold cursor-pointer">
                  <Upload className="w-4 h-4" />
                  {uploadingQr === 'esewa' ? 'Uploading...' : 'Upload QR'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleQrUpload(f, 'esewa');
                    }}
                  />
                </label>
              </div>
              {payForm.esewaQrUrl && isSafeHttpUrl(payForm.esewaQrUrl) && (
                <img
                  src={payForm.esewaQrUrl}
                  alt="eSewa QR preview"
                  referrerPolicy="no-referrer"
                  className="mt-3 w-36 h-36 rounded-xl object-contain bg-white p-2 border border-slate-200"
                />
              )}
            </div>
          </div>

          <div className="rounded-xl border border-purple-200 dark:border-purple-900/60 bg-purple-50/40 dark:bg-purple-950/20 p-4 space-y-4">
            <h2 className="text-base font-bold text-purple-900 dark:text-purple-200">
              Khalti Receiver Number &amp; QR Code
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  Khalti ID / Mobile Number
                </label>
                <input
                  type="text"
                  value={payForm.khaltiId || ''}
                  onChange={(e) => setPayForm({ ...payForm, khaltiId: e.target.value })}
                  placeholder="98XXXXXXXX"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  Khalti Account Holder Name
                </label>
                <input
                  type="text"
                  value={payForm.khaltiAccountName || ''}
                  onChange={(e) => setPayForm({ ...payForm, khaltiAccountName: e.target.value })}
                  placeholder="Np Task Admin"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                Khalti QR Code Image
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={payForm.khaltiQrUrl || ''}
                  onChange={(e) => setPayForm({ ...payForm, khaltiQrUrl: e.target.value })}
                  placeholder="https://..."
                  className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                />
                <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold cursor-pointer">
                  <Upload className="w-4 h-4" />
                  {uploadingQr === 'khalti' ? 'Uploading...' : 'Upload QR'}
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleQrUpload(f, 'khalti');
                    }}
                  />
                </label>
              </div>
              {payForm.khaltiQrUrl && isSafeHttpUrl(payForm.khaltiQrUrl) && (
                <img
                  src={payForm.khaltiQrUrl}
                  alt="Khalti QR preview"
                  referrerPolicy="no-referrer"
                  className="mt-3 w-36 h-36 rounded-xl object-contain bg-white p-2 border border-slate-200"
                />
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">
              Instructions (English)
            </label>
            <textarea
              rows={2}
              value={payForm.paymentInstructionsEn}
              onChange={(e) => setPayForm({ ...payForm, paymentInstructionsEn: e.target.value })}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">
              Instructions (नेपाली)
            </label>
            <textarea
              rows={2}
              value={payForm.paymentInstructionsNe}
              onChange={(e) => setPayForm({ ...payForm, paymentInstructionsNe: e.target.value })}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-[#003893] hover:bg-[#002c75] text-white px-5 py-2.5 text-sm font-bold min-h-[44px] disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Payment Details'}
          </button>
        </form>
      )}

      {/* Tab 3: Separate User Promote Wallets */}
      {tab === 'wallets' && (
        <div className="space-y-4">
          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Search user name or email..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-10 pr-4 py-2.5 text-sm"
            />
          </div>

          {loadingData ? (
            <CardSkeleton rows={4} />
          ) : filteredUsers.length === 0 ? (
            <EmptyState title="No users found" description="Try a different search." />
          ) : (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
              {filteredUsers.map((u) => (
                <div
                  key={u.uid}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                      {u.displayName}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {u.email}
                    </p>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <div className="text-right">
                      <p className="text-[11px] text-slate-500">Promote Wallet</p>
                      <p className="text-base font-extrabold font-mono-num text-emerald-600 dark:text-emerald-400">
                        {formatRs(u.promoteBalanceRs || 0)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setAdjustTarget(u);
                        setDeltaRs('10');
                        setAdjustReason('Promote Wallet credit');
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <DollarSign className="w-3.5 h-3.5" />
                      Adjust Rs
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 4: Active & Expired Promoted Tasks */}
      {tab === 'tasks' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Expired tasks: <strong className="font-mono-num text-rose-600">{expiredCount}</strong>
            </p>
            <button
              type="button"
              onClick={() => void handleDeleteAllExpired()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 text-white px-4 py-2 text-xs font-bold"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete All Expired ({expiredCount})
            </button>
          </div>

          {userTasks.length === 0 ? (
            <EmptyState
              title="No promoted user tasks"
              description="User-created promoted links will appear here."
            />
          ) : (
            <div className="space-y-3">
              {userTasks.map((tItem) => {
                const isExpired = Boolean(tItem.expiresAtMs && tItem.expiresAtMs <= Date.now());
                const timeLeft = formatRemainingTime(tItem.expiresAtMs, 'en');
                return (
                  <div
                    key={tItem.id}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className={`font-bold capitalize ${isExpired ? 'text-rose-600' : 'text-emerald-600'}`}>
                          {isExpired ? 'Expired' : tItem.status}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono-num">{tItem.durationHours || 24}h</span>
                        {timeLeft && (
                          <>
                            <span className="text-slate-400">·</span>
                            <span className="font-mono-num text-amber-600 dark:text-amber-400">{timeLeft}</span>
                          </>
                        )}
                        <span className="text-slate-400">·</span>
                        <span>By {tItem.creatorName}</span>
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {tItem.title}
                      </h3>
                      <p className="text-xs text-slate-500 truncate">{tItem.targetUrl}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteTask(tItem.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 px-3.5 py-2 text-xs font-bold shrink-0 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Adjust Promote Balance Modal */}
      {adjustTarget && (
        <div className="fixed inset-0 z-[95] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h2 className="text-lg font-bold">Adjust Promote Wallet (NPR)</h2>
            <p className="text-xs text-slate-500">
              {adjustTarget.displayName} ({adjustTarget.email}) · Current:{' '}
              <strong className="font-mono-num text-emerald-600">
                {formatRs(adjustTarget.promoteBalanceRs || 0)}
              </strong>
            </p>
            <div>
              <label className="block text-xs font-semibold mb-1">
                Delta NPR (+ to add, - to deduct)
              </label>
              <input
                type="number"
                step="any"
                value={deltaRs}
                onChange={(e) => setDeltaRs(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Reason</label>
              <input
                type="text"
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={adjusting}
                onClick={() => void handleAdjustWallet()}
                className="rounded-xl bg-[#003893] text-white px-4 py-2 text-xs font-bold disabled:opacity-60"
              >
                {adjusting ? 'Saving...' : 'Update Promote Wallet'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
