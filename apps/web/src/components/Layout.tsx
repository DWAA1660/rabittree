import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Award, Baby, BarChart3, BookOpen, CalendarCheck, ChevronRight, CircleHelp, DollarSign,
  ExternalLink, GitFork, Grid, HeartPulse, LayoutDashboard, LogOut, Mail, Menu,
  MessageSquare, QrCode, Rabbit, RefreshCw, Route, ScanLine, Settings, ShoppingBag, WifiOff, X,
} from 'lucide-react';
import { getSpeciesTerms } from '@rabbittree/shared';
import { useAuth } from '../context/AuthContext';
import { HelpDrawer } from './HelpDrawer';
import { PageHelpBanner } from './PageHelpBanner';
import { RabbitTreeQrCard } from './RabbitTreeQrCard';
import { NotificationsMenu } from './NotificationsMenu';

const NAV_GROUPS = [
  { items: [{ to: '/', label: 'Overview', icon: LayoutDashboard }] },
  { title: 'Breeding', items: [
    { to: '/rabbits', label: 'Herd', icon: Rabbit },
    { to: '/litters', label: 'Litters', icon: Baby },
    { to: '/pedigrees', label: 'Pedigrees & Genetics', icon: GitFork },
    { to: '/ocr-import', label: 'Import Pedigrees', icon: ScanLine },
    { to: '/shows', label: 'Shows & Legs', icon: Award },
  ] },
  { title: 'Barn management', items: [
    { to: '/tasks', label: 'Tasks & Calendar', icon: CalendarCheck },
    { to: '/barn', label: 'Cages & Feed', icon: Grid },
    { to: '/health', label: 'Health', icon: HeartPulse },
    { to: '/cage-cards', label: 'Cage Cards & QR', icon: QrCode },
    { to: '/reports', label: 'Production Reports', icon: BarChart3 },
  ] },
  { title: 'Sales & transport', items: [
    { to: '/marketplace', label: 'Marketplace', icon: ShoppingBag },
    { to: '/deliveries', label: 'Transport', icon: Route },
    { to: '/finances', label: 'Finances & Contacts', icon: DollarSign },
    { to: '/messages', label: 'Messages', icon: Mail },
    { to: '/community', label: 'Community', icon: MessageSquare },
  ] },
];

const NAV_ITEMS = NAV_GROUPS.flatMap(({ items }) => items);
const MOBILE_PATHS = ['/', '/rabbits', '/litters', '/deliveries'];
const TIPS_KEY = 'rabbittree_show_page_tips';

function Brand() {
  return (
    <Link to="/" className="workspace-brand">
      <img src="/logo-mark.png" alt="" width="38" height="38" className="rounded-lg" />
      <span>RabbitTree</span>
    </Link>
  );
}

