// The free library, end to end: an author lists a book (accepting the licence), it stays hidden until an admin approves
// it, then anyone can read it on the site; a reader gets it free with their email and downloads it stamped with the
// sponsor, "pay what you want" and review pages; clicks come back through /go/; a reader pays what they want; the page,
// the shelf and the sitemap show it.
//   BASE=http://localhost:8787 node test/library.mjs   (local: PAYMENTS_MODE=fake, ADMIN_EMAILS has admin@thebes.local)
import { unzipSync, strFromU8 } from 'fflate';
import { PDFDocument } from 'pdf-lib';
import { makeEpub } from './fixtures/make-epub.mjs';
const BASE = process.env.BASE || 'http://localhost:8787';
let pass = 0, failed = 0;
const ok = (name, cond, info = '') => { cond ? pass++ : failed++; console.log(`${cond ? '✓' : '✗'} ${name}${cond ? '' : '  ' + String(info).slice(0, 400)}`); };
const TAG = Date.now().toString(36);
function person() {
  const jar = new Map();
  const req = async (p, opts = {}) => {
    const r = await fetch(BASE + p, { redirect: 'manual', ...opts, headers: { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '), ...(typeof opts.body === 'string' ? { 'content-type': 'application/json' } : {}), ...(opts.headers || {}) } });
    for (const c of r.headers.getSetCookie?.() || []) { const [kv] = c.split(';'); const [k, ...v] = kv.split('='); v.join('=') ? jar.set(k.trim(), v.join('=')) : jar.delete(k.trim()); }
    return r;
  };
  const j = async (p, opts) => { const r = await req(p, opts); const b = await r.json().catch(() => ({})); return { status: r.status, body: b, ...b }; };
  const call = (m) => (p, b) => j(p, { method: m, body: JSON.stringify(b || {}) });
  return { req, jar, get: (p) => j(p), post: call('POST'), patch: call('PATCH'), del: call('DELETE') };
}
async function signIn(who, email) { const s = await who.post('/api/auth/start', { email }); const l = new URL(s.body.link); return (await who.req(l.pathname + l.search)).status === 302; }
const html = async (who, p) => { const r = await who.req(p); return { status: r.status, text: await r.text() }; };

const author = person(), admin = person(), reader = person(), anon = person();
ok('everyone signs in', (await Promise.all([signIn(author, `lib-a-${TAG}@ex.com`), signIn(admin, 'admin@thebes.local'), signIn(reader, `lib-r-${TAG}@ex.com`)])).every(Boolean));
await author.post('/api/squad/sellers', {});
const P = (await author.post('/api/squad/products', { name: `The Long Way Home ${TAG}`, description: 'A novel about a long journey home, told one river at a time.', category: 'digital', details: { kind: 'ebook' } })).product.id;
const up = async (role, name, type, bytes) => { const f = new FormData(); f.set('role', role); f.set('file', new Blob([bytes], { type }), name); const x = await author.req(`/api/shop/products/${P}/files`, { method: 'POST', body: f }); return { status: x.status, ...(await x.json()) }; };

// ---------- listing it ----------
let r = await author.post(`/api/shop/products/${P}/library`, { author: 'Ada Writer', accept: { rights: true, free: true, kdp: true } });
ok('a book with no file cannot be listed', r.status === 400 && r.code === 'no_book', JSON.stringify(r.body));
const epub = await up('deliverable', 'long-way-home.epub', 'application/epub+zip', makeEpub());
const pd = await PDFDocument.create(); for (let i = 0; i < 4; i++) pd.addPage([420, 595]).drawText('page ' + (i + 1), { x: 40, y: 500 });
const pdf = await up('deliverable', 'long-way-home.pdf', 'application/pdf', await pd.save());
ok('the EPUB and the PDF upload', epub.status === 201 && pdf.status === 201, JSON.stringify(epub));
r = await author.post(`/api/shop/products/${P}/library`, { author: 'Ada Writer', accept: { rights: true, free: true } });
ok('the licence must be accepted in full', r.status === 400 && r.code === 'licence', JSON.stringify(r.body));
r = await author.post(`/api/shop/products/${P}/library`, { author: 'Ada Writer', goodreads_url: 'https://evil.example/x', accept: { rights: true, free: true, kdp: true } });
ok('a Goodreads link must be on goodreads.com', r.status === 400, JSON.stringify(r.body));
r = await author.post(`/api/shop/products/${P}/library`, { author: 'Ada Writer', goodreads_url: 'https://www.goodreads.com/book/show/1', tags: 'Fiction, Adventure', pwyw: true, suggest_cents: 300, accept: { rights: true, free: true, kdp: true } });
ok('the author lists it: pending, read into 5 parts', r.status === 200 && r.library.status === 'pending' && r.library.chapters === 5 && r.library.epub && r.library.pdf, JSON.stringify(r.body));

// ---------- hidden until approved ----------
ok('the public cannot see it yet', (await anon.get(`/api/shop/p/${P}`)).status === 404 && (await html(anon, `/p/${P}`)).status === 404 && (await html(anon, `/read/${P}`)).status === 404 && (await anon.get(`/api/books/${P}`)).status === 404);
ok('nobody can get it yet', (await reader.post(`/api/shop/p/${P}/checkout`, { email: 'x@ex.com' })).status === 404);
ok('the author can preview it in the reader', (await author.get(`/api/books/${P}`)).status === 200 && (await html(author, `/read/${P}`)).status === 200);
ok('a reader cannot approve it', (await reader.post(`/api/admin/library/${P}`, { action: 'approve' })).status === 403);
r = await admin.get('/api/admin/library?status=pending');
ok('it waits in the admins\' queue with its licence', r.status === 200 && r.items.some((x) => x.id === P && x.licence.version && x.author === 'Ada Writer'), JSON.stringify(r.body).slice(0, 300));
r = await admin.post(`/api/admin/library/${P}`, { action: 'approve', sponsor: { name: 'Riverboat Tea', url: 'https://riverboat.example/tea', line: 'Tea for long journeys.' } });
ok('an admin approves it, with a sponsor', r.body.ok === true && r.body.status === 'approved', JSON.stringify(r.body));

// ---------- reading it on the site ----------
r = await anon.get(`/api/books/${P}`);
ok('anyone opens it: its parts, the author, pay what you want, the sponsor', r.status === 200 && r.book.chapters.length === 5 && r.book.chapters[2].title === 'Leaving' && r.book.author === 'Ada Writer' && r.book.pwyw && r.book.sponsor?.name === 'Riverboat Tea', JSON.stringify(r.body).slice(0, 300));
const ch = await html(anon, `/api/books/${P}/c/2`);
ok('a chapter is clean: no scripts, styles, handlers or forms; images and links rewritten', ch.status === 200 && !/<script|<style|onclick|onerror|javascript:|<form|<input/i.test(ch.text) && /src="\/api\/books\/[^"]+\/a\/OEBPS%2Fimages%2Fmap\.png"/.test(ch.text) && /href="#c4"/.test(ch.text), ch.text.slice(0, 300));
const img = ch.text.match(/src="([^"]+)"/)[1];
ok('its image is served', (await anon.req(img.replace(/&amp;/g, '&'))).status === 200);
ok('the reader page opens, not indexed', await html(anon, `/read/${P}`).then((x) => x.status === 200 && /noindex/.test(x.text) && /\/api\/books\//.test(x.text)));
r = await anon.post(`/api/books/${P}/progress`, { reader: 'abcdefghijkl12', chapter: 2, progress: .4 });
await anon.post(`/api/books/${P}/progress`, { reader: 'abcdefghijkl12', chapter: 4, progress: 1 });
await reader.post(`/api/books/${P}/progress`, { chapter: 1, progress: .1 });
ok('readers are counted once each', r.status === 200);
ok('a reader id must look like one', (await anon.post(`/api/books/${P}/progress`, { reader: 'x' })).status === 400);

// ---------- the book page, the shelf, the sitemap ----------
let pg = await html(anon, `/p/${P}`);
ok('its page is a Book: author, free, the opening to read, read and download buttons', pg.status === 200 && /"@type":"Book"/.test(pg.text) && /"isAccessibleForFree":true/.test(pg.text) && /Read the opening/.test(pg.text) && /Sentence 1 of a long chapter/.test(pg.text) && /href="\/read\//.test(pg.text) && /2 readers/.test(pg.text), pg.text.slice(0, 200));
pg = await html(anon, '/books/');
ok('the free books shelf lists it, with its tags', pg.status === 200 && pg.text.includes(`/p/${P}`) && /href="\/books\/fiction\/"/.test(pg.text));
ok('and so does its tag\'s shelf', (await html(anon, '/books/adventure/')).text.includes(`/p/${P}`));
ok('the sitemap has the shelves', /\/books\/fiction\//.test((await html(anon, '/sitemap.xml')).text));

// ---------- getting it free, downloading it stamped ----------
r = await reader.post(`/api/shop/p/${P}/checkout`, {});
ok('a reader gets it free at once', r.status === 200 && r.owned && !!r.token, JSON.stringify(r.body));
const TOKEN = r.token;
r = await reader.get(`/api/shop/p/${P}`);
const ef = r.product.files.find((f) => f.name.endsWith('.epub')), pf = r.product.files.find((f) => f.name.endsWith('.pdf'));
ok('its page counts the download and links the reader', r.product.library?.downloads === 1 && r.product.library.readers === 2 && r.product.library.read_url === `/read/${P}`, JSON.stringify(r.product.library));
const dl = await reader.req(ef.url + '&download=1');
const z = unzipSync(new Uint8Array(await dl.arrayBuffer())), names = Object.keys(z), opf = strFromU8(z['OEBPS/content.opf']);
const order = [...opf.matchAll(/idref="([^"]+)"/g)].map((m) => m[1]);
ok('the EPUB comes stamped: mimetype first, the sponsor up front, pay-what-you-want in the middle, review and the rest at the end', dl.status === 200 && names[0] === 'mimetype' && order[1].startsWith('gs-sponsor') && order.some((x) => x.startsWith('gs-give')) && order.slice(-3).some((x) => x.startsWith('gs-review')), order.join(','));
const give = strFromU8(z[names.find((n) => /gs-give/.test(n))]);
const link = give.match(/href="(https?:\/\/[^"]+\/go\/give\/[^"]+)"/)?.[1];
ok('its links are tied to this copy', !!link && /\/go\/give\/[^/]+\/ag-/.test(link), give.slice(0, 300));
const pdl = await reader.req(pf.url + '&download=1'), stampedPdf = await PDFDocument.load(new Uint8Array(await pdl.arrayBuffer()));
ok('the PDF comes stamped too: 4 pages + 5', pdl.status === 200 && stampedPdf.getPageCount() === 9, stampedPdf.getPageCount());
ok('someone without the book cannot download it', (await anon.req(`/api/shop/p/${P}/file/${ef.id}`)).status === 403);
ok('the reader of a PDF-only book gets the stamped PDF inline', (await anon.req(`/api/books/${P}/pdf`)).status === 200);

// ---------- clicks come back ----------
const go = await anon.req(new URL(link).pathname);
ok('the pay-what-you-want link opens the book\'s page at the payment', go.status === 302 && go.headers.get('location') === `/app/#p/${P}/give`, go.headers.get('location'));
ok('the sponsor link goes to the sponsor', (await anon.req(`/go/sponsor/${P}?from=reader`)).headers.get('location') === 'https://riverboat.example/tea');
ok('the Goodreads link goes to Goodreads', (await anon.req(`/go/goodreads/${P}?from=reader`)).headers.get('location') === 'https://www.goodreads.com/book/show/1');
ok('a made-up slot goes home', (await anon.req(`/go/steal/${P}`)).headers.get('location') === '/');

// ---------- pay what you want ----------
ok('too little is refused', (await anon.post(`/api/shop/p/${P}/give`, { amount_cents: 50, currency: 'USD', email: 'fan@ex.com' })).status === 400);
r = await anon.post(`/api/shop/p/${P}/give`, { amount_cents: 500, currency: 'USD', email: `fan-${TAG}@ex.com` });
ok('a reader pays what they want', r.status === 200 && !!r.checkout_url, JSON.stringify(r.body));
const paid = await anon.req(`/api/payments/fake/${r.order_id}`, { method: 'POST', body: new URLSearchParams({ kind: 'paid' }) });
ok('and comes back to a thank-you', paid.status === 302 && (paid.headers.get('location') || '').endsWith(`/thanks-${r.order_id}`), paid.headers.get('location'));
const o = await anon.get(`/api/shop/orders/${r.order_id}`);
ok('the payment is a paid donation that opens nothing', o.order.status === 'paid' && o.order.kind === 'donation' && !o.order.token, JSON.stringify(o.body));
ok('the author cannot pay for their own book', (await author.post(`/api/shop/p/${P}/give`, { amount_cents: 500, currency: 'USD' })).status === 400);

// ---------- reviews from readers who got it ----------
ok('someone who did not get it cannot review it', (await anon.post(`/api/shop/p/${P}/reviews`, { stars: 5 })).status === 403);
r = await reader.post(`/api/shop/p/${P}/reviews?t=${TOKEN}`, { stars: 5, body: 'Loved the river.' });
ok('a reader who got it reviews it', r.status === 200, JSON.stringify(r.body));
ok('the page shows the rating as a Book', /"aggregateRating"/.test((await html(anon, `/p/${P}`)).text));

// ---------- the author's dashboard ----------
r = await author.get('/api/library/mine');
const mine = r.products?.find((x) => x.id === P);
ok('the dashboard shows the book with its numbers', !!mine && mine.status === 'approved' && mine.readers >= 1 && mine.downloads >= 1 && mine.reviews.count === 1, JSON.stringify(r.body).slice(0, 300));
ok('and what readers paid, less the fee', mine?.donations?.[0]?.yours_cents === 450 && mine.donations[0].count === 1, JSON.stringify(mine?.donations));
ok('and the clicks from inside the book', (mine?.clicks?.give || 0) >= 1, JSON.stringify(mine?.clicks));
ok('and the links to share', mine?.links?.page?.endsWith('/p/' + P) && mine.links.reader.endsWith('/read/' + P));
ok('nobody else sees it', !(await reader.get('/api/library/mine')).products?.some((x) => x.id === P));

// ---------- out of the library ----------  (KEEP=1 leaves the book listed, to look at the screens)
if (process.env.KEEP) console.log('kept book', P); else ok('the author takes it out and it is gone', (await author.del(`/api/shop/products/${P}/library`)).status === 200 && (await anon.get(`/api/books/${P}`)).status === 404);

console.log(`\n${pass} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
