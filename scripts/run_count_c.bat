@echo off
cd /d "%~dp0..\ai"
".venv\Scripts\python.exe" count_video.py --source "..\traffic example.mp4" --line-y 0.56 --direction bidirectional --conf 0.15 --count-conf 0.25 --min-hits 1 --dedupe-seconds 1.2 --dedupe-x 0.06 --device cpu --out-dir output\traffic_example_y056_mh1
