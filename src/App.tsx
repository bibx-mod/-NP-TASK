import React, { Suspense, lazy, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './lib/firebase';
import { scrollPageToTop } from './lib/utils';
import { ThemeProvider } from './contexts/ThemeContext';
import { I18nProvider } from './contexts/I18nContext';
import { ToastProvider } from './contexts/ToastContext';
import { SettingsProvider } from './contexts/SettingsContext';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SplashScreen } from './components/SplashScreen';
import { TermsModal } from './components/TermsModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { CardSkeleton } from './components/Skeletons';
import { UserLayout } from './layouts/UserLayout';
import { AdminLayout } from './layouts/AdminLayout';
import { LoginPage } from './pages/LoginPage';

function lazyWithRetry<T extends React.ComponentType<any>>(
  importer: () => Promise<{ default: T }>
) {
  return lazy(async () => {
    const delays = [350, 800, 1500, 2500];
    let lastErr: unknown;
    for (let attempt = 0; attempt <= delays.length; attempt++) {
      try {
        return await importer();
      } catch (err) {
        lastErr = err;
        if (attempt < delays.length) {
          await new Promise((r) => setTimeout(r, delays[attempt]));
        }
      }
    }
    throw lastErr;
  });
}

// User App pages (lazy-loaded for fast initial load on slow Nepali mobile networks)
const HomePage = lazyWithRetry(() => import('./pages/user/HomePage').then((m) => ({ default: m.HomePage })));
const TasksPage = lazyWithRetry(() => import('./pages/user/TasksPage').then((m) => ({ default: m.TasksPage })));
const CompleteLinksPage = lazyWithRetry(() => import('./pages/user/CompleteLinksPage').then((m) => ({ default: m.CompleteLinksPage })));
const TaskDetailPage = lazyWithRetry(() => import('./pages/user/TaskDetailPage').then((m) => ({ default: m.TaskDetailPage })));
const SubmissionsPage = lazyWithRetry(() => import('./pages/user/SubmissionsPage').then((m) => ({ default: m.SubmissionsPage })));
const CreateTaskPage = lazyWithRetry(() => import('./pages/user/CreateTaskPage').then((m) => ({ default: m.CreateTaskPage })));
const CheckinPage = lazyWithRetry(() => import('./pages/user/CheckinPage').then((m) => ({ default: m.CheckinPage })));
const WalletPage = lazyWithRetry(() => import('./pages/user/WalletPage').then((m) => ({ default: m.WalletPage })));
const WithdrawPage = lazyWithRetry(() => import('./pages/user/WithdrawPage').then((m) => ({ default: m.WithdrawPage })));
const ReferralsPage = lazyWithRetry(() => import('./pages/user/ReferralsPage').then((m) => ({ default: m.ReferralsPage })));
const LeaderboardPage = lazyWithRetry(() => import('./pages/user/LeaderboardPage').then((m) => ({ default: m.LeaderboardPage })));
const AdsPage = lazyWithRetry(() => import('./pages/user/AdsPage').then((m) => ({ default: m.AdsPage })));
const TapChallengePage = lazyWithRetry(() => import('./pages/user/TapChallengePage').then((m) => ({ default: m.TapChallengePage })));
const MessagesPage = lazyWithRetry(() => import('./pages/user/MessagesPage').then((m) => ({ default: m.MessagesPage })));
const NotificationsPage = lazyWithRetry(() => import('./pages/user/NotificationsPage').then((m) => ({ default: m.NotificationsPage })));
const ProfilePage = lazyWithRetry(() => import('./pages/user/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const RulesGuidePage = lazyWithRetry(() => import('./pages/user/RulesGuidePage').then((m) => ({ default: m.RulesGuidePage })));
const PrivacyPolicyPage = lazyWithRetry(() => import('./pages/user/PrivacyPolicyPage').then((m) => ({ default: m.PrivacyPolicyPage })));

// Admin Panel pages (lazy-loaded separately so regular users never download admin bundle)
const AdminDashboardPage = lazyWithRetry(() => import('./pages/admin/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage })));
const AdminProofsPage = lazyWithRetry(() => import('./pages/admin/AdminProofsPage').then((m) => ({ default: m.AdminProofsPage })));
const AdminTasksPage = lazyWithRetry(() => import('./pages/admin/AdminTasksPage').then((m) => ({ default: m.AdminTasksPage })));
const AdminCompleteLinksPage = lazyWithRetry(() => import('./pages/admin/AdminCompleteLinksPage').then((m) => ({ default: m.AdminCompleteLinksPage })));
const AdminPromotePage = lazyWithRetry(() => import('./pages/admin/AdminPromotePage').then((m) => ({ default: m.AdminPromotePage })));
const AdminUserTasksPage = lazyWithRetry(() => import('./pages/admin/AdminUserTasksPage').then((m) => ({ default: m.AdminUserTasksPage })));
const AdminPaymentsPage = lazyWithRetry(() => import('./pages/admin/AdminPaymentsPage').then((m) => ({ default: m.AdminPaymentsPage })));
const AdminWithdrawalsPage = lazyWithRetry(() => import('./pages/admin/AdminWithdrawalsPage').then((m) => ({ default: m.AdminWithdrawalsPage })));
const AdminAdsPage = lazyWithRetry(() => import('./pages/admin/AdminAdsPage').then((m) => ({ default: m.AdminAdsPage })));
const AdminUsersPage = lazyWithRetry(() => import('./pages/admin/AdminUsersPage').then((m) => ({ default: m.AdminUsersPage })));
const AdminReferralsPage = lazyWithRetry(() => import('./pages/admin/AdminReferralsPage').then((m) => ({ default: m.AdminReferralsPage })));
const AdminLeaderboardPage = lazyWithRetry(() => import('./pages/admin/AdminLeaderboardPage').then((m) => ({ default: m.AdminLeaderboardPage })));
const AdminCheckinPage = lazyWithRetry(() => import('./pages/admin/AdminCheckinPage').then((m) => ({ default: m.AdminCheckinPage })));
const AdminSettingsPage = lazyWithRetry(() => import('./pages/admin/AdminSettingsPage').then((m) => ({ default: m.AdminSettingsPage })));
const AdminAdminsPage = lazyWithRetry(() => import('./pages/admin/AdminAdminsPage').then((m) => ({ default: m.AdminAdminsPage })));
const AdminMessagesPage = lazyWithRetry(() => import('./pages/admin/AdminMessagesPage').then((m) => ({ default: m.AdminMessagesPage })));
const AdminAuditPage = lazyWithRetry(() => import('./pages/admin/AdminAuditPage').then((m) => ({ default: m.AdminAuditPage })));

const PageLoader: React.FC = () => {
  useLayoutEffect(() => {
    scrollPageToTop();
  }, []);
  return (
    <div className="py-4">
      <CardSkeleton rows={3} />
    </div>
  );
};

const ScrollToTop: React.FC = () => {
  const { pathname, search } = useLocation();

  useLayoutEffect(() => {
    if (typeof window !== 'undefined' && 'scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }
    scrollPageToTop();
    const raf = window.requestAnimationFrame(() => scrollPageToTop());
    const t = window.setTimeout(() => scrollPageToTop(), 80);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(t);
    };
  }, [pathname, search]);

  return null;
};

const AppRoutes: React.FC = () => {
  const { firebaseUser, authReady, isAdmin, termsAccepted, acceptTerms } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const hasAutoRoutedAdmin = useRef(false);

  // When an admin signs in, automatically route them to the Admin Panel once,
  // while still allowing them to switch to the User App via "Open User App".
  useEffect(() => {
    if (!authReady) return;
    if (!firebaseUser) {
      hasAutoRoutedAdmin.current = false;
      return;
    }
    if (isAdmin && !hasAutoRoutedAdmin.current) {
      hasAutoRoutedAdmin.current = true;
      if (location.pathname === '/' || location.pathname === '/login') {
        navigate('/admin', { replace: true });
      }
    }
  }, [authReady, firebaseUser, isAdmin, location.pathname, navigate]);

  if (!authReady) {
    return <SplashScreen />;
  }

  if (!termsAccepted) {
    return (
      <>
        <OfflineIndicator />
        <TermsModal onAccept={acceptTerms} />
      </>
    );
  }

  if (!firebaseUser) {
    return (
      <>
        <OfflineIndicator />
        <Routes>
          <Route path="*" element={<LoginPage />} />
        </Routes>
      </>
    );
  }

  return (
    <>
      <OfflineIndicator />
      <Suspense fallback={<PageLoader />}>
        <Routes>
          {/* User App Shell */}
          <Route path="/" element={<UserLayout />}>
            <Route index element={<HomePage />} />
            <Route path="tasks" element={<TasksPage />} />
            <Route path="complete-links" element={<CompleteLinksPage />} />
            <Route path="tasks/:taskId" element={<TaskDetailPage />} />
            <Route path="submissions" element={<SubmissionsPage />} />
            <Route path="create-task" element={<CreateTaskPage />} />
            <Route path="checkin" element={<CheckinPage />} />
            <Route path="wallet" element={<WalletPage />} />
            <Route path="withdraw" element={<WithdrawPage />} />
            <Route path="referrals" element={<ReferralsPage />} />
            <Route path="leaderboard" element={<LeaderboardPage />} />
            <Route path="ads" element={<AdsPage />} />
            <Route path="tap-challenge" element={<TapChallengePage />} />
            <Route path="messages" element={<MessagesPage />} />
            <Route path="notifications" element={<NotificationsPage />} />
            <Route path="profile" element={<ProfilePage />} />
            <Route path="rules" element={<RulesGuidePage />} />
            <Route path="privacy" element={<PrivacyPolicyPage />} />
          </Route>

          {/* Admin Console Shell */}
          <Route
            path="/admin"
            element={isAdmin ? <AdminLayout /> : <Navigate to="/" replace />}
          >
            <Route index element={<AdminDashboardPage />} />
            <Route path="proofs" element={<AdminProofsPage />} />
            <Route path="tasks" element={<AdminTasksPage />} />
            <Route path="complete-links" element={<AdminCompleteLinksPage />} />
            <Route path="promote" element={<AdminPromotePage />} />
            <Route path="user-tasks" element={<AdminUserTasksPage />} />
            <Route path="payments" element={<AdminPaymentsPage />} />
            <Route path="withdrawals" element={<AdminWithdrawalsPage />} />
            <Route path="ads" element={<AdminAdsPage />} />
            <Route path="users" element={<AdminUsersPage />} />
            <Route path="referrals" element={<AdminReferralsPage />} />
            <Route path="leaderboard" element={<AdminLeaderboardPage />} />
            <Route path="checkin" element={<AdminCheckinPage />} />
            <Route path="messages" element={<AdminMessagesPage />} />
            <Route path="settings" element={<AdminSettingsPage />} />
            <Route path="admins" element={<AdminAdminsPage />} />
            <Route path="audit" element={<AdminAuditPage />} />
          </Route>

          <Route path="*" element={<Navigate to={isAdmin ? '/admin' : '/'} replace />} />
        </Routes>
      </Suspense>
    </>
  );
};

const ProvidersShell: React.FC = () => {
  const [isAuthed, setIsAuthed] = useState(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setIsAuthed(Boolean(u));
    });
    return () => unsub();
  }, []);

  return (
    <SettingsProvider isAuthenticated={isAuthed}>
      <AuthProvider>
        <BrowserRouter>
          <ScrollToTop />
          <AppRoutes />
        </BrowserRouter>
      </AuthProvider>
    </SettingsProvider>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <I18nProvider>
          <ToastProvider>
            <ProvidersShell />
          </ToastProvider>
        </I18nProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
