@echo off
setlocal
cd /d "%~dp0"
if not exist "runtime\llama-server.exe" (
 echo Put llama-server.exe AND its companion DLL files in runtime\
 echo Official releases: https://github.com/ggml-org/llama.cpp/releases
 pause
 exit /b 1
)
if not exist "models\model.gguf" (
 echo Put a compatible instruction-tuned GGUF model in models\model.gguf
 echo See README_AR.md. Split GGUF models need all shards and a custom -m path.
 pause
 exit /b 1
)
"runtime\llama-server.exe" -m "models\model.gguf" --alias local-model --host 127.0.0.1 --port 8080 --jinja -c 32768 -ngl 0
pause
