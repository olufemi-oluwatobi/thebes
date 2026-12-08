import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useStore } from '../lib/store';
import { back, go } from '../lib/router';
import { money, kindOf } from '../lib/data';
import { track } from '../lib/analytics';
import { Page, Card, Button, Avatar, Verified, Chip, Ic, Empty, Field, Input, Sheet, ProductArt } from '../ui/index';

// a product we sell ourselves. Anyone can look; buying opens it here: read, play, watch, download or join.
export interface ShopFile { id: string; name: string; mime: string; size: number; role: string; url?: string }
export interface Shop {
  id: string; name: string; description: string; kind: string | null; hosted: boolean; price_cents: number | null; currency: string; youtube_id: string | null;
  maker: { name: string; handle: string | null; verified: boolean }; samples: ShopFile[]; includes: { files: number; tracks: number; videos: number; link: boolean };
  owned: boolean; token: string | null; files?: ShopFile[]; access_url?: string | null; all_files?: ShopFile[];
}
const TOKENS = 'gs_access';
const saveToken = (pid: string, t: string) => { try { const m = JSON.parse(localStorage.getItem(TOKENS) || '{}'); m[pid] = t; localStorage.setItem(TOKENS, JSON.stringify(m)); } catch { /* storage off */ } };
const tokenOf = (pid: string): string | null => { try { return JSON.parse(localStorage.getItem(TOKENS) || '{}')[pid] || null; } catch { return null; } };
const refOf = () => { try { const r = new URLSearchParams(location.search).get('ref'); if (r) sessionStorage.setItem('gs_ref', r); return r || sessionStorage.getItem('gs_ref'); } catch { return null; } };
const isAudio = (f: ShopFile) => f.mime.startsWith('audio/'), isVideo = (f: ShopFile) => f.mime.startsWith('video/'), isPdf = (f: ShopFile) => f.mime === 'application/pdf';
const mb = (n: number) => (n / 1048576 < 1 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(1) + ' MB');

/** what is on the page before buying: a sample to read, a clip to hear, a trailer or the YouTube video */
function Preview({ s, onRead }: { s: Shop; onRead: (f: ShopFile) => void }) {
  const art = <ProductArt p={{ name: s.name, kind: s.kind || undefined, id: s.id }} className="block aspect-square w-full overflow-hidden rounded-[22px] border border-cream-200 bg-cream-100" />;
  if (s.youtube_id) return <div className="aspect-video w-full overflow-hidden rounded-[22px] bg-black"><iframe className="h-full w-full" src={`https://www.youtube-nocookie.com/embed/${s.youtube_id}`} title={s.name} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen /></div>;
  const trailer = s.samples.find(isVideo);
  if (trailer) return <video className="w-full rounded-[22px] bg-black" src={trailer.url} controls playsInline preload="metadata" />;
  const clips = s.samples.filter(isAudio), pdf = s.samples.find(isPdf);
  return (
    <div className="flex flex-col gap-3">
      {art}
      {clips.map(f => <div key={f.id} className="rounded-2xl border border-cream-200 bg-paper p-3"><div className="mb-2 text-small font-semibold">{f.name.replace(/\.\w+$/, '')} · sample</div><audio className="w-full" src={f.url} controls preload="none" /></div>)}
      {pdf && <Button tone="secondary" block onClick={() => onRead(pdf)}>Read a sample</Button>}
    </div>
  );
}

