import { useEffect, useState } from 'react';
import { useStore, offerOf, prodOf, elig } from '../lib/store';
import { go, back } from '../lib/router';
import { TYPES, money, FEE, GOALS, kindOf, platName, programName, programJoin } from '../lib/data';
import type { Product, Terms } from '../lib/types';
import { factsOf } from '../ui/wizard';
import { Page, Card, Rows, Button, IconButton, Status, Chip, Ic, Avatar, Sheet, Verified, Empty, ProductArt } from '../ui/index';
import { Steps, Player } from '../ui/parts';
import { CardPlayer } from '../ui/ListCard';
import { offerCard } from '../lib/cards';

const HOW: Record<string, [string, string][]> = {
  post: [['Apply', 'Say which account you will post on.'], ['Post it', 'Recommend it in your own words and send the link.'], ['Get paid', 'Paid 24 hours after you send it, unless the seller flags it.']],
  commission: [['Apply', 'Send a short note. The seller reviews it.'], ['Share your link', 'Promote it to your audience in your own words.'], ['Earn per sale', 'Each verified sale pays your commission.']],
  attention: [['Apply', 'Send a short note. The seller reviews it.'], ['Post it', 'Share it and report the proof link or video.'], ['Get paid per result', 'Each verified click or view earns the rate.']],
  traffic: [['Apply', 'Show the seller where you can share it.'], ['Share your link', 'Every unique, real click is counted.'], ['Get paid', 'Paid per click from the budget.']],
  sales: [['Apply', 'Tell the seller who would buy it.'], ['Share your link', 'Orders through your link are tracked.'], ['Get paid', 'Your cut lands once the order clears.']],
  newsletter: [['Apply', 'Show the seller where your readers are.'], ['Share the sign-up', 'Each confirmed subscriber counts.'], ['Get paid', 'Paid per subscriber.']],
  story: [['Apply', 'Show the seller your account.'], ['Post the story', 'Keep it up for 24 hours, then send proof.'], ['Get paid', 'Paid 24 hours after you send proof, unless the seller flags it.']],
  review: [['Apply', 'Show the seller your channel.'], ['Post your review', 'Film it, post it, send the link.'], ['Get paid', 'Paid 24 hours after you send it, unless the seller flags it.']],
  open: [['Join', 'No review: you get a Gorilla Squad link at once.'], ['Get your affiliate link', 'Join the program and paste your own link into the deal.'], ['Share it honestly', 'Say that you earn from the sale. The program pays you directly.']],
  introduction: [['Apply', 'Tell the seller who you can introduce.'], ['Make the intro', 'Connect them with a real buyer.'], ['Share the contract', 'When it signs, you earn your share.']],
};
export const fieldLabel = (k: string) => ({ daily_cap: 'Daily limit', tiers: 'Bigger audiences', amount_cents: 'Per sale', fee_cents: 'Per post', percent: 'Commission', cookie_days: 'Attribution window', rate_cents: 'Rate', per: 'Paid per', share_percent: 'Your share', min_contract_cents: 'Minimum contract' } as Record<string, string>)[k] || k.replace(/_/g, ' ');
export const fmtTerm = (k: string, v: Terms[string], cur = 'USD'): string => Array.isArray(v) ? v.map(([f, c]) => (f >= 1000 ? Math.round(f / 1000) + 'k' : f) + '+ followers: ' + money(c, cur)).join(' · ') : fmtOne(k, v, cur);
const fmtOne = (k: string, v: string | number, cur = 'USD') => { switch (k) {
  case 'percent': case 'share_percent': return v + '%';
  case 'cookie_days': return v + ' days';
  case 'rate_cents': case 'min_contract_cents': case 'amount_cents': case 'fee_cents': return money(Number(v), cur);
  case 'daily_cap': return v + ' clicks per creator';
  case 'per': return String(v).charAt(0).toUpperCase() + String(v).slice(1);
  default: return String(v); } };
