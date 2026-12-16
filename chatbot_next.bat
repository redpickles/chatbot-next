@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"
title Chatbot Next - server on :3001

:: One instance at a time. If a Chatbot Next server is already listening on
:: :3001, switch to it (open the app in the browser) instead of starting a
:: second one. A leftover server used to be invisible (its window was
:: minimized and closed on port conflict), so never start a duplicate.
set "OWNER_PID="
for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":3001 " ^| findstr LISTENING') do set "OWNER_PID=%%p"

if defined OWNER_PID (
  set "OWNER_NAME="
  for /f "tokens=1" %%i in ('tasklist /FI "PID eq !OWNER_PID!" /NH /FO TABLE') do set "OWNER_NAME=%%i"
  if /i "!OWNER_NAME!"=="node.exe" (
    echo Chatbot Next is already running - switching to it.
    explorer http://localhost:3001
    ping -n 3 127.0.0.1 >nul
    exit /b 0
  )
  echo Port 3001 is already in use by another program - not Chatbot Next.
  echo PID !OWNER_PID! is listed below. Stop it first: close its window or run
  echo taskkill /F /T /PID !OWNER_PID!
  netstat -ano | findstr ":3001 " | findstr LISTENING
  pause
  exit /b 1
)

:: First run: install dependencies if node_modules is missing.
if not exist "node_modules" (
  echo node_modules not found - running npm install first...
  call npm install
  if errorlevel 1 (
    echo npm install failed - aborting.
    pause
    exit /b 1
  )
)

echo ============================================
echo   Chatbot Next - server on :3001
echo   The server runs in THIS window.
echo   To stop it: close this window, or Ctrl+C.
echo   The browser opens about 10 seconds after
echo   start; refresh if localhost:3001 errors.
echo ============================================

start /min cmd /c "timeout /t 10 /nobreak >nul & explorer http://localhost:3001"

npm run dev
pause