Unicode true
RequestExecutionLevel user
Name "포티처AI"
!ifndef SETUP_OUTPUT
!define SETUP_OUTPUT "..\..\output\windows\ForTeacherAI-Setup-x64.exe"
!endif
OutFile "${SETUP_OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\ForTeacherAI"
InstallDirRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\ForTeacherAI" "InstallLocation"
SetCompressor zlib
Icon "..\..\.local\build\stage\app.ico"
UninstallIcon "..\..\.local\build\stage\app.ico"

!include "MUI2.nsh"
!include "FileFunc.nsh"

!define REGAPP "Software\Microsoft\Windows\CurrentVersion\Uninstall\ForTeacherAI"
!define APP_VERSION "0.3.5"

!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "포티처AI Windows 설치판"
!define MUI_WELCOMEPAGE_TEXT "선생님을 위한 독립 실행형 생활기록부 작성 프로그램 포티처AI를 설치합니다.$\r$\n$\r$\n• 학생 기록은 내 PC 로컬 보안 DB(암호화)에 보관됩니다.$\r$\n• ChatGPT · Antigravity · Claude 본인 계정 로그인 및 모델 선택을 지원합니다.$\r$\n• 별도 크롬 확장 없이 앱 내장 나이스 자동 입력을 사용할 수 있습니다."
!define MUI_FINISHPAGE_RUN "$INSTDIR\ForTeacherAI.exe"
!define MUI_FINISHPAGE_RUN_TEXT "설치 완료 후 포티처AI 바로 실행"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Korean"

Function .onInit
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "/WAITPID=" $1
  IfErrors ready
  System::Call 'kernel32::OpenProcess(i 0x00100000, i 0, i r1) p.r2'
  StrCmp $2 0 ready
  System::Call 'kernel32::WaitForSingleObject(p r2, i 30000) i.r3'
  System::Call 'kernel32::CloseHandle(p r2)'
  StrCmp $3 0 ready
  MessageBox MB_OK "실행 중인 포티처AI를 종료한 후 업데이트를 다시 실행해 주세요."
  Abort
  ready:
FunctionEnd

Section "포티처AI 설치"
  ; Clean legacy Chrome-wrapper files if upgrading from an older version
  RMDir /r "$INSTDIR\chrome-win64"
  RMDir /r "$INSTDIR\extension"
  Delete "$INSTDIR\native.json"
  Delete "$INSTDIR\host.cjs"
  DeleteRegKey HKCU "Software\Google\Chrome\NativeMessagingHosts\kr.forteacher.desktop"

  SetOutPath "$INSTDIR"
  File /r "..\..\.local\build\stage\*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"

  ; Windows Installed Apps / Add-Remove Programs entry
  WriteRegStr HKCU "${REGAPP}" "DisplayName" "포티처AI"
  WriteRegStr HKCU "${REGAPP}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "${REGAPP}" "Publisher" "ForTeacher AI"
  WriteRegStr HKCU "${REGAPP}" "DisplayIcon" "$INSTDIR\ForTeacherAI.exe"
  WriteRegStr HKCU "${REGAPP}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${REGAPP}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${REGAPP}" "NoModify" 1
  WriteRegDWORD HKCU "${REGAPP}" "NoRepair" 1

  ; Shortcuts (point directly to native ForTeacherAI.exe)
  CreateDirectory "$SMPROGRAMS\포티처AI"
  CreateShortCut "$DESKTOP\포티처AI.lnk" "$INSTDIR\ForTeacherAI.exe" "" "$INSTDIR\ForTeacherAI.exe" 0
  CreateShortCut "$SMPROGRAMS\포티처AI\포티처AI.lnk" "$INSTDIR\ForTeacherAI.exe" "" "$INSTDIR\ForTeacherAI.exe" 0
  CreateShortCut "$SMPROGRAMS\포티처AI\포티처AI 제거.lnk" "$INSTDIR\Uninstall.exe" "" "$INSTDIR\app.ico" 0

  ; Optional Start Menu shortcuts for personal AI CLI login
  CreateDirectory "$LOCALAPPDATA\ForTeacherAI\CLI"
  SetOutPath "$LOCALAPPDATA\ForTeacherAI\CLI"
  CreateShortCut "$SMPROGRAMS\포티처AI\포티처AI GPT 로그인.lnk" "$SYSDIR\cmd.exe" '/d /k ""$INSTDIR\login.cmd" codex"'
  CreateShortCut "$SMPROGRAMS\포티처AI\포티처AI Antigravity 로그인.lnk" "$SYSDIR\cmd.exe" '/d /k ""$INSTDIR\login.cmd" agy"'
  CreateShortCut "$SMPROGRAMS\포티처AI\포티처AI Claude Code.lnk" "$SYSDIR\cmd.exe" '/d /k ""$INSTDIR\login.cmd" claude"'
SectionEnd

Section "Uninstall"
  DeleteRegKey HKCU "${REGAPP}"
  DeleteRegKey HKCU "Software\Google\Chrome\NativeMessagingHosts\kr.forteacher.desktop"
  Delete "$DESKTOP\포티처AI.lnk"
  Delete "$SMPROGRAMS\포티처AI\포티처AI.lnk"
  Delete "$SMPROGRAMS\포티처AI\AI 계정 설정.lnk"
  Delete "$SMPROGRAMS\포티처AI\포티처AI GPT 로그인.lnk"
  Delete "$SMPROGRAMS\포티처AI\포티처AI Antigravity 로그인.lnk"
  Delete "$SMPROGRAMS\포티처AI\포티처AI Claude Code.lnk"
  Delete "$SMPROGRAMS\포티처AI\포티처AI 제거.lnk"
  RMDir "$SMPROGRAMS\포티처AI"
  !include "..\..\.local\build\uninstall.nsh"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  ; Note: %LOCALAPPDATA%\ForTeacherAI\LocalDB is intentionally preserved so student records are never lost on uninstall/upgrade.
SectionEnd
