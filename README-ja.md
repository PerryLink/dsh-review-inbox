# dsh-review-inbox

[简体中文](README.md) | [English](README-en.md) | [繁體中文](README-zh-TW.md) | **日本語** | [한국어](README-ko.md) | [हिन्दी](README-hi.md) | [Español](README-es.md) | [Português](README-pt.md) | [Français](README-fr.md) | [Deutsch](README-de.md) | [Русский](README-ru.md)

**DeepSeek Harness の `dsh-auto-review` フォールバックおよび `dsh-permission-rules` の `ask` イベント向けローカル例外キュー。許可リスト済みの `evidence` と任意の SHA-256 `toolArgsHash` のみを記録し、生のツール引数は保存しません。**

> 互換性：DSH `>=0.4.0-rc.1 <0.5.0-0`（`0.4.1-alpha.1` PTC 既定モード対応） · Node `^24.22.3 || >=26.13.1` · Apache-2.0 · ランタイム依存ゼロ

## クイックスタート

DeepSeek Harness プロファイルにプラグインをインストールします：

```bash
dsh plugin --profile web add dsh-review-inbox
```

CLI から一時または対象の `DSH_HOME` を確認・解決します：

```bash
node bin/dsh-review-inbox.mjs list --home /tmp/dsh-home
node bin/dsh-review-inbox.mjs show <id> --home /tmp/dsh-home
node bin/dsh-review-inbox.mjs resolve <id> --decision approve --note "reviewed" --home /tmp/dsh-home
```

## コア機能

- **4 つのホストツール + 同等 CLI**：`review_inbox_add`、`review_inbox_list`、`review_inbox_show`、`review_inbox_resolve` を登録し、`dsh-review-inbox` CLI と同一の検証・保存ロジックを共有します。
- **追記型ローカル永続化**：排他 `wx` ロック下で `$DSH_HOME/storages/dsh-review-inbox/items.jsonl` に JSONL スナップショットを追記し、読み込み時に `id` ごとに最新状態を畳み込みます。
- **重複排除と不変な解決記録**：未解決の重複を排除し、`approve` / `reject` / `supersede` を新しいスナップショットとして追記します。
- **厳格なプライバシー境界**：`additionalProperties: false` を強制し、生のツール引数は一切保存しません。
- **パッシブ取り込み**：ホスト `session/event` の `autoReview/verdict` と `permissionRules/decision` を独立して購読します。

## コマンドとツール

| インターフェース | 名称 | 用途 |
| --- | --- | --- |
| Agent ツール | `review_inbox_add` | 例外アイテムを登録 |
| Agent ツール | `review_inbox_list` | 状態・ソース・セッション別に一覧表示 |
| Agent ツール | `review_inbox_show` | `id` で単一スナップショットを確認 |
| Agent ツール | `review_inbox_resolve` | `approve` / `reject` / `supersede` 決定を記録 |
| CLI | `dsh-review-inbox` | `--home <dir>` 付きで `list` / `show` / `resolve` / `add` を実行 |

## 設定

追加の設定キーは不要で、`cordis.patch.yml`（Cordis ID: `perrylink-review-inbox`）により自動有効化されます。保存先は `DSH_HOME` または `--home` で変更できます。詳細は [docs/configuration.md](docs/configuration.md) を参照してください。

## セキュリティ境界と制限事項

- ネットワーク通信・モデル呼び出しはゼロ（webhook、IM、メール送信なし）。
- 解決操作は人間の判断を記録するのみで、ブロックされたツール呼び出しを再実行しません。
- 意図的な MVP 範囲：SLA、担当者割当、コメントスレッド、Web UI は含みません。

## 開発とライセンス

```bash
pnpm run check
```

[Apache-2.0](LICENSE) ライセンスで公開されています。Community plugin, not affiliated with DeepSeek.
