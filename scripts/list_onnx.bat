@echo off
cd /d "%~dp0..\ai"
".venv\Scripts\python.exe" -m pip show onnx onnxruntime onnxslim 2>nul
echo ---
".venv\Scripts\python.exe" -m pip list | findstr /I "onnx"
