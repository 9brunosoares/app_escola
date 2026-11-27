@echo off
setlocal
cd /d "%~dp0"
set "APP_ESCOLA_NODE=%USERPROFILE%\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\bin\node.exe"
if exist "%APP_ESCOLA_NODE%" (
  "%APP_ESCOLA_NODE%" server.mjs
) else (
  node server.mjs
)
pause
