import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Clipboard as ClipboardIcon,
  Code2,
  LayoutDashboard,
  LogIn,
  LogOut,
  Moon,
  Sun,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Wordmark } from './Logo';
import { Button } from './ui/button';
import { applyTheme, getInitialTheme } from '../lib/theme';
import { getUserDisplayName, getUserInitial } from '../lib/user';

const NAV_ITEMS = [
  { name: 'Paste', path: '/', icon: Code2, end: true },
  { name: 'CodeLab', path: '/codelab', icon: Users },
  { name: 'Clipboard', path: '/clipboard', icon: ClipboardIcon },
  { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
];

const SITE_ORIGIN = 'https://pastejet.vercel.app';

const ROUTE_META = {
  '/': {
    title: 'PasteJet - Pastebin, Clipboard Sync and Live Code Rooms',
    description:
      'Share code with a fast pastebin, sync your clipboard across devices and code together in real-time CodeLab rooms. No account needed.',
  },
  '/codelab': {
    title: 'CodeLab - Live Collaborative Code Editor | PasteJet',
    description:
      'Create or join a CodeLab room to edit code together in real time with live cursors, chat, audio and built-in code runs. Guests welcome.',
  },
  '/clipboard': {
    title: 'Clipboard Sync - Send Text Between Devices | PasteJet',
    description:
      'Copy text on one device and pick it up on another with a short six-character code. PasteJet Clipboard syncs instantly in the browser.',
  },
  '/dashboard': {
    title: 'Dashboard - Your Pastes and Links | PasteJet',
    description:
      'Track views, copy links and clean up the pastes you have shared from one simple PasteJet dashboard.',
  },
  '/login': {
    title: 'Sign in | PasteJet',
    description:
      'Sign in with Google or GitHub to keep your pastes, custom links and CodeLab rooms tied to your account.',
  },
};

function applyRouteMeta(pathname) {
  if (typeof document === 'undefined') return;
  // PasteView sets its own title from the paste metadata.
  if (pathname.startsWith('/view/')) return;

  const meta = ROUTE_META[pathname] || {
    title: 'Page not found | PasteJet',
    description: 'The page you are looking for does not exist. Head back to PasteJet to create a paste or start a CodeLab room.',
  };
  const url = `${SITE_ORIGIN}${pathname === '/' ? '/' : pathname}`;

  document.title = meta.title;

  const setContent = (selector, attribute, value) => {
    const element = document.querySelector(selector);
    if (element) element.setAttribute(attribute, value);
  };

  setContent('link[rel="canonical"]', 'href', url);
  setContent('meta[name="description"]', 'content', meta.description);
  setContent('meta[property="og:url"]', 'content', url);
  setContent('meta[property="og:title"]', 'content', meta.title);
  setContent('meta[property="og:description"]', 'content', meta.description);
  setContent('meta[name="twitter:title"]', 'content', meta.title);
  setContent('meta[name="twitter:description"]', 'content', meta.description);
}

export default function Layout({ children }) {
  const { user, isFullAccount, signOut } = useAuth();
  const [theme, setTheme] = useState(() => getInitialTheme());
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    applyTheme(theme);
    try {
      localStorage.setItem('theme', theme);
    } catch {
      /* storage can be unavailable in private mode */
    }
  }, [theme]);

  useEffect(() => {
    window.scrollTo(0, 0);
    applyRouteMeta(location.pathname);
  }, [location.pathname]);

  const toggleTheme = () => setTheme((current) => (current === 'dark' ? 'light' : 'dark'));

  const isActive = (item) =>
    item.end ? location.pathname === item.path : location.pathname.startsWith(item.path);

  const handleSignOut = async () => {
    try {
      await signOut();
    } catch (error) {
      console.error('Sign out failed:', error);
    }
    navigate('/');
  };

  const displayName = getUserDisplayName(user);
  const loginTarget = `${location.pathname}${location.search}`;

  return (
    <div className="flex min-h-screen flex-col bg-bg text-text">
      <header className="sticky top-0 z-40 border-b border-border bg-bg/90 backdrop-blur-md">
        <div className="page-shell flex h-14 items-center justify-between gap-3">
          <div className="flex items-center gap-6">
            <Link to="/" aria-label="PasteJet home" className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60">
              <Wordmark />
            </Link>

            <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
              {NAV_ITEMS.map((item) => {
                const active = isActive(item);
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    aria-current={active ? 'page' : undefined}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium transition-colors ${
                      active ? 'bg-surface-2 text-text' : 'text-muted hover:bg-surface-2/60 hover:text-text'
                    }`}
                  >
                    <item.icon className="h-4 w-4" aria-hidden="true" />
                    {item.name}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>

            {isFullAccount ? (
              <div className="flex items-center gap-1.5 sm:gap-2">
                <Link
                  to="/dashboard"
                  className="group flex items-center gap-2 rounded-lg px-1.5 py-1 transition-colors hover:bg-surface-2"
                  title="Open dashboard"
                >
                  <span
                    aria-hidden="true"
                    className="flex h-7 w-7 items-center justify-center rounded-full border border-border bg-surface-2 text-[12px] font-semibold text-text"
                  >
                    {getUserInitial(user)}
                  </span>
                  <span className="hidden max-w-[140px] truncate text-[13px] font-medium text-text sm:inline">
                    {displayName}
                  </span>
                </Link>
                <Button variant="ghost" size="icon" onClick={handleSignOut} aria-label="Sign out" title="Sign out">
                  <LogOut className="h-4 w-4" />
                </Button>
              </div>
            ) : location.pathname === '/login' ? null : (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => navigate('/login', { state: { from: loginTarget } })}
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                Sign in
              </Button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 pb-20 md:pb-0">
        {React.isValidElement(children) ? React.cloneElement(children, { theme, user }) : children}
      </main>

      <nav
        aria-label="Mobile"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-bg/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
      >
        <div className="grid h-16 grid-cols-4">
          {NAV_ITEMS.map((item) => {
            const active = isActive(item);
            return (
              <Link
                key={item.path}
                to={item.path}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                  active ? 'text-accent' : 'text-muted hover:text-text'
                }`}
              >
                <item.icon className="h-[18px] w-[18px]" aria-hidden="true" />
                {item.name}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
