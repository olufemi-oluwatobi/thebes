import { goToClerk } from '../lib/clerk';
import { useState, useEffect } from 'react';
import { useStore, offerOf } from '../lib/store';
import { COUNTRIES, TYPES, platName } from '../lib/data';
import type { ProfileForm } from '../lib/types';
import type React from 'react';
import { Sheet, Button, Input, Field, Select, Ic } from './index';

export function SignInSheet() {
  const { S, a } = useStore();
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!S.signin) setBusy(false); }, [S.signin]);
  const go = async () => { setBusy(true); const err = await goToClerk(); if (err) { setBusy(false); a.toast(err); } };
  return (
    <Sheet open={!!S.signin} onClose={a.closeSignin} title={S.signin?.why || 'Sign in'} sub="Use Google or your email. New here? The same button signs you up.">
      <div className="flex flex-col gap-3">
        <Button size="lg" block disabled={busy} onClick={go}>{busy ? 'Opening…' : 'Sign in or sign up'}</Button>
        <p className="text-center text-caption text-ink-faint">Sign-in is handled by Clerk. You'll come straight back here.</p>
      </div>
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
