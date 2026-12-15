import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { useStore } from '../lib/store';
import { back, go } from '../lib/router';
import { money } from '../lib/data';
import { track } from '../lib/analytics';
import type React from 'react';
import { Avatar, Verified, Ic, Sheet, ProductArt, Button } from '../ui/index';

// a product we sell ourselves. Anyone can look; buying opens it here: read, play, watch, download or join.
export interface ShopFile { id: string; name: string; mime: string; size: number; role: string; url?: string }
export interface Shop {
  id: string; name: string; description: string; kind: string | null; hosted: boolean; price_cents: number | null; currency: string; youtube_id: string | null;
  maker: { name: string; handle: string | null; verified: boolean }; samples: ShopFile[]; includes: { files: number; tracks: number; videos: number; link: boolean };
  owned: boolean; token: string | null; image?: string | null; files?: ShopFile[]; access_url?: string | null; all_files?: ShopFile[];
  library?: { status: string; note?: string | null; author: string | null; goodreads_url: string | null; tags: string[]; pwyw: boolean; suggest_cents: number | null; readers: number; downloads: number; read_url: string; licence_at?: number };
}
const TOKENS = 'gs_access';
const saveToken = (pid: string, t: string) => { try { const m = JSON.parse(localStorage.getItem(TOKENS) || '{}'); m[pid] = t; localStorage.setItem(TOKENS, JSON.stringify(m)); } catch { /* storage off */ } };
const tokenOf = (pid: string): string | null => { try { return JSON.parse(localStorage.getItem(TOKENS) || '{}')[pid] || null; } catch { return null; } };
const refOf = () => { try { const r = new URLSearchParams(location.search).get('ref'); if (r) sessionStorage.setItem('gs_ref', r); return r || sessionStorage.getItem('gs_ref'); } catch { return null; } };
const isAudio = (f: ShopFile) => f.mime.startsWith('audio/'), isVideo = (f: ShopFile) => f.mime.startsWith('video/'), isPdf = (f: ShopFile) => f.mime === 'application/pdf';
const mb = (n: number) => (n / 1048576 < 1 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(1) + ' MB');

// the page reads like a printed product sheet: white, thin black rules, one bordered card, a price tag and a black button
const Tag = ({ children }: { children: React.ReactNode }) => (
  <span className="relative inline-flex h-[34px] items-center bg-army pl-3 pr-7 font-display text-[20px] leading-none text-onarmy" style={{ clipPath: 'polygon(0 0, 100% 0, calc(100% - 16px) 50%, 100% 100%, 0 100%)' }}>{children}</span>
);
const Btn = ({ children, onClick, disabled, dark = true }: { children: React.ReactNode; onClick?: () => void; disabled?: boolean; dark?: boolean }) => (
  <Button size="lg" block tone={dark ? undefined : 'secondary'} disabled={disabled} onClick={onClick}>{children}</Button>
);

/** the top of the card: the cover, the YouTube video or the trailer */
function Cover({ s }: { s: Shop }) {
  if (s.youtube_id) return <div className="aspect-video w-full bg-black"><iframe className="h-full w-full" src={`https://www.youtube-nocookie.com/embed/${s.youtube_id}`} title={s.name} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen /></div>;
  const trailer = s.samples.find(isVideo);
  if (trailer && !s.owned) return <video className="w-full bg-black" src={trailer.url} controls playsInline preload="metadata" />;
  return <ProductArt p={{ name: s.name, kind: s.kind || undefined, id: s.id, img: s.image || undefined }} className="block aspect-square w-full" />;
}

