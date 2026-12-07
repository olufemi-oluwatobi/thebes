// Sign-in and sign-up run on Clerk's own pages (Google, email codes). Clerk's script loads only when
// someone signs in, or comes back from Clerk. Back here, the app hands Clerk's proof to the server once,
// the server signs this browser in to Gorilla Squad, and the Clerk session is closed again.
import { api } from './api';

interface ClerkJS {
  load: (o?: object) => Promise<void>;
  session?: { getToken: () => Promise<string | null> } | null;
  redirectToSignIn: (o?: object) => Promise<unknown>;
  signOut: (o?: object) => Promise<void>;
}
declare global { interface Window { Clerk?: ClerkJS } }

const PENDING = 'gs_clerk';
let loading: Promise<ClerkJS | null> | null = null;

function loadClerk(): Promise<ClerkJS | null> {
  return (loading ??= (async () => {
    const cfg = (await api<{ clerk: { publishableKey: string; frontendApi: string } | null }>('/auth/config').catch(() => null))?.clerk;
    if (!cfg) return null;
    if (!window.Clerk) await new Promise<void>((ok, bad) => {
      const s = document.createElement('script');
      s.src = `https://${cfg.frontendApi}/npm/@clerk/clerk-js@6/dist/clerk.browser.js`;
      s.async = true; s.crossOrigin = 'anonymous'; s.dataset.clerkPublishableKey = cfg.publishableKey;
      s.onload = () => ok(); s.onerror = () => bad(new Error('Clerk did not load'));
      document.head.appendChild(s);
    });
    await window.Clerk!.load();
    return window.Clerk!;
  })().catch(() => { loading = null; return null; }));
}

/** sends the person to Clerk's sign-in / sign-up page; they come back to the app */
export async function goToClerk(): Promise<string | null> {
  const c = await loadClerk();
  if (!c) return "Sign-in couldn't load. Check your connection and try again.";
  try { localStorage.setItem(PENDING, '1'); } catch { /* storage off */ }
  if (c.session) return finish(c);
  const back = location.origin + '/app/';
  await c.redirectToSignIn({ signInForceRedirectUrl: back, signUpForceRedirectUrl: back });
  return null;
}

async function finish(c: ClerkJS): Promise<string | null> {
  const token = await c.session?.getToken();
  if (!token) return 'Sign-in did not finish. Please try again.';
  try { await api('/auth/clerk', { method: 'POST', body: { token } }); }
  catch (e) { return (e as Error).message || 'Sign-in failed.'; }
  try { localStorage.removeItem(PENDING); } catch { /* storage off */ }
  await c.signOut().catch(() => {}); // our own session takes over from here
  location.reload();
  return null;
}

/** on start-up, signed out: if this browser just came back from Clerk, finish signing in */
export async function resumeClerk(): Promise<string | null> {
  let pending = false;
  try { pending = !!localStorage.getItem(PENDING); } catch { /* storage off */ }
  if (!pending && !/__clerk/.test(location.search)) return null;
  const c = await loadClerk();
  if (!c?.session) { try { localStorage.removeItem(PENDING); } catch { /* */ } return null; }
  return finish(c);
}
