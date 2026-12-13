import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarCheck,
  Camera,
  CheckSquare,
  Code2,
  Download,
  ExternalLink,
  FileText,
  Globe,
  History,
  LogOut,
  MessageCircle,
  MessageSquare,
  Moon,
  Shield,
  Sun,
  Wallet,
  X,
} from 'lucide-react';
import { collection, doc, onSnapshot, orderBy, query, serverTimestamp, updateDoc, where } from 'firebase/firestore';
import { useAuth } from '../../contexts/AuthContext';
import { useI18n } from '../../contexts/I18nContext';
import { useSettings } from '../../contexts/SettingsContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useToast } from '../../contexts/ToastContext';
import { triggerInstallGuide, usePWAInstall } from '../../hooks/usePWAInstall';
import { db } from '../../lib/firebase';
import { uploadScreenshotToImgBB } from '../../lib/imgbb';
import { coinsToRs, formatCoins, formatRs, formatTimestamp, isSafeHttpUrl } from '../../lib/utils';
import { updateUserProfileInfo } from '../../services/firestoreService';
import { AdCarousel } from '../../components/AdCarousel';
import { CoinIcon } from '../../components/Illustrations';
import type { CheckinClaim, TaskSubmission, WithdrawalRequest } from '../../types/models';

type HistoryTab = 'tasks' | 'withdrawals' | 'checkins';

