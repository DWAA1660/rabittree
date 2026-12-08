import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useSearchParams } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Layout } from './components/Layout';
import { HomePage } from './pages/HomePage';
import { HelpCenterPage } from './pages/HelpCenterPage';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { RabbitsPage } from './pages/RabbitsPage';
import { RabbitDetailPage } from './pages/RabbitDetailPage';
import { PedigreesPage } from './pages/PedigreesPage';
import { OcrImportPage } from './pages/OcrImportPage';
import { LittersPage } from './pages/LittersPage';
import { LitterDetailPage } from './pages/LitterDetailPage';
import { TasksPage } from './pages/TasksPage';
import { CageCardsPage } from './pages/CageCardsPage';
import { HealthPage } from './pages/HealthPage';
import { ShowsPage } from './pages/ShowsPage';
import { FinancesPage } from './pages/FinancesPage';
import { CommunityPage } from './pages/CommunityPage';
import { MarketplacePage } from './pages/MarketplacePage';
import { DeliveriesPage } from './pages/DeliveriesPage';
import { BarnPage } from './pages/BarnPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { PublicPedigreePage } from './pages/PublicPedigreePage';
import { PublicRabbitryPage } from './pages/PublicRabbitryPage';
import { PublicRoutePage } from './pages/PublicRoutePage';
import { TransferClaimPage } from './pages/TransferClaimPage';

function WorkspaceRoute() {
  const { user, loading } = useAuth();
  const { pathname, search } = useLocation();

  if (loading) return <div className="workspace-loading" role="status">Loading RabbitTree…</div>;
  if (user) return <Layout />;
  if (pathname === '/') return <HomePage />;
  if (pathname === '/marketplace') return <MarketplacePage standalone />;
  if (pathname.startsWith('/routes/')) return <PublicRoutePage standalone />;

  return <Navigate to={`/auth?mode=login&next=${encodeURIComponent(pathname + search)}`} replace />;
}

function AuthRoute() {
  const { user, loading } = useAuth();
  const [params] = useSearchParams();
  if (loading) return null;
  if (user && params.get('mode') !== 'reset') {
    const next = params.get('next') || '/';
    const localDestination = next.startsWith('/') && !next.startsWith('//') && !next.includes('\\') && !/^\/auth(?:[/?#]|$)/.test(next);
    return <Navigate to={localDestination ? next : '/'} replace />;
  }
  return <AuthPage />;
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* Public Showcase, Help Center, Auth & Shared Links */}
          <Route path="/home" element={<HomePage />} />
          <Route path="/help" element={<HelpCenterPage />} />
          <Route path="/auth" element={<AuthRoute />} />
          <Route path="/p/:shareToken" element={<PublicPedigreePage />} />
          <Route path="/r/:slug" element={<PublicRabbitryPage />} />
          <Route path="/rt/:rtNumber" element={<PublicRabbitryPage />} />
          <Route path="/transfer/:token" element={<TransferClaimPage />} />

          <Route element={<WorkspaceRoute />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/marketplace" element={<MarketplacePage />} />
            <Route path="/routes/:id" element={<PublicRoutePage />} />
            <Route path="/community" element={<CommunityPage />} />
            <Route path="/messages" element={<CommunityPage defaultTab="messages" />} />
            <Route path="/rabbits" element={<RabbitsPage />} />
            <Route path="/rabbits/:id" element={<RabbitDetailPage />} />
            <Route path="/pedigrees" element={<PedigreesPage />} />
            <Route path="/ocr-import" element={<OcrImportPage />} />
            <Route path="/litters" element={<LittersPage />} />
            <Route path="/litters/:id" element={<LitterDetailPage />} />
            <Route path="/tasks" element={<TasksPage />} />
            <Route path="/deliveries" element={<DeliveriesPage />} />
            <Route path="/barn" element={<BarnPage />} />
            <Route path="/cage-cards" element={<CageCardsPage />} />
            <Route path="/health" element={<HealthPage />} />
            <Route path="/shows" element={<ShowsPage />} />
            <Route path="/finances" element={<FinancesPage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
