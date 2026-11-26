@echo off
setlocal
cd /d "%~dp0"
set CASTELINHO_DIST_DIR=.next-admin-reports
set CASTELINHO_LOCAL_BUILD=1
node scripts\prepare-build-directories.mjs
call npm run build
if errorlevel 1 (
  echo A compilacao falhou. Confira o erro acima.
  pause
  exit /b 1
)
call npm run present
echo.
pause
