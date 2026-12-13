@echo off
setlocal
cd /d "%~dp0.."

echo --- launchers ---
where uv 2>nul || echo NO_UV
py -0p 2>nul
echo.

echo --- venv python ---
if exist "ai\.venv\Scripts\python.exe" (
  ai\.venv\Scripts\python.exe --version
) else (
  echo NO_VENV
)
echo.

echo --- packages in venv ---
if exist "ai\.venv\Scripts\python.exe" (
  ai\.venv\Scripts\python.exe -m pip list 2>nul | findstr /I /C:"ultralytics" /C:"opencv" /C:"numpy" /C:"torch" /C:"torchvision" /C:"pillow"
)
echo.

echo --- imports ---
if exist "ai\.venv\Scripts\python.exe" (
  ai\.venv\Scripts\python.exe -c "import sys; print('python', sys.version.split()[0]); import numpy, cv2, torch; print('numpy', numpy.__version__); print('cv2', cv2.__version__); print('torch', torch.__version__, 'cuda', torch.cuda.is_available())" 2>&1
)
echo.

echo --- ultralytics ---
if exist "ai\.venv\Scripts\python.exe" (
  ai\.venv\Scripts\python.exe -c "import ultralytics; print('ultralytics', ultralytics.__version__)" 2>&1
)
echo.

echo --- model weights ---
if exist "ai\yolo11n.pt" (echo YOLO11N_PRESENT) else (echo NO_WEIGHTS)
echo.

echo --- video ---
if exist "traffic example.mp4" (echo VIDEO_PRESENT) else (echo NO_VIDEO)
echo --- done ---
