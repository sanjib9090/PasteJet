import { initializeApp, getApp, getApps } from 'firebase/app';
import { getAuth, GoogleAuthProvider, GithubAuthProvider } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import { getAnalytics, isSupported } from 'firebase/analytics';

/**
 * Firebase web config. These values are public by design (they ship to the
 * browser); access is controlled by Firestore security rules and the
 * authorized-domains list in the Firebase console.
 */
export const firebaseConfig = {
  apiKey: import.meta.env.REACT_APP_FIREBASE_API_KEY,
  authDomain: import.meta.env.REACT_APP_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.REACT_APP_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.REACT_APP_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.REACT_APP_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.REACT_APP_FIREBASE_APP_ID,
  measurementId: import.meta.env.REACT_APP_FIREBASE_MEASUREMENT_ID,
};

export const REQUIRED_ENV_VARS = [
  'REACT_APP_FIREBASE_API_KEY',
  'REACT_APP_FIREBASE_AUTH_DOMAIN',
  'REACT_APP_FIREBASE_PROJECT_ID',
  'REACT_APP_FIREBASE_STORAGE_BUCKET',
  'REACT_APP_FIREBASE_MESSAGING_SENDER_ID',
  'REACT_APP_FIREBASE_APP_ID',
];

/** Names of required env vars that are missing or blank. */
export const missingEnvVars = REQUIRED_ENV_VARS.filter((name) => !String(import.meta.env[name] ?? '').trim());

export const isFirebaseConfigured = missingEnvVars.length === 0;

let app = null;
let auth = null;
let db = null;
let googleProvider = null;
let githubProvider = null;
let analytics = null;

if (isFirebaseConfigured) {
  app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);

  googleProvider = new GoogleAuthProvider();
  googleProvider.setCustomParameters({ prompt: 'select_account' });

  githubProvider = new GithubAuthProvider();

  // Analytics is optional and only supported in some environments (not SSR,
  // not all embedded browsers). Failure must never block the app from booting.
  if (firebaseConfig.measurementId && typeof window !== 'undefined') {
    isSupported()
      .then((supported) => {
        if (supported) analytics = getAnalytics(app);
      })
      .catch(() => {
        /* analytics unavailable — ignore */
      });
  }
} else if (import.meta.env.DEV) {
  console.error(
    `PasteJet: missing Firebase environment variables: ${missingEnvVars.join(', ')}. Copy .env.example to .env and fill in your Firebase web config.`,
  );
}

/*
 * Note: auth persistence is intentionally not set here. Firebase Auth already
 * defaults to browserLocalPersistence on the web; calling setPersistence at
 * module load raced with onAuthStateChanged/getRedirectResult and could drop
 * the restored session on reload.
 */

export { app, auth, db, googleProvider, githubProvider, analytics };
export default app;
