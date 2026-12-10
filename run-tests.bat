@echo off
setlocal
title Playwright UI tests
cd /d "%~dp0"

echo ============================================
echo  Playwright UI tests
echo ============================================
echo.

rem 1. Node.js must be installed.
where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js is not installed.
  echo Install Node.js 20 or newer from https://nodejs.org and run this file again.
  echo.
  pause
  exit /b 1
)
for /f "delims=" %%v in ('node -v') do echo [OK] Node.js %%v found.

rem 2. Google Chrome must be installed (playwright.config.ts uses channel: 'chrome').
set "CHROME_FOUND="
if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "CHROME_FOUND=1"
if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "CHROME_FOUND=1"
if exist "%LocalAppData%\Google\Chrome\Application\chrome.exe" set "CHROME_FOUND=1"
if not defined CHROME_FOUND (
  echo [ERROR] Google Chrome is not installed.
  echo Install Google Chrome and run this file again.
  echo.
  pause
  exit /b 1
)
echo [OK] Google Chrome found.

rem 3. Install dependencies only if they are missing.
if exist "node_modules\@playwright\test\package.json" (
  echo [OK] Dependencies already installed, skipping download.
) else (
  echo [..] Installing dependencies ^(npm ci^)...
  call npm ci
  if errorlevel 1 (
    echo [ERROR] Installing dependencies failed. Check your internet connection and try again.
    echo.
    pause
    exit /b 1
  )
  echo [OK] Dependencies installed.
)

rem 4. Run the UI tests.
echo.
echo [..] Running: npx playwright test --project=ui --headed
echo.
call npx playwright test --project=ui --headed
set "TEST_RESULT=%errorlevel%"

echo.
if "%TEST_RESULT%"=="0" (
  echo [DONE] All tests passed.
) else (
  echo [DONE] Some tests failed. To see the report run:  npx playwright show-report
)
echo.
pause
exit /b %TEST_RESULT%
