@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "PWSH=pwsh.exe"
if exist "%~dp0.local\pwsh-path.txt" set /p "PWSH="<"%~dp0.local\pwsh-path.txt"
if not exist "%PWSH%" set "PWSH=pwsh.exe"
"%PWSH%" -NoLogo -NoProfile -File "%~dp0lab.ps1" -Action Test
set "RESULT=%ERRORLEVEL%"
if "%RESULT%"=="9009" echo Instala PowerShell 7.3 o posterior.
if /i not "%~1"=="--no-pause" pause
exit /b %RESULT%

