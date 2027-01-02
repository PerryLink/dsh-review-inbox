# dsh-review-inbox

[简体中文](README.md) | [English](README-en.md) | [繁體中文](README-zh-TW.md) | [日本語](README-ja.md) | [한국어](README-ko.md) | [हिन्दी](README-hi.md) | **Español** | [Português](README-pt.md) | [Français](README-fr.md) | [Deutsch](README-de.md) | [Русский](README-ru.md)

**Cola local de excepciones humanas para DeepSeek Harness (`dsh-auto-review` y `dsh-permission-rules`): registra, inspecciona y resuelve excepciones solo con `evidence` en lista blanca y `toolArgsHash` SHA-256 opcional, sin almacenar argumentos sin procesar.**

> Compatibilidad: DSH `>=0.4.0-rc.1 <0.5.0-0` (adaptado al modo PTC `0.4.1-alpha.1`) · Node `^24.22.3 || >=26.13.1` · Apache-2.0 · Cero dependencias de ejecución

## Inicio rápido

Instala el complemento en tu perfil de DeepSeek Harness:

```bash
dsh plugin --profile web add dsh-review-inbox
```

Inspecciona o resuelve elementos desde la CLI apuntando a un `DSH_HOME` temporal o real:

```bash
node bin/dsh-review-inbox.mjs list --home /tmp/dsh-home
node bin/dsh-review-inbox.mjs show <id> --home /tmp/dsh-home
node bin/dsh-review-inbox.mjs resolve <id> --decision approve --note "reviewed" --home /tmp/dsh-home
```

## Capacidades principales

- **Cuatro herramientas de host + CLI equivalente**: Registra `review_inbox_add`, `review_inbox_list`, `review_inbox_show` y `review_inbox_resolve`, compartiendo el mismo motor de validación y almacenamiento que `dsh-review-inbox`.
- **Persistencia local append-only**: Escribe instantáneas JSONL completas en `$DSH_HOME/storages/dsh-review-inbox/items.jsonl` con bloqueo exclusivo `wx`.
- **Deduplicación y resoluciones inmutables**: Deduplica elementos abiertos y registra decisiones `approve`, `reject` o `supersede` como nuevas instantáneas.
- **Límite estricto de privacidad**: Aplica `additionalProperties: false` y nunca almacena argumentos originales de herramientas.
- **Ingesta pasiva**: Escucha eventos `session/event` del host (`autoReview/verdict` y `permissionRules/decision`) de forma independiente de `dsh-audit-log`.

## Comandos y herramientas

| Superficie | Nombre | Propósito |
| --- | --- | --- |
| Herramienta Agent | `review_inbox_add` | Encolar una excepción |
| Herramienta Agent | `review_inbox_list` | Listar elementos por estado, origen o sesión |
| Herramienta Agent | `review_inbox_show` | Inspeccionar una instantánea por `id` |
| Herramienta Agent | `review_inbox_resolve` | Registrar decisión `approve`, `reject` o `supersede` |
| CLI | `dsh-review-inbox` | Ejecutar `list`, `show`, `resolve` o `add` con `--home <dir>` |

## Configuración

No requiere claves de configuración adicionales; `cordis.patch.yml` (Cordis ID: `perrylink-review-inbox`) activa el complemento automáticamente. Define `DSH_HOME` o `--home` para cambiar el directorio raíz. Consulta [docs/configuration.md](docs/configuration.md).

## Límites de seguridad y restricciones

- Sin red ni llamadas a modelos (sin webhooks, IM ni correo electrónico).
- Resolver un elemento solo registra la decisión humana; no reintenta ni ejecuta llamadas bloqueadas.
- Alcance MVP deliberado: sin SLA, asignación de responsables, hilos de comentarios ni panel Web UI.

## Desarrollo y licencia

```bash
pnpm run check
```

Publicado bajo la licencia [Apache-2.0](LICENSE). Community plugin, not affiliated with DeepSeek.
