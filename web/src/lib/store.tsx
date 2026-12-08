// App state backed by the Worker API (/api/squad/*). Screens read S and call actions on `a`; they never fetch directly.
import { createContext, useContext, useMemo, useState, useCallback, useEffect, useRef, type ReactNode } from 'react';
import { api, qs, ApiError } from './api';
import { startAnalytics, identify, resetAnalytics, track } from './analytics';
import { kindOf, kindFromCategory, platName } from './data';
import { coverImage } from '../ui/Cover';
import type {
  ApiDelivery, ApiInterest, ApiMe, ApiOffer, ApiProduct, ApiRelationship, Company, Deal, Delivery, Interest, Media, Message, NewListingInput,
  NewProductInput, Offer, Product, ProfileForm, Role, SellerForm, Setup, Social, State, Tracking, TrackSource, Wallet,
} from './types';

/* ---------------- adapters: API shapes → what the screens use ---------------- */
const nameOf = (u?: { display_name?: string | null; first_name?: string | null; last_name?: string | null } | null) =>
  (u && (u.display_name || [u.first_name, u.last_name].filter(Boolean).join(' '))) || 'Member';
export function productA(p: ApiProduct, media: Media[] = []): Product {
  const images = media.filter((m) => m.kind === 'image').map((m) => m.url);
  const demo = media.find((m) => m.role === 'demo' || m.kind === 'video');
  // a product listed from elsewhere carries its own picture's address in its details
  const ext = typeof p.details?.image === 'string' && /^https:\/\//.test(p.details.image) ? p.details.image : null;
  const cover = p.cover || images[0] || ext;
  const kind = (p.details?.kind as string | undefined) || kindFromCategory(p.category);
  return { id: p.id, name: p.name, desc: p.description || '', url: p.url || null, category: p.category || 'other', kind, details: p.details || {}, art: kindOf(kind)[3],
    img: cover, images: images.length ? images : cover ? [cover] : [], gallery: [], video: demo ? 'Demo' : null, videoUrl: demo?.url || null,
    company: null, owner: false, hosted: !!p.hosted, priceCents: p.price_cents ?? null, cur: p.currency || 'USD', youtube: p.youtube_id || null };
}
export function offerA(o: ApiOffer): Offer {
  const f = o.financials || {}, r = o.requirements || {};
  const mi = o.my_interest;
  return {
    id: o.id, pid: o.product_id, cover: o.cover || null, files: o.attachments || [], job: o.job_budget_cents ?? null, max: o.max_relationships || null, title: o.title, desc: o.description || '', type: o.type?.slug || 'commission', terms: o.terms || {}, status: o.status,
    co: o.company?.name || o.product?.name || 'Seller', coV: !!(o.company?.is_verified || o.seller_verified),
    req: { min_followers: r.min_followers || 0, countries: r.countries || [], platforms: r.platforms || [], verified_only: !!r.verified_only, verified_socials: !!r.verified_socials, delivery_types: r.delivery_types || [] },
    fin: { cur: f.currency || 'USD', budget: f.budget_cents ?? null, cap: f.payout_cap_cents ?? null, funded: f.funding_status === 'funded', spent: f.spent_cents || 0, fee: f.listing_fee_cents || 0, due: f.payment_due_cents || 0, bps: f.platform_fee_bps ?? 0 },
    eligible: o.eligible, reasons: o.reasons || [], myInterest: mi && typeof mi === 'object' ? mi : mi ? { status: mi } : null,
    myRel: o.my_relationship || null, mine: !!o.is_owner, full: !!o.full, pending: o.pending_interests || 0, active: o.active_relationships || 0, created: o.created_at,
  };
}
const dealA = (r: ApiRelationship): Deal => ({
  id: r.id, offer: r.offer_id, offerTitle: r.offer?.title, productId: r.product?.id, productName: r.product?.name, type: r.type?.slug, status: r.status, side: r.side,
  terms: r.terms_snapshot?.terms || {}, since: new Date(r.created_at).toLocaleDateString([], { day: 'numeric', month: 'short' }), created: r.created_at, sellerName: r.seller?.company || nameOf(r.seller?.user), marketerName: nameOf(r.marketer?.user), marketerId: r.marketer?.id || r.marketer_id || null,
  marketerVerified: !!r.marketer?.is_verified, unread: r.counts?.unread || 0, deliveries: r.counts?.deliveries || 0, lastAt: r.last_message_at || r.updated_at,
  earned: r.earned_cents ?? null, currency: r.currency || null, cap: r.payout_cap_cents ?? null,
});
const delA = (d: ApiDelivery): Delivery => {
  const mediaKind = !d.media ? null : d.media_kind === 'proof' || d.media_kind === 'image' ? 'image' as const : 'video' as const;
  const what = d.type?.slug === 'video' || mediaKind === 'video' ? 'video' : d.type?.slug === 'group_share' ? 'share' : d.type?.slug === 'newsletter' ? 'newsletter' : 'post';
  const kind = d.social ? platName(d.social.platform) + ' ' + what : d.type?.name || 'Delivery';
  return { due: d.check_due_at ?? null, autoAmount: d.auto_amount_cents ?? null, tracked: !!d.is_tracked, id: d.id, kind: d.is_tracked ? 'Tracked by Gorilla Squad' : kind, slug: d.type?.slug, mediaKind, social: d.social ? { platform: d.social.platform, handle: d.social.handle } : null, proof: d.note || d.proof_url || '', url: d.proof_url, media: d.media,
    video: mediaKind === 'video' ? 'Video' : null, status: d.status === 'submitted' ? 'pending' : d.status, amount: d.amount_cents, at: d.created_at, note: d.verification_note };
};
const interestA = (i: ApiInterest, offerId?: string): Interest => ({ id: i.id, offer: offerId || i.offer_id, status: i.status, msg: i.message || '', at: i.created_at,
  who: i.marketer ? { name: nameOf(i.marketer.user), country: i.marketer.country, verified: !!i.marketer.is_verified, social: i.social } : null,
  offerTitle: i.offer?.title, relId: i.relationship_id || null });

