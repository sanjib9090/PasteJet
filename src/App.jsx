import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { isFirebaseConfigured, missingEnvVars } from './firebase';
import { AuthProvider, useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import RequireAccount from './components/RequireAccount';
import { Wordmark } from './components/Logo';

const Home = lazy(() => import('./pages/Home'));
const PasteView = lazy(() => import('./pages/PasteView'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Clipboard = lazy(() => import('./pages/Clipboard'));
const CodeLab = lazy(() => import('./pages/CodeLab'));
const Login = lazy(() => import('./components/Login'));
const NotFound = lazy(() => import('./pages/NotFound'));

function BootScreen({ label = 'Loading PasteJet' }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-5 bg-bg px-4 text-text">
      <Wordmark />
      <div className="flex items-center gap-2.5 text-[13px] text-muted">
        <span
          role="status"
          aria-label={label}
          className="h-4 w-4 animate-spin rounded-full border-2 border-border border-t-accent"
        />
        {label}
      </div>
    </div>
  );
}

function ConfigMissing() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-bg px-4 py-12 text-text">
      <div className="w-full max-w-lg">
        <Wordmark className="mb-6" markClassName="h-9 w-9" />
        <div className="rounded-xl border border-border bg-surface p-6 shadow-sm sm:p-7">
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-accent">Setup required</p>
          <h1 className="mt-2 text-xl font-semibold tracking-tight sm:text-2xl">Connect PasteJet to Firebase</h1>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            PasteJet needs a Firebase web app configuration before it can load. Copy <code className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[12px] text-text">.env.example</code> to{' '}
            <code className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[12px] text-text">.env</code>, fill in the values from Firebase Console → Project settings → Your apps, then restart the dev server.
          </p>

          {missingEnvVars.length > 0 && (
            <div className="mt-5">
              <p className="text-[13px] font-medium text-text">Missing variables</p>
              <ul className="mt-2 space-y-1.5">
                {missingEnvVars.map((name) => (
                  <li
                    key={name}
                    className="rounded-lg border border-border bg-surface-2 px-3 py-2 font-mono text-[12px] text-muted"
                  >
                    {name}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p className="mt-5 text-[13px] leading-relaxed text-subtle">
            Deploying on Vercel? Add the same variables under Project → Settings → Environment Variables and redeploy.
          </p>
        </div>
      </div>
    </div>
  );
}

function AppRoutes() {
  const { initializing } = useAuth();

  if (initializing) return <BootScreen />;

  return (
    <Suspense fallback={<BootScreen />}>
      <Routes>
        <Route path="/" element={<Layout><Home /></Layout>} />
        <Route path="/view/:id" element={<Layout><PasteView /></Layout>} />
        <Route path="/dashboard" element={<Layout><Dashboard /></Layout>} />
        <Route path="/clipboard" element={<Layout><Clipboard /></Layout>} />
        <Route
          path="/codelab"
          element={
            <Layout>
              <RequireAccount>
                <CodeLab />
              </RequireAccount>
            </Layout>
          }
        />
        <Route path="/login" element={<Layout><Login /></Layout>} />
        <Route path="*" element={<Layout><NotFound /></Layout>} />
      </Routes>
    </Suspense>
  );
}

export default function App() {
  if (!isFirebaseConfigured) {
    return <ConfigMissing />;
  }

  return (
    <Router>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </Router>
  );
}
