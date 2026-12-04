@echo off
cd /d "%~dp0"
if not exist node_modules call npm install
start "" cmd /k node server.js
call npm run dev
