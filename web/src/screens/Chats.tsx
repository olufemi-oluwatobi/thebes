import { useEffect, useRef, useState } from 'react';
import { Stars } from '../ui/creator';
import { api } from '../lib/api';
import { useStore, offerOf, prodOf } from '../lib/store';
import { go } from '../lib/router';
import { TYPES, SYM, money, ago, clock, platName, PAY, programName, programJoin } from '../lib/data';
import { Ic, IconButton, Button, Avatar, Status, Tabs, Rows, Field, Input, Textarea, Select, Sheet, ProductArt, Verified, Empty, Spinner as Spin, cx } from '../ui/index';
import { SOC } from '../ui/creator';
import type { Deal, Delivery, Offer, ProductLite, State, Tracking } from '../lib/types';
import type { ReactNode } from 'react';
import type React from 'react';
import { fieldLabel, fmtTerm, Bar } from './Offer';
import { Player } from '../ui/parts';

type Ctx = { o: Pick<Offer, 'id' | 'title' | 'type' | 'terms' | 'fin' | 'co'> & { coV?: boolean }; p: ProductLite; seller: boolean; other: string; verified: boolean };
const ctx = (S: State, d: Deal): Ctx => {
  const o: Ctx['o'] = offerOf(S, d.offer) || { id: d.offer, title: d.offerTitle || '', type: d.type || 'commission', terms: d.terms, fin: { cur: d.currency || 'USD', budget: null, cap: d.cap, spent: 0, funded: false, fee: 0, due: 0, bps: 0 }, co: d.sellerName };
  const p: ProductLite = (d.productId && prodOf(S, d.productId)) || { name: d.productName || '', category: 'other' };
  const seller = d.side === 'seller';
  return { o, p, seller, other: seller ? d.marketerName : d.sellerName, verified: seller ? d.marketerVerified : !!o.coV };
};
const Spinner = () => <Spin className="!h-40" />;

function List({ deals, active }: { deals: Deal[] | null; active?: string }) {
  const { S } = useStore();
  const [q, setQ] = useState('');
  const shown = (deals || []).filter(d => { const c = ctx(S, d); return !q || ((c.other || '') + (d.offerTitle || '')).toLowerCase().includes(q.toLowerCase()); });
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 px-4 pb-3 pt-[max(28px,env(safe-area-inset-top))] sm:pt-8"><h1 className="mb-4 px-1 font-display text-[36px] uppercase leading-[.95] sm:text-[48px]">Chats</h1>
        <div className="relative"><Ic.Search width="18" height="18" className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-faint" /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Search chats" className="h-12 w-full rounded-xl border border-cream-300 bg-paper pl-10 pr-4 text-[15px] outline-none placeholder:text-ink-faint focus:border-ink" /></div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-32 md:pb-4">
        {!deals ? <Spinner /> : shown.length === 0 && <Empty icon={<Ic.Chat />} title={q ? 'No matches' : 'No chats yet'} text={q ? 'Try another name.' : S.role === 'seller' ? 'When you accept an application, the chat opens here.' : 'When a seller accepts your application, the chat opens here.'} action={!q && <Button tone="secondary" onClick={() => go(S.role === 'seller' ? 'me' : 'feed')}>{S.role === 'seller' ? 'See applications' : 'Browse offers'}</Button>} />}
        {shown.map(d => { const { other } = ctx(S, d); return (
          <button key={d.id} onClick={() => go('chats/' + d.id)} className={cx('flex w-full items-start gap-3 rounded-card px-3 py-3 text-left transition', active === d.id ? 'bg-cream-100' : 'hover:bg-white/[.04]')}>
            <Avatar name={other} size={44} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2"><span className={cx('[overflow-wrap:anywhere]', d.unread ? 'font-bold' : 'font-semibold')}>{other}</span><span className="tnum shrink-0 text-caption text-ink-faint">{ago(d.lastAt)}</span></div>
              <div className="mt-0.5 flex items-center gap-2"><span className={cx('[overflow-wrap:anywhere] text-small', d.unread ? 'font-semibold text-ink' : 'text-ink-soft')}>{d.offerTitle}</span>{d.status !== 'active' && <Status s={d.status} />}{d.unread > 0 && <span className="ml-auto grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-ember px-1.5 text-[11px] font-bold text-white">{d.unread}</span>}</div>
            </div>
          </button>); })}
      </div>
    </div>
  );
}