/** after buying: what they paid for, opened in place */
function Owned({ s, onRead }: { s: Shop; onRead: (f: ShopFile) => void }) {
  const files = s.files || [];
  return (
    <div className="flex flex-col gap-3">
      {files.filter(isVideo).map(f => <div key={f.id}><video className="w-full rounded-2xl bg-black" src={f.url} controls playsInline preload="metadata" /><div className="mt-1 text-caption text-ink-soft">{f.name}</div></div>)}
      {files.filter(isAudio).map(f => <div key={f.id} className="rounded-2xl border border-cream-200 bg-paper p-3"><div className="mb-2 text-small font-semibold">{f.name.replace(/\.\w+$/, '')}</div><audio className="w-full" src={f.url} controls preload="none" /></div>)}
      {files.filter(f => !isVideo(f) && !isAudio(f)).map(f => (
        <div key={f.id} className="flex items-center gap-3 rounded-2xl border border-cream-200 bg-paper p-3">
          <div className="min-w-0 flex-1"><div className="[overflow-wrap:anywhere] font-semibold">{f.name}</div><div className="text-caption text-ink-soft">{mb(f.size)}</div></div>
          {isPdf(f) && <button onClick={() => onRead(f)} className="h-9 rounded-full bg-army px-3.5 text-[13px] font-semibold text-onarmy">Read</button>}
          <a href={f.url + (f.url?.includes('?') ? '&' : '?') + 'download=1'} className="inline-flex h-9 items-center rounded-full border border-cream-300 px-3.5 text-[13px] font-semibold">Download</a>
        </div>))}
      {s.access_url && <a href={s.access_url} target="_blank" rel="noopener" className="flex h-12 items-center justify-center rounded-2xl bg-army text-[15px] font-bold text-onarmy">{s.kind === 'community' ? 'Join' : 'Open'}</a>}
      {!files.length && !s.access_url && <p className="text-small text-ink-soft">The seller has not added the files yet.</p>}
    </div>
  );
}

