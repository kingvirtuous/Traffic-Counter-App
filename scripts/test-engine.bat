@echo off
setlocal
cd /d "%~dp0.."

echo ============================================================
echo  Traffic Count - engine unit tests
echo ============================================================
echo.

node node_modules\typescript\bin\tsc -p tsconfig.engine-test.json
if errorlevel 1 goto :fail

node "node_modules\.cache\traffic-count-engine-tests\src\engine\__tests__\tripwire.test.js"
if errorlevel 1 goto :fail

exit /b 0

:fail
echo.
echo ENGINE TESTS FAILED
exit /b 1
