import { useEffect, useState } from 'react';
import { useStore } from '../lib/store';
import { api } from '../lib/api';
import { go } from '../lib/router';
import { money, day } from '../lib/data';
import { Page, Card, Button, Empty, Ic, Spinner, cx } from '../ui/index';

type Money = { currency: string; count: number; gross_cents: number; yours_cents: number };
type Item = {
  id: string; name: string; kind: string | null; author: string | null; status: 'pending' | 'approved' | 'rejected' | null; note: string | null; pwyw: boolean; price_cents: number | null; currency: string;
  image: string | null; readers: number; finished: number; downloads: number; clicks: Record<string, number>; donations: Money[]; sales: Money[]; reviews: { count: number; average: number | null };
  links: { page: string; reader: string; edit: string }; created_at: number; updated_at: number;
};
const STATUS = { approved: ['Live', 'bg-sage text-ink'], pending: ['Being checked', 'bg-gold/30 text-ink'], rejected: ['Not accepted', 'bg-ember/15 text-ember'] } as const;
const CLICK: [string, string][] = [['give', 'Pay what you want'], ['review', 'Review'], ['goodreads', 'Goodreads'], ['sponsor', 'Sponsor'], ['download', 'Download'], ['list', 'List your book']];
const total = (m: Money[]) => m.reduce((a, x) => { a[x.currency] = (a[x.currency] || 0) + x.yours_cents; return a; }, {} as Record<string, number>);
const show = (t: Record<string, number>) => Object.entries(t).map(([c, v]) => money(v, c)).join(' + ') || money(0);

/* #books: the author's home. Their books with where they live and what they have done; their other products below. */
export default function Books({ open }: { open?: string }) {
  const { a } = useStore();
  const [items, setItems] = useState<Item[] | null>(null);
  useEffect(() => { if (a.me) api<{ products: Item[] }>('/library/mine').then(r => setItems(r.products)).catch(() => setItems([])); }, [!!a.me]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!a.me) return <Page crumb="My books"><Empty icon={<Ic.Me />} title="Your books live here" text="Sign in to list a book and see who reads it." action={<Button onClick={() => go('list')}>List your book</Button>} /></Page>;
  if (!items) return <Page crumb="My books"><Spinner /></Page>;
  const books = items.filter(x => x.status), other = items.filter(x => !x.status);
  const all = { readers: books.reduce((n, b) => n + b.readers, 0), downloads: books.reduce((n, b) => n + b.downloads, 0), paid: show(total(books.flatMap(b => [...b.donations, ...b.sales]))) };
  return (
    <Page crumb="My books" right={<Button size="sm" onClick={() => go('list')}><Ic.Plus width="16" height="16" />List a book</Button>}>
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
        <h1 className="font-display text-[40px] uppercase leading-[.95] sm:text-[52px]">My books</h1>
        {!books.length ? <Empty icon={<Ic.Plus />} title="List your first book" text="It's free. We check it, share it in 300+ reader communities, and put pay links inside it." action={<Button onClick={() => go('list')}>List it</Button>} /> : <>
          <div className="grid grid-cols-3 gap-3">{([[all.readers, 'Readers'], [all.downloads, 'Downloads'], [all.paid, 'Paid to you']] as [number | string, string][]).map(([v, l]) =>
            <div key={l} className="rounded-2xl border border-cream-200 bg-paper p-4"><div className="tnum text-[22px] font-bold">{v}</div><div className="text-caption text-ink-soft">{l}</div></div>)}</div>
          {books.map(b => <BookCard key={b.id} b={b} open={open === b.id} />)}
        </>}
        {!!other.length && <section className="flex flex-col gap-3">
          <h2 className="mt-4 text-[17px] font-bold">Your other products</h2>
          {other.map(p => (
            <button key={p.id} onClick={() => go('product/' + p.id)} className="flex items-center gap-3 rounded-2xl border border-cream-200 bg-paper p-3 text-left hover:border-cream-300">
              <Cover src={p.image} name={p.name} small />
              <span className="min-w-0 flex-1"><b className="block [overflow-wrap:anywhere]">{p.name}</b><span className="text-caption text-ink-soft">{p.kind || 'Product'} · {p.sales.length ? show(total(p.sales)) + ' sold' : 'No sales yet'}</span></span>
              <Ic.Chev width="18" height="18" />
            </button>))}
        </section>}
      </div>
    </Page>
  );
}

