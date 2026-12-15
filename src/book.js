// Books for the free library (docs/library.md): an EPUB read into clean chapters for the web reader, and EPUB or PDF
// downloads stamped with sponsor, "pay what you want" and review pages whose links come back to us.
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import { PDFDocument, PDFPage, StandardFonts, rgb, PDFName, PDFString } from 'pdf-lib';

const attr = (tag, name) => { const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(tag); return m ? (m[2] ?? m[3]) : null; };
const dirOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/') + 1) : '');
// "OEBPS/text/" + "../images/a.png" → "OEBPS/images/a.png"
export function joinPath(base, rel) {
  const out = [];
  for (const part of (base + rel.split('#')[0]).split('/')) { if (part === '..') out.pop(); else if (part && part !== '.') out.push(part); }
  return out.join('/');
}
const decode = (s) => String(s || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
export const textOf = (html) => decode(String(html).replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(p|div|h\d|li|blockquote)>/gi, '\n').replace(/<[^>]+>/g, ' ')).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim();

// ---------- clean HTML: only reading tags and safe attributes survive ----------
const KEEP = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'em', 'strong', 'b', 'i', 'u', 's', 'a', 'img', 'blockquote', 'ul', 'ol', 'li', 'br', 'hr', 'span', 'div', 'section',
  'figure', 'figcaption', 'table', 'thead', 'tbody', 'tr', 'td', 'th', 'sup', 'sub', 'code', 'pre', 'small', 'cite', 'q', 'abbr', 'dl', 'dt', 'dd', 'aside', 'header', 'footer']);
const VOID = new Set(['img', 'br', 'hr']);
/** a chapter's body, cleaned: scripts, styles, forms, frames and event handlers gone; images and links rewritten by the callbacks */
export function cleanHtml(html, { img = () => null, link = () => null } = {}) {
  let b = /<body[^>]*>([\s\S]*)<\/body>/i.exec(html)?.[1] ?? html;
  b = b.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style|iframe|object|embed|form|svg|math|noscript|template|head|title|link|meta|audio|video|canvas)\b[\s\S]*?(<\/\1\s*>|$)/gi, '');
  return b.replace(/<\s*(\/?)\s*([a-zA-Z][\w:-]*)([^>]*)>/g, (_, close, name, rest) => {
    const t = name.toLowerCase().replace(/^.*:/, '');
    if (!KEEP.has(t)) return '';
    if (close) return VOID.has(t) ? '' : `</${t}>`;
    const keep = [];
    const id = attr(rest, 'id'); if (id && /^[\w-]{1,60}$/.test(id)) keep.push(`id="${esc(id)}"`);
    if (t === 'img') { const src = img(attr(rest, 'src') || attr(rest, 'xlink:href') || ''); if (!src) return ''; keep.push(`src="${esc(src)}"`, `alt="${esc(decode(attr(rest, 'alt') || ''))}"`, 'loading="lazy"'); }
    if (t === 'a') { const href = link(decode(attr(rest, 'href') || '')); if (href) keep.push(`href="${esc(href)}"`, /^https?:/.test(href) ? 'rel="nofollow noopener" target="_blank"' : ''); }
    if (t === 'td' || t === 'th') for (const k of ['colspan', 'rowspan']) { const v = attr(rest, k); if (v && /^\d{1,2}$/.test(v)) keep.push(`${k}="${v}"`); }
    return `<${t}${keep.filter(Boolean).map((k) => ' ' + k).join('')}${VOID.has(t) ? ' /' : ''}>`;
  });
}

// ---------- reading an EPUB ----------
/** { title, author, lang, chapters: [{ n, title, html, words }], images: { path: bytes }, excerpt } */
// a heading-less page is named by its first words: "Copyright 2026 Ada Writer", not "Part 2"
const short = (t) => { t = t.trim().split(/(?<=[.!?])\s/)[0].replace(/[.!?]$/, ''); return t.length <= 48 ? t : t.slice(0, 45).replace(/\s\S*$/, '') + '…'; };

