# Changelog

## [Unreleased]

## 0.2.6 - 2027-01-02

- Docs: standardize the 11-language READMEs, market docs, and documentation gate.
- Release: patch version bump.

## 0.2.5 - 2026-12-27

- Compatibility: support DeepSeek Harness `0.4.0-rc.1` and Node `>=24.9.0 <25 || >=26.13.1`.

## 0.2.4 — 2026-12-24

- Compatibility: align with DeepSeek Harness 0.4.0-alpha.1 (`dsh-v0.4.0-alpha.1`); refresh devDependencies/toolchain pins, append-only peer/engines clauses, and the five-language README verification stamps.

## 0.2.3 — 2026-12-23

- Maintenance release: sync the latest repository state, metadata and documentation.

## 0.2.2 — 2026-12-21

- Maintenance release: sync the latest repository state, metadata and documentation.

## 0.2.1 — 2026-12-18

- Compatibility: declare DeepSeek Harness `0.3.0-rc.4` support in `engines.dsh` (append `>=0.3.0-0 <0.4.0-0`; existing clause kept) and add the README verification stamp (`dsh-v0.3.0-rc.4` / 2026-12-18).
- Docs: refresh the compatibility bullets and rerun `node --test` 28/28 on 2026-12-18; the rc.2 adapter/ingestion behavior notes remain historical evidence. No code change.
- Docs (2026-12-19): update the MVP/npm status, add the Trust Suite cross-links, document the shared event contract against the 0.3.x source packages, and add explicit security / permissions / telemetry notes.
- Release (2026-12-19): first npm publication of `dsh-review-inbox@0.2.1` (manual maintainer npm token; no npm provenance attestation).

## 0.2.0 — 2026-12-16

- Added the `dsh-review-inbox` operations CLI (`bin/dsh-review-inbox.mjs`): list, show, resolve and JSON add.
- Added CLI tests for add/list/show/resolve and error paths.
- Verified temporary-profile install/uninstall; GUI tool invocation remains unverified.


- Wired best-effort automatic ingestion: listens to `internal/dispatch`
  `session/event` for `plugin:dsh-auto-review/verdict` (and the historical
  `autoReview/verdict` spelling) and `permissionRules/decision`; human
  exceptions are enqueued through the same `addItem` path as the tools.
- The listener is silent on malformed events/storage errors and does not
  backfill; if a source plugin disables session audit on the current host,
  ingestion is simply idle and `review_inbox_add` remains the explicit path.
- Added `tests/ingest.test.mjs`; test suite now 26/26.

## 0.1.0 — 2026-12-14

- Initial narrow MVP: local human-exception queue for `dsh-auto-review`
  fallbacks/escalations and `dsh-permission-rules` asks.
- Added tools `review_inbox_add`, `review_inbox_list`, `review_inbox_show`,
  and `review_inbox_resolve` (approve / reject / supersede + note).
- Added append-only JSONL storage under
  `$DSH_HOME/storages/dsh-review-inbox/items.jsonl`, open-item dedupe,
  a strict evidence allow-list, and SHA-256 `toolArgsHash` validation.
- Added pure adapter mapping helpers (`sha256ToolArgs`,
  `autoReviewVerdictToInput`, `permissionRulesDecisionToInput`) and documented
  why automatic event ingestion is not enabled on DSH 0.3.0-rc.2.
- Added `node --test` coverage for tools, dedupe, persistence/restart,
  privacy validation, adapter mappings, manifest and schema contracts.
