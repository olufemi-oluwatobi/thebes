#!/usr/bin/env python3
"""Builds the Gorilla Squad guides: static, search friendly pages in public/guides.
Run: python3 scripts/guides/build.py   (then scripts/guides/images.mjs renders their pictures)
Copy rule for these pages: no hyphens, no dashes, no ellipses in anything a reader sees."""
import html, json, os, re

SITE = 'https://gorillasquad.xyz'
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'guides')
UPDATED = '2026-12-09'
CTA = ('<aside class="cta"><h2>Sell it direct. Let the squad sell it for you.</h2>'
       '<p>List your book on Gorilla Squad, set the cut you are happy to give, and readers and creators share it with their own tracked link. '
       'We take the payment, deliver the book and pay everyone. You only pay when a copy sells.</p>'
       '<a class="btn" href="/app/#signin/feed">List your book</a></aside>')

def a(href, text):
    ext = href.startswith('http')
    return f'<a href="{href}"{" target=\"_blank\" rel=\"noopener\"" if ext else ""}>{text}</a>'

PAGES = [
  {
    'slug': 'how-to-self-publish-a-book',
    'title': 'How to self publish your book in 2026',
    'seo': 'How to Self Publish a Book in 2026: The Simple Step by Step Guide',
    'desc': 'How to self publish your book: finish and edit it, get a cover, pick where to sell, price it, launch it and get other people selling it for you. Plain steps, no fluff.',
    'kicker': 'Guide',
    'lead': 'You wrote the book. Now it has to reach readers. Here is the whole path, in the order that matters.',
    'body': f'''
<h2>1. Finish it, then get eyes on it</h2>
<p>Done is a draft you have read twice and someone else has read once. Get two or three beta readers who read your genre. Then pay for an edit if you can. A copy edit catches the typos. A developmental edit fixes the story. If money is tight, do the copy edit and lean on beta readers for the rest.</p>
<p>You can find editors and cover designers on {a('https://reedsy.com', 'Reedsy')}. It is a marketplace for book services, not a store.</p>

<h2>2. Get a cover that sells in your genre</h2>
<p>Readers judge the book by the cover. Look at the top 20 books in your category and notice the patterns. Your cover should look like it belongs there, only better. A thriller should look like a thriller. A romance should look like a romance.</p>

<h2>3. Format the inside</h2>
<p>You need an ebook file (EPUB) and, for print, a PDF interior. {a('https://www.draft2digital.com', 'Draft2Digital')} formats an ebook for free. Amazon has its own free tool, Kindle Create. Keep it clean: chapter headings, no fancy fonts, no huge images.</p>

<h2>4. Decide where to sell</h2>
<p>You have two roads.</p>
<ul>
<li><strong>Amazon only.</strong> Publish with {a('https://kdp.amazon.com', 'Kindle Direct Publishing')}. If you enrol the ebook in KDP Select you get Kindle Unlimited reads and promotions, but the ebook has to be exclusive to Amazon while you are in it.</li>
<li><strong>Wide.</strong> Publish on Amazon and everywhere else: Apple Books, Kobo, Barnes &amp; Noble, Google Play Books and libraries. An aggregator like Draft2Digital sends your ebook to most of them in one go. {a('https://www.ingramspark.com', 'IngramSpark')} gets your print book into bookstores and libraries.</li>
</ul>
<p>Most new authors start on Amazon because that is where readers browse. That is fine. Just do not stop there. See our list of {a('/guides/self-publishing-sites-and-communities/', 'self publishing sites and communities')}.</p>

<h2>5. Sell a direct edition too</h2>
<p>When someone buys on Amazon, Amazon owns the customer. You never learn who they are. Sell a direct edition as well, an ebook or PDF your readers buy from you. You keep far more of the price and you can reach those readers again for the next book.</p>
<p>On {a('/app/#feed', 'Gorilla Squad')} you upload the book, set the price, and we handle the payment and the download.</p>

<h2>6. Price it to get read</h2>
<p>Look at what books like yours cost in your genre and sit in that range. A first book priced low gets more readers. Readers who love book one buy book two at full price.</p>

<h2>7. Launch with people already waiting</h2>
<ul>
<li><strong>Collect readers before launch.</strong> Give away a free chapter in exchange for an email. That list is the only audience you own.</li>
<li><strong>Send advance copies.</strong> Give early copies to readers who will post an honest review in launch week.</li>
<li><strong>Reach out to BookTok and Bookstagram.</strong> Pick creators who read your genre and send a short, personal note. Here are {a('/guides/booktok-accounts-for-book-promotion/', 'BookTok accounts worth knowing')}.</li>
</ul>

<h2>8. Get other people selling it</h2>
<p>Ads burn money while you are still finding your audience. Word of mouth is cheaper and it lasts. Give readers and creators a real cut of every copy they sell through their link, something like 20 to 30 percent. You only pay when a copy sells. That is exactly what Gorilla Squad does.</p>

<h2>9. Write the next one</h2>
<p>The best marketing for your first book is your second book. Every new release sends readers back to the ones before it.</p>

<h2>Questions people ask</h2>
<h3>How much does it cost to self publish a book?</h3>
<p>Uploading to Amazon KDP, Draft2Digital and Kobo is free. What costs money is editing and the cover. You can publish for very little if you trade money for time, but a good cover is the one thing worth paying for.</p>
<h3>Can I sell on Amazon and on my own site at the same time?</h3>
<p>Yes, unless your ebook is enrolled in KDP Select, which asks for ebook exclusivity while you are enrolled. Print books are not affected. Check the current KDP Select terms before you enrol.</p>
<h3>How long does it take?</h3>
<p>Once the files are ready, a book can go live on most stores within a few days. The writing, editing and cover are what take time.</p>
<h3>How do I sell more copies?</h3>
<p>Readers find books through people they trust. Get your book into the hands of readers and creators who love your genre, and give them a reason to keep sharing it.</p>
''',
    'faq': [
      ('How much does it cost to self publish a book?', 'Uploading to Amazon KDP, Draft2Digital and Kobo is free. What costs money is editing and the cover.'),
      ('Can I sell on Amazon and on my own site at the same time?', 'Yes, unless your ebook is enrolled in KDP Select, which asks for ebook exclusivity while you are enrolled. Print books are not affected.'),
      ('How long does it take to self publish a book?', 'Once the files are ready, a book can go live on most stores within a few days. The writing, editing and cover take the time.'),
      ('How do I sell more copies of my self published book?', 'Get it into the hands of readers and creators who love your genre, and give them a reason to keep sharing it, such as a cut of every copy they sell.'),
    ],
  },
  {
    'slug': 'self-publishing-sites-and-communities',
    'title': 'Self publishing sites and communities worth your time',
    'seo': 'Best Self Publishing Sites and Author Communities (2026 List)',
    'desc': 'Where to publish your book and where self published authors hang out: Amazon KDP, IngramSpark, Draft2Digital, Kobo, Apple Books, Barnes & Noble Press, plus the communities that help you sell.',
    'kicker': 'List',
    'lead': 'Where to put your book, and where to find the people who will help you sell it.',
    'body': f'''
<h2>Where to publish</h2>
<div class="table"><table>
<thead><tr><th>Site</th><th>What it is</th><th>Use it for</th></tr></thead>
<tbody>
<tr><td>{a('https://kdp.amazon.com', 'Amazon KDP')}</td><td>Amazon's own publishing</td><td>Ebook and print on Amazon, the biggest bookstore there is</td></tr>
<tr><td>{a('https://www.ingramspark.com', 'IngramSpark')}</td><td>Print and ebook distributor</td><td>Getting print books into bookstores and libraries</td></tr>
<tr><td>{a('https://www.draft2digital.com', 'Draft2Digital')}</td><td>Ebook aggregator</td><td>One upload to Apple, Kobo, Barnes &amp; Noble, libraries and more. It merged with Smashwords in 2022</td></tr>
<tr><td>{a('https://www.kobo.com/writinglife', 'Kobo Writing Life')}</td><td>Kobo's publishing portal</td><td>Readers outside the US, especially Canada</td></tr>
<tr><td>{a('https://authors.apple.com', 'Apple Books for Authors')}</td><td>Apple's bookstore</td><td>iPhone and iPad readers</td></tr>
<tr><td>{a('https://press.barnesandnoble.com', 'Barnes &amp; Noble Press')}</td><td>Barnes &amp; Noble's publishing</td><td>Nook readers and B&amp;N print buyers</td></tr>
<tr><td>{a('https://play.google.com/books/publish', 'Google Play Books')}</td><td>Google's bookstore</td><td>Android readers worldwide</td></tr>
<tr><td>{a('https://publishdrive.com', 'PublishDrive')}</td><td>Ebook aggregator</td><td>Wide distribution with a subscription model</td></tr>
<tr><td>{a('https://www.lulu.com', 'Lulu')}</td><td>Print on demand</td><td>Print books, workbooks and special editions</td></tr>
<tr><td>{a('/app/#feed', 'Gorilla Squad')}</td><td>Direct sales plus marketers</td><td>Selling your ebook yourself while readers and creators sell it for a cut</td></tr>
</tbody></table></div>
<p>Need an editor or a cover designer? {a('https://reedsy.com', 'Reedsy')} is a marketplace of book professionals. It does not sell your book, it helps you make it.</p>
<p>New to all this? Start with {a('/guides/how-to-self-publish-a-book/', 'how to self publish your book')}.</p>

<h2>Where self published authors hang out</h2>
<ul class="cards">
<li><h3>{a('https://www.reddit.com/r/selfpublish/', 'r/selfpublish')}</h3><p>The busiest place on Reddit to ask about covers, pricing and marketing. Promotion goes in its weekly thread.</p></li>
<li><h3>{a('https://www.reddit.com/r/KDP/', 'r/KDP')}</h3><p>Everything Amazon KDP: uploads, royalties, ads and the odd account problem.</p></li>
<li><h3>{a('https://www.reddit.com/r/BookMarketing/', 'r/BookMarketing')}</h3><p>What is working right now to get books in front of readers.</p></li>
<li><h3>{a('https://www.reddit.com/r/indieauthors/', 'r/indieauthors')}</h3><p>A friendly space for independent authors to share wins and ask for help.</p></li>
<li><h3>{a('https://www.allianceindependentauthors.org', 'Alliance of Independent Authors')}</h3><p>A membership group for self published authors with guides, a watchdog list of bad services and a strong community.</p></li>
<li><h3>{a('https://absolutewrite.com/forums/', 'Absolute Write Water Cooler')}</h3><p>A long running writers forum, known for its threads warning about scam publishers and agents.</p></li>
<li><h3>{a('https://www.wattpad.com', 'Wattpad')}</h3><p>Post chapters for free, build readers as you write and see what hooks people.</p></li>
<li><h3>{a('https://www.royalroad.com', 'Royal Road')}</h3><p>Serial fiction, huge for fantasy and LitRPG. Many authors build a following here, then publish the book.</p></li>
<li><h3>{a('https://www.goodreads.com', 'Goodreads')}</h3><p>Where readers track and review books. Claim your author profile and join groups in your genre.</p></li>
<li><h3>{a('https://www.tiktok.com/tag/booktok', 'BookTok')}</h3><p>The biggest book discovery engine there is. See {a('/guides/booktok-accounts-for-book-promotion/', 'BookTok accounts you can reach out to')}.</p></li>
</ul>
<h2>How to use communities without getting banned</h2>
<p>Help first. Answer questions, share what worked for you, and only mention your book where the rules allow it. Read each community's rules before your first post. One honest, useful answer does more than ten links.</p>
''',
    'faq': [],
  },
  {
    'slug': 'booktok-accounts-for-book-promotion',
    'title': 'BookTok accounts you can reach out to about your book',
    'seo': 'BookTok Accounts to Reach Out to for Book Promotion (2026)',
    'desc': 'Popular BookTok creators by genre that authors can reach out to about their book, plus how to pitch them without being annoying. No paid promotion promised.',
    'kicker': 'List',
    'lead': 'BookTok sells books. Here are creators worth knowing, what they read, and how to reach out the right way.',
    'body': f'''
<p class="note">These creators are listed because they are popular and talk about books. We are not affiliated with any of them, and nobody here has agreed to promote anything. Reaching out is a request, not a deal. Follower counts change all the time, so check each profile yourself.</p>

<h2>Big accounts</h2>
<ul class="cards">
<li><h3>{a('https://www.tiktok.com/@cassiesbooktok', '@cassiesbooktok')}</h3><p>Cassie. One of the most followed book accounts on TikTok, with enthusiastic reviews across many genres.</p></li>
<li><h3>{a('https://www.tiktok.com/@morgannbook', '@morgannbook')}</h3><p>Morgann. Fast, trope driven picks across romance and fantasy, with a podcast too.</p></li>
<li><h3>{a('https://www.tiktok.com/@aymansbooks', '@aymansbooks')}</h3><p>Ayman Chaudhary. One of the best known BookTok creators, posting almost every day.</p></li>
<li><h3>{a('https://www.tiktok.com/@haleypham', '@haleypham')}</h3><p>Haley Pham. Started on lifestyle videos and became a major reading creator.</p></li>
<li><h3>{a('https://www.tiktok.com/@caitsbooks', '@caitsbooks')}</h3><p>Cait. Fantasy series and good looking book videos, plus her own book club.</p></li>
</ul>

<h2>By genre</h2>
<ul class="cards">
<li><h3>{a('https://www.tiktok.com/@bookswithdestiny', '@bookswithdestiny')}</h3><p>Destiny Sidwell. Fantasy and romance.</p></li>
<li><h3>{a('https://www.tiktok.com/@thebooksiveloved', '@thebooksiveloved')}</h3><p>Pauline Juan. Mostly romance, with historical fiction and fantasy.</p></li>
<li><h3>{a('https://www.tiktok.com/@abbysbooks', '@abbysbooks')}</h3><p>Abby. Funny takes on high fantasy.</p></li>
<li><h3>{a('https://www.tiktok.com/@ezeekat', '@ezeekat')}</h3><p>Jaysen Headley. Fantasy and anime energy.</p></li>
<li><h3>{a('https://www.tiktok.com/@munnyreads', '@munnyreads')}</h3><p>Quick, to the point reviews.</p></li>
<li><h3>{a('https://www.tiktok.com/@lauryns_library', '@lauryns_library')}</h3><p>Lauryn. Cosy reviews and a strong reading community.</p></li>
<li><h3>{a('https://www.tiktok.com/@kierralewis75', '@kierralewis75')}</h3><p>Kierra Lewis. Literary fiction and big emotional reads.</p></li>
</ul>

<h2>Smaller creators who answer</h2>
<p>Big accounts get hundreds of requests a week. Smaller creators often read more indie books and reply. Search the tags <strong>#indiebooktok</strong>, <strong>#indieauthor</strong> and your genre, and look for creators who already post indie picks. A few to start with:</p>
<ul class="cards">
<li><h3>{a('https://www.tiktok.com/@elenasbookshelf', '@elenasbookshelf')}</h3><p>Elena. UK based, fantasy reader.</p></li>
<li><h3>{a('https://www.tiktok.com/@tierney.reads', '@tierney.reads')}</h3><p>Tierney. Australia based, romance for adult readers.</p></li>
<li><h3>{a('https://www.tiktok.com/@tatianasplantybooks', '@tatianasplantybooks')}</h3><p>Tatiana. A smaller, engaged BookTok account.</p></li>
</ul>
<p>Some creators post open calls on {a('https://www.tiktok.com/tag/indiebooktok', '#indiebooktok')} asking indie authors to drop their books in the comments. Those are the easiest wins. Watch for them.</p>

<h2>How to reach out</h2>
<ol>
<li><strong>Watch first.</strong> Only pitch creators who read your genre. A romance account will not post your thriller.</li>
<li><strong>Use the contact they list.</strong> Many put an email or a link in their bio for book requests. Use that, not random DMs.</li>
<li><strong>Keep it short and personal.</strong> Say which of their videos you liked, what your book is in one line, and the tropes it has.</li>
<li><strong>Offer a free copy, no strings.</strong> Ask if they would like to read it. Do not ask for a post, a review or a rating in return.</li>
<li><strong>Follow up once, then let it go.</strong> No reply is an answer.</li>
</ol>
<p>Creators are under no obligation to read or post anything. If someone does love your book, that is a gift. You can also invite them to sell it and earn a cut of every copy through their own link on Gorilla Squad, entirely their choice.</p>
''',
    'faq': [],
  },
]

