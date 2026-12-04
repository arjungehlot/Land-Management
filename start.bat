@echo off
cd /d "%~dp0"
echo Starting PlotWise ...
start "" http://localhost:3000
node server.js
pause
