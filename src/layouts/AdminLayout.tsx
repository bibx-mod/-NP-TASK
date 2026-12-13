import React, { useLayoutEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  CalendarCheck,
  CheckSquare,
  ClipboardCheck,
  CreditCard,
  FolderKanban,
  LayoutDashboard,
  Link2,
  Megaphone,
  Menu,
  MessageSquare,
  Settings,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useSettings } from '../contexts/SettingsContext';
import { useTheme } from '../contexts/ThemeContext';
import { BrandMark } from '../components/BrandMark';
import { scrollPageToTop } from '../lib/utils';

const adminNav = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/admin/proofs', label: 'Task Proofs', icon: ClipboardCheck },
  { to: '/admin/tasks', label: 'Tasks Manager', icon: CheckSquare },
  { to: '/admin/complete-links', label: 'Manage Complete Link', icon: Link2 },
  { to: '/admin/promote', label: 'Promote Settings', icon: Sparkles },
  { to: '/admin/user-tasks', label: 'User Tasks Queue', icon: FolderKanban },
  { to: '/admin/payments', label: 'Payments', icon: CreditCard },
  { to: '/admin/withdrawals', label: 'Withdrawals', icon: Wallet },
  { to: '/admin/ads', label: 'Ads Manager', icon: Megaphone },
  { to: '/admin/users', label: 'Users', icon: Users },
  { to: '/admin/referrals', label: 'Referrals', icon: UserPlus },
  { to: '/admin/leaderboard', label: 'Leaderboard', icon: Trophy },
  { to: '/admin/checkin', label: 'Check-in Rules', icon: CalendarCheck },
  { to: '/admin/messages', label: 'Messages', icon: MessageSquare },
  { to: '/admin/settings', label: 'Settings', icon: Settings },
  { to: '/admin/admins', label: 'Admins', icon: ShieldCheck },
  { to: '/admin/audit', label: 'Audit Log', icon: Activity },
];

export const AdminLayout: React.FC = () => {
  const { profile, logout } = useAuth();
  const { app } = useSettings();
  const { theme, toggleTheme } = useTheme();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const location = useLocation();

  useLayoutEffect(() => {
    scrollPageToTop();
  }, [location.pathname, location.search]);

  const currentLabel =
    adminNav.find((item) => (item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)))?.label ||
    'Admin Panel';

  const SidebarContent = () => (
    <div className="flex flex-col h-full">
      <div className="dhaka-strip w-full" />
      <div className="h-14 px-5 flex items-center justify-between border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2.5 min-w-0">
          <BrandMark size={32} className="rounded-full" />
          <div className="min-w-0">
            <p className="text-sm font-extrabold truncate">{app.appName || 'Np Task'}</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">Admin Console</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-500"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {adminNav.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setDrawerOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition min-h-[42px] ${
                  isActive
                    ? 'bg-[#003893] text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
        <NavLink
          to="/"
          className="flex items-center justify-center gap-2 w-full rounded-xl border border-slate-200 dark:border-slate-700 py-2 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Open User App
        </NavLink>
        <div className="flex items-center justify-between pt-1">
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {app.appName || 'Np Task'}
          </span>
          <button
            type="button"
            onClick={() => void logout()}
            className="text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline"
          >
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block lg:w-64 lg:fixed lg:inset-y-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 z-30">
        <SidebarContent />
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-white dark:bg-slate-900 h-full z-10 shadow-2xl">
            <SidebarContent />
          </aside>
        </div>
      )}

      <div className="flex-1 lg:pl-64 flex flex-col min-h-screen w-full">
        <header className="sticky top-0 z-20 h-14 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 rounded-xl border border-slate-200 dark:border-slate-700"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-sm text-slate-500 dark:text-slate-400 flex items-center gap-2 truncate">
              <span>Admin</span>
              <span>/</span>
              <span className="font-semibold text-slate-900 dark:text-white truncate">
                {currentLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {theme === 'dark' ? 'Light' : 'Dark'}
            </button>
            <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
              {profile?.email}
            </span>
          </div>
        </header>

        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
