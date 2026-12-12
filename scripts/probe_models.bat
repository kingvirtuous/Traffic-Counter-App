@echo off
echo --- node modules ---
dir /b node_modules | findstr /I /C:"tensorflow" /C:"onnx" /C:"tfjs" /C:"opencv"
echo --- model files ---
dir /b /s node_modules\*.onnx 2>nul
dir /b /s node_modules\*.tflite 2>nul
echo --- pip cache ---
python -m pip cache list 2>nul | findstr /I /C:"opencv" /C:"numpy" /C:"pillow" /C:"imageio" /C:"ultralytics" /C:"torch" /C:"onnx"
echo --- done ---
