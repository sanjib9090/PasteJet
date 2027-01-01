import bcrypt from 'bcryptjs';

const BCRYPT_PREFIX = /^\$2[aby]\$\d{2}\$/;
const BCRYPT_ROUNDS = 10;

/** True when the stored value is a bcrypt hash. */
export function isBcryptHash(value) {
  return typeof value === 'string' && BCRYPT_PREFIX.test(value);
}

/**
 * Hashes a password for storage. Returns null for empty input so callers can
 * store the result directly as the `password_hash` field.
 */
export async function hashPassword(password) {
  if (!password) return null;
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

/**
 * Verifies a password against a bcrypt `password_hash`.
 * The legacy plaintext `password` field (from pastes/rooms created before
 * hashing) is still accepted so existing links keep working.
 */
export async function verifyPassword(password, { password_hash, password: legacyPassword } = {}) {
  if (typeof password !== 'string' || password.length === 0) return false;

  if (isBcryptHash(password_hash)) {
    try {
      return await bcrypt.compare(password, password_hash);
    } catch {
      return false;
    }
  }

  if (typeof legacyPassword === 'string' && legacyPassword.length > 0) {
    return password === legacyPassword;
  }

  // Tolerate a plaintext value stored under password_hash by an older client.
  if (typeof password_hash === 'string' && password_hash.length > 0) {
    return password === password_hash;
  }

  return false;
}

/** True when a document has any form of password protection. */
export function isPasswordProtected(doc) {
  if (!doc) return false;
  return Boolean(doc.password_hash) || (typeof doc.password === 'string' && doc.password.length > 0);
}