/** ratings: the average, how they spread across 1–5 stars, the seller's rating elsewhere, and what buyers wrote. A buyer can rate it. */
type Reviews = { summary: { count: number; avg: number | null; dist: number[] }; seller: { count: number; avg: number; products: number } | null; items: { id: string; name: string; stars: number; body: string | null; updated_at: number }[]; can_review: boolean; mine: { stars: number; body: string | null } | null };
const Stars = ({ n, size = 18, onPick }: { n: number; size?: number; onPick?: (k: number) => void }) => (
  <span className="inline-flex gap-0.5">{[1, 2, 3, 4, 5].map(k => {
    const star = <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.9 6.2 6.6.7-5 4.5 1.4 6.6L12 17.2l-5.9 3.3 1.4-6.6-5-4.5 6.6-.7z" className={k <= Math.round(n) ? 'fill-army' : 'fill-cream-200'} /></svg>;
    return onPick ? <button key={k} type="button" aria-label={k + ' star' + (k > 1 ? 's' : '')} onClick={() => onPick(k)} className="p-0.5">{star}</button> : <span key={k}>{star}</span>;
  })}</span>
);
function Ratings({ pid, token, goodreads }: { pid: string; token: string | null; goodreads?: string | null }) {
  const { a } = useStore();
  const [r, setR] = useState<Reviews | null>(null), [stars, setStars] = useState(0), [text, setText] = useState(''), [busy, setBusy] = useState(false), [all, setAll] = useState(false);
  const q = token ? '?t=' + token : '';
  const load = () => api<Reviews>(`/shop/p/${pid}/reviews${q}`).then(x => { setR(x); if (x.mine) { setStars(x.mine.stars); setText(x.mine.body || ''); } }).catch(() => {});
  useEffect(() => { void load(); }, [pid, token]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!r) return null;
  const save = async () => { if (!stars) return a.toast('Pick how many stars'); setBusy(true); try { await api(`/shop/p/${pid}/reviews${q}`, { method: 'POST', body: { stars, body: text } }); a.toast('Thanks for the review'); await load(); } catch (e) { a.toast((e as Error).message); } setBusy(false); };
  const { count, avg, dist } = r.summary, shown = all ? r.items : r.items.slice(0, 5);
  return (
    <section id="ratings" className="border-t border-cream-200 px-5 py-5">
      <div className="mb-4 flex items-center justify-between gap-3"><h2 className="text-[17px] font-bold">Ratings</h2>{count > 0 && <span className="flex items-center gap-1.5 text-small"><Stars n={1} size={16} /><b>{avg}</b><span className="text-ink-soft">({count} rating{count > 1 ? 's' : ''})</span></span>}</div>
      {count > 0 ? <div className="flex flex-col gap-2">{dist.map((n, i) => { const pct = Math.round(n / count * 100); return (
        <div key={i} className="grid grid-cols-[56px_1fr_40px] items-center gap-3 text-small"><span>{5 - i} star{i < 4 ? 's' : ''}</span><span className="h-6 overflow-hidden rounded-md border border-cream-300"><span className="block h-full bg-army" style={{ width: pct + '%' }} /></span><span className="tnum text-right text-ink-soft">{pct}%</span></div>); })}</div>
        : <p className="text-small text-ink-soft">No ratings yet.</p>}
      {r.seller && <p className="mt-4 flex flex-wrap items-center gap-1.5 text-small text-ink-soft"><Stars n={r.seller.avg} size={14} />Seller rating: <b className="text-ink">{r.seller.avg}</b> from {r.seller.count} review{r.seller.count > 1 ? 's' : ''} across {r.seller.products} other product{r.seller.products > 1 ? 's' : ''}.</p>}
      {r.can_review && <div className="mt-5 flex flex-col gap-3 rounded-2xl border border-cream-200 p-4">
        <div className="text-small font-semibold">{r.mine ? 'Your review' : 'Rate it'}</div>
        <Stars n={stars} size={28} onPick={setStars} />
        <textarea value={text} onChange={e => setText(e.target.value)} maxLength={2000} placeholder="What did you think? (optional)" className="min-h-[88px] w-full rounded-xl border border-cream-300 bg-paper p-3 text-[15px] outline-none placeholder:text-ink-faint focus:border-ink" />
        <Btn onClick={save} disabled={busy}>{r.mine ? 'Update review' : 'Post review'}</Btn>
        {r.mine && goodreads && <a href={goodreads} target="_blank" rel="noopener" className="text-center text-small font-semibold text-army hover:underline">Post it on Goodreads too →</a>}
      </div>}
      {shown.length > 0 && <ul className="mt-5 flex flex-col divide-y divide-cream-200">{shown.map(x => (
        <li key={x.id} className="py-4 first:pt-0"><div className="flex items-center justify-between gap-2"><Stars n={x.stars} size={15} /><span className="text-caption text-ink-faint">{new Date(x.updated_at).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}</span></div>
          {x.body && <p className="mt-2 whitespace-pre-line text-body text-ink/90">{x.body}</p>}<div className="mt-1 text-caption text-ink-soft">{x.name}</div></li>))}</ul>}
      {r.items.length > 5 && <button onClick={() => setAll(!all)} className="mt-2 text-small font-semibold text-army hover:underline">{all ? 'Show fewer' : 'Show all ' + r.items.length + ' reviews'}</button>}
    </section>
  );
}

