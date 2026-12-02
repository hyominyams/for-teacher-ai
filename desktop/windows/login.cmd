@echo off
setlocal
set "PATH=%LOCALAPPDATA%\agy\bin;%USERPROFILE%\.local\bin;%APPDATA%\npm;%PATH%"
if "%~1"=="codex" goto codex
if "%~1"=="agy" goto agy
if "%~1"=="claude" goto claude
exit /b 1
:codex
where codex >nul 2>&1 || (start "" "https://developers.openai.com/codex/cli/" & exit /b 1)
call codex login
exit /b %errorlevel%
:agy
where agy >nul 2>&1 || (start "" "https://antigravity.google/docs/cli/tutorial/" & exit /b 1)
call agy
exit /b %errorlevel%
:claude
where claude >nul 2>&1 || (start "" "https://code.claude.com/docs/en/setup" & exit /b 1)
if defined FORTEACHER_MODEL goto claude_model
call claude
exit /b %errorlevel%
:claude_model
call claude --model "%FORTEACHER_MODEL%"
exit /b %errorlevel%
