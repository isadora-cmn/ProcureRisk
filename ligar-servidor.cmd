@echo off
rem Dois cliques: liga o servidor do ProcureRisk em http://localhost:8000 (feche a janela para desligar). Testes ao vivo: http://localhost:8000/testes-ao-vivo.html
cd /d "%~dp0site"
title ProcureRisk - servidor
"..\.venv\Scripts\python.exe" servidor.py
pause