STYLE = '/guides/guides.css'
def page(p):
    url = f'{SITE}/guides/{p["slug"]}/'
    img = f'{SITE}/guides/img/{p["slug"]}.png'
    ld = [{
      '@context': 'https://schema.org', '@type': 'Article', 'headline': p['seo'], 'description': p['desc'], 'image': img,
      'datePublished': UPDATED, 'dateModified': UPDATED, 'mainEntityOfPage': url,
      'author': {'@type': 'Organization', 'name': 'Gorilla Squad', 'url': SITE},
      'publisher': {'@type': 'Organization', 'name': 'Gorilla Squad', 'logo': {'@type': 'ImageObject', 'url': f'{SITE}/icon-512.png'}}},
      {'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [
        {'@type': 'ListItem', 'position': 1, 'name': 'Gorilla Squad', 'item': SITE},
        {'@type': 'ListItem', 'position': 2, 'name': 'Guides', 'item': f'{SITE}/guides/'},
        {'@type': 'ListItem', 'position': 3, 'name': p['title'], 'item': url}]}]
    if p['faq']:
        ld.append({'@context': 'https://schema.org', '@type': 'FAQPage', 'mainEntity': [
          {'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': ans}} for q, ans in p['faq']]})
    others = ''.join(f'<li><a href="/guides/{o["slug"]}/">{html.escape(o["title"])}</a></li>' for o in PAGES if o is not p)
    return f'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{html.escape(p["seo"])} · Gorilla Squad</title>
