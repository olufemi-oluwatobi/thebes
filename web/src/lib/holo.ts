// Holo tiles: Listiegram's foil card stock with a bold ink icon on it and a sheen that drifts across.
// Icons are drawn in a 100 × 100 box as layers: 'fill' adds ink, 'cut' punches the foil back through.
import { foilFallback, foilFrame } from './foil';

type Layer = ['fill' | 'cut', string];
const circle = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${r * 2} 0a${r} ${r} 0 1 0 ${-r * 2} 0z`;
const rrect = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(h - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}z`;

export const ICONS: Record<string, Layer[]> = {
  // physical product: a bottle with a label
  bottle: [
    ['fill', rrect(41, 6, 18, 12, 3)],
    ['fill', 'M40 20h20v8c9 4 13 10 13 18v38a10 10 0 0 1-10 10H37a10 10 0 0 1-10-10V46c0-8 4-14 13-18z'],
    ['cut', rrect(34, 50, 32, 24, 4)],
    ['fill', rrect(40, 56, 20, 4, 2)], ['fill', rrect(40, 64, 13, 4, 2)],
  ],
  // software: an app window with a chart
  dashboard: [
    ['fill', rrect(6, 14, 88, 64, 9)],
    ['cut', rrect(6, 27, 88, 3, 0)],
    ['cut', circle(15, 21, 2.6)], ['cut', circle(23, 21, 2.6)], ['cut', circle(31, 21, 2.6)],
    ['cut', rrect(18, 52, 10, 18, 2)], ['cut', rrect(34, 42, 10, 28, 2)], ['cut', rrect(50, 56, 10, 14, 2)], ['cut', rrect(66, 38, 16, 32, 2)],
    ['fill', rrect(36, 84, 28, 6, 3)],
  ],
  // ebook: an open book
  book: [
    ['fill', 'M48 26C38 18 22 15 6 17v60c16-2 32 1 42 9z'],
    ['fill', 'M52 26c10-8 26-11 42-9v60c-16-2-32 1-42 9z'],
    ['cut', 'M14 30c9-1 18 1 25 5v4c-7-4-16-6-25-5z'], ['cut', 'M14 42c9-1 18 1 25 5v4c-7-4-16-6-25-5z'],
    ['cut', 'M86 30c-9-1-18 1-25 5v4c7-4 16-6 25-5z'], ['cut', 'M86 42c-9-1-18 1-25 5v4c7-4 16-6 25-5z'],
  ],
  // course: a screen with a play button
  course: [
    ['fill', rrect(4, 14, 92, 62, 9)],
    ['cut', 'M41 31l25 14-25 14z'],
    ['fill', rrect(28, 84, 44, 6, 3)],
  ],
  // newsletter: an envelope
  newsletter: [
    ['fill', rrect(6, 22, 88, 58, 9)],
    ['cut', 'M12 30l38 27 38-27v7L50 64 12 37z'],
  ],
  // playlist or music: two beamed notes
  music: [
    ['fill', circle(26, 74, 13)], ['fill', circle(70, 66, 13)],
    ['fill', rrect(33, 24, 6, 50, 2)], ['fill', rrect(77, 16, 6, 50, 2)],
    ['fill', 'M33 22l50-9v13l-50 9z'],
  ],
  // service: a briefcase
  service: [
    ['fill', 'M38 14h24a6 6 0 0 1 6 6v10h-7v-9H39v9h-7V20a6 6 0 0 1 6-6z'],
    ['fill', rrect(5, 30, 90, 56, 9)],
    ['cut', rrect(5, 52, 90, 4, 0)],
    ['cut', rrect(42, 46, 16, 16, 3)], ['fill', rrect(46, 50, 8, 8, 2)],
  ],
  // anything else: a spark
  spark: [
    ['fill', 'M46 8C49 36 60 47 88 50C60 53 49 64 46 92C43 64 32 53 4 50C32 47 43 36 46 8z'],
    ['fill', 'M82 6c1.4 8 4 10.6 12 12c-8 1.4-10.6 4-12 12c-1.4-8-4-10.6-12-12c8-1.4 10.6-4 12-12z'],
  ],
};
export const iconKey = (k?: string | null) => (k && ICONS[k] ? k : 'spark');

const paths = new Map<string, [Layer[0], Path2D][]>();
const layersOf = (k: string) => {
  let p = paths.get(k);
  if (!p) { p = ICONS[iconKey(k)].map(([op, d]) => [op, new Path2D(d)]); paths.set(k, p); }
  return p;
};
let scratch: HTMLCanvasElement | null = null;

export interface HoloOpts {
  /** icon size as a share of the shorter side */ size?: number;
  /** icon centre, as a share of the width and height */ cx?: number; cy?: number;
  /** ink colour of the icon */ ink?: string;
}

/** Draw one holo tile into ctx at w × h device pixels. t: seconds on the clock (foil drift and sheen). */
export function drawHolo(ctx: CanvasRenderingContext2D, w: number, h: number, icon: string, t: number, o: HoloOpts = {}) {
  const { size = 0.5, cx = 0.5, cy = 0.5, ink = '#15131e' } = o;
  // the card stock
  const f = foilFrame(w, h, t, 0);
  if (f) ctx.drawImage(f, 0, 0, w, h); else foilFallback(ctx, w, h, t, 0);
  // the icon, in ink, with its cut-outs showing the foil underneath
  const s = Math.min(w, h) * size, x = w * cx - s / 2, y = h * cy - s / 2;
  scratch = scratch || document.createElement('canvas');
  const sz = Math.ceil(s) + 2;
  if (scratch.width < sz || scratch.height < sz) { scratch.width = Math.max(scratch.width, sz); scratch.height = Math.max(scratch.height, sz); }
  const g = scratch.getContext('2d')!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, scratch.width, scratch.height);
  g.setTransform(s / 100, 0, 0, s / 100, 1, 1);
  for (const [op, p] of layersOf(icon)) {
    g.globalCompositeOperation = op === 'fill' ? 'source-over' : 'destination-out';
    g.fillStyle = ink;
    g.fill(p);
  }
  g.globalCompositeOperation = 'source-over';
  ctx.save();
  ctx.globalAlpha = 0.92;
  ctx.drawImage(scratch, 0, 0, sz, sz, x - 1, y - 1, sz, sz);
  ctx.restore();
  // the sheen: a soft diagonal band of light that drifts across
  const pos = ((t * 0.18) % 1.8) - 0.4;
  const sh = ctx.createLinearGradient(w * (pos - 0.3), h * (pos - 0.3) * 0.6, w * (pos + 0.3), h * (pos + 0.3) * 0.6);
  sh.addColorStop(0, 'rgba(255,255,255,0)'); sh.addColorStop(0.5, 'rgba(255,255,255,.45)'); sh.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sh;
  ctx.fillRect(0, 0, w, h);
}

/** A still holo tile as an image file, for "use a sample image" on a product. */
export function holoImage(icon: string, w = 1200, h = 900): Promise<File> {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  drawHolo(cv.getContext('2d')!, w, h, icon, 2.2, { size: 0.46 });
  return new Promise((res, rej) => cv.toBlob((b) => b ? res(new File([b], 'sample.png', { type: 'image/png' })) : rej(new Error('no image')), 'image/png'));
}