function Conversation({ d, onInfo, onBack }: { d: Deal; onInfo: () => void; onBack: () => void }) {
  const { S, a } = useStore();
  const { o, p, other, verified } = ctx(S, d);
  const msgs = S.msgs[d.id];
  const [t, setT] = useState(''); const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs?.length, d.id]);
  const submit = (e: React.FormEvent) => { e.preventDefault(); if (!t.trim()) return; a.send(d, t); setT(''); };
  const mineId = a.me?.id;
  return (
    <div className="flex h-full min-h-0 flex-col bg-cream-50">
      <header className="flex h-16 shrink-0 items-center gap-3 border-b border-cream-200 bg-cream-50/90 px-3 backdrop-blur-md sm:px-5">
        <IconButton size="sm" label="Back" className="md:hidden" onClick={onBack}><Ic.Back width="20" height="20" /></IconButton>
        <Avatar name={other} size={40} />
        <div className="min-w-0 flex-1"><div className="flex items-center gap-1.5 font-semibold leading-5"><span className="[overflow-wrap:anywhere]">{other}</span>{verified && <Verified />}</div><button onClick={() => go('offer/' + o.id)} className="block max-w-full [overflow-wrap:anywhere] text-caption text-ink-soft hover:text-ink">{o.title}</button></div>
        <IconButton size="sm" tone="soft" label="Deal details" className="xl:hidden" onClick={onInfo}><Ic.Info width="20" height="20" /></IconButton>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex min-h-full max-w-[720px] flex-col justify-end gap-1.5 px-4 py-6 sm:px-6">
          <div className="mb-4 flex flex-col items-center gap-2 text-center"><ProductArt p={p} fit={0.55} className="h-14 w-14 rounded-2xl" /><div className="text-small font-semibold">Deal started {d.since}</div><div className="max-w-xs text-caption text-ink-soft">Terms are frozen. Report deliveries and get them verified in the deal details.</div></div>
          {!msgs ? <Spinner /> : msgs.map((m, i) => { const me = m.sender_id === mineId, prev = msgs[i - 1], grouped = prev && prev.sender_id === m.sender_id; return (
            <div key={m.id} className={cx('flex', me ? 'justify-end' : 'justify-start', !grouped && i > 0 && 'mt-3')}>
              <div className={cx('max-w-[78%] whitespace-pre-line break-words rounded-[20px] px-4 py-2.5 text-[15px] leading-[22px]', me ? 'rounded-br-md bg-army text-onarmy' : 'rounded-bl-md bg-cream-100 text-ink', m.is_deleted && 'italic opacity-60')}>
                {m.is_deleted ? 'Message deleted' : m.body}<span className={cx('tnum float-right ml-3 mt-1.5 text-[11px] leading-none', me ? 'text-onarmy/60' : 'text-ink-faint')}>{clock(m.created_at)}</span>
              </div>
            </div>); })}
          <div ref={end} />
        </div>
      </div>
      {d.status === 'ended' ? <div className="shrink-0 border-t border-cream-200 bg-cream-50 px-5 py-4 text-center text-small text-ink-soft">This deal has ended.</div> : (
        <form onSubmit={submit} className="shrink-0 border-t border-cream-200 bg-cream-50 px-3 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 sm:px-5">
          <div className="mx-auto flex max-w-[720px] items-center gap-2">
            <input value={t} onChange={e => setT(e.target.value)} maxLength={4000} placeholder={'Message ' + (other || '').split(' ')[0]} className="h-12 min-w-0 flex-1 rounded-full border border-cream-300 bg-paper px-5 text-[15px] outline-none transition placeholder:text-ink-faint focus:border-ink" />
            <button type="submit" aria-label="Send" className={cx('grid h-12 w-12 shrink-0 place-items-center rounded-full transition active:scale-95', t.trim() ? 'bg-army text-onarmy hover:bg-army-600' : 'bg-cream-100 text-ink-faint')}><Ic.Send width="20" height="20" /></button>
          </div>
        </form>)}
    </div>
  );
}

