@echo off
cd /d "%~dp0"

echo ============================================
echo   Chatbot Next - starting on :3001
echo   Press Ctrl+C in this window to stop.
echo ============================================

:: Start the dev server in its own window
start "Chatbot Next (server)" cmd /c "npm run dev"

:: Give the server a few seconds to start, then open the browser
timeout /t 8 /nobreak >nul
start "" http://localhost:3001
