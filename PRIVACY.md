# 개인정보처리방침 | Multi AI Workspace

- 시행일: 2026년 11월 29일
- 적용 버전: Multi AI Workspace 1.1.0 및 이후 버전(별도 고지 시 제외)

## 1. 기본 원칙 및 운영자

Multi AI Workspace(이하 "확장 프로그램")는 사용자가 하나의 Chrome 탭에서 여러 AI 웹 서비스를 나란히 이용하고, 프롬프트·레이아웃·템플릿을 관리할 수 있도록 돕는 브라우저 확장 프로그램입니다.

확장 프로그램 개발자는 확장 프로그램을 통해 사용자의 개인정보나 프롬프트를 자체 서버로 수집하거나 전송하지 않습니다. 이 확장 프로그램은 개발자 운영 서버, 광고 추적 도구 또는 자체 분석 서버로 데이터를 전송하는 기능을 포함하지 않습니다.

다만 사용자가 선택한 외부 AI 웹 서비스로 프롬프트를 전송하는 기능이 있으므로, 해당 전송과 외부 서비스의 개인정보 처리에 관한 내용은 아래 제4항을 확인해야 합니다.

## 2. 브라우저 안에 저장되는 정보

확장 프로그램은 다음 정보를 사용자의 기기 내 Chrome 확장 프로그램 저장소(`chrome.storage.local`)에 저장합니다.

- 워크스페이스 레이아웃, 패널 구성 및 패널별 설정
- 언어, 테마, 프롬프트 기록 저장 여부, 마지막 채팅방 주소 복원 여부 등 환경 설정
- 사용자가 직접 추가한 AI 서비스의 이름·HTTPS 주소·표시 색상
- 사용자가 저장한 프리셋, 프롬프트 템플릿 및 입력 선택자 설정
- 프롬프트 기록 저장 기능이 켜져 있는 경우, 사용자가 전송한 프롬프트 내용·대상 AI 서비스·기록 시각(최대 200개)
- 마지막 채팅방 이어 열기 기능이 켜져 있는 경우, 패널에 표시된 AI 서비스의 HTTPS 페이지 주소

위 정보는 확장 프로그램 개발자에게 전송되지 않습니다. Chrome 저장소의 실제 보관·삭제는 사용자의 브라우저 및 기기 설정에 따릅니다.

## 3. 프롬프트 기록 및 사용자 제어

- 프롬프트 기록 저장은 설정에서 끌 수 있습니다. 끄면 이후 프롬프트를 기록 목록에 추가하지 않습니다. 기존 기록은 사용자가 기록 삭제 또는 전체 초기화를 실행해야 삭제됩니다.
- 마지막 채팅방 주소 복원 기능은 설정에서 끌 수 있습니다.
- 사용자는 확장 프로그램에서 제공하는 JSON 백업 기능으로 설정 및 저장 데이터를 내보낼 수 있습니다. 백업 파일은 사용자가 선택한 위치에 저장되며, 확장 프로그램 개발자에게 전송되지 않습니다.
- 사용자는 확장 프로그램의 전체 초기화 기능 또는 Chrome 확장 프로그램 데이터 삭제를 통해 로컬 저장 데이터를 삭제할 수 있습니다.
- JSON 백업 파일에는 프롬프트 기록, 사용자 지정 AI 주소 및 기타 설정이 포함될 수 있으므로 안전한 장소에 보관하고 타인과 공유하지 않도록 주의해야 합니다.

## 4. 외부 AI 서비스로 전송되는 정보

사용자가 통합 입력창에서 전송 기능을 실행하면, 입력한 프롬프트는 사용자가 선택한 AI 서비스의 웹페이지 입력란에 삽입되며 자동 전송 기능을 선택한 경우 해당 서비스로 제출됩니다. 자동 전송을 선택하지 않은 경우에도 프롬프트가 해당 서비스 입력란에 채워질 수 있습니다.

