# Contributing to EpixTools

Thanks for helping make small, private tools better. This project is source-available under the PolyForm Noncommercial License 1.0.0 and runs as a static site, so every contribution should preserve the zero-backend model.

## Ground rules

1. **Keep processing client-side.** No servers, runtime API routes, ads, accounts, or third-party scripts that receive user content; search indexes are static build-time JSON. Google Analytics via Google Tag Manager is always on in production and only explains itself through a single-action notice; follow the analytics rules in `AGENTS.md`.
2. **Keep it free and honest.** Do not add fake progress, hidden uploads, or download buttons that can claim success without producing a file.
3. **YouTube is thumbnails only.** Never add video or audio extraction or bypass restrictions. Use only public `i.ytimg.com` thumbnail endpoints and keep the rights notice visible near thumbnail results. Keep the sitewide footer and home FAQ free of YouTube disclaimers.
4. **Respect every locale.** If you add or change an English key, update all 30 catalogs in the same change. Do not leave untranslated fallback text in shipped UI.
5. **Keep the design coherent.** Warm optical glass, accessible focus states, reduced-motion support, and logical properties for RTL.

## Development setup

Requirements:

- Node `>=22.23.4`
- pnpm `12.29.0` (Corepack can activate the pinned `packageManager`)

```sh
pnpm install
pnpm dev
```

Useful checks:

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm test:e2e
node scripts/validate-locales.mjs
```

For browser tests, install Chromium once if you do not use local Chrome:

```sh
pnpm exec playwright install chromium
```

## Where things live

- `src/lib/<tool>/` — pure engine code, tested by `tests/unit/<tool>.test.ts`.
- `src/components/react/` — interactive islands. Keep tool state local; free-text directory searches stay in the directory island's memory and never enter the URL.
- `src/components/pages/` and `src/components/tools/` — static page composition and shared info sections.
- `src/i18n/en.ts` — English source dictionary. `src/i18n/locales/` holds the translations.
- `src/styles/global.css` plus per-tool CSS files — tokens, utilities, components, responsive and RTL rules.
- `tests/e2e/` — Playwright tests against the production preview.

## Changing translations

Catalogs are ordered identically to `en.ts`, and placeholders such as `{name}` must survive translation. Protected tokens (brand names, format names, and similar literals) must stay as-is. Run:

```sh
node scripts/validate-locales.mjs
pnpm test tests/unit/i18n.test.ts
```

Arabic (`ar`, `ar-EG`), Urdu (`ur`), Western Punjabi (`pnb`), and Persian (`fa`) are RTL. Check that new UI wraps and mirrors correctly.

## Detailed tool rules

### QR

- Four-module quiet zone always. Never let custom colors or logo overlays break the finder patterns.
- Low contrast warns but still produces the chosen design.
- A logo forces error correction H; validate PNG/JPEG/WebP data URLs up to 2 MiB (2,097,152 bytes).
- PNG exports 512/1024/2048 px on an on-device canvas; SVG is standalone.

### Image compressor

- Up to 20 files, 25 MiB each; JPEG, PNG, WebP only. Skip invalid files without blocking valid ones.
- Quality 40–95, default 82. PNG ignores quality and the UI says so. JPEG fills transparency white; WebP keeps alpha.
- Never upscale. Same-format, same-size output that is not smaller keeps the original bytes and says so.
- Process one file at a time; revoke object URLs; surface per-file errors.

### YouTube thumbnails

- Accept documented watch/share/embed/live/shorts forms, mobile and music hosts, `youtube-nocookie.com`, and bare 11-character IDs.
- Reject other hosts. Never fetch video pages, streams, or audio.
- Probe public sizes with image loads; treat tiny placeholder images as unavailable; fall back to the best available size and explain missing HD.

### QR scanner

- Accept JPG/PNG/WebP images up to 25 MiB, or start the camera only after an explicit click; decode locally with `jsqr` and never upload or store frames.
- Stop every camera track on match, Stop, reset, source switch, or unmount. Only parsed `http:`/`https:` URLs may become links; other schemes stay inert text. Wi-Fi details are display-only and never auto-join.

### Favicon generator

- Accept JPG/PNG/WebP images up to 25 MiB. Support `contain` with transparent padding and `cover` with a centered crop; do not accept SVG input.
- Produce real local PNGs at 16, 32, 48, 180, 192, and 512 px, a multi-size `favicon.ico` embedding 16/32/48 PNGs, an HTML snippet, and a ZIP download.

### PDF, Markdown and time zone tools

- **PDF Toolkit:** runs locally through `pdf-lib`; accepts up to 20 non-encrypted PDFs, 25 MiB each and 500 total pages; supports merge, extract, reorder, delete and rotate; downloads are real local PDF bytes.
- **Markdown Editor:** input capped at 200,000 characters; raw HTML escaped; only http/https/mailto/tel and relative links allowed; remote images blocked by default; browser preview sanitized with DOMPurify; exports are real local `.html`, `.md` and `.txt` files.
- **Time Zone Converter:** uses built-in `Intl` only; validates IANA zones; reports DST gaps/folds; no native date/time/select pickers; no timezone API calls.

### Base64

- Convert UTF-8 text and local files up to 25 MiB entirely in the browser. Decoding accepts standard and URL-safe alphabets, ASCII whitespace, and omitted padding, but rejects invalid characters/padding and invalid UTF-8 text.
- Sanitize decoded download filenames and strip path separators/control characters. Base64 is encoding, not encryption; say so in the UI.

## Quality bar

Before opening a pull request:

- [ ] `pnpm lint` passes.
- [ ] `pnpm typecheck` passes with no errors.
- [ ] `pnpm test` passes.
- [ ] `pnpm build` completes.
- [ ] `pnpm test:e2e` passes for affected flows (full suite before release).
- [ ] `node scripts/validate-locales.mjs` passes.
- [ ] Anyone can complete the changed flow with a keyboard and a screen reader.
- [ ] Checked at 1440, 1024, 768, 390, and narrow 320/360 px where relevant, in light and dark modes plus an RTL locale.

## Commit messages

Commits follow [Conventional Commits 1.0](https://www.conventionalcommits.org/en/v1.0.0/):

```text
<type>[optional scope][!]: <description>

