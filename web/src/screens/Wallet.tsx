import { useEffect, useState } from 'react';
import { useStore } from '../lib/store';
import { go } from '../lib/router';
import { api } from '../lib/api';
import { money, day } from '../lib/data';
import { Page, PageTitle, Card, Button, Ic, Empty, Sheet, Field, Input, Textarea, Segmented, Spinner, cx } from '../ui/index';
import { walletFor } from './Applicant';
import { afterTopup } from './TopUp';

const KIND: Record<string, string> = { topup: 'Top-up', hold: 'Held for a job', fee: 'Fee', refund: 'Job cancelled, returned', earning: 'Job done', payout: 'Withdrawal', payout_return: 'Withdrawal cancelled', adjust: 'Adjustment' };

/* #wallet: what you have, what is held in jobs, what is on its way to you, and every movement */
export default function Wallet({ back: ret = '' }: { back?: string }) {
  const { S, a } = useStore();
  // a note about why they're here, unless they just came back from paying (the banner below says it)
  const [why] = useState(() => { const v = walletFor.take(); return /paid-|cancelled-/.test(ret) || v?.publish ? null : v; }), [out, setOut] = useState(false);
  useEffect(() => { if (S.auth === 'in') a.loadWallet(); }, [S.auth]); // eslint-disable-line react-hooks/exhaustive-deps
  const w = S.wallet;
  const [pick, setPick] = useState<string | null>(null);
  const has = (c: string) => !!(w?.balance?.[c] || w?.held?.[c] || w?.incoming?.[c]);
  const cur = pick || (why?.cur) || (has('NGN') || !has('USD') ? 'NGN' : 'USD');
  if (S.auth === 'out') return <Page><PageTitle h="Wallet" tag="get paid, pay creators." /><Empty icon={<Ic.Wallet />} title="Your wallet" text="Sign in to top up and pay creators, or to get paid." action={<Button onClick={() => a.openSignin()}>Sign in</Button>} /></Page>;
  const bal = w?.balance?.[cur] || 0, held = w?.held?.[cur] || 0, incoming = w?.incoming?.[cur] || 0;
  const cancelTopup = async (t: { id: string }) => { if (await a.run(() => api(`/squad/wallet/topups/${t.id}/cancel`, { method: 'POST', body: {} }))) a.loadWallet(); };

  return (
    <Page crumb="Wallet" onBack={why ? () => (why.back ? go(why.back) : go('me')) : undefined}>
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
        <PageTitle h="Wallet" tag="get paid, pay creators." className="!mb-0" />
        {/paid-|cancelled-/.test(ret) && <Returned ret={ret} />}
        <Segmented value={cur} onChange={(v) => setPick(v)} items={[['NGN', '₦ Naira'], ['USD', '$ Dollars']]} />
        {why && <div className="flex gap-3 rounded-card bg-[#ffd59a]/10 p-4 text-small text-[#ffd59a]"><Ic.Wallet width="20" height="20" className="shrink-0" /><span>Top up to take on {why.who} for <b>{why.title}</b>. {why.need ? money(why.need, cur) + ' is held from your wallet when you accept.' : ''}</span></div>}
        <Card>
          <div className="text-[11px] font-bold uppercase tracking-[1.5px] text-ink-faint">Balance</div>
          <div className="tnum mt-2 font-display text-[60px] leading-none">{w ? money(bal, cur) : '…'}</div>
          {(held > 0 || incoming > 0) && <div className="mt-4 grid grid-cols-2 gap-3 text-small">
            {held > 0 && <div className="rounded-xl bg-cream-100 p-3"><div className="text-ink-soft">Held in jobs</div><b className="tnum">{money(held, cur)}</b></div>}
            {incoming > 0 && <div className="rounded-xl bg-sage p-3"><div className="text-army">On its way to you</div><b className="tnum">{money(incoming, cur)}</b></div>}
          </div>}
          <div className="mt-5 flex gap-3">
            {S.role === 'seller' && <Button size="lg" className="flex-1" onClick={() => { if (why) walletFor.set(why); go('topup'); }}><Ic.Plus width="18" height="18" />Top up</Button>}
            <Button size="lg" tone={S.role === 'seller' ? 'secondary' : 'primary'} className="flex-1" disabled={bal < 100} onClick={() => setOut(true)}>Withdraw</Button>
          </div>
        </Card>

        {!!w?.topups?.length && <Card title="Top-ups waiting" sub="Your wallet is credited once the payment lands.">
          <ul className="-my-2">{w.topups.map((t, i) => <li key={t.id} className={cx('flex items-center gap-3 py-3', i && 'border-t border-cream-200')}><div className="min-w-0 flex-1"><b className="tnum">{money(t.amount_cents, t.currency)}</b><div className="text-caption text-ink-soft">Reference {t.reference} · {day(t.created_at)}</div></div><button onClick={() => cancelTopup(t)} className="text-small font-semibold text-ink-soft hover:text-ink">Cancel</button></li>)}</ul>
        </Card>}

        {!!w?.holds?.length && <Card title="Held in jobs" sub="Paid to the creator when the job is done, or returned if it's cancelled.">
          <ul className="-my-2">{w.holds.map((h, i) => <li key={h.id}><button onClick={() => go('deals/' + h.relationship_id)} className={cx('flex w-full items-center gap-3 py-3 text-left', i && 'border-t border-cream-200')}><div className="min-w-0 flex-1"><div className="[overflow-wrap:anywhere] font-semibold">{h.offer_title}</div><div className="[overflow-wrap:anywhere] text-caption text-ink-soft">{h.other} · since {day(h.created_at)}</div></div><b className="tnum">{money(h.amount_cents, h.currency)}</b><Ic.Chev width="16" height="16" className="text-ink-faint" /></button></li>)}</ul>
        </Card>}

        {!!w?.incoming_holds?.length && <Card title="On its way to you" sub="Held for your jobs. It lands in your wallet when the job is marked done.">
          <ul className="-my-2">{w.incoming_holds.map((h, i) => <li key={h.id}><button onClick={() => go('deals/' + h.relationship_id)} className={cx('flex w-full items-center gap-3 py-3 text-left', i && 'border-t border-cream-200')}><div className="min-w-0 flex-1"><div className="[overflow-wrap:anywhere] font-semibold">{h.offer_title}</div><div className="[overflow-wrap:anywhere] text-caption text-ink-soft">{h.other}</div></div><b className="tnum text-army">{money(h.amount_cents, h.currency)}</b></button></li>)}</ul>
        </Card>}

        <Card title="Activity" pad={false} className="overflow-hidden">
          {!w ? <Spinner className="!h-24" />
            : w.entries.length ? <ul>{w.entries.map((e, i) => <li key={e.id} className={cx('flex items-center gap-3 px-5 py-3', i && 'border-t border-cream-200')}>
                <span className={cx('grid h-9 w-9 shrink-0 place-items-center rounded-full', e.amount_cents > 0 ? 'bg-sage text-army' : 'bg-cream-100 text-ink-soft')}>{e.amount_cents > 0 ? <Ic.Plus width="16" height="16" /> : <Ic.Minus width="16" height="16" />}</span>
                <div className="min-w-0 flex-1"><div className="[overflow-wrap:anywhere] text-small font-semibold">{KIND[e.kind] || e.kind}</div><div className="[overflow-wrap:anywhere] text-caption text-ink-soft">{e.note && e.note !== KIND[e.kind] ? e.note + ' · ' : ''}{day(e.created_at)}</div></div>
                <b className={cx('tnum text-small', e.amount_cents > 0 && 'text-army')}>{(e.amount_cents > 0 ? '+' : '−') + money(Math.abs(e.amount_cents), e.currency)}</b></li>)}</ul>
            : <div className="p-5"><Empty icon={<Ic.Wallet />} title="Nothing yet" text="Top up to take on creators. Money you earn lands here too." /></div>}
        </Card>

        {!!w?.payouts?.length && <Card title="Withdrawals"><ul className="-my-2">{w.payouts.map((p, i) => <li key={p.id} className={cx('flex items-center justify-between gap-3 py-3 text-small', i && 'border-t border-cream-200')}><span>{money(p.amount_cents, p.currency)} · {p.method === 'mobile_money' ? 'Mobile money' : p.method === 'bank' ? 'Bank' : 'Crypto'} · {day(p.created_at)}</span><span className={cx('rounded-full px-2.5 py-1 text-caption font-semibold', p.status === 'paid' ? 'bg-sage text-army' : p.status === 'cancelled' ? 'bg-cream-100 text-ink-soft' : 'bg-[#ffd59a]/10 text-[#ffd59a]')}>{p.status === 'requested' ? 'Processing' : p.status === 'paid' ? 'Paid' : 'Cancelled'}</span></li>)}</ul></Card>}
      </div>
      <WithdrawSheet open={out} onClose={() => setOut(false)} max={bal} cur={cur} />
    </Page>
  );
}

