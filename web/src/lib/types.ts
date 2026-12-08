// Types for the Worker API (/api/squad/*) and for the shapes the screens use after the store adapts them.

export type Cents = number;
export type Category = 'physical' | 'digital' | 'software' | 'service' | 'content' | 'other';
export type Role = 'seller' | 'marketer';
export type Details = { currency?: string; [k: string]: string | number | undefined };
export type Terms = Record<string, number | string | [number, number][]>;
type Flags = { is_verified?: boolean; is_deleted?: boolean; is_blocked?: boolean };

/* ---------- raw API shapes (only the fields the app reads) ---------- */
export interface ApiUser extends Flags { id: string; email: string; display_name: string | null; first_name?: string | null; last_name?: string | null; role?: string; created_at?: number }
export interface ApiPublicUser { id: string; display_name: string | null; first_name?: string | null; last_name?: string | null; is_verified?: boolean }
export interface Company extends Flags { id: string; slug?: string; name: string; website?: string | null; industry?: string | null; description?: string | null; city?: string | null; country?: string | null; member_role?: string }
export interface ApiSeller extends Flags { id: string; user_id: string; company_id: string | null; bio?: string | null }
export interface ApiMarketer extends Flags { id: string; user_id: string; country: string | null; city: string | null; bio?: string | null; niches: string[]; languages: string[]; verified_at?: number | null }
export interface Social extends Flags { id: string; marketer_id?: string; platform: string; handle: string; url?: string | null; followers: number; audience_countries?: string[]; verified_at?: number | null; verify_requested_at?: number | null; verified_followers?: number | null; verification_note?: string | null; verify_code?: string | null }
export interface ListingAllowance { free_left: number; prices: Record<string, Cents> }
export interface ApiMe { listing?: ListingAllowance; user: ApiUser; seller: ApiSeller | null; marketer: ApiMarketer | null; socials: Social[]; companies: Company[]; counts?: { unread_messages: number; pending_interests: number } }
export interface Media { id: string; kind: 'image' | 'video' | 'creator_video' | 'proof'; url: string; role?: string; mime?: string; width?: number | null; height?: number | null; duration_ms?: number | null; caption?: string | null }
export interface ApiProduct { id: string; name: string; description?: string | null; url?: string | null; category?: Category; details?: Details; cover?: string | null; image?: string | null; is_owner?: boolean; hosted?: boolean; price_cents?: number | null; currency?: string; youtube_id?: string | null }
export interface ApiFinancials { platform_fee_bps?: number; currency?: string; budget_cents?: Cents | null; payout_cap_cents?: Cents | null; funding_status?: string; spent_cents?: Cents; listing_fee_cents?: Cents; payment_due_cents?: Cents }
export interface Requirements { min_followers?: number; countries?: string[]; platforms?: string[]; verified_only?: boolean; verified_socials?: boolean; delivery_types?: string[] }
export interface Attachment { id: string; kind: 'image' | 'video'; url: string }
export interface ApiInterest { id: string; offer_id: string; marketer_id?: string; social_id?: string | null; message?: string | null; status: string; created_at: number; relationship_id?: string | null; marketer?: { id?: string; user: ApiPublicUser; country?: string | null; is_verified?: boolean }; social?: Social | null; offer?: { id: string; title: string; status?: string } }
export interface ApiOffer {
  listing?: { paid_at: number | null; paid_with: 'credit' | 'wallet' | 'grandfathered' | null; charge_cents: number | null };
  id: string; product_id: string; title: string; description?: string | null; status: string; terms?: Terms; requirements?: Requirements; financials?: ApiFinancials;
  type?: { slug: string; name?: string }; cover?: string | null; attachments?: Attachment[]; job_budget_cents?: Cents | null; max_relationships?: number | null;
  company?: Company | null; product?: Partial<ApiProduct> & { name?: string }; media?: Media[]; seller_verified?: boolean; eligible?: boolean | null; reasons?: string[];
  my_interest?: ApiInterest | string | null; my_relationship?: { id: string } | null; is_owner?: boolean; full?: boolean; pending_interests?: number; active_relationships?: number; created_at?: number;
}
export interface ApiRelationship {
  id: string; offer_id: string; status: string; side?: Role; created_at: number; updated_at?: number; last_message_at?: number | null; terms_snapshot?: { terms?: Terms };
  offer?: { title: string }; product?: { id: string; name: string }; type?: { slug: string }; seller?: { company?: string; user?: ApiPublicUser }; marketer_id?: string;
  marketer?: { id?: string; user?: ApiPublicUser; is_verified?: boolean }; counts?: { unread?: number; deliveries?: number }; earned_cents?: Cents | null; currency?: string | null; payout_cap_cents?: Cents | null;
}
export interface ApiDelivery { check_due_at?: number | null; auto_amount_cents?: number | null; is_tracked?: boolean; id: string; type?: { slug: string; name?: string }; media_kind?: string | null; social?: { id: string; platform: string; handle: string } | null; proof_url?: string | null; note?: string | null; status: string; media?: string | null; amount_cents?: Cents | null; created_at: number; verification_note?: string | null }
export interface Message { id: string; body: string; sender_id: string; created_at: number; read_at?: number | null; is_deleted?: boolean }
export interface WalletHold { id: string; relationship_id: string; offer_title: string; other: string; amount_cents: Cents; currency: string; created_at: number }
export interface Wallet {
  balance: Record<string, Cents>; held: Record<string, Cents>; incoming: Record<string, Cents>;
  entries: { id: string; kind: string; amount_cents: Cents; currency: string; note?: string | null; created_at: number }[];
  holds: WalletHold[]; incoming_holds: WalletHold[];
  topups?: { id: string; amount_cents: Cents; currency: string; status: string; reference: string; created_at: number }[];
  payouts?: { id: string; amount_cents: Cents; currency: string; method: string; status: string; created_at: number }[];
}