<meta name="description" content="{html.escape(p["desc"])}">
<link rel="canonical" href="{url}">
<meta name="robots" content="index,follow,max-image-preview:large">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Gorilla Squad">
<meta property="og:title" content="{html.escape(p["seo"])}">
<meta property="og:description" content="{html.escape(p["desc"])}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{img}">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="article:modified_time" content="{UPDATED}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{html.escape(p["seo"])}">
<meta name="twitter:description" content="{html.escape(p["desc"])}">
<meta name="twitter:image" content="{img}">
<link rel="icon" href="/favicon.ico" sizes="32x32"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta name="theme-color" content="#26331F">
<link rel="preload" as="font" type="font/woff2" href="/fonts/libre-baskerville-latin-700-normal.woff2" crossorigin>
<link rel="stylesheet" href="{STYLE}">
<script type="application/ld+json">{json.dumps(ld, ensure_ascii=False)}</script>
<script defer src="/analytics.js"></script>
</head>
<body>
<header class="top"><a class="logo" href="/"><img src="/favicon.svg" alt="" width="28" height="28">Gorilla Squad</a><a class="btn sm" href="/app/#signin/feed">Get started</a></header>
<main class="wrap">
<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> <span>/</span> <a href="/guides/">Guides</a></nav>
<article>
<p class="kicker">{p["kicker"]} · Updated 9 Dec 2026</p>
<h1>{html.escape(p["title"])}</h1>
<p class="lead">{p["lead"]}</p>
<figure class="hero"><img src="/guides/img/{p["slug"]}.png" alt="{html.escape(p["title"])}" width="1200" height="630"></figure>
{p["body"]}
{CTA}
</article>
<section class="more"><h2>More guides</h2><ul>{others}</ul></section>
</main>
<footer class="foot"><a href="/">Gorilla Squad</a> · Grow it. Get paid.</footer>
</body>
</html>
'''

def index():
    items = ''.join(f'<li><a href="/guides/{p["slug"]}/"><img src="/guides/img/{p["slug"]}.png" alt="" width="1200" height="630" loading="lazy"><h2>{html.escape(p["title"])}</h2><p>{html.escape(p["desc"])}</p></a></li>' for p in PAGES)
    d = 'Plain guides for authors and creators: how to self publish, where to publish, and how to get your book in front of readers.'
    return f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Guides for authors and creators · Gorilla Squad</title><meta name="description" content="{d}">
<link rel="canonical" href="{SITE}/guides/"><meta property="og:type" content="website"><meta property="og:title" content="Guides for authors and creators · Gorilla Squad">
<meta property="og:description" content="{d}"><meta property="og:image" content="{SITE}/guides/img/{PAGES[0]["slug"]}.png"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.ico" sizes="32x32"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><meta name="theme-color" content="#26331F">
<link rel="stylesheet" href="{STYLE}"><script defer src="/analytics.js"></script></head>
<body><header class="top"><a class="logo" href="/"><img src="/favicon.svg" alt="" width="28" height="28">Gorilla Squad</a><a class="btn sm" href="/app/#signin/feed">Get started</a></header>
<main class="wrap"><h1>Guides</h1><p class="lead">For authors and creators who want their work found, bought and shared.</p><ul class="list">{items}</ul></main>
<footer class="foot"><a href="/">Gorilla Squad</a> · Grow it. Get paid.</footer></body></html>
'''

