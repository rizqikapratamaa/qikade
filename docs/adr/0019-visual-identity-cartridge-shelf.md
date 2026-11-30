# ADR-0019: Visual identity: the cartridge shelf

- **Status:** Proposed (not implemented)
- **Date:** 2026-11-30
- **Related:** ADR-0018 (to be superseded in part), ADR-0020, ADR-0023

## Context

The Phase 1 UI looks like a generic dark dashboard. The owner wants a distinctive identity, without
using any copyrighted or trademarked material, while keeping the stack (vanilla HTML/CSS/ES modules)
and the CSP/COEP constraints (ADR-0007).

## Decision

**Concept: the cartridge shelf.** Qikade is a private shelf of cartridges, and interactions feel
physical.

- **Library:** games are stylized, generic cartridge or card shapes standing on shelves. Each system
  has its **own invented silhouette and accent colour**, drawn in CSS/SVG by us. They must not copy
  any real console's colours or shapes too literally. The top shelf is **"Continue"** (recently
  played). Below it, one shelf per system.
- **System labels in the UI** are neutral plain-text tags such as "GBA", "GB", "GBC", "NES",
  "SNES", "MD", "DS". **No console logos, mascots, characters, commercial cover art, or manufacturer
  or brand names used as branding.**
- **Brand:** a custom "Qikade" wordmark and a favicon drawn as **original inline SVG**, not derived
  from any existing logo. A restrained palette with **one signature accent**.
- **Typography:** one display font and one text font, **open-licensed (OFL or similar), subset,
  `woff2`, self-hosted** under `frontend/fonts/` with their license files. No Google Fonts or any CDN
  (ADR-0007).
- **Design tokens:** a single `frontend/css/tokens.css` defines colours, spacing scale, radius scale,
  shadow scale, typography, z-index layers and motion durations/easings as CSS custom properties.
  Other CSS uses only tokens, never raw values for these.
- **Themes:** dark by default and a light theme, both defined in `tokens.css`, switched by
  `[data-theme]` and/or `prefers-color-scheme`. Contrast must meet **WCAG AA** in both.
- **Login page:** the strongest brand moment. It has a lightweight animated scene (CSS or a small
  canvas) that is **stopped the moment the user logs in** and is **never present on the player page**.
- **Empty states with personality**, for example "The shelf is empty. Drop a ROM in `data/roms/`."
- **Skeleton loaders** while the library loads, sized like the final cards so there is no layout
  shift.
- **Toast notifications** replace ad-hoc status lines.

## Alternatives considered

- Real box art or console imagery: legally off-limits (ADR-0002 non-goals).
- A component library or CSS framework: violates the no-framework stack (ADR-0003).

## Consequences

- `library.js` and the library CSS are largely rewritten. The data flow (`/api/library`) is
  unchanged.
- `SYSTEMS[*].label` stays the internal label. The UI tag comes from a frontend map (system id →
  short tag, silhouette, accent), and adding a console means adding an entry there.

## Where it will live

`frontend/css/tokens.css`, `frontend/css/*.css`, `frontend/fonts/`, `frontend/js/library.js`,
`frontend/pages/*.html`, `frontend/icons/`.

## How to verify (once implemented)

- No third-party requests in the DevTools Network tab. All fonts are `woff2` from `/fonts/`.
- An automated contrast check, or manual inspection, at AA for both themes.
- Grep the repo for console brand names in UI strings: only plain short tags appear.

## Changelog

- 2026-11-30: proposed, from the owner's frontend revamp brief.
