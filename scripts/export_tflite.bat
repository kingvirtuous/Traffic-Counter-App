@echo off
cd /d "%~dp0..\ai"
".venv\Scripts\python.exe" export_model.py --format tflite --imgsz 320 --half --out models