/** a placement image: a made-up cover with the product's name, for "use a sample image" */
export const sampleImage = (kind: string, name = kindOf(kind)[1]) => coverImage(name, kind);

/* ---------------- provider ---------------- */
const init: State = { auth: 'loading', me: null, role: 'marketer', offers: {}, products: {}, feed: null, feedCat: 'all', myOfferIds: null, myProductIds: null,
  deals: null, msgs: {}, dels: {}, recv: null, sent: null, toast: null, signin: null, applyTo: null, setup: null };

type Ctx = { S: State; a: Actions };
const Ctx = createContext<Ctx | null>(null);
export const useStore = () => { const c = useContext(Ctx); if (!c) throw new Error('useStore outside StoreProvider'); return c; };

export function StoreProvider({ children }: { children: ReactNode }) {
  const [S, setS] = useState<State>(init);
  const ref = useRef(S); ref.current = S;
  const patch = useCallback((fn: (s: State) => void) => setS((s) => { const n = { ...s }; fn(n); return n; }), []);
  const toast = useCallback((m: string) => patch((s) => { s.toast = { m, k: Date.now() }; }), [patch]);
  useEffect(() => { if (!S.toast) return; const t = setTimeout(() => setS((s) => ({ ...s, toast: null })), 2600); return () => clearTimeout(t); }, [S.toast?.k]);

  const putOffers = (list: (Partial<Offer> & { id: string })[]) => patch((s) => { s.offers = { ...s.offers }; for (const o of list) s.offers[o.id] = { ...(s.offers[o.id] || {}), ...o } as Offer; });
  const putProducts = (list: (Partial<Product> & { id: string })[]) => patch((s) => { s.products = { ...s.products }; for (const p of list) s.products[p.id] = { ...(s.products[p.id] || {}), ...p } as Product; });

  // run an API call; on failure show the server's message, and ask to sign in when that is the problem
  const run = useCallback(async <T,>(fn: () => Promise<T>, { quiet }: { quiet?: boolean } = {}): Promise<T | null> => {
    try { return await fn(); }
    catch (err) {
      const e = err instanceof ApiError ? err : new ApiError(err instanceof Error ? err.message : 'Something went wrong. Try again.', 0);
      if (e.status === 401 || e.code === 'signin') { patch((s) => { s.signin = { why: 'Sign in to continue' }; }); return null; }
      if (e.code === 'no_marketer') { patch((s) => { s.setup = 'marketer'; }); return null; }
      if (e.code === 'no_seller') { patch((s) => { s.setup = 'seller'; }); return null; }
      if (!quiet) toast(e.message);
      return null;
    }
  }, [patch, toast]);

  const loadMe = useCallback(async () => {
    try {
      const me = await api<ApiMe>('/squad/me');
      patch((s) => { s.auth = 'in'; s.me = me; if (!s.roleSet) s.role = me.seller && !me.marketer ? 'seller' : 'marketer'; });
      identify({ id: me.user.id, email: me.user.email, name: me.user.display_name }, { is_seller: !!me.seller, is_creator: !!me.marketer, socials: me.socials?.length || 0, free_listings_left: me.listing?.free_left });
      return me;
    } catch { patch((s) => { s.auth = 'out'; s.me = null; }); return null; }
  }, [patch]);
  useEffect(() => { startAnalytics(); loadMe(); }, [loadMe]);

  const a = useMemo(() => buildActions({ S, ref, patch, toast, run, loadMe, putOffers, putProducts }), [S.me, S.role, S.auth, patch, toast, run, loadMe]);

  return <Ctx.Provider value={{ S, a }}>{children}</Ctx.Provider>;
}

