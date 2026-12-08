-- Gorilla Squad · 0020 · open affiliate programs: real products from programs anyone can join (Gumroad Affiliates, the
-- Selar Affiliate Network). Only admins list them, from a house seller account. A marketer joins at once (no seller
-- review), joins the source program themselves and points their Gorilla Squad link at their own affiliate link.
-- The source platform pays the marketer; nothing goes through Gorilla Squad's wallet, so the sweep never pays these.
INSERT INTO offer_types (id, slug, name, description, criteria, meta, is_approved, created_at, updated_at) VALUES
 ('ot-open', 'open', 'Open affiliate program', 'A real product from an affiliate program anyone can join. You get your own affiliate link there; the platform pays you directly.',
  '{"terms":{"percent":{"type":"number","min":1,"max":90,"label":"Commission"},"program":{"type":"string","enum":["gumroad","selar"],"label":"Program"}}}',
  '{"unit":"sale","delivery":null,"pay":"external"}', 1, 0, 0);
