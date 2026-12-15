@echo off
cd /d "%~dp0..\ai"
".venv\Scripts\python.exe" -c "try:
 import onnx, onnxslim
 print('ONNX_OK', onnx.__version__)
except Exception as e:
 print('ONNX_MISSING', e)"
