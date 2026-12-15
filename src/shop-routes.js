// Gorilla Squad shop: we sell products ourselves. A seller uploads what the buyer gets (a book, tracks, a video, files) or a
// link revealed after purchase; we take the payment, deliver it, and credit the sale to the marketer whose link brought the buyer.
// Money reaches wallets once the refund window has passed (releaseOrders, run by the cron and on reads).
import { provider } from './payments.js';
import { stampPages, stampEpub, stampPdf } from './book.js';
import { libraryVisible } from './library-routes.js';

const DAY = 86400_000;
export const REFUND_DAYS = 7;
const SHOP_CURRENCIES = ['NGN', 'USD'];
const FILE_ROLES = ['deliverable', 'sample', 'track', 'video', 'trailer', 'lesson'];
const PUBLIC_ROLES = ['sample', 'trailer'];
const MAX_UPLOAD = 95 * 1024 * 1024;   // a Worker request body tops out at 100 MB
const TYPES = /^(application\/pdf|application\/epub\+zip|application\/zip|application\/x-zip-compressed|audio\/(mpeg|mp4|x-m4a|wav|x-wav|aac|ogg)|video\/(mp4|quicktime|webm)|image\/(png|jpeg|webp|gif))$/;

export const youtubeId = (v) => {
  const s = String(v || '').trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s), h = u.hostname.replace(/^www\.|^m\./, '');
    if (h === 'youtu.be') return /^[\w-]{11}$/.test(u.pathname.slice(1)) ? u.pathname.slice(1) : null;
    if (h === 'youtube.com' || h === 'youtube-nocookie.com') {
      const id = u.searchParams.get('v') || u.pathname.split('/').filter(Boolean).find((p, i, a) => ['embed', 'shorts', 'live'].includes(a[i - 1]));
      return id && /^[\w-]{11}$/.test(id) ? id : null;
    }
  } catch { /* not a link */ }
  return null;
};
const saleFeeBps = (env) => Math.max(0, Math.min(5000, parseInt(env.PLATFORM_SALE_FEE_BPS ?? '1000', 10) || 0));
const rand = (n = 24) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** pay out paid orders whose refund window has closed: the marketer's commission and the seller's share, once each */
export async function releaseOrders(DB, uid, t = Date.now()) {
  const due = (await DB.prepare(`SELECT * FROM orders WHERE status = 'paid' AND released_at IS NULL AND refund_until <= ? LIMIT 100`).bind(t).all()).results;
  for (const o of due) {
    const q = [DB.prepare('UPDATE orders SET released_at = ?, updated_at = ? WHERE id = ? AND released_at IS NULL').bind(t, t, o.id)];
    const add = (user, cents, note) => cents > 0 && q.push(DB.prepare(`INSERT INTO wallet_entries (id, user_id, currency, amount_cents, kind, ref_id, note, created_at)
      SELECT ?, ?, ?, ?, 'earning', ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM wallet_entries WHERE kind = 'earning' AND ref_id = ? AND user_id = ?)`)
      .bind(uid('we'), user, o.currency, cents, o.id, note, t, o.id, user));
    add(o.marketer_user_id, o.commission_cents, 'Commission on a sale');
    add(o.seller_user_id, o.seller_cents, 'Sale');
    await DB.batch(q);
  }
  return due.length;
}

