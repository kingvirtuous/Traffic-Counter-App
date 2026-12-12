@echo off
setlocal
cd /d "%~dp0"

echo ============================================================
echo  Traffic Count - AI test bench setup
echo ============================================================
echo.

REM Be patient with slow / flaky downloads.
set UV_HTTP_TIMEOUT=300
set PIP_RETRIES=15
set PIP_TIMEOUT=120

REM --- Choose an installer: uv first, then a real Python 3.12 ---
where uv >nul 2>nul
if not errorlevel 1 goto use_uv

py -3.12 --version >nul 2>nul
if not errorlevel 1 goto use_py312

echo Python 3.12 was not found.
echo.
echo Do ONE of these, then run setup.bat again:
echo.
echo   A) Install Python 3.12 from:
echo      https://www.python.org/downloads/release/python-3129/
echo      During install, tick "Add python.exe to PATH".
echo.
echo   B) Or install uv, then reopen this window:
echo      python -m pip install --user uv
echo.
goto :fail

:use_uv
echo Using uv.
uv python install 3.12
if errorlevel 1 goto :fail

if not exist ".venv\Scripts\python.exe" (
  echo Creating .venv with Python 3.12...
  uv venv --python 3.12 .venv
  if errorlevel 1 goto :fail
)

echo Installing dependencies (this can take a while)...
uv pip install --python ".venv\Scripts\python.exe" -r requirements.txt
if errorlevel 1 goto :fail
goto :done

:use_py312
echo Using Python 3.12 (py launcher).

if not exist ".venv\Scripts\python.exe" (
  echo Creating .venv...
  py -3.12 -m venv .venv
  if errorlevel 1 goto :fail
)

echo Upgrading pip...
".venv\Scripts\python.exe" -m pip install --upgrade pip
if errorlevel 1 goto :fail

echo Installing dependencies (this can take a while)...
".venv\Scripts\python.exe" -m pip install -r requirements.txt
if errorlevel 1 goto :fail
goto :done

:done
echo.
echo ============================================================
echo  Setup complete.
echo.
echo  Next:
echo    1. Put a traffic video in .\samples\  (create it if needed)
echo    2. Run:
echo       .venv\Scripts\python count_video.py --source samples\yourvideo.mp4 --line-y 0.55
echo ============================================================
exit /b 0

:fail
echo.
echo ============================================================
echo  Setup failed (often a slow or dropped connection).
echo  Check the network, then run setup.bat again.
echo ============================================================
exit /b 1