/* back from Bachs' checkout: wait for Bachs to confirm, then (if a listing was waiting) publish it */
function Returned({ ret }: { ret: string }) {
  const { a } = useStore();
  const paid = ret.startsWith('paid-'), id = ret.replace(/^(paid|cancelled)-/, '');
  const [st, setSt] = useState<{ status: string; amount_cents: number; currency: string } | null>(null), [tries, setTries] = useState(0), [busy, setBusy] = useState(false);
  const next = afterTopup.peek();
  useEffect(() => {
    if (!paid) { afterTopup.clear(); return; }
    let stop = false;
    const look = async () => {
      const r = await api<{ topup: { status: string; amount_cents: number; currency: string } }>(`/squad/wallet/topups/${id}`).catch(() => null);
      if (stop) return;
      if (r) setSt(r.topup);
      if (r?.topup.status === 'credited') { a.loadWallet(); return; }
      setTries((n) => n + 1);
      if (tries < 40) setTimeout(look, 3000);
    };
    look();
    return () => { stop = true; };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const publish = async () => { if (!next?.offer) return; setBusy(true); const ok = await a.publishDraft(next.offer); setBusy(false); if (ok) { afterTopup.clear(); go('offer/' + next.offer); } };
  if (!paid) return <div className="flex gap-3 rounded-card bg-cream-100 p-4 text-small"><Ic.X width="20" height="20" className="shrink-0 text-ink-soft" /><span>Payment cancelled. Nothing was charged.</span></div>;
  if (st?.status === 'credited') return (
    <div className="flex flex-col gap-3 rounded-card bg-sage p-4 text-small text-army">
      <span className="flex gap-3"><Ic.Check width="20" height="20" className="shrink-0" /><span><b>{money(st.amount_cents, st.currency)}</b> is in your wallet.</span></span>
      {next?.publish && next.offer && <Button onClick={publish} disabled={busy}>{busy ? 'Publishing…' : 'Publish ' + next.title + ' now'}</Button>}
      {!next?.publish && next?.back && <Button tone="secondary" onClick={() => { afterTopup.clear(); go(next.back); }}>Carry on</Button>}
    </div>
  );
  return <div className="flex gap-3 rounded-card bg-[#ffd59a]/10 p-4 text-small text-[#ffd59a]"><Ic.Clock width="20" height="20" className="shrink-0" /><span>{tries >= 40 ? "Bachs hasn't confirmed the payment yet. It'll show here as soon as it does; you don't need to pay again." : 'Payment received. Waiting for Bachs to confirm it…'}</span></div>;
}

function WithdrawSheet({ open, onClose, max, cur }: { open: boolean; onClose: () => void; max: number; cur: string }) {
  const { a } = useStore();
  const [amt, setAmt] = useState(''), [method, setMethod] = useState<'bank' | 'mobile_money' | 'crypto'>('bank'), [details, setDetails] = useState(''), [busy, setBusy] = useState(false);
  const cents = Math.round((+amt || 0) * 100);
  const send = async () => {
    if (cents < 100 || cents > max) return a.toast('Enter an amount between ' + money(100, cur) + ' and ' + money(max, cur));
    if (details.trim().length < 5) return a.toast('Add where the money should go');
    setBusy(true); const r = await a.run(() => api('/squad/wallet/payouts', { method: 'POST', body: { amount_cents: cents, currency: cur, method, details: details.trim() } })); setBusy(false);
    if (r) { a.toast("Withdrawal requested. We'll send it shortly."); a.loadWallet(); onClose(); setAmt(''); }
  };
  return (
    <Sheet open={open} onClose={onClose} title="Withdraw" sub={'Up to ' + money(max, cur) + '.'} footer={<Button size="lg" block disabled={busy} onClick={send}>{busy ? 'Sending…' : cents ? 'Withdraw ' + money(cents, cur) : 'Withdraw'}</Button>}>
      <div className="flex flex-col gap-5">
        <Field label="Amount" aside={<button type="button" className="text-small font-semibold text-army" onClick={() => setAmt((max / 100).toFixed(2))}>All</button>}><Input type="number" min="1" step="0.01" pre={cur === 'NGN' ? '₦' : '$'} placeholder="0.00" value={amt} onChange={(e) => setAmt(e.target.value)} /></Field>
        <Field label="Send it to"><Segmented value={method} onChange={setMethod} items={[['bank', 'Bank'], ['mobile_money', 'Mobile money'], ['crypto', 'USDT/USDC']]} /></Field>
        <Field label={method === 'bank' ? 'Bank, account number and name' : method === 'mobile_money' ? 'Network, number and name' : 'Network and wallet address'}><Textarea rows={3} maxLength={500} value={details} onChange={(e) => setDetails(e.target.value)} placeholder={method === 'bank' ? 'GTBank · 0123456789 · Ama Mensah' : method === 'mobile_money' ? 'MTN · 024 000 0000 · Ama Mensah' : 'USDT on Tron · T…'} /></Field>
      </div>
    </Sheet>
  );
}
