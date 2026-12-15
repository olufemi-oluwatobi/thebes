// A small valid EPUB 3 for tests: a cover page, a copyright page, three chapters (one with an image, a script and a
// link to another chapter), a nav document and an NCX.
import { zipSync, strToU8 } from 'fflate';
const para = (n) => Array.from({ length: n }, (_, i) => `<p>Sentence ${i + 1} of a long chapter about the journey home, with enough words to count as real text for the excerpt.</p>`).join('');
export function makeEpub({ title = 'The Long Way Home', author = 'Ada Writer' } = {}) {
  const ch = (n, body) => `<?xml version="1.0" encoding="utf-8"?><!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Ch ${n}</title><style>p{color:red}</style><script>alert(1)</script></head><body>${body}</body></html>`;
  const files = {
    mimetype: [strToU8('application/epub+zip'), { level: 0 }],
    'META-INF/container.xml': strToU8('<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'),
    'OEBPS/content.opf': strToU8(`<?xml version="1.0" encoding="utf-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">urn:x</dc:identifier><dc:title>${title}</dc:title><dc:creator>${author}</dc:creator><dc:language>en</dc:language></metadata>
<manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/><item id="cover" href="text/cover.xhtml" media-type="application/xhtml+xml"/><item id="copy" href="text/copy.xhtml" media-type="application/xhtml+xml"/><item id="c1" href="text/c1.xhtml" media-type="application/xhtml+xml"/><item id="c2" href="text/c2.xhtml" media-type="application/xhtml+xml"/><item id="c3" href="text/c3.xhtml" media-type="application/xhtml+xml"/><item id="img" href="images/map.png" media-type="image/png"/></manifest>
<spine toc="ncx"><itemref idref="cover"/><itemref idref="copy"/><itemref idref="c1"/><itemref idref="c2"/><itemref idref="c3"/></spine></package>`),
    'OEBPS/nav.xhtml': strToU8('<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol><li><a href="text/c1.xhtml">Leaving</a></li><li><a href="text/c2.xhtml">The River</a></li><li><a href="text/c3.xhtml">Home</a></li></ol></nav></body></html>'),
    'OEBPS/toc.ncx': strToU8('<ncx><navMap><navPoint><navLabel><text>Leaving</text></navLabel><content src="text/c1.xhtml"/></navPoint></navMap></ncx>'),
    'OEBPS/text/cover.xhtml': strToU8(ch(0, '<h1>The Long Way Home</h1>')),
    'OEBPS/text/copy.xhtml': strToU8(ch(0, '<p>Copyright 2026 Ada Writer.</p>')),
    'OEBPS/text/c1.xhtml': strToU8(ch(1, `<h1 onclick="steal()">Leaving</h1>${para(40)}<p><img src="../images/map.png" alt="A map" onerror="x()"/></p><p><a href="c3.xhtml">skip to the end</a> or <a href="javascript:alert(2)">bad</a></p><form><input/></form>`)),
    'OEBPS/text/c2.xhtml': strToU8(ch(2, `<h1>The River</h1>${para(30)}`)),
    'OEBPS/text/c3.xhtml': strToU8(ch(3, `<h1>Home</h1>${para(20)}`)),
    'OEBPS/images/map.png': new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]),
  };
  return zipSync(files);
}
