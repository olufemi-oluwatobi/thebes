import { trackSweep, feeFor, FIXED, CHECK_AFTER } from './tracking.js';
import { provider, TOPUP_CURRENCIES } from './payments.js';
// Gorilla Squad API: the offer model.
//   users · companies · sellers · marketers · socials · products · offer_types · delivery_types
//   offers → interests (accepted or denied by the seller) → relationships → deliveries (verified) and messages
// Every main row has is_verified, is_deleted and is_blocked. Deleted rows are never shown; blocked rows cannot act.
// Mounted on the Thebes Worker; the games engine is untouched. Helpers come from worker.js.

export const PLATFORMS = ['x', 'instagram', 'tiktok', 'youtube', 'linkedin', 'facebook', 'whatsapp', 'telegram', 'substack', 'newsletter', 'reddit', 'discord', 'twitch', 'website', 'other'];
export const CATEGORIES = ['physical', 'digital', 'software', 'service', 'content', 'other'];
export const CURRENCIES = ['USD', 'EUR', 'GBP', 'NGN', 'GHS', 'KES', 'ZAR'];
const MEDIA_LIMITS = { image: 5 * 1024 * 1024, video: 30 * 1024 * 1024, creator_video: 30 * 1024 * 1024, proof: 5 * 1024 * 1024 };
// kinds that only the owner, an admin and the seller they were delivered to can see. A proof is stored as an image with is_private = 1.
const PRIVATE_MEDIA = new Set(['creator_video', 'proof']);
const IMAGE_MEDIA = new Set(['image', 'proof']);
const isPrivate = (m) => m.kind === 'creator_video' || !!m.is_private;
const PAGE = 50;

