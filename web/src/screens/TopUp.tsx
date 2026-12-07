import { useState } from 'react';
import { useStore } from '../lib/store';
import { go } from '../lib/router';
import { api } from '../lib/api';
import { money, SYM } from '../lib/data';
import { Page, PageTitle, Card, Button, Input, Field, Ic, Rows, Segmented, cx } from '../ui/index';
import { walletFor, type WalletFor } from './Applicant';
import { track } from '../lib/analytics';

type Cur = 'NGN' | 'USD';
const PRESETS: Record<Cur, number[]> = { NGN: [300000, 1000000, 2500000, 5000000], USD: [800, 2500, 5000, 10000] };
interface TopupRes { topup: { id: string; amount_cents: number; currency: string; reference: string; provider: string | null }; checkout_url: string | null }
// what to do after paying: remembered across the trip to the checkout page and back
export const afterTopup = {
  set: (v: WalletFor) => { try { sessionStorage.setItem('gs_after_topup', JSON.stringify(v)); } catch { /* storage off */ } },
  peek: (): WalletFor | null => { try { return JSON.parse(sessionStorage.getItem('gs_after_topup') || 'null'); } catch { return null; } },
  clear: () => { try { sessionStorage.removeItem('gs_after_topup'); } catch { /* storage off */ } },
};

/* #topup: put naira or dollars in the wallet. Card, bank transfer or mobile money through Bachs; the wallet is credited when Bachs confirms. */
export default function TopUp() {
  const { S, a } = useStore();
  const [why] = useState(() => { const v = walletFor.take(); if (v) walletFor.set(v); return v; });
  const [cur, setCur] = useState<Cur>(() => (why?.cur === 'USD' ? 'USD' : why?.cur === 'NGN' ? 'NGN' : (S.wallet?.balance?.USD || 0) > 0 && !(S.wallet?.balance?.NGN) ? 'USD' : 'NGN'));
  const need = why?.need && (why.cur || 'USD') === cur ? Math.max(0, why.need - (S.wallet?.balance?.[cur] || 0)) : 0;
  const [amt, setAmt] = useState(() => (why?.need ? String(Math.ceil(why.need / 100)) : '')), [busy, setBusy] = useState(false), [bank, setBank] = useState<TopupRes['topup'] | null>(null);
  const cents = Math.round((+amt || 0) * 100), min = cur === 'NGN' ? 10000 : 100;
  const pickCur = (c: Cur) => { setCur(c); setAmt(''); };
  const start = async (method?: 'bank') => {
    if (cents < min) return a.toast('Top up at least ' + money(min, cur));
    setBusy(true);
    const r = await a.run(() => api<TopupRes>('/squad/wallet/topups', { method: 'POST', body: { amount_cents: cents, currency: cur, ...(method ? { method } : {}) } }));
    if (!r) return setBusy(false);
    if (why) afterTopup.set(why);
    if (r.checkout_url) { track('checkout opened', { currency: cur, amount: cents / 100, for: why?.publish ? 'listing' : why?.who ? 'creator' : 'wallet' }, true); setTimeout(() => { location.href = r.checkout_url!; }, 150); return; } // Bachs' checkout page; it comes back to #wallet/paid-<id>
    setBusy(false); setBank(r.topup); a.loadWallet();
  };

  if (bank) return (
    <Page crumb="Top up" onBack={() => go('wallet')} bar={<Button size="lg" block onClick={() => go(why?.back || 'wallet')}>{why?.back ? 'Back' : 'Back to wallet'}</Button>}>
      <div className="mx-auto flex w-full max-w-md flex-col gap-6">
        <PageTitle h="Almost there" p="Send the money by bank transfer with this reference. Your wallet is credited as soon as it lands." className="!mb-0" />
        <Card>
          <Rows rows={[['Amount', <b key="a" className="tnum">{money(bank.amount_cents, bank.currency)}</b>], ['Reference', <button key="r" onClick={() => { navigator.clipboard?.writeText(bank.reference); a.toast('Copied'); }} className="inline-flex items-center gap-1.5 font-mono font-bold text-army">{bank.reference}<Ic.Copy width="14" height="14" /></button>]]} />
        </Card>
        <p className="flex gap-2 text-small text-ink-soft"><Ic.Shield width="18" height="18" className="shrink-0 text-army" />Our team confirms each bank transfer by hand, usually the same day.</p>
      </div>
    </Page>
  );
  return (
    <Page crumb="Top up" onBack={() => go(why?.back || 'wallet')} barDesktop bar={<Button size="lg" block disabled={busy} onClick={() => start()}>{busy ? 'Opening checkout…' : 'Pay ' + (cents ? money(cents, cur) : '')}</Button>}>
      <div className="mx-auto flex w-full max-w-md flex-col gap-6">
        <PageTitle h="Top up your wallet" p="Your wallet pays for listings and for the creators you take on." className="!mb-0" />
        {why?.publish ? <div className="flex gap-3 rounded-card bg-[#ffd59a]/10 p-4 text-small text-[#ffd59a]"><Ic.Tag width="20" height="20" className="shrink-0" /><span>Publishing <b>{why.title}</b> costs {money(why.need, why.cur || 'USD')}. It's saved as a draft and goes live as soon as you've paid.</span></div>
          : !!why?.need && <div className="flex gap-3 rounded-card bg-[#ffd59a]/10 p-4 text-small text-[#ffd59a]"><Ic.Wallet width="20" height="20" className="shrink-0" /><span>{why.who ? 'Taking on ' + why.who : 'This'} needs {money(why.need, why.cur || 'USD')} in your wallet.</span></div>}
        <Card>
          <Field label="Currency"><Segmented value={cur} onChange={pickCur} items={[['NGN', '₦ Naira'], ['USD', '$ Dollars']]} /></Field>
          <div className="mt-5 grid grid-cols-4 gap-2">{PRESETS[cur].map((p) => <button key={p} onClick={() => setAmt(String(p / 100))} className={cx('h-12 rounded-xl text-small font-semibold transition', cents === p ? 'bg-army text-onarmy' : 'border border-cream-300 hover:border-ink-soft')}>{money(p, cur)}</button>)}</div>
          <div className="mt-5" /><Field label="Amount" help={need > 0 ? 'You need ' + money(need, cur) + ' more.' : undefined}><Input type="number" min="1" step="1" pre={SYM[cur].trim()} value={amt} onChange={(e) => setAmt(e.target.value)} placeholder={cur === 'NGN' ? '3000' : '8'} /></Field>
        </Card>
        <p className="flex gap-2 text-small text-ink-soft"><Ic.Shield width="18" height="18" className="mt-0.5 shrink-0 text-army" /><span>Pay by card, bank transfer or mobile money on Bachs' secure checkout. <button className="font-semibold text-army hover:underline" disabled={busy} onClick={() => start('bank')}>Or send a bank transfer we confirm by hand.</button></span></p>
      </div>
    </Page>
  );
}