export const ProfilePage: React.FC = () => {
  const { profile, isAdmin, logout } = useAuth();
  const { lang, setLang, t } = useI18n();
  const { theme, setTheme } = useTheme();
  const { app, economy, integrations, texts } = useSettings();
  const { showToast } = useToast();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [photoURL, setPhotoURL] = useState(profile?.photoURL || '');
  const [esewaNumber, setEsewaNumber] = useState(profile?.esewaNumber || '');
  const [esewaName, setEsewaName] = useState(profile?.esewaName || '');
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [legalTab, setLegalTab] = useState<'terms' | 'privacy' | null>(null);
  const [devModalOpen, setDevModalOpen] = useState(false);

  const [historyTab, setHistoryTab] = useState<HistoryTab>('tasks');
  const [submissions, setSubmissions] = useState<TaskSubmission[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [checkins, setCheckins] = useState<CheckinClaim[]>([]);

  const photoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDisplayName(profile?.displayName || '');
    setPhotoURL(profile?.photoURL || '');
    setEsewaNumber(profile?.esewaNumber || '');
    setEsewaName(profile?.esewaName || '');
  }, [profile]);

  useEffect(() => {
    if (!profile?.uid) return;
    const u1 = onSnapshot(
      query(collection(db, 'submissions'), where('userId', '==', profile.uid), orderBy('createdAt', 'desc')),
      (snap) => setSubmissions(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TaskSubmission, 'id'>) }))),
      () => setSubmissions([])
    );
    const u2 = onSnapshot(
      query(collection(db, 'withdrawals'), where('userId', '==', profile.uid), orderBy('createdAt', 'desc')),
      (snap) => setWithdrawals(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WithdrawalRequest, 'id'>) }))),
      () => setWithdrawals([])
    );
    const u3 = onSnapshot(
      query(collection(db, 'checkins'), where('userId', '==', profile.uid), orderBy('nepalDayIndex', 'desc')),
      (snap) => setCheckins(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CheckinClaim, 'id'>) }))),
      () => setCheckins([])
    );
    return () => {
      u1();
      u2();
      u3();
    };
  }, [profile?.uid]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !profile?.uid) return;
    setUploadingPhoto(true);
    try {
      const res = await uploadScreenshotToImgBB(file, {
        apiKey: integrations.imgbbApiKey,
        endpoint: integrations.imgbbEndpoint,
      });
      setPhotoURL(res.url);
      await updateUserProfileInfo({
        uid: profile.uid,
        displayName: displayName || profile.displayName,
        photoURL: res.url,
        esewaNumber,
        esewaName,
      });
      showToast(lang === 'ne' ? 'प्रोफाइल फोटो अपडेट भयो।' : 'Profile photo updated!', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not upload photo.', 'error');
    } finally {
      setUploadingPhoto(false);
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile?.uid) return;
    setSaving(true);
    try {
      await updateUserProfileInfo({
        uid: profile.uid,
        displayName,
        photoURL,
        esewaNumber,
        esewaName,
      });
      showToast(lang === 'ne' ? 'प्रोफाइल सुरक्षित गरियो।' : 'Profile & eSewa details saved.', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Could not update profile.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleLangChange = async (next: 'en' | 'ne') => {
    setLang(next);
    if (profile?.uid) {
      await updateDoc(doc(db, 'users', profile.uid), {
        language: next,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
  };

  const handleThemeChange = async (next: 'light' | 'dark') => {
    setTheme(next);
    if (profile?.uid) {
      await updateDoc(doc(db, 'users', profile.uid), {
        theme: next,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
  };

  const balance = profile?.coinBalance || 0;
  const lifetime = profile?.lifetimeCoins || 0;
  const whatsappUrl = (app.whatsappUrl || '').trim();
  const hasWhatsapp = Boolean(whatsappUrl && isSafeHttpUrl(whatsappUrl));

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
        {t('profileTitle')}
      </h1>

      {/* User Card with Photo Upload */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex items-center gap-4">
        <div className="relative shrink-0">
          <div className="w-16 h-16 rounded-2xl bg-[#003893] text-white flex items-center justify-center text-xl font-extrabold overflow-hidden">
            {photoURL && isSafeHttpUrl(photoURL) ? (
              <img
                src={photoURL}
                alt={profile?.displayName || 'Profile'}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              (profile?.displayName || 'N').charAt(0).toUpperCase()
            )}
          </div>
          <input
            ref={photoInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => void handlePhotoUpload(e)}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploadingPhoto}
            onClick={() => photoInputRef.current?.click()}
            title={lang === 'ne' ? 'फोटो बदल्नुहोस्' : 'Change Photo'}
            className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-full bg-[#F5B301] text-slate-950 border-2 border-white dark:border-slate-900 flex items-center justify-center shadow"
          >
            <Camera className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="min-w-0 flex-1">
          <p className="text-base font-bold text-slate-900 dark:text-white truncate">
            {profile?.displayName}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{profile?.email}</p>
          <p className="text-xs text-slate-500 mt-0.5 font-mono-num">
            Referral Code: <strong>{profile?.referralCode}</strong>
          </p>
          {uploadingPhoto && (
            <p className="text-[11px] font-semibold text-[#003893] dark:text-blue-400 mt-1">
              Uploading photo...
            </p>
          )}
        </div>

        {isAdmin && (
          <Link
            to="/admin"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#DC143C] text-white px-3.5 py-2 text-xs font-bold shrink-0"
          >
            <Shield className="w-3.5 h-3.5" />
            Admin
          </Link>
        )}
      </div>

      {/* Coin Balance Overview */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">{t('availableBalance')}</p>
          <p className="mt-1 text-xl font-extrabold font-mono-num text-slate-900 dark:text-white flex items-center gap-1.5">
            <CoinIcon className="w-5 h-5" />
            {formatCoins(balance)}
          </p>
          <p className="text-xs font-mono-num text-emerald-600 dark:text-emerald-400">
            {formatRs(coinsToRs(balance, economy.coinsPerRupee))}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">{t('lifetimeEarned')}</p>
          <p className="mt-1 text-xl font-extrabold font-mono-num text-[#003893] dark:text-blue-400">
            {formatCoins(lifetime)}
          </p>
          <p className="text-xs text-slate-500">All verified earnings</p>
        </div>
      </div>

      {/* Profile Edit & Saved eSewa */}
      <form
        onSubmit={handleSaveProfile}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
      >
        <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
          Edit Profile &amp; Payout Details (eSewa / Khalti)
        </h2>
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">
              {lang === 'ne' ? 'प्रयोगकर्ता नाम' : 'Display Name'}
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                {t('esewaNumber')}
              </label>
              <input
                type="text"
                value={esewaNumber}
                onChange={(e) => setEsewaNumber(e.target.value)}
                placeholder={t('esewaNumber')}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono-num"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-500 mb-1">
                {t('esewaName')}
              </label>
              <input
                type="text"
                value={esewaName}
                onChange={(e) => setEsewaName(e.target.value)}
                placeholder={t('esewaName')}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm"
              />
            </div>
          </div>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-gradient-to-r from-[#FF7A00] to-[#F97316] hover:brightness-105 text-white px-5 py-2.5 text-xs font-extrabold min-h-[42px] shadow-xs"
        >
          {saving ? t('loading') : t('save')}
        </button>
      </form>

      {/* Account History Tabs */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <History className="w-4 h-4 text-[#003893] dark:text-blue-400" />
            {lang === 'ne' ? 'मेरो इतिहास' : 'Account History'}
          </h2>
          <div className="flex gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setHistoryTab('tasks')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold ${
                historyTab === 'tasks' ? 'bg-white dark:bg-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              <CheckSquare className="w-3.5 h-3.5" />
              Tasks ({submissions.length})
            </button>
            <button
              type="button"
              onClick={() => setHistoryTab('withdrawals')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold ${
                historyTab === 'withdrawals' ? 'bg-white dark:bg-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              <Wallet className="w-3.5 h-3.5" />
              Withdraws ({withdrawals.length})
            </button>
            <button
              type="button"
              onClick={() => setHistoryTab('checkins')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold ${
                historyTab === 'checkins' ? 'bg-white dark:bg-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              <CalendarCheck className="w-3.5 h-3.5" />
              Check-in ({checkins.length})
            </button>
          </div>
        </div>

        <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {historyTab === 'tasks' &&
            (submissions.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">No task proofs submitted yet.</p>
            ) : (
              submissions.slice(0, 15).map((s) => (
                <div key={s.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-white truncate">{s.taskTitle}</p>
                    <p className="text-slate-500 capitalize">
                      {s.status} · {formatTimestamp(s.createdAt)}
                    </p>
                  </div>
                  <span className="font-mono-num font-bold text-amber-600 dark:text-amber-400 shrink-0">
                    +{formatCoins(s.rewardCoins)}
                  </span>
                </div>
              ))
            ))}

          {historyTab === 'withdrawals' &&
            (withdrawals.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">No withdrawal requests yet.</p>
            ) : (
              withdrawals.slice(0, 15).map((w) => (
                <div key={w.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-white truncate">
                      {w.payoutMethod === 'khalti' ? 'Khalti' : 'eSewa'}: {w.esewaNumber}
                    </p>
                    <p className="text-slate-500 capitalize">
                      {w.status} · {formatTimestamp(w.createdAt)}
                    </p>
                  </div>
                  <span className="font-mono-num font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                    {formatRs(w.netRs ?? w.amountRs)}
                  </span>
                </div>
              ))
            ))}

          {historyTab === 'checkins' &&
            (checkins.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">No check-ins yet.</p>
            ) : (
              checkins.slice(0, 15).map((c) => (
                <div key={c.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <span className="font-mono-num text-slate-700 dark:text-slate-300">
                    {c.nepalDate} · Day {c.streakDay}
                  </span>
                  <span className="font-mono-num font-bold text-emerald-600 dark:text-emerald-400">
                    +{formatCoins(c.rewardCoins)}
                  </span>
                </div>
              ))
            ))}
        </div>
      </div>

      {/* Language & Theme */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-sm font-semibold">
            <Globe className="w-4 h-4 text-[#003893] dark:text-blue-400" />
            <span>{t('languageLabel')}</span>
          </div>
          <div className="flex gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => void handleLangChange('en')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                lang === 'en' ? 'bg-white dark:bg-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              English
            </button>
            <button
              type="button"
              onClick={() => void handleLangChange('ne')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                lang === 'ne' ? 'bg-white dark:bg-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              नेपाली
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5 text-sm font-semibold">
            {theme === 'dark' ? (
              <Moon className="w-4 h-4 text-amber-400" />
            ) : (
              <Sun className="w-4 h-4 text-amber-500" />
            )}
            <span>{t('themeLabel')}</span>
          </div>
          <div className="flex gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => void handleThemeChange('light')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                theme === 'light' ? 'bg-white dark:bg-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              {t('lightMode')}
            </button>
            <button
              type="button"
              onClick={() => void handleThemeChange('dark')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                theme === 'dark' ? 'bg-white dark:bg-slate-900 shadow-xs' : 'text-slate-500'
              }`}
            >
              {t('darkMode')}
            </button>
          </div>
        </div>

        {!isInstalled && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <button
              type="button"
              data-no-direct-ad="true"
              onClick={async () => {
                const outcome = await install();
                if (outcome === 'accepted') {
                  showToast(
                    lang === 'ne' ? `${app.appName || 'Np Task'} इन्स्टल भयो!` : `${app.appName || 'Np Task'} installed!`,
                    'success'
                  );
                } else if (outcome === 'unavailable') {
                  triggerInstallGuide(true);
                }
              }}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#003893] hover:bg-[#002c75] text-white py-2.5 px-4 text-sm font-semibold min-h-[44px] cursor-pointer transition"
            >
              <Download className="w-4 h-4" />
              {isInstallable
                ? t('installApp')
                : lang === 'ne'
                ? 'होम स्क्रिनमा इन्स्टल गर्नुहोस्'
                : 'Install / Add to Home Screen'}
            </button>
            {isIOS && (
              <p className="text-xs text-slate-500">
                iPhone/iPad: Tap Safari&apos;s Share button → &quot;Add to Home Screen&quot; to install{' '}
                {app.appName || 'Np Task'}.
              </p>
            )}
          </div>
        )}
      </div>

      {/* Support, WhatsApp Group, Legal & Developer Details */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">{t('supportSection')}</h2>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/messages"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#003893] text-white px-3.5 py-2 text-xs font-semibold min-h-[38px]"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            {t('navMessages')}
          </Link>
          {hasWhatsapp && (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/30 px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400 min-h-[38px]"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              {app.whatsappGroupName || t('joinWhatsapp')}
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
          <Link
            to="/rules"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold min-h-[38px]"
          >
            <FileText className="w-3.5 h-3.5 text-[#FF7A00]" />
            Rules &amp; Guide
          </Link>
          <button
            type="button"
            onClick={() => setLegalTab('terms')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold min-h-[38px]"
          >
            <FileText className="w-3.5 h-3.5" />
            Terms &amp; Conditions
          </button>
          <Link
            to="/privacy"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold min-h-[38px]"
          >
            <FileText className="w-3.5 h-3.5" />
            Privacy Policy
          </Link>
          <button
            type="button"
            onClick={() => setDevModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold min-h-[38px]"
          >
            <Code2 className="w-3.5 h-3.5" />
            {t('developerDetails')}
          </button>
          {app.telegramUrl && isSafeHttpUrl(app.telegramUrl) && (
            <a
              href={app.telegramUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold min-h-[38px]"
            >
              Telegram <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
        {app.supportEmail && (
          <p className="text-xs text-slate-500">Support email: {app.supportEmail}</p>
        )}
      </div>

      {/* Profile Sponsored Ads Placement */}
      <section className="space-y-3">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">
          {t('sponsoredAds')}
        </h2>
        <AdCarousel placement="profile" limitCount={4} />
      </section>

      {/* Sign Out */}
      <div className="flex items-center justify-between pt-2">
        <span className="text-xs text-slate-400 font-medium">{app.appName || 'Np Task'}</span>
        <button
          type="button"
          data-no-direct-ad="true"
          onClick={() => void logout()}
          className="inline-flex items-center gap-2 rounded-xl border border-rose-200 dark:border-rose-900 px-4 py-2.5 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 min-h-[42px]"
        >
          <LogOut className="w-4 h-4" />
          {t('logout')}
        </button>
      </div>

      {/* Legal Modal */}
      {legalTab && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="max-w-lg w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h3 className="text-lg font-bold">
              {legalTab === 'terms'
                ? lang === 'ne'
                  ? texts.termsTitleNe
                  : texts.termsTitleEn
                : 'Privacy Policy'}
            </h3>
            <div className="max-h-72 overflow-y-auto text-sm text-slate-600 dark:text-slate-300 whitespace-pre-line leading-relaxed">
              {legalTab === 'terms'
                ? lang === 'ne'
                  ? texts.termsBodyNe
                  : texts.termsBodyEn
                : lang === 'ne'
                ? texts.privacyBodyNe
                : texts.privacyBodyEn}
            </div>
            <button
              type="button"
              onClick={() => setLegalTab(null)}
              className="w-full rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 py-2.5 text-sm font-semibold"
            >
              {t('close')}
            </button>
          </div>
        </div>
      )}

      {/* Developer Details Modal */}
      {devModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="max-w-sm w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 text-center">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">{t('developerDetails')}</h3>
              <button
                type="button"
                onClick={() => setDevModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="w-12 h-12 rounded-2xl bg-[#003893]/10 text-[#003893] dark:text-blue-400 flex items-center justify-center mx-auto">
              <Code2 className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <p className="text-lg font-extrabold text-slate-900 dark:text-white">
                Developer by Bivix
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {app.appName || 'Np Task'} · Built for Nepali mobile creators &amp; earners.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setDevModalOpen(false)}
              className="w-full rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 py-2.5 text-sm font-semibold"
            >
              {t('close')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
