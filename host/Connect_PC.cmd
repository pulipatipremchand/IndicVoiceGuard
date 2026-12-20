@echo off
setlocal EnableExtensions DisableDelayedExpansion
title IndicVoiceGuard - Connect models
set "ROOT=E:\IndicVoiceGuard"
set "PY=%ROOT%\application\backend\.venv\Scripts\python.exe"
if not exist "%PY%" (
  echo Check the project folder at "%ROOT%" and the Python environment.
  pause
  exit /b 1
)
"%PY%" -B "%~dp0connect.py" "%ROOT%"
pause
