@echo off
setlocal
cd /d "%~dp0"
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
set "YOUNES_LAN=1"
set "PORT=3000"
echo Younes will listen only on a private Wi-Fi/Ethernet address and require a separate login for each person.
echo Do not use this HTTP mode on public Wi-Fi or forward its port to the internet.
node server.js
pause
