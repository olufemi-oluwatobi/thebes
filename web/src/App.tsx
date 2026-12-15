import { useEffect } from 'react';
import { useRoute, go } from './lib/router';
import { useStore } from './lib/store';
import { Ic, Toast, Logo, LogoMark, Avatar, Segmented, Button, cx } from './ui/index';
import type { Icon } from './ui/icons';
import { SignInSheet, SetupSheet, ApplySheet } from './ui/sheets';
import Feed from './screens/Feed';
import Offer from './screens/Offer';
import Chats from './screens/Chats';
import Create from './screens/Create';
import Profile from './screens/Profile';
import Product from './screens/Product';
import ProductPage from './screens/ProductPage';
import Library from './screens/Library';
import Applicant from './screens/Applicant';
import CreatorPage from './screens/CreatorPage';
import Wallet from './screens/Wallet';
import TopUp from './screens/TopUp';
import Admin from './screens/Admin';
import Books from './screens/Books';
import ListBook from './screens/ListBook';
import { resumeClerk } from './lib/clerk';
import type { Role } from './lib/types';

// The marketplace (feed, offers, deals with marketers) is switched off while we focus on books; its code stays for later.
// Admins can still open it with localStorage gs_market = 1.
const MARKET = (() => { try { return localStorage.getItem('gs_market') === '1'; } catch { return false; } })();
const MARKET_ROUTES = ['feed', 'offer', 'deals', 'deal', 'chats', 'applicant', 'creator', 'plus', 'board'];
type TabKey = 'feed' | 'deals' | 'plus' | 'wallet' | 'me' | 'books' | 'list';
const TABS: [TabKey, string, Icon][] = MARKET ? [['feed', 'Feed', Ic.Feed], ['deals', 'Deals', Ic.Tag], ['plus', 'Create', Ic.Plus], ['wallet', 'Wallet', Ic.Wallet], ['me', 'Profile', Ic.Me]]
  : [['books', 'My books', Ic.Book], ['list', 'List a book', Ic.Plus], ['wallet', 'Money', Ic.Wallet], ['me', 'Profile', Ic.Me]];
const HOME = MARKET ? 'feed' : 'books', CREATE: TabKey = MARKET ? 'plus' : 'list';
const tabOf = (n: string) => ({ offer: 'feed', p: HOME, library: 'me', deal: 'deals', chats: 'deals', product: MARKET ? 'me' : 'books', signin: HOME, topup: 'wallet', '': HOME } as Record<string, string>)[n] ?? n;

// #signin/<route> signs in, then lands on <route> (links from the home page use this).
// Someone who has already signed up goes to their profile instead.
const WHY: Record<string, string> = { feed: 'Get started', 'plus/social': 'Join the squad', plus: 'List a product', list: 'Sign in to list your book', books: 'Sign in to see your books' };