export function readEpub(bytes, { imageUrl = (p) => p } = {}) {
  const z = unzipSync(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  const file = (p) => z[p] || z[Object.keys(z).find((k) => k.toLowerCase() === p.toLowerCase())];
  const txt = (p) => { const f = file(p); return f ? strFromU8(f) : null; };
  const container = txt('META-INF/container.xml'); if (!container) throw new Error('not an EPUB: META-INF/container.xml is missing');
  const opfPath = attr(/<rootfile\b[^>]*>/i.exec(container)?.[0] || '', 'full-path'); const opf = opfPath && txt(opfPath);
  if (!opf) throw new Error('not an EPUB: the package file is missing');
  const base = dirOf(opfPath);
  const meta = (tag) => decode(new RegExp(`<dc:${tag}\\b[^>]*>([\\s\\S]*?)<\\/dc:${tag}>`, 'i').exec(opf)?.[1]?.replace(/<[^>]+>/g, '').trim() || '');
  const items = {}; for (const m of opf.matchAll(/<item\b[^>]*>/gi)) { const id = attr(m[0], 'id'); if (id) items[id] = { href: decode(attr(m[0], 'href') || ''), type: attr(m[0], 'media-type') || '', props: attr(m[0], 'properties') || '' }; }
  const spine = [...opf.matchAll(/<itemref\b[^>]*>/gi)].map((m) => ({ idref: attr(m[0], 'idref'), linear: attr(m[0], 'linear') !== 'no' })).filter((x) => items[x.idref] && x.linear);
  // chapter titles from the EPUB 3 nav or the EPUB 2 NCX
  const titles = {};
  const navItem = Object.values(items).find((i) => /\bnav\b/.test(i.props));
  const nav = navItem && txt(joinPath(base, navItem.href));
  if (nav) for (const m of nav.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) { const k = joinPath(dirOf(joinPath(base, navItem.href)), decode(m[1])); titles[k] ??= textOf(m[2]); }
  const ncxItem = Object.values(items).find((i) => /ncx/.test(i.type)); const ncx = ncxItem && txt(joinPath(base, ncxItem.href));
  if (ncx) for (const m of ncx.matchAll(/<navPoint\b[\s\S]*?<text>([\s\S]*?)<\/text>[\s\S]*?<content\b[^>]*src\s*=\s*["']([^"']+)["']/gi)) { const k = joinPath(dirOf(joinPath(base, ncxItem.href)), decode(m[2])); titles[k] ??= textOf(m[1]); }
  const order = spine.map((s, i) => ({ path: joinPath(base, items[s.idref].href), i }));
  const chapterOf = Object.fromEntries(order.map((o, i) => [o.path, i]));
  const images = {}, chapters = [];
  for (const { path: p } of order) {
    const raw = txt(p); if (raw == null) continue;
    const html = cleanHtml(raw, {
      img: (src) => { if (!src || /^(https?:|data:)/i.test(src)) return null; const ip = joinPath(dirOf(p), decode(src)); const f = file(ip); if (!f) return null; images[ip] = f; return imageUrl(ip); },
      link: (href) => { if (!href) return null; if (/^https?:\/\//i.test(href)) return href; if (/^(mailto:|javascript:|data:)/i.test(href)) return null; const t = chapterOf[joinPath(dirOf(p), href)]; return t == null ? null : `#c${t}`; },
    });
    const words = textOf(html).split(/\s+/).filter(Boolean).length;
    const h = /<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/i.exec(html);
    chapters.push({ n: chapters.length, path: p, title: titles[p] || (h ? textOf(h[1]) : '') || short(textOf(html)) || `Part ${chapters.length + 1}`, html, words });
  }
  if (!chapters.length) throw new Error('this EPUB has no chapters in its reading order');
  // the first stretch of real text (past the cover, title page and copyright), for the book's page
  const first = chapters.find((c) => c.words >= 300) || chapters.find((c) => c.words > 0) || chapters[0];
  const excerpt = textOf(first.html).split(/\s+/).slice(0, 1200).join(' ');
  return { title: meta('title'), author: meta('creator'), lang: meta('language') || 'en', chapters, images, excerpt, excerptChapter: first.n };
}

// ---------- the pages we add to a download ----------
/** slot → its page: { slot, heading, lines, button, url }. The house pages, and a sponsor's if the book has one. */
export function stampPages({ title, author, base, pid, gid, sponsor, pwyw }) {
  const go = (slot) => `${base}/go/${slot}/${encodeURIComponent(pid)}${gid ? '/' + encodeURIComponent(gid) : ''}`;
  const pages = [];
  pages.push(sponsor?.url && sponsor?.name
    ? { at: 'front', slot: 'sponsor', heading: `This free edition is brought to you by ${sponsor.name}`, lines: [sponsor.line || ''], button: sponsor.button || `Visit ${sponsor.name}`, url: go('sponsor') }
    : { at: 'front', slot: 'free', heading: 'This book is free', lines: [`${title}${author ? ' by ' + author : ''} is given away free on Gorilla Squad, with the author's permission.`, 'If it is worth something to you, you can pay what you want: the author gets most of it.'], button: 'Pay what you want', url: go('give') });
  if (pwyw) pages.push({ at: 'middle', slot: 'give', heading: 'Enjoying it?', lines: ['Free books stay free when readers chip in.', 'Pay what you want, from the price of a coffee.'], button: 'Pay what you want', url: go('give') });
  pages.push({ at: 'end', slot: 'review', heading: 'You finished it', lines: [`What did you think of ${title}? A review helps the next reader find it.`], button: 'Rate and review it', url: go('review') });
  if (pwyw) pages.push({ at: 'end', slot: 'give', heading: 'Pay what you want', lines: ['You read it free. If it was worth something to you, the author would be glad of it.'], button: 'Pay what you want', url: go('give') });
  pages.push({ at: 'end', slot: 'list', heading: 'Wrote a book?', lines: ['List it free on Gorilla Squad: we put it in front of readers, and you keep what they pay.'], button: 'List your book', url: go('list') });
  return pages;
}

// ---------- stamping an EPUB ----------
const pageXhtml = (pg, lang) => `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${esc(lang)}" xml:lang="${esc(lang)}">
<head><meta charset="utf-8"/><title>${esc(pg.heading)}</title>
<style>body{font-family:serif;text-align:center;padding:12% 8% 0;line-height:1.5} h1{font-size:1.5em;margin:0 0 1em} p{margin:0 0 .8em}
a.btn{display:inline-block;margin-top:1.4em;padding:.7em 1.3em;border:2px solid #26331F;border-radius:999px;color:#26331F;font-weight:bold;text-decoration:none} .small{margin-top:2.5em;font-size:.8em;color:#666}</style></head>
<body><section epub:type="${pg.slot === 'sponsor' ? 'preface' : 'appendix'}"><h1>${esc(pg.heading)}</h1>${pg.lines.filter(Boolean).map((l) => `<p>${esc(l)}</p>`).join('')}
<p><a class="btn" href="${esc(pg.url)}">${esc(pg.button)}</a></p><p class="small">${esc(pg.url.replace(/^https?:\/\//, '').split('/go/')[0])}</p></section></body></html>`;

/** the EPUB with the pages added at the front (after the cover), in the middle and at the end of its reading order */
export function stampEpub(bytes, pages) {
  const z = unzipSync(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  const container = strFromU8(z['META-INF/container.xml']);
  const opfPath = attr(/<rootfile\b[^>]*>/i.exec(container)[0], 'full-path'), base = dirOf(opfPath);
  let opf = strFromU8(z[opfPath]);
  const lang = /<dc:language\b[^>]*>([^<]*)</i.exec(opf)?.[1]?.trim() || 'en';
  const refs = [...opf.matchAll(/<itemref\b[^>]*>/gi)];
  const n = refs.length, at = { front: Math.min(1, n), middle: Math.floor(n / 2), end: n };
  const add = { front: [], middle: [], end: [] }, manifest = [];
  pages.forEach((pg, k) => {
    const id = `gs-${pg.slot}-${k}`, href = `gorilla-squad/${id}.xhtml`;
    z[base + href] = strToU8(pageXhtml(pg, lang));
    manifest.push(`<item id="${id}" href="${href}" media-type="application/xhtml+xml"/>`);
    add[pg.at].push(`<itemref idref="${id}"/>`);
  });
  opf = opf.replace(/<\/manifest>/i, manifest.join('') + '</manifest>');
  // put each group before the itemref at its place (or before </spine> at the end), last place first so offsets hold
  const spineRefs = [...opf.matchAll(/<itemref\b[^>]*>/gi)];
  const spot = (i) => (i < spineRefs.length ? spineRefs[i].index : opf.search(/<\/spine>/i));
  for (const where of ['end', 'middle', 'front']) { if (!add[where].length) continue; const p = spot(at[where]); opf = opf.slice(0, p) + add[where].join('') + opf.slice(p); }
  z[opfPath] = strToU8(opf);
  // mimetype first and stored, as the EPUB rules require
  const out = { mimetype: [z.mimetype || strToU8('application/epub+zip'), { level: 0 }] };
  for (const [k, v] of Object.entries(z)) if (k !== 'mimetype') out[k] = v;
  return zipSync(out, { level: 6 });
}

// ---------- stamping a PDF ----------
const wrap = (font, text, size, width) => { const out = []; let line = ''; for (const w of String(text).split(/\s+/)) { const t = line ? line + ' ' + w : w; if (font.widthOfTextAtSize(t, size) > width && line) { out.push(line); line = w; } else line = t; } if (line) out.push(line); return out; };
const ascii = (s) => String(s).replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...').replace(/[^\x20-\x7E]/g, '');
/** the PDF with a page per stamp (the size of its first page), each with a clickable button */
export async function stampPdf(bytes, pages) {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: false, updateMetadata: false });
  const total = doc.getPageCount(); if (!total) return bytes;
  const { width: W, height: H } = doc.getPage(0).getSize();
  const reg = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold), ink = rgb(.15, .2, .12);
  const make = (pg) => {
    const page = PDFPage.create(doc); page.setSize(W, H); const s = Math.min(W, H) / 612, mx = 60 * s, tw = W - 2 * mx; let y = H * .66;
    for (const l of wrap(bold, ascii(pg.heading), 24 * s, tw)) { page.drawText(l, { x: (W - bold.widthOfTextAtSize(l, 24 * s)) / 2, y, size: 24 * s, font: bold, color: ink }); y -= 32 * s; }
    y -= 10 * s;
    for (const para of pg.lines.filter(Boolean)) { for (const l of wrap(reg, ascii(para), 13 * s, tw)) { page.drawText(l, { x: (W - reg.widthOfTextAtSize(l, 13 * s)) / 2, y, size: 13 * s, font: reg, color: ink }); y -= 19 * s; } y -= 8 * s; }
    const label = ascii(pg.button), bw = bold.widthOfTextAtSize(label, 14 * s) + 44 * s, bh = 36 * s, bx = (W - bw) / 2, by = y - 30 * s;
    page.drawRectangle({ x: bx, y: by, width: bw, height: bh, borderColor: ink, borderWidth: 2 * s, color: rgb(1, 1, 1) });
    page.drawText(label, { x: bx + 22 * s, y: by + 12 * s, size: 14 * s, font: bold, color: ink });
    const host = ascii(pg.url.replace(/^https?:\/\//, '').split('/go/')[0]);
    page.drawText(host, { x: (W - reg.widthOfTextAtSize(host, 10 * s)) / 2, y: by - 30 * s, size: 10 * s, font: reg, color: rgb(.45, .45, .45) });
    const link = doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [bx, by, bx + bw, by + bh], Border: [0, 0, 0], A: { Type: 'Action', S: 'URI', URI: PDFString.of(pg.url) } }));
    page.node.set(PDFName.of('Annots'), doc.context.obj([link]));
    return page;
  };
  const front = pages.filter((p) => p.at === 'front'), middle = pages.filter((p) => p.at === 'middle'), end = pages.filter((p) => p.at === 'end');
  for (const pg of end) doc.addPage(make(pg));
  const mid = Math.floor(total / 2);
  middle.slice().reverse().forEach((pg) => doc.insertPage(mid, make(pg)));
  front.slice().reverse().forEach((pg) => doc.insertPage(Math.min(1, total), make(pg)));
  return doc.save({ useObjectStreams: true });
}
