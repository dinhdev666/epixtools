# Optional analytics with Google Tag Manager

Date: 2026-12-23
Status: Approved for implementation by the site owner's request to add Google
Analytics through Google Tag Manager.

## Goal

Let the owner see aggregate traffic and tool usage in Google Analytics without
surprising visitors or sending their files, text, or tool inputs to Google.
Changing which Google tag runs, adding a GA4 measurement ID, or adjusting
triggers later must not require editing site code.

This supersedes the earlier "no analytics" non-goal only for Google Tag Manager
and Google Analytics. There are still no accounts, ads, backend services, or
other trackers.

## Consent-first behaviour

- EpixTools ships the GTM container `GTM-NH2ZN8H6` as the production default.
- Analytics is **off until the visitor explicitly allows it**. Missing,
  malformed, or unreadable consent never loads Google on its own. An explicit
  Allow while storage is blocked is a deliberate, memory-only grant for that
  page view.
- The first visit shows a localized, non-modal consent banner with equally
  usable **Allow analytics** and **Essential only** buttons, plus a close
  control. Closing without choosing keeps analytics off and does not persist a
  decision.
- Only `granted` loads the GTM loader. `denied` stores the choice and never
  loads Google on any later page.
- The choice is stored in `localStorage` under
  `epixtools-analytics-consent` with the exact value `granted` or `denied`.
  Any other value is ignored. The existing `epixtools-theme` key is unchanged.
- When analytics is enabled, every footer includes a localized **Privacy
  settings** button. It reopens the same banner, shows permission/error/off
  status, and lets the visitor change their mind.
- Turning analytics off persists `denied`, removes the GTM script, clears
  readable first-party Google Analytics cookies best-effort, and reloads the
  page so already-running Google code stops. No reload happens when turning
  analytics on.
- Withdrawal propagates: `storage` events make other open EpixTools tabs apply
  the same stop-and-reload, and a bfcache `pageshow` with `persisted` re-reads
  storage and reloads if the old grant is gone. A denial that cannot be written
  removes an older stored grant so a reload cannot accidentally re-enable GA.
- If browser storage throws, the page must still work. A grant can apply to the
  current page only, and a withdrawal still reloads into the safe default.
- Tool inputs never enter the consent or analytics code. Free-text directory
  search terms are also excluded: `/tools/?q=...` stays shareable while
  analytics is not allowed, but the loader strips every `q` parameter with
  `history.replaceState` before injecting GTM. While granted, `ToolDirectory`
  keeps the raw query in component memory and only mirrors preset category/tag
  filters. Granting mid-search preserves the typed query and results in memory.
  On a fresh page load where consent is already granted, GTM and directory
  hydration both scrub early, so a shared `q` is not restored into the input;
  preset category/tag filters still apply.
- A search-bearing directory URL must not leak after navigating away either.
  Every page emits `<meta name="referrer" content="no-referrer">`, so
  `document.referrer` (GA4 `page_referrer`) on the destination cannot carry the
  previous `/tools/?q=...` address when the visitor allows analytics there.
  This also avoids forwarding paths in outbound Referer headers. Inbound
  external referrers may still be present if that external site sends them.
- A failed GTM download removes the script and its unconsumed `gtm.start`
  marker. The banner reopens with an error status, keeps the stored grant,
  and offers localized **Try again** (retry in place) and **Turn off analytics**.
  The allowed status describes permission; it never claims the script loaded.

## Loading contract

The supplied mixed snippet (a `gtm.js` URL with a `gtag()` stub and no
`gtag('config', ...)`) is not a complete official GTM install. The site uses
the official GTM bootstrap instead:

1. Validate the container ID against `GTM-[A-Z0-9]{4,20}`.
2. Create `window.dataLayer` only when analytics loads.
3. Strip `q` from the page address if present, before any Google request.
4. Push `{ 'gtm.start': <milliseconds>, event: 'gtm.js' }`.
5. Append one async script for
   `https://www.googletagmanager.com/gtm.js?id=<validated id>` with
   `data-epixtools-gtm` for testing and cleanup.