def visible(s):
    s = re.sub(r'<(script|style)[^>]*>.*?</\1>', ' ', s, flags=re.S)
    s = re.sub(r'<head>.*?</head>', ' ', s, flags=re.S)
    s = re.sub(r'<[^>]+>', ' ', s)
    return html.unescape(s)

os.makedirs(os.path.join(OUT, 'img'), exist_ok=True)
bad = []
for p in PAGES:
    out = page(p)
    for field in ('title', 'seo', 'desc', 'lead'):
        if re.search(r'[\-‐-―…]|\.\.\.', p[field]): bad.append((p['slug'], field, p[field]))
    for m in re.finditer(r'[\-‐-―…]|\.\.\.', visible(out)): bad.append((p['slug'], 'body', visible(out)[max(0, m.start() - 30):m.end() + 30]))
    d = os.path.join(OUT, p['slug']); os.makedirs(d, exist_ok=True)
    open(os.path.join(d, 'index.html'), 'w').write(out)
idx = index()
for m in re.finditer(r'[\-‐-―…]|\.\.\.', visible(idx)): bad.append(('index', 'body', visible(idx)[max(0, m.start() - 30):m.end() + 30]))
open(os.path.join(OUT, 'index.html'), 'w').write(idx)
json.dump([{'slug': p['slug'], 'title': p['title'], 'kicker': p['kicker']} for p in PAGES], open(os.path.join(os.path.dirname(__file__), 'pages.json'), 'w'))
if bad:
    print('HYPHENS OR ELLIPSES FOUND:'); [print(' ', b) for b in bad]; raise SystemExit(1)
print('built', len(PAGES), 'guides + index')
