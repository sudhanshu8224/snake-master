@echo off
cd /d "%~dp0"
node configure-local.js
if errorlevel 1 (
  echo.
  pause
  exit /b 1
)
echo.
echo Setup complete. Next, double-click "Start Snake Master.vbs".
pause
