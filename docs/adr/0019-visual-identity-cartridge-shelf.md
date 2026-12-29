# ADR-0019: Visual identity: the cartridge shelf

- **Status:** Accepted
- **Date:** 2026-11-30
- **Related:** ADR-0018 (superseded), ADR-0020, ADR-0023, ADR-0007

## Context

The Phase 1 UI looked like a generic dark dashboard. The owner wanted a distinctive identity, without
any copyrighted or trademarked material, while keeping the stack (vanilla HTML/CSS/ES modules) and
the CSP/COEP constraints (ADR-0007).

## Decision

**Concept: shelf and shell.** Qikade is a private shelf of cartridges, and on a touch screen the game is
played in a handheld shell (ADR-0021). Interactions feel physical. The design file with every screen is
in `docs/design/shelf-and-shell/`; it is a reference, not served and not part of the image.

- **Library:** each game is a generic cartridge drawn with CSS `clip-path` silhouettes
  (`frontend/css/carts.css`). Each system has an **invented silhouette and accent colour**:
  `wide` (GBA), `tall` (GB/GBC), `block` (NES), `round` (SNES), `slab` (MD), `mini` (DS), `wing`
  (N64), `disc` (PS). The accents are the `--sys-*` tokens. The label carries a dark tag chip, the
  owner's cover or **printed label art**, and the title in the display font. The art is one of seven
  original line drawings (sun, mountains, skyline, waves, rays, planet, stairs), picked and coloured by a
  hash of the ROM id (`art.js: labelMarkup`), so a game has the same picture on every device. Nothing from
  the user or the server is put into that SVG. Grip ridges are a repeating gradient.
  Cartridges stand on a horizontally scrolling `.shelf-row` whose background is the shelf board. Its
  front edge (`--edge-h`) carries each cartridge's caption: the title when cover art hides the label,
  the day it was last played (`--c-shelf-ink`, AA on the wood in both themes), and a dots button. The top shelf is
  **"Continue"** (up to 8 most recently played); if the newest has an `auto` state, it stands first as a small
  screen with the picture of where you stopped (ADR-0014). Then **Favourites** (ADR-0023), then one shelf
  per enabled system. A **jump row** under the header scrolls to a shelf. Games sort A to Z or by last
  played. The **Stacks** view shows the same games as spines, for a long shelf.
- **Turning a cartridge over** (the dots button, press and hold, or the right mouse button) shows its back:
  size, last played, whether a save is in the cloud, pictures of up to 4 slots, Play and Favourites.
- **System labels in the UI are neutral plain-text tags** (`GBA`, `GB`, `GBC`, `NES`, `SNES`, `MD`,
  `DS`, `N64`, `PS`) from `frontend/js/systems.js`. **No console logos, mascots, characters,
  commercial cover art, or manufacturer or brand names used as branding.** The backend
  `SYSTEMS[*].label` (ADR-0008) stays internal and is no longer shown.
- **Brand:** an original wordmark: a cartridge mark (inline SVG: chamfered body, label window, grip
  lines) plus "QIKADE" in the display font, uppercase, tracked. The favicon and PWA icons are drawn
  from the same mark (`frontend/icons/icon.svg`, with PNG 192/512, maskable 512 and apple-touch 180
  rendered from it).
- **Palette:** warm ink background `#121016`, cream text `#f3ecdf`, and **one signature accent:
  "signal coral" `#ff6a3d`** (light theme: `#c4401a` for AA contrast on cream).
- **Typography:** display **Chakra Petch** (600/700) and text **Inter** (variable), both **SIL OFL
  1.1**. They are the latin-subset `woff2` files from the `@fontsource` npm packages, vendored in
  `frontend/fonts/` with their OFL license texts. They are self-hosted and preloaded, with
  `font-display: swap`. No Google Fonts and no CDN.
- **Design tokens:** `frontend/css/tokens.css` holds the colours, the spacing scale (`--s-*`, 4 px
  base), the radius scale (`--r-*`), shadows (`--sh-*`), typography, motion durations and easings
  (`--d-*`, `--ease-*`), z-index layers (`--z-*`), touch-target size, and system accents. Other CSS
  uses tokens for these, never raw values. The one exception is the EmulatorJS overrides and the
  player's fixed-colour overlays over game video.
- **Themes:** dark by default. Light is set with `[data-theme="light"]`, and "Match system" with
  `[data-theme="system"]` plus `prefers-color-scheme`. `settings.applyDocumentPrefs()` applies the
  choice at the top of each page module. There is no inline script (strict CSP), so a user who chose
  light may see one dark frame before the module runs. That is accepted.
- **Login page** is the brand moment (motion in ADR-0020): the form is the front of a console, in front of
  a shelf where cartridges with invented titles pass slowly on a belt. The sign-in button reads "Power on"
  with a small LED.
- **Bare-shelf messages** (`library.js: notice()`): an empty library says where to copy a game, a
  search without results offers "Clear search", and an unreachable server says so with "Try now" while
  it retries every 5 seconds. If the shelf is already on screen, a failed reload is only a toast.
- **Skeleton shelves** are in the static HTML, sized like real shelves, so there is no layout shift.
- **Toasts** (`frontend/js/toast.js`, a polite live region) replace ad-hoc status lines.
- **Accessibility:** cartridges are links with a full `aria-label` (title, tag, save state, last
  played). A visible focus ring (`--c-focus`) follows the silhouette (drop-shadow on the tilt layer).
  A skip link, `/` focuses search, and arrow keys move between cartridges and shelves.

## Alternatives considered

- Real box art or console imagery: legally off-limits (ADR-0002).
- A component library or CSS framework: violates ADR-0003.
- A single variable display font: Chakra Petch's static weights are 10 KB each, smaller than a
  variable file.

