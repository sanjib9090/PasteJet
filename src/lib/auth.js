import {
  GithubAuthProvider,
  GoogleAuthProvider,
  getRedirectResult,
  linkWithPopup,
  linkWithRedirect,
  signInAnonymously,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import { auth } from '../firebase';

/** Popup failures that are worth retrying with a full-page redirect. */
const POPUP_FALLBACK_CODES = new Set(['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment']);

function canOpenPopup() {
  return typeof window !== 'undefined' && typeof window.open === 'function';
}

/** Some in-app browsers expose Firebase popups without a working window.open. */
function shouldFallBackToRedirect(error) {
  if (!error) return false;
  if (POPUP_FALLBACK_CODES.has(error.code)) return true;
  return error.name === 'TypeError';
}

const LOCAL_GUEST_KEY = 'pastejet.guest.v1';

/** Errors where linking a guest to an existing account should fall back to a normal sign-in. */
const LINK_RECOVERY_CODES = new Set(['auth/credential-already-in-use', 'auth/email-already-in-use']);

function makeAuthError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

/* -------------------------------------------------------------------------- */
/*  Local guest (on-device fallback when anonymous auth is unavailable)        */
/* -------------------------------------------------------------------------- */

export function readLocalGuest() {
  try {
    const raw = localStorage.getItem(LOCAL_GUEST_KEY);
    if (!raw) return null;
    const guest = JSON.parse(raw);
    if (!guest || typeof guest.uid !== 'string' || !guest.uid) return null;
    return guest;
  } catch {
    return null;
  }
}

export function clearLocalGuest() {
  try {
    localStorage.removeItem(LOCAL_GUEST_KEY);
  } catch {
    /* storage unavailable */
  }
}

function createLocalGuest() {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  const guest = {
    uid: `local-guest-${randomPart}`,
    displayName: 'Guest',
    email: null,
    isAnonymous: true,
    isLocalGuest: true,
    providerData: [],
  };
  try {
    localStorage.setItem(LOCAL_GUEST_KEY, JSON.stringify(guest));
  } catch {
    /* storage unavailable: the session still works until reload */
  }
  return guest;
}

/* -------------------------------------------------------------------------- */
/*  Sign-in flows                                                              */
/* -------------------------------------------------------------------------- */

async function popupOrRedirect(popupFn, redirectFn) {
  // Skip the popup path when the browser has no window.open at all, then use a
  // full-page redirect so sign-in still works in restricted webviews.
  if (!canOpenPopup()) {
    await redirectFn();
    return { redirecting: true, user: null };
  }

  try {
    return { redirecting: false, user: (await popupFn()).user };
  } catch (error) {
    if (shouldFallBackToRedirect(error)) {
      await redirectFn();
      return { redirecting: true, user: null };
    }
    throw error;
  }
}

/**
 * Signs in with Google or GitHub.
 * - When the current user is a Firebase guest, the account is linked to the
 *   guest instead of replacing it, so pastes created as a guest stay owned.
 * - Falls back to a full-page redirect if the popup is blocked.
 */
export async function signInWithProvider(providerId) {
  if (!auth) throw makeAuthError('auth/not-configured', 'Firebase is not configured.');
  const provider = providerId === 'github' ? new GithubAuthProvider() : new GoogleAuthProvider();
  if (providerId !== 'github') provider.setCustomParameters({ prompt: 'select_account' });

  const current = auth.currentUser;

  if (current?.isAnonymous) {
    try {
      const result = await popupOrRedirect(
        () => linkWithPopup(current, provider),
        () => linkWithRedirect(current, provider),
      );
      if (result.user) clearLocalGuest();
      return { ...result, upgraded: Boolean(result.user) };
    } catch (error) {
      if (error?.code === 'auth/provider-already-linked') {
        return { user: current, redirecting: false, upgraded: false };
      }
      if (!LINK_RECOVERY_CODES.has(error?.code)) throw error;
      // The provider account already belongs to a PasteJet user: sign into it.
    }
  }

  const result = await popupOrRedirect(
    () => signInWithPopup(auth, provider),
    () => signInWithRedirect(auth, provider),
  );
  if (result.user) clearLocalGuest();
  return { ...result, upgraded: false };
}

/** Completes a pending redirect sign-in (called once when the app boots). */
export async function completeRedirectSignIn() {
  if (!auth) return null;
  const result = await getRedirectResult(auth);
  if (result?.user) clearLocalGuest();
  return result?.user ?? null;
}

/**
 * Guest sign-in. Prefers Firebase anonymous auth (real account, can manage
 * pastes). If anonymous auth is disabled or unreachable, falls back to an
 * on-device guest session stored in localStorage.
 */
export async function signInAsGuest() {
  if (auth) {
    try {
      const credential = await signInAnonymously(auth);
      clearLocalGuest();
      return { user: credential.user, mode: 'firebase', error: null };
    } catch (error) {
      return { user: createLocalGuest(), mode: 'local', error };
    }
  }
  return { user: createLocalGuest(), mode: 'local', error: null };
}

/** Signs out of Firebase and clears any local guest session. */
export async function signOutEverywhere() {
  clearLocalGuest();
  if (!auth) return;
  try {
    await signOut(auth);
  } catch (error) {
    console.warn('Firebase sign-out failed:', error?.code || error);
  }
}

/* -------------------------------------------------------------------------- */
/*  Error messages                                                             */
/* -------------------------------------------------------------------------- */

const ERROR_MESSAGES = {
  'auth/not-configured': 'Firebase is not configured. Add your Firebase keys to .env and restart the app.',
  'auth/popup-closed-by-user': 'The sign-in window was closed before finishing. Try again when you are ready.',
  'auth/cancelled-popup-request': 'Sign-in was interrupted by another request. Please try again.',
  'auth/popup-blocked': 'Your browser blocked the sign-in window. Allow pop-ups for this site and try again.',
  'auth/operation-not-supported-in-this-environment':
    'This browser cannot open a sign-in window. Open PasteJet in a regular browser tab and try again.',
  'auth/operation-not-allowed':
    'This sign-in method is not enabled for the project. Enable it in Firebase Console → Authentication → Sign-in method.',
  'auth/admin-restricted-operation':
    'Guest sign-in (anonymous authentication) is disabled for this project. Enable Anonymous in Firebase Console → Authentication → Sign-in method.',
  'auth/unauthorized-domain':
    'This domain is not authorized for sign-in. Add it in Firebase Console → Authentication → Settings → Authorized domains.',
  'auth/account-exists-with-different-credential':
    'An account already exists with this email using a different sign-in method. Use the provider you originally signed up with.',
  'auth/credential-already-in-use':
    'That account is already linked to another PasteJet user. Try signing in with it directly.',
  'auth/email-already-in-use': 'That email is already linked to another PasteJet user. Try signing in with it directly.',
  'auth/network-request-failed': 'Network error. Check your connection and try again.',
  'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
  'auth/user-disabled': 'This account has been disabled.',
  'auth/user-not-found': 'No account was found for that sign-in.',
  'auth/web-storage-unsupported':
    'Your browser is blocking storage for this site. Allow cookies/site data and reload the page.',
  'auth/invalid-api-key': 'The Firebase API key is invalid. Check your environment variables.',
  'auth/app-not-authorized': 'This app is not authorized to use Firebase Authentication with this API key.',
};

/** Turns a Firebase error into a sentence that is safe to show to people. */
export function getAuthErrorMessage(error, fallback = 'Something went wrong while signing in. Please try again.') {
  if (!error) return fallback;
  if (error.name === 'TypeError' && /window\.open/i.test(String(error.message || ''))) {
    return 'This browser cannot open a sign-in window. Open PasteJet in a regular browser tab and try again.';
  }
  if (ERROR_MESSAGES[error.code]) return ERROR_MESSAGES[error.code];
  const raw = typeof error.message === 'string' ? error.message.replace(/^Firebase:\s*/, '').replace(/\(auth\/.*\)\.?/, '').trim() : '';
  return raw || fallback;
}
