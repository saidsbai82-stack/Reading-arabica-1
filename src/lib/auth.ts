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

/** Turns a Firebase sign-in error into a short Arabic hint plus the raw error code. */
export function describeAuthError(e: unknown): string {
  const raw = (e as { code?: unknown } | null)?.code;
  const code = typeof raw === 'string' ? raw : 'unknown';
  const host = typeof window !== 'undefined' ? window.location.hostname : '';
  let hint: string;
  switch (code) {
    case 'auth/unauthorized-domain':
      hint = `النطاق ${host} غير مضاف في Firebase ← Authentication ← Settings ← Authorized domains.`;
      break;
    case 'auth/popup-blocked':
      hint = 'حُجبت نافذة تسجيل الدخول. اسمح بالنوافذ المنبثقة ثم أعد المحاولة.';
      break;
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      hint = 'أُغلقت نافذة تسجيل الدخول قبل اكتمالها.';
      break;
    case 'auth/operation-not-supported-in-this-environment':
      hint = 'هذه البيئة لا تدعم تسجيل الدخول بنافذة منبثقة.';
      break;
    case 'auth/network-request-failed':
      hint = 'تعذر الاتصال بالإنترنت.';
      break;
    case 'auth/api-key-not-valid.-please-pass-a-valid-api-key.':
    case 'auth/invalid-api-key':
      hint = 'مفتاح API غير صالح أو مقيّد. أضف النطاق ' + host + ' في قيود المفتاح (Google Cloud ← Credentials).';
      break;
    default:
      hint = 'تعذّر تسجيل الدخول بحساب جوجل.';
  }
  return `${hint} [${code}]`;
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
