@echo off
setlocal
cd /d "%~dp0"
set CASTELINHO_DIST_DIR=.next-admin-reports
if not exist "%CASTELINHO_DIST_DIR%\BUILD_ID" (
  echo Compile o site com APRESENTAR-RELATORIOS.cmd antes de iniciar.
  pause
  exit /b 1
)
echo Iniciando o site atualizado e solicitando um link publico...
echo Mantenha esta janela aberta para manter o site acessivel.
node scripts\present.mjs
echo.
pause
