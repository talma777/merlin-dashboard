import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuthStore } from '@/stores/auth.store';
import AppLayout from '@/components/AppLayout';
import LoginPage from '@/pages/LoginPage';
import DashboardPage from '@/pages/DashboardPage';
import CasesPage from '@/pages/CasesPage';
import CaseDetailPage from '@/pages/CaseDetailPage';
import SignupPage from '@/pages/filings/SignupPage';
import FilingsHomePage from '@/pages/filings/FilingsHomePage';
import FilingDetailPage from '@/pages/filings/FilingDetailPage';
import OrgSettingsPage from '@/pages/filings/OrgSettingsPage';
import AdminOrgsPage from '@/pages/filings/AdminOrgsPage';
import { homeFor } from '@/lib/filings';

const qc = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
    },
  },
});

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore(s => s.isAuthenticated);
  return isAuthenticated ? <>{children}</> : <Navigate to="/login" replace />;
}

function PublicRoute({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore(s => s.isAuthenticated);
  const role = useAuthStore(s => s.user?.role);
  return isAuthenticated ? <Navigate to={homeFor(role)} replace /> : <>{children}</>;
}

/** Pantallas de compliance interno: los usuarios PSP solo ven el módulo de informativos. */
function StaffRoute({ children }: { children: React.ReactNode }) {
  const role = useAuthStore(s => s.user?.role);
  return role === 'PSP_USER' ? <Navigate to="/informativos" replace /> : <>{children}</>;
}

function HomeRedirect() {
  const role = useAuthStore(s => s.user?.role);
  return <Navigate to={homeFor(role)} replace />;
}

export default function App() {
  return (
    <QueryClientProvider client={qc}>
      <BrowserRouter>
        <Routes>
          {/* Public */}
          <Route path="/login" element={
            <PublicRoute><LoginPage /></PublicRoute>
          } />
          {/* Sin PublicRoute: al registrarse, SignupPage navega a la configuración y no debe pisarlo la redirección al inicio */}
          <Route path="/signup" element={<SignupPage />} />

          {/* Protected app */}
          <Route path="/" element={
            <ProtectedRoute><AppLayout /></ProtectedRoute>
          }>
            <Route index element={<HomeRedirect />} />
            <Route path="dashboard" element={<StaffRoute><DashboardPage /></StaffRoute>} />
            <Route path="cases" element={<StaffRoute><CasesPage /></StaffRoute>} />
            <Route path="cases/:id" element={<StaffRoute><CaseDetailPage /></StaffRoute>} />
            <Route path="cases/new" element={<StaffRoute><CasesPage /></StaffRoute>} />

            {/* Regímenes informativos BCRA (PSP) */}
            <Route path="informativos" element={<FilingsHomePage />} />
            <Route path="informativos/configuracion" element={<OrgSettingsPage />} />
            <Route path="informativos/presentaciones/:id" element={<FilingDetailPage />} />
            <Route path="filings/admin" element={<AdminOrgsPage />} />
          </Route>

          {/* Fallback */}
          <Route path="*" element={<HomeRedirect />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
