@echo off
echo --- browsers ---
if exist "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" echo EDGE_X86
if exist "C:\Program Files\Microsoft\Edge\Application\msedge.exe" echo EDGE_X64
if exist "C:\Program Files\Google\Chrome\Application\chrome.exe" echo CHROME
where msedge 2>nul
where chrome 2>nul
echo --- video tools ---
where ffmpeg 2>nul || echo NO_FFMPEG
where ffprobe 2>nul || echo NO_FFPROBE
echo --- python packages ---
python -m pip list 2>nul | findstr /I /C:"opencv" /C:"imageio" /C:"moviepy" /C:"pillow" /C:"numpy" /C:"av" /C:"torch"
echo --- video file ---
dir "%~dp0..\traffic example.mp4"
