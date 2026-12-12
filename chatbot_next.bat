@echo off
setlocal
cd /d "%~dp0"
title Chatbot Next - server on :3001

:: A leftover server holding :3001 used to be invisible (its window was
:: minimized and closed on port conflict). Fail loudly instead.
netstat -ano | findstr ":3001 " | findstr LISTENING >nul
if not errorlevel 1 (
  echo Port 3001 is already in use - a Chatbot Next server is still running.
  echo PID ^<pid^> is listed below. Stop it first: close its window or run
  echo taskkill /F /T /PID ^<pid^>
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
