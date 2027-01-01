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
import { signOut } from 'firebase/auth';
import { auth } from '../firebase';
import { Wordmark } from './Logo';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { applyTheme, getInitialTheme } from '../lib/theme';
import { getUserDisplayName, getUserInitial, isGuestUser } from '../lib/user';

const NAV_ITEMS = [
  { name: 'Paste', path: '/', icon: Code2, end: true },
  { name: 'CodeLab', path: '/codelab', icon: Users },
  { name: 'Clipboard', path: '/clipboard', icon: ClipboardIcon },
  { name: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
];

export default function Layout({ children, user = null }) {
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
  }, [location.pathname]);

  const toggleTheme = () => setTheme((current) => (current === 'dark' ? 'light' : 'dark'));

  const isActive = (item) =>
    item.end ? location.pathname === item.path : location.pathname.startsWith(item.path);

  const handleSignOut = async () => {
    try {
      await signOut(auth);
    } catch (error) {
      console.error('Sign out failed:', error);
    }
    navigate('/');
  };

  const displayName = getUserDisplayName(user);
  const guest = isGuestUser(user);
  const loginTarget = `${location.pathname}${location.search}`;

  return (
    <div className="flex min-h-screen flex-col bg-bg text-text">
      <header className="sticky top-0 z-40 border-b border-border bg-bg/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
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

            {user ? (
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
                  {guest && (
                    <Badge variant="secondary" className="hidden sm:inline-flex">
                      Guest
                    </Badge>
                  )}
                </Link>
                <Button variant="ghost" size="icon" onClick={handleSignOut} aria-label="Sign out" title="Sign out">
                  <LogOut className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <Button size="sm" onClick={() => navigate('/login', { state: { from: loginTarget } })}>
                <LogIn className="h-4 w-4" aria-hidden="true" />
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
