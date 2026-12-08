// Landing page analytics (PostHog): page view, clicks (e.g. Get started), scroll depth, replays. Off until the server has a key.
(async () => {
  try {
    const cfg = (await (await fetch('/api/auth/config')).json()).analytics;
    if (!cfg) return;
    await new Promise((ok, bad) => { const s = document.createElement('script'); s.src = '/ingest/static/array.js'; s.async = true; s.onload = ok; s.onerror = bad; document.head.appendChild(s); });
    window.posthog.init(cfg.key, { api_host: cfg.api_host, ui_host: cfg.ui_host, person_profiles: 'identified_only', capture_pageview: true, capture_pageleave: true,
      autocapture: true, enable_heatmaps: true, session_recording: { maskAllInputs: true }, persistence: 'localStorage+cookie' });
    window.posthog.register({ product: cfg.product || 'gorilla-squad' });
  } catch { /* analytics never break the page */ }
})();
