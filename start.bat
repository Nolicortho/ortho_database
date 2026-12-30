@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Patient database (test)
"%~dp0..\.venv\Scripts\python.exe" "%~dp0tools\serve.py"
pause
