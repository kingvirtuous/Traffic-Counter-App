@echo off
cd /d "%~dp0..\ai"
".venv\Scripts\python.exe" count_video.py --source "..\traffic example.mp4" --line-y 0.62 --direction bidirectional --conf 0.20 --count-conf 0.30 --min-hits 3 --dedupe-seconds 1.5 --dedupe-x 0.05 --device cpu --out-dir output\traffic_example
