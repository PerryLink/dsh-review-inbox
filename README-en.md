# dsh-review-inbox

[简体中文](README.md) | **English** | [繁體中文](README-zh-TW.md) | [日本語](README-ja.md) | [한국어](README-ko.md) | [हिन्दी](README-hi.md) | [Español](README-es.md) | [Português](README-pt.md) | [Français](README-fr.md) | [Deutsch](README-de.md) | [Русский](README-ru.md)

**Local human-exception queue for DeepSeek Harness `dsh-auto-review` fallbacks and `dsh-permission-rules` asks — record, inspect, and resolve exceptions with allow-listed `evidence` and optional SHA-256 `toolArgsHash` only.**

> Compatibility: DSH `>=0.4.0-rc.1 <0.5.0-0` (adapted for `0.4.1-alpha.1` PTC default mode) · Node `^24.22.3 || >=26.13.1` · Apache-2.0 · Zero runtime dependencies · See [Market Detail (EN)](docs/MARKET-en.md) / [市场详情（中文）](docs/MARKET-zh.md)

## Quick Start

Install the plugin into your DeepSeek Harness profile:

```bash
dsh plugin --profile web add dsh-review-inbox
```

Inspect or resolve items from the CLI against a throwaway or target `DSH_HOME` (use `$env:TEMP\dsh-home` on Windows PowerShell):

```bash
node bin/dsh-review-inbox.mjs list --home /tmp/dsh-home
node bin/dsh-review-inbox.mjs show <id> --home /tmp/dsh-home
node bin/dsh-review-inbox.mjs resolve <id> --decision approve --note "reviewed" --home /tmp/dsh-home
```

After restarting your profile, try in chat: `Use review_inbox_list to show all open human-exception items and inspect details with review_inbox_show.`

## Core Capabilities

- **Four host tools + parity CLI**: Registers `review_inbox_add`, `review_inbox_list`, `review_inbox_show`, and `review_inbox_resolve`, backed by the same storage and validation engine as `dsh-review-inbox`.
- **Append-only local persistence**: Writes full JSONL snapshots to `$DSH_HOME/storages/dsh-review-inbox/items.jsonl` serialized by an exclusive `wx` lock (`items.jsonl.lock`, 30 s stale threshold); reads fold by `id` (last write wins) with zero stale cache.
- **Deduplication & immutable resolutions**: Deduplicates identical open items and records `approve`, `reject`, or `supersede` resolutions (`resolvedAt`, `resolvedBy`, `note`) as new appended snapshots.
- **Strict privacy boundary**: Enforces `additionalProperties: false` and never accepts or stores raw tool arguments — only allow-listed `evidence` (`autoReviewVerdict`, `permissionDecision`) and optional SHA-256 `toolArgsHash`.
- **Best-effort passive ingestion**: Subscribes to host `session/event` dispatches for `autoReview/verdict` and `permissionRules/decision` independently of `dsh-audit-log`.

## Commands & Tools

Host-only (no Web UI panel), exposing four agent tools and one CLI:

| Surface | Name | Purpose |
| --- | --- | --- |
| Agent tool | `review_inbox_add` | Queue an exception item (`source`, `sessionId`, `tool`, `reason`, optional `ruleId` and allow-listed `evidence`) |
| Agent tool | `review_inbox_list` | List items filtered by status, source, or session |
| Agent tool | `review_inbox_show` | Inspect a single item snapshot by `id` |
| Agent tool | `review_inbox_resolve` | Record an `approve`, `reject`, or `supersede` decision with a note |
| CLI | `dsh-review-inbox` | Run `list`, `show`, `resolve`, or `add` with `--home <dir>` |

Full schemas and CLI examples are in [docs/configuration.md](docs/configuration.md).

## Configuration

No extra config keys are required beyond `cordis.patch.yml` (Cordis ID: `perrylink-review-inbox`). Set `DSH_HOME` or CLI `--home` to override the storage root (`~/.dsh` by default; stored under `$DSH_HOME/storages/dsh-review-inbox`). See [docs/configuration.md](docs/configuration.md).

## Security Boundaries & Limitations

- **Zero network, zero model calls**: Never sends webhooks, IM, email, telemetry, or LLM requests.
- **Decision record only**: Resolving an item records a human decision; it never approves, replays, or retries a blocked tool call.
- **Intentional MVP scope**: No SLA, owner assignment, comment threads, multi-level approval chains, or Web UI panel.
- **Ecosystem**: Part of the PerryLink Trust Suite (`dsh-auto-review`, `dsh-permission-rules`, `dsh-audit-log`, `dsh-review-lenses`). See [docs/family.md](docs/family.md).

## Development & License

```bash
pnpm run check
```

Licensed under [Apache-2.0](LICENSE). Community plugin, not affiliated with DeepSeek.
