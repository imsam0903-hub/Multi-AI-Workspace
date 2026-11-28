# Changelog

## [1.0.0] - 2026-11-29 (정식 릴리스 · GA)
### Added & Finalized
- **Chrome 공식 `commands` API 적용 (`Alt+P`, `Alt+N`)**: AI 패널(`iframe`) 내부를 클릭한 상태에서도 `Alt+P`(하단 통합 입력창 올리기/내리기)와 `Alt+N`(일괄 새 대화)이 키보드 스크립트 주입 없이 즉시 작동하며, 워크스페이스 탭이 활성화된 경우에만 실행되어 다른 탭과 간섭하지 않음 (`chrome://extensions/shortcuts`에서 사용자 변경 가능)
- **이중 실행 원천 차단**: `Alt+P`·`Alt+N`을 `chrome.commands` 단일 경로로 통합해 툴바/입력창 포커스 시 중복 토글 방지
- **정식 공개 패키지**: Chrome 웹 스토어 최소 권한판(`store-extension.zip`), 전체 공개 소스(`source.zip`) 및 SHA-256 체크섬 확정. 로컬 개인용 ZIP은 공개 배포에서 제외

## [0.9.0] - 2026-11-29 (RC)
- `Alt+P` 통합 입력창 토글, 한글 키보드 물리 키 코드(`event.code`) 지원, 패널 절전 모드(`💤`), `INSTALL.md`·`PRIVACY.md` 완비

## [0.8.0] - 2026-11-29
- 마지막 채팅방 이어서 열기(`restoreLastUrls`), 템플릿 카테고리 태그 및 인라인 수정, 워크스페이스 단축키 추가

## [0.4.0 ~ 0.7.x] - 2026-11-28 ~ 29
- 단일 탭 3패널(ChatGPT·Gemini·Claude·Meta Muse·사용자 지정 AI 추가/수정), AI Team Studio 사이드패널 공존, 상단 원클릭 언어 전환, `Ctrl+Enter` 동시 전송 / `Ctrl+Shift+Enter` 입력 전용, 초안 보호, 현재 채팅방 유지 새로고침, 작업 프리셋, `{{변수}}` 템플릿, 커스텀 CSS 셀렉터 오버라이드, 기록 검색·고정(`📌`), 패널 단독 선택(`단독`)