[optional body]

[optional footer(s)]
```

### Allowed types

`feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`.

### Rules enforced by Commitlint

| Rule | Setting |
| --- | --- |
| Header length | 100 characters max |
| Subject length | 4 characters min |
| Header format | `type(scope): subject`; scope optional |
| Subject case | lower-case start (config-conventional default) |
| Subject ending | no full stop |
| Body/footer line length | 120 characters max (warning) |
| Breaking change | `!` after type/scope or `BREAKING CHANGE:` footer |

Examples:

```text
feat(qr): add rounded-dot module shape
fix(compress): keep original bytes when output grows
docs: add privacy note for thumbnails
ci: cache pnpm store between jobs
```

Check a message without committing:

```sh
echo "fix(qr): handle empty contrast input" | pnpm exec commitlint
```

Check the last commit:

```sh
pnpm check:commits
```

### Merge commits and pull request titles

Merge commits follow the same format. Commitlint's default exceptions for
messages starting with `Merge ...` are disabled in this repository, and CI
checks pull request titles as well as branch commits. The repository uses the
pull request title as the default merge commit title, so title every pull
request in Conventional Commits form.

To write a merge commit manually, use a conventional subject such as:

```text
chore(merge): merge pull request #123 from fix/example
```

## Pull requests

- Keep each change focused; describe the user-visible effect and testing performed.
- Include screenshots for visual changes, in light and dark mode where relevant.
- Do not include secrets, GA4 measurement IDs, credentials, or large binaries. The public GTM container ID is build configuration.
- `main` is protected: open a pull request from a feature branch and wait for CI before merging.
- CI must pass: commit-message validation, locale validation, lint, typecheck, unit tests, build, and Playwright E2E.

## Privacy and security

Never add telemetry beyond the documented, always-on Google Analytics integration. Never send files, tool inputs, or directory search terms to analytics. If you discover a security or privacy issue, follow [docs/SECURITY.md](docs/SECURITY.md) instead of opening a public issue with exploit details.

## License

By contributing, you agree that your contributions are licensed under the PolyForm Noncommercial License 1.0.0 in [LICENSE](LICENSE).
