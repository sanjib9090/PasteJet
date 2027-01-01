import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '../firebase';
import {
  clearLocalGuest,
  completeRedirectSignIn,
  getAuthErrorMessage,
  readLocalGuest,
  signInAsGuest,
  signInWithProvider,
  signOutEverywhere,
} from '../lib/auth';
import { isGuestUser } from '../lib/user';

const AuthContext = createContext(null);

const AUTH_TIMEOUT_MS = 8000;

/**
 * Single source of truth for auth state.
 *
 * `user` resolves to the Firebase user when there is one, otherwise to the
 * on-device local guest (only created when Firebase anonymous auth is
 * unavailable). Pages should read `user`/`isGuest` from here instead of
 * touching `auth.currentUser` directly.
 */
export function AuthProvider({ children }) {
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [localGuest, setLocalGuest] = useState(() => readLocalGuest());
  const [initializing, setInitializing] = useState(Boolean(auth));
  const [authError, setAuthError] = useState(null);
  const [redirectError, setRedirectError] = useState(null);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!auth) {
      setInitializing(false);
      return undefined;
    }

    let cancelled = false;
    let authSettled = false;
    let redirectSettled = false;

    const finishIfReady = () => {
      if (!cancelled && authSettled && redirectSettled) setInitializing(false);
    };

    const timeout = setTimeout(() => {
      if (cancelled) return;
      if (!authSettled) {
        setAuthError('Checking your session is taking longer than expected. Reload the page if this persists.');
      }
      setInitializing(false);
    }, AUTH_TIMEOUT_MS);

    // Completes a pending popup-fallback redirect before we trust "signed out".
    completeRedirectSignIn()
      .then((user) => {
        if (cancelled || !user) return;
        clearLocalGuest();
        setLocalGuest(null);
        setFirebaseUser(user);
      })
      .catch((error) => {
        if (!cancelled) setRedirectError(getAuthErrorMessage(error));
      })
      .finally(() => {
        redirectSettled = true;
        finishIfReady();
      });

    const unsubscribe = onAuthStateChanged(
      auth,
      (user) => {
        if (cancelled) return;
        authSettled = true;
        setFirebaseUser(user);
        setAuthError(null);
        if (user && !user.isAnonymous) {
          // A real account is signed in — any on-device guest is no longer relevant.
          clearLocalGuest();
          setLocalGuest(null);
        }
        finishIfReady();
      },
      (error) => {
        if (cancelled) return;
        authSettled = true;
        redirectSettled = true;
        console.error('Auth state error:', error);
        setAuthError('We could not verify your session. Reload the page to try again.');
        finishIfReady();
      },
    );

    return () => {
      cancelled = true;
      clearTimeout(timeout);
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, []);

  const signIn = useCallback(async (providerId) => {
    const result = await signInWithProvider(providerId);
    if (result.user) {
      clearLocalGuest();
      setLocalGuest(null);
      setFirebaseUser(result.user);
    }
    return result;
  }, []);

  const continueAsGuest = useCallback(async () => {
    const result = await signInAsGuest();
    if (result.mode === 'local') {
      setLocalGuest(result.user);
    } else {
      setLocalGuest(null);
      setFirebaseUser(result.user);
    }
    return result;
  }, []);

  const signOut = useCallback(async () => {
    clearLocalGuest();
    setLocalGuest(null);
    setFirebaseUser(null);
    await signOutEverywhere();
  }, []);

  const clearRedirectError = useCallback(() => setRedirectError(null), []);

  /**
   * Re-reads the current Firebase user after profile changes (for example
   * `updateProfile`) so consumers re-render with the new display name.
   */
  const refreshUser = useCallback(() => {
    if (auth?.currentUser) setFirebaseUser(auth.currentUser);
    setRevision((value) => value + 1);
  }, []);

  const user = firebaseUser ?? localGuest;
  const isGuest = isGuestUser(user);

  const value = useMemo(
    () => ({
      user,
      firebaseUser,
      initializing,
      authError,
      redirectError,
      isAuthenticated: Boolean(user),
      isGuest,
      isLocalGuest: Boolean(user?.isLocalGuest),
      isFullAccount: Boolean(user) && !isGuest,
      signIn,
      continueAsGuest,
      signOut,
      refreshUser,
      clearRedirectError,
    }),
    [
      user,
      firebaseUser,
      initializing,
      authError,
      redirectError,
      isGuest,
      revision,
      signIn,
      continueAsGuest,
      signOut,
      refreshUser,
      clearRedirectError,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside <AuthProvider>.');
  }
  return context;
}

export default AuthContext;
