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
 * PasteJet works without an account. On first load a silent guest session is
 * started (Firebase anonymous auth, or an on-device local guest when anonymous
 * auth is unavailable) so pasting, options and the dashboard work straight
 * away. Signing in with Google or GitHub upgrades that guest so the work
 * created before signing in stays owned by the account.
 *
 * `user` resolves to the Firebase user when there is one, otherwise to the
 * local guest. `isFullAccount` is true only for a real signed-in account.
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
      let cancelled = false;
      signInAsGuest()
        .then((result) => {
          if (cancelled) return;
          if (result.mode === 'local') setLocalGuest(result.user);
          setInitializing(false);
        })
        .catch(() => {
          if (!cancelled) setInitializing(false);
        });
      return () => {
        cancelled = true;
      };
    }

    let cancelled = false;
    let authSettled = false;
    let redirectSettled = false;
    let guestSettled = false;
    let booted = false;
    let timedOut = false;
    let startedGuest = false;
    let currentFirebaseUser = auth.currentUser ?? null;

    const finishIfReady = () => {
      if (cancelled || booted) return;
      if (authSettled && redirectSettled && guestSettled) {
        booted = true;
        setInitializing(false);
      }
    };

    const maybeStartGuest = () => {
      if (cancelled || booted || timedOut || startedGuest) return;
      if (!authSettled || !redirectSettled) return;

      if (currentFirebaseUser) {
        guestSettled = true;
        finishIfReady();
        return;
      }

      // An on-device guest from an earlier visit is reused instead of
      // creating a new identity on every load.
      const existingGuest = readLocalGuest();
      if (existingGuest) {
        setLocalGuest(existingGuest);
        guestSettled = true;
        finishIfReady();
        return;
      }

      startedGuest = true;
      signInAsGuest()
        .then((result) => {
          if (cancelled) return;
          if (result.mode === 'local') {
            setLocalGuest(result.user);
          } else {
            currentFirebaseUser = result.user;
            setLocalGuest(null);
            setFirebaseUser(result.user);
          }
        })
        .catch((error) => {
          if (!cancelled) console.warn('Could not start a guest session:', error?.code || error);
        })
        .finally(() => {
          guestSettled = true;
          finishIfReady();
        });
    };

    const timeout = setTimeout(() => {
      if (cancelled || booted) return;
      timedOut = true;
      setAuthError('Checking your session is taking longer than expected. Reload the page if this persists.');
      setInitializing(false);
    }, AUTH_TIMEOUT_MS);

    // Completes a pending popup-fallback redirect before we trust "signed out".
    completeRedirectSignIn()
      .then((user) => {
        if (cancelled || !user) return;
        clearLocalGuest();
        setLocalGuest(null);
        currentFirebaseUser = user;
        setFirebaseUser(user);
      })
      .catch((error) => {
        if (!cancelled) setRedirectError(getAuthErrorMessage(error));
      })
      .finally(() => {
        redirectSettled = true;
        if (currentFirebaseUser) {
          guestSettled = true;
          finishIfReady();
        } else {
          maybeStartGuest();
        }
      });

    const unsubscribe = onAuthStateChanged(
      auth,
      (user) => {
        if (cancelled) return;
        authSettled = true;
        currentFirebaseUser = user;
        setFirebaseUser(user);
        setAuthError(null);
        if (user && !user.isAnonymous) {
          // A real account is signed in, so any on-device guest is obsolete.
          clearLocalGuest();
          setLocalGuest(null);
        }
        if (user) {
          guestSettled = true;
          finishIfReady();
        } else if (!booted) {
          maybeStartGuest();
        }
      },
      (error) => {
        if (cancelled) return;
        authSettled = true;
        redirectSettled = true;
        guestSettled = true;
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

  /** Only used by the non-Firebase fallback path; kept for API compatibility. */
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
    // Signing out returns to the default no-account experience, so a fresh
    // guest session starts straight away.
    try {
      const result = await signInAsGuest();
      if (result.mode === 'local') {
        setLocalGuest(result.user);
      } else {
        setLocalGuest(null);
        setFirebaseUser(result.user);
      }
    } catch (error) {
      console.warn('Could not start a guest session after sign out:', error?.code || error);
    }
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
