# dsh-review-inbox

[简体中文](README.md) | [English](README-en.md) | [繁體中文](README-zh-TW.md) | [日本語](README-ja.md) | [한국어](README-ko.md) | [हिन्दी](README-hi.md) | [Español](README-es.md) | [Português](README-pt.md) | [Français](README-fr.md) | **Deutsch** | [Русский](README-ru.md)

**Lokale Ausnahmewarteschlange für DeepSeek Harness (`dsh-auto-review`-Fallbacks und `dsh-permission-rules`-`ask`-Ereignisse): erfasst, prüft und löst Ausnahmen nur mit freigegebenen `evidence`-Feldern und optionalem SHA-256-`toolArgsHash`, ohne Rohargumente zu speichern.**

> Kompatibilität: DSH `>=0.4.0-rc.1 <0.5.0-0` (angepasst an `0.4.1-alpha.1` PTC-Standardmodus) · Node `^24.22.3 || >=26.13.1` · Apache-2.0 · Keine Laufzeitabhängigkeiten

## Schnellstart

Installieren Sie das Plugin in Ihr DeepSeek-Harness-Profil:

```bash
dsh plugin --profile web add dsh-review-inbox
```

Prüfen oder lösen Sie Einträge per CLI mit einem temporären oder Ziel-`DSH_HOME`:

```bash
node bin/dsh-review-inbox.mjs list --home /tmp/dsh-home
node bin/dsh-review-inbox.mjs show <id> --home /tmp/dsh-home
node bin/dsh-review-inbox.mjs resolve <id> --decision approve --note "reviewed" --home /tmp/dsh-home
```

## Kernfunktionen

- **Vier Host-Werkzeuge + gleichwertige CLI**: Registriert `review_inbox_add`, `review_inbox_list`, `review_inbox_show` und `review_inbox_resolve` mit derselben Validierungs- und Speicherlogik wie die CLI `dsh-review-inbox`.
- **Append-Only-Speicherung**: Schreibt JSONL-Snapshots unter exklusiver `wx`-Sperre nach `$DSH_HOME/storages/dsh-review-inbox/items.jsonl`.
- **Deduplizierung & unveränderliche Entscheidungen**: Dedupliziert offene Einträge und hängt `approve`-, `reject`- oder `supersede`-Entscheidungen als neue Snapshots an.
- **Strikte Datenschutzgrenze**: Erzwingt `additionalProperties: false` und speichert niemals rohe Tool-Argumente.
- **Passive Erfassung**: Abonniert Host-`session/event`-Meldungen (`autoReview/verdict` und `permissionRules/decision`) unabhängig von `dsh-audit-log`.

## Befehle & Werkzeuge

| Schnittstelle | Name | Zweck |
| --- | --- | --- |
| Agent-Tool | `review_inbox_add` | Ausnahme einreihen |
| Agent-Tool | `review_inbox_list` | Einträge nach Status, Quelle oder Sitzung filtern |
| Agent-Tool | `review_inbox_show` | Einzelnen Snapshot per `id` anzeigen |
| Agent-Tool | `review_inbox_resolve` | `approve`-, `reject`- oder `supersede`-Entscheidung erfassen |
| CLI | `dsh-review-inbox` | `list`, `show`, `resolve` oder `add` mit `--home <dir>` ausführen |

## Konfiguration

Keine zusätzlichen Konfigurationsschlüssel erforderlich; `cordis.patch.yml` (Cordis-ID: `perrylink-review-inbox`) aktiviert das Plugin automatisch. Über `DSH_HOME` oder `--home` lässt sich der Speicherpfad anpassen. Siehe [docs/configuration.md](docs/configuration.md).

## Sicherheitsgrenzen & Einschränkungen

- Kein Netzwerkzugriff, keine Modellaufrufe (keine Webhooks, IM oder E-Mails).
- Das Lösen eines Eintrags dokumentiert nur die menschliche Entscheidung und wiederholt keinen blockierten Tool-Aufruf.
- Bewusster MVP-Umfang: keine SLA, Verantwortlichen-Zuweisung, Kommentar-Threads oder Web-UI.

## Entwicklung & Lizenz

```bash
pnpm run check
```

Lizenziert unter [Apache-2.0](LICENSE). Community plugin, not affiliated with DeepSeek.
