@echo off
chcp 65001 >nul
setlocal EnableDelayedExpansion

title SciWorkbench 开源科研智能工作台

echo ==================================================
echo   SciWorkbench 开源科研智能工作台 (Windows)
echo ==================================================

set "NODE_EXE="
where node >nul 2>nul
if %errorlevel%==0 (
  for /f "delims=" %%i in ('where node') do (
    if not defined NODE_EXE set "NODE_EXE=%%i"
  )
)

if not defined NODE_EXE (
  if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_EXE=%ProgramFiles%\nodejs\node.exe"
)
if not defined NODE_EXE (
  if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" set "NODE_EXE=%LOCALAPPDATA%\Programs\nodejs\node.exe"
)

if not defined NODE_EXE (
  echo.
  echo [SciWorkbench] 未检测到 Node.js 运行环境。
  echo [SciWorkbench] 请先下载安装 Node.js 20 或 24 LTS：https://nodejs.org/
  echo [SciWorkbench] 正在为你打开下载页面...
  start "" "https://nodejs.org/"
  echo.
  pause
  exit /b 1
)

"%NODE_EXE%" "%~dp0scripts\launch-workbench.mjs" %*
set "EXIT_CODE=%errorlevel%"
if not "%EXIT_CODE%"=="0" (
  echo.
  echo [SciWorkbench] 启动未完成（退出码 %EXIT_CODE%）。
  pause
  exit /b %EXIT_CODE%
)

endlocal
