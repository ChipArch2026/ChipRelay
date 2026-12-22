@echo off
setlocal
cd /d "%~dp0"
if not defined RELAY_NATIVE_PORT set RELAY_NATIVE_PORT=15736
echo ChipRelay ^| http://127.0.0.1:%RELAY_NATIVE_PORT%/
echo ChipRelay AI ^| http://127.0.0.1:%RELAY_NATIVE_PORT%/feedback
node native-server.cjs
if errorlevel 1 pause