이 과정에서 프롬프트 및 사용자가 해당 서비스에 직접 입력하거나 업로드하는 정보는 선택한 AI 서비스의 사업자에게 전달됩니다. 각 사업자는 자신의 개인정보처리방침, 이용약관 및 계정 설정에 따라 해당 정보를 처리할 수 있습니다.

확장 프로그램은 외부 AI 서비스의 개인정보 처리, 보관 기간, 학습 사용 여부 또는 보안 조치를 통제하지 않습니다. 사용 전 각 서비스의 정책을 확인하시기 바랍니다.

- OpenAI / ChatGPT: https://openai.com/policies/privacy-policy/
- Google / Gemini: https://policies.google.com/privacy
- Anthropic / Claude: https://www.anthropic.com/privacy
- xAI / Grok: https://x.ai/legal/privacy-policy
- 그 밖의 Meta Muse 및 사용자가 직접 추가한 AI 서비스: 해당 서비스 제공자의 개인정보처리방침을 확인하십시오.

## 5. 로그인 및 인증 정보

확장 프로그램은 AI 서비스의 비밀번호, 인증 쿠키 또는 세션 토큰을 별도로 읽거나 수집하여 개발자 서버로 전송하지 않습니다. AI 서비스의 로그인 및 인증은 해당 서비스가 제공하는 웹페이지와 Chrome 브라우저에서 처리됩니다.

## 6. 권한 및 사용 목적

확장 프로그램은 기능 제공을 위해 다음 Chrome 권한을 사용합니다.

- `storage`: 설정, 프롬프트 기록, 템플릿, 프리셋 및 워크스페이스 정보를 기기 내에 저장합니다.
- `declarativeNetRequest`: 등록된 워크스페이스 탭의 AI 서비스 하위 프레임에 한해, 여러 AI 웹페이지를 표시할 수 있도록 일부 응답 헤더를 조정하는 세션 규칙을 적용합니다.
- `scripting`: 사용자가 명시적으로 전송 기능을 실행했을 때 선택된 AI 하위 프레임의 입력란에 프롬프트를 입력하고, 선택에 따라 전송 버튼을 누릅니다.
- `webNavigation`: 워크스페이스 탭 안의 AI 하위 프레임을 식별하고 마지막 채팅방 주소 복원 기능에 필요한 주소를 확인합니다.
- AI 서비스 호스트 권한: 기본 지원 AI 서비스에 연결합니다. 사용자가 사용자 지정 AI 서비스를 추가할 때는 해당 HTTPS 사이트에 대한 선택적 호스트 권한을 요청할 수 있습니다.

확장 프로그램은 사용자의 일반적인 웹 브라우징 기록을 수집하거나 추적하지 않습니다. 프레임 식별은 워크스페이스 탭의 AI 패널 기능을 위해 수행됩니다.

## 7. 아동의 개인정보

확장 프로그램은 아동을 대상으로 개인정보를 수집하지 않으며, 개발자 자체 서버로 이용자 정보를 수집하지 않습니다. 외부 AI 서비스 이용 시에는 해당 서비스의 연령 제한 및 보호자 동의 정책을 확인해야 합니다.

## 8. 방침 변경

기능 또는 관련 법령의 변경에 따라 본 방침이 수정될 수 있습니다. 변경 사항은 공개 저장소의 본 문서를 갱신하고, 필요한 경우 확장 프로그램 업데이트 또는 별도 안내를 통해 고지합니다.

## 9. 문의

개인정보 처리와 관련한 문의 또는 요청은 공개 저장소의 Issues를 통해 접수할 수 있습니다.

https://github.com/imsam0903-hub/Multi-AI-Workspace/issues

---

# Privacy Policy | Multi AI Workspace

- Effective date: November 29, 2026
- Applies to: Multi AI Workspace version 1.1.0 and later, unless otherwise stated.

## 1. Overview

Multi AI Workspace (the "Extension") is a Chrome extension that lets users arrange multiple AI websites in one Chrome tab and manage prompts, layouts, and templates.

