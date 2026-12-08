// The design system: Listiegram's dark ink surfaces with Gorilla Squad green as the brand colour.
// Fixed control heights: buttons 36/48/56, fields 48. Use these, never raw buttons or inputs.
import { useEffect, useRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react';
import { initials } from '../lib/data';
import type { Toast as ToastT } from '../lib/types';
import { Cover } from './Cover';
import * as Ic from './icons';
export { Ic };
export const cx = (...a: (string | false | null | undefined | 0)[]) => a.filter(Boolean).join(' ');

/* ---------- brand ---------- */
export const LogoMark = ({ size = 36 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden>
    <rect width="40" height="40" rx="11" fill="#26331F" />
    <path d="M27.5 15.5A9 9 0 1 0 29 21h-8" fill="none" stroke="#CBD6A8" strokeWidth="4" strokeLinecap="round" />
    <circle cx="29" cy="11" r="2.4" fill="#E0B06A" />
  </svg>
);
export const Logo = () => (
  <div className="flex items-center gap-2.5"><LogoMark size={30} /><span className="font-serif text-[18px] font-bold leading-none tracking-tight text-ink">Gorilla Squad</span></div>
);

/* ---------- buttons ---------- */
type Tone = 'primary' | 'sage' | 'secondary' | 'soft' | 'ghost' | 'danger' | 'foil';
type Size = 'sm' | 'md' | 'lg';
const B = {
  base: 'inline-flex shrink-0 items-center justify-center gap-2 font-bold whitespace-nowrap transition duration-150 active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-40 select-none',
  size: { sm: 'h-9 rounded-full px-3.5 text-[13px]', md: 'h-12 rounded-2xl px-5 text-[15px]', lg: 'h-14 rounded-[18px] px-5 text-[16px]' } as Record<Size, string>,
  tone: {
    primary: 'bg-army text-onarmy hover:bg-army-600',
    sage: 'bg-sage text-army hover:bg-sage-200',
    secondary: 'border border-army/30 bg-sage text-army hover:bg-sage-200',
    soft: 'bg-cream-100 text-ink hover:bg-cream-200',
    ghost: 'text-ink-soft hover:bg-white/5 hover:text-ink',
    danger: 'border border-[#ff8a8a]/40 text-[#ff8a8a] hover:bg-[#ff8a8a]/10',
    foil: 'foil text-[#15131e]',
  } as Record<Tone, string>,
};
type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone; size?: Size; block?: boolean };
export const Button = ({ tone = 'primary', size = 'md', block, className, ...p }: BtnProps) => <button className={cx(B.base, B.size[size], B.tone[tone], block && 'w-full', className)} {...p} />;
export const IconButton = ({ tone = 'ghost', size = 'md', className, label, children, ...p }: BtnProps & { label: string }) => (
  <button aria-label={label} title={label} className={cx(B.base, '!rounded-full !px-0', { sm: 'h-9 w-9', md: 'h-11 w-11', lg: 'h-14 w-14' }[size], B.tone[tone], className)} {...p}>{children}</button>
);

/* ---------- fields: 48px, ink with a line; the line turns light on focus ---------- */
const field = 'w-full rounded-xl border border-cream-300 bg-paper text-[15px] text-ink placeholder:text-ink-faint outline-none transition focus:border-ink';
export const Input = ({ pre, suf, className, wrap, ...p }: InputHTMLAttributes<HTMLInputElement> & { pre?: ReactNode; suf?: ReactNode; wrap?: string }) => (
  <div className={cx('relative flex h-12 items-center', wrap)}>
    {pre && <span className="pointer-events-none absolute left-4 text-[15px] font-medium text-ink-faint">{pre}</span>}
    <input className={cx(field, 'h-12', pre ? 'pl-10' : 'pl-4', suf ? 'pr-14' : 'pr-4', className)} {...p} />
    {suf && <span className="pointer-events-none absolute right-4 text-small font-medium text-ink-faint">{suf}</span>}
  </div>
);
export const Select = <K extends string>({ value, onChange, options, className }: { value: K; onChange: (v: K) => void; options: readonly (readonly [K, string])[]; className?: string }) => (
  <div className={cx('relative h-12', className)}>
    <select value={value} onChange={e => onChange(e.target.value as K)} className={cx(field, 'h-12 appearance-none pl-4 pr-10')}>{options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
    <Ic.Chev width="18" height="18" className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 rotate-90 text-ink-faint" />
  </div>
);
export const Textarea = ({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea className={cx(field, 'block min-h-[120px] resize-y px-4 py-3 leading-6', className)} {...p} />;
export const Field = ({ label, help, children, aside }: { label: ReactNode; help?: ReactNode; children: ReactNode; aside?: ReactNode }) => (
  <div className="flex flex-col gap-1.5">
    <div className="flex items-baseline justify-between gap-3"><span className="text-[12px] font-semibold text-ink-soft">{label}</span>{aside}</div>
    {children}
    {help && <span className="text-[12px] text-ink-faint">{help}</span>}
  </div>
);

/* ---------- surfaces ---------- */
export const Card = ({ title, sub, action, children, className, pad = true, as: As = 'section' }: { title?: ReactNode; sub?: ReactNode; action?: ReactNode; children?: ReactNode; className?: string; pad?: boolean; as?: 'section' | 'div' }) => (
  <As className={cx('rounded-[20px] border border-cream-200 bg-paper', pad && 'p-5', className)}>
    {(title || action) && (
      <header className={cx('mb-4 flex items-start justify-between gap-4', !pad && 'px-5 pt-5')}>
        <div className="min-w-0"><h3 className="text-[15px] font-bold text-ink">{title}</h3>{sub && <p className="mt-0.5 text-[13px] text-ink-soft">{sub}</p>}</div>
        {action}
      </header>
    )}
    {children}
  </As>
);
export type RowT = [ReactNode, ReactNode] | null | false | undefined;
export const Rows = ({ rows }: { rows: RowT[] }) => (
  <dl className="flex flex-col">
    {rows.filter((r): r is [ReactNode, ReactNode] => !!r).map(([k, v], i) => (
      <div key={i} className={cx('flex min-h-[44px] items-center justify-between gap-6 text-[14px]', i > 0 && 'border-t border-cream-200')}><dt className="text-ink-soft">{k}</dt><dd className="tnum text-right font-semibold text-ink">{v}</dd></div>
    ))}
  </dl>
);
export const StatGroup = ({ items, className }: { items: [ReactNode, string][]; className?: string }) => (
  <dl className={cx('grid gap-6', className)} style={{ gridTemplateColumns: `repeat(${items.length},minmax(0,1fr))` }}>
    {items.map(([v, l]) => <div key={l} className="min-w-0"><dd className="tnum [overflow-wrap:anywhere] font-display text-[24px] leading-[1.05] text-ink">{v}</dd><dt className="mt-1.5 [overflow-wrap:anywhere] text-[12px] text-ink-soft">{l}</dt></div>)}
  </dl>
);
/* category chip: outlined; status: dot + label. They never look alike. */
export const Chip = ({ children, icon, tone = 'neutral', className }: { children: ReactNode; icon?: ReactNode; tone?: 'neutral' | 'sage' | 'glass' | 'solid'; className?: string }) => (
  <span className={cx('inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold', { neutral: 'border border-cream-300 text-ink', sage: 'bg-sage text-army', glass: 'bg-black/40 text-white ring-1 ring-inset ring-white/20 backdrop-blur', solid: 'bg-army text-onarmy' }[tone], className)}>{icon}{children}</span>
);
type Hue = 'g' | 'a' | 'b' | 'r' | 'n' | 'd';
const HUE: Record<Hue, [string, string]> = {
  g: ['bg-sage-50 text-sage-700', 'bg-sage-700'], a: ['bg-[#ffd59a]/12 text-[#ffd59a]', 'bg-[#ffd59a]'], b: ['bg-[#8fe9ff]/12 text-[#8fe9ff]', 'bg-[#8fe9ff]'],
  r: ['bg-[#ff8a8a]/12 text-[#ff8a8a]', 'bg-[#ff8a8a]'], n: ['bg-cream-100 text-ink-soft', 'bg-ink-faint'], d: ['bg-ink text-cream-50', 'bg-cream-50'],
};
const ST: Record<string, [string, Hue]> = { open: ['Open', 'g'], active: ['Active', 'g'], verified: ['Verified', 'g'], accepted: ['Accepted', 'g'], funded: ['Funded', 'g'], paid: ['Paid', 'g'], done: ['Done', 'g'], pending: ['Pending', 'a'], unfunded: ['Awaiting payment', 'a'], draft: ['Draft', 'a'], paused: ['Paused', 'b'], denied: ['Denied', 'r'], rejected: ['Rejected', 'r'], closed: ['Closed', 'n'], ended: ['Ended', 'n'], withdrawn: ['Withdrawn', 'n'], cancelled: ['Cancelled', 'n'] };
const Pill = ({ hue, children, className }: { hue: Hue; children: ReactNode; className?: string }) => (
  <span className={cx('inline-flex h-6 shrink-0 items-center gap-1.5 rounded-md px-2 text-caption font-semibold', HUE[hue][0], className)}><i className={cx('h-1.5 w-1.5 rounded-full', HUE[hue][1])} />{children}</span>
);
export const Status = ({ s, className }: { s: string; className?: string }) => { const [l, t] = ST[s] || [s.charAt(0).toUpperCase() + s.slice(1), 'n' as Hue]; return <Pill hue={t} className={className}>{l}</Pill>; };
/** a labelled pill with a chosen colour (admin tables) */
export const Tag = ({ tone = 'neutral', children }: { tone?: 'neutral' | 'good' | 'bad' | 'warn' | 'dark'; children: ReactNode }) =>
  <Pill hue={({ neutral: 'n', good: 'g', bad: 'r', warn: 'a', dark: 'd' } as const)[tone]}>{children}</Pill>;

/** initials in a holo ring, like Listiegram's avatars */
export const Avatar = ({ name, size = 40, src }: { name?: string | null; size?: number; ring?: boolean; src?: string | null }) => (
  <span className="foil inline-flex shrink-0 rounded-full p-[2px]" style={{ width: size, height: size }}>
    {src ? <img src={src} alt="" referrerPolicy="no-referrer" className="h-full w-full rounded-full bg-cream-100 object-cover" />
      : <span className="flex h-full w-full select-none items-center justify-center rounded-full bg-cream-100 font-bold text-ink" style={{ fontSize: Math.round(size * 0.36) }}>{initials(name)}</span>}
  </span>
);
export const Verified = () => <svg width="16" height="16" viewBox="0 0 24 24" className="inline shrink-0 align-[-2px]" aria-label="Verified"><path fill="#CBD6A8" d="M12 2l2.4 1.8 3-.2.9 2.9 2.5 1.7-.9 2.9.9 2.9-2.5 1.7-.9 2.9-3-.2L12 22l-2.4-1.8-3 .2-.9-2.9-2.5-1.7.9-2.9-.9-2.9 2.5-1.7.9-2.9 3 .2z" /><path d="M8 12.2l2.6 2.6L16 9.5" stroke="#121A0E" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>;
export const Switch = ({ on, onChange, label, sub }: { on: boolean; onChange: (v: boolean) => void; label: ReactNode; sub?: ReactNode }) => (
  <div className="flex items-center justify-between gap-6">
    <div><div className="text-[15px] font-semibold">{label}</div>{sub && <div className="text-[13px] text-ink-soft">{sub}</div>}</div>
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className={cx('flex h-8 w-[52px] flex-none rounded-full p-[3px] transition', on ? 'justify-end bg-army' : 'justify-start bg-cream-300')}>
      <span className={cx('h-[26px] w-[26px] rounded-full', on ? 'bg-onarmy' : 'bg-ink')} />
    </button>
  </div>
);
export const Segmented = <K extends string>({ value, onChange, items }: { value: K; onChange: (v: K) => void; items: readonly (readonly [K, ReactNode])[] }) => (
  <div role="radiogroup" className="flex gap-2">
    {items.map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={value === k} onClick={() => onChange(k)} className={cx('flex h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border text-[13px] font-semibold transition', value === k ? 'border-ink bg-cream-100 text-ink' : 'border-cream-200 text-ink-soft hover:text-ink')}>{l}</button>)}
  </div>
);
export const Pills = <K extends string>({ value, onChange, items, multi }: { value: K | K[]; onChange: (v: K) => void; items: readonly (readonly [K, ReactNode])[]; multi?: boolean }) => (
  <div className="flex flex-wrap gap-2">
    {items.map(([k, l]) => { const on = multi ? (value as K[]).includes(k) : value === k; return <button key={k} type="button" aria-pressed={on} onClick={() => onChange(k)} className={cx('inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold transition', on ? 'border-army bg-army text-onarmy' : 'border-cream-300 text-ink hover:border-ink-soft')}>{on && multi && <Ic.Check width="14" height="14" />}{l}</button>; })}
  </div>
);
export const Radio = ({ on }: { on: boolean }) => <span className={cx('grid h-5 w-5 shrink-0 place-items-center rounded-full transition', on ? 'bg-army' : 'ring-2 ring-inset ring-cream-300')}>{on && <span className="h-2 w-2 rounded-full bg-onarmy" />}</span>;
export type TabItem<K extends string> = readonly [K, ReactNode, number?];
export const Tabs = <K extends string>({ value, onChange, items, className }: { value: K; onChange: (v: K) => void; items: readonly TabItem<K>[]; className?: string }) => (
  <div role="tablist" className={cx('no-scrollbar flex gap-5 overflow-x-auto border-b border-cream-300', className)}>
    {items.map(([k, l, n]) => (
      <button key={k} type="button" role="tab" aria-selected={value === k} onClick={() => onChange(k)} className={cx('-mb-px inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap border-b-[1.5px] text-[12px] font-semibold transition', value === k ? 'border-army text-army' : 'border-transparent text-ink-soft hover:text-ink')}>
        {l}{n ? <span className="grid h-4 min-w-4 place-items-center rounded-full bg-ember px-1 text-[10px] font-bold text-white">{n}</span> : null}
      </button>
    ))}
  </div>
);
/** a product's picture, or a Listiegram made-up cover with its name when there is none */
export const ProductArt = ({ p, className }: { p: { img?: string | null; kind?: string; name?: string; id?: string; category?: string; art?: string; company?: { name: string } | null }; className?: string; k?: string; fit?: number | string }) =>
  p.img ? <div className={cx('overflow-hidden', className)}><img src={p.img} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" /></div>
    : <Cover name={p.name || 'Product'} sub={p.company?.name} kind={p.kind} seed={p.id} className={className} />;
export const Empty = ({ icon, title, text, action }: { icon?: ReactNode; title: ReactNode; text?: ReactNode; action?: ReactNode }) => (
  <div className="flex flex-col items-center px-6 py-12 text-center">
    {icon && <span className="mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-cream-100 text-army">{icon}</span>}
    <div className="font-display text-[24px] uppercase leading-none">{title}</div>
    {text && <p className="mt-2 max-w-xs text-[14px] text-ink-soft">{text}</p>}
    {action && <div className="mt-5">{action}</div>}
  </div>
);
export const Spinner = ({ className }: { className?: string }) => <div className={cx('grid h-32 place-items-center', className)}><span className="h-7 w-7 animate-spin rounded-full border-2 border-cream-200 border-t-army" /></div>;
/** a bottom sheet on phones, a dialog on wider screens. Escape or the backdrop closes it. */
export function Sheet({ open, onClose, title, sub, children, footer }: { open: boolean; onClose: () => void; title?: ReactNode; sub?: ReactNode; children?: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const f = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', f); const o = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { removeEventListener('keydown', f); document.body.style.overflow = o; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <button aria-label="Close" className="fade-in absolute inset-0 bg-black/60" onClick={onClose} />
      <section role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined} className="sheet-in relative flex max-h-[90dvh] w-full max-w-[480px] flex-col rounded-t-[28px] border-t border-cream-200 bg-paper pb-[env(safe-area-inset-bottom)] sm:rounded-[28px] sm:border">
        <span className="mx-auto mt-2 h-[5px] w-10 flex-none rounded-full bg-cream-300 sm:hidden" />
        <div className="flex items-start justify-between gap-4 px-5 pb-2 pt-4"><div className="min-w-0"><h2 className="font-display text-[26px] uppercase leading-none text-ink">{title}</h2>{sub && <p className="mt-1.5 text-[13px] text-ink-soft">{sub}</p>}</div><IconButton size="sm" tone="soft" label="Close" onClick={onClose}><Ic.X width="18" height="18" /></IconButton></div>
        <div className="flex flex-col gap-5 overflow-y-auto px-5 pb-6 pt-3">{children}</div>
        {footer && <div className="flex flex-col gap-2 border-t border-cream-200 px-5 py-4 pb-[max(16px,env(safe-area-inset-bottom))]">{footer}</div>}
      </section>
    </div>
  );
}
export function Toast({ t }: { t: ToastT }) {
  const last = useRef(t); if (t) last.current = t;   // keep the text while it fades out
  return (
    <div role="status" className={cx('pointer-events-none fixed left-1/2 top-[max(16px,env(safe-area-inset-top))] z-[60] flex w-max max-w-[90vw] -translate-x-1/2 items-center gap-2.5 rounded-2xl border border-cream-300 bg-cream-100/95 py-3 pl-3.5 pr-5 text-[14px] font-semibold text-ink shadow-[0_24px_60px_-20px_rgb(0_0_0/.7)] backdrop-blur transition-all duration-200', t ? 'translate-y-0 opacity-100' : '-translate-y-3 opacity-0')}>
      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-army text-onarmy"><Ic.Check width="14" height="14" /></span>{last.current?.m}
    </div>
  );
}

/* ---------- page layout ----------
   Main tabs (Feed, Create, Chats, Profile) have no top bar: the title sits in the page, and the floating nav sits over the bottom.
   Pushed pages (offer, product, a create flow) get Listiegram's slim sticky back bar and an action bar at the bottom; the nav hides on them. */
export const W = { narrow: 'max-w-[720px]', wide: 'max-w-[1120px]' };
export function Page({ crumb, onBack, right, sub, children, width = 'wide', bar, barDesktop = false }: { crumb?: ReactNode; onBack?: () => void; right?: ReactNode; sub?: ReactNode; children?: ReactNode; width?: keyof typeof W; bar?: ReactNode; barDesktop?: boolean }) {
  const pushed = !!onBack;
  return (
    <div className="flex h-full min-h-0 flex-col bg-cream-50">
      {pushed && (
        <header className="z-10 flex h-[62px] shrink-0 items-center bg-cream-50/90 pt-[env(safe-area-inset-top)] backdrop-blur">
          <div className={cx('mx-auto flex w-full items-center gap-2 px-4 sm:px-8', W[width])}>
            <button onClick={onBack} aria-label="Back" className="-ml-2 grid h-11 w-11 place-items-center rounded-full text-ink transition hover:bg-white/5"><Ic.Back width="22" height="22" /></button>
            <h1 className="min-w-0 flex-1 [overflow-wrap:anywhere] text-[16px] font-bold">{crumb}</h1>{right}
          </div>
        </header>
      )}
      {sub && <div className="shrink-0 bg-cream-50"><div className={cx('mx-auto w-full px-4 sm:px-8', W[width])}>{sub}</div></div>}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className={cx('mx-auto w-full px-4 sm:px-8', W[width], pushed ? 'pt-3 sm:pt-6' : 'pt-[max(20px,env(safe-area-inset-top))] sm:pt-12', bar ? 'pb-10' : 'pb-32 lg:pb-12')}>{children}</div>
      </div>
      {bar && <div className={cx('shrink-0 border-t border-cream-200 bg-cream-50/95 pb-[env(safe-area-inset-bottom)] backdrop-blur', !barDesktop && 'lg:hidden')}><div className={cx('mx-auto flex w-full items-center gap-3 px-4 py-3 sm:px-8', W[width])}>{bar}</div></div>}
    </div>
  );
}
/** a page headline in Listiegram's poster type: Anton caps, with an italic line under it */
export const PageTitle = ({ eyebrow, h, tag, p, right, className }: { eyebrow?: ReactNode; h: ReactNode; tag?: ReactNode; p?: ReactNode; right?: ReactNode; className?: string }) => (
  <div className={cx('mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-end sm:justify-between', className)}>
    <div className="min-w-0">
      {eyebrow && <div className="mb-2">{eyebrow}</div>}
      <h1 className="font-display text-[40px] uppercase leading-[.95] text-ink sm:text-[52px]">{h}</h1>
      {tag && <p className="mt-1 font-italic text-[26px] italic leading-tight text-ink-soft sm:text-[30px]">{tag}</p>}
      {p && <p className="mt-3 max-w-xl text-[14px] leading-relaxed text-ink-soft">{p}</p>}
    </div>
    {right}
  </div>
);
