@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  echo [1/3] Python muhiti yaratilmoqda...
  py -3.11 -m venv .venv || python -m venv .venv
  ".venv\Scripts\python.exe" -m pip install --upgrade pip
  ".venv\Scripts\python.exe" -m pip install -r backend\requirements.txt
)
if not exist "frontend\dist\index.html" (
  echo [2/3] Sayt yig'ilmoqda...
  pushd frontend
  call npm install
  call npm run build
  popd
)
echo [3/3] Server va internet tunnel ishga tushmoqda...
set PYTHONIOENCODING=utf-8
".venv\Scripts\python.exe" backend\internet.py
pause
