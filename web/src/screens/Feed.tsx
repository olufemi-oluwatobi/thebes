import { useEffect } from 'react';
import { useStore, prodOf } from '../lib/store';
import { go } from '../lib/router';
import { CATS, TYPES, money, iconOf } from '../lib/data';
import type { Offer, ProductLite } from '../lib/types';
import { Avatar, LogoMark, cx } from '../ui/index';
import { Holo } from '../ui/holo';

const left = (o: Offer) => (o.fin.budget == null ? 'Open budget' : money(Math.max(0, o.fin.budget - o.fin.spent), o.fin.cur) + ' left');

/** An offer as a card: the product's photo, or its holo tile, with the goal and the reward big. */
export function OfferCard({ o, p, className = '' }: { o: Offer; p: ProductLite; className?: string }) {
  const T = TYPES[o.type] || TYPES.commission, img = o.cover || p.img;
  const words = (dark: boolean) => (
    <>
      <span className={cx('absolute left-2.5 top-2.5 inline-flex h-6 items-center rounded-full px-2.5 text-[11px] font-bold uppercase tracking-[1px]', dark ? 'bg-[#15131e] text-[#f4f1ea]' : 'bg-black/45 text-white backdrop-blur')}>{T.name}</span>
      <div className={cx('absolute inset-x-3 bottom-3', dark ? 'text-[#15131e]' : 'text-white')}>
        <div className="font-display text-[34px] leading-none">{T.reward(o.terms, o.fin.cur)}</div>
        <div className={cx('mt-1 truncate font-italic text-[17px] italic leading-none', dark ? 'text-[#15131e]/75' : 'text-white/80')}>{T.sub(o.terms, o.fin.cur)}</div>
      </div>
    </>
  );
  if (!img) return <Holo icon={iconOf(p)} size={0.42} cy={0.4} className={cx('aspect-[4/5] rounded-2xl', className)}>{words(true)}</Holo>;
  return (
    <div className={cx('relative aspect-[4/5] overflow-hidden rounded-2xl bg-cream-100', className)}>
      <img src={img} alt="" className="absolute inset-0 h-full w-full object-cover" />
      <div className="absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-black/85 via-black/40 to-transparent" />
      {words(false)}
    </div>
  );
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
  useEffect(() => { if (!S.feed || S.feedCatLoaded !== fc) a.loadFeed(fc); }, [fc, !!S.feed, S.auth]);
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

        {!S.feed ? <div className="grid place-items-center py-20"><span className="h-8 w-8 animate-spin rounded-full border-2 border-cream-300 border-t-ink" /></div>
          : !list.length ? (
            <div className="py-16 text-center">
              <p className="font-display text-[26px] uppercase">Nothing here yet.</p>
              <p className="mx-auto mt-1 max-w-xs text-small text-ink-soft">{fc === 'all' ? 'List a product and the squad will see it here.' : 'Nothing in this category yet.'}</p>
              <button onClick={() => go('plus')} className="mt-5 h-12 rounded-2xl bg-army px-5 text-[15px] font-bold text-onarmy">List a product</button>
            </div>
          ) : (
            <>
              {top && (
                <button onClick={() => go('offer/' + top.o.id)} className="foil mt-2 mb-5 block w-full rounded-[22px] p-[2px] text-left">
                  <span className="flex gap-4 rounded-[20px] bg-cream-50 p-[16px]">
                    <OfferCard o={top.o} p={top.p} className="w-[116px] flex-none lg:w-[160px]" />
                    <span className="flex min-w-0 flex-col gap-1.5">
                      <span className="text-[11px] font-bold tracking-[1.5px] text-army">TOP OFFER</span>
                      <span className="font-display text-[26px] uppercase leading-none lg:text-[34px]">{top.o.title}</span>
                      <span className="truncate text-[13px] text-ink-soft">{top.o.co} · {left(top.o)}</span>
                      <span className="mt-auto inline-flex h-9 w-fit items-center rounded-full bg-army px-3.5 text-[13px] font-bold text-onarmy">See offer</span>
                    </span>
                  </span>
                </button>
              )}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 lg:gap-5">
                {rest.map(({ o, p }) => (
                  <button key={o.id} onClick={() => go('offer/' + o.id)} className="group flex min-w-0 flex-col gap-2 text-left">
                    <OfferCard o={o} p={p} className="transition group-hover:-translate-y-0.5" />
                    <span className="min-w-0">
                      <span className="block truncate text-[14px] font-semibold">{o.title}</span>
                      <span className="block truncate text-[12px] text-ink-soft">{o.co} · {left(o)}</span>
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
