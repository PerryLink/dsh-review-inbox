# dsh-review-inbox

[简体中文](README.md) | [English](README-en.md) | [繁體中文](README-zh-TW.md) | [日本語](README-ja.md) | [한국어](README-ko.md) | [हिन्दी](README-hi.md) | [Español](README-es.md) | **Português** | [Français](README-fr.md) | [Deutsch](README-de.md) | [Русский](README-ru.md)

**Fila local de exceções humanas para DeepSeek Harness (`dsh-auto-review` e `dsh-permission-rules`): registra, inspeciona e resolve exceções apenas com `evidence` em lista permitida e `toolArgsHash` SHA-256 opcional, sem gravar argumentos brutos.**

> Compatibilidade: DSH `>=0.4.0-rc.1 <0.5.0-0` (adaptado ao modo PTC `0.4.1-alpha.1`) · Node `^24.22.3 || >=26.13.1` · Apache-2.0 · Zero dependências de execução

## Início rápido

Instale o plugin no seu perfil do DeepSeek Harness:

```bash
dsh plugin --profile web add dsh-review-inbox
```

Inspecione ou resolva itens via CLI usando um `DSH_HOME` temporário ou de destino:

```bash
node bin/dsh-review-inbox.mjs list --home /tmp/dsh-home
node bin/dsh-review-inbox.mjs show <id> --home /tmp/dsh-home
node bin/dsh-review-inbox.mjs resolve <id> --decision approve --note "reviewed" --home /tmp/dsh-home
```

## Recursos principais

- **Quatro ferramentas de host + CLI equivalente**: Registra `review_inbox_add`, `review_inbox_list`, `review_inbox_show` e `review_inbox_resolve`, compartilhando o mesmo motor de validação e armazenamento da CLI `dsh-review-inbox`.
- **Persistência local append-only**: Grava snapshots JSONL em `$DSH_HOME/storages/dsh-review-inbox/items.jsonl` com bloqueio exclusivo `wx`.
- **Deduplicação e resoluções imutáveis**: Elimina duplicatas abertas e grava decisões `approve`, `reject` ou `supersede` como novos snapshots.
- **Limite rigoroso de privacidade**: Aplica `additionalProperties: false` e nunca armazena argumentos brutos de ferramentas.
- **Ingestão passiva**: Escuta eventos `session/event` (`autoReview/verdict` e `permissionRules/decision`) de forma independente do `dsh-audit-log`.

## Comandos e ferramentas

| Superfície | Nome | Finalidade |
| --- | --- | --- |
| Ferramenta Agent | `review_inbox_add` | Enfileirar uma exceção |
| Ferramenta Agent | `review_inbox_list` | Listar itens por status, origem ou sessão |
| Ferramenta Agent | `review_inbox_show` | Inspecionar um snapshot por `id` |
| Ferramenta Agent | `review_inbox_resolve` | Registrar decisão `approve`, `reject` ou `supersede` |
| CLI | `dsh-review-inbox` | Executar `list`, `show`, `resolve` ou `add` com `--home <dir>` |

## Configuração

Nenhuma chave de configuração adicional é necessária; `cordis.patch.yml` (Cordis ID: `perrylink-review-inbox`) ativa o plugin automaticamente. Use `DSH_HOME` ou `--home` para definir o diretório de armazenamento. Veja [docs/configuration.md](docs/configuration.md).

## Limites de segurança e restrições

- Zero chamadas de rede ou de modelo (sem webhooks, IM ou e-mail).
- Resolver um item apenas registra a decisão humana; não reexecuta chamadas bloqueadas.
- Escopo MVP intencional: sem SLA, atribuição de responsável, comentários ou Web UI.

## Desenvolvimento e licença

```bash
pnpm run check
```

Licenciado sob [Apache-2.0](LICENSE). Community plugin, not affiliated with DeepSeek.
