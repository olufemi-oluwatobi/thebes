// Public, search friendly pages: /p/:id (one per listed product), /sitemap.xml and /robots.txt.
// The app at /app/#p/:id is where people buy; these pages are what search engines and link previews read.
const SITE = 'https://gorillasquad.xyz';
const GUIDES = ['how-to-self-publish-a-book', 'self-publishing-sites-and-communities', 'booktok-accounts-for-book-promotion'];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
// public pages only for products we sell ourselves, or that have an open offer right now
const VISIBLE = `p.is_deleted = 0 AND p.is_blocked = 0 AND p.is_flagged = 0 AND s.is_blocked = 0 AND s.is_deleted = 0
  AND (p.library_status IS NULL OR p.library_status = 'approved')
  AND (p.hosted = 1 OR EXISTS (SELECT 1 FROM offers o WHERE o.product_id = p.id AND o.status = 'open' AND o.is_deleted = 0))`;

function priceOf(p, det) {
  if (p.hosted && p.price_cents != null) return { cents: p.price_cents, cur: p.currency || 'USD' };
  const n = Number(det.price);
  return det.price != null && det.price !== '' && n > 0 ? { cents: Math.round(n * 100), cur: String(det.currency || 'USD') } : null;
}
function money({ cents, cur }) {
  if (cents === 0) return 'Free';
  try { return new Intl.NumberFormat('en', { style: 'currency', currency: cur, maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100); }
  catch { return `${(cents / 100).toFixed(2)} ${cur}`; }
}

export function seoRoutes(app, { library } = {}) {
  app.get('/robots.txt', (c) => c.text(`User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /app/\nDisallow: /admin/\nSitemap: ${SITE}/sitemap.xml\n`));

  app.get('/sitemap.xml', async (c) => {
    const { results } = await c.env.DB.prepare(`SELECT p.id, p.updated_at FROM products p JOIN sellers s ON s.id = p.seller_id WHERE ${VISIBLE} ORDER BY p.updated_at DESC LIMIT 45000`).all();
    const day = (ms) => new Date(ms).toISOString().slice(0, 10);
    const urls = [
      `<url><loc>${SITE}/</loc></url>`, `<url><loc>${SITE}/guides/</loc></url>`,
      ...GUIDES.map((g) => `<url><loc>${SITE}/guides/${g}/</loc></url>`),
      ...results.map((r) => `<url><loc>${SITE}/p/${esc(r.id)}</loc><lastmod>${day(r.updated_at)}</lastmod></url>`),
    ];
    // the free library's shelves: every book, and one page per tag
    if (library) { const books = await library.listBooks(c); if (books.length) urls.push(`<url><loc>${SITE}/books/</loc></url>`, ...[...new Set(books.flatMap((b) => (b.d.tags || []).map(library.slugTag)))].map((t) => `<url><loc>${SITE}/books/${t}/</loc></url>`)); }
    return c.body(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`, 200,
      { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' });
  });

  app.get('/p/:id', async (c) => {
    const pid = c.req.param('id');
    const p = await c.env.DB.prepare(`SELECT p.*, a.r2_key image_key, u.display_name seller_name, u.handle seller_handle, co.name company_name
      FROM products p JOIN sellers s ON s.id = p.seller_id JOIN users u ON u.id = s.user_id LEFT JOIN companies co ON co.id = p.company_id LEFT JOIN assets a ON a.id = p.image_asset_id
      WHERE p.id = ? AND ${VISIBLE}`).bind(pid).first();
    if (!p) return c.html(`<!doctype html><meta name="robots" content="noindex"><title>Not found · Gorilla Squad</title><link rel="stylesheet" href="/guides/guides.css"><main class="wrap"><h1>That product is not here</h1><p><a href="/app/#feed">See what is on Gorilla Squad</a></p></main>`, 404);
    const det = (() => { try { return JSON.parse(p.details || '{}'); } catch { return {}; } })();
    const img = p.cover_media_id ? `/api/squad/media/${p.cover_media_id}/file` : p.image_key ? `/files/${p.image_key}` : (/^https:\/\//.test(det.image || '') ? det.image : null);
    const abs = (u) => (u && u.startsWith('/') ? SITE + u : u);
    const maker = p.company_name || p.seller_name || 'Seller';
    const price = priceOf(p, det);
    const rv = await c.env.DB.prepare('SELECT COUNT(*) n, AVG(stars) avg FROM product_reviews WHERE product_id = ? AND is_hidden = 0').bind(pid).first();
    const ref = c.req.query('ref');
    const buy = `/app/${ref ? '?ref=' + encodeURIComponent(ref) : ''}#p/${encodeURIComponent(pid)}`;
    const url = `${SITE}/p/${encodeURIComponent(pid)}`;
    const plain = String(p.description || '').replace(/\s+/g, ' ').trim();
    const desc = (plain.length > 155 ? plain.slice(0, 152).replace(/\s+\S*$/, '') + '.' : plain) || `${p.name} by ${maker} on Gorilla Squad.`;
    const ld = { '@context': 'https://schema.org', '@type': 'Product', name: p.name, description: plain || undefined, url,
      ...(img ? { image: abs(img) } : {}), brand: { '@type': 'Brand', name: maker },
      ...(price ? { offers: { '@type': 'Offer', price: (price.cents / 100).toFixed(2), priceCurrency: price.cur, availability: 'https://schema.org/InStock', url } } : {}),
      ...(rv?.n ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: Number(rv.avg).toFixed(1), reviewCount: rv.n } } : {}) };
    // a free-library book: a Book, its author, readers and downloads, the opening to read on the page, and "read it free"
    const isBook = p.library_status === 'approved' && library;
    const book = isBook ? await library.bookOf(c, pid) : null, author = det.author || maker;
    const counts = isBook ? await c.env.DB.prepare('SELECT (SELECT COUNT(*) FROM book_reads WHERE product_id = ?) readers, (SELECT COUNT(*) FROM access_grants WHERE product_id = ?) downloads').bind(pid, pid).first() : null;
    if (isBook) Object.assign(ld, { '@type': 'Book', author: { '@type': 'Person', name: author }, inLanguage: book?.lang || 'en', isAccessibleForFree: true, ...(det.tags?.length ? { genre: det.tags } : {}),
      ...(det.goodreads_url ? { sameAs: det.goodreads_url } : {}), brand: undefined, offers: { '@type': 'Offer', price: '0', priceCurrency: p.currency || 'USD', availability: 'https://schema.org/InStock', url } });
    const opening = book?.excerpt ? book.excerpt.split(/\s+/).slice(0, 700).join(' ') : '';
    const title = isBook ? `${p.name} by ${author}: read free online · Gorilla Squad` : `${p.name} by ${maker} · Gorilla Squad`;
    return c.html(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${url}">
<meta property="og:type" content="product"><meta property="og:site_name" content="Gorilla Squad"><meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${url}">${img ? `<meta property="og:image" content="${esc(abs(img))}">` : ''}
<meta name="twitter:card" content="${img ? 'summary_large_image' : 'summary'}">
<link rel="icon" href="/favicon.ico" sizes="32x32"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><meta name="theme-color" content="#26331F">
<link rel="stylesheet" href="/guides/guides.css">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script><script defer src="/analytics.js"></script></head>
<body><header class="top"><a class="logo" href="/"><img src="/favicon.svg" alt="" width="28" height="28">Gorilla Squad</a><a class="btn sm" href="/app/#feed">Browse</a></header>
<main class="wrap"><div class="prod">
<div class="cover">${img ? `<img src="${esc(img)}" alt="${esc(p.name)}">` : `<span>${esc(p.name)}</span>`}</div>
<div><h1>${esc(p.name)}</h1><p class="maker">by ${esc(maker)}${p.seller_handle ? ` · @${esc(p.seller_handle)}` : ''}</p>
${price ? `<p><span class="price">${esc(money(price))}</span></p>` : ''}
${rv?.n ? `<p class="stars">★ ${Number(rv.avg).toFixed(1)} · ${rv.n} rating${rv.n === 1 ? '' : 's'}</p>` : ''}
${isBook ? `<p class="maker">${counts.readers ? `${counts.readers} reader${counts.readers === 1 ? '' : 's'}` : ''}${counts.readers && counts.downloads ? ' · ' : ''}${counts.downloads ? `${counts.downloads} download${counts.downloads === 1 ? '' : 's'}` : ''}</p>
<p><a class="btn" href="/read/${encodeURIComponent(pid)}">Read it free</a> <a class="btn ghost" href="${esc(buy)}">Download free</a></p>${det.goodreads_url ? `<p><a href="${esc(det.goodreads_url)}" rel="nofollow noopener">See it on Goodreads</a></p>` : ''}`
  : `<p><a class="btn" href="${esc(buy)}">${p.hosted ? 'Buy it' : 'See it on Gorilla Squad'}</a></p>`}</div></div>
${plain ? `<h2>${isBook ? 'About the book' : 'About this'}</h2><p class="desc">${esc(p.description)}</p>` : ''}
${opening ? `<h2>Read the opening</h2><div class="desc">${opening.split(/\n{2,}|(?<=[.!?])\s+(?=[A-Z])/).reduce((a, s2) => { const l = a[a.length - 1]; if (l && l.split(' ').length < 90) a[a.length - 1] = l + ' ' + s2; else a.push(s2); return a; }, []).map((x) => `<p>${esc(x)}</p>`).join('')}</div><p><a class="btn" href="/read/${encodeURIComponent(pid)}">Keep reading free</a></p>` : ''}
${isBook && det.tags?.length ? `<p class="maker">More free books: ${det.tags.map((t) => `<a href="/books/${library.slugTag(t)}/">${esc(t)}</a>`).join(' · ')}</p>` : ''}
${isBook ? `<aside class="cta"><h2>Wrote a book?</h2><p>List it free on Gorilla Squad. We put it in front of readers, and you keep most of what they choose to pay.</p><a class="btn" href="/app/#sell">List your book</a></aside>`
  : `<aside class="cta"><h2>Know people who would love this?</h2><p>Share it with your own link on Gorilla Squad and earn a cut of every sale.</p><a class="btn" href="/app/#signin/feed">Start earning</a></aside>`}
</main><footer class="foot"><a href="/">Gorilla Squad</a> · <a href="/guides/">Guides</a> · Grow it. Get paid.</footer></body></html>`, 200, { 'cache-control': 'public, max-age=300' });
  });
}