/** pay what you want, for a free-library book: any amount from the minimum, nothing to unlock */
function Give({ s, open }: { s: Shop; open: boolean }) {
  const { a } = useStore();
  const MIN: Record<string, number> = { USD: 1, NGN: 500 };
  const cur = s.currency || 'USD', [amt, setAmt] = useState(s.library?.suggest_cents ? String(s.library.suggest_cents / 100) : cur === 'NGN' ? '2000' : '3'), [email, setEmail] = useState(''), [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open) ref.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, [open]);
  const give = async () => {
    const n = Number(amt); if (!(n >= MIN[cur]!)) return a.toast(`The smallest amount is ${money(MIN[cur]! * 100, cur)}`);
    if (!a.me && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return a.toast('Enter your email for the receipt');
    setBusy(true);
    try { const r = await api<{ checkout_url: string }>(`/shop/p/${s.id}/give`, { method: 'POST', body: { amount_cents: Math.round(n * 100), currency: cur, email: email.trim() } }); track('donation started', { product_id: s.id, amount: n, currency: cur }); location.href = r.checkout_url; }
    catch (e) { a.toast((e as Error).message); setBusy(false); }
  };
  const picks = cur === 'NGN' ? [1000, 2000, 5000] : [2, 5, 10];
  return (
    <div ref={ref} className={'flex flex-col gap-3 rounded-2xl border p-4 ' + (open ? 'border-ink' : 'border-cream-200')}>
      <div><div className="text-small font-semibold">Pay what you want</div><p className="text-caption text-ink-soft">The book is free. If it is worth something to you, {s.library?.author || 'the author'} gets most of what you pay.</p></div>
      <div className="flex flex-wrap gap-2">{picks.map(v => <button key={v} onClick={() => setAmt(String(v))} className={'h-9 rounded-full border px-3.5 text-[13px] font-semibold ' + (Number(amt) === v ? 'border-ink bg-ink text-paper' : 'border-cream-300')}>{money(v * 100, cur)}</button>)}
        <input type="number" min={MIN[cur]} step="1" value={amt} onChange={e => setAmt(e.target.value)} aria-label="Amount" className="h-9 w-24 rounded-full border border-cream-300 bg-paper px-3 text-[13px] outline-none focus:border-ink" /></div>
      {!a.me && <input type="email" placeholder="Your email, for the receipt" value={email} onChange={e => setEmail(e.target.value)} className="h-11 w-full rounded-xl border border-cream-300 bg-paper px-4 text-[15px] outline-none placeholder:text-ink-faint focus:border-ink" />}
      <Btn onClick={give} disabled={busy}>{busy ? 'One moment…' : 'Pay ' + (Number(amt) > 0 ? money(Math.round(Number(amt) * 100), cur) : '')}</Btn>
    </div>
  );
}

