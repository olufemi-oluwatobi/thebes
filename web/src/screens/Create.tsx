import { useEffect } from 'react';
import { useStore, prodOf } from '../lib/store';
import { go } from '../lib/router';
import { KINDS } from '../lib/data';
import type { Product } from '../lib/types';
import { Page, PageTitle } from '../ui/index';
import { ListCard } from '../ui/ListCard';
import { kindCard, productCard } from '../lib/cards';
import NewProduct from './NewProduct';
import NewListing from './NewListing';
import NewSocial from './NewSocial';
import SellerAccount from './SellerAccount';
import { sellerReady, afterSeller } from '../ui/wizard';

// #plus → the kinds of thing to list, as holo cards · #plus/new-<kind> → the product form for that kind · #plus/seller → seller account (comes first)
// #plus/product → product form from the start · #plus/listing or #plus/<productId> → listing form · #plus/social
export default function Create({ pid: arg }: { pid: string }) {
  if (arg === 'seller') return <SellerAccount />;
  if (arg === 'product') return <NewProduct />;
  if (arg.startsWith('new-')) return <NewProduct kind={arg.slice(4)} />;
  if (arg === 'social') return <NewSocial />;
  if (arg === 'listing' || arg === 'offer') return <NewListing />;
  if (arg) return <NewListing pid={arg} />;
  return <Start />;
}

function Start() {
  const { S, a } = useStore();
  useEffect(() => { if (S.auth === 'in' && a.hasSeller) a.loadSeller(); }, [S.auth, a.hasSeller]); // eslint-disable-line react-hooks/exhaustive-deps
  const products = (S.myProductIds || []).map(id => prodOf(S, id)).filter((p): p is Product => !!p);
  const start = (kind: string) => { const to = 'plus/new-' + kind; if (sellerReady(S, a)) return go(to); afterSeller.set(to); go('plus/seller'); };
  const listings = (id: string) => (S.myOfferIds || []).map(x => S.offers[x]).filter(o => o && o.pid === id).length;
  return (
    <Page>
      <PageTitle h="Create" tag="what are you listing?" />
      {products.length > 0 && (
        <section className="mb-7">
          <h2 className="mb-3 text-[15px] font-bold">List one of yours</h2>
          <div className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            {products.map(p => { const n = listings(p.id); return (
              <button key={p.id} onClick={() => go('plus/' + p.id)} className="w-[104px] flex-none text-left">
                <span className="block overflow-hidden rounded-xl"><ListCard data={productCard(p, a.me?.company)} slide={{ type: 'intro' }} label={p.name} /></span>
                <span className="mt-1.5 block [overflow-wrap:anywhere] text-[12px] font-semibold">{p.name}</span>
                <span className="block text-[11px] text-ink-soft">{n ? n + ' listing' + (n > 1 ? 's' : '') : 'No listings yet'}</span>
              </button>); })}
          </div>
        </section>
      )}
      <h2 className="mb-3 font-italic text-[26px] italic leading-none text-ink-soft">{products.length ? 'or add something new' : 'pick one to start'}</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 lg:gap-5">
        {KINDS.map(([k, name, examples]) => (
          <button key={k} onClick={() => start(k)} className="group flex min-w-0 flex-col gap-2 text-left">
            <span className="overflow-hidden rounded-2xl border border-cream-200 transition group-hover:border-ink-soft"><ListCard data={kindCard(k)} slide={{ type: 'intro' }} label={name} /></span>
            <span className="min-w-0">
              <span className="block [overflow-wrap:anywhere] text-[14px] font-semibold">{name}</span>
              <span className="block [overflow-wrap:anywhere] text-[12px] text-ink-soft">{examples}</span>
            </span>
          </button>
        ))}
      </div>
    </Page>
  );
}
