@echo off
cd /d "%~dp0..\ai"
".venv\Scripts\python.exe" count_video.py --source "..\traffic example.mp4" --line-y 0.58 --direction bidirectional --conf 0.20 --count-conf 0.30 --min-hits 2 --dedupe-seconds 1.2 --dedupe-x 0.06 --device cpu --out-dir output\traffic_example_y058_mh2
