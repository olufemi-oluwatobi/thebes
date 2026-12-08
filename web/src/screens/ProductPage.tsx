import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useStore } from '../lib/store';
import { back, go } from '../lib/router';
import { money } from '../lib/data';
import { track } from '../lib/analytics';
import type React from 'react';
import { Avatar, Verified, Ic, Sheet, ProductArt } from '../ui/index';

// a product we sell ourselves. Anyone can look; buying opens it here: read, play, watch, download or join.
export interface ShopFile { id: string; name: string; mime: string; size: number; role: string; url?: string }
export interface Shop {
  id: string; name: string; description: string; kind: string | null; hosted: boolean; price_cents: number | null; currency: string; youtube_id: string | null;
  maker: { name: string; handle: string | null; verified: boolean }; samples: ShopFile[]; includes: { files: number; tracks: number; videos: number; link: boolean };
  owned: boolean; token: string | null; image?: string | null; files?: ShopFile[]; access_url?: string | null; all_files?: ShopFile[];
}
const TOKENS = 'gs_access';
const saveToken = (pid: string, t: string) => { try { const m = JSON.parse(localStorage.getItem(TOKENS) || '{}'); m[pid] = t; localStorage.setItem(TOKENS, JSON.stringify(m)); } catch { /* storage off */ } };
const tokenOf = (pid: string): string | null => { try { return JSON.parse(localStorage.getItem(TOKENS) || '{}')[pid] || null; } catch { return null; } };
const refOf = () => { try { const r = new URLSearchParams(location.search).get('ref'); if (r) sessionStorage.setItem('gs_ref', r); return r || sessionStorage.getItem('gs_ref'); } catch { return null; } };
const isAudio = (f: ShopFile) => f.mime.startsWith('audio/'), isVideo = (f: ShopFile) => f.mime.startsWith('video/'), isPdf = (f: ShopFile) => f.mime === 'application/pdf';
const mb = (n: number) => (n / 1048576 < 1 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(1) + ' MB');

// the page reads like a printed product sheet: white, thin black rules, one bordered card, a price tag and a black button
const Tag = ({ children }: { children: React.ReactNode }) => (
  <span className="relative inline-flex h-[34px] items-center bg-black pl-3 pr-7 text-[18px] font-medium text-white" style={{ clipPath: 'polygon(0 0, 100% 0, calc(100% - 16px) 50%, 100% 100%, 0 100%)' }}>{children}</span>
);
const Btn = ({ children, onClick, disabled, dark = true }: { children: React.ReactNode; onClick?: () => void; disabled?: boolean; dark?: boolean }) => (
  <button disabled={disabled} onClick={onClick} className={'flex h-[50px] w-full items-center justify-center gap-2 rounded-[4px] border border-black text-[16px] transition active:translate-y-px disabled:opacity-60 ' + (dark ? 'bg-black text-white hover:bg-black/85' : 'bg-white text-black hover:bg-black/[.04]')}>{children}</button>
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
      {files.filter(isVideo).map(f => <div key={f.id}><video className="w-full rounded-[4px] border border-black bg-black" src={f.url} controls playsInline preload="metadata" /><div className="mt-1 text-[14px]">{f.name}</div></div>)}
      {files.filter(isAudio).map(f => <div key={f.id} className="rounded-[4px] border border-black p-3"><div className="mb-2 text-[15px]">{f.name.replace(/\.\w+$/, '')}</div><audio className="w-full" src={f.url} controls preload="none" /></div>)}
      {files.filter(f => !isVideo(f) && !isAudio(f)).map(f => (
        <div key={f.id} className="flex items-center gap-3 rounded-[4px] border border-black p-3">
          <div className="min-w-0 flex-1"><div className="[overflow-wrap:anywhere] text-[15px]">{f.name}</div><div className="text-[13px] text-black/60">{mb(f.size)}</div></div>
          {isPdf(f) && <button onClick={() => onRead(f)} className="h-9 rounded-[4px] bg-black px-3 text-[14px] text-white">Read</button>}
          <a href={f.url + (f.url?.includes('?') ? '&' : '?') + 'download=1'} className="inline-flex h-9 items-center rounded-[4px] border border-black px-3 text-[14px]">Download</a>
        </div>))}
      {s.access_url && <a href={s.access_url} target="_blank" rel="noopener" className="flex h-[50px] items-center justify-center rounded-[4px] bg-black text-[16px] text-white">{s.kind === 'community' ? 'Join' : 'Open'}</a>}
      {!files.length && !s.access_url && <p className="text-[15px] text-black/70">The seller has not added the files yet.</p>}
    </div>
  );
}

