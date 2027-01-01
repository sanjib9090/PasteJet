import {
  GithubAuthProvider,
  GoogleAuthProvider,
  OAuthProvider,
  getRedirectResult,
  linkWithPopup,
  linkWithRedirect,
  signInAnonymously,
  signInWithCredential,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import { auth, sameOriginAuthHandler } from '../firebase';

const LOCAL_GUEST_KEY = 'pastejet.guest.v1';

/** Popup failures that are worth retrying with a full-page redirect. */
const POPUP_FALLBACK_CODES = new Set(['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment']);

/** Errors where linking a guest to an existing account should fall back to a normal sign-in. */
const LINK_RECOVERY_CODES = new Set(['auth/credential-already-in-use', 'auth/email-already-in-use']);

/** Link failures that mean the guest session cannot be linked, so a normal sign-in should be tried. */
const LINK_FALLTHROUGH_CODES = new Set(['auth/user-token-expired', 'auth/invalid-user-token', 'auth/user-mismatch']);

/** Popup errors that are the person cancelling, not a reason to retry another way. */
const POPUP_CANCELLED_CODES = new Set(['auth/popup-closed-by-user', 'auth/cancelled-popup-request']);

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

function canOpenPopup() {
  return typeof window !== 'undefined' && typeof window.open === 'function';
}

/** Some in-app browsers expose Firebase popups without a working window.open. */
function shouldFallBackToRedirect(error) {
  if (!error) return false;
  if (POPUP_FALLBACK_CODES.has(error.code)) return true;
  return error.name === 'TypeError';
}

function isAuthHandlerUrl(url) {
  return typeof url === 'string' && /\/(?:__|emulator)\/auth\/handler\b/.test(url);
}

function closePopupQuietly(popup) {
  if (!popup) return;
  try {
    if (!popup.closed) popup.close();
  } catch {
    /* popup already gone */
  }
}

/**
 * Opens the sign-in window synchronously inside the click handler. Firebase
 * loads its gapi helper and auth iframe before calling window.open, which can
 * take long enough for the browser to drop the user activation and block the
 * popup. Opening it here keeps the window tied to the click.
 */
function openPreloadedPopup() {
  if (!canOpenPopup()) return null;
  const width = 500;
  const height = 600;
  let position = '';
  try {
    const availWidth = window.screen?.availWidth || 0;
    const availHeight = window.screen?.availHeight || 0;
    if (availWidth > 0 && availHeight > 0) {
      const left = Math.max(Math.round((availWidth - width) / 2), 0);
      const top = Math.max(Math.round((availHeight - height) / 2), 0);
      position = `,left=${left},top=${top}`;
    }
  } catch {
    /* screen unavailable */
  }
  const features = `popup=yes,width=${width},height=${height}${position},resizable=yes,scrollbars=yes`;
  try {
    const popup = window.open('about:blank', 'pastejet-auth', features);
    if (!popup || popup.closed) return null;
    return popup;
  } catch {
    return null;
  }
}

function navigatePopup(popup, url) {
  try {
    popup.location.replace(url);
    return true;
  } catch {
    try {
      popup.location.href = url;
      return true;
    } catch {
      return false;
    }
  }
}

let activePopupRun = false;

/**
 * Runs a Firebase popup operation in the window opened during the click.
 * Firebase calls window.open only after its helper scripts load, so a temporary
 * interceptor hands it the waiting popup and points that popup at the auth
 * handler. The handler then reports the result to this window through the auth
 * iframe, which does not depend on shared sessionStorage.
 */
async function runPopupSignIn(popupFn) {
  if (activePopupRun) {
    throw makeAuthError('auth/cancelled-popup-request', 'Another sign-in window is already being opened.');
  }
  const preopened = openPreloadedPopup();
  if (!preopened) {
    throw makeAuthError('auth/popup-blocked', 'The sign-in window could not be opened.');
  }
  activePopupRun = true;

  const originalOpen = window.open;
  let claimed = false;

  const interceptedOpen = (url, target, features) => {
    if (!claimed && isAuthHandlerUrl(url)) {
      claimed = true;
      if (preopened.closed) {
        throw makeAuthError('auth/popup-closed-by-user', 'The sign-in window was closed before finishing.');
      }
      if (navigatePopup(preopened, url)) {
        try {
          preopened.focus();
        } catch {
          /* focus is best effort */
        }
        return preopened;
      }
      closePopupQuietly(preopened);
    }
    return originalOpen.call(window, url, target, features);
  };

  window.open = interceptedOpen;
  try {
    return await popupFn();
  } finally {
    activePopupRun = false;
    if (window.open === interceptedOpen) window.open = originalOpen;
    closePopupQuietly(preopened);
  }
}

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

/** Starts a redirect that links the provider to the current guest account. */
async function startGuestLinkRedirect(authInstance, user, provider) {
  rememberRedirectProvider(provider.providerId);
  try {
    await linkWithRedirect(user, provider);
  } catch (error) {
    rememberRedirectProvider(null);
    throw error;
  }
}

/**
 * Production uses the auth handler on the app origin, so a full-page redirect
 * is enough to complete sign-in on every device without a popup window.
 */
async function startSameOriginRedirect(authInstance, current, provider) {
  if (current?.isAnonymous) {
    try {
      await startGuestLinkRedirect(authInstance, current, provider);
      return { user: null, redirecting: true, upgraded: false };
    } catch (error) {
      if (error?.code !== 'auth/provider-already-linked') throw error;
    }
  }
  await startSignInWithRedirect(authInstance, provider);
  return { user: null, redirecting: true, upgraded: false };
}

/**
 * Links a guest to a provider account in a popup. Returns null when the link
 * cannot be used for this guest, which tells the caller to run a normal
 * sign-in instead.
 */
async function linkGuestWithPopup(user, provider) {
  try {
    const result = await runPopupSignIn(() => linkWithPopup(user, provider));
    clearLocalGuest();
    return { user: result.user, redirecting: false, upgraded: Boolean(result.user) };
  } catch (error) {
    if (shouldFallBackToRedirect(error)) {
      await startGuestLinkRedirect(auth, user, provider);
      return { user: null, redirecting: true, upgraded: false };
    }
    if (POPUP_CANCELLED_CODES.has(error?.code)) throw error;
    if (error?.code === 'auth/provider-already-linked') {
      return { user, redirecting: false, upgraded: false };
    }
    if (LINK_RECOVERY_CODES.has(error?.code)) {
      // The provider account already belongs to a PasteJet user. Use the
      // credential captured by the failed link to sign into that account.
      const credential = credentialFromLinkError(error, provider.providerId);
      if (credential) {
        const result = await signInWithCredential(auth, credential);
        clearLocalGuest();
        return { user: result.user, redirecting: false, upgraded: false };
      }
      // No reusable credential came back, so try a regular sign-in.
      return null;
    }
    if (LINK_FALLTHROUGH_CODES.has(error?.code)) return null;
    throw error;
  }
}

/** Signs in with a popup, falling back to a full-page redirect if popups fail. */
async function signInWithPopupOrRedirect(authInstance, provider) {
  try {
    const result = await runPopupSignIn(() => signInWithPopup(authInstance, provider));
    clearLocalGuest();
    return { user: result.user, redirecting: false, upgraded: false };
  } catch (error) {
    if (!shouldFallBackToRedirect(error)) throw error;
    await startSignInWithRedirect(authInstance, provider);
    return { user: null, redirecting: true, upgraded: false };
  }
}

/**
 * Signs in with Google or GitHub.
 * - When the auth handler runs on the app origin (production), every device
 *   uses a full-page redirect, so popups and in-app browsers cannot interrupt
 *   sign-in.
 * - On cross-origin development and preview hosts, a popup opens immediately
 *   on click, with a redirect fallback when popups are blocked or unsupported.
 * - When the current user is a Firebase guest, the account is linked to the
 *   guest instead of replacing it, so pastes created as a guest stay owned.
 * - If the provider account already belongs to a PasteJet user, the credential
 *   from the failed link signs into that account without a second prompt.
 */
export async function signInWithProvider(providerId) {
  if (!auth) throw makeAuthError('auth/not-configured', 'Firebase is not configured.');
  const provider = createProvider(providerId);
  const current = auth.currentUser;

  if (sameOriginAuthHandler) {
    return startSameOriginRedirect(auth, current, provider);
  }

  if (current?.isAnonymous) {
    const linked = await linkGuestWithPopup(current, provider);
    if (linked) return linked;
  }

  return signInWithPopupOrRedirect(auth, provider);
}

async function finishRedirectSignIn(authInstance) {
  const rememberedProviderId = readRedirectProvider();
  let restartingRedirect = false;
  try {
    let result;
    try {
      result = await getRedirectResult(authInstance);
    } catch (error) {
      const code = error?.code;
      if (rememberedProviderId && (code === 'auth/provider-already-linked' || LINK_FALLTHROUGH_CODES.has(code))) {
        // The guest session cannot be linked anymore. Sign in normally with
        // the same provider instead of leaving the person stuck on an error.
        restartingRedirect = true;
        await startSignInWithRedirect(authInstance, createProvider(rememberedProviderId));
        return null;
      }
      if (!LINK_RECOVERY_CODES.has(code)) throw error;
      const credential = credentialFromLinkError(error, rememberedProviderId);
      if (credential) {
        // A redirect link failed because the account already exists. Finish the
        // sign-in with the credential from the redirect instead of sending the
        // person back to the login page.
        result = await signInWithCredential(authInstance, credential);
      } else if (rememberedProviderId) {
        // No reusable credential came back. A normal sign-in redirect for the
        // same provider signs into the existing account instead of linking.
        restartingRedirect = true;
        await startSignInWithRedirect(authInstance, createProvider(rememberedProviderId));
        return null;
      } else {
        throw error;
      }
    }
    if (!result?.user && rememberedProviderId) {
      // The redirect marker is only set in the tab that started the redirect.
      // An empty result here means the handler did not relay the sign-in back.
      throw makeAuthError(
        'auth/redirect-result-missing',
        'The sign-in redirect returned without completing the sign-in.',
      );
    }
    if (result?.user) clearLocalGuest();
    return result?.user ?? null;
  } finally {
    if (!restartingRedirect) rememberRedirectProvider(null);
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

const SCRIPT_LOAD_MESSAGE =
  'Sign-in could not load a helper from Google. Turn off content blockers for this site and try again.';

const ERROR_MESSAGES = {
  'auth/not-configured': 'Firebase is not configured. Add your Firebase keys to .env and restart the app.',
  'auth/popup-closed-by-user': 'The sign-in window was closed before finishing. Try again when you are ready.',
  'auth/cancelled-popup-request': 'Sign-in was interrupted by another request. Please try again.',
  'auth/popup-blocked': 'Your browser blocked the sign-in window. Allow pop-ups for this site and try again.',
  'auth/redirect-cancelled-by-user': 'Sign-in was cancelled before it finished. Try again when you are ready.',
  'auth/redirect-result-missing': 'Sign-in could not be completed after the redirect. Try again.',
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
  'auth/provider-already-linked': 'This sign-in method is already connected to your account.',
  'auth/user-token-expired': 'Your guest session expired before sign-in finished. Please try again.',
  'auth/invalid-user-token': 'Your guest session could not be verified. Please try again.',
  'auth/user-mismatch': 'Your guest session changed before sign-in finished. Please try again.',
  'auth/network-request-failed': 'Network error. Check your connection and try again.',
  'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
  'auth/user-disabled': 'This account has been disabled.',
  'auth/user-not-found': 'No account was found for that sign-in.',
  'auth/web-storage-unsupported':
    'Your browser is blocking storage for this site. Allow cookies/site data and reload the page.',
  'auth/invalid-api-key': 'The Firebase API key is invalid. Check your environment variables.',
  'auth/app-not-authorized': 'This app is not authorized to use Firebase Authentication with this API key.',
};

/**
 * A blocked gapi/helper script surfaces either as auth/internal-error with a
 * bare "Error" message or as a raw script loading error with no Firebase code.
 */
function looksLikeScriptLoadFailure(error) {
  if (error.code && error.code !== 'auth/internal-error') return false;
  const name = typeof error.name === 'string' ? error.name : '';
  const message = typeof error.message === 'string' ? error.message.trim() : '';
  if (!message || message === 'Error') return true;
  if (/^Firebase:\s*Error(\s*\(auth\/internal-error\))?\.?$/i.test(message)) return true;
  if (name === 'NetworkError') return true;
  return /network\s*error|script\s*error|failed to fetch|error loading script/i.test(message);
}

/** Turns a Firebase error into a sentence that is safe to show to people. */
export function getAuthErrorMessage(error, fallback = 'Something went wrong while signing in. Please try again.') {
  if (!error) return fallback;
  if (ERROR_MESSAGES[error.code]) return ERROR_MESSAGES[error.code];
  if (looksLikeScriptLoadFailure(error)) return SCRIPT_LOAD_MESSAGE;
  const raw = typeof error.message === 'string' ? error.message.replace(/^Firebase:\s*/, '').replace(/\(auth\/.*\)\.?/, '').trim() : '';
  if (!raw || /^error\.?$/i.test(raw)) return fallback;
  return raw;
}
