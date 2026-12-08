import type { Category, Details, Terms } from './types';

export const CATS: Record<Category, string> = { software: 'Software', digital: 'Digital', physical: 'Physical', service: 'Services', content: 'Content', other: 'Other' };
export const CAT_BG: Record<Category, [string, string]> = { software: ['#3b5a3f', '#1B2517'], digital: ['#6b5a2e', '#261f0e'], physical: ['#6a3b2a', '#26150f'], service: ['#2d4b55', '#14232a'], content: ['#4a3b5c', '#1d1626'], other: ['#4b4a3a', '#1e1d15'] };

type N = number;
const n = (v: unknown): N => Number(v || 0) || 0;
export const SYM: Record<string, string> = { USD: '$', EUR: '€', GBP: '£', NGN: '₦', GHS: 'GH₵', KES: 'KSh ', ZAR: 'R' };
export const money = (c: number, cur = 'USD') => (SYM[cur] || '$') + (c / 100).toLocaleString(undefined, { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 });

export interface OfferType { name: string; blurb?: string; fields?: [string, string, number | string][]; reward: (t: Terms, cur?: string) => string; sub: (t: Terms, cur?: string) => string; unit: string }
export const TYPES: Record<string, OfferType> = {
  commission: { name: 'Commission', blurb: 'Sell my product, keep a cut of every sale', fields: [['percent', 'Commission %', 15], ['cookie_days', 'Cookie days', 30]], reward: t => t.percent + '%', sub: t => 'of every sale' + (t.cookie_days ? ' · ' + t.cookie_days + '-day cookie' : ''), unit: 'sale' },
  attention: { name: 'Attention', blurb: 'Post to your audience, get paid per click or view', fields: [['rate_cents', 'Rate (cents)', 5], ['per', 'Paid per', 'click']], reward: (t, cur = 'USD') => money(n(t.rate_cents), cur), sub: t => 'per ' + t.per, unit: 'click' },
  traffic: { name: 'Traffic', reward: (t, cur = 'USD') => money(n(t.rate_cents), cur), sub: t => 'per click' + (t.daily_cap ? ' · up to ' + t.daily_cap + ' a day' : ''), unit: 'click' },
  sales: { name: 'Sales', reward: (t, cur = 'USD') => t.percent ? t.percent + '%' : money(n(t.amount_cents), cur), sub: t => t.percent ? 'of every sale' : 'per sale', unit: 'sale' },
  newsletter: { name: 'Newsletter', reward: (t, cur = 'USD') => money(n(t.rate_cents), cur), sub: () => 'per subscriber', unit: 'subscriber' },
  story: { name: 'Story', reward: (t, cur = 'USD') => money(n(t.fee_cents), cur), sub: () => 'per story', unit: 'story' },
  post: { name: 'Post', reward: (t, cur = 'USD') => money(n(t.fee_cents), cur), sub: () => 'per post', unit: 'post' },
  review: { name: 'Review', reward: (t, cur = 'USD') => money(n(t.fee_cents), cur), sub: () => 'per review video', unit: 'video' },
  open: { name: 'Commission', reward: t => t.percent + '%', sub: () => 'of every sale', unit: 'sale' },
  introduction: { name: 'Introduction', blurb: 'Introduce a buyer, share the contract', fields: [['share_percent', 'Your share %', 10], ['min_contract_cents', 'Min contract (cents)', 2000000]], reward: t => t.share_percent + '%', sub: (t, cur = 'USD') => 'of the contract' + (t.min_contract_cents ? ' · min ' + money(n(t.min_contract_cents), cur) : ''), unit: 'deal' },
};
// our cut on a creator's job budget, for new listings. Listings pay a flat fee to go live instead; older listings keep their own rate (fin.bps).
export const FEE = 0;
// the open affiliate programs Gorilla Squad lists from
export const programName = (k: string) => ({ gumroad: 'Gumroad', selar: 'Selar' } as Record<string, string>)[k] || 'the program';
export const programJoin = (k: string) => ({ gumroad: 'https://help.gumroad.com/article/249-affiliate-faq', selar: 'https://help.selar.co/portal/en/kb/articles/how-does-the-selar-affiliate-network-work' } as Record<string, string>)[k] || '';
export const bgFor = (p: { category?: string }) => { const c = CAT_BG[p.category as Category] || CAT_BG.other; return `linear-gradient(165deg,${c[0]},${c[1]})`; };
export const initials = (s?: string | null) => String(s || '?').trim().split(/\s+/).map(x => x[0]).slice(0, 2).join('').toUpperCase() || '?';
export const COUNTRIES: [string, string][] = [['NG', 'Nigeria'], ['GH', 'Ghana'], ['KE', 'Kenya'], ['ZA', 'South Africa'], ['US', 'United States'], ['GB', 'United Kingdom']];
export const PLATFORMS: [string, string][] = [['instagram', 'Instagram'], ['tiktok', 'TikTok'], ['youtube', 'YouTube'], ['x', 'X'], ['linkedin', 'LinkedIn'], ['facebook', 'Facebook'], ['newsletter', 'Newsletter'], ['whatsapp', 'WhatsApp'], ['website', 'Website']];
export const platName = (k: string) => PLATFORMS.find(p => p[0] === k)?.[1] || k;
type T = number | string | null | undefined;
export const ago = (t: T) => { if (!t) return ''; const d = new Date(Math.min(+new Date(t), Date.now())), now = new Date(); if (d.toDateString() === now.toDateString()) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); const days = Math.round((+now - +d) / 864e5); if (days < 7) return d.toLocaleDateString([], { weekday: 'short' }); return d.toLocaleDateString([], { day: 'numeric', month: 'short' }); };
export const day = (t: T) => t ? new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short' }) : '';
export const clock = (t: T) => t ? new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';

