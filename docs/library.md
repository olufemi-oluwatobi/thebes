# The free library

Authors list an ebook free. We check it, then readers read it on the site or download it. Every free copy asks for three things: a review, a payment of any size ("pay what you want"), and a visit to the sponsor when there is one.

## How a book gets in

1. The author makes an `ebook` product and uploads the book as an EPUB (best) or a PDF.
2. On the product, the author fills in the **Free library** card: author name, Goodreads page (optional), up to 6 tags, pay what you want and a suggested amount. They also tick the three licence lines:
   - they own the rights;
   - Gorilla Squad may give the book away with the added pages;
   - the ebook is not in KDP Select.

   This calls `POST /api/shop/products/:id/library`, which sets the status to `pending`, makes the price free, and stores `licence_version` and `licence_at`.
3. Admins see the book in **Console → Library**. They read it in the reader first, then **Approve**, **Reject** (with a note the author sees) or set a **Sponsor**. Approving sets `is_verified`.
4. The author can take the book out at any time (`DELETE` on the same route). Its page and reader then go offline.

## What readers get

| Where | What |
|---|---|
| `/p/:id` | The SEO page. It has Book JSON-LD, the opening (about 700 words), reader and download counts, and "Read it free" and "Download free" buttons. |
| `/read/:id` | The reader: one chapter at a time, with font size and contents. It remembers progress and starts at the first real chapter. Ask cards appear after the first chapter (sponsor, "keep it"), at 80% (pay what you want), and at the end (review, Goodreads, pay, "list your book"). |
| `/books/`, `/books/:tag/` | Shelves, listed in the sitemap. |
| `/app/#p/:id` | The app page: read button, counts, the pay-what-you-want box (`#p/:id/give` opens it), a review (`#p/:id/review`), and a Goodreads link after reviewing. |

Each download is stamped for the reader who gets it:
- **EPUB:** pages added after the cover, in the middle and at the end.
- **PDF:** the same pages added as PDF pages.

Each link in those pages goes through `/go/:slot/:pid/:grant`, so every click is counted in `book_clicks`. The slots are `give`, `review`, `list`, `sponsor`, `free`, `download` and `goodreads`.

## Money

Pay what you want creates an order with `kind = 'donation'` (`POST /api/shop/p/:id/give`).
- Minimums: $1 or ₦500.
- A donation opens nothing.
- It settles like a sale, so the author is paid less the platform fee.
- The payer comes back to `#p/:id/thanks-<order>`, which waits for the payment and says thank you.

## Tables

Migration `0023_library.sql` adds:
- library columns on `products`;
- `orders.kind`;
- `book_reads` (progress for each reader: a user or an anonymous browser id);
- `book_clicks`.

## Tests

`BASE=http://localhost:8787 node test/library.mjs` runs the whole flow (42 checks). Set `KEEP=1` to leave the test book listed so you can look at the screens.
