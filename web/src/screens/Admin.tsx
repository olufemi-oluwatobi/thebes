import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../lib/store';
import { api } from '../lib/api';
import { go } from '../lib/router';
import { money, day } from '../lib/data';
import { Page, Card, Button, Tabs, Empty, Ic, Sheet, Input, Pills, Spinner, Segmented, cx } from '../ui/index';
import { platName } from '../ui/creator';
import type { ReactNode } from 'react';

// Rows from the admin API (/api/admin/squad/*). The console shows whatever columns each table returns, so rows stay loosely typed here.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AdminRow = { id: string; [k: string]: any };
type Act = (path: string, body?: object, msg?: string) => Promise<unknown>;
type Tone = 'neutral' | 'good' | 'warn' | 'bad' | 'dark';

/* #admin: the Gorilla Squad console. Overview, the queues only the team works, and every table with its actions. */
const SECTIONS: [string, string][] = [['overview', 'Overview'], ['queues', 'Queues'], ['library', 'Library'], ['tracking', 'Tracking'], ['checks', 'Proof checks'], ['links', 'Links'], ['clicks', 'Clicks'], ['sales', 'Sales'], ['stores', 'Stores'],
  ['users', 'Users'], ['offers', 'Offers'], ['socials', 'Socials'], ['deals', 'Deals'], ['transactions', 'Transactions']];