export default function App() {
  const r = useRoute();
  const { S, a } = useStore();
  const signedUp = !!(S.me?.seller || S.me?.marketer); // has a squad profile already, not just an email
  useEffect(() => { if (r.n === 'signin') { if (S.auth === 'out') { try { localStorage.setItem('gs_next', '#signin/' + (r.a || HOME)); } catch { /* storage off */ } a.openSignin(WHY[r.a]); } else if (S.auth === 'in') go(MARKET && signedUp ? 'me' : r.a || HOME); } if (r.n === 'sell') go(CREATE); if (r.n === 'board') go(HOME); if (!MARKET && MARKET_ROUTES.includes(r.n) && !(r.n === 'plus' && r.a)) go(r.n === 'plus' ? 'list' : 'books'); }, [r.n, S.auth]); // eslint-disable-line react-hooks/exhaustive-deps
  // back from Clerk's sign-in page: finish signing in here
  useEffect(() => { if (S.auth === 'out') resumeClerk().then(err => err && a.toast(err)); }, [S.auth]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (S.auth === 'in' && !S.deals) a.loadDeals(); }, [S.auth, S.role, !!S.deals]); // eslint-disable-line react-hooks/exhaustive-deps
  // after the email link signs someone in, take them back to what they were doing
  useEffect(() => { if (S.auth !== 'in') return; let n: string | null = null; try { n = localStorage.getItem('gs_next'); localStorage.removeItem('gs_next'); } catch { /* storage off */ } if (n && n !== location.hash) location.hash = n; }, [S.auth]);
  if (S.auth === 'loading') return <div className="grid h-full place-items-center"><span className="animate-pulse"><LogoMark size={48} /></span></div>;
  const tab = tabOf(r.n);
  const counts: Partial<Record<TabKey, number>> = { me: S.role === 'seller' ? S.me?.counts?.pending_interests || 0 : 0 };
  let view;
  if (r.n === 'offer') view = <Offer key={r.a} id={r.a} />;
  else if (r.n === 'product') view = <Product key={r.a} id={r.a} />;
  else if (r.n === 'p') view = <ProductPage key={r.a.split('/')[0]} arg={r.a} />;
  else if (r.n === 'library') view = <Library />;
  else if (r.n === 'plus') view = <Create key={r.a} pid={r.a} />;
  else if (r.n === 'deals' || r.n === 'chats' || r.n === 'deal') view = <Chats id={r.a} />;   // old chat links open the deal
  else if (r.n === 'me') view = <Profile />;
  else if (r.n === 'applicant') view = <Applicant key={r.a} id={r.a} />;
  else if (r.n === 'creator') view = <CreatorPage key={r.a} id={r.a} />;
  else if (r.n === 'wallet') view = <Wallet back={r.a} />;
  else if (r.n === 'topup') view = <TopUp />;
  else if (r.n === 'admin') view = <Admin />;
  else if (r.n === 'list') view = <ListBook />;
  else if (r.n === 'books' || !MARKET) view = <Books open={r.a} />;
  else view = <Feed />;
  const showNav = (['feed', 'me', 'wallet', 'books', 'list'].includes(r.n) || ((r.n === 'deals' || r.n === 'chats' || r.n === 'plus') && !r.a)) && !S.signin && !S.setup && !S.applyTo;
  const u = a.me, both = a.hasSeller && a.hasMarketer;
  return (
    <div className="flex h-full w-full flex-col lg:flex-row">
      <aside className="hidden w-[248px] shrink-0 flex-col border-r border-cream-200 bg-cream-50 px-4 pb-4 pt-6 lg:flex">
        <a href={'#' + HOME} className="mb-8 px-2"><Logo /></a>
        <button onClick={() => go(CREATE)} className="foil mb-5 flex h-12 items-center justify-center gap-2 rounded-2xl text-[15px] font-bold text-[#15131e]"><Ic.Plus width="20" height="20" strokeWidth={2.4} />{MARKET ? 'Create' : 'List a book'}</button>
        <nav className="flex flex-col gap-1" aria-label="Main">
          {TABS.filter(([k]) => k !== CREATE).map(([k, l, I]) => { const on = tab === k, n = counts[k]; return (
            <button key={k} onClick={() => go(k)} aria-current={on ? 'page' : undefined} className={cx('flex h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-semibold transition', on ? 'bg-cream-100 text-ink' : 'text-ink-soft hover:bg-white/5 hover:text-ink')}>
              <I width="20" height="20" className={on ? 'text-army' : undefined} />{l}<span className="flex-1" />{n ? <span className="grid h-5 min-w-5 place-items-center rounded-full bg-ember px-1.5 text-[11px] font-bold text-white">{n}</span> : null}
            </button>); })}
        </nav>
        <div className="flex-1" />
        {u ? (
          <div className="rounded-[20px] border border-cream-200 bg-paper p-3">
            <button onClick={() => go('me')} className="flex w-full items-center gap-3 text-left"><Avatar name={u.name} size={36} /><div className="min-w-0"><div className="[overflow-wrap:anywhere] text-[14px] font-semibold">{u.name}</div><div className="[overflow-wrap:anywhere] text-[12px] text-ink-soft">{u.email}</div></div></button>
            {!MARKET ? null : both ? <><div className="mt-3 text-[11px] font-bold uppercase tracking-[1.5px] text-ink-faint">Working as</div>
              <div className="mt-1.5"><Segmented<Role> value={S.role} onChange={(v) => v !== S.role && a.setRole(v)} items={[['marketer', 'Marketer'], ['seller', 'Seller']]} /></div></>
              : <button onClick={() => a.hasSeller ? a.openSetup('marketer') : go('plus/seller')} className="mt-3 text-[12px] font-semibold text-army hover:underline">{a.hasSeller ? 'Also promote offers' : a.hasMarketer ? 'Create a seller account' : 'Set up your profile'}</button>}
          </div>
        ) : (
          <div className="rounded-[20px] border border-cream-200 bg-paper p-4"><div className="text-[14px] font-semibold">{MARKET ? 'Join Gorilla Squad' : 'Wrote a book?'}</div><p className="mt-1 text-[12px] text-ink-soft">{MARKET ? 'Post offers or promote them and get paid.' : 'List it free. We get it read.'}</p><Button size="sm" block className="mt-3" onClick={() => a.openSignin()}>Sign in</Button></div>
        )}
      </aside>
      <main className="relative order-1 min-h-0 flex-1 overflow-hidden bg-cream-50 lg:order-2">{view}</main>
      {showNav && (
        // Listiegram's floating bar: four tabs and the holo Create button in the middle
        <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-[480px] px-3 pb-[max(14px,env(safe-area-inset-bottom))] lg:hidden">
          <div className="flex h-[68px] items-center justify-around rounded-[24px] border border-cream-200 bg-paper/95 backdrop-blur">
            {TABS.map(([k, l, I]) => { const on = tab === k, n = counts[k];
              if (k === CREATE) return <button key={k} onClick={() => go(CREATE)} aria-label={l} aria-current={on ? 'page' : undefined} className="foil grid h-14 w-14 place-items-center rounded-[18px] text-[#15131e] transition active:scale-95"><Ic.Plus width="26" height="26" strokeWidth={2.6} /></button>;
              return (
                <button key={k} onClick={() => go(k)} aria-label={l} aria-current={on ? 'page' : undefined} className={cx('relative grid h-12 w-12 place-items-center rounded-2xl transition active:scale-95', on ? 'text-army' : 'text-ink-faint hover:text-ink')}>
                  <I width="24" height="24" strokeWidth={on ? 2.1 : 1.8} />
                  {n ? <span className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-ember ring-2 ring-paper" /> : null}
                </button>); })}
          </div>
        </nav>
      )}
      <SignInSheet /><SetupSheet /><ApplySheet />
      <Toast t={S.toast} />
    </div>
  );
}
