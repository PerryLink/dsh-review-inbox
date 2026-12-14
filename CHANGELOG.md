# Changelog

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
