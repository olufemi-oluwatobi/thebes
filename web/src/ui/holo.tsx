import { useEffect, useRef, type ReactNode } from 'react';
import { drawHolo, type HoloOpts } from '../lib/holo';

// One clock for every holo tile on screen: tiles that are visible redraw about 24 times a second.
// With reduced motion, or when the tab is hidden, they hold still.
type Tile = { paint: (t: number) => void; on: boolean };
const tiles = new Set<Tile>();
const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
let raf = 0, last = 0;
const tick = (now: number) => {
  raf = 0;
  if (document.hidden) return;
  if (now - last > 40) { last = now; for (const x of tiles) if (x.on) x.paint(now / 1000); }
  if ([...tiles].some(x => x.on)) raf = requestAnimationFrame(tick);
};
const wake = () => { if (!still && !raf) raf = requestAnimationFrame(tick); };
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', wake);

/** A holo tile: foil card stock, an ink icon, a sheen. Fills its parent; put text on top with children. */
export function Holo({ icon, className = '', children, label, ...o }: HoloOpts & { icon: string; className?: string; children?: ReactNode; label?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = icon + JSON.stringify(o);
  useEffect(() => {
    const cv = ref.current; if (!cv) return;
    const paint = (t: number) => {
      const r = cv.getBoundingClientRect(); if (!r.width || !r.height) return;
      const dpr = Math.min(devicePixelRatio || 1, 2), w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      drawHolo(cv.getContext('2d')!, w, h, icon, t, o);
    };
    const tile: Tile = { paint, on: false };
    tiles.add(tile);
    paint(2.2);
    const io = new IntersectionObserver(([e]) => { tile.on = !!e?.isIntersecting; if (tile.on) wake(); });
    io.observe(cv);
    const ro = new ResizeObserver(() => paint(still ? 2.2 : performance.now() / 1000));
    ro.observe(cv);
    return () => { tiles.delete(tile); io.disconnect(); ro.disconnect(); };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={'relative overflow-hidden ' + className}>
      <canvas ref={ref} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} className="absolute inset-0 block h-full w-full" />
      {/* a faint edge, like printed card stock */}
      <span className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-inset ring-white/15" />
      {children && <div className="relative h-full">{children}</div>}
    </div>
  );
}
