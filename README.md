# dsh-review-inbox

**简体中文** | [English](README-en.md) | [繁體中文](README-zh-TW.md) | [日本語](README-ja.md) | [한국어](README-ko.md) | [हिन्दी](README-hi.md) | [Español](README-es.md) | [Português](README-pt.md) | [Français](README-fr.md) | [Deutsch](README-de.md) | [Русский](README-ru.md)

**面向 DeepSeek Harness `dsh-auto-review` 回退与 `dsh-permission-rules` `ask` 事件的本地人工例外队列：仅以白名单 `evidence` 与可选 SHA-256 `toolArgsHash` 记录、查看并解决例外条目，绝不落盘工具参数原文。**

> 兼容性：DSH `>=0.4.0-rc.1 <0.5.0-0`（已适配 `0.4.1-alpha.1` PTC 默认模式） · Node `^24.22.3 || >=26.13.1` · Apache-2.0 · 零运行时依赖 · 详见 [市场详情（中文）](docs/MARKET-zh.md) / [Market Detail (EN)](docs/MARKET-en.md)

## 快速上手

安装插件到 DeepSeek Harness profile：

```bash
dsh plugin --profile web add dsh-review-inbox
```

通过 CLI 针对临时或目标 `DSH_HOME` 查看与处理条目（Windows PowerShell 可使用 `$env:TEMP\dsh-home`）：

```bash
node bin/dsh-review-inbox.mjs list --home /tmp/dsh-home
node bin/dsh-review-inbox.mjs show <id> --home /tmp/dsh-home
node bin/dsh-review-inbox.mjs resolve <id> --decision approve --note "reviewed" --home /tmp/dsh-home
```

重启 profile 后也可直接在对话中试一句：`使用 review_inbox_list 列出所有待处理的人工例外条目，并用 review_inbox_show 查看详情。`

## 核心能力

- **四工具 + 同口径 CLI**：注册 `review_inbox_add`、`review_inbox_list`、`review_inbox_show`、`review_inbox_resolve`，与 `dsh-review-inbox` CLI 共享同一套校验和存储逻辑。
- **追加式本地持久化**：通过独占 `wx` 锁（`items.jsonl.lock`，30 秒过期阈值）将完整 JSONL 快照写入 `$DSH_HOME/storages/dsh-review-inbox/items.jsonl`，读取按 `id` 折叠（后写覆盖前写），无陈旧内存缓存。
- **自动去重与不可变决策**：相同未决条目自动去重；解决条目时追加包含 `resolvedAt`、`resolvedBy`、`note` 的新快照，不篡改历史行。
- **严格隐私边界**：强制 `additionalProperties: false`，绝不接收或保存工具参数原文，仅接受白名单 `evidence`（`autoReviewVerdict`、`permissionDecision`）与可选 SHA-256 `toolArgsHash`。
- **被动订阅（passive ingestion）**：独立监听宿主 `session/event` 分发的 `autoReview/verdict` 与 `permissionRules/decision`，与 `dsh-audit-log` 解耦。

## 命令与工具

本插件为纯 Host 端实现（无 Web UI 面板），提供 4 个 Agent 工具与 1 个 CLI：

| 入口 | 名称 | 用途 |
| --- | --- | --- |
| Agent 工具 | `review_inbox_add` | 入队例外条目（`source`、`sessionId`、`tool`、`reason`，可选 `ruleId` 与白名单 `evidence`） |
| Agent 工具 | `review_inbox_list` | 按状态、来源或会话筛选列出条目 |
| Agent 工具 | `review_inbox_show` | 按 `id` 查看单条快照详情 |
| Agent 工具 | `review_inbox_resolve` | 记录 `approve`、`reject` 或 `supersede` 人工决策与备注 |
| CLI | `dsh-review-inbox` | 使用 `--home <dir>` 执行 `list`、`show`、`resolve`、`add` |

完整 Schema 与 CLI 示例见 [docs/configuration.md](docs/configuration.md)。

## 配置

零额外必填配置项，安装后通过 `cordis.patch.yml` 自动挂载（Cordis ID：`perrylink-review-inbox`）。可通过环境变量 `DSH_HOME` 或 CLI `--home` 指定存储根目录（默认 `~/.dsh`，数据位于 `$DSH_HOME/storages/dsh-review-inbox`）。详见 [docs/configuration.md](docs/configuration.md)。

## 安全边界与已知限制

- **零外联、零模型调用**：不发送 webhook、IM、email、遥测或 LLM 请求。
- **仅记录决策**：将条目解决为 `approve` 只会追加不可变决策记录，不会自动放行、重放或重试被拦截的工具调用。
- **克制的 MVP scope**：不包含 SLA、责任人（owner）分派、评论串（comment thread）、多级审批流或独立 Web UI。
- **生态协同**：属于 PerryLink Trust Suite（与 `dsh-auto-review`、`dsh-permission-rules`、`dsh-audit-log`、`dsh-review-lenses` 协同），目录见 [docs/family.md](docs/family.md)。

## 开发与许可证

```bash
pnpm run check
```

基于 [Apache-2.0](LICENSE) 许可证发布。Community plugin, not affiliated with DeepSeek.