export function Layout() {
  const { settings, user, isOffline, offlineQueueCount, syncingQueue, syncOfflineQueue, logout } = useAuth();
  const { pathname } = useLocation();
  const toolsMenu = useRef<HTMLDialogElement>(null);
  const qrDialog = useRef<HTMLDialogElement>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const [msgUnreadCount, setMsgUnreadCount] = useState(0);
  const [showTips, setShowTips] = useState(() => localStorage.getItem(TIPS_KEY) === 'true');
  const terms = getSpeciesTerms(settings?.speciesMode);
  const rabbitryName = settings?.name || `My ${terms.programLabel}`;
  const profileUrl = settings?.slug && settings.publicProfileEnabled
    ? (settings.rabbitreeNumber ? `/rt/${settings.rabbitreeNumber}` : `/r/${settings.slug}`)
    : null;
  const currentItem = NAV_ITEMS.find(({ to }) => pathname === to || pathname.startsWith(`${to}/`));
  const currentLabel = currentItem?.label || (pathname.startsWith('/routes/') ? 'Shared Route' : 'Settings');

  useEffect(() => {
    toolsMenu.current?.close();
    setHelpOpen(false);
    if (!window.location.hash) window.scrollTo(0, 0);
  }, [pathname]);

  function toggleTips(next: boolean) {
    setShowTips(next);
    localStorage.setItem(TIPS_KEY, String(next));
  }

  function renderNav() {
    return (
      <>
        {NAV_GROUPS.map(({ title, items }) => (
          <div key={title ?? 'overview'} className="workspace-nav-group">
            {title && <div className="workspace-nav-label">{title}</div>}
            {items.map(({ to, label, icon: Icon }) => (
              <NavLink key={to} to={to} end={to === '/'} onClick={() => toolsMenu.current?.close()} className="workspace-nav-link">
                <Icon size={17} strokeWidth={1.8} aria-hidden="true" />
                <span>{label}</span>
                {to === '/messages' && msgUnreadCount > 0 && <span className="workspace-nav-count">{msgUnreadCount > 99 ? '99+' : msgUnreadCount}</span>}
              </NavLink>
            ))}
          </div>
        ))}
        <div className="workspace-nav-group">
          <div className="workspace-nav-label">Workspace</div>
          <NavLink to="/settings" onClick={() => toolsMenu.current?.close()} className="workspace-nav-link"><Settings size={17} strokeWidth={1.8} /> <span>Settings</span></NavLink>
          <Link to="/help" className="workspace-nav-link"><BookOpen size={17} strokeWidth={1.8} /> <span>Help Center</span></Link>
        </div>
      </>
    );
  }

  function renderAccount() {
    return (
      <div className="workspace-account">
        {settings?.rabbitreeNumber && (
          <button type="button" className="workspace-account-link" onClick={() => { toolsMenu.current?.close(); qrDialog.current?.showModal(); }}>
            <QrCode size={16} /> RabbitTree ID
          </button>
        )}
        {profileUrl && <a href={profileUrl} target="_blank" rel="noreferrer" className="workspace-account-link"><ExternalLink size={16} /> Public profile</a>}
        <div className="workspace-account-person">
          <span className="workspace-avatar" aria-hidden="true">{user?.ownerName?.trim().charAt(0).toUpperCase() || 'R'}</span>
          <div className="min-w-0">
            <div className="truncate font-semibold">{user?.ownerName || rabbitryName}</div>
            {user?.ownerName && <div className="truncate text-xs opacity-70">{rabbitryName}</div>}
          </div>
          <button type="button" className="workspace-signout" onClick={logout} aria-label="Sign out" title="Sign out"><LogOut size={17} /></button>
        </div>
      </div>
    );
  }

  return (
    <div className="workspace">
      <a href="#main-content" className="workspace-skip no-print">Skip to content</a>
      <aside className="workspace-sidebar no-print">
        <div className="workspace-brand-wrap"><Brand /></div>
        <nav className="workspace-navigation" aria-label="Workspace navigation">{renderNav()}</nav>
        {renderAccount()}
      </aside>

      <div className="workspace-body">
        <header className="workspace-header no-print">
          <div className="workspace-header-inner">
            <div className="workspace-mobile-brand"><Brand /></div>
            <div className="workspace-breadcrumb">
              <Link to="/" className="truncate">{rabbitryName}</Link><ChevronRight size={14} /><span>{currentLabel}</span>
            </div>
            <div className="workspace-utilities">
              <Link to="/messages" className="workspace-icon-button" aria-label={msgUnreadCount ? `Messages, ${msgUnreadCount} unread` : 'Messages'} title="Messages">
                <Mail size={18} />{msgUnreadCount > 0 && <span className="workspace-unread-dot" />}
              </Link>
              <NotificationsMenu onCountsChange={({ messages }) => setMsgUnreadCount(messages)} />
              <button className="workspace-icon-button" type="button" onClick={() => setHelpOpen(true)} aria-label="Page help" title="Page help"><CircleHelp size={19} /></button>
              <Link to="/settings" className="workspace-avatar workspace-header-avatar" aria-label="Workspace settings" title="Workspace settings">
                {user?.ownerName?.trim().charAt(0).toUpperCase() || 'R'}
              </Link>
            </div>
          </div>
        </header>

        <main id="main-content" className="workspace-content">
          {(isOffline || offlineQueueCount > 0) && (
            <div className="no-print mb-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 px-4 py-3 text-sm flex flex-wrap items-center justify-between gap-2" role="status">
              <span className="flex items-center gap-2">
                <WifiOff className="w-4 h-4 shrink-0" />
                {isOffline ? `Offline. Viewing saved records. ${offlineQueueCount} changes queued.` : `${offlineQueueCount} changes ready to sync.`}
              </span>
              {!isOffline && (
                <button type="button" disabled={syncingQueue} onClick={() => syncOfflineQueue()} className="workspace-button workspace-button-primary">
                  <RefreshCw className={`w-4 h-4 ${syncingQueue ? 'animate-spin' : ''}`} />{syncingQueue ? 'Syncing…' : 'Sync now'}
                </button>
              )}
            </div>
          )}
          <PageHelpBanner visible={showTips} onHide={() => toggleTips(false)} onOpenHelp={() => setHelpOpen(true)} />
          <Outlet />
        </main>
      </div>

      <nav className="workspace-mobile-nav no-print" aria-label="Quick navigation">
        {NAV_ITEMS.filter(({ to }) => MOBILE_PATHS.includes(to)).map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} end={to === '/'}><span><Icon size={20} strokeWidth={1.8} /></span>{label}</NavLink>
        ))}
        <button type="button" onClick={() => toolsMenu.current?.showModal()}><span><Menu size={20} /></span>More</button>
      </nav>

      <dialog ref={toolsMenu} className="workspace-menu no-print" aria-labelledby="workspace-menu-title" onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
        <div className="workspace-menu-inner">
          <div className="workspace-menu-heading">
            <h2 id="workspace-menu-title">{rabbitryName}</h2>
            <button autoFocus type="button" className="workspace-signout" onClick={() => toolsMenu.current?.close()} aria-label="Close menu"><X size={20} /></button>
          </div>
          <nav className="workspace-navigation" aria-label="All tools">{renderNav()}</nav>
          {renderAccount()}
        </div>
      </dialog>

      <HelpDrawer open={helpOpen} onClose={() => setHelpOpen(false)} footer={(
        <label className="flex items-center gap-2 text-sm text-stone-700">
          <input type="checkbox" checked={showTips} onChange={(event) => toggleTips(event.target.checked)} className="accent-[#1B4332]" />
          Show tips on each page
        </label>
      )} />

      <dialog ref={qrDialog} className="workspace-qr-dialog no-print" aria-labelledby="workspace-qr-title" onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
        {settings && (
          <div>
            <div className="flex items-center justify-between gap-2 mb-4">
              <h2 id="workspace-qr-title" className="font-bold text-lg">RabbitTree ID &amp; QR code</h2>
              <button type="button" onClick={() => qrDialog.current?.close()} className="workspace-icon-button" aria-label="Close QR code"><X size={18} /></button>
            </div>
            <RabbitTreeQrCard name={settings.name} slug={settings.slug} rabbitreeNumber={settings.rabbitreeNumber} speciesMode={settings.speciesMode} prefix={settings.prefix} arbaNumber={settings.arbaNumber} location={settings.location} />
          </div>
        )}
      </dialog>
    </div>
  );
}
