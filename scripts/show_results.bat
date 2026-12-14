@echo off
cd /d "%~dp0.."
echo === SUMMARY 1 ===
type "ai\output\traffic_example\traffic example_summary.json"
echo.
echo === EVENTS 1 ===
type "ai\output\traffic_example\traffic example_events.csv"
echo.
echo === SUMMARY 2 ===
type "ai\output\traffic_example_y058_mh2\traffic example_summary.json"
echo.
echo === EVENTS 2 ===
type "ai\output\traffic_example_y058_mh2\traffic example_events.csv"
