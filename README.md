# dsh-review-inbox

**Not affiliated with DeepSeek.** DeepSeek Harness, DeepSeek, and their marks
belong to their respective owners; this is an independent community plugin.

A narrow **local human-exception queue** for `dsh-auto-review` fallbacks and
`dsh-permission-rules` asks in DeepSeek Harness (DSH). It records an exception,
lets an operator list and inspect it, and records an approve / reject /
supersede decision with a note. It is intentionally small.

> **MVP status (0.2.2):** the bundle, tools, CLI, tests and adapter contract are
> implemented. Automatic ingestion listens to `session/event` dispatch for
> `autoReview/verdict` and `permissionRules/decision`; it is best-effort and
> depends on the source plugin emitting its audit event (both may disable
> session audit on 0.3.0-rc.2). See [Automatic ingestion](#automatic-ingestion).
> It was installed and removed in a temporary DSH profile on 2026-12-16 and
> re-checked with a packed tarball on 2026-12-19; the four tools were not
> invoked in a running GUI session. **Published on npm as
> `dsh-review-inbox@0.2.2` on 2026-12-19** (first release, maintainer npm
> token, no npm provenance).

Last verified on DeepSeek Harness `dsh-v0.3.0-rc.4` (2026-12-18; re-checked
2026-12-19 on Node `v24.22.3`).

## MVP boundary

In scope:

- Four tools registered on the host `tools` service: `review_inbox_add`,
  `review_inbox_list`, `review_inbox_show`, `review_inbox_resolve`.
- Local persistence in `$DSH_HOME/storages/dsh-review-inbox/items.jsonl`.
- Deduplication of an identical **open** item, source/session filtering, and
  an immutable resolution record (`resolvedAt`, `resolvedBy`, `note`).
- Privacy: raw tool arguments are never accepted or stored; only an
  allow-listed `evidence` object and an optional SHA-256 `toolArgsHash`.

Out of scope for this MVP:

- No owner, SLA, priority, multi-level approval, comment threads, or full
  ticket fields.
- No IM, chat, email, or webhook notifications.
- No approval execution: resolving an inbox item does **not** approve, replay,
  or retry a tool call; it only records a human decision.
- Automatic ingestion is best-effort session-event listening; no backfill,
  no retry, and no plugin UI/panel.
- No edits to `dsh-auto-review` or `dsh-permission-rules`; their integration
  call sites remain a separate change.

## Trust Suite

`dsh-review-inbox` is part of the PerryLink **Trust Suite**, a set of
independent, non-official plugins:

- [dsh-permission-rules](https://github.com/PerryLink/dsh-permission-rules) —
  rule-based allow / deny / ask decisions and network policy.
- [dsh-auto-review](https://github.com/PerryLink/dsh-auto-review) — second-model
  review before risky tool calls.
- **dsh-review-inbox** (this package) — the human-exception queue.
- [dsh-audit-log](https://github.com/PerryLink/dsh-audit-log) — the hash-chained
  audit authority, retention and SIEM export.
- [dsh-review-lenses](https://github.com/PerryLink/dsh-review-lenses) — review
  lenses for the Session review view (a UI filter, not in the event loop).

This package and `dsh-audit-log` subscribe **independently** to the same host
`internal/dispatch` `session/event` stream; they share no storage and do not
import each other. The inbox queues only human exceptions, while the audit log
records every mapped event. CUA evidence is captured by audit-log only. The
shared contract, commands, verified layers and limits are documented in the
audit-log repository:
[docs/TRUST-SUITE.md](https://github.com/PerryLink/dsh-audit-log/blob/main/docs/TRUST-SUITE.md).

## Install and status

The package has no runtime dependencies (Node built-ins only). When installed
as a local DSH bundle, `cordis.patch.yml` inserts the `dsh-review-inbox` row
and `apply()` registers the four tools. This MVP was exercised with
`node --test` and a temporary DSH profile install/remove on 2026-12-16, and
re-checked with a packed tarball on 2026-12-19; the plugin row, icon and locale
rendering in a running GUI remain unverified.

```sh
# npm (first publication: 2026-12-19)
dsh plugin --profile web add dsh-review-inbox

# GitHub channel
dsh plugin --profile web add github:PerryLink/dsh-review-inbox

# local checkout or packed tarball
dsh plugin --profile web add /path/to/dsh-review-inbox
```

`web` is only an example profile name; pass the profile you actually use.

For manual/local development, point `DSH_HOME` at a throwaway directory before
calling the tools. Never point tests at the real `$DSH_HOME`.

### Runtime Cost & Permissions at a Glance

| Dimension | Declaration & Boundary |
|---|---|
| **Mounted Surface** | 4 host tools (`review_inbox_add`, `review_inbox_list`, `review_inbox_show`, `review_inbox_resolve`), `dsh-review-inbox` CLI, and passive `session/event` listener (host-only, no UI, zero third-party deps) |
| **Permissions & Isolation** | Local append-only persistence under `$DSH_HOME/storages/dsh-review-inbox/`; raw tool arguments are never accepted or stored (allow-listed `evidence` + optional SHA-256 `toolArgsHash` only) |
| **Network & Egress** | Zero network calls, zero webhooks/notifications, zero telemetry |
| **Model & Context Cost** | 0 model calls; resolving an inbox item only records a human decision and never replays or executes tool calls |

## CLI (operations)

```sh
node bin/dsh-review-inbox.mjs list --home /tmp/dsh-home
node bin/dsh-review-inbox.mjs show <id> --home /tmp/dsh-home
node bin/dsh-review-inbox.mjs resolve <id> --decision approve --note "reviewed" --home /tmp/dsh-home
node bin/dsh-review-inbox.mjs add --home /tmp/dsh-home --json '{"source":"auto-review","sessionId":"s1","tool":"bash","reason":"reviewer timed out"}'
```

The CLI uses the same storage and validation as the four model-visible tools,
prints JSON, and accepts `--home` so it can target a throwaway profile.

## Storage

```text
$DSH_HOME/storages/dsh-review-inbox/
  items.jsonl      # append-only item snapshots; last record per id wins
  items.jsonl.lock # transient exclusive lock used by add/resolve
```

- Writes are serialized with an exclusive lock file (`wx`, 30 s stale
  threshold); each add or resolve appends one full item JSON line.
- Reads fold the whole file by `id` (last write wins, first-seen order
  preserved). There is no in-memory cache, so a new process sees the file as
  it stands.
- Malformed lines (for example a torn write) are skipped; a missing trailing
  newline is repaired before the next append.
- `DSH_HOME` defaults to `~/.dsh` when unset. Nothing is written outside the
  storage directory.

## Data model

```json
{
  "id": "ri_5f0e...",
  "sessionId": "9ecb243d-...",
  "tool": "bash",
  "ruleId": "auto:0123456789abcdef",
  "source": "permission-rules",
  "reason": "write outside the workspace requires approval",
  "evidence": {
    "permissionDecision": {
      "action": "ask",
      "outcome": "ask",
      "ruleId": "auto:0123456789abcdef",
      "ruleIndex": 2
    },
    "toolArgsHash": "a3f1...64 hex..."
  },
  "status": "open",
  "createdAt": "2026-12-14T12:00:00.000Z",
  "resolvedAt": null,
  "resolvedBy": null,
  "note": null
}
```

- `source`: `auto-review` or `permission-rules`.
- `status`: `open`, `approved`, `rejected`, or `superseded`.
- `evidence`: optional `autoReviewVerdict`, `permissionDecision`, and
  `toolArgsHash`; no other fields are accepted. `toolArgsHash` is a SHA-256 hex
  digest (an optional `sha256:` prefix and uppercase hex are normalized).
- Resolution metadata is stored as `createdAt`, `resolvedAt`, `resolvedBy`
  (the `by` input), and `note`. Open items store `null` for the three
  resolution fields.
- An item is never mutated in place: resolution and superseding append a new
  snapshot with the same `id`; the latest snapshot wins.

## Tools

### `review_inbox_add`

Input schema (additional properties are rejected at runtime):

```json
{
  "type": "object",
  "additionalProperties": false,
  "required": ["source", "sessionId", "tool", "reason"],
  "properties": {
    "source": { "type": "string", "enum": ["auto-review", "permission-rules"] },
    "sessionId": { "type": "string" },
    "tool": { "type": "string" },
    "ruleId": { "type": "string" },
    "reason": { "type": "string" },
    "evidence": {
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "autoReviewVerdict": {
          "type": "object",
          "additionalProperties": false,
          "properties": {
            "reviewId": { "type": "string" },
            "decision": { "type": "string", "enum": ["allow", "deny"] },
            "fallback": { "type": "string", "enum": ["timeout", "cancelled", "unavailable", "schema"] },
            "riskLevel": { "type": "string", "enum": ["low", "medium", "high"] },
            "escalation": { "type": "string", "enum": ["risk-policy"] },
            "outcome": { "type": "string", "enum": ["allowed-once", "rejected", "cancelled", "unavailable"] }
          }
        },
        "permissionDecision": {
          "type": "object",
          "additionalProperties": false,
          "properties": {
            "action": { "type": "string", "enum": ["allow", "deny", "ask", "passthrough"] },
            "outcome": { "type": "string", "enum": ["allow", "deny", "ask"] },
            "ruleId": { "type": "string" },
            "ruleIndex": { "type": "integer" },
            "dryRun": { "type": "boolean" }
          }
        },
        "toolArgsHash": { "type": "string" }
      }
    }
  }
}
```

Limits: `sessionId` and `tool` ≤ 200 chars, `ruleId` ≤ 256, `reason` ≤ 2000,
`id` ≤ 200. `ruleId` falls back to `evidence.permissionDecision.ruleId` when
omitted, otherwise it is stored as `null`.

Deduplication: an **open** item with the same fingerprint (source, sessionId,
tool, ruleId, reason, normalized evidence) is returned unchanged with
`deduplicated: true`; nothing is appended. The same payload reported after the
item was resolved creates a new open item (a new occurrence). Use
`review_inbox_resolve` with `supersede` to retire stale open items.

### `review_inbox_list`

```json
{ "status": "open", "sessionId": "9ecb243d-...", "source": "auto-review", "limit": 100 }
```

All fields are optional. `status` defaults to `open` and accepts `open`,
`approved`, `rejected`, `superseded`, or `all`; `limit` is 1–500 (default 100).
Results are ordered oldest-first. Output: `{ ok, count, total, items }`, where
`count` is the returned page and `total` is the number of matching items.

### `review_inbox_show`

Input: `{ "id": "ri_..." }`. Returns `{ ok, item }` for any status, or
`{ ok: false, code: "NOT_FOUND", error }`.

### `review_inbox_resolve`

Input:

```json
{ "id": "ri_...", "decision": "approve", "note": "one-off write approved", "by": "operator-a" }
```

`decision` is `approve` → `approved`, `reject` → `rejected`, or `supersede` →
`superseded`. `note` and `by` are optional. Only `open` items can be resolved;
a second resolve returns `code: "NOT_OPEN"` and the stored item is unchanged.

Errors are returned as `{ ok: false, code, error }` with codes `INVALID_INPUT`,
`NOT_FOUND`, `NOT_OPEN`, or `STORAGE_ERROR`. Error messages never echo
rejected values (so a mistaken raw-argument field is not persisted in a tool
error).

## Automatic ingestion and adapter integration

### Automatic ingestion

`apply(ctx)` subscribes to `internal/dispatch` with `{ global: true }` and
handles `session/event`:

- `plugin:dsh-auto-review/verdict` (or historical `autoReview/verdict`) →
  `autoReviewVerdictToInput`;
- `permissionRules/decision` (including the 0.3.x `plugin:dsh-permission-rules/decision`
  spelling) → `permissionRulesDecisionToInput`.

Human exceptions are enqueued with `addItem` (same dedupe as the tool path).
The listener is silent on malformed events and storage errors so it cannot
break console dispatch. It is best effort: both audit events are log-only.
`permission-rules` with the 0.3.x audit bridge (PR #54) writes marked
`plugin:dsh-permission-rules/decision` records on `0.3.0-rc.2`, so enforced
asks are ingested there; older builds disable session audit and emit
nothing. `dsh-auto-review` with PR #94 resolves `appendPluginRecord` from
`@deepseek-ai/dsh-session-store`, so its verdicts also land as
`plugin:dsh-auto-review/verdict` records on `0.3.0-rc.2`; older auto-review
builds may still disable session audit and send no fallback verdicts. No
backfill, no retry.

Re-checked on 2026-12-19 against `dsh-permission-rules@0.10.1`,
`dsh-auto-review@0.16.2`, and DSH `0.3.0-rc.4`: the source packages write
`plugin:dsh-permission-rules/decision` and `plugin:dsh-auto-review/verdict`
rows through the host plugin-record API, and their payloads contain the
`toolName` / `action` / `outcome` / `fallback` / `escalation` fields the
adapters read. Permission-rules network asks (`permissionRules/network`) and
auto-review `rejection` / `circuit` / `state` / `override` rows remain out of
scope. If a source plugin has session audit disabled, its events are absent and
the inbox stays idle; this listener does not backfill.

### Why the source events may be absent

Checked on 2026-12-14 against DSH `0.3.0-rc.2` and the checkouts
`dsh-auto-review@0.15.12` / `dsh-permission-rules@0.8.15`:

1. **Neither plugin emits a listenable approval/fallback Cordis event.**
   Neither registers a model-facing tool (`ctx.tools.register`) or declares a
   custom Cordis event; both register slash commands, waterfall listeners,
   and a runtime service.
   - `dsh-auto-review` registers `approval/request` (answerer), `tools/post-execute`,
     `agent/pre-step`, `/auto-review`, and provides `autoReviewRuntime`. It
     emits no `ctx.emit` hook; its fallback is recorded in the durable
     `autoReview/verdict` (or `plugin:dsh-auto-review/verdict`) session event
     only when `auditMayAppend()` is true.
   - `dsh-permission-rules` registers `tools/pre-execute`, `tools/post-execute`,
     `/rules`, and provides `permissionRulesRuntime`. It emits no `ctx.emit`
     hook; its decisions land in `permissionRules/decision` session events only
     when its audit writer is available.
   - Both runtime services are evaluation/answerer surfaces, not observer APIs
     (`autoReviewRuntime.answerDetailed` is the answerer entry; no callback
     stream; `permissionRulesRuntime` exposes rule loading/commands).
2. **On DSH 0.3.0-rc.2, source audit support depends on the plugin build.**
   - `appendPluginRecord` is exported from `@deepseek-ai/dsh-session-store` in
     0.3.0-rc.2, not from `@deepseek-ai/dsh-session`, where auto-review 0.15.12
     originally looked for it. With its checked-out peer (`0.2.3-alpha.4`),
     `isUnmarkedHostVersion` is true and `loadAppendPluginRecord()` returns
     `null`, so that build disables session-log audit and falls back to its
     in-memory mirror. PR #94 fixes the resolver (tries both specifiers) and
     classifies 0.3.x prereleases as unmarked for the legacy fallback, so the
     0.3.0-rc.2 host writes `plugin:dsh-auto-review/verdict` records.
   - `dsh-permission-rules` 0.8.15 here includes the 0.3.x audit bridge
     (PR #54): on `0.3.0-rc.2+` it writes marked
     `plugin:dsh-permission-rules/decision` / `/network` records through
     `appendPluginRecord`, so decision events do land. Pre-bridge builds keep
     the old behavior and disable session-log audit on unmarked hosts.
3. **First-party `approval/asked` / `approval/decided` cannot attribute the
   source.** They carry `toolName`, `callId`, `reason`, and an outcome, but no
   source, `ruleId`, or auto-review fallback marker. To use them we would have
   to guess whether an ask came from permission-rules or that a decision was an
   auto-review fallback. This MVP does not guess; it exposes a deliberate
   adapter boundary instead.

   Likewise, the listenable `approval/request` waterfall and a
   `tools/pre-execute` observer cannot attribute the exception: the former
   carries `toolName`/`callId`/`reason` but no arguments, `ruleId`, or
   fallback marker, and the latter only sees the final pre-execute decision
   without telling whether a permission rule or another asker produced it.

The listener above is wired to the durable session-event vocabulary; with
PR #54 (permission-rules) and PR #94 (auto-review) both sources write marked
plugin records on 0.3.0-rc.2, so ingestion receives their exceptions without
changes to this plugin. Direct `review_inbox_add` calls remain available for
older builds or other producers.

### How `dsh-auto-review` would call `review_inbox_add`

Map an `autoReview/verdict` event (or the equivalent in `review()` / `finish()`)
when it is a human exception. The optional helper
`autoReviewVerdictToInput(sessionId, verdict, options)` from
`dsh-review-inbox/adapters` implements exactly this mapping:

- Trigger: `fallback` present, `escalation === 'risk-policy'`, or `outcome`
  absent (the request was delegated to the human approval chain, including
  `denyPolicy: 'ask'`). Settled `allow` / `deny` verdicts with an `outcome` and
  no fallback/escalation are ordinary auto-review decisions and are skipped.
  `autoReview/rejection` (deterministic `never`) and `autoReview/circuit` are
  not mapped.
- `source`: `"auto-review"`.
- `sessionId`: `request.agent.session.id` (or the owning session id of the
  verdict event).
- `tool`: `verdict.toolName`.
- `ruleId`: the adapter's matched risk/policy id when it has one, else omitted
  (`null` in the stored item).
- `reason`: derived as `auto-review fallback (<kind>): <error>`, an escalation
  summary, or an unsettled-request summary; a caller may pass a redacted
  override. Keep it ≤ 2000 characters.
- `evidence.autoReviewVerdict`: allow-listed subset `{ reviewId, decision,
  fallback, riskLevel, escalation, outcome }`.
- `evidence.toolArgsHash`: SHA-256 of the pending call's canonical arguments
  when the adapter has them. The `approval/request` payload exposes `toolName`
  and `callId` but **not** arguments; hash from the logged `tool/call` when
  available or omit the hash. Never pass raw arguments.

Example (conceptual call site; not applied in auto-review 0.15.12):

```js
import { autoReviewVerdictToInput } from 'dsh-review-inbox/adapters'

// Inside auto-review after a verdict / fallback, or in a bridge that observes it:
const input = autoReviewVerdictToInput(session.id, verdict, { toolArgsHash })
if (input) {
  // Either invoke the model/host tool `review_inbox_add` with `input`,
  // or, if this package is imported directly:
  // await import('dsh-review-inbox').then(({ addItem }) => addItem(input))
}
```

Direct `review_inbox_add` payload for a fallback:

```json
{
  "source": "auto-review",
  "sessionId": "9ecb243d-...",
  "tool": "bash",
  "reason": "auto-review fallback (timeout): reviewer timed out after 5000ms",
  "evidence": {
    "autoReviewVerdict": {
      "reviewId": "rv-1",
      "fallback": "timeout",
      "outcome": "rejected"
    },
    "toolArgsHash": "a3f1...64 hex..."
  }
}
```

### How `dsh-permission-rules` would call `review_inbox_add`

Use the ask branch of `PermissionRulesRuntime.preExecute()` (where `exec.name`
and `exec.arguments` exist) or a consumer of a durable
`permissionRules/decision` event. The optional helper
`permissionRulesDecisionToInput(sessionId, decision, options)` implements the
mapping:

- Trigger: `(action === 'ask' || outcome === 'ask') && !dryRun`. Dry-run
  matches did not enforce and are skipped. Proxy-level
  `permissionRules/network` ask blocks are not mapped in this MVP.
- `source`: `"permission-rules"`.
- `sessionId`: `exec.agent.session.id` (or the event's session id).
- `tool`: `decision.toolName` (`exec.name`).
- `ruleId`: `decision.ruleId` (or the matched rule's `ruleId`), else omitted.
- `reason`: `decision.reason` / the matched rule's `reason`; a caller may pass
  a redacted override.
- `evidence.permissionDecision`: `{ action, outcome, ruleId, ruleIndex, dryRun }`.
- `evidence.toolArgsHash`: `sha256ToolArgs(exec.arguments)` — the helper hashes
  canonical JSON; the arguments themselves never enter the inbox. Rule file
  paths and `cwd` are intentionally not copied into evidence.

Example (conceptual call site; not applied in permission-rules 0.8.15):

```js
import { permissionRulesDecisionToInput } from 'dsh-review-inbox/adapters'

// In the ask branch of preExecute(exec, next), before returning { kind: 'ask', ... }:
const input = permissionRulesDecisionToInput(exec.agent?.session.id, {
  toolName: exec.name,
  action: 'ask',
  outcome: 'ask',
  ruleId: hit?.rule.ruleId,
  ruleIndex: hit?.ruleIndex,
  reason,
}, { toolArgs: exec.arguments })
if (input) addItem(input) // or invoke the review_inbox_add tool
```

Direct `review_inbox_add` payload for an ask:

```json
{
  "source": "permission-rules",
  "sessionId": "9ecb243d-...",
  "tool": "bash",
  "ruleId": "auto:0123456789abcdef",
  "reason": "write outside the workspace requires approval",
  "evidence": {
    "permissionDecision": {
      "action": "ask",
      "outcome": "ask",
      "ruleId": "auto:0123456789abcdef",
      "ruleIndex": 2
    },
    "toolArgsHash": "a3f1...64 hex..."
  }
}
```

### Computing `toolArgsHash`

`sha256ToolArgs` in `dsh-review-inbox/adapters` hashes canonical JSON (object
keys sorted recursively, arrays in order) with SHA-256 and returns a
64-character lowercase hex digest. Any adapter that uses the same canonical
JSON produces the same hash; never substitute a hash of a display string or
paste arguments into `reason`.

## Privacy

- Raw tool arguments are rejected at the top level and inside `evidence`
  (unknown fields such as `toolArgs` or `arguments` cause `INVALID_INPUT`).
- `toolArgsHash` must look like a SHA-256 digest; plaintext values are rejected.
- Evidence is an allow-list; rule file paths, `cwd`, and user/agent text are
  not stored by the inbox.
- `reason` is free text supplied by the caller; redact it before calling. The
  inbox bounds its length but does not attempt secret scanning.
- Data stays on the local machine under `$DSH_HOME/storages/dsh-review-inbox`.
  There is no network access, IM/email, or telemetry in this plugin.

## Security, permissions and telemetry

- **Permissions:** host-only Cordis plugin. It injects the `tools` service,
  registers the four tools, and subscribes to `internal/dispatch`
  (`session/event`). It registers no client/UI code and no network handlers.
- **Data access:** reads/writes only the configured inbox storage directory
  (`$DSH_HOME/storages/dsh-review-inbox/` by default) when invoked by the
  operator, a tool call, the CLI, or the event listener.
- **Network and telemetry:** no network access, no outbound telemetry, no
  analytics, no remote calls, and no model calls.
- **Security boundary:** resolving an item records a human decision only; it
  does not approve, replay, or retry a tool call. The inbox is not a policy
  enforcement point and does not replace the approval flow. Raw tool arguments
  are rejected; `reason` is caller-supplied free text and is not secret-scanned.
- **Non-official:** an independent community plugin, not affiliated with,
  audited by, or endorsed by DeepSeek. It is not a certified security product.

## Tests

```sh
node --test tests/*.test.mjs
```

Coverage:

- `tests/inbox.test.mjs` — add/list/show/resolve (approve, reject, supersede),
  session/source/status filters, dedupe of repeated open adds, privacy
  rejection of raw arguments, ruleId/hash normalization, persistence across a
  fresh child process, torn-line recovery, and tool disposal.
- `tests/adapters.test.mjs` — canonical `sha256ToolArgs`, auto-review
  fallback/escalation/unsettled mapping vs skipped settled verdicts,
  permission-rules ask mapping vs dry-run/allow/passthrough, dedupe, and
  plaintext-absence checks.
- `tests/plugin.test.mjs` — manifest/engines/patch/license/locale/icon checks,
  README boundary/non-affiliation checks, DSH schema-subset checks, and schema
  validation of every tool's output and rendered text.
- `tests/cli.test.mjs` — operations CLI add/list/show/resolve and `--help`.

Current suite: **28/28** passing (`npm test`; re-run 2026-12-18 and 2026-12-19 on Node `v24.22.3`).

Tests use a `mkdtemp` directory as `DSH_HOME` and remove it afterwards; they
never touch the real profile's storage.

## Compatibility and unverified items

- Targets DSH `0.3.x` (`engines.dsh: >=0.2.2-0 <0.4.0-0 || >=0.3.0-0 <0.4.0-0`), Node
  `^22.19.0 || >=24.0.0`; verified with Node `24.22.3` running `node --test` (2026-12-18 re-run; semver accepts `0.3.0-rc.4`, rejects `0.4.0-0`).
- Inspected on 2026-12-14 against the DSH `0.3.0-rc.2` checkout for the adapter/event
  evidence above; the rc.2 behavior notes are kept as historical evidence. The
  event contract and payload fields were re-checked on 2026-12-19 against 0.3.x
  source packages (see [Automatic ingestion](#automatic-ingestion)). Temporary
  profile install/remove and packed-tarball install verified; GUI invocation
  remains unverified. **Published to npm as `dsh-review-inbox@0.2.2` on
  2026-12-19; first publication used a maintainer npm token and has no npm
  provenance.**
- Not verified: rendered plugin row/icon/locale in the Web GUI; live
  auto-review/permission-rules audit emission in a running GUI session (the
  listener is wired and source event shapes were checked; audit may be disabled
  by a source plugin or its host); network/IM delivery (out of scope);
  concurrent multi-process contention under heavy load.
- No changes were made to `dsh-auto-review` or `dsh-permission-rules`.

## License

Apache-2.0. See [LICENSE](./LICENSE). Not affiliated with DeepSeek.
