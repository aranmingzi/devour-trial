@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Devour Trial - local server

powershell -NoProfile -Command "try{(Invoke-WebRequest -Uri 'http://127.0.0.1:5178/' -UseBasicParsing -TimeoutSec 3)|Out-Null; exit 0}catch{exit 1}"
if %errorlevel%==0 (
  echo [i] Server already running - opening browser.
  start "" "http://127.0.0.1:5178/"
  ping -n 4 127.0.0.1 >nul
  exit /b
)

echo [i] Starting Vite dev server on http://127.0.0.1:5178/ ...
start "" "http://127.0.0.1:5178/"
call npm run dev

echo.
echo [!] Server exited. See errors above. If the port is busy, change "port" in vite.config.ts.
pause