/* ---------- what the screens use ---------- */
export interface Product {
  id: string; name: string; desc: string; url: string | null; category: Category; kind: string; details: Details; art: string;
  img: string | null; images: string[]; gallery: string[]; video: string | null; videoUrl: string | null;
  company: Company | null; owner: boolean; full?: boolean; missing?: boolean;
  hosted?: boolean; priceCents?: number | null; cur?: string; youtube?: string | null;   // sold here, through our checkout
}
/** a product we only know by name (from an offer) */
export type ProductLite = Pick<Product, 'name' | 'category'> & Partial<Product>;
export interface Fin { cur: string; budget: Cents | null; cap: Cents | null; funded: boolean; spent: Cents; fee: Cents; due: Cents; bps: number }
export interface Interest { id: string; offer: string; status: string; msg: string; at: number; who: { name: string; country?: string | null; verified: boolean; social?: Social | null } | null; offerTitle?: string; relId: string | null }
export interface Offer {
  id: string; pid: string; cover: string | null; files: Attachment[]; job: Cents | null; max: number | null; title: string; desc: string; type: string; terms: Terms; status: string;
  co: string; coV: boolean; req: Required<Pick<Requirements, 'countries' | 'platforms' | 'delivery_types'>> & { min_followers: number; verified_only: boolean; verified_socials: boolean };
  fin: Fin; eligible?: boolean | null; reasons: string[]; myInterest: (Partial<ApiInterest> & { status: string; relId?: string | null }) | null; myRel: { id: string } | null;
  mine: boolean; full: boolean; pending: number; active: number; created?: number; missing?: boolean;
}
export interface Deal {
  id: string; offer: string; offerTitle?: string; productId?: string; productName?: string; type?: string; status: string; side?: Role; terms: Terms; since: string; created: number;
  sellerName: string; marketerName: string; marketerId: string | null; marketerVerified: boolean; unread: number; deliveries: number; lastAt?: number | null;
  earned: Cents | null; currency: string | null; cap: Cents | null;
}
export interface Delivery { due: number | null; autoAmount: number | null; tracked: boolean; id: string; kind: string; slug?: string; mediaKind: 'image' | 'video' | null; social: { platform: string; handle: string } | null; proof: string; url?: string | null; media?: string | null; video: string | null; status: string; amount?: Cents | null; at: number; note?: string | null }
export interface Me {
  id: string; name: string; email: string; handle: string; verified: boolean; company: string | null; co: Company | null; sellerBio: string;
  country: string | null; city: string | null; followers: number; socials: Social[]; marketer: ApiMarketer | null;
}
export type Toast = { m: string; k: number } | null;
export type Setup = Role | null;
export interface State {
  auth: 'loading' | 'in' | 'out'; me: ApiMe | null; role: Role; roleSet?: boolean;
  offers: Record<string, Offer>; products: Record<string, Product>; prodOffers?: Record<string, string[]>;
  feed: string[] | null; feedCat: string; feedCatLoaded?: string; myOfferIds: string[] | null; myProductIds: string[] | null;
  deals: Deal[] | null; msgs: Record<string, Message[]>; dels: Record<string, Delivery[]>; recv: Interest[] | null; sent: Interest[] | null;
  toast: Toast; signin: { why: string } | null; applyTo: string | null; setup: Setup; setupThen?: (() => void) | null; wallet?: Wallet;
}
export interface ProfileForm { name: string; company: string; website: string; country: string; city: string }
export interface SellerForm { name?: string; company: string; website?: string; industry?: string; description?: string; city?: string; country?: string }
export interface NewProductInput { name: string; desc: string; url?: string; kind: string; details?: Details; file?: File | null; sample?: boolean; gallery?: { file: File }[]; videoFile?: File | null }
export interface NewListingInput {
  type: string; title?: string; terms: Terms; files?: { file: File }[]; minf?: string | number; countries: string[]; platforms: string[]; verified?: boolean; verifiedSocials?: boolean;
  delivery?: string | null; max?: number | null; job?: Cents | null; cur: string; budget?: Cents | null; cap?: Cents | null;
}
export interface CreatorStats {
  deals?: number; approved_results?: number; approval_rate?: number | null; rating?: { average: number; count: number } | null;
  by_goal?: { slug: string; name: string; n: number }[]; by_delivery?: { slug: string; name: string; n: number }[];
}
/** a creator's public profile (/api/squad/marketers/:id) */
export interface Creator { marketer: ApiMarketer; user: ApiPublicUser | null; socials: Social[]; stats: CreatorStats; reviews: { stars: number; note?: string | null; who: string; created_at: number }[]; member_since: number; verified_deliveries?: number }

/** a deal's tracking (/api/squad/relationships/:id/tracking) */
export interface Tracking {
  pay: 'fixed' | 'performance' | 'checked' | 'external'; type: string; terms: Terms; side: 'seller' | 'marketer' | 'admin';
  link: { code: string; url: string; destination: string | null; default_destination: string | null; is_blocked: boolean };
  clicks: { total: number; real: number; bots: number; today: number; paid: number };
  sales: { n: number; orders: number; cents: number; refunded: number; waiting: number; flagged: number;
    recent: { id: string; source: 'gumroad' | 'amazon'; orders: number; amount_cents: number; currency: string; is_refunded: number; is_flagged: number; flag_reason: string | null; settled_delivery_id: string | null; created_at: number }[] };
  due: { n: number; next: number | null };
}
export interface TrackSource { id: string; kind: 'gumroad' | 'amazon'; last_event_at?: number | null; ping_url: string | null }
