@echo off
cd /d "%~dp0"
if not exist node_modules (
  echo Installing dependencies...
  call npm install
)
echo Starting StepDiff on http://localhost:3049 ...
call npm run dev
