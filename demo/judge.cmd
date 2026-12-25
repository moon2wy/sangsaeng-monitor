@echo off
chcp 65001 >nul
cd /d "%~dp0"
title 상생 모아 수집기 (심사용)
if not exist "app\node\node.exe" (
  echo 압축을 먼저 풀어 주세요. 압축 파일 안에서 바로 실행하면 동작하지 않습니다.
  pause
  exit /b 1
)
"app\node\node.exe" --disable-warning=ExperimentalWarning "app\collector\judge.mjs"
echo.
pause
