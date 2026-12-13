@echo off
echo --- project mp4 ---
dir /b /s "%~dp0..\*.mp4" 2>nul
echo --- downloads ---
dir /b /s "C:\Users\USER\Downloads\traffic*.mp4" 2>nul
echo --- videos ---
dir /b /s "C:\Users\USER\Videos\*.mp4" 2>nul
echo --- desktop ---
dir /b /s "C:\Users\USER\Desktop\*.mp4" 2>nul
echo --- documents (top level) ---
dir /b "C:\Users\USER\Documents\*.mp4" 2>nul
echo --- done ---
