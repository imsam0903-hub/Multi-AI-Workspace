# 배포판 이원화 안내서 (Multi AI Workspace v1.1.1)

Multi AI Workspace는 동일한 코드베이스에서 목적에 맞는 두 가지 배포판을 제공합니다.

| 구분 | 로컬 개인용 (`local-extension.zip`) | 웹 스토어 공개용 (`store-extension.zip`) |
| --- | --- | --- |
| 설치 방식 | Chrome `chrome://extensions` 개발자 모드 | Chrome 웹 스토어 심사 제출용 |
| 필수 권한 | `storage`, `declarativeNetRequest`, `scripting`, `webNavigation` | `storage` 단독 (최소 권한) |
| 단일 탭 3패널 `iframe` | ChatGPT · Gemini · Claude · Meta Muse · 사용자 AI 모두 지원 | 사이트가 허용하는 프레임만 표시 (차단 시 `↗` 새 탭 열기 활용) |
| `Ctrl+Enter` 자동 전송 / `📋` 응답 복사 | 지원 | 수동 복사·붙여넣기 기본 |
| AI Team Studio 사이드패널 공존 | 완전 공존 (`sidePanel` 미사용) | 완전 공존 (`sidePanel` 미사용) |

## 빌드 방법
```bash
npm test
npm run build:releases
```
`dist/manifest.store.json`이 생성되며, 공개 스토어 심사 제출 시 `manifest.json` 대신 `manifest.store.json`을 사용해 패키징합니다. 두 배포판 모두 루트의 `_locales/` 디렉터리를 포함해야 합니다.