export function shopRoutes(app, { needUser, uid, now, HttpError, track }) {
  const DB = (c) => c.env.DB;
  const no = (s, m, code) => { throw new HttpError(s, m, code); };
  const body = async (c) => { try { return await c.req.json(); } catch { return {}; } };
  const sellerOf = async (c, u) => DB(c).prepare('SELECT * FROM sellers WHERE user_id = ? AND is_deleted = 0').bind(u.id).first();
  const ownProduct = async (c, id) => {
    const u = needUser(c), s = await sellerOf(c, u);
    const p = s && await DB(c).prepare('SELECT * FROM products WHERE id = ? AND seller_id = ? AND is_deleted = 0').bind(id, s.id).first();
    if (!p) no(404, 'no such product of yours', 'not_found');
    return { u, s, p };
  };
  const fileOut = (f, open) => ({ id: f.id, name: f.name, mime: f.mime, size: f.size, role: f.role, position: f.position, ...(open ? { url: open(f) } : {}) });
  const files = async (c, pid, roles) => (await DB(c).prepare(`SELECT * FROM product_files WHERE product_id = ? ${roles ? `AND role IN (${roles.map(() => '?').join(',')})` : ''} ORDER BY role, position, created_at`)
    .bind(pid, ...(roles || [])).all()).results;
  const grantFor = async (c, pid) => {
    const u = c.get('user'), tok = c.req.query('t') || c.req.header('x-access-token') || '';
    if (tok) { const g = await DB(c).prepare('SELECT * FROM access_grants WHERE token = ?').bind(tok).first(); if (g && g.product_id === pid) return g; }
    if (u) return DB(c).prepare('SELECT * FROM access_grants WHERE product_id = ? AND (user_id = ? OR lower(email) = lower(?)) ORDER BY created_at LIMIT 1').bind(pid, u.id, u.email || '').first();
    return null;
  };

  // ---------- selling settings and files (the seller) ----------
  app.patch('/api/shop/products/:id', async (c) => {
    const { p } = await ownProduct(c, c.req.param('id')), b = await body(c), set = {};
    if ('hosted' in b) set.hosted = b.hosted ? 1 : 0;
    if ('price_cents' in b) { const n = Math.round(Number(b.price_cents)); if (!Number.isFinite(n) || n < 0 || n > 100_000_000) no(400, 'price must be 0 or more', 'invalid'); set.price_cents = n; }
    if ('currency' in b) { const cur = String(b.currency || '').toUpperCase(); if (!SHOP_CURRENCIES.includes(cur)) no(400, `currency is one of: ${SHOP_CURRENCIES.join(', ')}`, 'invalid'); set.currency = cur; }
    if ('youtube' in b) { const y = b.youtube ? youtubeId(b.youtube) : null; if (b.youtube && !y) no(400, 'paste a YouTube video link', 'invalid'); set.youtube_id = y; }
    if ('access_url' in b) { let v = b.access_url ? String(b.access_url).trim() : null; if (v) { try { const u = new URL(v); if (u.protocol !== 'https:') throw 0; v = u.toString(); } catch { no(400, 'the access link must start with https://', 'invalid'); } } set.access_url = v; }
    const keys = Object.keys(set);
    if (keys.length) await DB(c).prepare(`UPDATE products SET ${keys.map((k) => k + ' = ?').join(', ')}, updated_at = ? WHERE id = ?`).bind(...keys.map((k) => set[k]), now(), p.id).run();
    return c.json({ shop: await shopOf(c, p.id, true) });
  });
  app.get('/api/shop/products/:id', async (c) => { const { p } = await ownProduct(c, c.req.param('id')); return c.json({ shop: await shopOf(c, p.id, true) }); });

  app.post('/api/shop/products/:id/files', async (c) => {
    const { p } = await ownProduct(c, c.req.param('id'));
    if (Number(c.req.header('content-length') || 0) > MAX_UPLOAD + 1024 * 1024) no(413, 'files can be up to 95 MB', 'too_large');
    const form = await c.req.parseBody(), f = form.file, role = String(form.role || 'deliverable');
    if (!f || typeof f === 'string') no(400, 'attach a file', 'invalid');
    if (!FILE_ROLES.includes(role)) no(400, `role is one of: ${FILE_ROLES.join(', ')}`, 'invalid');
    const mime = (f.type || '').toLowerCase();
    if (!TYPES.test(mime)) no(400, 'that kind of file is not supported: use PDF, EPUB, ZIP, MP3, M4A, WAV, MP4, MOV or an image', 'invalid');
    if (f.size > MAX_UPLOAD) no(413, 'files can be up to 95 MB', 'too_large');
    const n = (await DB(c).prepare('SELECT COUNT(*) n FROM product_files WHERE product_id = ?').bind(p.id).first()).n;
    if (n >= 60) no(409, 'a product can have up to 60 files', 'limit');
    const id = uid('pf'), name = String(f.name || 'file').replace(/[^\w.\- ()]+/g, '_').slice(0, 120) || 'file';
    const key = `shop/${p.id}/${id}-${name}`;
    await c.env.BUCKET.put(key, f.stream(), { httpMetadata: { contentType: mime } });
    await DB(c).prepare('INSERT INTO product_files (id, product_id, r2_key, name, mime, size, role, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, p.id, key, name, mime, f.size, role, n, now()).run();
    return c.json({ file: fileOut(await DB(c).prepare('SELECT * FROM product_files WHERE id = ?').bind(id).first()) }, 201);
  });
  app.delete('/api/shop/products/:id/files/:fid', async (c) => {
    const { p } = await ownProduct(c, c.req.param('id'));
    const f = await DB(c).prepare('SELECT * FROM product_files WHERE id = ? AND product_id = ?').bind(c.req.param('fid'), p.id).first();
    if (!f) no(404, 'no such file', 'not_found');
    await DB(c).prepare('DELETE FROM product_files WHERE id = ?').bind(f.id).run();
    await c.env.BUCKET.delete(f.r2_key).catch(() => {});
    return c.json({ ok: true });
  });

  // ---------- the public product page ----------
  async function shopOf(c, pid, owner = false) {
    const p = await DB(c).prepare(`SELECT p.*, a.r2_key image_key, s.user_id seller_user_id, u.display_name seller_name, u.handle seller_handle, co.name company_name, co.is_verified co_verified
      FROM products p JOIN sellers s ON s.id = p.seller_id JOIN users u ON u.id = s.user_id LEFT JOIN companies co ON co.id = p.company_id LEFT JOIN assets a ON a.id = p.image_asset_id WHERE p.id = ?`).bind(pid).first();
    if (!p) return null;
    const all = await files(c, pid);
    const pub = all.filter((f) => PUBLIC_ROLES.includes(f.role));
    const det = (() => { try { return JSON.parse(p.details || '{}'); } catch { return {}; } })();
    const g = owner ? null : await grantFor(c, pid);
    const owned = owner || !!g;
    const kept = all.filter((f) => !PUBLIC_ROLES.includes(f.role));
    // a free-library book: its author, how many read and downloaded it, and where to read it
    const lib = p.library_status ? await DB(c).prepare(`SELECT (SELECT COUNT(*) FROM book_reads WHERE product_id = ?) readers, (SELECT COUNT(*) FROM access_grants WHERE product_id = ?) downloads`).bind(pid, pid).first() : null;
    return {
      id: p.id, name: p.name, description: p.description, image: p.cover_media_id ? '/api/squad/media/' + p.cover_media_id + '/file' : p.image_key ? '/files/' + p.image_key : (/^https:\/\//.test(det.image || '') ? det.image : null), kind: det.kind || null, hosted: !!p.hosted, price_cents: p.price_cents, currency: p.currency, youtube_id: p.youtube_id,
      maker: { name: p.company_name || p.seller_name || 'Seller', handle: p.seller_handle || null, verified: !!p.co_verified },
      samples: pub.map((f) => fileOut(f, (x) => `/api/shop/p/${pid}/sample/${x.id}`)),
      includes: { files: kept.filter((f) => f.role === 'deliverable').length, tracks: kept.filter((f) => f.role === 'track').length, videos: kept.filter((f) => f.role === 'video' || f.role === 'lesson').length, link: !!p.access_url },
      owned, token: g?.token || null,
      ...(lib ? { library: { status: p.library_status, note: owner ? p.library_note : undefined, author: det.author || null, goodreads_url: det.goodreads_url || null, tags: det.tags || [], pwyw: !!p.pwyw, suggest_cents: p.suggest_cents,
        readers: lib.readers, downloads: lib.downloads, read_url: `/read/${pid}`, licence_at: owner ? p.licence_at : undefined } } : {}),
      ...(owned ? { files: kept.map((f) => fileOut(f, (x) => `/api/shop/p/${pid}/file/${x.id}${g ? '?t=' + g.token : ''}`)), access_url: p.access_url } : {}),
      ...(owner ? { all_files: all.map((f) => fileOut(f)) } : {}),
    };
  }
  app.get('/api/shop/p/:id', async (c) => {
    const pid = c.req.param('id');
    const row = await DB(c).prepare('SELECT p.*, s.user_id su, s.is_blocked sb, s.is_deleted sd FROM products p JOIN sellers s ON s.id = p.seller_id WHERE p.id = ?').bind(pid).first();
    const u = c.get('user'), owner = !!u && row?.su === u.id;
    if (!row || row.is_deleted || (!owner && (row.is_blocked || row.is_flagged || row.sb || row.sd || (row.library_status && row.library_status !== 'approved')))) no(404, 'no such product', 'not_found');
    return c.json({ product: await shopOf(c, pid, owner) });
  });

  // stream a file from R2, honouring Range so audio and video can seek
  const stream = async (c, f, download) => {
    const range = c.req.header('range');
    const obj = await c.env.BUCKET.get(f.r2_key, range ? { range: c.req.raw.headers } : undefined);
    if (!obj) no(404, 'file missing', 'not_found');
    const h = new Headers({ 'content-type': f.mime, 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=3600',
      'content-disposition': `${download ? 'attachment' : 'inline'}; filename="${f.name.replace(/"/g, '')}"` });
    if (range && obj.range) {
      const off = obj.range.offset ?? 0, len = obj.range.length ?? (obj.size - off);
      h.set('content-range', `bytes ${off}-${off + len - 1}/${obj.size}`); h.set('content-length', String(len));
      return new Response(obj.body, { status: 206, headers: h });
    }
    h.set('content-length', String(obj.size));
    return new Response(obj.body, { headers: h });
  };
  app.get('/api/shop/p/:id/sample/:fid', async (c) => {
    const f = await DB(c).prepare(`SELECT * FROM product_files WHERE id = ? AND product_id = ? AND role IN ('sample', 'trailer')`).bind(c.req.param('fid'), c.req.param('id')).first();
    if (!f) no(404, 'no such sample', 'not_found');
    return stream(c, f, false);
  });
  app.get('/api/shop/p/:id/file/:fid', async (c) => {
    const pid = c.req.param('id'), u = c.get('user');
    const own = u && await DB(c).prepare('SELECT 1 FROM products p JOIN sellers s ON s.id = p.seller_id WHERE p.id = ? AND s.user_id = ?').bind(pid, u.id).first();
    const g = own ? null : await grantFor(c, pid);
    if (!own && !g) no(403, 'buy this to open it', 'not_owned');
    const f = await DB(c).prepare('SELECT * FROM product_files WHERE id = ? AND product_id = ?').bind(c.req.param('fid'), pid).first();
    if (!f) no(404, 'no such file', 'not_found');
    if (g && !c.req.header('range')) track(c, g.user_id || 'buyer:' + g.id, 'file opened', { product_id: pid, role: f.role, $process_person_profile: !!g.user_id });
    // a free-library book: the EPUB or PDF with the sponsor, "pay what you want" and review pages, each link tied to this copy
    if (f.role === 'deliverable' && /^application\/(epub\+zip|pdf)$/.test(f.mime) && f.size <= 40 * 1048576 && !c.req.header('range')) {
      const p = await DB(c).prepare('SELECT name, details, library_status, pwyw FROM products WHERE id = ?').bind(pid).first();
      if (p?.library_status === 'approved') {
        const d = (() => { try { return JSON.parse(p.details || '{}'); } catch { return {}; } })();
        const base = c.env.APP_URL ? new URL(c.env.APP_URL).origin : new URL(c.req.url).origin;
        const pages = stampPages({ title: p.name, author: d.author, base, pid, gid: g?.id || null, sponsor: d.sponsor, pwyw: !!p.pwyw });
        const obj = await c.env.BUCKET.get(f.r2_key); if (!obj) no(404, 'file missing', 'not_found');
        try {
          const raw = new Uint8Array(await obj.arrayBuffer()), out = f.mime === 'application/pdf' ? await stampPdf(raw, pages) : stampEpub(raw, pages);
          return new Response(out, { headers: { 'content-type': f.mime, 'cache-control': 'private, no-store', 'content-length': String(out.length),
            'content-disposition': `${c.req.query('download') === '1' ? 'attachment' : 'inline'}; filename="${f.name.replace(/"/g, '')}"` } });
        } catch (e) { console.log('stamp', pid, f.id, e.message); }   // a file we cannot stamp is sent as it is
      }
    }
    return stream(c, f, c.req.query('download') === '1');
  });

  // ---------- buying ----------
  // who sent the buyer: the marketer link in the cookie (or ?ref), if its deal is live and on this product
  const referral = async (c, pid, buyerId) => {
    const code = (c.req.query('ref') || (c.req.header('cookie') || '').match(/(?:^|;\s*)gs_ref=([\w-]+)/)?.[1] || '').slice(0, 40);
    if (!code) return null;
    const r = await DB(c).prepare(`SELECT l.code, r.id rid, r.terms_snapshot, ot.slug type, m.user_id marketer_user_id FROM track_links l JOIN relationships r ON r.id = l.relationship_id
      JOIN offers o ON o.id = r.offer_id JOIN offer_types ot ON ot.id = o.offer_type_id JOIN marketers m ON m.id = r.marketer_id
      WHERE l.code = ? AND o.product_id = ? AND r.status = 'active' AND l.is_blocked = 0 AND l.is_deleted = 0`).bind(code, pid).first();
    if (!r || (buyerId && r.marketer_user_id === buyerId)) return null;
    return r;
  };
  const split = (env, amount, ref) => {
    const fee = Math.floor(amount * saleFeeBps(env) / 10000);
    let com = 0;
    if (ref && ref.type === 'sales') {
      const t = (() => { try { return JSON.parse(ref.terms_snapshot || '{}').terms || {}; } catch { return {}; } })();
      com = t.percent ? Math.floor(amount * Number(t.percent) / 100) : Math.round(Number(t.amount_cents) || 0);
      com = Math.max(0, Math.min(com, amount - fee));
    }
    return { fee, com, seller: amount - fee - com };
  };
  // mark an order paid (once), fix the split and open access
  async function settle(c, o) {
    if (o.status === 'paid') return;
    const t = now();
    const res = await DB(c).batch([
      DB(c).prepare(`UPDATE orders SET status = 'paid', paid_at = ?, refund_until = ?, updated_at = ? WHERE id = ? AND status = 'pending'`).bind(t, t + REFUND_DAYS * DAY, t, o.id),
      ...(o.kind === 'donation' ? [] : [DB(c).prepare(`INSERT INTO access_grants (id, order_id, product_id, email, user_id, token, created_at) SELECT ?, ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM access_grants WHERE order_id = ?)`)
        .bind(uid('ag'), o.id, o.product_id, o.buyer_email, o.buyer_user_id, rand(), t, o.id)])]);
    if (!res[0]?.meta?.changes) return;
    track(c, o.buyer_user_id || 'buyer:' + o.id, o.kind === 'donation' ? 'donation paid' : 'order paid', { order_id: o.id, product_id: o.product_id, currency: o.currency, amount: o.amount_cents / 100, revenue: o.fee_cents / 100, has_ref: !!o.relationship_id, $process_person_profile: !!o.buyer_user_id });
  }

  app.post('/api/shop/p/:id/checkout', async (c) => {
    const pid = c.req.param('id'), b = await body(c), u = c.get('user'), t = now();
    const p = await DB(c).prepare('SELECT p.*, s.user_id seller_user_id FROM products p JOIN sellers s ON s.id = p.seller_id WHERE p.id = ? AND p.is_deleted = 0 AND p.is_blocked = 0 AND s.is_blocked = 0').bind(pid).first();
    if (!p || !p.hosted || p.price_cents == null || (p.library_status && p.library_status !== 'approved')) no(404, 'this product is not for sale here', 'not_found');
    const email = String(u?.email || b.email || '').trim().toLowerCase();
    if (!EMAIL.test(email)) no(400, 'enter your email so we can send you what you buy', 'invalid');
    if (u && u.id === p.seller_user_id) no(400, 'this is your own product', 'own_product');
    const already = await DB(c).prepare('SELECT token FROM access_grants WHERE product_id = ? AND (lower(email) = ? OR (? IS NOT NULL AND user_id = ?))').bind(pid, email, u?.id || null, u?.id || null).first();
    if (already) return c.json({ owned: true, token: already.token });
    const ref = await referral(c, pid, u?.id);
    const s = split(c.env, p.price_cents, ref), id = uid('or');
    await DB(c).prepare(`INSERT INTO orders (id, product_id, seller_user_id, buyer_user_id, buyer_email, amount_cents, currency, link_code, relationship_id, marketer_user_id, commission_cents, fee_cents, seller_cents, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(id, pid, p.seller_user_id, u?.id || null, email, p.price_cents, p.currency, ref?.code || null, ref?.rid || null, ref?.marketer_user_id || null, s.com, s.fee, s.seller, t, t).run();
    track(c, u?.id || 'buyer:' + id, 'checkout started', { product_id: pid, currency: p.currency, amount: p.price_cents / 100, has_ref: !!ref, $process_person_profile: !!u });
    if (p.price_cents === 0) {   // free: no payment, access at once
      await settle(c, await DB(c).prepare('SELECT * FROM orders WHERE id = ?').bind(id).first());
      return c.json({ owned: true, order_id: id, token: (await DB(c).prepare('SELECT token FROM access_grants WHERE order_id = ?').bind(id).first()).token });
    }
    const pv = provider(c.env); if (!pv) no(503, 'card payments are not set up yet', 'payments_off');
    const base = c.env.APP_URL ? new URL(c.env.APP_URL).origin : new URL(c.req.url).origin;
    const co = await pv.checkout(c.env, { id, currency: p.currency, amount_cents: p.price_cents, email, title: p.name, success_url: `${base}/app/#p/${pid}/paid-${id}`, cancel_url: `${base}/app/#p/${pid}` });
    await DB(c).prepare('UPDATE orders SET provider = ?, provider_ref = ?, checkout_url = ? WHERE id = ?').bind(c.env.PAYMENTS_MODE, co.ref, co.url, id).run();
    return c.json({ order_id: id, checkout_url: co.url });
  });
  // pay what you want: a free-library book's readers pay any amount from the minimum; it opens nothing (the book is free)
  const MIN_GIFT = { USD: 100, NGN: 50000 };
  app.post('/api/shop/p/:id/give', async (c) => {
    const pid = c.req.param('id'), b = await body(c), u = c.get('user'), t = now();
    const p = await DB(c).prepare(`SELECT p.*, s.user_id seller_user_id FROM products p JOIN sellers s ON s.id = p.seller_id WHERE p.id = ? AND p.is_deleted = 0 AND p.is_blocked = 0 AND s.is_blocked = 0 AND p.pwyw = 1 AND p.library_status = 'approved'`).bind(pid).first();
    if (!p) no(404, 'this book does not take payments', 'not_found');
    const cur = String(b.currency || p.currency || 'USD').toUpperCase(); if (!SHOP_CURRENCIES.includes(cur)) no(400, `currency is one of: ${SHOP_CURRENCIES.join(', ')}`, 'invalid');
    const amount = Math.round(Number(b.amount_cents));
    if (!(amount >= MIN_GIFT[cur]) || amount > 100_000_000) no(400, `the smallest amount is ${(MIN_GIFT[cur] / 100).toLocaleString('en')} ${cur}`, 'invalid');
    const email = String(u?.email || b.email || '').trim().toLowerCase(); if (!EMAIL.test(email)) no(400, 'enter your email for the receipt', 'invalid');
    if (u && u.id === p.seller_user_id) no(400, 'this is your own book', 'own_product');
    const s = split(c.env, amount, null), id = uid('or');
    await DB(c).prepare(`INSERT INTO orders (id, product_id, seller_user_id, buyer_user_id, buyer_email, amount_cents, currency, kind, commission_cents, fee_cents, seller_cents, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'donation', 0, ?, ?, ?, ?)`).bind(id, pid, p.seller_user_id, u?.id || null, email, amount, cur, s.fee, s.seller, t, t).run();
    track(c, u?.id || 'buyer:' + id, 'donation started', { product_id: pid, currency: cur, amount: amount / 100, $process_person_profile: !!u });
    const pv = provider(c.env); if (!pv) no(503, 'card payments are not set up yet', 'payments_off');
    const base = c.env.APP_URL ? new URL(c.env.APP_URL).origin : new URL(c.req.url).origin;
    const co = await pv.checkout(c.env, { id, currency: cur, amount_cents: amount, email, title: `Pay what you want: ${p.name}`, success_url: `${base}/app/#p/${pid}/thanks-${id}`, cancel_url: `${base}/app/#p/${pid}` });
    await DB(c).prepare('UPDATE orders SET provider = ?, provider_ref = ?, checkout_url = ? WHERE id = ?').bind(c.env.PAYMENTS_MODE, co.ref, co.url, id).run();
    return c.json({ order_id: id, checkout_url: co.url });
  });

  // the buyer polls this after paying; whoever holds the order id (a long random id) gets its access token once paid
  app.get('/api/shop/orders/:id', async (c) => {
    const o = await DB(c).prepare('SELECT o.*, g.token FROM orders o LEFT JOIN access_grants g ON g.order_id = o.id WHERE o.id = ?').bind(c.req.param('id')).first();
    if (!o) no(404, 'no such order', 'not_found');
    return c.json({ order: { id: o.id, product_id: o.product_id, kind: o.kind, status: o.status, amount_cents: o.amount_cents, currency: o.currency, token: o.status === 'paid' ? o.token : null } });
  });

  // called by the payment webhook (and the local stand-in checkout) for an id that is not a wallet top-up
  async function orderEvent(c, ev) {
    const o = await DB(c).prepare('SELECT * FROM orders WHERE id = ? OR (provider_ref IS NOT NULL AND provider_ref = ?)').bind(ev.topup_id || '', ev.ref || '').first();
    if (!o) return null;
    if (ev.kind === 'paid') await settle(c, o);
    if (ev.kind === 'expired' || ev.kind === 'failed') await DB(c).prepare(`UPDATE orders SET status = 'failed', updated_at = ? WHERE id = ? AND status = 'pending'`).bind(now(), o.id).run();
    return o;
  }

  // ---------- what I bought ----------
  app.get('/api/shop/library', async (c) => {
    const u = needUser(c);
    if (u.email) await DB(c).prepare('UPDATE access_grants SET user_id = ? WHERE user_id IS NULL AND lower(email) = lower(?)').bind(u.id, u.email).run();
    const rows = (await DB(c).prepare(`SELECT g.token, g.created_at, p.id, p.name, p.details, p.youtube_id FROM access_grants g JOIN products p ON p.id = g.product_id
      WHERE g.user_id = ? ORDER BY g.created_at DESC LIMIT 200`).bind(u.id).all()).results;
    return c.json({ items: rows.map((r) => ({ product_id: r.id, name: r.name, kind: (() => { try { return JSON.parse(r.details || '{}').kind || null; } catch { return null; } })(), token: r.token, bought_at: r.created_at })) });
  });

  // ---------- a marketer's sales through their link, for the deal page ----------
  app.get('/api/shop/relationships/:id/sales', async (c) => {
    const u = needUser(c), rid = c.req.param('id');
    const r = await DB(c).prepare(`SELECT r.id FROM relationships r JOIN marketers m ON m.id = r.marketer_id JOIN offers o ON o.id = r.offer_id JOIN products p ON p.id = o.product_id JOIN sellers s ON s.id = p.seller_id
      WHERE r.id = ? AND (m.user_id = ? OR s.user_id = ?)`).bind(rid, u.id, u.id).first();
    if (!r) no(404, 'no such deal of yours', 'not_found');
    await releaseOrders(DB(c), uid);
    const s = await DB(c).prepare(`SELECT COUNT(*) n, COALESCE(SUM(amount_cents), 0) sold, COALESCE(SUM(commission_cents), 0) commission, COALESCE(SUM(CASE WHEN released_at IS NULL THEN commission_cents ELSE 0 END), 0) waiting,
      MAX(currency) currency FROM orders WHERE relationship_id = ? AND status = 'paid'`).bind(rid).first();
    return c.json({ sales: s });
  });

  // ---------- reviews: buyers only, one per purchase ----------
  const shortName = (n, email) => { const w = String(n || '').trim().split(/\s+/).filter(Boolean); if (w.length) return w[0] + (w[1] ? ' ' + w[1][0].toUpperCase() + '.' : ''); return String(email || 'Buyer').split('@')[0].slice(0, 2) + '…'; };
  app.get('/api/shop/p/:id/reviews', async (c) => {
    const pid = c.req.param('id');
    const sum = await DB(c).prepare(`SELECT COUNT(*) n, AVG(stars) avg, SUM(stars = 5) s5, SUM(stars = 4) s4, SUM(stars = 3) s3, SUM(stars = 2) s2, SUM(stars = 1) s1 FROM product_reviews WHERE product_id = ? AND is_hidden = 0`).bind(pid).first();
    const seller = await DB(c).prepare(`SELECT COUNT(*) n, AVG(r.stars) avg, COUNT(DISTINCT r.product_id) products FROM product_reviews r JOIN products p ON p.id = r.product_id
      WHERE r.is_hidden = 0 AND p.seller_id = (SELECT seller_id FROM products WHERE id = ?) AND r.product_id <> ?`).bind(pid, pid).first();
    const items = (await DB(c).prepare(`SELECT id, name, stars, body, created_at, updated_at FROM product_reviews WHERE product_id = ? AND is_hidden = 0 ORDER BY (body IS NOT NULL AND body <> '') DESC, updated_at DESC LIMIT 30`).bind(pid).all()).results;
    const g = await grantFor(c, pid);
    const mine = g ? await DB(c).prepare('SELECT stars, body FROM product_reviews WHERE grant_id = ?').bind(g.id).first() : null;
    return c.json({ summary: { count: sum.n, avg: sum.avg ? Math.round(sum.avg * 10) / 10 : null, dist: [sum.s5 || 0, sum.s4 || 0, sum.s3 || 0, sum.s2 || 0, sum.s1 || 0] },
      seller: seller.n ? { count: seller.n, avg: Math.round(seller.avg * 10) / 10, products: seller.products } : null, items, can_review: !!g, mine });
  });
  app.post('/api/shop/p/:id/reviews', async (c) => {
    const pid = c.req.param('id'), b = await body(c), t = now(), u = c.get('user');
    const g = await grantFor(c, pid);
    if (!g) no(403, 'only people who bought this can review it', 'not_owned');
    const stars = Math.round(Number(b.stars));
    if (!(stars >= 1 && stars <= 5)) no(400, 'pick 1 to 5 stars', 'invalid');
    const text = b.body == null ? null : String(b.body).trim().slice(0, 2000) || null;
    const name = shortName(u?.display_name || u?.name, g.email);
    await DB(c).prepare(`INSERT INTO product_reviews (id, product_id, grant_id, user_id, name, stars, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(grant_id) DO UPDATE SET stars = excluded.stars, body = excluded.body, name = excluded.name, updated_at = excluded.updated_at`).bind(uid('rv'), pid, g.id, g.user_id || u?.id || null, name, stars, text, t, t).run();
    track(c, g.user_id || 'buyer:' + g.id, 'product reviewed', { product_id: pid, stars, has_text: !!text, $process_person_profile: !!g.user_id });
    return c.json({ ok: true });
  });

  return { orderEvent };
}
