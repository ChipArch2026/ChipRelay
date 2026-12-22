@echo off
setlocal
cd /d "%~dp0"
where.exe node >nul 2>&1
if errorlevel 1 (
  echo Please install Node.js 24 or later, or open ChipRelay.html for offline use.
  pause
  exit /b 1
)
node server.cjs
if errorlevel 1 pause
