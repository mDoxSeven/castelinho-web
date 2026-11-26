@echo off
setlocal
cd /d "%~dp0"
echo Atualizando o site Castelinho...
call npm run build
if errorlevel 1 (
  echo.
  echo A compilacao falhou. Confira o erro acima. O tunel nao foi iniciado.
  pause
  exit /b 1
)
echo.
echo Compilacao concluida. Abrindo a apresentacao atualizada...
node scripts\present.mjs
echo.
pause