## Consequences

- Adding a system means a `SYSTEMS_UI` entry (tag, shape, native geometry), a `--sys-<id>` token and,
  if needed, a new silhouette in `carts.css`.
- Font updates are manual (copy new `woff2` files and licenses from `@fontsource`).

## Where it lives

- `frontend/css/tokens.css`, `base.css`, `carts.css`, `library.css`, `login.css`
- `frontend/fonts/` (woff2 + OFL texts), `frontend/icons/`, `frontend/manifest.webmanifest`
- `frontend/js/systems.js` (tags, shapes, native geometry, control sets), `library.js`, `toast.js`
- `frontend/js/art.js` (icons, printed labels), `carts.js` (a cartridge), `ui.js` (buttons, sheets, tabs,
  switches: the shared components), `login.js`
- `frontend/pages/login.html`, `index.html` (inline SVG mark, skeleton markup)

## How to verify

- `frontend/test/art.test.js`: a label depends only on its seed, and the seed never reaches the markup.
- `npm run test:e2e`: login renders, library renders, cartridges are focusable, a cartridge turned over
  (ADR-0024).
- DevTools Network panel: every request is same-origin; fonts come from `/fonts/*.woff2`.
- `grep -rniE "nintendo|sega|sony|playstation|game ?boy|genesis" frontend/pages frontend/js frontend/css`
  finds only the internal system id `genesis` in code, never in visible UI text.

## Changelog

- 2026-11-30: proposed, from the owner's frontend revamp brief.
- 2026-11-30: implemented and accepted. Recorded the chosen fonts, palette, silhouettes, theme
  mechanism and the one-frame theme flash trade-off.
- 2026-11-30: **owner-supplied cover art.** Narrows the "no commercial cover art" rule to *the repo and the branding*: the owner may copy their own cover images into the runtime data folder, `data/covers/<system>/<ROM basename>.{jpg,jpeg,png,webp}` (≤ 5 MiB, matched case-insensitively to the ROM filename without extension). They are never committed or bundled. When present, the cover fills the cartridge's label window (`object-fit: cover`) under the system tag chip; the title stays in the link's `aria-label` (and, from 2026-12-07, is printed under the cartridge). Without a cover the generated label is unchanged. Served only to signed-in users by `GET /api/roms/:id/cover` (ADR-0009).
- 2026-12-07: **cover label follows the art's aspect ratio.** The covered label window is no longer a fixed box that cropped non-landscape art. Each shape in `carts.css` declares `--cov` (expected cover width/height), `--lab-t`, `--lab-h`, and its silhouette `--ar` was retuned; `library.css` sizes `.cart-label.has-cover` from them (`aspect-ratio: var(--cov)`, width capped at 84%), and `library.js` (`coverImg`) overwrites `--cov` with the image's real ratio on load, so any cover shows uncropped. Presentation only; no API change. `object-position: center 30%` removed.
- 2026-12-07: **visible title under covered cartridges.** The label title is hidden behind the art, so covered carts now get a `.cart-caption` (two lines reserved, `aria-hidden`, shadow offset adjusted via `.has-caption`) printed below the cartridge. Uncovered carts are unchanged.
- 2026-12-09: **EmulatorJS volume slider restyled.** `base.css` gives every `<input>` a 40px min-height, fill, border and padding, which turned EmulatorJS' volume range into a fat white pill. `player.css` now resets those on `#game .ejs_volume_parent input[type=range]` (6px pill track, `--c-accent` fill via `currentColor`, 16px thumb). Presentation only, no motion added.
- 2026-12-24: **captions moved onto the shelf edge**, the first cartridge is no longer cut off by scroll snapping (`scroll-padding`), and the empty, no-results and offline pages share one design. The offline page replaces an endless skeleton. This supersedes the 2026-12-07 two-line caption under the cartridge (`.has-caption` is gone; the title is one line). The 2026-12-09 volume slider override is gone too (ADR-0012).
- 2026-12-24 (shelf and shell): the "shelf and shell" design: new tokens and shared components, printed label art instead of a blank paper label, the Continue screen, Favourites, the jump row, sorting, Stacks, turning a cartridge over, and a new login page. The accent stripe on the label is gone. Shapes, accents, fonts and palette are unchanged.
- 2026-12-26: the arcade (ADR-0027) added felt, rim, lamp and card tokens to `tokens.css`. Like paper, they are the same in both themes. Its card and buddy art is original line art.
- 2026-12-26: a home page for guests, Arcade and Console tabs, and a sign-in dialog on top of the sign-in page (ADR-0028). The account menu no longer has an "Arcade" entry; the tab replaces it.
- 2026-12-28: the cards of Seven Lamps have printed faces, lit and dark, drawn as SVG by `lamps-art.js` (ADR-0033). The `--card-*` tokens are gone: card colours live with the drawings. `--tone-*`, `--c-aim*` and `--c-lock*` are new.
- 2026-12-29: Candlewick Poker (ADR-0035) adds one font, Grenze ExtraBold (`grenze-800.ttf`, OFL), for its own titles only. It comes as `ttf`, not from `@fontsource`. The rest of Qikade keeps its two fonts.
- 2026-12-29: Ludo: Shadow Village (ADR-0038) adds one font, Dela Gothic One (`dela-gothic-one-400.woff2`, OFL, from `@fontsource`), for its own titles only.
- 2026-12-29: Wolf Moon: Pine Hollow (ADR-0031) adds one font, National Park (500, 700, 800, `woff2`, OFL, the Latin subset
  Google Fonts serves, self-hosted), for its own screens only.
