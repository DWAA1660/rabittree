import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Layout } from './components/Layout';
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
import { SettingsPage } from './pages/SettingsPage';
import { PublicPedigreePage } from './pages/PublicPedigreePage';
import { PublicRabbitryPage } from './pages/PublicRabbitryPage';

function ProtectedShell() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen bg-[#F6F5F0] flex items-center justify-center text-stone-500 text-sm">
        Loading RabbitTree...
      </div>
    );
  }
  if (!user) return <AuthPage />;
  return <Layout />;
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* Public Unauthenticated Routes */}
          <Route path="/p/:shareToken" element={<PublicPedigreePage />} />
          <Route path="/r/:slug" element={<PublicRabbitryPage />} />

          {/* Authenticated Rabbitry App */}
          <Route element={<ProtectedShell />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/rabbits" element={<RabbitsPage />} />
            <Route path="/rabbits/:id" element={<RabbitDetailPage />} />
            <Route path="/pedigrees" element={<PedigreesPage />} />
            <Route path="/ocr-import" element={<OcrImportPage />} />
            <Route path="/litters" element={<LittersPage />} />
            <Route path="/litters/:id" element={<LitterDetailPage />} />
            <Route path="/tasks" element={<TasksPage />} />
            <Route path="/cage-cards" element={<CageCardsPage />} />
            <Route path="/health" element={<HealthPage />} />
            <Route path="/shows" element={<ShowsPage />} />
            <Route path="/finances" element={<FinancesPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
