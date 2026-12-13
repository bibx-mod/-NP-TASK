import React, { useEffect, useLayoutEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  CalendarCheck,
  CheckSquare,
  ChevronRight,
  ClipboardCheck,
  Download,
  FileText,
  Hand,
  HelpCircle,
  Home,
  Link2,
  ListChecks,
  LogOut,
  Megaphone,
  Menu,
  Moon,
  PlusCircle,
  Shield,
  ShieldCheck,
  Sun,
  Trophy,
  User as UserIcon,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../contexts/I18nContext';
import { useSettings } from '../contexts/SettingsContext';
import { useTheme } from '../contexts/ThemeContext';
import { useToast } from '../contexts/ToastContext';
import { triggerInstallGuide, usePWAInstall } from '../hooks/usePWAInstall';
import { db } from '../lib/firebase';
import { coinsToRs, formatCoins, scrollPageToTop } from '../lib/utils';
import { BrandMark } from '../components/BrandMark';
import { CoinIcon } from '../components/Illustrations';
import { FloatingWhatsApp } from '../components/FloatingWhatsApp';
import { PWAInstallBanner } from '../components/PWAInstallBanner';
import { AutoVideoAds } from '../components/AutoVideoAds';
import { BannerAdWidget } from '../components/BannerAdWidget';
import { loadUserAdNetworks } from '../lib/adNetworkLoader';
import { attachDirectAdsListener } from '../lib/directAds';

const POST_LOGIN_AD_WARMUP_MS = 12000;

export const UserLayout: React.FC = () => {
  const { profile, isAdmin, logout } = useAuth();
  const { t, lang, setLang } = useI18n();
  const { app, economy } = useSettings();
  const { theme, toggleTheme } = useTheme();
  const { showToast } = useToast();
  const { isInstalled, isInstallable, install } = usePWAInstall();
  const location = useLocation();
  const navigate = useNavigate();

  const [unreadCount, setUnreadCount] = useState(0);
  const [adsArmed, setAdsArmed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [noticeModalOpen, setNoticeModalOpen] = useState(false);

  const handleInstallAction = async () => {
    setDrawerOpen(false);
    const outcome = await install();
    if (outcome === 'accepted') {
      showToast(
        lang === 'ne'
          ? 'एप होम स्क्रिनमा इन्स्टल हुँदैछ!'
          : 'Installing app to your home screen!',
        'success'
      );
    } else if (outcome === 'unavailable') {
      triggerInstallGuide(true);
    }
  };

  const appTitle = app.appName || 'Np Task';
  const coinBalance = Number(profile?.coinBalance || 0);
  const balanceRs = coinsToRs(coinBalance, economy.coinsPerRupee || 100);

  useEffect(() => {
    if (!profile?.uid) return;
    const q = query(
      collection(db, 'notifications'),
      where('userId', '==', profile.uid),
      where('read', '==', false)
    );
    const unsub = onSnapshot(
      q,
      (snap) => setUnreadCount(snap.size),
      () => setUnreadCount(0)
    );
    return () => unsub();
  }, [profile?.uid]);

  // Close drawer and snap to top on route / query change
  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname, location.search]);

  useLayoutEffect(() => {
    scrollPageToTop();
  }, [location.pathname, location.search]);

  // Close drawer on Escape
  useEffect(() => {
    if (!drawerOpen) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  // Wait strictly 15 seconds after user is logged in and inside User App before arming ads
  useEffect(() => {
    setAdsArmed(false);
    if (!profile?.uid || profile?.banned || (app.maintenanceMode && !isAdmin)) {
      return undefined;
    }
    const timer = window.setTimeout(() => {
      setAdsArmed(true);
    }, POST_LOGIN_AD_WARMUP_MS);
    return () => window.clearTimeout(timer);
  }, [profile?.uid, profile?.banned, app.maintenanceMode, isAdmin]);

  // Activate external ad networks & direct links ONLY after 15s post-login warmup
  useEffect(() => {
    if (!adsArmed) return undefined;
    const cleanupNetworks = loadUserAdNetworks();
    const cleanupDirectAds = attachDirectAdsListener();
    return () => {
      cleanupNetworks();
      cleanupDirectAds();
    };
  }, [adsArmed]);

  if (app.maintenanceMode && !isAdmin) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f5f7fb] dark:bg-slate-950 p-6">
        <div className="max-w-md w-full rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center shadow-sm">
          <BrandMark size={56} className="mx-auto" />
          <h1 className="mt-4 text-xl font-extrabold text-slate-900 dark:text-white">
            Scheduled Maintenance
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            {app.maintenanceMessage}
          </p>
        </div>
      </div>
    );
  }

  if (profile?.banned) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f5f7fb] dark:bg-slate-950 p-6">
        <div className="max-w-md w-full rounded-3xl border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900 p-8 text-center shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h1 className="mt-4 text-xl font-extrabold text-slate-900 dark:text-white">
            Account Suspended
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            {profile.banReason || 'Your account has been suspended for policy violations.'}
          </p>
          <button
            type="button"
            data-no-direct-ad="true"
            onClick={() => void logout()}
            className="mt-6 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-5 py-2.5 text-sm font-bold min-h-[44px]"
          >
            {t('logout')}
          </button>
        </div>
      </div>
    );
  }

  const sidebarItems = [
    { to: '/', label: 'Tasks Dashboard', icon: ListChecks },
    { to: '/tasks', label: 'Available Tasks', icon: CheckSquare },
    { to: '/complete-links', label: 'Complete Links', icon: Link2 },
    { to: '/ads', label: 'Watch Ads', icon: Megaphone },
    { to: '/tap-challenge', label: 'Tap Tap Challenge', icon: Hand },
    { to: '/checkin', label: 'Daily Check-in', icon: CalendarCheck },
    { to: '/create-task', label: 'Promote Task', icon: PlusCircle },
    { to: '/submissions', label: 'My Proofs', icon: ClipboardCheck },
    { to: '/wallet', label: 'Wallet / Deposit', icon: Wallet },
    { to: '/referrals', label: 'Refer & Earn 10%', icon: Users },
    { to: '/leaderboard', label: 'Leaderboard', icon: Trophy },
    { to: '/notifications', label: 'Alerts', icon: Bell, badge: unreadCount },
    { to: '/profile', label: 'My Profile', icon: UserIcon },
    { to: '/rules', label: 'Rules & Guide', icon: FileText },
    { to: '/messages', label: 'Help & Support', icon: HelpCircle },
    { to: '/privacy', label: 'Privacy Policy', icon: ShieldCheck },
  ];

  const drawerMenuItems = [
    { to: '/', label: 'Tasks Dashboard', icon: ListChecks },
    { to: '/wallet', label: 'Wallet / Deposit', icon: Wallet },
    { to: '/wallet?tab=deposit', label: 'Deposit Money (QR)', icon: PlusCircle },
    { to: '/tasks', label: 'All Tasks', icon: CheckSquare },
    { to: '/complete-links', label: 'Complete Links', icon: Link2 },
    { to: '/ads', label: 'Watch Ads (+10 Coins)', icon: Megaphone },
    { to: '/tap-challenge', label: 'Tap Tap Challenge', icon: Hand },
    { to: '/checkin', label: 'Daily Check-in', icon: CalendarCheck },
    { to: '/create-task', label: 'Promote Task', icon: PlusCircle },
    { to: '/referrals', label: 'Refer & Earn 10%', icon: Users },
    { to: '/leaderboard', label: 'Top Earners', icon: Trophy },
    { to: '/profile', label: 'My Profile', icon: UserIcon },
    { to: '/rules', label: 'Rules & Guide', icon: FileText },
    { to: '/messages', label: 'Help & Support', icon: HelpCircle },
    { to: '/privacy', label: 'Privacy Policy', icon: ShieldCheck },
  ];

  const mobileTabs = [
    { to: '/', label: t('navHome'), icon: Home },
    { to: '/tasks', label: t('navTasks'), icon: CheckSquare },
    { to: '/create-task', label: 'Promote', icon: PlusCircle },
    { to: '/wallet', label: t('navWallet'), icon: Wallet },
    { to: '/profile', label: t('navProfile'), icon: UserIcon },
  ];

  const topLevelPaths = ['/', '/tasks', '/create-task', '/wallet', '/profile'];
  const isDeepRoute = !topLevelPaths.includes(location.pathname);

  const handleStepBack = () => {
    if (location.key !== 'default') {
      navigate(-1);
    } else {
      navigate('/');
    }
  };

  const noticeText =
    app.announcementBanner?.trim() ||
    'Use only one account per device. Submit genuine screenshots only — contact Help & Support if you need assistance.';
  const showNoticeBar = app.announcementEnabled !== false;

  const renderBrandWordmark = () => {
    if (appTitle.trim().toLowerCase() === 'np task') {
      return (
        <span className="font-extrabold text-lg tracking-tight truncate">
          <span className="text-slate-900 dark:text-white">Np</span>
          <span className="text-amber-500">Task</span>
        </span>
      );
    }
    return (
      <span className="font-extrabold text-lg tracking-tight text-slate-900 dark:text-white truncate">
        {appTitle}
      </span>
    );
  };

  return (
    <div className="min-h-screen bg-[#f5f7fb] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 z-30">
        <div className="dhaka-strip w-full" />
        <div className="h-14 px-5 flex items-center gap-3 border-b border-slate-100 dark:border-slate-800">
          <BrandMark size={34} className="rounded-full" />
          {renderBrandWordmark()}
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
          {sidebarItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition min-h-[42px] ${
                    isActive
                      ? 'bg-gradient-to-r from-[#FF7A00] to-[#F97316] text-white shadow-sm'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`
                }
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge ? (
                  <span className="text-xs font-mono-num font-bold text-[#DC143C] bg-rose-50 dark:bg-rose-950/60 px-1.5 py-0.5 rounded">
                    {item.badge}
                  </span>
                ) : null}
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
          {!isInstalled && (
            <button
              type="button"
              data-no-direct-ad="true"
              onClick={() => void handleInstallAction()}
              className="flex items-center justify-center gap-2 w-full rounded-xl bg-gradient-to-r from-[#FF7A00] to-[#F5B301] text-slate-950 py-2.5 px-3 text-xs font-extrabold hover:opacity-95 transition min-h-[42px] cursor-pointer shadow-xs"
            >
              <Download className="w-4 h-4" />
              {lang === 'ne' ? 'मोबाइल एप इन्स्टल गर्नुहोस्' : 'Install Mobile App'}
            </button>
          )}
          {isAdmin && (
            <NavLink
              to="/admin"
              className="flex items-center justify-center gap-2 w-full rounded-xl bg-[#DC143C] text-white py-2.5 px-3 text-xs font-bold hover:opacity-95 transition min-h-[40px]"
            >
              <Shield className="w-4 h-4" />
              {t('adminView')}
            </NavLink>
          )}
          <button
            type="button"
            data-no-direct-ad="true"
            onClick={() => void logout()}
            className="flex items-center justify-center gap-2 w-full rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 py-2.5 px-3 text-xs font-bold hover:bg-rose-100 dark:hover:bg-rose-950/60 transition min-h-[40px]"
          >
            <LogOut className="w-4 h-4" />
            Logout Account
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-screen w-full min-w-0">
        <PWAInstallBanner />

        {/* Sticky Android App Top Bar */}
        <header
          data-no-direct-ad="true"
          className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-3.5 sm:px-6 lg:px-8 flex items-center justify-between gap-3"
        >
          {/* Left: Back arrow on deep screens OR BrandMark + NpTask */}
          <div className="flex items-center gap-2.5 min-w-0">
            {isDeepRoute ? (
              <button
                type="button"
                data-no-direct-ad="true"
                onClick={handleStepBack}
                aria-label="Go back"
                className="p-2 -ml-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 min-w-[44px] min-h-[44px] flex items-center justify-center shrink-0 transition"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            ) : (
              <NavLink to="/" className="flex items-center gap-2.5 min-w-0">
                <BrandMark size={36} className="rounded-full shrink-0" />
                {renderBrandWordmark()}
              </NavLink>
            )}
            {isDeepRoute && (
              <span className="font-extrabold text-base tracking-tight text-slate-900 dark:text-white truncate">
                {sidebarItems.find((i) => i.to === location.pathname)?.label ||
                  (location.pathname.startsWith('/tasks/') ? 'Task Instructions' : appTitle)}
              </span>
            )}
          </div>

          {/* Right: Dual-line Coin + Rs Chip, Alerts Bell, Hamburger Drawer Trigger */}
          <div className="flex items-center gap-2 shrink-0">
            <NavLink
              to="/wallet"
              className="inline-flex items-center gap-2 rounded-2xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/70 px-3 py-1.5 min-h-[42px] hover:bg-amber-100/70 dark:hover:bg-amber-900/40 transition shadow-2xs"
            >
              <CoinIcon className="w-5 h-5 shrink-0" />
              <div className="text-right leading-none">
                <p className="font-mono-num text-xs font-extrabold text-amber-800 dark:text-amber-200">
                  {formatCoins(coinBalance)}
                </p>
                <p className="font-mono-num text-[10px] font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5">
                  {balanceRs.toFixed(2)} Rs
                </p>
              </div>
            </NavLink>

            {!isInstalled && (
              <button
                type="button"
                data-no-direct-ad="true"
                onClick={() => void handleInstallAction()}
                title={lang === 'ne' ? 'एप इन्स्टल गर्नुहोस्' : 'Install App'}
                className="inline-flex items-center gap-1 rounded-xl bg-[#DC143C] hover:bg-rose-700 px-2.5 sm:px-3 py-2 text-[11px] sm:text-xs font-extrabold text-white whitespace-nowrap min-h-[40px] sm:min-h-[42px] cursor-pointer transition shadow-2xs"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span>{isInstallable ? (lang === 'ne' ? 'इन्स्टल' : 'Install') : (lang === 'ne' ? 'इन्स्टल' : 'Install')}</span>
              </button>
            )}

            <NavLink
              to="/notifications"
              aria-label="Notifications"
              className="relative hidden sm:flex p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 min-w-[42px] min-h-[42px] items-center justify-center"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#DC143C]" />
              )}
            </NavLink>

            {isAdmin && (
              <NavLink
                to="/admin"
                className="lg:hidden inline-flex items-center gap-1 rounded-xl bg-[#DC143C] px-2.5 py-2 text-xs font-bold text-white whitespace-nowrap min-h-[42px]"
              >
                <Shield className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Admin</span>
              </NavLink>
            )}

            <button
              type="button"
              data-no-direct-ad="true"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open menu options"
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 min-w-[44px] min-h-[44px] flex items-center justify-center transition shadow-2xs cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
        </header>

        {/* Live Scrolling NOTICE Marquee Bar */}
        {showNoticeBar && (
          <button
            type="button"
            data-no-direct-ad="true"
            onClick={() => setNoticeModalOpen(true)}
            className="w-full bg-white dark:bg-slate-900 border-b border-amber-200/80 dark:border-slate-800 px-3 sm:px-6 lg:px-8 py-2 flex items-center gap-2.5 text-left hover:bg-amber-50/40 dark:hover:bg-slate-800/50 transition cursor-pointer"
          >
            <span className="inline-flex items-center gap-1 rounded-lg bg-gradient-to-r from-[#FF7A00] to-[#F97316] px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white shrink-0 shadow-2xs">
              <Megaphone className="w-3 h-3" />
              NOTICE
            </span>
            <div className="nptask-marquee-wrapper flex-1 min-w-0 overflow-hidden">
              <div className="nptask-marquee-track text-xs font-semibold text-slate-700 dark:text-slate-200">
                <span className="pr-14">{noticeText}</span>
                <span className="pr-14" aria-hidden="true">
                  {noticeText}
                </span>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-orange-500 shrink-0" />
          </button>
        )}

        <main className="flex-1 w-full max-w-6xl mx-auto px-3.5 sm:px-6 lg:px-8 py-5 pb-24 lg:pb-10 space-y-5">
          <Outlet />
          {!['/', '/tasks', '/complete-links', '/ads', '/tap-challenge'].includes(
            location.pathname
          ) && <BannerAdWidget size="banner" />}
          <BannerAdWidget size="320x50" />
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        data-no-direct-ad="true"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe shadow-[0_-4px_20px_rgba(15,23,42,0.06)]"
      >
        <div className="grid grid-cols-5 h-16 items-center">
          {mobileTabs.map((tab) => {
            const Icon = tab.icon;
            const active =
              tab.to === '/' ? location.pathname === '/' : location.pathname.startsWith(tab.to);
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                end={tab.to === '/'}
                className={`relative flex flex-col items-center justify-center h-full gap-1 transition ${
                  active
                    ? 'text-[#FF7A00] dark:text-amber-400 font-extrabold'
                    : 'text-slate-500 dark:text-slate-400 font-medium'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="mobileNavIndicator"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute top-0 w-9 h-0.5 rounded-full bg-[#FF7A00] dark:bg-amber-400"
                  />
                )}
                <Icon className="w-5 h-5" />
                <span className="text-[11px] tracking-tight truncate max-w-[64px]">
                  {tab.label}
                </span>
              </NavLink>
            );
          })}
        </div>
      </nav>

      {/* Slide-Out Menu Options Drawer */}
      {drawerOpen && (
        <div
          data-no-direct-ad="true"
          className="fixed inset-0 z-[80] flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Menu Options"
        >
          <div
            onClick={() => setDrawerOpen(false)}
            className="fixed inset-0 bg-slate-950/45 backdrop-blur-xs"
          />

          <div className="relative z-10 w-[84%] max-w-xs h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col">
            {/* Drawer Header */}
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <BrandMark size={34} className="rounded-full shrink-0" />
                <span className="text-base font-extrabold text-[#FF7A00] dark:text-amber-400 truncate">
                  Menu Options
                </span>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close menu"
                className="w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Drawer Links */}
            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-2">
              {!isInstalled && (
                <button
                  type="button"
                  onClick={() => void handleInstallAction()}
                  className="w-full flex items-center justify-center gap-2.5 px-4 py-3 rounded-2xl text-sm font-extrabold bg-gradient-to-r from-[#FF7A00] to-[#DC143C] text-white shadow-sm min-h-[48px] cursor-pointer"
                >
                  <Download className="w-5 h-5 shrink-0" />
                  <span>{lang === 'ne' ? 'मोबाइल एप इन्स्टल गर्नुहोस्' : 'Install Mobile App'}</span>
                </button>
              )}
              {drawerMenuItems.map((item) => {
                const Icon = item.icon;
                const active =
                  item.to === '/'
                    ? location.pathname === '/'
                    : location.pathname.startsWith(item.to);
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setDrawerOpen(false)}
                    className={`flex items-center gap-3.5 px-4 py-3 rounded-2xl text-sm font-bold transition min-h-[48px] ${
                      active
                        ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                        : 'bg-slate-50/90 dark:bg-slate-800/60 text-slate-800 dark:text-slate-200 hover:bg-amber-50/60 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="w-5 h-5 text-[#F59E0B] shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                );
              })}

              {isAdmin && (
                <NavLink
                  to="/admin"
                  onClick={() => setDrawerOpen(false)}
                  className="flex items-center gap-3.5 px-4 py-3 rounded-2xl text-sm font-bold bg-[#DC143C] text-white min-h-[48px] shadow-sm"
                >
                  <Shield className="w-5 h-5 shrink-0" />
                  <span>Open Admin Panel</span>
                </NavLink>
              )}

              {/* Quick Theme & Language Row */}
              <div className="pt-2 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 min-h-[42px]"
                >
                  {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-600" />}
                  {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
                </button>
                <button
                  type="button"
                  onClick={() => setLang(lang === 'en' ? 'ne' : 'en')}
                  className="flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 min-h-[42px]"
                >
                  {lang === 'en' ? 'Language: EN' : 'भाषा: नेपाली'}
                </button>
              </div>
            </div>

            {/* Bottom Logout Action */}
            <div className="p-4 border-t border-slate-100 dark:border-slate-800 pb-safe">
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  void logout();
                }}
                className="w-full flex items-center justify-center gap-2.5 rounded-2xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 py-3 px-4 text-sm font-extrabold hover:bg-rose-100 dark:hover:bg-rose-950/70 transition min-h-[48px]"
              >
                <LogOut className="w-4 h-4" />
                Logout Account
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full Notice Dialog Modal */}
      {noticeModalOpen && (
        <div
          data-no-direct-ad="true"
          className="fixed inset-0 z-[85] bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="max-w-md w-full rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#FF7A00] to-[#F97316] px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-white">
                <Megaphone className="w-3.5 h-3.5" />
                Platform Notice
              </span>
              <button
                type="button"
                onClick={() => setNoticeModalOpen(false)}
                className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-line">
              {noticeText}
            </p>
            <button
              type="button"
              onClick={() => setNoticeModalOpen(false)}
              className="w-full rounded-xl bg-gradient-to-r from-[#FF7A00] to-[#F97316] text-white py-2.5 text-sm font-extrabold min-h-[44px]"
            >
              Got It
            </button>
          </div>
        </div>
      )}

      <FloatingWhatsApp />
      <AutoVideoAds adsArmed={adsArmed} />
    </div>
  );
};