const ago = (t: number) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? m + 'm ago' : m < 1440 ? Math.round(m / 60) + 'h ago' : day(t); };
const until = (t: number) => { const m = Math.round((t - Date.now()) / 60000); return m <= 0 ? 'due now' : m < 60 ? 'in ' + m + 'm' : 'in ' + Math.round(m / 60) + 'h'; };
const KIND: Record<string, string> = { topup: 'Top-up', hold: 'Job hold', fee: 'Fee', refund: 'Refund', earning: 'Job done', payout: 'Withdrawal', payout_return: 'Withdrawal returned', adjust: 'Adjustment' };
const Spin = () => <Spinner className="!h-24" />;
const Tag = ({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) => <span className={cx('inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-caption font-semibold', { neutral: 'bg-cream-100 text-ink-soft', good: 'bg-sage text-army', warn: 'bg-[#ffd59a]/10 text-[#ffd59a]', bad: 'bg-[#ff8a8a]/10 text-[#ff8a8a]', dark: 'bg-army text-onarmy' }[tone])}>{children}</span>;
const amt = (c: number, cur = 'USD') => (c < 0 ? '−' : '') + money(Math.abs(c || 0), cur);

export default function Admin() {
  const { a } = useStore();
  const [sec, setSec] = useState(() => sessionStorage.getItem('gs_admin') || 'overview');
  const [user, setUser] = useState<string | null>(null);
  useEffect(() => { try { sessionStorage.setItem('gs_admin', sec); } catch { /* storage off */ } }, [sec]);
  if (!a.isAdmin) return <Page crumb="Admin"><Empty icon={<Ic.Shield />} title="Admins only" text="This page is for the Gorilla Squad team." /></Page>;
  const act: Act = async (path, body, msg) => { const r = await a.run(() => api(path, { method: 'POST', body: body || {} })); if (r && msg) a.toast(msg); return r; };
  return (
    <Page crumb="Admin">
      {/* never recorded: people's details, bank accounts and money live here */}
      <div className="ph-no-capture mx-auto flex w-full max-w-6xl flex-col gap-5">
        <h1 className="font-display text-[40px] uppercase leading-[.95] sm:text-[52px]">Console<br /><span className="font-italic text-[30px] normal-case italic text-ink-soft">run the squad.</span></h1>
        <Tabs value={sec} onChange={setSec} items={SECTIONS} />
        {sec === 'overview' && <Overview go={setSec} />}
        {sec === 'queues' && <Queues act={act} />}
        {sec === 'library' && <LibraryQueue act={act} />}
        {sec === 'tracking' && <Tracking go={setSec} act={act} />}
        {sec === 'checks' && <Table name="checks" filters={[['timed', 'Timed (24h)'], ['', 'All'], ['waiting', 'Waiting for the seller'], ['auto', 'Paid automatically'], ['tracked', 'Tracked'], ['rejected', 'Rejected']]}
          head={['Proof', 'Creator', 'Money', '']} row={(r, reload) => [<><b className="block [overflow-wrap:anywhere]">{r.kind}{r.platform ? ' · ' + platName(r.platform) + ' @' + r.handle : ''}</b><span className="block [overflow-wrap:anywhere] text-caption text-ink-soft">{r.offer} · {ago(r.created_at)}</span>
              {r.proof_url && <a href={r.proof_url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="block [overflow-wrap:anywhere] text-caption text-army underline">{r.proof_url}</a>}
              {r.media_id && <a href={'/api/squad/media/' + r.media_id + '/file'} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="block text-caption text-army underline">Open the file</a>}</>,
            <span className="block [overflow-wrap:anywhere] text-small">{r.creator}</span>,
            <span className="flex flex-col gap-1">{r.status === 'verified' ? <b className="tnum text-army">{money(r.amount_cents || 0, r.currency)}</b> : r.auto_amount_cents ? <span className="tnum text-small">{money(r.auto_amount_cents, r.currency)} {r.check_due_at ? until(r.check_due_at) : ''}</span> : null}
              <span><Tag tone={r.status === 'verified' ? 'good' : r.status === 'rejected' ? 'bad' : 'warn'}>{r.status === 'submitted' ? (r.check_due_at ? 'Timed' : 'Waiting') : r.status}</Tag></span></span>,
            <span className="flex justify-end gap-2" onClick={(e) => e.stopPropagation()}>{r.status === 'submitted' && !r.is_tracked && <>
              <Button size="sm" tone="secondary" onClick={async () => { const note = prompt('Why is it rejected? The creator sees this.'); if (note && await act(`/admin/squad/deliveries/${r.id}`, { action: 'reject', note }, 'Rejected')) reload(); }}>Reject</Button>
              <Button size="sm" onClick={async () => (await act(`/squad/deliveries/${r.id}/verify`, r.auto_amount_cents ? { amount_cents: r.auto_amount_cents } : {}, 'Approved')) && reload()}>Approve</Button></>}</span>]}
          onOpen={(r) => go('deals/' + r.relationship_id)} />}
        {sec === 'links' && <Table name="links" filters={[['', 'All'], ['busy', 'With clicks'], ['blocked', 'Blocked']]}
          head={['Link', 'Who', 'Clicks', '']} row={(r, reload) => [<><b className="block [overflow-wrap:anywhere] font-mono">/s/{r.code}</b><span className="block [overflow-wrap:anywhere] text-caption text-ink-soft">{r.offer}</span>{r.destination && <span className="block [overflow-wrap:anywhere] text-caption text-ink-faint">→ {r.destination}</span>}</>,
            <span className="block [overflow-wrap:anywhere] text-small">{r.seller} → {r.creator}</span>,
            <span className="flex flex-wrap gap-1"><Tag tone="good">{r.real_clicks} counted</Tag><Tag>{r.clicks} visits</Tag>{r.bots ? <Tag tone="warn">{r.bots} robots</Tag> : null}{r.sales ? <Tag tone="good">{r.sales} sales</Tag> : null}</span>,
            <span className="flex justify-end" onClick={(e) => e.stopPropagation()}><Button size="sm" tone={r.is_blocked ? 'secondary' : 'danger'} onClick={async () => (await act(`/admin/squad/links/${r.id}`, { action: r.is_blocked ? 'unblock' : 'block' }, r.is_blocked ? 'Link working again' : 'Link stopped counting')) && reload()}>{r.is_blocked ? 'Unblock' : 'Block'}</Button></span>]}
          onOpen={(r) => go('deals/' + r.relationship_id)} />}
        {sec === 'clicks' && <Table name="clicks" filters={[['', 'All'], ['counted', 'Counted'], ['repeat', 'Repeat visits'], ['bots', 'Robots'], ['paid', 'Paid']]}
          head={['Visit', 'Link', 'Counted', '']} row={(r, reload) => [<><b className="block">{ago(r.created_at)}</b><span className="block [overflow-wrap:anywhere] text-caption text-ink-soft">{[r.country, r.referer_host, 'visitor ' + r.visitor].filter(Boolean).join(' · ')}</span></>,
            <><span className="block [overflow-wrap:anywhere] font-mono text-small">/s/{r.code}</span><span className="block [overflow-wrap:anywhere] text-caption text-ink-soft">{r.creator}</span></>,
            <span className="flex flex-wrap gap-1">{r.is_bot ? <Tag tone="warn">Robot</Tag> : r.is_unique ? <Tag tone="good">Counted</Tag> : <Tag>Repeat</Tag>}{r.settled_delivery_id ? <Tag tone="dark">Paid</Tag> : null}</span>,
            <span className="flex justify-end" onClick={(e) => e.stopPropagation()}>{!r.settled_delivery_id && <Button size="sm" tone="secondary" onClick={async () => (await act(`/admin/squad/clicks/${r.id}`, { action: r.is_bot ? 'human' : 'bot' }, r.is_bot ? 'Marked as a person' : 'Marked as a robot')) && reload()}>{r.is_bot ? 'A person' : 'A robot'}</Button>}</span>]} />}
        {sec === 'sales' && <Table name="sales" filters={[['', 'All'], ['waiting', 'Waiting'], ['paid', 'Paid'], ['flagged', 'Flagged'], ['refunded', 'Refunded'], ['unmatched', 'No creator'], ['gumroad', 'Gumroad'], ['amazon', 'Amazon']]}
          head={['Sale', 'Creator', 'Amount', '']} row={(r, reload) => [<><b className="block [overflow-wrap:anywhere]">{r.product_name || r.offer || 'Sale'}</b><span className="block [overflow-wrap:anywhere] text-caption text-ink-soft">{r.source === 'gumroad' ? 'Gumroad (seen)' : 'Amazon (reported)'} · {ago(r.created_at)}</span>{r.flag_reason && <span className="block text-caption text-[#ff8a8a]">{r.flag_reason}</span>}</>,
            <span className="block [overflow-wrap:anywhere] text-small">{r.creator || <i className="text-ink-faint">no creator code</i>}</span>,
            <span className="flex flex-col gap-1"><b className="tnum">{money(r.amount_cents, r.currency)}</b><span className="flex flex-wrap gap-1">{r.orders > 1 && <Tag>{r.orders} orders</Tag>}{r.is_refunded ? <Tag tone="bad">Refunded</Tag> : r.settled_delivery_id ? <Tag tone="good">Paid</Tag> : r.is_flagged ? <Tag tone="bad">Flagged</Tag> : !r.code ? <Tag>No creator</Tag> : <Tag tone="warn">Clearing</Tag>}</span></span>,
            <span className="flex justify-end gap-2" onClick={(e) => e.stopPropagation()}>{r.code && !r.settled_delivery_id && !r.is_refunded && (r.is_flagged
              ? <Button size="sm" tone="secondary" onClick={async () => (await act(`/admin/squad/sales/${r.id}`, { action: 'unflag' }, 'Cleared')) && reload()}>Clear flag</Button>
              : <Button size="sm" tone="danger" onClick={async () => { const note = prompt('Why is this sale held back?'); if (note && await act(`/admin/squad/sales/${r.id}`, { action: 'flag', note }, 'Flagged')) reload(); }}>Flag</Button>)}</span>]} />}
        {sec === 'stores' && <Table name="sources" filters={[['', 'All'], ['gumroad', 'Gumroad'], ['amazon', 'Amazon']]}
          head={['Store', 'Seller', 'Sales', 'Last heard']} row={(r) => [<b>{r.kind === 'gumroad' ? 'Gumroad' : 'Amazon'}</b>, <span className="block [overflow-wrap:anywhere] text-small">{r.seller}</span>, <span className="tnum">{r.sales}</span>, r.last_event_at ? ago(r.last_event_at) : 'never']} />}
        {sec === 'users' && <Table name="users" filters={[['', 'All'], ['sellers', 'Sellers'], ['creators', 'Creators'], ['admin', 'Admins'], ['blocked', 'Blocked'], ['deleted', 'Deleted']]}
          head={['Person', 'Role', 'Wallet', 'Joined']} row={(r) => [<><b className="block [overflow-wrap:anywhere]">{r.display_name || r.email}</b>{r.display_name && <span className="block [overflow-wrap:anywhere] text-caption text-ink-soft">{r.email}</span>}</>,
            <span className="flex flex-wrap gap-1">{r.role === 'admin' && <Tag tone="dark">Admin</Tag>}{r.seller_id && <Tag>Seller</Tag>}{r.marketer_id && <Tag>Creator</Tag>}{r.is_blocked ? <Tag tone="bad">Blocked</Tag> : null}{r.is_deleted ? <Tag tone="bad">Deleted</Tag> : null}</span>,
            <span className="tnum">{money(r.balance_cents || 0)}</span>, day(r.created_at)]} onOpen={(r) => setUser(r.id)} />}
        {sec === 'offers' && <Table name="offers" filters={[['', 'All'], ['open', 'Open'], ['paused', 'Paused'], ['closed', 'Closed'], ['blocked', 'Blocked'], ['deleted', 'Deleted']]}
          head={['Offer', 'Seller', 'Activity', '']} row={(r, reload) => [<><b className="block [overflow-wrap:anywhere]">{r.title}</b><span className="block [overflow-wrap:anywhere] text-caption text-ink-soft">{r.type} · {r.product}{r.job_budget_cents ? ' · ' + money(r.job_budget_cents, r.currency) + ' per creator' : ''}</span></>,
            <button className="[overflow-wrap:anywhere] text-left text-small hover:underline" onClick={(e) => { e.stopPropagation(); setUser(r.seller_user_id); }}>{r.seller}</button>,
            <span className="flex flex-wrap gap-1">{r.is_blocked ? <Tag tone="bad">Removed</Tag> : r.is_deleted ? <Tag tone="bad">Deleted</Tag> : <Tag tone={r.status === 'open' ? 'good' : 'neutral'}>{r.status}</Tag>}<Tag>{r.pending} waiting</Tag><Tag>{r.deals} deals</Tag></span>,
            <span className="flex justify-end gap-2" onClick={(e) => e.stopPropagation()}>{r.is_blocked ? <Button size="sm" tone="secondary" onClick={async () => (await act(`/admin/squad/offers/${r.id}`, { action: 'unblock' }, 'Restored')) && reload()}>Restore</Button> : <Button size="sm" tone="danger" onClick={async () => (await act(`/admin/squad/offers/${r.id}`, { action: 'block' }, 'Removed from the feed')) && reload()}>Remove</Button>}</span>]}
          onOpen={(r) => go('offer/' + r.id)} />}
        {sec === 'socials' && <Table name="socials" filters={[['', 'All'], ['waiting', 'Waiting for a check'], ['verified', 'Verified'], ['unverified', 'Not verified'], ['blocked', 'Blocked']]}
          head={['Account', 'Owner', 'Followers', '']} row={(r, reload) => [<><b className="block [overflow-wrap:anywhere]">{platName(r.platform)} · {r.url ? <a className="underline" href={r.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>@{r.handle}</a> : '@' + r.handle}</b><span className="block text-caption text-ink-soft">{r.is_verified ? 'Verified' : r.verify_requested_at ? 'Look for ' : 'Code '}{!r.is_verified && r.verify_code ? <b className="font-mono text-ink">{r.verify_code}</b> : null}</span></>,
            <button className="[overflow-wrap:anywhere] text-left text-small hover:underline" onClick={(e) => { e.stopPropagation(); setUser(r.owner_user_id); }}>{r.owner}</button>,
            <span className="tnum text-small">{(r.verified_followers ?? r.followers).toLocaleString()} {r.is_verified ? 'verified' : 'claimed'}</span>,
            <span className="flex justify-end gap-2" onClick={(e) => e.stopPropagation()}>{r.is_verified ? <Button size="sm" tone="secondary" onClick={async () => (await act(`/admin/squad/socials/${r.id}`, { action: 'unverify' }, 'Unverified')) && reload()}>Unverify</Button>
              : <Button size="sm" onClick={async () => (await act(`/admin/squad/socials/${r.id}`, { action: 'verify', note: 'checked by admin' }, 'Verified')) && reload()}>Verify</Button>}</span>]} />}
        {sec === 'deals' && <Table name="deals" filters={[['', 'All'], ['active', 'Active'], ['held', 'Money held'], ['ended', 'Ended']]}
          head={['Deal', 'People', 'Money', '']} row={(r, reload) => [<><b className="block [overflow-wrap:anywhere]">{r.offer}</b><span className="text-caption text-ink-soft">{day(r.created_at)}</span></>,
            <span className="block [overflow-wrap:anywhere] text-small">{r.seller} → {r.creator}</span>,
            r.hold_id ? <span className="flex items-center gap-2"><span className="tnum">{money(r.hold_cents, r.currency)}</span><Tag tone={r.hold_status === 'held' ? 'warn' : r.hold_status === 'released' ? 'good' : 'neutral'}>{r.hold_status === 'held' ? 'Held' : r.hold_status === 'released' ? 'Paid' : 'Refunded'}</Tag></span> : <span className="text-caption text-ink-faint">No hold</span>,
            <span className="flex justify-end gap-2" onClick={(e) => e.stopPropagation()}>{r.hold_status === 'held' && <><Button size="sm" tone="secondary" onClick={async () => (await act(`/admin/squad/holds/${r.hold_id}/refund`, {}, 'Refunded to the seller')) && reload()}>Refund</Button><Button size="sm" onClick={async () => (await act(`/admin/squad/holds/${r.hold_id}/release`, {}, 'Paid to the creator')) && reload()}>Job done</Button></>}</span>]}
          onOpen={(r) => go('deals/' + r.id)} />}
        {sec === 'transactions' && <Table name="transactions" filters={[['', 'All'], ['topup', 'Top-ups'], ['hold', 'Holds & fees'], ['earning', 'Job done'], ['payout', 'Withdrawals'], ['refund', 'Refunds'], ['adjust', 'Adjustments']]}
          head={['What', 'Who', 'Amount', 'When']} row={(r) => [<><b className="block">{KIND[r.kind] || r.kind}</b><span className="block [overflow-wrap:anywhere] text-caption text-ink-soft">{r.note}</span></>,
            <button className="[overflow-wrap:anywhere] text-left text-small hover:underline" onClick={(e) => { e.stopPropagation(); setUser(r.user_id); }}>{r.email}</button>,
            <b className={cx('tnum', r.amount_cents > 0 && 'text-army')}>{(r.amount_cents > 0 ? '+' : '') + amt(r.amount_cents, r.currency)}</b>, day(r.created_at)]} />}
      </div>
      <UserSheet id={user} onClose={() => setUser(null)} act={act} />
    </Page>
  );
}

function Overview({ go: to }: { go: (s: string) => void }) {
  const [d, setD] = useState<AdminRow | null>(null);
  useEffect(() => { api('/admin/squad/overview').then(setD).catch(() => {}); }, []);
  if (!d) return <Spin />;
  const tiles: [string, ReactNode, ReactNode, string][] = [
    ['Users', d.users.n, (d.users.week || 0) + ' new this week', 'users'], ['Sellers', d.sellers.n, null, 'users'], ['Creators', d.creators.n, (d.creators.verified || 0) + ' verified', 'users'],
    ['Open offers', d.offers.open || 0, d.offers.n + ' in total', 'offers'], ['Applications waiting', d.applications.n, null, 'offers'], ['Active deals', d.deals.active || 0, d.deals.n + ' in total', 'deals'],
    ['In wallets', money(d.in_wallets), null, 'transactions'], ['Held in jobs', money(d.held.cents), d.held.n + ' jobs', 'queues'],
    ['Top-ups waiting', d.topups.n, money(d.topups.cents), 'queues'], ['Payouts waiting', d.payouts.n, money(d.payouts.cents), 'queues'], ['Account checks', d.checks.n, null, 'queues'], ['Admins', d.admins.n, null, 'users'],
  ];
  return <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{tiles.map(([l, v, sub, sec]) => <button key={l} onClick={() => to(sec)} className="rounded-[20px] border border-cream-200 bg-paper p-4 text-left transition hover:border-cream-300"><div className="text-caption font-semibold uppercase tracking-wider text-ink-faint">{l}</div><div className="tnum mt-2 text-title">{v}</div>{sub && <div className="mt-1 text-caption text-ink-soft">{sub}</div>}</button>)}</div>;
}

/* a searchable, filterable table. On a phone each row is a card. */
function Table({ name, head, row, filters, onOpen }: { name: string; head: string[]; row: (r: AdminRow, reload: () => void) => ReactNode[]; filters: [string, string][]; onOpen?: (r: AdminRow) => void }) {
  const [q, setQ] = useState(''), [st, setSt] = useState(''), [rows, setRows] = useState<AdminRow[] | null>(null), [next, setNext] = useState<number | null>(null), [n, setN] = useState(0);
  const load = async (more: boolean) => {
    const r = await api<{ rows: AdminRow[]; next: number | null }>(`/admin/squad/table/${name}?limit=50${q.trim() ? '&q=' + encodeURIComponent(q.trim()) : ''}${st ? '&status=' + st : ''}${more && next ? '&before=' + next : ''}`).catch(() => null);
    if (!r) return setRows([]);
    setRows((x) => (more ? [...(x || []), ...r.rows] : r.rows)); setNext(r.next);
  };
  useEffect(() => { const t = setTimeout(() => load(false), q ? 300 : 0); return () => clearTimeout(t); }, [q, st, n]); // eslint-disable-line react-hooks/exhaustive-deps
  const reload = () => setN((x) => x + 1);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="sm:w-72"><Input pre={<Ic.Search width="18" height="18" className="text-ink-faint" />} placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div className="no-scrollbar -mx-1 overflow-x-auto px-1"><Pills value={st} onChange={setSt} items={filters} /></div>
      </div>
      <Card pad={false} className="overflow-hidden">
        {!rows ? <Spin /> : !rows.length ? <div className="p-6"><Empty icon={<Ic.Search />} title="Nothing found" text="Try another search or filter." /></div> : <>
          <div className="hidden grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_minmax(0,1.2fr)_auto] gap-4 border-b border-cream-200 px-5 py-3 text-caption font-semibold uppercase tracking-wider text-ink-faint md:grid">{head.map((h, i) => <span key={i} className={i === 3 ? 'text-right' : ''}>{h}</span>)}</div>
          {rows.map((r, i) => { const cells = row(r, reload); return (
            <div key={r.id} role={onOpen ? 'button' : undefined} onClick={() => onOpen?.(r)} className={cx('flex flex-wrap items-center gap-x-4 gap-y-1.5 px-5 py-3.5 md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_minmax(0,1.2fr)_auto] md:gap-4', i && 'border-t border-cream-200', onOpen && 'cursor-pointer hover:bg-white/[.03]')}>
              {cells.map((c, j) => <div key={j} className={cx('min-w-0', j === 0 ? 'w-full md:w-auto' : j === 3 ? 'ml-auto md:text-right' : 'max-w-full text-small')}>{c}</div>)}
            </div>); })}
          {next && <button onClick={() => load(true)} className="w-full border-t border-cream-200 py-3 text-small font-semibold text-army hover:bg-white/[.03]">Load more</button>}
        </>}
      </Card>
    </div>
  );
}

function Queues({ act }: { act: Act }) {
  const [d, setD] = useState<{ holds: AdminRow[]; topups: AdminRow[]; payouts: AdminRow[]; checks: AdminRow[] } | null>(null), [tab, setTab] = useState('jobs');
  const load = () => api('/admin/squad/money').then(setD).catch(() => setD({ holds: [], topups: [], payouts: [], checks: [] }));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const B = (label: string, path: string, body: object, msg: string, tone?: 'secondary' | 'danger') => <Button size="sm" tone={tone} onClick={async () => (await act(path, body, msg)) && load()}>{label}</Button>;
  const item = (key: string, i: number, main: ReactNode, sub: ReactNode, actions: ReactNode) => <li key={key} className={cx('flex flex-col gap-3 py-4 sm:flex-row sm:items-center', i && 'border-t border-cream-200')}><div className="min-w-0 flex-1"><div className="font-semibold">{main}</div><div className="text-small text-ink-soft">{sub}</div></div><div className="flex gap-2">{actions}</div></li>;
  const lists: Record<string, ReactNode[]> | null = d && {
    jobs: d.holds.map((h, i) => item(h.id, i, <>{money(h.amount_cents, h.currency)} · {h.offer_title}</>, <>{h.seller} → {h.other} · held {day(h.created_at)}</>, <>{B('Refund', `/admin/squad/holds/${h.id}/refund`, {}, 'Refunded to the seller', 'secondary')}{B('Job done', `/admin/squad/holds/${h.id}/release`, {}, 'Paid to the creator')}</>)),
    topups: d.topups.map((t, i) => item(t.id, i, <>{money(t.amount_cents, t.currency)} · <span className="font-mono">{t.reference}</span></>, <>{t.who} · {day(t.created_at)}</>, <>{B('Cancel', `/admin/squad/topups/${t.id}/cancel`, {}, 'Cancelled', 'secondary')}{B('Money received', `/admin/squad/topups/${t.id}/credit`, {}, 'Wallet credited')}</>)),
    payouts: d.payouts.map((p, i) => item(p.id, i, <>{money(p.amount_cents, p.currency)} · {p.method === 'mobile_money' ? 'Mobile money' : p.method}</>, <>{p.who} · {p.details}</>, <>{B('Cancel', `/admin/squad/payouts/${p.id}/cancel`, {}, 'Returned to their wallet', 'secondary')}{B('Sent', `/admin/squad/payouts/${p.id}/paid`, {}, 'Marked paid')}</>)),
    accounts: d.checks.map((s, i) => item(s.id, i, <>{platName(s.platform)} · {s.url ? <a className="underline" href={s.url} target="_blank" rel="noreferrer">@{s.handle}</a> : '@' + s.handle}</>, <>{s.who} · look for <b className="font-mono text-ink">{s.verify_code}</b> · {s.followers.toLocaleString()} followers claimed</>, <>{B('Not found', `/admin/squad/socials/${s.id}`, { action: 'unverify' }, 'Request cleared', 'secondary')}{B('Verify', `/admin/squad/socials/${s.id}`, { action: 'verify', note: 'bio code found' }, 'Account verified')}</>)),
  };
  const n = (k: string) => (d?.[({ jobs: 'holds', topups: 'topups', payouts: 'payouts', accounts: 'checks' } as const)[k as 'jobs']] || []).length;
  return (<>
    <Pills value={tab} onChange={setTab} items={[['jobs', 'Jobs · ' + n('jobs')], ['topups', 'Top-ups · ' + n('topups')], ['payouts', 'Payouts · ' + n('payouts')], ['accounts', 'Account checks · ' + n('accounts')]]} />
    {tab === 'payouts' ? <Batches act={act} onChange={load} /> : <Card>{!d || !lists ? <Spin /> : lists[tab]?.length ? <ul className="-my-4">{lists[tab]}</ul> : <Empty icon={<Ic.Check />} title="All clear" text="Nothing waiting here." />}</Card>}
  </>);
}

/* payouts go out in batches: gather the waiting withdrawals of one currency, send them (bank or Bachs), mark the batch paid */
function Batches({ act, onChange }: { act: Act; onChange: () => void }) {
  const [d, setD] = useState<{ batches: AdminRow[]; waiting: AdminRow[] } | null>(null), [open, setOpen] = useState<string | null>(null), [items, setItems] = useState<AdminRow[] | null>(null), [n, setN] = useState(0);
  useEffect(() => { api('/admin/squad/payout-batches').then(setD).catch(() => setD({ batches: [], waiting: [] })); }, [n]);
  useEffect(() => { setItems(null); if (open) api(`/admin/squad/payout-batches/${open}`).then((r) => setItems(r.payouts)).catch(() => setItems([])); }, [open, n]);
  const reload = () => { setN((x) => x + 1); onChange(); };
  const run = async (path: string, body: object, msg: string) => { if (await act(path, body, msg)) reload(); };
  if (!d) return <Spin />;
  const openB = d.batches.filter((b) => b.status === 'open'), done = d.batches.filter((b) => b.status === 'paid');
  return (
    <div className="flex flex-col gap-5">
      <Card title="Waiting to be sent" sub="Withdrawals people have asked for. Start a batch to gather them by currency.">
        {d.waiting.length ? <ul className="-my-2">{d.waiting.map((w, i) => <li key={w.currency} className={cx('flex items-center gap-3 py-3', i && 'border-t border-cream-200')}>
          <div className="min-w-0 flex-1"><b className="tnum">{money(w.total_cents, w.currency)}</b><div className="text-caption text-ink-soft">{w.count} withdrawal{w.count === 1 ? '' : 's'} in {w.currency}</div></div>
          <Button size="sm" onClick={() => run('/admin/squad/payout-batches', { currency: w.currency }, 'Batch started')}>Start {w.currency} batch</Button></li>)}</ul>
          : <Empty icon={<Ic.Check />} title="All clear" text="No withdrawals waiting." />}
      </Card>
      {openB.map((b) => <Card key={b.id} title={`${b.currency} batch · ${money(b.total_cents, b.currency)}`} sub={`${b.count} to pay · started ${day(b.created_at)}. Send these, then mark the batch paid.`}
        action={<a className="text-small font-semibold text-army hover:underline" href={`/api/admin/squad/payout-batches/${b.id}?format=csv`}>Download list</a>}>
        {open !== b.id ? <Button size="sm" tone="secondary" onClick={() => setOpen(b.id)}>Show who to pay</Button>
          : !items ? <Spin /> : <ul className="-my-2">{items.map((p, i) => <li key={p.id} className={cx('flex flex-col gap-2 py-3 sm:flex-row sm:items-center', i && 'border-t border-cream-200')}>
              <div className="min-w-0 flex-1"><b className="tnum">{money(p.amount_cents, p.currency)}</b> · {p.who}<div className="[overflow-wrap:anywhere] text-caption text-ink-soft">{p.method === 'mobile_money' ? 'Mobile money' : p.method} · {p.details}</div></div>
              {p.status === 'requested' ? <span className="flex gap-2"><Button size="sm" tone="secondary" onClick={() => run(`/admin/squad/payout-batches/${b.id}/remove/${p.id}`, {}, 'Moved to the next batch')}>Next batch</Button><Button size="sm" tone="danger" onClick={() => run(`/admin/squad/payouts/${p.id}/cancel`, {}, 'Cancelled, money returned')}>Cancel</Button></span> : <Tag>{p.status}</Tag>}</li>)}</ul>}
        <div className="mt-4"><Button block onClick={() => run(`/admin/squad/payout-batches/${b.id}/paid`, {}, 'Batch marked paid')}>Mark all {b.count} paid</Button></div>
      </Card>)}
      {done.length > 0 && <Card title="Paid batches"><ul className="-my-2">{done.map((b, i) => <li key={b.id} className={cx('flex items-center justify-between gap-3 py-3 text-small', i && 'border-t border-cream-200')}><span><b className="tnum">{money(b.total_cents, b.currency)}</b> · {b.count} paid · {day(b.paid_at)}</span><a className="font-semibold text-army hover:underline" href={`/api/admin/squad/payout-batches/${b.id}?format=csv`}>List</a></li>)}</ul></Card>}
    </div>
  );
}

/* one person in full, with every action */
function UserSheet({ id, onClose, act }: { id: string | null; onClose: () => void; act: Act }) {
  const { a } = useStore();
  const [d, setD] = useState<AdminRow | null | false>(null), [adj, setAdj] = useState({ amount: '', note: '' }), [n, setN] = useState(0), [cur, setCur] = useState<'NGN' | 'USD'>('NGN'), [cr, setCr] = useState({ n: '1', reason: '' });
  useEffect(() => { if (!id) return; setD(null); api<AdminRow>('/admin/squad/users/' + id).then(setD).catch(() => setD(false)); }, [id, n]);
  const reload = () => setN((x) => x + 1);
  const u = d ? d.user : null, bal = (d && d.balance?.[cur]) || 0;
  const doAdj = async (sign: 1 | -1) => {
    const c = Math.round((+adj.amount || 0) * 100) * sign;
    if (!c) return a.toast('Enter an amount');
    if (adj.note.trim().length < 3) return a.toast('Add a reason');
    if (await act(`/admin/squad/users/${id}/adjust`, { amount_cents: c, currency: cur, note: adj.note.trim() }, sign > 0 ? 'Wallet credited' : 'Wallet debited')) { setAdj({ amount: '', note: '' }); reload(); }
  };
  const credits = async (sign: 1 | -1) => {
    const k = Math.round(+cr.n || 0) * sign;
    if (!k) return a.toast('How many free listings?');
    if (cr.reason.trim().length < 3) return a.toast('Add a reason');
    if (await act(`/admin/squad/users/${id}/listing-credits`, { delta: k, reason: cr.reason.trim() }, sign > 0 ? 'Free listings given' : 'Free listings taken back')) { setCr({ n: '1', reason: '' }); reload(); }
  };
  const toggle = (path: string, on: string, offMsg: string, onMsg: string) => act(path, { action: on }, on.startsWith('un') || on === 'restore' ? onMsg : offMsg).then((r) => r && reload());
  return (
    <Sheet open={!!id} onClose={onClose} title={u ? u.display_name || u.email : 'Person'} sub={u ? u.email + ' · joined ' + day(u.created_at) : ''}>
      {d === null ? <Spin /> : d === false || !u ? <p className="text-small">Could not load this person.</p> : (
        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap gap-1.5">{u.role === 'admin' && <Tag tone="dark">Admin</Tag>}{d.seller && <Tag>Seller</Tag>}{d.marketer && <Tag>Creator{d.marketer.country ? ' · ' + d.marketer.country : ''}</Tag>}{u.is_verified && <Tag tone="good">Verified</Tag>}{u.is_blocked && <Tag tone="bad">Blocked</Tag>}{u.is_deleted && <Tag tone="bad">Deleted</Tag>}</div>
          <div className="grid grid-cols-2 gap-2">
            <Button size="sm" tone="secondary" onClick={() => act(`/admin/squad/users/${id}/role`, { role: u.role === 'admin' ? 'user' : 'admin' }, u.role === 'admin' ? 'No longer an admin' : 'Now an admin').then((r) => r && reload())}>{u.role === 'admin' ? 'Remove admin' : 'Make admin'}</Button>
            <Button size="sm" tone="secondary" onClick={() => toggle(`/admin/squad/users/${id}`, u.is_verified ? 'unverify' : 'verify', 'Verified', 'Unverified')}>{u.is_verified ? 'Unverify' : 'Verify'}</Button>
            <Button size="sm" tone="danger" onClick={() => toggle(`/admin/squad/users/${id}`, u.is_blocked ? 'unblock' : 'block', 'Blocked and signed out', 'Unblocked')}>{u.is_blocked ? 'Unblock' : 'Block'}</Button>
            <Button size="sm" tone="danger" onClick={() => toggle(`/admin/squad/users/${id}`, u.is_deleted ? 'restore' : 'delete', 'Deleted', 'Restored')}>{u.is_deleted ? 'Restore' : 'Delete'}</Button>
          </div>

          <section><div className="mb-2 flex items-baseline justify-between"><h4 className="font-semibold">Free listings</h4><b className="tnum font-display text-[26px]">{d.listing_free_left ?? 0}</b></div>
            <div className="grid grid-cols-[1fr_2fr] gap-2"><Input type="number" min="1" step="1" value={cr.n} onChange={(e) => setCr({ ...cr, n: e.target.value })} /><Input placeholder="Reason, e.g. launch promo" value={cr.reason} onChange={(e) => setCr({ ...cr, reason: e.target.value })} /></div>
            <div className="mt-2 grid grid-cols-2 gap-2"><Button size="sm" tone="secondary" onClick={() => credits(-1)}>Take back</Button><Button size="sm" onClick={() => credits(1)}>Give free listings</Button></div>
          </section>

          <section><div className="mb-2 flex items-baseline justify-between"><h4 className="font-semibold">Wallet</h4><b className="tnum font-display text-[26px]">{money(bal, cur)}</b></div>
            <div className="mb-2"><Segmented value={cur} onChange={setCur} items={[['NGN', '₦ Naira'], ['USD', '$ Dollars']]} /></div>
            <div className="grid grid-cols-[1fr_2fr] gap-2"><Input type="number" step="0.01" pre={cur === 'NGN' ? '₦' : '$'} placeholder="0.00" value={adj.amount} onChange={(e) => setAdj({ ...adj, amount: e.target.value })} /><Input placeholder="Reason (shown in their history)" value={adj.note} onChange={(e) => setAdj({ ...adj, note: e.target.value })} /></div>
            <div className="mt-2 grid grid-cols-2 gap-2"><Button size="sm" tone="secondary" onClick={() => doAdj(-1)}>Debit</Button><Button size="sm" onClick={() => doAdj(1)}>Credit</Button></div>
            <ul className="mt-3 max-h-64 overflow-y-auto rounded-xl bg-cream-100">{d.entries.length ? d.entries.map((e: AdminRow, i: number) => <li key={e.id} className={cx('flex items-center gap-3 px-3 py-2 text-small', i && 'border-t border-cream-200')}><span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{KIND[e.kind] || e.kind}{e.note ? ' · ' + e.note : ''}</span><b className={cx('tnum', e.amount_cents > 0 && 'text-army')}>{(e.amount_cents > 0 ? '+' : '') + amt(e.amount_cents, e.currency)}</b><span className="text-caption text-ink-faint">{day(e.created_at)}</span></li>) : <li className="px-3 py-3 text-small text-ink-soft">No transactions.</li>}</ul>
          </section>

          {d.socials.length > 0 && <section><h4 className="mb-2 font-semibold">Accounts</h4><ul className="flex flex-col gap-2">{d.socials.map((s: AdminRow) => <li key={s.id} className="flex items-center gap-2 rounded-xl bg-cream-100 px-3 py-2 text-small"><span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{platName(s.platform)} · @{s.handle} · {(s.verified_followers ?? s.followers).toLocaleString()}{!s.is_verified && s.verify_code ? <> · code <b className="font-mono">{s.verify_code}</b></> : null}</span>
            {s.is_verified ? <Tag tone="good">Verified</Tag> : <Button size="sm" onClick={() => act(`/admin/squad/socials/${s.id}`, { action: 'verify', note: 'checked by admin' }, 'Verified').then((r) => r && reload())}>Verify</Button>}</li>)}</ul></section>}

          {d.offers.length > 0 && <section><h4 className="mb-2 font-semibold">Offers</h4><ul className="flex flex-col gap-2">{d.offers.map((o: AdminRow) => <li key={o.id} className="flex items-center gap-2 rounded-xl bg-cream-100 px-3 py-2 text-small"><button className="min-w-0 flex-1 [overflow-wrap:anywhere] text-left hover:underline" onClick={() => go('offer/' + o.id)}>{o.title}</button>
            {o.is_blocked ? <Button size="sm" tone="secondary" onClick={() => act(`/admin/squad/offers/${o.id}`, { action: 'unblock' }, 'Restored').then((r) => r && reload())}>Restore</Button> : <Button size="sm" tone="danger" onClick={() => act(`/admin/squad/offers/${o.id}`, { action: 'block' }, 'Removed').then((r) => r && reload())}>Remove</Button>}</li>)}</ul></section>}

          {d.deals.length > 0 && <section><h4 className="mb-2 font-semibold">Deals</h4><ul className="flex flex-col gap-1">{d.deals.map((r: AdminRow) => <li key={r.id}><button onClick={() => go('deals/' + r.id)} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-small hover:bg-white/[.03]"><span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{r.offer}</span><Tag>{r.status}</Tag></button></li>)}</ul></section>}
        </div>
      )}
    </Sheet>
  );
}

/* the tracking picture: what the system counted, what is due, and creators whose numbers look wrong */
function Tracking({ go: to, act }: { go: (s: string) => void; act: Act }) {
  const [d, setD] = useState<AdminRow | null>(null), [n, setN] = useState(0);
  useEffect(() => { api('/admin/squad/tracking').then(setD).catch(() => {}); }, [n]);
  if (!d) return <Spin />;
  const tiles: [string, ReactNode, ReactNode, string][] = [
    ['Clicks counted today', d.clicks.real, `${d.clicks.n} visits · ${d.clicks.bots} robots`, 'clicks'], ['Clicks this week', d.week.real, `${d.week.n} visits`, 'clicks'],
    ['Links', d.links.n, null, 'links'], ['Sales recorded', d.sales.orders, `${d.sales.waiting} waiting · ${d.sales.refunded} refunded`, 'sales'],
    ['Proof on a 24h timer', d.checks.due, d.checks.overdue ? d.checks.overdue + ' due now' : 'none due', 'checks'], ['Flagged sales', d.flagged, null, 'sales'], ['Stores connected', d.sources, null, 'stores'],
  ];
  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{tiles.map(([l, v, sub, k]) => (
        <button key={l} onClick={() => to(k)} className="rounded-[20px] border border-cream-200 bg-paper p-4 text-left transition hover:border-cream-300">
          <div className="text-caption text-ink-soft">{l}</div><div className="tnum mt-1 font-display text-[30px] leading-none">{v}</div>{sub && <div className="mt-1 text-caption text-ink-faint">{sub}</div>}</button>))}</div>
      <Card title="Pay what is due" sub="Runs on its own every few minutes. Proof whose 24 hours passed with no flag is paid its fixed fee; counted clicks and sales past the refund window are paid per unit." action={<Button size="sm" onClick={async () => { const r = await act('/admin/squad/tracking/sweep', {}) as { done?: Record<string, number> } | null; if (r?.done) { setN(n + 1); } }}>Run now</Button>}>
        <p className="text-small text-ink-soft">Fixed: stories, posts and reviews. Tracked: clicks on a creator's link, Gumroad sales seen by the store's ping, Amazon orders reported from the seller's Attribution report.</p>
      </Card>
      <Card title="Numbers that look wrong" sub="Creators this week with mostly robots, or many visits from the same people.">
        {d.odd.length ? <ul className="flex flex-col">{d.odd.map((x: AdminRow, i: number) => (
          <li key={x.id} className={cx('flex items-center justify-between gap-3 py-3', i > 0 && 'border-t border-cream-200')}>
            <span className="min-w-0"><b className="block [overflow-wrap:anywhere]">{x.creator}</b><span className="block [overflow-wrap:anywhere] text-caption text-ink-soft">{x.offer} · /s/{x.code}</span></span>
            <span className="flex gap-1"><Tag>{x.total} visits</Tag><Tag tone="good">{x.real} counted</Tag><Tag tone="warn">{x.bots} robots</Tag></span></li>))}</ul>
          : <p className="text-small text-ink-soft">Nothing odd this week.</p>}
      </Card>
    </div>
  );
}

/** the free library: books waiting for review (read them in the reader first), approved ones, rejected ones; set a sponsor */
type LibItem = { id: string; name: string; author: string | null; tags: string[]; goodreads_url: string | null; sponsor: { name: string; url: string; line?: string } | null; status: string; note: string | null;
  licence: { version: string; at: number }; pwyw: boolean; suggest_cents: number | null; currency: string; seller: { name: string; email: string }; updated_at: number; read_url: string };
function LibraryQueue({ act }: { act: Act }) {
  const [status, setStatus] = useState('pending'), [items, setItems] = useState<LibItem[] | null>(null), [sp, setSp] = useState<LibItem | null>(null), [f, setF] = useState({ name: '', url: '', line: '' });
  const load = () => { setItems(null); api<{ items: LibItem[] }>(`/admin/library?status=${status}`).then(r => setItems(r.items)).catch(() => setItems([])); };
  useEffect(load, [status]); // eslint-disable-line react-hooks/exhaustive-deps
  const openSponsor = (x: LibItem) => { setSp(x); setF({ name: x.sponsor?.name || '', url: x.sponsor?.url || '', line: x.sponsor?.line || '' }); };
  return (
    <div className="flex flex-col gap-4">
      <Segmented value={status} onChange={setStatus} items={[['pending', 'Waiting'], ['approved', 'Live'], ['rejected', 'Rejected']]} />
      {!items ? <Spin /> : !items.length ? <Empty icon={<Ic.Shield />} title="Nothing here" text={status === 'pending' ? 'No books are waiting for review.' : 'None yet.'} /> : items.map(x => (
        <Card key={x.id}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <b className="block text-[17px] [overflow-wrap:anywhere]">{x.name}</b>
              <span className="block text-small text-ink-soft">{x.author || 'No author'} · listed by {x.seller.name} ({x.seller.email}) · {ago(x.updated_at)}</span>
              <span className="mt-2 flex flex-wrap gap-1">{x.tags.map(t => <Tag key={t}>{t}</Tag>)}{x.pwyw && <Tag tone="good">Pay what you want{x.suggest_cents ? ' · ' + amt(x.suggest_cents, x.currency) : ''}</Tag>}{x.sponsor && <Tag tone="dark">Sponsor: {x.sponsor.name}</Tag>}</span>
              <span className="mt-2 block text-caption text-ink-faint">Licence {x.licence.version} accepted {x.licence.at ? day(x.licence.at) : '—'}{x.note ? ' · ' + x.note : ''}</span>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <a href={x.read_url} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center rounded-full border border-cream-300 px-3.5 text-[13px] font-semibold">Read it</a>
              <Button size="sm" tone="secondary" onClick={() => openSponsor(x)}>Sponsor</Button>
              {x.status !== 'approved' && <Button size="sm" onClick={async () => (await act(`/admin/library/${x.id}`, { action: 'approve' }, 'Approved: it is live')) && load()}>Approve</Button>}
              {x.status !== 'rejected' && <Button size="sm" tone="danger" onClick={async () => { const note = prompt('Why is it not accepted? The author sees this.'); if (note && await act(`/admin/library/${x.id}`, { action: 'reject', note }, 'Rejected')) load(); }}>Reject</Button>}
            </div>
          </div>
        </Card>))}
      <Sheet open={!!sp} onClose={() => setSp(null)} title="Sponsor" sub="Shown on the front page of every download and in the reader. Leave the name empty to remove it.">
        <div className="flex flex-col gap-3">
          <Input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} placeholder="Sponsor name" />
          <Input value={f.url} onChange={e => setF({ ...f, url: e.target.value })} placeholder="https://" />
          <Input value={f.line} onChange={e => setF({ ...f, line: e.target.value })} placeholder="One line about them" />
          <Button onClick={async () => { if (!sp) return; if (await act(`/admin/library/${sp.id}`, { action: 'sponsor', sponsor: f.name.trim() ? f : null }, 'Saved')) { setSp(null); load(); } }}>Save</Button>
        </div>
      </Sheet>
    </div>
  );
}
