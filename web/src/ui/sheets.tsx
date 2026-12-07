import { googleConfig, signInWithGoogle } from '../lib/google';
import { useState, useEffect } from 'react';
import { useStore, offerOf } from '../lib/store';
import { COUNTRIES, TYPES, platName } from '../lib/data';
import type { ProfileForm } from '../lib/types';
import type React from 'react';
import { Sheet, Button, Input, Field, Select, Ic } from './index';

const GoogleG = () => (
  <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.7 6c4.5-4.2 6.9-10.3 6.9-17.7z"/><path fill="#FBBC05" d="M10.6 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.5-5 2.3-8.2 2.3-6.2 0-11.5-4.1-13.4-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg>
);

export function SignInSheet() {
  const { S, a } = useStore();
  const [email, setEmail] = useState(''), [busy, setBusy] = useState(false), [res, setRes] = useState<{ link?: string } | null>(null);
  useEffect(() => { if (!S.signin) { setRes(null); setBusy(false); } }, [S.signin]);
  const submit = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); const r = await a.signIn(email.trim()); setBusy(false); if (r) setRes(r); };
  const [google, setGoogle] = useState(false), [gBusy, setGBusy] = useState(false);
  useEffect(() => { if (S.signin) googleConfig().then(c => setGoogle(!!c)); }, [S.signin]);
  const withGoogle = async () => { setGBusy(true); const r = await signInWithGoogle(); if (r === true) { location.reload(); return; } setGBusy(false); if (r) a.toast(r); };
  return (
    <Sheet open={!!S.signin} onClose={a.closeSignin} title={res ? (res.link ? 'Your sign-in link' : 'Check your email') : S.signin?.why || 'Sign in'} sub={res ? (res.link ? 'Email is off on this server, so here is the link.' : 'We sent a link to ' + email + '. It works once, for 20 minutes.') : 'We email you a link. No password needed.'}>
      {!res ? (
        <div className="flex flex-col gap-4">
        {google && <>
          <button type="button" onClick={withGoogle} disabled={gBusy} className="flex h-14 items-center justify-center gap-3 rounded-[18px] bg-white text-[16px] font-bold text-[#1f1f1f] transition active:scale-[.98] disabled:opacity-60">
            <GoogleG />{gBusy ? 'Opening Google…' : 'Continue with Google'}
          </button>
          <div className="flex items-center gap-3 text-caption text-ink-faint"><span className="h-px flex-1 bg-cream-300" />or use email<span className="h-px flex-1 bg-cream-300" /></div>
        </>}
        <form onSubmit={submit} className="flex flex-col gap-4">
          <Field label="Email"><Input type="email" required autoFocus placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} /></Field>
          <Button size="lg" block disabled={busy || !email.includes('@')}>{busy ? 'Sending…' : 'Email me a sign-in link'}</Button>
        </form>
        </div>
      ) : res.link ? <a href={res.link} className="inline-flex h-14 items-center justify-center rounded-[18px] bg-army font-bold text-onarmy">Open sign-in link</a>
        : <div className="flex flex-col items-center gap-3 py-4 text-center"><span className="grid h-14 w-14 place-items-center rounded-2xl bg-cream-100 text-army"><Ic.Send /></span><p className="text-small text-ink-soft">Open the email on this device to finish signing in.</p><Button tone="secondary" onClick={() => setRes(null)}>Use another email</Button></div>}
    </Sheet>
  );
}

export function SetupSheet() {
  const { S, a } = useStore();
  const kind = S.setup, seller = kind === 'seller';
  const [f, setF] = useState<ProfileForm>({ name: '', company: '', website: '', country: 'NG', city: '' }), [busy, setBusy] = useState(false);
  useEffect(() => { if (kind) setF((x) => ({ ...x, name: S.me?.user?.display_name || '' })); }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k: keyof ProfileForm) => (e: React.ChangeEvent<HTMLInputElement> | string) => setF({ ...f, [k]: typeof e === 'string' ? e : e.target.value });
  const submit = async (e: React.FormEvent) => { e.preventDefault(); if (!kind) return; setBusy(true); await a.setupProfile(kind, f); setBusy(false); };
  const need = seller ? f.name.trim() && (a.me?.company || f.company.trim().length >= 2) : f.name.trim() && f.country;
  return (
    <Sheet open={!!kind} onClose={a.closeSetup} title={seller ? 'Create seller account' : 'Create marketer account'} sub={seller ? 'Tell marketers who they are working with.' : 'Sellers see this when you apply.'}>
      <form onSubmit={submit} className="flex flex-col gap-5">
        <Field label="Your name"><Input autoFocus placeholder="e.g. Ada Okafor" value={f.name} onChange={set('name')} /></Field>
        {seller ? (!a.me?.company && <>
          <Field label="Company or brand"><Input placeholder="e.g. Kofi's Hot Sauce" value={f.company} onChange={set('company')} /></Field>
          <Field label="Website" aside={<span className="text-caption text-ink-faint">Optional</span>}><Input placeholder="https://" value={f.website} onChange={set('website')} /></Field>
        </>) : <div className="grid grid-cols-2 gap-4"><Field label="Country"><Select value={f.country} onChange={set('country')} options={COUNTRIES} /></Field><Field label="City"><Input placeholder="Lagos" value={f.city} onChange={set('city')} /></Field></div>}
        <Button size="lg" block disabled={busy || !need}>{busy ? 'Saving…' : 'Continue'}</Button>
      </form>
    </Sheet>
  );
}

export function ApplySheet() {
  const { S, a } = useStore();
  const o = S.applyTo ? offerOf(S, S.applyTo) : null;
  const socials = a.me?.socials?.filter((x) => !x.is_blocked) || [];
  const [msg, setMsg] = useState(''), [soc, setSoc] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { if (o) { setMsg(''); setSoc(socials[0]?.id || ''); } }, [S.applyTo]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!o) return null;
  return (
    <Sheet open onClose={a.closeApply} title="Apply to promote" sub={o.title}
      footer={<Button size="lg" block disabled={busy} onClick={async () => { setBusy(true); await a.sendApply(o, '', soc); setBusy(false); }}>{busy ? 'Sending…' : 'Send application'}</Button>}>
      <div className="flex items-baseline gap-2 rounded-2xl bg-cream-100 p-4"><span className="font-display text-[34px] leading-none">{TYPES[o.type]?.reward(o.terms, o.fin.cur)}</span><span className="text-small text-ink-soft">{TYPES[o.type]?.sub(o.terms, o.fin.cur)}</span></div>
      {socials.length > 0 && <Field label="Which account will you use?"><Select value={soc} onChange={setSoc} options={socials.map((x) => [x.id, platName(x.platform) + ' · @' + x.handle + ' · ' + (x.followers || 0).toLocaleString()] as const)} /></Field>}
    </Sheet>
  );
}
