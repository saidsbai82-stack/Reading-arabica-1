import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import firebaseConfig from './firebaseConfig.json';

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

const provider = new GoogleAuthProvider();
// Always show Google's account chooser so a different account can be picked.
provider.setCustomParameters({ prompt: 'select_account' });

/** Resolves once Firebase has restored (or not) the previous session. */
export function waitForAuthReady(): Promise<User | null> {
  return new Promise((resolve) => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      unsubscribe();
      resolve(user);
    });
  });
}

export async function signInWithGoogle(): Promise<User> {
  const cred = await signInWithPopup(auth, provider);
  return cred.user;
}

export async function ensureSignedIn(): Promise<User> {
  await waitForAuthReady();
  return auth.currentUser ?? (await signInWithGoogle());
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export async function getIdTokenOrNull(): Promise<string | null> {
  const user = auth.currentUser;
  if (!user) return null;
  try {
    return await user.getIdToken();
  } catch {
    return null;
  }
}

/** fetch() that adds the Firebase ID token (if signed in) and sends cookies. */
export async function authFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const token = await getIdTokenOrNull();
  const headers = new Headers(init.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  return fetch(input, { ...init, headers, credentials: 'include' });
}