// what someone is listing. Each kind is stored as products.details.kind and filed under one of the API's categories.
export type FieldType = 'money' | 'number' | 'pick';
export type KindField = [key: string, label: string, type: FieldType, options?: string[]];
export type Kind = [key: string, name: string, examples: string, icon: string, category: Category, fields: KindField[]];
export const KINDS: Kind[] = [
  ['physical', 'Physical product', 'Makeup, gadgets, fashion, food', 'bottle', 'physical', [['price', 'Price', 'money']]],
  ['software', 'Software', 'SaaS, mobile apps, browser extensions', 'dashboard', 'software', [['pricing', 'Pricing', 'pick', ['Free', 'Freemium', 'Paid', 'Free trial']]]],
  ['ebook', 'Ebook', 'Guides, books, workbooks', 'book', 'digital', [['price', 'Price', 'money'], ['pages', 'Pages', 'number']]],
  ['course', 'Course', 'Video courses, cohorts, workshops', 'course', 'digital', [['price', 'Price', 'money'], ['lessons', 'Lessons', 'number']]],
  ['newsletter', 'Newsletter', 'Free or paid email newsletters', 'newsletter', 'content', [['subscribers', 'Subscribers', 'number'], ['cadence', 'How often', 'pick', ['Daily', 'Weekly', 'Monthly']]]],
  ['playlist', 'Playlist or music', 'Spotify, Apple Music, SoundCloud', 'music', 'content', [['platform', 'Where it lives', 'pick', ['Spotify', 'Apple Music', 'YouTube Music', 'SoundCloud']], ['followers', 'Followers', 'number']]],
  ['service', 'Service', 'Coaching, design, agencies', 'service', 'service', [['price', 'Starting price', 'money']]],
  ['audio', 'Audio', 'Music, beats, audiobooks, podcasts', 'music', 'digital', [['price', 'Price', 'money']]],
  ['video', 'Video', 'A film, tutorial or recording you upload', 'course', 'digital', [['price', 'Price', 'money']]],
  ['youtube', 'YouTube video', 'A video on YouTube you want seen', 'course', 'content', []],
  ['template', 'Template or pack', 'Canva, presets, Notion, files', 'spark', 'digital', [['price', 'Price', 'money']]],
  ['community', 'Community', 'A paid Telegram, Discord or WhatsApp group', 'service', 'service', [['price', 'Price', 'money']]],
  ['other', 'Something else', 'Anything that does not fit above', 'spark', 'other', []],
];
export const kindOf = (k?: string | null): Kind => KINDS.find(x => x[0] === k) || KINDS[KINDS.length - 1];
export const kindFromCategory = (c?: string | null) => ({ physical: 'physical', software: 'software', digital: 'ebook', content: 'newsletter', service: 'service' } as Record<string, string>)[c || ''] || 'other';
/** the holo icon for a product: its kind's, or its category's */
export const artFor = (c?: string | null) => KINDS.find(x => x[0] === c)?.[3] || ({ software: 'dashboard', digital: 'course', physical: 'bottle', service: 'service', content: 'music', other: 'spark' } as Record<string, string>)[c || ''] || 'spark';
export const iconOf = (p: { kind?: string; art?: string; category?: string }) => p.art || (p.kind ? kindOf(p.kind)[3] : artFor(p.category));

// what the seller wants the community to do (an offer type). One goal per listing.
export type Goal = [key: string, name: string, does: string, counts: string];
export const GOALS: Goal[] = [
  ['traffic', 'Drive traffic', 'Share a link. You pay for each real click.', 'A unique, real click'],
  ['sales', 'Get sales', 'Bring in orders. You pay a cut of each one.', 'A paid order'],
  ['newsletter', 'Grow my newsletter', 'Bring in readers. You pay per subscriber.', 'A confirmed subscriber'],
  ['story', 'Post in your story', 'Feature it in a story. You pay per story.', 'A story that stays up 24 hours'],
  ['post', 'Recommend it', 'Recommend it in a post. You pay per post.', 'A post that stays up'],
  ['review', 'Review video', 'Film an honest review. You pay per video.', 'A published review video'],
  // older listings
  ['attention', 'Get me attention', 'Creators post about it and send people your way.', 'A click, view or post'],
  ['commission', 'Sell it for me', 'Creators sell it with their own link.', 'A sale'],
  ['introduction', 'Introduce me to buyers', 'Creators connect you with a company that needs it.', 'A signed contract'],
  // listed by Gorilla Squad only: real products from affiliate programs anyone can join
  ['open', 'Commission', 'A real product with an open affiliate program.', 'A sale'],
];
export const NEW_GOALS = GOALS.slice(0, 6);
/** how a goal is paid: fixed fee after a 24-hour check, or per unit the system counts */
export const PAY: Record<string, 'fixed' | 'performance'> = { story: 'fixed', post: 'fixed', review: 'fixed', traffic: 'performance', sales: 'performance' };
export type { Details };