/** after buying: everything they paid for, opened in place */
function Owned({ s, onRead }: { s: Shop; onRead: (f: ShopFile) => void }) {
  const files = s.files || [];
  const media = files.filter(f => isVideo(f)), tracks = files.filter(isAudio), docs = files.filter(f => !isVideo(f) && !isAudio(f));
  return (
    <Card title="Yours" sub="Open it here any time, or download it.">
      <div className="flex flex-col gap-4">
        {media.map(f => <div key={f.id}><video className="w-full rounded-2xl bg-black" src={f.url} controls playsInline preload="metadata" /><div className="mt-1 text-caption text-ink-soft">{f.name}</div></div>)}
        {tracks.map(f => <div key={f.id} className="rounded-2xl border border-cream-200 p-3"><div className="mb-2 text-small font-semibold">{f.name.replace(/\.\w+$/, '')}</div><audio className="w-full" src={f.url} controls preload="none" /></div>)}
        {docs.map(f => (
          <div key={f.id} className="flex items-center gap-3 rounded-2xl border border-cream-200 p-3">
            <div className="min-w-0 flex-1"><div className="[overflow-wrap:anywhere] font-semibold">{f.name}</div><div className="text-caption text-ink-soft">{mb(f.size)}</div></div>
            {isPdf(f) && <Button size="sm" onClick={() => onRead(f)}>Read</Button>}
            <a href={f.url + (f.url?.includes('?') ? '&' : '?') + 'download=1'} className="inline-flex h-9 items-center rounded-full border border-cream-300 px-3 text-[13px] font-semibold">Download</a>
          </div>))}
        {s.access_url && <a href={s.access_url} target="_blank" rel="noopener" className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-army text-[15px] font-bold text-onarmy"><Ic.Visit width="18" height="18" />{s.kind === 'community' ? 'Join' : 'Open'}</a>}
        {!files.length && !s.access_url && <p className="text-small text-ink-soft">The seller has not added the files yet. We have let them know.</p>}
      </div>
    </Card>
  );
}

export default function ProductPage({ arg }: { arg: string }) {
  const { a } = useStore();
  const [pid, extra] = arg.split('/'), orderId = extra?.startsWith('paid-') ? extra.slice(5) : null;
  const [s, setS] = useState<Shop | null>(null), [gone, setGone] = useState(false), [email, setEmail] = useState(''), [busy, setBusy] = useState(false), [wait, setWait] = useState(!!orderId), [read, setRead] = useState<ShopFile | null>(null);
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

  if (gone) return <Page crumb="Back" onBack={() => back('feed')}><Empty icon={<Ic.Box />} title="Not available" text="This product may have been removed." /></Page>;
  if (!s) return <Page crumb="Back" onBack={() => back('feed')}><div className="grid h-64 place-items-center"><span className="h-8 w-8 animate-spin rounded-full border-2 border-cream-200 border-t-army" /></div></Page>;

  const price = s.price_cents == null ? null : s.price_cents === 0 ? 'Free' : money(s.price_cents, s.currency);
  const buy = async () => {
    if (!a.me && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return a.toast('Enter your email so we can send you what you buy');
    setBusy(true);
    try {
      const ref = refOf();
      const r = await api<{ owned?: boolean; token?: string; checkout_url?: string }>(`/shop/p/${pid}/checkout${ref ? '?ref=' + encodeURIComponent(ref) : ''}`, { method: 'POST', body: { email: email.trim() } });
      if (r.token) { saveToken(pid, r.token); await load(); a.toast('It is yours.'); }
      else if (r.checkout_url) location.href = r.checkout_url;
    } catch (e) { a.toast((e as Error).message); }
    setBusy(false);
  };
  const inc = [s.includes.files && s.includes.files + (s.includes.files > 1 ? ' files' : ' file'), s.includes.tracks && s.includes.tracks + (s.includes.tracks > 1 ? ' tracks' : ' track'), s.includes.videos && s.includes.videos + (s.includes.videos > 1 ? ' videos' : ' video'), s.includes.link && 'Access link'].filter(Boolean).join(' · ');
  const bar = s.owned ? null : s.hosted && s.price_cents != null
    ? <div className="flex w-full flex-col gap-2">{!a.me && <Input type="email" placeholder="Your email" value={email} onChange={e => setEmail(e.target.value)} />}<Button size="lg" block disabled={busy || wait} onClick={buy}>{s.price_cents === 0 ? 'Get it free' : 'Buy · ' + price}</Button></div>
    : null;
  return (
    <Page crumb="Back" onBack={() => back('feed')} bar={bar}>
      <div className="mx-auto grid max-w-[980px] gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-8">
        <div className="flex min-w-0 flex-col gap-5">
          {wait && <div className="rounded-2xl bg-sage p-4 text-small font-semibold text-army">Confirming your payment…</div>}
          {s.owned ? <Owned s={s} onRead={setRead} /> : <Preview s={s} onRead={setRead} />}
          {s.description && <Card title="About it"><p className="whitespace-pre-line text-body text-ink/90">{s.description}</p></Card>}
        </div>
        <aside className="order-first flex flex-col gap-4 lg:order-none lg:sticky lg:top-0 lg:self-start">
          <div className="flex flex-wrap gap-2"><Chip>{kindOf(s.kind)[1]}</Chip>{s.owned && <Chip tone="sage">Yours</Chip>}</div>
          <h1 className="font-display text-[34px] uppercase leading-[.95] sm:text-[44px]">{s.name}</h1>
          <div className="flex items-center gap-2 text-small"><Avatar name={s.maker.name} size={26} /><span className="font-semibold">{s.maker.handle ? '@' + s.maker.handle : s.maker.name}</span>{s.maker.verified && <Verified />}</div>
          {price && <div className="font-display text-[30px] leading-none">{price}</div>}
          {inc && <div className="text-small text-ink-soft">{inc}</div>}
          {!s.owned && s.hosted && <p className="text-caption text-ink-faint">Paid securely. Refunds within 7 days.</p>}
          {s.owned && <Button tone="secondary" onClick={() => go('library')}>Your library</Button>}
          <div className="hidden lg:block">{bar}</div>
        </aside>
      </div>
      <Sheet open={!!read} onClose={() => setRead(null)} title={read?.name || ''}>{read && <iframe title={read.name} src={read.url} className="h-[75dvh] w-full rounded-2xl bg-white" />}</Sheet>
    </Page>
  );
}