type Run = <T>(fn: () => Promise<T>, o?: { quiet?: boolean }) => Promise<T | null>;
interface Deps {
  S: State; ref: { current: State }; patch: (fn: (s: State) => void) => void; toast: (m: string) => void; run: Run; loadMe: () => Promise<ApiMe | null>;
  putOffers: (list: (Partial<Offer> & { id: string })[]) => void; putProducts: (list: (Partial<Product> & { id: string })[]) => void;
}
function buildActions({ S, ref, patch, toast, run, loadMe, putOffers, putProducts }: Deps) {
  const me = S.me, seller = S.role === 'seller';
  const userName = me ? nameOf(me.user) || me.user.email.split('@')[0] : '';
  // the listing fee is due: remember which listing, and send the seller to top up in its currency (the wallet page publishes it after)
  const feeDue = (e: unknown, title: string, back: string) => {
    if (!(e instanceof ApiError) || e.code !== 'listing_fee_due') return false;
    const d = e.data as { currency?: string; amount_cents?: number; offer_id?: string };
    try { sessionStorage.setItem('gs_wallet_for', JSON.stringify({ offer: d.offer_id || '', title, back, need: d.amount_cents || 0, cur: d.currency || 'USD', publish: true })); } catch { /* storage off */ }
    track('listing fee shown', { currency: d.currency, amount: (d.amount_cents || 0) / 100 });
    toast(e.message); location.hash = 'topup';
    return true;
  };
  const needIn = (why: string) => { if (ref.current.auth === 'in') return false; patch((s) => { s.signin = { why }; }); return true; };
  const act = {
    toast, run,
    me: me ? { id: me.user.id, name: me.user.display_name || me.user.email.split('@')[0], email: me.user.email, handle: me.user.email.split('@')[0], verified: !!(seller ? me.seller?.is_verified : me.marketer?.is_verified),
      company: me.companies?.[0]?.name || null, co: me.companies?.[0] || null, sellerBio: me.seller?.bio || '', country: me.marketer?.country || null, city: me.marketer?.city || null,
      followers: (me.socials || []).reduce((n, x) => n + (x.followers || 0), 0), socials: me.socials || [], marketer: me.marketer || null } : null,
    reloadMe: loadMe, isAdmin: me?.user?.role === 'admin',
    async loadWallet() { const r = await run(() => api<Wallet>('/squad/wallet'), { quiet: true }); if (r) patch((s) => { s.wallet = r; }); return r; },
    userName,
    hasSeller: !!me?.seller, hasMarketer: !!me?.marketer,
    setRole: (r?: Role) => patch((s) => { s.role = r || (s.role === 'seller' ? 'marketer' : 'seller'); s.roleSet = true; s.deals = null; }),
    openSignin: (why?: string) => patch((s) => { s.signin = { why: why || 'Sign in to Gorilla Squad' }; }),
    closeSignin: () => patch((s) => { s.signin = null; }),
    closeSetup: () => patch((s) => { s.setup = null; s.setupThen = null; }),
    openSetup: (k: Setup, then?: () => void) => patch((s) => { s.setup = k; s.setupThen = then || null; }),
    async signIn(email: string): Promise<{ link?: string; ok?: boolean } | null> {
      try { return await api('/auth/start', { method: 'POST', body: { email } }); }
      catch (err) { const e = err as ApiError; toast(e.status === 503 ? "Sign-in emails aren't switched on yet. Please try again soon." : e.status === 502 ? "We couldn't send the email. " + ((e.message.match(/\((.*)\)$/) || [])[1] || "Check the address and try again.") : e.message); return null; }
    },
    async signOut() { await run(() => api('/auth/signout', { method: 'POST' })); resetAnalytics(); location.hash = 'feed'; location.reload(); },
    async setupProfile(kind: Role, f: ProfileForm) {
      const ok = await run(async () => {
        if (f.name) await api('/squad/me', { method: 'PATCH', body: { display_name: f.name } });
        if (kind === 'seller') {
          let company_id;
          if (f.company && !me?.companies?.length) company_id = (await api('/squad/companies', { method: 'POST', body: { name: f.company, website: f.website || undefined, country: f.country || undefined } })).company.id;
          await api('/squad/sellers', { method: 'POST', body: { company_id } });
        } else await api('/squad/marketers', { method: 'POST', body: { country: f.country, city: f.city || undefined } });
        return true;
      });
      if (ok) { const then = ref.current.setupThen; await loadMe(); patch((s) => { s.setup = null; s.setupThen = null; s.role = kind; s.roleSet = true; s.deals = null; }); toast(kind === 'seller' ? 'Seller profile ready' : 'Marketer profile ready'); if (then) setTimeout(then, 60); }
      return ok;
    },
    // create or update the seller account: the brand (company) creators see, then the seller profile on top of it
    async saveSeller(f: SellerForm) {
      const had = !!me?.seller, co = me?.companies?.[0];
      const brand: Partial<Company> & { name: string } = { name: f.company.trim(), website: f.website?.trim() || undefined, industry: f.industry?.trim() || undefined, description: f.description?.trim() || undefined, city: f.city?.trim() || undefined, country: f.country || undefined };
      const ok = await run(async () => {
        if (f.name?.trim() && f.name.trim() !== me?.user?.display_name) await api('/squad/me', { method: 'PATCH', body: { display_name: f.name.trim() } });
        let company_id = co?.id;
        if (co) await api('/squad/companies/' + co.id, { method: 'PATCH', body: { ...brand, website: f.website?.trim() || null, industry: f.industry?.trim() || null, description: f.description?.trim() || null, city: f.city?.trim() || null } });
        else company_id = (await api('/squad/companies', { method: 'POST', body: brand })).company.id;
        await api('/squad/sellers', { method: 'POST', body: { company_id } });
        return true;
      });
      if (ok) { await loadMe(); patch((s) => { s.role = 'seller'; s.roleSet = true; s.deals = null; }); toast(had ? 'Seller account saved' : 'Seller account ready'); }
      return !!ok;
    },
    async saveName(name: string) { const r = await run(() => api('/squad/me', { method: 'PATCH', body: { display_name: name } })); if (r) { await loadMe(); toast('Saved'); } return !!r; },

    /* feed + offers */
    async loadFeed(cat = 'all') {
      patch((s) => { s.feedCat = cat; if (s.feedCatLoaded !== cat) s.feed = null; });
      const r = await run(() => api<{ offers: ApiOffer[] }>('/squad/offers' + qs({ category: cat === 'all' ? '' : cat, limit: 50 })));
      if (!r) return patch((s) => { s.feed = []; });
      putOffers(r.offers.map(offerA));
      putProducts(r.offers.map((o) => productA({ ...o.product, id: o.product_id, name: o.product?.name || '' } as ApiProduct)).map((p) => { const old = ref.current.products[p.id]; return old?.full ? old : p; }));
      patch((s) => { s.feed = r.offers.map((o) => o.id); s.feedCatLoaded = cat; });
    },
    async loadOffer(id: string) {
      const r = await run(() => api<{ offer: ApiOffer & { product: ApiProduct } }>('/squad/offers/' + id), { quiet: true });
      if (!r) { patch((s) => { s.offers = { ...s.offers, [id]: { ...(s.offers[id] || {}), id, missing: true } as Offer }; }); return null; }
      const o = offerA(r.offer), p = { ...productA(r.offer.product, r.offer.media), company: r.offer.company || null, full: true, owner: o.mine };
      putProducts([p]); putOffers([o]);
      return o;
    },
    async loadProduct(id: string) {
      const r = await run(() => api<{ product: ApiProduct; media: Media[]; company: Company | null; is_owner: boolean; offers: ApiOffer[] }>('/squad/products/' + id), { quiet: true });
      if (!r) { patch((s) => { s.products = { ...s.products, [id]: { id, missing: true } as Product }; }); return; }
      putProducts([{ ...productA(r.product, r.media), company: r.company, full: true, owner: r.is_owner }]);
      putOffers(r.offers.map((o) => ({ ...offerA(o), co: r.company?.name || r.product.name })));
      patch((s) => { s.prodOffers = { ...(s.prodOffers || {}), [id]: r.offers.map((o) => o.id) }; });
    },
    isMine: (o?: Offer | null) => !!o && (o.mine || (ref.current.myOfferIds || []).includes(o.id)),
    myInterest: (o?: Offer | null) => o && o.myInterest?.status === 'pending' ? o.myInterest : null,
    dealFor: (o?: Offer | null): { id: string } | null => o && o.myRel ? { id: o.myRel.id } : o && o.myInterest?.status === 'accepted' && o.myInterest.relId ? { id: o.myInterest.relId } : null,
    apply(o: Offer) {
      if (needIn('Sign in to apply')) return;
      if (!me?.marketer) return patch((s) => { s.setup = 'marketer'; });
      patch((s) => { s.applyTo = o.id; });
    },
    closeApply: () => patch((s) => { s.applyTo = null; }),
    // an open affiliate program: no review, the deal starts at once and the marketer adds their own affiliate link to it
    async joinOpen(o: Offer) {
      if (needIn('Sign in to get your link')) return;
      if (!me?.marketer) return patch((s) => { s.setup = 'marketer'; });
      const r = await run(() => api<{ interest: ApiInterest; relationship?: ApiRelationship }>(`/squad/offers/${o.id}/interests`, { method: 'POST', body: {} }));
      if (!r) return;
      putOffers([{ id: o.id, myInterest: { ...r.interest, relId: r.relationship?.id || null }, myRel: r.relationship ? { id: r.relationship.id } : null }]);
      patch((s) => { s.deals = null; });
      toast('You are in. Add your affiliate link to the deal.');
      if (r.relationship) location.hash = 'deals/' + r.relationship.id;
    },
    async sendApply(o: Offer, message: string, social_id: string) {
      const r = await run(() => api<{ interest: ApiInterest }>(`/squad/offers/${o.id}/interests`, { method: 'POST', body: { message: message || undefined, social_id: social_id || undefined } }));
      if (!r) return false;
      putOffers([{ id: o.id, myInterest: { ...r.interest } }]);
      patch((s) => { s.applyTo = null; s.sent = null; }); toast('Applied. The seller will accept or deny.');
      return true;
    },
    async withdraw(o: Offer) {
      let iid = o.myInterest?.id;
      if (!iid) { const r = await run(() => api<{ interests: ApiInterest[] }>('/squad/interests')); iid = r?.interests.find((i) => i.offer_id === o.id && i.status === 'pending')?.id; }
      if (!iid) return;
      const r = await run(() => api<{ interest: ApiInterest }>(`/squad/interests/${iid}/withdraw`, { method: 'POST' }));
      if (r) { putOffers([{ id: o.id, myInterest: r.interest }]); patch((s) => { s.sent = null; }); toast('Application withdrawn'); }
    },

    /* seller side */
    async loadSeller() {
      const [o, p] = await Promise.all([run(() => api<{ offers: ApiOffer[] }>('/squad/seller/offers'), { quiet: true }), run(() => api<{ products: ApiProduct[] }>('/squad/products'), { quiet: true })]);
      if (o) { putOffers(o.offers.map((x) => ({ ...offerA(x), mine: true, co: me?.companies?.[0]?.name || x.product?.name }))); patch((s) => { s.myOfferIds = o.offers.map((x) => x.id); }); }
      if (p) { putProducts(p.products.map((x) => ({ ...productA(x), owner: true, ...(ref.current.products[x.id]?.full ? { images: ref.current.products[x.id].images, videoUrl: ref.current.products[x.id].videoUrl, video: ref.current.products[x.id].video } : {}) }))); patch((s) => { s.myProductIds = p.products.map((x) => x.id); }); }
      if (o) {
        const lists = await Promise.all(o.offers.map((x) => run(() => api<{ interests: ApiInterest[] }>(`/squad/offers/${x.id}/interests`), { quiet: true }).then((r) => (r?.interests || []).map((i) => interestA(i, x.id)))));
        patch((s) => { s.recv = lists.flat().sort((x, y) => +(x.status === 'pending') - +(y.status === 'pending')).reverse(); });
      }
    },
    async loadSent() { const r = await run(() => api<{ interests: ApiInterest[] }>('/squad/interests'), { quiet: true }); patch((s) => { s.sent = (r?.interests || []).map((i) => interestA(i)); }); },
    async toggleOffer(o: Offer) {
      const to = o.status === 'open' ? 'paused' : 'open';
      let r: { offer: ApiOffer } | null = null;
      try { r = await api<{ offer: ApiOffer }>(`/squad/offers/${o.id}/status`, { method: 'POST', body: { status: to } }); }
      catch (e) { if (!feeDue(e, o.title, 'offer/' + o.id)) await run(() => Promise.reject(e)); return; }
      putOffers([{ id: o.id, status: r.offer.status }]); patch((s) => { s.feed = null; }); loadMe();
      toast(to === 'open' ? (r.offer.listing?.paid_with === 'credit' && r.offer.listing.paid_at && Date.now() - r.offer.listing.paid_at < 60000 ? 'Live: you used a free listing' : 'Your listing is live') : 'Listing paused');
    },
    async publishDraft(id: string) {
      try { const r = await api<{ offer: ApiOffer }>(`/squad/offers/${id}/status`, { method: 'POST', body: { status: 'open' } }); putOffers([{ id, status: r.offer.status }]); patch((s) => { s.feed = null; }); loadMe(); toast('Your listing is live'); return true; }
      catch (e) { if (!feeDue(e, 'your listing', 'offer/' + id)) await run(() => Promise.reject(e)); return false; }
    },
    async accept(i: { id: string }) {
      const r = await run(() => api<{ relationship: ApiRelationship }>(`/squad/interests/${i.id}/accept`, { method: 'POST', body: {} }));
      if (!r) return null;
      patch((s) => { s.recv = (s.recv || []).map((x) => x.id === i.id ? { ...x, status: 'accepted' } : x); s.deals = null; });
      await api(`/squad/relationships/${r.relationship.id}/messages`, { method: 'POST', body: { body: "Welcome! You're accepted and your terms are locked in." } }).catch(() => {});
      toast('Accepted. The deal is open.');
      return r.relationship.id;
    },
    async deny(i: { id: string }) {
      const r = await run(() => api(`/squad/interests/${i.id}/deny`, { method: 'POST', body: {} }));
      if (r) { patch((s) => { s.recv = (s.recv || []).map((x) => x.id === i.id ? { ...x, status: 'denied' } : x); }); toast('Application denied'); }
    },
    async uploadMedia(file: File, kind: Media['kind']): Promise<Media | null> {
      const r = await run(() => api<{ media: Media }>('/squad/media' + qs({ kind }), { method: 'POST', file }));
      return r?.media || null;
    },
    async addProduct(n: NewProductInput) {
      const r = await run(() => api<{ product: ApiProduct }>('/squad/products', { method: 'POST', body: { name: n.name.trim(), description: n.desc.trim(), category: kindOf(n.kind)[4], url: n.url?.trim() || undefined, details: { kind: n.kind, ...(n.details || {}) } } }));
      if (!r) return null;
      const id = r.product.id, items: { media_id: string; role: string }[] = [];
      const file = n.file || (n.sample ? await sampleImage(n.kind, n.name).catch(() => null) : null);
      if (file) { const m = await act.uploadMedia(file, 'image'); if (m) items.push({ media_id: m.id, role: 'cover' }); }
      for (const g of n.gallery || []) { const m = await act.uploadMedia(g.file, 'image'); if (m) items.push({ media_id: m.id, role: 'gallery' }); }
      if (n.videoFile) { const m = await act.uploadMedia(n.videoFile, 'video'); if (m) items.push({ media_id: m.id, role: 'demo' }); }
      let media: Media[] = [];
      if (items.length) media = (await run(() => api<{ media: Media[] }>(`/squad/products/${id}/media`, { method: 'PUT', body: { items } })))?.media || [];
      putProducts([{ ...productA({ ...r.product, cover: media.find((m) => m.role === 'cover')?.url }, media), owner: true, full: true }]);
      patch((s) => { s.myProductIds = [id, ...(s.myProductIds || [])]; });
      toast('Product saved');
      return id;
    },
    async addOffer(L: NewListingInput, p: Product) {
      const files: string[] = [];
      for (const f of L.files || []) { const m = await act.uploadMedia(f.file, f.file.type.startsWith('video/') ? 'video' : 'image'); if (!m) return null; files.push(m.id); }
      const budget = L.budget, body = { product_id: p.id, offer_type: L.type, title: L.title || 'Promote ' + p.name, terms: L.terms, attachments: files,
        requirements: { min_followers: Number(L.minf) || undefined, countries: L.countries.length ? L.countries : undefined, platforms: L.platforms.length ? L.platforms : undefined,
          verified_only: L.verified || undefined, verified_socials: L.verifiedSocials || undefined, delivery_types: L.delivery ? [L.delivery] : undefined },
        ...(L.max ? { max_relationships: L.max } : {}), ...(L.job ? { job_budget_cents: L.job } : {}),
        status: budget ? 'draft' : 'open', currency: L.cur, ...(budget ? { budget_cents: budget } : {}), ...(L.cap ? { payout_cap_cents: L.cap } : {}) };
      let r: { offer: ApiOffer } | null = null;
      try { r = await api<{ offer: ApiOffer }>('/squad/offers', { method: 'POST', body }); }
      catch (e) {
        // saved as a draft, but the listing fee is due: top up, then it is published from the wallet page
        if (feeDue(e, L.title || 'Promote ' + p.name, 'me')) { patch((s) => { s.myOfferIds = null; }); act.loadSeller?.(); return 'draft'; }
        await run(() => Promise.reject(e)); return null;
      }
      putOffers([{ ...offerA(r.offer), mine: true, co: me?.companies?.[0]?.name || p.name }]);
      patch((s) => { s.myOfferIds = [r!.offer.id, ...(s.myOfferIds || [])]; s.feed = null; });
      loadMe();
      toast(budget ? 'Saved. It goes live once the budget is paid.' : r.offer.listing?.paid_with === 'credit' ? 'Your listing is live (free)' : 'Your listing is live');
      return r.offer.id;
    },
    async addSocial(f: { platform: string; handle: string; followers: string | number; url?: string }) {
      if (!me?.marketer) { patch((s) => { s.setup = 'marketer'; }); return false; }
      const r = await run(() => api('/squad/socials', { method: 'POST', body: { platform: f.platform, handle: f.handle, followers: +f.followers || 0, url: f.url || undefined } }));
      if (r) { await loadMe(); toast('Added. An admin will verify it.'); }
      return !!r;
    },

    /* deals (relationships), chat, deliveries */
    async loadDeals() {
      const r = await run(() => api<{ relationships: ApiRelationship[] }>('/squad/relationships' + qs({ as: ref.current.role })), { quiet: true });
      patch((s) => { s.deals = (r?.relationships || []).map(dealA); });
    },
    async loadDeal(id: string) {
      const [r, m, d] = await Promise.all([run(() => api<{ relationship: ApiRelationship }>('/squad/relationships/' + id), { quiet: true }), run(() => api<{ messages: Message[] }>(`/squad/relationships/${id}/messages?limit=100`), { quiet: true }), run(() => api<{ deliveries: ApiDelivery[] }>(`/squad/relationships/${id}/deliveries`), { quiet: true })]);
      if (r) { const deal = dealA(r.relationship); patch((s) => { const list = s.deals || []; s.deals = list.some((x) => x.id === id) ? list.map((x) => x.id === id ? { ...x, ...deal } : x) : [deal, ...list]; }); if (!ref.current.offers[deal.offer]?.full) act.loadOffer(deal.offer); }
      if (m) patch((s) => { s.msgs = { ...s.msgs, [id]: m.messages }; });
      if (d) patch((s) => { s.dels = { ...s.dels, [id]: d.deliveries.map(delA) }; });
      api(`/squad/relationships/${id}/read`, { method: 'POST' }).then(() => patch((s) => { s.deals = (s.deals || []).map((x) => x.id === id ? { ...x, unread: 0 } : x); })).catch(() => {});
    },
    async loadDels(id: string) {
      const d = await api<{ deliveries: ApiDelivery[] }>(`/squad/relationships/${id}/deliveries`).catch(() => null);
      if (d) patch((s) => { s.dels = { ...s.dels, [id]: d.deliveries.map(delA) }; });
    },
    async pollMsgs(id: string) {
      const list = ref.current.msgs[id] || [], after = list.length ? list[list.length - 1].created_at : 0;
      const r = await api<{ messages: Message[] }>(`/squad/relationships/${id}/messages${qs({ after })}`).catch(() => null);
      if (r?.messages.length) { patch((s) => { const cur = s.msgs[id] || []; const ids = new Set(cur.map((x) => x.id)); s.msgs = { ...s.msgs, [id]: [...cur, ...r.messages.filter((x) => !ids.has(x.id))] }; }); api(`/squad/relationships/${id}/read`, { method: 'POST' }).catch(() => {}); }
    },
    async send(d: Deal, t: string) {
      const body = t.trim(); if (!body) return;
      const r = await run(() => api<{ message: Message }>(`/squad/relationships/${d.id}/messages`, { method: 'POST', body: { body } }));
      if (r) patch((s) => { s.msgs = { ...s.msgs, [d.id]: [...(s.msgs[d.id] || []), r.message] }; s.deals = (s.deals || []).map((x) => x.id === d.id ? { ...x, lastAt: r.message.created_at } : x); });
    },
    /** a deal's link and what it counted; also pays anything that came due */
    loadTracking: (id: string) => run(() => api<Tracking>(`/squad/relationships/${id}/tracking`), { quiet: true }),
    async setDestination(id: string, destination: string) {
      const r = await run(() => api(`/squad/relationships/${id}/tracking`, { method: 'PUT', body: { destination: destination || null } }));
      if (r) toast(destination ? 'The link now goes there' : 'The link goes to the product again');
      return !!r;
    },
    async reportSales(id: string, orders: number, amount_cents: number, period: string) {
      const r = await run(() => api(`/squad/relationships/${id}/sales`, { method: 'POST', body: { orders, amount_cents, period } }));
      if (r) toast('Orders added. They are paid on the next run.');
      return !!r;
    },
    loadSources: () => run(() => api<{ sources: TrackSource[] }>('/squad/track/sources'), { quiet: true }),
    connectStore: (kind: 'gumroad' | 'amazon') => run(() => api<{ source: TrackSource }>('/squad/track/sources', { method: 'POST', body: { kind } })),
    /** report a delivery: a link, a screenshot or a video, on one of the creator's accounts, with an optional note (e.g. "6 orders") */
    async report(d: Deal, p: { url?: string; note?: string; file?: File; socialId?: string }) {
      const social = p.socialId ? me?.socials?.find((x) => x.id === p.socialId) : me?.socials?.find((x) => !x.is_blocked);
      let media_id: string | undefined, video = false;
      if (p.file) {
        video = p.file.type.startsWith('video/');
        toast(video ? 'Uploading video…' : 'Uploading screenshot…');
        const m = await act.uploadMedia(p.file, video ? 'creator_video' : 'proof'); if (!m) return false;
        media_id = m.id;
      }
      const body = { delivery_type: social ? (video ? 'video' : 'social_post') : 'in_person', social_id: social?.id, proof_url: p.url || undefined, note: p.note || undefined, media_id };
      const r = await run(() => api(`/squad/relationships/${d.id}/deliveries`, { method: 'POST', body }));
      if (r) { await act.loadDeal(d.id); toast('Sent. Waiting for the seller to check it.'); }
      return !!r;
    },
    async verify(d: Deal, x: Delivery, amount?: number | null) {
      const r = await run(() => api(`/squad/deliveries/${x.id}/verify`, { method: 'POST', body: amount ? { amount_cents: amount } : {} }));
      if (r) { await act.loadDeal(d.id); act.loadOffer(d.offer); toast('Verified'); }
      return !!r;
    },
    async reject(d: Deal, x: Delivery, note?: string) {
      const r = await run(() => api(`/squad/deliveries/${x.id}/reject`, { method: 'POST', body: { note: note || 'Not accepted' } }));
      if (r) { await act.loadDeal(d.id); toast('Rejected'); }
      return !!r;
    },
    async setDeal(d: Deal, status: string) {
      const r = await run(() => api<{ relationship: ApiRelationship }>(`/squad/relationships/${d.id}/status`, { method: 'POST', body: { status } }));
      if (r) { patch((s) => { s.deals = (s.deals || []).map((x) => x.id === d.id ? { ...x, status: r.relationship.status } : x); }); toast(status === 'ended' ? 'Deal ended' : status === 'paused' ? 'Deal paused' : 'Deal resumed'); }
    },
    pauseDeal: (d: Deal) => act.setDeal(d, d.status === 'paused' ? 'active' : 'paused'),
    endDeal: (d: Deal) => { if (confirm('End this deal? This cannot be undone.')) act.setDeal(d, 'ended'); },
    refreshMe: loadMe,
  };
  return act;
}
export type Actions = ReturnType<typeof buildActions>;