export function squadRoutes(app, h) {
  const { needUser, needAdmin, fail, uid, now, json, HttpError } = h;
  const track = h.track || (() => {}); // product analytics (PostHog), off when not set up
  const DB = (c) => c.env.DB;
  const no = (status, msg, code) => { throw new HttpError(status, msg, code); };
  const body = async (c) => { const b = await c.req.json().catch(() => null); return b && typeof b === 'object' && !Array.isArray(b) ? b : {}; };
  const live = (r) => !!r && !r.is_deleted && !r.is_blocked;
  const bool = (v) => (v ? 1 : 0);

  // ---------- field checks ----------
  const text = (v, field, { min = 0, max = 200, required = false } = {}) => {
    if (v == null || String(v).trim() === '') { if (required) no(400, `${field} is required`, 'invalid'); return null; }
    const s = String(v).trim();
    if (s.length < min) no(400, `${field} is too short (at least ${min} characters)`, 'invalid');
    if (s.length > max) no(400, `${field} is too long (at most ${max} characters)`, 'invalid');
    return s;
  };
  const url = (v, field, required = false) => {
    const s = text(v, field, { max: 2000, required });
    if (s == null) return null;
    try { const u = new URL(s); if (u.protocol !== 'https:' && u.protocol !== 'http:') throw 0; return u.toString(); }
    catch { no(400, `${field} must be a web link starting with https://`, 'invalid'); }
  };
  const country = (v, field = 'country', required = false) => {
    const s = text(v, field, { max: 2, required });
    if (s == null) return null;
    if (!/^[A-Za-z]{2}$/.test(s)) no(400, `${field} is a two-letter code, like US or NG`, 'invalid');
    return s.toUpperCase();
  };
  const countries = (v, field) => {
    if (v == null) return [];
    if (!Array.isArray(v)) no(400, `${field} must be a list of country codes`, 'invalid');
    return [...new Set(v.map((x) => country(x, field, true)))].slice(0, 100);
  };
  const intIn = (v, field, min, max, required = false) => {
    if (v == null || v === '') { if (required) no(400, `${field} is required`, 'invalid'); return null; }
    const n = Number(v);
    if (!Number.isInteger(n) || n < min || n > max) no(400, `${field} must be a whole number from ${min} to ${max}`, 'invalid');
    return n;
  };
  const obj = (v, field) => {
    if (v == null) return {};
    if (typeof v !== 'object' || Array.isArray(v)) no(400, `${field} must be an object`, 'invalid');
    const s = JSON.stringify(v);
    if (s.length > 20000) no(400, `${field} is too large`, 'invalid');
    return v;
  };
  const slugify = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40);
  const page = (c) => ({ limit: Math.min(Math.max(parseInt(c.req.query('limit') || PAGE, 10) || PAGE, 1), 100), before: parseInt(c.req.query('before') || '0', 10) || null });

  // ---------- who is acting ----------
  const me = (c) => {
    const u = needUser(c);
    if (u.is_deleted) no(401, 'this account was deleted', 'deleted');
    if (u.is_blocked) no(403, 'this account is blocked', 'blocked');
    return u;
  };
  const sellerOf = (c, userId) => DB(c).prepare('SELECT * FROM sellers WHERE user_id = ?').bind(userId).first();
  const marketerOf = (c, userId) => DB(c).prepare('SELECT * FROM marketers WHERE user_id = ?').bind(userId).first();
  const asSeller = async (c) => {
    const u = me(c), s = await sellerOf(c, u.id);
    if (!s || s.is_deleted) no(403, 'set up your seller profile first', 'no_seller');
    if (s.is_blocked) no(403, 'your seller profile is blocked', 'blocked');
    return { u, s };
  };
  const asMarketer = async (c) => {
    const u = me(c), m = await marketerOf(c, u.id);
    if (!m || m.is_deleted) no(403, 'set up your marketer profile first', 'no_marketer');
    if (m.is_blocked) no(403, 'your marketer profile is blocked', 'blocked');
    return { u, m };
  };
  const isAdmin = (c) => { const u = c.get('user'); return !!u && u.role === 'admin'; };

  // ---------- shapes sent to the app ----------
  const flags = (r) => ({ is_verified: !!r.is_verified, is_deleted: !!r.is_deleted, is_blocked: !!r.is_blocked });
  const userOut = (u) => u && ({ id: u.id, email: u.email, display_name: u.display_name, first_name: u.first_name, last_name: u.last_name, role: u.role, ...flags(u) });
  const publicUser = (u) => u && ({ id: u.id, display_name: u.display_name || [u.first_name, u.last_name].filter(Boolean).join(' ') || null, first_name: u.first_name, last_name: u.last_name, is_verified: !!u.is_verified });
  const companyOut = (r) => r && ({ id: r.id, slug: r.slug, name: r.name, website: r.website, industry: r.industry, description: r.description, city: r.city, country: r.country, ...flags(r), created_at: r.created_at });
  const sellerOut = (r) => r && ({ id: r.id, user_id: r.user_id, company_id: r.company_id, bio: r.bio, ...flags(r), created_at: r.created_at });
  const marketerOut = (r) => r && ({ id: r.id, user_id: r.user_id, country: r.country, city: r.city, bio: r.bio, niches: json(r.niches, []), languages: json(r.languages, []), ...flags(r), verified_at: r.verified_at, created_at: r.created_at });
  const socialOut = (r) => r && ({ id: r.id, marketer_id: r.marketer_id, platform: r.platform, handle: r.handle, url: r.url, followers: r.followers, audience_countries: json(r.audience_countries, []), ...flags(r), verified_at: r.verified_at, verify_requested_at: r.verify_requested_at || null, verified_followers: r.verified_followers ?? null, verification_note: r.verification_note, created_at: r.created_at });
  const mediaUrl = (id) => '/api/squad/media/' + id + '/file';
  const mediaOut = (r) => r && ({ id: r.id, kind: r.is_private ? 'proof' : r.kind, mime: r.mime, bytes: r.bytes, width: r.width, height: r.height, duration_ms: r.duration_ms, caption: r.caption,
    url: mediaUrl(r.id), poster: r.poster_media_id ? mediaUrl(r.poster_media_id) : null, poster_media_id: r.poster_media_id, ...flags(r), created_at: r.created_at });
  // money: budget_cents is the seller's total, the listing fee sits on top, spent_cents is what verified deliveries have drawn down
  const financials = (r) => {
    const budget = r.budget_cents ?? null, bps = r.platform_fee_bps ?? 500, fee = budget ? Math.round(budget * bps / 10000) : 0, spent = r.spent_cents ?? null;
    return { currency: r.currency || 'USD', budget_cents: budget, payout_cap_cents: r.payout_cap_cents ?? null, platform_fee_bps: bps, listing_fee_cents: fee,
      payment_due_cents: budget ? budget + fee : 0, funding_status: r.funding_status || 'unfunded', funded_cents: r.funded_cents || 0, refunded_cents: r.refunded_cents || 0,
      spent_cents: spent, remaining_cents: budget != null && spent != null ? Math.max(0, budget - spent) : null };
  };
  const productOut = (r) => r && ({ id: r.id, seller_id: r.seller_id, company_id: r.company_id, name: r.name, description: r.description, url: r.url, details: json(r.details, {}), category: r.category || 'physical', image: r.image_key ? '/files/' + r.image_key : null, image_asset_id: r.image_asset_id, cover_media_id: r.cover_media_id || null, cover: r.cover_media_id ? mediaUrl(r.cover_media_id) : (r.image_key ? '/files/' + r.image_key : null), is_flagged: !!r.is_flagged, flag_reason: r.flag_reason, hosted: !!r.hosted, price_cents: r.price_cents ?? null, currency: r.currency || 'USD', youtube_id: r.youtube_id || null, ...flags(r), created_at: r.created_at, updated_at: r.updated_at });
  const typeOut = (r) => r && ({ id: r.id, slug: r.slug, name: r.name, description: r.description, criteria: json(r.criteria, {}), meta: json(r.meta, {}), created_by: r.created_by, is_approved: !!r.is_approved, is_deleted: !!r.is_deleted });
  const offerOut = (r, extra = {}) => r && ({
    id: r.id, product_id: r.product_id, offer_type_id: r.offer_type_id, title: r.title, description: r.description,
    terms: json(r.terms, {}), requirements: json(r.requirements, {}), max_relationships: r.max_relationships, status: r.status,
    financials: financials(r), video_media_id: r.video_media_id || null, video: r.video_media_id ? mediaUrl(r.video_media_id) : null,
    cover_media_id: r.cover_media_id || null, cover: r.cover_media_id ? mediaUrl(r.cover_media_id) : null,
    attachments: json(r.attachments, []).map((x) => ({ ...x, url: mediaUrl(x.id) })), job_budget_cents: r.job_budget_cents ?? null,
    listing: { paid_at: r.listing_paid_at ?? null, paid_with: r.listing_paid_with ?? null, charge_cents: r.listing_charge_cents ?? null },
    ...flags(r), created_at: r.created_at, updated_at: r.updated_at, ...extra,
  });
  const interestOut = (r) => r && ({ id: r.id, offer_id: r.offer_id, marketer_id: r.marketer_id, social_id: r.social_id, message: r.message, status: r.status, decided_at: r.decided_at, decision_note: r.decision_note, created_at: r.created_at });
  const relOut = (r) => r && ({ id: r.id, offer_id: r.offer_id, marketer_id: r.marketer_id, interest_id: r.interest_id, status: r.status, terms_snapshot: json(r.terms_snapshot, {}), ended_reason: r.ended_reason, created_at: r.created_at, updated_at: r.updated_at, ended_at: r.ended_at });
  const deliveryOut = (r) => r && ({ id: r.id, relationship_id: r.relationship_id, delivery_type_id: r.delivery_type_id, social_id: r.social_id, proof_url: r.proof_url, note: r.note, status: r.status, is_verified: !!r.is_verified, verified_at: r.verified_at, verification_note: r.verification_note, media_id: r.media_id || null, media: r.media_id ? mediaUrl(r.media_id) : null, amount_cents: r.amount_cents ?? null, check_due_at: r.check_due_at ?? null, auto_amount_cents: r.auto_amount_cents ?? null, is_tracked: !!r.is_tracked, created_at: r.created_at });
  const messageOut = (r) => r && ({ id: r.id, relationship_id: r.relationship_id, sender_id: r.sender_id, body: r.is_deleted ? null : r.body, is_deleted: !!r.is_deleted, created_at: r.created_at, read_at: r.read_at });

  // ---------- loaders ----------
  const productSql = `SELECT p.*, a.r2_key image_key FROM products p LEFT JOIN assets a ON a.id = p.image_asset_id`;
  const getProduct = (c, id) => DB(c).prepare(`${productSql} WHERE p.id = ?`).bind(id).first();
  // an offer with everything needed to decide who may see or act on it
  const offerCtx = (c, id) => DB(c).prepare(`SELECT o.*,
      p.name p_name, p.is_deleted p_deleted, p.is_blocked p_blocked, p.is_flagged p_flagged, p.seller_id,
      s.user_id seller_user_id, s.is_deleted s_deleted, s.is_blocked s_blocked,
      co.is_deleted co_deleted, co.is_blocked co_blocked,
      t.slug type_slug, t.name type_name, t.criteria type_criteria
    FROM offers o JOIN products p ON p.id = o.product_id JOIN sellers s ON s.id = p.seller_id
    LEFT JOIN companies co ON co.id = p.company_id JOIN offer_types t ON t.id = o.offer_type_id
    WHERE o.id = ?`).bind(id).first();
  const offerVisible = (o) => o && o.status === 'open' && !o.is_deleted && !o.is_blocked && !o.p_deleted && !o.p_blocked && !o.p_flagged && !o.s_deleted && !o.s_blocked && !o.co_deleted && !o.co_blocked;
  const ownsOffer = (o, u) => !!o && !!u && o.seller_user_id === u.id;

  const relCtx = (c, id) => DB(c).prepare(`SELECT r.*, o.title offer_title, o.product_id, o.requirements offer_requirements, o.status offer_status,
      s.user_id seller_user_id, m.user_id marketer_user_id, m.is_blocked m_blocked, m.is_deleted m_deleted, s.is_blocked s_blocked, s.is_deleted s_deleted
    FROM relationships r JOIN offers o ON o.id = r.offer_id JOIN products p ON p.id = o.product_id
    JOIN sellers s ON s.id = p.seller_id JOIN marketers m ON m.id = r.marketer_id WHERE r.id = ?`).bind(id).first();
  const relParty = async (c, id) => {
    const u = me(c), r = await relCtx(c, id);
    if (!r) no(404, 'no such relationship', 'not_found');
    const side = r.seller_user_id === u.id ? 'seller' : r.marketer_user_id === u.id ? 'marketer' : u.role === 'admin' ? 'admin' : null;
    if (!side) no(404, 'no such relationship', 'not_found');
    return { u, r, side };
  };

  // ---------- terms and requirements ----------
  function checkTerms(criteria, terms) {
    const spec = (criteria && criteria.terms) || {};
    if (terms != null && (typeof terms !== 'object' || Array.isArray(terms))) no(400, 'terms must be an object', 'invalid');
    const t = terms || {}, out = {};
    for (const [k, s] of Object.entries(spec)) {
      const v = t[k], label = s.label || k;
      if (v == null || v === '') { if (!s.optional) no(400, `${label} is required for this offer type`, 'invalid_terms'); continue; }
      if (s.type === 'number') {
        const n = Number(v);
        if (!Number.isFinite(n)) no(400, `${label} must be a number`, 'invalid_terms');
        if (s.min != null && n < s.min) no(400, `${label} must be at least ${s.min}`, 'invalid_terms');
        if (s.max != null && n > s.max) no(400, `${label} must be at most ${s.max}`, 'invalid_terms');
        out[k] = n;
      } else if (s.type === 'tiers') {
        // a fee that steps up with the creator's audience: [[followers, fee_cents], ...], up to 5 steps
        if (!Array.isArray(v) || v.length > 5) no(400, `${label} is a list of up to 5 [followers, fee] steps`, 'invalid_terms');
        out[k] = v.map((x) => { const f = Math.floor(Number(x?.[0])), fee = Math.floor(Number(x?.[1]));
          if (!(f >= 1 && f <= 1e9 && fee >= 100 && fee <= 1e8)) no(400, `each step of ${label} needs followers and a fee`, 'invalid_terms'); return [f, fee]; })
          .sort((a, b) => a[0] - b[0]);
      } else if (s.type === 'boolean') out[k] = !!v;
      else {
        const str = String(v).trim().slice(0, s.max || 500);
        if (s.enum && !s.enum.includes(str)) no(400, `${label} must be one of: ${s.enum.join(', ')}`, 'invalid_terms');
        out[k] = str;
      }
    }
    for (const group of criteria?.one_of || []) {
      if (!group.some((k) => out[k] != null)) no(400, `set one of: ${group.map((k) => (spec[k]?.label || k)).join(' or ')}`, 'invalid_terms');
      if (group.filter((k) => out[k] != null).length > 1) no(400, `set only one of: ${group.map((k) => (spec[k]?.label || k)).join(' or ')}`, 'invalid_terms');
    }
    return out;
  }

  async function checkRequirements(c, r) {
    if (r == null) return {};
    if (typeof r !== 'object' || Array.isArray(r)) no(400, 'requirements must be an object', 'invalid');
    const out = {};
    const mf = intIn(r.min_followers, 'min_followers', 0, 1e9);
    if (mf) out.min_followers = mf;
    const cs = countries(r.countries, 'countries'); if (cs.length) out.countries = cs;
    const ac = countries(r.audience_countries, 'audience_countries'); if (ac.length) out.audience_countries = ac;
    if (r.platforms != null) {
      if (!Array.isArray(r.platforms)) no(400, 'platforms must be a list', 'invalid');
      const ps = [...new Set(r.platforms.map((p) => String(p).toLowerCase()))];
      const bad = ps.filter((p) => !PLATFORMS.includes(p));
      if (bad.length) no(400, `unknown platform: ${bad.join(', ')}`, 'invalid');
      if (ps.length) out.platforms = ps;
    }
    if (r.delivery_types != null) {
      if (!Array.isArray(r.delivery_types)) no(400, 'delivery_types must be a list of delivery type slugs', 'invalid');
      const ds = [...new Set(r.delivery_types.map((d) => String(d).toLowerCase()))];
      for (const d of ds) {
        const t = await DB(c).prepare('SELECT 1 FROM delivery_types WHERE slug = ? AND is_approved = 1 AND is_deleted = 0').bind(d).first();
        if (!t) no(400, `unknown delivery type: ${d}`, 'invalid');
      }
      if (ds.length) out.delivery_types = ds;
    }
    if (r.verified_only) out.verified_only = true;
    if (r.verified_socials) out.verified_socials = true;
    return out;
  }

  // can this marketer take this offer? (optionally with this social)
  async function eligibility(c, req, marketer, socialId) {
    const reasons = [];
    if (req.verified_only && !marketer.is_verified) reasons.push('the seller only works with verified marketers');
    if (req.countries && !req.countries.includes(marketer.country)) reasons.push(`you must be based in ${req.countries.join(', ')}`);
    const needsSocial = req.min_followers || req.platforms || req.audience_countries || req.verified_socials;
    if (needsSocial) {
      const rows = (await DB(c).prepare('SELECT * FROM socials WHERE marketer_id = ? AND is_deleted = 0 AND is_blocked = 0').bind(marketer.id).all()).results;
      const fits = (s) => (!req.platforms || req.platforms.includes(s.platform)) && (!req.min_followers || s.followers >= req.min_followers)
        && (!req.audience_countries || json(s.audience_countries, []).some((x) => req.audience_countries.includes(x)))
        && (!(req.verified_only || req.verified_socials) || s.is_verified);
      const pool = socialId ? rows.filter((s) => s.id === socialId) : rows;
      if (!pool.some(fits)) {
        const want = [req.platforms && `on ${req.platforms.join(' or ')}`, req.min_followers && `with ${req.min_followers}+ followers`,
          req.audience_countries && `with an audience in ${req.audience_countries.join(', ')}`, (req.verified_only || req.verified_socials) && 'that is verified'].filter(Boolean).join(' ');
        reasons.push(`you need an account ${want}`);
      }
    }
    return { eligible: reasons.length === 0, reasons };
  }

  // ======================================================================================================
  // me
  // ======================================================================================================
  app.get('/api/squad/me', async (c) => {
    const u = needUser(c);
    const seller = await sellerOf(c, u.id), marketer = await marketerOf(c, u.id);
    const socials = marketer ? (await DB(c).prepare('SELECT * FROM socials WHERE marketer_id = ? AND is_deleted = 0 ORDER BY created_at').bind(marketer.id).all()).results : [];
    const companies = (await DB(c).prepare(`SELECT co.*, m.role member_role FROM company_members m JOIN companies co ON co.id = m.company_id
      WHERE m.user_id = ? AND co.is_deleted = 0 AND co.deleted_at IS NULL ORDER BY co.created_at`).bind(u.id).all()).results;
    const unread = (await DB(c).prepare(`SELECT COUNT(*) n FROM messages g JOIN relationships r ON r.id = g.relationship_id JOIN offers o ON o.id = r.offer_id
      JOIN products p ON p.id = o.product_id JOIN sellers s ON s.id = p.seller_id JOIN marketers m ON m.id = r.marketer_id
      WHERE (s.user_id = ?1 OR m.user_id = ?1) AND g.sender_id <> ?1 AND g.read_at IS NULL AND g.is_deleted = 0`).bind(u.id).first()).n;
    const pending = seller ? (await DB(c).prepare(`SELECT COUNT(*) n FROM interests i JOIN offers o ON o.id = i.offer_id JOIN products p ON p.id = o.product_id
      WHERE p.seller_id = ? AND i.status = 'pending'`).bind(seller.id).first()).n : 0;
    return c.json({ user: userOut(u), seller: sellerOut(seller), marketer: marketerOut(marketer), socials: socials.map(socialOut),
      companies: companies.map((r) => ({ ...companyOut(r), member_role: r.member_role })), counts: { unread_messages: unread, pending_interests: pending },
      listing: { free_left: await creditsOf(c, u.id), prices: listingPrices(c.env) } });
  });

  app.patch('/api/squad/me', async (c) => {
    const u = me(c), b = await body(c);
    const set = {};
    for (const k of ['first_name', 'last_name', 'display_name']) if (k in b) set[k] = text(b[k], k.replace('_', ' '), { max: 60 });
    if (!Object.keys(set).length) return c.json({ user: userOut(u) });
    const keys = Object.keys(set);
    await DB(c).prepare(`UPDATE users SET ${keys.map((k) => k + ' = ?').join(', ')}, updated_at = ? WHERE id = ?`).bind(...keys.map((k) => set[k]), now(), u.id).run();
    return c.json({ user: userOut({ ...u, ...set }) });
  });

  // soft-delete the account: withdraw interests, end relationships, close offers, sign out
  app.delete('/api/squad/me', async (c) => {
    const u = me(c), t = now(), D = DB(c);
    const seller = await sellerOf(c, u.id), marketer = await marketerOf(c, u.id);
    const q = [D.prepare('UPDATE users SET is_deleted = 1, deleted_at = ?, updated_at = ? WHERE id = ?').bind(t, t, u.id)];
    if (marketer) q.push(
      D.prepare('UPDATE marketers SET is_deleted = 1, updated_at = ? WHERE id = ?').bind(t, marketer.id),
      D.prepare('UPDATE socials SET is_deleted = 1, updated_at = ? WHERE marketer_id = ?').bind(t, marketer.id),
      D.prepare("UPDATE interests SET status = 'withdrawn', updated_at = ? WHERE marketer_id = ? AND status = 'pending'").bind(t, marketer.id),
      D.prepare("UPDATE relationships SET status = 'ended', ended_by = ?, ended_reason = 'account deleted', ended_at = ?, updated_at = ? WHERE marketer_id = ? AND status <> 'ended'").bind(u.id, t, t, marketer.id));
    if (seller) q.push(
      D.prepare('UPDATE sellers SET is_deleted = 1, updated_at = ? WHERE id = ?').bind(t, seller.id),
      D.prepare(`UPDATE interests SET status = 'denied', decision_note = 'account deleted', decided_at = ?, updated_at = ? WHERE status = 'pending' AND offer_id IN
        (SELECT o.id FROM offers o JOIN products p ON p.id = o.product_id WHERE p.seller_id = ?)`).bind(t, t, seller.id),
      D.prepare(`UPDATE relationships SET status = 'ended', ended_by = ?, ended_reason = 'account deleted', ended_at = ?, updated_at = ? WHERE status <> 'ended' AND offer_id IN
        (SELECT o.id FROM offers o JOIN products p ON p.id = o.product_id WHERE p.seller_id = ?)`).bind(u.id, t, t, seller.id),
      D.prepare(`UPDATE offers SET status = 'closed', updated_at = ? WHERE product_id IN (SELECT id FROM products WHERE seller_id = ?)`).bind(t, seller.id),
      D.prepare('UPDATE products SET is_deleted = 1, updated_at = ? WHERE seller_id = ?').bind(t, seller.id));
    q.push(D.prepare('UPDATE media SET is_deleted = 1, updated_at = ? WHERE owner_user_id = ?').bind(t, u.id));
    q.push(D.prepare('DELETE FROM sessions WHERE user_id = ?').bind(u.id));
    await D.batch(q);
    return c.json({ ok: true });
  });

  // ======================================================================================================
  // companies
  // ======================================================================================================
  app.post('/api/squad/companies', async (c) => {
    const u = me(c), b = await body(c), t = now();
    const name = text(b.name, 'company name', { min: 2, max: 80, required: true });
    const fields = { website: url(b.website, 'website'), industry: text(b.industry, 'industry', { max: 60 }), description: text(b.description, 'description', { max: 1000 }),
      city: text(b.city, 'city', { max: 60 }), country: country(b.country) };
    const base = slugify(name).replace(/_/g, '-') || 'company';
    let slug = base;
    for (let i = 0; i < 5 && await DB(c).prepare('SELECT 1 FROM companies WHERE slug = ?').bind(slug).first(); i++) slug = `${base}-${Math.random().toString(36).slice(2, 6)}`;
    const id = uid('co');
    const q = [
      DB(c).prepare(`INSERT INTO companies (id, slug, name, website, industry, description, city, country, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(id, slug, name, fields.website, fields.industry, fields.description, fields.city, fields.country, u.id, t, t),
      DB(c).prepare("INSERT INTO company_members (company_id, user_id, role, joined_at) VALUES (?, ?, 'owner', ?)").bind(id, u.id, t),
    ];
    // a seller with no company yet is attached to this one
    const s = await sellerOf(c, u.id);
    if (s && !s.company_id) q.push(DB(c).prepare('UPDATE sellers SET company_id = ?, updated_at = ? WHERE id = ?').bind(id, t, s.id));
    await DB(c).batch(q);
    return c.json({ company: companyOut(await DB(c).prepare('SELECT * FROM companies WHERE id = ?').bind(id).first()) }, 201);
  });

  app.get('/api/squad/companies/:id', async (c) => {
    const r = await DB(c).prepare('SELECT * FROM companies WHERE id = ? OR slug = ?').bind(c.req.param('id'), c.req.param('id')).first();
    if (!r || r.is_deleted || r.deleted_at || (r.is_blocked && !isAdmin(c))) return fail(c, 404, 'no such company', 'not_found');
    return c.json({ company: companyOut(r) });
  });

  app.patch('/api/squad/companies/:id', async (c) => {
    const u = me(c), b = await body(c), id = c.req.param('id');
    const r = await DB(c).prepare('SELECT * FROM companies WHERE id = ?').bind(id).first();
    if (!r || r.is_deleted) no(404, 'no such company', 'not_found');
    const role = (await DB(c).prepare('SELECT role FROM company_members WHERE company_id = ? AND user_id = ?').bind(id, u.id).first())?.role;
    if (!['owner', 'admin'].includes(role)) no(403, 'only company owners and admins can edit it', 'forbidden');
    if (r.is_blocked) no(403, 'this company is blocked', 'blocked');
    const set = {};
    if ('name' in b) set.name = text(b.name, 'company name', { min: 2, max: 80, required: true });
    if ('website' in b) set.website = url(b.website, 'website');
    if ('industry' in b) set.industry = text(b.industry, 'industry', { max: 60 });
    if ('description' in b) set.description = text(b.description, 'description', { max: 1000 });
    if ('city' in b) set.city = text(b.city, 'city', { max: 60 });
    if ('country' in b) set.country = country(b.country);
    const keys = Object.keys(set);
    if (keys.length) await DB(c).prepare(`UPDATE companies SET ${keys.map((k) => k + ' = ?').join(', ')}, updated_at = ? WHERE id = ?`).bind(...keys.map((k) => set[k]), now(), id).run();
    return c.json({ company: companyOut(await DB(c).prepare('SELECT * FROM companies WHERE id = ?').bind(id).first()) });
  });

  // ======================================================================================================
  // sellers and marketers
  // ======================================================================================================
  const companyFor = async (c, u, companyId) => {
    if (!companyId) return null;
    const role = (await DB(c).prepare(`SELECT m.role FROM company_members m JOIN companies co ON co.id = m.company_id
      WHERE m.company_id = ? AND m.user_id = ? AND co.is_deleted = 0 AND co.is_blocked = 0`).bind(companyId, u.id).first())?.role;
    if (!role) no(403, 'you are not a member of that company', 'forbidden');
    return companyId;
  };

  app.post('/api/squad/sellers', async (c) => {
    const u = me(c), b = await body(c), t = now();
    const have = await sellerOf(c, u.id);
    if (have && have.is_blocked) no(403, 'your seller profile is blocked', 'blocked');
    const company_id = await companyFor(c, u, b.company_id);
    const bio = text(b.bio, 'bio', { max: 1000 });
    if (have) {
      // set up again after a delete, or update
      await DB(c).prepare('UPDATE sellers SET is_deleted = 0, company_id = COALESCE(?, company_id), bio = COALESCE(?, bio), updated_at = ? WHERE id = ?').bind(company_id, bio, t, have.id).run();
      return c.json({ seller: sellerOut(await sellerOf(c, u.id)) });
    }
    await DB(c).batch([DB(c).prepare('INSERT INTO sellers (id, user_id, company_id, bio, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').bind(uid('sl'), u.id, company_id, bio, t, t),
      DB(c).prepare(`INSERT OR IGNORE INTO listing_credits (id, user_id, delta, reason, created_at) VALUES (?, ?, 1, 'First listing free', ?)`).bind(uid('lc'), u.id, t)]);
    return c.json({ seller: sellerOut(await sellerOf(c, u.id)) }, 201);
  });

  app.post('/api/squad/marketers', async (c) => {
    const u = me(c), b = await body(c), t = now();
    const have = await marketerOf(c, u.id);
    if (have && have.is_blocked) no(403, 'your marketer profile is blocked', 'blocked');
    const ctry = country(b.country, 'country', !have);
    const city = text(b.city, 'city', { max: 60 }), bio = text(b.bio, 'bio', { max: 1000 });
    const tags = (v, name, max) => { if (v == null) return null; if (!Array.isArray(v)) no(400, `${name} must be a list`, 'invalid');
      const out = [...new Set(v.map((x) => String(x).trim()).filter(Boolean))]; if (out.length > max || out.some((x) => x.length > 30)) no(400, `up to ${max} ${name}, 30 characters each`, 'invalid'); return JSON.stringify(out); };
    const niches = tags(b.niches, 'niches', 8), langs = tags(b.languages, 'languages', 6);
    if (have) {
      // a change of country is a new claim: it needs checking again
      const moved = ctry && ctry !== have.country;
      await DB(c).prepare(`UPDATE marketers SET is_deleted = 0, country = COALESCE(?, country), city = COALESCE(?, city), bio = COALESCE(?, bio),
        niches = COALESCE(?, niches), languages = COALESCE(?, languages),
        is_verified = CASE WHEN ? THEN 0 ELSE is_verified END, updated_at = ? WHERE id = ?`).bind(ctry, city, bio, niches, langs, bool(moved), t, have.id).run();
      return c.json({ marketer: marketerOut(await marketerOf(c, u.id)) });
    }
    await DB(c).prepare('INSERT INTO marketers (id, user_id, country, city, bio, niches, languages, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(uid('mk'), u.id, ctry, city, bio, niches || '[]', langs || '[]', t, t).run();
    return c.json({ marketer: marketerOut(await marketerOf(c, u.id)) }, 201);
  });

  // public creator profile: who they are, their accounts, their work on Gorilla Squad and how sellers rated it
  const creatorStats = async (c, mid) => {
    const one = (sql, ...a) => DB(c).prepare(sql).bind(...a).first();
    const deals = await one(`SELECT COUNT(*) n, SUM(status = 'active') active, SUM(status = 'ended') ended FROM relationships WHERE marketer_id = ?`, mid);
    const res = await one(`SELECT SUM(d.status = 'verified') ok, SUM(d.status = 'rejected') bad FROM deliveries d JOIN relationships r ON r.id = d.relationship_id WHERE r.marketer_id = ? AND d.is_deleted = 0`, mid);
    const kinds = (await DB(c).prepare(`SELECT t.slug, t.name, COUNT(*) n FROM deliveries d JOIN relationships r ON r.id = d.relationship_id JOIN delivery_types t ON t.id = d.delivery_type_id
      WHERE r.marketer_id = ? AND d.status = 'verified' AND d.is_deleted = 0 GROUP BY t.slug ORDER BY n DESC`).bind(mid).all()).results;
    const goals = (await DB(c).prepare(`SELECT ot.slug, ot.name, COUNT(*) n FROM relationships r JOIN offers o ON o.id = r.offer_id JOIN offer_types ot ON ot.id = o.offer_type_id
      WHERE r.marketer_id = ? GROUP BY ot.slug ORDER BY n DESC`).bind(mid).all()).results;
    const rate = await one('SELECT COUNT(*) n, AVG(stars) avg FROM ratings WHERE marketer_id = ?', mid);
    const ok = res?.ok || 0, bad = res?.bad || 0;
    return { deals: deals?.n || 0, active_deals: deals?.active || 0, ended_deals: deals?.ended || 0, approved_results: ok, rejected_results: bad,
      approval_rate: ok + bad ? Math.round(ok / (ok + bad) * 100) : null, by_delivery: kinds, by_goal: goals,
      rating: rate?.n ? { average: Math.round(rate.avg * 10) / 10, count: rate.n } : null };
  };
  app.get('/api/squad/marketers/:id', async (c) => {
    const m = await DB(c).prepare('SELECT * FROM marketers WHERE id = ?').bind(c.req.param('id')).first();
    if (!m || m.is_deleted || (m.is_blocked && !isAdmin(c))) return fail(c, 404, 'no such marketer', 'not_found');
    const u = await DB(c).prepare('SELECT * FROM users WHERE id = ?').bind(m.user_id).first();
    const socials = (await DB(c).prepare('SELECT * FROM socials WHERE marketer_id = ? AND is_deleted = 0 AND is_blocked = 0 ORDER BY is_verified DESC, followers DESC').bind(m.id).all()).results;
    const stats = await creatorStats(c, m.id);
    const reviews = (await DB(c).prepare(`SELECT ra.stars, ra.note, ra.created_at, COALESCE(co.name, p.name) who FROM ratings ra JOIN relationships r ON r.id = ra.relationship_id
      JOIN offers o ON o.id = r.offer_id JOIN products p ON p.id = o.product_id LEFT JOIN companies co ON co.id = p.company_id
      WHERE ra.marketer_id = ? ORDER BY ra.created_at DESC LIMIT 5`).bind(m.id).all()).results;
    return c.json({ marketer: marketerOut(m), user: publicUser(u), socials: socials.map(socialOut), verified_deliveries: stats.approved_results, stats, reviews, member_since: m.created_at });
  });

  // ======================================================================================================
  // socials
  // ======================================================================================================
  const socialFields = (b, partial) => {
    const out = {};
    if (!partial || 'platform' in b) {
      const p = String(b.platform || '').toLowerCase();
      if (!PLATFORMS.includes(p)) no(400, `platform must be one of: ${PLATFORMS.join(', ')}`, 'invalid');
      out.platform = p;
    }
    if (!partial || 'handle' in b) out.handle = text(String(b.handle ?? '').replace(/^@+/, ''), 'handle', { min: 1, max: 100, required: true });
    if ('url' in b) out.url = url(b.url, 'url');
    if (!partial || 'followers' in b) out.followers = intIn(b.followers ?? 0, 'followers', 0, 1e10) ?? 0;
    if (!partial || 'audience_countries' in b) out.audience_countries = JSON.stringify(countries(b.audience_countries, 'audience_countries'));
    return out;
  };

  app.get('/api/squad/socials', async (c) => {
    const { m } = await asMarketer(c);
    const rows = (await DB(c).prepare('SELECT * FROM socials WHERE marketer_id = ? AND is_deleted = 0 ORDER BY created_at').bind(m.id).all()).results;
    return c.json({ socials: rows.map((r) => ({ ...socialOut(r), verify_code: r.verify_code || null })) });
  });

  // proving an account is yours: put the code in your bio, then ask us to check
  app.post('/api/squad/socials/:id/verify', async (c) => {
    const { m } = await asMarketer(c), b = await body(c), id = c.req.param('id'), t = now();
    const s = await DB(c).prepare('SELECT * FROM socials WHERE id = ? AND marketer_id = ? AND is_deleted = 0').bind(id, m.id).first();
    if (!s) no(404, 'no such account of yours', 'not_found');
    if (s.is_blocked) no(403, 'this account is blocked', 'blocked');
    if (s.is_verified) return c.json({ social: { ...socialOut(s), verify_code: s.verify_code }, status: 'verified' });
    let code = s.verify_code;
    if (!code) { code = 'gs-' + String(crypto.getRandomValues(new Uint32Array(1))[0] % 900000 + 100000); await DB(c).prepare('UPDATE socials SET verify_code = ?, updated_at = ? WHERE id = ?').bind(code, t, id).run(); }
    if (b.placed) await DB(c).prepare('UPDATE socials SET verify_requested_at = ?, verification_note = ?, updated_at = ? WHERE id = ?').bind(t, 'says the code is in the bio', t, id).run();
    const row = await DB(c).prepare('SELECT * FROM socials WHERE id = ?').bind(id).first();
    return c.json({ social: { ...socialOut(row), verify_code: code }, status: row.verify_requested_at ? 'requested' : 'code' });
  });

  app.post('/api/squad/socials', async (c) => {
    const { m } = await asMarketer(c), b = await body(c), t = now();
    const f = socialFields(b, false);
    const n = (await DB(c).prepare('SELECT COUNT(*) n FROM socials WHERE marketer_id = ? AND is_deleted = 0').bind(m.id).first()).n;
    if (n >= 20) no(409, 'you can add up to 20 accounts', 'limit');
    if (await DB(c).prepare('SELECT 1 FROM socials WHERE platform = ? AND handle = ? AND is_deleted = 0').bind(f.platform, f.handle).first())
      no(409, 'that account is already on Gorilla Squad', 'duplicate');
    const id = uid('so');
    await DB(c).prepare('INSERT INTO socials (id, marketer_id, platform, handle, url, followers, audience_countries, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, m.id, f.platform, f.handle, f.url ?? null, f.followers, f.audience_countries, t, t).run();
    return c.json({ social: socialOut(await DB(c).prepare('SELECT * FROM socials WHERE id = ?').bind(id).first()) }, 201);
  });

  app.patch('/api/squad/socials/:id', async (c) => {
    const { m } = await asMarketer(c), b = await body(c), id = c.req.param('id');
    const s = await DB(c).prepare('SELECT * FROM socials WHERE id = ? AND marketer_id = ? AND is_deleted = 0').bind(id, m.id).first();
    if (!s) no(404, 'no such account of yours', 'not_found');
    if (s.is_blocked) no(403, 'this account is blocked', 'blocked');
    const f = socialFields(b, true);
    const keys = Object.keys(f);
    if (!keys.length) return c.json({ social: socialOut(s) });
    if ((f.platform && f.platform !== s.platform) || (f.handle && f.handle.toLowerCase() !== s.handle.toLowerCase())) {
      if (await DB(c).prepare('SELECT 1 FROM socials WHERE platform = ? AND handle = ? AND is_deleted = 0 AND id <> ?').bind(f.platform || s.platform, f.handle || s.handle, id).first())
        no(409, 'that account is already on Gorilla Squad', 'duplicate');
    }
    // any change to what was checked means it has to be checked again
    const recheck = ['platform', 'handle', 'followers', 'audience_countries'].some((k) => k in f && String(f[k]) !== String(s[k]));
    await DB(c).prepare(`UPDATE socials SET ${keys.map((k) => k + ' = ?').join(', ')}, is_verified = CASE WHEN ? THEN 0 ELSE is_verified END, updated_at = ? WHERE id = ?`)
      .bind(...keys.map((k) => f[k]), bool(recheck), now(), id).run();
    return c.json({ social: socialOut(await DB(c).prepare('SELECT * FROM socials WHERE id = ?').bind(id).first()), needs_verification: recheck && !!s.is_verified });
  });

  app.delete('/api/squad/socials/:id', async (c) => {
    const { m } = await asMarketer(c), id = c.req.param('id');
    const res = await DB(c).prepare('UPDATE socials SET is_deleted = 1, updated_at = ? WHERE id = ? AND marketer_id = ? AND is_deleted = 0').bind(now(), id, m.id).run();
    if (!res.meta?.changes) no(404, 'no such account of yours', 'not_found');
    return c.json({ ok: true });
  });

  // ======================================================================================================
  // products
  // ======================================================================================================
  const productFields = async (c, b, s, partial) => {
    const out = {};
    if (!partial || 'name' in b) out.name = text(b.name, 'product name', { min: 2, max: 120, required: true });
    if (!partial || 'description' in b) out.description = text(b.description, 'description', { min: 10, max: 5000, required: true });
    if (!partial || 'category' in b) { const cat = String(b.category ?? 'physical').toLowerCase(); if (!CATEGORIES.includes(cat)) no(400, `category is one of: ${CATEGORIES.join(', ')}`, 'invalid'); out.category = cat; }
    if ('url' in b) out.url = url(b.url, 'product link');
    if ('details' in b) out.details = JSON.stringify(obj(b.details, 'details'));
    if ('company_id' in b) out.company_id = b.company_id ? await companyFor(c, { id: s.user_id }, b.company_id) : null;
    if ('image_asset_id' in b) {
      if (b.image_asset_id) {
        const a = await DB(c).prepare('SELECT * FROM assets WHERE id = ? AND deleted_at IS NULL').bind(b.image_asset_id).first();
        if (!a || (a.company_id && !(await DB(c).prepare('SELECT 1 FROM company_members WHERE company_id = ? AND user_id = ?').bind(a.company_id, s.user_id).first())) || (!a.company_id && a.created_by !== s.user_id))
          no(400, 'that image is not one of yours', 'invalid');
        out.image_asset_id = a.id;
      } else out.image_asset_id = null;
    }
    return out;
  };

  app.post('/api/squad/products', async (c) => {
    const { s } = await asSeller(c), b = await body(c), t = now();
    const f = await productFields(c, b, s, false);
    const n = (await DB(c).prepare('SELECT COUNT(*) n FROM products WHERE seller_id = ? AND is_deleted = 0').bind(s.id).first()).n;
    if (n >= 200) no(409, 'you can list up to 200 products', 'limit');
    const id = uid('pr');
    await DB(c).prepare('INSERT INTO products (id, seller_id, company_id, name, description, url, details, image_asset_id, category, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, s.id, f.company_id !== undefined ? f.company_id : s.company_id, f.name, f.description, f.url ?? null, f.details ?? '{}', f.image_asset_id ?? null, f.category, t, t).run();
    return c.json({ product: productOut(await getProduct(c, id)) }, 201);
  });

  app.get('/api/squad/products', async (c) => {
    const { s } = await asSeller(c);
    const rows = (await DB(c).prepare(`${productSql} WHERE p.seller_id = ? AND p.is_deleted = 0 ORDER BY p.created_at DESC`).bind(s.id).all()).results;
    return c.json({ products: rows.map(productOut) });
  });

  app.get('/api/squad/products/:id', async (c) => {
    const p = await getProduct(c, c.req.param('id'));
    const u = c.get('user');
    const s = p && await DB(c).prepare('SELECT * FROM sellers WHERE id = ?').bind(p.seller_id).first();
    const owner = !!u && !!s && s.user_id === u.id;
    if (!p || p.is_deleted || (!owner && !isAdmin(c) && (p.is_blocked || p.is_flagged || !live(s)))) return fail(c, 404, 'no such product', 'not_found');
    const offers = (await DB(c).prepare(`SELECT o.* FROM offers o WHERE o.product_id = ? AND o.is_deleted = 0 ${owner || isAdmin(c) ? '' : "AND o.status = 'open' AND o.is_blocked = 0"} ORDER BY o.created_at DESC`).bind(p.id).all()).results;
    const company = p.company_id ? await DB(c).prepare('SELECT * FROM companies WHERE id = ?').bind(p.company_id).first() : null;
    return c.json({ product: productOut(p), media: await mediaOf(c, p.id), company: companyOut(company), offers: offers.map((o) => offerOut(o)), is_owner: owner });
  });

  app.patch('/api/squad/products/:id', async (c) => {
    const { s } = await asSeller(c), b = await body(c), id = c.req.param('id');
    const p = await DB(c).prepare('SELECT * FROM products WHERE id = ? AND seller_id = ? AND is_deleted = 0').bind(id, s.id).first();
    if (!p) no(404, 'no such product of yours', 'not_found');
    if (p.is_blocked) no(403, 'this product is blocked', 'blocked');
    const f = await productFields(c, b, s, true);
    const keys = Object.keys(f);
    if (keys.length) await DB(c).prepare(`UPDATE products SET ${keys.map((k) => k + ' = ?').join(', ')}, updated_at = ? WHERE id = ?`).bind(...keys.map((k) => f[k]), now(), id).run();
    return c.json({ product: productOut(await getProduct(c, id)) });
  });

  // a product with live relationships cannot be deleted: end them first
  app.delete('/api/squad/products/:id', async (c) => {
    const { s } = await asSeller(c), id = c.req.param('id'), t = now();
    const p = await DB(c).prepare('SELECT * FROM products WHERE id = ? AND seller_id = ? AND is_deleted = 0').bind(id, s.id).first();
    if (!p) no(404, 'no such product of yours', 'not_found');
    const liveRel = (await DB(c).prepare(`SELECT COUNT(*) n FROM relationships r JOIN offers o ON o.id = r.offer_id WHERE o.product_id = ? AND r.status <> 'ended'`).bind(id).first()).n;
    if (liveRel) no(409, `end the ${liveRel} active relationship${liveRel > 1 ? 's' : ''} on this product first`, 'has_relationships');
    await DB(c).batch([
      DB(c).prepare(`UPDATE interests SET status = 'denied', decision_note = 'product removed', decided_at = ?, updated_at = ? WHERE status = 'pending' AND offer_id IN (SELECT id FROM offers WHERE product_id = ?)`).bind(t, t, id),
      DB(c).prepare("UPDATE offers SET status = 'closed', is_deleted = 1, updated_at = ? WHERE product_id = ?").bind(t, id),
      DB(c).prepare('UPDATE products SET is_deleted = 1, updated_at = ? WHERE id = ?').bind(t, id),
    ]);
    return c.json({ ok: true });
  });


  // ======================================================================================================
  // media: images, videos and creator videos, stored in R2 and described in the media table
  // ======================================================================================================
  const mediaOf = async (c, productId) => (await DB(c).prepare(`SELECT m.*, pm.role FROM product_media pm JOIN media m ON m.id = pm.media_id
    WHERE pm.product_id = ? AND m.is_deleted = 0 AND m.is_blocked = 0 ORDER BY pm.position`).bind(productId).all()).results.map((r) => ({ ...mediaOut(r), role: r.role }));

  // what the first bytes say the file is, so a renamed file cannot pass as a picture or a video
  const sniff = (buf) => {
    const a = new Uint8Array(buf.slice(0, 16)), at = (i, j) => String.fromCharCode(...a.slice(i, j));
    if (a[0] === 0x89 && at(1, 4) === 'PNG') return 'image/png';
    if (a[0] === 0xff && a[1] === 0xd8 && a[2] === 0xff) return 'image/jpeg';
    if (at(0, 4) === 'RIFF' && at(8, 12) === 'WEBP') return 'image/webp';
    if (at(0, 4) === 'GIF8') return 'image/gif';
    if (at(4, 8) === 'ftyp') return at(8, 10) === 'qt' ? 'video/quicktime' : 'video/mp4';
    if (a[0] === 0x1a && a[1] === 0x45 && a[2] === 0xdf && a[3] === 0xa3) return 'video/webm';
    return null;
  };
  const hex = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');

  // images and videos belong to sellers; a creator video can come from anyone with a seller or marketer profile
  app.post('/api/squad/media', async (c) => {
    const u = me(c), t = now();
    const kind = c.req.query('kind') || 'image';
    if (!MEDIA_LIMITS[kind]) no(400, 'kind is image, video, creator_video or proof', 'invalid');
    if (PRIVATE_MEDIA.has(kind)) { if (!(await sellerOf(c, u.id)) && !(await marketerOf(c, u.id))) no(403, 'set up a seller or marketer profile first', 'no_profile'); }
    else await asSeller(c);
    const limit = MEDIA_LIMITS[kind];
    if (parseInt(c.req.header('content-length') || '0', 10) > limit) no(413, `${IMAGE_MEDIA.has(kind) ? 'images' : 'videos'} can be up to ${limit / 1048576} MB`, 'too_large');
    const buf = await c.req.arrayBuffer();
    if (!buf.byteLength) no(400, 'the file is empty', 'invalid');
    if (buf.byteLength > limit) no(413, `${IMAGE_MEDIA.has(kind) ? 'images' : 'videos'} can be up to ${limit / 1048576} MB`, 'too_large');
    const mime = sniff(buf);
    if (!mime || IMAGE_MEDIA.has(kind) !== mime.startsWith('image/')) no(415, IMAGE_MEDIA.has(kind) ? 'upload a PNG, JPEG, WebP or GIF' : 'upload an MP4, MOV or WebM video', 'bad_type');
    const declared = (c.req.header('content-type') || '').split(';')[0].trim();
    if (declared && declared !== 'application/octet-stream' && declared.split('/')[0] !== mime.split('/')[0]) no(415, 'the file is not what its type says', 'bad_type');
    const n = (await DB(c).prepare('SELECT COUNT(*) n FROM media WHERE owner_user_id = ? AND is_deleted = 0').bind(u.id).first()).n;
    if (n >= 300) no(409, 'you can keep up to 300 files; delete some first', 'limit');
    let poster = null;
    if (c.req.query('poster_media_id')) {
      poster = await DB(c).prepare(`SELECT * FROM media WHERE id = ? AND owner_user_id = ? AND kind = 'image' AND is_private = 0 AND is_deleted = 0`).bind(c.req.query('poster_media_id'), u.id).first();
      if (!poster) no(400, 'that poster image is not one of yours', 'invalid');
    }
    const dim = (k, max) => { const v = c.req.query(k); return v == null ? null : intIn(v, k, 1, max); };
    const id = uid('md'), key = `media/${u.id}/${id}`;
    await c.env.BUCKET.put(key, buf, { httpMetadata: { contentType: mime, cacheControl: PRIVATE_MEDIA.has(kind) ? 'private, max-age=300' : 'public, max-age=31536000, immutable' } });
    await DB(c).prepare('INSERT INTO media (id, owner_user_id, kind, is_private, r2_key, mime, bytes, sha256, width, height, duration_ms, poster_media_id, caption, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, u.id, kind === 'proof' ? 'image' : kind, kind === 'proof' ? 1 : 0, key, mime, buf.byteLength, hex(await crypto.subtle.digest('SHA-256', buf)), dim('width', 20000), dim('height', 20000), dim('duration_ms', 36e6), poster?.id ?? null,
        text(c.req.query('caption'), 'caption', { max: 200 }), t, t).run();
    return c.json({ media: mediaOut(await DB(c).prepare('SELECT * FROM media WHERE id = ?').bind(id).first()) }, 201);
  });

  app.get('/api/squad/media', async (c) => {
    const u = me(c), kind = c.req.query('kind');
    const rows = (await DB(c).prepare(`SELECT * FROM media WHERE owner_user_id = ? AND is_deleted = 0 ${kind ? 'AND kind = ?' : ''} ORDER BY created_at DESC LIMIT 300`).bind(...(kind ? [u.id, kind] : [u.id])).all()).results;
    return c.json({ media: rows.map(mediaOut) });
  });

  // public pictures and videos can be seen by anyone with the link; a creator video only by its owner, an admin, and the seller it was delivered to
  const mediaSeen = async (c, m) => {
    const u = c.get('user');
    if (!m || m.is_deleted) return false;
    if (u && (u.role === 'admin' || u.id === m.owner_user_id)) return true;
    if (m.is_blocked) return false;
    if (!isPrivate(m)) return true;
    if (!u) return false;
    return !!(await DB(c).prepare(`SELECT 1 FROM deliveries d JOIN relationships r ON r.id = d.relationship_id JOIN offers o ON o.id = r.offer_id
      JOIN products p ON p.id = o.product_id JOIN sellers s ON s.id = p.seller_id WHERE d.media_id = ? AND d.is_deleted = 0 AND s.user_id = ?`).bind(m.id, u.id).first());
  };
  app.get('/api/squad/media/:id', async (c) => {
    const m = await DB(c).prepare('SELECT * FROM media WHERE id = ?').bind(c.req.param('id')).first();
    if (!(await mediaSeen(c, m))) return fail(c, 404, 'no such file', 'not_found');
    return c.json({ media: mediaOut(m) });
  });
  // the bytes. Videos honour Range so players can seek.
  app.get('/api/squad/media/:id/file', async (c) => {
    const m = await DB(c).prepare('SELECT * FROM media WHERE id = ?').bind(c.req.param('id')).first();
    if (!(await mediaSeen(c, m))) return fail(c, 404, 'no such file', 'not_found');
    const isPublic = !isPrivate(m) && !m.is_blocked;
    const headers = { 'content-type': m.mime, 'accept-ranges': 'bytes', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'",
      'cache-control': isPublic ? 'public, max-age=31536000, immutable' : 'private, max-age=300' };
    const rg = /^bytes=(\d*)-(\d*)$/.exec(c.req.header('range') || '');
    if (rg && (rg[1] || rg[2])) {
      const size = m.bytes;
      const start = rg[1] === '' ? Math.max(0, size - Number(rg[2])) : Number(rg[1]);
      const end = rg[1] === '' || rg[2] === '' ? size - 1 : Math.min(Number(rg[2]), size - 1);
      if (start > end || start >= size) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
      const o = await c.env.BUCKET.get(m.r2_key, { range: { offset: start, length: end - start + 1 } });
      if (!o) return fail(c, 404, 'no such file', 'not_found');
      return new Response(o.body, { status: 206, headers: { ...headers, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': String(end - start + 1) } });
    }
    const o = await c.env.BUCKET.get(m.r2_key);
    if (!o) return fail(c, 404, 'no such file', 'not_found');
    return new Response(o.body, { headers: { ...headers, 'content-length': String(m.bytes) } });
  });

  app.patch('/api/squad/media/:id', async (c) => {
    const u = me(c), b = await body(c);
    const m = await DB(c).prepare('SELECT * FROM media WHERE id = ? AND owner_user_id = ? AND is_deleted = 0').bind(c.req.param('id'), u.id).first();
    if (!m) no(404, 'no such file of yours', 'not_found');
    if ('caption' in b) await DB(c).prepare('UPDATE media SET caption = ?, updated_at = ? WHERE id = ?').bind(text(b.caption, 'caption', { max: 200 }), now(), m.id).run();
    return c.json({ media: mediaOut(await DB(c).prepare('SELECT * FROM media WHERE id = ?').bind(m.id).first()) });
  });

  // deleting a file takes it off products and offers; one a delivery points to stays until the delivery goes
  app.delete('/api/squad/media/:id', async (c) => {
    const u = me(c), t = now();
    const m = await DB(c).prepare('SELECT * FROM media WHERE id = ? AND owner_user_id = ? AND is_deleted = 0').bind(c.req.param('id'), u.id).first();
    if (!m) no(404, 'no such file of yours', 'not_found');
    if (await DB(c).prepare('SELECT 1 FROM deliveries WHERE media_id = ? AND is_deleted = 0').bind(m.id).first()) no(409, 'a delivery uses this file; remove the delivery first', 'in_use');
    await DB(c).batch([
      DB(c).prepare('DELETE FROM product_media WHERE media_id = ?').bind(m.id),
      DB(c).prepare('UPDATE products SET cover_media_id = NULL, updated_at = ? WHERE cover_media_id = ?').bind(t, m.id),
      DB(c).prepare('UPDATE offers SET video_media_id = NULL, updated_at = ? WHERE video_media_id = ?').bind(t, m.id),
      DB(c).prepare('UPDATE media SET is_deleted = 1, updated_at = ? WHERE id = ?').bind(t, m.id),
    ]);
    await c.env.BUCKET.delete(m.r2_key).catch(() => {});
    return c.json({ ok: true });
  });

  // set a product's gallery in one go: [{ media_id, role }]. The first cover, or else the first image, is the placement image.
  app.put('/api/squad/products/:id/media', async (c) => {
    const { u, s } = await asSeller(c), b = await body(c), id = c.req.param('id'), t = now();
    const p = await DB(c).prepare('SELECT * FROM products WHERE id = ? AND seller_id = ? AND is_deleted = 0').bind(id, s.id).first();
    if (!p) no(404, 'no such product of yours', 'not_found');
    if (p.is_blocked) no(403, 'this product is blocked', 'blocked');
    if (!Array.isArray(b.items) || b.items.length > 12) no(400, 'items is a list of up to 12 files', 'invalid');
    const seen = new Set(), rows = [];
    for (const [i, it] of b.items.entries()) {
      const mid = it && it.media_id, role = (it && it.role) || 'gallery';
      if (!['cover', 'gallery', 'screenshot', 'demo'].includes(role)) no(400, 'role is cover, gallery, screenshot or demo', 'invalid');
      if (seen.has(mid)) no(400, 'a file can only be listed once', 'invalid');
      seen.add(mid);
      const m = await DB(c).prepare('SELECT * FROM media WHERE id = ? AND owner_user_id = ? AND is_deleted = 0 AND is_blocked = 0').bind(mid || '', u.id).first();
      if (!m) no(400, 'one of those files is not yours', 'invalid');
      if (m.kind === 'creator_video' || m.is_private) no(400, 'that file is private', 'invalid');
      if (role === 'demo' ? m.kind === 'image' : m.kind !== 'image') no(400, role === 'demo' ? 'a demo is a video' : `a ${role} is an image`, 'invalid');
      rows.push({ m, role, i });
    }
    if (rows.filter((r) => r.role === 'cover').length > 1) no(400, 'only one cover', 'invalid');
    const cover = rows.find((r) => r.role === 'cover') || rows.find((r) => r.m.kind === 'image');
    if (cover) cover.role = 'cover';
    await DB(c).batch([
      DB(c).prepare('DELETE FROM product_media WHERE product_id = ?').bind(id),
      ...rows.map((r) => DB(c).prepare('INSERT INTO product_media (product_id, media_id, role, position) VALUES (?, ?, ?, ?)').bind(id, r.m.id, r.role, r.i)),
      DB(c).prepare('UPDATE products SET cover_media_id = ?, updated_at = ? WHERE id = ?').bind(cover ? cover.m.id : null, t, id),
    ]);
    return c.json({ product: productOut(await getProduct(c, id)), media: await mediaOf(c, id) });
  });

  // ======================================================================================================
  // offer types and delivery types (proposed by users, approved by admins)
  // ======================================================================================================
  for (const [kind, table, prefix] of [['offer-types', 'offer_types', 'ot'], ['delivery-types', 'delivery_types', 'dt']]) {
    app.get(`/api/squad/${kind}`, async (c) => {
      const all = c.req.query('all') === '1' && isAdmin(c);
      const u = c.get('user');
      const rows = (await DB(c).prepare(`SELECT * FROM ${table} WHERE is_deleted = 0 AND (is_approved = 1 OR ? OR created_by = ?) ORDER BY is_approved DESC, name`).bind(bool(all), u ? u.id : '').all()).results;
      return c.json({ types: rows.map(typeOut) });
    });

    app.post(`/api/squad/${kind}`, async (c) => {
      const u = me(c), b = await body(c), t = now();
      const name = text(b.name, 'name', { min: 2, max: 60, required: true });
      const description = text(b.description, 'description', { min: 10, max: 500, required: true });
      const criteria = obj(b.criteria, 'criteria'), meta = obj(b.meta, 'meta');
      if (table === 'offer_types' && criteria.terms != null) {
        if (typeof criteria.terms !== 'object' || Array.isArray(criteria.terms)) no(400, 'criteria.terms must be an object of fields', 'invalid');
        for (const [k, s] of Object.entries(criteria.terms)) {
          if (!/^[a-z][a-z0-9_]{0,39}$/.test(k)) no(400, `term name "${k}" must be lower_case letters`, 'invalid');
          if (!s || !['number', 'string', 'boolean'].includes(s.type)) no(400, `term "${k}" needs a type: number, string or boolean`, 'invalid');
        }
      }
      const slug = slugify(b.slug || name);
      if (!slug) no(400, 'name needs letters or numbers', 'invalid');
      if (await DB(c).prepare(`SELECT 1 FROM ${table} WHERE slug = ?`).bind(slug).first()) no(409, 'a type with that name already exists', 'duplicate');
      const pending = (await DB(c).prepare(`SELECT COUNT(*) n FROM ${table} WHERE created_by = ? AND is_approved = 0 AND is_deleted = 0`).bind(u.id).first()).n;
      if (pending >= 5 && u.role !== 'admin') no(429, 'you have 5 types waiting for approval already', 'limit');
      const id = uid(prefix);
      // admins' own types are approved straight away
      const approved = u.role === 'admin' ? 1 : 0;
      await DB(c).prepare(`INSERT INTO ${table} (id, slug, name, description, criteria, meta, created_by, is_approved, approved_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(id, slug, name, description, JSON.stringify(criteria), JSON.stringify(meta), u.id, approved, approved ? u.id : null, t, t).run();
      return c.json({ type: typeOut(await DB(c).prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(id).first()) }, 201);
    });
  }

  // ======================================================================================================
  // offers
  // ======================================================================================================
  const spentOn = async (c, offerId, exceptDelivery = '') => (await DB(c).prepare(`SELECT COALESCE(SUM(d.amount_cents), 0) n FROM deliveries d JOIN relationships r ON r.id = d.relationship_id
    WHERE r.offer_id = ? AND d.status = 'verified' AND d.is_deleted = 0 AND d.id <> ?`).bind(offerId, exceptDelivery).first()).n;
  const SPENT = `(SELECT COALESCE(SUM(d.amount_cents), 0) FROM deliveries d JOIN relationships r ON r.id = d.relationship_id WHERE r.offer_id = o.id AND d.status = 'verified' AND d.is_deleted = 0) spent_cents`;
  const money = (b, cur = {}) => {
    const out = {};
    if ('currency' in b) { const cc = String(b.currency || '').toUpperCase(); if (!CURRENCIES.includes(cc)) no(400, `currency is one of: ${CURRENCIES.join(', ')}`, 'invalid'); out.currency = cc; }
    if ('budget_cents' in b) out.budget_cents = intIn(b.budget_cents, 'budget', 100, 1e10);
    if ('payout_cap_cents' in b) out.payout_cap_cents = intIn(b.payout_cap_cents, 'payout cap', 1, 1e10);
    const budget = 'budget_cents' in out ? out.budget_cents : cur.budget_cents ?? null, cap = 'payout_cap_cents' in out ? out.payout_cap_cents : cur.payout_cap_cents ?? null;
    if (cap != null && budget == null) no(400, 'set a budget before a payout cap', 'invalid');
    if (cap != null && budget != null && cap > budget) no(400, 'the payout cap cannot be more than the budget', 'invalid');
    return out;
  };
  const videoOf = async (c, u, id) => {
    if (!id) return null;
    const m = await DB(c).prepare('SELECT * FROM media WHERE id = ? AND owner_user_id = ? AND is_deleted = 0 AND is_blocked = 0').bind(id, u.id).first();
    if (!m || m.kind === 'image') no(400, 'that video is not one of yours', 'invalid');
    return m.id;
  };
  const coverOf = async (c, u, id) => {
    if (!id) return null;
    const m = await DB(c).prepare(`SELECT * FROM media WHERE id = ? AND owner_user_id = ? AND kind = 'image' AND is_private = 0 AND is_deleted = 0 AND is_blocked = 0`).bind(id, u.id).first();
    if (!m) no(400, 'that thumbnail is not one of your images', 'invalid');
    return m.id;
  };
  const attachmentsOf = async (c, u, list) => {
    if (list == null) return [];
    if (!Array.isArray(list)) no(400, 'attachments must be a list of media ids', 'invalid');
    const ids = [...new Set(list.map(String))];
    if (ids.length > 6) no(400, 'attach up to 6 files', 'invalid');
    const out = [];
    for (const id of ids) {
      const m = await DB(c).prepare('SELECT id, kind FROM media WHERE id = ? AND owner_user_id = ? AND is_deleted = 0 AND is_blocked = 0').bind(id, u.id).first();
      if (!m) no(400, 'that attachment is not one of your files', 'invalid');
      out.push({ id: m.id, kind: m.kind });
    }
    return out;
  };
  const approvedOfferType = async (c, idOrSlug) => {
    const t = await DB(c).prepare('SELECT * FROM offer_types WHERE (id = ? OR slug = ?) AND is_deleted = 0').bind(idOrSlug, idOrSlug).first();
    if (!t) no(400, 'unknown offer type', 'invalid');
    if (!t.is_approved) no(400, 'that offer type is waiting for approval', 'type_pending');
    return t;
  };

  app.post('/api/squad/offers', async (c) => {
    const { u, s } = await asSeller(c), b = await body(c), t = now();
    const p = await DB(c).prepare('SELECT * FROM products WHERE id = ? AND seller_id = ? AND is_deleted = 0').bind(b.product_id || '', s.id).first();
    if (!p) no(404, 'no such product of yours', 'not_found');
    if (p.is_blocked) no(403, 'this product is blocked', 'blocked');
    const type = await approvedOfferType(c, b.offer_type_id || b.offer_type || '');
    if (type.slug === 'open' && !isAdmin(c)) no(403, 'only Gorilla Squad lists open affiliate programs', 'forbidden');
    const title = text(b.title, 'title', { min: 3, max: 120, required: true });
    const description = text(b.description, 'description', { max: 5000 });
    const terms = checkTerms(json(type.criteria, {}), b.terms);
    const requirements = await checkRequirements(c, b.requirements);
    const max = intIn(b.max_relationships, 'max_relationships', 1, 100000);
    const status = b.status === 'open' ? 'open' : 'draft';
    if (status === 'open' && p.is_flagged) no(409, 'this product is flagged and cannot be offered until it is reviewed', 'flagged');
    const fin = money(b), video = await videoOf(c, u, b.video_media_id), cover = await coverOf(c, u, b.cover_media_id), files = await attachmentsOf(c, u, b.attachments);
    const job = intIn(b.job_budget_cents, 'budget per interest', 100, 1e10);
    if (status === 'open' && fin.budget_cents) no(409, 'a budgeted offer opens once its budget is funded: save it as a draft first', 'unfunded');
    const id = uid('of');
    await DB(c).prepare(`INSERT INTO offers (id, product_id, offer_type_id, title, description, terms, requirements, max_relationships, status, created_by, created_at, updated_at, video_media_id, currency, budget_cents, payout_cap_cents, cover_media_id, attachments, job_budget_cents, platform_fee_bps)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(id, p.id, type.id, title, description, JSON.stringify(terms), JSON.stringify(requirements), max, 'draft', u.id, t, t, video, fin.currency || 'USD', fin.budget_cents ?? null, fin.payout_cap_cents ?? null, cover, JSON.stringify(files), job ?? null, jobFeeBps(c.env)).run();
    if (status === 'open') {
      await payForListing(c, await DB(c).prepare('SELECT * FROM offers WHERE id = ?').bind(id).first(), u, 'Saved as a draft. ');
      await DB(c).prepare(`UPDATE offers SET status = 'open', updated_at = ? WHERE id = ?`).bind(t, id).run();
    }
    return c.json({ offer: offerOut(await DB(c).prepare('SELECT * FROM offers WHERE id = ?').bind(id).first()) }, 201);
  });

  // browse: open offers, newest first. ?type=commission&country=US&q=&eligible=1&limit=&before=
  app.get('/api/squad/offers', async (c) => {
    const { limit, before } = page(c);
    const type = c.req.query('type'), q = (c.req.query('q') || '').trim().slice(0, 80), ctry = (c.req.query('country') || '').toUpperCase(), cat = (c.req.query('category') || '').toLowerCase();
    const where = [`o.status = 'open'`, 'o.is_deleted = 0', 'o.is_blocked = 0', 'p.is_deleted = 0', 'p.is_blocked = 0', 'p.is_flagged = 0',
      's.is_deleted = 0', 's.is_blocked = 0', '(co.id IS NULL OR (co.is_deleted = 0 AND co.is_blocked = 0))'];
    const args = [];
    if (type) { where.push('t.slug = ?'); args.push(type); }
    if (cat) { if (!CATEGORIES.includes(cat)) no(400, `category is one of: ${CATEGORIES.join(', ')}`, 'invalid'); where.push('p.category = ?'); args.push(cat); }
    if (q) { where.push('(o.title LIKE ? OR p.name LIKE ? OR p.description LIKE ?)'); args.push(`%${q}%`, `%${q}%`, `%${q}%`); }
    if (ctry) { where.push(`(json_extract(o.requirements, '$.countries') IS NULL OR EXISTS (SELECT 1 FROM json_each(o.requirements, '$.countries') WHERE value = ?))`); args.push(ctry); }
    if (before) { where.push('o.created_at < ?'); args.push(before); }
    const rows = (await DB(c).prepare(`SELECT o.*, ${SPENT}, p.name product_name, p.description product_description, p.url product_url, p.category product_category, p.details product_details, p.cover_media_id, a.r2_key image_key,
        t.slug type_slug, t.name type_name, co.name company_name, co.is_verified company_verified, s.is_verified seller_verified,
        (SELECT COUNT(*) FROM relationships r WHERE r.offer_id = o.id AND r.status <> 'ended') active_relationships
      FROM offers o JOIN products p ON p.id = o.product_id JOIN sellers s ON s.id = p.seller_id JOIN offer_types t ON t.id = o.offer_type_id
      LEFT JOIN companies co ON co.id = p.company_id LEFT JOIN assets a ON a.id = p.image_asset_id
      WHERE ${where.join(' AND ')} ORDER BY o.created_at DESC LIMIT ?`).bind(...args, limit + 1).all()).results;
    const more = rows.length > limit; rows.length = Math.min(rows.length, limit);
    // with ?eligible=1, a signed-in marketer gets their eligibility on each offer and can filter to the ones they fit
    const u = c.get('user');
    const m = u && !u.is_deleted ? await marketerOf(c, u.id) : null;
    const mine = m ? new Map((await DB(c).prepare(`SELECT offer_id, 'pending' status FROM interests WHERE marketer_id = ?1 AND status = 'pending'
      UNION ALL SELECT offer_id, 'accepted' FROM relationships WHERE marketer_id = ?1 AND status <> 'ended'`).bind(m.id).all()).results.map((r) => [r.offer_id, r.status])) : new Map();
    let out = [];
    for (const r of rows) {
      const extra = { product: { name: r.product_name, description: r.product_description, url: r.product_url, category: r.product_category, details: json(r.product_details, {}), cover: r.cover_media_id ? mediaUrl(r.cover_media_id) : (r.image_key ? '/files/' + r.image_key : null), image: r.image_key ? '/files/' + r.image_key : null },
        type: { slug: r.type_slug, name: r.type_name }, company: r.company_name ? { name: r.company_name, is_verified: !!r.company_verified } : null,
        seller_verified: !!r.seller_verified, active_relationships: r.active_relationships,
        full: r.max_relationships != null && r.active_relationships >= r.max_relationships, my_interest: mine.get(r.id) || null };
      if (m && live(m)) Object.assign(extra, await eligibility(c, json(r.requirements, {}), m));
      out.push(offerOut(r, extra));
    }
    if (c.req.query('eligible') === '1') out = out.filter((o) => o.eligible);
    return c.json({ offers: out, next: more ? rows[rows.length - 1].created_at : null });
  });

  // the seller's own offers, all statuses, with counts
  app.get('/api/squad/seller/offers', async (c) => {
    const { s } = await asSeller(c);
    const rows = (await DB(c).prepare(`SELECT o.*, ${SPENT}, p.name product_name, p.category product_category, p.details product_details, p.cover_media_id, t.slug type_slug, t.name type_name,
        (SELECT COUNT(*) FROM interests i WHERE i.offer_id = o.id AND i.status = 'pending') pending_interests,
        (SELECT COUNT(*) FROM relationships r WHERE r.offer_id = o.id AND r.status <> 'ended') active_relationships
      FROM offers o JOIN products p ON p.id = o.product_id JOIN offer_types t ON t.id = o.offer_type_id
      WHERE p.seller_id = ? AND o.is_deleted = 0 ORDER BY o.created_at DESC`).bind(s.id).all()).results;
    return c.json({ offers: rows.map((r) => offerOut(r, { product: { name: r.product_name, category: r.product_category, details: json(r.product_details, {}), cover: r.cover_media_id ? mediaUrl(r.cover_media_id) : null }, type: { slug: r.type_slug, name: r.type_name }, pending_interests: r.pending_interests, active_relationships: r.active_relationships })) });
  });

  app.get('/api/squad/offers/:id', async (c) => {
    const o = await offerCtx(c, c.req.param('id'));
    const u = c.get('user');
    const owner = ownsOffer(o, u);
    if (!o || o.is_deleted || (!offerVisible(o) && !owner && !isAdmin(c))) return fail(c, 404, 'no such offer', 'not_found');
    const p = await getProduct(c, o.product_id);
    const company = p.company_id ? await DB(c).prepare('SELECT * FROM companies WHERE id = ?').bind(p.company_id).first() : null;
    const type = await DB(c).prepare('SELECT * FROM offer_types WHERE id = ?').bind(o.offer_type_id).first();
    const active = (await DB(c).prepare(`SELECT COUNT(*) n FROM relationships WHERE offer_id = ? AND status <> 'ended'`).bind(o.id).first()).n;
    o.spent_cents = await spentOn(c, o.id);
    const extra = { product: productOut(p), media: await mediaOf(c, p.id), company: companyOut(company), type: typeOut(type), active_relationships: active,
      full: o.max_relationships != null && active >= o.max_relationships, is_owner: owner };
    if (owner) extra.pending_interests = (await DB(c).prepare(`SELECT COUNT(*) n FROM interests WHERE offer_id = ? AND status = 'pending'`).bind(o.id).first()).n;
    const m = u && !owner ? await marketerOf(c, u.id) : null;
    if (m && live(m)) {
      Object.assign(extra, await eligibility(c, json(o.requirements, {}), m));
      extra.my_interest = interestOut(await DB(c).prepare('SELECT * FROM interests WHERE offer_id = ? AND marketer_id = ? ORDER BY created_at DESC LIMIT 1').bind(o.id, m.id).first());
      extra.my_relationship = relOut(await DB(c).prepare(`SELECT * FROM relationships WHERE offer_id = ? AND marketer_id = ? AND status <> 'ended'`).bind(o.id, m.id).first());
    }
    return c.json({ offer: offerOut(o, extra) });
  });

  // edit an offer. Live relationships keep the terms they agreed to (terms_snapshot).
  app.patch('/api/squad/offers/:id', async (c) => {
    const { u } = await asSeller(c), b = await body(c), id = c.req.param('id'), t = now();
    const o = await offerCtx(c, id);
    if (!o || o.is_deleted || !ownsOffer(o, u)) no(404, 'no such offer of yours', 'not_found');
    if (o.is_blocked) no(403, 'this offer is blocked', 'blocked');
    if (o.status === 'closed') no(409, 'this offer is closed', 'closed');
    const set = {};
    if ('title' in b) set.title = text(b.title, 'title', { min: 3, max: 120, required: true });
    if ('description' in b) set.description = text(b.description, 'description', { max: 5000 });
    let typeCriteria = json(o.type_criteria, {});
    if ('offer_type_id' in b || 'offer_type' in b) {
      const used = (await DB(c).prepare('SELECT COUNT(*) n FROM relationships WHERE offer_id = ?').bind(id).first()).n;
      if (used) no(409, 'the offer type cannot change once someone has taken the offer', 'locked');
      const type = await approvedOfferType(c, b.offer_type_id || b.offer_type);
      if ((type.slug === 'open' || o.type_slug === 'open') && !isAdmin(c)) no(403, 'only Gorilla Squad lists open affiliate programs', 'forbidden');
      set.offer_type_id = type.id; typeCriteria = json(type.criteria, {});
      if (!('terms' in b)) no(400, 'send new terms with a new offer type', 'invalid_terms');
    }
    if ('terms' in b) set.terms = JSON.stringify(checkTerms(typeCriteria, b.terms));
    if ('requirements' in b) set.requirements = JSON.stringify(await checkRequirements(c, b.requirements));
    if ('max_relationships' in b) {
      set.max_relationships = intIn(b.max_relationships, 'max_relationships', 1, 100000);
      const active = (await DB(c).prepare(`SELECT COUNT(*) n FROM relationships WHERE offer_id = ? AND status <> 'ended'`).bind(id).first()).n;
      if (set.max_relationships != null && set.max_relationships < active) no(409, `there are already ${active} active relationships`, 'too_low');
    }
    if ('video_media_id' in b) set.video_media_id = await videoOf(c, u, b.video_media_id);
    if ('cover_media_id' in b) set.cover_media_id = await coverOf(c, u, b.cover_media_id);
    if ('attachments' in b) set.attachments = JSON.stringify(await attachmentsOf(c, u, b.attachments));
    if ('job_budget_cents' in b) set.job_budget_cents = b.job_budget_cents == null ? null : intIn(b.job_budget_cents, 'budget per interest', 100, 1e10, true);
    if (['currency', 'budget_cents', 'payout_cap_cents'].some((k) => k in b)) {
      if (o.funded_cents > 0) no(409, 'the budget is locked once it is funded: close this offer and start a new one to change it', 'locked');
      Object.assign(set, money(b, o));
      if ('budget_cents' in set && set.budget_cents != null && set.budget_cents < await spentOn(c, id)) no(409, 'the budget cannot be less than what is already spent', 'too_low');
    }
    const keys = Object.keys(set);
    if (keys.length) await DB(c).prepare(`UPDATE offers SET ${keys.map((k) => k + ' = ?').join(', ')}, updated_at = ? WHERE id = ?`).bind(...keys.map((k) => set[k]), t, id).run();
    return c.json({ offer: offerOut({ ...(await DB(c).prepare('SELECT * FROM offers WHERE id = ?').bind(id).first()), spent_cents: await spentOn(c, id) }) });
  });

  // draft → open → paused ⇄ open → closed (final). Closing denies pending interests; relationships carry on.
  const MOVES = { open: ['draft', 'paused'], paused: ['open'], closed: ['draft', 'open', 'paused'] };
  app.post('/api/squad/offers/:id/status', async (c) => {
    const { u } = await asSeller(c), b = await body(c), id = c.req.param('id'), t = now();
    const o = await offerCtx(c, id);
    if (!o || o.is_deleted || !ownsOffer(o, u)) no(404, 'no such offer of yours', 'not_found');
    if (o.is_blocked) no(403, 'this offer is blocked', 'blocked');
    const to = b.status;
    if (!MOVES[to]) no(400, 'status must be open, paused or closed', 'invalid');
    if (o.status === to) return c.json({ offer: offerOut(o) });
    if (!MOVES[to].includes(o.status)) no(409, `a ${o.status} offer cannot be ${to}`, 'bad_transition');
    if (to === 'open' && (o.p_flagged || o.p_blocked || o.p_deleted)) no(409, 'the product is flagged or removed, so the offer cannot open', 'flagged');
    if (to === 'open' && o.budget_cents && o.funding_status !== 'funded') no(409, 'fund the budget before opening this offer', 'unfunded');
    if (to === 'open') await payForListing(c, o, u, '');
    const q = [DB(c).prepare('UPDATE offers SET status = ?, updated_at = ? WHERE id = ?').bind(to, t, id)];
    if (to === 'closed') q.push(DB(c).prepare(`UPDATE interests SET status = 'denied', decision_note = 'offer closed', decided_by = ?, decided_at = ?, updated_at = ? WHERE offer_id = ? AND status = 'pending'`).bind(u.id, t, t, id));
    await DB(c).batch(q);
    return c.json({ offer: offerOut(await DB(c).prepare('SELECT * FROM offers WHERE id = ?').bind(id).first()) });
  });

  app.delete('/api/squad/offers/:id', async (c) => {
    const { u } = await asSeller(c), id = c.req.param('id'), t = now();
    const o = await offerCtx(c, id);
    if (!o || o.is_deleted || !ownsOffer(o, u)) no(404, 'no such offer of yours', 'not_found');
    const active = (await DB(c).prepare(`SELECT COUNT(*) n FROM relationships WHERE offer_id = ? AND status <> 'ended'`).bind(id).first()).n;
    if (active) no(409, `end the ${active} active relationship${active > 1 ? 's' : ''} first`, 'has_relationships');
    await DB(c).batch([
      DB(c).prepare(`UPDATE interests SET status = 'denied', decision_note = 'offer removed', decided_by = ?, decided_at = ?, updated_at = ? WHERE offer_id = ? AND status = 'pending'`).bind(u.id, t, t, id),
      DB(c).prepare("UPDATE offers SET is_deleted = 1, status = 'closed', updated_at = ? WHERE id = ?").bind(t, id),
    ]);
    return c.json({ ok: true });
  });

  // ======================================================================================================
  // interests: marketer asks, seller accepts or denies
  // ======================================================================================================
  app.post('/api/squad/offers/:id/interests', async (c) => {
    const { u, m } = await asMarketer(c), b = await body(c), id = c.req.param('id'), t = now();
    const o = await offerCtx(c, id);
    if (!o || o.is_deleted) no(404, 'no such offer', 'not_found');
    if (ownsOffer(o, u)) no(409, 'you cannot take your own offer', 'own_offer');
    if (!offerVisible(o)) no(409, o.status === 'paused' ? 'this offer is paused' : 'this offer is not open', 'not_open');
    const active = (await DB(c).prepare(`SELECT COUNT(*) n FROM relationships WHERE offer_id = ? AND status <> 'ended'`).bind(id).first()).n;
    if (o.max_relationships != null && active >= o.max_relationships) no(409, 'this offer is full', 'full');
    if (o.budget_cents && (await spentOn(c, id)) >= o.budget_cents) no(409, 'the budget for this offer is used up', 'budget_exhausted');
    if (await DB(c).prepare(`SELECT 1 FROM interests WHERE offer_id = ? AND marketer_id = ? AND status = 'pending'`).bind(id, m.id).first()) no(409, 'you already asked for this offer', 'duplicate');
    if (await DB(c).prepare(`SELECT 1 FROM relationships WHERE offer_id = ? AND marketer_id = ? AND status <> 'ended'`).bind(id, m.id).first()) no(409, 'you already work on this offer', 'duplicate');
    let social = null;
    if (b.social_id) {
      social = await DB(c).prepare('SELECT * FROM socials WHERE id = ? AND marketer_id = ? AND is_deleted = 0').bind(b.social_id, m.id).first();
      if (!social) no(400, 'that account is not one of yours', 'invalid');
      if (social.is_blocked) no(403, 'that account is blocked', 'blocked');
    }
    const e = await eligibility(c, json(o.requirements, {}), m, social?.id);
    if (!e.eligible) return c.json({ error: e.reasons[0], code: 'not_eligible', reasons: e.reasons }, 403);
    const message = text(b.message, 'message', { max: 2000 });
    const iid = uid('in');
    // an open affiliate program has no seller to review anyone: the marketer joins at once and gets a deal
    const open = o.type_slug === 'open', rid = open ? uid('rl') : null;
    const q = [DB(c).prepare('INSERT INTO interests (id, offer_id, marketer_id, social_id, message, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(iid, id, m.id, social?.id ?? null, message, t, t)];
    if (open) {
      const snapshot = JSON.stringify({ offer_type: 'open', title: o.title, terms: json(o.terms, {}), requirements: json(o.requirements, {}), accepted_at: t });
      q.push(DB(c).prepare(`UPDATE interests SET status = 'accepted', decided_by = ?, decided_at = ?, decision_note = 'open program: joined at once', updated_at = ? WHERE id = ?`).bind(o.seller_user_id, t, t, iid));
      q.push(DB(c).prepare('INSERT INTO relationships (id, offer_id, marketer_id, interest_id, terms_snapshot, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(rid, id, m.id, iid, snapshot, t, t));
    }
    try {
      await DB(c).batch(q);
    } catch (err) {
      if (String(err).includes('UNIQUE')) no(409, 'you already asked for this offer', 'duplicate');
      throw err;
    }
    const interest = interestOut(await DB(c).prepare('SELECT * FROM interests WHERE id = ?').bind(iid).first());
    if (!open) return c.json({ interest }, 201);
    track(c, u.id, 'deal started', { relationship_id: rid, offer_id: id, side: 'marketer', open: true });
    return c.json({ interest, relationship: relOut(await DB(c).prepare('SELECT * FROM relationships WHERE id = ?').bind(rid).first()) }, 201);
  });

  // the seller's inbox for one offer: interests with who asked and their accounts
  app.get('/api/squad/offers/:id/interests', async (c) => {
    const { u } = await asSeller(c), id = c.req.param('id');
    const o = await offerCtx(c, id);
    if (!o || o.is_deleted || !ownsOffer(o, u)) no(404, 'no such offer of yours', 'not_found');
    const status = c.req.query('status');
    const rows = (await DB(c).prepare(`SELECT i.*, m.country m_country, m.city m_city, m.is_verified m_verified, m.is_blocked m_blocked,
        us.display_name, us.first_name, us.last_name, us.id user_id,
        so.platform so_platform, so.handle so_handle, so.followers so_followers, so.is_verified so_verified
      FROM interests i JOIN marketers m ON m.id = i.marketer_id JOIN users us ON us.id = m.user_id LEFT JOIN socials so ON so.id = i.social_id
      WHERE i.offer_id = ? ${status ? 'AND i.status = ?' : ''} ORDER BY i.status = 'pending' DESC, i.created_at DESC LIMIT 500`).bind(...(status ? [id, status] : [id])).all()).results;
    return c.json({ interests: rows.map((r) => ({ ...interestOut(r),
      marketer: { id: r.marketer_id, country: r.m_country, city: r.m_city, is_verified: !!r.m_verified, is_blocked: !!r.m_blocked,
        user: publicUser({ id: r.user_id, display_name: r.display_name, first_name: r.first_name, last_name: r.last_name }) },
      social: r.social_id ? { id: r.social_id, platform: r.so_platform, handle: r.so_handle, followers: r.so_followers, is_verified: !!r.so_verified } : null })) });
  });

  app.get('/api/squad/interests/:id', async (c) => {
    const u = me(c), i = await DB(c).prepare(`SELECT i.*, o.title offer_title, o.terms offer_terms, o.requirements offer_requirements, o.currency, o.budget_cents, o.funded_cents, t.slug type_slug,
        s.user_id seller_user_id, m.user_id marketer_user_id, so.platform so_platform, so.handle so_handle, so.followers so_followers, so.is_verified so_verified, so.verified_followers so_vf,
        (SELECT r.id FROM relationships r WHERE r.offer_id = i.offer_id AND r.marketer_id = i.marketer_id ORDER BY r.created_at DESC LIMIT 1) relationship_id
      FROM interests i JOIN offers o ON o.id = i.offer_id JOIN offer_types t ON t.id = o.offer_type_id JOIN products p ON p.id = o.product_id JOIN sellers s ON s.id = p.seller_id
      JOIN marketers m ON m.id = i.marketer_id LEFT JOIN socials so ON so.id = i.social_id WHERE i.id = ?`).bind(c.req.param('id')).first();
    if (!i || (i.seller_user_id !== u.id && i.marketer_user_id !== u.id && u.role !== 'admin')) no(404, 'no such application', 'not_found');
    return c.json({ interest: { ...interestOut(i), relationship_id: i.relationship_id || null,
      offer: { id: i.offer_id, title: i.offer_title, type: i.type_slug, terms: json(i.offer_terms, {}), requirements: json(i.offer_requirements, {}) },
      social: i.social_id ? { id: i.social_id, platform: i.so_platform, handle: i.so_handle, followers: i.so_followers, is_verified: !!i.so_verified, verified_followers: i.so_vf ?? null } : null } });
  });

  // the marketer's own interests
  app.get('/api/squad/interests', async (c) => {
    const { m } = await asMarketer(c);
    const rows = (await DB(c).prepare(`SELECT i.*, o.title offer_title, o.status offer_status, p.name product_name,
        (SELECT r.id FROM relationships r WHERE r.interest_id = i.id) relationship_id
      FROM interests i JOIN offers o ON o.id = i.offer_id JOIN products p ON p.id = o.product_id
      WHERE i.marketer_id = ? ORDER BY i.created_at DESC LIMIT 500`).bind(m.id).all()).results;
    return c.json({ interests: rows.map((r) => ({ ...interestOut(r), offer: { id: r.offer_id, title: r.offer_title, status: r.offer_status }, product: { name: r.product_name }, relationship_id: r.relationship_id })) });
  });

  const interestCtx = (c, id) => DB(c).prepare(`SELECT i.*, o.status offer_status, o.is_deleted o_deleted, o.is_blocked o_blocked, o.max_relationships, o.terms, o.requirements, o.title offer_title,
      t.slug type_slug, s.user_id seller_user_id, m.user_id marketer_user_id, m.is_deleted m_deleted, m.is_blocked m_blocked
    FROM interests i JOIN offers o ON o.id = i.offer_id JOIN offer_types t ON t.id = o.offer_type_id JOIN products p ON p.id = o.product_id
    JOIN sellers s ON s.id = p.seller_id JOIN marketers m ON m.id = i.marketer_id WHERE i.id = ?`).bind(id).first();

  // accepting creates the relationship, with the terms frozen as they are now
  app.post('/api/squad/interests/:id/accept', async (c) => {
    const { u } = await asSeller(c), b = await body(c), id = c.req.param('id'), t = now();
    const i = await interestCtx(c, id);
    if (!i || i.seller_user_id !== u.id) no(404, 'no such interest on your offers', 'not_found');
    if (i.status !== 'pending') no(409, `this interest was already ${i.status}`, 'decided');
    if (i.o_deleted || i.o_blocked || i.offer_status === 'closed') no(409, 'this offer is closed', 'closed');
    if (i.m_deleted || i.m_blocked) no(409, 'this marketer is no longer available', 'marketer_unavailable');
    const active = (await DB(c).prepare(`SELECT COUNT(*) n FROM relationships WHERE offer_id = ? AND status <> 'ended'`).bind(i.offer_id).first()).n;
    if (i.max_relationships != null && active >= i.max_relationships) no(409, 'this offer is full: raise the limit or end a relationship first', 'full');
    const rid = uid('rl');
    const snapshot = JSON.stringify({ offer_type: i.type_slug, title: i.offer_title, terms: json(i.terms, {}), requirements: json(i.requirements, {}), accepted_at: t });
    const note = text(b.note, 'note', { max: 1000 });
    const offer = await DB(c).prepare('SELECT job_budget_cents, currency, platform_fee_bps FROM offers WHERE id = ?').bind(i.offer_id).first();
    const job = offer.job_budget_cents, cur = offer.currency || 'USD', fee = job ? Math.round(job * (offer.platform_fee_bps ?? 500) / 10000) : 0;
    const hid = uid('hd'), eid = uid('we');
    const q = [];
    if (job) {
      // the hold only happens if the wallet covers budget + fee; everything below only happens if the hold did
      q.push(DB(c).prepare(`INSERT INTO wallet_entries (id, user_id, currency, amount_cents, kind, ref_id, note, created_by, created_at)
        SELECT ?, ?, ?, ?, 'hold', ?, ?, ?, ? WHERE (SELECT COALESCE(SUM(amount_cents), 0) FROM wallet_entries WHERE user_id = ? AND currency = ?) >= ?`)
        .bind(eid, u.id, cur, -job, hid, 'Held for ' + i.offer_title, u.id, t, u.id, cur, job + fee));
    }
    const ifHeld = job ? ' AND EXISTS (SELECT 1 FROM wallet_entries WHERE id = ?)' : '';
    const held = job ? [eid] : [];
    q.push(DB(c).prepare(`UPDATE interests SET status = 'accepted', decided_by = ?, decided_at = ?, decision_note = ?, updated_at = ? WHERE id = ? AND status = 'pending'${ifHeld}`).bind(u.id, t, note, t, id, ...held));
    q.push(DB(c).prepare(`INSERT INTO relationships (id, offer_id, marketer_id, interest_id, terms_snapshot, created_at, updated_at) SELECT ?, ?, ?, ?, ?, ?, ? WHERE 1${ifHeld}`).bind(rid, i.offer_id, i.marketer_id, id, snapshot, t, t, ...held));
    if (job) {
      if (fee) q.push(DB(c).prepare(`INSERT INTO wallet_entries (id, user_id, currency, amount_cents, kind, ref_id, note, created_by, created_at) SELECT ?, ?, ?, ?, 'fee', ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM wallet_entries WHERE id = ?)`)
        .bind(uid('we'), u.id, cur, -fee, hid, 'Fee for ' + i.offer_title, u.id, t, eid));
      q.push(DB(c).prepare(`INSERT INTO holds (id, relationship_id, seller_user_id, marketer_user_id, currency, amount_cents, fee_cents, created_at) SELECT ?, ?, ?, (SELECT user_id FROM marketers WHERE id = ?), ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM wallet_entries WHERE id = ?)`)
        .bind(hid, rid, u.id, i.marketer_id, cur, job, fee, t, eid));
    }
    try {
      await DB(c).batch(q);
    } catch (err) {
      if (String(err).includes('UNIQUE')) no(409, 'this marketer already works on this offer', 'duplicate');
      throw err;
    }
    if (job && !(await DB(c).prepare('SELECT 1 FROM wallet_entries WHERE id = ?').bind(eid).first()))
      no(402, `your wallet needs ${(job + fee) / 100} ${cur} to take on this creator`, 'insufficient_funds');
    track(c, u.id, 'deal started', { relationship_id: rid, offer_id: i.offer_id, side: 'seller' });
    return c.json({ interest: interestOut(await DB(c).prepare('SELECT * FROM interests WHERE id = ?').bind(id).first()), relationship: relOut(await DB(c).prepare('SELECT * FROM relationships WHERE id = ?').bind(rid).first()) }, 201);
  });

  app.post('/api/squad/interests/:id/deny', async (c) => {
    const { u } = await asSeller(c), b = await body(c), id = c.req.param('id'), t = now();
    const i = await interestCtx(c, id);
    if (!i || i.seller_user_id !== u.id) no(404, 'no such interest on your offers', 'not_found');
    if (i.status !== 'pending') no(409, `this interest was already ${i.status}`, 'decided');
    await DB(c).prepare(`UPDATE interests SET status = 'denied', decided_by = ?, decided_at = ?, decision_note = ?, updated_at = ? WHERE id = ? AND status = 'pending'`)
      .bind(u.id, t, text(b.note, 'note', { max: 1000 }), t, id).run();
    return c.json({ interest: interestOut(await DB(c).prepare('SELECT * FROM interests WHERE id = ?').bind(id).first()) });
  });

  app.post('/api/squad/interests/:id/withdraw', async (c) => {
    const { m } = await asMarketer(c), id = c.req.param('id'), t = now();
    const i = await DB(c).prepare('SELECT * FROM interests WHERE id = ? AND marketer_id = ?').bind(id, m.id).first();
    if (!i) no(404, 'no such interest of yours', 'not_found');
    if (i.status !== 'pending') no(409, i.status === 'accepted' ? 'this was accepted: end the relationship instead' : `this interest was already ${i.status}`, 'decided');
    await DB(c).prepare(`UPDATE interests SET status = 'withdrawn', updated_at = ? WHERE id = ? AND status = 'pending'`).bind(t, id).run();
    return c.json({ interest: interestOut(await DB(c).prepare('SELECT * FROM interests WHERE id = ?').bind(id).first()) });
  });

  // ======================================================================================================
  // relationships
  // ======================================================================================================
  const relListSql = `SELECT r.*, o.title offer_title, p.id product_id, p.name product_name, t.slug type_slug, t.name type_name,
      s.user_id seller_user_id, m.user_id marketer_user_id, m.country m_country, m.is_verified m_verified,
      su.display_name s_display, su.first_name s_first, su.last_name s_last, mu.display_name m_display, mu.first_name m_first, mu.last_name m_last, co.name company_name,
      (SELECT COUNT(*) FROM deliveries d WHERE d.relationship_id = r.id AND d.is_deleted = 0) deliveries,
      (SELECT COUNT(*) FROM deliveries d WHERE d.relationship_id = r.id AND d.status = 'verified' AND d.is_deleted = 0) verified_deliveries,
      (SELECT COUNT(*) FROM messages g WHERE g.relationship_id = r.id AND g.sender_id <> ?1 AND g.read_at IS NULL AND g.is_deleted = 0) unread,
      (SELECT MAX(created_at) FROM messages g WHERE g.relationship_id = r.id) last_message_at,
      (SELECT COALESCE(SUM(d.amount_cents), 0) FROM deliveries d WHERE d.relationship_id = r.id AND d.status = 'verified' AND d.is_deleted = 0) earned_cents, o.currency currency
    FROM relationships r JOIN offers o ON o.id = r.offer_id JOIN offer_types t ON t.id = o.offer_type_id JOIN products p ON p.id = o.product_id
    JOIN sellers s ON s.id = p.seller_id JOIN users su ON su.id = s.user_id JOIN marketers m ON m.id = r.marketer_id JOIN users mu ON mu.id = m.user_id
    LEFT JOIN companies co ON co.id = p.company_id`;
  const relRow = (r, uId) => ({ ...relOut(r), side: r.seller_user_id === uId ? 'seller' : r.marketer_user_id === uId ? 'marketer' : 'admin',
    offer: { id: r.offer_id, title: r.offer_title }, product: { id: r.product_id, name: r.product_name }, type: { slug: r.type_slug, name: r.type_name },
    seller: { user: publicUser({ id: r.seller_user_id, display_name: r.s_display, first_name: r.s_first, last_name: r.s_last }), company: r.company_name },
    marketer: { id: r.marketer_id, country: r.m_country, is_verified: !!r.m_verified, user: publicUser({ id: r.marketer_user_id, display_name: r.m_display, first_name: r.m_first, last_name: r.m_last }) },
    counts: { deliveries: r.deliveries, verified_deliveries: r.verified_deliveries, unread: r.unread }, last_message_at: r.last_message_at, earned_cents: r.earned_cents, currency: r.currency });

  // ?as=seller|marketer&status=active|paused|ended&offer_id=
  app.get('/api/squad/relationships', async (c) => {
    const u = me(c), as = c.req.query('as'), status = c.req.query('status'), offer = c.req.query('offer_id');
    const where = [as === 'seller' ? 's.user_id = ?1' : as === 'marketer' ? 'm.user_id = ?1' : '(s.user_id = ?1 OR m.user_id = ?1)'];
    const args = [u.id];
    if (status) { where.push(`r.status = ?${args.length + 1}`); args.push(status); }
    if (offer) { where.push(`r.offer_id = ?${args.length + 1}`); args.push(offer); }
    const rows = (await DB(c).prepare(`${relListSql} WHERE ${where.join(' AND ')} ORDER BY COALESCE((SELECT MAX(created_at) FROM messages g WHERE g.relationship_id = r.id), r.updated_at) DESC LIMIT 500`).bind(...args).all()).results;
    return c.json({ relationships: rows.map((r) => relRow(r, u.id)) });
  });

  app.get('/api/squad/relationships/:id', async (c) => {
    const { u } = await relParty(c, c.req.param('id'));
    const r = await DB(c).prepare(`${relListSql} WHERE r.id = ?2`).bind(u.id, c.req.param('id')).first();
    const interest = await DB(c).prepare('SELECT * FROM interests WHERE id = ?').bind(r.interest_id).first();
    const earned = (await DB(c).prepare(`SELECT COALESCE(SUM(amount_cents), 0) n FROM deliveries WHERE relationship_id = ? AND status = 'verified' AND is_deleted = 0`).bind(r.id).first()).n;
    const off = await DB(c).prepare('SELECT currency, payout_cap_cents FROM offers WHERE id = ?').bind(r.offer_id).first();
    return c.json({ relationship: { ...relRow(r, u.id), interest: interestOut(interest), earned_cents: earned, currency: off.currency, payout_cap_cents: off.payout_cap_cents } });
  });

  // pause and resume (seller), end (either side, final)
  app.post('/api/squad/relationships/:id/status', async (c) => {
    const { u, r, side } = await relParty(c, c.req.param('id')), b = await body(c), t = now();
    const to = b.status;
    if (!['active', 'paused', 'ended'].includes(to)) no(400, 'status must be active, paused or ended', 'invalid');
    if (r.status === 'ended') no(409, 'this relationship has ended', 'ended');
    if (r.status === to) return c.json({ relationship: relOut(r) });
    if (to !== 'ended' && side === 'marketer') no(403, 'only the seller can pause or resume', 'forbidden');
    if (to === 'active' && r.offer_status === 'closed') no(409, 'the offer is closed', 'closed');
    if (to === 'ended') {
      await DB(c).prepare(`UPDATE relationships SET status = 'ended', ended_by = ?, ended_reason = ?, ended_at = ?, updated_at = ? WHERE id = ?`)
        .bind(u.id, text(b.reason, 'reason', { max: 500 }), t, t, r.id).run();
    } else await DB(c).prepare('UPDATE relationships SET status = ?, updated_at = ? WHERE id = ?').bind(to, t, r.id).run();
    return c.json({ relationship: relOut(await DB(c).prepare('SELECT * FROM relationships WHERE id = ?').bind(r.id).first()) });
  });

  // ======================================================================================================
  // deliveries: the marketer reports what they did; the seller or an admin verifies it
  // ======================================================================================================
  // the seller rates the creator on a deal: one rating per deal, which they can change
  app.get('/api/squad/relationships/:id/rating', async (c) => {
    const { r } = await relParty(c, c.req.param('id'));
    const row = await DB(c).prepare('SELECT stars, note, updated_at FROM ratings WHERE relationship_id = ?').bind(r.id).first();
    return c.json({ rating: row || null });
  });
  app.put('/api/squad/relationships/:id/rating', async (c) => {
    const { u, r, side } = await relParty(c, c.req.param('id')), b = await body(c), t = now();
    if (side !== 'seller') no(403, 'only the seller rates a deal', 'forbidden');
    const stars = intIn(b.stars, 'stars', 1, 5, true), note = text(b.note, 'note', { max: 500 });
    await DB(c).prepare(`INSERT INTO ratings (id, relationship_id, marketer_id, rater_user_id, stars, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(relationship_id) DO UPDATE SET stars = excluded.stars, note = excluded.note, updated_at = excluded.updated_at`).bind(uid('rt'), r.id, r.marketer_id, u.id, stars, note ?? null, t, t).run();
    return c.json({ rating: await DB(c).prepare('SELECT stars, note, updated_at FROM ratings WHERE relationship_id = ?').bind(r.id).first() });
  });

  app.get('/api/squad/relationships/:id/deliveries', async (c) => {
    const { r } = await relParty(c, c.req.param('id'));
    await trackSweep(DB(c), { rid: r.id, uid });
    const rows = (await DB(c).prepare(`SELECT d.*, t.slug type_slug, t.name type_name, so.platform so_platform, so.handle so_handle, CASE WHEN me.is_private = 1 THEN 'proof' ELSE me.kind END media_kind
      FROM deliveries d JOIN delivery_types t ON t.id = d.delivery_type_id LEFT JOIN socials so ON so.id = d.social_id LEFT JOIN media me ON me.id = d.media_id
      WHERE d.relationship_id = ? AND d.is_deleted = 0 ORDER BY d.created_at DESC`).bind(r.id).all()).results;
    return c.json({ deliveries: rows.map((d) => ({ ...deliveryOut(d), media_kind: d.media_kind || null, type: { slug: d.type_slug, name: d.type_name }, social: d.social_id ? { id: d.social_id, platform: d.so_platform, handle: d.so_handle } : null })) });
  });

  app.post('/api/squad/relationships/:id/deliveries', async (c) => {
    const { u, r, side } = await relParty(c, c.req.param('id')), b = await body(c), t = now();
    if (side !== 'marketer') no(403, 'only the marketer reports deliveries', 'forbidden');
    if (r.m_blocked || r.m_deleted) no(403, 'your marketer profile is blocked', 'blocked');
    if (r.status !== 'active') no(409, `this relationship is ${r.status}`, 'not_active');
    const type = await DB(c).prepare('SELECT * FROM delivery_types WHERE (id = ? OR slug = ?) AND is_deleted = 0').bind(b.delivery_type_id || b.delivery_type || '', b.delivery_type_id || b.delivery_type || '').first();
    if (!type) no(400, 'unknown delivery type', 'invalid');
    if (!type.is_approved) no(400, 'that delivery type is waiting for approval', 'type_pending');
    if (json(type.criteria, {}).system) no(400, 'that one is recorded by Gorilla Squad itself', 'invalid');
    const allowed = json(r.offer_requirements, {}).delivery_types;
    if (allowed && !allowed.includes(type.slug)) no(400, `this offer accepts: ${allowed.join(', ')}`, 'type_not_allowed');
    const crit = json(type.criteria, {});
    let social = null;
    if (b.social_id) {
      social = await DB(c).prepare('SELECT * FROM socials WHERE id = ? AND marketer_id = ? AND is_deleted = 0').bind(b.social_id, r.marketer_id).first();
      if (!social) no(400, 'that account is not one of yours', 'invalid');
      if (social.is_blocked) no(403, 'that account is blocked', 'blocked');
    } else if (crit.needs_social) no(400, `say which account the ${type.name.toLowerCase()} went out on`, 'needs_social');
    let note = text(b.note, 'note', { max: 2000 });
    let media = null;
    if (b.media_id) {
      media = await DB(c).prepare('SELECT * FROM media WHERE id = ? AND owner_user_id = ? AND is_deleted = 0').bind(b.media_id, u.id).first();
      if (!media) no(400, 'that file is not one of yours', 'invalid');
      if (media.is_blocked) no(403, 'that file is blocked', 'blocked');
    }
    const proof_url = url(b.proof_url, 'proof link', crit.proof === 'url' && !media);
    if (!proof_url && !note && !media) no(400, 'add a link or a note so it can be checked', 'needs_proof');
    if (!proof_url && !note) note = media.kind === 'creator_video' ? 'Creator video uploaded' : media.is_private ? 'Screenshot uploaded' : 'File uploaded';  // the table wants a link or a note
    if (proof_url && await DB(c).prepare('SELECT 1 FROM deliveries WHERE relationship_id = ? AND proof_url = ? AND is_deleted = 0').bind(r.id, proof_url).first())
      no(409, 'that link was already reported', 'duplicate');
    // a story, post or review has no outside record: it is logged now and paid its fixed fee in 24 hours unless flagged first
    const snap = json(r.terms_snapshot, {}), fixed = FIXED.has(snap.offer_type);
    const due = fixed ? t + CHECK_AFTER : null, fee = fixed ? feeFor(snap.terms, social ? (social.verified_followers ?? social.followers) : 0) : null;
    const id = uid('dl');
    await DB(c).prepare('INSERT INTO deliveries (id, relationship_id, delivery_type_id, social_id, proof_url, note, media_id, check_due_at, auto_amount_cents, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, r.id, type.id, social?.id ?? null, proof_url, note, media?.id ?? null, due, fee, t, t).run();
    return c.json({ delivery: deliveryOut(await DB(c).prepare('SELECT * FROM deliveries WHERE id = ?').bind(id).first()) }, 201);
  });

  const deliveryCtx = async (c, id) => {
    const d = await DB(c).prepare('SELECT * FROM deliveries WHERE id = ? AND is_deleted = 0').bind(id).first();
    if (!d) no(404, 'no such delivery', 'not_found');
    const ctx = await relParty(c, d.relationship_id);
    return { d, ...ctx };
  };

  // verify or reject: the seller of the relationship, or an admin. Never the marketer.
  for (const [action, status] of [['verify', 'verified'], ['reject', 'rejected']]) {
    app.post(`/api/squad/deliveries/:id/${action}`, async (c) => {
      const { u, d, side, r } = await deliveryCtx(c, c.req.param('id')), b = await body(c), t = now();
      if (side === 'marketer') no(403, 'you cannot check your own delivery', 'forbidden');
      if (side === 'seller' && (r.s_blocked || r.s_deleted)) no(403, 'your seller profile is blocked', 'blocked');
      if (d.status !== 'submitted' && side !== 'admin') no(409, `this delivery was already ${d.status}`, 'decided');
      if (d.status === status) return c.json({ delivery: deliveryOut(d) });
      const note = text(b.note, 'note', { max: 1000 });
      if (status === 'rejected' && !note) no(400, 'say why it was rejected', 'needs_note');
      // verifying can say what the delivery earned; it draws down the offer's budget and counts toward the marketer's cap
      const amount = status === 'verified' && 'amount_cents' in b ? intIn(b.amount_cents, 'amount', 0, 1e10) : null;
      if (amount) {
        const off = await DB(c).prepare('SELECT budget_cents, payout_cap_cents, funding_status, currency FROM offers WHERE id = ?').bind(r.offer_id).first();
        if (off.budget_cents) {
          if (off.funding_status !== 'funded') no(409, 'the budget is not funded yet', 'unfunded');
          const left = off.budget_cents - await spentOn(c, r.offer_id, d.id);
          if (amount > left) no(409, `only ${(Math.max(left, 0) / 100).toFixed(2)} ${off.currency} is left in the budget`, 'budget_exceeded');
        }
        if (off.payout_cap_cents) {
          const earned = (await DB(c).prepare(`SELECT COALESCE(SUM(amount_cents), 0) n FROM deliveries WHERE relationship_id = ? AND status = 'verified' AND is_deleted = 0 AND id <> ?`).bind(r.id, d.id).first()).n;
          if (earned + amount > off.payout_cap_cents) no(409, `this marketer can earn up to ${(off.payout_cap_cents / 100).toFixed(2)} ${off.currency} on this offer`, 'cap_exceeded');
        }
      }
      await DB(c).prepare('UPDATE deliveries SET status = ?, is_verified = ?, verified_by = ?, verified_at = ?, verification_note = ?, amount_cents = ?, check_due_at = NULL, updated_at = ? WHERE id = ?')
        .bind(status, bool(status === 'verified'), u.id, t, note, status === 'verified' ? (amount ?? d.auto_amount_cents ?? null) : null, t, d.id).run();
      return c.json({ delivery: deliveryOut(await DB(c).prepare('SELECT * FROM deliveries WHERE id = ?').bind(d.id).first()) });
    });
  }

  // the marketer can take back a delivery that has not been checked yet
  app.delete('/api/squad/deliveries/:id', async (c) => {
    const { d, side } = await deliveryCtx(c, c.req.param('id'));
    if (side !== 'marketer') no(403, 'only the marketer can remove a delivery', 'forbidden');
    if (d.status !== 'submitted') no(409, `this delivery was already ${d.status}`, 'decided');
    await DB(c).prepare('UPDATE deliveries SET is_deleted = 1, updated_at = ? WHERE id = ?').bind(now(), d.id).run();
    return c.json({ ok: true });
  });

  // ======================================================================================================
  // messages, per relationship
  // ======================================================================================================
  // ?after=<ms> for new ones (polling), ?before=<ms> for older ones
  app.get('/api/squad/relationships/:id/messages', async (c) => {
    const { r } = await relParty(c, c.req.param('id'));
    const after = parseInt(c.req.query('after') || '0', 10) || 0;
    const { limit, before } = page(c);
    const rows = (await DB(c).prepare(`SELECT * FROM messages WHERE relationship_id = ? AND created_at > ? ${before ? 'AND created_at < ?' : ''} ORDER BY created_at DESC LIMIT ?`)
      .bind(...(before ? [r.id, after, before, limit] : [r.id, after, limit])).all()).results.reverse();
    return c.json({ messages: rows.map(messageOut) });
  });

  app.post('/api/squad/relationships/:id/messages', async (c) => {
    const { u, r, side } = await relParty(c, c.req.param('id')), b = await body(c), t = now();
    if (side === 'admin') no(403, 'admins read, they do not post here', 'forbidden');
    if (r.status === 'ended') no(409, 'this relationship has ended', 'ended');
    if ((side === 'marketer' && (r.m_blocked || r.m_deleted)) || (side === 'seller' && (r.s_blocked || r.s_deleted))) no(403, 'your profile is blocked', 'blocked');
    const text_ = text(b.body, 'message', { min: 1, max: 4000, required: true });
    // a light flood guard: 30 messages a minute per person per relationship
    const recent = (await DB(c).prepare('SELECT COUNT(*) n FROM messages WHERE relationship_id = ? AND sender_id = ? AND created_at > ?').bind(r.id, u.id, t - 60000).first()).n;
    if (recent >= 30) no(429, 'slow down a little', 'rate_limited');
    const id = uid('mg');
    await DB(c).prepare('INSERT INTO messages (id, relationship_id, sender_id, body, created_at) VALUES (?, ?, ?, ?, ?)').bind(id, r.id, u.id, text_, t).run();
    return c.json({ message: messageOut(await DB(c).prepare('SELECT * FROM messages WHERE id = ?').bind(id).first()) }, 201);
  });

  app.post('/api/squad/relationships/:id/read', async (c) => {
    const { u, r, side } = await relParty(c, c.req.param('id'));
    if (side === 'admin') return c.json({ ok: true, marked: 0 });
    const res = await DB(c).prepare('UPDATE messages SET read_at = ? WHERE relationship_id = ? AND sender_id <> ? AND read_at IS NULL').bind(now(), r.id, u.id).run();
    return c.json({ ok: true, marked: res.meta?.changes || 0 });
  });

  app.delete('/api/squad/messages/:id', async (c) => {
    const u = me(c);
    const res = await DB(c).prepare('UPDATE messages SET is_deleted = 1 WHERE id = ? AND sender_id = ? AND is_deleted = 0').bind(c.req.param('id'), u.id).run();
    if (!res.meta?.changes) no(404, 'no such message of yours', 'not_found');
    return c.json({ ok: true });
  });

  // ======================================================================================================
  // admin
  // ======================================================================================================
  const ADMIN = {
    users: { table: 'users', actions: ['verify', 'unverify', 'block', 'unblock', 'delete', 'restore'] },
    companies: { table: 'companies', actions: ['verify', 'unverify', 'block', 'unblock', 'delete', 'restore'] },
    sellers: { table: 'sellers', actions: ['verify', 'unverify', 'block', 'unblock', 'delete', 'restore'] },
    marketers: { table: 'marketers', actions: ['verify', 'unverify', 'block', 'unblock', 'delete', 'restore'] },
    socials: { table: 'socials', actions: ['verify', 'unverify', 'block', 'unblock', 'delete', 'restore'] },
    products: { table: 'products', actions: ['verify', 'unverify', 'block', 'unblock', 'delete', 'restore', 'flag', 'unflag'] },
    offers: { table: 'offers', actions: ['verify', 'unverify', 'block', 'unblock', 'delete', 'restore'] },
    'offer-types': { table: 'offer_types', actions: ['approve', 'unapprove', 'delete', 'restore'] },
    'delivery-types': { table: 'delivery_types', actions: ['approve', 'unapprove', 'delete', 'restore'] },
    deliveries: { table: 'deliveries', actions: ['verify', 'reject', 'delete', 'restore'] },
    media: { table: 'media', actions: ['verify', 'unverify', 'block', 'unblock', 'delete', 'restore'] },
    links: { table: 'track_links', actions: ['block', 'unblock', 'delete', 'restore'] },
  };

  // ======================================================================================================
  // wallets: a balance is the sum of its entries
  // ======================================================================================================
  const balanceOf = async (c, userId) => (await DB(c).prepare('SELECT currency, SUM(amount_cents) n FROM wallet_entries WHERE user_id = ? GROUP BY currency').bind(userId).all()).results
    .reduce((o, r) => ({ ...o, [r.currency]: r.n }), {});
  const entryOut = (r) => ({ id: r.id, currency: r.currency, amount_cents: r.amount_cents, kind: r.kind, ref_id: r.ref_id, note: r.note, created_at: r.created_at });
  const holdOut = (r) => r && ({ id: r.id, relationship_id: r.relationship_id, currency: r.currency, amount_cents: r.amount_cents, fee_cents: r.fee_cents, status: r.status, decided_at: r.decided_at, note: r.note, created_at: r.created_at, offer_title: r.offer_title, other: r.other_name });
  const entry = (c, userId, cur, amount, kind, ref, note, by, t) => DB(c).prepare('INSERT INTO wallet_entries (id, user_id, currency, amount_cents, kind, ref_id, note, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(uid('we'), userId, cur, amount, kind, ref, note, by, t);
  const walletCur = (v) => { const cc = String(v || 'USD').toUpperCase(); if (!CURRENCIES.includes(cc)) no(400, `currency is one of: ${CURRENCIES.join(', ')}`, 'invalid'); return cc; };

  // ---------- paying for listings ----------
  // a flat price per listing in its currency (minor units). Listings in another currency pay the USD price from the USD wallet.
  const listingPrices = (env) => { try { return { NGN: 300000, USD: 800, ...JSON.parse(env.LISTING_PRICES || '{}') }; } catch { return { NGN: 300000, USD: 800 }; } };
  const jobFeeBps = (env) => Math.max(0, Math.min(5000, parseInt(env.JOB_FEE_BPS ?? '0', 10) || 0));
  const creditsOf = async (c, userId) => (await DB(c).prepare('SELECT COALESCE(SUM(delta), 0) n FROM listing_credits WHERE user_id = ?').bind(userId).first()).n;
  const fmtMoney = (cents, cur) => (cur === 'NGN' ? '₦' : cur === 'USD' ? '$' : cur + ' ') + (cents / 100).toLocaleString('en-US', { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 });
  /** a listing pays once, when it first goes live: a free listing if the person has one, else the price from their wallet. Throws 402 if neither. */
  async function payForListing(c, o, u, prefix) {
    if (o.listing_paid_at) return null;
    const t = now(), prices = listingPrices(c.env);
    const cur = prices[o.currency] != null ? o.currency : 'USD', price = prices[cur];
    const cid = uid('lc');
    const paid = (how, cents, cc) => { track(c, u.id, 'listing published', { offer_id: o.id, paid_with: how, currency: cc, amount: cents / 100, revenue: cents / 100 }); return how; };
    // 1. a free listing, if there is one left
    await DB(c).batch([
      DB(c).prepare(`INSERT INTO listing_credits (id, user_id, delta, reason, offer_id, created_at) SELECT ?, ?, -1, 'Listing published', ?, ?
        WHERE (SELECT COALESCE(SUM(delta), 0) FROM listing_credits WHERE user_id = ?) > 0 AND EXISTS (SELECT 1 FROM offers WHERE id = ? AND listing_paid_at IS NULL)`).bind(cid, u.id, o.id, t, u.id, o.id),
      DB(c).prepare(`UPDATE offers SET listing_paid_at = ?, listing_paid_with = 'credit', listing_charge_cents = 0 WHERE id = ? AND listing_paid_at IS NULL AND EXISTS (SELECT 1 FROM listing_credits WHERE id = ?)`).bind(t, o.id, cid)]);
    if ((await DB(c).prepare('SELECT listing_paid_at FROM offers WHERE id = ?').bind(o.id).first()).listing_paid_at) return paid('credit', 0, cur);
    // 2. the price, from the wallet in that currency
    if (!price) { await DB(c).prepare(`UPDATE offers SET listing_paid_at = ?, listing_paid_with = 'wallet', listing_charge_cents = 0 WHERE id = ? AND listing_paid_at IS NULL`).bind(t, o.id).run(); return paid('wallet', 0, cur); }
    const eid = uid('we');
    await DB(c).batch([
      DB(c).prepare(`INSERT INTO wallet_entries (id, user_id, currency, amount_cents, kind, ref_id, note, created_by, created_at)
        SELECT ?, ?, ?, ?, 'fee', ?, 'Listing fee', ?, ? WHERE (SELECT COALESCE(SUM(amount_cents), 0) FROM wallet_entries WHERE user_id = ? AND currency = ?) >= ? AND EXISTS (SELECT 1 FROM offers WHERE id = ? AND listing_paid_at IS NULL)`)
        .bind(eid, u.id, cur, -price, o.id, u.id, t, u.id, cur, price, o.id),
      DB(c).prepare(`UPDATE offers SET listing_paid_at = ?, listing_paid_with = 'wallet', listing_charge_cents = ? WHERE id = ? AND listing_paid_at IS NULL AND EXISTS (SELECT 1 FROM wallet_entries WHERE id = ?)`).bind(t, price, o.id, eid)]);
    if ((await DB(c).prepare('SELECT listing_paid_at FROM offers WHERE id = ?').bind(o.id).first()).listing_paid_at) return paid('wallet', price, cur);
    track(c, u.id, 'listing fee due', { offer_id: o.id, currency: cur, amount: price / 100 });
    throw Object.assign(new HttpError(402, `${prefix}Publishing a listing costs ${fmtMoney(price, cur)}. Top up your ${cur} wallet to publish it.`, 'listing_fee_due'), { extra: { currency: cur, amount_cents: price, offer_id: o.id } });
  }
  app.get('/api/squad/listing', async (c) => { const u = needUser(c); return c.json({ free_left: await creditsOf(c, u.id), prices: listingPrices(c.env) }); });
  // admin: give (or take back) free listings, always with a reason
  app.post('/api/admin/squad/users/:id/listing-credits', async (c) => {
    const a = needAdmin(c), b = await body(c), id = c.req.param('id'), t = now();
    if (!(await DB(c).prepare('SELECT 1 FROM users WHERE id = ?').bind(id).first())) no(404, 'no such user', 'not_found');
    const delta = parseInt(b.delta, 10);
    if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 1000) no(400, 'give between 1 and 1000 free listings (negative to take back)', 'invalid');
    const reason = text(b.reason, 'reason', { min: 3, max: 200, required: true });
    const r = await DB(c).prepare(`INSERT INTO listing_credits (id, user_id, delta, reason, created_by, created_at) SELECT ?, ?, ?, ?, ?, ? WHERE (SELECT COALESCE(SUM(delta), 0) FROM listing_credits WHERE user_id = ?) + ? >= 0`)
      .bind(uid('lc'), id, delta, reason, a.id, t, id, delta).run();
    if (!r.meta?.changes) no(409, 'they do not have that many free listings to take back', 'insufficient');
    return c.json({ free_left: await creditsOf(c, id) });
  });

  // ---------- top-ups through Bachs: the webhook credits the wallet, once ----------
  const creditTopup = async (c, tp, by) => {
    const t = now(), eid = uid('we');
    const res = await DB(c).batch([
      DB(c).prepare(`UPDATE topups SET status = 'credited', decided_by = ?, decided_at = ? WHERE id = ? AND status = 'pending'`).bind(by, t, tp.id),
      DB(c).prepare(`INSERT INTO wallet_entries (id, user_id, currency, amount_cents, kind, ref_id, note, created_by, created_at) SELECT ?, ?, ?, ?, 'topup', ?, ?, ?, ?
        WHERE NOT EXISTS (SELECT 1 FROM wallet_entries WHERE kind = 'topup' AND ref_id = ?) AND EXISTS (SELECT 1 FROM topups WHERE id = ? AND status = 'credited')`)
        .bind(eid, tp.user_id, tp.currency, tp.amount_cents, tp.id, 'Top-up ' + tp.reference, by, t, tp.id, tp.id)]);
    if (res[1]?.meta?.changes) track(c, tp.user_id, 'wallet topped up', { topup_id: tp.id, currency: tp.currency, amount: tp.amount_cents / 100, method: tp.provider ? 'checkout' : 'bank transfer' });
  };
  app.post('/api/payments/bachs/webhook', async (c) => {
    const pv = provider(c.env); if (!pv) no(404, 'not found', 'not_found');
    const raw = await c.req.text();
    let ev; try { ev = await pv.event(c.env, c.req.raw, raw); } catch (e) { return c.json({ error: e.message }, e.status || 400); }
    if (ev.kind === 'ignored') return c.json({ ok: true });
    const tp = await DB(c).prepare('SELECT * FROM topups WHERE id = ? OR (provider_ref IS NOT NULL AND provider_ref = ?)').bind(ev.topup_id || '', ev.ref || '').first();
    if (!tp) { const o = h.orderEvent ? await h.orderEvent(c, ev) : null; return c.json({ ok: true, ...(o ? {} : { unknown: true }) }); }   // a shop order
    if (ev.kind === 'paid' && tp.status !== 'credited') await creditTopup(c, tp, null);
    if ((ev.kind === 'expired' || ev.kind === 'failed') && tp.provider) await DB(c).prepare(`UPDATE topups SET status = 'cancelled', decided_at = ? WHERE id = ? AND status = 'pending'`).bind(now(), tp.id).run();
    return c.json({ ok: true });
  });
  // local only: the stand-in checkout page
  app.get('/api/payments/fake/:id', async (c) => {
    if (c.env.PAYMENTS_MODE !== 'fake') no(404, 'not found', 'not_found');
    let tp = await DB(c).prepare('SELECT * FROM topups WHERE id = ?').bind(c.req.param('id')).first();
    if (!tp) { const o = await DB(c).prepare('SELECT o.*, p.name FROM orders o JOIN products p ON p.id = o.product_id WHERE o.id = ?').bind(c.req.param('id')).first(); if (o) tp = { amount_cents: o.amount_cents, currency: o.currency, reference: o.name }; }
    if (!tp) no(404, 'no such top-up', 'not_found');
    return c.html(`<!doctype html><meta name=viewport content="width=device-width"><body style="font:16px system-ui;background:#111;color:#eee;padding:24px"><h1>Test checkout</h1><p>${fmtMoney(tp.amount_cents, tp.currency)} · ${tp.reference}</p>
      <form method=post><button name=kind value=paid style="font-size:18px;padding:12px 20px">Pay</button> <button name=kind value=expired style="font-size:18px;padding:12px 20px">Cancel</button></form>`);
  });
  app.post('/api/payments/fake/:id', async (c) => {
    if (c.env.PAYMENTS_MODE !== 'fake') no(404, 'not found', 'not_found');
    const kind = (await c.req.parseBody()).kind === 'paid' ? 'paid' : 'expired', id = c.req.param('id');
    const tp = await DB(c).prepare('SELECT * FROM topups WHERE id = ?').bind(id).first();
    if (!tp && h.orderEvent) { const o = await h.orderEvent(c, { kind, topup_id: id }); if (o) return c.redirect(`/app/#p/${o.product_id}${kind === 'paid' ? (o.kind === 'donation' ? '/thanks-' : '/paid-') + id : ''}`); }
    if (!tp) no(404, 'no such top-up', 'not_found');
    if (kind === 'paid') await creditTopup(c, tp, null);
    else await DB(c).prepare(`UPDATE topups SET status = 'cancelled', decided_at = ? WHERE id = ? AND status = 'pending'`).bind(now(), id).run();
    return c.redirect(`/app/#wallet/${kind === 'paid' ? 'paid' : 'cancelled'}-${id}`);
  });
  app.get('/api/squad/wallet/topups/:id', async (c) => {
    const u = needUser(c), r = await DB(c).prepare('SELECT * FROM topups WHERE id = ? AND user_id = ?').bind(c.req.param('id'), u.id).first();
    if (!r) no(404, 'no such top-up', 'not_found');
    return c.json({ topup: { id: r.id, currency: r.currency, amount_cents: r.amount_cents, reference: r.reference, status: r.status, provider: r.provider, created_at: r.created_at } });
  });

  // ---------- payout batches: gather the waiting withdrawals of one currency, send them, mark the batch paid ----------
  const batchOut = (r) => r && ({ id: r.id, currency: r.currency, status: r.status, note: r.note, created_at: r.created_at, paid_at: r.paid_at, count: r.n ?? 0, total_cents: r.total ?? 0 });
  const BATCH_SQL = `SELECT b.*, (SELECT COUNT(*) FROM payouts p WHERE p.batch_id = b.id AND p.status <> 'cancelled') n, (SELECT COALESCE(SUM(amount_cents), 0) FROM payouts p WHERE p.batch_id = b.id AND p.status <> 'cancelled') total FROM payout_batches b`;
  app.get('/api/admin/squad/payout-batches', async (c) => {
    needAdmin(c);
    const [batches, waiting] = await Promise.all([DB(c).prepare(`${BATCH_SQL} ORDER BY b.created_at DESC LIMIT 50`).all(),
      DB(c).prepare(`SELECT currency, COUNT(*) n, SUM(amount_cents) total FROM payouts WHERE status = 'requested' AND batch_id IS NULL GROUP BY currency`).all()]);
    return c.json({ batches: batches.results.map(batchOut), waiting: waiting.results.map((r) => ({ currency: r.currency, count: r.n, total_cents: r.total })) });
  });
  app.post('/api/admin/squad/payout-batches', async (c) => {
    const a = needAdmin(c), b = await body(c), t = now(), cur = walletCur(b.currency), id = uid('pb');
    await DB(c).batch([
      DB(c).prepare(`INSERT INTO payout_batches (id, currency, note, created_by, created_at) SELECT ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM payouts WHERE status = 'requested' AND batch_id IS NULL AND currency = ?)`)
        .bind(id, cur, text(b.note, 'note', { max: 300 }) ?? null, a.id, t, cur),
      DB(c).prepare(`UPDATE payouts SET batch_id = ? WHERE status = 'requested' AND batch_id IS NULL AND currency = ? AND EXISTS (SELECT 1 FROM payout_batches WHERE id = ?)`).bind(id, cur, id)]);
    const r = await DB(c).prepare(`${BATCH_SQL} WHERE b.id = ?`).bind(id).first();
    if (!r) no(409, `no ${cur} withdrawals are waiting`, 'empty');
    return c.json({ batch: batchOut(r) }, 201);
  });
  app.get('/api/admin/squad/payout-batches/:id', async (c) => {
    needAdmin(c);
    const r = await DB(c).prepare(`${BATCH_SQL} WHERE b.id = ?`).bind(c.req.param('id')).first();
    if (!r) no(404, 'no such batch', 'not_found');
    const items = (await DB(c).prepare(`SELECT p.*, u.email, COALESCE(u.display_name, u.email) who FROM payouts p JOIN users u ON u.id = p.user_id WHERE p.batch_id = ? ORDER BY p.created_at`).bind(r.id).all()).results;
    const rows = items.map((p) => ({ id: p.id, who: p.who, email: p.email, currency: p.currency, amount_cents: p.amount_cents, method: p.method, details: p.details, status: p.status, created_at: p.created_at }));
    if (c.req.query('format') === 'csv') {
      const q = (v) => `"${String(v ?? '').replace(/"/g, '""').replace(/[\r\n]+/g, ' ')}"`;
      const csv = ['payout_id,name,email,currency,amount,method,details,status', ...rows.map((p) => [p.id, p.who, p.email, p.currency, (p.amount_cents / 100).toFixed(2), p.method, p.details, p.status].map(q).join(','))].join('\n');
      return new Response(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="payouts-${r.currency}-${r.id}.csv"` } });
    }
    return c.json({ batch: batchOut(r), payouts: rows });
  });
  // everything still waiting in the batch is marked paid; a withdrawal can be cancelled first (its money goes back) with the single-payout route
  app.post('/api/admin/squad/payout-batches/:id/paid', async (c) => {
    const a = needAdmin(c), b = await body(c), t = now(), id = c.req.param('id');
    const r = await DB(c).prepare(`SELECT * FROM payout_batches WHERE id = ? AND status = 'open'`).bind(id).first();
    if (!r) no(404, 'no such open batch', 'not_found');
    const note = text(b.note, 'note', { max: 500 }) ?? null;
    await DB(c).batch([
      DB(c).prepare(`UPDATE payouts SET status = 'paid', decided_by = ?, decided_at = ?, note = COALESCE(?, note) WHERE batch_id = ? AND status = 'requested'`).bind(a.id, t, note, id),
      DB(c).prepare(`UPDATE payout_batches SET status = 'paid', paid_by = ?, paid_at = ?, note = COALESCE(?, note) WHERE id = ? AND status = 'open'`).bind(a.id, t, note, id)]);
    const done = batchOut(await DB(c).prepare(`${BATCH_SQL} WHERE b.id = ?`).bind(id).first());
    track(c, a.id, 'payout batch paid', { batch_id: id, currency: done.currency, count: done.count, amount: done.total_cents / 100 });
    return c.json({ batch: done });
  });
  // take one withdrawal out of an open batch (it waits for the next one)
  app.post('/api/admin/squad/payout-batches/:id/remove/:payout', async (c) => {
    needAdmin(c);
    const r = await DB(c).prepare(`UPDATE payouts SET batch_id = NULL WHERE id = ? AND batch_id = ? AND status = 'requested' AND EXISTS (SELECT 1 FROM payout_batches WHERE id = ? AND status = 'open')`)
      .bind(c.req.param('payout'), c.req.param('id'), c.req.param('id')).run();
    if (!r.meta?.changes) no(404, 'that withdrawal is not waiting in this batch', 'not_found');
    return c.json({ ok: true });
  });

  app.get('/api/squad/wallet', async (c) => {
    const u = needUser(c);
    const all = (sql) => DB(c).prepare(sql).bind(u.id).all().then((r) => r.results);
    const [bal, entries, held, incoming, topups, payouts] = await Promise.all([balanceOf(c, u.id),
      all('SELECT * FROM wallet_entries WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 50'),
      all(`SELECT h.*, o.title offer_title, COALESCE(us.display_name, us.email) other_name FROM holds h JOIN relationships r ON r.id = h.relationship_id JOIN offers o ON o.id = r.offer_id JOIN users us ON us.id = h.marketer_user_id WHERE h.seller_user_id = ? AND h.status = 'held' ORDER BY h.created_at DESC`),
      all(`SELECT h.*, o.title offer_title, COALESCE(co.name, p.name) other_name FROM holds h JOIN relationships r ON r.id = h.relationship_id JOIN offers o ON o.id = r.offer_id JOIN products p ON p.id = o.product_id LEFT JOIN companies co ON co.id = p.company_id WHERE h.marketer_user_id = ? AND h.status = 'held' ORDER BY h.created_at DESC`),
      all(`SELECT * FROM topups WHERE user_id = ? AND status = 'pending' ORDER BY created_at DESC`),
      all(`SELECT * FROM payouts WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`)]);
    const sum = (rows) => rows.reduce((o, r) => ({ ...o, [r.currency]: (o[r.currency] || 0) + r.amount_cents }), {});
    return c.json({ balance: bal, held: sum(held), incoming: sum(incoming), entries: entries.map(entryOut), holds: held.map(holdOut), incoming_holds: incoming.map(holdOut),
      topups: topups.map((r) => ({ id: r.id, currency: r.currency, amount_cents: r.amount_cents, reference: r.reference, status: r.status, created_at: r.created_at })),
      payouts: payouts.map((r) => ({ id: r.id, currency: r.currency, amount_cents: r.amount_cents, method: r.method, status: r.status, created_at: r.created_at })) });
  });

  // put money in: until a payment provider is connected, this records the request and an admin credits it when the money lands
  app.post('/api/squad/wallet/topups', async (c) => {
    const u = needUser(c), b = await body(c), t = now();
    const amount = intIn(b.amount_cents, 'amount', 100, 1e10, true), cur = walletCur(b.currency);
    const pending = (await DB(c).prepare(`SELECT COUNT(*) n FROM topups WHERE user_id = ? AND status = 'pending' AND (provider IS NULL OR created_at > ?)`).bind(u.id, t - 3600_000).first()).n;
    if (pending >= 5) no(409, 'you have 5 top-ups waiting already', 'limit');
    const id = uid('tp'), ref = 'GS-' + String(crypto.getRandomValues(new Uint32Array(1))[0] % 90000000 + 10000000);
    const pv = b.method === 'bank' ? null : provider(c.env);
    if (pv && !TOPUP_CURRENCIES.includes(cur)) no(400, `card top-ups are in ${TOPUP_CURRENCIES.join(' or ')}`, 'invalid');
    await DB(c).prepare('INSERT INTO topups (id, user_id, currency, amount_cents, reference, created_at, provider) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, u.id, cur, amount, ref, t, pv ? (c.env.PAYMENTS_MODE || 'bachs') : null).run();
    let checkout_url = null;
    if (pv) {
      const origin = c.env.APP_URL ? new URL(c.env.APP_URL).origin : new URL(c.req.url).origin;
      try {
        const co = await pv.checkout(c.env, { id, amount_cents: amount, currency: cur, email: u.email, title: 'Gorilla Squad wallet top-up', success_url: `${origin}/app/#wallet/paid-${id}`, cancel_url: `${origin}/app/#wallet/cancelled-${id}` });
        checkout_url = co.url;
        await DB(c).prepare('UPDATE topups SET provider_ref = ?, checkout_url = ? WHERE id = ?').bind(co.ref, co.url, id).run();
      } catch (e) {
        await DB(c).prepare(`UPDATE topups SET status = 'cancelled', decided_at = ? WHERE id = ?`).bind(now(), id).run();
        no(e.status || 502, e.message || 'checkout could not start', e.code || 'provider_error');
      }
    }
    track(c, u.id, 'top-up started', { topup_id: id, currency: cur, amount: amount / 100, method: pv ? 'checkout' : 'bank transfer' });
    return c.json({ topup: { id, currency: cur, amount_cents: amount, reference: ref, status: 'pending', provider: pv ? 'bachs' : null, created_at: t }, checkout_url }, 201);
  });
  app.post('/api/squad/wallet/topups/:id/cancel', async (c) => {
    const u = needUser(c);
    const r = await DB(c).prepare(`UPDATE topups SET status = 'cancelled', decided_by = ?, decided_at = ? WHERE id = ? AND user_id = ? AND status = 'pending'`).bind(u.id, now(), c.req.param('id'), u.id).run();
    if (!r.meta?.changes) no(404, 'no such pending top-up', 'not_found');
    return c.json({ ok: true });
  });

  // take money out: the amount leaves the wallet now, and comes back if the payout is cancelled
  app.post('/api/squad/wallet/payouts', async (c) => {
    const u = needUser(c), b = await body(c), t = now();
    const amount = intIn(b.amount_cents, 'amount', 100, 1e10, true), cur = walletCur(b.currency);
    const method = ['bank', 'mobile_money', 'crypto'].includes(b.method) ? b.method : no(400, 'method is bank, mobile_money or crypto', 'invalid');
    const details = text(b.details, 'details', { min: 5, max: 500, required: true });
    const id = uid('po'), eid = uid('we');
    await DB(c).batch([
      DB(c).prepare(`INSERT INTO wallet_entries (id, user_id, currency, amount_cents, kind, ref_id, note, created_by, created_at)
        SELECT ?, ?, ?, ?, 'payout', ?, 'Withdrawal', ?, ? WHERE (SELECT COALESCE(SUM(amount_cents), 0) FROM wallet_entries WHERE user_id = ? AND currency = ?) >= ?`).bind(eid, u.id, cur, -amount, id, u.id, t, u.id, cur, amount),
      DB(c).prepare(`INSERT INTO payouts (id, user_id, currency, amount_cents, method, details, created_at) SELECT ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM wallet_entries WHERE id = ?)`).bind(id, u.id, cur, amount, method, details, t, eid),
    ]);
    if (!(await DB(c).prepare('SELECT 1 FROM payouts WHERE id = ?').bind(id).first())) no(402, 'your wallet does not have that much', 'insufficient_funds');
    track(c, u.id, 'withdrawal requested', { payout_id: id, currency: cur, amount: amount / 100, method });
    return c.json({ payout: { id, currency: cur, amount_cents: amount, method, status: 'requested', created_at: t } }, 201);
  });

  // ---------- admin: credit top-ups, finish or cancel jobs, pay out ----------
  app.get('/api/admin/squad/money', async (c) => {
    needAdmin(c);
    const all = (sql) => DB(c).prepare(sql).all().then((r) => r.results);
    const [topups, holds, payouts] = await Promise.all([
      all(`SELECT t.*, COALESCE(u.display_name, u.email) who FROM topups t JOIN users u ON u.id = t.user_id WHERE t.status = 'pending' ORDER BY t.created_at`),
      all(`SELECT h.*, o.title offer_title, COALESCE(m.display_name, m.email) other_name, COALESCE(s.display_name, s.email) seller_name FROM holds h JOIN relationships r ON r.id = h.relationship_id JOIN offers o ON o.id = r.offer_id
        JOIN users m ON m.id = h.marketer_user_id JOIN users s ON s.id = h.seller_user_id WHERE h.status = 'held' ORDER BY h.created_at`),
      all(`SELECT p.*, COALESCE(u.display_name, u.email) who FROM payouts p JOIN users u ON u.id = p.user_id WHERE p.status = 'requested' ORDER BY p.created_at`)]);
    const checks = await all(`SELECT so.id, so.platform, so.handle, so.url, so.followers, so.verify_code, so.verify_requested_at, COALESCE(u.display_name, u.email) who FROM socials so JOIN marketers m ON m.id = so.marketer_id JOIN users u ON u.id = m.user_id
      WHERE so.verify_requested_at IS NOT NULL AND so.is_verified = 0 AND so.is_deleted = 0 ORDER BY so.verify_requested_at`);
    return c.json({ checks, topups: topups.map((r) => ({ id: r.id, who: r.who, currency: r.currency, amount_cents: r.amount_cents, reference: r.reference, created_at: r.created_at })),
      holds: holds.map((r) => ({ ...holdOut(r), seller: r.seller_name })),
      payouts: payouts.map((r) => ({ id: r.id, who: r.who, currency: r.currency, amount_cents: r.amount_cents, method: r.method, details: r.details, created_at: r.created_at })) });
  });
  app.post('/api/admin/squad/topups/:id/:action', async (c) => {
    const a = needAdmin(c), t = now(), act = c.req.param('action');
    if (!['credit', 'cancel'].includes(act)) no(404, 'not found', 'not_found');
    const tp = await DB(c).prepare(`SELECT * FROM topups WHERE id = ? AND status = 'pending'`).bind(c.req.param('id')).first();
    if (!tp) no(404, 'no such pending top-up', 'not_found');
    if (act === 'credit') await creditTopup(c, tp, a.id);
    else await DB(c).prepare(`UPDATE topups SET status = 'cancelled', decided_by = ?, decided_at = ? WHERE id = ? AND status = 'pending'`).bind(a.id, t, tp.id).run();
    return c.json({ ok: true });
  });
  // job done: the held budget goes to the marketer. Cancelled: budget and fee go back to the seller.
  app.post('/api/admin/squad/holds/:id/:action', async (c) => {
    const a = needAdmin(c), b = await body(c), t = now(), act = c.req.param('action');
    if (!['release', 'refund'].includes(act)) no(404, 'not found', 'not_found');
    const h = await DB(c).prepare(`SELECT * FROM holds WHERE id = ? AND status = 'held'`).bind(c.req.param('id')).first();
    if (!h) no(404, 'no such held job', 'not_found');
    const note = text(b.note, 'note', { max: 500 });
    const q = [DB(c).prepare(`UPDATE holds SET status = ?, decided_by = ?, decided_at = ?, note = ? WHERE id = ? AND status = 'held'`).bind(act === 'release' ? 'released' : 'refunded', a.id, t, note ?? null, h.id)];
    if (act === 'release') q.push(entry(c, h.marketer_user_id, h.currency, h.amount_cents, 'earning', h.id, 'Job done', a.id, t));
    else q.push(entry(c, h.seller_user_id, h.currency, h.amount_cents + h.fee_cents, 'refund', h.id, 'Job cancelled', a.id, t));
    await DB(c).batch(q);
    return c.json({ hold: holdOut(await DB(c).prepare('SELECT * FROM holds WHERE id = ?').bind(h.id).first()) });
  });
  app.post('/api/admin/squad/payouts/:id/:action', async (c) => {
    const a = needAdmin(c), b = await body(c), t = now(), act = c.req.param('action');
    if (!['paid', 'cancel'].includes(act)) no(404, 'not found', 'not_found');
    const po = await DB(c).prepare(`SELECT * FROM payouts WHERE id = ? AND status = 'requested'`).bind(c.req.param('id')).first();
    if (!po) no(404, 'no such payout request', 'not_found');
    const q = [DB(c).prepare(`UPDATE payouts SET status = ?, decided_by = ?, decided_at = ?, note = ? WHERE id = ? AND status = 'requested'`).bind(act === 'paid' ? 'paid' : 'cancelled', a.id, t, text(b.note, 'note', { max: 500 }) ?? null, po.id)];
    if (act === 'cancel') q.push(entry(c, po.user_id, po.currency, po.amount_cents, 'payout_return', po.id, 'Withdrawal cancelled', a.id, t));
    await DB(c).batch(q);
    return c.json({ ok: true });
  });

  // ======================================================================================================
  // admin console: overview, searchable tables, one user in full, roles and wallet adjustments
  // ======================================================================================================
  app.get('/api/admin/squad/overview', async (c) => {
    needAdmin(c);
    const one = (sql) => DB(c).prepare(sql).first();
    const [users, sellers, creators, offers, apps, deals, held, wallets, topups, payouts, checks, admins] = await Promise.all([
      one('SELECT COUNT(*) n, SUM(is_blocked) blocked, SUM(created_at > (unixepoch() - 7 * 86400) * 1000) week FROM users WHERE is_deleted = 0'),
      one('SELECT COUNT(*) n FROM sellers WHERE is_deleted = 0'), one('SELECT COUNT(*) n, SUM(is_verified) verified FROM marketers WHERE is_deleted = 0'),
      one(`SELECT COUNT(*) n, SUM(status = 'open') open FROM offers WHERE is_deleted = 0`), one(`SELECT COUNT(*) n FROM interests WHERE status = 'pending'`),
      one(`SELECT COUNT(*) n, SUM(status = 'active') active FROM relationships`), one(`SELECT COUNT(*) n, COALESCE(SUM(amount_cents), 0) cents FROM holds WHERE status = 'held'`),
      one('SELECT COALESCE(SUM(amount_cents), 0) cents FROM wallet_entries'), one(`SELECT COUNT(*) n, COALESCE(SUM(amount_cents), 0) cents FROM topups WHERE status = 'pending'`),
      one(`SELECT COUNT(*) n, COALESCE(SUM(amount_cents), 0) cents FROM payouts WHERE status = 'requested'`),
      one('SELECT COUNT(*) n FROM socials WHERE verify_requested_at IS NOT NULL AND is_verified = 0 AND is_deleted = 0'), one(`SELECT COUNT(*) n FROM users WHERE role = 'admin'`)]);
    return c.json({ users, sellers, creators, offers, applications: apps, deals, held, in_wallets: wallets.cents, topups, payouts, checks, admins });
  });

  // searchable tables. ?q= &status= &before= &limit=
  const TABLES = {
    users: { from: `users u LEFT JOIN sellers s ON s.user_id = u.id AND s.is_deleted = 0 LEFT JOIN marketers m ON m.user_id = u.id AND m.is_deleted = 0`,
      cols: `u.id, u.email, u.display_name, u.role, u.is_blocked, u.is_deleted, u.is_verified, u.created_at, s.id seller_id, m.id marketer_id, m.country,
        (SELECT COALESCE(SUM(amount_cents), 0) FROM wallet_entries w WHERE w.user_id = u.id) balance_cents`,
      search: ['u.email', 'u.display_name', 'u.id'], at: 'u.created_at',
      status: { admin: `u.role = 'admin'`, blocked: 'u.is_blocked = 1', deleted: 'u.is_deleted = 1', sellers: 's.id IS NOT NULL', creators: 'm.id IS NOT NULL' } },
    offers: { from: `offers o JOIN products p ON p.id = o.product_id JOIN sellers s ON s.id = p.seller_id JOIN users u ON u.id = s.user_id JOIN offer_types t ON t.id = o.offer_type_id`,
      cols: `o.id, o.title, o.status, o.is_blocked, o.is_deleted, o.job_budget_cents, o.currency, o.created_at, t.name type, p.name product, u.email seller, u.id seller_user_id,
        (SELECT COUNT(*) FROM interests i WHERE i.offer_id = o.id AND i.status = 'pending') pending, (SELECT COUNT(*) FROM relationships r WHERE r.offer_id = o.id) deals`,
      search: ['o.title', 'p.name', 'u.email', 'o.id'], at: 'o.created_at',
      status: { open: `o.status = 'open' AND o.is_blocked = 0 AND o.is_deleted = 0`, paused: `o.status = 'paused'`, closed: `o.status = 'closed'`, blocked: 'o.is_blocked = 1', deleted: 'o.is_deleted = 1' } },
    socials: { from: `socials so JOIN marketers m ON m.id = so.marketer_id JOIN users u ON u.id = m.user_id`,
      cols: `so.id, so.platform, so.handle, so.url, so.followers, so.verified_followers, so.is_verified, so.is_blocked, so.is_deleted, so.verify_code, so.verify_requested_at, so.created_at, u.email owner, u.id owner_user_id`,
      search: ['so.handle', 'u.email'], at: 'so.created_at',
      status: { waiting: 'so.verify_requested_at IS NOT NULL AND so.is_verified = 0', verified: 'so.is_verified = 1', unverified: 'so.is_verified = 0', blocked: 'so.is_blocked = 1' } },
    deals: { from: `relationships r JOIN offers o ON o.id = r.offer_id JOIN products p ON p.id = o.product_id JOIN sellers s ON s.id = p.seller_id JOIN users su ON su.id = s.user_id
        JOIN marketers m ON m.id = r.marketer_id JOIN users mu ON mu.id = m.user_id LEFT JOIN holds h ON h.relationship_id = r.id`,
      cols: `r.id, r.status, r.created_at, o.title offer, su.email seller, mu.email creator, h.id hold_id, h.status hold_status, h.amount_cents hold_cents, h.currency`,
      search: ['o.title', 'su.email', 'mu.email', 'r.id'], at: 'r.created_at',
      status: { active: `r.status = 'active'`, ended: `r.status = 'ended'`, held: `h.status = 'held'` } },
    transactions: { from: `wallet_entries w JOIN users u ON u.id = w.user_id`,
      cols: `w.id, w.kind, w.amount_cents, w.currency, w.note, w.ref_id, w.created_at, u.email, u.id user_id`,
      search: ['u.email', 'w.note', 'w.ref_id'], at: 'w.created_at',
      status: { topup: `w.kind = 'topup'`, hold: `w.kind IN ('hold', 'fee')`, earning: `w.kind = 'earning'`, payout: `w.kind IN ('payout', 'payout_return')`, refund: `w.kind = 'refund'`, adjust: `w.kind = 'adjust'` } },
  };
  // tracking: every link, click, sale, timed check and connected store
  Object.assign(TABLES, {
    links: { from: `track_links l JOIN offers o ON o.id = l.offer_id JOIN marketers m ON m.id = l.marketer_id JOIN users mu ON mu.id = m.user_id
        JOIN products p ON p.id = o.product_id JOIN sellers s ON s.id = p.seller_id JOIN users su ON su.id = s.user_id`,
      cols: `l.id, l.code, l.relationship_id, l.destination, l.is_blocked, l.is_deleted, l.created_at, o.title offer, mu.email creator, su.email seller,
        (SELECT COUNT(*) FROM track_clicks k WHERE k.link_id = l.id) clicks, (SELECT COUNT(*) FROM track_clicks k WHERE k.link_id = l.id AND k.is_unique = 1 AND k.is_bot = 0) real_clicks,
        (SELECT COUNT(*) FROM track_clicks k WHERE k.link_id = l.id AND k.is_bot = 1) bots, (SELECT COALESCE(SUM(orders), 0) FROM track_sales x WHERE x.link_id = l.id AND x.is_refunded = 0) sales`,
      search: ['l.code', 'o.title', 'mu.email', 'su.email'], at: 'l.created_at',
      status: { blocked: 'l.is_blocked = 1', busy: 'EXISTS (SELECT 1 FROM track_clicks k WHERE k.link_id = l.id)' } },
    clicks: { from: `track_clicks k JOIN track_links l ON l.id = k.link_id JOIN offers o ON o.id = l.offer_id JOIN marketers m ON m.id = l.marketer_id JOIN users mu ON mu.id = m.user_id`,
      cols: `k.id, k.created_at, k.country, k.referer_host, k.is_unique, k.is_bot, k.settled_delivery_id, substr(k.ip_hash, 1, 10) visitor, l.code, o.title offer, mu.email creator`,
      search: ['l.code', 'o.title', 'mu.email', 'k.country', 'k.referer_host'], at: 'k.created_at',
      status: { counted: 'k.is_unique = 1 AND k.is_bot = 0', repeat: 'k.is_unique = 0 AND k.is_bot = 0', bots: 'k.is_bot = 1', paid: 'k.settled_delivery_id IS NOT NULL' } },
    sales: { from: `track_sales x LEFT JOIN track_links l ON l.id = x.link_id LEFT JOIN offers o ON o.id = l.offer_id LEFT JOIN marketers m ON m.id = l.marketer_id LEFT JOIN users mu ON mu.id = m.user_id`,
      cols: `x.id, x.source, x.external_id, x.product_name, x.orders, x.amount_cents, x.currency, x.is_refunded, x.is_flagged, x.flag_reason, x.settled_delivery_id, x.created_at, l.code, o.title offer, mu.email creator`,
      search: ['x.external_id', 'x.product_name', 'l.code', 'o.title', 'mu.email'], at: 'x.created_at',
      status: { gumroad: `x.source = 'gumroad'`, amazon: `x.source = 'amazon'`, waiting: 'x.settled_delivery_id IS NULL AND x.is_refunded = 0 AND x.is_flagged = 0', paid: 'x.settled_delivery_id IS NOT NULL', refunded: 'x.is_refunded = 1', flagged: 'x.is_flagged = 1', unmatched: 'x.link_id IS NULL' } },
    checks: { from: `deliveries d JOIN delivery_types dt ON dt.id = d.delivery_type_id JOIN relationships r ON r.id = d.relationship_id JOIN offers o ON o.id = r.offer_id
        JOIN marketers m ON m.id = r.marketer_id JOIN users mu ON mu.id = m.user_id LEFT JOIN socials so ON so.id = d.social_id`,
      cols: `d.id, d.status, d.proof_url, d.note, d.media_id, d.check_due_at, d.auto_amount_cents, d.amount_cents, d.is_tracked, d.verification_note, d.created_at, dt.name kind, so.platform, so.handle, o.title offer, o.currency, mu.email creator, r.id relationship_id`,
      search: ['o.title', 'mu.email', 'so.handle', 'd.proof_url'], at: 'd.created_at',
      status: { timed: `d.status = 'submitted' AND d.check_due_at IS NOT NULL`, waiting: `d.status = 'submitted' AND d.check_due_at IS NULL`, auto: `d.verification_note LIKE 'Paid automatically%'`,
        tracked: 'd.is_tracked = 1', rejected: `d.status = 'rejected'` } },
    sources: { from: `track_sources ts JOIN users u ON u.id = ts.seller_user_id`,
      cols: `ts.id, ts.kind, ts.last_event_at, ts.created_at, u.email seller, (SELECT COUNT(*) FROM track_sales x WHERE x.source_id = ts.id) sales`,
      search: ['u.email', 'ts.kind'], at: 'ts.created_at', status: { gumroad: `ts.kind = 'gumroad'`, amazon: `ts.kind = 'amazon'` } },
  });
  app.get('/api/admin/squad/table/:name', async (c) => {
    needAdmin(c);
    const T = TABLES[c.req.param('name')];
    if (!T) no(404, 'unknown table', 'not_found');
    const { limit, before } = page(c);
    const q = (c.req.query('q') || '').trim().slice(0, 80), st = c.req.query('status');
    const where = [], args = [];
    if (q) { where.push('(' + T.search.map((f) => `${f} LIKE ?`).join(' OR ') + ')'); args.push(...T.search.map(() => `%${q}%`)); }
    if (st) { if (!T.status[st]) no(400, 'unknown status', 'invalid'); where.push(T.status[st]); }
    if (before) { where.push(`${T.at} < ?`); args.push(before); }
    const rows = (await DB(c).prepare(`SELECT ${T.cols} FROM ${T.from} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${T.at} DESC LIMIT ?`).bind(...args, limit).all()).results;
    return c.json({ rows, next: rows.length === limit ? rows[rows.length - 1].created_at : null });
  });

  // one person, everything about them
  app.get('/api/admin/squad/users/:id', async (c) => {
    needAdmin(c);
    const id = c.req.param('id'), all = (sql) => DB(c).prepare(sql).bind(id).all().then((r) => r.results);
    const u = await DB(c).prepare('SELECT * FROM users WHERE id = ?').bind(id).first();
    if (!u) no(404, 'no such user', 'not_found');
    const [seller, marketer, companies, socials, offers, deals, entries, bal] = await Promise.all([
      DB(c).prepare('SELECT * FROM sellers WHERE user_id = ?').bind(id).first(), DB(c).prepare('SELECT * FROM marketers WHERE user_id = ?').bind(id).first(),
      all('SELECT co.* FROM company_members cm JOIN companies co ON co.id = cm.company_id WHERE cm.user_id = ?'),
      all('SELECT so.* FROM socials so JOIN marketers m ON m.id = so.marketer_id WHERE m.user_id = ? ORDER BY so.created_at'),
      all(`SELECT o.id, o.title, o.status, o.is_blocked, o.is_deleted, o.created_at FROM offers o JOIN products p ON p.id = o.product_id JOIN sellers s ON s.id = p.seller_id WHERE s.user_id = ? ORDER BY o.created_at DESC LIMIT 50`),
      all(`SELECT r.id, r.status, r.created_at, o.title offer FROM relationships r JOIN offers o ON o.id = r.offer_id JOIN products p ON p.id = o.product_id JOIN sellers s ON s.id = p.seller_id JOIN marketers m ON m.id = r.marketer_id
        WHERE s.user_id = ?1 OR m.user_id = ?1 ORDER BY r.created_at DESC LIMIT 50`),
      all('SELECT * FROM wallet_entries WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 100'), balanceOf(c, id)]);
    return c.json({ user: { ...userOut(u), created_at: u.created_at }, seller: sellerOut(seller), marketer: marketerOut(marketer), companies: companies.map(companyOut), socials: socials.map((r) => ({ ...socialOut(r), verify_code: r.verify_code })),
      offers, deals, balance: bal, entries: entries.map(entryOut), listing_free_left: await creditsOf(c, id) });
  });

  app.post('/api/admin/squad/users/:id/role', async (c) => {
    const a = needAdmin(c), b = await body(c), id = c.req.param('id');
    if (!['user', 'admin'].includes(b.role)) no(400, 'role is user or admin', 'invalid');
    if (id === a.id && b.role !== 'admin') no(409, 'you cannot remove your own admin role', 'self');
    const r = await DB(c).prepare('UPDATE users SET role = ?, updated_at = ? WHERE id = ?').bind(b.role, now(), id).run();
    if (!r.meta?.changes) no(404, 'no such user', 'not_found');
    return c.json({ ok: true, role: b.role });
  });

  // a correction to someone's wallet: always a new entry with a reason, never an edit. Cannot take a wallet below zero.
  app.post('/api/admin/squad/users/:id/adjust', async (c) => {
    const a = needAdmin(c), b = await body(c), id = c.req.param('id'), t = now();
    const amount = Number(b.amount_cents);
    if (!Number.isInteger(amount) || amount === 0 || Math.abs(amount) > 1e10) no(400, 'amount_cents is a whole number of cents, not zero', 'invalid');
    const cur = walletCur(b.currency), note = text(b.note, 'reason', { min: 3, max: 300, required: true }), eid = uid('we');
    if (!(await DB(c).prepare('SELECT 1 FROM users WHERE id = ?').bind(id).first())) no(404, 'no such user', 'not_found');
    await DB(c).prepare(`INSERT INTO wallet_entries (id, user_id, currency, amount_cents, kind, ref_id, note, created_by, created_at)
      SELECT ?, ?, ?, ?, 'adjust', NULL, ?, ?, ? WHERE (SELECT COALESCE(SUM(amount_cents), 0) FROM wallet_entries WHERE user_id = ? AND currency = ?) + ? >= 0`)
      .bind(eid, id, cur, amount, note, a.id, t, id, cur, amount).run();
    if (!(await DB(c).prepare('SELECT 1 FROM wallet_entries WHERE id = ?').bind(eid).first())) no(409, 'that would take the wallet below zero', 'insufficient_funds');
    return c.json({ balance: await balanceOf(c, id) });
  });

  app.post('/api/admin/squad/:kind/:id', async (c) => {
    const a = needAdmin(c), b = await body(c), t = now();
    const spec = ADMIN[c.req.param('kind')];
    if (!spec) no(404, 'unknown kind', 'not_found');
    const id = c.req.param('id'), action = b.action;
    if (!spec.actions.includes(action)) no(400, `actions here: ${spec.actions.join(', ')}`, 'invalid');
    const row = await DB(c).prepare(`SELECT * FROM ${spec.table} WHERE id = ?`).bind(id).first();
    if (!row) no(404, 'not found', 'not_found');
    if (spec.table === 'users' && id === a.id && ['block', 'delete'].includes(action)) no(409, 'you cannot block or delete yourself', 'self');
    const note = text(b.note || b.reason, 'note', { max: 1000 });
    const hasVerifiedBy = ['sellers', 'marketers', 'socials', 'deliveries'].includes(spec.table);
    const sets = {
      verify: spec.table === 'deliveries' ? { status: 'verified', is_verified: 1, verified_by: a.id, verified_at: t, verification_note: note }
        : { is_verified: 1, ...(hasVerifiedBy ? { verified_by: a.id, verified_at: t } : {}), ...(spec.table === 'users' ? { verified_at: t } : {}), ...(spec.table === 'socials' ? { verification_note: note, verified_followers: row.followers, verify_requested_at: null } : {}) },
      unverify: { is_verified: 0, ...(spec.table === 'socials' ? { verified_followers: null, verify_requested_at: null } : {}) },
      reject: { status: 'rejected', is_verified: 0, verified_by: a.id, verified_at: t, verification_note: note },
      block: { is_blocked: 1 }, unblock: { is_blocked: 0 },
      delete: { is_deleted: 1, ...(['users', 'companies'].includes(spec.table) ? { deleted_at: t } : {}) },
      restore: { is_deleted: 0, ...(['users', 'companies'].includes(spec.table) ? { deleted_at: null } : {}) },
      flag: { is_flagged: 1, flag_reason: note, flagged_by: a.id }, unflag: { is_flagged: 0, flag_reason: null, flagged_by: null },
      approve: { is_approved: 1, approved_by: a.id }, unapprove: { is_approved: 0, approved_by: null },
    }[action];
    const keys = Object.keys(sets);
    const q = [DB(c).prepare(`UPDATE ${spec.table} SET ${keys.map((k) => k + ' = ?').join(', ')}, updated_at = ? WHERE id = ?`).bind(...keys.map((k) => sets[k]), t, id)];
    // blocking or deleting someone stops their live work
    if (['block', 'delete'].includes(action)) {
      if (spec.table === 'users') q.push(DB(c).prepare('DELETE FROM sessions WHERE user_id = ?').bind(id));
      const mk = spec.table === 'marketers' ? id : spec.table === 'users' ? (await marketerOf(c, id))?.id : null;
      if (mk) q.push(DB(c).prepare(`UPDATE interests SET status = 'withdrawn', updated_at = ? WHERE marketer_id = ? AND status = 'pending'`).bind(t, mk),
        DB(c).prepare(`UPDATE relationships SET status = 'paused', updated_at = ? WHERE marketer_id = ? AND status = 'active'`).bind(t, mk));
      const offerIds = spec.table === 'offers' ? `SELECT ?` : spec.table === 'products' ? `SELECT id FROM offers WHERE product_id = ?` : null;
      if (offerIds) q.push(DB(c).prepare(`UPDATE interests SET status = 'denied', decision_note = 'offer removed by an admin', decided_by = ?, decided_at = ?, updated_at = ? WHERE status = 'pending' AND offer_id IN (${offerIds})`).bind(a.id, t, t, id),
        DB(c).prepare(`UPDATE relationships SET status = 'paused', updated_at = ? WHERE status = 'active' AND offer_id IN (${offerIds})`).bind(t, id));
    }
    // a flagged product's open offers are paused until it is reviewed
    if (action === 'flag') q.push(DB(c).prepare(`UPDATE offers SET status = 'paused', updated_at = ? WHERE product_id = ? AND status = 'open'`).bind(t, id));
    await DB(c).batch(q);
    return c.json({ ok: true, row: await DB(c).prepare(`SELECT * FROM ${spec.table} WHERE id = ?`).bind(id).first() });
  });

  // the platform records money it has received for an offer (by hand until payments are connected); the offer can open once it is covered
  app.post('/api/admin/squad/offers/:id/fund', async (c) => {
    const a = needAdmin(c), b = await body(c), t = now();
    const o = await DB(c).prepare('SELECT * FROM offers WHERE id = ? AND is_deleted = 0').bind(c.req.param('id')).first();
    if (!o) no(404, 'no such offer', 'not_found');
    if (!o.budget_cents) no(409, 'this offer has no budget to fund', 'no_budget');
    if (o.funding_status === 'refunded') no(409, 'this offer was refunded', 'refunded');
    const amount = intIn(b.amount_cents, 'amount', 1, 1e10, true), due = financials(o).payment_due_cents, funded = o.funded_cents + amount;
    if (funded > due) no(409, `that is more than is due (${(due - o.funded_cents) / 100} ${o.currency} left)`, 'overpaid');
    await DB(c).prepare('UPDATE offers SET funded_cents = ?, funding_status = ?, funded_at = ?, funded_by = ?, updated_at = ? WHERE id = ?')
      .bind(funded, funded >= due ? 'funded' : 'unfunded', t, a.id, t, o.id).run();
    return c.json({ offer: offerOut({ ...(await DB(c).prepare('SELECT * FROM offers WHERE id = ?').bind(o.id).first()), spent_cents: await spentOn(c, o.id) }) });
  });

  // closing an offer frees whatever was not spent; the listing fee stays with the platform
  app.post('/api/admin/squad/offers/:id/refund', async (c) => {
    needAdmin(c);
    const t = now(), o = await DB(c).prepare('SELECT * FROM offers WHERE id = ? AND is_deleted = 0').bind(c.req.param('id')).first();
    if (!o) no(404, 'no such offer', 'not_found');
    if (o.status !== 'closed') no(409, 'close the offer first', 'not_closed');
    if (o.funding_status !== 'funded' && !(o.funded_cents > 0)) no(409, 'nothing was paid for this offer', 'not_funded');
    if (o.funding_status === 'refunded') no(409, 'already refunded', 'refunded');
    const spent = await spentOn(c, o.id), refund = Math.max(0, Math.min(o.funded_cents - financials(o).listing_fee_cents, o.budget_cents) - spent);
    await DB(c).prepare("UPDATE offers SET funding_status = 'refunded', refunded_cents = ?, updated_at = ? WHERE id = ?").bind(refund, t, o.id).run();
    return c.json({ refund_cents: refund, offer: offerOut({ ...(await DB(c).prepare('SELECT * FROM offers WHERE id = ?').bind(o.id).first()), spent_cents: spent }) });
  });

  // what needs a person: unverified marketers and accounts, flagged products, types to approve
  app.get('/api/admin/squad/queue', async (c) => {
    needAdmin(c);
    const all = async (sql) => (await DB(c).prepare(sql).all()).results;
    return c.json({
      marketers: (await all(`SELECT m.*, u.email, u.first_name, u.last_name, u.display_name FROM marketers m JOIN users u ON u.id = m.user_id WHERE m.is_verified = 0 AND m.is_deleted = 0 ORDER BY m.created_at LIMIT 200`))
        .map((r) => ({ ...marketerOut(r), user: { email: r.email, first_name: r.first_name, last_name: r.last_name, display_name: r.display_name } })),
      socials: (await all(`SELECT * FROM socials WHERE is_verified = 0 AND is_deleted = 0 ORDER BY created_at LIMIT 200`)).map(socialOut),
      products: (await all(`${productSql} WHERE p.is_flagged = 1 AND p.is_deleted = 0 ORDER BY p.updated_at LIMIT 200`)).map(productOut),
      offer_types: (await all(`SELECT * FROM offer_types WHERE is_approved = 0 AND is_deleted = 0 ORDER BY created_at`)).map(typeOut),
      delivery_types: (await all(`SELECT * FROM delivery_types WHERE is_approved = 0 AND is_deleted = 0 ORDER BY created_at`)).map(typeOut),
      counts: {
        users: (await DB(c).prepare('SELECT COUNT(*) n FROM users WHERE is_deleted = 0').first()).n,
        sellers: (await DB(c).prepare('SELECT COUNT(*) n FROM sellers WHERE is_deleted = 0').first()).n,
        marketers: (await DB(c).prepare('SELECT COUNT(*) n FROM marketers WHERE is_deleted = 0').first()).n,
        open_offers: (await DB(c).prepare(`SELECT COUNT(*) n FROM offers WHERE status = 'open' AND is_deleted = 0`).first()).n,
        active_relationships: (await DB(c).prepare(`SELECT COUNT(*) n FROM relationships WHERE status = 'active'`).first()).n,
        deliveries_to_check: (await DB(c).prepare(`SELECT COUNT(*) n FROM deliveries WHERE status = 'submitted' AND is_deleted = 0`).first()).n,
      },
    });
  });

  // list any kind for the admin screens: ?q=&flag=blocked|deleted|unverified
  app.get('/api/admin/squad/:kind', async (c) => {
    needAdmin(c);
    const spec = ADMIN[c.req.param('kind')];
    if (!spec) no(404, 'unknown kind', 'not_found');
    const { limit, before } = page(c);
    const flag = c.req.query('flag');
    const where = [], args = [];
    if (flag === 'blocked' && spec.table !== 'offer_types' && spec.table !== 'delivery_types' && spec.table !== 'deliveries') where.push('is_blocked = 1');
    else if (flag === 'deleted') where.push('is_deleted = 1');
    else if (flag === 'unverified' && !spec.table.endsWith('_types')) where.push('is_verified = 0');
    if (before) { where.push('created_at < ?'); args.push(before); }
    const rows = (await DB(c).prepare(`SELECT * FROM ${spec.table} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY created_at DESC LIMIT ?`).bind(...args, limit).all()).results;
    return c.json({ rows });
  });
}
