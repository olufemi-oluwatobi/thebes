import { useState } from 'react';
import type { ReactNode } from 'react';
import type { Product } from '../lib/types';
import { Ic, ProductArt, Card, cx } from './index';

// the product's images (uploaded), or our category art when there are none; a demo video tile when there is one
export function Gallery({ p, onDemo }: { p: Partial<Product> & { category: string }; onDemo: () => void }) {
  const imgs: (string | null)[] = p.images?.length ? p.images : [null];
  const [k, setK] = useState(0);
  const items: { src?: string | null; i?: number; video?: boolean }[] = [...imgs.map((src, i) => ({ src, i })), ...(p.videoUrl ? [{ video: true }] : [])];
  const cur = imgs[k] ?? imgs[0];
  return (
    <div className="flex flex-col gap-3">
      <div className="relative overflow-hidden rounded-[20px]">
        {cur ? <div className="grid aspect-[4/3] w-full place-items-center bg-cream-100"><img src={cur} alt="" className="h-full w-full object-cover" /></div>
          : <ProductArt p={{ ...p, img: null }} fit={0.42} className="aspect-[4/3] w-full" />}
        {p.videoUrl && <button onClick={onDemo} className="absolute bottom-4 left-4 inline-flex h-10 items-center gap-2 rounded-full bg-paper pl-1.5 pr-4 text-small font-semibold text-ink transition hover:scale-[1.02]"><span className="grid h-7 w-7 place-items-center rounded-full bg-army text-onarmy"><Ic.Play width="12" height="12" /></span>Watch demo</button>}
      </div>
      {items.length > 1 && (
        <div className="no-scrollbar -m-1 flex gap-3 overflow-x-auto p-1">
          {items.map((it, i) => (
            <button key={i} onClick={() => it.video ? onDemo() : setK(it.i ?? 0)} className={cx('relative h-[72px] w-[96px] shrink-0 overflow-hidden rounded-2xl bg-cream-100 transition', !it.video && k === it.i ? '' : 'opacity-55 hover:opacity-100')}>
              {it.src ? <img src={it.src} alt="" className="h-full w-full object-cover" /> : <ProductArt p={{ ...p, img: null }} fit={0.5} className="h-full w-full" />}
              {it.video && <span className="absolute inset-0 grid place-items-center bg-black/35 text-white"><span className="grid h-8 w-8 place-items-center rounded-full bg-white/90 text-army"><Ic.Play width="12" height="12" /></span></span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
export const Steps = ({ title, sub, steps }: { title: ReactNode; sub?: ReactNode; steps: [string, string][] }) => (
  <Card title={title} sub={sub}>
    <ol className="grid gap-5 sm:grid-cols-3 sm:gap-4">
      {steps.map(([h, t], i) => (
        <li key={h} className="flex gap-3 sm:flex-col sm:gap-3"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-army text-small font-bold text-onarmy">{i + 1}</span><div><div className="text-body font-semibold">{h}</div><div className="mt-0.5 text-small text-ink-soft">{t}</div></div></li>
      ))}
    </ol>
  </Card>
);
export const Player = ({ src, sub }: { src?: string | null; sub?: ReactNode }) => (
  <div>{src ? <video src={src} controls playsInline className="aspect-video w-full rounded-2xl bg-black" /> : <div className="grid aspect-video place-items-center rounded-2xl bg-cream-100 text-small text-ink-soft">No video</div>}{sub && <div className="mt-3 text-small text-ink-soft">{sub}</div>}</div>
);
