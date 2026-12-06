import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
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

function RootRoute() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen bg-[#F6F5F0] flex items-center justify-center text-stone-500 text-sm">
        Loading RabbitTree...
      </div>
    );
  }
  if (!user) return <HomePage />;
  return <Layout />;
}

function ProtectedShell() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen bg-[#F6F5F0] flex items-center justify-center text-stone-500 text-sm">
        Loading RabbitTree...
      </div>
    );
  }
  if (!user) return <Navigate to="/auth" replace />;
  return <Layout />;
}

function AuthRoute() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (user) return <Navigate to="/" replace />;
  return <AuthPage />;
}

function MarketplaceShell() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <MarketplacePage standalone />;
  return <Layout />;
}

function PublicRouteShell() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <PublicRoutePage standalone />;
  return <Layout />;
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

          {/* For-Sale Marketplace (standalone when logged out, inside app sidebar when signed in) */}
          <Route path="/marketplace" element={<MarketplaceShell />}>
            <Route index element={<MarketplacePage />} />
          </Route>

          {/* Public Shareable Delivery Route Shopping Page */}
          <Route path="/routes/:id" element={<PublicRouteShell />}>
            <Route index element={<PublicRoutePage />} />
          </Route>

          {/* Root: Interactive Home Page when signed out, Dashboard when signed in */}
          <Route path="/" element={<RootRoute />}>
            <Route index element={<DashboardPage />} />
          </Route>

          {/* Authenticated Rabbitry App */}
          <Route element={<ProtectedShell />}>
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
