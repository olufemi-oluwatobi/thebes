// Offers and products drawn as Listiegram list cards: the same renderer, skins and type as Listiegram.
// An offer's card: the goal in big words, what it earns in italics, the product's photos fanned out, the seller's stamp.
import type { CardData, CardItem } from '../render/draw';
import type { ItemKind, SkinId, Style, TypeId } from '../render/forms';
import { KINDS, TYPES, kindOf, money } from './data';
import type { Offer, ProductLite } from './types';

const style = (skin: SkinId, type: TypeId): Style => ({ skin, type, layout: 'grid', shine: 70, notes: true, stamp: true, remix: false, ranked: false });

/** each goal's words and look (unused for now: cards lead with the product) */
export const GOAL: Record<string, { title: string; skin: SkinId; type: TypeId }> = {
  traffic: { title: 'Send clicks', skin: 'holo', type: 'poster' },
  sales: { title: 'Sell it', skin: 'acid', type: 'poster' },
  newsletter: { title: 'Get readers', skin: 'paper', type: 'editorial' },
  post: { title: 'Recommend it', skin: 'paper', type: 'editorial' },
  story: { title: 'Post it', skin: 'chrome', type: 'editorial' },
  review: { title: 'Review it', skin: 'noir', type: 'poster' },
  attention: { title: 'Hype it', skin: 'riso', type: 'poster' },
  commission: { title: 'Sell it', skin: 'acid', type: 'poster' },
  introduction: { title: 'Intro it', skin: 'riso', type: 'editorial' },
};
/** the label top right of a card, by what the product is */
const LABEL: Record<string, string> = { physical: 'Product', software: 'Software', ebook: 'Ebook', course: 'Course', newsletter: 'Newsletter', playlist: 'Music', service: 'Service', other: 'Other' };
/** cover shape: books are tall, music is square, everything else 4:5 */
export const itemKind = (kind?: string): ItemKind => (kind === 'ebook' ? 'book' : kind === 'playlist' ? 'music' : 'other');
export const handleOf = (name?: string | null) => (name || 'seller').toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 24) || 'seller';

/** "earn 15% of every sale", "earn $0.25 per click" */
export function earnWords(o: Pick<Offer, 'type' | 'terms' | 'fin'>) {
  const T = TYPES[o.type] || TYPES.commission!;
  return 'earn ' + T.reward(o.terms, o.fin.cur) + ' ' + T.sub(o.terms, o.fin.cur).split(' · ')[0];
}

/** the product's photos as the cards in the fan; a made-up cover with its name when it has none */
export function productItems(p: ProductLite, extra: (string | null | undefined)[] = []): CardItem[] {
  const kind = itemKind(p.kind), co = p.company?.name || null;
  const imgs = [...new Set([...extra, p.img, ...(p.images || [])].filter((x): x is string => !!x))].slice(0, 5);
  if (!imgs.length) return [{ title: p.name, creator: co, note: p.desc || null, image: null, kind, seed: p.id || p.name }];
  const fit = kind === 'other' ? 'contain' as const : 'cover' as const;   // packshots stay whole; book and album covers fill
  return imgs.map((image, i) => ({ title: p.name, creator: co, note: i === 0 ? p.desc || null : null, image, kind, seed: (p.id || p.name) + i, fit }));
}

const LOOKS: [SkinId, TypeId][] = [['holo', 'poster'], ['paper', 'editorial'], ['acid', 'poster'], ['chrome', 'editorial'], ['noir', 'poster'], ['riso', 'poster'], ['paper', 'poster'], ['holo', 'editorial']];
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

/** an offer: the product's name big, what it earns in italics, its photos fanned, the seller's stamp. Each offer keeps one look. */
export function offerCard(o: Offer, p: ProductLite): CardData {
  const [skin, type] = LOOKS[hash(o.id || p.name) % LOOKS.length]!;
  return {
    title: p.name, subtitle: earnWords(o), handle: handleOf(o.co), category: LABEL[p.kind || ''] || LABEL.other!, style: style(skin, type),
    items: productItems(p, [o.cover]), brand: 'gorilla squad', corner: o.job ? money(o.job, o.fin.cur) + ' a creator' : TYPES[o.type]?.name || 'Open',
  };
}

