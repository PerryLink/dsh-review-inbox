# dsh-review-inbox

[简体中文](README.md) | [English](README-en.md) | [繁體中文](README-zh-TW.md) | [日本語](README-ja.md) | [한국어](README-ko.md) | [हिन्दी](README-hi.md) | [Español](README-es.md) | [Português](README-pt.md) | **Français** | [Deutsch](README-de.md) | [Русский](README-ru.md)

**File locale d'exceptions humaines pour DeepSeek Harness (`dsh-auto-review` et `dsh-permission-rules`) : enregistre, inspecte et résout les exceptions avec uniquement un objet `evidence` autorisé et un `toolArgsHash` SHA-256 optionnel, sans stocker les arguments bruts.**

> Compatibilité : DSH `>=0.4.0-rc.1 <0.5.0-0` (adapté au mode PTC `0.4.1-alpha.1`) · Node `^24.22.3 || >=26.13.1` · Apache-2.0 · Zéro dépendance d'exécution

## Démarrage rapide

Installez le plugin dans votre profil DeepSeek Harness :

```bash
dsh plugin --profile web add dsh-review-inbox
```

Inspectez ou résolvez les éléments via la CLI avec un `DSH_HOME` temporaire ou cible :

```bash
node bin/dsh-review-inbox.mjs list --home /tmp/dsh-home
node bin/dsh-review-inbox.mjs show <id> --home /tmp/dsh-home
node bin/dsh-review-inbox.mjs resolve <id> --decision approve --note "reviewed" --home /tmp/dsh-home
```

## Capacités clés

- **Quatre outils hôtes + CLI équivalente** : Enregistre `review_inbox_add`, `review_inbox_list`, `review_inbox_show` et `review_inbox_resolve`, partageant le même moteur de validation que la CLI `dsh-review-inbox`.
- **Persistance locale en ajout seul** : Écrit des instantanés JSONL dans `$DSH_HOME/storages/dsh-review-inbox/items.jsonl` sous verrou exclusif `wx`.
- **Déduplication et résolutions immuables** : Déduplique les éléments ouverts et ajoute les décisions `approve`, `reject` ou `supersede` comme nouveaux instantanés.
- **Frontière stricte de confidentialité** : Applique `additionalProperties: false` et ne stocke jamais les arguments bruts d'outils.
- **Ingestion passive** : S'abonne aux événements `session/event` (`autoReview/verdict` et `permissionRules/decision`) indépendamment de `dsh-audit-log`.

## Commandes et outils

| Interface | Nom | Rôle |
| --- | --- | --- |
| Outil Agent | `review_inbox_add` | Ajouter une exception |
| Outil Agent | `review_inbox_list` | Lister les éléments par statut, source ou session |
| Outil Agent | `review_inbox_show` | Inspecter un instantané par `id` |
| Outil Agent | `review_inbox_resolve` | Enregistrer une décision `approve`, `reject` ou `supersede` |
| CLI | `dsh-review-inbox` | Exécuter `list`, `show`, `resolve` ou `add` avec `--home <dir>` |

## Configuration

Aucune clé de configuration supplémentaire n'est requise ; `cordis.patch.yml` (Cordis ID : `perrylink-review-inbox`) active le plugin automatiquement. Utilisez `DSH_HOME` ou `--home` pour changer le répertoire de stockage. Voir [docs/configuration.md](docs/configuration.md).

## Limites de sécurité et restrictions

- Aucun appel réseau ni appel de modèle (pas de webhook, messagerie instantanée ni e-mail).
- Résoudre un élément enregistre uniquement une décision humaine sans rejouer l'appel bloqué.
- Périmètre MVP volontaire : pas de SLA, d'assignation de responsable, de fil de commentaires ni d'interface Web.

## Développement et licence

```bash
pnpm run check
```

Publié sous licence [Apache-2.0](LICENSE). Community plugin, not affiliated with DeepSeek.
