import {
  GithubAuthProvider,
  GoogleAuthProvider,
  OAuthProvider,
  getRedirectResult,
  linkWithRedirect,
  signInAnonymously,
  signInWithCredential,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import { auth } from '../firebase';

const LOCAL_GUEST_KEY = 'pastejet.guest.v1';

/** Errors where linking a guest to an existing account should fall back to a normal sign-in. */
const LINK_RECOVERY_CODES = new Set(['auth/credential-already-in-use', 'auth/email-already-in-use']);

/** Remembers which provider started a redirect so the return leg can recover. */
const REDIRECT_PROVIDER_KEY = 'pastejet.auth.redirectProvider.v1';

function makeAuthError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function rememberRedirectProvider(providerId) {
  try {
    if (providerId) sessionStorage.setItem(REDIRECT_PROVIDER_KEY, providerId);
    else sessionStorage.removeItem(REDIRECT_PROVIDER_KEY);
  } catch {
    /* storage unavailable */
  }
}

function readRedirectProvider() {
  try {
    return sessionStorage.getItem(REDIRECT_PROVIDER_KEY);
  } catch {
    return null;
  }
}

/**
 * A failed guest link still carries the provider credential in the error.
 * Pull it out so the person can be signed into the existing account without
 * being sent through the provider a second time.
 */
function credentialFromLinkError(error, expectedProviderId) {
  if (!error) return null;
  const tokenResponse = error.customData?._tokenResponse;
  const providerId = tokenResponse?.providerId || expectedProviderId;
  try {
    if (providerId === GoogleAuthProvider.PROVIDER_ID) {
      return GoogleAuthProvider.credentialFromError(error) || null;
    }
    if (providerId === GithubAuthProvider.PROVIDER_ID) {
      return GithubAuthProvider.credentialFromError(error) || null;
    }
    if (providerId) {
      return OAuthProvider.credentialFromError(error) || null;
    }
  } catch {
    return null;
  }
  return null;
}

function createProvider(providerId) {
  if (providerId === 'github' || providerId === GithubAuthProvider.PROVIDER_ID) {
    return new GithubAuthProvider();
  }
  if (providerId === 'google' || providerId === GoogleAuthProvider.PROVIDER_ID) {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    return provider;
  }
  return new OAuthProvider(providerId);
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

/** Starts a full-page sign-in redirect, remembering the provider for recovery. */
async function startSignInWithRedirect(authInstance, provider) {
  rememberRedirectProvider(provider.providerId);
  try {
    await signInWithRedirect(authInstance, provider);
  } catch (error) {
    rememberRedirectProvider(null);
    throw error;
  }
}

/**
 * Signs in with Google or GitHub using a full-page redirect.
 * - Redirects work in every browser, including ones that block popups or
 *   block third-party scripts needed by popup sign-in.
 * - When the current user is a Firebase guest, the account is linked to the
 *   guest instead of replacing it, so pastes created as a guest stay owned.
 * - If the provider account already belongs to a PasteJet user, the credential
 *   from the failed link signs into that account without a second prompt.
 */
export async function signInWithProvider(providerId) {
  if (!auth) throw makeAuthError('auth/not-configured', 'Firebase is not configured.');
  const provider = createProvider(providerId);
  const current = auth.currentUser;

  if (current?.isAnonymous) {
    rememberRedirectProvider(provider.providerId);
    try {
      await linkWithRedirect(current, provider);
      return { user: null, redirecting: true, upgraded: false };
    } catch (error) {
      if (LINK_RECOVERY_CODES.has(error?.code)) {
        const credential = credentialFromLinkError(error, provider.providerId);
        if (credential) {
          const result = await signInWithCredential(auth, credential);
          rememberRedirectProvider(null);
          clearLocalGuest();
          return { user: result.user, redirecting: false, upgraded: false };
        }
      }
      // The guest could not be linked (for example a stale guest session or a
      // provider already attached). Fall through to a normal sign-in redirect
      // so the provider account replaces the guest.
    }
  }

  await startSignInWithRedirect(auth, provider);
  return { user: null, redirecting: true, upgraded: false };
}

async function finishRedirectSignIn(authInstance) {
  const rememberedProviderId = readRedirectProvider();
  try {
    let result;
    try {
      result = await getRedirectResult(authInstance);
    } catch (error) {
      if (!LINK_RECOVERY_CODES.has(error?.code)) throw error;
      const credential = credentialFromLinkError(error, rememberedProviderId);
      if (credential) {
        // A redirect link failed because the account already exists. Finish the
        // sign-in with the credential from the redirect instead of sending the
        // person back to the login page.
        result = await signInWithCredential(authInstance, credential);
      } else if (rememberedProviderId) {
        // No reusable credential came back. A normal sign-in redirect for the
        // same provider signs into the existing account instead of linking.
        await startSignInWithRedirect(authInstance, createProvider(rememberedProviderId));
        return null;
      } else {
        throw error;
      }
    }
    if (result?.user) clearLocalGuest();
    return result?.user ?? null;
  } finally {
    rememberRedirectProvider(null);
  }
}

let redirectSignInPromise = null;
let redirectSignInAuth = null;

/**
 * Completes a pending redirect sign-in. The result is cached per auth instance
 * so repeated boot effects (for example React StrictMode) do not consume the
 * redirect twice.
 */
export function completeRedirectSignIn() {
  if (!auth) return Promise.resolve(null);
  if (redirectSignInPromise && redirectSignInAuth === auth) return redirectSignInPromise;
  redirectSignInAuth = auth;
  redirectSignInPromise = finishRedirectSignIn(auth);
  return redirectSignInPromise;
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
  'auth/redirect-cancelled-by-user': 'Sign-in was cancelled before it finished. Try again when you are ready.',
  'auth/redirect-operation-pending':
    'A sign-in is already in progress. Wait for it to finish and try again.',
  'auth/operation-not-supported-in-this-environment':
    'This browser cannot complete sign-in. Open PasteJet in a regular browser tab and try again.',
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
  if (ERROR_MESSAGES[error.code]) return ERROR_MESSAGES[error.code];
  const raw = typeof error.message === 'string' ? error.message.replace(/^Firebase:\s*/, '').replace(/\(auth\/.*\)\.?/, '').trim() : '';
  return raw || fallback;
}
