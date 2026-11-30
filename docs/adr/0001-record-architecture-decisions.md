# ADR-0001: Record architecture decisions

- **Status:** Accepted
- **Date:** 2026-11-30
- **Related:** all

## Context

Qikade is built and changed largely by AI coding agents working in separate sessions, plus occasional
human edits. Each session starts with no memory of earlier ones. Without a written design, agents
re-derive (and sometimes contradict) earlier decisions: they reintroduce a CDN, loosen the CSP,
change the save protocol, or "simplify" a workaround for an EmulatorJS bug they do not know about.

The first version kept decisions in one flat list (`docs/DECISIONS.md`). That list had no status, no
"where it lives" and no rule for keeping it current.

## Decision

- Architecture and design decisions live in `docs/adr/` as numbered ADRs, using
  [`0000-template.md`](0000-template.md). [`README.md`](README.md) holds the rules and the index.
- `AGENTS.md` and `CLAUDE.md` at the repo root tell every agent to read the relevant ADRs before
  editing and to update them in the same change. `.github/pull_request_template.md` has the same
  checklist for human PRs.
- **A change that makes an ADR untrue must update the ADR in the same commit.** Small adjustments go
  into the ADR's Changelog; reversals get a new ADR that supersedes the old one.
- Designs that are agreed but not built are recorded as `Proposed` ADRs, so the next implementer works
  from the same plan. The implementer flips them to `Accepted` and records any deviation.
- `docs/DECISIONS.md` is kept only as a pointer to this folder, so old links still work.

## Consequences

- One place to look for "why is it like this?", with a map from code paths to ADRs.
- Slightly more work per change. This is intentional: if a change is big enough to alter the design,
  it is big enough to explain.
- Reviews, human or agent, can reject a change because its ADR was not updated.

## Where it lives

- `docs/adr/`: the ADRs, template and index
- `AGENTS.md`, `CLAUDE.md`: instructions loaded by coding agents
- `.github/pull_request_template.md`: checklist for PRs
- `docs/DECISIONS.md`: redirect to this folder

## How to verify

- Every file under `docs/adr/` except `README.md` and the template appears in the index table.
- For a given PR, each touched path is listed under "Where it lives" in some ADR, or the PR adds or
  updates one.

## Changelog

- 2026-11-30: created; migrated `docs/DECISIONS.md` items 1-45 into ADR-0002 to ADR-0018 and the
  Phase 2 notes into ADR-0025; recorded the planned frontend revamp as ADR-0019 to ADR-0024.
