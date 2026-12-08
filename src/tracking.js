// Gorilla Squad tracking: what the system records itself, so payouts rest on records and not on anyone's word.
//
//   fixed        stories, posts, reviews. Nothing outside records them, so the proof is logged the moment it is sent and
//                paid its fixed fee 24 hours later unless the seller or an admin flagged it first. The fee can step up with
//                the creator's audience (terms.tiers).
//   performance  clicks and sales. Clicks on the creator's link (/s/<code>) and sales reported by the seller's store
//                (a Gumroad ping) or by the seller (an Amazon Attribution report) are recorded here and paid per unit.
//
// Every payout lands as a delivery, so the deal's proof list, the seller's checks and the admin's records stay one list.

export const DAY = 86400000;
export const CHECK_AFTER = DAY;            // a fixed-price proof is paid this long after it is sent, unless flagged
export const SALE_HOLD = 7 * DAY;          // a store sale is paid once a refund is no longer likely
export const FIXED = new Set(['story', 'post', 'review']);
export const PERFORMANCE = new Set(['traffic', 'sales']);
// an open affiliate program's sales are paid by the source platform, never by us
export const OPEN_HOSTS = { gumroad: /(^|\.)gumroad\.com$|(^|\.)gum\.co$/, selar: /(^|\.)selar\.(com|co)$/ };
export const payKind = (slug) => (FIXED.has(slug) ? 'fixed' : PERFORMANCE.has(slug) ? 'performance' : slug === 'open' ? 'external' : 'checked');

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const json = (s, d = {}) => { try { return JSON.parse(s || ''); } catch { return d; } };
const CODE = 'abcdefghjkmnpqrstuvwxyz23456789';
const newCode = () => [...crypto.getRandomValues(new Uint8Array(7))].map((b) => CODE[b % CODE.length]).join('');
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|twitter|slack|discord|linkedin|embedly|skype|curl|wget|python|java\/|okhttp|httpclient|headless|lighthouse|monitor/i;

/** the fixed fee for a creator with this many followers: the highest tier they reach, else the base fee */
export function feeFor(terms, followers) {
  let fee = Number(terms?.fee_cents) || 0;
  for (const [min, cents] of (Array.isArray(terms?.tiers) ? terms.tiers : []).slice().sort((a, b) => a[0] - b[0]))
    if ((followers || 0) >= min) fee = cents;
  return fee;
}

/** money left for this deal: the job's hold minus what was already paid, or the offer budget left. null: no limit is set */
async function moneyLeft(DB, rid) {
  const r = await DB.prepare(`SELECT h.amount_cents hold, o.budget_cents budget, o.id offer_id,
      (SELECT COALESCE(SUM(amount_cents), 0) FROM deliveries WHERE relationship_id = r.id AND status = 'verified' AND is_deleted = 0) paid,
      (SELECT COALESCE(SUM(d.amount_cents), 0) FROM deliveries d JOIN relationships r2 ON r2.id = d.relationship_id WHERE r2.offer_id = o.id AND d.status = 'verified' AND d.is_deleted = 0) offer_paid
    FROM relationships r JOIN offers o ON o.id = r.offer_id LEFT JOIN holds h ON h.relationship_id = r.id AND h.status = 'held' WHERE r.id = ?`).bind(rid).first();
  if (!r) return 0;
  if (r.hold != null) return Math.max(0, r.hold - r.paid);
  if (r.budget != null) return Math.max(0, r.budget - r.offer_paid);
  return null;
}

const payDelivery = (DB, id, rid, amount, note, t) => DB.prepare(`INSERT INTO deliveries (id, relationship_id, delivery_type_id, note, status, is_verified, verified_at, verification_note, amount_cents, is_tracked, created_at, updated_at)
  VALUES (?, ?, 'dt-tracked', ?, 'verified', 1, ?, 'Recorded by Gorilla Squad', ?, 1, ?, ?)`).bind(id, rid, note, t, amount, t, t);

/**
 * Pay what is due. Fixed proofs whose 24 hours have passed with no flag are paid their fee. Tracked clicks and sales are
 * paid per unit, once a day per deal (force: now). rid: only this deal.
 */
