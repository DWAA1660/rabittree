import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Award, Baby, BarChart3, BookOpen, CalendarCheck, ChevronDown, ChevronRight, CircleHelp, DollarSign,
  ExternalLink, GitFork, Grid, HeartPulse, LayoutDashboard, LogOut, Mail, Menu,
  MessageSquare, QrCode, Rabbit, RefreshCw, Route, ScanLine, Settings, ShoppingBag, WifiOff, X,
} from 'lucide-react';
import { getSpeciesTerms } from '@rabbittree/shared';
import { useAuth } from '../context/AuthContext';
import { discardOfflineWrite, getOfflineQueue, retryOfflineWrite, subscribeOfflineQueue } from '../lib/api';
import { HelpDrawer } from './HelpDrawer';
import { PageHelpBanner } from './PageHelpBanner';
import { RabbitTreeQrCard } from './RabbitTreeQrCard';
import { NotificationsMenu } from './NotificationsMenu';

type NavItem = { to: string; label: string; icon: React.ComponentType<{ size?: number; strokeWidth?: number; 'aria-hidden'?: boolean | 'true' | 'false' }>; isPlainLink?: boolean };
type NavDropdownGroup = { id: string; title: string; icon: NavItem['icon']; items: NavItem[] };

const OVERVIEW_ITEM: NavItem = { to: '/', label: 'Overview', icon: LayoutDashboard };

const NAV_DROPDOWNS: NavDropdownGroup[] = [
  {
    id: 'breeding',
    title: 'Breeding',
    icon: Rabbit,
    items: [
      { to: '/rabbits', label: 'Herd', icon: Rabbit },
      { to: '/litters', label: 'Litters', icon: Baby },
      { to: '/pedigrees', label: 'Pedigrees & Genetics', icon: GitFork },
      { to: '/ocr-import', label: 'Import Pedigrees', icon: ScanLine },
    ],
  },
  {
    id: 'barn',
    title: 'Barn & Health',
    icon: CalendarCheck,
    items: [
      { to: '/tasks', label: 'Tasks & Calendar', icon: CalendarCheck },
      { to: '/barn', label: 'Cages & Feed', icon: Grid },
      { to: '/health', label: 'Health', icon: HeartPulse },
      { to: '/cage-cards', label: 'Cage Cards & QR', icon: QrCode },
      { to: '/reports', label: 'Production Reports', icon: BarChart3 },
    ],
  },
  {
    id: 'sales',
    title: 'Sales & Community',
    icon: ShoppingBag,
    items: [
      { to: '/marketplace', label: 'Marketplace', icon: ShoppingBag },
      { to: '/deliveries', label: 'Transport', icon: Route },
      { to: '/finances', label: 'Finances & Contacts', icon: DollarSign },
      { to: '/messages', label: 'Messages', icon: Mail },
      { to: '/community', label: 'Community', icon: MessageSquare },
      { to: '/shows', label: 'Shows & Legs', icon: Award },
    ],
  },
  {
    id: 'workspace',
    title: 'Workspace',
    icon: Settings,
    items: [
      { to: '/settings', label: 'Settings', icon: Settings },
      { to: '/help', label: 'Help Center', icon: BookOpen, isPlainLink: true },
    ],
  },
];

const NAV_ITEMS = [OVERVIEW_ITEM, ...NAV_DROPDOWNS.flatMap(({ items }) => items)];
const MOBILE_PATHS = ['/', '/rabbits', '/litters', '/deliveries'];
const TIPS_KEY = 'rabbittree_show_page_tips';

function isPathInItem(pathname: string, to: string) {
  return to === '/' ? pathname === '/' : (pathname === to || pathname.startsWith(`${to}/`));
}

