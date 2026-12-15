// The free library (docs/library.md): authors list books free; readers read them on the site or download them with
// sponsor, "pay what you want" and review pages stamped in; every click on those pages comes back through /go/.
//   POST/DELETE /api/shop/products/:id/library       an author puts a book in (accepting the licence) or takes it out
//   GET  /api/admin/library, POST /api/admin/library/:id   admins approve or reject (and set a sponsor)
//   GET  /api/books/:id, /api/books/:id/c/:n, /api/books/:id/a/*, /api/books/:id/pdf, POST /api/books/:id/progress
//   GET  /read/:id (the reader), /go/:slot/:pid[/:gid] (tracked clicks), /books/ and /books/:tag/ (collections)
import { readEpub, stampPages, stampPdf } from './book.js';

export const LICENCE_VERSION = 'free-library-2026-12';
const KINDS = ['ebook'];
const SLOTS = ['give', 'review', 'list', 'sponsor', 'free', 'download', 'goodreads'];
const SITE = 'https://gorillasquad.xyz';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
const det = (p) => { try { return JSON.parse(p.details || '{}'); } catch { return {}; } };
const slugTag = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
export const libraryVisible = `(p.library_status IS NULL OR p.library_status = 'approved')`;

export function libraryRoutes(app, { needUser, needAdmin, uid, now, HttpError, track }) {
  const DB = (c) => c.env.DB, no = (s, m, code) => { throw new HttpError(s, m, code); };
  const body = async (c) => { try { return await c.req.json(); } catch { return {}; } };
  const origin = (c) => (c.env.APP_URL ? new URL(c.env.APP_URL).origin : new URL(c.req.url).origin);
  const product = (c, id) => DB(c).prepare(`SELECT p.*, s.user_id seller_user_id, u.display_name seller_name, co.name company_name FROM products p JOIN sellers s ON s.id = p.seller_id
    JOIN users u ON u.id = s.user_id LEFT JOIN companies co ON co.id = p.company_id WHERE p.id = ? AND p.is_deleted = 0`).bind(id).first();
  const bookFiles = async (c, pid) => (await DB(c).prepare(`SELECT * FROM product_files WHERE product_id = ? AND role = 'deliverable' AND mime IN ('application/epub+zip', 'application/pdf') ORDER BY position`).bind(pid).all()).results;
  // who may open a book that is not public yet: its author and admins
  const canPreview = (c, p) => { const u = c.get('user'); return !!u && (u.id === p.seller_user_id || u.role === 'admin'); };
  const openBook = async (c, id) => {
    const p = await product(c, id);
    if (!p || p.is_blocked || !p.library_status || (p.library_status !== 'approved' && !canPreview(c, p))) no(404, 'no such book', 'not_found');
    return p;
  };

  // ---------- reading the EPUB into chapters, once, into R2 ----------
  async function extract(c, p) {
    const files = await bookFiles(c, p.id), epub = files.find((f) => f.mime === 'application/epub+zip'), pdf = files.find((f) => f.mime === 'application/pdf');
    if (!epub && !pdf) no(400, 'add the book as an EPUB or a PDF first', 'no_book');
    const book = { epub_file: epub?.id || null, pdf_file: pdf?.id || null, chapters: [], made_at: now() };
    if (epub) {
      const obj = await c.env.BUCKET.get(epub.r2_key); if (!obj) no(404, 'the EPUB file is missing', 'not_found');
      let b; try { b = readEpub(new Uint8Array(await obj.arrayBuffer()), { imageUrl: (path) => `/api/books/${p.id}/a/${encodeURIComponent(path)}` }); }
      catch (e) { no(400, `that EPUB could not be read: ${e.message}`, 'bad_epub'); }
      await Promise.all([
        ...b.chapters.map((ch) => c.env.BUCKET.put(`library/${p.id}/c${ch.n}.html`, ch.html, { httpMetadata: { contentType: 'text/html; charset=utf-8' } })),
        ...Object.entries(b.images).map(([path, bytes]) => c.env.BUCKET.put(`library/${p.id}/a/${path}`, bytes)),
      ]);
      Object.assign(book, { title: b.title, author: b.author, lang: b.lang, excerpt: b.excerpt, excerpt_chapter: b.excerptChapter, chapters: b.chapters.map(({ n, title, words }) => ({ n, title, words })) });
    }
    await c.env.BUCKET.put(`library/${p.id}/book.json`, JSON.stringify(book), { httpMetadata: { contentType: 'application/json' } });
    return book;
  }
  const bookOf = async (c, pid) => { const o = await c.env.BUCKET.get(`library/${pid}/book.json`); return o ? o.json() : null; };

  // ---------- the author: in or out ----------
  app.post('/api/shop/products/:id/library', async (c) => {
    const u = needUser(c), p = await product(c, c.req.param('id')), b = await body(c);
    if (!p || p.seller_user_id !== u.id) no(404, 'no such product of yours', 'not_found');
    const d = det(p);
    if (!KINDS.includes(d.kind)) no(400, 'the free library takes books for now', 'invalid');
    const a = b.accept || {};
    if (!a.rights || !a.free || !a.kdp) no(400, 'accept all three parts of the licence: you own the rights, it is free with sponsor and donate pages, and it is not in KDP Select', 'licence');
    const author = String(b.author || d.author || '').trim().slice(0, 120); if (!author) no(400, 'who wrote it? add the author', 'invalid');
    let goodreads = b.goodreads_url ? String(b.goodreads_url).trim() : null;
    if (goodreads) { try { const g = new URL(goodreads); if (!/(^|\.)goodreads\.com$/.test(g.hostname)) throw 0; goodreads = g.toString(); } catch { no(400, 'the Goodreads link must be a goodreads.com address', 'invalid'); } }
    const tags = [...new Set((Array.isArray(b.tags) ? b.tags : String(b.tags || '').split(',')).map((t) => String(t).trim()).filter(Boolean).map((t) => t.slice(0, 30)))].slice(0, 6);
    const suggest = b.suggest_cents == null || b.suggest_cents === '' ? null : Math.round(Number(b.suggest_cents));
    if (suggest != null && !(suggest >= 0 && suggest <= 10_000_000)) no(400, 'the suggested amount must be 0 or more', 'invalid');
    const book = await extract(c, p);
    const t = now();
    await DB(c).prepare(`UPDATE products SET details = ?, library_status = 'pending', library_note = NULL, licence_version = ?, licence_at = ?, pwyw = ?, suggest_cents = ?, hosted = 1, price_cents = 0, updated_at = ? WHERE id = ?`)
      .bind(JSON.stringify({ ...d, author, goodreads_url: goodreads, tags }), LICENCE_VERSION, t, b.pwyw === false ? 0 : 1, suggest, t, p.id).run();
    track(c, u.id, 'library submitted', { product_id: p.id, chapters: book.chapters.length, epub: !!book.epub_file, pdf: !!book.pdf_file });
    return c.json({ library: { status: 'pending', chapters: book.chapters.length, epub: !!book.epub_file, pdf: !!book.pdf_file } });
  });
  app.delete('/api/shop/products/:id/library', async (c) => {
    const u = needUser(c), p = await product(c, c.req.param('id'));
    if (!p || p.seller_user_id !== u.id) no(404, 'no such product of yours', 'not_found');
    await DB(c).prepare(`UPDATE products SET library_status = NULL, hosted = 0, updated_at = ? WHERE id = ?`).bind(now(), p.id).run();
    return c.json({ ok: true });
  });

  // ---------- admins: approve, reject, sponsor ----------
  app.get('/api/admin/library', async (c) => {
    needAdmin(c);
    const status = ['pending', 'approved', 'rejected'].includes(c.req.query('status')) ? c.req.query('status') : 'pending';
    const rows = (await DB(c).prepare(`SELECT p.id, p.name, p.details, p.library_status, p.library_note, p.licence_version, p.licence_at, p.pwyw, p.suggest_cents, p.currency, p.updated_at, u.display_name seller_name, u.email seller_email
      FROM products p JOIN sellers s ON s.id = p.seller_id JOIN users u ON u.id = s.user_id WHERE p.library_status = ? AND p.is_deleted = 0 ORDER BY p.updated_at DESC LIMIT 200`).bind(status).all()).results;
    return c.json({ items: rows.map((r) => { const d = det(r); return { id: r.id, name: r.name, author: d.author || null, tags: d.tags || [], goodreads_url: d.goodreads_url || null, sponsor: d.sponsor || null, status: r.library_status, note: r.library_note, licence: { version: r.licence_version, at: r.licence_at },
      pwyw: !!r.pwyw, suggest_cents: r.suggest_cents, currency: r.currency, seller: { name: r.seller_name, email: r.seller_email }, updated_at: r.updated_at, read_url: `/read/${r.id}` }; }) });
  });
  app.post('/api/admin/library/:id', async (c) => {
    needAdmin(c); const p = await product(c, c.req.param('id')), b = await body(c);
    if (!p || !p.library_status) no(404, 'no such library book', 'not_found');
    const d = det(p), set = {};
    if ('sponsor' in b) {
      if (!b.sponsor) delete d.sponsor;
      else { let url; try { url = new URL(String(b.sponsor.url)); if (!/^https?:$/.test(url.protocol)) throw 0; } catch { no(400, 'the sponsor needs a web address', 'invalid'); }
        const name = String(b.sponsor.name || '').trim().slice(0, 60); if (!name) no(400, 'the sponsor needs a name', 'invalid');
        d.sponsor = { name, url: url.toString(), line: String(b.sponsor.line || '').trim().slice(0, 200), button: String(b.sponsor.button || '').trim().slice(0, 40) || undefined }; }
      set.details = JSON.stringify(d);
    }
    if (b.action === 'approve') { await extract(c, p); set.library_status = 'approved'; set.library_note = null; set.is_verified = 1; }
    else if (b.action === 'reject') { set.library_status = 'rejected'; set.library_note = String(b.note || '').trim().slice(0, 500) || 'Not accepted'; }
    else if (b.action && b.action !== 'sponsor') no(400, 'action is approve, reject or sponsor', 'invalid');
    const keys = Object.keys(set);
    if (keys.length) await DB(c).prepare(`UPDATE products SET ${keys.map((k) => k + ' = ?').join(', ')}, updated_at = ? WHERE id = ?`).bind(...keys.map((k) => set[k]), now(), p.id).run();
    return c.json({ ok: true, status: set.library_status || p.library_status });
  });

  // ---------- the reader's data ----------
  // the author's dashboard: every product they have, books first, with where it lives and what it has done
  app.get('/api/library/mine', async (c) => {
    const u = needUser(c), db = DB(c);
    const s = await db.prepare('SELECT id FROM sellers WHERE user_id = ? AND is_deleted = 0').bind(u.id).first();
    if (!s) return c.json({ products: [] });
    const rows = (await db.prepare(`SELECT p.id, p.name, p.details, p.category, p.library_status, p.library_note, p.pwyw, p.price_cents, p.currency, p.cover_media_id, a.r2_key image_key, p.created_at, p.updated_at
      FROM products p LEFT JOIN assets a ON a.id = p.image_asset_id WHERE p.seller_id = ? AND p.is_deleted = 0 ORDER BY (p.library_status IS NULL), p.updated_at DESC LIMIT 200`).bind(s.id).all()).results;
    if (!rows.length) return c.json({ products: [] });
    const ids = rows.map((r) => r.id), qs = ids.map(() => '?').join(',');
    const by = async (sql) => { const m = {}; for (const r of (await db.prepare(sql).bind(...ids).all()).results) (m[r.product_id] ||= []).push(r); return m; };
    const [reads, grants, clicks, money, reviews] = await Promise.all([
      by(`SELECT product_id, COUNT(*) n, SUM(progress >= .98) done FROM book_reads WHERE product_id IN (${qs}) GROUP BY product_id`),
      by(`SELECT product_id, COUNT(*) n FROM access_grants WHERE product_id IN (${qs}) GROUP BY product_id`),
      by(`SELECT product_id, slot, COUNT(*) n FROM book_clicks WHERE product_id IN (${qs}) GROUP BY product_id, slot`),
      by(`SELECT product_id, kind, currency, COUNT(*) n, SUM(amount_cents) gross, SUM(seller_cents) yours FROM orders WHERE status = 'paid' AND product_id IN (${qs}) GROUP BY product_id, kind, currency`),
      by(`SELECT product_id, COUNT(*) n, AVG(stars) avg FROM product_reviews WHERE product_id IN (${qs}) GROUP BY product_id`),
    ]);
    const base = new URL(c.req.url).origin;
    return c.json({ products: rows.map((p) => {
      const d = det(p), r = reads[p.id]?.[0], rv = reviews[p.id]?.[0];
      const sum = (kind) => (money[p.id] || []).filter((m) => m.kind === kind).map((m) => ({ currency: m.currency, count: m.n, gross_cents: m.gross, yours_cents: m.yours }));
      return { id: p.id, name: p.name, kind: d.kind || null, author: d.author || null, status: p.library_status, note: p.library_note, pwyw: !!p.pwyw, price_cents: p.price_cents, currency: p.currency,
        image: p.cover_media_id ? '/api/squad/media/' + p.cover_media_id + '/file' : p.image_key ? '/files/' + p.image_key : null,
        readers: r?.n || 0, finished: r?.done || 0, downloads: grants[p.id]?.[0]?.n || 0,
        clicks: Object.fromEntries((clicks[p.id] || []).map((x) => [x.slot, x.n])),
        donations: sum('donation'), sales: sum('purchase'), reviews: { count: rv?.n || 0, average: rv?.avg ? Math.round(rv.avg * 10) / 10 : null },
        links: { page: `${base}/p/${p.id}`, reader: `${base}/read/${p.id}`, edit: `/app/#product/${p.id}` }, created_at: p.created_at, updated_at: p.updated_at };
    }) });
  });

  app.get('/api/books/:id', async (c) => {
    const p = await openBook(c, c.req.param('id')), d = det(p), book = await bookOf(c, p.id) || await extract(c, p);
    return c.json({ book: { id: p.id, name: p.name, author: d.author || book.author || null, status: p.library_status, chapters: book.chapters, start: book.excerpt_chapter || 0, pdf: !!book.pdf_file, epub: !!book.epub_file,
      pwyw: !!p.pwyw, suggest_cents: p.suggest_cents, currency: p.currency, goodreads_url: d.goodreads_url || null, sponsor: d.sponsor ? { name: d.sponsor.name, line: d.sponsor.line, button: d.sponsor.button || `Visit ${d.sponsor.name}` } : null,
      image: p.cover_media_id ? `/api/squad/media/${p.cover_media_id}/file` : null } });
  });
  app.get('/api/books/:id/c/:n', async (c) => {
    const p = await openBook(c, c.req.param('id')), n = Number(c.req.param('n'));
    if (!Number.isInteger(n) || n < 0 || n > 5000) no(404, 'no such chapter', 'not_found');
    const o = await c.env.BUCKET.get(`library/${p.id}/c${n}.html`); if (!o) no(404, 'no such chapter', 'not_found');
    return new Response(o.body, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': p.library_status === 'approved' ? 'public, max-age=3600' : 'private, no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; img-src 'self'" } });
  });
  app.get('/api/books/:id/a/*', async (c) => {
    const p = await openBook(c, c.req.param('id')), path = decodeURIComponent(c.req.path.split(`/a/`).slice(1).join('/a/'));
    if (!path || path.includes('..')) no(404, 'no such image', 'not_found');
    const o = await c.env.BUCKET.get(`library/${p.id}/a/${path}`); if (!o) no(404, 'no such image', 'not_found');
    const ext = path.split('.').pop().toLowerCase(), type = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' }[ext] || 'application/octet-stream';
    return new Response(o.body, { headers: { 'content-type': type, 'cache-control': 'public, max-age=86400', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'" } });
  });
  // a PDF-only book is read as the PDF itself, stamped with the reader's pages (no download address, no email)
  app.get('/api/books/:id/pdf', async (c) => {
    const p = await openBook(c, c.req.param('id')), book = await bookOf(c, p.id) || await extract(c, p);
    const f = book.pdf_file && await DB(c).prepare('SELECT * FROM product_files WHERE id = ?').bind(book.pdf_file).first(); if (!f) no(404, 'no PDF', 'not_found');
    const o = await c.env.BUCKET.get(f.r2_key); if (!o) no(404, 'file missing', 'not_found');
    let bytes = new Uint8Array(await o.arrayBuffer());
    if (bytes.length <= 40 * 1048576) try { bytes = await stampPdf(bytes, stampPages({ title: p.name, author: det(p).author, base: origin(c), pid: p.id, gid: null, sponsor: det(p).sponsor, pwyw: !!p.pwyw })); } catch (e) { console.log('stamp pdf', p.id, e.message); }
    return new Response(bytes, { headers: { 'content-type': 'application/pdf', 'content-disposition': 'inline', 'cache-control': 'private, max-age=600' } });
  });
  app.post('/api/books/:id/progress', async (c) => {
    const p = await openBook(c, c.req.param('id')), b = await body(c), u = c.get('user');
    const reader = u ? 'u:' + u.id : /^[a-z0-9]{12,40}$/.test(String(b.reader || '')) ? 'a:' + b.reader : null;
    if (!reader) no(400, 'who is reading?', 'invalid');
    const progress = Math.max(0, Math.min(1, Number(b.progress) || 0)), chapter = Math.max(0, Math.min(5000, Math.round(Number(b.chapter) || 0))), t = now();
    const prev = await DB(c).prepare('SELECT progress FROM book_reads WHERE product_id = ? AND reader = ?').bind(p.id, reader).first();
    await DB(c).prepare(`INSERT INTO book_reads (product_id, reader, progress, chapter, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(product_id, reader) DO UPDATE SET progress = MAX(progress, excluded.progress), chapter = excluded.chapter, updated_at = excluded.updated_at`).bind(p.id, reader, progress, chapter, t, t).run();
    if (!prev) track(c, u?.id || reader, 'book opened', { product_id: p.id, $process_person_profile: !!u });
    if (progress >= .98 && (prev?.progress ?? 0) < .98) track(c, u?.id || reader, 'book finished', { product_id: p.id, $process_person_profile: !!u });
    return c.json({ ok: true });
  });

  // ---------- tracked clicks from downloads, the reader and the book page ----------
  const go = async (c) => {
    const slot = c.req.param('slot'), pid = c.req.param('pid'), gid = c.req.param('gid') || null;
    const p = SLOTS.includes(slot) && await product(c, pid);
    if (!p || !p.library_status) return c.redirect('/', 302);
    const place = ['reader', 'page'].includes(c.req.query('from')) ? c.req.query('from') : 'file';
    const g = gid && await DB(c).prepare('SELECT id FROM access_grants WHERE id = ? AND product_id = ?').bind(gid, pid).first();
    c.executionCtx?.waitUntil?.(DB(c).prepare('INSERT INTO book_clicks (id, product_id, grant_id, slot, place, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(uid('bc'), pid, g?.id || null, slot, place, now()).run());
    const d = det(p), app = `/app/#p/${encodeURIComponent(pid)}`;
    const to = { give: app + '/give', review: app + '/review', free: app, download: app, list: '/app/#list', sponsor: d.sponsor?.url || app, goodreads: d.goodreads_url || app }[slot];
    return c.redirect(to, 302);
  };
  app.get('/go/:slot/:pid', go);
  app.get('/go/:slot/:pid/:gid', go);

  // ---------- the reader ----------
  app.get('/read/:id', async (c) => {
    const p = await product(c, c.req.param('id'));
    if (!p || p.is_blocked || !p.library_status || (p.library_status !== 'approved' && !canPreview(c, p))) return c.html(`<!doctype html><meta name="robots" content="noindex"><title>Not found · Gorilla Squad</title><link rel="stylesheet" href="/guides/guides.css"><main class="wrap"><h1>That book is not here</h1><p><a href="/books/">See the free books</a></p></main>`, 404);
    const d = det(p);
    return c.html(readerHtml({ id: p.id, name: p.name, author: d.author || p.company_name || p.seller_name }), 200, { 'cache-control': 'public, max-age=300' });
  });

  // ---------- collections: every free book, and books by tag ----------
  const listBooks = async (c, tag) => {
    const rows = (await DB(c).prepare(`SELECT p.id, p.name, p.description, p.details, p.cover_media_id, p.updated_at,
      (SELECT COUNT(*) FROM book_reads r WHERE r.product_id = p.id) readers, (SELECT AVG(stars) FROM product_reviews v WHERE v.product_id = p.id AND v.is_hidden = 0) stars
      FROM products p JOIN sellers s ON s.id = p.seller_id WHERE p.library_status = 'approved' AND p.is_deleted = 0 AND p.is_blocked = 0 AND s.is_blocked = 0 AND s.is_deleted = 0 ORDER BY readers DESC, p.updated_at DESC LIMIT 500`).all()).results;
    return rows.map((r) => ({ ...r, d: det(r) })).filter((r) => !tag || (r.d.tags || []).some((t) => slugTag(t) === tag));
  };
  const shelf = (title, intro, books, url, tags) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} · Gorilla Squad</title>
<meta name="description" content="${esc(intro)}"><link rel="canonical" href="${SITE}${url}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(intro)}"><meta property="og:url" content="${SITE}${url}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml"><meta name="theme-color" content="#26331F"><link rel="stylesheet" href="/guides/guides.css">
<style>.shelf{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:18px;margin:24px 0}.book{display:block;color:inherit;text-decoration:none}.book .c{aspect-ratio:2/3;border-radius:10px;background:#26331F;color:#fff;display:flex;align-items:flex-end;padding:12px;font-weight:700;overflow:hidden}.book .c img{width:100%;height:100%;object-fit:cover;margin:-12px}.book b{display:block;margin-top:8px}.book small{color:#666}.tags a{display:inline-block;margin:0 8px 8px 0;padding:4px 10px;border:1px solid #ccc;border-radius:999px;text-decoration:none;color:inherit;font-size:.9em}</style>
<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'CollectionPage', name: title, description: intro, url: SITE + url, hasPart: books.slice(0, 50).map((b) => ({ '@type': 'Book', name: b.name, author: b.d.author ? { '@type': 'Person', name: b.d.author } : undefined, url: `${SITE}/p/${b.id}` })) }).replace(/</g, '\\u003c')}</script><script defer src="/analytics.js"></script></head>
<body><header class="top"><a class="logo" href="/"><img src="/favicon.svg" alt="" width="28" height="28">Gorilla Squad</a><a class="btn sm" href="/app/#list">List your book</a></header>
<main class="wrap"><h1>${esc(title)}</h1><p>${esc(intro)}</p>${tags.length ? `<p class="tags">${tags.map((t) => `<a href="/books/${slugTag(t)}/">${esc(t)}</a>`).join('')}</p>` : ''}
${books.length ? `<div class="shelf">${books.map((b) => `<a class="book" href="/p/${esc(b.id)}"><div class="c">${b.cover_media_id ? `<img src="/api/squad/media/${esc(b.cover_media_id)}/file" alt="" loading="lazy">` : esc(b.name)}</div><b>${esc(b.name)}</b><small>${esc(b.d.author || '')}${b.stars ? ` · ★ ${Number(b.stars).toFixed(1)}` : ''}${b.readers ? ` · ${b.readers} reader${b.readers === 1 ? '' : 's'}` : ''}</small></a>`).join('')}</div>` : '<p>No books here yet.</p>'}
<aside class="cta"><h2>Wrote a book?</h2><p>List it free. We put it in front of readers, and you keep most of what they choose to pay.</p><a class="btn" href="/app/#list">List your book</a></aside>
</main><footer class="foot"><a href="/">Gorilla Squad</a> · <a href="/books/">Free books</a> · <a href="/guides/">Guides</a></footer></body></html>`;
  const allTags = (books) => [...new Map(books.flatMap((b) => b.d.tags || []).map((t) => [slugTag(t), t])).values()].slice(0, 40);
  app.get('/books', (c) => c.redirect('/books/', 301));
  app.get('/books/', async (c) => { const books = await listBooks(c); return c.html(shelf('Free books', 'Books you can read free, online or downloaded, listed by their authors. If one is worth something to you, pay what you want.', books, '/books/', allTags(books)), 200, { 'cache-control': 'public, max-age=600' }); });
  app.get('/books/:tag/', async (c) => {
    const tag = slugTag(c.req.param('tag')), books = await listBooks(c, tag), all = await listBooks(c);
    const name = allTags(all).find((t) => slugTag(t) === tag);
    if (!name) return c.html(shelf('Free books', 'No books with that tag yet.', [], `/books/${tag}/`, allTags(all)), 404);
    return c.html(shelf(`Free ${name} books`, `Free ${name} books you can read online or download, listed by their authors.`, books, `/books/${tag}/`, allTags(all)), 200, { 'cache-control': 'public, max-age=600' });
  });
  app.get('/books/:tag', (c) => c.redirect(`/books/${c.req.param('tag')}/`, 301));

  return { extract, bookOf, listBooks, slugTag };
}

// ---------- the reader page: one chapter at a time, progress kept, the asks at the right moments ----------
function readerHtml({ id, name, author }) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(name)}${author ? ' by ' + esc(author) : ''} · read free · Gorilla Squad</title><meta name="robots" content="noindex"><link rel="canonical" href="${SITE}/p/${esc(id)}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml"><meta name="theme-color" content="#F7F4EE">
<style>
:root{--ink:#1f2419;--soft:#6b6f63;--paper:#fbf9f4;--army:#26331F;--rule:#e6e1d6;--size:19px}
*{box-sizing:border-box}html,body{margin:0;background:var(--paper);color:var(--ink)}body{font:var(--size)/1.65 Georgia,'Iowan Old Style',serif}
header{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:10px;padding:10px 14px;background:rgba(251,249,244,.95);border-bottom:1px solid var(--rule);font:600 14px system-ui,sans-serif;backdrop-filter:blur(6px)}
header a{color:inherit;text-decoration:none}header .t{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}header button{font:inherit;background:none;border:1px solid var(--rule);border-radius:999px;padding:6px 11px;color:inherit;cursor:pointer}
#bar{position:fixed;left:0;top:0;height:3px;background:var(--army);z-index:6;width:0}
main{max-width:680px;margin:0 auto;padding:28px 22px 120px}main img{max-width:100%;height:auto}main h1,main h2,main h3{font-family:system-ui,sans-serif;line-height:1.2}
nav.pager{display:flex;justify-content:space-between;gap:10px;margin-top:40px;font:600 15px system-ui,sans-serif}nav.pager button{flex:1;padding:13px;border-radius:14px;border:1px solid var(--rule);background:#fff;color:var(--ink);cursor:pointer;font:inherit}nav.pager button.next{background:var(--army);color:#fff;border-color:var(--army)}
.card{margin:34px 0;padding:22px;border:1px solid var(--rule);border-radius:18px;background:#fff;font:16px/1.5 system-ui,sans-serif;text-align:center}.card h2{margin:0 0 8px;font-size:20px}.card p{margin:0 0 14px;color:var(--soft)}
.card a.btn{display:inline-block;padding:11px 18px;border-radius:999px;background:var(--army);color:#fff;font-weight:700;text-decoration:none;margin:4px}.card a.ghost{background:none;color:var(--army);border:1.5px solid var(--army)}
#toc{position:fixed;inset:0;z-index:10;background:rgba(0,0,0,.35);display:none}#toc div{position:absolute;right:0;top:0;bottom:0;width:min(360px,90vw);background:#fff;overflow:auto;padding:16px;font:15px system-ui,sans-serif}#toc a{display:block;padding:9px 6px;color:inherit;text-decoration:none;border-bottom:1px solid var(--rule)}#toc a.on{font-weight:700}
.muted{color:var(--soft);font:14px system-ui,sans-serif}
</style></head>
<body><div id="bar"></div>
<header><a href="/p/${esc(id)}" aria-label="Back to the book">←</a><span class="t">${esc(name)}</span><button id="smaller" aria-label="Smaller text">A−</button><button id="bigger" aria-label="Bigger text">A+</button><button id="open">Contents</button></header>
<main id="m"><p class="muted">Loading…</p></main>
<div id="toc"><div id="list"></div></div>
<script>
(() => {
const META = ${JSON.stringify({ id, name, author: author || '' }).replace(/</g, '\\u003c')}, ID = META.id, KEY = 'gs_read_' + ID, $ = (s) => document.querySelector(s), m = $('#m');
const reader = (() => { try { let r = localStorage.getItem('gs_reader'); if (!r) { r = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 20); localStorage.setItem('gs_reader', r); } return r; } catch { return 'anon' + Date.now().toString(36) + 'x'; } })();
const state = (() => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } })(), save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {} };
let size = Number(state.size) || 19; const setSize = (s) => { size = Math.max(15, Math.min(26, s)); document.documentElement.style.setProperty('--size', size + 'px'); state.size = size; save(); }; setSize(size);
$('#smaller').onclick = () => setSize(size - 1); $('#bigger').onclick = () => setSize(size + 1);
const go = (slot) => '/go/' + slot + '/' + encodeURIComponent(ID) + '?from=reader', esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
let B, total = 0, cum = [];
const card = (h, p, buttons) => '<div class="card"><h2>' + esc(h) + '</h2>' + (p ? '<p>' + esc(p) + '</p>' : '') + buttons.map(([t, u, ghost]) => '<a class="btn' + (ghost ? ' ghost' : '') + '" href="' + u + '">' + esc(t) + '</a>').join('') + '</div>';
// the asks: after the first real chapter (the sponsor, and "keep it"), once past 80% ("pay what you want"), and at the end
const asks = (n) => {
  const last = n === B.chapters.length - 1, at = (cum[n + 1] || total) / total, out = [], first = Math.max(0, B.chapters.findIndex((c) => c.words >= 300));
  if (n === first && B.sponsor) out.push(card('This free edition is brought to you by ' + B.sponsor.name, B.sponsor.line, [[B.sponsor.button, go('sponsor')]]));
  if (!last && n === first) out.push(card('Keep it', 'Get the book free to read offline, and come back to your place here any time.', [['Get it free', go('download')]]));
  if (!last && at >= .8 && !state.asked80 && B.pwyw) { state.asked80 = 1; save(); out.push(card('Enjoying it?', 'Free books stay free when readers chip in. Pay what you want: the author gets most of it.', [['Pay what you want', go('give')]])); }
  if (last) out.push(card('You finished it', 'What did you think? A review helps the next reader find it.', [['Rate and review it', go('review')]].concat(B.goodreads_url ? [['Review it on Goodreads', go('goodreads'), 1]] : []).concat(B.pwyw ? [['Pay what you want', go('give'), 1]] : [])), card('Wrote a book?', 'List it free on Gorilla Squad.', [['List your book', go('list'), 1]]));
  return out.join('');
};
const progress = (n) => { const p = total ? Math.min(1, (cum[n] + (B.chapters[n]?.words || 0) * Math.min(1, (scrollY + innerHeight) / document.body.scrollHeight)) / total) : 0; $('#bar').style.width = (p * 100).toFixed(1) + '%'; return p; };
let sent = 0; const report = (n, p) => { if (Date.now() - sent < 4000 && p < .98) return; sent = Date.now(); fetch('/api/books/' + encodeURIComponent(ID) + '/progress', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ reader, chapter: n, progress: p }), credentials: 'same-origin', keepalive: true }).catch(() => {}); };
async function show(n, keep) {
  n = Math.max(0, Math.min(B.chapters.length - 1, n)); state.ch = n; save();
  m.innerHTML = '<p class="muted">Loading…</p>';
  const r = await fetch('/api/books/' + encodeURIComponent(ID) + '/c/' + n, { credentials: 'same-origin' }); const html = r.ok ? await r.text() : '<p>This part could not be loaded.</p>';
  m.innerHTML = html + asks(n) + '<nav class="pager">' + (n > 0 ? '<button id="prev">← Back</button>' : '<span></span>') + (n < B.chapters.length - 1 ? '<button class="next" id="next">Next: ' + esc(B.chapters[n + 1].title).slice(0, 40) + ' →</button>' : '') + '</nav>';
  m.querySelectorAll('a[href^="#c"]').forEach((a) => a.onclick = (e) => { e.preventDefault(); show(Number(a.getAttribute('href').slice(2))); });
  if ($('#prev')) $('#prev').onclick = () => show(n - 1); if ($('#next')) $('#next').onclick = () => show(n + 1);
  scrollTo(0, keep && state.y ? state.y : 0); renderToc(); report(n, progress(n));
}
const renderToc = () => { $('#list').innerHTML = '<p class="muted" style="margin:4px 6px 12px">' + esc(META.name) + (META.author ? ' · ' + esc(META.author) : '') + '</p>' + B.chapters.map((c) => '<a href="#" data-n="' + c.n + '" class="' + (c.n === state.ch ? 'on' : '') + '">' + esc(c.title) + '</a>').join(''); $('#list').querySelectorAll('a').forEach((a) => a.onclick = (e) => { e.preventDefault(); $('#toc').style.display = 'none'; show(Number(a.dataset.n)); }); };
$('#open').onclick = () => { $('#toc').style.display = 'block'; }; $('#toc').onclick = (e) => { if (e.target.id === 'toc') $('#toc').style.display = 'none'; };
addEventListener('scroll', () => { if (!B || !B.chapters.length) return; state.y = scrollY; save(); report(state.ch, progress(state.ch)); }, { passive: true });
fetch('/api/books/' + encodeURIComponent(ID), { credentials: 'same-origin' }).then((r) => r.json()).then((j) => {
  B = j.book; if (!B) { m.innerHTML = '<p>This book is not available.</p>'; return; }
  if (!B.chapters.length && B.pdf) { m.style.maxWidth = '1000px'; m.innerHTML = '<iframe title="' + esc(B.name) + '" src="/api/books/' + encodeURIComponent(ID) + '/pdf" style="width:100%;height:80vh;border:1px solid var(--rule);border-radius:12px;background:#fff"></iframe>' + card('Keep it', 'Get it free to read offline.', [['Get it free', go('download')]].concat(B.pwyw ? [['Pay what you want', go('give'), 1]] : [])); report(0, .5); $('#open').style.display = 'none'; return; }
  cum = []; let s = 0; for (const c of B.chapters) { cum.push(s); s += c.words; } cum.push(s); total = s || 1;
  show(state.ch != null ? Number(state.ch) : (B.start || 0), true); // a new reader starts at the first real chapter, past the cover and copyright
}).catch(() => { m.innerHTML = '<p>This book could not be loaded.</p>'; });
})();
</script></body></html>`;
}
