// Product analytics, session replay and heatmaps with PostHog. Off until POSTHOG_KEY is set (a public project key, phc_...).
// The browser talks to PostHog through this Worker at /ingest, so ad blockers don't drop the data and no third-party host is called.
// Server events carry the same distinct id as the browser (our user id), so they land on the same person.

const hostOf = (env) => (env.POSTHOG_HOST || 'https://us.i.posthog.com').replace(/\/$/, '');
// us.i.posthog.com → us-assets.i.posthog.com, eu.i.posthog.com → eu-assets.i.posthog.com
const assetsOf = (env) => hostOf(env).replace(/^https:\/\/(us|eu)\.i\.posthog\.com$/, 'https://$1-assets.i.posthog.com');
const uiOf = (env) => hostOf(env).replace(/^https:\/\/(us|eu)\.i\.posthog\.com$/, 'https://$1.posthog.com');

// one PostHog project serves Gorilla Squad and Vana's Bay: every event says which product it came from
export const PRODUCT = 'gorilla-squad';
export const analyticsConfig = (env) => (env.POSTHOG_KEY ? { key: env.POSTHOG_KEY, api_host: '/ingest', ui_host: uiOf(env), product: PRODUCT } : null);

/** one server event; never throws, never holds up the request */
export function track(c, distinctId, event, properties = {}) {
  const env = c.env;
  if (!env.POSTHOG_KEY || !distinctId) return;
  const send = fetch(hostOf(env) + '/i/v0/e/', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ api_key: env.POSTHOG_KEY, event, distinct_id: distinctId, timestamp: new Date().toISOString(), properties: { $lib: 'gorilla-squad-worker', source: 'server', product: PRODUCT, ...properties } }),
  }).catch(() => {});
  try { c.executionCtx.waitUntil(send); } catch { /* tests, scheduled jobs: fire and forget */ }
}

/** /ingest/* → PostHog (the static files from its assets host). Cookies are never forwarded. */
export function analyticsProxy(app) {
  app.all('/ingest/*', async (c) => {
    if (!c.env.POSTHOG_KEY) return c.json({ error: 'analytics are off' }, 404);
    const u = new URL(c.req.url), path = u.pathname.replace(/^\/ingest/, '');
    const target = (path.startsWith('/static/') ? assetsOf(c.env) : hostOf(c.env)) + path + u.search;
    const headers = new Headers();
    for (const h of ['content-type', 'content-encoding', 'user-agent', 'accept', 'accept-encoding']) { const v = c.req.header(h); if (v) headers.set(h, v); }
    const ip = c.req.header('cf-connecting-ip'); if (ip) headers.set('x-forwarded-for', ip);
    const r = await fetch(target, { method: c.req.method, headers, body: ['GET', 'HEAD'].includes(c.req.method) ? undefined : await c.req.arrayBuffer() });
    const out = new Headers(r.headers); out.delete('set-cookie');
    return new Response(r.body, { status: r.status, headers: out });
  });
}
