@echo off
setlocal
cd /d "%~dp0"
title MultiAI Hub Launcher

if not exist "%~dp0node_modules\" (
    echo [MultiAI Hub] First-time setup: installing dependencies...
    call npm install
)

if exist "%~dp0node_modules\electron\dist\electron.exe" (
    start "" "%~dp0node_modules\electron\dist\electron.exe" "%~dp0."
) else (
    npm start
)
endlocal
