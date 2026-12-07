import { useEffect, useMemo } from 'react';
import { useStore, prodOf } from '../lib/store';
import { go } from '../lib/router';
import { CATS, money } from '../lib/data';
import { offerCard } from '../lib/cards';
import type { Offer, ProductLite } from '../lib/types';
import { Avatar, LogoMark, cx } from '../ui/index';
import { ListCard } from '../ui/ListCard';

const left = (o: Offer) => (o.fin.budget == null ? (o.job ? money(o.job, o.fin.cur) + ' a creator' : 'Open budget') : money(Math.max(0, o.fin.budget - o.fin.spent), o.fin.cur) + ' left');

/** an offer as a Listiegram list card */
export function OfferCard({ o, p, animate = false, className = '' }: { o: Offer; p: ProductLite; animate?: boolean; className?: string }) {
  const d = useMemo(() => offerCard(o, p), [o, p]);
  return <ListCard data={d} slide={{ type: 'intro' }} animate={animate} className={className} label={o.title} />;
}

function Chips({ value, onChange, options }: { value: string; onChange: (k: string) => void; options: [string, string][] }) {
  return (
    <div role="radiogroup" aria-label="Category" className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 lg:mx-0 lg:px-0">
      {options.map(([k, l]) => (
        <button key={k} role="radio" aria-checked={value === k} onClick={() => onChange(k)}
          className={cx('h-9 shrink-0 whitespace-nowrap rounded-full border px-3.5 text-[13px] font-semibold transition', value === k ? 'border-army bg-army text-onarmy' : 'border-cream-300 text-ink hover:border-ink-soft')}>{l}</button>
      ))}
    </div>
  );
}

export default function Feed() {
  const { S, a } = useStore();
  const fc = S.feedCat || 'all';
  useEffect(() => { if (!S.feed || S.feedCatLoaded !== fc) a.loadFeed(fc); }, [fc, !!S.feed, S.auth]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = (S.feed || []).map(id => S.offers[id]).filter((o): o is Offer => !!o).map(o => ({ o, p: (prodOf(S, o.pid) || { name: o.co, category: 'other' }) as ProductLite }));
  const cats: [string, string][] = [['all', 'All'], ...Object.entries(CATS).filter(([k]) => k !== 'other')];
  const [top, ...rest] = list;
  const u = a.me;
  return (
    <div className="h-full overflow-y-auto bg-cream-50">
      <div className="mx-auto max-w-[1120px] px-5 pb-32 lg:px-10 lg:pb-12">
        <header className="flex items-center justify-between pb-1 pt-[max(18px,env(safe-area-inset-top))] lg:hidden">
          <span className="flex items-center gap-2"><LogoMark size={28} /><span className="font-serif text-[17px] font-bold tracking-tight">Gorilla Squad</span></span>
          {S.auth === 'out' ? <button onClick={() => a.openSignin()} className="flex h-10 items-center rounded-full border border-cream-300 px-4 text-[14px] font-semibold">Sign in</button>
            : u ? <button onClick={() => go('me')} aria-label="Your profile"><Avatar name={u.name} size={36} /></button> : null}
        </header>

        <h1 className="mb-5 mt-4 font-display text-[44px] uppercase leading-[.92] lg:mt-12 lg:text-[64px]">
          Pick it.<br />Share it.<br /><span className="foil-text">Get paid.</span>
          <span className="mt-2 block font-italic text-[24px] normal-case italic leading-tight text-ink-soft lg:text-[30px]">sellers pay for real results.</span>
        </h1>

        <div className="sticky top-0 z-10 -mx-5 bg-cream-50/95 px-5 py-3 backdrop-blur lg:mx-0 lg:px-0"><Chips value={fc} onChange={(k) => a.loadFeed(k)} options={cats} /></div>

        {!S.feed ? <div className="grid place-items-center py-20"><span className="h-8 w-8 animate-spin rounded-full border-2 border-cream-300 border-t-army" /></div>
          : !list.length ? (
            <div className="py-16 text-center">
              <p className="font-display text-[26px] uppercase">Nothing here yet.</p>
              <p className="mx-auto mt-1 max-w-xs text-small text-ink-soft">{fc === 'all' ? 'List a product and the squad will see it here.' : 'Nothing in this category yet.'}</p>
              <button onClick={() => go('plus')} className="mt-5 h-12 rounded-2xl bg-army px-5 text-[15px] font-bold text-onarmy">List a product</button>
            </div>
          ) : (
            <>
              {top && (
                // the newest offer, like Listiegram's featured template
                <button onClick={() => go('offer/' + top.o.id)} className="foil mb-5 mt-2 block w-full rounded-[22px] p-[2px] text-left">
                  <span className="flex gap-4 rounded-[20px] bg-cream-50 p-[18px]">
                    <span className="w-[104px] flex-none overflow-hidden rounded-xl lg:w-[150px]"><OfferCard o={top.o} p={top.p} /></span>
                    <span className="flex min-w-0 flex-col gap-1.5">
                      <span className="text-[11px] font-bold tracking-[1.5px] text-army">TOP OFFER</span>
                      <span className="font-display text-[26px] uppercase leading-none lg:text-[34px]">{top.p.name}</span>
                      <span className="text-[13px] leading-snug text-ink-soft">{top.o.title}</span>
                      <span className="[overflow-wrap:anywhere] text-[12px] text-ink-faint">{top.o.co} · {left(top.o)}</span>
                      <span className="mt-auto inline-flex h-9 w-fit items-center rounded-full bg-army px-3.5 text-[13px] font-bold text-onarmy">See offer</span>
                    </span>
                  </span>
                </button>
              )}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 lg:gap-5">
                {rest.map(({ o, p }) => (
                  <button key={o.id} onClick={() => go('offer/' + o.id)} className="group flex min-w-0 flex-col gap-2 text-left">
                    <span className="overflow-hidden rounded-2xl border border-cream-200 transition group-hover:border-ink-soft"><OfferCard o={o} p={p} /></span>
                    <span className="min-w-0">
                      <span className="block [overflow-wrap:anywhere] text-[14px] font-semibold">{p.name}</span>
                      <span className="block [overflow-wrap:anywhere] text-[12px] text-ink-soft">{o.co} · {left(o)}</span>
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}
      </div>
    </div>
  );
}
