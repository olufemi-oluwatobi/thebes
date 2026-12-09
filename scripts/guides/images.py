# Renders 1200x630 hero/share images for each guide into public/guides/img
import json, os, html
from playwright.sync_api import sync_playwright
root = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
pages = json.load(open(os.path.join(os.path.dirname(__file__), 'pages.json')))
fonts = 'file://' + root + '/public/fonts/'
art = {  # simple shapes per guide
 'how-to-self-publish-a-book': '<div class="book b1"></div><div class="book b2"></div><div class="book b3"></div>',
 'self-publishing-sites-and-communities': ''.join(f'<div class="dot" style="left:{x}px;top:{y}px;width:{s}px;height:{s}px"></div>' for x,y,s in [(60,40,120),(210,150,90),(40,230,80),(170,300,130),(320,40,70)]),
 'booktok-accounts-for-book-promotion': '<div class="phone"><div class="play"></div></div><div class="book b4"></div>',
}
with sync_playwright() as pw:
    b = pw.chromium.launch(); pg = b.new_page(viewport={'width':1200,'height':630})
    for p in pages:
        tmp=f'{root}/public/guides/img/_tmp.html'; open(tmp,'w').write(f'''<html><head><style>
@font-face{{font-family:LB;font-weight:700;src:url({fonts}libre-baskerville-latin-700-normal.woff2)}}
@font-face{{font-family:I;font-weight:700;src:url({fonts}inter-latin-700-normal.woff2)}}
body{{margin:0;width:1200px;height:630px;background:#26331F;font-family:I;position:relative;overflow:hidden}}
.k{{position:absolute;left:72px;top:72px;color:#CBD6A8;letter-spacing:.14em;font-size:22px;text-transform:uppercase}}
h1{{position:absolute;left:72px;top:120px;width:640px;margin:0;font:700 56px/1.18 LB;color:#fff}}
.f{{position:absolute;left:72px;bottom:64px;color:#E7E9DF;font-size:26px}}
.f b{{color:#CBD6A8}}
.art{{position:absolute;right:60px;top:110px;width:420px;height:420px}}
.book{{position:absolute;border-radius:10px;background:#5B6F40;border:3px solid #CBD6A8}}
.b1{{left:40px;top:80px;width:110px;height:300px}}.b2{{left:170px;top:40px;width:120px;height:340px;background:#CBD6A8}}.b3{{left:310px;top:120px;width:90px;height:260px}}
.b4{{left:250px;top:160px;width:140px;height:210px;background:#CBD6A8;transform:rotate(10deg)}}
.dot{{position:absolute;border-radius:50%;background:#5B6F40;border:3px solid #CBD6A8}}
.phone{{position:absolute;left:40px;top:10px;width:210px;height:400px;border-radius:32px;background:#5B6F40;border:4px solid #CBD6A8}}
.play{{position:absolute;left:80px;top:160px;border-left:60px solid #CBD6A8;border-top:38px solid transparent;border-bottom:38px solid transparent}}
</style></head><body><div class="k">{p["kicker"]}</div><h1>{html.escape(p["title"])}</h1>
<div class="art">{art.get(p["slug"],"")}</div><div class="f"><b>Gorilla Squad</b> · Grow it. Get paid.</div></body></html>'''); pg.goto('file://'+tmp)
        pg.wait_for_timeout(300)
        pg.screenshot(path=f'{root}/public/guides/img/{p["slug"]}.png')
    b.close(); os.remove(tmp)
print('ok')
