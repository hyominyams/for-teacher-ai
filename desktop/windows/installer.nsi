Unicode true
RequestExecutionLevel user
Name "포티처AI"
!ifndef SETUP_OUTPUT
!define SETUP_OUTPUT "..\..\output\windows\ForTeacherAI-Setup-x64.exe"
!endif
OutFile "${SETUP_OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\ForTeacherAI"
SetCompressor zlib
Icon "..\..\.local\build\stage\app.ico"
!include "MUI2.nsh"
!include "..\..\.local\build\id.nsh"
!define PROFILE "$LOCALAPPDATA\ForTeacherAI\Profile"
!define ARGS '--user-data-dir="${PROFILE}" --load-extension="$INSTDIR\extension" --no-first-run --no-default-browser-check'
!define REGAPP "Software\Microsoft\Windows\CurrentVersion\Uninstall\ForTeacherAI"
!define REGHOST "Software\Google\Chrome\NativeMessagingHosts\kr.forteacher.desktop"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Korean"
Section
 SetOutPath "$INSTDIR"
 File /r "..\..\.local\build\stage\*"
 WriteUninstaller "$INSTDIR\Uninstall.exe"
 WriteRegStr HKCU "${REGHOST}" "" "$INSTDIR\native.json"
 WriteRegStr HKCU "${REGAPP}" "DisplayName" "포티처AI"
 WriteRegStr HKCU "${REGAPP}" "DisplayIcon" "$INSTDIR\app.ico"
 WriteRegStr HKCU "${REGAPP}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
 CreateDirectory "$SMPROGRAMS\포티처AI"
 CreateShortCut "$DESKTOP\포티처AI.lnk" "$INSTDIR\chrome-win64\chrome.exe" '${ARGS} https://for-teacher-ai.vercel.app/app' "$INSTDIR\app.ico"
 CreateShortCut "$SMPROGRAMS\포티처AI\포티처AI.lnk" "$INSTDIR\chrome-win64\chrome.exe" '${ARGS} https://for-teacher-ai.vercel.app/app' "$INSTDIR\app.ico"
 CreateShortCut "$SMPROGRAMS\포티처AI\AI 계정 설정.lnk" "$INSTDIR\chrome-win64\chrome.exe" '${ARGS} chrome-extension://${EXTID}/settings.html' "$INSTDIR\app.ico"
 SetOutPath "$LOCALAPPDATA\ForTeacherAI\CLI"
 CreateShortCut "$SMPROGRAMS\포티처AI\포티처AI GPT 로그인.lnk" "$SYSDIR\cmd.exe"  '/d /k ""$INSTDIR\login.cmd" codex"'
 CreateShortCut "$SMPROGRAMS\포티처AI\포티처AI Antigravity 로그인.lnk" "$SYSDIR\cmd.exe"  '/d /k ""$INSTDIR\login.cmd" agy"'
 CreateShortCut "$SMPROGRAMS\포티처AI\포티처AI Claude Code.lnk" "$SYSDIR\cmd.exe"  '/d /k ""$INSTDIR\login.cmd" claude"'
SectionEnd
Section "Uninstall"
 DeleteRegKey HKCU "${REGHOST}"
 DeleteRegKey HKCU "${REGAPP}"
 Delete "$DESKTOP\포티처AI.lnk"
 Delete "$SMPROGRAMS\포티처AI\포티처AI.lnk"
 Delete "$SMPROGRAMS\포티처AI\AI 계정 설정.lnk"
 Delete "$SMPROGRAMS\포티처AI\포티처AI GPT 로그인.lnk"
 Delete "$SMPROGRAMS\포티처AI\포티처AI Antigravity 로그인.lnk"
 Delete "$SMPROGRAMS\포티처AI\포티처AI Claude Code.lnk"
 RMDir "$SMPROGRAMS\포티처AI"
 !include "..\..\.local\build\uninstall.nsh"
 Delete "$INSTDIR\Uninstall.exe"
 RMDir "$INSTDIR"
SectionEnd
