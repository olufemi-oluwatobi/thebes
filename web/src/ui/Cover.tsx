import { useEffect, useRef, useState } from 'react';
import { cover, loadFonts, type CardItem } from '../render/draw';
import { itemKind } from '../lib/cards';

/** Listiegram's made-up cover (a colour, a shape, the name in poster type), for a product with no photo. Fills its parent. */
export function Cover({ name, sub, kind, seed, className = '' }: { name: string; sub?: string | null; kind?: string; seed?: string; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => { let on = true; void loadFonts().then(() => on && setReady(true)); return () => { on = false; }; }, []);
  useEffect(() => {
    const cv = ref.current; if (!cv || !ready) return;
    const paint = () => {
      const r = cv.getBoundingClientRect(); if (!r.width || !r.height) return;
      const dpr = Math.min(devicePixelRatio || 1, 2), w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
      cv.width = w; cv.height = h;
      drawCover(cv.getContext('2d')!, w, h, { title: name, creator: sub || null, note: null, image: null, kind: itemKind(kind), seed: seed || name });
    };
    paint();
    const ro = new ResizeObserver(paint); ro.observe(cv);
    return () => ro.disconnect();
  }, [ready, name, sub, kind, seed]);
  return <div className={'relative overflow-hidden ' + className}><canvas ref={ref} role="img" aria-label={name} className="absolute inset-0 block h-full w-full" /></div>;
}

export function drawCover(ctx: CanvasRenderingContext2D, w: number, h: number, it: CardItem) {
  ctx.clearRect(0, 0, w, h);
  cover(ctx, it, new Map(), 0, 0, w, h, 0, Math.max(1, w / 400), false);
}

/** a still made-up cover as an image file, for "use a sample image" on a product */
export async function coverImage(name: string, kind?: string, w = 1200, h = 900): Promise<File> {
  await loadFonts();
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  drawCover(cv.getContext('2d')!, w, h, { title: name, creator: null, note: null, image: null, kind: itemKind(kind), seed: name });
  return new Promise((res, rej) => cv.toBlob((b) => b ? res(new File([b], 'sample.png', { type: 'image/png' })) : rej(new Error('no image')), 'image/png'));
}