export default function ProductPage({ arg }: { arg: string }) {
  const { a } = useStore();
  const [pid, extra] = arg.split('/'), orderId = extra?.startsWith('paid-') ? extra.slice(5) : null, thanksId = extra?.startsWith('thanks-') ? extra.slice(7) : null;
  const giveOpen = extra === 'give', toReview = extra === 'review';
  const [s, setS] = useState<Shop | null>(null), [gone, setGone] = useState(false), [email, setEmail] = useState(''), [busy, setBusy] = useState(false), [wait, setWait] = useState(!!orderId), [read, setRead] = useState<ShopFile | null>(null), [ask, setAsk] = useState(false), [more, setMore] = useState(false);
  const load = async () => {
    const t = tokenOf(pid);
    try { const r = await api<{ product: Shop }>(`/shop/p/${pid}${t ? '?t=' + t : ''}`); setS(r.product); if (r.product.token) saveToken(pid, r.product.token); }
    catch { setGone(true); }
  };
  useEffect(() => { refOf(); void load(); track('product viewed', { product_id: pid }); }, [pid, a.me?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // back from the checkout: wait for the payment to land, then open it
  useEffect(() => {
    if (!orderId) return;
    let n = 0, stop = false;
    const tick = async () => {
      if (stop) return;
      try { const r = await api<{ order: { status: string; token: string | null } }>(`/shop/orders/${orderId}`);
        if (r.order.status === 'paid' && r.order.token) { saveToken(pid, r.order.token); setWait(false); await load(); go('p/' + pid); return; }
        if (r.order.status === 'failed') { setWait(false); a.toast('The payment did not go through.'); go('p/' + pid); return; } } catch { /* try again */ }
      if (++n < 30) setTimeout(tick, 2000); else setWait(false);
    };
    void tick();
    return () => { stop = true; };
  }, [orderId]); // eslint-disable-line react-hooks/exhaustive-deps

  // back from paying what they wanted: wait for it to land, then say thank you
  useEffect(() => {
    if (!thanksId) return;
    let n = 0, stop = false;
    const tick = async () => { if (stop) return;
      try { const r = await api<{ order: { status: string } }>(`/shop/orders/${thanksId}`); if (r.order.status === 'paid') { a.toast('Thank you. The author will be glad of it.'); go('p/' + pid); return; } if (r.order.status === 'failed') { a.toast('The payment did not go through.'); go('p/' + pid); return; } } catch { /* again */ }
      if (++n < 30) setTimeout(tick, 2000); };
    void tick(); return () => { stop = true; };
  }, [thanksId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (toReview && s) setTimeout(() => document.getElementById('ratings')?.scrollIntoView({ behavior: 'smooth' }), 300); }, [toReview, !!s]); // eslint-disable-line react-hooks/exhaustive-deps

  if (gone) return <div className="grid h-full place-items-center bg-cream-50 px-6 text-center"><div><p className="font-display text-[26px] uppercase">Not available</p><button className="mt-4 underline" onClick={() => back('feed')}>Go back</button></div></div>;
  if (!s) return <div className="grid h-full place-items-center bg-cream-50"><span className="h-8 w-8 animate-spin rounded-full border-2 border-cream-200 border-t-army" /></div>;

  const price = s.price_cents == null ? null : s.price_cents === 0 ? 'Free' : money(s.price_cents, s.currency);
  const buy = async () => {
    if (!a.me && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setAsk(true); return; }
    setBusy(true);
    try {
      const ref = refOf();
      const r = await api<{ owned?: boolean; token?: string; checkout_url?: string }>(`/shop/p/${pid}/checkout${ref ? '?ref=' + encodeURIComponent(ref) : ''}`, { method: 'POST', body: { email: email.trim() } });
      if (r.token) { saveToken(pid, r.token); setAsk(false); await load(); a.toast('It is yours.'); }
      else if (r.checkout_url) location.href = r.checkout_url;
    } catch (e) { a.toast((e as Error).message); }
    setBusy(false);
  };
  const share = async () => { const url = location.origin + '/app/#p/' + pid; try { if (navigator.share) await navigator.share({ title: s.name, url }); else { await navigator.clipboard.writeText(url); a.toast('Link copied'); } } catch { /* closed */ } };
  const kinds = [...new Set((s.files || []).concat(s.samples).map(f => (f.name.split('.').pop() || '').toUpperCase()).filter(Boolean))];
  const inc = [s.includes.files + s.includes.tracks + s.includes.videos > 0 && (s.includes.files + s.includes.tracks + s.includes.videos) + ' file' + (s.includes.files + s.includes.tracks + s.includes.videos > 1 ? 's' : ''), kinds.length > 0 && !s.owned && kinds.join(', '), s.includes.link && 'Access link'].filter(Boolean).join(' · ');
  const canBuy = s.hosted && s.price_cents != null && !s.owned;
  const cta = s.library ? 'Download it free' : s.price_cents === 0 ? 'Get it free' : 'Buy this';
  const long = (s.description || '').length > 280;
  const sample = s.samples.find(isPdf), clips = s.samples.filter(isAudio);
  return (
    <div className="h-full overflow-y-auto bg-cream-50 text-ink">
      <div className="mx-auto max-w-[760px] px-4 pb-40 pt-[max(12px,env(safe-area-inset-top))] sm:px-6">
        <button onClick={() => back('feed')} className="mb-3 inline-flex h-10 items-center gap-1 text-[15px] font-semibold"><Ic.Back width="18" height="18" />Back</button>
        {wait && <div className="mb-3 rounded-2xl bg-sage p-3 text-small font-semibold text-army">Confirming your payment…</div>}
        <article className="overflow-hidden rounded-[22px] border border-cream-200 bg-paper">
          <div className="border-b border-cream-200"><Cover s={s} /></div>
          <h1 className="border-b border-cream-200 px-5 py-6 font-display text-[36px] uppercase leading-[.95] sm:text-[46px]">{s.name}</h1>
          <section className="flex flex-col gap-4 border-b border-cream-200 px-5 py-5">
            {price && <div><Tag>{price}</Tag></div>}
            {inc && <p className="text-body text-ink-soft">Includes: {inc}</p>}
            {s.owned ? <Owned s={s} onRead={setRead} /> : canBuy ? <>
              {ask && !a.me && <input type="email" autoFocus placeholder="Your email" value={email} onChange={e => setEmail(e.target.value)} className="h-12 w-full rounded-xl border border-cream-300 bg-paper px-4 text-[15px] outline-none placeholder:text-ink-faint focus:border-ink" />}
              <Btn onClick={buy} disabled={busy || wait}>{busy ? 'One moment…' : cta}</Btn>
              <p className="text-center text-small text-ink-soft">Already bought this?<br /><button className="font-semibold text-army hover:underline" onClick={() => go('library')}>Open your library</button></p>
            </> : <p className="text-small text-ink-soft">Not for sale right now.</p>}
            <div className="grid grid-cols-2 gap-3">
              {sample && !s.owned ? <Btn dark={false} onClick={() => setRead(sample)}>Read a sample</Btn> : s.owned ? <Btn dark={false} onClick={() => go('library')}>Your library</Btn> : <span />}
              <Btn dark={false} onClick={share}><Ic.Share width="18" height="18" />Share</Btn>
            </div>
            {!s.owned && clips.map(f => <div key={f.id} className="rounded-2xl border border-cream-200 bg-paper p-3"><div className="mb-2 text-small font-semibold">{f.name.replace(/\.\w+$/, '')} · sample</div><audio className="w-full" src={f.url} controls preload="none" /></div>)}
          </section>
          {s.library?.status === 'approved' && <section className="flex flex-col gap-3 border-b border-cream-200 px-5 py-5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-small text-ink-soft">{s.library.author && <span>by <b className="text-ink">{s.library.author}</b></span>}<span>{s.library.readers} reader{s.library.readers === 1 ? '' : 's'}</span><span>{s.library.downloads} download{s.library.downloads === 1 ? '' : 's'}</span></div>
            <a href={s.library.read_url} onClick={() => track('read online clicked', { product_id: s.id })} className="flex h-12 items-center justify-center rounded-2xl bg-army text-[15px] font-bold text-onarmy">Read it free online</a>
            {s.library.pwyw && <Give s={s} open={giveOpen} />}
            {s.library.goodreads_url && <a href={s.library.goodreads_url} target="_blank" rel="noopener" className="text-center text-small font-semibold text-army hover:underline">See it on Goodreads</a>}
          </section>}
          <div className="flex items-center gap-3 border-b border-cream-200 px-5 py-4 text-[15px]"><Avatar name={s.maker.name} size={30} /><span className="min-w-0 truncate font-semibold">{s.maker.handle ? s.maker.name + ' (@' + s.maker.handle + ')' : s.maker.name}</span>{s.maker.verified && <Verified />}</div>
          {s.description && <section className="px-5 py-5">
            <p className={'whitespace-pre-line text-body text-ink/90 ' + (long && !more ? 'line-clamp-6' : '')}>{s.description}</p>
            {long && <button onClick={() => setMore(!more)} className="mt-3 inline-flex items-center gap-1 text-small font-semibold text-army hover:underline">{more ? 'Show less' : 'Read more'}</button>}
          </section>}
          <Ratings pid={pid} token={s.token || tokenOf(pid)} goodreads={s.library?.goodreads_url} />
        </article>
        <p className="mt-6 text-center text-caption text-ink-faint">Sold on <button className="hover:underline" onClick={() => go('feed')}>Gorilla Squad</button> · Paid securely · Refunds within 7 days</p>
      </div>
      {canBuy && <div className="fixed inset-x-0 bottom-0 z-20 border-t border-cream-200 bg-cream-50/95 px-4 backdrop-blur pb-[max(14px,env(safe-area-inset-bottom))] pt-3 sm:px-6"><div className="mx-auto flex max-w-[760px] flex-col gap-3">{price && <div><Tag>{price}</Tag></div>}<Btn onClick={buy} disabled={busy || wait}>{busy ? 'One moment…' : cta}</Btn></div></div>}
      <Sheet open={!!read} onClose={() => setRead(null)} title={read?.name || ''}>{read && <iframe title={read.name} src={read.url} className="h-[75dvh] w-full rounded-2xl bg-white" />}</Sheet>
    </div>
  );
}
