// Product analytics, session replay and heatmaps (PostHog). Loads only when the server has a project key.
// Everything goes through /ingest on our own Worker. Replays mask every input, and anything marked data-private
// (emails, bank details); the admin console is never recorded (ph-no-capture).
import type { PostHog } from 'posthog-js';
import { api } from './api';

let ph: PostHog | null = null, starting: Promise<PostHog | null> | null = null;
const queue: (() => void)[] = [];

export function startAnalytics() {
  return (starting ??= (async () => {
    const cfg = (await api<{ analytics: { key: string; api_host: string; ui_host: string; product?: string } | null }>('/auth/config').catch(() => null))?.analytics;
    if (!cfg) return null;
    const { default: posthog } = await import('posthog-js');
    posthog.init(cfg.key, {
      api_host: cfg.api_host, ui_host: cfg.ui_host,
      person_profiles: 'identified_only',
      capture_pageview: false, capture_pageleave: true,   // the app routes by #hash: page views are sent below
      autocapture: true, enable_heatmaps: true,
      session_recording: { maskAllInputs: true, maskTextSelector: '[data-private]' },
      persistence: 'localStorage+cookie',
    });
    posthog.register({ product: cfg.product || 'gorilla-squad' }); // the PostHog project is shared with Vana's Bay
    ph = posthog;
    const view = () => {
      const screen = (location.hash.slice(1) || 'feed').split('/')[0];
      // the admin console is never recorded (people's details, bank accounts); recording picks up again when they leave it
      if (screen === 'admin') posthog.stopSessionRecording(); else if (!posthog.sessionRecordingStarted()) posthog.startSessionRecording();
      posthog.capture('$pageview', { $current_url: location.href, screen });
    };
    view(); addEventListener('hashchange', view);
    queue.splice(0).forEach((f) => f());
    return posthog;
  })());
}
const later = (f: () => void) => (ph ? f() : queue.push(f));

/** who this is (our user id, the same id the server uses), once signed in */
export function identify(u: { id: string; email: string; name?: string | null }, traits: Record<string, unknown>) {
  later(() => ph?.identify(u.id, { email: u.email, name: u.name || undefined, ...traits }));
}
export function resetAnalytics() { ph?.reset(); }
/** a product moment in the app, e.g. track('listing started', { goal }) */
/** instant: send now, for moments right before leaving the page (e.g. opening Bachs' checkout) */
export function track(event: string, props: Record<string, unknown> = {}, instant = false) { later(() => ph?.capture(event, props, instant ? { send_instantly: true } : undefined)); }