export const Bar = ({ pct }: { pct: number }) => <div className="h-1.5 overflow-hidden rounded-full bg-cream-200"><i className="block h-full rounded-full bg-army" style={{ width: Math.max(0, Math.min(100, pct || 0)) + '%' }} /></div>;
// one plain sentence about what a creator earns
export const earnLine = (type: string, t: Terms, cur: string) => { const n = (v: unknown) => Number(v || 0) || 0;
  const more = Array.isArray(t.tiers) && t.tiers.length ? ' More for bigger audiences: ' + fmtTerm('tiers', t.tiers, cur) + '.' : '';
  return type === 'traffic' ? 'Earn ' + money(n(t.rate_cents), cur) + ' for every real click you bring.'
  : type === 'sales' ? 'Earn ' + (t.percent ? t.percent + '% of' : money(n(t.amount_cents), cur) + ' for') + ' every sale you bring.'
  : type === 'newsletter' ? 'Earn ' + money(n(t.rate_cents), cur) + ' for every confirmed subscriber.'
  : type === 'story' ? 'Earn ' + money(n(t.fee_cents), cur) + ' for each story that stays up 24 hours.' + more
  : type === 'post' ? 'Earn ' + money(n(t.fee_cents), cur) + ' for each post that stays up.' + more
  : type === 'review' ? 'Earn ' + money(n(t.fee_cents), cur) + ' for each review video you post.' + more
  : type === 'attention' ? 'Earn ' + money(n(t.rate_cents), cur) + ' for every ' + (t.per || 'click') + ' you bring.'
  : type === 'open' ? 'Earn ' + t.percent + '% of every sale you bring, paid to you by ' + programName(String(t.program || '')) + '.'
  : type === 'commission' ? 'Earn ' + t.percent + '% of every sale you bring' + (t.cookie_days ? ', counted for ' + t.cookie_days + ' days after a click.' : '.')
  : 'Earn ' + t.share_percent + '% of any contract you help sign' + (t.min_contract_cents ? ' (from ' + money(n(t.min_contract_cents), cur) + ').' : '.'); };
const plat = platName;

