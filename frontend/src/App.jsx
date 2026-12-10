import { lazy, Suspense } from 'react';
import { createBrowserRouter, RouterProvider, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './components/ui/Toast';
import Loader from './components/ui/Loader';

import ThemeToggle from './components/ui/ThemeToggle';
import ErrorBoundary from './components/system/ErrorBoundary';
import PageMeta from './components/system/PageMeta';
import LoadError from './components/ui/LoadError';

// Route-level imports keep admin and dashboard code out of the public landing-page bundle.
const LandingPage = lazy(() => import('./pages/public/LandingPage'));
const LoginPage = lazy(() => import('./pages/public/LoginPage'));
const RegisterPage = lazy(() => import('./pages/public/RegisterPage'));
const TrainingsPage = lazy(() => import('./pages/public/TrainingsPage'));
const TrainingDetailPage = lazy(() => import('./pages/public/TrainingDetailPage'));
const BlogsPage = lazy(() => import('./pages/public/BlogsPage'));
const BlogDetailPage = lazy(() => import('./pages/public/BlogDetailPage'));
const TrainerInvitationPage = lazy(() => import('./pages/public/TrainerInvitationPage'));
const PasswordRecoveryPage = lazy(() => import('./pages/public/PasswordRecoveryPage'));
const CertificateVerificationPage = lazy(() => import('./pages/public/CertificateVerificationPage'));
const EmailVerificationPage = lazy(() => import('./pages/public/EmailVerificationPage'));
const AssessorPortal = lazy(() => import('./pages/assessor/AssessorPortal'));
const AssessorCourseDetailPage = lazy(() => import('./pages/assessor/AssessorCourseDetailPage'));
const AssessorLogin = lazy(() => import('./pages/assessor/AssessorLogin'));
const AssessorRegister = lazy(() => import('./pages/assessor/AssessorRegister'));
const AssessorDashboard = lazy(() => import('./pages/assessor/AssessorDashboard'));
const InductionCourse = lazy(() => import('./pages/assessor/InductionCourse'));

const DashboardLayout = lazy(() => import('./components/layout/DashboardLayout'));
const ProfilePage = lazy(() => import('./pages/shared/ProfilePage'));

const UserDashboard = lazy(() => import('./pages/user/UserDashboard'));
const MyApplications = lazy(() => import('./pages/user/MyApplications'));
const MyPayments = lazy(() => import('./pages/user/MyPayments'));
const MyCertificates = lazy(() => import('./pages/user/MyCertificates'));

const TrainerTrainings = lazy(() => import('./pages/trainer/TrainerTrainings'));
const TrainerPayouts = lazy(() => import('./pages/trainer/TrainerPayouts'));
const TrainerVerificationStatus = lazy(() => import('./pages/trainer/TrainerVerificationStatus'));

const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard'));
const ManageTrainings = lazy(() => import('./pages/admin/ManageTrainings'));
const ManageApplications = lazy(() => import('./pages/admin/ManageApplications'));
const ManageCertificates = lazy(() => import('./pages/admin/ManageCertificates'));
const ManageBlogs = lazy(() => import('./pages/admin/ManageBlogs'));
const OperationsHealth = lazy(() => import('./pages/admin/OperationsHealth'));
const AuditLogs = lazy(() => import('./pages/admin/AuditLogs'));
const AssessorProgrammeManagement = lazy(() => import('./pages/admin/AssessorProgrammeManagement'));
const AdminWorkspaceHub = lazy(() => import('./pages/admin/AdminWorkspaceHub'));
const TrainingWorkspace = lazy(() => import('./pages/admin/TrainingWorkspace'));
const ManageUsers = lazy(() => import('./pages/admin/ManageUsers'));
const ManagedAccount = lazy(() => import('./pages/admin/ManagedAccount'));
const AccountHandover = lazy(() => import('./pages/public/AccountHandover'));
const TrainerVerifications = lazy(() => import('./pages/admin/TrainerVerifications'));
const ManageTrainerPayouts = lazy(() => import('./pages/admin/ManageTrainerPayouts'));

// Protected route wrappers
function RequireAuth({ children, role }) {
  const { user, loading, authError, retryAuth } = useAuth();
  if (loading) return <Loader fullPage />;
  if (authError) return <LoadError message={authError} onRetry={retryAuth} />;
  if (!user) return <Navigate to="/login" replace />;
  if (role && !(Array.isArray(role) ? role.includes(user.role) : user.role === role)) {
    return <Navigate to="/" replace />;
  }
  return children;
}

function GuestOnly({ children }) {
  const { user, loading, authError, retryAuth } = useAuth();
  if (loading) return <Loader fullPage />;
  if (authError) return <LoadError message={authError} onRetry={retryAuth} />;
  if (user) {
    const dashboard = ['ADMIN', 'SUPER_ADMIN'].includes(user.role)
      ? '/dashboard/admin'
      : user.role === 'TRAINER'
        ? '/dashboard/trainer'
        : '/dashboard/user';
    return <Navigate to={dashboard} replace />;
  }
  return children;
}

function RequireVerifiedTrainer({ children }) {
  const { user } = useAuth();
  if (user?.trainerVerificationStatus !== 'VERIFIED') {
    return <TrainerVerificationStatus />;
  }
  return children;
}

function ContextualThemeToggle() {
  const { pathname } = useLocation();
  return pathname.startsWith('/dashboard/') ? null : <ThemeToggle />;
}

function LegacyAdminRedirect({ to, area }) {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  if (area) params.set('area', area);
  const query = params.toString();
  return <Navigate to={`${to}${query ? `?${query}` : ''}`} replace />;
}

function LegacyAdminGroupRedirect({ routes, fallback }) {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  const destination = routes[params.get('area')] || fallback;
  params.delete('area');
  if (destination.area) params.set('area', destination.area);
  const query = params.toString();
  return <Navigate to={`${destination.to}${query ? `?${query}` : ''}`} replace />;
}

function AppRoutes() {
  return (
    <ErrorBoundary>
    <>
      <PageMeta />
      <AuthProvider>
        <ToastProvider>
          <ContextualThemeToggle />
          <Suspense fallback={<Loader fullPage />}>
            <Routes>
            {/* Public */}
            <Route path="/"            element={<LandingPage />} />
            <Route path="/account-handover" element={<AccountHandover />} />
            <Route path="/trainings"   element={<TrainingsPage />} />
            <Route path="/trainings/:id" element={<TrainingDetailPage />} />
            <Route path="/blogs"        element={<BlogsPage />} />
            <Route path="/blogs/:slug"  element={<BlogDetailPage />} />
            <Route path="/trainer-invitation/:token" element={<TrainerInvitationPage />} />
            <Route path="/forgot-password" element={<GuestOnly><PasswordRecoveryPage /></GuestOnly>} />
            <Route path="/reset-password/:token" element={<GuestOnly><PasswordRecoveryPage reset /></GuestOnly>} />
            <Route path="/verify-certificate/:token" element={<CertificateVerificationPage />} />
            <Route path="/verify-assessor-certificate/:token" element={<CertificateVerificationPage assessor />} />
            <Route path="/verify-email/:kind/:token" element={<EmailVerificationPage />} />
            <Route path="/assessor" element={<AssessorPortal />} />
            <Route path="/assessor/courses/:id" element={<AssessorCourseDetailPage />} />
            <Route path="/assessor/login" element={<AssessorLogin />} />
            <Route path="/assessor/register" element={<AssessorRegister />} />
            <Route path="/assessor/induction" element={<InductionCourse />} />
            <Route path="/assessor/register/induction" element={<AssessorRegister pathway="INDUCTION" />} />
            <Route path="/assessor/dashboard" element={<AssessorDashboard />} />

            {/* Guest only */}
            <Route path="/login"         element={<Navigate to="/login/user" replace />} />
            <Route path="/login/user"    element={<GuestOnly><LoginPage portal="USER" /></GuestOnly>} />
            <Route path="/login/trainer" element={<GuestOnly><LoginPage portal="TRAINER" /></GuestOnly>} />
            <Route path="/login/admin"   element={<GuestOnly><LoginPage portal="ADMIN" /></GuestOnly>} />
            <Route path="/register" element={<GuestOnly><RegisterPage /></GuestOnly>} />

            {/* User Dashboard */}
            <Route path="/dashboard/user" element={<RequireAuth role="USER"><DashboardLayout /></RequireAuth>}>
              <Route index           element={<UserDashboard />} />
              <Route path="applications" element={<MyApplications />} />
              <Route path="payments"     element={<MyPayments />} />
              <Route path="certificates" element={<MyCertificates />} />
              <Route path="profile"      element={<ProfilePage />} />
            </Route>

            {/* Trainer Dashboard */}
            <Route path="/dashboard/trainer" element={<RequireAuth role="TRAINER"><RequireVerifiedTrainer><DashboardLayout /></RequireVerifiedTrainer></RequireAuth>}>
              <Route index element={<TrainerTrainings />} />
              <Route path="payments" element={<TrainerPayouts />} />
              <Route path="profile" element={<ProfilePage />} />
            </Route>

            {/* Admin Dashboard */}
            <Route path="/dashboard/admin" element={<RequireAuth role={['ADMIN', 'SUPER_ADMIN']}><DashboardLayout /></RequireAuth>}>
              <Route index               element={<AdminDashboard />} />
              <Route path="trainings"    element={<ManageTrainings />} />
              <Route path="trainings/:id" element={<TrainingWorkspace />} />
              <Route path="applications" element={<ManageApplications />} />
              <Route path="payments" element={<AdminWorkspaceHub hub="payments" />} />
              <Route path="certificates" element={<ManageCertificates />} />
              <Route path="people" element={<ManageUsers />} />
              <Route path="managed-accounts/new" element={<ManagedAccount />} />
              <Route path="managed-accounts/:id" element={<ManagedAccount />} />
              <Route path="trainer-verifications" element={<TrainerVerifications />} />
              <Route path="trainer-payments" element={<ManageTrainerPayouts />} />
              <Route path="assessor-programme" element={<AssessorProgrammeManagement />} />
              <Route path="feedback" element={<AdminWorkspaceHub hub="feedback" />} />
              <Route path="blogs" element={<ManageBlogs />} />
              <Route path="profile" element={<ProfilePage />} />
              <Route path="operations" element={<OperationsHealth />} />
              <Route path="audit-logs" element={<RequireAuth role="SUPER_ADMIN"><AuditLogs /></RequireAuth>} />
              <Route path="trainer-payouts" element={<Navigate to="/dashboard/admin/trainer-payments" replace />} />
              <Route path="users" element={<LegacyAdminRedirect to="/dashboard/admin/people" area="accounts" />} />
              <Route path="payment-settings" element={<LegacyAdminRedirect to="/dashboard/admin/payments" area="payment-settings" />} />
              <Route path="review" element={<LegacyAdminGroupRedirect routes={{
                applications: { to: '/dashboard/admin/applications' },
                'trainer-verification': { to: '/dashboard/admin/trainer-verifications' },
              }} fallback={{ to: '/dashboard/admin/applications' }} />} />
              <Route path="finance" element={<LegacyAdminGroupRedirect routes={{
                payments: { to: '/dashboard/admin/payments', area: 'participant-payments' },
                'trainer-payouts': { to: '/dashboard/admin/trainer-payments' },
                'payment-settings': { to: '/dashboard/admin/payments', area: 'payment-settings' },
              }} fallback={{ to: '/dashboard/admin/payments', area: 'participant-payments' }} />} />
              <Route path="records" element={<LegacyAdminGroupRedirect routes={{
                certificates: { to: '/dashboard/admin/certificates' },
                feedback: { to: '/dashboard/admin/feedback', area: 'responses' },
                audit: { to: '/dashboard/admin/audit-logs' },
              }} fallback={{ to: '/dashboard/admin/certificates' }} />} />
              <Route path="content" element={<LegacyAdminGroupRedirect routes={{
                blogs: { to: '/dashboard/admin/blogs' },
                'feedback-forms': { to: '/dashboard/admin/feedback', area: 'forms' },
              }} fallback={{ to: '/dashboard/admin/blogs' }} />} />
              <Route path="settings" element={<LegacyAdminGroupRedirect routes={{
                profile: { to: '/dashboard/admin/profile' },
                health: { to: '/dashboard/admin/operations' },
              }} fallback={{ to: '/dashboard/admin/profile' }} />} />
              <Route path="administration" element={<LegacyAdminGroupRedirect routes={{
                blogs: { to: '/dashboard/admin/blogs' },
                profile: { to: '/dashboard/admin/profile' },
                health: { to: '/dashboard/admin/operations' },
                audit: { to: '/dashboard/admin/audit-logs' },
              }} fallback={{ to: '/dashboard/admin/blogs' }} />} />
            </Route>

            {/* 404 */}
            <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </ToastProvider>
      </AuthProvider>
    </>
    </ErrorBoundary>
  );
}

const router = createBrowserRouter([{ path: '*', element: <AppRoutes /> }]);
export default function App() {
  return <RouterProvider router={router} />;
}
