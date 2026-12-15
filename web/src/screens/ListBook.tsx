import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useStore } from '../lib/store';
import { api } from '../lib/api';
import { go } from '../lib/router';
import { track } from '../lib/analytics';
import { Page, PageTitle, Card, Field, Input, Textarea, Switch, Button, Ic, cx } from '../ui/index';

/* #list: one page, one button. The book file, a few words about it, the licence, and it is listed (we check it, then it goes live). */
export default function ListBook() {
  const { a } = useStore();
  const [book, setBook] = useState<File | null>(null), [cover, setCover] = useState<File | null>(null);
  const [name, setName] = useState(''), [author, setAuthor] = useState(a.me?.name || ''), [desc, setDesc] = useState(''), [tags, setTags] = useState('');
  const [pwyw, setPwyw] = useState(true), [suggest, setSuggest] = useState('3'), [gr, setGr] = useState('');
  const [acc, setAcc] = useState({ rights: false, free: false, kdp: false }), [step, setStep] = useState('');
  useEffect(() => { if (a.me?.name && !author) setAuthor(a.me.name); }, [a.me?.name]); // eslint-disable-line react-hooks/exhaustive-deps

  const pickBook = (f?: File) => {
    if (!f) return;
    if (!/\.(epub|pdf)$/i.test(f.name)) return a.toast('The book needs to be an EPUB or a PDF');
    if (f.size > 95 * 1048576) return a.toast('The book is over 95 MB');
    setBook(f); if (!name) setName(f.name.replace(/\.(epub|pdf)$/i, '').replace(/[-_]+/g, ' ').trim());
  };
  const missing = !book ? 'Add the book file' : !name.trim() ? 'Add the title' : !author.trim() ? 'Add the author' : desc.trim().length < 20 ? 'Say what the book is about (a sentence or two)' : !(acc.rights && acc.free && acc.kdp) ? 'Tick the three licence lines' : '';

  const list = async () => {
    if (missing) return a.toast(missing);
    if (!a.me) { try { localStorage.setItem('gs_next', '#list'); } catch { /* storage off */ } return a.openSignin('Sign in to list your book'); }
    try {
      if (!a.hasSeller) { setStep('Setting up your author page…'); await api('/squad/sellers', { method: 'POST', body: {} }); await a.reloadMe(); }
      setStep('Saving the book…');
      const pid = await a.addProduct({ name: name.trim(), desc: desc.trim(), kind: 'ebook', file: cover, sample: !cover });
      if (!pid) { setStep(''); return; }
      setStep('Uploading the file…');
      const fd = new FormData(); fd.set('role', 'deliverable'); fd.set('file', book!);
      const up = await fetch(`/api/shop/products/${pid}/files`, { method: 'POST', body: fd, credentials: 'same-origin' });
      if (!up.ok) throw new Error(((await up.json().catch(() => ({}))) as { error?: string }).error || 'The upload failed');
      setStep('Reading the book…');
      await api(`/shop/products/${pid}/library`, { method: 'POST', body: { author: author.trim(), goodreads_url: gr.trim() || null, tags, pwyw, suggest_cents: pwyw && suggest ? Math.round(Number(suggest) * 100) : null, accept: acc } });
      track('book listed', { product_id: pid, epub: /\.epub$/i.test(book!.name) });
      a.toast('Listed. We check every book, usually within a day, then it goes live.');
      go('books/' + pid);
    } catch (e) { a.toast((e as Error).message); setStep(''); }
  };

  // a plain function, not a component: a component made inside render remounts on every change
  const check = (k: keyof typeof acc, children: ReactNode) => (
    <label key={k} className="flex items-start gap-3 text-small"><input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-army" checked={acc[k]} onChange={e => setAcc({ ...acc, [k]: e.target.checked })} /><span>{children}</span></label>);
  return (
    <Page crumb="List your book" onBack={() => go('books')} width="narrow">
      <PageTitle h="List your book" p="Free to list. We check it, then readers find it in 300+ communities, read it free, and pay what they want." />
      <div className="flex flex-col gap-5">
        <Card title="The book" sub="EPUB is best: it reads chapter by chapter on the site. PDF works too.">
          <label className={cx('flex cursor-pointer items-center gap-4 rounded-2xl border-2 border-dashed p-5', book ? 'border-army/50' : 'border-cream-300 hover:border-army/40')}>
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-cream-100">{book ? <Ic.Check /> : <Ic.Plus />}</span>
            <span className="min-w-0"><b className="block [overflow-wrap:anywhere]">{book ? book.name : 'Choose the EPUB or PDF'}</b><span className="text-small text-ink-soft">{book ? (book.size / 1048576).toFixed(1) + ' MB · tap to change' : 'Up to 95 MB'}</span></span>
            <input type="file" accept=".epub,.pdf,application/epub+zip,application/pdf" className="sr-only" onChange={e => pickBook(e.target.files?.[0])} />
          </label>
          <label className="mt-3 flex cursor-pointer items-center gap-3 text-small font-semibold text-army">
            <Ic.Plus width="16" height="16" />{cover ? 'Cover: ' + cover.name : 'Add a cover image (optional)'}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={e => { const f = e.target.files?.[0]; if (f && f.size > 5 * 1048576) return a.toast('The cover is over 5 MB'); setCover(f || null); }} />
          </label>
        </Card>
        <Card title="About it">
          <div className="flex flex-col gap-4">
            <Field label="Title"><Input value={name} onChange={e => setName(e.target.value)} placeholder="The title on the cover" /></Field>
            <Field label="Author"><Input value={author} onChange={e => setAuthor(e.target.value)} placeholder="Your name or pen name" /></Field>
            <Field label="What is it about?" help="Two or three sentences. This is what readers see first."><Textarea value={desc} onChange={e => setDesc(e.target.value)} placeholder="A woman walks home across three countries…" className="min-h-[96px]" /></Field>
            <Field label="Tags" help="Up to 6, comma separated. Readers browse by these."><Input value={tags} onChange={e => setTags(e.target.value)} placeholder="Fiction, Romance, Africa" /></Field>
            <Field label="Goodreads page" help="Optional. Readers who finish are asked to review it there too."><Input value={gr} onChange={e => setGr(e.target.value)} placeholder="https://www.goodreads.com/book/show/…" /></Field>
          </div>
        </Card>
        <Card title="Getting paid" sub="The book is free to read. Pay links go inside the book and the reader, so readers who love it can pay you.">
          <div className="flex flex-col gap-4">
            <Switch on={pwyw} onChange={setPwyw} label="Pay what you want" sub="Readers pay any amount. You keep it, less our fee." />
            {pwyw && <Field label="Suggested amount (USD)"><Input type="number" min="1" step="1" value={suggest} onChange={e => setSuggest(e.target.value)} /></Field>}
          </div>
        </Card>
        <Card title="The licence">
          <div className="flex flex-col gap-3">
            {check('rights', <>I wrote this book or own the rights to it, and I may give it away.</>)}
            {check('free', <>Gorilla Squad may give it away free, on the site and as downloads, with a sponsor page, a pay-what-you-want page and a review page added, and share it in reader communities. I can take it out at any time.</>)}
            {check('kdp', <>The ebook is not in Amazon KDP Select (which does not allow giving it away elsewhere).</>)}
          </div>
        </Card>
        <Button size="lg" block disabled={!!step} onClick={list}>{step || 'List it'}</Button>
        {missing && !step && <p className="-mt-2 text-center text-small text-ink-soft">{missing}</p>}
      </div>
    </Page>
  );
}
