@echo off
cd /d "%~dp0..\ai"
".venv\Scripts\python.exe" probe_video.py --source "..\traffic example.mp4" --every 1.0 --conf 0.25
