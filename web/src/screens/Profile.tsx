import { useEffect, useState } from 'react';
import { useStore, prodOf, offerOf } from '../lib/store';
import { go } from '../lib/router';
import { CATS, TYPES, money, platName } from '../lib/data';
import type { Offer, Product, ProductLite, Role, Social, TrackSource } from '../lib/types';
import type { ReactNode } from 'react';
import { Page, Card, StatGroup, Tabs, Button, Status, Avatar, Ic, ProductArt, Verified, Segmented, Empty, Sheet, Field, Input, Spinner, cx } from '../ui/index';
import { SOC } from '../ui/creator';
import { Bar } from './Offer';
import { afterSeller } from '../ui/wizard';
import { CreatorDetails, VerifySheet } from '../ui/creatorEdit';

const Row = ({ onClick, lead, title, sub, trail, first }: { onClick?: () => void; lead: ReactNode; title: ReactNode; sub?: ReactNode; trail?: ReactNode; first?: boolean }) => (
  <button onClick={onClick} className={cx('flex min-h-[76px] w-full items-center gap-4 px-5 py-3 text-left transition hover:bg-white/[.03] sm:px-6', !first && 'border-t border-cream-200')}>{lead}<div className="min-w-0 flex-1"><div className="[overflow-wrap:anywhere] font-semibold">{title}</div><div className="mt-0.5 [overflow-wrap:anywhere] text-small text-ink-soft">{sub}</div></div>{trail}</button>
);
const Thumb = ({ p }: { p?: ProductLite }) => <ProductArt p={p || { category: 'other' }} fit={0.55} className="h-12 w-16 shrink-0 rounded-xl" />;

