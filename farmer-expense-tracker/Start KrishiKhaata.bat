@echo off
cd /d "%~dp0"
echo Starting KrishiKhaata development server...
echo Keep this window open while using the app.
echo.
npm run dev -- --host 0.0.0.0
echo.
echo The development server has stopped. Run this file again to restart it.
pause