export async function trackSweep(DB, { t = Date.now(), rid = null, force = false, uid } = {}) {
  const id = uid || ((p) => p + '-' + Date.now().toString(36) + hex(crypto.getRandomValues(new Uint8Array(6))));
  const out = { fixed: 0, clicks: 0, sales: 0, held: 0 };
  // 1. fixed proofs whose time is up
  const due = (await DB.prepare(`SELECT d.id, d.relationship_id, d.auto_amount_cents FROM deliveries d JOIN relationships r ON r.id = d.relationship_id
    WHERE d.status = 'submitted' AND d.is_deleted = 0 AND d.check_due_at IS NOT NULL AND d.check_due_at <= ? AND r.status = 'active' ${rid ? 'AND r.id = ?' : ''} LIMIT 200`)
    .bind(...[t, ...(rid ? [rid] : [])]).all()).results;
  for (const d of due) {
    const left = await moneyLeft(DB, d.relationship_id), want = d.auto_amount_cents || 0;
    const amount = left == null ? want : Math.min(want, left);
    if (want > 0 && amount < want) {   // the job's money is used up: leave it for the seller to decide, and say why
      await DB.prepare(`UPDATE deliveries SET check_due_at = NULL, verification_note = 'Not paid automatically: the money for this job is used up', updated_at = ? WHERE id = ?`).bind(t, d.id).run();
      out.held++; continue;
    }
    await DB.prepare(`UPDATE deliveries SET status = 'verified', is_verified = 1, verified_at = ?, amount_cents = ?, verification_note = 'Paid automatically: 24 hours passed with no flag', updated_at = ? WHERE id = ? AND status = 'submitted'`)
      .bind(t, amount, t, d.id).run();
    out.fixed++;
  }
  // 2. tracked clicks and sales, per deal
  const deals = (await DB.prepare(`SELECT r.id, r.terms_snapshot, ot.slug type, o.currency, l.id link_id,
      (SELECT MAX(created_at) FROM deliveries WHERE relationship_id = r.id AND is_tracked = 1) last_paid
    FROM relationships r JOIN offers o ON o.id = r.offer_id JOIN offer_types ot ON ot.id = o.offer_type_id JOIN track_links l ON l.relationship_id = r.id
    WHERE r.status = 'active' AND l.is_blocked = 0 AND l.is_deleted = 0 AND ot.slug IN ('traffic', 'sales') ${rid ? 'AND r.id = ?' : ''}`).bind(...(rid ? [rid] : [])).all()).results;
  for (const r of deals) {
    if (!force && r.last_paid && t - r.last_paid < DAY) continue;
    const terms = json(r.terms_snapshot, {}).terms || {};
    let left = await moneyLeft(DB, r.id);
    if (r.type === 'traffic') {
      const rate = Number(terms.rate_cents) || 0, cap = Number(terms.daily_cap) || 0;
      if (!rate) continue;
      const clicks = (await DB.prepare(`SELECT id, created_at FROM track_clicks WHERE link_id = ? AND is_unique = 1 AND is_bot = 0 AND settled_delivery_id IS NULL ORDER BY created_at LIMIT 5000`).bind(r.link_id).all()).results;
      // a daily cap counts clicks already paid that day
      const paidByDay = cap ? Object.fromEntries((await DB.prepare(`SELECT created_at / ${DAY} d, COUNT(*) n FROM track_clicks WHERE link_id = ? AND settled_delivery_id IS NOT NULL GROUP BY d`).bind(r.link_id).all()).results.map((x) => [x.d, x.n])) : {};
      const take = [];
      for (const k of clicks) {
        const d = Math.floor(k.created_at / DAY);
        if (cap && (paidByDay[d] || 0) >= cap) continue;
        if (left != null && (take.length + 1) * rate > left) break;
        paidByDay[d] = (paidByDay[d] || 0) + 1; take.push(k.id);
      }
      if (!take.length) continue;
      const did = id('dl');
      await DB.batch([payDelivery(DB, did, r.id, take.length * rate, `${take.length} unique ${take.length === 1 ? 'click' : 'clicks'} on the creator's link`, t),
        ...chunks(take, 90).map((ids) => DB.prepare(`UPDATE track_clicks SET settled_delivery_id = ? WHERE id IN (${ids.map(() => '?').join(',')})`).bind(did, ...ids))]);
      out.clicks += take.length;
    } else {
      const pct = Number(terms.percent) || 0, each = Number(terms.amount_cents) || 0;
      const sales = (await DB.prepare(`SELECT * FROM track_sales WHERE link_id = ? AND settled_delivery_id IS NULL AND is_refunded = 0 AND is_flagged = 0
        AND (source <> 'gumroad' OR created_at <= ?) ORDER BY created_at LIMIT 500`).bind(r.link_id, t - SALE_HOLD).all()).results;
      const take = [];
      let amount = 0, orders = 0;
      for (const s of sales) {
        if (pct && s.currency !== (r.currency || 'USD')) {   // a commission in another currency needs a person
          await DB.prepare(`UPDATE track_sales SET is_flagged = 1, flag_reason = 'Sold in another currency than the offer', updated_at = ? WHERE id = ?`).bind(t, s.id).run(); continue;
        }
        const pay = pct ? Math.round(s.amount_cents * pct / 100) : each * s.orders;
        if (left != null && amount + pay > left) break;
        amount += pay; orders += s.orders; take.push(s.id);
      }
      if (!take.length) continue;
      const did = id('dl');
      await DB.batch([payDelivery(DB, did, r.id, amount, `${orders} ${orders === 1 ? 'sale' : 'sales'} through the creator's link`, t),
        ...chunks(take, 90).map((ids) => DB.prepare(`UPDATE track_sales SET settled_delivery_id = ?, updated_at = ? WHERE id IN (${ids.map(() => '?').join(',')})`).bind(did, t, ...ids))]);
      out.sales += orders;
      left = left == null ? null : left - amount;
    }
  }
  return out;
}
const chunks = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

