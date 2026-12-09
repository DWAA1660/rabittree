import React, { lazy, Suspense } from 'react';
import { createBrowserRouter, createRoutesFromElements, Navigate, Outlet, Route, RouterProvider, useLocation, useSearchParams } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Layout } from './components/Layout';
import { NativeIncomingLinks } from './components/NativeIncomingLinks';
import { afterSignInPath } from './lib/workspaceStart';
const ShoppingStartPage = lazy(() => import('./pages/ShoppingStartPage').then((module) => ({ default: module.ShoppingStartPage })));
const HomePage = lazy(() => import('./pages/HomePage').then((module) => ({ default: module.HomePage })));
const HelpCenterPage = lazy(() => import('./pages/HelpCenterPage').then((module) => ({ default: module.HelpCenterPage })));
const AuthPage = lazy(() => import('./pages/AuthPage').then((module) => ({ default: module.AuthPage })));
const DashboardPage = lazy(() => import('./pages/DashboardPage').then((module) => ({ default: module.DashboardPage })));
const RabbitsPage = lazy(() => import('./pages/RabbitsPage').then((module) => ({ default: module.RabbitsPage })));
const RabbitDetailPage = lazy(() => import('./pages/RabbitDetailPage').then((module) => ({ default: module.RabbitDetailPage })));
const PedigreesPage = lazy(() => import('./pages/PedigreesPage').then((module) => ({ default: module.PedigreesPage })));
const OcrImportPage = lazy(() => import('./pages/OcrImportPage').then((module) => ({ default: module.OcrImportPage })));
const LittersPage = lazy(() => import('./pages/LittersPage').then((module) => ({ default: module.LittersPage })));
const LitterDetailPage = lazy(() => import('./pages/LitterDetailPage').then((module) => ({ default: module.LitterDetailPage })));
const TasksPage = lazy(() => import('./pages/TasksPage').then((module) => ({ default: module.TasksPage })));
const CageCardsPage = lazy(() => import('./pages/CageCardsPage').then((module) => ({ default: module.CageCardsPage })));
const HealthPage = lazy(() => import('./pages/HealthPage').then((module) => ({ default: module.HealthPage })));
const ShowsPage = lazy(() => import('./pages/ShowsPage').then((module) => ({ default: module.ShowsPage })));
const FinancesPage = lazy(() => import('./pages/FinancesPage').then((module) => ({ default: module.FinancesPage })));
const CommunityPage = lazy(() => import('./pages/CommunityPage').then((module) => ({ default: module.CommunityPage })));
const MarketplacePage = lazy(() => import('./pages/MarketplacePage').then((module) => ({ default: module.MarketplacePage })));
const DeliveriesPage = lazy(() => import('./pages/DeliveriesPage').then((module) => ({ default: module.DeliveriesPage })));
const BarnPage = lazy(() => import('./pages/BarnPage').then((module) => ({ default: module.BarnPage })));
const ReportsPage = lazy(() => import('./pages/ReportsPage').then((module) => ({ default: module.ReportsPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((module) => ({ default: module.SettingsPage })));
const PublicPedigreePage = lazy(() => import('./pages/PublicPedigreePage').then((module) => ({ default: module.PublicPedigreePage })));
const PublicRabbitryPage = lazy(() => import('./pages/PublicRabbitryPage').then((module) => ({ default: module.PublicRabbitryPage })));
const PublicShowPage = lazy(() => import('./pages/PublicShowPage').then((module) => ({ default: module.PublicShowPage })));
const PublicRoutePage = lazy(() => import('./pages/PublicRoutePage').then((module) => ({ default: module.PublicRoutePage })));
const TransferClaimPage = lazy(() => import('./pages/TransferClaimPage').then((module) => ({ default: module.TransferClaimPage })));

const NotFoundPage = lazy(() => import('./pages/NotFoundPage').then((module) => ({ default: module.NotFoundPage })));

// Opening a second shared link in a running app must not reuse the previous
// link's data and error state when only the route token or identifier changed.
function SharedLinkPage({ page: Page }: { page: React.ComponentType }) {
  const { pathname } = useLocation();
  return <Page key={pathname} />;
}

function WorkspaceRoute() {
  const { user, loading } = useAuth();
  const { pathname, search, hash } = useLocation();

  if (loading) return <div className="workspace-loading" role="status">Loading RabbitTree…</div>;
  if (user) return <Layout />;
  if (pathname === '/') return <HomePage />;
  if (pathname === '/marketplace') return <MarketplacePage standalone />;
  if (pathname.startsWith('/routes/')) return <PublicRoutePage key={pathname} standalone />;

  return <Navigate to={`/auth?mode=login&next=${encodeURIComponent(pathname + search + hash)}`} replace />;
}

function AuthRoute() {
  const { user, loading, settings } = useAuth();
  const [params] = useSearchParams();
  if (loading) return null;
  if (user && params.get('mode') !== 'reset') {
    return <Navigate to={afterSignInPath(params.get('next'), settings?.workspaceStartView)} replace />;
  }
  return <AuthPage />;
}

function RoutedShell() {
  return (
    <>
      <NativeIncomingLinks />
      <Suspense fallback={<div className="workspace-loading" role="status">Loading RabbitTree…</div>}>
        <Outlet />
      </Suspense>
    </>
  );
}

// Data-router navigation blockers cover both Links and in-app browser history.
const router = createBrowserRouter(createRoutesFromElements(
        <Route element={<RoutedShell />}>
          {/* Public Showcase, Help Center, Auth & Shared Links */}
          <Route path="/home" element={<HomePage />} />
          <Route path="/help" element={<HelpCenterPage />} />
          <Route path="/auth" element={<AuthRoute />} />
          <Route path="/p/:shareToken" element={<SharedLinkPage page={PublicPedigreePage} />} />
          <Route path="/r/:slug" element={<SharedLinkPage page={PublicRabbitryPage} />} />
          <Route path="/rt/:rtNumber" element={<SharedLinkPage page={PublicRabbitryPage} />} />
          <Route path="/transfer/:token" element={<SharedLinkPage page={TransferClaimPage} />} />
          <Route path="/shows/:showId" element={<SharedLinkPage page={PublicShowPage} />} />

          <Route element={<WorkspaceRoute />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/marketplace" element={<MarketplacePage />} />
            <Route path="/shopping" element={<ShoppingStartPage />} />
            <Route path="/routes/:id" element={<SharedLinkPage page={PublicRoutePage} />} />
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

          <Route path="*" element={<NotFoundPage />} />
        </Route>
));

export function App() {
  return (
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>
  );
}

export default App;
