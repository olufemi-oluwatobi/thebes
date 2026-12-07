// "Continue with Google" through Firebase. Firebase's code loads only when someone taps the button.
// Firebase proves who they are; the server checks that proof and signs them in to Gorilla Squad.
import { api } from './api';

export interface GoogleConfig { apiKey: string; authDomain: string; projectId: string }
let config: Promise<GoogleConfig | null> | null = null;
export const googleConfig = () => (config ??= api<{ google: GoogleConfig | null }>('/auth/config').then(r => r.google).catch(() => null));

/** opens Google's window; resolves true once the server has signed this browser in */
export async function signInWithGoogle(): Promise<true | string> {
  const cfg = await googleConfig();
  if (!cfg) return 'Google sign-in is not switched on yet.';
  const [{ initializeApp, getApps }, { getAuth, GoogleAuthProvider, signInWithPopup, signOut }] = await Promise.all([import('firebase/app'), import('firebase/auth')]);
  const app = getApps()[0] || initializeApp(cfg);
  const auth = getAuth(app);
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const res = await signInWithPopup(auth, provider);
    const idToken = await res.user.getIdToken();
    await api('/auth/firebase', { method: 'POST', body: { idToken } });
    await signOut(auth).catch(() => {}); // our own session takes over from here
    return true;
  } catch (err) {
    const code = (err as { code?: string }).code || '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return '';
    if (code === 'auth/popup-blocked') return 'Your browser blocked the Google window. Allow pop-ups for gorillasquad.xyz and try again.';
    if (code === 'auth/unauthorized-domain') return 'This address is not allowed for Google sign-in yet.';
    console.warn('google sign-in', code, err);
    return "Google sign-in didn't work. Try again, or use your email below.";
  }
}