export default function Offer({ id }: { id: string }) {
  const { S, a } = useStore();
  const [demo, setDemo] = useState(false), [busy, setBusy] = useState(false);
  useEffect(() => { a.loadOffer(id); }, [id, S.auth]); // eslint-disable-line react-hooks/exhaustive-deps
  const o = offerOf(S, id), mine = a.isMine(o);
  useEffect(() => { if (mine && !S.recv) a.loadSeller(); }, [mine]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!o || (!o.title && !o.missing)) return <Page crumb="Feed" onBack={() => back('feed')}><div className="grid h-64 place-items-center"><span className="h-8 w-8 animate-spin rounded-full border-2 border-cream-200 border-t-army" /></div></Page>;
  if (o.missing && !o.title) return <Page crumb="Feed" onBack={() => back('feed')}><Empty icon={<Ic.Tag />} title="This listing isn't available" text="It may be paused, closed or removed." action={<Button tone="secondary" onClick={() => go('feed')}>Back to the feed</Button>} /></Page>;
  const p: Partial<Product> & { name: string; category: string } = prodOf(S, o.pid) || { name: o.co, category: 'other', images: [] }, T = TYPES[o.type] || TYPES.commission, F = o.fin, e = elig(o, a);
  const ints = (S.recv || []).filter(i => i.offer === o.id);
  const accepted = o.myInterest?.status === 'accepted' || !!o.myRel, deal = a.dealFor(o), mi = a.myInterest(o);
  const left = F.budget == null ? null : Math.max(0, F.budget - F.spent), full = (F.budget != null && left === 0) || o.full;
  const visitFn = () => { if (p.url) window.open(p.url, '_blank', 'noopener'); };

  const waitsForBudget = o.status === 'draft' && !!o.fin.budget && !o.fin.funded;
  const primary = mine ? <Button tone={o.status === 'draft' && !waitsForBudget ? 'primary' : 'secondary'} size="lg" block disabled={waitsForBudget || o.status === 'closed'} onClick={() => a.toggleOffer(o)}>{waitsForBudget ? 'Opens once paid' : o.status === 'draft' ? 'Publish listing' : o.status === 'open' ? 'Pause listing' : o.status === 'closed' ? 'Closed' : 'Reopen listing'}</Button>
    : accepted ? <Button size="lg" block onClick={() => go(deal ? 'chats/' + deal.id : 'chats')}><Ic.Chat width="20" height="20" />Open chat</Button>
    : mi ? <Button tone="sage" size="lg" block onClick={() => a.withdraw(o)}><Ic.Check width="20" height="20" />Applied · withdraw</Button>
    : e.known && !e.ok ? <Button size="lg" block disabled>You don't qualify yet</Button>
    : full ? <Button size="lg" block disabled>{o.full ? 'This offer is full' : 'Budget used up'}</Button>
    : o.status !== 'open' ? <Button size="lg" block disabled>Not taking applications</Button>
    : o.type === 'open' ? <Button size="lg" block disabled={busy} onClick={async () => { setBusy(true); try { await a.joinOpen(o); } finally { setBusy(false); } }}>Get my link</Button>
    : <Button size="lg" block onClick={() => a.apply(o)}>Apply</Button>;
  const open = o.type === 'open', program = String(o.terms.program || '');

  return (
    <Page crumb={mine ? 'Your listing' : 'Feed'} onBack={() => back(mine ? 'me' : 'feed')} bar={<>{p.url && <IconButton tone="secondary" size="lg" label="Visit website" onClick={visitFn}><Ic.Visit width="20" height="20" /></IconButton>}<div className="flex-1">{primary}</div></>}>
      <div className="mb-8">
        <div className="mb-3 flex flex-wrap items-center gap-2"><Status s={mine && F.budget && !F.funded ? 'unfunded' : o.status} /><Chip tone="sage">{GOALS.find(g => g[0] === o.type)?.[1] || T.name}</Chip><Chip>{kindOf(p.kind)[1]}</Chip></div>
        <h1 className="font-display text-[36px] uppercase leading-[.95] sm:text-[48px]">{o.title}</h1>
        <div className="mt-3 flex items-center gap-2.5 text-small text-ink-soft"><Avatar name={o.co} size={28} /><span className="font-semibold text-ink">{o.co}</span>{o.coV && <Verified />}{p.name && p.name !== o.co && <button onClick={() => go('product/' + o.pid)} className="hover:text-ink hover:underline">· {p.name}</button>}</div>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-8">
        <div className="flex min-w-0 flex-col gap-6">
          <div className="mx-auto w-full max-w-[360px]">
            <CardPlayer data={offerCard(o, p)} />
            <p className="mt-2 text-center text-[12px] text-ink-faint">Tap the card to see every slide. Share it as it is.</p>
            {p.videoUrl && <Button tone="secondary" block className="mt-3" onClick={() => setDemo(true)}><Ic.Play width="14" height="14" />Watch the demo</Button>}
          </div>
          <Card title={mine ? 'Your brief' : 'The brief'} sub={mine ? 'What creators are asked to do.' : 'What the seller wants you to do.'}>
            <p className="whitespace-pre-line text-body text-ink/90">{o.desc || ({ traffic: 'Share your link to ' + p.name + ' wherever your people are.', sales: 'Share your link with people who would buy ' + p.name + '.', newsletter: 'Get your people to subscribe to ' + p.name + '.', story: 'Feature ' + p.name + ' in a story and keep it up for 24 hours.', review: 'Film an honest review of ' + p.name + ' and post it.', attention: 'Post about ' + p.name + ' to your audience and share your link.', commission: 'Share your link with people who would buy ' + p.name + '.' }[o.type] || 'Introduce ' + p.name + ' to a company that needs it.')}</p>
            {o.files?.length > 0 && <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">{o.files.map(f => <a key={f.id} href={f.url} target="_blank" rel="noreferrer" className="relative block aspect-[4/3] overflow-hidden rounded-xl bg-cream-100">{f.kind === 'image' ? <img src={f.url} alt="" className="h-full w-full object-cover" /> : <><video src={f.url} muted playsInline preload="metadata" className="h-full w-full object-cover" /><span className="absolute inset-0 grid place-items-center"><span className="grid h-8 w-8 place-items-center rounded-full bg-black/50 text-white"><Ic.Play width="12" height="12" /></span></span></>}</a>)}</div>}
            <div className="mt-4 flex gap-3 rounded-2xl bg-sage p-4"><Ic.Wallet width="20" height="20" className="shrink-0 text-army" /><p className="text-small font-semibold text-army">{earnLine(o.type, o.terms, F.cur)}</p></div>
          </Card>
          {open && <Card title={'Open program on ' + programName(program)} sub="A real product listed by Gorilla Squad. Its maker has not signed up here.">
            <ol className="flex list-decimal flex-col gap-2 pl-5 text-small text-ink/90">
              <li>Tap Get my link. You join at once; nobody reviews it.</li>
              <li>Join {programName(program)}'s affiliate program (<a className="font-semibold text-army hover:underline" href={programJoin(program)} target="_blank" rel="noopener">how it works</a>) and copy your own affiliate link for this product.</li>
              <li>Paste it into your deal. Your Gorilla Squad link then sends people to it, and we count the clicks.</li>
              <li>When you share it, say plainly that you earn from the sale.</li>
            </ol>
            <p className="mt-3 text-caption text-ink-soft">{programName(program)} pays your commission directly. Gorilla Squad takes nothing from it. If the product does not appear in your {programName(program)} affiliate dashboard, its maker has turned affiliates off: tell us and we will take the listing down.</p>
          </Card>}
          {mine && <Working o={o} />}
          {mine ? (
            <Card title="Applications" sub={ints.length ? 'Review each one to accept or deny.' : undefined} action={ints.length ? <span className="text-small font-semibold text-ink-soft">{ints.filter(i => i.status === 'pending').length} pending</span> : null}>
              {ints.length ? <div className="-mx-3 flex flex-col">{ints.map(i => (
                <button key={i.id} onClick={() => go('applicant/' + i.id)} className="flex min-h-[68px] items-center gap-3 rounded-2xl px-3 text-left transition hover:bg-white/[.03]"><Avatar name={i.who?.name} size={44} /><div className="min-w-0 flex-1"><div className="flex items-center gap-1.5 font-semibold">{i.who?.name}{i.who?.verified && <Verified />}</div><div className="[overflow-wrap:anywhere] text-small text-ink-soft">{i.who?.social ? plat(i.who.social.platform) + ' · ' + (i.who.social.followers || 0).toLocaleString() + ' followers' : 'No account picked'}{i.who?.country ? ' · ' + i.who.country : ''}</div></div><Status s={i.status} /><Ic.Chev width="18" height="18" className="text-ink-faint" /></button>))}</div>
                : <Empty icon={<Ic.Me />} title="No applications yet" text={o.status === 'open' ? 'Marketers who apply show up here for you to review.' : 'Applications open once the offer is live.'} />}
            </Card>
          ) : <Steps title="How it works" sub={open ? 'The program sets the commission and pays it.' : 'Terms are frozen the moment the seller accepts you.'} steps={HOW[o.type] || HOW.commission!} />}
          {!mine && (
            <Card title="Who can apply">
              <ul className="flex flex-col">{(e.res.length ? e.res : [{ ok: true, t: 'Open to every marketer', you: 'No requirements' }]).map((x, i) => (
                <li key={x.t} className={'flex min-h-[56px] items-center gap-3 py-2 ' + (i ? 'border-t border-cream-200' : '')}><span className={'grid h-7 w-7 shrink-0 place-items-center rounded-full ' + (x.ok ? 'bg-sage text-army' : 'bg-[#ff8a8a]/10 text-[#ff8a8a]')}>{x.ok ? <Ic.Check width="15" height="15" /> : <Ic.X width="15" height="15" />}</span><span className="min-w-0 flex-1"><span className="block font-semibold">{x.t}</span>{x.you && <span className="block text-small text-ink-soft">{x.you}</span>}</span></li>))}</ul>
              {e.known && !e.ok && <p className="mt-3 rounded-2xl bg-[#ff8a8a]/10 p-3 text-small text-[#ff8a8a]">{o.reasons[0]}</p>}
            </Card>
          )}
          <Card title="About the product" action={<button onClick={() => go('product/' + o.pid)} className="text-small font-semibold text-army hover:underline">View</button>}>
            <div className="flex items-start gap-4"><ProductArt p={p} fit={0.5} className="h-16 w-[85px] shrink-0 rounded-2xl" /><div className="min-w-0"><div className="font-semibold">{p.name}</div><div className="text-small text-ink-soft">{kindOf(p.kind)[1]}</div>{p.desc && <p className="mt-2 line-clamp-3 text-small text-ink/80">{p.desc}</p>}</div></div>
            {factsOf(p).length > 0 && <div className="mt-4"><Rows rows={factsOf(p)} /></div>}
          </Card>
          <Card title="Terms"><Rows rows={Object.entries(o.terms).map(([k, v]) => [fieldLabel(k), fmtTerm(k, v, F.cur)])} /></Card>
        </div>
        <aside className="flex flex-col gap-6 lg:sticky lg:top-0 lg:self-start">
          <Card>
            <div className="text-[11px] font-bold uppercase tracking-[1.5px] text-ink-faint">{mine ? 'Creators earn' : 'You earn'}</div>
            <div className="mt-2 font-display text-[52px] leading-none">{T.reward(o.terms, F.cur)}</div>
            <div className="mt-2 text-small text-ink-soft">{T.sub(o.terms, F.cur)}</div>
            <p className="mt-3 text-small text-ink/80">{earnLine(o.type, o.terms, F.cur)}</p>
            <div className="my-5 h-px bg-cream-200" />
            {o.job ? <div className="flex items-baseline justify-between text-body"><span className="text-ink-soft">{mine ? 'Budget per creator' : 'Your budget for this job'}</span><b className="tnum">{money(o.job, F.cur)}</b></div> : <>
            <div className="mb-2 flex items-baseline justify-between text-body"><span className="text-ink-soft">Budget left</span><b className="tnum">{left == null ? 'Open' : money(left, F.cur)}</b></div>
            {F.budget ? <Bar pct={(left || 0) / F.budget * 100} /> : null}
            <div className="mt-3"><Rows rows={[['Max per marketer', F.cap ? money(F.cap, F.cur) : 'No limit']]} /></div></>}
            {o.job && !mine ? <p className="mt-2 text-caption text-ink-soft">Held by Gorilla Squad when you're accepted, and paid to you when the job is done.</p> : null}
            <div className="mt-5 hidden flex-col gap-2.5 lg:flex">{primary}{p.url && <Button tone="secondary" size="lg" block onClick={visitFn}><Ic.Visit width="18" height="18" />Visit website</Button>}</div>
            <p className="mt-4 flex gap-2 text-caption text-ink-soft"><Ic.Shield width="16" height="16" className="shrink-0" />{mine ? 'You can pause or reopen this any time.' : open ? 'Open to every marketer. The program pays you, not Gorilla Squad.' : 'The seller reviews every application. Terms are frozen once accepted.'}</p>
          </Card>
          {mine && (
            <Card title="Financials" action={F.budget ? <Status s={F.funded ? 'funded' : 'unfunded'} /> : null}>
              {F.budget ? (<>
                {!F.funded && <p className="mb-4 rounded-2xl bg-[#ffd59a]/10 p-3 text-small text-[#ffd59a]">Pay {money(F.due, F.cur)} to put the budget in. We'll email you how to pay, and the offer opens once it lands.</p>}
                <div className="mb-2 flex justify-between text-small"><span className="text-ink-soft">{Math.round(F.spent / F.budget * 100)}% spent</span><span className="tnum font-semibold">{money(F.spent, F.cur)} / {money(F.budget, F.cur)}</span></div><Bar pct={F.spent / F.budget * 100} />
                <div className="mt-3"><Rows rows={[...(F.fee ? [['Fee (' + F.bps / 100 + '%)', money(F.fee, F.cur)] as [string, string]] : []), ['Total to pay', money(F.due, F.cur)]]} /></div></>) : (o.job ? (() => { const ds = (S.deals || []).filter(d => d.offer === o.id), paid = ds.reduce((n, d) => n + (d.earned || 0), 0), live = ds.filter(d => d.status !== 'ended').length, fee = Math.round(o.job * F.bps / 10000);
                return <Rows rows={[['Per creator', money(o.job, F.cur)], ...(fee ? [['Fee per creator (' + F.bps / 100 + '%)', money(fee, F.cur)] as [string, string]] : []), ['Creators taken on', String(live)], ['Held when taken on', money(live * o.job, F.cur)], ['Paid out so far', money(paid, F.cur)]]} />; })()
                : <p className="text-small text-ink-soft">No budget set. You settle payouts directly with each marketer.</p>)}
            </Card>
          )}
        </aside>
      </div>
      <Sheet open={demo} onClose={() => setDemo(false)} title={p.name + ' demo'}><Player src={p.videoUrl} /></Sheet>
    </Page>
  );
}

/* the creators working on this listing, each with the proof they sent and what it earned */
function Working({ o }: { o: { id: string; fin: { cur: string } } }) {
  const { S, a } = useStore();
  const deals = (S.deals || []).filter(d => d.offer === o.id);
  useEffect(() => { deals.forEach(d => { if (!S.dels[d.id]) a.loadDels(d.id); }); }, [deals.map(d => d.id).join()]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!deals.length) return null;
  return (
    <Card title="Creators on this listing" sub="Their proof, newest first. Tap one to open the deal.">
      <ul className="-mx-1 flex flex-col">{deals.map((d, i) => { const dels = S.dels[d.id] || [], cur = d.currency || o.fin.cur, waiting = dels.filter(x => x.status === 'pending').length; return (
        <li key={d.id} className={i ? 'border-t border-cream-200' : ''}>
          <button onClick={() => go('chats/' + d.id)} className="flex w-full flex-col gap-3 rounded-2xl px-1 py-3 text-left transition hover:bg-white/[.03]">
            <span className="flex items-center gap-3"><Avatar name={d.marketerName} size={40} />
              <span className="min-w-0 flex-1"><span className="flex items-center gap-1.5 font-semibold">{d.marketerName}{d.marketerVerified && <Verified />}</span>
                <span className="block text-small text-ink-soft">{d.earned ? money(d.earned, cur) + ' paid' : 'Nothing paid yet'}{waiting ? ' · ' + waiting + ' to check' : ''}</span></span>
              <Status s={d.status} /></span>
            {dels.length > 0 && <span className="no-scrollbar flex gap-2 overflow-x-auto">{dels.slice(0, 6).map(x => (
              <span key={x.id} className="relative h-[96px] w-[72px] shrink-0 overflow-hidden rounded-xl border border-cream-200 bg-cream-100">
                {x.mediaKind === 'image' ? <img src={x.media || ''} alt="" className="h-full w-full object-cover" />
                  : x.mediaKind === 'video' ? <><video src={x.media || ''} muted playsInline preload="metadata" className="h-full w-full object-cover" /><span className="absolute inset-0 grid place-items-center"><span className="grid h-7 w-7 place-items-center rounded-full bg-white/90 text-black"><Ic.Play width="11" height="11" /></span></span></>
                  : <span className="grid h-full w-full place-items-center p-1 text-center text-[10px] font-semibold leading-tight text-ink-soft"><span><Ic.Visit width="16" height="16" className="mx-auto mb-1 text-army" />{x.kind}</span></span>}
                <span className={'absolute inset-x-0 bottom-0 py-0.5 text-center text-[10px] font-bold ' + (x.status === 'verified' ? 'bg-army text-onarmy' : x.status === 'rejected' ? 'bg-[#ff8a8a] text-black' : 'bg-black/70 text-[#ffd59a]')}>{x.status === 'verified' ? (x.amount ? '+' + money(x.amount, cur) : 'Verified') : x.status === 'rejected' ? 'Rejected' : 'To check'}</span>
              </span>))}</span>}
          </button>
        </li>); })}</ul>
    </Card>
  );
}
