import { useEffect, useRef, useState } from 'react';
import type React from 'react';
import { api } from '../lib/api';
import { useStore } from '../lib/store';
import { go } from '../lib/router';
import { Card, Button, Field, Input, Switch, Segmented, Ic } from '../ui/index';
import type { Shop, ShopFile } from './ProductPage';

/** the free library: the author lists the book free (accepting the licence), we approve it, readers read it on the site,
 *  downloads carry sponsor, "pay what you want" and review pages, and the author sees readers and downloads */
function LibraryCard({ pid, s, reload }: { pid: string; s: Shop; reload: () => void }) {
  const { a } = useStore();
  const L = s.library;
  const [author, setAuthor] = useState(L?.author || ''), [gr, setGr] = useState(L?.goodreads_url || ''), [tags, setTags] = useState((L?.tags || []).join(', '));
  const [pwyw, setPwyw] = useState(L ? L.pwyw : true), [suggest, setSuggest] = useState(L?.suggest_cents != null ? String(L.suggest_cents / 100) : '');
  const [acc, setAcc] = useState({ rights: false, free: false, kdp: false }), [busy, setBusy] = useState(false);
  const hasBook = (s.all_files || []).some(f => f.role === 'deliverable' && /epub|pdf/.test(f.mime));
  const submit = async () => {
    setBusy(true);
    try { await api(`/shop/products/${pid}/library`, { method: 'POST', body: { author, goodreads_url: gr || null, tags, pwyw, suggest_cents: suggest === '' ? null : Math.round(Number(suggest) * 100), accept: acc } }); a.toast('Sent for review. We check every book before it goes live.'); reload(); }
    catch (e) { a.toast((e as Error).message); }
    setBusy(false);
  };
  const leave = async () => { if (!confirm('Take this book out of the free library? Its page and reader go offline.')) return; await api(`/shop/products/${pid}/library`, { method: 'DELETE' }).catch(() => {}); reload(); };
  // a plain function, not a component: a component made inside render remounts on every change
  const check = (k: keyof typeof acc, children: React.ReactNode) => (
    <label key={k} className="flex items-start gap-3 text-small"><input type="checkbox" className="mt-1 h-4 w-4 accent-army" checked={acc[k]} onChange={e => setAcc({ ...acc, [k]: e.target.checked })} /><span>{children}</span></label>);
  const status = L?.status === 'approved' ? 'Live in the free library' : L?.status === 'pending' ? 'Waiting for review' : L?.status === 'rejected' ? 'Not accepted' : null;
  return (
    <Card title="Free library" sub="Give the book away free. Readers read it on Gorilla Squad or download it; the free copy carries a sponsor page, a pay-what-you-want page and a review page, and you keep most of what readers pay.">
      <div className="flex flex-col gap-4">
        {status && <div className="rounded-2xl bg-sage p-3 text-small"><b>{status}</b>{L?.status === 'rejected' && L.note ? ': ' + L.note : ''}
          {L?.status === 'approved' && <div className="mt-1 text-ink-soft">{L.readers} reader{L.readers === 1 ? '' : 's'} · {L.downloads} download{L.downloads === 1 ? '' : 's'}</div>}</div>}
        {L && <a href={L.read_url} target="_blank" rel="noopener" className="inline-flex h-10 items-center justify-center rounded-full border border-cream-300 text-[14px] font-semibold">{L.status === 'approved' ? 'Open the reader' : 'Preview in the reader'}</a>}
        {!hasBook && <p className="text-small text-ink-soft">Add the book above as an EPUB (best: it reads chapter by chapter on the site) or a PDF first.</p>}
        <Field label="Author"><Input value={author} onChange={e => setAuthor(e.target.value)} placeholder="The name on the cover" /></Field>
        <Field label="Goodreads page" help="Optional. Readers who finish are asked to review it there too."><Input value={gr} onChange={e => setGr(e.target.value)} placeholder="https://www.goodreads.com/book/show/…" /></Field>
        <Field label="Tags" help="Up to 6, comma separated. They make the shelves readers browse: Fiction, Business, Romance…"><Input value={tags} onChange={e => setTags(e.target.value)} placeholder="Fiction, Adventure" /></Field>
        <Switch on={pwyw} onChange={setPwyw} label="Pay what you want" sub="Readers can pay you any amount. We keep the platform fee." />
        {pwyw && <Field label={`Suggested amount (${s.currency || 'USD'})`} help="Optional."><Input type="number" min="0" step="0.5" value={suggest} onChange={e => setSuggest(e.target.value)} placeholder="3" /></Field>}
        <div className="flex flex-col gap-2 rounded-2xl border border-cream-200 p-3">
          <div className="text-small font-semibold">The licence</div>
          {check('rights', <>I wrote this book or own the rights to it, and I may give it away.</>)}
          {check('free', <>Gorilla Squad may give it away free, on the site and as downloads, with a sponsor page, a pay-what-you-want page and a review page added. I can take it out at any time.</>)}
          {check('kdp', <>The ebook is not in Amazon KDP Select (which does not allow giving it away elsewhere).</>)}
        </div>
        <Button disabled={busy || !hasBook || !author.trim() || !(acc.rights && acc.free && acc.kdp)} onClick={submit}>{busy ? 'Sending…' : L ? 'Save and send for review' : 'List it free'}</Button>
        {L && <button onClick={leave} className="text-small font-semibold text-ember hover:underline">Take it out of the free library</button>}
      </div>
    </Card>
  );
}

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
  const reload = () => { api<{ shop: Shop }>(`/shop/products/${pid}`).then(r => sync(r.shop)).catch(() => {}); };
  return (<>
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
    {kind === 'ebook' && <LibraryCard pid={pid} s={s} reload={reload} />}
  </>);
}
