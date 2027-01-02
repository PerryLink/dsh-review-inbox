# dsh-review-inbox

[简体中文](README.md) | [English](README-en.md) | [繁體中文](README-zh-TW.md) | [日本語](README-ja.md) | [한국어](README-ko.md) | [हिन्दी](README-hi.md) | [Español](README-es.md) | [Português](README-pt.md) | [Français](README-fr.md) | [Deutsch](README-de.md) | **Русский**

**Локальная очередь ручных исключений для DeepSeek Harness (`dsh-auto-review` и `dsh-permission-rules`): записывает, просматривает и закрывает исключения только с разрешёнными полями `evidence` и опциональным SHA-256 `toolArgsHash`, без сохранения исходных аргументов инструментов.**

> Совместимость: DSH `>=0.4.0-rc.1 <0.5.0-0` (адаптировано под режим PTC `0.4.1-alpha.1`) · Node `^24.22.3 || >=26.13.1` · Apache-2.0 · Без зависимостей времени выполнения

## Быстрый старт

Установите плагин в профиль DeepSeek Harness:

```bash
dsh plugin --profile web add dsh-review-inbox
```

Просматривайте и закрывайте записи через CLI с временным или целевым `DSH_HOME`:

```bash
node bin/dsh-review-inbox.mjs list --home /tmp/dsh-home
node bin/dsh-review-inbox.mjs show <id> --home /tmp/dsh-home
node bin/dsh-review-inbox.mjs resolve <id> --decision approve --note "reviewed" --home /tmp/dsh-home
```

## Основные возможности

- **Четыре хост-инструмента + равноценный CLI**: Регистрирует `review_inbox_add`, `review_inbox_list`, `review_inbox_show` и `review_inbox_resolve` с единой логикой валидации и хранения для CLI `dsh-review-inbox`.
- **Локальное хранилище только на добавление**: Записывает полные JSONL-снимки в `$DSH_HOME/storages/dsh-review-inbox/items.jsonl` под эксклюзивной блокировкой `wx`.
- **Дедупликация и неизменяемые решения**: Исключает открытые дубликаты и добавляет решения `approve`, `reject` или `supersede` новыми снимками.
- **Строгие границы приватности**: Применяет `additionalProperties: false` и никогда не сохраняет сырые аргументы вызовов.
- **Пассивный приём событий**: Подписывается на хост-события `session/event` (`autoReview/verdict` и `permissionRules/decision`) независимо от `dsh-audit-log`.

## Команды и инструменты

| Интерфейс | Название | Назначение |
| --- | --- | --- |
| Инструмент Agent | `review_inbox_add` | Добавить исключение в очередь |
| Инструмент Agent | `review_inbox_list` | Вывести записи с фильтром по статусу, источнику или сессии |
| Инструмент Agent | `review_inbox_show` | Показать снимок записи по `id` |
| Инструмент Agent | `review_inbox_resolve` | Записать решение `approve`, `reject` или `supersede` |
| CLI | `dsh-review-inbox` | Выполнить `list`, `show`, `resolve` или `add` с `--home <dir>` |

## Конфигурация

Дополнительные ключи конфигурации не требуются; `cordis.patch.yml` (Cordis ID: `perrylink-review-inbox`) активирует плагин автоматически. Корневой каталог хранилища задаётся через `DSH_HOME` или `--home`. Подробнее см. [docs/configuration.md](docs/configuration.md).

## Границы безопасности и ограничения

- Без сетевых запросов и вызовов моделей (без webhook, IM и e-mail).
- Закрытие записи фиксирует только решение человека и не перезапускает заблокированный вызов инструмента.
- Осознанный объём MVP: без SLA, назначения ответственных, веток комментариев и Web UI.

## Разработка и лицензия

```bash
pnpm run check
```

Лицензия [Apache-2.0](LICENSE). Community plugin, not affiliated with DeepSeek.
