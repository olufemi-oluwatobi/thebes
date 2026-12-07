# Gorilla Squad web (React + Tailwind)

- `npm run dev` / `npm run build` (output `dist/`), `npm run build:single` (one HTML file for previews).
- `src/ui/index.tsx`: the design system. Fixed-size Button/IconButton (h-9/12/14), Input/Select (h-12), Textarea, Card (ink with a line), Rows, StatGroup, Chip (category), Status (dot + label), Avatar, Tabs, Sheet, Toast, Page (top bar + body + action bar), PageTitle, Empty. Use these, never raw buttons/inputs. TypeScript, strict: `npm run check`.
- Fonts (bundled via @fontsource): Anton `font-display` for headlines and rewards, Instrument Serif `font-italic` for the italic lines, Inter for text, Libre Baskerville for the wordmark. Config in `tailwind.config.ts`.
- Feed: a grid of offer cards, like Listiegram's explore page; Apply, Visit and Share live on the offer page.
- `src/lib/store.tsx`: app state backed by the Worker API; screens only use the store. `src/lib/types.ts`: API and screen types.
- Tabs: Feed, Chats, Create (holo, centre), Wallet, Profile. Offer and product are pushed pages. Chats is a three-pane view on desktop. Dark only: Listiegram ink surfaces, Gorilla green as the brand colour. Offers and products are drawn as Listiegram list cards: `src/render/` is Listiegram's renderer (draw, foil, forms), `src/lib/cards.ts` maps an offer to a card (product name big, what it earns in italics, its photos fanned, the seller's stamp), `src/ui/ListCard.tsx` draws it and plays its slides. A product with no photo gets a made-up cover (`src/ui/Cover.tsx`).
