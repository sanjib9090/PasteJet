/** True for Firebase anonymous users and for the local guest fallback session. */
export function isGuestUser(user) {
  return Boolean(user && (user.isAnonymous === true || user.isLocalGuest === true));
}

/** True for a guest that exists only on this device (no Firebase anonymous auth). */
export function isLocalGuest(user) {
  return Boolean(user && user.isLocalGuest === true);
}

/** True when the user can use email-keyed features such as CodeLab rooms. */
export function isFullAccount(user) {
  return Boolean(user && !isGuestUser(user));
}

export function getUserDisplayName(user) {
  if (!user) return '';
  if (user.displayName) return user.displayName;
  if (isGuestUser(user)) return 'Guest';
  if (user.email) return user.email.split('@')[0];
  return 'User';
}

export function getUserEmail(user) {
  if (!user || isGuestUser(user)) return 'Guest session';
  return user.email || 'No email';
}

export function getUserInitial(user) {
  const name = getUserDisplayName(user).trim();
  return (name[0] || 'U').toUpperCase();
}

/** The provider label shown in the account card. */
export function getAuthProviderLabel(user) {
  if (!user) return '';
  if (isGuestUser(user)) return user.isLocalGuest ? 'Guest (this device)' : 'Guest session';
  const providerId = user.providerData?.[0]?.providerId;
  if (providerId === 'google.com') return 'Google';
  if (providerId === 'github.com') return 'GitHub';
  if (providerId === 'password') return 'Email';
  return 'Account';
}

/**
 * A stable, email-like key for collections that are keyed by the user's email
 * (CodeLab uses `request.auth.token.email` in security rules, which is null for
 * anonymous users, while full accounts always have an email).
 */
export function getUserKey(user) {
  return user?.email || user?.uid || '';
}
