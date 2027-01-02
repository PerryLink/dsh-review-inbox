# dsh-review-inbox

[简体中文](README.md) | [English](README-en.md) | **繁體中文** | [日本語](README-ja.md) | [한국어](README-ko.md) | [हिन्दी](README-hi.md) | [Español](README-es.md) | [Português](README-pt.md) | [Français](README-fr.md) | [Deutsch](README-de.md) | [Русский](README-ru.md)

**面向 DeepSeek Harness `dsh-auto-review` 回退與 `dsh-permission-rules` `ask` 事件的本地人工例外佇列：僅以白名單 `evidence` 與可選 SHA-256 `toolArgsHash` 記錄、檢視並解決例外條目，絕不寫入工具參數原文。**

> 相容性：DSH `>=0.4.0-rc.1 <0.5.0-0`（已適配 `0.4.1-alpha.1` PTC 預設模式） · Node `^24.22.3 || >=26.13.1` · Apache-2.0 · 零執行期相依

## 快速上手

安裝外掛到 DeepSeek Harness profile：

```bash
dsh plugin --profile web add dsh-review-inbox
```

透過 CLI 針對臨時或目標 `DSH_HOME` 檢視與處理條目：

```bash
node bin/dsh-review-inbox.mjs list --home /tmp/dsh-home
node bin/dsh-review-inbox.mjs show <id> --home /tmp/dsh-home
node bin/dsh-review-inbox.mjs resolve <id> --decision approve --note "reviewed" --home /tmp/dsh-home
```

## 核心能力

- **四工具 + 同口徑 CLI**：註冊 `review_inbox_add`、`review_inbox_list`、`review_inbox_show`、`review_inbox_resolve`，與 `dsh-review-inbox` CLI 共用驗證與儲存邏輯。
- **追加式本地持久化**：透過獨佔 `wx` 鎖寫入 `$DSH_HOME/storages/dsh-review-inbox/items.jsonl`，讀取按 `id` 折疊最新狀態。
- **去重與不可變決策**：自動去重未決條目，並以追加新快照方式記錄 `approve`、`reject`、`supersede` 決策。
- **嚴格隱私邊界**：強制 `additionalProperties: false`，絕不保存工具參數原文，僅保留白名單 `evidence` 與可選 `toolArgsHash`。
- **被動訂閱**：獨立監聽宿主 `session/event` 的 `autoReview/verdict` 與 `permissionRules/decision`。

## 指令與工具

| 入口 | 名稱 | 用途 |
| --- | --- | --- |
| Agent 工具 | `review_inbox_add` | 新增例外條目 |
| Agent 工具 | `review_inbox_list` | 按狀態、來源或會話篩選列表 |
| Agent 工具 | `review_inbox_show` | 按 `id` 檢視單筆快照 |
| Agent 工具 | `review_inbox_resolve` | 記錄 `approve`、`reject` 或 `supersede` 決策 |
| CLI | `dsh-review-inbox` | 搭配 `--home <dir>` 執行 `list` / `show` / `resolve` / `add` |

## 配置

無需額外必填設定鍵，安裝後由 `cordis.patch.yml` 自動掛載（Cordis ID：`perrylink-review-inbox`）。可透過 `DSH_HOME` 或 `--home` 指定儲存根目錄。詳見 [docs/configuration.md](docs/configuration.md)。

## 安全邊界與已知限制

- 零網路外聯、零模型呼叫，不發送 webhook、IM 或 email。
- 解決條目僅記錄人工決策，不會自動放行或重放被攔截的工具呼叫。
- 聚焦 MVP 範圍：不含 SLA、負責人分派、評論串或 Web UI。

## 開發與授權條款

```bash
pnpm run check
```

採用 [Apache-2.0](LICENSE) 授權條款。Community plugin, not affiliated with DeepSeek.
