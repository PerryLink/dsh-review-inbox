# Configuration & Reference (`dsh-review-inbox`)

`dsh-review-inbox` has zero runtime dependencies and inserts one Cordis row (`dsh-review-inbox`) via `cordis.patch.yml`.

## Storage & Environment

| Setting | Default | Description |
| --- | --- | --- |
| `DSH_HOME` | `~/.dsh` | Root directory; inbox records are persisted to `$DSH_HOME/storages/dsh-review-inbox/items.jsonl` using an exclusive `wx` lock (`items.jsonl.lock`, 30 s stale threshold) |

## Registered Tools (4 Tools)

| Tool | Required Fields | Description |
| --- | --- | --- |
| `review_inbox_add` | `source` (`auto-review` \| `permission-rules`), `sessionId`, `tool`, `reason` | Append an open exception item (deduplicates identical open items); optional `ruleId` and allow-listed `evidence` (`autoReviewVerdict`, `permissionDecision`, `toolArgsHash` SHA-256 hex) |
| `review_inbox_list` | — | List inbox items filtered by status, source, or `sessionId` |
| `review_inbox_show` | `id` | Inspect a single inbox item snapshot by ID |
| `review_inbox_resolve` | `id`, `decision` (`approve` \| `reject` \| `supersede`) | Append an immutable resolution snapshot (`resolvedAt`, `resolvedBy`, `note`) |

## CLI Subcommands

```sh
dsh-review-inbox list --home /tmp/dsh-home
dsh-review-inbox show <id> --home /tmp/dsh-home
dsh-review-inbox resolve <id> --decision approve --note "reviewed" --home /tmp/dsh-home
dsh-review-inbox add --home /tmp/dsh-home --json '{"source":"auto-review","sessionId":"s1","tool":"bash","reason":"reviewer timed out"}'
```
