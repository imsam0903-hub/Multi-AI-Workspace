# Multi AI Workspace v1.0.0 공개 배포 안내

이 저장소에는 Multi AI Workspace v1.0.0의 전체 공개 소스와 Chrome 웹 스토어 제출용 최소 권한 패키지가 포함됩니다.

## 공개 파일
- Chrome 웹 스토어 제출용: `Multi-AI-Workspace-v1.0.0-store-extension.zip`
- 전체 공개 소스: `Multi-AI-Workspace-v1.0.0-source.zip`
- GitHub Release: https://github.com/imsam0903-hub/Multi-AI-Workspace/releases

로컬 개인용 ZIP은 사용자의 요청에 따라 GitHub 저장소와 Release에 포함하지 않습니다.

## 패키지 차이
- 저장소 루트 `manifest.json`은 전체 공개 소스의 개발용 매니페스트이며 개발·검토를 위한 권한을 포함합니다.
- `store-extension.zip`은 Chrome 웹 스토어 제출용 패키지이며 `storage` 권한만 선언한 최소 권한 매니페스트를 사용합니다.
- Chrome 웹 스토어 개발자 대시보드에는 반드시 `store-extension.zip`을 제출합니다. 공개 소스 ZIP을 스토어 패키지로 제출하지 않습니다.

## 자동 Release
`v1.0.0` 태그를 푸시하면 GitHub Actions가 버전과 체크섬을 확인한 뒤 스토어용 ZIP, 공개 소스 ZIP 및 SHA-256 파일을 Release에 첨부합니다.

## 개발자 모드 테스트
전체 소스를 내려받은 뒤 Chrome의 `chrome://extensions`에서 개발자 모드를 켜고 저장소 루트 폴더를 압축해제된 확장 프로그램으로 불러옵니다. Chrome 웹 스토어 제출용 동작은 별도 스토어 ZIP으로 검증합니다.
