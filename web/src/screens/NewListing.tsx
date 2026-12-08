import type React from 'react';
import { useEffect, useState } from 'react';
import { useStore, prodOf } from '../lib/store';
import { go } from '../lib/router';
import { TYPES, GOALS, NEW_GOALS, SYM, FEE, money, kindOf, PLATFORMS, COUNTRIES, platName } from '../lib/data';
import type { Offer, Product, Terms } from '../lib/types';
import { OfferCard, OfferLines } from './Feed';
import { GoalIcon } from '../ui/goals';
import { Page, PageTitle, Card, Rows, Button, Input, Field, Switch, Segmented, Pills, Ic, ProductArt, Sheet, cx } from '../ui/index';
import { ListCard } from '../ui/ListCard';
import { kindCard, productCard } from '../lib/cards';
import { Stepper, useGate, takeDraft, fileToData, dataToFile } from '../ui/wizard';

// each goal: its reward fields (entered in currency units), suggested amounts and who it suits by default
type GoalKey = 'traffic' | 'sales' | 'newsletter' | 'story' | 'post' | 'review';
const FIXED_GOALS: GoalKey[] = ['story', 'post', 'review'];
const DEF: Record<GoalKey, { terms: Record<string, string>; job: string; platforms: string[]; minf: number; delivery: string | null }> = {
  traffic: { terms: { rate: '0.10', daily_cap: '' }, job: '20', platforms: [], minf: 0, delivery: null },
  sales: { terms: { mode: 'percent', percent: '15', amount: '' }, job: '50', platforms: [], minf: 0, delivery: null },
  newsletter: { terms: { rate: '0.50' }, job: '25', platforms: [], minf: 0, delivery: null },
  story: { terms: { fee: '10' }, job: '10', platforms: ['instagram', 'whatsapp', 'tiktok', 'facebook'], minf: 0, delivery: 'social_post' },
  post: { terms: { fee: '20' }, job: '20', platforms: ['instagram', 'x', 'tiktok', 'facebook', 'linkedin'], minf: 0, delivery: 'social_post' },
  review: { terms: { fee: '50' }, job: '50', platforms: ['youtube', 'tiktok', 'instagram'], minf: 1000, delivery: 'video' },
};
// the listing's title: the seller asking, in plain words, with what it pays ("Help me sell my book for 10%")
const NOUN: Record<string, string> = { ebook: 'book', course: 'course', software: 'app', physical: 'product', newsletter: 'newsletter', playlist: 'playlist', service: 'service', audio: 'music', video: 'video', youtube: 'video', template: 'template', community: 'community' };
const nounOf = (p: Pick<Product, 'kind'>) => NOUN[p.kind || ''] || 'product';
const TITLE: Record<GoalKey, (n: string, t: Terms, cur: string) => string> = {
  traffic: (n, t, c) => 'Send people to my ' + n + (+t.rate_cents ? ' for ' + money(+t.rate_cents, c) + ' a click' : ''),
  sales: (n, t, c) => 'Help me sell my ' + n + (t.percent ? ' for ' + t.percent + '%' : +t.amount_cents ? ' for ' + money(+t.amount_cents, c) + ' a sale' : ''),
  newsletter: (_n, t, c) => 'Grow my newsletter' + (+t.rate_cents ? ' for ' + money(+t.rate_cents, c) + ' a subscriber' : ''),
  story: (n, t, c) => 'Put my ' + n + ' in your story' + (+t.fee_cents ? ' for ' + money(+t.fee_cents, c) : ''),
  post: (n, t, c) => 'Post about my ' + n + (+t.fee_cents ? ' for ' + money(+t.fee_cents, c) : ''),
  review: (n, t, c) => 'Review my ' + n + ' on video' + (+t.fee_cents ? ' for ' + money(+t.fee_cents, c) : ''),
};
const titleOf = (L: Draft, p: Pick<Product, 'kind' | 'name'>) => (L.type ? TITLE[L.type](nounOf(p), termsOf(L), L.cur) : p.name);
const UNIT: Record<GoalKey, string> = { traffic: 'click', sales: 'sale', newsletter: 'subscriber', story: 'story', post: 'post', review: 'video' };
const PROOF: Record<GoalKey, string> = { traffic: 'Counted automatically through their link.', sales: 'Counted through their link. Paid once the order clears.', newsletter: 'Counted through their sign-up link.', story: 'Logged when they send it, paid 24 hours later unless you flag it.', post: 'Logged when they send the link, paid 24 hours later unless you flag it.', review: 'Logged when they send the video, paid 24 hours later unless you flag it.' };
interface Draft { step: number; pid: string | null; type: GoalKey | null; terms: Record<string, string>; budgetOn: boolean; cur: string; budget: string; cap: string; platforms: string[]; minf: number; countries: string[]; verified: boolean; verifiedSocials: boolean; max: number; delivery: string | null; title: string; files: { file: File; url: string }[]; job: string }
const empty = (pid?: string): Draft => ({ step: pid ? 2 : 1, pid: pid || null, type: null, terms: {}, budgetOn: false, cur: 'USD', budget: '', cap: '', platforms: [], minf: 0, countries: [], verified: false, verifiedSocials: false, max: 0, delivery: null, title: '', files: [], job: '' });
const cents = (v: string | number | undefined) => Math.round((Number(v) || 0) * 100);
// the terms the API stores (money in cents)
const termsOf = (L: Draft): Terms => { const t: Record<string, string> = { ...(L.type ? DEF[L.type].terms : {}), ...L.terms };
  if (L.type === 'traffic') return { rate_cents: cents(t.rate), ...(+t.daily_cap ? { daily_cap: Math.round(+t.daily_cap) } : {}) };
  if (L.type === 'sales') return t.mode === 'fixed' ? { amount_cents: cents(t.amount) } : { percent: +t.percent };
  if (L.type === 'newsletter') return { rate_cents: cents(t.rate) };
  // a fixed fee, stepping up with the creator's audience: tier1/tier1f, tier2/tier2f
  const tiers = [1, 2, 3].map((i): [number, number] => [Math.round(+t['tier' + i] || 0), cents(t['tier' + i + 'f'])]).filter(([f, c]) => f > 0 && c > 0);
  return { fee_cents: cents(t.fee), ...(tiers.length ? { tiers } : {}) }; };
