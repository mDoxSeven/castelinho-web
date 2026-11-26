@echo off
setlocal
cd /d "%~dp0"
set CASTELINHO_DIST_DIR=.next-admin-reports
if not exist "%CASTELINHO_DIST_DIR%\BUILD_ID" (
  echo Compile o site com APRESENTAR-RELATORIOS.cmd antes de iniciar.
  pause
  exit /b 1
)
echo Iniciando o site e o painel administrativo locais...
echo Mantenha esta janela aberta para manter o localhost ligado.
node scripts\present.mjs --local
echo.
pause