export default function Profile() {
  const [ver, setVer] = useState<Social | null>(null);
  const { S, a } = useStore();
  const seller = S.role === 'seller', u = a.me;
  const [tab, setTab] = useState('deals'), [edit, setEdit] = useState(false), [name, setName] = useState('');
  useEffect(() => { if (S.auth !== 'in') return; a.loadDeals(); if (seller && a.hasSeller) a.loadSeller(); if (!seller && a.hasMarketer) a.loadSent(); }, [S.auth, seller, a.hasSeller, a.hasMarketer]); // eslint-disable-line react-hooks/exhaustive-deps
  if (S.auth === 'out' || !u) return <Page><h1 className="mb-2 font-display text-[42px] uppercase leading-[.95]">Profile<br /><span className="font-italic text-[36px] normal-case italic text-ink-soft">your squad card.</span></h1><Empty icon={<Ic.Me />} title="Sign in" text="Post offers, apply to promote them and track what you earn." action={<Button onClick={() => a.openSignin()}>Sign in</Button>} /></Page>;
  const hasRole = seller ? a.hasSeller : a.hasMarketer;
  const deals = S.deals || [];
  // what was earned (or paid out), per currency: a deal in naira and one in dollars are never added together
  const byCur = deals.reduce<Record<string, number>>((m, d) => { if (d.earned) m[d.currency || 'USD'] = (m[d.currency || 'USD'] || 0) + d.earned; return m; }, {});
  const earned = Object.entries(byCur).map(([c, v]) => money(v, c)).join(' + ') || money(0);
  const recv = S.recv || [], sent = S.sent || [], pend = recv.filter(i => i.status === 'pending').length;
  const myOffers = (S.myOfferIds || []).map(id => offerOf(S, id)).filter((o): o is Offer => !!o), myProducts = (S.myProductIds || []).map(id => prodOf(S, id)).filter((p): p is Product => !!p);
  const tabs: [string, string, number?][] = seller ? [['deals', 'Deals'], ['inbox', 'Applications', pend], ['offers', 'Listings'], ['products', 'Products']] : [['deals', 'Deals'], ['inbox', 'Applications'], ['socials', 'Socials']];
  const t = tabs.some(x => x[0] === tab) ? tab : 'deals';

  const list = !hasRole ? null : ({
    deals: () => !S.deals ? <Spinner /> : deals.length ? deals.map((d, i) => { const nm = seller ? d.marketerName : d.sellerName; return <Row key={d.id} first={!i} onClick={() => go('deals/' + d.id)} lead={<Avatar name={nm} size={44} />} title={nm} sub={d.offerTitle} trail={<Status s={d.status} />} />; })
      : <Empty icon={<Ic.Tag />} title="No deals yet" text={seller ? 'Accept an application and it becomes a deal.' : 'When a seller accepts your application, it becomes a deal.'} action={!seller && <Button tone="secondary" onClick={() => go('feed')}>Browse offers</Button>} />,
    inbox: () => seller ? (!S.recv ? <Spinner /> : recv.length ? recv.map((i, k) => <Row key={i.id} first={!k} onClick={() => go('applicant/' + i.id)} lead={<Avatar name={i.who?.name} size={44} />} title={i.who?.name} sub={offerOf(S, i.offer)?.title} trail={<Status s={i.status} />} />) : <Empty icon={<Ic.Me />} title="No applications yet" text="Marketers who apply to your offers show up here." />)
      : (!S.sent ? <Spinner /> : sent.length ? sent.map((i, k) => <Row key={i.id} first={!k} onClick={() => go(i.relId ? 'deals/' + i.relId : 'offer/' + i.offer)} lead={<span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-cream-100 text-army"><Ic.Tag width="20" height="20" /></span>} title={i.offerTitle} sub={'Applied ' + new Date(i.at).toLocaleDateString([], { day: 'numeric', month: 'short' })} trail={<Status s={i.status} />} />) : <Empty icon={<Ic.Tag />} title="No applications yet" text="Find an offer in the feed and tap Apply." action={<Button tone="secondary" onClick={() => go('feed')}>Browse offers</Button>} />),
    offers: () => !S.myOfferIds ? <Spinner /> : myOffers.length ? myOffers.map((o, i) => { const F = o.fin; return <Row key={o.id} first={!i} onClick={() => go('offer/' + o.id)} lead={<Thumb p={prodOf(S, o.pid)} />} title={o.title} sub={<span className="flex items-center gap-3"><span>{TYPES[o.type]?.name} · {TYPES[o.type]?.reward(o.terms, F.cur)}</span>{F.budget ? <span className="hidden w-20 sm:inline-block"><Bar pct={F.spent / F.budget * 100} /></span> : null}</span>} trail={<Status s={F.budget && !F.funded ? 'unfunded' : o.status} />} />; })
      : <Empty icon={<Ic.Tag />} title="No listings yet" text="List a product and creators will see it in the feed." action={<Button onClick={() => go('plus')}>List a product</Button>} />,
    products: () => !S.myProductIds ? <Spinner /> : myProducts.length ? myProducts.map((p, i) => <Row key={p.id} first={!i} onClick={() => go('product/' + p.id)} lead={<Thumb p={p} />} title={p.name} sub={(CATS[p.category] || 'Other') + ' · ' + myOffers.filter(o => o.pid === p.id).length + ' listing(s)'} trail={<Ic.Chev width="18" height="18" className="text-ink-faint" />} />)
      : <Empty icon={<Ic.Box />} title="No products yet" text="Add a product, then create listings for it." action={<Button onClick={() => go('plus')}>Add a product</Button>} />,
    socials: () => u.socials.length ? u.socials.map((s, i) => <Row key={s.id} first={!i} lead={<span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-small font-bold text-white" style={{ background: SOC[s.platform] || '#26331F' }}>{platName(s.platform)[0]}</span>} title={'@' + s.handle} sub={platName(s.platform) + ' · ' + (s.followers || 0).toLocaleString() + ' followers'} onClick={() => !s.is_verified && setVer(s)} trail={s.is_verified ? <Status s="verified" /> : s.verify_requested_at ? <span className="rounded-full bg-cream-100 px-2.5 py-1 text-caption font-semibold text-ink-soft">Checking</span> : <span className="rounded-full bg-army px-3 py-1.5 text-caption font-bold text-onarmy">Verify</span>} />)
      : <Empty icon={<Ic.At />} title="No accounts yet" text="Add the accounts you promote on. Offers check your followers here." action={<Button onClick={() => go('plus/social')}>Add a social</Button>} />,
  } as Record<string, () => ReactNode>)[t]?.();

  const facts: [ReactNode, string][] = [];
  if (u.company) facts.push([<Ic.Box key="i" width="16" height="16" />, u.company]);
  if (a.hasMarketer) facts.push([<Ic.Me key="i" width="16" height="16" />, u.followers.toLocaleString() + ' followers']);
  if (u.country) facts.push([<Ic.Globe key="i" width="16" height="16" />, [u.city, u.country].filter(Boolean).join(', ')]);
  facts.push([<Ic.Shield key="i" width="16" height="16" />, u.verified ? 'Verified ' + (seller ? 'seller' : 'marketer') : 'Not verified yet']);

  return (
    <Page>
      <header className="flex items-center justify-end gap-2">
        {a.isAdmin && <Button size="sm" tone="secondary" onClick={() => go('admin')}>Admin</Button>}
        <Button size="sm" tone="secondary" onClick={() => { setName(u.name); setEdit(true); }}>Edit</Button>
        <Button size="sm" tone="secondary" onClick={a.signOut}>Sign out</Button>
      </header>
      <section className="mt-4 flex items-center gap-4">
        <Avatar name={u.name} size={76} />
        <div className="min-w-0">
          <h1 className="flex items-center gap-2 [overflow-wrap:anywhere] font-display text-[26px] uppercase leading-[1.05]">{u.name}{u.verified && <Verified />}</h1>
          <p data-private className="mt-1 [overflow-wrap:anywhere] text-[14px] text-ink-soft">{u.email}</p>
        </div>
      </section>
      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-ink-soft">{facts.map(([i, l]) => <li key={l} className="flex items-center gap-1.5">{i}{l}</li>)}</ul>
      <button onClick={() => go('library')} className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-full border border-cream-300 px-3.5 text-[13px] font-semibold"><Ic.Box width="15" height="15" />Your library</button>
      {a.hasSeller && a.hasMarketer && <div className="mt-5"><Segmented<Role> value={S.role} onChange={(v) => v !== S.role && a.setRole(v)} items={[['marketer', 'Working as a marketer'], ['seller', 'Working as a seller']]} /></div>}

      {!hasRole ? (
        <Card className="mt-6"><Empty icon={seller ? <Ic.Box /> : <Ic.Tag />} title={seller ? 'Sell with the squad' : 'Promote and get paid'} text={seller ? 'Create a seller account to add products and post listings.' : 'Set up a marketer profile to apply to offers.'} action={<Button onClick={() => seller ? (afterSeller.set('plus'), go('plus/seller')) : a.openSetup('marketer')}>{seller ? 'Create seller account' : 'Create marketer account'}</Button>} /></Card>
      ) : (<>
        <StatGroup className="mt-6" items={[[earned, seller ? 'Paid out' : 'Earned'], [deals.filter(d => d.status === 'active').length, 'Active deals'], seller ? [pend, 'To review'] : [sent.filter(i => i.status === 'pending').length, 'Pending']]} />
        <Tabs value={t} onChange={setTab} items={tabs} className="mb-3 mt-6" />
        {seller && t === 'offers' && S.me?.listing && <p className="mb-3 flex items-center gap-2 text-small text-ink-soft"><Ic.Tag width="16" height="16" className="shrink-0 text-army" />
          {S.me.listing.free_left > 0 ? <span><b className="text-army">{S.me.listing.free_left === 1 ? '1 free listing' : S.me.listing.free_left + ' free listings'}</b> left. After that, {money(S.me.listing.prices.NGN ?? 0, 'NGN')} or {money(S.me.listing.prices.USD ?? 0, 'USD')} each.</span>
            : <span>Each new listing is {money(S.me.listing.prices.NGN ?? 0, 'NGN')} or {money(S.me.listing.prices.USD ?? 0, 'USD')}, paid from your wallet when it goes live.</span>}</p>}
        <Card pad={false} className="overflow-hidden">{list}</Card>
      </>)}
      <div className="mt-6 flex flex-col gap-6">
        {!seller && a.hasMarketer && <CreatorDetails key={(a.me?.marketer?.niches || []).join() + (a.me?.marketer?.city || '')} />}
        {a.hasSeller && <Button tone="secondary" block onClick={() => go('plus/seller')}><Ic.Store width="18" height="18" />Edit seller account</Button>}
        {!(a.hasSeller && a.hasMarketer) && hasRole && <Button tone="secondary" block onClick={() => seller ? a.openSetup('marketer') : go('plus/seller')}>{seller ? 'Also promote offers' : 'Create a seller account'}</Button>}
      </div>
      <Sheet open={edit} onClose={() => setEdit(false)} title="Edit profile" footer={<Button size="lg" block disabled={!name.trim()} onClick={async () => { if (await a.saveName(name.trim())) setEdit(false); }}>Save</Button>}>
        <Field label="Display name"><Input value={name} onChange={e => setName(e.target.value)} maxLength={60} /></Field>
      </Sheet>
      <VerifySheet s={ver} onClose={() => setVer(null)} />
    </Page>
  );
}

/* the seller's stores: Gumroad tells us every sale through a creator's link; Amazon orders are added per deal from the Attribution report */
function Stores() {
  const { a } = useStore();
  const [src, setSrc] = useState<TrackSource[] | null>(null);
  useEffect(() => { a.loadSources().then(r => setSrc(r?.sources || [])); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const g = src?.find(x => x.kind === 'gumroad');
  const copy = async (u: string) => { try { await navigator.clipboard.writeText(u); a.toast('Copied'); } catch { a.toast(u); } };
  return (
    <Card title="Your stores" sub="So sales through a creator's link are recorded, not claimed.">
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3"><span className="font-semibold">Gumroad</span>{g ? <Status s={g.last_event_at ? 'active' : 'pending'} /> : <Button size="sm" onClick={async () => { const r = await a.connectStore('gumroad'); if (r) setSrc([...(src || []), r.source]); }}>Connect</Button>}</div>
          {g?.ping_url && <>
            <button onClick={() => copy(g.ping_url!)} className="flex h-12 items-center gap-2 rounded-xl border border-cream-300 bg-cream-50 px-3 text-left"><span className="min-w-0 flex-1 [overflow-wrap:anywhere] font-mono text-[12px]">{g.ping_url}</span><span className="text-caption font-bold text-army">Copy</span></button>
            <p className="text-caption text-ink-soft">In Gumroad, open Settings, then Advanced, and paste this into Ping. {g.last_event_at ? 'Last sale heard ' + new Date(g.last_event_at).toLocaleString() + '.' : 'Nothing heard yet.'}</p></>}
        </div>
        <div className="border-t border-cream-200 pt-4"><div className="font-semibold">Amazon</div>
          <p className="mt-1 text-caption text-ink-soft">Make an Amazon Attribution link for each creator and set it as their link's destination in the deal. Then add their orders from your report there.</p></div>
      </div>
    </Card>
  );
}
