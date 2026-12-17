@echo off
rem Dois cliques: roda a suite inteira de testes do ProcureRisk (python -m pytest -q).
cd /d "%~dp0"
title ProcureRisk - testes
echo.
echo  ProcureRisk ^> python -m pytest -q
echo.
".venv\Scripts\python.exe" -m pytest -q
echo.
pause