const unitCents = (t: Terms) => +( t.rate_cents || t.amount_cents || t.fee_cents || 0);

export default function NewListing({ pid }: { pid?: string }) {
  const { S, a } = useStore(), gate = useGate();
  const [L, setL] = useState<Draft>(() => empty(pid)), [busy, setBusy] = useState(false), [prev, setPrev] = useState(false);
  const set = (x: Partial<Draft>) => setL(q => ({ ...q, ...x }));
  useEffect(() => { if (S.auth === 'in' && a.hasSeller && !S.myProductIds) a.loadSeller(); }, [S.auth, a.hasSeller]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (pid && !prodOf(S, pid)?.full) a.loadProduct(pid); }, [pid]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const d = takeDraft(); if (!d?.L) return; const { fileData, ...rest } = d.L as Partial<Draft> & { fileData?: string[] }; setL({ ...empty(pid), ...rest, files: [] });
    if (fileData?.length) Promise.all(fileData.map((x) => dataToFile(x))).then(fs => setL(q => ({ ...q, files: fs.filter(Boolean).map(f => ({ file: f, url: URL.createObjectURL(f) })) })));
    a.toast('Welcome back. Your listing is still here.'); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const p = L.pid ? prodOf(S, L.pid) : null, products = (S.myProductIds || []).map(id => prodOf(S, id)).filter((x): x is Product => !!x);
  const steps = pid ? ['Goal', 'Reward', 'Creators', 'Brief', 'Review'] : ['Product', 'Goal', 'Reward', 'Creators', 'Brief', 'Review'];
  const st = L.step, idx = pid ? st - 1 : st, T = L.type ? TYPES[L.type] : null, t = L.type ? termsOf(L) : null;
    // a sale of a product we sell ourselves pays the commission out of the sale: nothing is held from the seller
    const paidBySale = L.type === 'sales' && !!p?.hosted;
    const job = cents(L.job || (L.type ? DEF[L.type].job : 0)), jobFee = Math.round(job * FEE / 10000), wal = S.wallet?.balance?.[L.cur] ?? null;
  // what going live costs: a free listing if there's one left, else the flat price in this currency from the wallet
  const allow = S.me?.listing, freeLeft = allow?.free_left ?? 0, price = allow?.prices?.[L.cur] ?? allow?.prices?.USD ?? 0, priceCur = allow?.prices?.[L.cur] != null ? L.cur : 'USD';
  const costRow: [string, React.ReactNode] = ['To publish', freeLeft > 0 ? <b key="c" className="text-army">Free · {freeLeft === 1 ? 'your free listing' : freeLeft + ' free listings left'}</b> : <b key="c">{money(price, priceCur)} from your wallet</b>];
  useEffect(() => { if (S.auth === 'in') a.loadWallet(); }, [S.auth]); // eslint-disable-line react-hooks/exhaustive-deps
  const tv = (k: string): string => (L.terms[k] ?? (L.type ? DEF[L.type].terms[k] : undefined) ?? '');
  const setT = (k: string, v: string) => set({ terms: { ...L.terms, [k]: v } });
  const thumb = p?.img;
  const goal = GOALS.find(g => g[0] === L.type);
  const pickGoal = (k: GoalKey) => set({ type: k, terms: {}, job: '', platforms: DEF[k].platforms, minf: DEF[k].minf, delivery: DEF[k].delivery, step: 3 });
  const addFiles = (e: React.ChangeEvent<HTMLInputElement>) => { const fs = [...(e.target.files || [])]; e.target.value = '';
    const ok = fs.filter(f => /^(image|video)\//.test(f.type) && f.size <= (f.type.startsWith('video/') ? 50 : 5) * 1048576);
    if (ok.length < fs.length) a.toast('Images up to 5 MB, videos up to 50 MB');
    set({ files: [...L.files, ...ok.map(f => ({ file: f, url: URL.createObjectURL(f) }))].slice(0, 6) }); };

  const valid = () => {
    if (st === 1) return !L.pid && 'Pick a product, or add a new one';
    if (st === 2) return !L.type && 'Pick what you want creators to do';
    if (st === 3) {
      if (L.type === 'sales' && tv('mode') === 'percent' && !(+tv('percent') >= 1 && +tv('percent') <= 90)) return 'Commission is between 1% and 90%';
      if (L.type === 'sales' && tv('mode') === 'fixed' && !(+tv('amount') >= 0.01)) return 'Enter what each sale pays';
      if (L.type === 'traffic' || L.type === 'newsletter' && !(+tv('rate') >= 0.01)) return 'The rate must be at least ' + SYM[L.cur].trim() + '0.01';
      if (L.type && FIXED_GOALS.includes(L.type) && !(+tv('fee') >= 1)) return 'The fee must be at least ' + SYM[L.cur].trim() + '1';
      if (!paidBySale && !(job >= 100)) return 'The budget per creator is at least ' + SYM[L.cur].trim() + '1';
    }
    if (st === 5 && L.title.trim() && L.title.trim().length < 3) return 'The name needs at least 3 characters';
    return null;
  };
  const publish = async () => { if (!p || !L.type || !t) return; setBusy(true); const id = await a.addOffer({ ...L, type: L.type, title: L.title.trim() || titleOf(L, p), terms: t, budget: null, cap: null, job: paidBySale ? null : job }, p); setBusy(false); if (id && id !== 'draft') go('offer/' + id); };
  const next = () => {
    const err = valid(); if (err) return a.toast(err);
    if (st < 6) return set({ step: st + 1 });
    if (busy) return;
    if (gate('seller', publish, async () => ({ L: { ...L, files: [], fileData: (await Promise.all(L.files.filter(f => f.file.size < 2 * 1048576).map(f => fileToData(f.file)))).filter(Boolean) } }))) publish();
  };
  const back = () => st > (pid ? 2 : 1) ? set({ step: st - 1 }) : go('plus');
  const titles = ({ 1: ['Which product is this listing for?', 'A listing is one ask for one product. You can make several per product.'], 2: ['What do you want the community to do for you?', 'One goal per listing. Make another listing for a different goal.'], 3: ['How do you want to reward them?', 'What a result earns, and the budget each creator gets.'], 4: ['What kind of creator?', 'Leave it open to get more applicants. You still accept each one.'], 5: ['Your offer', 'This is what creators see first. Attach anything that helps.'], 6: ['Review and publish', 'It goes live right away. Money is only held when you take someone on.'] } as Record<number, [string, string]>)[st]!;
  const label = st === 6 ? (busy ? 'Publishing…' : 'Publish listing') : 'Continue';

  return (
    <Page crumb="Create" onBack={back} sub={<Stepper steps={steps} st={idx} />} barDesktop
      bar={<><Button tone="secondary" onClick={back}>Back</Button>{st > 1 && st < 6 && <Button tone="ghost" className="lg:hidden" onClick={() => setPrev(true)}>Preview</Button>}<span className="flex-1" /><Button disabled={busy} onClick={next}>{label}</Button></>}>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-6">
          {p && st > 1 && <button onClick={() => !pid && set({ step: 1 })} className="flex items-center gap-3 self-start rounded-full bg-paper py-1.5 pl-1.5 pr-4"><ProductArt p={p} fit={0.55} className="h-8 w-8 rounded-full" /><span className="text-small font-semibold">{p.name}</span>{!pid && <span className="text-caption text-ink-faint">Change</span>}</button>}
          <PageTitle h={titles[0]} p={titles[1]} className="!mb-0" />
          {st === 1 && (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              <button onClick={() => go('plus')} className="group flex min-w-0 flex-col gap-2 text-left"><span className="overflow-hidden rounded-2xl border border-cream-200 transition group-hover:border-ink-soft"><ListCard data={kindCard('other')} slide={{ type: 'intro' }} label="New product" /></span><span className="text-[14px] font-semibold">New product</span></button>
              {products.map(x => <button key={x.id} onClick={() => set({ pid: x.id, step: 2 })} aria-pressed={L.pid === x.id} className="group flex min-w-0 flex-col gap-2 text-left"><span className={cx('overflow-hidden rounded-2xl border border-cream-200 transition group-hover:border-ink-soft', L.pid === x.id && 'ring-2 ring-army ring-offset-2 ring-offset-cream-50')}><ListCard data={productCard(x, a.me?.company)} slide={{ type: 'intro' }} label={x.name} /></span><span className="min-w-0"><span className="block [overflow-wrap:anywhere] text-[14px] font-semibold">{x.name}</span><span className="block text-[12px] text-ink-soft">{kindOf(x.kind)[1]}</span></span></button>)}
            </div>)}
          {st === 2 && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{NEW_GOALS.map(([k, h, d]) => { const on = L.type === k; return (
              <button key={k} onClick={() => pickGoal(k as GoalKey)} aria-pressed={on} className={cx('flex aspect-square flex-col items-center justify-center gap-3 rounded-[20px] border bg-paper p-4 text-center transition', on ? 'border-army ring-1 ring-army' : 'border-cream-200 hover:border-cream-300')}>
                <GoalIcon k={k} className="h-16 w-16 sm:h-20 sm:w-20" />
                <span><span className="block font-semibold leading-tight">{h}</span><span className="mt-1 hidden text-caption text-ink-soft sm:block">{d}</span></span>
              </button>); })}</div>)}
          {st === 3 && T && L.type && t && (<>
            <Card><Field label="Pay creators in"><Segmented value={L.cur} onChange={(v) => set({ cur: v })} items={[['NGN', '₦ Naira'], ['USD', '$ Dollars']]} /></Field></Card>
            <Card title={goal?.[1]} sub={'You pay for: ' + (goal?.[3] || '').toLowerCase() + '. ' + (L.type ? PROOF[L.type] : '')}>
              {L.type === 'traffic' && <div className="grid gap-5 sm:grid-cols-2"><Field label="Per click"><Input type="number" min="0.01" step="0.01" pre={SYM[L.cur].trim()} value={tv('rate')} onChange={e => setT('rate', e.target.value)} /></Field><Field label="Daily limit per creator" aside={<span className="text-caption text-ink-faint">Optional</span>}><Input type="number" min="1" suf="clicks" placeholder="No limit" value={tv('daily_cap')} onChange={e => setT('daily_cap', e.target.value)} /></Field></div>}
              {L.type === 'sales' && <div className="flex flex-col gap-5"><Segmented value={tv('mode')} onChange={v => setT('mode', v)} items={[['percent', '% of each order'], ['fixed', 'Fixed per sale']]} />
                {tv('mode') === 'percent' ? <Field label="Commission" help="Of each order a creator brings."><Input type="number" min="1" max="90" suf="%" value={tv('percent')} onChange={e => setT('percent', e.target.value)} /></Field>
                  : <Field label="Per sale"><Input type="number" min="0.01" step="0.01" pre={SYM[L.cur].trim()} placeholder="5.00" value={tv('amount')} onChange={e => setT('amount', e.target.value)} /></Field>}</div>}
              {L.type === 'newsletter' && <Field label="Per subscriber"><Input type="number" min="0.01" step="0.01" pre={SYM[L.cur].trim()} value={tv('rate')} onChange={e => setT('rate', e.target.value)} /></Field>}
              {FIXED_GOALS.includes(L.type) && <div className="flex flex-col gap-4">
                <Field label={{ story: 'Per story', post: 'Per post', review: 'Per video' }[L.type as 'story']}><Input type="number" min="1" step="1" pre={SYM[L.cur].trim()} value={tv('fee')} onChange={e => setT('fee', e.target.value)} /></Field>
                <div className="rounded-2xl bg-cream-100 p-4">
                  <div className="text-[13px] font-semibold">Pay more for bigger audiences <span className="font-normal text-ink-faint">· optional</span></div>
                  <p className="mt-0.5 text-caption text-ink-soft">Uses the followers on the account they post from. Verified counts first.</p>
                  {[1, 2, 3].map(i => <div key={i} className="mt-3 grid grid-cols-2 gap-2"><Input type="number" min="1" suf="followers" placeholder={['10000', '50000', '200000'][i - 1]} value={tv('tier' + i)} onChange={e => setT('tier' + i, e.target.value)} /><Input type="number" min="1" pre={SYM[L.cur].trim()} placeholder="Fee" value={tv('tier' + i + 'f')} onChange={e => setT('tier' + i + 'f', e.target.value)} /></div>)}
                </div>
                <p className="flex gap-2 text-small text-ink-soft"><Ic.Clock width="16" height="16" className="mt-0.5 shrink-0 text-army" />Fixed price. Each one is logged the moment it's sent and paid 24 hours later, unless you flag it.</p>
              </div>}
              {(L.type === 'traffic' || L.type === 'sales') && <p className="mt-4 flex gap-2 text-small text-ink-soft"><Ic.Visit width="16" height="16" className="mt-0.5 shrink-0 text-army" />{L.type === 'traffic' ? 'Tracked. Each creator gets their own link; we count real, unique clicks and pay them daily.' : 'Tracked. Each creator gets their own link, and every sale through it is counted.'}</p>}
            </Card>
            {!paidBySale && <Card title="Budget per creator" sub="Held from your wallet when you take someone on. Paid to them when the job is done, or returned if it's cancelled.">
              <Field label="Each creator gets up to"><Input type="number" min="1" step="1" pre={SYM[L.cur].trim()} value={L.job || DEF[L.type].job} onChange={e => set({ job: e.target.value })} /></Field>
              {job > 0 && <div className="mt-4 rounded-2xl bg-cream-100 p-4"><Rows rows={[['Budget per creator', money(job, L.cur)], ...(jobFee ? [['Fee (' + FEE / 100 + '%)', money(jobFee, L.cur)] as [string, string]] : []), ['Held per creator', <b key="h">{money(job + jobFee, L.cur)}</b>]]} />
                {unitCents(t) > 0 && !t.percent && <p className="mt-3 text-small text-army">That's about {Math.max(1, Math.floor(job / unitCents(t))).toLocaleString()} {UNIT[L.type] === 'story' ? (Math.floor(job / unitCents(t)) === 1 ? 'story' : 'stories') : UNIT[L.type] + (Math.floor(job / unitCents(t)) === 1 ? '' : 's')} per creator.</p>}
                {wal != null && <p className={cx('mt-2 text-small', wal >= job + jobFee ? 'text-ink-soft' : 'text-[#ffd59a]')}>Your wallet: {money(wal, L.cur)}{wal >= job + jobFee ? ' · enough for ' + Math.floor(wal / (job + jobFee)) + ' creator' + (Math.floor(wal / (job + jobFee)) === 1 ? '' : 's') : ' · top up before you accept anyone'}</p>}
              </div>}
            </Card>}
          </>)}
          {st === 4 && (
            <Card><div className="flex flex-col gap-6">
              <Field label="Where should they post?" help={L.delivery ? 'Suggested for this goal. Leave all off to accept any platform.' : 'Leave all off to accept any platform.'}><Pills multi value={L.platforms} onChange={c => set({ platforms: L.platforms.includes(c) ? L.platforms.filter(x => x !== c) : [...L.platforms, c] })} items={PLATFORMS} /></Field>
              <Field label="Audience size"><Pills value={String(L.minf)} onChange={v => set({ minf: +v })} items={[['0', 'Any size'], ['1000', '1k+'], ['10000', '10k+'], ['50000', '50k+'], ['100000', '100k+']]} /></Field>
              <Field label="Where they're based" help="Leave all off to accept creators anywhere."><Pills multi value={L.countries} onChange={c => set({ countries: L.countries.includes(c) ? L.countries.filter(x => x !== c) : [...L.countries, c] })} items={COUNTRIES} /></Field>
              <Field label="How many creators"><Pills value={String(L.max)} onChange={v => set({ max: +v })} items={[['0', 'No limit'], ['5', '5'], ['10', '10'], ['25', '25'], ['50', '50']]} /></Field>
              <div className="h-px bg-cream-200" />
              <Switch on={L.verifiedSocials} onChange={v => set({ verifiedSocials: v })} label="Verified accounts only" sub="Follower counts are checked by us, not just claimed." />
              <Switch on={L.verified} onChange={v => set({ verified: v })} label="Verified creators only" sub="The creator's identity has been checked." />
            </div></Card>)}
          {st === 5 && p && L.type && (<>
            <Card><Field label="Your offer" help={L.title ? undefined : 'Creators see this first. Leave it as it is, or say it your way.'}><Input value={L.title || titleOf(L, p)} maxLength={120} onChange={e => set({ title: e.target.value === titleOf(L, p) ? '' : e.target.value })} /></Field></Card>
            <Card title="Attachments" sub="Optional. Photos, clips or anything creators should see. Up to 6.">
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                {L.files.map((f, i) => (
                  <div key={f.url} className="relative aspect-[4/3] overflow-hidden rounded-xl bg-cream-100">
                    {f.file.type.startsWith('video/') ? <video src={f.url} muted playsInline className="h-full w-full object-cover" /> : <img src={f.url} alt="" className="h-full w-full object-cover" />}
                    <button aria-label="Remove" onClick={() => set({ files: L.files.filter((_, j) => j !== i) })} className="absolute right-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full bg-black/55 text-white"><Ic.X width="14" height="14" /></button>
                  </div>))}
                {L.files.length < 6 && <label className="grid aspect-[4/3] cursor-pointer place-items-center rounded-xl border-2 border-dashed border-cream-300 text-center text-caption font-semibold text-ink-soft hover:border-army/40"><span className="flex flex-col items-center gap-1"><Ic.Up width="18" height="18" />Add</span><input type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/quicktime,video/webm" className="sr-only" onChange={addFiles} /></label>}
              </div>
            </Card>
          </>)}
          {st === 6 && p && L.type && T && t && (<>
            <div className="lg:hidden"><FeedPreview L={L} p={p} thumb={thumb} /></div>
            <Card title="What you're asking" action={<button className="text-small font-semibold text-army hover:underline" onClick={() => set({ step: 2 })}>Edit</button>}><Rows rows={[['Product', p.name], ['Goal', goal?.[1]], ['Reward', T.reward(t, L.cur) + ' ' + T.sub(t, L.cur)], ['Your offer', L.title.trim() || titleOf(L, p)], L.files.length > 0 && ['Attachments', L.files.length + ' file' + (L.files.length > 1 ? 's' : '')]]} /></Card>
            <Card title="Who can apply" action={<button className="text-small font-semibold text-army hover:underline" onClick={() => set({ step: 4 })}>Edit</button>}><Rows rows={[['Platforms', L.platforms.length ? L.platforms.map(platName).join(', ') : 'Any'], ['Audience', L.minf ? L.minf.toLocaleString() + '+ followers' : 'Any size'], ['Based in', L.countries.length ? L.countries.join(', ') : 'Anywhere'], ['How many', L.max ? 'Up to ' + L.max : 'No limit'], ['Verified', [L.verifiedSocials && 'Accounts', L.verified && 'Creators'].filter(Boolean).join(' and ') || 'Not required']]} /></Card>
            {paidBySale ? <Card title="Payment"><p className="text-small text-ink-soft">Nothing is held from you. When a buyer pays through a creator's link, their commission comes out of that sale.</p></Card> : <Card title="Payment" action={<button className="text-small font-semibold text-army hover:underline" onClick={() => set({ step: 3 })}>Edit</button>}><Rows rows={[costRow, ['Budget per creator', money(job, L.cur)], ...(jobFee ? [['Fee (' + FEE / 100 + '%)', money(jobFee, L.cur)] as [string, string]] : []), ['Held when you accept someone', <b key="h">{money(job + jobFee, L.cur)}</b>], wal != null && ['Your wallet', money(wal, L.cur)]]} />{wal != null && wal < job + jobFee && <button onClick={() => { try { sessionStorage.setItem('gs_wallet_for', JSON.stringify({ offer: '', title: L.title || 'your listing', back: 'plus', need: job + jobFee, cur: L.cur })); } catch { /* */ } go('topup'); }} className="mt-3 text-small font-semibold text-army hover:underline">Top up your wallet</button>}</Card>}
          </>)}
        </div>
        <aside className="hidden lg:block"><div className="sticky top-0">{p && st > 1 ? <FeedPreview L={L} p={p} thumb={thumb} /> : null}</div></aside>
      </div>
      <Sheet open={prev} onClose={() => setPrev(false)} title="Feed preview">{p && <FeedPreview L={L} p={p} thumb={thumb} />}</Sheet>
    </Page>
  );
}

// how the listing will look in the feed: the real feed card
function FeedPreview({ L, p, thumb }: { L: Draft; p: Product; thumb?: string | null }) {
  const { a } = useStore();
  const o = { id: 'preview', pid: p.id, type: L.type || 'traffic', terms: L.type ? termsOf(L) : {}, title: L.title || titleOf(L, p), co: a.me?.company || p.name, cover: thumb || null,
    fin: { cur: L.cur, budget: null, cap: null, funded: false, spent: 0, fee: 0, due: 0, bps: 0 } } as unknown as Offer;
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[11px] font-bold uppercase tracking-[1.5px] text-ink-faint">Feed preview</span>
      <OfferCard o={o} p={p} className="w-full" />
      <OfferLines o={o} p={p} />
    </div>
  );
}
