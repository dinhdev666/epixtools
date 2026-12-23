# Optional analytics implementation plan

Design: [Optional analytics with Google Tag Manager](../specs/2026-12-23-optional-analytics-design.md)

1. **Pure rules and unit tests.** Add failing Vitest coverage for analytics
   environment resolution, container validation, consent parsing/storage, GTM
   URL construction, and Google Analytics cookie name matching. Implement the
   small modules under `src/lib/analytics/` and resolve production config in
   `src/config/analytics.ts`.
2. **GTM runtime.** Add idempotent script injection that only accepts validated
   IDs, plus best-effort first-party GA cookie cleanup for withdrawal.
3. **Consent interface.** Add the localized `AnalyticsConsent` React island, its
   stylesheet, conditional mount in `BaseLayout`, and conditional footer
   settings button. Keep existing pages and tools unchanged otherwise.
4. **Copy.** Update the English source for the banner, home privacy point,
   Privacy Policy, and terms. Mirror every changed/new key in all 29 translated
   catalogs, then run the locale validator and unit suite.
5. **Documentation.** Update README, AGENTS, privacy/security docs, and add
   `.env.example`. Explain the GA4 tag prerequisite for the GTM container.
6. **Browser verification.** Seed denied consent for existing unrelated E2E
   tests. Add a dedicated mocked-GTM suite covering consent lifecycle,
   persistence, malformed values, revocation, cookie scope, storage failures,
   accessibility and 320 px/RTL layout. Update legal-page assertions.
7. **Gate and commit.** Run lint, typecheck, unit tests, locale validator,
   production build, and all Playwright tests. Review the diff, commit locally
   with Conventional Commits, and leave the preview stopped and the worktree
   clean. Never push.
