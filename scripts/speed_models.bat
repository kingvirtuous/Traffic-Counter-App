@echo off
echo [jsdelivr]
curl.exe -4 -L -s -o NUL --max-time 10 -w "code=%%{http_code} bytes=%%{size_download} secs=%%{time_total} speed=%%{speed_download}B/s\n" "https://cdn.jsdelivr.net/npm/@tensorflow/tfjs-core@4.22.0/dist/tf-core.min.js"
echo [unpkg]
curl.exe -4 -L -s -o NUL --max-time 10 -w "code=%%{http_code} bytes=%%{size_download} secs=%%{time_total} speed=%%{speed_download}B/s\n" "https://unpkg.com/@tensorflow/tfjs-core@4.22.0/dist/tf-core.min.js"
echo [huggingface]
curl.exe -4 -L -s -o NUL --max-time 10 -w "code=%%{http_code} bytes=%%{size_download} secs=%%{time_total} speed=%%{speed_download}B/s\n" "https://huggingface.co"