function getActiveGroupId(pathname: string): string | null {
  const match = NAV_DROPDOWNS.find((group) => group.items.some((item) => isPathInItem(pathname, item.to)));
  return match?.id ?? null;
}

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
  const [failedOfflineWrites, setFailedOfflineWrites] = useState(() => getOfflineQueue().filter((write) => write.failure));
  const [retryingOfflineWrite, setRetryingOfflineWrite] = useState<string | null>(null);
  useEffect(() => subscribeOfflineQueue(() => {
    setFailedOfflineWrites(getOfflineQueue().filter((write) => write.failure));
  }), []);
  const pendingOfflineWrites = offlineQueueCount - failedOfflineWrites.length;

  async function retryRejectedWrite(id: string) {
    setRetryingOfflineWrite(id);
    try { await retryOfflineWrite(id); } finally { setRetryingOfflineWrite(null); }
  }

  const [helpOpen, setHelpOpen] = useState(false);
  const [msgUnreadCount, setMsgUnreadCount] = useState(0);
  const [showTips, setShowTips] = useState(() => localStorage.getItem(TIPS_KEY) === 'true');
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const active = getActiveGroupId(pathname);
    return active ? { [active]: true } : {};
  });
  const terms = getSpeciesTerms(settings?.speciesMode);
  const rabbitryName = settings?.name || `My ${terms.programLabel}`;
  const profileUrl = settings?.slug && settings.publicProfileEnabled
    ? (settings.rabbitreeNumber ? `/rt/${settings.rabbitreeNumber}` : `/r/${settings.slug}`)
    : null;
  const currentItem = NAV_ITEMS.find(({ to }) => isPathInItem(pathname, to));
  const currentLabel = currentItem?.label || (pathname.startsWith('/routes/') ? 'Shared Route' : 'Settings');

  useEffect(() => {
    toolsMenu.current?.close();
    setHelpOpen(false);
    const activeGroup = getActiveGroupId(pathname);
    if (activeGroup) {
      setOpenGroups((prev) => (prev[activeGroup] ? prev : { [activeGroup]: true }));
    }
    if (!window.location.hash) window.scrollTo(0, 0);
  }, [pathname]);

  function toggleGroup(groupId: string) {
    setOpenGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  }

  function toggleTips(next: boolean) {
    setShowTips(next);
    localStorage.setItem(TIPS_KEY, String(next));
  }

  function renderNav() {
    const OverviewIcon = OVERVIEW_ITEM.icon;
    return (
      <div className="workspace-nav-stack">
        <NavLink
          to={OVERVIEW_ITEM.to}
          end
          onClick={() => toolsMenu.current?.close()}
          className="workspace-nav-link"
        >
          <OverviewIcon size={17} strokeWidth={1.8} aria-hidden="true" />
          <span>{OVERVIEW_ITEM.label}</span>
        </NavLink>

        {NAV_DROPDOWNS.map((group) => {
          const GroupIcon = group.icon;
          const isOpen = !!openGroups[group.id];
          const hasActiveChild = group.items.some((item) => isPathInItem(pathname, item.to));
          const groupUnread = group.id === 'sales' ? msgUnreadCount : 0;

          return (
            <div key={group.id} className="workspace-nav-dropdown">
              <button
                type="button"
                className="workspace-nav-dropdown-trigger"
                aria-expanded={isOpen}
                data-active={hasActiveChild ? 'true' : undefined}
                onClick={() => toggleGroup(group.id)}
              >
                <GroupIcon size={17} strokeWidth={1.8} aria-hidden="true" />
                <span className="truncate">{group.title}</span>
                {!isOpen && groupUnread > 0 && (
                  <span className="workspace-nav-count">{groupUnread > 99 ? '99+' : groupUnread}</span>
                )}
                <ChevronDown
                  size={15}
                  strokeWidth={2}
                  aria-hidden="true"
                  className={`workspace-nav-chevron ${isOpen ? 'is-open' : ''}`}
                />
              </button>

              {isOpen && (
                <div className="workspace-nav-dropdown-panel">
                  {group.items.map(({ to, label, icon: Icon, isPlainLink }) =>
                    isPlainLink ? (
                      <Link
                        key={to}
                        to={to}
                        onClick={() => toolsMenu.current?.close()}
                        className="workspace-nav-link workspace-nav-sublink"
                      >
                        <Icon size={15} strokeWidth={1.8} aria-hidden="true" />
                        <span>{label}</span>
                      </Link>
                    ) : (
                      <NavLink
                        key={to}
                        to={to}
                        end={to === '/'}
                        onClick={() => toolsMenu.current?.close()}
                        className="workspace-nav-link workspace-nav-sublink"
                      >
                        <Icon size={15} strokeWidth={1.8} aria-hidden="true" />
                        <span>{label}</span>
                        {to === '/messages' && msgUnreadCount > 0 && (
                          <span className="workspace-nav-count">{msgUnreadCount > 99 ? '99+' : msgUnreadCount}</span>
                        )}
                      </NavLink>
                    ),
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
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
          {(isOffline || pendingOfflineWrites > 0) && (
            <div className="no-print mb-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 px-4 py-3 text-sm flex flex-wrap items-center justify-between gap-2" role="status">
              <span className="flex items-center gap-2">
                <WifiOff className="w-4 h-4 shrink-0" />
                {isOffline ? `Offline. Viewing saved records. ${pendingOfflineWrites} changes queued.` : `${pendingOfflineWrites} changes ready to sync.`}
              </span>
              {!isOffline && (
                <button type="button" disabled={syncingQueue} onClick={() => syncOfflineQueue()} className="workspace-button workspace-button-primary">
                  <RefreshCw className={`w-4 h-4 ${syncingQueue ? 'animate-spin' : ''}`} />{syncingQueue ? 'Syncing…' : 'Sync now'}
                </button>
              )}
            </div>
          )}
          {failedOfflineWrites.length > 0 && (
            <section className="no-print mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950" aria-label="Offline changes that need attention">
              <p className="font-semibold" role="status">{failedOfflineWrites.length} offline {failedOfflineWrites.length === 1 ? 'change was' : 'changes were'} not synced.</p>
              <ul className="mt-2 space-y-2">
                {failedOfflineWrites.map((write) => (
                  <li key={write.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="min-w-0 break-words">{write.failure}</span>
                    <div className="flex gap-2">
                      <button type="button" className="workspace-button" disabled={isOffline || syncingQueue || retryingOfflineWrite !== null} onClick={() => retryRejectedWrite(write.id)}>Retry</button>
                      <button type="button" className="workspace-button" disabled={syncingQueue || retryingOfflineWrite !== null} onClick={() => {
                        if (window.confirm('Discard this unsynced change?')) discardOfflineWrite(write.id);
                      }}>Discard</button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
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
