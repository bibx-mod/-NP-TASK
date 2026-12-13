import React, { useEffect, useState } from 'react';
import { Check, Save, Trash2, Type, Upload } from 'lucide-react';
import {
  APP_LOGO_PATH,
  DEFAULT_PROMOTION_PACKAGES,
  FIXED_TIKTOK_REWARD_COINS,
} from '../../config/constants';
import {
  DEFAULT_FONT_PRESET,
  FONT_PRESETS,
  loadAllAdminPreviewFonts,
} from '../../config/fonts';
import { uploadScreenshotToImgBB } from '../../lib/imgbb';
import { isSafeAssetUrl } from '../../lib/utils';
import { useAuth } from '../../contexts/AuthContext';
import { useSettings } from '../../contexts/SettingsContext';
import { useToast } from '../../contexts/ToastContext';
import { saveSettingsSection } from '../../services/firestoreService';

type TabKey = 'branding' | 'economy' | 'payment' | 'integrations' | 'texts';

export const AdminSettingsPage: React.FC = () => {
  const { firebaseUser } = useAuth();
  const { app, economy, payment, integrations, texts } = useSettings();
  const { showToast } = useToast();

  const [tab, setTab] = useState<TabKey>('branding');
  const [saving, setSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState<string | null>(null);

  const [brandForm, setBrandForm] = useState(app);
  const [econForm, setEconForm] = useState(economy);
  const [tiersInput, setTiersInput] = useState(economy.paymentTiersRs.join(', '));
  const [payForm, setPayForm] = useState(payment);
  const [intForm, setIntForm] = useState(integrations);
  const [textForm, setTextForm] = useState(texts);

  useEffect(() => {
    loadAllAdminPreviewFonts();
  }, []);

  useEffect(() => setBrandForm(app), [app]);
  useEffect(() => {
    setEconForm(economy);
    setTiersInput((economy.paymentTiersRs || [10, 20, 50, 100]).join(', '));
  }, [economy]);
  useEffect(() => setPayForm(payment), [payment]);
  useEffect(() => setIntForm(integrations), [integrations]);
  useEffect(() => setTextForm(texts), [texts]);

  const handleImageUpload = async (
    file: File,
    onDone: (url: string) => void,
    fieldKey: string
  ) => {
    setUploadingField(fieldKey);
    try {
      const res = await uploadScreenshotToImgBB(file, {
        apiKey: intForm.imgbbApiKey,
        endpoint: intForm.imgbbEndpoint,
      });
      onDone(res.url);
      showToast('Image uploaded! Remember to click Save.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Upload failed.', 'error');
    } finally {
      setUploadingField(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser?.uid || !firebaseUser?.email) return;
    setSaving(true);
    try {
      if (tab === 'branding') {
        await saveSettingsSection(
          'app',
          { ...brandForm, developerLogoUrl: '' },
          firebaseUser.uid,
          firebaseUser.email
        );
      } else if (tab === 'economy') {
        const parsedTiers = tiersInput
          .split(',')
          .map((s) => Number(s.trim()))
          .filter((n) => !Number.isNaN(n) && n > 0);
        const payload = {
          ...econForm,
          tiktokTaskRewardCoins: FIXED_TIKTOK_REWARD_COINS,
          paymentTiersRs: parsedTiers.length > 0 ? parsedTiers : [10, 20, 50, 100],
          promotionPackages: econForm.promotionPackages?.length
            ? econForm.promotionPackages
            : DEFAULT_PROMOTION_PACKAGES,
        };
        await saveSettingsSection('economy', payload, firebaseUser.uid, firebaseUser.email);
      } else if (tab === 'payment') {
        await saveSettingsSection('payment', payForm, firebaseUser.uid, firebaseUser.email);
      } else if (tab === 'integrations') {
        await saveSettingsSection('integrations', intForm, firebaseUser.uid, firebaseUser.email);
      } else if (tab === 'texts') {
        await saveSettingsSection('texts', textForm, firebaseUser.uid, firebaseUser.email);
      }
      showToast('Settings saved to Firestore!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to save settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
          Platform Settings
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Every business rule, branding detail, eSewa account, and API integration is configurable live here.
        </p>
      </div>

      <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-x-auto">
        {(
          [
            ['branding', 'Branding & Links'],
            ['economy', 'Economy & Rates'],
            ['payment', 'eSewa / Khalti QR'],
            ['integrations', 'Storage & ImgBB'],
            ['texts', 'Legal Texts'],
          ] as [TabKey, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition ${
              tab === key
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <form
        onSubmit={handleSave}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5"
      >
        {tab === 'branding' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">App Name</label>
                <input
                  type="text"
                  required
                  value={brandForm.appName}
                  onChange={(e) => setBrandForm({ ...brandForm, appName: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Support Email</label>
                <input
                  type="email"
                  value={brandForm.supportEmail}
                  onChange={(e) => setBrandForm({ ...brandForm, supportEmail: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Tagline (English)</label>
                <input
                  type="text"
                  value={brandForm.taglineEn}
                  onChange={(e) => setBrandForm({ ...brandForm, taglineEn: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Tagline (नेपाली)</label>
                <input
                  type="text"
                  value={brandForm.taglineNe}
                  onChange={(e) => setBrandForm({ ...brandForm, taglineNe: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-500">
                App &amp; Installed PWA Logo (empty = Np Task default)
              </label>
              <div className="flex items-center gap-3">
                <img
                  src={
                    brandForm.logoUrl && isSafeAssetUrl(brandForm.logoUrl)
                      ? brandForm.logoUrl
                      : APP_LOGO_PATH
                  }
                  alt="App Logo Preview"
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                />
                <div className="flex-1 flex gap-2">
                  <input
                    type="text"
                    value={brandForm.logoUrl}
                    onChange={(e) => setBrandForm({ ...brandForm, logoUrl: e.target.value })}
                    placeholder={APP_LOGO_PATH}
                    className="flex-1 min-w-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                  />
                  <label className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold cursor-pointer shrink-0">
                    <Upload className="w-3.5 h-3.5" />
                    {uploadingField === 'logo' ? '...' : 'Upload'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleImageUpload(f, (url) => setBrandForm((p) => ({ ...p, logoUrl: url })), 'logo');
                      }}
                    />
                  </label>
                </div>
              </div>
              {brandForm.logoUrl && (
                <button
                  type="button"
                  onClick={() => setBrandForm((p) => ({ ...p, logoUrl: '' }))}
                  className="text-[11px] font-semibold text-[#003893] dark:text-blue-400 hover:underline"
                >
                  Reset to default Np Task logo
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Primary Color</label>
                <input
                  type="color"
                  value={brandForm.primaryColor}
                  onChange={(e) => setBrandForm({ ...brandForm, primaryColor: e.target.value })}
                  className="h-10 w-full rounded-xl border border-slate-200 dark:border-slate-700 p-1"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Secondary Color</label>
                <input
                  type="color"
                  value={brandForm.secondaryColor}
                  onChange={(e) => setBrandForm({ ...brandForm, secondaryColor: e.target.value })}
                  className="h-10 w-full rounded-xl border border-slate-200 dark:border-slate-700 p-1"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Accent Color</label>
                <input
                  type="color"
                  value={brandForm.accentColor}
                  onChange={(e) => setBrandForm({ ...brandForm, accentColor: e.target.value })}
                  className="h-10 w-full rounded-xl border border-slate-200 dark:border-slate-700 p-1"
                />
              </div>
            </div>

            {/* App Typography & Free Google Font Switcher */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-[#003893]/10 text-[#003893] dark:text-blue-400 flex items-center justify-center">
                    <Type className="w-4 h-4" />
                  </div>
                  <div>
                    <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                      App Font Family (Live Switcher)
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Free online Google Fonts with clean Nepali &amp; English rendering. Click a card and Save Changes.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {FONT_PRESETS.map((preset) => {
                  const selected = (brandForm.fontPreset || DEFAULT_FONT_PRESET) === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setBrandForm({ ...brandForm, fontPreset: preset.id })}
                      style={{ fontFamily: preset.cssFamily }}
                      className={`text-left rounded-xl border p-3 transition cursor-pointer ${
                        selected
                          ? 'border-[#003893] bg-white dark:bg-slate-900 ring-2 ring-[#003893]/20 shadow-xs'
                          : 'border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/60 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                          {preset.name}
                        </span>
                        {selected ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-[#003893] text-white px-2 py-0.5 text-[10px] font-bold">
                            <Check className="w-3 h-3" />
                            Active
                          </span>
                        ) : (
                          <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                            {preset.tag}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs font-semibold text-slate-700 dark:text-slate-200">
                        Np Task · कार्य पूरा गर्नुहोस् · +150 Coins
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
                        {preset.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-extrabold text-emerald-800 dark:text-emerald-300 uppercase tracking-wider">
                  WhatsApp Group &amp; Support Link
                </p>
                {brandForm.whatsappUrl && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (!firebaseUser?.uid || !firebaseUser?.email) return;
                      const updated = { ...brandForm, whatsappUrl: '', whatsappGroupName: '' };
                      setBrandForm(updated);
                      await saveSettingsSection('app', updated, firebaseUser.uid, firebaseUser.email);
                      showToast('WhatsApp Group link deleted.', 'info');
                    }}
                    className="inline-flex items-center gap-1 text-xs font-bold text-rose-600 dark:text-rose-400 hover:underline"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete WhatsApp Group
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">
                    WhatsApp Group Name
                  </label>
                  <input
                    type="text"
                    value={brandForm.whatsappGroupName || ''}
                    onChange={(e) => setBrandForm({ ...brandForm, whatsappGroupName: e.target.value })}
                    placeholder="Np Task Official Community"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">
                    WhatsApp Group / Support URL (blank = hidden)
                  </label>
                  <input
                    type="url"
                    value={brandForm.whatsappUrl}
                    onChange={(e) => setBrandForm({ ...brandForm, whatsappUrl: e.target.value })}
                    placeholder="https://chat.whatsapp.com/..."
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Telegram URL</label>
              <input
                type="url"
                value={brandForm.telegramUrl}
                onChange={(e) => setBrandForm({ ...brandForm, telegramUrl: e.target.value })}
                placeholder="https://t.me/..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  Custom Referral Invite Base URL (blank = app default)
                </label>
                <input
                  type="url"
                  value={brandForm.customReferralUrl || ''}
                  onChange={(e) => setBrandForm({ ...brandForm, customReferralUrl: e.target.value })}
                  placeholder="https://your-domain.com/?ref={CODE}"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  Referral URL Mode
                </label>
                <select
                  value={brandForm.customReferralMode || 'append_code'}
                  onChange={(e) =>
                    setBrandForm({
                      ...brandForm,
                      customReferralMode: e.target.value as 'append_code' | 'exact',
                    })
                  }
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                >
                  <option value="append_code">Append ?ref=CODE</option>
                  <option value="exact">Use Exact URL</option>
                </select>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <label className="flex items-center gap-2.5 text-sm font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={brandForm.announcementEnabled}
                  onChange={(e) => setBrandForm({ ...brandForm, announcementEnabled: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Show Scrolling NOTICE Marquee Bar in User App
              </label>
              <input
                type="text"
                value={brandForm.announcementBanner}
                onChange={(e) => setBrandForm({ ...brandForm, announcementBanner: e.target.value })}
                placeholder="Scrolling notice bar text (e.g. Use one account per device...)"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm"
              />
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <label className="flex items-center gap-2.5 text-sm font-semibold text-rose-600 dark:text-rose-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={brandForm.maintenanceMode}
                  onChange={(e) => setBrandForm({ ...brandForm, maintenanceMode: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Enable Maintenance Mode (locks non-admin users out)
              </label>
              <input
                type="text"
                value={brandForm.maintenanceMessage}
                onChange={(e) => setBrandForm({ ...brandForm, maintenanceMessage: e.target.value })}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm"
              />
            </div>
          </div>
        )}

        {tab === 'economy' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  Coins per Rs 1 NPR
                </label>
                <input
                  type="number"
                  min={1}
                  value={econForm.coinsPerRupee}
                  onChange={(e) => setEconForm({ ...econForm, coinsPerRupee: Number(e.target.value) })}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  Min Withdrawal (Rs)
                </label>
                <input
                  type="number"
                  min={1}
                  value={econForm.minWithdrawRs}
                  onChange={(e) => setEconForm({ ...econForm, minWithdrawRs: Number(e.target.value) })}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  Withdrawal Fee (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={econForm.withdrawalFeePercent}
                  onChange={(e) => setEconForm({ ...econForm, withdrawalFeePercent: Number(e.target.value) })}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono-num"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  Referral Commission (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={econForm.referralCommissionPercent}
                  onChange={(e) => setEconForm({ ...econForm, referralCommissionPercent: Number(e.target.value) })}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  User Task Platform Fee (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={econForm.userTaskPlatformFeePercent}
                  onChange={(e) => setEconForm({ ...econForm, userTaskPlatformFeePercent: Number(e.target.value) })}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono-num"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  eSewa Task Payment Tiers (Rs, comma-separated)
                </label>
                <input
                  type="text"
                  value={tiersInput}
                  onChange={(e) => setTiersInput(e.target.value)}
                  placeholder="50, 100, 250, 500"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  Min Reward per Completion (Coins)
                </label>
                <input
                  type="number"
                  min={1}
                  value={econForm.minUserTaskRewardCoins}
                  onChange={(e) => setEconForm({ ...econForm, minUserTaskRewardCoins: Number(e.target.value) })}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono-num"
                />
              </div>
            </div>

            <div className="space-y-2.5 pt-2">
              <label className="flex items-center gap-2.5 text-sm font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={econForm.onePendingWithdrawalOnly}
                  onChange={(e) => setEconForm({ ...econForm, onePendingWithdrawalOnly: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Allow only 1 pending withdrawal per user at a time
              </label>
              <label className="flex items-center gap-2.5 text-sm font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={econForm.allowCustomPaymentAmount}
                  onChange={(e) => setEconForm({ ...econForm, allowCustomPaymentAmount: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Allow custom NPR amounts on eSewa task/top-up payments
              </label>
              <label className="flex items-center gap-2.5 text-sm font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={econForm.referralBonusPaidByPlatform}
                  onChange={(e) => setEconForm({ ...econForm, referralBonusPaidByPlatform: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Referral bonus paid by platform (without reducing friend&apos;s payout)
              </label>
            </div>

            {/* Watch Ad Settings */}
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <p className="text-xs font-extrabold text-[#003893] dark:text-blue-400 uppercase tracking-wider">
                Watch Ad Section Rules
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">Reward (Coins)</label>
                  <input
                    type="number"
                    min={1}
                    value={econForm.watchAdRewardCoins ?? 10}
                    onChange={(e) => setEconForm({ ...econForm, watchAdRewardCoins: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">Cooldown (Sec)</label>
                  <input
                    type="number"
                    min={10}
                    value={econForm.watchAdCooldownSec ?? 60}
                    onChange={(e) => setEconForm({ ...econForm, watchAdCooldownSec: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">Ad Duration (Sec)</label>
                  <input
                    type="number"
                    min={10}
                    value={econForm.watchAdDurationSec ?? 30}
                    onChange={(e) => setEconForm({ ...econForm, watchAdDurationSec: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">Daily Slots</label>
                  <input
                    type="number"
                    min={1}
                    max={25}
                    value={econForm.watchAdDailySlots ?? 5}
                    onChange={(e) => setEconForm({ ...econForm, watchAdDailySlots: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono-num"
                  />
                </div>
              </div>
            </div>

            {/* Tap Tap Challenge Settings */}
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <p className="text-xs font-extrabold text-[#DC143C] uppercase tracking-wider">
                Tap Tap Challenge Rules
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">Target Taps</label>
                  <input
                    type="number"
                    min={10}
                    value={econForm.tapChallengeTargetTaps ?? 50}
                    onChange={(e) => setEconForm({ ...econForm, tapChallengeTargetTaps: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">Reward (Coins)</label>
                  <input
                    type="number"
                    min={1}
                    value={econForm.tapChallengeRewardCoins ?? 25}
                    onChange={(e) => setEconForm({ ...econForm, tapChallengeRewardCoins: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">Direct Ad Interval (Taps)</label>
                  <input
                    type="number"
                    min={2}
                    value={econForm.tapChallengeLinkInterval ?? 10}
                    onChange={(e) => setEconForm({ ...econForm, tapChallengeLinkInterval: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">Daily Limit</label>
                  <input
                    type="number"
                    min={1}
                    max={25}
                    value={econForm.tapChallengeDailyLimit ?? 5}
                    onChange={(e) => setEconForm({ ...econForm, tapChallengeDailyLimit: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono-num"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  Tap Challenge Direct Ad URL
                </label>
                <input
                  type="url"
                  value={econForm.tapChallengeDirectUrl || ''}
                  onChange={(e) => setEconForm({ ...econForm, tapChallengeDirectUrl: e.target.value })}
                  placeholder="https://asiafilm.org/4/00c12b4fab0d77031585e997c84281cc"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm font-mono-num"
                />
              </div>
            </div>
          </div>
        )}

        {tab === 'payment' && (
          <div className="space-y-5">
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-4 space-y-3">
              <p className="text-xs font-extrabold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                eSewa Receiver Details
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">
                    Admin eSewa ID / Mobile Number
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
                  eSewa QR Code Image URL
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
                    {uploadingField === 'qr' ? '...' : 'Upload QR'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleImageUpload(f, (url) => setPayForm((p) => ({ ...p, esewaQrUrl: url })), 'qr');
                      }}
                    />
                  </label>
                </div>
                {payForm.esewaQrUrl && isSafeAssetUrl(payForm.esewaQrUrl) && (
                  <img
                    src={payForm.esewaQrUrl}
                    alt="eSewa QR Preview"
                    referrerPolicy="no-referrer"
                    className="mt-3 w-28 h-28 rounded-xl object-contain bg-white p-1.5 border border-slate-200"
                  />
                )}
              </div>
            </div>

            <div className="rounded-xl border border-purple-200 dark:border-purple-900/60 bg-purple-50/40 dark:bg-purple-950/20 p-4 space-y-3">
              <p className="text-xs font-extrabold uppercase tracking-wider text-purple-800 dark:text-purple-300">
                Khalti Receiver Details
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">
                    Admin Khalti ID / Mobile Number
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
                  Khalti QR Code Image URL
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
                    {uploadingField === 'khalti_qr' ? '...' : 'Upload QR'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleImageUpload(f, (url) => setPayForm((p) => ({ ...p, khaltiQrUrl: url })), 'khalti_qr');
                      }}
                    />
                  </label>
                </div>
                {payForm.khaltiQrUrl && isSafeAssetUrl(payForm.khaltiQrUrl) && (
                  <img
                    src={payForm.khaltiQrUrl}
                    alt="Khalti QR Preview"
                    referrerPolicy="no-referrer"
                    className="mt-3 w-28 h-28 rounded-xl object-contain bg-white p-1.5 border border-slate-200"
                  />
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                Payment Instructions (English)
              </label>
              <textarea
                rows={3}
                value={payForm.paymentInstructionsEn}
                onChange={(e) => setPayForm({ ...payForm, paymentInstructionsEn: e.target.value })}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                Payment Instructions (नेपाली)
              </label>
              <textarea
                rows={3}
                value={payForm.paymentInstructionsNe}
                onChange={(e) => setPayForm({ ...payForm, paymentInstructionsNe: e.target.value })}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>
        )}

        {tab === 'integrations' && (
          <div className="space-y-4">
            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 p-3.5 text-xs text-emerald-900 dark:text-emerald-200">
              <strong>Firebase Database &amp; Storage Connected:</strong> Project <span className="font-mono-num">nimble-world-r7c1c</span> handles all real-time data, authentication, and Admin Video Ad uploads automatically with zero extra keys needed.
            </div>

            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 p-3.5 text-xs text-amber-900 dark:text-amber-200">
              Note: Task &amp; eSewa screenshots upload directly to ImgBB. Enter your ImgBB API key below (saved securely in Firestore) or set <span className="font-mono-num font-bold">VITE_IMGBB_API_KEY</span> in Vercel Environment Variables.
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">ImgBB API Key</label>
              <input
                type="text"
                value={intForm.imgbbApiKey}
                onChange={(e) => setIntForm({ ...intForm, imgbbApiKey: e.target.value })}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono-num"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">ImgBB Upload Endpoint</label>
              <input
                type="url"
                value={intForm.imgbbEndpoint}
                onChange={(e) => setIntForm({ ...intForm, imgbbEndpoint: e.target.value })}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono-num"
              />
            </div>
          </div>
        )}

        {tab === 'texts' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Terms Title (EN)</label>
                <input
                  type="text"
                  value={textForm.termsTitleEn}
                  onChange={(e) => setTextForm({ ...textForm, termsTitleEn: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Terms Title (NE)</label>
                <input
                  type="text"
                  value={textForm.termsTitleNe}
                  onChange={(e) => setTextForm({ ...textForm, termsTitleNe: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Terms &amp; Conditions (English)</label>
              <textarea
                rows={5}
                value={textForm.termsBodyEn}
                onChange={(e) => setTextForm({ ...textForm, termsBodyEn: e.target.value })}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">Terms &amp; Conditions (नेपाली)</label>
              <textarea
                rows={5}
                value={textForm.termsBodyNe}
                onChange={(e) => setTextForm({ ...textForm, termsBodyNe: e.target.value })}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Privacy Policy (EN)</label>
                <textarea
                  rows={3}
                  value={textForm.privacyBodyEn}
                  onChange={(e) => setTextForm({ ...textForm, privacyBodyEn: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Privacy Policy (NE)</label>
                <textarea
                  rows={3}
                  value={textForm.privacyBodyNe}
                  onChange={(e) => setTextForm({ ...textForm, privacyBodyNe: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                />
              </div>
            </div>
          </div>
        )}

        <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-xl bg-[#003893] hover:bg-[#002c75] text-white px-5 py-2.5 text-sm font-bold min-h-[44px] disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>
    </div>
  );
};