export const offerOf = (S: State, id: string): Offer | undefined => S.offers[id];
export const prodOf = (S: State, id: string): Product | undefined => S.products[id];
/* what the screens show under "Who can apply": each rule with a tick or a cross for this marketer */
export interface Rule { ok: boolean; t: string; you: string }
export function elig(o: Offer, a?: Actions | null) {
  const r = o.req, res: Rule[] = [], known = o.eligible !== undefined && o.eligible !== null, bad = (w: string) => known && !o.eligible && o.reasons.some((x) => x.includes(w));
  if (r.min_followers) res.push({ ok: !bad('account'), t: r.min_followers.toLocaleString() + '+ followers', you: a?.me ? 'You have ' + a.me.followers.toLocaleString() : '' });
  if (r.countries?.length) res.push({ ok: !bad('based'), t: 'Based in ' + r.countries.join(' / '), you: a?.me?.country ? 'You are in ' + a.me.country : '' });
  if (r.platforms?.length) res.push({ ok: !bad('account'), t: 'Posts on ' + r.platforms.map((p) => platName(p)).join(' or '), you: !a?.me ? '' : a.me.socials.length ? 'You have ' + a.me.socials.map((x) => platName(x.platform)).join(', ') : 'Add your accounts in Profile' });
  if (r.verified_socials && !r.verified_only) res.push({ ok: !bad('verified'), t: 'A verified account', you: a?.me ? (a.me.socials.some((x) => x.is_verified) ? 'You have one' : 'None verified yet') : '' });
  if (r.verified_only) res.push({ ok: !bad('verified'), t: 'Verified marketers', you: a?.me ? (a.me.verified ? 'You are verified' : 'Not verified yet') : '' });
  return { ok: known ? !!o.eligible : true, res, known };
}