The developer does not collect or transmit users' personal information or prompts to a developer-operated server. The Extension does not include developer-operated analytics, advertising trackers, or an application server for collecting user data.

However, when users choose to send a prompt to an external AI website, that information is provided to the selected AI service as described below.

## 2. Information Stored Locally

The Extension stores the following information in Chrome's local extension storage (`chrome.storage.local`) on the user's device:

- Workspace layout, panel configuration, and panel settings
- Preferences such as language, theme, prompt-history setting, and last-chat URL restoration
- Names, HTTPS URLs, and display colors of custom AI services added by the user
- User-created presets, prompt templates, and input-selector settings
- If prompt history is enabled: prompt text, selected AI service targets, and timestamps (up to 200 entries)
- If last-chat restoration is enabled: HTTPS page URLs displayed in AI panels

This information is not transmitted to the Extension developer. Storage retention and deletion are also subject to the user's browser and device environment.

## 3. User Controls and Backups

- Users can turn off prompt-history saving in Settings. When disabled, new prompts are not added to the history. Existing entries must be cleared by the user using the history-clear or reset function.
- Users can turn off last-chat URL restoration in Settings.
- Users can export settings and stored data as a JSON backup. The file is saved to a location selected by the user and is not sent to the developer.
- Users can delete local data using the Extension's reset function or by clearing the Extension's data in Chrome.
- A JSON backup may contain prompt history, custom AI URLs, and other settings. Users should store it securely and avoid sharing it with others.

## 4. Information Sent to Third-Party AI Services

When a user submits a prompt from the unified prompt bar, the prompt is inserted into the input field of each selected AI website. If automatic sending is enabled, the prompt is submitted to that service. If automatic sending is disabled, the prompt may still be placed in the service's input field.

The prompt and any information the user directly enters or uploads to the selected service are provided to that AI service provider. The provider may process the information under its own privacy policy, terms, and account settings.

The Extension developer does not control the third-party providers' data handling, retention periods, model-training practices, or security measures. Please review the applicable provider policies before use.

- OpenAI / ChatGPT: https://openai.com/policies/privacy-policy/
- Google / Gemini: https://policies.google.com/privacy
- Anthropic / Claude: https://www.anthropic.com/privacy
- xAI / Grok: https://x.ai/legal/privacy-policy
- Meta Muse and any custom AI service: please review the privacy policy of the relevant provider.

## 5. Login and Authentication

The Extension does not separately collect AI-service passwords, authentication cookies, or session tokens for transmission to the developer. Login and authentication are handled by the relevant AI website and Chrome.

## 6. Permissions and Their Purposes

The Extension uses the following Chrome permissions to provide its features:

- `storage`: Stores settings, prompt history, templates, presets, and workspace information locally.
- `declarativeNetRequest`: Applies session rules to AI subframes in registered workspace tabs to adjust certain response headers so multiple AI websites can be displayed.
- `scripting`: When the user explicitly invokes the send function, inserts the prompt into the selected AI subframe and, if selected, activates its send button.
- `webNavigation`: Identifies AI subframes in workspace tabs and reads the URLs needed for last-chat restoration.
- AI-service host permissions: Connects to supported AI websites. When a user adds a custom AI service, the Extension may request optional host permission for that HTTPS site.

The Extension does not collect or track the user's general web-browsing history. Frame identification is performed to provide AI-panel functionality within the workspace tab.

## 7. Children's Privacy

The Extension is not designed to collect children's personal information and does not collect user information through a developer-operated server. When using third-party AI services, users should review each provider's age restrictions and parental-consent requirements.

## 8. Changes to This Policy

This policy may be updated when Extension features or applicable laws change. Updates will be published in this document in the public repository and, where appropriate, communicated through an Extension update or a separate notice.

## 9. Contact

For privacy-related questions or requests, please use the public repository's Issues page:

https://github.com/imsam0903-hub/Multi-AI-Workspace/issues
