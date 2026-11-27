@echo off
setlocal
cd /d "%~dp0"
set "PORT=4173"
set "YOUNES_LAN="
set "YOUNES_PUBLIC="
set "YOUNES_MODEL_PROVIDER=ollama"
set "YOUNES_MODEL_URL=http://127.0.0.1:11434"
set "YOUNES_MODEL=qwen2.5:3b"
where node >nul 2>nul
if errorlevel 1 (
 echo Install Node.js 22 or newer from https://nodejs.org
 pause
 exit /b 1
)
node -e "if(Number(process.versions.node.split('.')[0])<22)process.exit(1)"
if errorlevel 1 (
 echo Node.js 22 or newer is required.
 pause
 exit /b 1
)
echo Open http://127.0.0.1:4173 after the server starts.
node server.js
pause
