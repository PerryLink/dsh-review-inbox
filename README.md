# dsh-review-inbox

English | [简体中文](README-zh.md)

[![License](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](LICENSE) [![DSH plugin](https://img.shields.io/badge/dsh--plugin-✅-green)](https://github.com/topics/dsh-plugin)

**Narrow local human-exception queue for DeepSeek Harness `dsh-auto-review` fallbacks and `dsh-permission-rules` asks — record, inspect, and resolve exceptions with allow-listed evidence only.**

<!-- automd:compat -->
DSH `>=0.4.0-rc.1 <0.5.0-0` (adapted for `0.4.1-alpha.1` PTC default mode) · Node `^24.22.3 || >=26.13.1` · Apache-2.0 · Zero runtime dependencies
<!-- /automd:compat -->

<!-- automd:npm-downloads -->
> npm 累计下载量：**524**（2026-12-19 至 2026-12-21，[官方 API 核验](https://api.npmjs.org/downloads/point/2026-12-19:2026-12-21/dsh-review-inbox)；npm 官方口径，含 CI/镜像/爬虫）
<!-- /automd:npm-downloads -->


### Try This First

> Use `review_inbox_list` to show all open human-exception items and inspect details with `review_inbox_show`.

## Overview

`dsh-review-inbox` is a lightweight, host-only local exception queue in the PerryLink Trust Suite. When `dsh-auto-review` falls back or `dsh-permission-rules` raises an `ask`, operators can record the exception, list and inspect open items, and append an immutable `approve`, `reject`, or `supersede` decision with a note.

Raw tool arguments are never accepted or persisted: the inbox accepts only an allow-listed `evidence` object (`autoReviewVerdict`, `permissionDecision`, and an optional SHA-256 `toolArgsHash`), storing append-only JSONL snapshots locally under `$DSH_HOME/storages/dsh-review-inbox/items.jsonl`.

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

Or try in chat after restarting your profile: `Use review_inbox_list to show all open human-exception items`.

## Core Capabilities

- **Four host tools + parity CLI**: Registers `review_inbox_add`, `review_inbox_list`, `review_inbox_show`, and `review_inbox_resolve`, backed by the same storage and validation logic as `dsh-review-inbox`.
- **Append-only local persistence**: Writes full JSONL snapshots to `$DSH_HOME/storages/dsh-review-inbox/items.jsonl` serialized by an exclusive `wx` lock (`items.jsonl.lock`, 30 s stale threshold); reads fold by `id` (last write wins) with zero stale in-memory cache.
- **Deduplication & immutable resolutions**: Deduplicates identical open items and records resolutions (`resolvedAt`, `resolvedBy`, `note`) as new appended snapshots without mutating prior lines.
- **Strict privacy boundary**: Rejects unknown fields (`additionalProperties: false`) and never accepts or stores raw tool arguments — only allow-listed `evidence` and optional SHA-256 `toolArgsHash`.
- **Best-effort passive ingestion**: Listens to host `session/event` dispatch for `autoReview/verdict` and `permissionRules/decision` independently of `dsh-audit-log`.

## How It Works

1. **Ingestion or Tool Add**: Exceptions enter either via `review_inbox_add` / CLI `add` or passively from host `session/event` dispatches emitted by `dsh-auto-review` and `dsh-permission-rules`.
2. **Serialized JSONL Append**: Under an exclusive lock file, the item snapshot is validated against the strict allow-list schema and appended to `items.jsonl` (repairing missing trailing newlines and skipping torn lines on read).
3. **Human Decision Recording**: Operators list, inspect, and resolve items (`approve` / `reject` / `supersede`), appending a new snapshot for the same `id`.

## Commands, Tools & UI

`dsh-review-inbox` is host-only (no Web UI panel) and provides four tools plus a CLI:

| Surface | Name | Purpose |
| --- | --- | --- |
| Agent tool | `review_inbox_add` | Queue an exception item (`source`, `sessionId`, `tool`, `reason`, optional `ruleId` and allow-listed `evidence`) |
| Agent tool | `review_inbox_list` | List items filtered by status, source, or session |
| Agent tool | `review_inbox_show` | Inspect a single item snapshot by `id` |
| Agent tool | `review_inbox_resolve` | Record an `approve`, `reject`, or `supersede` decision with a note |
| CLI | `dsh-review-inbox` | Run `list`, `show`, `resolve`, or `add` with `--home <dir>` |

Full schemas and CLI examples are in [docs/configuration.md](docs/configuration.md).

## Configuration

`dsh-review-inbox` has zero runtime dependencies and requires no extra config keys beyond `cordis.patch.yml`. Set `DSH_HOME` (or `--home` on the CLI) to control the storage root (`~/.dsh` by default). See [docs/configuration.md](docs/configuration.md).

## Security Boundaries, Permissions & Known Limitations

- **Zero network, zero model calls**: Never sends webhooks, emails, chat messages, telemetry, or LLM requests.
- **Decision record only**: Resolving an item records a human decision; it never approves, replays, or retries a blocked tool call.
- **Intentional MVP scope**: No SLA, priority, owner assignment, multi-level approval chains, or Web UI panel.
- **Verification boundary**: Verified with `node --test` and temporary-profile install/remove smoke checks; live GUI session tool invocation and icon rendering remain unverified.

## Compatibility

- **DeepSeek Harness**: `>=0.4.0-rc.1 <0.5.0-0` (adapted for `0.4.1-alpha.1` PTC default mode)
- **Node.js**: `^24.22.3 || >=26.13.1`
- **Runtime dependencies**: Zero

## Extensions & Advanced Usage

- **Trust Suite pairing**: Pair `dsh-review-inbox` with `dsh-permission-rules`, `dsh-auto-review`, `dsh-audit-log`, and `dsh-review-lenses` — `dsh-review-inbox` and `dsh-audit-log` subscribe independently to `session/event` without sharing storage.
- **Throwaway testing**: Always pass `--home /tmp/dsh-home` (or override `DSH_HOME`) during local testing so your real `$DSH_HOME` remains untouched.

## FAQ

**Does resolving an item as `approve` automatically execute the blocked tool call?**
No. Resolving only appends an immutable human decision record (`resolvedAt`, `resolvedBy`, `note`).

**Can raw tool arguments leak into `items.jsonl`?**
No. Input validation enforces `additionalProperties: false` and permits only allow-listed `evidence` fields plus an optional SHA-256 `toolArgsHash`.

**Does `dsh-review-inbox` depend on `dsh-audit-log`?**
No. Both subscribe independently to the host `session/event` stream and share no storage or imports.

## Ecosystem & Interoperability

`dsh-review-inbox` is part of the PerryLink Trust Suite (`dsh-permission-rules`, `dsh-auto-review`, `dsh-review-inbox`, `dsh-audit-log`, `dsh-review-lenses`) within the PerryLink DeepSeek Harness plugin family. See [docs/family.md](docs/family.md) for the complete PerryLink plugin catalog.

## Development & License

```bash
npm test
```

Licensed under the [Apache-2.0](LICENSE) License.

Community plugin, not affiliated with DeepSeek.

<!-- automd:footer -->

### 从 DSH Desktop 市场安装

所有 PerryLink 插件均可在 DSH Desktop 内置市场中浏览：**市场 → 来源 → 添加来源 → 粘贴** `https://perrylink-dsh-catalog.perrylink.workers.dev/catalog-source.json` **→ 选中**。安装仍需通过市场的 npm 身份校验与你的确认。
<!-- /automd:footer -->
