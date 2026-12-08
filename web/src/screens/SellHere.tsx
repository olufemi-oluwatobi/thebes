import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { useStore } from '../lib/store';
import { go } from '../lib/router';
import { Card, Button, Field, Input, Switch, Segmented, Ic } from '../ui/index';
import type { Shop, ShopFile } from './ProductPage';

// the seller's side of the shop: sell this product here, at a price, with what the buyer gets and what anyone can preview
const ROLES: Record<string, [string, string][]> = {
  ebook: [['deliverable', 'The book (PDF or EPUB)'], ['sample', 'A free sample']],
  audio: [['track', 'Tracks'], ['sample', 'Free sample clips']],
  video: [['video', 'The video'], ['trailer', 'A free trailer']],
  course: [['lesson', 'Lessons (video)'], ['deliverable', 'Files'], ['trailer', 'A free trailer']],
  template: [['deliverable', 'The files'], ['sample', 'A free preview']],
};
const ACCEPT: Record<string, string> = { deliverable: '.pdf,.epub,.zip,image/*', sample: '.pdf,audio/*,image/*', track: 'audio/*', video: 'video/*', trailer: 'video/*', lesson: 'video/*' };

export default function SellHere({ pid, kind }: { pid: string; kind: string }) {
  const { a } = useStore();
  const [s, setS] = useState<Shop | null>(null), [price, setPrice] = useState(''), [cur, setCur] = useState('USD'), [yt, setYt] = useState(''), [link, setLink] = useState(''), [busy, setBusy] = useState(''), [role, setRole] = useState('');
  const pick = useRef<HTMLInputElement>(null);
  const roles = ROLES[kind] || ROLES.template!, needsLink = ['community', 'software', 'service'].includes(kind), isYt = kind === 'youtube';
  const sync = (x: Shop) => { setS(x); setPrice(x.price_cents == null ? '' : String(x.price_cents / 100)); setCur(x.currency || 'USD'); setLink(x.access_url || ''); setYt(x.youtube_id ? 'https://youtu.be/' + x.youtube_id : ''); };
  useEffect(() => { api<{ shop: Shop }>(`/shop/products/${pid}`).then(r => sync(r.shop)).catch(() => {}); }, [pid]);
  const save = async (patch: Record<string, unknown>) => { setBusy('save'); try { const r = await api<{ shop: Shop }>(`/shop/products/${pid}`, { method: 'PATCH', body: patch }); sync(r.shop); a.toast('Saved'); } catch (e) { a.toast((e as Error).message); } setBusy(''); };
  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    for (const f of [...files]) {
      if (f.size > 95 * 1048576) { a.toast(f.name + ' is over 95 MB'); continue; }
      setBusy('up');
      const fd = new FormData(); fd.set('role', role); fd.set('file', f);
      const r = await fetch(`/api/shop/products/${pid}/files`, { method: 'POST', body: fd, credentials: 'same-origin' });
      if (!r.ok) a.toast(((await r.json().catch(() => ({}))) as { error?: string }).error || 'Upload failed');
    }
    setBusy(''); const r = await api<{ shop: Shop }>(`/shop/products/${pid}`); sync(r.shop);
  };
  const remove = async (f: ShopFile) => { await api(`/shop/products/${pid}/files/${f.id}`, { method: 'DELETE' }).catch(() => {}); const r = await api<{ shop: Shop }>(`/shop/products/${pid}`); sync(r.shop); };
  if (!s) return null;
  const files = s.all_files || [];
  return (
    <Card title="Sell it here" sub="We take the payment and deliver it. Marketers' links bring buyers to its page, and every sale is credited to them.">
      <div className="flex flex-col gap-4">
        <Switch on={s.hosted} onChange={v => save({ hosted: v })} label="Sell on Gorilla Squad" sub={s.hosted ? 'Live: buyers can pay on its page.' : 'Off: the page shows, but nobody can buy.'} />
        {!isYt && <div className="grid grid-cols-[1fr_auto] gap-2"><Field label="Price"><Input type="number" min="0" step="0.01" value={price} onChange={e => setPrice(e.target.value)} placeholder="0 for free" /></Field>
          <Field label="Currency"><Segmented value={cur} onChange={setCur} items={[['USD', 'USD'], ['NGN', 'NGN']]} /></Field></div>}
        {!isYt && <Button tone="secondary" disabled={busy === 'save' || price === ''} onClick={() => save({ price_cents: Math.round(Number(price) * 100), currency: cur })}>Save price</Button>}
        {isYt && <><Field label="YouTube link"><Input value={yt} onChange={e => setYt(e.target.value)} placeholder="https://youtube.com/watch?v=…" /></Field><Button tone="secondary" disabled={busy === 'save'} onClick={() => save({ youtube: yt, price_cents: 0, hosted: true })}>Save video</Button></>}
        {needsLink && <><Field label="Link buyers get after paying" help="An invite, a booking page or your app."><Input value={link} onChange={e => setLink(e.target.value)} placeholder="https://" /></Field><Button tone="secondary" disabled={busy === 'save'} onClick={() => save({ access_url: link })}>Save link</Button></>}
        {!isYt && !needsLink && <div className="flex flex-col gap-2">
          {roles.map(([r, label]) => (
            <div key={r} className="rounded-2xl border border-cream-200 p-3">
              <div className="mb-2 flex items-center justify-between gap-2"><span className="text-small font-semibold">{label}</span><Button size="sm" tone="secondary" disabled={busy === 'up'} onClick={() => { setRole(r); setTimeout(() => pick.current?.click(), 0); }}><Ic.Up width="14" height="14" />{busy === 'up' && role === r ? 'Uploading…' : 'Add'}</Button></div>
              {files.filter(f => f.role === r).map(f => <div key={f.id} className="flex items-center justify-between gap-2 py-1 text-small"><span className="min-w-0 [overflow-wrap:anywhere]">{f.name}</span><button className="text-caption font-semibold text-ember" onClick={() => remove(f)}>Remove</button></div>)}
            </div>))}
          <input ref={pick} type="file" multiple hidden accept={ACCEPT[role] || '*/*'} onChange={e => { void upload(e.target.files); e.target.value = ''; }} />
          <p className="text-caption text-ink-faint">Up to 95 MB a file.</p>
        </div>}
        <Button tone="secondary" onClick={() => go('p/' + pid)}><Ic.Visit width="16" height="16" />See its page</Button>
      </div>
    </Card>
  );
}
