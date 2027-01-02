# dsh-review-inbox

[简体中文](README.md) | [English](README-en.md) | [繁體中文](README-zh-TW.md) | [日本語](README-ja.md) | **한국어** | [हिन्दी](README-hi.md) | [Español](README-es.md) | [Português](README-pt.md) | [Français](README-fr.md) | [Deutsch](README-de.md) | [Русский](README-ru.md)

**DeepSeek Harness의 `dsh-auto-review` 폴백 및 `dsh-permission-rules` `ask` 이벤트를 위한 로컬 수동 예외 큐입니다. 허용 목록의 `evidence`와 선택적 SHA-256 `toolArgsHash`만 저장하며 원본 도구 인수는 절대 저장하지 않습니다.**

> 호환성: DSH `>=0.4.0-rc.1 <0.5.0-0` (`0.4.1-alpha.1` PTC 기본 모드 지원) · Node `^24.22.3 || >=26.13.1` · Apache-2.0 · 런타임 의존성 없음

## 빠른 시작

DeepSeek Harness 프로필에 플러그인을 설치합니다:

```bash
dsh plugin --profile web add dsh-review-inbox
```

CLI로 임시 또는 대상 `DSH_HOME`의 항목을 조회하고 해결합니다:

```bash
node bin/dsh-review-inbox.mjs list --home /tmp/dsh-home
node bin/dsh-review-inbox.mjs show <id> --home /tmp/dsh-home
node bin/dsh-review-inbox.mjs resolve <id> --decision approve --note "reviewed" --home /tmp/dsh-home
```

## 핵심 기능

- **4개 호스트 도구 + 동등 CLI**: `review_inbox_add`, `review_inbox_list`, `review_inbox_show`, `review_inbox_resolve`를 등록하며 `dsh-review-inbox` CLI와 동일한 검증 및 저장 로직을 공유합니다.
- **추가 전용 로컬 저장소**: 배타적 `wx` 잠금으로 `$DSH_HOME/storages/dsh-review-inbox/items.jsonl`에 JSONL 스냅샷을 추가하고 읽기 시 `id`별 최신 상태로 병합합니다.
- **중복 제거 및 불변 결정 기록**: 미해결 중복 항목을 제거하고 `approve` / `reject` / `supersede` 결정을 새 스냅샷으로 추가합니다.
- **엄격한 개인정보 경계**: `additionalProperties: false`를 적용하며 원본 도구 인수를 절대 저장하지 않습니다.
- **수동 이벤트 수신**: 호스트 `session/event`의 `autoReview/verdict` 및 `permissionRules/decision`을 독립적으로 구독합니다.

## 명령어 및 도구

| 인터페이스 | 이름 | 용도 |
| --- | --- | --- |
| Agent 도구 | `review_inbox_add` | 예외 항목 추가 |
| Agent 도구 | `review_inbox_list` | 상태·출처·세션별 목록 조회 |
| Agent 도구 | `review_inbox_show` | `id`로 단일 스냅샷 조회 |
| Agent 도구 | `review_inbox_resolve` | `approve` / `reject` / `supersede` 결정 기록 |
| CLI | `dsh-review-inbox` | `--home <dir>`로 `list` / `show` / `resolve` / `add` 실행 |

## 설정

추가 설정 키가 필요 없으며 `cordis.patch.yml`(Cordis ID: `perrylink-review-inbox`)로 자동 활성화됩니다. 저장 루트는 `DSH_HOME` 또는 `--home`으로 지정합니다. 자세한 내용은 [docs/configuration.md](docs/configuration.md)를 참고하세요.

## 보안 경계 및 제한 사항

- 네트워크 호출 및 모델 호출 없음(webhook, IM, 이메일 미전송).
- 항목 해결은 사람의 결정을 기록할 뿐 차단된 도구 호출을 재실행하지 않습니다.
- 의도된 MVP 범위: SLA, 담당자 지정, 댓글 스레드, Web UI는 포함하지 않습니다.

## 개발 및 라이선스

```bash
pnpm run check
```

[Apache-2.0](LICENSE) 라이선스로 배포됩니다. Community plugin, not affiliated with DeepSeek.