6. Report script `load` or `error` to the caller; on failure remove the script
   and its `gtm.start` entry so a retry can push a fresh start event. A retry
   without a page reload is available from the reopened error banner.
7. If `history.replaceState` throws while scrubbing `q`, report the same
   failure and inject nothing: never load GTM with a search-bearing address.

No GTM `<noscript>` iframe is injected: it would contact Google without an
explicit opt-in and could not be withdrawn in the footer. No GA4 measurement ID
is hardcoded. The owner must create a GA4 tag in the GTM container using the
real `G-...` measurement ID and publish the container for reports to arrive.

## Configuration

Production builds enable the default container. Development builds disable it
unless explicitly overridden. Build-time environment overrides live in
`.env.example` and are resolved in one place:

| Variable | Meaning |
| --- | --- |
| `PUBLIC_ANALYTICS_ENABLED` | `true` forces on, `false` forces off, anything else uses the build default |
| `PUBLIC_GTM_CONTAINER_ID` | Replaces the default container; invalid values disable analytics |

Changing tags, GA4 IDs, triggers, and conversions happens inside Google Tag
Manager and does not need a site deploy. Changing or removing the container is
a one-line environment change or default update in `src/lib/analytics/config.ts`
(resolved at build time by `src/config/analytics.ts`).

With analytics disabled at build time (`PROD=false`, or
`PUBLIC_ANALYTICS_ENABLED=false`), pages render no banner or footer Privacy
settings button and never load GTM. Analytics policy copy is written
conditionally ("When optional analytics is enabled/available...") and docs
state that the section describes the enabled configuration. An explicit grant
in a build with blocked storage remains a deliberate current-page exception.

## Interface and accessibility

- React island `AnalyticsConsent` is mounted once per page from `BaseLayout`
  only when analytics is enabled. It renders no banner until it has read
  storage, so denied and granted visitors see no flash.
- The banner is a labelled `region` with a heading, visible status text in a
  polite live region, and native buttons with localized accessible names. It
  does not steal focus on first visit; reopening from the footer moves focus to
  the banner. Escape closes it without changing a stored choice. A network
  failure reopens it with focus and a danger-colored status dot.
- It sits above page content below dialogs, uses high-opacity theme-aware
  surfaces, logical properties for RTL, wraps long translations at 320 px, and
  keeps a scrollable maximum height. While open, the document reserves bottom
  space equal to the banner height so the end of the document remains reachable.
- Motion respects `prefers-reduced-motion`. Focus uses the existing visible
  focus token.

## Privacy copy and documentation

Absolute "no trackers" claims are replaced with a precise description:
analytics is optional and consent-gated. The localized Privacy Policy, home
privacy section, consent banner, footer control, terms third-party section,
README, `docs/PRIVACY.md`, `docs/SECURITY.md`, and `AGENTS.md` must all agree.
Tool processing remains local, and the policy names the consent storage key,
Google's role, likely analytics data and cookies, and the withdrawal control.

## Verification

- Vitest: config defaults/overrides/validation, consent parsing/storage failure,
  GTM URL construction, search-term URL sanitization, and cookie matching.
- Playwright against a production preview with `googletagmanager.com` mocked:
  zero Google requests before choice; accept persists and loads the exact
  container once; decline persists across reload/navigation; malformed values
  never load; reopening shows status; withdrawal stops loading and clears GA
  cookies only; blocked storage still permits a session grant and safe
  withdrawal; a failed load reports the error and retries in place; `q` search
  terms are scrubbed before load, never re-added while granted, and absent from
  `document.referrer` after navigating away; a sanitization exception opens the
  error state and retries once history is writable; cross-tab storage
  withdrawal and bfcache restore stop GTM; localized RTL/mobile banner fits and
  passes axe in light/dark.
- Existing E2E suite starts with a pre-seeded `denied` preference so unrelated
  tests are not covered by the first-visit banner; analytics tests use fresh
  contexts.
- Full gates: lint, typecheck, Vitest, locale validator, production build, and
  all Playwright tests.
