# 포티처AI Windows 독립 설치판 (Desktop App)

## 개요

Windows x64용 **독립 실행형 설치 프로그램(`ForTeacherAI-Setup-x64.exe`)**입니다. 웹 브라우저(Chrome)에 확장을 붙여 원격 웹앱을 여는 방식이 아니라, **Electron 기반 독립 Windows 데스크톱 앱(`ForTeacherAI.exe`)과 로컬 Next.js 작업실 서버, 암호화 로컬 DB, AI 계정 로그인/모델 선택기, 내장 나이스 창**을 설치 파일 하나에 모두 내장합니다.

1. **독립 실행형 Windows 데스크톱 프로그램 (`ForTeacherAI.exe`)**
   - Windows 설치 마법사로 `%LOCALAPPDATA%\Programs\ForTeacherAI`에 설치되며, 바탕화면·시작 메뉴 바로가기 및 Windows 앱 제거(`Uninstall.exe`)를 제공합니다.
   - Next.js 작업 화면(행동특성·교과세특·창체활동·작업로그·평가계획 분석·윤문·겹침 제거)이 설치 파일 내부에 포함되어 로컬에서 독립 실행됩니다.
2. **ChatGPT · Antigravity · Claude 로그인 및 모델 선택 + 포티처AI 무료 크레딧**
   - 앱 상단 **AI 계정 · 보안** 화면과 각 작업실 상단에서 **포티처AI 크레딧** 또는 **ChatGPT(Codex) · Antigravity(Google) · Claude(Claude Code)** 본인 계정을 선택할 수 있습니다.
   - 각 AI 카드의 **로그인 버튼**으로 본인 계정에 로그인하고, 연결 상태를 확인한 뒤 **사용할 모델을 직접 선택**해 본인 개별 사용량으로 문장을 생성할 수 있습니다.
3. **내 PC 로컬 암호화 DB (SQLite + AES-256-GCM + Windows DPAPI)**
   - 작성 중인 초안(`work_logs`), 저장본(`saved_work_logs`), 교과 프로젝트(`subject_projects`) 등 모든 학생 기록을 `%LOCALAPPDATA%\ForTeacherAI\LocalDB\records.db`에 암호화해 저장합니다(Fail-Closed).
   - 마스터 키는 Windows `CryptProtectData` (DPAPI, `CurrentUser`)로 보호되며, 암호화 백업(`.ftbackup`) 내보내기·복원 및 기존 클라우드 저장본 가져오기를 지원합니다.
4. **앱 내장 나이스 자동 붙여넣기 (별도 확장 설치 불필요)**
   - 상단 메뉴 또는 설정의 **나이스 입력** 버튼으로 앱 안의 전용 나이스 창을 열어, 로컬 보안 DB에 저장한 기록을 바로 붙여넣습니다.

## 빌드

저장소 루트에서 Node.js 24, npm, Go, Python 3.11+ (Pillow), NSIS 3를 사용합니다.

```sh
npm ci
npm ci --prefix desktop
python3 desktop/windows/package.py
```

필수 환경 변수는 `NEXT_PUBLIC_SUPABASE_URL`과 `NEXT_PUBLIC_SUPABASE_ANON_KEY`이며, 출력 경로는 `SETUP_OUTPUT`으로 지정할 수 있습니다.

## 교내 업무포털에서 나이스 열기

1. 설치판 설정의 **교육청 업무포털 또는 나이스 시작 주소**에 교내 PC에서 사용하는 HTTPS 주소를 저장합니다. 예를 들어 전남 업무포털은 `https://jne.eduptl.kr`입니다. 기존 나이스 직접 접속 주소도 사용할 수 있습니다.
2. **나이스 입력**을 열고 평소처럼 업무포털에 로그인합니다. 인증과 나이스 업무 화면은 전용 창의 탭으로 열립니다. 인증 탭이 닫히면 원래 탭으로 돌아갑니다.
3. 나이스에서 학생 기록을 입력할 표를 열면 우측 **붙여넣기** 버튼이 활성화됩니다. 저장본 또는 CSV·XLSX를 고르고 **나이스 패널 열기**를 누릅니다. 과목 정보가 없는 교과 파일은 기록의 과목명을 입력합니다.
4. 첫 학생 칸을 클릭한 뒤 시작 번호와 이어쓰기·덮어쓰기를 확인합니다. 다른 업무 탭으로 옮겼다면 원래 탭에서 패널을 다시 열고 첫 칸을 선택합니다. 마지막 저장은 나이스에서 직접 합니다.

### 구현 및 검증 근거

- Aside 1.0.1125.1 공식 Windows x64 설치 파일을 REA로 식별했습니다. 그 안의 압축 파일에는 업데이터와 제거 스크립트가 들어 있습니다. 같은 버전의 macOS 배포본에서 별도 사이드 패널 화면과 탭 전환 시 세션 모드를 읽는 모듈을 확인했습니다. REA가 해당 모듈을 JavaScript 번들로 식별했고, 설정의 기본값은 번들 직접 열람으로 확인했습니다. 이 자료만으로 Windows 인증 팝업의 내부 처리 방식은 확인할 수 없습니다. [Aside 공식 다운로드](https://aside.com/download)
- 포티처AI는 Electron이 생성하는 자식 웹 콘텐츠를 같은 창의 탭으로 표시합니다. 인증 POST, 원래 탭과의 통신, 자식 창 닫기를 모의 업무포털로 검증합니다. 붙여넣기는 현재 나이스 탭의 입력 표가 있는 프레임에서 실행합니다.
- 패키지와 같은 버전의 Electron 실행 파일에 `tests/desktop-neis-electron.smoke.cjs`를 전달하면 저장소 루트에서 모의 업무포털 검증을 재실행할 수 있습니다. 모의 로그인, 실제 우측 패널의 CSV 불러오기, 다른 과목 입력 차단, 이어쓰기·덮어쓰기와 탭 전환을 검사합니다.
- 학교 PC에서 남은 확인 순서는 교내 업무포털 접속, 인증서·보안 모듈 호출, 나이스 업무 탭 열기, 실제 입력 표에서 붙여넣기 버튼 활성화입니다. 테스트 기록 사용이 허용된 환경에서 입력 후 수동 저장·재조회까지 확인합니다.

## Windows 업데이트 배포

앱은 시작 후와 실행 중 12시간마다 정식 Windows 릴리스를 확인한다. **포티처AI → 업데이트 확인** 메뉴에서도 확인할 수 있다. 교사가 다운로드를 선택하면 GitHub 설치 파일의 크기와 SHA-256을 검증한다. 앱 종료와 설치는 별도로 확인하며, 설치 뒤 기존 로컬 DB를 사용한다.

다음 배포는 버전을 올리고 소스 커밋에 `windows-installer-vX.Y.Z` 태그를 붙인 뒤, GitHub 정식 릴리스에 `ForTeacherAI-Setup-x64.exe`를 첨부한다. 릴리스 본문이 앱의 업데이트 소식이 된다. 랜딩의 `/api/download/windows`와 앱의 `?format=json`은 게시된 Windows 릴리스에서 이 자산과 다이제스트를 조회한다. 시험판과 확장 프로그램 릴리스는 별도로 배포할 수 있다.
