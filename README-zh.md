# dsh-review-inbox

[![License](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](LICENSE) [![DSH plugin](https://img.shields.io/badge/dsh--plugin-✅-green)](https://github.com/topics/dsh-plugin)

[English](README-en.md) | 简体中文

**面向 DeepSeek Harness `dsh-auto-review` 回退与 `dsh-permission-rules` 询问事件的本地人工异常队列——仅记录白名单证据，支持查看、去重与不可变裁决落盘。**

<!-- automd:compat -->
DSH `>=0.4.0-rc.1 <0.5.0-0` · Node `>=24.9.0 <25 || >=26.13.1` · Apache-2.0 · 零运行时依赖
<!-- /automd:compat -->

<!-- automd:npm-downloads -->
> npm 累计下载量：**524**（2026-12-19 至 2026-12-21，[官方 API 核验](https://api.npmjs.org/downloads/point/2026-12-19:2026-12-21/dsh-review-inbox)；npm 官方口径，含 CI/镜像/爬虫）
<!-- /automd:npm-downloads -->

## 简介

`dsh-review-inbox` 是 PerryLink Trust Suite 中的轻量级纯本地人工异常收件箱。当 `dsh-auto-review` 触发回退或 `dsh-permission-rules` 产出 `ask` 时，操作员可将异常入队、按会话或来源筛选查看，并以追加快照方式记录 `approve`、`reject` 或 `supersede` 人工裁决与备注。

插件严格拒绝接收或存储原始工具调用参数，只接受白名单 `evidence` 字段（`autoReviewVerdict`、`permissionDecision` 与可选 SHA-256 `toolArgsHash`），并以追加写 JSONL 持久化至 `$DSH_HOME/storages/dsh-review-inbox/items.jsonl`。

## 快速上手

在 DeepSeek Harness Profile 中安装插件：

```bash
dsh plugin --profile web add dsh-review-inbox
```

通过 CLI 对指定 `DSH_HOME`（建议开发时指向临时目录；Windows PowerShell 可改为 `$env:TEMP\dsh-home`）查询或裁决队列条目：

```bash
node bin/dsh-review-inbox.mjs list --home /tmp/dsh-home
node bin/dsh-review-inbox.mjs show <id> --home /tmp/dsh-home
node bin/dsh-review-inbox.mjs resolve <id> --decision approve --note "reviewed" --home /tmp/dsh-home
```

重启对应 profile 后，也可在对话中直接试一句：`用 review_inbox_list 列出当前待人工裁决的异常队列条目`。

## 核心能力

- **四个宿主工具 + 同源 CLI**：注册 `review_inbox_add`、`review_inbox_list`、`review_inbox_show`、`review_inbox_resolve`，与 `dsh-review-inbox` CLI 共用同一套校验与存储层。
- **追加写本地持久化**：通过独占锁文件（`items.jsonl.lock`，30 秒过期阈值）串行追加至 `$DSH_HOME/storages/dsh-review-inbox/items.jsonl`；读取按 `id` 折叠（末次写入生效），无陈旧内存缓存。
- **自动去重与不可变裁决**：对相同未关闭条目自动去重；裁决操作（`resolvedAt`、`resolvedBy`、`note`）追加新快照而不覆写历史行。
- **严格隐私边界**：强制 `additionalProperties: false`，绝不存储原始工具参数，仅保留白名单 `evidence` 与可选 SHA-256 `toolArgsHash`。
- **被动事件订阅**：尽力监听宿主 `session/event` 中的 `autoReview/verdict` 与 `permissionRules/decision`，与 `dsh-audit-log` 相互独立。

## 工作原理

1. **入队采集**：通过 `review_inbox_add` / CLI `add` 显式写入，或由被动监听器接收 `dsh-auto-review` 与 `dsh-permission-rules` 发出的会话事件。
2. **串行校验落盘**：获取排他锁后按白名单 schema 校验并追加一行 JSONL（读取时自动跳过残缺行并在下次写入前修补缺失换行）。
3. **人工裁决记录**：操作员通过工具或 CLI 执行 `approve` / `reject` / `supersede`，追加同 `id` 的最终状态快照。

## 命令、工具与界面

插件纯宿主侧运行（无 Web UI 面板），提供四个代理工具与 CLI：

| 入口类型 | 名称 | 用途说明 |
| --- | --- | --- |
| 代理工具 | `review_inbox_add` | 添加异常条目（`source`、`sessionId`、`tool`、`reason` 及白名单 `evidence`） |
| 代理工具 | `review_inbox_list` | 按状态、来源或会话筛选列出条目 |
| 代理工具 | `review_inbox_show` | 按 `id` 查看单条异常详情 |
| 代理工具 | `review_inbox_resolve` | 记录 `approve`、`reject` 或 `supersede` 人工裁决与备注 |
| CLI 命令 | `dsh-review-inbox` | 支持 `list`、`show`、`resolve`、`add` 并可用 `--home` 指定目录 |

完整字段说明与命令示例见 [docs/configuration.md](docs/configuration.md)。

## 配置

零运行时依赖，除 `cordis.patch.yml` 外无需额外配置键；通过 `DSH_HOME`（默认 `~/.dsh`）或 CLI `--home` 指定存储根目录，详见 [docs/configuration.md](docs/configuration.md)。

## 安全边界、权限与已知限制

- **零网络、零模型调用**：不发 webhook、邮件或 IM 通知，无遥测，不调用 LLM。
- **仅记录裁决，不重放执行**：标记 `approve` 仅落盘人工结论，不会自动重放或重新执行被拦截的工具调用。
- **MVP 刻意边界**：不包含工单指派、SLA、优先级、多级审批链与 Web 面板。
- **实测边界**：已通过 `node --test` 与临时 Profile 装卸冒烟验证；真实运行态 Web GUI 会话工具调用与图标渲染尚未实测。

## 兼容性

- **DeepSeek Harness**：`>=0.4.0-rc.1 <0.5.0-0`
- **Node.js**：`>=24.9.0 <25 || >=26.13.1`
- **运行时依赖**：零依赖

## 扩展与进阶

- **Trust Suite 协同**：可与 `dsh-permission-rules`、`dsh-auto-review`、`dsh-audit-log`、`dsh-review-lenses` 组合部署；本插件与 `dsh-audit-log` 各自独立订阅 `session/event`，不共享存储。
- **安全本地调试**：本地测试时始终传入 `--home /tmp/dsh-home` 或隔离 `DSH_HOME`，避免污染真实配置目录。

## FAQ

**把一条异常标为 `approve` 后，DSH 会自动重新执行那个工具吗？**
不会。裁决只追加不可变的人工结论记录，不触发工具重放。

**敏感的工具调用参数会被写进 `items.jsonl` 吗？**
不会。输入严格限制在白名单 `evidence` 字段与可选 SHA-256 `toolArgsHash`，原始参数会被拒绝。

**是否必须先安装 `dsh-audit-log` 才能用 `dsh-review-inbox`？**
不需要。两者彼此独立、零互相导入，可按需单独安装。

## 生态与互操作

`dsh-review-inbox` 属于 PerryLink Trust Suite（`dsh-permission-rules`、`dsh-auto-review`、`dsh-review-inbox`、`dsh-audit-log`、`dsh-review-lenses`）与 PerryLink DeepSeek Harness 插件家族。完整的 PerryLink 插件目录见 [docs/family.md](docs/family.md)。

## 开发与许可证

```bash
npm test
```

本项目基于 [Apache-2.0](LICENSE) 许可证开源。

本插件为社区作品，与 DeepSeek 官方无关。

<!-- automd:footer -->
