import { readFirebaseConfig } from './publicFirebaseConfig';
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';

// Public browser options are supplied by the build environment.
export const firebaseConfig = readFirebaseConfig(import.meta.env?.VITE_FIREBASE_CONFIG, 'VITE_FIREBASE_CONFIG');

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);
export const storage = getStorage(app);

// Firebase setup is complete. Use `db` for Firestore, `auth` for secure ERP login,
// and `storage` for Admin-managed offer images.

// Isolated development previews can use demo Firebase services exclusively.
if (import.meta.env.DEV && import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true') {
  connectAuthEmulator(auth, import.meta.env.VITE_AUTH_EMULATOR_URL || 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, import.meta.env.VITE_FIRESTORE_EMULATOR_HOST || '127.0.0.1', Number(import.meta.env.VITE_FIRESTORE_EMULATOR_PORT || 8080));
}
