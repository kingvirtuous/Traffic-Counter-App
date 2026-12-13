@echo off
setlocal
cd /d "%~dp0..\ai"
echo Downloading yolo11n.pt via Ultralytics...
".venv\Scripts\python.exe" -c "from ultralytics import YOLO; m = YOLO('yolo11n.pt'); print('WEIGHTS_OK', m.ckpt_path)"
if errorlevel 1 (
  echo WEIGHTS_FAILED
  exit /b 1
)
echo WEIGHTS_DONE
