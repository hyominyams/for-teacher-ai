# 포티처AI Windows 설치판

## 개요

Windows x64 사용자용 설치 프로그램입니다. 기존 포티처AI 웹앱의 작업 화면과 폰트, 전체·선택·학생별 생성, Google 로그인 및 무료 크레딧 API를 그대로 유지하면서 다음 보안·편의 기능을 내장합니다.

1. **내 PC 로컬 암호화 DB (SQLite + AES-256-GCM + Windows DPAPI)**
   - 작성 중인 초안(`work_logs`), 저장본(`saved_work_logs`), 교과 프로젝트(`subject_projects`) 등 모든 학생 기록을 외부 서버가 아닌 사용자 PC의 `%LOCALAPPDATA%\ForTeacherAI\LocalDB\records.db`에 암호화해 저장합니다.
   - 마스터 키는 Windows `CryptProtectData` (DPAPI, `CurrentUser`)로 보호되며, 로그인 계정(`user_id`)별로 데이터가 격리됩니다.
   - 설치판에서 학생 기록 저장 요청이 실패하더라도 클라우드로 자동 전송하지 않습니다(Fail-Closed).
   - **설정 → 로컬 보안 DB**에서 암호화 백업(`.ftbackup`) 내보내기·복원 및 기존 웹(클라우드) 저장본 1회 가져오기를 지원합니다.
2. **무료 크레딧 + 개인 AI 구독 계정 연동**
   - 기본값은 포티처AI 무료·지급 크레딧(웹 API)입니다.
   - 무료 크레딧이 소진(`402 CREDIT_INSUFFICIENT`)되면 화면에 전환 안내가 표시되어 ChatGPT(Codex), Antigravity(Google), Claude Code 개인 계정으로 바로 이어서 생성할 수 있습니다.
3. **앱 내장 나이스 자동 붙여넣기 (별도 확장 설치 불필요)**
   - 별도 크롬 웹 스토어 확장 설치나 계정 재연결 없이, 작업실 하단의 **나이스 붙여넣기** 버튼 또는 나이스 화면 우측 하단의 **포티처AI 나이스 입력** 버튼으로 로컬 보안 DB의 기록을 바로 불러와 붙여넣습니다.
   - 기존 검증된 학생 번호 대조, 과목 전환, 이어쓰기·덮어쓰기, 최신 기록 재확인 로직을 그대로 사용합니다.

## 빌드

저장소 루트에서 Node.js 24, npm, Go, Python 3.11 이상과 Pillow, NSIS 3를 사용합니다.

```sh
npm ci
npm ci --prefix desktop
python3 desktop/windows/package.py
```

필수 환경 변수는 `NEXT_PUBLIC_SUPABASE_URL`과 `NEXT_PUBLIC_SUPABASE_ANON_KEY`이며, NSIS 실행 파일 경로는 `MAKENSIS`, 출력 파일 경로는 `SETUP_OUTPUT`으로 지정할 수 있습니다.
