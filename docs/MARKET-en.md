# Review Inbox (dsh-review-inbox)

Lightweight local human-exception queue for DeepSeek Harness `dsh-auto-review` fallbacks and `dsh-permission-rules` `ask` decisions. Every item is stored as an append-only JSONL snapshot under `$DSH_HOME/storages/dsh-review-inbox/items.jsonl` with allow-listed `evidence` and optional SHA-256 `toolArgsHash` only — raw tool arguments are never accepted or persisted.

## Key Value

- **Four host tools + parity CLI**: Registers `review_inbox_add`, `review_inbox_list`, `review_inbox_show`, and `review_inbox_resolve` alongside the `dsh-review-inbox` CLI sharing the same validation and storage engine.
- **Passive ingestion + explicit enqueue**: Listens to host `session/event` dispatches for `autoReview/verdict` and `permissionRules/decision` independently of `dsh-audit-log`.
- **Immutable decision trail**: Serializes writes with an exclusive lock file and appends `approve`, `reject`, or `supersede` snapshots without mutating prior records.

## Ideal Use Cases

- Operators triaging local auto-review fallbacks and permission-rule asks in one queue.
- Privacy-sensitive environments where raw tool arguments must never be written to disk.

## Security & Boundaries

- Zero network calls, zero model calls, and zero external notifications (no IM, email, or webhooks).
- Resolving an item records a human decision only; it never executes or replays a blocked tool call.
- Intentional MVP scope: no SLA, owner assignment, comment threads, or multi-level approval chains.