export default function ProductPage({ arg }: { arg: string }) {
  const { a } = useStore();
  const [pid, extra] = arg.split('/'), orderId = extra?.startsWith('paid-') ? extra.slice(5) : null;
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

  if (gone) return <div className="grid h-full place-items-center bg-white px-6 text-center text-black"><div><p className="text-[22px]">This product is not available.</p><button className="mt-4 underline" onClick={() => back('feed')}>Go back</button></div></div>;
  if (!s) return <div className="grid h-full place-items-center bg-white"><span className="h-8 w-8 animate-spin rounded-full border-2 border-black/20 border-t-black" /></div>;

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
  const cta = s.price_cents === 0 ? 'Get it free' : 'Buy this';
  const long = (s.description || '').length > 280;
  const sample = s.samples.find(isPdf), clips = s.samples.filter(isAudio);
  return (
    <div className="h-full overflow-y-auto bg-white text-black [font-family:Inter,system-ui,sans-serif]">
      <div className="mx-auto max-w-[760px] px-4 pb-40 pt-[max(12px,env(safe-area-inset-top))] sm:px-6">
        <button onClick={() => back('feed')} className="mb-3 inline-flex h-10 items-center gap-1 text-[15px]"><Ic.Back width="18" height="18" />Back</button>
        {wait && <div className="mb-3 rounded-[4px] border border-black bg-[#ffc900] p-3 text-[15px]">Confirming your payment…</div>}
        <article className="overflow-hidden rounded-[6px] border border-black">
          <div className="border-b border-black"><Cover s={s} /></div>
          <h1 className="border-b border-black px-6 py-7 text-[38px] font-medium leading-[1.12] tracking-[-.01em] sm:text-[44px]">{s.name}</h1>
          <section className="flex flex-col gap-5 border-b border-black px-6 py-6">
            {price && <div><Tag>{price}</Tag></div>}
            {inc && <p className="text-[17px]">Includes: {inc}</p>}
            {s.owned ? <Owned s={s} onRead={setRead} /> : canBuy ? <>
              {ask && !a.me && <input type="email" autoFocus placeholder="Your email" value={email} onChange={e => setEmail(e.target.value)} className="h-[50px] w-full rounded-[4px] border border-black px-4 text-[16px] outline-none focus:ring-2 focus:ring-black" />}
              <Btn onClick={buy} disabled={busy || wait}>{busy ? 'One moment…' : cta}</Btn>
              <p className="text-center text-[16px]">Already bought this?<br /><button className="underline" onClick={() => go('library')}>Open your library</button></p>
            </> : <p className="text-[16px] text-black/70">Not for sale right now.</p>}
            <div className="grid grid-cols-2 gap-3">
              {sample && !s.owned ? <Btn dark={false} onClick={() => setRead(sample)}>Read a sample</Btn> : s.owned ? <Btn dark={false} onClick={() => go('library')}>Your library</Btn> : <span />}
              <Btn dark={false} onClick={share}><Ic.Share width="18" height="18" />Share</Btn>
            </div>
            {!s.owned && clips.map(f => <div key={f.id} className="rounded-[4px] border border-black p-3"><div className="mb-2 text-[15px]">{f.name.replace(/\.\w+$/, '')} · sample</div><audio className="w-full" src={f.url} controls preload="none" /></div>)}
          </section>
          <div className="flex items-center gap-3 border-b border-black px-6 py-5 text-[17px]"><Avatar name={s.maker.name} size={30} /><span className="min-w-0 truncate underline">{s.maker.handle ? s.maker.name + ' (@' + s.maker.handle + ')' : s.maker.name}</span>{s.maker.verified && <Verified />}</div>
          {s.description && <section className="px-6 py-6">
            <p className={'whitespace-pre-line text-[17px] leading-[1.55] ' + (long && !more ? 'line-clamp-6' : '')}>{s.description}</p>
            {long && <button onClick={() => setMore(!more)} className="mt-3 inline-flex items-center gap-1 text-[16px] underline">{more ? 'Show less' : 'Read more'}</button>}
          </section>}
        </article>
        <p className="mt-8 text-center text-[14px] text-black/60">Sold on <button className="underline" onClick={() => go('feed')}>Gorilla Squad</button> · Paid securely · Refunds within 7 days</p>
      </div>
      {canBuy && <div className="fixed inset-x-0 bottom-0 z-20 border-t border-black bg-white px-4 pb-[max(14px,env(safe-area-inset-bottom))] pt-3 sm:px-6"><div className="mx-auto flex max-w-[760px] flex-col gap-3">{price && <div><Tag>{price}</Tag></div>}<Btn onClick={buy} disabled={busy || wait}>{busy ? 'One moment…' : cta}</Btn></div></div>}
      <Sheet open={!!read} onClose={() => setRead(null)} title={read?.name || ''}>{read && <iframe title={read.name} src={read.url} className="h-[75dvh] w-full rounded-2xl bg-white" />}</Sheet>
    </div>
  );
}