export function trackingRoutes(app, { needUser, needAdmin, uid, now, HttpError, track = () => {} }) {
  const DB = (c) => c.env.DB;
  const no = (status, msg, code) => { throw new HttpError(status, msg, code); };
  const body = async (c) => { const b = await c.req.json().catch(() => null); return b && typeof b === 'object' ? b : {}; };
  const origin = (c) => new URL(c.req.url).origin;

  // who is asking about this deal: its seller, its creator, or an admin
  const party = async (c, rid) => {
    const u = needUser(c);
    const r = await DB(c).prepare(`SELECT r.*, o.title offer_title, o.currency, o.product_id, ot.slug type, p.url product_url, s.user_id seller_user_id, m.user_id marketer_user_id
      FROM relationships r JOIN offers o ON o.id = r.offer_id JOIN offer_types ot ON ot.id = o.offer_type_id JOIN products p ON p.id = o.product_id
      JOIN sellers s ON s.id = p.seller_id JOIN marketers m ON m.id = r.marketer_id WHERE r.id = ?`).bind(rid).first();
    if (!r) no(404, 'no such deal', 'not_found');
    const side = r.seller_user_id === u.id ? 'seller' : r.marketer_user_id === u.id ? 'marketer' : u.role === 'admin' ? 'admin' : null;
    if (!side) no(404, 'no such deal', 'not_found');
    return { u, r, side };
  };
  // the deal's link, made the first time anyone asks for it
  const linkFor = async (c, r) => {
    let l = await DB(c).prepare('SELECT * FROM track_links WHERE relationship_id = ?').bind(r.id).first();
    if (l) return l;
    const t = now();
    for (let i = 0; i < 5 && !l; i++) {
      await DB(c).prepare('INSERT OR IGNORE INTO track_links (id, code, relationship_id, offer_id, marketer_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(uid('tl'), newCode(), r.id, r.offer_id, r.marketer_id, t, t).run();
      l = await DB(c).prepare('SELECT * FROM track_links WHERE relationship_id = ?').bind(r.id).first();
    }
    return l;
  };
  const stats = async (c, linkId) => {
    const k = await DB(c).prepare(`SELECT COUNT(*) total, COALESCE(SUM(is_unique = 1 AND is_bot = 0), 0) real, COALESCE(SUM(is_bot), 0) bots,
        COALESCE(SUM(is_unique = 1 AND is_bot = 0 AND created_at > ?), 0) today, COALESCE(SUM(settled_delivery_id IS NOT NULL), 0) paid FROM track_clicks WHERE link_id = ?`).bind(now() - DAY, linkId).first();
    const s = await DB(c).prepare(`SELECT COUNT(*) n, COALESCE(SUM(orders), 0) orders, COALESCE(SUM(amount_cents), 0) cents, COALESCE(SUM(is_refunded), 0) refunded,
        COALESCE(SUM(settled_delivery_id IS NULL AND is_refunded = 0 AND is_flagged = 0), 0) waiting, COALESCE(SUM(is_flagged), 0) flagged FROM track_sales WHERE link_id = ?`).bind(linkId).first();
    const recent = (await DB(c).prepare(`SELECT id, source, orders, amount_cents, currency, is_refunded, is_flagged, flag_reason, settled_delivery_id, created_at FROM track_sales WHERE link_id = ? ORDER BY created_at DESC LIMIT 20`).bind(linkId).all()).results;
    return { clicks: k, sales: { ...s, recent } };
  };

  // the creator's link: count the visit, then send them on. Robots and link previews are recorded but never counted.
  app.get('/s/:code', async (c) => {
    const l = await DB(c).prepare(`SELECT l.*, r.status r_status, p.url product_url, p.id product_id, p.hosted, ot.slug type FROM track_links l JOIN relationships r ON r.id = l.relationship_id
      JOIN offers o ON o.id = l.offer_id JOIN offer_types ot ON ot.id = o.offer_type_id JOIN products p ON p.id = o.product_id WHERE l.code = ?`).bind(c.req.param('code')).first();
    if (!l) return c.redirect('/', 302);
    const t = now(), ua = c.req.header('user-agent') || '', ip = c.req.header('cf-connecting-ip') || (c.req.header('x-forwarded-for') || '').split(',')[0].trim();
    const bot = !ua || BOT.test(ua) ? 1 : 0;
    const hash = await sha([ip, ua, Math.floor(t / DAY), l.id].join('|'));
    const counted = !bot && !l.is_blocked && !l.is_deleted && l.r_status === 'active';
    const seen = counted && await DB(c).prepare('SELECT 1 FROM track_clicks WHERE link_id = ? AND ip_hash = ? LIMIT 1').bind(l.id, hash).first();
    let ref = null; try { ref = new URL(c.req.header('referer') || '').host || null; } catch { /* no referer */ }
    await DB(c).prepare('INSERT INTO track_clicks (id, link_id, ip_hash, country, referer_host, is_unique, is_bot, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(uid('tc'), l.id, hash, c.req.raw.cf?.country || null, ref, counted && !seen ? 1 : 0, bot, t).run();
    // one event per real visitor a day, with no person behind it (the visitor is anonymous)
    if (counted && !seen) track(c, 'visitor:' + hash.slice(0, 24), 'link clicked', { offer_id: l.offer_id, link: l.code, type: l.type, has_destination: !!l.destination, referer_host: ref, $process_person_profile: false });
    // a product we sell ourselves: its own page, with the link remembered so the sale is credited to this marketer
    if (l.hosted) {
      const res = c.redirect(`${origin(c)}/app/?ref=${l.code}#p/${l.product_id}`, 302);
      res.headers.append('set-cookie', `gs_ref=${l.code}; Max-Age=2592000; Path=/; SameSite=Lax; Secure; HttpOnly`);
      return res;
    }
    let to = l.destination || l.product_url || `${origin(c)}/app/#offer/${l.offer_id}`;
    try { const u = new URL(to); u.searchParams.set('gs', l.code); to = u.toString(); } catch { /* keep as is */ }
    return c.redirect(to, 302);
  });

  // the deal's tracking, for its seller, its creator and admins
  app.get('/api/squad/relationships/:id/tracking', async (c) => {
    const { r, side } = await party(c, c.req.param('id'));
    await trackSweep(DB(c), { rid: r.id, uid });   // pay anything that came due before showing it
    const l = await linkFor(c, r);
    const terms = json(r.terms_snapshot, {}).terms || {};
    return c.json({
      pay: payKind(r.type), type: r.type, terms, side,
      link: { code: l.code, url: `${origin(c)}/s/${l.code}`, destination: l.destination, default_destination: r.product_url, is_blocked: !!l.is_blocked },
      ...(await stats(c, l.id)),
      due: (await DB(c).prepare(`SELECT COUNT(*) n, MIN(check_due_at) next FROM deliveries WHERE relationship_id = ? AND status = 'submitted' AND check_due_at IS NOT NULL AND is_deleted = 0`).bind(r.id).first()),
    });
  });

  // the seller can point this creator's link somewhere else, e.g. their Amazon Attribution link for this creator
  app.put('/api/squad/relationships/:id/tracking', async (c) => {
    const { r, side } = await party(c, c.req.param('id')), b = await body(c);
    // on an open program it is the marketer who sets it: their own affiliate link on the program's site
    const open = r.type === 'open';
    if (side === 'marketer' && !open) no(403, 'only the seller sets where the link goes', 'forbidden');
    let dest = b.destination ? String(b.destination).trim() : null;
    if (dest) { try { const u = new URL(dest); if (!/^https?:$/.test(u.protocol)) throw 0; dest = u.toString(); } catch { no(400, 'the link must start with https://', 'invalid'); } }
    if (dest && open) {
      const program = (json(r.terms_snapshot, {}).terms || {}).program, host = new URL(dest).hostname.toLowerCase();
      const ok = OPEN_HOSTS[program]?.test(host);
      if (!ok) no(400, `paste your own affiliate link from ${program === 'selar' ? 'Selar' : 'Gumroad'}`, 'invalid');
    }
    const l = await linkFor(c, r);
    await DB(c).prepare('UPDATE track_links SET destination = ?, updated_at = ? WHERE id = ?').bind(dest, now(), l.id).run();
    return c.json({ ok: true });
  });

  // the seller reports orders from a store that cannot tell us itself (Amazon: from the Attribution report for this creator's link)
  app.post('/api/squad/relationships/:id/sales', async (c) => {
    const { u, r, side } = await party(c, c.req.param('id')), b = await body(c), t = now();
    if (side === 'marketer') no(403, 'only the seller or an admin reports sales', 'forbidden');
    const orders = Math.floor(Number(b.orders));
    if (!(orders >= 1 && orders <= 100000)) no(400, 'orders must be 1 or more', 'invalid');
    const cents = Math.floor(Number(b.amount_cents) || 0);
    if (cents < 0 || cents > 1e10) no(400, 'amount is out of range', 'invalid');
    const l = await linkFor(c, r);
    const sid = uid('ts');
    await DB(c).prepare(`INSERT INTO track_sales (id, source, external_id, link_id, product_name, orders, amount_cents, currency, reported_by, created_at, updated_at) VALUES (?, 'amazon', ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(sid, String(b.period || sid).slice(0, 80) + ':' + sid, l.id, r.offer_title, orders, cents, r.currency || 'USD', u.id, t, t).run();
    return c.json({ ok: true }, 201);
  });

  // stores a seller connected
  app.get('/api/squad/track/sources', async (c) => {
    const u = needUser(c);
    const rows = (await DB(c).prepare('SELECT * FROM track_sources WHERE seller_user_id = ? AND is_deleted = 0').bind(u.id).all()).results;
    return c.json({ sources: rows.map((s) => ({ id: s.id, kind: s.kind, last_event_at: s.last_event_at, ping_url: s.kind === 'gumroad' ? `${origin(c)}/api/track/gumroad/${s.secret}` : null })) });
  });
  app.post('/api/squad/track/sources', async (c) => {
    const u = needUser(c), b = await body(c), t = now();
    if (!['gumroad', 'amazon'].includes(b.kind)) no(400, 'kind is gumroad or amazon', 'invalid');
    if (!await DB(c).prepare('SELECT 1 FROM sellers WHERE user_id = ? AND is_deleted = 0').bind(u.id).first()) no(403, 'create a seller account first', 'not_seller');
    await DB(c).prepare('INSERT OR IGNORE INTO track_sources (id, seller_user_id, kind, secret, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(uid('src'), u.id, b.kind, hex(crypto.getRandomValues(new Uint8Array(18))), t, t).run();
    const s = await DB(c).prepare('SELECT * FROM track_sources WHERE seller_user_id = ? AND kind = ? AND is_deleted = 0').bind(u.id, b.kind).first();
    return c.json({ source: { id: s.id, kind: s.kind, ping_url: s.kind === 'gumroad' ? `${origin(c)}/api/track/gumroad/${s.secret}` : null } }, 201);
  });

  // Gumroad Ping: a sale on the seller's Gumroad, with the creator's code in url_params[gs]. Refunds come the same way.
  app.post('/api/track/gumroad/:secret', async (c) => {
    const src = await DB(c).prepare('SELECT * FROM track_sources WHERE secret = ? AND kind = ? AND is_deleted = 0').bind(c.req.param('secret'), 'gumroad').first();
    if (!src) return c.json({ error: 'unknown source' }, 404);
    const f = await c.req.parseBody().catch(() => ({}));
    const get = (k) => (typeof f[k] === 'string' ? f[k] : '');
    const saleId = get('sale_id'); if (!saleId) return c.json({ error: 'no sale_id' }, 400);
    let params = {}; try { params = get('url_params') ? JSON.parse(get('url_params')) : {}; } catch { /* form style below */ }
    const code = (params.gs || get('url_params[gs]') || '').slice(0, 20);
    const t = now(), refunded = get('refunded') === 'true' || get('resource_name') === 'refund';
    const l = code ? await DB(c).prepare(`SELECT l.*, s.user_id seller_user_id, mu.email creator_email FROM track_links l JOIN offers o ON o.id = l.offer_id JOIN products p ON p.id = o.product_id
      JOIN sellers s ON s.id = p.seller_id JOIN marketers m ON m.id = l.marketer_id JOIN users mu ON mu.id = m.user_id WHERE l.code = ?`).bind(code).first() : null;
    const ours = l && l.seller_user_id === src.seller_user_id;   // a code from someone else's offer does not count here
    const email = get('email').trim().toLowerCase(), buyer = email ? await sha(email) : null;
    const self = ours && email && email === String(l.creator_email || '').toLowerCase();
    await DB(c).prepare(`INSERT OR IGNORE INTO track_sales (id, source, source_id, external_id, link_id, product_name, orders, amount_cents, currency, buyer_hash, is_refunded, is_flagged, flag_reason, created_at, updated_at)
      VALUES (?, 'gumroad', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(uid('ts'), src.id, saleId, ours ? l.id : null, get('product_name').slice(0, 200) || null, Math.max(1, parseInt(get('quantity'), 10) || 1),
        Math.max(0, parseInt(get('price'), 10) || 0), (get('currency') || 'usd').toUpperCase(), buyer, refunded ? 1 : 0,
        self || (code && !ours) ? 1 : 0, self ? 'The creator bought it themselves' : code && !ours ? 'A code from another seller' : null, t, t).run();
    if (refunded) await DB(c).prepare(`UPDATE track_sales SET is_refunded = 1, updated_at = ?, is_flagged = CASE WHEN settled_delivery_id IS NOT NULL THEN 1 ELSE is_flagged END,
      flag_reason = CASE WHEN settled_delivery_id IS NOT NULL THEN 'Refunded after it was paid' ELSE flag_reason END WHERE source = 'gumroad' AND external_id = ?`).bind(t, saleId).run();
    await DB(c).prepare('UPDATE track_sources SET last_event_at = ?, updated_at = ? WHERE id = ?').bind(t, t, src.id).run();
    return c.json({ ok: true });
  });

  // ---------- admin: the whole picture ----------
  app.get('/api/admin/squad/tracking', async (c) => {
    needAdmin(c);
    const t = now(), one = (sql, ...a) => DB(c).prepare(sql).bind(...a).first(), all = async (sql, ...a) => (await DB(c).prepare(sql).bind(...a).all()).results;
    const [links, clicks, week, sales, due, overdue, flagged, sources] = await Promise.all([
      one('SELECT COUNT(*) n FROM track_links WHERE is_deleted = 0'),
      one('SELECT COUNT(*) n, COALESCE(SUM(is_unique = 1 AND is_bot = 0), 0) real, COALESCE(SUM(is_bot), 0) bots FROM track_clicks WHERE created_at > ?', t - DAY),
      one('SELECT COUNT(*) n, COALESCE(SUM(is_unique = 1 AND is_bot = 0), 0) real FROM track_clicks WHERE created_at > ?', t - 7 * DAY),
      one(`SELECT COUNT(*) n, COALESCE(SUM(orders), 0) orders, COALESCE(SUM(is_refunded), 0) refunded, COALESCE(SUM(settled_delivery_id IS NULL AND is_refunded = 0 AND is_flagged = 0), 0) waiting FROM track_sales`),
      one(`SELECT COUNT(*) n FROM deliveries WHERE status = 'submitted' AND check_due_at > ? AND is_deleted = 0`, t),
      one(`SELECT COUNT(*) n FROM deliveries WHERE status = 'submitted' AND check_due_at <= ? AND is_deleted = 0`, t),
      one('SELECT COUNT(*) n FROM track_sales WHERE is_flagged = 1'),
      one('SELECT COUNT(*) n FROM track_sources WHERE is_deleted = 0')]);
    // creators whose clicks look wrong: many robots, or many clicks from one person
    const odd = await all(`SELECT l.id, l.code, mu.email creator, o.title offer, COUNT(*) total, SUM(k.is_bot) bots, SUM(k.is_unique = 1 AND k.is_bot = 0) real
      FROM track_clicks k JOIN track_links l ON l.id = k.link_id JOIN offers o ON o.id = l.offer_id JOIN marketers m ON m.id = l.marketer_id JOIN users mu ON mu.id = m.user_id
      WHERE k.created_at > ? GROUP BY l.id HAVING total >= 10 AND (bots * 2 > total OR real * 3 < total) ORDER BY total DESC LIMIT 20`, t - 7 * DAY);
    return c.json({ links, clicks, week, sales, checks: { due: due.n, overdue: overdue.n }, flagged: flagged.n, sources: sources.n, odd });
  });
  // pay what is due now. Locally (sign-in links shown on screen) a test can pass `at` to act as if it were later.
  app.post('/api/admin/squad/tracking/sweep', async (c) => {
    needAdmin(c); const b = await body(c);
    const t = c.env.EMAIL_MODE === 'show' && Number(b.at) > 0 ? Number(b.at) : now();
    return c.json({ done: await trackSweep(DB(c), { t, force: true, uid }) });
  });
  // mark a click as a robot or a person; flag, clear or refund a sale
  app.post('/api/admin/squad/clicks/:id', async (c) => {
    needAdmin(c); const b = await body(c);
    if (!['bot', 'human'].includes(b.action)) no(400, 'action is bot or human', 'invalid');
    const k = await DB(c).prepare('SELECT * FROM track_clicks WHERE id = ?').bind(c.req.param('id')).first();
    if (!k) no(404, 'no such click', 'not_found');
    if (k.settled_delivery_id) no(409, 'this click was already paid', 'settled');
    await DB(c).prepare('UPDATE track_clicks SET is_bot = ? WHERE id = ?').bind(b.action === 'bot' ? 1 : 0, k.id).run();
    return c.json({ ok: true });
  });
  app.post('/api/admin/squad/sales/:id', async (c) => {
    needAdmin(c); const b = await body(c), t = now();
    const sets = { flag: 'is_flagged = 1, flag_reason = ?', unflag: 'is_flagged = 0, flag_reason = NULL', refund: 'is_refunded = 1' }[b.action];
    if (!sets) no(400, 'action is flag, unflag or refund', 'invalid');
    const args = b.action === 'flag' ? [String(b.note || 'Flagged by an admin').slice(0, 300)] : [];
    const r = await DB(c).prepare(`UPDATE track_sales SET ${sets}, updated_at = ? WHERE id = ?`).bind(...args, t, c.req.param('id')).run();
    if (!r.meta.changes) no(404, 'no such sale', 'not_found');
    return c.json({ ok: true });
  });
}
