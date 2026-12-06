import React, { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import {
  Award,
  Baby,
  BarChart3,
  BookOpen,
  CalendarCheck,
  DollarSign,
  ExternalLink,
  GitFork,
  Grid,
  HeartPulse,
  HelpCircle,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  QrCode,
  Rabbit as RabbitIcon,
  ScanLine,
  Settings,
  ShoppingBag,
  Truck,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { HelpDrawer } from './HelpDrawer';
import { PageHelpBanner } from './PageHelpBanner';

const NAV_ITEMS = [
  { to: '/', label: 'Barn', icon: LayoutDashboard, end: true },
  { to: '/community', label: 'Posts & Connect', icon: MessageSquare },
  { to: '/marketplace', label: 'For Sale', icon: ShoppingBag },
  { to: '/rabbits', label: 'Breeders', icon: RabbitIcon },
  { to: '/litters', label: 'Litters & Kits', icon: Baby },
  { to: '/pedigrees', label: 'Pedigrees & Lab', icon: GitFork },
  { to: '/ocr-import', label: 'OCR & PDF Import', icon: ScanLine },
  { to: '/tasks', label: 'Tasks & Chains', icon: CalendarCheck },
  { to: '/deliveries', label: 'Routes & Pickups', icon: Truck },
  { to: '/barn', label: 'Cages & Feed', icon: Grid },
  { to: '/cage-cards', label: 'Cage Cards & QR', icon: QrCode },
  { to: '/health', label: 'Health', icon: HeartPulse },
  { to: '/shows', label: 'Shows & Legs', icon: Award },
  { to: '/finances', label: 'Finances & CRM', icon: DollarSign },
  { to: '/reports', label: 'Reports & Yield', icon: BarChart3 },
  { to: '/settings', label: 'Settings', icon: Settings },
];

const MOBILE_TABS = [
  { to: '/', label: 'Barn', icon: LayoutDashboard, end: true },
  { to: '/community', label: 'Posts', icon: MessageSquare, end: false },
  { to: '/marketplace', label: 'For Sale', icon: ShoppingBag, end: false },
  { to: '/rabbits', label: 'Breeders', icon: RabbitIcon, end: false },
];
const TIPS_KEY = 'rabbittree_show_page_tips';

export function Layout() {
  const { settings, user, isOffline, logout } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [showTips, setShowTips] = useState(() => localStorage.getItem(TIPS_KEY) !== 'false');

  function toggleTips(next: boolean) {
    setShowTips(next);
    localStorage.setItem(TIPS_KEY, String(next));
  }

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[#F6F5F0] overflow-x-hidden">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-[#1B4332] text-[#EDF6F0] border-r border-[#143326]">
        <div className="px-5 py-5 flex items-center gap-3 border-b border-white/10">
          <div className="w-9 h-9 rounded-xl bg-[#D8F3DC] text-[#1B4332] flex items-center justify-center font-bold text-lg shadow-sm">
            🐇
          </div>
          <div className="min-w-0">
            <div className="font-bold tracking-tight text-white text-base leading-tight">RabbitTree</div>
            <div className="text-xs text-[#B7E4C7] truncate">{settings?.name || 'My Rabbitry'}</div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-[#D8F3DC] text-[#1B4332] shadow-sm'
                    : 'text-[#D8F3DC]/80 hover:bg-white/10 hover:text-white'
                }`
              }
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="p-3 border-t border-white/10 space-y-1.5">
          <div className="grid grid-cols-2 gap-1.5">
            <Link
              to="/home"
              className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium bg-white/10 hover:bg-white/15 text-[#D8F3DC] transition-colors"
            >
              <Home className="w-3.5 h-3.5" /> Features
            </Link>
            <button
              onClick={() => setHelpOpen(true)}
              className="flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-medium bg-white/10 hover:bg-white/15 text-[#D8F3DC] transition-colors cursor-pointer"
            >
              <HelpCircle className="w-3.5 h-3.5" /> Help
            </button>
          </div>
          {settings?.slug && settings.publicProfileEnabled && (
            <a
              href={`/r/${settings.slug}`}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium bg-white/10 hover:bg-white/15 text-[#D8F3DC] transition-colors"
            >
              <span>Public Showcase</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
          <div className="flex items-center justify-between px-3 py-1.5 text-xs text-[#B7E4C7]">
            <span className="truncate">{user?.ownerName}</span>
            <button
              onClick={logout}
              title="Sign out"
              className="p-1.5 rounded-lg hover:bg-white/10 text-[#D8F3DC] cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="no-print md:hidden sticky top-0 z-30 bg-[#1B4332] text-white px-4 py-3 flex items-center justify-between shadow-sm">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-lg bg-[#D8F3DC] text-[#1B4332] flex items-center justify-center text-sm">
            🐇
          </span>
          <div className="min-w-0">
            <div className="font-bold text-sm leading-tight">RabbitTree</div>
            <div className="text-[11px] text-[#B7E4C7] truncate">{settings?.name}</div>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setHelpOpen(true)}
            className="p-2 rounded-lg bg-white/10 hover:bg-white/15"
            aria-label="Open help"
          >
            <HelpCircle className="w-5 h-5" />
          </button>
          <button
            onClick={() => setDrawerOpen(true)}
            className="p-2 rounded-lg bg-white/10 hover:bg-white/15"
            aria-label="Open menu"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="no-print fixed inset-0 z-50 md:hidden flex">
          <div className="fixed inset-0 bg-black/50" onClick={() => setDrawerOpen(false)} />
          <div className="relative ml-auto w-72 max-w-[85vw] bg-[#1B4332] text-white h-full flex flex-col p-4 shadow-xl">
            <div className="flex items-center justify-between pb-4 border-b border-white/10">
              <span className="font-bold text-base">All Modules</span>
              <button onClick={() => setDrawerOpen(false)} className="p-1.5 rounded-lg hover:bg-white/10">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 py-3 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  onClick={() => setDrawerOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium ${
                      isActive ? 'bg-[#D8F3DC] text-[#1B4332]' : 'text-[#D8F3DC]/85 hover:bg-white/10'
                    }`
                  }
                >
                  <Icon className="w-4 h-4" />
                  <span>{label}</span>
                </NavLink>
              ))}
              <div className="pt-2 mt-2 border-t border-white/10 space-y-1">
                <Link
                  to="/home"
                  onClick={() => setDrawerOpen(false)}
                  className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-[#D8F3DC]/85 hover:bg-white/10"
                >
                  <Home className="w-4 h-4" /> Home &amp; Feature Showcase
                </Link>
                <Link
                  to="/help"
                  onClick={() => setDrawerOpen(false)}
                  className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-[#D8F3DC]/85 hover:bg-white/10"
                >
                  <BookOpen className="w-4 h-4" /> Help Center
                </Link>
              </div>
            </nav>
            <button
              onClick={() => {
                setDrawerOpen(false);
                logout();
              }}
              className="mt-2 flex items-center justify-center gap-2 w-full py-2.5 rounded-xl bg-white/10 text-sm font-medium"
            >
              <LogOut className="w-4 h-4" /> Sign Out
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 md:pl-64 pb-24 md:pb-8 min-w-0 max-w-full">
        {isOffline && (
          <div className="no-print bg-amber-100 border-b border-amber-300 text-amber-900 px-4 py-2 text-xs font-medium flex items-center gap-2">
            <WifiOff className="w-4 h-4 shrink-0" />
            <span>Offline Barn Mode — viewing cached rabbitry records. Reconnect to save changes.</span>
          </div>
        )}

        {/* Persistent Top Help Bar (Desktop) */}
        <div className="no-print hidden md:flex items-center justify-end gap-2 px-8 pt-4 max-w-7xl mx-auto">
          {!showTips && (
            <button
              onClick={() => toggleTips(true)}
              className="text-xs font-medium text-stone-500 hover:text-[#1B4332] px-2.5 py-1 rounded-lg hover:bg-stone-200/60 cursor-pointer"
            >
              Show page tips
            </button>
          )}
          <Link
            to="/help"
            className="inline-flex items-center gap-1 text-xs font-semibold text-stone-600 hover:text-[#1B4332] px-2.5 py-1.5 rounded-lg hover:bg-stone-200/60"
          >
            <BookOpen className="w-3.5 h-3.5" /> Help Center
          </Link>
          <button
            onClick={() => setHelpOpen(true)}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1B4332] bg-white border border-[#E5E2D8] hover:border-[#1B4332] px-3 py-1.5 rounded-xl shadow-2xs cursor-pointer"
          >
            <HelpCircle className="w-3.5 h-3.5" /> Page Help
          </button>
        </div>

        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 md:py-5">
          <PageHelpBanner
            visible={showTips}
            onHide={() => toggleTips(false)}
            onOpenHelp={() => setHelpOpen(true)}
          />
          <Outlet />
        </div>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav className="no-print md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-[#E5E2D8] safe-bottom grid grid-cols-5 px-0.5 pt-1.5 shadow-[0_-2px_10px_rgba(0,0,0,0.04)]">
        {MOBILE_TABS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-0.5 py-1 rounded-lg text-[10px] font-semibold leading-tight transition-colors ${
                isActive ? 'text-[#1B4332]' : 'text-stone-500'
              }`
            }
          >
            <Icon className="w-5 h-5 shrink-0" />
            <span className="whitespace-nowrap">{label}</span>
          </NavLink>
        ))}
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-lg text-[10px] font-semibold leading-tight cursor-pointer ${
            drawerOpen ? 'text-[#1B4332]' : 'text-stone-500'
          }`}
        >
          <Menu className="w-5 h-5 shrink-0" />
          <span className="whitespace-nowrap">More</span>
        </button>
      </nav>

      {/* Context-Aware Slide-Over Help Menu */}
      <HelpDrawer open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}