const Cover = ({ src, name, small }: { src: string | null; name: string; small?: boolean }) => (
  <span className={cx('grid shrink-0 place-items-center overflow-hidden rounded-xl bg-army text-center font-display uppercase leading-none text-onarmy', small ? 'h-14 w-11 text-[9px]' : 'h-28 w-20 text-[11px]')}>
    {src ? <img src={src} alt="" className="h-full w-full object-cover" /> : <span className="p-1">{name.slice(0, 24)}</span>}
  </span>);

function BookCard({ b, open }: { b: Item; open: boolean }) {
  const { a } = useStore();
  const [more, setMore] = useState(open);
  useEffect(() => { if (open) document.getElementById('b-' + b.id)?.scrollIntoView({ block: 'start' }); }, [open, b.id]);
  const [label, tone] = STATUS[b.status!];
  const copy = (t: string) => navigator.clipboard?.writeText(t).then(() => a.toast('Link copied'), () => a.toast(t));
  const live = b.status === 'approved';
  const donated = b.donations.reduce((n, d) => n + d.count, 0);
  return (
    <Card className="scroll-mt-20" as="div">
      <div id={'b-' + b.id} className="flex gap-4">
        <Cover src={b.image} name={b.name} />
        <div className="min-w-0 flex-1">
          <span className={cx('inline-flex rounded-full px-2.5 py-0.5 text-caption font-semibold', tone)}>{label}</span>
          <b className="mt-1.5 block text-[18px] leading-tight [overflow-wrap:anywhere]">{b.name}</b>
          <span className="text-small text-ink-soft">{b.author ? 'by ' + b.author + ' · ' : ''}listed {day(b.created_at)}</span>
          {b.status === 'rejected' && b.note && <p className="mt-2 rounded-xl bg-ember/10 p-2.5 text-small">{b.note}</p>}
          {b.status === 'pending' && <p className="mt-2 text-small text-ink-soft">We read every book before it goes live, usually within a day. You can preview the reader now.</p>}
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {([[b.readers, 'Readers'], [b.finished, 'Finished it'], [b.downloads, 'Downloads'], [b.reviews.count ? `${b.reviews.average}★ (${b.reviews.count})` : '—', 'Reviews']] as [number | string, string][]).map(([v, l]) =>
          <div key={l} className="rounded-xl bg-cream-100 px-3 py-2"><div className="tnum font-bold">{v}</div><div className="text-caption text-ink-soft">{l}</div></div>)}
      </div>
      <div className="mt-2 rounded-xl bg-cream-100 px-3 py-2 text-small"><b className="tnum">{show(total([...b.donations, ...b.sales]))}</b> <span className="text-ink-soft">paid to you{donated ? ` from ${donated} reader${donated === 1 ? '' : 's'}` : ''}{b.pwyw ? '' : ' · pay what you want is off'}</span></div>
      <div className="mt-4 flex flex-col gap-2">
        {([[b.links.page, 'Book page', 'Share this one in groups: it opens with the first pages'], [b.links.reader, 'Free reader', 'Straight into chapter one']] as [string, string, string][]).map(([u, l, h]) => (
          <div key={l} className={cx('flex items-center gap-2 rounded-xl border border-cream-200 p-2.5', !live && 'opacity-60')}>
            <span className="min-w-0 flex-1"><b className="block text-small">{l}</b><span className="block truncate font-mono text-caption text-ink-soft">{u.replace(/^https?:\/\//, '')}</span><span className="block text-caption text-ink-faint">{live ? h : 'Works once the book is live'}</span></span>
            <Button size="sm" tone="secondary" onClick={() => copy(u)}>Copy</Button>
            <a href={u} target="_blank" rel="noopener" className="grid h-9 w-9 place-items-center rounded-full border border-cream-300" aria-label={'Open the ' + l.toLowerCase()}><Ic.Visit width="16" height="16" /></a>
          </div>))}
      </div>
      {more && <div className="mt-4">
        <div className="mb-2 text-small font-semibold">Clicks on the pages inside your book</div>
        <div className="flex flex-wrap gap-2">{CLICK.map(([k, l]) => <span key={k} className="rounded-full bg-cream-100 px-3 py-1 text-caption"><b className="tnum">{b.clicks[k] || 0}</b> {l}</span>)}</div>
      </div>}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button size="sm" tone="secondary" onClick={() => setMore(!more)}>{more ? 'Less' : 'More numbers'}</Button>
        <Button size="sm" tone="secondary" onClick={() => go('product/' + b.id)}>Edit the book</Button>
      </div>
    </Card>
  );
}