export function productCard(p: ProductLite, brandName?: string | null): CardData {
  const n = p.images?.length || (p.img ? 1 : 0);
  return { title: p.name, subtitle: kindOf(p.kind)[1].toLowerCase(), handle: handleOf(p.company?.name || brandName), category: LABEL[p.kind || ''] || 'Other', style: style('paper', 'poster'),
    items: productItems(p), brand: 'gorilla squad', corner: n === 1 ? '1 photo' : n + ' photos' };
}

/** the kinds of thing to list, as template cards with made-up covers */
const KIND_LOOK: Record<string, { title: string; sub: string; skin: SkinId; type: TypeId; picks: string[] }> = {
  physical: { title: 'Physical', sub: 'things people hold', skin: 'acid', type: 'poster', picks: ['Shea butter', 'Hot sauce', 'Sneakers', 'Tote bag', 'Perfume'] },
  software: { title: 'Software', sub: 'apps people use', skin: 'chrome', type: 'poster', picks: ['Invoices', 'Notes', 'Budgets', 'Bookings', 'Chatbot'] },
  ebook: { title: 'Ebook', sub: 'pages people read', skin: 'paper', type: 'editorial', picks: ['The quiet founder', 'Pricing 101', 'Lagos on a budget', 'Jollof, properly', 'Small poems'] },
  course: { title: 'Course', sub: 'skills people learn', skin: 'holo', type: 'poster', picks: ['Excel in a week', 'Edit on phone', 'Sell on IG', 'Learn Yoruba', 'Code basics'] },
  newsletter: { title: 'Newsletter', sub: 'inboxes people open', skin: 'paper', type: 'editorial', picks: ['Lagos food weekly', 'Tech in Africa', 'Money notes', 'Style drop', 'Football Friday'] },
  playlist: { title: 'Playlist', sub: 'songs on repeat', skin: 'noir', type: 'poster', picks: ['Afro focus', 'Sunday gospel', 'Gym hype', 'Owambe', 'Late night'] },
  service: { title: 'Service', sub: 'help people hire', skin: 'riso', type: 'poster', picks: ['Brand sprint', 'Lash studio', 'Tutoring', 'Photo shoot', 'Cleaning'] },
  other: { title: 'Anything', sub: 'if it sells, list it', skin: 'holo', type: 'editorial', picks: ['Event tickets', 'Raffle', 'Fan club', 'Pop-up', 'Waitlist'] },
};
export function kindCard(kind: string): CardData {
  const k = KIND_LOOK[kind] || KIND_LOOK.other!, ik = itemKind(kind);
  return { title: k.title, subtitle: k.sub, handle: 'yourbrand', category: LABEL[kind] || 'Other', style: style(k.skin, k.type), brand: 'gorilla squad', corner: 'list it',
    items: k.picks.map((t, i) => ({ title: t, creator: null, note: null, image: null, kind: ik, seed: kind + i })) };
}
export const KIND_KEYS = KINDS.map(k => k[0]);

/** who an offer's product is by: its maker when it was listed from elsewhere, else the seller */
export function makerOf(o: Pick<Offer, 'co'>, p: ProductLite): { name: string; handle: string; avatar: string | null } {
  const d = (p.details || {}) as Record<string, unknown>;
  if (typeof d.creator === 'string' && d.creator) return { name: d.creator, handle: typeof d.handle === 'string' && d.handle ? d.handle : handleOf(d.creator), avatar: typeof d.avatar === 'string' && /^https:\/\//.test(d.avatar) ? d.avatar : null };
  return { name: o.co, handle: handleOf(o.co), avatar: null };
}
/** the product's own price, when it has one */
export function priceOf(p: ProductLite): string | null {
  if (p.hosted && p.priceCents != null) return p.priceCents === 0 ? 'Free' : money(p.priceCents, p.cur || 'USD');
  const d = (p.details || {}) as Record<string, unknown>, n = Number(d.price);
  return d.price != null && d.price !== '' && n > 0 ? money(Math.round(n * 100), String(d.currency || 'USD')) : null;
}

