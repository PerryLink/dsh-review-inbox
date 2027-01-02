# 人工例外队列（dsh-review-inbox）

面向 DeepSeek Harness `dsh-auto-review` 回退与 `dsh-permission-rules` `ask` 事件的轻量级本地人工例外队列。所有条目均以仅允许白名单 `evidence`（含可选 SHA-256 `toolArgsHash`）的追加式 JSONL 快照存储在 `$DSH_HOME/storages/dsh-review-inbox/items.jsonl`，绝不接收或落盘工具参数原文。

## 核心价值

- **四工具 + 同口径 CLI**：注册 `review_inbox_add`、`review_inbox_list`、`review_inbox_show`、`review_inbox_resolve`，并提供 `dsh-review-inbox` CLI 实现完全一致的校验与存储读写。
- **被动订阅与手动入队并存**：自动监听宿主 `session/event` 中的 `autoReview/verdict` 与 `permissionRules/decision`，独立于 `dsh-audit-log` 运行。
- **不可变决策留痕**：使用独占文件锁串行追加 `approve`、`reject`、`supersede` 决策快照，按 `id` 折叠最新状态，保留完整历史轨迹。

## 适用场景

- 需要在本地集中查看并人工确认高风险工具调用回退与权限询问记录的团队。
- 对工具参数隐私敏感、仅允许保存白名单证据字段与哈希摘要的合规环境。

## 安全与边界

- 零网络请求、零模型调用、零外部通知（不发 IM、email 或 webhook）。
- 解决条目仅记录人工决策，不会自动放行、重放或重试被拦截的工具调用。
- 聚焦 MVP 范围：不包含 SLA、责任人（owner）分派、评论串（comment thread）或多级审批流。