function Panel({ d }: { d: Deal }) {
  const { S, a } = useStore();
  const { o, p, seller } = ctx(S, d), T = TYPES[o.type] || TYPES.commission, F = o.fin;
  const dels = S.dels[d.id];
  const [tab, setTab] = useState('dels'), [ver, setVer] = useState<Delivery | null>(null), [amt, setAmt] = useState(''), [note, setNote] = useState(''), [vid, setVid] = useState<Delivery | null>(null), [busy, setBusy] = useState(false);
    useEffect(() => { if (tab !== 'dels') return; a.loadDels(d.id); const t = setInterval(() => a.loadDels(d.id), 15000); return () => clearInterval(t); }, [tab, d.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const left = F.budget == null ? null : Math.max(0, F.budget - F.spent), cur = d.currency || F.cur;
  const pend = (dels || []).filter(x => x.status === 'pending').length;
  const earned = d.earned ?? (dels || []).filter(x => x.status === 'verified').reduce((n, x) => n + (x.amount || 0), 0);
  const cap = d.cap ?? F.cap;
  const job = (o as { job?: number | null }).job || 0;   // the budget held for this creator when they were taken on
  return (
    <div className="flex flex-col gap-6">
      <button onClick={() => go('offer/' + o.id)} className="flex items-center gap-3 rounded-2xl text-left transition hover:opacity-80"><ProductArt p={p} fit={0.55} className="h-14 w-14 shrink-0 rounded-2xl" /><div className="min-w-0 flex-1"><div className="line-clamp-2 font-semibold leading-5">{o.title}</div><div className="mt-1 text-caption text-ink-soft">{T.name} · {T.reward(d.terms, cur)}</div></div><Ic.Chev width="18" height="18" className="text-ink-faint" /></button>
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-[20px] border border-cream-200 bg-paper p-4"><div className="text-caption text-ink-soft">{seller ? 'Paid out' : 'Earned'}</div><div className="tnum mt-1 font-display text-[26px] leading-none">{money(earned, cur)}</div></div>
        <div className="rounded-[20px] border border-cream-200 bg-paper p-4"><div className="text-caption text-ink-soft">{o.type === 'open' ? 'Paid by' : job ? 'Left in this job' : 'Budget left'}</div><div className="tnum mt-1 font-display text-[26px] leading-none">{o.type === 'open' ? programName(String(d.terms.program || '')) : job ? money(Math.max(0, job - earned), cur) : left == null ? 'Open' : money(left, cur)}</div></div>
      </div>
      <Tabs value={tab} onChange={setTab} items={[['dels', 'Proof', seller ? pend : 0], ['overview', 'Overview'], ['terms', 'Terms']]} />
      {tab === 'overview' && <Rows rows={[['Status', <Status key="s" s={d.status} />], ['Reward', T.reward(d.terms, cur) + ' ' + T.sub(d.terms, cur).split(' · ')[0]], ['Max you can earn', cap ? money(cap, cur) : 'No limit'], cap ? ['Progress', <span key="p" className="inline-block w-24"><Bar pct={earned / cap * 100} /></span>] : null, ['Started', d.since]]} />}
      {tab === 'overview' && seller && <RateCard d={d} />}
      {tab === 'dels' && (<div className="flex flex-col gap-4">
        <WhatCounts type={o.type} seller={seller} />
        <TrackBox d={d} cur={cur} seller={seller} />
        {!seller && d.status === 'active' && o.type !== 'open' && <ReportBox d={d} />}
        {o.type === 'open' ? null : !dels ? <Spinner /> : dels.length === 0 ? <Empty icon={<Ic.Box />} title="Nothing yet" text={seller ? 'Posts, screenshots and videos the creator sends show up here for you to check.' : 'Send your first post above.'} /> :
          <ul className="flex flex-col gap-3">{dels.map((x) => <Evidence key={x.id} x={x} cur={cur} seller={seller} onOpen={() => setVid(x)}
            onReview={() => { setVer(x); setAmt(x.autoAmount ? (x.autoAmount / 100).toFixed(2) : o.terms?.fee_cents ? (Number(o.terms.fee_cents) / 100).toFixed(2) : ''); setNote(''); }} />)}</ul>}
        <p className="text-caption text-ink-soft">{o.type === 'open' ? 'Sales and commission live in your ' + programName(String(d.terms.program || '')) + ' affiliate dashboard. Gorilla Squad counts the clicks on your link.' : PAY[o.type] === 'fixed' ? (seller ? 'If you do nothing, each one is paid 24 hours after it arrives. Flag anything that is wrong before then.' : 'Each one is paid 24 hours after you send it, unless the seller flags it.')
          : PAY[o.type] === 'performance' ? 'Paid from what the link and the store recorded, out of the money held for this job.' : seller ? 'Nothing is paid until you verify it. Verified amounts come out of the money held for this job.' : 'The seller checks each one before it earns anything.'}</p>
      </div>)}
      {tab === 'terms' && (<div className="flex flex-col gap-4">
        <p className="flex gap-2 rounded-2xl bg-cream-100 p-4 text-small text-ink-soft"><Ic.Shield width="18" height="18" className="shrink-0" />Frozen when the application was accepted. Edits to the offer don't change this deal.</p>
        <Rows rows={Object.entries(d.terms).map(([k, v]) => [fieldLabel(k), fmtTerm(k, v, cur)])} />
        {d.status !== 'ended' && <div className="grid grid-cols-2 gap-2">{seller ? <Button size="sm" tone="secondary" onClick={() => a.pauseDeal(d)}>{d.status === 'paused' ? 'Resume' : 'Pause'} deal</Button> : <span />}<Button size="sm" tone="danger" onClick={() => a.endDeal(d)}>End deal</Button></div>}
      </div>)}
      <Sheet open={!!ver} onClose={() => setVer(null)} title="Check proof" sub={ver ? ver.kind + (ver.social ? ' · @' + ver.social.handle : '') : undefined}
        footer={<><Button size="lg" block disabled={busy} onClick={async () => { if (!ver) return; setBusy(true); if (await a.verify(d, ver, Math.round((+amt || 0) * 100))) setVer(null); setBusy(false); }}>Verify{+amt ? ' · ' + money(Math.round(+amt * 100), cur) : ''}</Button><Button tone="secondary" size="lg" block disabled={busy} onClick={async () => { if (!ver) return; setBusy(true); if (await a.reject(d, ver, note.trim())) setVer(null); setBusy(false); }}>Reject</Button></>}>
        {ver?.media ? (ver.mediaKind === 'image' ? <img src={ver.media} alt="" className="max-h-[50dvh] w-full rounded-2xl object-contain" /> : <Player src={ver.media} />) : ver?.url && <a href={ver.url} target="_blank" rel="noopener" className="flex items-center gap-2 break-all rounded-2xl bg-cream-100 p-4 text-small font-semibold text-army hover:underline"><Ic.Visit width="16" height="16" className="shrink-0" />{ver.url}</a>}
        <Field label="What did it earn?" help={F.budget ? 'Budget left ' + money(left || 0, cur) + (cap ? ' · up to ' + money(cap, cur) + ' per marketer' : '') : 'No budget on this offer, so this is a record only.'}><Input type="number" min="0" step="0.01" pre={(SYM[cur] || '$').trim()} value={amt} onChange={e => setAmt(e.target.value)} placeholder="0.00" /></Field>
        <Field label="Note" aside={<span className="text-caption text-ink-faint">Shown if you reject</span>}><Textarea className="!min-h-[80px]" value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. The post was removed." /></Field>
      </Sheet>
      <Sheet open={!!vid} onClose={() => setVid(null)} title={vid?.kind || 'Proof'} sub={vid?.social ? '@' + vid.social.handle : undefined}>{vid?.mediaKind === 'image' ? <img src={vid.media || ''} alt="" className="max-h-[70dvh] w-full rounded-2xl object-contain" /> : <Player src={vid?.media} />}</Sheet>
    </div>
  );
}

export default function Chats({ id }: { id: string }) {
  const { S, a } = useStore();
  const [info, setInfo] = useState(false);
  const deals = S.deals, d = (deals || []).find(x => x.id === id) || null;
  const wide = typeof window !== 'undefined' && window.matchMedia('(min-width:768px)').matches;
  const sel = d || (wide && deals ? deals[0] : null);
  useEffect(() => { setInfo(false); }, [id]);
  useEffect(() => { if (S.auth !== 'in') return; a.loadDeals(); const t = setInterval(() => a.loadDeals(), 20000); return () => clearInterval(t); }, [S.auth, S.role]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (id && deals && !d) a.loadDeal(id); }, [id, !!deals]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!sel) return; a.loadDeal(sel.id); const t = setInterval(() => a.pollMsgs(sel.id), 5000); return () => clearInterval(t); }, [sel?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (S.auth === 'out') return <div className="grid h-full place-items-center"><Empty icon={<Ic.Chat />} title="Your chats live here" text="Sign in to talk with sellers and marketers you work with." action={<Button onClick={() => a.openSignin()}>Sign in</Button>} /></div>;
  return (
    <div className="grid h-full grid-cols-1 md:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[340px_minmax(0,1fr)_360px]">
      <div className={cx('min-h-0 border-r border-cream-200 bg-cream-50', id ? 'hidden md:block' : 'block')}><List deals={deals} active={sel?.id} /></div>
      {sel ? (<>
        <div className={cx('min-h-0', id ? 'block' : 'hidden md:block')}><Conversation d={sel} onBack={() => go('chats')} onInfo={() => setInfo(true)} /></div>
        <aside className="hidden min-h-0 overflow-y-auto border-l border-cream-200 bg-cream-50 p-6 xl:block"><Panel d={sel} /></aside>
        <Sheet open={info} onClose={() => setInfo(false)} title="Deal details"><Panel d={sel} /></Sheet>
      </>) : <div className={cx('place-items-center', id ? 'grid' : 'hidden md:grid')}>{id ? <Spinner /> : <Empty icon={<Ic.Chat />} title="Pick a chat" text="Your conversations with sellers and marketers live here." />}</div>}
    </div>
  );
}

/* the seller rates the creator on this deal (one rating per deal, can be changed) */
type Rating = { stars: number; note?: string | null };
function RateCard({ d }: { d: Deal }) {
  const { a } = useStore();
  const [r, setR] = useState<Rating | null | undefined>(undefined), [note, setNote] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { api<{ rating: Rating | null }>(`/squad/relationships/${d.id}/rating`).then((x) => { setR(x.rating); setNote(x.rating?.note || ''); }).catch(() => setR(null)); }, [d.id]);
  const save = async (stars: number, n = note) => { setBusy(true); const x = await a.run(() => api<{ rating: Rating }>(`/squad/relationships/${d.id}/rating`, { method: 'PUT', body: { stars, note: n.trim() || undefined } })); setBusy(false); if (x) { setR(x.rating); a.toast('Rating saved'); } };
  if (r === undefined) return null;
  return (
    <div className="rounded-[20px] border border-cream-200 bg-paper p-4">
      <div className="flex items-center justify-between gap-3"><div><div className="font-semibold">Rate {d.marketerName?.split(' ')[0] || 'this creator'}</div><div className="text-caption text-ink-soft">Shown on their profile.</div></div>
        {d.marketerId && <button onClick={() => go('creator/' + d.marketerId)} className="text-small font-semibold text-army hover:underline">Profile</button>}</div>
      <Stars value={r?.stars || 0} size={30} onChange={(n) => !busy && save(n)} className="mt-2 -ml-1" />
      {r && <div className="mt-2 flex gap-2"><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Add a short note (optional)" className="h-10 flex-1 rounded-xl border border-cream-300 bg-cream-50 px-3 text-small outline-none focus:border-ink" />{note !== (r.note || '') && <Button size="sm" disabled={busy} onClick={() => save(r.stars)}>Save</Button>}</div>}
    </div>
  );
}

/* what counts for each kind of listing, said to the creator and to the seller */
const COUNTS: Record<string, [string, string, string]> = {
  traffic: ['Real clicks, counted by the link', 'Share your link. Every real visit counts once a day per person; link previews and robots never count. Paid daily.', 'Each creator shares their own link. Real visits are counted once a day per person and paid daily; previews and robots never count.'],
  sales: ['Sales through the link', 'Share your link. Sales through it are recorded by the store, or by the seller from their Amazon report, and paid once refunds are unlikely.', 'Each creator shares their own link. Connect Gumroad and every sale through it is recorded; for Amazon, add orders from your report.'],
  newsletter: ['Sign-ups', 'Share the sign-up link, then send the post and how many joined.', 'They share the sign-up link, then send the post and how many joined. You check it.'],
  story: ['A story, fixed price', 'Post it, keep it up 24 hours, and send a screenshot. It is paid automatically 24 hours after you send it, unless the seller flags it.', 'They send a screenshot when it goes up. It is paid automatically 24 hours later unless you flag it, so check it in time.'],
  post: ['A post, fixed price', 'Post your recommendation and send the link. It is paid automatically 24 hours after you send it, unless the seller flags it.', 'They send the link when it goes up. It is paid automatically 24 hours later unless you flag it.'],
  review: ['A review, fixed price', 'Post your honest review and send the link or the video. It is paid 24 hours after you send it, unless the seller flags it.', 'They send the link or the video. It is paid automatically 24 hours later unless you flag it.'],
  attention: ['Posts', 'Post about it, then send the link.', 'They post about it and send the link. You check it.'], commission: ['Orders', 'Share your link, then send how many orders came from it.', 'They send how many orders came from their link. You check it.'],
  introduction: ['An introduction', 'Introduce a buyer, then send who and when.', 'They send who they introduced and when. You check it.'],
  open: ['A sale on the program', 'Add your own affiliate link below, then share your Gorilla Squad link. The program records the sale and pays you directly.', 'The program records each sale and pays the creator directly. Nothing is paid through Gorilla Squad.'],
};
function WhatCounts({ type, seller }: { type: string; seller: boolean }) {
  const [h, mine, theirs] = COUNTS[type] || COUNTS.traffic!;
  return <div className="rounded-2xl bg-sage p-4"><div className="text-[11px] font-bold uppercase tracking-[1.5px] text-army">What counts: {h}</div><p className="mt-1 text-small text-ink">{seller ? theirs : mine}</p></div>;
}
const until = (t: number) => { const m = Math.max(0, Math.round((t - Date.now()) / 60000)); return m < 1 ? 'any minute' : m < 60 ? 'in ' + m + ' min' : 'in ' + Math.round(m / 60) + 'h'; };

/* the deal's own record: the creator's link and what it counted, or the fixed-price timer */
function TrackBox({ d, cur, seller }: { d: Deal; cur: string; seller: boolean }) {
  const { a } = useStore();
  const [t, setT] = useState<Tracking | null>(null), [edit, setEdit] = useState(false), [dest, setDest] = useState(''), [sale, setSale] = useState(false), [n, setN] = useState(0);
  const [orders, setOrders] = useState(''), [amount, setAmount] = useState(''), [period, setPeriod] = useState('');
  useEffect(() => { let on = true; const load = () => a.loadTracking(d.id).then(x => { if (on && x) { setT(x); void a.loadDels(d.id).catch(() => {}); } }); void load(); const i = setInterval(load, 20000); return () => { on = false; clearInterval(i); }; }, [d.id, n]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!t) return null;
  const copy = async () => { try { await navigator.clipboard.writeText(t.link.url); a.toast('Link copied'); } catch { a.toast(t.link.url); } };
  if (t.pay === 'fixed') return (
    <div className="flex items-center gap-3 rounded-[20px] border border-cream-200 bg-paper p-4">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-cream-100 text-army"><Ic.Clock width="20" height="20" /></span>
      <div className="min-w-0 flex-1 text-small"><div className="font-semibold">{t.due.n ? `${t.due.n} on the 24-hour timer` : 'Nothing on the timer'}</div>
        <div className="text-ink-soft">{t.due.n && t.due.next ? 'The next one is paid ' + until(t.due.next) + (seller ? ' unless you flag it.' : '.') : seller ? 'Proof is paid 24 hours after it arrives, unless you flag it.' : 'Send proof when it goes up. It is paid 24 hours later.'}</div></div>
    </div>
  );
  if (t.pay !== 'performance' && t.pay !== 'external') return null;
  const isSales = t.type === 'sales', open = t.pay === 'external', program = String(t.terms.program || ''), canSet = seller || (open && t.side === 'marketer');
  const tiles: [ReactNode, string][] = isSales
    ? [[t.sales.orders, 'sales recorded'], [t.sales.waiting, 'waiting to clear'], [t.sales.refunded + t.sales.flagged, 'refunded or held']]
    : [[t.clicks.real, 'real clicks'], [t.clicks.today, 'in the last day'], [t.clicks.bots, 'robots ignored']];
  return (
    <div className="flex flex-col gap-3 rounded-[20px] border border-cream-200 bg-paper p-4">
      <div className="flex items-center justify-between gap-2"><span className="text-[11px] font-bold uppercase tracking-[1.5px] text-ink-faint">{seller ? 'Their link' : 'Your link'}</span>{t.link.is_blocked && <Status s="paused" />}</div>
      <button onClick={copy} className="flex h-12 items-center gap-2 rounded-xl border border-cream-300 bg-cream-50 px-3 text-left"><Ic.Visit width="16" height="16" className="shrink-0 text-army" /><span className="min-w-0 flex-1 [overflow-wrap:anywhere] font-mono text-[13px]">{t.link.url.replace(/^https?:\/\//, '')}</span><span className="text-caption font-bold text-army">Copy</span></button>
      {open && !t.link.destination && t.side === 'marketer' ? <div className="rounded-xl bg-[#ffd59a]/10 p-3 text-small text-[#ffd59a]">Your link sends people to the product without your affiliate code, so the sale would not be yours. <button className="font-semibold underline" onClick={() => { setDest(''); setEdit(true); }}>Add your {programName(program)} affiliate link</button>{programJoin(program) && <> · <a className="font-semibold underline" href={programJoin(program)} target="_blank" rel="noopener">How to get it</a></>}</div>
        : <div className="text-caption text-ink-soft">Sends people to <span className="break-all text-ink">{(t.link.destination || t.link.default_destination || 'the offer page').replace(/^https?:\/\//, '')}</span>{canSet && <> · <button className="font-semibold text-army" onClick={() => { setDest(t.link.destination || ''); setEdit(true); }}>Change</button></>}</div>}
      <dl className="grid grid-cols-3 gap-2">{tiles.map(([v, l]) => <div key={l} className="rounded-xl bg-cream-100 p-3"><dd className="tnum font-display text-[24px] leading-none">{v}</dd><dt className="mt-1 text-[11px] leading-tight text-ink-soft">{l}</dt></div>)}</dl>
      {isSales && t.sales.recent.length > 0 && <ul className="flex flex-col gap-1 text-caption">{t.sales.recent.slice(0, 4).map(x => <li key={x.id} className="flex items-center justify-between gap-2"><span className="text-ink-soft">{x.source === 'gumroad' ? 'Gumroad' : 'Amazon report'} · {ago(x.created_at)}{x.orders > 1 ? ' · ' + x.orders + ' orders' : ''}</span>
        <span className={x.is_refunded || x.is_flagged ? 'text-[#ff8a8a]' : x.settled_delivery_id ? 'text-army' : 'text-[#ffd59a]'}>{x.is_refunded ? 'Refunded' : x.is_flagged ? 'Held: ' + (x.flag_reason || 'flagged') : x.settled_delivery_id ? 'Paid' : 'Clearing'} · {money(x.amount_cents, x.currency)}</span></li>)}</ul>}
      {seller && isSales && <Button size="sm" tone="secondary" onClick={() => setSale(true)}>Add orders from your Amazon report</Button>}
      <Sheet open={edit} onClose={() => setEdit(false)} title={open ? 'Your ' + programName(program) + ' affiliate link' : 'Where the link goes'} sub={open ? 'Copy your own affiliate link for this product from your ' + programName(program) + ' affiliate dashboard and paste it here.' : "For Amazon, paste the Attribution link you made for this creator. Leave it empty to use the product's own link."}
        footer={<Button size="lg" block onClick={async () => { if (await a.setDestination(d.id, dest.trim())) { setEdit(false); setN(n + 1); } }}>Save</Button>}>
        <Field label={open ? 'Your affiliate link' : 'Send people to'}><Input placeholder={open ? 'https://' : t.link.default_destination || 'https://'} value={dest} onChange={e => setDest(e.target.value)} /></Field>
      </Sheet>
      <Sheet open={sale} onClose={() => setSale(false)} title="Add Amazon orders" sub="From your Amazon Attribution report, for this creator's link only."
        footer={<Button size="lg" block disabled={!(+orders >= 1)} onClick={async () => { if (await a.reportSales(d.id, Math.round(+orders), Math.round((+amount || 0) * 100), period.trim())) { setSale(false); setOrders(''); setAmount(''); setPeriod(''); setN(n + 1); } }}>Add orders</Button>}>
        <Field label="Orders"><Input type="number" min="1" value={orders} onChange={e => setOrders(e.target.value)} /></Field>
        <Field label="Sales value" help="Used for a commission. Leave empty for a fixed amount per sale."><Input type="number" min="0" step="0.01" pre={SYM[cur]?.trim()} value={amount} onChange={e => setAmount(e.target.value)} /></Field>
        <Field label="Report period" aside={<span className="text-caption text-ink-faint">Optional</span>}><Input placeholder="e.g. 1–7 December" value={period} onChange={e => setPeriod(e.target.value)} /></Field>
      </Sheet>
    </div>
  );
}

/* one piece of proof: the screenshot, the video or the link, the account it went out on, and where it stands */
function Evidence({ x, cur, seller, onOpen, onReview }: { x: Delivery; cur: string; seller: boolean; onOpen: () => void; onReview: () => void }) {
  const host = x.url ? x.url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0] : '';
  return (
    <li className="flex gap-3 rounded-[20px] border border-cream-200 bg-paper p-3">
      {x.tracked ? <span className="grid h-[88px] w-[66px] shrink-0 place-items-center rounded-xl bg-sage text-army"><Ic.Visit width="24" height="24" /></span>
        : x.mediaKind === 'image' ? <button onClick={onOpen} className="h-[88px] w-[66px] shrink-0 overflow-hidden rounded-xl bg-cream-100"><img src={x.media || ''} alt="Screenshot" className="h-full w-full object-cover" /></button>
        : x.mediaKind === 'video' ? <button onClick={onOpen} className="relative h-[88px] w-[66px] shrink-0 overflow-hidden rounded-xl bg-black"><video src={x.media || ''} muted playsInline preload="metadata" className="h-full w-full object-cover opacity-80" /><span className="absolute inset-0 grid place-items-center"><span className="grid h-8 w-8 place-items-center rounded-full bg-white/90 text-black"><Ic.Play width="12" height="12" /></span></span></button>
        : <span className="grid h-[88px] w-[66px] shrink-0 place-items-center rounded-xl text-[22px] font-bold text-white" style={{ background: SOC[x.social?.platform || ''] || '#2a2736' }}>{x.social ? platName(x.social.platform)[0] : <Ic.Globe width="22" height="22" />}</span>}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start justify-between gap-2"><span className="text-[14px] font-semibold">{x.kind}</span><Status s={x.status} /></div>
        {x.social && <span className="text-[12px] text-ink-soft">@{x.social.handle}</span>}
        {x.proof && x.proof !== x.url && <span className="mt-1 line-clamp-2 text-[13px]">{x.proof}</span>}
        {x.url && <a href={x.url} target="_blank" rel="noopener" className="mt-1 inline-flex items-center gap-1 [overflow-wrap:anywhere] text-[12px] font-semibold text-army hover:underline"><Ic.Visit width="13" height="13" />{host}</a>}
        {x.status === 'rejected' && x.note && <span className="mt-1 text-[12px] text-[#ff8a8a]">{x.note}</span>}
        {x.status === 'pending' && x.due && <span className="mt-1 inline-flex w-fit items-center gap-1 rounded-md bg-[#ffd59a]/12 px-2 py-0.5 text-[11px] font-semibold text-[#ffd59a]"><Ic.Clock width="12" height="12" />{(x.autoAmount ? money(x.autoAmount, cur) + ' ' : '') + 'pays ' + until(x.due)}{seller ? ' unless flagged' : ''}</span>}
        {x.status === 'pending' && !x.due && x.note && x.note.startsWith('Not paid automatically') && <span className="mt-1 text-[12px] text-[#ffd59a]">{x.note}</span>}
        <div className="mt-auto flex items-center justify-between gap-2 pt-1.5">
          <span className="text-[11px] text-ink-faint">{ago(x.at)}</span>
          {x.amount ? <span className="tnum font-display text-[20px] leading-none text-army">+{money(x.amount, cur)}</span> : seller && x.status === 'pending' ? <Button size="sm" onClick={onReview}>Check</Button> : null}
        </div>
      </div>
    </li>
  );
}

/* the creator sends proof: a link, a screenshot or a video, from one of their accounts, with a note */
function ReportBox({ d }: { d: Deal }) {
  const { a } = useStore();
  const socials = (a.me?.socials || []).filter(x => !x.is_blocked);
  const [url, setUrl] = useState(''), [note, setNote] = useState(''), [sid, setSid] = useState(socials[0]?.id || ''), [busy, setBusy] = useState(false);
  const shot = useRef<HTMLInputElement>(null), vid = useRef<HTMLInputElement>(null);
  const send = async (file?: File) => {
    if (!file && !/^https?:\/\/\S+\.\S+/.test(url.trim())) return a.toast('Paste the link to your post, or add a screenshot or video');
    if (file && file.size > (file.type.startsWith('video/') ? 30 : 5) * 1048576) return a.toast(file.type.startsWith('video/') ? 'Videos can be up to 30 MB' : 'Screenshots can be up to 5 MB');
    setBusy(true);
    if (await a.report(d, { url: url.trim() || undefined, note: note.trim() || undefined, file, socialId: sid || undefined })) { setUrl(''); setNote(''); }
    setBusy(false);
  };
  const pick = (e: React.ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void send(f); };
  return (
    <div className="flex flex-col gap-3 rounded-[20px] border border-cream-200 bg-paper p-4">
      <div className="text-[15px] font-bold">Send proof</div>
      {socials.length > 1 && <Field label="Posted on"><Select value={sid} onChange={setSid} options={socials.map(x => [x.id, platName(x.platform) + ' · @' + x.handle] as const)} /></Field>}
      <Field label="Link to the post"><Input placeholder="https://" value={url} onChange={e => setUrl(e.target.value)} /></Field>
      <Field label="Note" aside={<span className="text-caption text-ink-faint">Optional</span>}><Input placeholder="e.g. 6 orders came through my link" value={note} onChange={e => setNote(e.target.value)} maxLength={300} /></Field>
      <div className="grid grid-cols-3 gap-2">
        <Button size="sm" disabled={busy} onClick={() => send()}>Send link</Button>
        <Button size="sm" tone="secondary" disabled={busy} onClick={() => shot.current?.click()}><Ic.Image width="15" height="15" />Screenshot</Button>
        <Button size="sm" tone="secondary" disabled={busy} onClick={() => vid.current?.click()}><Ic.Play width="12" height="12" />Video</Button>
      </div>
      <input ref={shot} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={pick} />
      <input ref={vid} type="file" accept="video/mp4,video/quicktime,video/webm" className="sr-only" onChange={pick} />
    </div>
  );
}
